-- ==============================================================================
-- OLLIE AI: UNIVERSAL IDENTITY RECOGNITION, ISOLATED SESSIONS & ACCURATE INTEL
-- Additive Migration Only — Preserves all existing tables, columns, and data.
-- ==============================================================================

-- 1. Identify user or shop by Registered Shop Number / User ID (public-safe preview only)
CREATE OR REPLACE FUNCTION public.rpc_ollie_identify_user(p_identifier TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_clean TEXT := TRIM(COALESCE(p_identifier, ''));
    v_match_count INTEGER := 0;
    v_staff RECORD;
BEGIN
    IF v_clean = '' OR LENGTH(v_clean) < 2 OR LENGTH(v_clean) > 64 OR v_clean !~ '^[A-Za-z0-9._@-]+$' THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'code', 'INVALID_ID',
            'error', 'Please enter a valid registered Shop Number or User ID (e.g., A2007 or brd-1361).'
        );
    END IF;

    -- First check exact (case-insensitive) match on staff_records.employee_id
    SELECT COUNT(*) INTO v_match_count
    FROM public.staff_records sr
    JOIN public.businesses b ON b.id = sr.business_id
    WHERE LOWER(TRIM(sr.employee_id)) = LOWER(v_clean)
      AND sr.is_active = TRUE
      AND b.is_active = TRUE
      AND COALESCE(b.registration_status, 'ACTIVE') = 'ACTIVE';

    IF v_match_count > 1 THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'code', 'DUPLICATE_ID',
            'error', 'Multiple accounts share this User ID. Please enter your unique Shop Number instead.'
        );
    END IF;

    IF v_match_count = 1 THEN
        SELECT
            sr.id AS staff_id,
            sr.business_id,
            sr.name AS full_name,
            sr.employee_id AS registered_id,
            sr.role,
            sr.avatar_url,
            b.slug AS shop_slug,
            b.name AS organization_name,
            b.store_type,
            b.currency,
            o.name AS outlet_name
        INTO v_staff
        FROM public.staff_records sr
        JOIN public.businesses b ON b.id = sr.business_id
        LEFT JOIN public.outlets o ON o.id = sr.outlet_id
        WHERE LOWER(TRIM(sr.employee_id)) = LOWER(v_clean)
          AND sr.is_active = TRUE
          AND b.is_active = TRUE
          AND COALESCE(b.registration_status, 'ACTIVE') = 'ACTIVE'
        LIMIT 1;
    ELSE
        -- Fallback: match by businesses.slug (Shop Number)
        SELECT
            sr.id AS staff_id,
            sr.business_id,
            sr.name AS full_name,
            sr.employee_id AS registered_id,
            sr.role,
            sr.avatar_url,
            b.slug AS shop_slug,
            b.name AS organization_name,
            b.store_type,
            b.currency,
            o.name AS outlet_name
        INTO v_staff
        FROM public.businesses b
        JOIN public.staff_records sr ON sr.business_id = b.id AND sr.is_active = TRUE
        LEFT JOIN public.outlets o ON o.id = sr.outlet_id
        WHERE LOWER(TRIM(b.slug)) = LOWER(v_clean)
          AND b.is_active = TRUE
          AND COALESCE(b.registration_status, 'ACTIVE') = 'ACTIVE'
        ORDER BY CASE WHEN sr.role = 'STORE_ADMIN' THEN 0 ELSE 1 END, sr.created_at ASC
        LIMIT 1;
    END IF;

    IF NOT FOUND OR v_staff.staff_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'code', 'NOT_FOUND',
            'error', 'No registered account found for "' || v_clean || '". Please check your Shop Number / User ID and try again.'
        );
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'candidate', jsonb_build_object(
            'staffId', v_staff.staff_id,
            'businessId', v_staff.business_id,
            'fullName', NULLIF(TRIM(COALESCE(v_staff.full_name, '')), ''),
            'registeredId', v_staff.registered_id,
            'shopSlug', v_staff.shop_slug,
            'organizationName', NULLIF(TRIM(COALESCE(v_staff.organization_name, '')), ''),
            'outletName', NULLIF(TRIM(COALESCE(v_staff.outlet_name, '')), ''),
            'role', v_staff.role,
            'avatarUrl', NULLIF(TRIM(COALESCE(v_staff.avatar_url, '')), ''),
            'missingProfile', (NULLIF(TRIM(COALESCE(v_staff.full_name, '')), '') IS NULL OR NULLIF(TRIM(COALESCE(v_staff.organization_name, '')), '') IS NULL)
        )
    );
END;
$$;

-- 2. Confirm identity & mint a server-validated staff_sessions token
CREATE OR REPLACE FUNCTION public.rpc_ollie_confirm_identity(p_staff_id UUID, p_business_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_staff RECORD;
    v_raw_token TEXT;
    v_token_hash TEXT;
    v_expires TIMESTAMPTZ;
BEGIN
    IF p_staff_id IS NULL OR p_business_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID_REQUEST', 'error', 'Invalid identity confirmation request.');
    END IF;

    SELECT
        sr.id AS staff_id,
        sr.business_id,
        sr.name AS full_name,
        sr.employee_id AS registered_id,
        sr.role,
        sr.permissions,
        sr.avatar_url,
        b.slug AS shop_slug,
        b.name AS organization_name,
        COALESCE(b.store_type, 'RETAIL') AS store_type,
        COALESCE(b.currency, '₹') AS currency,
        o.name AS outlet_name
    INTO v_staff
    FROM public.staff_records sr
    JOIN public.businesses b ON b.id = sr.business_id
    LEFT JOIN public.outlets o ON o.id = sr.outlet_id
    WHERE sr.id = p_staff_id
      AND sr.business_id = p_business_id
      AND sr.is_active = TRUE
      AND b.is_active = TRUE
      AND COALESCE(b.registration_status, 'ACTIVE') = 'ACTIVE'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'NOT_FOUND', 'error', 'Registered user record is no longer active or available.');
    END IF;

    v_raw_token := encode(gen_random_bytes(32), 'hex');
    v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');
    v_expires := NOW() + INTERVAL '7 days';

    INSERT INTO public.staff_sessions (business_id, staff_id, token_hash, role, expires_at)
    VALUES (v_staff.business_id, v_staff.staff_id, v_token_hash, v_staff.role, v_expires);

    RETURN jsonb_build_object(
        'success', TRUE,
        'session_token', v_raw_token,
        'expires_at', EXTRACT(EPOCH FROM v_expires) * 1000,
        'user', jsonb_build_object(
            'staffId', v_staff.staff_id,
            'businessId', v_staff.business_id,
            'fullName', v_staff.full_name,
            'registeredId', v_staff.registered_id,
            'shopSlug', v_staff.shop_slug,
            'organizationName', v_staff.organization_name,
            'outletName', v_staff.outlet_name,
            'role', v_staff.role,
            'permissions', v_staff.permissions,
            'avatarUrl', v_staff.avatar_url,
            'storeType', v_staff.store_type,
            'currency', v_staff.currency
        )
    );
END;
$$;

-- 3. Get current verified OLLIE session user
CREATE OR REPLACE FUNCTION public.rpc_ollie_get_session_user(p_session_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_user RECORD;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'error', 'Your session has expired. Please enter your registered ID again.');
    END IF;

    SELECT
        sr.id AS staff_id,
        sr.business_id,
        sr.name AS full_name,
        sr.employee_id AS registered_id,
        sr.role,
        sr.permissions,
        sr.avatar_url,
        b.slug AS shop_slug,
        b.name AS organization_name,
        COALESCE(b.store_type, 'RETAIL') AS store_type,
        COALESCE(b.currency, '₹') AS currency,
        o.name AS outlet_name
    INTO v_user
    FROM public.staff_records sr
    JOIN public.businesses b ON b.id = sr.business_id
    LEFT JOIN public.outlets o ON o.id = sr.outlet_id
    WHERE sr.id = v_sess.staff_id
      AND sr.business_id = v_sess.business_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'NOT_FOUND', 'error', 'User profile not found.');
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'user', jsonb_build_object(
            'staffId', v_user.staff_id,
            'businessId', v_user.business_id,
            'fullName', v_user.full_name,
            'registeredId', v_user.registered_id,
            'shopSlug', v_user.shop_slug,
            'organizationName', v_user.organization_name,
            'outletName', v_user.outlet_name,
            'role', v_user.role,
            'permissions', v_user.permissions,
            'avatarUrl', v_user.avatar_url,
            'storeType', v_user.store_type,
            'currency', v_user.currency
        )
    );
END;
$$;

-- 4. Revoke OLLIE session on logout / account switch
CREATE OR REPLACE FUNCTION public.rpc_ollie_revoke_session(p_session_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_hash TEXT;
BEGIN
    IF p_session_token IS NOT NULL AND LENGTH(TRIM(p_session_token)) >= 16 THEN
        v_hash := encode(digest(TRIM(p_session_token), 'sha256'), 'hex');
        UPDATE public.staff_sessions
        SET revoked_at = NOW()
        WHERE token_hash = v_hash
          AND revoked_at IS NULL;
    END IF;
    RETURN jsonb_build_object('success', TRUE);
END;
$$;

-- 5. List isolated OLLIE conversations for verified user
CREATE OR REPLACE FUNCTION public.rpc_ollie_list_conversations(p_session_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_rows JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'error', 'Session expired.');
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.updated_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT id, business_id, staff_id, title, created_at, updated_at
        FROM public.ollie_conversations
        WHERE business_id = v_sess.business_id
          AND staff_id = v_sess.staff_id
        ORDER BY updated_at DESC
        LIMIT 40
    ) c;

    RETURN jsonb_build_object('success', TRUE, 'conversations', v_rows);
END;
$$;

-- 6. Create OLLIE conversation
CREATE OR REPLACE FUNCTION public.rpc_ollie_create_conversation(p_session_token TEXT, p_title TEXT DEFAULT 'New Chat')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_conv public.ollie_conversations;
    v_clean_title TEXT := COALESCE(NULLIF(LEFT(TRIM(COALESCE(p_title, '')), 80), ''), 'New Chat');
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'error', 'Session expired.');
    END IF;

    INSERT INTO public.ollie_conversations (business_id, staff_id, title)
    VALUES (v_sess.business_id, v_sess.staff_id, v_clean_title)
    RETURNING * INTO v_conv;

    RETURN jsonb_build_object('success', TRUE, 'conversation', to_jsonb(v_conv));
END;
$$;

-- 7. Delete OLLIE conversation (strictly scoped to owner)
CREATE OR REPLACE FUNCTION public.rpc_ollie_delete_conversation(p_session_token TEXT, p_conversation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_sess RECORD;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'error', 'Session expired.');
    END IF;

    DELETE FROM public.ollie_conversations
    WHERE id = p_conversation_id
      AND business_id = v_sess.business_id
      AND staff_id = v_sess.staff_id;

    RETURN jsonb_build_object('success', TRUE);
END;
$$;

-- 8. Get OLLIE messages for a conversation (strictly scoped to owner)
CREATE OR REPLACE FUNCTION public.rpc_ollie_get_messages(p_session_token TEXT, p_conversation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_owned BOOLEAN;
    v_rows JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'error', 'Session expired.');
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.ollie_conversations
        WHERE id = p_conversation_id
          AND business_id = v_sess.business_id
          AND staff_id = v_sess.staff_id
    ) INTO v_owned;

    IF NOT v_owned THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'NOT_FOUND', 'error', 'Conversation not found.');
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.created_at ASC), '[]'::jsonb)
    INTO v_rows
    FROM (
        SELECT id, conversation_id, business_id, role, content, attachments, metadata, created_at
        FROM public.ollie_messages
        WHERE conversation_id = p_conversation_id
          AND business_id = v_sess.business_id
        ORDER BY created_at ASC
        LIMIT 100
    ) m;

    RETURN jsonb_build_object('success', TRUE, 'messages', v_rows);
END;
$$;

-- 9. Append user + assistant messages atomically
CREATE OR REPLACE FUNCTION public.rpc_ollie_append_messages(
    p_session_token TEXT,
    p_conversation_id UUID,
    p_user_content TEXT,
    p_assistant_content TEXT,
    p_provider TEXT DEFAULT 'verified-shop-intel'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_conv_id UUID := p_conversation_id;
    v_existing_title TEXT;
    v_user_msg public.ollie_messages;
    v_assistant_msg public.ollie_messages;
    v_auto_title TEXT;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'error', 'Session expired.');
    END IF;

    v_auto_title := LEFT(TRIM(p_user_content), 48) || CASE WHEN LENGTH(TRIM(p_user_content)) > 48 THEN '...' ELSE '' END;

    IF v_conv_id IS NULL THEN
        INSERT INTO public.ollie_conversations (business_id, staff_id, title)
        VALUES (v_sess.business_id, v_sess.staff_id, COALESCE(NULLIF(v_auto_title, ''), 'New Chat'))
        RETURNING id INTO v_conv_id;
    ELSE
        SELECT title INTO v_existing_title
        FROM public.ollie_conversations
        WHERE id = v_conv_id
          AND business_id = v_sess.business_id
          AND staff_id = v_sess.staff_id;

        IF NOT FOUND THEN
            INSERT INTO public.ollie_conversations (business_id, staff_id, title)
            VALUES (v_sess.business_id, v_sess.staff_id, COALESCE(NULLIF(v_auto_title, ''), 'New Chat'))
            RETURNING id INTO v_conv_id;
        ELSIF v_existing_title = 'New Chat' THEN
            UPDATE public.ollie_conversations
            SET title = COALESCE(NULLIF(v_auto_title, ''), 'New Chat')
            WHERE id = v_conv_id;
        END IF;
    END IF;

    INSERT INTO public.ollie_messages (conversation_id, business_id, role, content)
    VALUES (v_conv_id, v_sess.business_id, 'user', p_user_content)
    RETURNING * INTO v_user_msg;

    INSERT INTO public.ollie_messages (conversation_id, business_id, role, content, metadata)
    VALUES (v_conv_id, v_sess.business_id, 'assistant', p_assistant_content, jsonb_build_object('provider', COALESCE(p_provider, 'verified-shop-intel')))
    RETURNING * INTO v_assistant_msg;

    UPDATE public.ollie_conversations
    SET updated_at = NOW()
    WHERE id = v_conv_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'conversationId', v_conv_id,
        'userMessage', to_jsonb(v_user_msg),
        'assistantMessage', to_jsonb(v_assistant_msg)
    );
END;
$$;

-- 10. Gather verified, permission-checked shop intelligence for OLLIE AI
CREATE OR REPLACE FUNCTION public.rpc_ollie_get_shop_intelligence(p_session_token TEXT, p_query TEXT DEFAULT '')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_user RECORD;
    v_is_admin BOOLEAN;
    v_perms JSONB;
    v_can_fin BOOLEAN;
    v_can_inv BOOLEAN;
    v_start_today TIMESTAMPTZ := date_trunc('day', NOW());
    v_start_yesterday TIMESTAMPTZ := date_trunc('day', NOW()) - INTERVAL '1 day';
    v_start_7days TIMESTAMPTZ := date_trunc('day', NOW()) - INTERVAL '6 days';
    v_start_month TIMESTAMPTZ := date_trunc('month', NOW());
    v_sales JSONB := NULL;
    v_inv JSONB := NULL;
    v_customer_count INTEGER := 0;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'error', 'Session expired.');
    END IF;

    SELECT
        sr.id AS staff_id,
        sr.name AS full_name,
        sr.employee_id AS registered_id,
        sr.role,
        sr.permissions,
        b.id AS business_id,
        b.slug AS shop_slug,
        b.name AS shop_name,
        COALESCE(b.currency, '₹') AS currency,
        COALESCE(b.store_type, 'RETAIL') AS store_type,
        b.business_category,
        o.name AS outlet_name
    INTO v_user
    FROM public.staff_records sr
    JOIN public.businesses b ON b.id = sr.business_id
    LEFT JOIN public.outlets o ON o.id = sr.outlet_id
    WHERE sr.id = v_sess.staff_id
      AND sr.business_id = v_sess.business_id
    LIMIT 1;

    v_is_admin := v_user.role IN ('STORE_ADMIN', 'SUPER_ADMIN');
    v_perms := COALESCE(v_user.permissions, '[]'::jsonb);
    v_can_fin := v_is_admin OR (v_perms ? 'all') OR (v_perms ? 'view_order_history') OR (v_perms ? 'manage_orders');
    v_can_inv := v_is_admin OR (v_perms ? 'all') OR (v_perms ? 'inventory_view') OR (v_perms ? 'inventory_edit') OR (v_perms ? 'manage_inventory') OR (v_perms ? 'pos_billing') OR (v_perms ? 'view_orders') OR (v_perms ? 'manage_orders');

    IF v_can_fin THEN
        WITH combined_sales AS (
            SELECT
                invoice_number AS ref_number,
                COALESCE(grand_total, 0)::NUMERIC AS grand_total,
                COALESCE(payment_method, 'POS') AS payment_method,
                COALESCE(order_status, 'COMPLETED') AS order_status,
                'PAID' AS payment_status,
                created_at
            FROM public.invoices
            WHERE business_id = v_sess.business_id
              AND COALESCE(order_status, '') NOT IN ('CANCELLED', 'REFUNDED')
            UNION ALL
            SELECT
                order_number AS ref_number,
                COALESCE(grand_total, 0)::NUMERIC AS grand_total,
                COALESCE(payment_mode, 'STOREFRONT') AS payment_method,
                COALESCE(order_status, 'PENDING') AS order_status,
                COALESCE(payment_status, 'UNPAID') AS payment_status,
                created_at
            FROM public.customer_orders
            WHERE business_id = v_sess.business_id
              AND invoice_id IS NULL
              AND COALESCE(order_status, '') NOT IN ('CANCELLED', 'REFUNDED')
        ),
        paid_or_completed AS (
            SELECT * FROM combined_sales
            WHERE payment_status = 'PAID' OR order_status = 'COMPLETED'
        ),
        pending_orders AS (
            SELECT * FROM combined_sales
            WHERE payment_status <> 'PAID' AND order_status <> 'COMPLETED'
        ),
        top_prods AS (
            SELECT
                title,
                SUM(qty)::INTEGER AS quantity,
                ROUND(SUM(line_tot), 2) AS revenue
            FROM (
                SELECT product_title AS title, COALESCE(quantity, 0) AS qty, COALESCE(line_total, 0) AS line_tot
                FROM public.invoice_items
                WHERE business_id = v_sess.business_id AND created_at >= v_start_7days
                UNION ALL
                SELECT coi.product_title AS title, COALESCE(coi.quantity, 0) AS qty, COALESCE(coi.line_total, 0) AS line_tot
                FROM public.customer_order_items coi
                JOIN public.customer_orders co ON co.id = coi.order_id
                WHERE coi.business_id = v_sess.business_id
                  AND co.invoice_id IS NULL
                  AND COALESCE(co.order_status, '') NOT IN ('CANCELLED', 'REFUNDED')
                  AND coi.created_at >= v_start_7days
            ) items
            GROUP BY title
            ORDER BY quantity DESC
            LIMIT 8
        )
        SELECT jsonb_build_object(
            'today', jsonb_build_object(
                'total', COALESCE((SELECT ROUND(SUM(grand_total), 2) FROM paid_or_completed WHERE created_at >= v_start_today), 0),
                'count', COALESCE((SELECT COUNT(*) FROM paid_or_completed WHERE created_at >= v_start_today), 0)
            ),
            'yesterday', jsonb_build_object(
                'total', COALESCE((SELECT ROUND(SUM(grand_total), 2) FROM paid_or_completed WHERE created_at >= v_start_yesterday AND created_at < v_start_today), 0),
                'count', COALESCE((SELECT COUNT(*) FROM paid_or_completed WHERE created_at >= v_start_yesterday AND created_at < v_start_today), 0)
            ),
            'last7Days', jsonb_build_object(
                'total', COALESCE((SELECT ROUND(SUM(grand_total), 2) FROM paid_or_completed WHERE created_at >= v_start_7days), 0),
                'count', COALESCE((SELECT COUNT(*) FROM paid_or_completed WHERE created_at >= v_start_7days), 0)
            ),
            'thisMonth', jsonb_build_object(
                'total', COALESCE((SELECT ROUND(SUM(grand_total), 2) FROM paid_or_completed WHERE created_at >= v_start_month), 0),
                'count', COALESCE((SELECT COUNT(*) FROM paid_or_completed WHERE created_at >= v_start_month), 0)
            ),
            'pendingOrders', jsonb_build_object(
                'total', COALESCE((SELECT ROUND(SUM(grand_total), 2) FROM pending_orders), 0),
                'count', COALESCE((SELECT COUNT(*) FROM pending_orders), 0)
            ),
            'topProductsLast7Days', COALESCE((SELECT jsonb_agg(to_jsonb(tp)) FROM top_prods tp), '[]'::jsonb),
            'recentInvoices', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'invoice_number', r.ref_number,
                    'grand_total', r.grand_total,
                    'payment_method', r.payment_method,
                    'order_status', r.order_status,
                    'payment_status', r.payment_status,
                    'created_at', r.created_at
                ))
                FROM (SELECT * FROM combined_sales ORDER BY created_at DESC LIMIT 8) r
            ), '[]'::jsonb)
        ) INTO v_sales;
    END IF;

    IF v_can_inv THEN
        WITH active_prods AS (
            SELECT title, category_name, barcode, sku, COALESCE(selling_price, 0)::NUMERIC AS selling_price, mrp, COALESCE(stock, 0)::NUMERIC AS stock, COALESCE(low_stock_threshold, 5)::NUMERIC AS low_stock_threshold
            FROM public.products
            WHERE business_id = v_sess.business_id
              AND is_active = TRUE
            ORDER BY stock ASC
            LIMIT 500
        )
        SELECT jsonb_build_object(
            'totalActiveProducts', (SELECT COUNT(*) FROM active_prods),
            'outOfStock', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('title', title, 'sku', sku, 'barcode', barcode, 'stock', stock))
                FROM (SELECT * FROM active_prods WHERE stock <= 0 LIMIT 15) oos
            ), '[]'::jsonb),
            'lowStock', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('title', title, 'sku', sku, 'barcode', barcode, 'stock', stock, 'low_stock_threshold', low_stock_threshold))
                FROM (SELECT * FROM active_prods WHERE stock > 0 AND stock <= low_stock_threshold LIMIT 15) ls
            ), '[]'::jsonb),
            'matchedProducts', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('title', title, 'category_name', category_name, 'barcode', barcode, 'sku', sku, 'selling_price', selling_price, 'mrp', mrp, 'stock', stock, 'low_stock_threshold', low_stock_threshold))
                FROM (
                    SELECT * FROM active_prods
                    WHERE LENGTH(TRIM(COALESCE(p_query, ''))) >= 2
                      AND (
                        LOWER(title) LIKE '%' || LOWER(TRIM(p_query)) || '%'
                        OR LOWER(COALESCE(sku, '')) LIKE '%' || LOWER(TRIM(p_query)) || '%'
                        OR LOWER(COALESCE(barcode, '')) LIKE '%' || LOWER(TRIM(p_query)) || '%'
                        OR LOWER(COALESCE(category_name, '')) LIKE '%' || LOWER(TRIM(p_query)) || '%'
                      )
                    LIMIT 10
                ) mp
            ), '[]'::jsonb),
            'catalogSample', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('title', title, 'category_name', category_name, 'selling_price', selling_price, 'stock', stock))
                FROM (SELECT * FROM active_prods ORDER BY title ASC LIMIT 25) cs
            ), '[]'::jsonb)
        ) INTO v_inv;
    END IF;

    IF v_can_fin OR v_can_inv THEN
        SELECT COUNT(*) INTO v_customer_count
        FROM public.customers
        WHERE business_id = v_sess.business_id;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'intelligence', jsonb_build_object(
            'shopName', v_user.shop_name,
            'shopSlug', v_user.shop_slug,
            'currency', v_user.currency,
            'storeType', v_user.store_type,
            'businessCategory', v_user.business_category,
            'outletName', v_user.outlet_name,
            'userFullName', v_user.full_name,
            'userRegisteredId', v_user.registered_id,
            'userRole', v_user.role,
            'canViewFinancialReports', v_can_fin,
            'canViewInventory', v_can_inv,
            'totalCustomers', v_customer_count,
            'salesSummary', v_sales,
            'inventorySummary', v_inv
        )
    );
END;
$$;
