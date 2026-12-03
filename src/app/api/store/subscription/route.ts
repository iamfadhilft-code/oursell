import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { normalizePlanId, DEFAULT_PLAN_LIMITS, PLAN_PRICING, getPlanDisplayName } from '@/lib/planAccess';
import { resolveStoreBusiness } from '@/lib/supabase/storeResolver';
import { readStoreSessionFromRequest } from '@/lib/auth/serverSession';

/**
 * GET: Retrieve store subscription details and history
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId') || searchParams.get('storeSlug') || 'oursell';
    const storeSlugParam = searchParams.get('storeSlug') || undefined;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const business = await resolveStoreBusiness(supabase, storeId, storeSlugParam);

    const localSess = readStoreSessionFromRequest(request);
    if (!business) {
      if (localSess && localSess.storeSlug.toLowerCase() === storeId.trim().toLowerCase()) {
        const planId = normalizePlanId(localSess.planId);
        return NextResponse.json({
          success: true,
          isLocalOnly: true,
          store: { id: localSess.businessId || localSess.accountId, slug: localSess.storeSlug, name: localSess.storeName, currency: localSess.currency || '₹' },
          subscription: { plan_id: planId, plan_name: getPlanDisplayName(planId), status: 'ACTIVE' },
          events: [],
        });
      }
      return NextResponse.json({ success: false, error: `Store "${storeId}" not found` }, { status: 404 });
    }

    const { data: sub } = await (supabase as any)
      .from('subscriptions')
      .select('*')
      .eq('business_id', business.id)
      .maybeSingle();

    const { data: events } = await (supabase as any)
      .from('subscription_events')
      .select('*')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false })
      .limit(20);

    let resolvedPlan = sub?.plan_id || sub?.plan_tier;
    if (!resolvedPlan && localSess?.sessionToken) {
      try {
        const { data: verified } = await (supabase as any).rpc('rpc_verify_staff_session', {
          p_session_token: localSess.sessionToken,
        });
        const row = Array.isArray(verified) ? verified[0] : null;
        if (row?.plan_id) resolvedPlan = row.plan_id;
      } catch {
        // Non-fatal
      }
    }
    const planId = normalizePlanId(resolvedPlan || localSess?.planId);

    return NextResponse.json({
      success: true,
      store: business,
      subscription: {
        ...sub,
        plan_id: planId,
        plan_name: getPlanDisplayName(planId),
      },
      events: events || [],
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

/**
 * POST: Upgrade / change store plan
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { storeId, storeSlug, targetPlanId, billingCycle = 'MONTHLY', actorName = 'Store Owner', reason } = body;

    if (!storeId || !targetPlanId) {
      return NextResponse.json({ success: false, error: 'Store ID and target plan required' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const targetPlan = normalizePlanId(targetPlanId);
    const business = await resolveStoreBusiness(supabase, storeId, storeSlug);

    if (!business) {
      return NextResponse.json({ success: false, error: 'Store not found' }, { status: 404 });
    }

    const { data: rpcRes, error: subError } = await (supabase as any).rpc('rpc_update_store_subscription', {
      p_store_identifier: business.id,
      p_plan_id: targetPlan,
      p_status: 'ACTIVE',
      p_billing_cycle: billingCycle,
      p_actor: actorName,
      p_reason: reason || `Plan changed to ${getPlanDisplayName(targetPlan)}`,
    });

    if (subError || !rpcRes?.success) {
      return NextResponse.json(
        { success: false, error: subError?.message || rpcRes?.error || 'Subscription update failed' },
        { status: 400 }
      );
    }

    const updatedSub = rpcRes.subscription;
    const newPricing = PLAN_PRICING[targetPlan];

    return NextResponse.json({
      success: true,
      message: `Plan successfully updated to ${newPricing.name}.`,
      subscription: updatedSub,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
