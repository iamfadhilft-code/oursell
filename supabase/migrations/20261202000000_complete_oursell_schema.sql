-- ==============================================================================
-- OURSELL RETAIL OS: MIGRATION 05 - COMPLETE SCHEMA ALIGNMENT & MISSING TABLES
-- Safe, non-destructive, idempotent schema upgrades for full Supabase migration
-- ==============================================================================

-- 1. PRIVATE INTERNAL SCHEMA (Not exposed via PostgREST Data API)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- 2. SHARED UPDATED_AT TRIGGER FUNCTION
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- 3. ALIGN EXISTING CHECK CONSTRAINTS WITH APPLICATION DOMAIN TYPES
-- 3a. subscriptions.plan_tier
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_tier_check;
ALTER TABLE public.subscriptions
    ADD CONSTRAINT subscriptions_plan_tier_check
    CHECK (plan_tier IN ('Starter', 'Professional', 'Enterprise', 'Multi-Chain Enterprise'));

-- 3b. barcode_records.barcode_type
ALTER TABLE public.barcode_records DROP CONSTRAINT IF EXISTS barcode_records_barcode_type_check;
ALTER TABLE public.barcode_records
    ADD CONSTRAINT barcode_records_barcode_type_check
    CHECK (barcode_type IN ('EAN13', 'EAN8', 'UPCA', 'CODE128', 'CODE39', 'QRCODE', 'QR'));

-- 3c. promotions.promo_type
ALTER TABLE public.promotions DROP CONSTRAINT IF EXISTS promotions_promo_type_check;
ALTER TABLE public.promotions
    ADD CONSTRAINT promotions_promo_type_check
    CHECK (promo_type IN ('PERCENTAGE', 'FLAT_CART', 'BOGO', 'ITEM_DISCOUNT', 'BUNDLE'));

-- 3d. customer_credit_ledger.type
ALTER TABLE public.customer_credit_ledger DROP CONSTRAINT IF EXISTS customer_credit_ledger_type_check;
ALTER TABLE public.customer_credit_ledger
    ADD CONSTRAINT customer_credit_ledger_type_check
    CHECK (type IN ('CREDIT_GIVEN', 'PAYMENT_COLLECTED', 'PAYMENT_RECEIVED', 'ADJUSTMENT'));

-- 3e. support_inbox.priority & status
ALTER TABLE public.support_inbox DROP CONSTRAINT IF EXISTS support_inbox_priority_check;
ALTER TABLE public.support_inbox
    ADD CONSTRAINT support_inbox_priority_check
    CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT', 'CRITICAL'));

ALTER TABLE public.support_inbox DROP CONSTRAINT IF EXISTS support_inbox_status_check;
ALTER TABLE public.support_inbox
    ADD CONSTRAINT support_inbox_status_check
    CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'UNREAD', 'READ', 'REPLIED'));

-- 3f. brand_applications.status
ALTER TABLE public.brand_applications DROP CONSTRAINT IF EXISTS brand_applications_status_check;
ALTER TABLE public.brand_applications
    ADD CONSTRAINT brand_applications_status_check
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'UNDER_REVIEW', 'SUSPENDED'));

-- 4. ADD MISSING COLUMNS TO EXISTING TABLES
ALTER TABLE public.businesses
    ADD COLUMN IF NOT EXISTS legal_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS gstin VARCHAR(50),
    ADD COLUMN IF NOT EXISTS address TEXT;

ALTER TABLE public.store_memberships
    ADD COLUMN IF NOT EXISTS outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_memberships_outlet ON public.store_memberships(outlet_id);

ALTER TABLE public.staff_records
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS avatar_url TEXT,
    ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(5, 4) DEFAULT 0.0200,
    ADD COLUMN IF NOT EXISTS total_sales_generated NUMERIC(12, 2) DEFAULT 0.00;

CREATE INDEX IF NOT EXISTS idx_staff_user_id ON public.staff_records(user_id);
CREATE INDEX IF NOT EXISTS idx_staff_outlet_id ON public.staff_records(outlet_id);

ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS storage_path TEXT;

ALTER TABLE public.invoices
    ADD COLUMN IF NOT EXISTS outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS terminal_id UUID REFERENCES public.pos_terminals(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cash_tendered NUMERIC(10, 2),
    ADD COLUMN IF NOT EXISTS change_due NUMERIC(10, 2),
    ADD COLUMN IF NOT EXISTS card_ref_code VARCHAR(100),
    ADD COLUMN IF NOT EXISTS upi_ref VARCHAR(100),
    ADD COLUMN IF NOT EXISTS split_details JSONB,
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_invoices_outlet ON public.invoices(outlet_id);
CREATE INDEX IF NOT EXISTS idx_invoices_terminal ON public.invoices(terminal_id);
CREATE INDEX IF NOT EXISTS idx_invoices_shift ON public.invoices(shift_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_business_idempotency
    ON public.invoices(business_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.invoice_items
    ADD COLUMN IF NOT EXISTS barcode VARCHAR(100),
    ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE public.shifts
    ADD COLUMN IF NOT EXISTS outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS shift_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS pay_ins NUMERIC(10, 2) DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS pay_outs NUMERIC(10, 2) DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS variance_type VARCHAR(20) CHECK (variance_type IS NULL OR variance_type IN ('BALANCED', 'OVER', 'SHORT'));

CREATE INDEX IF NOT EXISTS idx_shifts_outlet ON public.shifts(outlet_id);

ALTER TABLE public.store_expenses
    ADD COLUMN IF NOT EXISTS outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_expenses_outlet ON public.store_expenses(outlet_id);

ALTER TABLE public.suppliers
    ADD COLUMN IF NOT EXISTS contact_person VARCHAR(255),
    ADD COLUMN IF NOT EXISTS payment_terms VARCHAR(20) DEFAULT 'NET_30';

ALTER TABLE public.purchase_orders
    ADD COLUMN IF NOT EXISTS outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_po_outlet ON public.purchase_orders(outlet_id);

ALTER TABLE public.held_carts
    ADD COLUMN IF NOT EXISTS outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(50);

CREATE INDEX IF NOT EXISTS idx_held_carts_outlet ON public.held_carts(outlet_id);

ALTER TABLE public.brand_applications
    ADD COLUMN IF NOT EXISTS legal_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS outlet_count INTEGER DEFAULT 1,
    ADD COLUMN IF NOT EXISTS terminal_count INTEGER DEFAULT 2,
    ADD COLUMN IF NOT EXISTS gstin VARCHAR(50),
    ADD COLUMN IF NOT EXISTS business_address TEXT,
    ADD COLUMN IF NOT EXISTS assigned_business_id UUID REFERENCES public.businesses(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_brand_apps_assigned_biz ON public.brand_applications(assigned_business_id);

ALTER TABLE public.support_inbox
    ADD COLUMN IF NOT EXISTS sender_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS replies JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.dev_core_users
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_dev_core_users_user_id ON public.dev_core_users(user_id);

ALTER TABLE public.dev_core_audit_logs
    ADD COLUMN IF NOT EXISTS target_id VARCHAR(120),
    ADD COLUMN IF NOT EXISTS severity VARCHAR(20) DEFAULT 'INFO';

ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS category VARCHAR(50) DEFAULT 'GENERAL',
    ADD COLUMN IF NOT EXISTS label VARCHAR(255),
    ADD COLUMN IF NOT EXISTS updated_by VARCHAR(255);

-- 5. CREATE MISSING CORE TABLES

-- 5a. STORE SETTINGS (POS, Tax, Currency, Receipt, Printer, Operating Hours)
CREATE TABLE IF NOT EXISTS public.store_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    legal_name VARCHAR(255),
    gstin VARCHAR(50),
    address TEXT,
    phone VARCHAR(50),
    upi_vpa VARCHAR(120),
    upi_merchant_name VARCHAR(255),
    receipt_paper_size VARCHAR(10) NOT NULL DEFAULT '80mm' CHECK (receipt_paper_size IN ('80mm', '58mm')),
    receipt_header TEXT,
    receipt_footer TEXT DEFAULT 'Thank you for shopping with us!',
    tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
    default_language VARCHAR(5) NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'ml', 'ar')),
    kiosk_sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    operating_hours JSONB NOT NULL DEFAULT '{
        "monday": {"open": "09:00", "close": "22:00", "closed": false},
        "tuesday": {"open": "09:00", "close": "22:00", "closed": false},
        "wednesday": {"open": "09:00", "close": "22:00", "closed": false},
        "thursday": {"open": "09:00", "close": "22:00", "closed": false},
        "friday": {"open": "09:00", "close": "22:30", "closed": false},
        "saturday": {"open": "09:00", "close": "22:30", "closed": false},
        "sunday": {"open": "10:00", "close": "21:00", "closed": false}
    }'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_store_settings_business UNIQUE (business_id)
);

CREATE INDEX IF NOT EXISTS idx_store_settings_business ON public.store_settings(business_id);

-- 5b. ENTERPRISE SETTINGS (Replaces in-memory Map & localStorage)
CREATE TABLE IF NOT EXISTS public.enterprise_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    custom_domain VARCHAR(255),
    domain_status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (domain_status IN ('VERIFIED', 'PENDING', 'CONFIGURING')),
    cname_target VARCHAR(255) NOT NULL DEFAULT 'cname.oursell.io',
    dns_verified_at TIMESTAMPTZ,
    api_key_hash TEXT,
    api_key_prefix VARCHAR(32),
    api_key_preview VARCHAR(64),
    royalty_rate NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
    settlement_period VARCHAR(30) NOT NULL DEFAULT 'Monthly',
    auto_ledger_split BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_enterprise_settings_business UNIQUE (business_id)
);

CREATE INDEX IF NOT EXISTS idx_enterprise_settings_business ON public.enterprise_settings(business_id);
CREATE INDEX IF NOT EXISTS idx_enterprise_settings_apikey_hash ON public.enterprise_settings(api_key_hash);

-- 5c. PRODUCT VARIANTS
CREATE TABLE IF NOT EXISTS public.product_variants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    sku VARCHAR(100) NOT NULL,
    barcode VARCHAR(100) NOT NULL,
    additional_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    stock INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_variant_business_sku UNIQUE (business_id, sku),
    CONSTRAINT uq_variant_business_barcode UNIQUE (business_id, barcode)
);

CREATE INDEX IF NOT EXISTS idx_variants_business ON public.product_variants(business_id);
CREATE INDEX IF NOT EXISTS idx_variants_product ON public.product_variants(product_id);

-- 5d. STOCK MOVEMENTS AUDIT LEDGER
CREATE TABLE IF NOT EXISTS public.stock_movements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    movement_type VARCHAR(30) NOT NULL CHECK (movement_type IN ('SALE', 'REFUND', 'RESTOCK', 'DAMAGE', 'EXPIRY', 'PO_RECEIPT', 'ADJUSTMENT')),
    quantity_delta INTEGER NOT NULL,
    stock_before INTEGER NOT NULL,
    stock_after INTEGER NOT NULL,
    reference_id VARCHAR(120),
    reason TEXT,
    performed_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_business ON public.stock_movements(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON public.stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_outlet ON public.stock_movements(outlet_id);

-- 5e. REFUNDS & REFUND ITEMS
CREATE TABLE IF NOT EXISTS public.refunds (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    refund_number VARCHAR(100) NOT NULL,
    refund_mode VARCHAR(30) NOT NULL DEFAULT 'CASH' CHECK (refund_mode IN ('CASH', 'STORE_CREDIT', 'ORIGINAL_METHOD')),
    total_refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    reason TEXT,
    processed_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_business_refund_number UNIQUE (business_id, refund_number)
);

CREATE INDEX IF NOT EXISTS idx_refunds_business ON public.refunds(business_id);
CREATE INDEX IF NOT EXISTS idx_refunds_invoice ON public.refunds(invoice_id);
CREATE INDEX IF NOT EXISTS idx_refunds_outlet ON public.refunds(outlet_id);

CREATE TABLE IF NOT EXISTS public.refund_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    refund_id UUID NOT NULL REFERENCES public.refunds(id) ON DELETE CASCADE,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    product_title VARCHAR(255) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refund_items_refund ON public.refund_items(refund_id);
CREATE INDEX IF NOT EXISTS idx_refund_items_business ON public.refund_items(business_id);
CREATE INDEX IF NOT EXISTS idx_refund_items_product ON public.refund_items(product_id);

-- 5f. BARCODE PRINT LOGS
CREATE TABLE IF NOT EXISTS public.barcode_print_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    barcode_value VARCHAR(100) NOT NULL,
    product_name VARCHAR(255) NOT NULL,
    label_count INTEGER NOT NULL DEFAULT 1,
    label_size VARCHAR(50) NOT NULL DEFAULT '50x25mm',
    printed_by VARCHAR(255),
    printed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_barcode_prints_business ON public.barcode_print_logs(business_id, printed_at DESC);
CREATE INDEX IF NOT EXISTS idx_barcode_prints_product ON public.barcode_print_logs(product_id);

-- 5g. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID REFERENCES public.businesses(id) ON DELETE CASCADE,
    outlet_id UUID REFERENCES public.outlets(id) ON DELETE SET NULL,
    recipient_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL DEFAULT 'SYSTEM' CHECK (type IN ('LOW_STOCK', 'PLAN_LIMIT', 'SYNC', 'SUPPORT', 'ORDER', 'SYSTEM')),
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_business ON public.notifications(business_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_outlet ON public.notifications(outlet_id);

-- 5h. MEDIA ASSETS (Supabase Storage Metadata Registry)
CREATE TABLE IF NOT EXISTS public.media_assets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    bucket_id VARCHAR(100) NOT NULL,
    storage_path TEXT NOT NULL,
    public_url TEXT,
    entity_type VARCHAR(50) NOT NULL CHECK (entity_type IN ('LOGO', 'PRODUCT', 'AVATAR', 'DOCUMENT', 'BACKUP')),
    entity_id VARCHAR(120),
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100),
    size_bytes BIGINT DEFAULT 0,
    uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_media_bucket_path UNIQUE (bucket_id, storage_path)
);

CREATE INDEX IF NOT EXISTS idx_media_assets_business ON public.media_assets(business_id, entity_type);
CREATE INDEX IF NOT EXISTS idx_media_assets_uploaded_by ON public.media_assets(uploaded_by);

-- 5i. DEV CORE ROLES & STORE STORAGE QUOTAS
CREATE TABLE IF NOT EXISTS public.dev_core_roles (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    permissions JSONB NOT NULL DEFAULT '[]'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.store_storage_quotas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    storage_limit_mb INTEGER NOT NULL DEFAULT 250,
    last_backup_at TIMESTAMPTZ,
    backup_status VARCHAR(30) NOT NULL DEFAULT 'HEALTHY' CHECK (backup_status IN ('HEALTHY', 'WARNING', 'CRITICAL')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_store_storage_business UNIQUE (business_id)
);

CREATE INDEX IF NOT EXISTS idx_store_storage_business ON public.store_storage_quotas(business_id);

-- 6. UPDATED_AT TRIGGERS
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'businesses', 'profiles', 'store_memberships', 'staff_records',
        'products', 'customers', 'barcode_records', 'subscriptions',
        'suppliers', 'purchase_orders', 'outlets', 'pos_terminals',
        'store_settings', 'enterprise_settings', 'product_variants',
        'store_expenses', 'support_inbox', 'system_settings',
        'dev_core_roles', 'store_storage_quotas', 'pricing_plans', 'plan_enquiries'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
            tbl, tbl
        );
    END LOOP;
END $$;

-- 7. HASH ANY EXISTING PLAINTEXT STAFF PINS / PASSWORDS SAFELY
UPDATE public.staff_records
SET
    pin_hash = extensions.crypt(pin_hash, extensions.gen_salt('bf')),
    password_hash = CASE
        WHEN password_hash IS NOT NULL AND password_hash NOT LIKE '$2%'
        THEN extensions.crypt(password_hash, extensions.gen_salt('bf'))
        ELSE COALESCE(password_hash, extensions.crypt(pin_hash, extensions.gen_salt('bf')))
    END
WHERE pin_hash IS NOT NULL AND pin_hash NOT LIKE '$2%';

-- 8. BACKFILL NON-DESTRUCTIVE DEFAULTS FOR EXISTING RECORDS
-- 8a. Store settings for existing businesses
INSERT INTO public.store_settings (business_id, legal_name, address, phone, upi_merchant_name)
SELECT b.id, b.name, 'Main Commercial District', b.contact_phone, b.name
FROM public.businesses b
ON CONFLICT (business_id) DO NOTHING;

-- 8b. Storage quotas for existing businesses
INSERT INTO public.store_storage_quotas (business_id, storage_limit_mb, backup_status)
SELECT
    b.id,
    CASE
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, 'starter')) LIKE '%enterprise%' THEN 2000
        WHEN LOWER(COALESCE(s.plan_id, s.plan_tier, 'starter')) LIKE '%pro%' THEN 500
        ELSE 250
    END,
    'HEALTHY'
FROM public.businesses b
LEFT JOIN public.subscriptions s ON s.business_id = b.id
ON CONFLICT (business_id) DO NOTHING;

-- 8c. Dev Core roles baseline
INSERT INTO public.dev_core_roles (id, name, description, is_system, permissions) VALUES
    ('role-super-admin', 'Super Admin', 'Unrestricted system-level control, user management, and security configuration.', TRUE, '["all"]'::JSONB),
    ('role-platform-admin', 'Platform Admin', 'Full operational administration excluding core security root account deletion.', TRUE, '["manage_stores", "suspend_stores", "view_inbox", "reply_inbox", "manage_users", "manage_subscriptions", "view_storage", "manage_system_settings", "view_audit_logs"]'::JSONB),
    ('role-support-agent', 'Support Specialist', 'Store ticket management, dispute resolution, and store connectivity monitoring.', TRUE, '["view_inbox", "reply_inbox", "view_stores", "view_audit_logs"]'::JSONB),
    ('role-billing-manager', 'Billing Manager', 'Subscription tiers, invoices, manual payment verification, and resource quotas.', TRUE, '["manage_subscriptions", "view_stores", "view_revenue", "adjust_quota"]'::JSONB),
    ('role-auditor', 'Compliance Auditor', 'Read-only compliance, system activity inspection, and audit trail review.', TRUE, '["view_audit_logs", "view_stores", "view_storage"]'::JSONB)
ON CONFLICT (id) DO NOTHING;

-- 8d. System settings baseline
INSERT INTO public.system_settings (key, value, category, label, description, updated_by) VALUES
    ('platform_name', '"OURSELL Retail Cloud Platform"'::JSONB, 'GENERAL', 'Platform Name', 'Public name displayed on POS login consoles and receipts.', 'devcore'),
    ('maintenance_mode', 'false'::JSONB, 'MAINTENANCE', 'Maintenance Mode', 'Temporary lock for platform upgrades. Prevents new store shifts.', 'devcore'),
    ('support_email', '"support@oursell.internal"'::JSONB, 'GENERAL', 'Support Contact Email', 'Official correspondence email shown in store help desks.', 'devcore'),
    ('session_timeout_minutes', '60'::JSONB, 'SECURITY', 'Admin Session Inactivity Timeout', 'Automatically log out inactive control centre sessions (minutes).', 'devcore'),
    ('enforce_first_login_password_change', 'false'::JSONB, 'SECURITY', 'Force Password Change on First Login', 'Require new users and Dev Core root to update default initial password.', 'devcore'),
    ('default_starter_quota_mb', '250'::JSONB, 'STORAGE', 'Starter Tier Storage Quota (MB)', 'Default disk allocation for Starter tier stores.', 'devcore'),
    ('default_pro_quota_mb', '500'::JSONB, 'STORAGE', 'Professional Tier Storage Quota (MB)', 'Default disk allocation for Professional tier stores.', 'devcore'),
    ('default_currency', '"₹"'::JSONB, 'BILLING', 'Default Currency Symbol', 'Default financial display symbol.', 'devcore')
ON CONFLICT (key) DO NOTHING;

-- 8e. Seed baseline products for 'oursell' demo store ONLY if it currently has 0 products
DO $$
DECLARE
    v_oursell_id UUID := 'a0000000-0000-0000-0000-000000000001'::UUID;
    v_prod_count INTEGER;
BEGIN
    IF EXISTS (SELECT 1 FROM public.businesses WHERE id = v_oursell_id) THEN
        SELECT COUNT(*) INTO v_prod_count FROM public.products WHERE business_id = v_oursell_id;
        IF v_prod_count = 0 THEN
            INSERT INTO public.products (business_id, category_id, category_name, barcode, sku, title, brand_name, unit, cost_price, mrp, selling_price, tax_rate, stock, low_stock_threshold, is_active) VALUES
                (v_oursell_id, 'c0000000-0000-0000-0000-000000000001', 'Snacks', '8902000000016', 'OUR-CHIP-50G', 'Artisan Potato Crisps Masala 50g', 'Crispo', 'Pcs', 15.00, 30.00, 25.00, 5.00, 58, 15, TRUE),
                (v_oursell_id, 'c0000000-0000-0000-0000-000000000002', 'Beverages', '8902000000023', 'OUR-WATR-1L', 'Himalayan Spring Mineral Water 1L', 'AquaPure', 'Pcs', 10.00, 25.00, 20.00, 5.00, 120, 20, TRUE),
                (v_oursell_id, 'c0000000-0000-0000-0000-000000000003', 'Dairy', '8902000000030', 'OUR-MILK-500', 'Farm Fresh Organic Whole Milk 500ml', 'DairyGold', 'Pcs', 22.00, 35.00, 32.00, 5.00, 40, 10, TRUE),
                (v_oursell_id, 'c0000000-0000-0000-0000-000000000004', 'Bakery', '8902000000047', 'OUR-BRED-400', 'Rustic Sourdough Farm Bread 400g', 'OvenCraft', 'Pcs', 30.00, 60.00, 50.00, 5.00, 25, 8, TRUE),
                (v_oursell_id, 'c0000000-0000-0000-0000-000000000001', 'Snacks', '8902000000054', 'OUR-CHOC-85G', 'Single Origin Dark Chocolate 85g', 'ChocoNoir', 'Pcs', 65.00, 120.00, 99.00, 18.00, 35, 10, TRUE),
                (v_oursell_id, 'c0000000-0000-0000-0000-000000000002', 'Beverages', '8902000000061', 'OUR-COFF-250', 'Specialty Arabica Roasted Coffee Beans 250g', 'RoastMasters', 'Pcs', 220.00, 450.00, 380.00, 5.00, 18, 5, TRUE)
            ON CONFLICT (business_id, barcode) DO NOTHING;

            -- Link existing seeded barcode_records to their matching products
            UPDATE public.barcode_records br
            SET product_id = p.id
            FROM public.products p
            WHERE br.business_id = v_oursell_id
              AND p.business_id = v_oursell_id
              AND br.product_sku = p.sku
              AND br.product_id IS NULL;
        END IF;
    END IF;
END $$;
