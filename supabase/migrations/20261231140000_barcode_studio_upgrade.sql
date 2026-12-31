-- ============================================================================
-- OURSELL BARCODE STUDIO UPGRADE
-- Adds barcode_templates, barcode_print_batches, extends barcode_print_logs,
-- seeds 5 starter templates per store, enforces strict multi-store RLS, and
-- provides authenticated SECURITY DEFINER RPCs for staff-session & JWT parity.
-- ============================================================================

-- 1. BARCODE TEMPLATES TABLE
CREATE TABLE IF NOT EXISTS public.barcode_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
    description TEXT,
    format_type VARCHAR(20) NOT NULL CHECK (format_type IN ('A4_SHEET', 'THERMAL_ROLL')),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by_staff_id UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    created_by_name VARCHAR(160),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_barcode_templates_default_per_format
    ON public.barcode_templates (business_id, format_type)
    WHERE is_default = TRUE;

CREATE INDEX IF NOT EXISTS idx_barcode_templates_business_format
    ON public.barcode_templates (business_id, format_type, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_barcode_templates_created_by_staff
    ON public.barcode_templates (created_by_staff_id);

DROP TRIGGER IF EXISTS trg_barcode_templates_updated_at ON public.barcode_templates;
CREATE TRIGGER trg_barcode_templates_updated_at
    BEFORE UPDATE ON public.barcode_templates
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. BARCODE PRINT BATCHES TABLE
-- One row per generated batch / export job (never one row per duplicate label).
CREATE TABLE IF NOT EXISTS public.barcode_print_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    batch_name VARCHAR(180) NOT NULL CHECK (LENGTH(TRIM(batch_name)) > 0),
    format_type VARCHAR(20) NOT NULL CHECK (format_type IN ('A4_SHEET', 'THERMAL_ROLL')),
    paper_dimensions VARCHAR(120) NOT NULL,
    export_type VARCHAR(24) NOT NULL CHECK (export_type IN ('PDF', 'PNG', 'PNG_SHEET', 'ZIP', 'PRINT', 'TEST_PRINT')),
    total_labels INTEGER NOT NULL CHECK (total_labels > 0 AND total_labels <= 100000),
    total_products INTEGER NOT NULL DEFAULT 1 CHECK (total_products > 0),
    estimated_pages INTEGER NOT NULL DEFAULT 1 CHECK (estimated_pages > 0),
    template_id UUID REFERENCES public.barcode_templates(id) ON DELETE SET NULL,
    template_name VARCHAR(120),
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    items_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'CANCELLED', 'FAILED')),
    generated_by_staff_id UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    generated_by_name VARCHAR(160),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_barcode_print_batches_business_created
    ON public.barcode_print_batches (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_barcode_print_batches_template
    ON public.barcode_print_batches (template_id);

CREATE INDEX IF NOT EXISTS idx_barcode_print_batches_staff
    ON public.barcode_print_batches (generated_by_staff_id);

-- 3. ADDITIVE EXTENSION TO EXISTING barcode_print_logs (preserves existing POS behavior)
ALTER TABLE public.barcode_print_logs
    ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.barcode_print_batches(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS export_type VARCHAR(24) DEFAULT 'PRINT',
    ADD COLUMN IF NOT EXISTS paper_format VARCHAR(24) DEFAULT 'THERMAL_ROLL',
    ADD COLUMN IF NOT EXISTS dimensions_label VARCHAR(120),
    ADD COLUMN IF NOT EXISTS user_name VARCHAR(160);

CREATE INDEX IF NOT EXISTS idx_barcode_print_logs_batch
    ON public.barcode_print_logs (batch_id);

-- 4. ROW LEVEL SECURITY & GRANTS
ALTER TABLE public.barcode_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barcode_print_batches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.barcode_templates FROM anon;
REVOKE ALL ON public.barcode_print_batches FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.barcode_templates TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.barcode_print_batches TO authenticated, service_role;

DROP POLICY IF EXISTS barcode_templates_select ON public.barcode_templates;
DROP POLICY IF EXISTS barcode_templates_insert ON public.barcode_templates;
DROP POLICY IF EXISTS barcode_templates_update ON public.barcode_templates;
DROP POLICY IF EXISTS barcode_templates_delete ON public.barcode_templates;

CREATE POLICY barcode_templates_select ON public.barcode_templates
    FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY barcode_templates_insert ON public.barcode_templates
    FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY barcode_templates_update ON public.barcode_templates
    FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY barcode_templates_delete ON public.barcode_templates
    FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

DROP POLICY IF EXISTS barcode_print_batches_select ON public.barcode_print_batches;
DROP POLICY IF EXISTS barcode_print_batches_insert ON public.barcode_print_batches;
DROP POLICY IF EXISTS barcode_print_batches_update ON public.barcode_print_batches;
DROP POLICY IF EXISTS barcode_print_batches_delete ON public.barcode_print_batches;

CREATE POLICY barcode_print_batches_select ON public.barcode_print_batches
    FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY barcode_print_batches_insert ON public.barcode_print_batches
    FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY barcode_print_batches_update ON public.barcode_print_batches
    FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY barcode_print_batches_delete ON public.barcode_print_batches
    FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

-- 5. STARTER TEMPLATE SEEDER (Real persisted rows per store; idempotent)
CREATE OR REPLACE FUNCTION public.ensure_default_barcode_templates(p_business_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'private'
AS $$
DECLARE
    v_existing INTEGER := 0;
BEGIN
    IF p_business_id IS NULL THEN
        RETURN 0;
    END IF;

    SELECT COUNT(*) INTO v_existing
    FROM public.barcode_templates
    WHERE business_id = p_business_id;

    IF v_existing > 0 THEN
        RETURN 0;
    END IF;

    INSERT INTO public.barcode_templates (
        business_id, name, description, format_type, is_default, is_system, config, created_by_name
    ) VALUES
    (
        p_business_id,
        'Standard Retail',
        'Default 50 x 30 mm thermal roll sticker with product name, price, barcode and SKU.',
        'THERMAL_ROLL',
        TRUE,
        TRUE,
        jsonb_build_object(
            'formatType', 'THERMAL_ROLL',
            'a4Orientation', 'portrait',
            'paperPreset', 'A4',
            'pageWidthMm', 210,
            'pageHeightMm', 297,
            'rows', 8,
            'columns', 3,
            'marginTopMm', 10,
            'marginRightMm', 8,
            'marginBottomMm', 10,
            'marginLeftMm', 8,
            'gapHorizontalMm', 3,
            'gapVerticalMm', 3,
            'rollPreset', '50',
            'rollWidthMm', 50,
            'labelHeightMm', 30,
            'rollGapMm', 2,
            'rollPaddingMm', 2,
            'rollMode', 'continuous',
            'barcodeFormat', 'AUTO',
            'showProductName', TRUE,
            'showPrice', TRUE,
            'showBarcodeNumber', TRUE,
            'showSku', TRUE,
            'fontSizePt', 8,
            'priceFontSizePt', 9,
            'barcodeHeightMm', 11,
            'quietZoneMm', 2.5,
            'showBorder', FALSE,
            'textAlign', 'center',
            'exportDpi', 300
        ),
        'System'
    ),
    (
        p_business_id,
        'Supermarket Price Label',
        'Default A4 Portrait 3 x 8 grid (24 labels per sheet) ideal for retail shelves and packaged goods.',
        'A4_SHEET',
        TRUE,
        TRUE,
        jsonb_build_object(
            'formatType', 'A4_SHEET',
            'a4Orientation', 'portrait',
            'paperPreset', 'A4',
            'pageWidthMm', 210,
            'pageHeightMm', 297,
            'rows', 8,
            'columns', 3,
            'marginTopMm', 10,
            'marginRightMm', 8,
            'marginBottomMm', 10,
            'marginLeftMm', 8,
            'gapHorizontalMm', 3,
            'gapVerticalMm', 3,
            'rollPreset', '50',
            'rollWidthMm', 50,
            'labelHeightMm', 30,
            'rollGapMm', 2,
            'rollPaddingMm', 2,
            'rollMode', 'continuous',
            'barcodeFormat', 'AUTO',
            'showProductName', TRUE,
            'showPrice', TRUE,
            'showBarcodeNumber', TRUE,
            'showSku', TRUE,
            'fontSizePt', 8,
            'priceFontSizePt', 10,
            'barcodeHeightMm', 12,
            'quietZoneMm', 2.5,
            'showBorder', TRUE,
            'textAlign', 'center',
            'exportDpi', 300
        ),
        'System'
    ),
    (
        p_business_id,
        'Compact Barcode',
        'Space-saving 40 x 25 mm thermal label for small retail items, jars, and stationery.',
        'THERMAL_ROLL',
        FALSE,
        TRUE,
        jsonb_build_object(
            'formatType', 'THERMAL_ROLL',
            'a4Orientation', 'portrait',
            'paperPreset', 'A4',
            'pageWidthMm', 210,
            'pageHeightMm', 297,
            'rows', 10,
            'columns', 4,
            'marginTopMm', 8,
            'marginRightMm', 6,
            'marginBottomMm', 8,
            'marginLeftMm', 6,
            'gapHorizontalMm', 2,
            'gapVerticalMm', 2,
            'rollPreset', '40',
            'rollWidthMm', 40,
            'labelHeightMm', 25,
            'rollGapMm', 2,
            'rollPaddingMm', 1.5,
            'rollMode', 'continuous',
            'barcodeFormat', 'AUTO',
            'showProductName', TRUE,
            'showPrice', TRUE,
            'showBarcodeNumber', TRUE,
            'showSku', FALSE,
            'fontSizePt', 6.5,
            'priceFontSizePt', 7.5,
            'barcodeHeightMm', 9.5,
            'quietZoneMm', 2,
            'showBorder', FALSE,
            'textAlign', 'center',
            'exportDpi', 203
        ),
        'System'
    ),
    (
        p_business_id,
        'Product Name + Price',
        'High-density A4 Portrait 4 x 10 grid (40 labels per sheet) showing title, bold price, barcode and number.',
        'A4_SHEET',
        FALSE,
        TRUE,
        jsonb_build_object(
            'formatType', 'A4_SHEET',
            'a4Orientation', 'portrait',
            'paperPreset', 'A4',
            'pageWidthMm', 210,
            'pageHeightMm', 297,
            'rows', 10,
            'columns', 4,
            'marginTopMm', 9,
            'marginRightMm', 6,
            'marginBottomMm', 9,
            'marginLeftMm', 6,
            'gapHorizontalMm', 2.5,
            'gapVerticalMm', 2.5,
            'rollPreset', '50',
            'rollWidthMm', 50,
            'labelHeightMm', 30,
            'rollGapMm', 2,
            'rollPaddingMm', 2,
            'rollMode', 'continuous',
            'barcodeFormat', 'AUTO',
            'showProductName', TRUE,
            'showPrice', TRUE,
            'showBarcodeNumber', TRUE,
            'showSku', FALSE,
            'fontSizePt', 7,
            'priceFontSizePt', 8.5,
            'barcodeHeightMm', 9,
            'quietZoneMm', 2,
            'showBorder', TRUE,
            'textAlign', 'center',
            'exportDpi', 300
        ),
        'System'
    ),
    (
        p_business_id,
        'Barcode Only',
        'Clean 50 x 25 mm thermal barcode sticker with human-readable digits only.',
        'THERMAL_ROLL',
        FALSE,
        TRUE,
        jsonb_build_object(
            'formatType', 'THERMAL_ROLL',
            'a4Orientation', 'portrait',
            'paperPreset', 'A4',
            'pageWidthMm', 210,
            'pageHeightMm', 297,
            'rows', 8,
            'columns', 3,
            'marginTopMm', 10,
            'marginRightMm', 8,
            'marginBottomMm', 10,
            'marginLeftMm', 8,
            'gapHorizontalMm', 3,
            'gapVerticalMm', 3,
            'rollPreset', '50',
            'rollWidthMm', 50,
            'labelHeightMm', 25,
            'rollGapMm', 2,
            'rollPaddingMm', 2,
            'rollMode', 'continuous',
            'barcodeFormat', 'AUTO',
            'showProductName', FALSE,
            'showPrice', FALSE,
            'showBarcodeNumber', TRUE,
            'showSku', FALSE,
            'fontSizePt', 8,
            'priceFontSizePt', 9,
            'barcodeHeightMm', 14,
            'quietZoneMm', 3,
            'showBorder', FALSE,
            'textAlign', 'center',
            'exportDpi', 300
        ),
        'System'
    );

    RETURN 5;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_default_barcode_templates(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_default_barcode_templates(UUID) TO service_role;

-- Trigger so every newly created business receives starter templates automatically
CREATE OR REPLACE FUNCTION public._trg_seed_barcode_templates_for_new_business()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'private'
AS $$
BEGIN
    PERFORM public.ensure_default_barcode_templates(NEW.id);
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._trg_seed_barcode_templates_for_new_business() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_businesses_seed_barcode_templates ON public.businesses;
CREATE TRIGGER trg_businesses_seed_barcode_templates
    AFTER INSERT ON public.businesses
    FOR EACH ROW EXECUTE FUNCTION public._trg_seed_barcode_templates_for_new_business();

-- Seed existing businesses now
DO $$
DECLARE
    v_biz RECORD;
BEGIN
    FOR v_biz IN SELECT id FROM public.businesses LOOP
        PERFORM public.ensure_default_barcode_templates(v_biz.id);
    END LOOP;
END;
$$;

-- 6. SECURITY DEFINER RPC: DASHBOARD OVERVIEW
CREATE OR REPLACE FUNCTION public.rpc_barcode_studio_dashboard(
    p_session_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions', 'private'
AS $$
DECLARE
    v_sess RECORD;
    v_biz RECORD;
    v_total_labels BIGINT := 0;
    v_legacy_labels BIGINT := 0;
    v_total_batches BIGINT := 0;
    v_total_products BIGINT := 0;
    v_with_barcode BIGINT := 0;
    v_missing_barcode BIGINT := 0;
    v_recent_batches JSONB := '[]'::jsonb;
    v_recent_logs JSONB := '[]'::jsonb;
    v_templates JSONB := '[]'::jsonb;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    SELECT id, slug, name, currency INTO v_biz
    FROM public.businesses
    WHERE id = v_sess.business_id;

    -- Ensure starter templates exist for this store
    PERFORM public.ensure_default_barcode_templates(v_sess.business_id);

    SELECT COALESCE(SUM(total_labels), 0), COUNT(*)
    INTO v_total_labels, v_total_batches
    FROM public.barcode_print_batches
    WHERE business_id = v_sess.business_id
      AND status = 'COMPLETED'
      AND export_type <> 'TEST_PRINT';

    SELECT COALESCE(SUM(label_count), 0)
    INTO v_legacy_labels
    FROM public.barcode_print_logs
    WHERE business_id = v_sess.business_id
      AND batch_id IS NULL;

    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE NULLIF(TRIM(COALESCE(barcode, '')), '') IS NOT NULL),
        COUNT(*) FILTER (WHERE NULLIF(TRIM(COALESCE(barcode, '')), '') IS NULL)
    INTO v_total_products, v_with_barcode, v_missing_barcode
    FROM public.products
    WHERE business_id = v_sess.business_id
      AND is_active = TRUE;

    SELECT COALESCE(jsonb_agg(row_json ORDER BY row_created DESC), '[]'::jsonb)
    INTO v_recent_batches
    FROM (
        SELECT
            b.created_at AS row_created,
            jsonb_build_object(
                'id', b.id,
                'businessId', b.business_id,
                'batchName', b.batch_name,
                'formatType', b.format_type,
                'paperDimensions', b.paper_dimensions,
                'exportType', b.export_type,
                'totalLabels', b.total_labels,
                'totalProducts', b.total_products,
                'estimatedPages', b.estimated_pages,
                'templateId', b.template_id,
                'templateName', b.template_name,
                'settings', b.settings,
                'itemsSnapshot', b.items_snapshot,
                'status', b.status,
                'generatedByName', COALESCE(b.generated_by_name, 'Staff'),
                'createdAt', b.created_at
            ) AS row_json
        FROM public.barcode_print_batches b
        WHERE b.business_id = v_sess.business_id
        ORDER BY b.created_at DESC
        LIMIT 8
    ) t;

    SELECT COALESCE(jsonb_agg(row_json ORDER BY row_printed DESC), '[]'::jsonb)
    INTO v_recent_logs
    FROM (
        SELECT
            l.printed_at AS row_printed,
            jsonb_build_object(
                'id', l.id,
                'batchId', l.batch_id,
                'productId', l.product_id,
                'productName', l.product_name,
                'barcodeValue', l.barcode_value,
                'labelCount', l.label_count,
                'labelSize', l.label_size,
                'exportType', COALESCE(l.export_type, 'PRINT'),
                'paperFormat', COALESCE(l.paper_format, 'THERMAL_ROLL'),
                'dimensionsLabel', COALESCE(l.dimensions_label, l.label_size),
                'printedBy', COALESCE(l.user_name, l.printed_by, 'Staff'),
                'printedAt', l.printed_at
            ) AS row_json
        FROM public.barcode_print_logs l
        WHERE l.business_id = v_sess.business_id
        ORDER BY l.printed_at DESC
        LIMIT 12
    ) t;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', tpl.id,
        'businessId', tpl.business_id,
        'name', tpl.name,
        'description', tpl.description,
        'formatType', tpl.format_type,
        'isDefault', tpl.is_default,
        'isSystem', tpl.is_system,
        'config', tpl.config,
        'createdByName', COALESCE(tpl.created_by_name, 'System'),
        'createdAt', tpl.created_at,
        'updatedAt', tpl.updated_at
    ) ORDER BY tpl.is_default DESC, tpl.is_system DESC, tpl.updated_at DESC), '[]'::jsonb)
    INTO v_templates
    FROM public.barcode_templates tpl
    WHERE tpl.business_id = v_sess.business_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'store', jsonb_build_object(
            'id', v_biz.id,
            'slug', v_biz.slug,
            'name', v_biz.name,
            'currency', COALESCE(v_biz.currency, '₹')
        ),
        'stats', jsonb_build_object(
            'totalLabelsGenerated', v_total_labels + v_legacy_labels,
            'totalBatches', v_total_batches,
            'totalProducts', v_total_products,
            'productsWithBarcode', v_with_barcode,
            'productsMissingBarcode', v_missing_barcode,
            'templateCount', jsonb_array_length(v_templates)
        ),
        'recentBatches', v_recent_batches,
        'recentLogs', v_recent_logs,
        'templates', v_templates
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_barcode_studio_dashboard(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_barcode_studio_dashboard(TEXT) TO anon, authenticated, service_role;

-- 7. SECURITY DEFINER RPC: READ-ONLY PRODUCT LIST FOR BARCODE GENERATION
CREATE OR REPLACE FUNCTION public.rpc_barcode_studio_products(
    p_session_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions', 'private'
AS $$
DECLARE
    v_sess RECORD;
    v_products JSONB := '[]'::jsonb;
    v_categories JSONB := '[]'::jsonb;
    v_brands JSONB := '[]'::jsonb;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'title', p.title,
        'sku', p.sku,
        'barcode', COALESCE(p.barcode, ''),
        'barcodeType', br.barcode_type,
        'category', COALESCE(NULLIF(TRIM(COALESCE(p.category_name, '')), ''), 'General'),
        'brand', COALESCE(NULLIF(TRIM(COALESCE(p.brand_name, '')), ''), ''),
        'unit', COALESCE(p.unit, 'Pcs'),
        'sellingPrice', COALESCE(p.selling_price, 0),
        'mrp', COALESCE(p.mrp, p.selling_price, 0),
        'stock', COALESCE(p.stock, 0),
        'isActive', p.is_active,
        'updatedAt', p.updated_at
    ) ORDER BY LOWER(p.title) ASC), '[]'::jsonb)
    INTO v_products
    FROM public.products p
    LEFT JOIN LATERAL (
        SELECT barcode_type
        FROM public.barcode_records rec
        WHERE rec.business_id = p.business_id
          AND (rec.product_id = p.id OR (p.barcode IS NOT NULL AND rec.barcode_value = p.barcode))
        ORDER BY rec.updated_at DESC NULLS LAST
        LIMIT 1
    ) br ON TRUE
    WHERE p.business_id = v_sess.business_id;

    SELECT COALESCE(jsonb_agg(cat ORDER BY cat ASC), '[]'::jsonb)
    INTO v_categories
    FROM (
        SELECT DISTINCT COALESCE(NULLIF(TRIM(COALESCE(category_name, '')), ''), 'General') AS cat
        FROM public.products
        WHERE business_id = v_sess.business_id
    ) c;

    SELECT COALESCE(jsonb_agg(brd ORDER BY brd ASC), '[]'::jsonb)
    INTO v_brands
    FROM (
        SELECT DISTINCT TRIM(brand_name) AS brd
        FROM public.products
        WHERE business_id = v_sess.business_id
          AND NULLIF(TRIM(COALESCE(brand_name, '')), '') IS NOT NULL
    ) b;

    RETURN jsonb_build_object(
        'success', TRUE,
        'products', v_products,
        'categories', v_categories,
        'brands', v_brands
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_barcode_studio_products(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_barcode_studio_products(TEXT) TO anon, authenticated, service_role;

-- 8. SECURITY DEFINER RPC: TEMPLATES CRUD + DUPLICATE + SET_DEFAULT + RESTORE_DEFAULTS
CREATE OR REPLACE FUNCTION public.rpc_barcode_templates_manage(
    p_session_token TEXT,
    p_action TEXT,
    p_template_id UUID DEFAULT NULL,
    p_payload JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions', 'private'
AS $$
DECLARE
    v_sess RECORD;
    v_act TEXT := UPPER(TRIM(COALESCE(p_action, 'LIST')));
    v_row public.barcode_templates%ROWTYPE;
    v_src public.barcode_templates%ROWTYPE;
    v_name TEXT;
    v_format TEXT;
    v_is_default BOOLEAN;
    v_config JSONB;
    v_list JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF v_act = 'LIST' THEN
        PERFORM public.ensure_default_barcode_templates(v_sess.business_id);
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', t.id,
            'businessId', t.business_id,
            'name', t.name,
            'description', t.description,
            'formatType', t.format_type,
            'isDefault', t.is_default,
            'isSystem', t.is_system,
            'config', t.config,
            'createdByName', COALESCE(t.created_by_name, 'System'),
            'createdAt', t.created_at,
            'updatedAt', t.updated_at
        ) ORDER BY t.is_default DESC, t.is_system DESC, t.updated_at DESC), '[]'::jsonb)
        INTO v_list
        FROM public.barcode_templates t
        WHERE t.business_id = v_sess.business_id;

        RETURN jsonb_build_object('success', TRUE, 'templates', v_list);
    END IF;

    -- Write operations require admin or barcode/inventory/settings permission
    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_barcode_products')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_inventory')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'inventory_edit')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'settings_manage') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Insufficient permission to modify barcode templates.');
    END IF;

    IF v_act = 'RESTORE_DEFAULTS' THEN
        DELETE FROM public.barcode_templates
        WHERE business_id = v_sess.business_id AND is_system = TRUE;
        -- Clear is_default only if no custom default exists for that format
        INSERT INTO public.barcode_templates (
            business_id, name, description, format_type, is_default, is_system, config, created_by_name
        )
        SELECT v_sess.business_id, d.name, d.description, d.format_type,
               d.is_default AND NOT EXISTS (
                   SELECT 1 FROM public.barcode_templates ex
                   WHERE ex.business_id = v_sess.business_id
                     AND ex.format_type = d.format_type
                     AND ex.is_default = TRUE
               ),
               TRUE, d.config, 'System'
        FROM (VALUES
            ('Standard Retail', 'Default 50 x 30 mm thermal roll sticker with product name, price, barcode and SKU.', 'THERMAL_ROLL', TRUE, jsonb_build_object('formatType','THERMAL_ROLL','a4Orientation','portrait','paperPreset','A4','pageWidthMm',210,'pageHeightMm',297,'rows',8,'columns',3,'marginTopMm',10,'marginRightMm',8,'marginBottomMm',10,'marginLeftMm',8,'gapHorizontalMm',3,'gapVerticalMm',3,'rollPreset','50','rollWidthMm',50,'labelHeightMm',30,'rollGapMm',2,'rollPaddingMm',2,'rollMode','continuous','barcodeFormat','AUTO','showProductName',TRUE,'showPrice',TRUE,'showBarcodeNumber',TRUE,'showSku',TRUE,'fontSizePt',8,'priceFontSizePt',9,'barcodeHeightMm',11,'quietZoneMm',2.5,'showBorder',FALSE,'textAlign','center','exportDpi',300)),
            ('Supermarket Price Label', 'Default A4 Portrait 3 x 8 grid (24 labels per sheet) ideal for retail shelves and packaged goods.', 'A4_SHEET', TRUE, jsonb_build_object('formatType','A4_SHEET','a4Orientation','portrait','paperPreset','A4','pageWidthMm',210,'pageHeightMm',297,'rows',8,'columns',3,'marginTopMm',10,'marginRightMm',8,'marginBottomMm',10,'marginLeftMm',8,'gapHorizontalMm',3,'gapVerticalMm',3,'rollPreset','50','rollWidthMm',50,'labelHeightMm',30,'rollGapMm',2,'rollPaddingMm',2,'rollMode','continuous','barcodeFormat','AUTO','showProductName',TRUE,'showPrice',TRUE,'showBarcodeNumber',TRUE,'showSku',TRUE,'fontSizePt',8,'priceFontSizePt',10,'barcodeHeightMm',12,'quietZoneMm',2.5,'showBorder',TRUE,'textAlign','center','exportDpi',300)),
            ('Compact Barcode', 'Space-saving 40 x 25 mm thermal label for small retail items, jars, and stationery.', 'THERMAL_ROLL', FALSE, jsonb_build_object('formatType','THERMAL_ROLL','a4Orientation','portrait','paperPreset','A4','pageWidthMm',210,'pageHeightMm',297,'rows',10,'columns',4,'marginTopMm',8,'marginRightMm',6,'marginBottomMm',8,'marginLeftMm',6,'gapHorizontalMm',2,'gapVerticalMm',2,'rollPreset','40','rollWidthMm',40,'labelHeightMm',25,'rollGapMm',2,'rollPaddingMm',1.5,'rollMode','continuous','barcodeFormat','AUTO','showProductName',TRUE,'showPrice',TRUE,'showBarcodeNumber',TRUE,'showSku',FALSE,'fontSizePt',6.5,'priceFontSizePt',7.5,'barcodeHeightMm',9.5,'quietZoneMm',2,'showBorder',FALSE,'textAlign','center','exportDpi',203)),
            ('Product Name + Price', 'High-density A4 Portrait 4 x 10 grid (40 labels per sheet) showing title, bold price, barcode and number.', 'A4_SHEET', FALSE, jsonb_build_object('formatType','A4_SHEET','a4Orientation','portrait','paperPreset','A4','pageWidthMm',210,'pageHeightMm',297,'rows',10,'columns',4,'marginTopMm',9,'marginRightMm',6,'marginBottomMm',9,'marginLeftMm',6,'gapHorizontalMm',2.5,'gapVerticalMm',2.5,'rollPreset','50','rollWidthMm',50,'labelHeightMm',30,'rollGapMm',2,'rollPaddingMm',2,'rollMode','continuous','barcodeFormat','AUTO','showProductName',TRUE,'showPrice',TRUE,'showBarcodeNumber',TRUE,'showSku',FALSE,'fontSizePt',7,'priceFontSizePt',8.5,'barcodeHeightMm',9,'quietZoneMm',2,'showBorder',TRUE,'textAlign','center','exportDpi',300)),
            ('Barcode Only', 'Clean 50 x 25 mm thermal barcode sticker with human-readable digits only.', 'THERMAL_ROLL', FALSE, jsonb_build_object('formatType','THERMAL_ROLL','a4Orientation','portrait','paperPreset','A4','pageWidthMm',210,'pageHeightMm',297,'rows',8,'columns',3,'marginTopMm',10,'marginRightMm',8,'marginBottomMm',10,'marginLeftMm',8,'gapHorizontalMm',3,'gapVerticalMm',3,'rollPreset','50','rollWidthMm',50,'labelHeightMm',25,'rollGapMm',2,'rollPaddingMm',2,'rollMode','continuous','barcodeFormat','AUTO','showProductName',FALSE,'showPrice',FALSE,'showBarcodeNumber',TRUE,'showSku',FALSE,'fontSizePt',8,'priceFontSizePt',9,'barcodeHeightMm',14,'quietZoneMm',3,'showBorder',FALSE,'textAlign','center','exportDpi',300))
        ) AS d(name, description, format_type, is_default, config);
        RETURN public.rpc_barcode_templates_manage(p_session_token, 'LIST');
    END IF;

    IF v_act = 'CREATE' THEN
        v_name := LEFT(TRIM(COALESCE(p_payload->>'name', '')), 120);
        v_format := UPPER(TRIM(COALESCE(p_payload->>'formatType', 'THERMAL_ROLL')));
        v_is_default := COALESCE((p_payload->>'isDefault')::BOOLEAN, FALSE);
        v_config := COALESCE(p_payload->'config', '{}'::jsonb);

        IF v_name = '' THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Template name is required.');
        END IF;
        IF v_format NOT IN ('A4_SHEET', 'THERMAL_ROLL') THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid format type.');
        END IF;

        IF v_is_default THEN
            UPDATE public.barcode_templates
            SET is_default = FALSE
            WHERE business_id = v_sess.business_id
              AND format_type = v_format
              AND is_default = TRUE;
        END IF;

        INSERT INTO public.barcode_templates (
            business_id, name, description, format_type, is_default, is_system,
            config, created_by_staff_id, created_by_name
        ) VALUES (
            v_sess.business_id,
            v_name,
            NULLIF(TRIM(COALESCE(p_payload->>'description', '')), ''),
            v_format,
            v_is_default,
            FALSE,
            v_config,
            v_sess.staff_id,
            v_sess.staff_name
        )
        RETURNING * INTO v_row;

        RETURN jsonb_build_object(
            'success', TRUE,
            'template', jsonb_build_object(
                'id', v_row.id,
                'businessId', v_row.business_id,
                'name', v_row.name,
                'description', v_row.description,
                'formatType', v_row.format_type,
                'isDefault', v_row.is_default,
                'isSystem', v_row.is_system,
                'config', v_row.config,
                'createdByName', COALESCE(v_row.created_by_name, v_sess.staff_name),
                'createdAt', v_row.created_at,
                'updatedAt', v_row.updated_at
            )
        );
    END IF;

    IF p_template_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Template ID is required.');
    END IF;

    SELECT * INTO v_src
    FROM public.barcode_templates
    WHERE id = p_template_id AND business_id = v_sess.business_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Template not found for this store.');
    END IF;

    IF v_act = 'UPDATE' THEN
        v_name := LEFT(TRIM(COALESCE(p_payload->>'name', v_src.name)), 120);
        v_format := UPPER(TRIM(COALESCE(p_payload->>'formatType', v_src.format_type)));
        v_is_default := COALESCE((p_payload->>'isDefault')::BOOLEAN, v_src.is_default);
        v_config := COALESCE(p_payload->'config', v_src.config);

        IF v_name = '' THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Template name is required.');
        END IF;
        IF v_format NOT IN ('A4_SHEET', 'THERMAL_ROLL') THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid format type.');
        END IF;

        IF v_is_default THEN
            UPDATE public.barcode_templates
            SET is_default = FALSE
            WHERE business_id = v_sess.business_id
              AND format_type = v_format
              AND is_default = TRUE
              AND id <> v_src.id;
        END IF;

        UPDATE public.barcode_templates
        SET
            name = v_name,
            description = CASE WHEN p_payload ? 'description' THEN NULLIF(TRIM(COALESCE(p_payload->>'description', '')), '') ELSE description END,
            format_type = v_format,
            is_default = v_is_default,
            config = v_config
        WHERE id = v_src.id AND business_id = v_sess.business_id
        RETURNING * INTO v_row;

        RETURN jsonb_build_object(
            'success', TRUE,
            'template', jsonb_build_object(
                'id', v_row.id,
                'businessId', v_row.business_id,
                'name', v_row.name,
                'description', v_row.description,
                'formatType', v_row.format_type,
                'isDefault', v_row.is_default,
                'isSystem', v_row.is_system,
                'config', v_row.config,
                'createdByName', COALESCE(v_row.created_by_name, 'System'),
                'createdAt', v_row.created_at,
                'updatedAt', v_row.updated_at
            )
        );
    END IF;

    IF v_act = 'DUPLICATE' THEN
        INSERT INTO public.barcode_templates (
            business_id, name, description, format_type, is_default, is_system,
            config, created_by_staff_id, created_by_name
        ) VALUES (
            v_sess.business_id,
            LEFT(v_src.name || ' (Copy)', 120),
            v_src.description,
            v_src.format_type,
            FALSE,
            FALSE,
            v_src.config,
            v_sess.staff_id,
            v_sess.staff_name
        )
        RETURNING * INTO v_row;

        RETURN jsonb_build_object(
            'success', TRUE,
            'template', jsonb_build_object(
                'id', v_row.id,
                'businessId', v_row.business_id,
                'name', v_row.name,
                'description', v_row.description,
                'formatType', v_row.format_type,
                'isDefault', v_row.is_default,
                'isSystem', v_row.is_system,
                'config', v_row.config,
                'createdByName', COALESCE(v_row.created_by_name, v_sess.staff_name),
                'createdAt', v_row.created_at,
                'updatedAt', v_row.updated_at
            )
        );
    END IF;

    IF v_act = 'SET_DEFAULT' THEN
        UPDATE public.barcode_templates
        SET is_default = FALSE
        WHERE business_id = v_sess.business_id
          AND format_type = v_src.format_type
          AND is_default = TRUE;

        UPDATE public.barcode_templates
        SET is_default = TRUE
        WHERE id = v_src.id AND business_id = v_sess.business_id
        RETURNING * INTO v_row;

        RETURN jsonb_build_object('success', TRUE, 'id', v_row.id, 'formatType', v_row.format_type);
    END IF;

    IF v_act = 'DELETE' THEN
        DELETE FROM public.barcode_templates
        WHERE id = v_src.id AND business_id = v_sess.business_id;
        RETURN jsonb_build_object('success', TRUE, 'deletedId', v_src.id);
    END IF;

    RETURN jsonb_build_object('success', FALSE, 'error', 'Unknown template action: ' || v_act);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_barcode_templates_manage(TEXT, TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_barcode_templates_manage(TEXT, TEXT, UUID, JSONB) TO anon, authenticated, service_role;

-- 9. SECURITY DEFINER RPC: PRINT BATCH HISTORY + CHANGE DETECTION ON REGENERATE
CREATE OR REPLACE FUNCTION public.rpc_barcode_print_batches_manage(
    p_session_token TEXT,
    p_action TEXT,
    p_batch_id UUID DEFAULT NULL,
    p_payload JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions', 'private'
AS $$
DECLARE
    v_sess RECORD;
    v_act TEXT := UPPER(TRIM(COALESCE(p_action, 'LIST')));
    v_row public.barcode_print_batches%ROWTYPE;
    v_list JSONB;
    v_export_type TEXT;
    v_format TEXT;
    v_total_labels INTEGER;
    v_items JSONB;
    v_item JSONB;
    v_tpl_id UUID := NULL;
    v_tpl_name TEXT := NULL;
    v_prod_id UUID := NULL;
    v_inserted_logs INTEGER := 0;
    v_changes JSONB := '[]'::jsonb;
    v_resolved_items JSONB := '[]'::jsonb;
    v_prod RECORD;
    v_diff_fields TEXT[];
    v_limit INTEGER := 50;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF v_act = 'LIST' THEN
        v_limit := LEAST(200, GREATEST(1, COALESCE((p_payload->>'limit')::INTEGER, 50)));
        SELECT COALESCE(jsonb_agg(row_json ORDER BY row_created DESC), '[]'::jsonb)
        INTO v_list
        FROM (
            SELECT
                b.created_at AS row_created,
                jsonb_build_object(
                    'id', b.id,
                    'businessId', b.business_id,
                    'batchName', b.batch_name,
                    'formatType', b.format_type,
                    'paperDimensions', b.paper_dimensions,
                    'exportType', b.export_type,
                    'totalLabels', b.total_labels,
                    'totalProducts', b.total_products,
                    'estimatedPages', b.estimated_pages,
                    'templateId', b.template_id,
                    'templateName', b.template_name,
                    'settings', b.settings,
                    'itemsSnapshot', b.items_snapshot,
                    'status', b.status,
                    'generatedByName', COALESCE(b.generated_by_name, 'Staff'),
                    'createdAt', b.created_at
                ) AS row_json
            FROM public.barcode_print_batches b
            WHERE b.business_id = v_sess.business_id
            ORDER BY b.created_at DESC
            LIMIT v_limit
        ) t;

        RETURN jsonb_build_object('success', TRUE, 'batches', v_list);
    END IF;

    IF v_act = 'RECORD' THEN
        v_format := UPPER(TRIM(COALESCE(p_payload->>'formatType', 'THERMAL_ROLL')));
        v_export_type := UPPER(TRIM(COALESCE(p_payload->>'exportType', 'PRINT')));
        v_total_labels := COALESCE((p_payload->>'totalLabels')::INTEGER, 0);
        v_items := COALESCE(p_payload->'itemsSnapshot', '[]'::jsonb);

        IF v_format NOT IN ('A4_SHEET', 'THERMAL_ROLL') THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid format type.');
        END IF;
        IF v_export_type NOT IN ('PDF', 'PNG', 'PNG_SHEET', 'ZIP', 'PRINT', 'TEST_PRINT') THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid export type.');
        END IF;
        IF v_total_labels < 1 OR v_total_labels > 100000 THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Total label count must be between 1 and 100,000.');
        END IF;
        IF jsonb_typeof(v_items) <> 'array' THEN
            v_items := '[]'::jsonb;
        END IF;

        IF NULLIF(TRIM(COALESCE(p_payload->>'templateId', '')), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            SELECT id, name INTO v_tpl_id, v_tpl_name
            FROM public.barcode_templates
            WHERE id = (p_payload->>'templateId')::UUID
              AND business_id = v_sess.business_id;
        END IF;

        INSERT INTO public.barcode_print_batches (
            business_id, batch_name, format_type, paper_dimensions, export_type,
            total_labels, total_products, estimated_pages,
            template_id, template_name, settings, items_snapshot, status,
            generated_by_staff_id, generated_by_name
        ) VALUES (
            v_sess.business_id,
            LEFT(COALESCE(NULLIF(TRIM(COALESCE(p_payload->>'batchName', '')), ''), 'Barcode Batch ' || TO_CHAR(NOW(), 'YYYY-MM-DD HH24:MI')), 180),
            v_format,
            LEFT(COALESCE(NULLIF(TRIM(COALESCE(p_payload->>'paperDimensions', '')), ''), 'Standard'), 120),
            v_export_type,
            v_total_labels,
            GREATEST(1, COALESCE((p_payload->>'totalProducts')::INTEGER, jsonb_array_length(v_items))),
            GREATEST(1, COALESCE((p_payload->>'estimatedPages')::INTEGER, 1)),
            v_tpl_id,
            COALESCE(v_tpl_name, NULLIF(TRIM(COALESCE(p_payload->>'templateName', '')), '')),
            COALESCE(p_payload->'settings', '{}'::jsonb),
            v_items,
            CASE WHEN UPPER(COALESCE(p_payload->>'status', 'COMPLETED')) IN ('COMPLETED', 'CANCELLED', 'FAILED')
                 THEN UPPER(COALESCE(p_payload->>'status', 'COMPLETED')) ELSE 'COMPLETED' END,
            v_sess.staff_id,
            v_sess.staff_name
        )
        RETURNING * INTO v_row;

        -- Write one compact audit row per distinct product (capped at 100) into existing barcode_print_logs
        -- Skip test prints so lifetime printed label metrics remain accurate.
        IF v_export_type <> 'TEST_PRINT' AND v_row.status = 'COMPLETED' THEN
            FOR v_item IN SELECT * FROM jsonb_array_elements(v_items) LOOP
                EXIT WHEN v_inserted_logs >= 100;
                v_prod_id := NULL;
                IF NULLIF(TRIM(COALESCE(v_item->>'productId', '')), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
                    SELECT id INTO v_prod_id
                    FROM public.products
                    WHERE id = (v_item->>'productId')::UUID
                      AND business_id = v_sess.business_id;
                END IF;

                INSERT INTO public.barcode_print_logs (
                    business_id, batch_id, product_id, barcode_value, product_name,
                    label_count, label_size, export_type, paper_format, dimensions_label,
                    printed_by, user_name
                ) VALUES (
                    v_sess.business_id,
                    v_row.id,
                    v_prod_id,
                    LEFT(COALESCE(v_item->>'barcodeValue', ''), 120),
                    LEFT(COALESCE(v_item->>'productName', 'Product'), 200),
                    GREATEST(1, COALESCE((v_item->>'quantity')::INTEGER, 1)),
                    LEFT(v_row.paper_dimensions, 64),
                    v_export_type,
                    v_format,
                    v_row.paper_dimensions,
                    v_sess.staff_name,
                    v_sess.staff_name
                );
                v_inserted_logs := v_inserted_logs + 1;
            END LOOP;
        END IF;

        RETURN jsonb_build_object(
            'success', TRUE,
            'batch', jsonb_build_object(
                'id', v_row.id,
                'businessId', v_row.business_id,
                'batchName', v_row.batch_name,
                'formatType', v_row.format_type,
                'paperDimensions', v_row.paper_dimensions,
                'exportType', v_row.export_type,
                'totalLabels', v_row.total_labels,
                'totalProducts', v_row.total_products,
                'estimatedPages', v_row.estimated_pages,
                'templateId', v_row.template_id,
                'templateName', v_row.template_name,
                'settings', v_row.settings,
                'itemsSnapshot', v_row.items_snapshot,
                'status', v_row.status,
                'generatedByName', COALESCE(v_row.generated_by_name, v_sess.staff_name),
                'createdAt', v_row.created_at
            )
        );
    END IF;

    IF p_batch_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Batch ID is required.');
    END IF;

    SELECT * INTO v_row
    FROM public.barcode_print_batches
    WHERE id = p_batch_id AND business_id = v_sess.business_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Print batch not found for this store.');
    END IF;

    IF v_act = 'GET' THEN
        RETURN jsonb_build_object(
            'success', TRUE,
            'batch', jsonb_build_object(
                'id', v_row.id,
                'businessId', v_row.business_id,
                'batchName', v_row.batch_name,
                'formatType', v_row.format_type,
                'paperDimensions', v_row.paper_dimensions,
                'exportType', v_row.export_type,
                'totalLabels', v_row.total_labels,
                'totalProducts', v_row.total_products,
                'estimatedPages', v_row.estimated_pages,
                'templateId', v_row.template_id,
                'templateName', v_row.template_name,
                'settings', v_row.settings,
                'itemsSnapshot', v_row.items_snapshot,
                'status', v_row.status,
                'generatedByName', COALESCE(v_row.generated_by_name, 'Staff'),
                'createdAt', v_row.created_at
            )
        );
    END IF;

    IF v_act = 'CHECK_CHANGES' THEN
        FOR v_item IN SELECT * FROM jsonb_array_elements(v_row.items_snapshot) LOOP
            v_prod_id := NULL;
            v_diff_fields := ARRAY[]::TEXT[];
            IF NULLIF(TRIM(COALESCE(v_item->>'productId', '')), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
                SELECT * INTO v_prod
                FROM public.products
                WHERE id = (v_item->>'productId')::UUID
                  AND business_id = v_sess.business_id;
            ELSE
                SELECT * INTO v_prod
                FROM public.products
                WHERE business_id = v_sess.business_id
                  AND barcode = COALESCE(v_item->>'barcodeValue', '')
                LIMIT 1;
            END IF;

            IF v_prod.id IS NULL THEN
                v_changes := v_changes || jsonb_build_array(jsonb_build_object(
                    'productId', v_item->>'productId',
                    'productName', v_item->>'productName',
                    'barcodeValue', v_item->>'barcodeValue',
                    'changeType', 'DELETED',
                    'fields', jsonb_build_array('removed')
                ));
                v_resolved_items := v_resolved_items || jsonb_build_array(v_item || jsonb_build_object('productMissing', TRUE));
            ELSE
                IF COALESCE(v_prod.title, '') <> COALESCE(v_item->>'productName', '') THEN
                    v_diff_fields := array_append(v_diff_fields, 'name');
                END IF;
                IF COALESCE(v_prod.selling_price, 0)::NUMERIC <> COALESCE((v_item->>'sellingPrice')::NUMERIC, 0) THEN
                    v_diff_fields := array_append(v_diff_fields, 'price');
                END IF;
                IF COALESCE(v_prod.barcode, '') <> COALESCE(v_item->>'barcodeValue', '') THEN
                    v_diff_fields := array_append(v_diff_fields, 'barcode');
                END IF;
                IF COALESCE(v_prod.sku, '') <> COALESCE(v_item->>'sku', '') THEN
                    v_diff_fields := array_append(v_diff_fields, 'sku');
                END IF;

                IF array_length(v_diff_fields, 1) > 0 THEN
                    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
                        'productId', v_prod.id,
                        'productName', v_prod.title,
                        'previousName', v_item->>'productName',
                        'previousPrice', COALESCE((v_item->>'sellingPrice')::NUMERIC, 0),
                        'currentPrice', COALESCE(v_prod.selling_price, 0),
                        'previousBarcode', v_item->>'barcodeValue',
                        'currentBarcode', COALESCE(v_prod.barcode, ''),
                        'previousSku', v_item->>'sku',
                        'currentSku', COALESCE(v_prod.sku, ''),
                        'changeType', 'MODIFIED',
                        'fields', to_jsonb(v_diff_fields)
                    ));
                END IF;

                v_resolved_items := v_resolved_items || jsonb_build_array(jsonb_build_object(
                    'productId', v_prod.id,
                    'productName', v_prod.title,
                    'sku', COALESCE(v_prod.sku, ''),
                    'barcodeValue', COALESCE(v_prod.barcode, ''),
                    'barcodeType', COALESCE(v_item->>'barcodeType', 'AUTO'),
                    'sellingPrice', COALESCE(v_prod.selling_price, 0),
                    'quantity', GREATEST(1, COALESCE((v_item->>'quantity')::INTEGER, 1)),
                    'productMissing', FALSE
                ));
            END IF;
        END LOOP;

        RETURN jsonb_build_object(
            'success', TRUE,
            'batch', jsonb_build_object(
                'id', v_row.id,
                'batchName', v_row.batch_name,
                'formatType', v_row.format_type,
                'paperDimensions', v_row.paper_dimensions,
                'templateId', v_row.template_id,
                'templateName', v_row.template_name,
                'settings', v_row.settings,
                'createdAt', v_row.created_at
            ),
            'hasChanges', jsonb_array_length(v_changes) > 0,
            'changes', v_changes,
            'resolvedItems', v_resolved_items
        );
    END IF;

    IF v_act = 'DELETE' THEN
        IF v_sess.staff_role NOT IN ('STORE_ADMIN', 'SUPER_ADMIN')
           AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'settings_manage') THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Only Store Admins can delete print history batches.');
        END IF;

        DELETE FROM public.barcode_print_batches
        WHERE id = v_row.id AND business_id = v_sess.business_id;
        RETURN jsonb_build_object('success', TRUE, 'deletedId', v_row.id);
    END IF;

    RETURN jsonb_build_object('success', FALSE, 'error', 'Unknown batch action: ' || v_act);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_barcode_print_batches_manage(TEXT, TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_barcode_print_batches_manage(TEXT, TEXT, UUID, JSONB) TO anon, authenticated, service_role;

-- 10. SECURITY DEFINER RPC: EXPLICIT SINGLE-PRODUCT BARCODE ASSIGNMENT
-- Never modifies product stock. Rejects duplicate barcodes within the store.
CREATE OR REPLACE FUNCTION public.rpc_barcode_assign_product_code(
    p_session_token TEXT,
    p_product_id UUID,
    p_barcode_value TEXT,
    p_barcode_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions', 'private'
AS $$
DECLARE
    v_sess RECORD;
    v_prod public.products%ROWTYPE;
    v_dup public.products%ROWTYPE;
    v_clean_code TEXT := TRIM(COALESCE(p_barcode_value, ''));
    v_clean_type TEXT := UPPER(TRIM(COALESCE(p_barcode_type, 'CODE128')));
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_barcode_products')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'manage_inventory')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'inventory_edit') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Permission required to edit product barcodes.');
    END IF;

    IF v_clean_code = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Barcode value is required.');
    END IF;
    IF v_clean_type NOT IN ('EAN13', 'EAN8', 'UPCA', 'CODE128', 'CODE39') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unsupported barcode standard.');
    END IF;

    SELECT * INTO v_prod
    FROM public.products
    WHERE id = p_product_id AND business_id = v_sess.business_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Product not found in this store.');
    END IF;

    -- Prevent duplicate barcode across products inside the same store
    SELECT * INTO v_dup
    FROM public.products
    WHERE business_id = v_sess.business_id
      AND id <> p_product_id
      AND barcode = v_clean_code
    LIMIT 1;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'error', format('Barcode %s is already assigned to "%s".', v_clean_code, v_dup.title)
        );
    END IF;

    -- Update ONLY barcode & updated_at — NEVER modify stock or price
    UPDATE public.products
    SET barcode = v_clean_code, updated_at = NOW()
    WHERE id = p_product_id AND business_id = v_sess.business_id
    RETURNING * INTO v_prod;

    INSERT INTO public.barcode_records (
        business_id, product_id, product_name, product_sku, selling_price,
        barcode_value, barcode_type, label_size
    ) VALUES (
        v_sess.business_id, v_prod.id, v_prod.title, v_prod.sku, v_prod.selling_price,
        v_clean_code, v_clean_type, '50x30mm'
    )
    ON CONFLICT (business_id, barcode_value) DO UPDATE SET
        product_id = EXCLUDED.product_id,
        product_name = EXCLUDED.product_name,
        product_sku = EXCLUDED.product_sku,
        selling_price = EXCLUDED.selling_price,
        barcode_type = EXCLUDED.barcode_type,
        updated_at = NOW();

    RETURN jsonb_build_object(
        'success', TRUE,
        'product', jsonb_build_object(
            'id', v_prod.id,
            'title', v_prod.title,
            'sku', v_prod.sku,
            'barcode', v_prod.barcode,
            'barcodeType', v_clean_type,
            'sellingPrice', v_prod.selling_price,
            'stock', v_prod.stock
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_barcode_assign_product_code(TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_barcode_assign_product_code(TEXT, UUID, TEXT, TEXT) TO anon, authenticated, service_role;
