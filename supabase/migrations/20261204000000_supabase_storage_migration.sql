-- ==============================================================================
-- OURSELL — SUPABASE STORAGE BUCKETS & RLS POLICIES (R2 -> SUPABASE STORAGE)
-- Additive migration: preserves all existing buckets, tables, and data.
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

-- 3. Shop-isolated RLS policies for private & public Supabase Storage buckets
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
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    )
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

DROP POLICY IF EXISTS "oursell_sb_shop_delete" ON storage.objects;
CREATE POLICY "oursell_sb_shop_delete"
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id IN ('products', 'customer-uploads', 'invoices', 'documents', 'backups', 'communication')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

-- 4. Software release bucket policies (super admin upload/delete, authenticated/public signed download)
DROP POLICY IF EXISTS "oursell_sb_software_admin_all" ON storage.objects;
CREATE POLICY "oursell_sb_software_admin_all"
    ON storage.objects FOR ALL TO authenticated
    USING (bucket_id = 'software' AND private.is_super_admin())
    WITH CHECK (bucket_id = 'software' AND private.is_super_admin());
