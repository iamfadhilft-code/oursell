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

async function syncSupabaseAuthForStaff(
  adminClient: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  ssrClient: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  session: ServerStoreSession,
  staffId: string
): Promise<void> {
  if (!session.businessId || !staffId) return;

  const { data: staffRow } = await adminClient
    .from('staff_records')
    .select('id, user_id, outlet_id, email, name, employee_id, role')
    .eq('id', staffId)
    .maybeSingle();

  if (!staffRow) return;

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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { storeSlug, identifier, secret, roleIntent, rememberMe, localFallback, localSession } = body;

    if (localFallback && localSession && storeSlug) {
      const cleanSlug = String(localSession.storeSlug || storeSlug)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-');
      const role: ServerStoreSession['role'] =
        localSession.role === 'STORE_ADMIN' || localSession.role === 'SUPER_ADMIN'
          ? localSession.role
          : 'STORE_STAFF';
      const storeName = String(localSession.storeName || cleanSlug.toUpperCase());
      const adminName = String(localSession.name || 'Store Administrator');
      const rawUsername = String(localSession.username || 'admin').trim();
      const adminEmail = rawUsername.includes('@')
        ? rawUsername.toLowerCase()
        : `${cleanSlug}@oursell.local`;
      const fallbackSecret = String(localSession.password || 'admin123');
      const allowedCats = ['Cafe', 'Restaurant', 'Supermarket', 'Hypermarket'];
      const rawCat = String(localSession.businessCategory || 'Supermarket');
      const normalizedCat =
        allowedCats.find((c) => c.toLowerCase() === rawCat.toLowerCase()) || 'Supermarket';

      const adminClient = getSupabaseAdminClient();
      const ssrClient = await createSupabaseServerClient();
      const dbClient = adminClient || ssrClient;

      let resolvedBiz: {
        id: string;
        slug: string;
        name: string;
        store_type?: string | null;
        currency?: string | null;
      } | null = null;
      let resolvedStaffId = String(localSession.accountId || `local-${cleanSlug}`);
      let resolvedSessionToken: string | undefined;
      let resolvedPermissions: ServerStoreSession['permissions'] = Array.isArray(
        localSession.permissions
      )
        ? localSession.permissions
        : role === 'STORE_ADMIN'
        ? ['all']
        : ['pos_billing'];

      if (dbClient) {
        try {
          const { data: existingBiz } = await dbClient
            .from('businesses')
            .select('id, slug, name, store_type, currency, is_active')
            .ilike('slug', cleanSlug)
            .maybeSingle();

          if (existingBiz) {
            resolvedBiz = existingBiz;
          } else {
            // Auto-create the store in Supabase if it doesn't exist yet
            const { data: createdData } = await (dbClient as any).rpc(
              'rpc_create_store_record',
              {
                p_name: storeName,
                p_slug: cleanSlug,
                p_category: normalizedCat,
                p_admin_email: adminEmail,
                p_admin_password: fallbackSecret,
                p_admin_name: adminName,
                p_plan_id: String(localSession.planId || 'starter').toLowerCase(),
                p_short_description: null,
                p_phone: null,
                p_currency: String(localSession.currency || '₹'),
              }
            );

            if (createdData?.success && createdData?.business) {
              resolvedBiz = createdData.business;
            } else {
              const { data: refetchedBiz } = await dbClient
                .from('businesses')
                .select('id, slug, name, store_type, currency')
                .ilike('slug', cleanSlug)
                .maybeSingle();
              if (refetchedBiz) resolvedBiz = refetchedBiz;
            }
          }

          if (resolvedBiz && adminClient) {
            // Find matching staff record (by id, email, or role) and mint a valid staff_sessions token
            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            let staffRow = null;

            if (uuidRegex.test(resolvedStaffId)) {
              const { data: byId } = await adminClient
                .from('staff_records')
                .select('id, role, permissions, name, email, employee_id')
                .eq('business_id', resolvedBiz.id)
                .eq('id', resolvedStaffId)
                .eq('is_active', true)
                .maybeSingle();
              staffRow = byId;
            }

            if (!staffRow && adminEmail) {
              const { data: byEmail } = await adminClient
                .from('staff_records')
                .select('id, role, permissions, name, email, employee_id')
                .eq('business_id', resolvedBiz.id)
                .ilike('email', adminEmail)
                .eq('is_active', true)
                .maybeSingle();
              staffRow = byEmail;
            }

            if (!staffRow) {
              const { data: byRole } = await adminClient
                .from('staff_records')
                .select('id, role, permissions, name, email, employee_id')
                .eq('business_id', resolvedBiz.id)
                .eq('role', role)
                .eq('is_active', true)
                .order('created_at', { ascending: true })
                .limit(1)
                .maybeSingle();
              staffRow = byRole;
            }

            if (!staffRow) {
              const { data: insertedStaff } = await adminClient
                .from('staff_records')
                .insert({
                  business_id: resolvedBiz.id,
                  employee_id: role === 'STORE_ADMIN' ? 'EMP-ADMIN' : 'EMP-STAFF',
                  name: adminName,
                  email: adminEmail,
                  role,
                  permissions: resolvedPermissions,
                  can_give_discount: role === 'STORE_ADMIN',
                  pin_hash: fallbackSecret,
                  password_hash: fallbackSecret,
                  is_active: true,
                })
                .select('id, role, permissions, name, email, employee_id')
                .single();
              staffRow = insertedStaff;
            }

            if (staffRow) {
              resolvedStaffId = staffRow.id;
              if (Array.isArray(staffRow.permissions) && staffRow.permissions.length > 0) {
                resolvedPermissions = staffRow.permissions as ServerStoreSession['permissions'];
              }
              const rawToken = crypto.randomBytes(32).toString('hex');
              const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
              const days = rememberMe ? 30 : 1;
              const expiresIso = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();

              const { error: sessErr } = await adminClient.from('staff_sessions').insert({
                business_id: resolvedBiz.id,
                staff_id: staffRow.id,
                token_hash: tokenHash,
                role: staffRow.role || role,
                expires_at: expiresIso,
              });

              if (!sessErr) {
                resolvedSessionToken = rawToken;
              }
            }
          }
        } catch (autoErr) {
          console.warn('Auto-create store / session fallback warning:', autoErr);
        }
      }

      // If adminClient wasn't available to mint a token directly, try rpc_store_login
      if (!resolvedSessionToken && resolvedBiz) {
        const loginAttempt = await authenticateStoreCredentials(
          resolvedBiz.slug,
          adminEmail,
          fallbackSecret,
          role === 'STORE_ADMIN' ? 'ADMIN' : 'STAFF',
          Boolean(rememberMe)
        );
        if (loginAttempt.success && loginAttempt.session) {
          resolvedSessionToken = loginAttempt.session.sessionToken;
          resolvedStaffId = loginAttempt.session.accountId;
          resolvedPermissions = loginAttempt.session.permissions;
        }
      }

      const session: ServerStoreSession = {
        sessionToken: resolvedSessionToken,
        businessId: resolvedBiz?.id,
        storeSlug: resolvedBiz?.slug || cleanSlug,
        storeName: resolvedBiz?.name || storeName,
        accountId: resolvedStaffId,
        name: adminName,
        username: rawUsername,
        role,
        permissions: resolvedPermissions,
        storeType: resolvedBiz?.store_type === 'FOOD' ? 'FOOD' : 'RETAIL',
        currency: String(resolvedBiz?.currency || localSession.currency || '₹'),
        authenticatedAt: new Date().toISOString(),
        expiresAt: Date.now() + (rememberMe ? 30 * 24 : 12) * 3600 * 1000,
      };
      if (adminClient && ssrClient && session.businessId && resolvedStaffId) {
        try {
          await syncSupabaseAuthForStaff(adminClient, ssrClient, session, resolvedStaffId);
        } catch (syncErr) {
          console.warn('Non-fatal localFallback Supabase Auth sync warning:', syncErr);
        }
      }
      const response = NextResponse.json({
        success: true,
        redirectUrl: role === 'STORE_ADMIN' ? `/shop/${session.storeSlug}/admin` : '/pos/register',
        verifiedRole: role,
        session: sanitizeSessionForClient(session),
      });
      setStoreSessionCookie(response, session, Boolean(rememberMe));
      return response;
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
        await syncSupabaseAuthForStaff(adminClient, ssrClient, session, session.accountId);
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
