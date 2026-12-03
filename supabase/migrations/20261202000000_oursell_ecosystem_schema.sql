-- ==============================================================================
-- OURSELL COMPLETE MULTI-STORE SAAS ECOSYSTEM MIGRATION
-- Preserves all existing tables & records; extends schema for:
-- 1. Four Store Categories (Cafe, Restaurant, Supermarket, Hypermarket) & Discovery
-- 2. Fixed Food Dash Storefront Customization (Draft / Published / Restore Default)
-- 3. Public Store QR & Restaurant Table Management + Table QR Tokens
-- 4. Customer Orders, Order Items, Payments, Status Audit & Before/After Pay
-- 5. Inventory Movements & One-Time Barcode Product Registration
-- 6. Enterprise-Only Order Alarm & Push Subscriptions
-- 7. Granular Staff Permissions & Secure Server Session Validation
-- 8. Supabase Storage Bucket ('store-media') & Policies
-- ==============================================================================

-- 1. EXTEND BUSINESSES TABLE
ALTER TABLE public.businesses
    ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS store_type VARCHAR(30),
    ADD COLUMN IF NOT EXISTS short_description TEXT,
    ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
    ADD COLUMN IF NOT EXISTS public_qr_token VARCHAR(64);

-- Backfill store_type and public_qr_token safely for existing businesses without deleting historical categories
UPDATE public.businesses
SET
    store_type = CASE
        WHEN LOWER(COALESCE(business_category, '')) IN ('cafe', 'restaurant', 'bakery') THEN 'FOOD'
        ELSE 'RETAIL'
    END
WHERE store_type IS NULL;

UPDATE public.businesses
SET public_qr_token = encode(extensions.gen_random_bytes(12), 'hex')
WHERE public_qr_token IS NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_businesses_public_qr_token'
    ) THEN
        ALTER TABLE public.businesses
            ADD CONSTRAINT uq_businesses_public_qr_token UNIQUE (public_qr_token);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_businesses_public_discovery
    ON public.businesses(is_active, registration_status, is_public, business_category);

-- 2. EXTEND PRODUCTS TABLE
ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_products_featured
    ON public.products(business_id, is_active, is_featured, display_order);

-- 3. STORE SETTINGS TABLE (Before Pay / After Pay & Fulfilment Config)
CREATE TABLE IF NOT EXISTS public.store_settings (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID UNIQUE NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    payment_mode VARCHAR(20) NOT NULL DEFAULT 'AFTER_PAY'
        CHECK (payment_mode IN ('BEFORE_PAY', 'AFTER_PAY')),
    live_cart_label VARCHAR(120) NOT NULL DEFAULT 'Live Cart',
    live_cart_message TEXT NOT NULL DEFAULT 'Please wait a few minutes while your order is prepared.',
    live_cart_eta_minutes INTEGER NOT NULL DEFAULT 10,
    pick_label VARCHAR(120) NOT NULL DEFAULT 'Pick',
    pick_message TEXT NOT NULL DEFAULT 'Your order will be ready for collection. Please come after approximately 30 minutes.',
    pick_eta_minutes INTEGER NOT NULL DEFAULT 30,
    opening_hours JSONB NOT NULL DEFAULT '{"mon_fri":"09:00 AM - 10:00 PM","sat_sun":"09:00 AM - 11:00 PM"}'::JSONB,
    allow_guest_orders BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. STORE CUSTOMIZATIONS (Published vs Draft Split for Security)
CREATE TABLE IF NOT EXISTS public.store_customizations (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID UNIQUE NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    published_config JSONB NOT NULL DEFAULT '{}'::JSONB,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    published_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.store_customization_drafts (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID UNIQUE NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    draft_config JSONB NOT NULL DEFAULT '{}'::JSONB,
    updated_by VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. RESTAURANT / CAFE TABLES & TABLE QR CODES
CREATE TABLE IF NOT EXISTS public.store_tables (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    table_number VARCHAR(50) NOT NULL,
    table_name VARCHAR(120),
    capacity INTEGER NOT NULL DEFAULT 4 CHECK (capacity > 0),
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE'
        CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'INACTIVE')),
    public_token VARCHAR(64) UNIQUE NOT NULL DEFAULT encode(extensions.gen_random_bytes(12), 'hex'),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_business_table_number UNIQUE (business_id, table_number)
);

CREATE INDEX IF NOT EXISTS idx_store_tables_business ON public.store_tables(business_id, is_active, status);
CREATE INDEX IF NOT EXISTS idx_store_tables_token ON public.store_tables(public_token);

-- 6. INVENTORY MOVEMENTS AUDIT TABLE
CREATE TABLE IF NOT EXISTS public.inventory_movements (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    movement_type VARCHAR(50) NOT NULL
        CHECK (movement_type IN ('SALE', 'RETURN', 'RESTOCK', 'DAMAGE', 'EXPIRY', 'INITIAL', 'ADJUSTMENT')),
    quantity_delta INTEGER NOT NULL,
    stock_before INTEGER NOT NULL,
    stock_after INTEGER NOT NULL,
    reference_id UUID,
    notes TEXT,
    actor VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inv_movements_business ON public.inventory_movements(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_movements_product ON public.inventory_movements(product_id);

-- 7. CUSTOMER ORDERS (Online Storefront, Store QR, Table QR, Retail Live Cart & Pick)
CREATE TABLE IF NOT EXISTS public.customer_orders (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    order_number VARCHAR(100) NOT NULL,
    guest_session_token VARCHAR(128) NOT NULL DEFAULT encode(extensions.gen_random_bytes(24), 'hex'),
    store_category VARCHAR(50),
    order_channel VARCHAR(30) NOT NULL DEFAULT 'STOREFRONT'
        CHECK (order_channel IN ('STOREFRONT', 'STORE_QR', 'TABLE_QR', 'POS')),
    table_id UUID REFERENCES public.store_tables(id) ON DELETE SET NULL,
    table_number VARCHAR(50),
    fulfilment_method VARCHAR(30) NOT NULL DEFAULT 'DINE_IN'
        CHECK (fulfilment_method IN ('DINE_IN', 'LIVE_CART', 'PICK')),
    customer_name VARCHAR(255),
    customer_phone VARCHAR(50),
    payment_mode VARCHAR(20) NOT NULL DEFAULT 'AFTER_PAY'
        CHECK (payment_mode IN ('BEFORE_PAY', 'AFTER_PAY')),
    payment_status VARCHAR(30) NOT NULL DEFAULT 'UNPAID'
        CHECK (payment_status IN ('UNPAID', 'PAID', 'REFUNDED', 'FAILED')),
    order_status VARCHAR(40) NOT NULL DEFAULT 'PENDING'
        CHECK (order_status IN ('PENDING_PAYMENT', 'PAID', 'PENDING', 'PREPARING', 'READY_FOR_PAYMENT', 'READY', 'COMPLETED', 'CANCELLED')),
    subtotal NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    tax_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    grand_total NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    applied_promo_code VARCHAR(50),
    notes TEXT,
    stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
    invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
    paid_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_business_customer_order_num UNIQUE (business_id, order_number)
);

CREATE INDEX IF NOT EXISTS idx_cust_orders_business_status ON public.customer_orders(business_id, order_status, payment_status);
CREATE INDEX IF NOT EXISTS idx_cust_orders_table ON public.customer_orders(table_id);
CREATE INDEX IF NOT EXISTS idx_cust_orders_created ON public.customer_orders(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cust_orders_invoice ON public.customer_orders(invoice_id);

-- 8. CUSTOMER ORDER ITEMS
CREATE TABLE IF NOT EXISTS public.customer_order_items (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES public.customer_orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    product_title VARCHAR(255) NOT NULL,
    product_image TEXT,
    barcode VARCHAR(100),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    discount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
    line_total NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    added_by VARCHAR(100) DEFAULT 'CUSTOMER',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cust_order_items_order ON public.customer_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_cust_order_items_business ON public.customer_order_items(business_id);
CREATE INDEX IF NOT EXISTS idx_cust_order_items_product ON public.customer_order_items(product_id);

-- 9. ORDER STATUS AUDIT HISTORY
CREATE TABLE IF NOT EXISTS public.order_status_history (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES public.customer_orders(id) ON DELETE CASCADE,
    from_status VARCHAR(40),
    to_status VARCHAR(40) NOT NULL,
    from_payment_status VARCHAR(30),
    to_payment_status VARCHAR(30),
    actor VARCHAR(255),
    actor_role VARCHAR(100),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_hist_order ON public.order_status_history(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_status_hist_business ON public.order_status_history(business_id);

-- 10. ORDER PAYMENTS (With Duplicate Payment Guard)
CREATE TABLE IF NOT EXISTS public.order_payments (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES public.customer_orders(id) ON DELETE CASCADE,
    payment_method VARCHAR(50) NOT NULL
        CHECK (payment_method IN ('CASH', 'CARD', 'UPI', 'KHATA', 'SPLIT')),
    amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    cash_tendered NUMERIC(10, 2),
    change_due NUMERIC(10, 2),
    reference_id VARCHAR(120),
    split_details JSONB,
    idempotency_key VARCHAR(128) UNIQUE,
    status VARCHAR(30) NOT NULL DEFAULT 'SUCCESS'
        CHECK (status IN ('SUCCESS', 'FAILED', 'REFUNDED')),
    processed_by VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_order_paid_once
    ON public.order_payments(order_id) WHERE status = 'SUCCESS';
CREATE INDEX IF NOT EXISTS idx_order_payments_business ON public.order_payments(business_id, created_at DESC);

-- 11. ENTERPRISE ORDER ALARMS & PUSH SUBSCRIPTIONS
CREATE TABLE IF NOT EXISTS public.order_alarms (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES public.customer_orders(id) ON DELETE CASCADE,
    triggered_by VARCHAR(255) NOT NULL,
    message TEXT NOT NULL DEFAULT 'Your order is ready!',
    delivery_channel VARCHAR(50) NOT NULL DEFAULT 'REALTIME_POLL_AND_PUSH',
    delivery_status VARCHAR(50) NOT NULL DEFAULT 'SENT_TO_ACTIVE_CHANNEL'
        CHECK (delivery_status IN ('SENT_TO_ACTIVE_CHANNEL', 'DELIVERED_TO_CLIENT', 'ACKNOWLEDGED', 'NO_ACTIVE_LISTENER')),
    acknowledged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_alarms_order ON public.order_alarms(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_alarms_business ON public.order_alarms(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_push_subscriptions (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    order_id UUID REFERENCES public.customer_orders(id) ON DELETE CASCADE,
    guest_session_token VARCHAR(128) NOT NULL,
    subscription JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subs_order ON public.order_push_subscriptions(order_id);
CREATE INDEX IF NOT EXISTS idx_push_subs_business ON public.order_push_subscriptions(business_id);

-- 12. SERVER-VERIFIED STAFF SESSIONS (Private, No Public Policies)
CREATE TABLE IF NOT EXISTS public.staff_sessions (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    role VARCHAR(50) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_sessions_token ON public.staff_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_staff_sessions_business ON public.staff_sessions(business_id);

-- 13. SEED NEW PERMISSIONS & ENTERPRISE ORDER ALARM PLAN FEATURE
INSERT INTO public.permissions (permission_key, name, category, description)
VALUES
    ('view_orders', 'View Orders', 'Orders', 'View incoming customer orders queue'),
    ('manage_orders', 'Manage Orders', 'Orders', 'Update preparation status and manage active customer orders'),
    ('view_pay_order', 'View Pay Order', 'Payments', 'Access pending payment orders screen'),
    ('process_payments', 'Process Payments', 'Payments', 'Accept Cash, Card, UPI, Split or Khata payments on orders'),
    ('complete_orders', 'Complete Orders', 'Orders', 'Mark orders as completed in Before/After Pay workflow'),
    ('view_order_history', 'View Order History', 'Orders', 'Inspect completed order archive and receipts'),
    ('manage_tables', 'Manage Tables', 'Restaurant', 'Create, edit, and delete restaurant/cafe dining tables'),
    ('generate_table_qr', 'Generate Table QR', 'Restaurant', 'Generate, download, and print table QR codes'),
    ('manage_store_customization', 'Manage Store Customization', 'Storefront', 'Customize store colors, images, text, banners, and theme'),
    ('manage_barcode_products', 'Manage Barcode Products', 'Inventory', 'Scan and register unknown barcode products'),
    ('manage_inventory', 'Manage Inventory', 'Inventory', 'Adjust stock levels and manage product catalog'),
    ('use_order_alarm', 'Use Order Alarm', 'Enterprise', 'Trigger Enterprise order-ready alarms for customers')
ON CONFLICT (permission_key) DO UPDATE SET
    name = EXCLUDED.name,
    category = EXCLUDED.category,
    description = EXCLUDED.description;

INSERT INTO public.plan_features (plan_id, feature_key, feature_name, category, is_enabled)
VALUES
    ('starter', 'order_alarm', 'Enterprise Order Alarm', 'Enterprise', FALSE),
    ('professional', 'order_alarm', 'Enterprise Order Alarm', 'Enterprise', FALSE),
    ('enterprise', 'order_alarm', 'Enterprise Order Alarm', 'Enterprise', TRUE)
ON CONFLICT (plan_id, feature_key) DO UPDATE SET
    feature_name = EXCLUDED.feature_name,
    category = EXCLUDED.category,
    is_enabled = EXCLUDED.is_enabled;

-- 14. INITIALIZE DEFAULT STORE SETTINGS & CUSTOMIZATIONS FOR EXISTING STORES
INSERT INTO public.store_settings (business_id)
SELECT id FROM public.businesses
ON CONFLICT (business_id) DO NOTHING;

INSERT INTO public.store_customizations (business_id, published_config, is_published)
SELECT
    b.id,
    jsonb_build_object(
        'storeName', b.name,
        'tagline', COALESCE(b.short_description, 'Fresh quality products delivered fast.'),
        'logoUrl', COALESCE(b.logo_url, ''),
        'coverImageUrl', COALESCE(b.cover_image_url, ''),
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
            'heading', CASE WHEN b.store_type = 'FOOD' THEN 'Quick and Tasty Food Delivered with a Dash of Speed' ELSE 'Fresh and Quality Groceries Delivered with a Dash of Speed' END,
            'highlightWords', 'Tasty,Food Delivered,Dash,Fresh,Groceries',
            'description', COALESCE(b.short_description, 'Experience fresh quality selections prepared and packed carefully for your table or doorstep.'),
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
        'promotionalBanners', jsonb_build_object(
            'enabled', false,
            'banners', '[]'::jsonb
        ),
        'aboutUs', jsonb_build_object(
            'heading', 'About Us',
            'content', CONCAT('Welcome to ', b.name, '. We are dedicated to providing fresh, authentic items and fast service.'),
            'imageUrl', '',
            'phone', COALESCE(b.contact_phone, ''),
            'email', COALESCE(b.contact_email, ''),
            'address', ''
        )
    ),
    TRUE
FROM public.businesses b
ON CONFLICT (business_id) DO NOTHING;

INSERT INTO public.store_customization_drafts (business_id, draft_config, updated_by)
SELECT sc.business_id, sc.published_config, 'system-init'
FROM public.store_customizations sc
ON CONFLICT (business_id) DO NOTHING;

-- 15. ENABLE ROW LEVEL SECURITY ON ALL NEW TABLES
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_customizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_customization_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_alarms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_sessions ENABLE ROW LEVEL SECURITY;

-- 15a. RLS POLICIES (Authenticated Store Members + Public Published Storefronts)
DROP POLICY IF EXISTS "Public can view published store customizations for active public stores" ON public.store_customizations;
CREATE POLICY "Public can view published store customizations for active public stores"
    ON public.store_customizations FOR SELECT
    USING (
        is_published = TRUE AND EXISTS (
            SELECT 1 FROM public.businesses b
            WHERE b.id = store_customizations.business_id
              AND b.is_active = TRUE
              AND b.registration_status = 'ACTIVE'
        )
    );

DROP POLICY IF EXISTS "Authenticated store members can view store settings" ON public.store_settings;
CREATE POLICY "Authenticated store members can view store settings"
    ON public.store_settings FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store admins can manage store settings" ON public.store_settings;
CREATE POLICY "Authenticated store admins can manage store settings"
    ON public.store_settings FOR ALL TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND role = 'STORE_ADMIN' AND is_active = TRUE))
    WITH CHECK (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND role = 'STORE_ADMIN' AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store admins can manage drafts" ON public.store_customization_drafts;
CREATE POLICY "Authenticated store admins can manage drafts"
    ON public.store_customization_drafts FOR ALL TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND role = 'STORE_ADMIN' AND is_active = TRUE))
    WITH CHECK (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND role = 'STORE_ADMIN' AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store staff can view tables" ON public.store_tables;
CREATE POLICY "Authenticated store staff can view tables"
    ON public.store_tables FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store admins can manage tables" ON public.store_tables;
CREATE POLICY "Authenticated store admins can manage tables"
    ON public.store_tables FOR ALL TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND role = 'STORE_ADMIN' AND is_active = TRUE))
    WITH CHECK (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND role = 'STORE_ADMIN' AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store staff can view inventory movements" ON public.inventory_movements;
CREATE POLICY "Authenticated store staff can view inventory movements"
    ON public.inventory_movements FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store staff can view customer orders" ON public.customer_orders;
CREATE POLICY "Authenticated store staff can view customer orders"
    ON public.customer_orders FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store staff can view customer order items" ON public.customer_order_items;
CREATE POLICY "Authenticated store staff can view customer order items"
    ON public.customer_order_items FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store staff can view order status history" ON public.order_status_history;
CREATE POLICY "Authenticated store staff can view order status history"
    ON public.order_status_history FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store staff can view order payments" ON public.order_payments;
CREATE POLICY "Authenticated store staff can view order payments"
    ON public.order_payments FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

DROP POLICY IF EXISTS "Authenticated store staff can view order alarms" ON public.order_alarms;
CREATE POLICY "Authenticated store staff can view order alarms"
    ON public.order_alarms FOR SELECT TO authenticated
    USING (business_id IN (SELECT business_id FROM public.store_memberships WHERE user_id = (SELECT auth.uid()) AND is_active = TRUE));

-- 16. SUPABASE STORAGE BUCKET & POLICIES ('store-media')
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'store-media',
    'store-media',
    TRUE,
    2097152, -- 2 MB
    ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
    public = TRUE,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];

DROP POLICY IF EXISTS "Public read access for store-media" ON storage.objects;
CREATE POLICY "Public read access for store-media"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'store-media');

DROP POLICY IF EXISTS "Upload access for store-media" ON storage.objects;
CREATE POLICY "Upload access for store-media"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'store-media');

DROP POLICY IF EXISTS "Update access for store-media" ON storage.objects;
CREATE POLICY "Update access for store-media"
    ON storage.objects FOR UPDATE
    USING (bucket_id = 'store-media')
    WITH CHECK (bucket_id = 'store-media');

