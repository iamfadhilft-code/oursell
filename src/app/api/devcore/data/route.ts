import { NextRequest, NextResponse } from 'next/server';
import { requireDevCoreSession } from '@/lib/auth/serverSession';
import { getSupabaseAdminClient, createSupabasePublicServerClient } from '@/lib/supabase/server';
import { hashPassword } from '@/utils/cryptoUtils';

const DEVCORE_CACHE_TTL_MS = 15_000;
let devCoreCache: { ts: number; payload: any } | null = null;

function invalidateDevCoreCache() {
  devCoreCache = null;
}

export async function GET(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const forceFresh = new URL(request.url).searchParams.get('fresh') === '1';
  if (!forceFresh && devCoreCache && Date.now() - devCoreCache.ts < DEVCORE_CACHE_TTL_MS) {
    return NextResponse.json({ ...devCoreCache.payload, cached: true });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      {
        success: false,
        code: 'CONFIGURATION_ERROR',
        error: 'SUPABASE_SERVICE_ROLE_KEY is required on the server for DevCore data queries.',
      },
      { status: 503 }
    );
  }

  try {
    const [
      bizRes,
      subsRes,
      appsRes,
      inboxRes,
      usersRes,
      rolesRes,
      logsRes,
      settingsRes,
      plansRes,
      enqRes,
      quotasRes,
      invoicesRes,
      productsRes,
      staffRes,
    ] = await Promise.all([
      supabase.from('businesses').select('*').order('created_at', { ascending: false }),
      supabase.from('subscriptions').select('*'),
      supabase.from('brand_applications').select('*').order('applied_at', { ascending: false }),
      supabase.from('support_inbox').select('*').order('created_at', { ascending: false }),
      supabase.from('dev_core_users').select('id, name, username, email, role, permissions, is_permanent, is_active, must_change_password, last_login_at, created_at').order('created_at', { ascending: false }),
      supabase.from('dev_core_roles').select('*').order('created_at', { ascending: true }),
      supabase.from('dev_core_audit_logs').select('*').order('timestamp', { ascending: false }).limit(100),
      supabase.from('system_settings').select('*').order('key', { ascending: true }),
      supabase.from('pricing_plans').select('*').order('sort_order', { ascending: true }),
      supabase.from('plan_enquiries').select('*').order('created_at', { ascending: false }),
      supabase.from('store_storage_quotas').select('*'),
      supabase.from('invoices').select('id, business_id, grand_total, tax_amount, payment_method, order_status, created_at').order('created_at', { ascending: false }).limit(500),
      supabase.from('products').select('id, business_id', { count: 'exact' }),
      supabase.from('staff_records').select('id, business_id', { count: 'exact' }),
    ]);

    const payload = {
      success: true,
      businesses: bizRes.data || [],
      subscriptions: subsRes.data || [],
      applications: appsRes.data || [],
      supportInbox: inboxRes.data || [],
      users: usersRes.data || [],
      roles: rolesRes.data || [],
      auditLogs: logsRes.data || [],
      systemSettings: settingsRes.data || [],
      pricingPlans: plansRes.data || [],
      planEnquiries: enqRes.data || [],
      storageQuotas: quotasRes.data || [],
      invoices: invoicesRes.data || [],
      totalProducts: productsRes.count || (productsRes.data || []).length,
      totalStaff: staffRes.count || (staffRes.data || []).length,
      productRows: productsRes.data || [],
      staffRows: staffRes.data || [],
    };
    devCoreCache = { ts: Date.now(), payload };

    return NextResponse.json(payload);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to load DevCore snapshot' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  devCoreCache = null;
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const adminSupabase = getSupabaseAdminClient();
  const rpcSupabase = adminSupabase || createSupabasePublicServerClient();
  if (!rpcSupabase) {
    return NextResponse.json(
      {
        success: false,
        code: 'CONFIGURATION_ERROR',
        error: 'Supabase is not configured on the server.',
      },
      { status: 503 }
    );
  }

  const ipAddress = request.headers.get('x-forwarded-for') || '127.0.0.1';

  const logAudit = async (
    action: string,
    targetEntity: string,
    targetId: string | null,
    details: Record<string, any>,
    severity: 'INFO' | 'WARNING' | 'CRITICAL' = 'INFO'
  ) => {
    if (!adminSupabase) return;
    await adminSupabase.from('dev_core_audit_logs').insert({
      actor: guard.user!.username,
      actor_role: guard.user!.role,
      action,
      target_entity: targetEntity,
      target_id: targetId,
      details,
      ip_address: ipAddress,
      severity,
    });
  };

  try {
    const body = await request.json();
    const { action, payload = {} } = body;

    if (action === 'delete_store') {
      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const rawBizId = String(payload.businessId || '').trim();
      const rawStoreId = String(payload.storeId || '').trim();
      const storeIdentifier = (uuidRe.test(rawBizId) ? rawBizId : rawStoreId || rawBizId).trim();
      if (!storeIdentifier || storeIdentifier.toLowerCase() === 'devcore') {
        return NextResponse.json(
          { success: false, error: 'Invalid or protected store identifier.' },
          { status: 400 }
        );
      }

      // 1. Try SECURITY DEFINER RPC first (works even without SUPABASE_SERVICE_ROLE_KEY)
      // Resolve slug -> UUID first so existing DB deployments of rpc_delete_store_completely
      // always enter the UUID branch and never hit unassigned RECORD errors.
      let rpcTargetIdentifier = storeIdentifier;
      if (!uuidRe.test(rpcTargetIdentifier)) {
        try {
          const { data: bizLookup } = await (rpcSupabase as any)
            .from('businesses')
            .select('id')
            .ilike('slug', rpcTargetIdentifier)
            .maybeSingle();
          if (bizLookup?.id) {
            rpcTargetIdentifier = bizLookup.id;
          } else {
            return NextResponse.json({
              success: true,
              alreadyDeleted: true,
              message: 'Store already removed from database.',
            });
          }
        } catch {
          // Proceed with original identifier if lookup fails
        }
      }

      let rpcDeleteError: string | null = null;
      try {
        const { data: rpcRes, error: rpcErr } = await (rpcSupabase as any).rpc('rpc_delete_store_completely', {
          p_store_identifier: rpcTargetIdentifier,
          p_actor: guard.user.username,
        });
        if (!rpcErr && rpcRes?.success) {
          return NextResponse.json(rpcRes);
        }
        if (rpcErr) {
          rpcDeleteError = rpcErr.message || 'RPC delete failed';
        } else if (rpcRes?.error) {
          rpcDeleteError = String(rpcRes.error);
        }
      } catch (err: any) {
        rpcDeleteError = err?.message || 'RPC delete failed';
      }

      if (!adminSupabase) {
        return NextResponse.json(
          {
            success: false,
            code: 'CONFIGURATION_ERROR',
            error: rpcDeleteError
              ? `Store delete RPC failed: ${rpcDeleteError}`
              : 'SUPABASE_SERVICE_ROLE_KEY is required on the server for DevCore mutations (or apply rpc_delete_store_completely migration).',
          },
          { status: 503 }
        );
      }
      const supabase = adminSupabase;

      // 2. Direct admin deletion in FK dependency order
      const isUuid = uuidRe.test(storeIdentifier);
      const bizQuery = supabase.from('businesses').select('id, slug, name, contact_email');
      const { data: biz } = isUuid
        ? await bizQuery.eq('id', storeIdentifier).maybeSingle()
        : await bizQuery.ilike('slug', storeIdentifier).maybeSingle();

      if (!biz) {
        return NextResponse.json({ success: true, alreadyDeleted: true });
      }

      const businessId = biz.id;
      const childTables = [
        'order_alarms',
        'order_payments',
        'order_status_history',
        'order_push_subscriptions',
        'customer_orders',
        'inventory_movements',
        'stock_movements',
        'refunds',
        'invoice_items',
        'payments',
        'invoices',
        'customer_credit_ledger',
        'customers',
        'barcode_print_logs',
        'barcode_records',
        'product_variants',
        'products',
        'categories',
        'purchase_orders',
        'suppliers',
        'store_expenses',
        'held_carts',
        'shifts',
        'promotions',
        'store_tables',
        'store_customization_drafts',
        'store_customizations',
        'store_settings',
        'enterprise_settings',
        'subscription_events',
        'subscriptions',
        'store_storage_quotas',
        'storage_files',
        'shop_storage_usage',
        'media_assets',
        'notifications',
        'notification_preferences',
        'calls',
        'messages',
        'conversations',
        'ollie_conversations',
        'retention_logs',
        'retention_policies',
        'user_presence',
        'pos_terminals',
        'outlets',
        'staff_sessions',
        'store_memberships',
        'staff_records',
        'support_inbox',
      ];

      for (const table of childTables) {
        await (supabase as any).from(table).delete().eq('business_id', businessId);
      }

      await supabase.from('brand_applications').delete().eq('assigned_business_id', businessId);
      if (biz.contact_email) {
        await supabase.from('brand_applications').delete().ilike('email', biz.contact_email);
      }

      const { error: delBizErr } = await supabase.from('businesses').delete().eq('id', businessId);
      if (delBizErr) throw delBizErr;

      await logAudit('STORE_DELETED', 'BRAND', businessId, { slug: biz.slug, name: biz.name }, 'WARNING');
      return NextResponse.json({
        success: true,
        deletedBusinessId: businessId,
        deletedSlug: biz.slug,
        deletedName: biz.name,
      });
    }

    if (!adminSupabase) {
      return NextResponse.json(
        {
          success: false,
          code: 'CONFIGURATION_ERROR',
          error: 'SUPABASE_SERVICE_ROLE_KEY is required on the server for DevCore mutations.',
        },
        { status: 503 }
      );
    }
    const supabase = adminSupabase;

    if (action === 'toggle_store_status') {
      const businessId = String(payload.businessId || '');
      const status = String(payload.status || 'ACTIVE').toUpperCase();
      const isActive = status === 'ACTIVE';

      const { error } = await supabase
        .from('businesses')
        .update({
          is_active: isActive,
          registration_status: isActive ? 'ACTIVE' : 'SUSPENDED',
          ...(isActive ? { is_public: true } : {}),
        })
        .eq('id', businessId);
      if (error) throw error;

      if (isActive) {
        try {
          await (supabase as any).rpc('rpc_ensure_store_built', { p_business_id: businessId });
        } catch {
          // Safe fallback if migration hasn't been applied yet
        }
      }

      await logAudit('STORE_STATUS_UPDATED', 'BRAND', businessId, { status, storeBuilt: isActive }, isActive ? 'INFO' : 'WARNING');
      return NextResponse.json({ success: true, storeBuilt: isActive });
    }

    if (action === 'create_store') {
      const slug = String(payload.slug || payload.username || '').trim().toLowerCase();
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_create_store_record', {
        p_name: String(payload.brandName || '').trim(),
        p_slug: slug,
        p_category: String(payload.businessCategory || 'Supermarket'),
        p_admin_email: String(payload.email || '').trim().toLowerCase(),
        p_admin_password: String(payload.password || ''),
        p_admin_name: String(payload.ownerName || 'Store Administrator').trim(),
        p_plan_id: String(payload.planId || 'starter'),
        p_short_description: payload.businessAddress || `${payload.businessCategory || 'Retail'} Store`,
        p_phone: String(payload.phone || ''),
        p_currency: '₹',
      });
      if (rpcErr) throw rpcErr;
      if (!(rpcRes as any)?.success) {
        return NextResponse.json({ success: false, error: (rpcRes as any)?.error || 'Create store failed' }, { status: 400 });
      }
      const bizId = (rpcRes as any).business?.id;
      if (bizId) {
        await supabase.from('businesses').update({
          legal_name: payload.legalName || payload.brandName,
          gstin: payload.gstin || null,
          address: payload.businessAddress || null,
          outlet_count: Number(payload.outletCount || 1),
          terminal_count: Number(payload.terminalCount || 2),
        }).eq('id', bizId);
      }
      await logAudit('CREATE_STORE', 'BRAND', bizId || slug, { brandName: payload.brandName, slug }, 'INFO');
      return NextResponse.json({ success: true, business: (rpcRes as any).business });
    }

    if (action === 'update_store') {
      const businessId = String(payload.businessId || '');
      const patch: Record<string, any> = {};
      if (payload.name !== undefined) patch.name = String(payload.name).trim();
      if (payload.legalName !== undefined) patch.legal_name = String(payload.legalName).trim();
      if (payload.businessCategory !== undefined) patch.business_category = String(payload.businessCategory);
      if (payload.ownerName !== undefined) patch.owner_name = String(payload.ownerName).trim();
      if (payload.email !== undefined) patch.contact_email = String(payload.email).trim().toLowerCase();
      if (payload.phone !== undefined) patch.contact_phone = String(payload.phone).trim();
      if (payload.address !== undefined) patch.address = String(payload.address).trim();
      if (payload.gstin !== undefined) patch.gstin = String(payload.gstin).trim();
      if (payload.outletCount !== undefined) patch.outlet_count = Number(payload.outletCount);
      if (payload.terminalCount !== undefined) patch.terminal_count = Number(payload.terminalCount);

      const { error } = await (supabase as any).from('businesses').update(patch).eq('id', businessId);
      if (error) throw error;
      await logAudit('UPDATE_STORE', 'BRAND', businessId, patch, 'INFO');
      return NextResponse.json({ success: true });
    }

    if (action === 'review_application') {
      const appId = String(payload.appId || '');
      const decision = String(payload.decision || 'REJECTED').toUpperCase();
      const { data: app, error: appErr } = await supabase
        .from('brand_applications')
        .select('*')
        .eq('id', appId)
        .single();
      if (appErr || !app) {
        return NextResponse.json({ success: false, error: 'Application not found' }, { status: 404 });
      }

      if (decision === 'APPROVED') {
        const slug = app.requested_username.toLowerCase().replace(/[^a-z0-9-]/g, '-');
        const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_create_store_record', {
          p_name: app.brand_name,
          p_slug: slug,
          p_category: app.business_category || 'Supermarket',
          p_admin_email: app.email,
          p_admin_password: String(payload.initialPassword || 'Oursell@2026'),
          p_admin_name: app.owner_name,
          p_plan_id: 'starter',
          p_short_description: app.business_address || `${app.business_category || 'Retail'} Store`,
          p_phone: app.phone || '',
          p_currency: '₹',
        });
        if (rpcErr) throw rpcErr;
        if (!(rpcRes as any)?.success) {
          return NextResponse.json({ success: false, error: (rpcRes as any)?.error || 'Approval store creation failed' }, { status: 400 });
        }
        const assignedBizId = (rpcRes as any).business?.id || null;
        await supabase
          .from('brand_applications')
          .update({
            status: 'APPROVED',
            reviewed_by: guard.user.username,
            reviewed_at: new Date().toISOString(),
            assigned_business_id: assignedBizId,
          })
          .eq('id', appId);

        await logAudit('APPROVE_BRAND_APPLICATION', 'APPLICATION', appId, { brandName: app.brand_name, slug }, 'INFO');
        return NextResponse.json({ success: true, business: (rpcRes as any).business });
      }

      const { error: rejErr } = await supabase
        .from('brand_applications')
        .update({
          status: 'REJECTED',
          rejection_reason: payload.reason || 'Rejected by platform administrator',
          reviewed_by: guard.user.username,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', appId);
      if (rejErr) throw rejErr;
      await logAudit('REJECT_BRAND_APPLICATION', 'APPLICATION', appId, { reason: payload.reason }, 'WARNING');
      return NextResponse.json({ success: true });
    }

    if (action === 'update_ticket') {
      const id = String(payload.id || '');
      const patch: Record<string, any> = {};
      if (payload.status !== undefined) patch.status = String(payload.status);
      if (payload.priority !== undefined) patch.priority = String(payload.priority);
      if (payload.replies !== undefined) patch.replies = payload.replies;
      const { error } = await (supabase as any).from('support_inbox').update(patch).eq('id', id);
      if (error) throw error;
      await logAudit('UPDATE_SUPPORT_TICKET', 'SUPPORT', id, patch, 'INFO');
      return NextResponse.json({ success: true });
    }

    if (action === 'create_admin_user') {
      const { hash, salt } = await hashPassword(String(payload.password || 'Oursell@2026'));
      const { data, error } = await supabase
        .from('dev_core_users')
        .insert({
          name: String(payload.name || '').trim(),
          username: String(payload.username || '').trim().toLowerCase(),
          email: String(payload.email || '').trim().toLowerCase(),
          password_hash: hash,
          salt,
          role: String(payload.role || 'SUPER_ADMIN'),
          permissions: Array.isArray(payload.permissions) ? payload.permissions : ['all'],
          is_active: true,
          is_permanent: false,
          must_change_password: true,
        })
        .select('id, name, username, email, role, permissions, is_active, is_permanent, created_at')
        .single();
      if (error) throw error;
      await logAudit('CREATE_ADMIN_USER', 'USER', data.id, { username: data.username, role: data.role }, 'INFO');
      return NextResponse.json({ success: true, data });
    }

    if (action === 'toggle_admin_user') {
      const id = String(payload.id || '');
      const { data: target } = await supabase.from('dev_core_users').select('is_permanent, username').eq('id', id).single();
      if (target?.is_permanent) {
        return NextResponse.json({ success: false, error: 'Root permanent administrator cannot be disabled.' }, { status: 403 });
      }
      const { error } = await supabase.from('dev_core_users').update({ is_active: Boolean(payload.isActive) }).eq('id', id);
      if (error) throw error;
      await logAudit('TOGGLE_ADMIN_USER', 'USER', id, { isActive: Boolean(payload.isActive) }, 'WARNING');
      return NextResponse.json({ success: true });
    }

    if (action === 'save_role') {
      const roleId = String(payload.id || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      const { data, error } = await supabase
        .from('dev_core_roles')
        .upsert(
          {
            id: roleId,
            name: String(payload.name || roleId).trim(),
            description: payload.description || '',
            permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
            is_system: Boolean(payload.isSystem),
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      if (error) throw error;
      await logAudit('SAVE_ROLE', 'SYSTEM', roleId, { permissions: data.permissions }, 'INFO');
      return NextResponse.json({ success: true, data });
    }

    if (action === 'delete_role') {
      const roleId = String(payload.id || '');
      const { data: role } = await supabase.from('dev_core_roles').select('is_system').eq('id', roleId).maybeSingle();
      if (role?.is_system) {
        return NextResponse.json({ success: false, error: 'System roles cannot be deleted.' }, { status: 403 });
      }
      const { error } = await supabase.from('dev_core_roles').delete().eq('id', roleId);
      if (error) throw error;
      await logAudit('DELETE_ROLE', 'SYSTEM', roleId, {}, 'WARNING');
      return NextResponse.json({ success: true });
    }

    if (action === 'update_system_setting') {
      const key = String(payload.key || '').trim();
      const { error } = await supabase
        .from('system_settings')
        .upsert(
          {
            key,
            value: payload.value,
            category: payload.category || 'GENERAL',
            label: payload.label || key,
            description: payload.description || null,
            updated_by: guard.user.username,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );
      if (error) throw error;
      await logAudit('UPDATE_SYSTEM_SETTING', 'SYSTEM', key, { value: payload.value }, 'INFO');
      return NextResponse.json({ success: true });
    }

    if (action === 'update_storage_quota') {
      const businessId = String(payload.businessId || '');
      const { error } = await supabase
        .from('store_storage_quotas')
        .upsert(
          {
            business_id: businessId,
            storage_limit_mb: Number(payload.storageLimitMb || 1024),
            backup_status: String(payload.backupStatus || 'HEALTHY'),
            last_backup_at: payload.triggerBackup ? new Date().toISOString() : undefined,
          },
          { onConflict: 'business_id' }
        );
      if (error) throw error;
      await logAudit('UPDATE_STORAGE_QUOTA', 'BRAND', businessId, payload, 'INFO');
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'DevCore action failed' }, { status: 500 });
  }
}
