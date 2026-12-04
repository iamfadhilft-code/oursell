-- Fix rpc_create_store_record to populate plan-specific limits & pricing instead of table column defaults,
-- and repair any existing subscriptions whose limits were left at table defaults.

CREATE OR REPLACE FUNCTION public.rpc_create_store_record(
    p_name TEXT,
    p_slug TEXT,
    p_category TEXT,
    p_admin_email TEXT,
    p_admin_password TEXT,
    p_admin_name TEXT DEFAULT 'Store Administrator',
    p_plan_id TEXT DEFAULT 'starter',
    p_short_description TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_currency TEXT DEFAULT '₹'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
    v_clean_slug TEXT := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_slug, '')), '[^a-zA-Z0-9-]', '-', 'g'));
    v_owner_name TEXT := COALESCE(NULLIF(TRIM(COALESCE(p_admin_name, '')), ''), 'Store Administrator');
    v_cat TEXT := CASE
        WHEN LOWER(TRIM(COALESCE(p_category, ''))) = 'cafe' THEN 'Cafe'
        WHEN LOWER(TRIM(COALESCE(p_category, ''))) = 'restaurant' THEN 'Restaurant'
        WHEN LOWER(TRIM(COALESCE(p_category, ''))) = 'hypermarket' THEN 'Hypermarket'
        ELSE 'Supermarket'
    END;
    v_store_type TEXT := CASE WHEN LOWER(TRIM(COALESCE(p_category, ''))) IN ('cafe', 'restaurant') THEN 'FOOD' ELSE 'RETAIL' END;
    v_plan TEXT := CASE
        WHEN LOWER(TRIM(COALESCE(p_plan_id, ''))) IN ('enterprise', 'multi-chain enterprise', 'chain') THEN 'enterprise'
        WHEN LOWER(TRIM(COALESCE(p_plan_id, ''))) IN ('professional', 'pro', 'growth') THEN 'professional'
        ELSE 'starter'
    END;
    v_plan_tier TEXT := CASE v_plan WHEN 'enterprise' THEN 'Enterprise' WHEN 'professional' THEN 'Professional' ELSE 'Starter' END;
    v_plan_cfg RECORD;
    v_staff_limit INT;
    v_outlet_limit INT;
    v_terminal_limit INT;
    v_product_limit INT;
    v_monthly NUMERIC := 0;
    v_annual NUMERIC := 0;
    v_biz RECORD;
BEGIN
    IF v_clean_slug = '' OR TRIM(COALESCE(p_name, '')) = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store name and slug are required.');
    END IF;

    IF EXISTS (SELECT 1 FROM public.businesses WHERE LOWER(slug) = v_clean_slug) THEN
        RETURN jsonb_build_object('success', FALSE, 'error', format('Store slug "%s" is already registered.', v_clean_slug));
    END IF;

    -- Resolve authoritative limits & pricing from pricing_plans, with safe tier defaults
    SELECT staff_limit, outlet_limit, terminal_limit, product_limit, monthly_price, annual_price
    INTO v_plan_cfg
    FROM public.pricing_plans
    WHERE LOWER(id) = v_plan
    LIMIT 1;

    IF v_plan = 'enterprise' THEN
        v_staff_limit := COALESCE(v_plan_cfg.staff_limit, 5);
        v_outlet_limit := v_plan_cfg.outlet_limit;
        v_terminal_limit := v_plan_cfg.terminal_limit;
        v_product_limit := v_plan_cfg.product_limit;
        v_monthly := COALESCE(v_plan_cfg.monthly_price, 3299);
        v_annual := COALESCE(v_plan_cfg.annual_price, 32990);
    ELSIF v_plan = 'professional' THEN
        v_staff_limit := COALESCE(v_plan_cfg.staff_limit, 3);
        v_outlet_limit := COALESCE(v_plan_cfg.outlet_limit, 3);
        v_terminal_limit := COALESCE(v_plan_cfg.terminal_limit, 6);
        v_product_limit := v_plan_cfg.product_limit;
        v_monthly := COALESCE(v_plan_cfg.monthly_price, 799);
        v_annual := COALESCE(v_plan_cfg.annual_price, 7990);
    ELSE
        v_staff_limit := COALESCE(v_plan_cfg.staff_limit, 1);
        v_outlet_limit := COALESCE(v_plan_cfg.outlet_limit, 1);
        v_terminal_limit := COALESCE(v_plan_cfg.terminal_limit, 2);
        v_product_limit := COALESCE(v_plan_cfg.product_limit, 1000);
        v_monthly := COALESCE(v_plan_cfg.monthly_price, 0);
        v_annual := COALESCE(v_plan_cfg.annual_price, 0);
    END IF;

    INSERT INTO public.businesses (
        name, slug, owner_name, business_category, store_type, short_description,
        currency, contact_email, contact_phone, is_active, is_public, registration_status,
        public_qr_token
    ) VALUES (
        TRIM(p_name), v_clean_slug, v_owner_name, v_cat, v_store_type,
        COALESCE(NULLIF(TRIM(COALESCE(p_short_description, '')), ''), 'Fresh quality items curated for you.'),
        COALESCE(NULLIF(TRIM(COALESCE(p_currency, '')), ''), '₹'),
        NULLIF(TRIM(COALESCE(p_admin_email, '')), ''),
        NULLIF(TRIM(COALESCE(p_phone, '')), ''),
        TRUE, TRUE, 'ACTIVE',
        encode(gen_random_bytes(10), 'hex')
    )
    RETURNING * INTO v_biz;

    INSERT INTO public.subscriptions (
        business_id, plan_id, plan_tier, status, billing_cycle,
        monthly_price, annual_price, staff_limit, outlet_limit, terminal_limit, product_limit
    )
    VALUES (
        v_biz.id,
        v_plan,
        v_plan_tier,
        'ACTIVE',
        'MONTHLY',
        v_monthly,
        v_annual,
        v_staff_limit,
        v_outlet_limit,
        v_terminal_limit,
        v_product_limit
    );

    INSERT INTO public.staff_records (
        business_id, employee_id, name, email, role, permissions, can_give_discount, pin_hash, password_hash, is_active
    ) VALUES (
        v_biz.id,
        'EMP-ADMIN',
        v_owner_name,
        LOWER(TRIM(p_admin_email)),
        'STORE_ADMIN',
        '["all"]'::JSONB,
        TRUE,
        TRIM(p_admin_password),
        TRIM(p_admin_password),
        TRUE
    );

    -- Ensure full store infrastructure is built
    PERFORM public.rpc_ensure_store_built(v_biz.id);

    RETURN jsonb_build_object('success', TRUE, 'business', to_jsonb(v_biz), 'planId', v_plan);
END;
$$;

-- Repair existing subscriptions whose limits/pricing don't match their assigned plan_id
UPDATE public.subscriptions s
SET
    plan_id = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN 'enterprise'
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN 'professional'
        ELSE 'starter'
    END,
    plan_tier = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN 'Enterprise'
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN 'Professional'
        ELSE 'Starter'
    END,
    staff_limit = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN COALESCE((SELECT staff_limit FROM public.pricing_plans WHERE id = 'enterprise'), 5)
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN COALESCE((SELECT staff_limit FROM public.pricing_plans WHERE id = 'professional'), 3)
        ELSE COALESCE((SELECT staff_limit FROM public.pricing_plans WHERE id = 'starter'), 1)
    END,
    outlet_limit = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN (SELECT outlet_limit FROM public.pricing_plans WHERE id = 'enterprise')
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN COALESCE((SELECT outlet_limit FROM public.pricing_plans WHERE id = 'professional'), 3)
        ELSE COALESCE((SELECT outlet_limit FROM public.pricing_plans WHERE id = 'starter'), 1)
    END,
    terminal_limit = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN (SELECT terminal_limit FROM public.pricing_plans WHERE id = 'enterprise')
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN COALESCE((SELECT terminal_limit FROM public.pricing_plans WHERE id = 'professional'), 6)
        ELSE COALESCE((SELECT terminal_limit FROM public.pricing_plans WHERE id = 'starter'), 2)
    END,
    product_limit = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN (SELECT product_limit FROM public.pricing_plans WHERE id = 'enterprise')
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN (SELECT product_limit FROM public.pricing_plans WHERE id = 'professional')
        ELSE COALESCE((SELECT product_limit FROM public.pricing_plans WHERE id = 'starter'), 1000)
    END,
    monthly_price = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN COALESCE((SELECT monthly_price FROM public.pricing_plans WHERE id = 'enterprise'), 3299)
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN COALESCE((SELECT monthly_price FROM public.pricing_plans WHERE id = 'professional'), 799)
        ELSE COALESCE((SELECT monthly_price FROM public.pricing_plans WHERE id = 'starter'), 0)
    END,
    annual_price = CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%enterprise%' THEN COALESCE((SELECT annual_price FROM public.pricing_plans WHERE id = 'enterprise'), 32990)
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, '')) LIKE '%pro%' THEN COALESCE((SELECT annual_price FROM public.pricing_plans WHERE id = 'professional'), 7990)
        ELSE COALESCE((SELECT annual_price FROM public.pricing_plans WHERE id = 'starter'), 0)
    END,
    updated_at = NOW();

-- SECURITY DEFINER RPC to resolve store business, subscription, plan limits, features, and live usage counts
-- Works reliably even when server routes run with the anon client (no SUPABASE_SERVICE_ROLE_KEY).
CREATE OR REPLACE FUNCTION public.rpc_get_store_plan_and_usage(
    p_store_identifier TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
    v_clean TEXT := TRIM(COALESCE(p_store_identifier, ''));
    v_biz public.businesses%ROWTYPE;
    v_sub public.subscriptions%ROWTYPE;
    v_plan_id TEXT;
    v_plan_tier TEXT;
    v_plan_cfg RECORD;
    v_staff_limit INT;
    v_outlet_limit INT;
    v_terminal_limit INT;
    v_product_limit INT;
    v_monthly NUMERIC := 0;
    v_annual NUMERIC := 0;
    v_staff_used INT := 0;
    v_outlets_used INT := 0;
    v_terminals_used INT := 0;
    v_products_used INT := 0;
    v_features JSONB := '{}'::jsonb;
BEGIN
    IF v_clean = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store identifier is required.');
    END IF;

    IF v_clean ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT * INTO v_biz FROM public.businesses WHERE id = v_clean::uuid LIMIT 1;
    END IF;

    IF v_biz.id IS NULL THEN
        SELECT * INTO v_biz FROM public.businesses WHERE LOWER(slug) = LOWER(v_clean) LIMIT 1;
    END IF;

    IF v_biz.id IS NULL THEN
        SELECT * INTO v_biz FROM public.businesses WHERE LOWER(name) = LOWER(v_clean) LIMIT 1;
    END IF;

    IF v_biz.id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store not found.');
    END IF;

    SELECT * INTO v_sub
    FROM public.subscriptions
    WHERE business_id = v_biz.id
    ORDER BY CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END, updated_at DESC NULLS LAST
    LIMIT 1;

    v_plan_id := CASE
        WHEN LOWER(COALESCE(v_sub.plan_id, v_sub.plan_tier, '')) LIKE '%enterprise%' THEN 'enterprise'
        WHEN LOWER(COALESCE(v_sub.plan_id, v_sub.plan_tier, '')) LIKE '%pro%' THEN 'professional'
        ELSE 'starter'
    END;

    v_plan_tier := CASE v_plan_id
        WHEN 'enterprise' THEN 'Multi-Chain Enterprise'
        WHEN 'professional' THEN 'Professional'
        ELSE 'Starter'
    END;

    SELECT name, staff_limit, outlet_limit, terminal_limit, product_limit, monthly_price, annual_price
    INTO v_plan_cfg
    FROM public.pricing_plans
    WHERE LOWER(id) = v_plan_id
    LIMIT 1;

    IF v_plan_id = 'enterprise' THEN
        v_staff_limit := COALESCE(v_plan_cfg.staff_limit, 5);
        v_outlet_limit := v_plan_cfg.outlet_limit;
        v_terminal_limit := v_plan_cfg.terminal_limit;
        v_product_limit := v_plan_cfg.product_limit;
        v_monthly := COALESCE(v_plan_cfg.monthly_price, 3299);
        v_annual := COALESCE(v_plan_cfg.annual_price, 32990);
    ELSIF v_plan_id = 'professional' THEN
        v_staff_limit := COALESCE(v_plan_cfg.staff_limit, 3);
        v_outlet_limit := COALESCE(v_plan_cfg.outlet_limit, 3);
        v_terminal_limit := COALESCE(v_plan_cfg.terminal_limit, 6);
        v_product_limit := v_plan_cfg.product_limit;
        v_monthly := COALESCE(v_plan_cfg.monthly_price, 799);
        v_annual := COALESCE(v_plan_cfg.annual_price, 7990);
    ELSE
        v_staff_limit := COALESCE(v_plan_cfg.staff_limit, 1);
        v_outlet_limit := COALESCE(v_plan_cfg.outlet_limit, 1);
        v_terminal_limit := COALESCE(v_plan_cfg.terminal_limit, 2);
        v_product_limit := COALESCE(v_plan_cfg.product_limit, 1000);
        v_monthly := COALESCE(v_plan_cfg.monthly_price, 0);
        v_annual := COALESCE(v_plan_cfg.annual_price, 0);
    END IF;

    SELECT COUNT(*)::INT INTO v_staff_used FROM public.staff_records WHERE business_id = v_biz.id AND is_active = TRUE;
    SELECT COUNT(*)::INT INTO v_outlets_used FROM public.outlets WHERE business_id = v_biz.id AND is_active = TRUE;
    SELECT COUNT(*)::INT INTO v_terminals_used FROM public.pos_terminals WHERE business_id = v_biz.id AND is_active = TRUE;
    SELECT COUNT(*)::INT INTO v_products_used FROM public.products WHERE business_id = v_biz.id AND is_active = TRUE;

    SELECT COALESCE(jsonb_object_agg(feature_key, is_enabled), '{}'::jsonb)
    INTO v_features
    FROM public.plan_features
    WHERE plan_id = v_plan_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'store', jsonb_build_object(
            'id', v_biz.id,
            'slug', v_biz.slug,
            'name', v_biz.name,
            'business_category', v_biz.business_category,
            'currency', COALESCE(v_biz.currency, '₹')
        ),
        'plan', jsonb_build_object(
            'id', v_plan_id,
            'tier', v_plan_tier,
            'status', COALESCE(v_sub.status, 'ACTIVE'),
            'billingCycle', COALESCE(v_sub.billing_cycle, 'MONTHLY'),
            'monthlyPrice', v_monthly,
            'annualPrice', v_annual,
            'currentPeriodEnd', v_sub.current_period_end,
            'limits', jsonb_build_object(
                'staff', v_staff_limit,
                'outlets', v_outlet_limit,
                'terminals', v_terminal_limit,
                'products', v_product_limit
            )
        ),
        'usage', jsonb_build_object(
            'staff', v_staff_used,
            'outlets', v_outlets_used,
            'terminals', v_terminals_used,
            'products', v_products_used
        ),
        'dynamicFeatures', COALESCE(v_features, '{}'::jsonb)
    );
END;
$$;
