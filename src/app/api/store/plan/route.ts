import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import {
  normalizePlanId,
  getPlanDisplayName,
  DEFAULT_PLAN_LIMITS,
  hasFeatureAccess,
  FEATURE_REGISTRY,
  FeatureKey,
} from '@/lib/planAccess';
import { resolveStoreBusiness, resolveSubscriptionLimits } from '@/lib/supabase/storeResolver';
import { readStoreSessionFromRequest } from '@/lib/auth/serverSession';

const PLAN_API_CACHE_TTL_MS = 30_000;
const planApiCache = new Map<string, { ts: number; payload: any }>();

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId') || searchParams.get('storeSlug') || 'oursell';
    const storeSlugParam = searchParams.get('storeSlug') || undefined;
    const bypassCache = searchParams.get('refresh') === '1';

    const cacheKey = (storeSlugParam || storeId).trim().toLowerCase();
    if (!bypassCache) {
      const cached = planApiCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < PLAN_API_CACHE_TTL_MS) {
        return NextResponse.json(cached.payload, {
          headers: { 'Cache-Control': 'private, max-age=30, stale-while-revalidate=60' },
        });
      }
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const clean = storeId.trim();
    const localSess = readStoreSessionFromRequest(request);

    // 1. Resolve business + plan + usage via SECURITY DEFINER RPC first (works without service role key)
    const { data: rpcPlanRes } = await (supabase as any).rpc('rpc_get_store_plan_and_usage', {
      p_store_identifier: storeSlugParam || clean,
    });

    if (rpcPlanRes?.success && rpcPlanRes?.store && rpcPlanRes?.plan) {
      const planId = normalizePlanId(rpcPlanRes.plan.id || rpcPlanRes.plan.tier);
      const defaultLimits = DEFAULT_PLAN_LIMITS[planId];
      const lim = rpcPlanRes.plan.limits || {};
      const staffLimit = Number(lim.staff ?? defaultLimits.staff);
      const outletLimit = lim.outlets !== undefined ? lim.outlets : defaultLimits.outlets;
      const terminalLimit = lim.terminals !== undefined ? lim.terminals : defaultLimits.terminals;
      const productLimit = lim.products !== undefined ? lim.products : defaultLimits.products;

      const staffUsed = Number(rpcPlanRes.usage?.staff ?? 0);
      const outletUsed = Number(rpcPlanRes.usage?.outlets ?? 0);
      const terminalUsed = Number(rpcPlanRes.usage?.terminals ?? 0);
      const productUsed = Number(rpcPlanRes.usage?.products ?? 0);

      const dynamicOverrides: Record<string, boolean> =
        rpcPlanRes.dynamicFeatures && typeof rpcPlanRes.dynamicFeatures === 'object'
          ? rpcPlanRes.dynamicFeatures
          : {};

      const featuresAccess: Record<string, boolean> = {};
      Object.keys(FEATURE_REGISTRY).forEach((k) => {
        featuresAccess[k] = hasFeatureAccess(planId, k as FeatureKey, dynamicOverrides);
      });

      const payload = {
        success: true,
        store: {
          id: rpcPlanRes.store.id,
          slug: rpcPlanRes.store.slug,
          name: rpcPlanRes.store.name,
          category: rpcPlanRes.store.business_category,
          currency: rpcPlanRes.store.currency || '₹',
        },
        plan: {
          id: planId,
          tier: getPlanDisplayName(planId),
          status: rpcPlanRes.plan.status || 'ACTIVE',
          billingCycle: rpcPlanRes.plan.billingCycle || 'MONTHLY',
          monthlyPrice: Number(rpcPlanRes.plan.monthlyPrice ?? 0),
          annualPrice: Number(rpcPlanRes.plan.annualPrice ?? 0),
          currentPeriodEnd: rpcPlanRes.plan.currentPeriodEnd || null,
          limits: {
            staff: staffLimit,
            outlets: outletLimit,
            terminals: terminalLimit,
            products: productLimit,
          },
        },
        usage: {
          staff: {
            used: staffUsed,
            limit: staffLimit,
            remaining: Math.max(0, staffLimit - staffUsed),
            isExceeded: staffUsed >= staffLimit,
          },
          outlets: {
            used: outletUsed,
            limit: outletLimit,
            remaining: outletLimit === null ? null : Math.max(0, outletLimit - outletUsed),
            isExceeded: outletLimit === null ? false : outletUsed >= outletLimit,
          },
          terminals: {
            used: terminalUsed,
            limit: terminalLimit,
            remaining: terminalLimit === null ? null : Math.max(0, terminalLimit - terminalUsed),
            isExceeded: terminalLimit === null ? false : terminalUsed >= terminalLimit,
          },
          products: {
            used: productUsed,
            limit: productLimit,
            remaining: productLimit === null ? null : Math.max(0, productLimit - productUsed),
            isExceeded: productLimit === null ? false : productUsed >= productLimit,
          },
        },
        features: featuresAccess,
      };
      planApiCache.set(cacheKey, { ts: Date.now(), payload });
      if (rpcPlanRes.store.slug) {
        planApiCache.set(String(rpcPlanRes.store.slug).toLowerCase(), { ts: Date.now(), payload });
      }
      return NextResponse.json(payload, {
        headers: { 'Cache-Control': 'private, max-age=30, stale-while-revalidate=60' },
      });
    }

    // Fallback: Resolve business safely (handles UUID, slug, BRD fallback, and anon RLS via RPC)
    const business: any = await resolveStoreBusiness(supabase, clean, storeSlugParam);

    if (!business) {
      if (localSess && localSess.storeSlug.toLowerCase() === clean.toLowerCase()) {
        const planId = normalizePlanId(localSess.planId);
        return NextResponse.json({
          success: true,
          isLocalOnly: true,
          store: { id: localSess.businessId || localSess.accountId, slug: localSess.storeSlug, name: localSess.storeName, currency: localSess.currency || '₹' },
          plan: {
            id: planId,
            tier: getPlanDisplayName(planId),
            status: 'ACTIVE',
            limits: DEFAULT_PLAN_LIMITS[planId],
          },
        });
      }
      return NextResponse.json({ success: false, error: `Store "${storeId}" not found` }, { status: 404 });
    }

    // 2. Resolve active subscription + authoritative limits
    let fallbackSessPlan = localSess?.planId;
    if (!fallbackSessPlan && localSess?.sessionToken) {
      try {
        const { data: verified } = await (supabase as any).rpc('rpc_verify_staff_session', {
          p_session_token: localSess.sessionToken,
        });
        const row = Array.isArray(verified) ? verified[0] : null;
        if (row?.plan_id) fallbackSessPlan = row.plan_id;
      } catch {
        // Non-fatal
      }
    }

    const resolvedSub = await resolveSubscriptionLimits(supabase, business.id, fallbackSessPlan);
    const planId = resolvedSub.planId;
    const staffLimit = resolvedSub.staffLimit;
    const outletLimit = resolvedSub.outletLimit;
    const terminalLimit = resolvedSub.terminalLimit;
    const productLimit = resolvedSub.productLimit;

    // 3. Count live resource usage
    const [staffRes, outletRes, terminalRes, productRes] = await Promise.all([
      (supabase as any)
        .from('staff_records')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', business.id)
        .eq('is_active', true),
      (supabase as any)
        .from('outlets')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', business.id)
        .eq('is_active', true),
      (supabase as any)
        .from('pos_terminals')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', business.id)
        .eq('is_active', true),
      (supabase as any)
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', business.id)
        .eq('is_active', true),
    ]);

    const staffUsed = staffRes.count ?? 0;
    const outletUsed = outletRes.count ?? 0;
    const terminalUsed = terminalRes.count ?? 0;
    const productUsed = productRes.count ?? 0;

    // 4. Fetch dynamic plan features if configured in DB
    const { data: dbFeatures } = await (supabase as any)
      .from('plan_features')
      .select('feature_key, is_enabled')
      .eq('plan_id', planId);

    const dynamicOverrides: Record<string, boolean> = {};
    if (dbFeatures && Array.isArray(dbFeatures)) {
      dbFeatures.forEach((f: any) => {
        dynamicOverrides[f.feature_key] = f.is_enabled;
      });
    }

    // Build features capability map
    const featuresAccess: Record<string, boolean> = {};
    Object.keys(FEATURE_REGISTRY).forEach((k) => {
      featuresAccess[k] = hasFeatureAccess(planId, k as FeatureKey, dynamicOverrides);
    });

    return NextResponse.json({
      success: true,
      store: {
        id: business.id,
        slug: business.slug,
        name: business.name,
        category: business.business_category,
        currency: business.currency || '₹',
      },
      plan: {
        id: planId,
        tier: resolvedSub.planTier,
        status: resolvedSub.status,
        billingCycle: resolvedSub.billingCycle,
        monthlyPrice: resolvedSub.monthlyPrice,
        annualPrice: resolvedSub.annualPrice,
        currentPeriodEnd: resolvedSub.currentPeriodEnd,
        limits: {
          staff: staffLimit,
          outlets: outletLimit,
          terminals: terminalLimit,
          products: productLimit,
        },
      },
      usage: {
        staff: {
          used: staffUsed,
          limit: staffLimit,
          remaining: Math.max(0, staffLimit - staffUsed),
          isExceeded: staffUsed >= staffLimit,
        },
        outlets: {
          used: outletUsed,
          limit: outletLimit,
          remaining: outletLimit === null ? null : Math.max(0, outletLimit - outletUsed),
          isExceeded: outletLimit === null ? false : outletUsed >= outletLimit,
        },
        terminals: {
          used: terminalUsed,
          limit: terminalLimit,
          remaining: terminalLimit === null ? null : Math.max(0, terminalLimit - terminalUsed),
          isExceeded: terminalLimit === null ? false : terminalUsed >= terminalLimit,
        },
        products: {
          used: productUsed,
          limit: productLimit,
          remaining: productLimit === null ? null : Math.max(0, productLimit - productUsed),
          isExceeded: productLimit === null ? false : productUsed >= productLimit,
        },
      },
      features: featuresAccess,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
