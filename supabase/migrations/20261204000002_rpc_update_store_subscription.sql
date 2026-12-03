-- SECURITY DEFINER RPC for updating store subscriptions cleanly from DevCore or Store Admin
CREATE OR REPLACE FUNCTION public.rpc_update_store_subscription(
    p_store_identifier text,
    p_plan_id text,
    p_status text DEFAULT 'ACTIVE'::text,
    p_billing_cycle text DEFAULT 'MONTHLY'::text,
    p_staff_limit integer DEFAULT NULL,
    p_outlet_limit integer DEFAULT NULL,
    p_terminal_limit integer DEFAULT NULL,
    p_product_limit integer DEFAULT NULL,
    p_actor text DEFAULT 'Dev Core Super Admin'::text,
    p_reason text DEFAULT 'Manual administrative plan change'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_biz RECORD;
    v_clean_id TEXT := TRIM(COALESCE(p_store_identifier, ''));
    v_plan_id TEXT := LOWER(TRIM(COALESCE(p_plan_id, 'starter')));
    v_plan_tier TEXT;
    v_status TEXT := UPPER(TRIM(COALESCE(p_status, 'ACTIVE')));
    v_cycle TEXT := UPPER(TRIM(COALESCE(p_billing_cycle, 'MONTHLY')));
    v_monthly NUMERIC := 0;
    v_annual NUMERIC := 0;
    v_staff INT;
    v_outlets INT;
    v_terminals INT;
    v_products INT;
    v_old_plan TEXT := 'starter';
    v_sub RECORD;
BEGIN
    IF v_clean_id = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store identifier is required.');
    END IF;

    IF v_clean_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT * INTO v_biz FROM public.businesses WHERE id = v_clean_id::uuid LIMIT 1;
    END IF;

    IF v_biz.id IS NULL THEN
        SELECT * INTO v_biz FROM public.businesses WHERE LOWER(slug) = LOWER(v_clean_id) LIMIT 1;
    END IF;

    IF v_biz.id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store not found.');
    END IF;

    IF v_plan_id IN ('enterprise', 'multi-chain enterprise', 'chain') THEN
        v_plan_id := 'enterprise';
        v_plan_tier := 'Enterprise';
        v_monthly := 3299;
        v_annual := 32990;
        v_staff := COALESCE(p_staff_limit, 5);
        v_outlets := p_outlet_limit;
        v_terminals := p_terminal_limit;
        v_products := p_product_limit;
    ELSIF v_plan_id IN ('professional', 'pro', 'growth') THEN
        v_plan_id := 'professional';
        v_plan_tier := 'Professional';
        v_monthly := 799;
        v_annual := 7990;
        v_staff := COALESCE(p_staff_limit, 3);
        v_outlets := COALESCE(p_outlet_limit, 3);
        v_terminals := COALESCE(p_terminal_limit, 6);
        v_products := p_product_limit;
    ELSE
        v_plan_id := 'starter';
        v_plan_tier := 'Starter';
        v_monthly := 0;
        v_annual := 0;
        v_staff := COALESCE(p_staff_limit, 1);
        v_outlets := COALESCE(p_outlet_limit, 1);
        v_terminals := COALESCE(p_terminal_limit, 2);
        v_products := COALESCE(p_product_limit, 1000);
    END IF;

    SELECT plan_id INTO v_old_plan FROM public.subscriptions WHERE business_id = v_biz.id LIMIT 1;
    v_old_plan := COALESCE(v_old_plan, 'starter');

    INSERT INTO public.subscriptions (
        business_id,
        plan_tier,
        plan_id,
        status,
        billing_cycle,
        monthly_price,
        annual_price,
        staff_limit,
        outlet_limit,
        terminal_limit,
        product_limit,
        updated_at
    )
    VALUES (
        v_biz.id,
        v_plan_tier,
        v_plan_id,
        v_status,
        v_cycle,
        v_monthly,
        v_annual,
        v_staff,
        v_outlets,
        v_terminals,
        v_products,
        NOW()
    )
    ON CONFLICT (business_id) DO UPDATE SET
        plan_tier = EXCLUDED.plan_tier,
        plan_id = EXCLUDED.plan_id,
        status = EXCLUDED.status,
        billing_cycle = EXCLUDED.billing_cycle,
        monthly_price = EXCLUDED.monthly_price,
        annual_price = EXCLUDED.annual_price,
        staff_limit = EXCLUDED.staff_limit,
        outlet_limit = EXCLUDED.outlet_limit,
        terminal_limit = EXCLUDED.terminal_limit,
        product_limit = EXCLUDED.product_limit,
        updated_at = NOW()
    RETURNING * INTO v_sub;

    INSERT INTO public.subscription_events (
        business_id,
        event_type,
        from_plan_id,
        to_plan_id,
        actor,
        notes
    )
    VALUES (
        v_biz.id,
        CASE WHEN v_old_plan = v_plan_id THEN 'STATUS_CHANGED' ELSE 'PLAN_CHANGED' END,
        v_old_plan,
        v_plan_id,
        COALESCE(NULLIF(TRIM(p_actor), ''), 'Dev Core Super Admin'),
        COALESCE(NULLIF(TRIM(p_reason), ''), 'Manual administrative plan change')
    );

    RETURN jsonb_build_object(
        'success', TRUE,
        'subscription', row_to_json(v_sub)
    );
END;
$function$;
