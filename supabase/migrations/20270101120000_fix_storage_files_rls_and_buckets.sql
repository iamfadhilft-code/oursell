-- ==============================================================================
-- OURSELL — FIX storage_files RLS, STORAGE BUCKETS & SESSION-SCOPED GRANTS
-- Enables Shared Files & Connect attachment upload/list/download/delete via
-- session-token-verified SECURITY DEFINER RPCs and short-lived exact-object
-- grants so routes work securely with or without SUPABASE_SERVICE_ROLE_KEY.
-- ==============================================================================

-- 1. Ensure all required Supabase Storage buckets exist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
    ('products', 'products', TRUE, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
    ('customer-uploads', 'customer-uploads', FALSE, 26214400, ARRAY[
        'image/png', 'image/jpeg', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'text/csv'
    ]),
    ('invoices', 'invoices', FALSE, 26214400, ARRAY['application/pdf', 'image/png', 'image/jpeg', 'application/json']),
    ('documents', 'documents', FALSE, 26214400, ARRAY[
        'image/png', 'image/jpeg', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'text/csv',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ]),
    ('backups', 'backups', FALSE, 52428800, ARRAY['application/json', 'application/zip', 'application/gzip', 'text/plain', 'text/csv']),
    ('communication', 'communication', FALSE, 26214400, ARRAY[
        'image/png', 'image/jpeg', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'text/csv',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ]),
    ('software', 'software', FALSE, 524288000, ARRAY[
        'application/vnd.microsoft.portable-executable',
        'application/x-msdownload',
        'application/x-msi',
        'application/x-apple-diskimage',
        'application/x-newton-compatible-pkg',
        'application/vnd.android.package-archive',
        'application/x-authorware-bin',
        'application/octet-stream'
    ])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Allow 'customer_upload' category in public.storage_files
ALTER TABLE public.storage_files
    DROP CONSTRAINT IF EXISTS storage_files_category_check;

ALTER TABLE public.storage_files
    ADD CONSTRAINT storage_files_category_check CHECK (category IN (
        'communication_private',
        'communication_group',
        'communication_attachment',
        'ollie_attachment',
        'product',
        'customer_upload',
        'invoice',
        'document',
        'backup'
    ));

-- 3. Short-lived server-issued storage access grants (no direct client access)
CREATE TABLE IF NOT EXISTS public.storage_access_grants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bucket_id TEXT NOT NULL,
    object_key TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('upload', 'download', 'delete')),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    staff_id UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_storage_access_grants_lookup
    ON public.storage_access_grants (bucket_id, object_key, operation, expires_at);

CREATE INDEX IF NOT EXISTS idx_storage_access_grants_expires
    ON public.storage_access_grants (expires_at);

ALTER TABLE public.storage_access_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.storage_access_grants FROM PUBLIC, anon, authenticated;

-- 4. Helper for storage.objects RLS policies (exact bucket/key/op match only)
CREATE OR REPLACE FUNCTION private.has_valid_storage_grant(
    p_bucket_id TEXT,
    p_object_key TEXT,
    p_operation TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.storage_access_grants g
        WHERE g.bucket_id = p_bucket_id
          AND g.object_key = p_object_key
          AND g.expires_at > NOW()
          AND (
              p_operation = 'any'
              OR g.operation = p_operation
          )
    );
$$;

REVOKE ALL ON FUNCTION private.has_valid_storage_grant(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.has_valid_storage_grant(TEXT, TEXT, TEXT) TO anon, authenticated;

-- 5. Storage bucket RLS policies (JWT + exact-object short-lived grants)
DROP POLICY IF EXISTS "oursell_sb_products_public_read" ON storage.objects;
CREATE POLICY "oursell_sb_products_public_read"
    ON storage.objects FOR SELECT TO public
    USING (bucket_id = 'products');

DROP POLICY IF EXISTS "oursell_sb_shop_private_read" ON storage.objects;
CREATE POLICY "oursell_sb_shop_private_read"
    ON storage.objects FOR SELECT TO authenticated
    USING (
        bucket_id IN ('customer-uploads', 'invoices', 'documents', 'backups', 'communication')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

DROP POLICY IF EXISTS "oursell_sb_shop_insert" ON storage.objects;
CREATE POLICY "oursell_sb_shop_insert"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

DROP POLICY IF EXISTS "oursell_sb_shop_update" ON storage.objects;
CREATE POLICY "oursell_sb_shop_update"
    ON storage.objects FOR UPDATE TO authenticated
    USING (
        bucket_id IN ('customer-uploads', 'invoices', 'documents', 'backups', 'communication')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    )
    WITH CHECK (
        bucket_id IN ('customer-uploads', 'invoices', 'documents', 'backups', 'communication')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

DROP POLICY IF EXISTS "oursell_sb_shop_delete" ON storage.objects;
CREATE POLICY "oursell_sb_shop_delete"
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id IN ('customer-uploads', 'invoices', 'documents', 'backups', 'communication')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

DROP POLICY IF EXISTS "oursell_sb_grant_select" ON storage.objects;
CREATE POLICY "oursell_sb_grant_select"
    ON storage.objects FOR SELECT TO anon, authenticated
    USING (
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication', 'business-documents', 'product-images')
        AND private.has_valid_storage_grant(bucket_id, name, 'any')
    );

DROP POLICY IF EXISTS "oursell_sb_grant_insert" ON storage.objects;
CREATE POLICY "oursell_sb_grant_insert"
    ON storage.objects FOR INSERT TO anon, authenticated
    WITH CHECK (
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication', 'business-documents', 'product-images')
        AND private.has_valid_storage_grant(bucket_id, name, 'upload')
    );

DROP POLICY IF EXISTS "oursell_sb_grant_update" ON storage.objects;
CREATE POLICY "oursell_sb_grant_update"
    ON storage.objects FOR UPDATE TO anon, authenticated
    USING (
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication', 'business-documents', 'product-images')
        AND private.has_valid_storage_grant(bucket_id, name, 'upload')
    )
    WITH CHECK (
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication', 'business-documents', 'product-images')
        AND private.has_valid_storage_grant(bucket_id, name, 'upload')
    );

DROP POLICY IF EXISTS "oursell_sb_grant_delete" ON storage.objects;
CREATE POLICY "oursell_sb_grant_delete"
    ON storage.objects FOR DELETE TO anon, authenticated
    USING (
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication', 'business-documents', 'product-images')
        AND private.has_valid_storage_grant(bucket_id, name, 'delete')
    );

DROP POLICY IF EXISTS "oursell_sb_software_admin_all" ON storage.objects;
CREATE POLICY "oursell_sb_software_admin_all"
    ON storage.objects FOR ALL TO authenticated
    USING (bucket_id = 'software' AND private.is_super_admin())
    WITH CHECK (bucket_id = 'software' AND private.is_super_admin());

-- 6. Storage quota helper + session-verified SECURITY DEFINER RPCs
CREATE OR REPLACE FUNCTION private.compute_storage_usage_json(p_business_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_plan_raw TEXT := 'starter';
    v_quota_bytes BIGINT := 524288000;
    v_plan_tier TEXT := 'Starter';
    v_used_bytes BIGINT := 0;
    v_file_count INTEGER := 0;
    v_extra_bytes BIGINT := 0;
    v_total_quota BIGINT := 524288000;
    v_percent NUMERIC := 0;
BEGIN
    SELECT LOWER(COALESCE(s.plan_id, s.plan_tier, 'starter'))
    INTO v_plan_raw
    FROM public.subscriptions s
    WHERE s.business_id = p_business_id
      AND s.status = 'ACTIVE'
    LIMIT 1;

    v_plan_raw := COALESCE(v_plan_raw, 'starter');
    IF v_plan_raw LIKE '%enterprise%' THEN
        v_quota_bytes := 21474836480;
        v_plan_tier := 'Multi-Chain Enterprise';
    ELSIF v_plan_raw LIKE '%pro%' THEN
        v_quota_bytes := 5368709120;
        v_plan_tier := 'Professional';
    ELSE
        v_quota_bytes := 524288000;
        v_plan_tier := 'Starter';
    END IF;

    SELECT COALESCE(SUM(sf.size_bytes), 0)::BIGINT, COUNT(*)::INTEGER
    INTO v_used_bytes, v_file_count
    FROM public.storage_files sf
    WHERE sf.business_id = p_business_id
      AND sf.status = 'active';

    INSERT INTO public.shop_storage_usage (business_id, used_bytes, quota_bytes, extra_quota_bytes, file_count, updated_at)
    VALUES (p_business_id, v_used_bytes, v_quota_bytes, 0, v_file_count, NOW())
    ON CONFLICT (business_id) DO UPDATE SET
        used_bytes = EXCLUDED.used_bytes,
        quota_bytes = EXCLUDED.quota_bytes,
        file_count = EXCLUDED.file_count,
        updated_at = NOW()
    RETURNING extra_quota_bytes INTO v_extra_bytes;

    v_extra_bytes := COALESCE(v_extra_bytes, 0);
    v_total_quota := v_quota_bytes + v_extra_bytes;
    IF v_total_quota > 0 THEN
        v_percent := LEAST(100, ROUND((v_used_bytes::NUMERIC / v_total_quota::NUMERIC) * 1000) / 10.0);
    END IF;

    RETURN jsonb_build_object(
        'business_id', p_business_id,
        'used_bytes', v_used_bytes,
        'quota_bytes', v_quota_bytes,
        'extra_quota_bytes', v_extra_bytes,
        'total_quota_bytes', v_total_quota,
        'file_count', v_file_count,
        'plan_tier', v_plan_tier,
        'percent_used', v_percent
    );
END;
$$;

REVOKE ALL ON FUNCTION private.compute_storage_usage_json(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_storage_list_files(
    p_session_token TEXT,
    p_limit INTEGER DEFAULT 150
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_sess RECORD;
    v_usage JSONB;
    v_files JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    v_usage := private.compute_storage_usage_json(v_sess.business_id);

    SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::JSONB)
    INTO v_files
    FROM (
        SELECT sf.created_at,
               jsonb_build_object(
                   'id', sf.id,
                   'business_id', sf.business_id,
                   'uploaded_by', sf.uploaded_by,
                   'category', sf.category,
                   'entity_id', sf.entity_id,
                   'r2_bucket', sf.r2_bucket,
                   'r2_key', sf.r2_key,
                   'file_name', sf.file_name,
                   'mime_type', sf.mime_type,
                   'size_bytes', sf.size_bytes,
                   'status', sf.status,
                   'created_at', sf.created_at,
                   'uploader_name', COALESCE(sr.name, 'System')
               ) AS row_json
        FROM public.storage_files sf
        LEFT JOIN public.staff_records sr ON sr.id = sf.uploaded_by
        WHERE sf.business_id = v_sess.business_id
          AND sf.status = 'active'
          AND (
              (
                  sf.category IN ('communication_private', 'communication_group', 'communication_attachment')
                  AND sf.entity_id IS NOT NULL
                  AND EXISTS (
                      SELECT 1 FROM public.conversation_members cm
                      WHERE cm.conversation_id = sf.entity_id
                        AND cm.staff_id = v_sess.staff_id
                        AND cm.business_id = v_sess.business_id
                  )
              )
              OR (sf.category = 'ollie_attachment' AND sf.uploaded_by = v_sess.staff_id)
              OR sf.category NOT IN ('communication_private', 'communication_group', 'communication_attachment', 'ollie_attachment')
          )
        ORDER BY sf.created_at DESC
        LIMIT LEAST(300, GREATEST(1, COALESCE(p_limit, 150)))
    ) sub;

    RETURN jsonb_build_object(
        'success', TRUE,
        'usage', v_usage,
        'files', v_files
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_storage_prepare_upload(
    p_session_token TEXT,
    p_category TEXT,
    p_entity_id UUID,
    p_bucket TEXT,
    p_key TEXT,
    p_file_name TEXT,
    p_mime_type TEXT,
    p_size_bytes BIGINT,
    p_fallback_bucket TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_sess RECORD;
    v_usage JSONB;
    v_used BIGINT;
    v_total BIGINT;
    v_file RECORD;
    v_is_member BOOLEAN;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF p_category NOT IN (
        'communication_private', 'communication_group', 'communication_attachment',
        'ollie_attachment', 'product', 'customer_upload', 'invoice', 'document', 'backup'
    ) THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid file category.');
    END IF;

    IF p_bucket NOT IN (
        'products', 'customer-uploads', 'invoices', 'documents',
        'backups', 'communication', 'business-documents', 'product-images'
    ) THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid storage bucket.');
    END IF;

    IF p_key IS NULL OR LEFT(p_key, LENGTH(v_sess.business_id::TEXT) + 1) <> (v_sess.business_id::TEXT || '/') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid storage object key scope.');
    END IF;

    IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > 26214400 THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid file size (max 25 MB).');
    END IF;

    IF p_category IN ('communication_private', 'communication_group', 'communication_attachment') AND p_entity_id IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1 FROM public.conversation_members
            WHERE conversation_id = p_entity_id
              AND staff_id = v_sess.staff_id
              AND business_id = v_sess.business_id
        ) INTO v_is_member;

        IF NOT v_is_member THEN
            RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'You are not a member of this conversation.');
        END IF;
    END IF;

    v_usage := private.compute_storage_usage_json(v_sess.business_id);
    v_used := COALESCE((v_usage->>'used_bytes')::BIGINT, 0);
    v_total := COALESCE((v_usage->>'total_quota_bytes')::BIGINT, 524288000);

    IF v_used + p_size_bytes > v_total THEN
        RETURN jsonb_build_object(
            'success', FALSE,
            'code', 'STORAGE_QUOTA_EXCEEDED',
            'error', 'Shop storage quota exceeded (' || COALESCE(v_usage->>'plan_tier', 'Starter') || '). Please free up space or upgrade your plan.',
            'usage', v_usage
        );
    END IF;

    INSERT INTO public.storage_files (
        business_id, uploaded_by, category, entity_id,
        r2_bucket, r2_key, file_name, mime_type, size_bytes, status
    )
    VALUES (
        v_sess.business_id, v_sess.staff_id, p_category, p_entity_id,
        p_bucket, p_key, COALESCE(NULLIF(TRIM(p_file_name), ''), 'file'),
        COALESCE(NULLIF(TRIM(p_mime_type), ''), 'application/octet-stream'),
        p_size_bytes, 'pending'
    )
    RETURNING * INTO v_file;

    DELETE FROM public.storage_access_grants WHERE expires_at < NOW();

    INSERT INTO public.storage_access_grants (bucket_id, object_key, operation, business_id, staff_id, expires_at)
    VALUES (p_bucket, p_key, 'upload', v_sess.business_id, v_sess.staff_id, NOW() + INTERVAL '120 seconds');

    IF p_fallback_bucket IS NOT NULL
       AND p_fallback_bucket <> p_bucket
       AND p_fallback_bucket IN (
           'products', 'customer-uploads', 'invoices', 'documents',
           'backups', 'communication', 'business-documents', 'product-images'
       ) THEN
        INSERT INTO public.storage_access_grants (bucket_id, object_key, operation, business_id, staff_id, expires_at)
        VALUES (p_fallback_bucket, p_key, 'upload', v_sess.business_id, v_sess.staff_id, NOW() + INTERVAL '120 seconds');
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'file', to_jsonb(v_file),
        'usage', v_usage
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_storage_finalize_upload(
    p_session_token TEXT,
    p_file_id UUID,
    p_status TEXT,
    p_actual_bucket TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_sess RECORD;
    v_file RECORD;
    v_usage JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF p_status NOT IN ('active', 'failed') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid file status.');
    END IF;

    SELECT * INTO v_file
    FROM public.storage_files
    WHERE id = p_file_id
      AND business_id = v_sess.business_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'File record not found.');
    END IF;

    IF v_file.uploaded_by IS DISTINCT FROM v_sess.staff_id
       AND v_sess.staff_role NOT IN ('STORE_ADMIN', 'SUPER_ADMIN') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Forbidden.');
    END IF;

    UPDATE public.storage_files
    SET status = p_status,
        r2_bucket = COALESCE(NULLIF(TRIM(p_actual_bucket), ''), r2_bucket)
    WHERE id = p_file_id
      AND business_id = v_sess.business_id
    RETURNING * INTO v_file;

    DELETE FROM public.storage_access_grants
    WHERE object_key = v_file.r2_key AND operation = 'upload';

    IF p_status = 'active' THEN
        INSERT INTO public.storage_access_grants (bucket_id, object_key, operation, business_id, staff_id, expires_at)
        VALUES (v_file.r2_bucket, v_file.r2_key, 'download', v_sess.business_id, v_sess.staff_id, NOW() + INTERVAL '60 seconds');
    END IF;

    v_usage := private.compute_storage_usage_json(v_sess.business_id);

    RETURN jsonb_build_object(
        'success', TRUE,
        'file', to_jsonb(v_file),
        'usage', v_usage
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_storage_authorize_file(
    p_session_token TEXT,
    p_file_id UUID DEFAULT NULL,
    p_r2_key TEXT DEFAULT NULL,
    p_operation TEXT DEFAULT 'download'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_sess RECORD;
    v_file RECORD;
    v_is_member BOOLEAN;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'UNAUTHORIZED', 'error', 'Unauthorized session.');
    END IF;

    IF p_operation NOT IN ('download', 'delete') THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID_OP', 'error', 'Invalid operation.');
    END IF;

    IF p_file_id IS NOT NULL THEN
        SELECT * INTO v_file
        FROM public.storage_files
        WHERE id = p_file_id
          AND business_id = v_sess.business_id
          AND status = 'active';
    ELSIF p_r2_key IS NOT NULL AND TRIM(p_r2_key) <> '' THEN
        SELECT * INTO v_file
        FROM public.storage_files
        WHERE r2_key = TRIM(p_r2_key)
          AND business_id = v_sess.business_id
          AND status = 'active';
    ELSE
        RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID_ID', 'error', 'Missing file identifier.');
    END IF;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'NOT_FOUND', 'error', 'File not found or access denied.');
    END IF;

    IF v_file.category IN ('communication_private', 'communication_group', 'communication_attachment')
       AND v_file.entity_id IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1 FROM public.conversation_members
            WHERE conversation_id = v_file.entity_id
              AND staff_id = v_sess.staff_id
              AND business_id = v_sess.business_id
        ) INTO v_is_member;

        IF NOT v_is_member THEN
            RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'You do not have permission to access this file.');
        END IF;
    END IF;

    IF v_file.category = 'ollie_attachment'
       AND v_file.uploaded_by IS NOT NULL
       AND v_file.uploaded_by <> v_sess.staff_id THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'You do not have permission to access this Ollie AI attachment.');
    END IF;

    IF p_operation = 'delete'
       AND v_file.uploaded_by IS DISTINCT FROM v_sess.staff_id
       AND v_sess.staff_role NOT IN ('STORE_ADMIN', 'SUPER_ADMIN') THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'Only the uploader or a store admin can delete this file.');
    END IF;

    DELETE FROM public.storage_access_grants WHERE expires_at < NOW();

    INSERT INTO public.storage_access_grants (bucket_id, object_key, operation, business_id, staff_id, expires_at)
    VALUES (v_file.r2_bucket, v_file.r2_key, p_operation, v_sess.business_id, v_sess.staff_id, NOW() + INTERVAL '60 seconds');

    RETURN jsonb_build_object(
        'success', TRUE,
        'file', to_jsonb(v_file)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_storage_mark_deleted(
    p_session_token TEXT,
    p_file_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_sess RECORD;
    v_file RECORD;
    v_usage JSONB;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    SELECT * INTO v_file
    FROM public.storage_files
    WHERE id = p_file_id
      AND business_id = v_sess.business_id
      AND status = 'active';

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'File not found.');
    END IF;

    IF v_file.uploaded_by IS DISTINCT FROM v_sess.staff_id
       AND v_sess.staff_role NOT IN ('STORE_ADMIN', 'SUPER_ADMIN') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Only the uploader or a store admin can delete this file.');
    END IF;

    UPDATE public.storage_files
    SET status = 'deleted', deleted_at = NOW()
    WHERE id = p_file_id AND business_id = v_sess.business_id;

    DELETE FROM public.storage_access_grants
    WHERE object_key = v_file.r2_key;

    v_usage := private.compute_storage_usage_json(v_sess.business_id);

    RETURN jsonb_build_object('success', TRUE, 'usage', v_usage);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_storage_grant_download_batch(
    p_session_token TEXT,
    p_file_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
    v_sess RECORD;
    v_files JSONB := '[]'::JSONB;
    v_row RECORD;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF p_file_ids IS NULL OR COALESCE(array_length(p_file_ids, 1), 0) = 0 THEN
        RETURN jsonb_build_object('success', TRUE, 'files', '[]'::JSONB);
    END IF;

    DELETE FROM public.storage_access_grants WHERE expires_at < NOW();

    FOR v_row IN
        SELECT sf.id, sf.r2_bucket, sf.r2_key
        FROM public.storage_files sf
        WHERE sf.business_id = v_sess.business_id
          AND sf.status = 'active'
          AND sf.id = ANY(p_file_ids)
          AND (
              (
                  sf.category IN ('communication_private', 'communication_group', 'communication_attachment')
                  AND sf.entity_id IS NOT NULL
                  AND EXISTS (
                      SELECT 1 FROM public.conversation_members cm
                      WHERE cm.conversation_id = sf.entity_id
                        AND cm.staff_id = v_sess.staff_id
                        AND cm.business_id = v_sess.business_id
                  )
              )
              OR (sf.category = 'ollie_attachment' AND sf.uploaded_by = v_sess.staff_id)
              OR sf.category NOT IN ('communication_private', 'communication_group', 'communication_attachment', 'ollie_attachment')
          )
    LOOP
        INSERT INTO public.storage_access_grants (bucket_id, object_key, operation, business_id, staff_id, expires_at)
        VALUES (v_row.r2_bucket, v_row.r2_key, 'download', v_sess.business_id, v_sess.staff_id, NOW() + INTERVAL '60 seconds');

        v_files := v_files || jsonb_build_array(jsonb_build_object(
            'id', v_row.id,
            'r2_bucket', v_row.r2_bucket,
            'r2_key', v_row.r2_key
        ));
    END LOOP;

    RETURN jsonb_build_object('success', TRUE, 'files', v_files);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_storage_list_files(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_storage_list_files(TEXT, INTEGER) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_storage_prepare_upload(TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_storage_prepare_upload(TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_storage_finalize_upload(TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_storage_finalize_upload(TEXT, UUID, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_storage_authorize_file(TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_storage_authorize_file(TEXT, UUID, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_storage_mark_deleted(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_storage_mark_deleted(TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_storage_grant_download_batch(TEXT, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_storage_grant_download_batch(TEXT, UUID[]) TO anon, authenticated;

-- 7. Support attachments in rpc_connect_send_message
DROP FUNCTION IF EXISTS public.rpc_connect_send_message(TEXT, UUID, TEXT, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.rpc_connect_send_message(
    p_session_token TEXT,
    p_conversation_id UUID,
    p_content TEXT,
    p_message_type TEXT DEFAULT 'text',
    p_reply_to_id UUID DEFAULT NULL,
    p_attachments JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_is_member BOOLEAN;
    v_msg RECORD;
    v_type TEXT := CASE WHEN p_message_type IN ('text', 'image', 'file', 'call_log', 'system') THEN p_message_type ELSE 'text' END;
    v_now TIMESTAMPTZ := NOW();
    v_att JSONB;
    v_first_file TEXT := NULL;
    v_preview TEXT;
    v_sf_id UUID;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.conversation_members
        WHERE conversation_id = p_conversation_id
          AND staff_id = v_sess.staff_id
          AND business_id = v_sess.business_id
    ) INTO v_is_member;

    IF NOT v_is_member THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Not a member of this conversation.');
    END IF;

    INSERT INTO public.messages (conversation_id, business_id, sender_id, content, message_type, reply_to_id)
    VALUES (p_conversation_id, v_sess.business_id, v_sess.staff_id, NULLIF(p_content, ''), v_type, p_reply_to_id)
    RETURNING * INTO v_msg;

    IF p_attachments IS NOT NULL AND jsonb_typeof(p_attachments) = 'array' AND jsonb_array_length(p_attachments) > 0 THEN
        FOR v_att IN SELECT * FROM jsonb_array_elements(p_attachments)
        LOOP
            v_sf_id := NULL;
            IF (v_att->>'storageFileId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
                SELECT sf.id INTO v_sf_id
                FROM public.storage_files sf
                WHERE sf.id = (v_att->>'storageFileId')::UUID
                  AND sf.business_id = v_sess.business_id;
            END IF;

            INSERT INTO public.message_attachments (
                message_id, conversation_id, business_id,
                storage_file_id, r2_key, file_name, mime_type, size_bytes
            )
            VALUES (
                v_msg.id, p_conversation_id, v_sess.business_id,
                v_sf_id,
                COALESCE(v_att->>'r2Key', ''),
                COALESCE(v_att->>'fileName', 'file'),
                COALESCE(v_att->>'mimeType', 'application/octet-stream'),
                GREATEST(0, COALESCE((v_att->>'sizeBytes')::BIGINT, 0))
            );

            IF v_first_file IS NULL THEN
                v_first_file := COALESCE(v_att->>'fileName', 'file');
            END IF;
        END LOOP;
    END IF;

    v_preview := CASE
        WHEN COALESCE(TRIM(p_content), '') <> '' THEN LEFT(TRIM(p_content), 120)
        WHEN v_first_file IS NOT NULL THEN LEFT('📎 ' || v_first_file, 120)
        ELSE 'New message'
    END;

    UPDATE public.conversations
    SET last_message_at = v_now,
        last_message_preview = v_preview,
        updated_at = v_now
    WHERE id = p_conversation_id;

    UPDATE public.conversation_members
    SET last_read_at = v_now
    WHERE conversation_id = p_conversation_id AND staff_id = v_sess.staff_id;

    RETURN jsonb_build_object('success', TRUE, 'message', to_jsonb(v_msg));
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_connect_send_message(TEXT, UUID, TEXT, TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_connect_send_message(TEXT, UUID, TEXT, TEXT, UUID, JSONB) TO anon, authenticated;
