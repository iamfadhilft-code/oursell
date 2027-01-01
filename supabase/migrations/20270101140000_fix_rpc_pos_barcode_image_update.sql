-- Update rpc_pos_barcode_product to persist image_url, brand_name, and unit on reactivation
CREATE OR REPLACE FUNCTION public.rpc_pos_barcode_product(p_session_token text, p_action text, p_barcode text DEFAULT NULL::text, p_product jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        FROM public.products p
        WHERE p.business_id = v_sess.business_id
          AND p.is_active = TRUE;
        RETURN jsonb_build_object('success', TRUE, 'products', v_prods);
    END IF;

    IF v_clean_code = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Barcode value is required.');
    END IF;

    SELECT * INTO v_prod
    FROM public.products
    WHERE business_id = v_sess.business_id AND barcode = v_clean_code AND is_active = TRUE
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

    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_barcode_products')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_inventory')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'inventory_edit') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission "manage_barcode_products" required to register new products.');
    END IF;

    IF p_product IS NULL OR TRIM(COALESCE(p_product->>'title', '')) = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Product name is required for registration.');
    END IF;

    v_sku := COALESCE(NULLIF(TRIM(COALESCE(p_product->>'sku', '')), ''), 'SKU-' || RIGHT(v_clean_code, 6));

    INSERT INTO public.products (
        business_id, barcode, sku, title, description, brand_name, category_name, unit,
        cost_price, mrp, selling_price, tax_rate, stock, low_stock_threshold, image_url, is_active
    ) VALUES (
        v_sess.business_id,
        v_clean_code,
        v_sku,
        TRIM(p_product->>'title'),
        NULLIF(TRIM(COALESCE(p_product->>'description', '')), ''),
        NULLIF(TRIM(COALESCE(p_product->>'brand', '')), ''),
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
    ON CONFLICT (business_id, barcode) DO UPDATE SET
        title = EXCLUDED.title,
        description = COALESCE(EXCLUDED.description, public.products.description),
        brand_name = COALESCE(EXCLUDED.brand_name, public.products.brand_name),
        category_name = EXCLUDED.category_name,
        unit = EXCLUDED.unit,
        cost_price = EXCLUDED.cost_price,
        mrp = EXCLUDED.mrp,
        selling_price = EXCLUDED.selling_price,
        tax_rate = EXCLUDED.tax_rate,
        stock = EXCLUDED.stock,
        image_url = COALESCE(EXCLUDED.image_url, public.products.image_url),
        is_active = TRUE,
        updated_at = NOW()
    WHERE public.products.is_active = FALSE
    RETURNING * INTO v_prod;

    IF NOT FOUND THEN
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
                'description', COALESCE(v_prod.description, ''),
                'brand', COALESCE(v_prod.brand_name, ''),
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

    INSERT INTO public.inventory_movements (
        business_id, product_id, movement_type, quantity_delta, stock_before, stock_after,
        notes, actor
    ) VALUES (
        v_sess.business_id, v_prod.id, 'INITIAL', v_prod.stock, 0, v_prod.stock,
        format('One-time barcode/QR registration (%s)', v_clean_code), v_sess.staff_name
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
            'brand', COALESCE(v_prod.brand_name, ''),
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
$function$;
