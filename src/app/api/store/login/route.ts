import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateStoreCredentials, discoverStoreNode } from '@/lib/auth/authService';
import { sanitizeSessionForClient, ServerStoreSession, setStoreSessionCookie } from '@/lib/auth/serverSession';
import { createSupabaseServerClient, getSupabaseAdminClient } from '@/lib/supabase/server';

function deriveManagedAuthPassword(staffId: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return crypto
    .createHmac('sha256', secret)
    .update(`oursell-auth:${staffId}`)
    .digest('hex');
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { storeSlug, identifier, secret, roleIntent, rememberMe, localFallback, localSession } = body;

    if (localFallback && localSession && storeSlug) {
      const discovery = await discoverStoreNode(String(storeSlug));
      if (!discovery.exists) {
        const cleanSlug = String(localSession.storeSlug || storeSlug).trim().toLowerCase();
        const role =
          localSession.role === 'STORE_ADMIN' || localSession.role === 'SUPER_ADMIN'
            ? localSession.role
            : 'STORE_STAFF';
        const session: ServerStoreSession = {
          storeSlug: cleanSlug,
          storeName: String(localSession.storeName || cleanSlug.toUpperCase()),
          accountId: String(localSession.accountId || `local-${cleanSlug}`),
          name: String(localSession.name || 'Store User'),
          username: String(localSession.username || 'admin'),
          role,
          permissions: Array.isArray(localSession.permissions) ? localSession.permissions : ['pos_billing'],
          currency: String(localSession.currency || '₹'),
          authenticatedAt: new Date().toISOString(),
          expiresAt: Date.now() + (rememberMe ? 30 * 24 : 12) * 3600 * 1000,
        };
        const response = NextResponse.json({
          success: true,
          redirectUrl: role === 'STORE_ADMIN' ? `/shop/${cleanSlug}/admin` : '/pos/register',
          verifiedRole: role,
          session: sanitizeSessionForClient(session),
        });
        setStoreSessionCookie(response, session, Boolean(rememberMe));
        return response;
      }
    }

    const result = await authenticateStoreCredentials(
      storeSlug,
      identifier,
      secret,
      roleIntent,
      Boolean(rememberMe)
    );

    if (!result.success || !result.session) {
      return NextResponse.json(
        { success: false, error: result.error || 'Authentication failed' },
        { status: 401 }
      );
    }

    const session = { ...result.session };

    // If SUPABASE_SERVICE_ROLE_KEY is configured, ensure a real Supabase Auth user & JWT session
    const adminClient = getSupabaseAdminClient();
    const ssrClient = await createSupabaseServerClient();

    if (adminClient && ssrClient && session.businessId && session.accountId) {
      try {
        const { data: staffRow } = await adminClient
          .from('staff_records')
          .select('id, user_id, outlet_id, email, name, employee_id, role')
          .eq('id', session.accountId)
          .maybeSingle();

        if (staffRow) {
          session.outletId = staffRow.outlet_id || session.outletId || null;
          const authEmail =
            staffRow.email && staffRow.email.includes('@')
              ? staffRow.email.toLowerCase()
              : `${staffRow.employee_id.toLowerCase()}@${session.storeSlug}.oursell.internal`;
          const managedPassword = deriveManagedAuthPassword(staffRow.id);
          let userId = staffRow.user_id;

          if (!userId) {
            const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
              email: authEmail,
              password: managedPassword,
              email_confirm: true,
              user_metadata: {
                full_name: staffRow.name,
                role: staffRow.role,
                business_id: session.businessId,
                staff_id: staffRow.id,
              },
            });

            if (!createErr && created.user) {
              userId = created.user.id;
            } else {
              // User might already exist by email
              const { data: usersList } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 200 });
              const matched = usersList?.users?.find(
                (u) => (u.email || '').toLowerCase() === authEmail
              );
              if (matched) {
                userId = matched.id;
                await adminClient.auth.admin.updateUserById(userId, {
                  password: managedPassword,
                  email_confirm: true,
                });
              }
            }

            if (userId) {
              await adminClient
                .from('staff_records')
                .update({ user_id: userId })
                .eq('id', staffRow.id);
            }
          } else {
            await adminClient.auth.admin.updateUserById(userId, {
              password: managedPassword,
              email_confirm: true,
            });
          }

          if (userId) {
            session.userId = userId;
            await adminClient.from('profiles').upsert(
              {
                id: userId,
                email: authEmail,
                full_name: staffRow.name,
              },
              { onConflict: 'id' }
            );

            await adminClient.from('store_memberships').upsert(
              {
                business_id: session.businessId,
                user_id: userId,
                outlet_id: staffRow.outlet_id || null,
                role: staffRow.role === 'STORE_ADMIN' ? 'STORE_ADMIN' : 'STORE_STAFF',
                is_active: true,
              },
              { onConflict: 'business_id,user_id' }
            );

            await ssrClient.auth.signInWithPassword({
              email: authEmail,
              password: managedPassword,
            });
          }
        }
      } catch (syncErr) {
        console.warn('Non-fatal Supabase Auth provisioning sync warning:', syncErr);
      }
    }

    const response = NextResponse.json({
      ...result,
      session: sanitizeSessionForClient(session),
    });

    setStoreSessionCookie(response, session, Boolean(rememberMe));
    return response;
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Server authentication error' },
      { status: 500 }
    );
  }
}
