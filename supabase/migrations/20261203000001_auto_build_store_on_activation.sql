-- ==============================================================================
-- AUTO-BUILD STORE ON SHOP ACTIVATION
-- Until a shop is activated (is_active = TRUE AND registration_status = 'ACTIVE'),
-- its public storefront is not live. The moment a shop is activated, this
-- migration ensures the full store (settings, published storefront customization,
-- draft customization, primary outlet, POS terminal, tables for FOOD, and
-- storage quota) is automatically built and ready.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.rpc_ensure_store_built(p_business_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
    v_biz RECORD;
    v_store_type VARCHAR(30);
    v_default_cfg JSONB;
    v_outlet_id UUID;
    v_i INTEGER;
BEGIN
    SELECT * INTO v_biz
    FROM public.businesses
    WHERE id = p_business_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Business not found.');
    END IF;

    IF LOWER(COALESCE(v_biz.slug, '')) = 'devcore'
       OR LOWER(COALESCE(v_biz.business_category, '')) = 'administration' THEN
        RETURN jsonb_build_object('success', TRUE, 'skipped', TRUE);
    END IF;

    v_store_type := COALESCE(
        NULLIF(TRIM(COALESCE(v_biz.store_type, '')), ''),
        CASE
            WHEN LOWER(COALESCE(v_biz.business_category, '')) IN ('cafe', 'restaurant', 'bakery') THEN 'FOOD'
            ELSE 'RETAIL'
        END
    );

    -- Ensure store_type, public_qr_token, and public visibility are populated
    UPDATE public.businesses
    SET
        store_type = COALESCE(NULLIF(TRIM(COALESCE(store_type, '')), ''), v_store_type),
        public_qr_token = COALESCE(NULLIF(TRIM(COALESCE(public_qr_token, '')), ''), encode(gen_random_bytes(10), 'hex')),
        is_public = CASE
            WHEN is_active = TRUE AND registration_status = 'ACTIVE' THEN TRUE
            ELSE is_public
        END
    WHERE id = v_biz.id
      AND (
          store_type IS NULL
          OR TRIM(COALESCE(store_type, '')) = ''
          OR public_qr_token IS NULL
          OR TRIM(COALESCE(public_qr_token, '')) = ''
          OR (is_active = TRUE AND registration_status = 'ACTIVE' AND is_public = FALSE)
      );

    -- 1. Ensure store_settings
    INSERT INTO public.store_settings (business_id)
    VALUES (v_biz.id)
    ON CONFLICT (business_id) DO NOTHING;

    -- 2. Build tailored default storefront customization config
    v_default_cfg := jsonb_build_object(
        'storeName', v_biz.name,
        'tagline', COALESCE(NULLIF(TRIM(COALESCE(v_biz.short_description, '')), ''), 'Fresh quality products delivered fast.'),
        'logoUrl', COALESCE(v_biz.logo_url, ''),
        'coverImageUrl', COALESCE(v_biz.cover_image_url, ''),
        'theme', jsonb_build_object(
            'paletteName', 'Food Dash Classic',
            'primaryColor', '#FF6B1A',
            'secondaryColor', '#FFF0E5',
            'accentColor', '#FF6B1A',
            'backgroundColor', '#FFFFFF',
            'heroBackgroundColor', '#FFF0E5',
            'buttonColor', '#FF6B1A',
            'textColor', '#1F1F1F',
            'navColor', '#1F1F1F',
            'cardAccentColor', '#FF6B1A',
            'surfaceColor', '#FFF4EC'
        ),
        'hero', jsonb_build_object(
            'heading', CASE
                WHEN v_store_type = 'FOOD' THEN 'Quick and Tasty Food Delivered with a Dash of Speed'
                ELSE 'Fresh and Quality Groceries Delivered with a Dash of Speed'
            END,
            'highlightWords', 'Tasty,Food Delivered,Dash,Fresh,Groceries',
            'description', COALESCE(
                NULLIF(TRIM(COALESCE(v_biz.short_description, '')), ''),
                'Experience fresh quality selections prepared and packed carefully for your table or doorstep.'
            ),
            'ctaText', 'Order Now',
            'heroImageUrl', COALESCE(v_biz.cover_image_url, '')
        ),
        'bestDelivered', jsonb_build_object(
            'enabled', true,
            'heading', 'Our Best Delivered',
            'highlightWord', 'Best Delivered',
            'subtitle', 'It''s Not Just About Bringing You Good Quality, We Deliver You Experience',
            'productIds', '[]'::jsonb
        ),
        'regularMenu', jsonb_build_object(
            'enabled', true,
            'heading', 'Our Regular Menu',
            'highlightWord', 'Regular',
            'subtitle', 'There Are Our Regular Menus. You Can Order Anything You Like.',
            'seeAllText', 'See All',
            'productIds', '[]'::jsonb
        ),
        'promotionalBanners', jsonb_build_object('enabled', false, 'banners', '[]'::jsonb),
        'aboutUs', jsonb_build_object(
            'heading', 'About Us',
            'content', CONCAT('Welcome to ', v_biz.name, '.'),
            'imageUrl', '',
            'phone', COALESCE(v_biz.contact_phone, ''),
            'email', COALESCE(v_biz.contact_email, ''),
            'address', COALESCE(v_biz.address, '')
        )
    );

    -- 3. Ensure published & draft storefront customization
    INSERT INTO public.store_customizations (business_id, published_config, is_published)
    VALUES (v_biz.id, v_default_cfg, TRUE)
    ON CONFLICT (business_id) DO NOTHING;

    INSERT INTO public.store_customization_drafts (business_id, draft_config, updated_by)
    VALUES (v_biz.id, v_default_cfg, 'system-auto-build')
    ON CONFLICT (business_id) DO NOTHING;

    -- 4. Ensure primary outlet exists
    SELECT id INTO v_outlet_id
    FROM public.outlets
    WHERE business_id = v_biz.id
    ORDER BY is_primary DESC, created_at ASC
    LIMIT 1;

    IF v_outlet_id IS NULL THEN
        INSERT INTO public.outlets (
            business_id, name, code, address, phone, manager_name, is_primary, is_active
        ) VALUES (
            v_biz.id,
            'Main Outlet',
            'OUT-01',
            v_biz.address,
            v_biz.contact_phone,
            v_biz.owner_name,
            TRUE,
            TRUE
        )
        ON CONFLICT (business_id, code) DO NOTHING
        RETURNING id INTO v_outlet_id;

        IF v_outlet_id IS NULL THEN
            SELECT id INTO v_outlet_id
            FROM public.outlets
            WHERE business_id = v_biz.id
            LIMIT 1;
        END IF;
    END IF;

    -- 5. Ensure at least one POS terminal exists
    IF NOT EXISTS (SELECT 1 FROM public.pos_terminals WHERE business_id = v_biz.id) THEN
        INSERT INTO public.pos_terminals (
            business_id, outlet_id, terminal_code, name, status, is_active
        ) VALUES (
            v_biz.id,
            v_outlet_id,
            'TERM-01',
            'Main Register',
            'ACTIVE',
            TRUE
        )
        ON CONFLICT (business_id, terminal_code) DO NOTHING;
    END IF;

    -- 6. For FOOD stores (Cafe / Restaurant / Bakery), ensure starter tables exist
    IF v_store_type = 'FOOD' AND NOT EXISTS (SELECT 1 FROM public.store_tables WHERE business_id = v_biz.id) THEN
        FOR v_i IN 1..4 LOOP
            INSERT INTO public.store_tables (
                business_id, table_number, table_name, capacity, status, is_active
            ) VALUES (
                v_biz.id,
                'T-0' || v_i::TEXT,
                'Table ' || v_i::TEXT,
                4,
                'AVAILABLE',
                TRUE
            )
            ON CONFLICT (business_id, table_number) DO NOTHING;
        END LOOP;
    END IF;

    -- 7. Ensure storage quota row exists
    INSERT INTO public.store_storage_quotas (business_id, storage_limit_mb, backup_status)
    VALUES (v_biz.id, 250, 'HEALTHY')
    ON CONFLICT (business_id) DO NOTHING;

    RETURN jsonb_build_object(
        'success', TRUE,
        'businessId', v_biz.id,
        'slug', v_biz.slug,
        'storeType', v_store_type
    );
END;
$$;

-- Trigger function: automatically build the store whenever a shop is activated
CREATE OR REPLACE FUNCTION public.trg_fn_auto_build_store_on_activate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
BEGIN
    IF NEW.is_active = TRUE
       AND NEW.registration_status = 'ACTIVE'
       AND LOWER(COALESCE(NEW.slug, '')) <> 'devcore' THEN
        PERFORM public.rpc_ensure_store_built(NEW.id);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_build_store_on_activate ON public.businesses;
CREATE TRIGGER trg_auto_build_store_on_activate
    AFTER INSERT OR UPDATE OF is_active, registration_status
    ON public.businesses
    FOR EACH ROW
    WHEN (NEW.is_active = TRUE AND NEW.registration_status = 'ACTIVE')
    EXECUTE FUNCTION public.trg_fn_auto_build_store_on_activate();

-- Keep rpc_create_store_record idempotent with the trigger and ensure full store build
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
        WHEN LOWER(TRIM(COALESCE(p_plan_id, ''))) IN ('enterprise', 'multi-chain enterprise') THEN 'enterprise'
        WHEN LOWER(TRIM(COALESCE(p_plan_id, ''))) IN ('professional', 'pro') THEN 'professional'
        ELSE 'starter'
    END;
    v_biz RECORD;
BEGIN
    IF v_clean_slug = '' OR TRIM(COALESCE(p_name, '')) = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store name and slug are required.');
    END IF;

    IF EXISTS (SELECT 1 FROM public.businesses WHERE LOWER(slug) = v_clean_slug) THEN
        RETURN jsonb_build_object('success', FALSE, 'error', format('Store slug "%s" is already registered.', v_clean_slug));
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

    INSERT INTO public.subscriptions (business_id, plan_id, plan_tier, status)
    VALUES (
        v_biz.id,
        v_plan,
        CASE v_plan WHEN 'enterprise' THEN 'Enterprise' WHEN 'professional' THEN 'Professional' ELSE 'Starter' END,
        'ACTIVE'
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
