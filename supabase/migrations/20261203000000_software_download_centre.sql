-- ==============================================================================
-- OURSELL SOFTWARE DOWNLOAD CENTRE: SAFE INCREMENTAL MIGRATION
-- Extends existing OURSELL Supabase schema without modifying any existing tables.
-- ==============================================================================

-- 1. SOFTWARE PLATFORMS
CREATE TABLE IF NOT EXISTS public.software_platforms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_name TEXT NOT NULL UNIQUE CHECK (platform_name IN ('windows', 'macos', 'android', 'ios', 'pwa')),
    display_name TEXT NOT NULL,
    platform_status TEXT NOT NULL DEFAULT 'COMING_SOON' CHECK (platform_status IN ('ACTIVE', 'COMING_SOON', 'BETA_ONLY', 'MAINTENANCE')),
    minimum_supported_version TEXT,
    latest_stable_release_id UUID,
    latest_beta_release_id UUID,
    store_url TEXT,
    testflight_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. SOFTWARE RELEASES
CREATE TABLE IF NOT EXISTS public.software_releases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_name TEXT NOT NULL DEFAULT 'OURSELL',
    platform TEXT NOT NULL CHECK (platform IN ('windows', 'macos', 'android', 'ios', 'pwa')),
    architecture TEXT NOT NULL CHECK (architecture IN ('x64', 'arm64', 'universal', 'arm64-v8a', 'armeabi-v7a', 'web')),
    version TEXT NOT NULL CHECK (version ~ '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$'),
    release_channel TEXT NOT NULL DEFAULT 'STABLE' CHECK (release_channel IN ('STABLE', 'BETA', 'ALPHA')),
    release_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (release_status IN ('DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED')),
    package_type TEXT NOT NULL CHECK (package_type IN ('EXE', 'MSI', 'DMG', 'PKG', 'APK', 'AAB', 'APP_STORE', 'TESTFLIGHT', 'PWA')),
    file_name TEXT,
    file_size BIGINT NOT NULL DEFAULT 0 CHECK (file_size >= 0),
    storage_key TEXT,
    public_download_url TEXT,
    checksum_sha256 TEXT CHECK (checksum_sha256 IS NULL OR checksum_sha256 ~ '^[a-fA-F0-9]{64}$'),
    minimum_os_version TEXT,
    release_notes TEXT NOT NULL DEFAULT '',
    is_latest BOOLEAN NOT NULL DEFAULT FALSE,
    published_at TIMESTAMPTZ,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_software_release_identity UNIQUE (platform, architecture, version, release_channel, package_type)
);

-- Link platform latest_stable_release_id and latest_beta_release_id safely
ALTER TABLE public.software_platforms
    DROP CONSTRAINT IF EXISTS fk_platform_latest_stable,
    ADD CONSTRAINT fk_platform_latest_stable
    FOREIGN KEY (latest_stable_release_id) REFERENCES public.software_releases(id) ON DELETE SET NULL;

ALTER TABLE public.software_platforms
    DROP CONSTRAINT IF EXISTS fk_platform_latest_beta,
    ADD CONSTRAINT fk_platform_latest_beta
    FOREIGN KEY (latest_beta_release_id) REFERENCES public.software_releases(id) ON DELETE SET NULL;

-- 3. SOFTWARE RELEASE ASSETS (screenshots, icons, release-note attachments)
CREATE TABLE IF NOT EXISTS public.software_release_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    release_id UUID NOT NULL REFERENCES public.software_releases(id) ON DELETE CASCADE,
    asset_type TEXT NOT NULL CHECK (asset_type IN ('SCREENSHOT', 'ICON', 'RELEASE_NOTE_MD', 'CHECKSUM_FILE', 'SIGNATURE')),
    asset_url TEXT NOT NULL,
    storage_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. DOWNLOAD EVENTS (privacy-conscious analytics)
CREATE TABLE IF NOT EXISTS public.download_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    release_id UUID REFERENCES public.software_releases(id) ON DELETE RESTRICT,
    platform TEXT NOT NULL CHECK (platform IN ('windows', 'macos', 'android', 'ios', 'pwa')),
    version TEXT,
    architecture TEXT,
    download_source TEXT NOT NULL DEFAULT 'WEB_PORTAL' CHECK (download_source IN ('WEB_PORTAL', 'AUTO_UPDATER', 'DIRECT_LINK', 'PWA_INSTALL')),
    event_status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (event_status IN ('REQUESTED', 'COMPLETED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. INDEXES
CREATE INDEX IF NOT EXISTS idx_software_releases_platform_status
    ON public.software_releases(platform, release_status, release_channel, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_software_releases_latest
    ON public.software_releases(platform, release_channel, is_latest)
    WHERE release_status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS idx_software_release_assets_release_id
    ON public.software_release_assets(release_id);

CREATE INDEX IF NOT EXISTS idx_download_events_release_id
    ON public.download_events(release_id);

CREATE INDEX IF NOT EXISTS idx_download_events_platform_created
    ON public.download_events(platform, created_at DESC);

-- 6. UPDATED_AT TRIGGERS (reusing existing public.set_updated_at)
DROP TRIGGER IF EXISTS trg_software_platforms_updated_at ON public.software_platforms;
CREATE TRIGGER trg_software_platforms_updated_at
    BEFORE UPDATE ON public.software_platforms
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_software_releases_updated_at ON public.software_releases;
CREATE TRIGGER trg_software_releases_updated_at
    BEFORE UPDATE ON public.software_releases
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.software_platforms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.software_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.software_release_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_events ENABLE ROW LEVEL SECURITY;

-- Public read access for platform metadata
DROP POLICY IF EXISTS "Public can view software platforms" ON public.software_platforms;
CREATE POLICY "Public can view software platforms"
    ON public.software_platforms
    FOR SELECT
    TO anon, authenticated
    USING (TRUE);

-- Admin write access for software_platforms
DROP POLICY IF EXISTS "Super admins can manage software platforms" ON public.software_platforms;
CREATE POLICY "Super admins can manage software platforms"
    ON public.software_platforms
    FOR ALL
    TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

-- Public read access ONLY for PUBLISHED releases
DROP POLICY IF EXISTS "Public can view published software releases" ON public.software_releases;
CREATE POLICY "Public can view published software releases"
    ON public.software_releases
    FOR SELECT
    TO anon, authenticated
    USING (release_status = 'PUBLISHED');

-- Admin full access for software_releases
DROP POLICY IF EXISTS "Super admins can manage software releases" ON public.software_releases;
CREATE POLICY "Super admins can manage software releases"
    ON public.software_releases
    FOR ALL
    TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

-- Public read access for assets of PUBLISHED releases
DROP POLICY IF EXISTS "Public can view published release assets" ON public.software_release_assets;
CREATE POLICY "Public can view published release assets"
    ON public.software_release_assets
    FOR SELECT
    TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.software_releases r
            WHERE r.id = software_release_assets.release_id
              AND r.release_status = 'PUBLISHED'
        )
    );

-- Admin full access for software_release_assets
DROP POLICY IF EXISTS "Super admins can manage release assets" ON public.software_release_assets;
CREATE POLICY "Super admins can manage release assets"
    ON public.software_release_assets
    FOR ALL
    TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

-- Public insert for download_events (only for published releases or PWA install)
DROP POLICY IF EXISTS "Public can log download events" ON public.download_events;
CREATE POLICY "Public can log download events"
    ON public.download_events
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (
        release_id IS NULL
        OR EXISTS (
            SELECT 1 FROM public.software_releases r
            WHERE r.id = download_events.release_id
              AND r.release_status = 'PUBLISHED'
        )
    );

-- Admin read access for download_events
DROP POLICY IF EXISTS "Super admins can view download events" ON public.download_events;
CREATE POLICY "Super admins can view download events"
    ON public.download_events
    FOR SELECT
    TO authenticated
    USING (private.is_super_admin());

-- 8. SEED INITIAL PLATFORM RECORDS (Idempotent)
INSERT INTO public.software_platforms (platform_name, display_name, platform_status, minimum_supported_version)
VALUES
    ('windows', 'OURSELL for Windows', 'COMING_SOON', 'Windows 10 (64-bit)'),
    ('macos', 'OURSELL for macOS', 'COMING_SOON', 'macOS 12 Monterey'),
    ('android', 'OURSELL for Android', 'COMING_SOON', 'Android 8.0 (API 26)'),
    ('ios', 'OURSELL for iOS', 'COMING_SOON', 'iOS 15.0'),
    ('pwa', 'OURSELL Web App (PWA)', 'ACTIVE', 'Modern Browser (Chrome, Edge, Safari)')
ON CONFLICT (platform_name) DO NOTHING;
