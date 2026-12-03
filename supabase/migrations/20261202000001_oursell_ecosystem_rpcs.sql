-- 17. SECURE SERVER & PUBLIC RPCs

-- 17a. Helper: Validate Staff Session Token
CREATE OR REPLACE FUNCTION public._get_valid_staff_session(p_session_token TEXT)
RETURNS TABLE (
    session_id UUID,
    business_id UUID,
    staff_id UUID,
    staff_name VARCHAR,
    staff_role VARCHAR,
    permissions JSONB,
    plan_id VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_hash TEXT;
BEGIN
    IF p_session_token IS NULL OR LENGTH(TRIM(p_session_token)) < 16 THEN
        RETURN;
    END IF;
    v_hash := encode(digest(TRIM(p_session_token), 'sha256'), 'hex');

    RETURN QUERY
    SELECT
        ss.id,
        ss.business_id,
        sr.id,
        sr.name,
        sr.role,
        sr.permissions,
        COALESCE(s.plan_id, CASE
            WHEN LOWER(COALESCE(s.plan_tier, '')) LIKE '%enterprise%' THEN 'enterprise'
            WHEN LOWER(COALESCE(s.plan_tier, '')) LIKE '%pro%' THEN 'professional'
            ELSE 'starter'
        END)::VARCHAR
    FROM public.staff_sessions ss
    JOIN public.staff_records sr ON sr.id = ss.staff_id
    JOIN public.businesses b ON b.id = ss.business_id
    LEFT JOIN public.subscriptions s ON s.business_id = b.id AND s.status = 'ACTIVE'
    WHERE ss.token_hash = v_hash
      AND ss.revoked_at IS NULL
      AND ss.expires_at > NOW()
      AND sr.is_active = TRUE
      AND b.is_active = TRUE
    LIMIT 1;
END;
$$;

-- 17b. Helper: Check permission for resolved session
CREATE OR REPLACE FUNCTION public._has_staff_perm(p_role VARCHAR, p_perms JSONB, p_required TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
    IF p_role = 'STORE_ADMIN' OR p_role = 'SUPER_ADMIN' THEN
        RETURN TRUE;
    END IF;
    IF p_perms IS NULL THEN
        RETURN FALSE;
    END IF;
    IF p_perms @> '["all"]'::JSONB THEN
        RETURN TRUE;
    END IF;
    RETURN p_perms ? p_required;
END;
$$;

-- 17c. Staff Login & Issue Session Token
CREATE OR REPLACE FUNCTION public.rpc_store_login(
    p_store_slug TEXT,
    p_identifier TEXT,
    p_secret TEXT,
    p_role_intent TEXT DEFAULT 'STAFF',
    p_remember_days INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_biz RECORD;
    v_staff RECORD;
    v_clean_slug TEXT := LOWER(TRIM(COALESCE(p_store_slug, '')));
    v_clean_id TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
    v_clean_secret TEXT := TRIM(COALESCE(p_secret, ''));
    v_valid_secret BOOLEAN := FALSE;
    v_raw_token TEXT;
    v_token_hash TEXT;
    v_expires TIMESTAMPTZ;
BEGIN
    IF v_clean_slug = '' OR v_clean_id = '' OR v_clean_secret = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store slug, identifier, and password/PIN are required.');
    END IF;

    SELECT * INTO v_biz
    FROM public.businesses
    WHERE LOWER(slug) = v_clean_slug
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store not found.');
    END IF;

    IF v_biz.is_active = FALSE OR v_biz.registration_status <> 'ACTIVE' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'This store is inactive or suspended.');
    END IF;

    SELECT * INTO v_staff
    FROM public.staff_records
    WHERE business_id = v_biz.id
      AND (
          LOWER(COALESCE(email, '')) = v_clean_id
          OR UPPER(employee_id) = UPPER(v_clean_id)
          OR LOWER(name) = v_clean_id
      )
    ORDER BY created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid Employee ID or Email for this store.');
    END IF;

    IF v_staff.is_active = FALSE THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'This employee account is deactivated.');
    END IF;

    -- Verify password_hash or pin_hash (supports bcrypt crypt and plain legacy PIN)
    IF v_staff.pin_hash IS NOT NULL THEN
        IF v_staff.pin_hash = v_clean_secret THEN
            v_valid_secret := TRUE;
        ELSIF v_staff.pin_hash LIKE '$2%' AND crypt(v_clean_secret, v_staff.pin_hash) = v_staff.pin_hash THEN
            v_valid_secret := TRUE;
        END IF;
    END IF;

    IF NOT v_valid_secret AND v_staff.password_hash IS NOT NULL THEN
        IF v_staff.password_hash = v_clean_secret THEN
            v_valid_secret := TRUE;
        ELSIF v_staff.password_hash LIKE '$2%' AND crypt(v_clean_secret, v_staff.password_hash) = v_staff.password_hash THEN
            v_valid_secret := TRUE;
        END IF;
    END IF;

    IF NOT v_valid_secret THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Incorrect Password or Access PIN.');
    END IF;

    IF UPPER(COALESCE(p_role_intent, 'STAFF')) = 'ADMIN' AND v_staff.role <> 'STORE_ADMIN' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Access denied: This account does not possess Store Administrator privileges.');
    END IF;

    v_raw_token := encode(gen_random_bytes(32), 'hex');
    v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');
    v_expires := NOW() + (GREATEST(1, LEAST(90, COALESCE(p_remember_days, 30))) || ' days')::INTERVAL;

    INSERT INTO public.staff_sessions (business_id, staff_id, token_hash, role, expires_at)
    VALUES (v_biz.id, v_staff.id, v_token_hash, v_staff.role, v_expires);

    UPDATE public.staff_records SET last_login_at = NOW() WHERE id = v_staff.id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'session_token', v_raw_token,
        'expires_at', EXTRACT(EPOCH FROM v_expires) * 1000,
        'staff', jsonb_build_object(
            'id', v_staff.id,
            'employee_id', v_staff.employee_id,
            'name', v_staff.name,
            'email', COALESCE(v_staff.email, v_staff.employee_id),
            'role', v_staff.role,
            'permissions', v_staff.permissions,
            'can_give_discount', v_staff.can_give_discount
        ),
        'business', jsonb_build_object(
            'id', v_biz.id,
            'slug', v_biz.slug,
            'name', v_biz.name,
            'business_category', v_biz.business_category,
            'store_type', COALESCE(v_biz.store_type, 'RETAIL'),
            'currency', COALESCE(v_biz.currency, '₹')
        )
    );
END;
$$;

-- 17d. Logout / Revoke Staff Session
CREATE OR REPLACE FUNCTION public.rpc_store_logout(p_session_token TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_hash TEXT;
BEGIN
    IF p_session_token IS NULL THEN RETURN FALSE; END IF;
    v_hash := encode(digest(TRIM(p_session_token), 'sha256'), 'hex');
    UPDATE public.staff_sessions SET revoked_at = NOW() WHERE token_hash = v_hash;
    RETURN TRUE;
END;
$$;

-- 17e. Public Store Discovery (Available Stores Page)
CREATE OR REPLACE FUNCTION public.rpc_list_public_stores(
    p_query TEXT DEFAULT '',
    p_category TEXT DEFAULT 'ALL'
)
RETURNS TABLE (
    id UUID,
    slug VARCHAR,
    name VARCHAR,
    logo_url TEXT,
    cover_image_url TEXT,
    business_category VARCHAR,
    store_type VARCHAR,
    short_description TEXT,
    currency VARCHAR,
    public_qr_token VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_q TEXT := LOWER(TRIM(COALESCE(p_query, '')));
    v_cat TEXT := LOWER(TRIM(COALESCE(p_category, 'ALL')));
BEGIN
    RETURN QUERY
    SELECT
        b.id,
        b.slug,
        b.name,
        COALESCE(NULLIF(sc.published_config->>'logoUrl', ''), b.logo_url) AS logo_url,
        COALESCE(NULLIF(sc.published_config->>'coverImageUrl', ''), b.cover_image_url) AS cover_image_url,
        b.business_category,
        COALESCE(b.store_type, CASE WHEN LOWER(COALESCE(b.business_category, '')) IN ('cafe', 'restaurant') THEN 'FOOD' ELSE 'RETAIL' END)::VARCHAR AS store_type,
        COALESCE(NULLIF(sc.published_config->>'tagline', ''), b.short_description, 'Explore fresh products and place orders online.') AS short_description,
        COALESCE(b.currency, '₹')::VARCHAR AS currency,
        b.public_qr_token
    FROM public.businesses b
    LEFT JOIN public.store_customizations sc ON sc.business_id = b.id AND sc.is_published = TRUE
    WHERE b.is_active = TRUE
      AND b.registration_status = 'ACTIVE'
      AND b.is_public = TRUE
      AND LOWER(b.slug) <> 'devcore'
      AND LOWER(COALESCE(b.business_category, '')) <> 'administration'
      AND (
          v_cat = '' OR v_cat = 'all'
          OR LOWER(COALESCE(b.business_category, '')) = v_cat
      )
      AND (
          v_q = ''
          OR LOWER(b.name) LIKE '%' || v_q || '%'
          OR LOWER(b.slug) LIKE '%' || v_q || '%'
          OR LOWER(COALESCE(b.business_category, '')) LIKE '%' || v_q || '%'
          OR LOWER(COALESCE(b.short_description, '')) LIKE '%' || v_q || '%'
      )
    ORDER BY b.created_at DESC;
END;
$$;

-- 17f. Get Complete Public Storefront Payload
CREATE OR REPLACE FUNCTION public.rpc_get_public_storefront(p_store_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_biz RECORD;
    v_settings RECORD;
    v_cust RECORD;
    v_products JSONB;
    v_tables JSONB;
    v_promos JSONB;
    v_store_type VARCHAR;
BEGIN
    SELECT * INTO v_biz
    FROM public.businesses
    WHERE LOWER(slug) = LOWER(TRIM(COALESCE(p_store_slug, '')))
      AND is_active = TRUE
      AND registration_status = 'ACTIVE'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('found', FALSE, 'error', 'Store not found or inactive.');
    END IF;

    IF LOWER(v_biz.slug) = 'devcore' OR LOWER(COALESCE(v_biz.business_category, '')) = 'administration' THEN
        RETURN jsonb_build_object('found', FALSE, 'error', 'Store is not publicly accessible.');
    END IF;

    v_store_type := COALESCE(
        v_biz.store_type,
        CASE WHEN LOWER(COALESCE(v_biz.business_category, '')) IN ('cafe', 'restaurant') THEN 'FOOD' ELSE 'RETAIL' END
    );

    SELECT * INTO v_settings FROM public.store_settings WHERE business_id = v_biz.id LIMIT 1;
    SELECT * INTO v_cust FROM public.store_customizations WHERE business_id = v_biz.id AND is_published = TRUE LIMIT 1;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'title', p.title,
        'description', COALESCE(p.description, ''),
        'category', COALESCE(p.category_name, 'General'),
        'sellingPrice', p.selling_price,
        'mrp', COALESCE(p.mrp, p.selling_price),
        'taxRate', COALESCE(p.tax_rate, 5),
        'stock', p.stock,
        'unit', COALESCE(p.unit, 'Pcs'),
        'image', COALESCE(p.image_url, ''),
        'isFeatured', p.is_featured,
        'displayOrder', p.display_order
    ) ORDER BY p.is_featured DESC, p.display_order ASC, p.created_at DESC), '[]'::JSONB)
    INTO v_products
    FROM public.products p
    WHERE p.business_id = v_biz.id AND p.is_active = TRUE;

    IF v_store_type = 'FOOD' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', t.id,
            'tableNumber', t.table_number,
            'tableName', COALESCE(t.table_name, 'Table ' || t.table_number),
            'capacity', t.capacity,
            'status', t.status
        ) ORDER BY t.table_number ASC), '[]'::JSONB)
        INTO v_tables
        FROM public.store_tables t
        WHERE t.business_id = v_biz.id AND t.is_active = TRUE AND t.status <> 'INACTIVE';
    ELSE
        v_tables := '[]'::JSONB;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', pr.id,
        'code', pr.code,
        'title', pr.title,
        'promoType', pr.promo_type,
        'discountValue', pr.discount_value,
        'minCartValue', pr.min_cart_value
    )), '[]'::JSONB)
    INTO v_promos
    FROM public.promotions pr
    WHERE pr.business_id = v_biz.id
      AND pr.is_active = TRUE
      AND (pr.expires_at IS NULL OR pr.expires_at > NOW());

    RETURN jsonb_build_object(
        'found', TRUE,
        'store', jsonb_build_object(
            'id', v_biz.id,
            'slug', v_biz.slug,
            'name', v_biz.name,
            'logoUrl', v_biz.logo_url,
            'coverImageUrl', v_biz.cover_image_url,
            'category', COALESCE(v_biz.business_category, 'Supermarket'),
            'storeType', v_store_type,
            'shortDescription', COALESCE(v_biz.short_description, ''),
            'currency', COALESCE(v_biz.currency, '₹'),
            'taxRateDefault', COALESCE(v_biz.tax_rate_default, 5),
            'contactPhone', COALESCE(v_biz.contact_phone, ''),
            'contactEmail', COALESCE(v_biz.contact_email, ''),
            'publicQrToken', v_biz.public_qr_token
        ),
        'settings', jsonb_build_object(
            'paymentMode', COALESCE(v_settings.payment_mode, 'AFTER_PAY'),
            'liveCartLabel', COALESCE(v_settings.live_cart_label, 'Live Cart'),
            'liveCartMessage', COALESCE(v_settings.live_cart_message, 'Please wait a few minutes while your order is prepared.'),
            'liveCartEtaMinutes', COALESCE(v_settings.live_cart_eta_minutes, 10),
            'pickLabel', COALESCE(v_settings.pick_label, 'Pick'),
            'pickMessage', COALESCE(v_settings.pick_message, 'Your order will be ready for collection. Please come after approximately 30 minutes.'),
            'pickEtaMinutes', COALESCE(v_settings.pick_eta_minutes, 30),
            'openingHours', COALESCE(v_settings.opening_hours, '{"mon_fri":"09:00 AM - 10:00 PM","sat_sun":"09:00 AM - 11:00 PM"}'::JSONB)
        ),
        'customization', COALESCE(v_cust.published_config, '{}'::JSONB),
        'products', v_products,
        'tables', v_tables,
        'promotions', v_promos
    );
END;
$$;

-- 17g. Validate Table QR Token against Store
CREATE OR REPLACE FUNCTION public.rpc_resolve_table_qr(
    p_store_slug TEXT,
    p_table_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_biz RECORD;
    v_table RECORD;
BEGIN
    SELECT * INTO v_biz
    FROM public.businesses
    WHERE LOWER(slug) = LOWER(TRIM(COALESCE(p_store_slug, '')))
      AND is_active = TRUE
      AND registration_status = 'ACTIVE'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', FALSE, 'error', 'Store not found.');
    END IF;

    SELECT * INTO v_table
    FROM public.store_tables
    WHERE business_id = v_biz.id
      AND public_token = TRIM(COALESCE(p_table_token, ''))
      AND is_active = TRUE
      AND status <> 'INACTIVE'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', FALSE, 'error', 'Invalid or inactive Table QR token for this store.');
    END IF;

    RETURN jsonb_build_object(
        'valid', TRUE,
        'storeSlug', v_biz.slug,
        'storeName', v_biz.name,
        'table', jsonb_build_object(
            'id', v_table.id,
            'tableNumber', v_table.table_number,
            'tableName', COALESCE(v_table.table_name, 'Table ' || v_table.table_number),
            'capacity', v_table.capacity,
            'status', v_table.status,
            'publicToken', v_table.public_token
        )
    );
END;
$$;

-- 17h. Create Customer Order (Validates store isolation, computes totals server-side)
CREATE OR REPLACE FUNCTION public.rpc_create_customer_order(
    p_store_slug TEXT,
    p_items JSONB,
    p_table_id UUID DEFAULT NULL,
    p_table_token TEXT DEFAULT NULL,
    p_fulfilment_method TEXT DEFAULT 'DINE_IN',
    p_customer_name TEXT DEFAULT NULL,
    p_customer_phone TEXT DEFAULT NULL,
    p_promo_code TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_order_channel TEXT DEFAULT 'STOREFRONT'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_biz RECORD;
    v_settings RECORD;
    v_table RECORD;
    v_store_type VARCHAR;
    v_payment_mode VARCHAR;
    v_initial_status VARCHAR;
    v_fulfilment VARCHAR;
    v_channel VARCHAR;
    v_item JSONB;
    v_prod RECORD;
    v_qty INTEGER;
    v_line_sub NUMERIC(10, 2);
    v_line_tax NUMERIC(10, 2);
    v_subtotal NUMERIC(10, 2) := 0;
    v_tax_total NUMERIC(10, 2) := 0;
    v_discount NUMERIC(10, 2) := 0;
    v_grand_total NUMERIC(10, 2) := 0;
    v_promo RECORD;
    v_order_id UUID;
    v_order_number VARCHAR(100);
    v_guest_token VARCHAR(128);
BEGIN
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Order cart cannot be empty.');
    END IF;

    SELECT * INTO v_biz
    FROM public.businesses
    WHERE LOWER(slug) = LOWER(TRIM(COALESCE(p_store_slug, '')))
      AND is_active = TRUE
      AND registration_status = 'ACTIVE'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store not found or inactive.');
    END IF;

    v_store_type := COALESCE(
        v_biz.store_type,
        CASE WHEN LOWER(COALESCE(v_biz.business_category, '')) IN ('cafe', 'restaurant') THEN 'FOOD' ELSE 'RETAIL' END
    );

    SELECT * INTO v_settings FROM public.store_settings WHERE business_id = v_biz.id LIMIT 1;
    v_payment_mode := COALESCE(v_settings.payment_mode, 'AFTER_PAY');

    IF v_store_type = 'FOOD' THEN
        v_fulfilment := 'DINE_IN';
        IF p_table_token IS NOT NULL AND TRIM(p_table_token) <> '' THEN
            SELECT * INTO v_table
            FROM public.store_tables
            WHERE business_id = v_biz.id AND public_token = TRIM(p_table_token) AND is_active = TRUE
            LIMIT 1;
            IF NOT FOUND THEN
                RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid Table QR token for this store.');
            END IF;
            v_channel := 'TABLE_QR';
        ELSIF p_table_id IS NOT NULL THEN
            SELECT * INTO v_table
            FROM public.store_tables
            WHERE business_id = v_biz.id AND id = p_table_id AND is_active = TRUE
            LIMIT 1;
            IF NOT FOUND THEN
                RETURN jsonb_build_object('success', FALSE, 'error', 'Selected table not found in this store.');
            END IF;
            v_channel := COALESCE(NULLIF(p_order_channel, ''), 'STOREFRONT');
        ELSE
            RETURN jsonb_build_object('success', FALSE, 'error', 'Please select a dining table before placing your order.');
        END IF;
    ELSE
        -- RETAIL (Supermarket / Hypermarket)
        v_fulfilment := CASE WHEN UPPER(COALESCE(p_fulfilment_method, '')) = 'PICK' THEN 'PICK' ELSE 'LIVE_CART' END;
        IF p_customer_phone IS NULL OR LENGTH(REGEXP_REPLACE(p_customer_phone, '\D', '', 'g')) < 7 THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'A valid customer phone number is required.');
        END IF;
        v_channel := COALESCE(NULLIF(p_order_channel, ''), 'STOREFRONT');
    END IF;

    -- Validate all products belong strictly to this business_id and compute authoritative totals
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := COALESCE((v_item->>'quantity')::INTEGER, 0);
        IF v_qty <= 0 THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Item quantity must be at least 1.');
        END IF;

        SELECT * INTO v_prod
        FROM public.products
        WHERE id = (v_item->>'productId')::UUID
          AND business_id = v_biz.id
          AND is_active = TRUE
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'One or more products do not belong to this store or are unavailable.');
        END IF;

        IF v_prod.stock < v_qty THEN
            RETURN jsonb_build_object('success', FALSE, 'error', format('Insufficient stock for "%s" (available: %s).', v_prod.title, v_prod.stock));
        END IF;

        v_line_sub := ROUND(v_prod.selling_price * v_qty, 2);
        v_line_tax := ROUND(v_line_sub * (COALESCE(v_prod.tax_rate, 5.00) / 100.0), 2);
        v_subtotal := v_subtotal + v_line_sub;
        v_tax_total := v_tax_total + v_line_tax;
    END LOOP;

    -- Apply promo code if valid for this store
    IF p_promo_code IS NOT NULL AND TRIM(p_promo_code) <> '' THEN
        SELECT * INTO v_promo
        FROM public.promotions
        WHERE business_id = v_biz.id
          AND UPPER(code) = UPPER(TRIM(p_promo_code))
          AND is_active = TRUE
          AND (expires_at IS NULL OR expires_at > NOW())
        LIMIT 1;

        IF FOUND AND v_subtotal >= COALESCE(v_promo.min_cart_value, 0) THEN
            IF v_promo.promo_type = 'PERCENTAGE' THEN
                v_discount := ROUND(v_subtotal * (v_promo.discount_value / 100.0), 2);
            ELSIF v_promo.promo_type = 'FLAT_CART' THEN
                v_discount := LEAST(v_subtotal, v_promo.discount_value);
            END IF;
        END IF;
    END IF;

    v_grand_total := GREATEST(0, ROUND(v_subtotal - v_discount + v_tax_total, 2));
    v_initial_status := CASE WHEN v_payment_mode = 'BEFORE_PAY' THEN 'PENDING_PAYMENT' ELSE 'PENDING' END;
    v_order_number := 'ORD-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(encode(gen_random_bytes(3), 'hex') FROM 1 FOR 6));
    v_guest_token := encode(gen_random_bytes(24), 'hex');

    INSERT INTO public.customer_orders (
        business_id, order_number, guest_session_token, store_category, order_channel,
        table_id, table_number, fulfilment_method, customer_name, customer_phone,
        payment_mode, payment_status, order_status, subtotal, discount_amount,
        tax_amount, grand_total, applied_promo_code, notes
    ) VALUES (
        v_biz.id, v_order_number, v_guest_token, v_biz.business_category, v_channel,
        v_table.id, v_table.table_number, v_fulfilment, NULLIF(TRIM(COALESCE(p_customer_name, '')), ''),
        NULLIF(TRIM(COALESCE(p_customer_phone, '')), ''),
        v_payment_mode, 'UNPAID', v_initial_status, v_subtotal, v_discount,
        v_tax_total, v_grand_total, NULLIF(TRIM(COALESCE(p_promo_code, '')), ''), p_notes
    )
    RETURNING id INTO v_order_id;

    -- Insert line items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := (v_item->>'quantity')::INTEGER;
        SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'productId')::UUID AND business_id = v_biz.id;
        v_line_sub := ROUND(v_prod.selling_price * v_qty, 2);

        INSERT INTO public.customer_order_items (
            business_id, order_id, product_id, product_title, product_image, barcode,
            quantity, unit_price, discount, tax_rate, line_total, added_by
        ) VALUES (
            v_biz.id, v_order_id, v_prod.id, v_prod.title, v_prod.image_url, v_prod.barcode,
            v_qty, v_prod.selling_price, 0, COALESCE(v_prod.tax_rate, 5.00), v_line_sub, 'CUSTOMER'
        );
    END LOOP;

    -- Update table status to OCCUPIED if dine-in
    IF v_table.id IS NOT NULL THEN
        UPDATE public.store_tables SET status = 'OCCUPIED', updated_at = NOW() WHERE id = v_table.id;
    END IF;

    INSERT INTO public.order_status_history (
        business_id, order_id, from_status, to_status, from_payment_status, to_payment_status,
        actor, actor_role, notes
    ) VALUES (
        v_biz.id, v_order_id, NULL, v_initial_status, NULL, 'UNPAID',
        COALESCE(NULLIF(TRIM(COALESCE(p_customer_name, '')), ''), 'Guest Customer'),
        'CUSTOMER',
        format('Order placed via %s (%s mode)', v_channel, v_payment_mode)
    );

    RETURN jsonb_build_object(
        'success', TRUE,
        'order', jsonb_build_object(
            'id', v_order_id,
            'orderNumber', v_order_number,
            'guestSessionToken', v_guest_token,
            'storeSlug', v_biz.slug,
            'storeName', v_biz.name,
            'tableNumber', v_table.table_number,
            'fulfilmentMethod', v_fulfilment,
            'paymentMode', v_payment_mode,
            'paymentStatus', 'UNPAID',
            'orderStatus', v_initial_status,
            'subtotal', v_subtotal,
            'discountAmount', v_discount,
            'taxAmount', v_tax_total,
            'grandTotal', v_grand_total,
            'createdAt', NOW()
        )
    );
END;
$$;

-- 17i. Guest Order Status & Enterprise Alarm Polling
CREATE OR REPLACE FUNCTION public.rpc_get_guest_order(
    p_order_id UUID,
    p_guest_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ord RECORD;
    v_items JSONB;
    v_alarms JSONB;
BEGIN
    SELECT o.*, b.slug AS store_slug, b.name AS store_name, COALESCE(b.currency, '₹') AS currency
    INTO v_ord
    FROM public.customer_orders o
    JOIN public.businesses b ON b.id = o.business_id
    WHERE o.id = p_order_id
      AND o.guest_session_token = TRIM(COALESCE(p_guest_token, ''))
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('found', FALSE, 'error', 'Order session not found.');
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', i.id,
        'productId', i.product_id,
        'title', i.product_title,
        'image', i.product_image,
        'quantity', i.quantity,
        'unitPrice', i.unit_price,
        'lineTotal', i.line_total
    )), '[]'::JSONB)
    INTO v_items
    FROM public.customer_order_items i WHERE i.order_id = v_ord.id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', a.id,
        'message', a.message,
        'deliveryStatus', a.delivery_status,
        'createdAt', a.created_at,
        'acknowledgedAt', a.acknowledged_at
    ) ORDER BY a.created_at DESC), '[]'::JSONB)
    INTO v_alarms
    FROM public.order_alarms a WHERE a.order_id = v_ord.id;

    RETURN jsonb_build_object(
        'found', TRUE,
        'order', jsonb_build_object(
            'id', v_ord.id,
            'orderNumber', v_ord.order_number,
            'storeSlug', v_ord.store_slug,
            'storeName', v_ord.store_name,
            'currency', v_ord.currency,
            'tableNumber', v_ord.table_number,
            'fulfilmentMethod', v_ord.fulfilment_method,
            'paymentMode', v_ord.payment_mode,
            'paymentStatus', v_ord.payment_status,
            'orderStatus', v_ord.order_status,
            'subtotal', v_ord.subtotal,
            'discountAmount', v_ord.discount_amount,
            'taxAmount', v_ord.tax_amount,
            'grandTotal', v_ord.grand_total,
            'createdAt', v_ord.created_at,
            'items', v_items,
            'alarms', v_alarms
        )
    );
END;
$$;

-- 17j. Guest Acknowledges Alarm Delivery
CREATE OR REPLACE FUNCTION public.rpc_acknowledge_order_alarm(
    p_order_id UUID,
    p_guest_token TEXT,
    p_alarm_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_exists BOOLEAN;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM public.customer_orders
        WHERE id = p_order_id AND guest_session_token = TRIM(COALESCE(p_guest_token, ''))
    ) INTO v_exists;

    IF NOT v_exists THEN RETURN FALSE; END IF;

    UPDATE public.order_alarms
    SET delivery_status = 'ACKNOWLEDGED',
        acknowledged_at = COALESCE(acknowledged_at, NOW())
    WHERE id = p_alarm_id AND order_id = p_order_id;

    RETURN TRUE;
END;
$$;

-- 17k. POS List Orders (ORDERS, PAY_ORDER, HISTORY, ALARM)
CREATE OR REPLACE FUNCTION public.rpc_pos_get_orders(
    p_session_token TEXT,
    p_view TEXT DEFAULT 'ORDERS'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_view TEXT := UPPER(TRIM(COALESCE(p_view, 'ORDERS')));
    v_req_perm TEXT;
    v_orders JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF v_view = 'PAY_ORDER' THEN v_req_perm := 'view_pay_order';
    ELSIF v_view = 'HISTORY' THEN v_req_perm := 'view_order_history';
    ELSIF v_view = 'ALARM' THEN v_req_perm := 'use_order_alarm';
    ELSE v_req_perm := 'view_orders';
    END IF;

    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, v_req_perm)
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'pos_billing') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', format('Permission "%s" required.', v_req_perm));
    END IF;

    IF v_view = 'ALARM' AND v_sess.plan_id <> 'enterprise' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Order Alarm requires the Multi-Chain Enterprise plan.', 'code', 'PLAN_UPGRADE_REQUIRED');
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', o.id,
            'orderNumber', o.order_number,
            'storeCategory', o.store_category,
            'orderChannel', o.order_channel,
            'tableId', o.table_id,
            'tableNumber', o.table_number,
            'fulfilmentMethod', o.fulfilment_method,
            'customerName', o.customer_name,
            'customerPhone', o.customer_phone,
            'paymentMode', o.payment_mode,
            'paymentStatus', o.payment_status,
            'orderStatus', o.order_status,
            'subtotal', o.subtotal,
            'discountAmount', o.discount_amount,
            'taxAmount', o.tax_amount,
            'grandTotal', o.grand_total,
            'appliedPromoCode', o.applied_promo_code,
            'notes', o.notes,
            'paidAt', o.paid_at,
            'completedAt', o.completed_at,
            'createdAt', o.created_at,
            'items', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', oi.id,
                    'productId', oi.product_id,
                    'title', oi.product_title,
                    'image', oi.product_image,
                    'barcode', oi.barcode,
                    'quantity', oi.quantity,
                    'unitPrice', oi.unit_price,
                    'discount', oi.discount,
                    'taxRate', oi.tax_rate,
                    'lineTotal', oi.line_total,
                    'addedBy', oi.added_by
                ) ORDER BY oi.created_at ASC)
                FROM public.customer_order_items oi WHERE oi.order_id = o.id
            ), '[]'::JSONB),
            'payments', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', op.id,
                    'paymentMethod', op.payment_method,
                    'amount', op.amount,
                    'cashTendered', op.cash_tendered,
                    'changeDue', op.change_due,
                    'referenceId', op.reference_id,
                    'status', op.status,
                    'processedBy', op.processed_by,
                    'createdAt', op.created_at
                ) ORDER BY op.created_at DESC)
                FROM public.order_payments op WHERE op.order_id = o.id
            ), '[]'::JSONB),
            'alarms', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', oa.id,
                    'message', oa.message,
                    'deliveryStatus', oa.delivery_status,
                    'triggeredBy', oa.triggered_by,
                    'createdAt', oa.created_at
                ) ORDER BY oa.created_at DESC)
                FROM public.order_alarms oa WHERE oa.order_id = o.id
            ), '[]'::JSONB),
            'statusHistory', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', sh.id,
                    'fromStatus', sh.from_status,
                    'toStatus', sh.to_status,
                    'fromPaymentStatus', sh.from_payment_status,
                    'toPaymentStatus', sh.to_payment_status,
                    'actor', sh.actor,
                    'actorRole', sh.actor_role,
                    'notes', sh.notes,
                    'createdAt', sh.created_at
                ) ORDER BY sh.created_at DESC)
                FROM public.order_status_history sh WHERE sh.order_id = o.id
            ), '[]'::JSONB)
        ) ORDER BY o.created_at DESC
    ), '[]'::JSONB)
    INTO v_orders
    FROM public.customer_orders o
    WHERE o.business_id = v_sess.business_id
      AND (
          (v_view = 'ORDERS' AND (
              (o.payment_mode = 'AFTER_PAY' AND o.order_status IN ('PENDING', 'PREPARING', 'READY'))
              OR (o.payment_mode = 'BEFORE_PAY' AND o.payment_status = 'PAID' AND o.order_status IN ('PAID', 'PREPARING', 'READY'))
          ))
          OR (v_view = 'PAY_ORDER' AND o.payment_status = 'UNPAID' AND (
              (o.payment_mode = 'BEFORE_PAY' AND o.order_status = 'PENDING_PAYMENT')
              OR (o.payment_mode = 'AFTER_PAY' AND o.order_status IN ('READY_FOR_PAYMENT', 'PENDING', 'PREPARING', 'READY'))
          ))
          OR (v_view = 'HISTORY' AND o.order_status IN ('COMPLETED', 'CANCELLED'))
          OR (v_view = 'ALARM' AND o.order_status NOT IN ('COMPLETED', 'CANCELLED'))
      );

    RETURN jsonb_build_object('success', TRUE, 'orders', v_orders);
END;
$$;

-- 17l. POS Update Order Status (Enforces Before Pay / After Pay State Machine)
CREATE OR REPLACE FUNCTION public.rpc_pos_update_order_status(
    p_session_token TEXT,
    p_order_id UUID,
    p_target_status TEXT,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_ord RECORD;
    v_target TEXT := UPPER(TRIM(COALESCE(p_target_status, '')));
    v_final_status TEXT;
    v_req_perm TEXT;
    v_remaining_table_orders INTEGER;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    SELECT * INTO v_ord
    FROM public.customer_orders
    WHERE id = p_order_id AND business_id = v_sess.business_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Order not found in your store.');
    END IF;

    v_req_perm := CASE WHEN v_target IN ('COMPLETED', 'READY_FOR_PAYMENT') THEN 'complete_orders' ELSE 'manage_orders' END;
    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, v_req_perm)
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_orders') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', format('Permission "%s" required.', v_req_perm));
    END IF;

    IF v_ord.order_status IN ('COMPLETED', 'CANCELLED') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Completed or cancelled orders cannot be modified.');
    END IF;

    -- Enforce Before Pay / After Pay transition rules
    IF v_target = 'COMPLETED' THEN
        IF v_ord.payment_mode = 'BEFORE_PAY' THEN
            IF v_ord.payment_status <> 'PAID' THEN
                RETURN jsonb_build_object('success', FALSE, 'error', 'Before Pay mode: Order must be PAID in Pay Order before it can be marked COMPLETED.');
            END IF;
            v_final_status := 'COMPLETED';
        ELSE
            -- AFTER_PAY: clicking Complete before payment moves it into PAY ORDER (READY_FOR_PAYMENT)!
            IF v_ord.payment_status <> 'PAID' THEN
                v_final_status := 'READY_FOR_PAYMENT';
            ELSE
                v_final_status := 'COMPLETED';
            END IF;
        END IF;
    ELSIF v_target IN ('PREPARING', 'READY', 'CANCELLED') THEN
        v_final_status := v_target;
    ELSE
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid target status.');
    END IF;

    UPDATE public.customer_orders
    SET
        order_status = v_final_status,
        completed_at = CASE WHEN v_final_status = 'COMPLETED' THEN NOW() ELSE completed_at END,
        updated_at = NOW()
    WHERE id = v_ord.id;

    INSERT INTO public.order_status_history (
        business_id, order_id, from_status, to_status, from_payment_status, to_payment_status,
        actor, actor_role, notes
    ) VALUES (
        v_sess.business_id, v_ord.id, v_ord.order_status, v_final_status,
        v_ord.payment_status, v_ord.payment_status, v_sess.staff_name, v_sess.staff_role, p_notes
    );

    -- Release table if completed or cancelled and no other active orders on that table
    IF v_ord.table_id IS NOT NULL AND v_final_status IN ('COMPLETED', 'CANCELLED') THEN
        SELECT COUNT(*) INTO v_remaining_table_orders
        FROM public.customer_orders
        WHERE table_id = v_ord.table_id
          AND id <> v_ord.id
          AND order_status NOT IN ('COMPLETED', 'CANCELLED');
        IF v_remaining_table_orders = 0 THEN
            UPDATE public.store_tables SET status = 'AVAILABLE', updated_at = NOW() WHERE id = v_ord.table_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'orderId', v_ord.id,
        'newStatus', v_final_status,
        'paymentStatus', v_ord.payment_status
    );
END;
$$;

-- 17m. POS Modify Items on Unpaid Order (in PAY ORDER)
CREATE OR REPLACE FUNCTION public.rpc_pos_modify_order_items(
    p_session_token TEXT,
    p_order_id UUID,
    p_action TEXT, -- 'ADD', 'SET_QTY', 'REMOVE'
    p_product_id UUID DEFAULT NULL,
    p_quantity INTEGER DEFAULT 1,
    p_item_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_ord RECORD;
    v_prod RECORD;
    v_existing RECORD;
    v_new_qty INTEGER;
    v_subtotal NUMERIC(10, 2);
    v_tax NUMERIC(10, 2);
    v_grand NUMERIC(10, 2);
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'process_payments')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_orders') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission required to modify order items.');
    END IF;

    SELECT * INTO v_ord FROM public.customer_orders WHERE id = p_order_id AND business_id = v_sess.business_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Order not found.');
    END IF;

    IF v_ord.payment_status = 'PAID' OR v_ord.order_status IN ('COMPLETED', 'CANCELLED') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Cannot modify items on an already paid or completed order.');
    END IF;

    IF UPPER(p_action) = 'ADD' THEN
        SELECT * INTO v_prod FROM public.products WHERE id = p_product_id AND business_id = v_sess.business_id AND is_active = TRUE;
        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Product not found in store inventory.');
        END IF;

        SELECT * INTO v_existing FROM public.customer_order_items WHERE order_id = v_ord.id AND product_id = v_prod.id LIMIT 1;
        IF FOUND THEN
            v_new_qty := v_existing.quantity + GREATEST(1, p_quantity);
            UPDATE public.customer_order_items
            SET quantity = v_new_qty,
                line_total = ROUND(v_new_qty * unit_price - discount, 2)
            WHERE id = v_existing.id;
        ELSE
            v_new_qty := GREATEST(1, p_quantity);
            INSERT INTO public.customer_order_items (
                business_id, order_id, product_id, product_title, product_image, barcode,
                quantity, unit_price, discount, tax_rate, line_total, added_by
            ) VALUES (
                v_sess.business_id, v_ord.id, v_prod.id, v_prod.title, v_prod.image_url, v_prod.barcode,
                v_new_qty, v_prod.selling_price, 0, COALESCE(v_prod.tax_rate, 5.00),
                ROUND(v_new_qty * v_prod.selling_price, 2), v_sess.staff_name
            );
        END IF;

    ELSIF UPPER(p_action) = 'SET_QTY' THEN
        IF p_quantity <= 0 THEN
            DELETE FROM public.customer_order_items WHERE id = p_item_id AND order_id = v_ord.id;
        ELSE
            UPDATE public.customer_order_items
            SET quantity = p_quantity,
                line_total = ROUND(p_quantity * unit_price - discount, 2)
            WHERE id = p_item_id AND order_id = v_ord.id;
        END IF;

    ELSIF UPPER(p_action) = 'REMOVE' THEN
        IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_orders')
           AND v_sess.staff_role <> 'STORE_ADMIN' THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Permission "manage_orders" or Admin role required to remove items.');
        END IF;
        DELETE FROM public.customer_order_items WHERE id = p_item_id AND order_id = v_ord.id;
    END IF;

    -- Recalculate totals
    SELECT
        COALESCE(SUM(line_total), 0),
        COALESCE(SUM(ROUND(line_total * (tax_rate / 100.0), 2)), 0)
    INTO v_subtotal, v_tax
    FROM public.customer_order_items WHERE order_id = v_ord.id;

    v_grand := GREATEST(0, ROUND(v_subtotal - COALESCE(v_ord.discount_amount, 0) + v_tax, 2));

    UPDATE public.customer_orders
    SET subtotal = v_subtotal,
        tax_amount = v_tax,
        grand_total = v_grand,
        updated_at = NOW()
    WHERE id = v_ord.id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'subtotal', v_subtotal,
        'taxAmount', v_tax,
        'grandTotal', v_grand
    );
END;
$$;

-- 17n. POS Process Order Payment (Duplicate-proof & Atomic Stock Deduction)
CREATE OR REPLACE FUNCTION public.rpc_pos_process_order_payment(
    p_session_token TEXT,
    p_order_id UUID,
    p_payment_method TEXT,
    p_cash_tendered NUMERIC DEFAULT NULL,
    p_discount_amount NUMERIC DEFAULT 0,
    p_reference_id TEXT DEFAULT NULL,
    p_split_details JSONB DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_ord RECORD;
    v_item RECORD;
    v_prod RECORD;
    v_method TEXT := UPPER(TRIM(COALESCE(p_payment_method, 'CASH')));
    v_discount NUMERIC(10, 2) := GREATEST(0, COALESCE(p_discount_amount, 0));
    v_final_total NUMERIC(10, 2);
    v_change NUMERIC(10, 2) := 0;
    v_new_order_status TEXT;
    v_idem TEXT := COALESCE(NULLIF(TRIM(COALESCE(p_idempotency_key, '')), ''), encode(gen_random_bytes(16), 'hex'));
    v_existing_payment RECORD;
    v_remaining_table_orders INTEGER;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'process_payments') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission "process_payments" required.');
    END IF;

    -- Idempotency check
    SELECT * INTO v_existing_payment FROM public.order_payments WHERE idempotency_key = v_idem LIMIT 1;
    IF FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Duplicate payment request blocked (already processed).', 'code', 'DUPLICATE_PAYMENT');
    END IF;

    SELECT * INTO v_ord
    FROM public.customer_orders
    WHERE id = p_order_id AND business_id = v_sess.business_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Order not found.');
    END IF;

    IF v_ord.payment_status = 'PAID' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Order is already PAID. Duplicate payments are blocked.', 'code', 'ALREADY_PAID');
    END IF;

    IF v_ord.order_status = 'CANCELLED' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Cannot pay a cancelled order.');
    END IF;

    v_final_total := GREATEST(0, ROUND(v_ord.subtotal - LEAST(v_ord.subtotal, v_discount) + v_ord.tax_amount, 2));

    IF v_method = 'CASH' AND p_cash_tendered IS NOT NULL THEN
        IF p_cash_tendered < v_final_total THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Insufficient cash tendered.');
        END IF;
        v_change := ROUND(p_cash_tendered - v_final_total, 2);
    END IF;

    -- Record payment (protected by uq_order_paid_once index too)
    INSERT INTO public.order_payments (
        business_id, order_id, payment_method, amount, cash_tendered, change_due,
        reference_id, split_details, idempotency_key, status, processed_by
    ) VALUES (
        v_sess.business_id, v_ord.id, v_method, v_final_total, p_cash_tendered, v_change,
        p_reference_id, p_split_details, v_idem, 'SUCCESS', v_sess.staff_name
    );

    -- Deduct inventory ONCE atomically
    IF v_ord.stock_deducted = FALSE THEN
        FOR v_item IN SELECT * FROM public.customer_order_items WHERE order_id = v_ord.id AND product_id IS NOT NULL
        LOOP
            SELECT * INTO v_prod FROM public.products WHERE id = v_item.product_id AND business_id = v_sess.business_id FOR UPDATE;
            IF FOUND THEN
                UPDATE public.products
                SET stock = GREATEST(0, stock - v_item.quantity), updated_at = NOW()
                WHERE id = v_prod.id;

                INSERT INTO public.inventory_movements (
                    business_id, product_id, movement_type, quantity_delta,
                    stock_before, stock_after, reference_id, notes, actor
                ) VALUES (
                    v_sess.business_id, v_prod.id, 'SALE', -v_item.quantity,
                    v_prod.stock, GREATEST(0, v_prod.stock - v_item.quantity),
                    v_ord.id, format('Customer Order %s paid', v_ord.order_number), v_sess.staff_name
                );
            END IF;
        END LOOP;
    END IF;

    -- Transition order status per payment mode
    -- BEFORE_PAY: PAID (moves into Orders for prep/completion)
    -- AFTER_PAY: COMPLETED (moves directly to Order History)
    v_new_order_status := CASE WHEN v_ord.payment_mode = 'BEFORE_PAY' THEN 'PAID' ELSE 'COMPLETED' END;

    UPDATE public.customer_orders
    SET
        discount_amount = LEAST(v_ord.subtotal, v_discount),
        grand_total = v_final_total,
        payment_status = 'PAID',
        order_status = v_new_order_status,
        stock_deducted = TRUE,
        paid_at = NOW(),
        completed_at = CASE WHEN v_new_order_status = 'COMPLETED' THEN NOW() ELSE completed_at END,
        updated_at = NOW()
    WHERE id = v_ord.id;

    INSERT INTO public.order_status_history (
        business_id, order_id, from_status, to_status, from_payment_status, to_payment_status,
        actor, actor_role, notes
    ) VALUES (
        v_sess.business_id, v_ord.id, v_ord.order_status, v_new_order_status,
        v_ord.payment_status, 'PAID', v_sess.staff_name, v_sess.staff_role,
        format('Payment processed via %s (₹%s)', v_method, v_final_total)
    );

    -- Free table if order completed
    IF v_ord.table_id IS NOT NULL AND v_new_order_status = 'COMPLETED' THEN
        SELECT COUNT(*) INTO v_remaining_table_orders
        FROM public.customer_orders
        WHERE table_id = v_ord.table_id AND id <> v_ord.id AND order_status NOT IN ('COMPLETED', 'CANCELLED');
        IF v_remaining_table_orders = 0 THEN
            UPDATE public.store_tables SET status = 'AVAILABLE', updated_at = NOW() WHERE id = v_ord.table_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'orderId', v_ord.id,
        'orderNumber', v_ord.order_number,
        'paymentStatus', 'PAID',
        'orderStatus', v_new_order_status,
        'grandTotal', v_final_total,
        'changeDue', v_change
    );
END;
$$;

-- 17o. POS Table Management & Table QR Generation
CREATE OR REPLACE FUNCTION public.rpc_pos_manage_tables(
    p_session_token TEXT,
    p_action TEXT, -- 'LIST', 'CREATE', 'UPDATE', 'DELETE', 'REGENERATE_QR'
    p_table_id UUID DEFAULT NULL,
    p_table_number TEXT DEFAULT NULL,
    p_table_name TEXT DEFAULT NULL,
    p_capacity INTEGER DEFAULT 4,
    p_status TEXT DEFAULT 'AVAILABLE'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_tables JSONB;
    v_new_table RECORD;
    v_req_perm TEXT;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    v_req_perm := CASE WHEN UPPER(p_action) = 'REGENERATE_QR' THEN 'generate_table_qr' ELSE 'manage_tables' END;
    IF UPPER(p_action) <> 'LIST' AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, v_req_perm) THEN
        RETURN jsonb_build_object('success', FALSE, 'error', format('Permission "%s" required.', v_req_perm));
    END IF;

    IF UPPER(p_action) = 'CREATE' THEN
        INSERT INTO public.store_tables (business_id, table_number, table_name, capacity, status)
        VALUES (v_sess.business_id, TRIM(p_table_number), COALESCE(NULLIF(TRIM(p_table_name), ''), 'Table ' || TRIM(p_table_number)), GREATEST(1, COALESCE(p_capacity, 4)), COALESCE(p_status, 'AVAILABLE'))
        RETURNING * INTO v_new_table;
        RETURN jsonb_build_object('success', TRUE, 'table', to_jsonb(v_new_table));

    ELSIF UPPER(p_action) = 'UPDATE' THEN
        UPDATE public.store_tables
        SET table_number = COALESCE(NULLIF(TRIM(p_table_number), ''), table_number),
            table_name = COALESCE(NULLIF(TRIM(p_table_name), ''), table_name),
            capacity = COALESCE(p_capacity, capacity),
            status = COALESCE(p_status, status),
            updated_at = NOW()
        WHERE id = p_table_id AND business_id = v_sess.business_id
        RETURNING * INTO v_new_table;
        RETURN jsonb_build_object('success', TRUE, 'table', to_jsonb(v_new_table));

    ELSIF UPPER(p_action) = 'REGENERATE_QR' THEN
        UPDATE public.store_tables
        SET public_token = encode(gen_random_bytes(12), 'hex'), updated_at = NOW()
        WHERE id = p_table_id AND business_id = v_sess.business_id
        RETURNING * INTO v_new_table;
        RETURN jsonb_build_object('success', TRUE, 'table', to_jsonb(v_new_table));

    ELSIF UPPER(p_action) = 'DELETE' THEN
        DELETE FROM public.store_tables WHERE id = p_table_id AND business_id = v_sess.business_id;
        RETURN jsonb_build_object('success', TRUE);
    END IF;

    -- LIST with active orders per table
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', t.id,
        'tableNumber', t.table_number,
        'tableName', t.table_name,
        'capacity', t.capacity,
        'status', t.status,
        'publicToken', t.public_token,
        'isActive', t.is_active,
        'activeOrders', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', o.id,
                'orderNumber', o.order_number,
                'orderStatus', o.order_status,
                'paymentStatus', o.payment_status,
                'grandTotal', o.grand_total,
                'createdAt', o.created_at
            ) ORDER BY o.created_at DESC)
            FROM public.customer_orders o
            WHERE o.table_id = t.id AND o.order_status NOT IN ('COMPLETED', 'CANCELLED')
        ), '[]'::JSONB)
    ) ORDER BY t.table_number ASC), '[]'::JSONB)
    INTO v_tables
    FROM public.store_tables t
    WHERE t.business_id = v_sess.business_id AND t.is_active = TRUE;

    RETURN jsonb_build_object('success', TRUE, 'tables', v_tables);
END;
$$;

-- 17p. POS Store Customization & Settings Management
CREATE OR REPLACE FUNCTION public.rpc_pos_customization(
    p_session_token TEXT,
    p_action TEXT, -- 'GET', 'SAVE_DRAFT', 'PUBLISH', 'RESTORE_DEFAULT', 'SAVE_SETTINGS'
    p_config JSONB DEFAULT NULL,
    p_settings JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_biz RECORD;
    v_draft RECORD;
    v_pub RECORD;
    v_set RECORD;
    v_default_cfg JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF UPPER(p_action) <> 'GET' AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_store_customization') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission "manage_store_customization" or Admin access required.');
    END IF;

    SELECT * INTO v_biz FROM public.businesses WHERE id = v_sess.business_id;

    IF UPPER(p_action) = 'SAVE_DRAFT' AND p_config IS NOT NULL THEN
        INSERT INTO public.store_customization_drafts (business_id, draft_config, updated_by, updated_at)
        VALUES (v_sess.business_id, p_config, v_sess.staff_name, NOW())
        ON CONFLICT (business_id) DO UPDATE SET
            draft_config = EXCLUDED.draft_config,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW();

    ELSIF UPPER(p_action) = 'PUBLISH' THEN
        IF p_config IS NOT NULL THEN
            INSERT INTO public.store_customization_drafts (business_id, draft_config, updated_by, updated_at)
            VALUES (v_sess.business_id, p_config, v_sess.staff_name, NOW())
            ON CONFLICT (business_id) DO UPDATE SET
                draft_config = EXCLUDED.draft_config,
                updated_by = EXCLUDED.updated_by,
                updated_at = NOW();
        END IF;

        SELECT draft_config INTO v_draft FROM public.store_customization_drafts WHERE business_id = v_sess.business_id;
        INSERT INTO public.store_customizations (business_id, published_config, is_published, published_at, updated_at)
        VALUES (v_sess.business_id, COALESCE(p_config, v_draft.draft_config, '{}'::JSONB), TRUE, NOW(), NOW())
        ON CONFLICT (business_id) DO UPDATE SET
            published_config = EXCLUDED.published_config,
            is_published = TRUE,
            published_at = NOW(),
            updated_at = NOW();

        -- Sync store display name / logo / cover / description onto businesses for discovery
        UPDATE public.businesses
        SET
            name = COALESCE(NULLIF(TRIM(COALESCE(p_config->>'storeName', v_draft.draft_config->>'storeName', '')), ''), name),
            logo_url = COALESCE(NULLIF(p_config->>'logoUrl', ''), NULLIF(v_draft.draft_config->>'logoUrl', ''), logo_url),
            cover_image_url = COALESCE(NULLIF(p_config->>'coverImageUrl', ''), NULLIF(v_draft.draft_config->>'coverImageUrl', ''), cover_image_url),
            short_description = COALESCE(NULLIF(p_config->>'tagline', ''), NULLIF(v_draft.draft_config->>'tagline', ''), short_description),
            updated_at = NOW()
        WHERE id = v_sess.business_id;

    ELSIF UPPER(p_action) = 'RESTORE_DEFAULT' THEN
        -- Preserve business name, logo, products, orders, QR codes; restore Food Dash default theme & visual config
        v_default_cfg := jsonb_build_object(
            'storeName', v_biz.name,
            'tagline', COALESCE(v_biz.short_description, 'Fresh quality products delivered fast.'),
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
                'heading', CASE WHEN v_biz.store_type = 'FOOD' THEN 'Quick and Tasty Food Delivered with a Dash of Speed' ELSE 'Fresh and Quality Groceries Delivered with a Dash of Speed' END,
                'highlightWords', 'Tasty,Food Delivered,Dash,Fresh,Groceries',
                'description', COALESCE(v_biz.short_description, 'Experience fresh quality selections prepared and packed carefully for your table or doorstep.'),
                'ctaText', 'Order Now',
                'heroImageUrl', ''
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
                'address', ''
            )
        );
        INSERT INTO public.store_customization_drafts (business_id, draft_config, updated_by, updated_at)
        VALUES (v_sess.business_id, v_default_cfg, v_sess.staff_name, NOW())
        ON CONFLICT (business_id) DO UPDATE SET draft_config = v_default_cfg, updated_at = NOW();

        INSERT INTO public.store_customizations (business_id, published_config, is_published, published_at, updated_at)
        VALUES (v_sess.business_id, v_default_cfg, TRUE, NOW(), NOW())
        ON CONFLICT (business_id) DO UPDATE SET published_config = v_default_cfg, is_published = TRUE, published_at = NOW(), updated_at = NOW();

    ELSIF UPPER(p_action) = 'SAVE_SETTINGS' AND p_settings IS NOT NULL THEN
        IF v_sess.staff_role <> 'STORE_ADMIN' THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Only Store Administrators can update payment mode and store settings.');
        END IF;

        INSERT INTO public.store_settings (
            business_id, payment_mode, live_cart_label, live_cart_message, live_cart_eta_minutes,
            pick_label, pick_message, pick_eta_minutes, opening_hours, updated_at
        ) VALUES (
            v_sess.business_id,
            CASE WHEN UPPER(COALESCE(p_settings->>'paymentMode', 'AFTER_PAY')) = 'BEFORE_PAY' THEN 'BEFORE_PAY' ELSE 'AFTER_PAY' END,
            COALESCE(NULLIF(p_settings->>'liveCartLabel', ''), 'Live Cart'),
            COALESCE(NULLIF(p_settings->>'liveCartMessage', ''), 'Please wait a few minutes while your order is prepared.'),
            COALESCE((p_settings->>'liveCartEtaMinutes')::INTEGER, 10),
            COALESCE(NULLIF(p_settings->>'pickLabel', ''), 'Pick'),
            COALESCE(NULLIF(p_settings->>'pickMessage', ''), 'Your order will be ready for collection. Please come after approximately 30 minutes.'),
            COALESCE((p_settings->>'pickEtaMinutes')::INTEGER, 30),
            COALESCE(p_settings->'openingHours', '{"mon_fri":"09:00 AM - 10:00 PM","sat_sun":"09:00 AM - 11:00 PM"}'::JSONB),
            NOW()
        )
        ON CONFLICT (business_id) DO UPDATE SET
            payment_mode = EXCLUDED.payment_mode,
            live_cart_label = EXCLUDED.live_cart_label,
            live_cart_message = EXCLUDED.live_cart_message,
            live_cart_eta_minutes = EXCLUDED.live_cart_eta_minutes,
            pick_label = EXCLUDED.pick_label,
            pick_message = EXCLUDED.pick_message,
            pick_eta_minutes = EXCLUDED.pick_eta_minutes,
            opening_hours = EXCLUDED.opening_hours,
            updated_at = NOW();
    END IF;

    SELECT * INTO v_draft FROM public.store_customization_drafts WHERE business_id = v_sess.business_id;
    SELECT * INTO v_pub FROM public.store_customizations WHERE business_id = v_sess.business_id;
    SELECT * INTO v_set FROM public.store_settings WHERE business_id = v_sess.business_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'store', jsonb_build_object(
            'id', v_biz.id,
            'slug', v_biz.slug,
            'name', v_biz.name,
            'category', v_biz.business_category,
            'storeType', COALESCE(v_biz.store_type, 'RETAIL'),
            'publicQrToken', v_biz.public_qr_token,
            'currency', COALESCE(v_biz.currency, '₹')
        ),
        'draftConfig', COALESCE(v_draft.draft_config, v_pub.published_config, '{}'::JSONB),
        'publishedConfig', COALESCE(v_pub.published_config, '{}'::JSONB),
        'publishedAt', v_pub.published_at,
        'settings', jsonb_build_object(
            'paymentMode', COALESCE(v_set.payment_mode, 'AFTER_PAY'),
            'liveCartLabel', COALESCE(v_set.live_cart_label, 'Live Cart'),
            'liveCartMessage', COALESCE(v_set.live_cart_message, 'Please wait a few minutes while your order is prepared.'),
            'liveCartEtaMinutes', COALESCE(v_set.live_cart_eta_minutes, 10),
            'pickLabel', COALESCE(v_set.pick_label, 'Pick'),
            'pickMessage', COALESCE(v_set.pick_message, 'Your order will be ready for collection. Please come after approximately 30 minutes.'),
            'pickEtaMinutes', COALESCE(v_set.pick_eta_minutes, 30),
            'openingHours', COALESCE(v_set.opening_hours, '{}'::JSONB)
        )
    );
END;
$$;

-- 17q. POS Barcode Lookup & One-Time Atomic Product Registration
CREATE OR REPLACE FUNCTION public.rpc_pos_barcode_product(
    p_session_token TEXT,
    p_action TEXT, -- 'LOOKUP', 'REGISTER', 'LIST'
    p_barcode TEXT DEFAULT NULL,
    p_product JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_prod RECORD;
    v_clean_code TEXT := TRIM(COALESCE(p_barcode, ''));
    v_sku TEXT;
    v_prods JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF UPPER(p_action) = 'LIST' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', p.id,
            'brandId', p.business_id,
            'barcode', p.barcode,
            'sku', p.sku,
            'title', p.title,
            'description', COALESCE(p.description, ''),
            'brand', COALESCE(p.brand_name, ''),
            'category', COALESCE(p.category_name, 'General'),
            'unit', COALESCE(p.unit, 'Pcs'),
            'costPrice', COALESCE(p.cost_price, 0),
            'mrp', COALESCE(p.mrp, p.selling_price),
            'sellingPrice', p.selling_price,
            'taxRate', COALESCE(p.tax_rate, 5),
            'stock', p.stock,
            'lowStockThreshold', COALESCE(p.low_stock_threshold, 10),
            'image', p.image_url,
            'isActive', p.is_active,
            'isFeatured', p.is_featured,
            'displayOrder', p.display_order
        ) ORDER BY p.created_at DESC), '[]'::JSONB)
        INTO v_prods
        FROM public.products p WHERE p.business_id = v_sess.business_id;
        RETURN jsonb_build_object('success', TRUE, 'products', v_prods);
    END IF;

    IF v_clean_code = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Barcode value is required.');
    END IF;

    -- Search existing store inventory first
    SELECT * INTO v_prod
    FROM public.products
    WHERE business_id = v_sess.business_id AND barcode = v_clean_code
    LIMIT 1;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', TRUE,
            'found', TRUE,
            'created', FALSE,
            'product', jsonb_build_object(
                'id', v_prod.id,
                'barcode', v_prod.barcode,
                'sku', v_prod.sku,
                'title', v_prod.title,
                'description', COALESCE(v_prod.description, ''),
                'category', COALESCE(v_prod.category_name, 'General'),
                'unit', COALESCE(v_prod.unit, 'Pcs'),
                'costPrice', COALESCE(v_prod.cost_price, 0),
                'mrp', COALESCE(v_prod.mrp, v_prod.selling_price),
                'sellingPrice', v_prod.selling_price,
                'taxRate', COALESCE(v_prod.tax_rate, 5),
                'stock', v_prod.stock,
                'lowStockThreshold', COALESCE(v_prod.low_stock_threshold, 10),
                'image', v_prod.image_url,
                'isActive', v_prod.is_active
            )
        );
    END IF;

    IF UPPER(p_action) = 'LOOKUP' THEN
        RETURN jsonb_build_object('success', TRUE, 'found', FALSE, 'created', FALSE);
    END IF;

    -- REGISTER unknown barcode (requires manage_barcode_products, manage_inventory, inventory_edit, or STORE_ADMIN)
    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_barcode_products')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_inventory')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'inventory_edit') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission "manage_barcode_products" required to register new products.');
    END IF;

    IF p_product IS NULL OR TRIM(COALESCE(p_product->>'title', '')) = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Product name is required for registration.');
    END IF;

    v_sku := COALESCE(NULLIF(TRIM(COALESCE(p_product->>'sku', '')), ''), 'SKU-' || RIGHT(v_clean_code, 6));

    -- Atomic one-time insert guarded by uq_business_barcode
    INSERT INTO public.products (
        business_id, barcode, sku, title, description, category_name, unit,
        cost_price, mrp, selling_price, tax_rate, stock, low_stock_threshold, image_url, is_active
    ) VALUES (
        v_sess.business_id,
        v_clean_code,
        v_sku,
        TRIM(p_product->>'title'),
        NULLIF(TRIM(COALESCE(p_product->>'description', '')), ''),
        COALESCE(NULLIF(TRIM(COALESCE(p_product->>'category', '')), ''), 'General'),
        COALESCE(NULLIF(TRIM(COALESCE(p_product->>'unit', '')), ''), 'Pcs'),
        COALESCE((p_product->>'costPrice')::NUMERIC, 0),
        COALESCE((p_product->>'mrp')::NUMERIC, COALESCE((p_product->>'sellingPrice')::NUMERIC, 0)),
        COALESCE((p_product->>'sellingPrice')::NUMERIC, 0),
        COALESCE((p_product->>'taxRate')::NUMERIC, 5),
        COALESCE((p_product->>'stock')::INTEGER, 1),
        COALESCE((p_product->>'lowStockThreshold')::INTEGER, 10),
        NULLIF(TRIM(COALESCE(p_product->>'image', '')), ''),
        COALESCE((p_product->>'isActive')::BOOLEAN, TRUE)
    )
    ON CONFLICT (business_id, barcode) DO NOTHING
    RETURNING * INTO v_prod;

    IF NOT FOUND THEN
        -- Simultaneous scan already registered this barcode; return the existing record!
        SELECT * INTO v_prod FROM public.products WHERE business_id = v_sess.business_id AND barcode = v_clean_code LIMIT 1;
        RETURN jsonb_build_object(
            'success', TRUE,
            'found', TRUE,
            'created', FALSE,
            'product', jsonb_build_object(
                'id', v_prod.id,
                'barcode', v_prod.barcode,
                'sku', v_prod.sku,
                'title', v_prod.title,
                'category', COALESCE(v_prod.category_name, 'General'),
                'unit', COALESCE(v_prod.unit, 'Pcs'),
                'costPrice', COALESCE(v_prod.cost_price, 0),
                'sellingPrice', v_prod.selling_price,
                'taxRate', COALESCE(v_prod.tax_rate, 5),
                'stock', v_prod.stock,
                'image', v_prod.image_url,
                'isActive', v_prod.is_active
            )
        );
    END IF;

    INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type, quantity_delta, stock_before, stock_after,
        notes, actor
    ) VALUES (
        v_sess.business_id, v_prod.id, 'INITIAL', v_prod.stock, 0, v_prod.stock,
        format('One-time barcode registration (%s)', v_clean_code), v_sess.staff_name
    );

    RETURN jsonb_build_object(
        'success', TRUE,
        'found', FALSE,
        'created', TRUE,
        'product', jsonb_build_object(
            'id', v_prod.id,
            'barcode', v_prod.barcode,
            'sku', v_prod.sku,
            'title', v_prod.title,
            'description', COALESCE(v_prod.description, ''),
            'category', COALESCE(v_prod.category_name, 'General'),
            'unit', COALESCE(v_prod.unit, 'Pcs'),
            'costPrice', COALESCE(v_prod.cost_price, 0),
            'mrp', COALESCE(v_prod.mrp, v_prod.selling_price),
            'sellingPrice', v_prod.selling_price,
            'taxRate', COALESCE(v_prod.tax_rate, 5),
            'stock', v_prod.stock,
            'lowStockThreshold', COALESCE(v_prod.low_stock_threshold, 10),
            'image', v_prod.image_url,
            'isActive', v_prod.is_active
        )
    );
END;
$$;

-- 17r. Enterprise-Only Order Alarm RPC (Does NOT complete order)
CREATE OR REPLACE FUNCTION public.rpc_pos_trigger_order_alarm(
    p_session_token TEXT,
    p_order_id UUID,
    p_message TEXT DEFAULT 'Your order is ready!'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_ord RECORD;
    v_alarm RECORD;
    v_has_push BOOLEAN := FALSE;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF v_sess.plan_id <> 'enterprise' THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'error', 'Order Alarm is exclusively available on the Multi-Chain Enterprise (₹3,299/month) plan.',
            'code', 'PLAN_UPGRADE_REQUIRED'
        );
    END IF;

    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'use_order_alarm') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission "use_order_alarm" required.');
    END IF;

    SELECT * INTO v_ord
    FROM public.customer_orders
    WHERE id = p_order_id AND business_id = v_sess.business_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Order not found in your store.');
    END IF;

    IF v_ord.order_status IN ('COMPLETED', 'CANCELLED') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Cannot trigger alarm for an already completed or cancelled order.');
    END IF;

    SELECT EXISTS(
        SELECT 1 FROM public.order_push_subscriptions WHERE order_id = v_ord.id
    ) INTO v_has_push;

    INSERT INTO public.order_alarms (
        business_id, order_id, triggered_by, message, delivery_channel, delivery_status
    ) VALUES (
        v_sess.business_id,
        v_ord.id,
        v_sess.staff_name,
        COALESCE(NULLIF(TRIM(COALESCE(p_message, '')), ''), 'Your order is ready!'),
        CASE WHEN v_has_push THEN 'WEB_PUSH_AND_REALTIME' ELSE 'IN_APP_REALTIME_POLL' END,
        'SENT_TO_ACTIVE_CHANNEL'
    )
    RETURNING * INTO v_alarm;

    RETURN jsonb_build_object(
        'success', TRUE,
        'alarm', jsonb_build_object(
            'id', v_alarm.id,
            'orderId', v_alarm.order_id,
            'orderNumber', v_ord.order_number,
            'message', v_alarm.message,
            'deliveryChannel', v_alarm.delivery_channel,
            'deliveryStatus', v_alarm.delivery_status,
            'hasPushSubscriber', v_has_push,
            'createdAt', v_alarm.created_at
        )
    );
END;
$$;

-- 17s. POS Upsert / Feature / Adjust Product in Store Inventory
CREATE OR REPLACE FUNCTION public.rpc_pos_manage_product(
    p_session_token TEXT,
    p_action TEXT, -- 'UPSERT', 'DELETE', 'ADJUST_STOCK', 'SET_FEATURED'
    p_product JSONB DEFAULT NULL,
    p_product_id UUID DEFAULT NULL,
    p_stock_delta INTEGER DEFAULT 0,
    p_movement_type TEXT DEFAULT 'RESTOCK',
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_prod RECORD;
    v_new_stock INTEGER;
    v_id UUID;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_inventory')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'inventory_edit')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_store_customization') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission "manage_inventory" required.');
    END IF;

    IF UPPER(p_action) = 'UPSERT' AND p_product IS NOT NULL THEN
        v_id := NULLIF(p_product->>'id', '')::UUID;
        IF v_id IS NOT NULL THEN
            UPDATE public.products
            SET
                title = COALESCE(NULLIF(TRIM(p_product->>'title'), ''), title),
                description = COALESCE(p_product->>'description', description),
                category_name = COALESCE(NULLIF(TRIM(p_product->>'category'), ''), category_name),
                barcode = COALESCE(NULLIF(TRIM(p_product->>'barcode'), ''), barcode),
                sku = COALESCE(NULLIF(TRIM(p_product->>'sku'), ''), sku),
                unit = COALESCE(NULLIF(TRIM(p_product->>'unit'), ''), unit),
                cost_price = COALESCE((p_product->>'costPrice')::NUMERIC, cost_price),
                mrp = COALESCE((p_product->>'mrp')::NUMERIC, mrp),
                selling_price = COALESCE((p_product->>'sellingPrice')::NUMERIC, selling_price),
                tax_rate = COALESCE((p_product->>'taxRate')::NUMERIC, tax_rate),
                stock = COALESCE((p_product->>'stock')::INTEGER, stock),
                low_stock_threshold = COALESCE((p_product->>'lowStockThreshold')::INTEGER, low_stock_threshold),
                image_url = COALESCE(p_product->>'image', image_url),
                is_active = COALESCE((p_product->>'isActive')::BOOLEAN, is_active),
                is_featured = COALESCE((p_product->>'isFeatured')::BOOLEAN, is_featured),
                display_order = COALESCE((p_product->>'displayOrder')::INTEGER, display_order),
                updated_at = NOW()
            WHERE id = v_id AND business_id = v_sess.business_id
            RETURNING * INTO v_prod;
        ELSE
            INSERT INTO public.products (
                business_id, barcode, sku, title, description, category_name, unit,
                cost_price, mrp, selling_price, tax_rate, stock, low_stock_threshold,
                image_url, is_active, is_featured, display_order
            ) VALUES (
                v_sess.business_id,
                TRIM(p_product->>'barcode'),
                COALESCE(NULLIF(TRIM(p_product->>'sku'), ''), 'SKU-' || RIGHT(TRIM(p_product->>'barcode'), 6)),
                TRIM(p_product->>'title'),
                p_product->>'description',
                COALESCE(NULLIF(TRIM(p_product->>'category'), ''), 'General'),
                COALESCE(NULLIF(TRIM(p_product->>'unit'), ''), 'Pcs'),
                COALESCE((p_product->>'costPrice')::NUMERIC, 0),
                COALESCE((p_product->>'mrp')::NUMERIC, COALESCE((p_product->>'sellingPrice')::NUMERIC, 0)),
                COALESCE((p_product->>'sellingPrice')::NUMERIC, 0),
                COALESCE((p_product->>'taxRate')::NUMERIC, 5),
                COALESCE((p_product->>'stock')::INTEGER, 0),
                COALESCE((p_product->>'lowStockThreshold')::INTEGER, 10),
                NULLIF(TRIM(COALESCE(p_product->>'image', '')), ''),
                COALESCE((p_product->>'isActive')::BOOLEAN, TRUE),
                COALESCE((p_product->>'isFeatured')::BOOLEAN, FALSE),
                COALESCE((p_product->>'displayOrder')::INTEGER, 0)
            )
            ON CONFLICT (business_id, barcode) DO UPDATE SET
                title = EXCLUDED.title,
                description = COALESCE(EXCLUDED.description, public.products.description),
                category_name = EXCLUDED.category_name,
                cost_price = EXCLUDED.cost_price,
                mrp = EXCLUDED.mrp,
                selling_price = EXCLUDED.selling_price,
                tax_rate = EXCLUDED.tax_rate,
                stock = EXCLUDED.stock,
                image_url = COALESCE(EXCLUDED.image_url, public.products.image_url),
                is_active = EXCLUDED.is_active,
                is_featured = EXCLUDED.is_featured,
                display_order = EXCLUDED.display_order,
                updated_at = NOW()
            RETURNING * INTO v_prod;
        END IF;

        RETURN jsonb_build_object('success', TRUE, 'product', to_jsonb(v_prod));

    ELSIF UPPER(p_action) = 'ADJUST_STOCK' AND p_product_id IS NOT NULL THEN
        SELECT * INTO v_prod FROM public.products WHERE id = p_product_id AND business_id = v_sess.business_id FOR UPDATE;
        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Product not found.');
        END IF;
        v_new_stock := GREATEST(0, v_prod.stock + p_stock_delta);
        UPDATE public.products SET stock = v_new_stock, updated_at = NOW() WHERE id = v_prod.id;
        INSERT INTO public.inventory_movements (
            business_id, product_id, movement_type, quantity_delta, stock_before, stock_after, notes, actor
        ) VALUES (
            v_sess.business_id, v_prod.id, UPPER(COALESCE(p_movement_type, 'ADJUSTMENT')),
            p_stock_delta, v_prod.stock, v_new_stock, p_notes, v_sess.staff_name
        );
        RETURN jsonb_build_object('success', TRUE, 'stock', v_new_stock);

    ELSIF UPPER(p_action) = 'SET_FEATURED' AND p_product_id IS NOT NULL THEN
        UPDATE public.products
        SET is_featured = COALESCE((p_product->>'isFeatured')::BOOLEAN, TRUE),
            display_order = COALESCE((p_product->>'displayOrder')::INTEGER, display_order),
            updated_at = NOW()
        WHERE id = p_product_id AND business_id = v_sess.business_id
        RETURNING * INTO v_prod;
        RETURN jsonb_build_object('success', TRUE, 'product', to_jsonb(v_prod));

    ELSIF UPPER(p_action) = 'DELETE' AND p_product_id IS NOT NULL THEN
        UPDATE public.products SET is_active = FALSE, updated_at = NOW()
        WHERE id = p_product_id AND business_id = v_sess.business_id;
        RETURN jsonb_build_object('success', TRUE);
    END IF;

    RETURN jsonb_build_object('success', FALSE, 'error', 'Unsupported product action.');
END;
$$;

-- 17t. Save Guest Push Subscription for Enterprise Order Alarm
CREATE OR REPLACE FUNCTION public.rpc_save_guest_push_subscription(
    p_order_id UUID,
    p_guest_token TEXT,
    p_subscription JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ord RECORD;
BEGIN
    SELECT * INTO v_ord
    FROM public.customer_orders
    WHERE id = p_order_id AND guest_session_token = TRIM(COALESCE(p_guest_token, ''))
    LIMIT 1;

    IF NOT FOUND THEN RETURN FALSE; END IF;

    INSERT INTO public.order_push_subscriptions (business_id, order_id, guest_session_token, subscription)
    VALUES (v_ord.business_id, v_ord.id, v_ord.guest_session_token, p_subscription);

    RETURN TRUE;
END;
$$;
