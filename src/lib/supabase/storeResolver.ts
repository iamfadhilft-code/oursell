import { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_PLAN_LIMITS,
  getPlanDisplayName,
  normalizePlanId,
  PLAN_PRICING,
  PlanId,
} from '@/lib/planAccess';

export function isUuid(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
}

export interface PlanLimitInfo {
  planTier: string;
  planId: string;
  staffLimit: number;
  outletLimit: number | null;
  terminalLimit: number | null;
  productLimit: number | null;
}

export interface ResolvedStoreInfo {
  businessId: string;
  storeSlug: string;
  storeName: string;
  limits: PlanLimitInfo;
}

export interface ResolveStoreOptions {
  fallbackSlug?: string;
  fallbackName?: string;
  autoProvision?: boolean;
}

/**
 * Safely queries the businesses table without triggering PostgreSQL 22P02 UUID syntax errors.
 */
export async function findBusinessRecord(
  supabase: SupabaseClient | any,
  identifier: string
) {
  if (!supabase || !identifier) return null;
  const clean = identifier.trim();
  if (!clean) return null;

  let query = supabase.from('businesses').select('*');
  if (isUuid(clean)) {
    query = query.eq('id', clean);
  } else {
    query = query.ilike('slug', clean);
  }

  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error('Supabase store lookup error:', error);
    throw error;
  }

  if (data) return data;

  // Fallback: match by exact store name (case-insensitive) when caller passes display name (e.g. "recabit" vs "brd-1361")
  if (!isUuid(clean)) {
    const { data: byName } = await supabase
      .from('businesses')
      .select('*')
      .ilike('name', clean)
      .limit(1)
      .maybeSingle();
    if (byName) return byName;
  }

  // Fallback for anon server client when businesses table RLS blocks direct SELECT:
  // use SECURITY DEFINER RPCs to resolve active store metadata safely.
  try {
    const { data: rpcPlan } = await (supabase as any).rpc('rpc_get_store_plan_and_usage', {
      p_store_identifier: clean,
    });
    if (rpcPlan?.success && rpcPlan?.store?.id) {
      return {
        id: rpcPlan.store.id,
        slug: rpcPlan.store.slug,
        name: rpcPlan.store.name,
        business_category: rpcPlan.store.business_category || 'General Retail',
        currency: rpcPlan.store.currency || '₹',
        is_active: true,
      };
    }
  } catch {
    // Non-fatal fallback
  }

  if (!isUuid(clean)) {
    try {
      const { data: sf } = await (supabase as any).rpc('rpc_get_public_storefront', {
        p_store_slug: clean.toLowerCase(),
      });
      if (sf?.found && sf?.store?.id) {
        return {
          id: sf.store.id,
          slug: sf.store.slug,
          name: sf.store.name,
          logo_url: sf.store.logoUrl || null,
          business_category: sf.store.category || 'General Retail',
          store_type: sf.store.storeType || 'RETAIL',
          currency: sf.store.currency || '₹',
          contact_email: sf.store.contactEmail || null,
          contact_phone: sf.store.contactPhone || null,
          is_active: true,
        };
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return null;
}

/**
 * Resolves a store business record using identifier, fallback slug, or brand code fallback.
 */
export async function resolveStoreBusiness(
  supabase: SupabaseClient | any,
  storeIdentifier: string,
  fallbackSlug?: string
) {
  if (!supabase || !storeIdentifier) return null;
  const clean = storeIdentifier.trim();
  if (!clean) return null;

  let business = await findBusinessRecord(supabase, clean);
  if (!business && fallbackSlug) {
    const fb = fallbackSlug.trim();
    if (fb && fb.toLowerCase() !== clean.toLowerCase()) {
      business = await findBusinessRecord(supabase, fb);
    }
  }
  if (!business && clean.toLowerCase().startsWith('brd-')) {
    business = await findBusinessRecord(supabase, 'oursell');
  }
  return business;
}

/**
 * Resolves a store's business record and subscription limits securely across multi-tenant identifiers.
 * Handles UUIDs, slugs (e.g. "oursell"), and brand codes (e.g. "BRD-9896").
 */
export async function resolveStoreBusinessAndSubscription(
  supabase: SupabaseClient | any,
  storeIdentifier: string,
  options?: ResolveStoreOptions
): Promise<ResolvedStoreInfo | null> {
  if (!supabase || !storeIdentifier) return null;

  const clean = storeIdentifier.trim();
  if (!clean) return null;

  // 1. Try finding business by primary identifier (UUID or slug)
  let business = await findBusinessRecord(supabase, clean);

  // 2. If not found, try fallbackSlug (e.g., if storeId is BRD-9896 and storeSlug is 'oursell')
  if (!business && options?.fallbackSlug) {
    const fb = options.fallbackSlug.trim();
    if (fb && fb.toLowerCase() !== clean.toLowerCase()) {
      business = await findBusinessRecord(supabase, fb);
    }
  }

  // 3. If still not found and clean looks like a brand code (e.g., BRD-9896), try checking 'oursell' fallback
  if (!business && clean.toLowerCase().startsWith('brd-')) {
    business = await findBusinessRecord(supabase, 'oursell');
  }

  // 4. Do not create new shops automatically unless explicitly opted in (autoProvision === true)
  if (!business && options?.autoProvision === true) {
    const cleanSlug = clean.toLowerCase();
    const bizName = options?.fallbackName?.trim() || `Store ${clean.toUpperCase()}`;

    try {
      const { data: newBiz, error: createError } = await supabase
        .from('businesses')
        .insert({
          slug: cleanSlug,
          name: bizName,
          owner_name: 'Store Administrator',
          contact_email: `${cleanSlug}@oursell.app`,
          currency: '₹',
          tax_rate_default: 5.0,
          outlet_count: 1,
          terminal_count: 2,
          is_active: true,
          registration_status: 'ACTIVE',
        })
        .select('*')
        .maybeSingle();

      if (!createError && newBiz) {
        business = newBiz;

        // Seed default active starter subscription
        await supabase.from('subscriptions').insert({
          business_id: newBiz.id,
          plan_tier: 'Starter',
          plan_id: 'starter',
          status: 'ACTIVE',
          billing_cycle: 'MONTHLY',
          monthly_price: 0,
          staff_limit: 3,
          outlet_limit: 2,
          terminal_limit: 4,
          product_limit: 1000,
        });
      }
    } catch (provisionErr) {
      console.warn('Auto-provisioning business notice:', provisionErr);
    }
  }

  if (!business) {
    return null;
  }

  // 5. Resolve active subscription + authoritative plan limits
  const resolved = await resolveSubscriptionLimits(supabase, business.id);

  return {
    businessId: business.id,
    storeSlug: business.slug,
    storeName: business.name,
    limits: {
      planTier: resolved.planTier,
      planId: resolved.planId,
      staffLimit: resolved.staffLimit,
      outletLimit: resolved.outletLimit,
      terminalLimit: resolved.terminalLimit,
      productLimit: resolved.productLimit,
    },
  };
}

export interface ResolvedSubscriptionDetails {
  subscription: any | null;
  planId: PlanId;
  planTier: string;
  status: string;
  billingCycle: string;
  monthlyPrice: number;
  annualPrice: number;
  currentPeriodEnd: string | null;
  staffLimit: number;
  outletLimit: number | null;
  terminalLimit: number | null;
  productLimit: number | null;
}

/**
 * Resolves a store's subscription and authoritative limits from `subscriptions` + `pricing_plans` + `DEFAULT_PLAN_LIMITS`.
 * Prevents stale table defaults (e.g. staff_limit=3 on Starter or Enterprise) from overriding the assigned plan.
 */
export async function resolveSubscriptionLimits(
  supabase: SupabaseClient | any,
  businessId: string,
  fallbackPlanInput?: string | null
): Promise<ResolvedSubscriptionDetails> {
  // Primary path: SECURITY DEFINER RPC bypasses anon RLS on subscriptions and counts real usage
  try {
    const { data: rpcRes } = await (supabase as any).rpc('rpc_get_store_plan_and_usage', {
      p_store_identifier: businessId,
    });
    if (rpcRes?.success && rpcRes?.plan) {
      const planId = normalizePlanId(rpcRes.plan.id || rpcRes.plan.tier || fallbackPlanInput);
      const defaultLimits = DEFAULT_PLAN_LIMITS[planId];
      const defaultPricing = PLAN_PRICING[planId];
      const lim = rpcRes.plan.limits || {};
      return {
        subscription: rpcRes.plan,
        planId,
        planTier: getPlanDisplayName(planId),
        status: rpcRes.plan.status || 'ACTIVE',
        billingCycle: rpcRes.plan.billingCycle || 'MONTHLY',
        monthlyPrice:
          rpcRes.plan.monthlyPrice !== undefined ? Number(rpcRes.plan.monthlyPrice) : defaultPricing.monthly,
        annualPrice:
          rpcRes.plan.annualPrice !== undefined ? Number(rpcRes.plan.annualPrice) : defaultPricing.annual,
        currentPeriodEnd: rpcRes.plan.currentPeriodEnd || null,
        staffLimit: Number(lim.staff ?? defaultLimits.staff),
        outletLimit: lim.outlets !== undefined ? lim.outlets : defaultLimits.outlets,
        terminalLimit: lim.terminals !== undefined ? lim.terminals : defaultLimits.terminals,
        productLimit: lim.products !== undefined ? lim.products : defaultLimits.products,
      };
    }
  } catch {
    // Fallback to direct table queries when RPC is unavailable
  }

  const { data: sub } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('business_id', businessId)
    .eq('status', 'ACTIVE')
    .maybeSingle();

  const planId = normalizePlanId(sub?.plan_id || sub?.plan_tier || fallbackPlanInput);
  const defaultLimits = DEFAULT_PLAN_LIMITS[planId];
  const defaultPricing = PLAN_PRICING[planId];

  const { data: planConfig } = await supabase
    .from('pricing_plans')
    .select('name, staff_limit, outlet_limit, terminal_limit, product_limit, monthly_price, annual_price')
    .eq('id', planId)
    .maybeSingle();

  const staffLimit = Number(planConfig?.staff_limit ?? defaultLimits.staff);
  const outletLimit =
    planConfig && planConfig.outlet_limit !== undefined ? planConfig.outlet_limit : defaultLimits.outlets;
  const terminalLimit =
    planConfig && planConfig.terminal_limit !== undefined ? planConfig.terminal_limit : defaultLimits.terminals;
  const productLimit =
    planConfig && planConfig.product_limit !== undefined ? planConfig.product_limit : defaultLimits.products;

  const monthlyPrice =
    planConfig?.monthly_price !== undefined && planConfig?.monthly_price !== null
      ? Number(planConfig.monthly_price)
      : sub?.monthly_price
      ? Number(sub.monthly_price)
      : defaultPricing.monthly;

  const annualPrice =
    planConfig?.annual_price !== undefined && planConfig?.annual_price !== null
      ? Number(planConfig.annual_price)
      : sub?.annual_price
      ? Number(sub.annual_price)
      : defaultPricing.annual;

  return {
    subscription: sub || null,
    planId,
    planTier: getPlanDisplayName(planId),
    status: sub?.status || 'ACTIVE',
    billingCycle: sub?.billing_cycle || 'MONTHLY',
    monthlyPrice,
    annualPrice,
    currentPeriodEnd: sub?.current_period_end || null,
    staffLimit,
    outletLimit,
    terminalLimit,
    productLimit,
  };
}
