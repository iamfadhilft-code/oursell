-- ==============================================================================
-- OURSELL RETAIL OS: MIGRATION 06 - RLS HARDENING & STORAGE SECURITY
-- Replaces all ad-hoc permissive policies with strict multi-tenant RLS,
-- outlet-level staff scoping, Super Admin isolation, and Storage policies.
-- ==============================================================================

-- 1. PRIVATE HELPER FUNCTIONS (Hidden from PostgREST Data API)
CREATE OR REPLACE FUNCTION private.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.dev_core_users d
        WHERE (d.user_id = (SELECT auth.uid()) OR d.id = (SELECT auth.uid()))
          AND d.is_active = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION private.is_business_member(
    p_business_id UUID,
    p_outlet_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.store_memberships m
        WHERE m.business_id = p_business_id
          AND m.user_id = (SELECT auth.uid())
          AND m.is_active = TRUE
          AND (
              m.role IN ('STORE_ADMIN', 'SUPER_ADMIN')
              OR m.outlet_id IS NULL
              OR p_outlet_id IS NULL
              OR m.outlet_id = p_outlet_id
          )
    );
$$;

CREATE OR REPLACE FUNCTION private.is_business_admin(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.store_memberships m
        WHERE m.business_id = p_business_id
          AND m.user_id = (SELECT auth.uid())
          AND m.role IN ('STORE_ADMIN', 'SUPER_ADMIN')
          AND m.is_active = TRUE
    );
$$;

-- 2. ENABLE RLS ON ALL PUBLIC TABLES
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'businesses', 'profiles', 'store_memberships', 'staff_records', 'permissions',
        'categories', 'products', 'product_variants', 'customers', 'customer_credit_ledger',
        'invoices', 'invoice_items', 'payments', 'refunds', 'refund_items',
        'barcode_records', 'barcode_print_logs', 'subscriptions', 'subscription_events',
        'pricing_plans', 'plan_features', 'plan_enquiries', 'brand_applications',
        'suppliers', 'purchase_orders', 'shifts', 'store_expenses', 'promotions',
        'held_carts', 'outlets', 'pos_terminals', 'store_settings', 'enterprise_settings',
        'stock_movements', 'notifications', 'media_assets', 'support_inbox',
        'system_settings', 'dev_core_users', 'dev_core_roles', 'dev_core_audit_logs',
        'store_storage_quotas'
    ]
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END LOOP;
END $$;

-- 3. CLEANLY DROP ALL EXISTING POLICIES ON PUBLIC TABLES
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
    )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', r.policyname, r.tablename);
    END LOOP;
END $$;

-- 4. RECREATE STRICT, NON-OVERLAPPING RLS POLICIES

-- 4a. BUSINESSES (Members read own business; Admins/SuperAdmins update/manage; public discovery uses RPC)
CREATE POLICY "businesses_select"
    ON public.businesses FOR SELECT TO authenticated
    USING (private.is_business_member(id) OR private.is_super_admin());

CREATE POLICY "businesses_insert"
    ON public.businesses FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "businesses_update"
    ON public.businesses FOR UPDATE TO authenticated
    USING (private.is_business_admin(id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(id) OR private.is_super_admin());

CREATE POLICY "businesses_delete"
    ON public.businesses FOR DELETE TO authenticated
    USING (private.is_super_admin());

-- 4b. PROFILES
CREATE POLICY "profiles_select"
    ON public.profiles FOR SELECT TO authenticated
    USING (id = (SELECT auth.uid()) OR private.is_super_admin());

CREATE POLICY "profiles_insert"
    ON public.profiles FOR INSERT TO authenticated
    WITH CHECK (id = (SELECT auth.uid()) OR private.is_super_admin());

CREATE POLICY "profiles_update"
    ON public.profiles FOR UPDATE TO authenticated
    USING (id = (SELECT auth.uid()) OR private.is_super_admin())
    WITH CHECK (id = (SELECT auth.uid()) OR private.is_super_admin());

-- 4c. STORE MEMBERSHIPS
CREATE POLICY "store_memberships_select"
    ON public.store_memberships FOR SELECT TO authenticated
    USING (
        user_id = (SELECT auth.uid())
        OR private.is_business_admin(business_id)
        OR private.is_super_admin()
    );

CREATE POLICY "store_memberships_insert"
    ON public.store_memberships FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "store_memberships_update"
    ON public.store_memberships FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "store_memberships_delete"
    ON public.store_memberships FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

-- 4d. STAFF RECORDS (Strict tenant isolation; no anon access!)
CREATE POLICY "staff_records_select"
    ON public.staff_records FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "staff_records_insert"
    ON public.staff_records FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "staff_records_update"
    ON public.staff_records FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "staff_records_delete"
    ON public.staff_records FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

-- 4e. PERMISSIONS CATALOG
CREATE POLICY "permissions_select"
    ON public.permissions FOR SELECT TO authenticated
    USING (TRUE);

-- 4f. CATEGORIES & PRODUCTS & VARIANTS
CREATE POLICY "categories_select"
    ON public.categories FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "categories_insert"
    ON public.categories FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "categories_update"
    ON public.categories FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "categories_delete"
    ON public.categories FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "products_select"
    ON public.products FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "products_insert"
    ON public.products FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "products_update"
    ON public.products FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "products_delete"
    ON public.products FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "product_variants_select"
    ON public.product_variants FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "product_variants_insert"
    ON public.product_variants FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "product_variants_update"
    ON public.product_variants FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "product_variants_delete"
    ON public.product_variants FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

-- 4g. STOCK MOVEMENTS
CREATE POLICY "stock_movements_select"
    ON public.stock_movements FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "stock_movements_insert"
    ON public.stock_movements FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

-- 4h. CUSTOMERS & CREDIT LEDGER
CREATE POLICY "customers_select"
    ON public.customers FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "customers_insert"
    ON public.customers FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "customers_update"
    ON public.customers FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "customers_delete"
    ON public.customers FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "ccl_select"
    ON public.customer_credit_ledger FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "ccl_insert"
    ON public.customer_credit_ledger FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

-- 4i. INVOICES, INVOICE ITEMS, PAYMENTS, REFUNDS
CREATE POLICY "invoices_select"
    ON public.invoices FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "invoices_insert"
    ON public.invoices FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "invoices_update"
    ON public.invoices FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "invoice_items_select"
    ON public.invoice_items FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "invoice_items_insert"
    ON public.invoice_items FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "payments_select"
    ON public.payments FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "payments_insert"
    ON public.payments FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "refunds_select"
    ON public.refunds FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "refunds_insert"
    ON public.refunds FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "refund_items_select"
    ON public.refund_items FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "refund_items_insert"
    ON public.refund_items FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

-- 4j. BARCODES & PRINT LOGS
CREATE POLICY "barcode_records_select"
    ON public.barcode_records FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "barcode_records_insert"
    ON public.barcode_records FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "barcode_records_update"
    ON public.barcode_records FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "barcode_records_delete"
    ON public.barcode_records FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "barcode_print_logs_select"
    ON public.barcode_print_logs FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "barcode_print_logs_insert"
    ON public.barcode_print_logs FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

-- 4k. SUPPLIERS & PURCHASE ORDERS
CREATE POLICY "suppliers_select"
    ON public.suppliers FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "suppliers_insert"
    ON public.suppliers FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "suppliers_update"
    ON public.suppliers FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "suppliers_delete"
    ON public.suppliers FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "purchase_orders_select"
    ON public.purchase_orders FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "purchase_orders_insert"
    ON public.purchase_orders FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "purchase_orders_update"
    ON public.purchase_orders FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "purchase_orders_delete"
    ON public.purchase_orders FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

-- 4l. SHIFTS, EXPENSES, PROMOTIONS, HELD CARTS
CREATE POLICY "shifts_select"
    ON public.shifts FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "shifts_insert"
    ON public.shifts FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "shifts_update"
    ON public.shifts FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "store_expenses_select"
    ON public.store_expenses FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "store_expenses_insert"
    ON public.store_expenses FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "store_expenses_update"
    ON public.store_expenses FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "store_expenses_delete"
    ON public.store_expenses FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "promotions_select"
    ON public.promotions FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "promotions_insert"
    ON public.promotions FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "promotions_update"
    ON public.promotions FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "promotions_delete"
    ON public.promotions FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "held_carts_select"
    ON public.held_carts FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "held_carts_insert"
    ON public.held_carts FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "held_carts_update"
    ON public.held_carts FOR UPDATE TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "held_carts_delete"
    ON public.held_carts FOR DELETE TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

-- 4m. OUTLETS, TERMINALS, STORE SETTINGS, ENTERPRISE SETTINGS
CREATE POLICY "outlets_select"
    ON public.outlets FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, id) OR private.is_super_admin());

CREATE POLICY "outlets_insert"
    ON public.outlets FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "outlets_update"
    ON public.outlets FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "outlets_delete"
    ON public.outlets FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "pos_terminals_select"
    ON public.pos_terminals FOR SELECT TO authenticated
    USING (private.is_business_member(business_id, outlet_id) OR private.is_super_admin());

CREATE POLICY "pos_terminals_insert"
    ON public.pos_terminals FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "pos_terminals_update"
    ON public.pos_terminals FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "pos_terminals_delete"
    ON public.pos_terminals FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "store_settings_select"
    ON public.store_settings FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "store_settings_insert"
    ON public.store_settings FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "store_settings_update"
    ON public.store_settings FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "enterprise_settings_select"
    ON public.enterprise_settings FOR SELECT TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "enterprise_settings_insert"
    ON public.enterprise_settings FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "enterprise_settings_update"
    ON public.enterprise_settings FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

-- 4n. NOTIFICATIONS & MEDIA ASSETS
CREATE POLICY "notifications_select"
    ON public.notifications FOR SELECT TO authenticated
    USING (
        (recipient_user_id IS NOT NULL AND recipient_user_id = (SELECT auth.uid()))
        OR (business_id IS NOT NULL AND private.is_business_member(business_id, outlet_id))
        OR private.is_super_admin()
    );

CREATE POLICY "notifications_insert"
    ON public.notifications FOR INSERT TO authenticated
    WITH CHECK (
        (business_id IS NOT NULL AND private.is_business_member(business_id, outlet_id))
        OR private.is_super_admin()
    );

CREATE POLICY "notifications_update"
    ON public.notifications FOR UPDATE TO authenticated
    USING (
        (recipient_user_id IS NOT NULL AND recipient_user_id = (SELECT auth.uid()))
        OR (business_id IS NOT NULL AND private.is_business_member(business_id, outlet_id))
        OR private.is_super_admin()
    )
    WITH CHECK (
        (recipient_user_id IS NOT NULL AND recipient_user_id = (SELECT auth.uid()))
        OR (business_id IS NOT NULL AND private.is_business_member(business_id, outlet_id))
        OR private.is_super_admin()
    );

CREATE POLICY "media_assets_select"
    ON public.media_assets FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "media_assets_insert"
    ON public.media_assets FOR INSERT TO authenticated
    WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "media_assets_delete"
    ON public.media_assets FOR DELETE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

-- 4o. SUBSCRIPTIONS, SUBSCRIPTION EVENTS, PRICING PLANS, PLAN FEATURES, ENQUIRIES
CREATE POLICY "subscriptions_select"
    ON public.subscriptions FOR SELECT TO authenticated
    USING (private.is_business_member(business_id) OR private.is_super_admin());

CREATE POLICY "subscriptions_insert"
    ON public.subscriptions FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "subscriptions_update"
    ON public.subscriptions FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "subscription_events_select"
    ON public.subscription_events FOR SELECT TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "subscription_events_insert"
    ON public.subscription_events FOR INSERT TO authenticated
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "pricing_plans_select_public"
    ON public.pricing_plans FOR SELECT TO anon
    USING (is_active = TRUE);

CREATE POLICY "pricing_plans_select_auth"
    ON public.pricing_plans FOR SELECT TO authenticated
    USING (is_active = TRUE OR private.is_super_admin());

CREATE POLICY "pricing_plans_manage_super"
    ON public.pricing_plans FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "pricing_plans_update_super"
    ON public.pricing_plans FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "pricing_plans_delete_super"
    ON public.pricing_plans FOR DELETE TO authenticated
    USING (private.is_super_admin());

CREATE POLICY "plan_features_select_public"
    ON public.plan_features FOR SELECT TO anon
    USING (EXISTS (SELECT 1 FROM public.pricing_plans p WHERE p.id = plan_features.plan_id AND p.is_active = TRUE));

CREATE POLICY "plan_features_select_auth"
    ON public.plan_features FOR SELECT TO authenticated
    USING (
        EXISTS (SELECT 1 FROM public.pricing_plans p WHERE p.id = plan_features.plan_id AND p.is_active = TRUE)
        OR private.is_super_admin()
    );

CREATE POLICY "plan_features_insert_super"
    ON public.plan_features FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "plan_features_update_super"
    ON public.plan_features FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "plan_features_delete_super"
    ON public.plan_features FOR DELETE TO authenticated
    USING (private.is_super_admin());

CREATE POLICY "plan_enquiries_insert_anon"
    ON public.plan_enquiries FOR INSERT TO anon
    WITH CHECK (customer_name IS NOT NULL AND customer_email IS NOT NULL AND customer_phone IS NOT NULL);

CREATE POLICY "plan_enquiries_insert_auth"
    ON public.plan_enquiries FOR INSERT TO authenticated
    WITH CHECK (customer_name IS NOT NULL AND customer_email IS NOT NULL AND customer_phone IS NOT NULL);

CREATE POLICY "plan_enquiries_select_super"
    ON public.plan_enquiries FOR SELECT TO authenticated
    USING (private.is_super_admin());

CREATE POLICY "plan_enquiries_update_super"
    ON public.plan_enquiries FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "plan_enquiries_delete_super"
    ON public.plan_enquiries FOR DELETE TO authenticated
    USING (private.is_super_admin());

-- 4p. BRAND APPLICATIONS & SUPPORT INBOX
CREATE POLICY "brand_applications_insert_anon"
    ON public.brand_applications FOR INSERT TO anon
    WITH CHECK (brand_name IS NOT NULL AND requested_username IS NOT NULL AND email IS NOT NULL);

CREATE POLICY "brand_applications_insert_auth"
    ON public.brand_applications FOR INSERT TO authenticated
    WITH CHECK (brand_name IS NOT NULL AND requested_username IS NOT NULL AND email IS NOT NULL);

CREATE POLICY "brand_applications_select_super"
    ON public.brand_applications FOR SELECT TO authenticated
    USING (private.is_super_admin());

CREATE POLICY "brand_applications_update_super"
    ON public.brand_applications FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "support_inbox_insert_anon"
    ON public.support_inbox FOR INSERT TO anon
    WITH CHECK (sender_email IS NOT NULL AND subject IS NOT NULL AND message IS NOT NULL);

CREATE POLICY "support_inbox_insert_auth"
    ON public.support_inbox FOR INSERT TO authenticated
    WITH CHECK (sender_email IS NOT NULL AND subject IS NOT NULL AND message IS NOT NULL);

CREATE POLICY "support_inbox_select"
    ON public.support_inbox FOR SELECT TO authenticated
    USING ((business_id IS NOT NULL AND private.is_business_member(business_id)) OR private.is_super_admin());

CREATE POLICY "support_inbox_update_super"
    ON public.support_inbox FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "support_inbox_delete_super"
    ON public.support_inbox FOR DELETE TO authenticated
    USING (private.is_super_admin());

-- 4q. DEV CORE INTERNAL TABLES (Strictly Super Admin)
CREATE POLICY "dev_core_users_select"
    ON public.dev_core_users FOR SELECT TO authenticated
    USING (private.is_super_admin() OR user_id = (SELECT auth.uid()));

CREATE POLICY "dev_core_users_insert"
    ON public.dev_core_users FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "dev_core_users_update"
    ON public.dev_core_users FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "dev_core_users_delete"
    ON public.dev_core_users FOR DELETE TO authenticated
    USING (private.is_super_admin() AND is_permanent = FALSE);

CREATE POLICY "dev_core_roles_select"
    ON public.dev_core_roles FOR SELECT TO authenticated
    USING (private.is_super_admin());

CREATE POLICY "dev_core_roles_insert"
    ON public.dev_core_roles FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "dev_core_roles_update"
    ON public.dev_core_roles FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "dev_core_roles_delete"
    ON public.dev_core_roles FOR DELETE TO authenticated
    USING (private.is_super_admin() AND is_system = FALSE);

CREATE POLICY "dev_core_audit_logs_select"
    ON public.dev_core_audit_logs FOR SELECT TO authenticated
    USING (private.is_super_admin());

CREATE POLICY "dev_core_audit_logs_insert"
    ON public.dev_core_audit_logs FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "system_settings_select"
    ON public.system_settings FOR SELECT TO authenticated
    USING (TRUE);

CREATE POLICY "system_settings_insert"
    ON public.system_settings FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "system_settings_update"
    ON public.system_settings FOR UPDATE TO authenticated
    USING (private.is_super_admin())
    WITH CHECK (private.is_super_admin());

CREATE POLICY "store_storage_quotas_select"
    ON public.store_storage_quotas FOR SELECT TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin());

CREATE POLICY "store_storage_quotas_insert"
    ON public.store_storage_quotas FOR INSERT TO authenticated
    WITH CHECK (private.is_super_admin());

CREATE POLICY "store_storage_quotas_update"
    ON public.store_storage_quotas FOR UPDATE TO authenticated
    USING (private.is_business_admin(business_id) OR private.is_super_admin())
    WITH CHECK (private.is_business_admin(business_id) OR private.is_super_admin());

-- 5. SUPABASE STORAGE BUCKETS & POLICIES
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
    ('store-assets', 'store-assets', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
    ('product-images', 'product-images', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('staff-avatars', 'staff-avatars', FALSE, 3145728, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('business-documents', 'business-documents', FALSE, 15728640, ARRAY['application/pdf', 'application/json', 'image/png', 'image/jpeg'])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Drop any existing storage policies for our buckets
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN (
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname LIKE 'oursell_%'
    )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects;', pol.policyname);
    END LOOP;
END $$;

-- Public read for store-assets & product-images; member-scoped read for staff-avatars & business-documents
CREATE POLICY "oursell_storage_public_read"
    ON storage.objects FOR SELECT TO public
    USING (bucket_id IN ('store-assets', 'product-images'));

CREATE POLICY "oursell_storage_private_read"
    ON storage.objects FOR SELECT TO authenticated
    USING (
        bucket_id IN ('staff-avatars', 'business-documents')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

-- Upsert requires INSERT + SELECT + UPDATE
CREATE POLICY "oursell_storage_auth_insert"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id IN ('store-assets', 'product-images', 'staff-avatars', 'business-documents')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

CREATE POLICY "oursell_storage_auth_update"
    ON storage.objects FOR UPDATE TO authenticated
    USING (
        bucket_id IN ('store-assets', 'product-images', 'staff-avatars', 'business-documents')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    )
    WITH CHECK (
        bucket_id IN ('store-assets', 'product-images', 'staff-avatars', 'business-documents')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_member(((storage.foldername(name))[1])::UUID)
            )
        )
    );

CREATE POLICY "oursell_storage_auth_delete"
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id IN ('store-assets', 'product-images', 'staff-avatars', 'business-documents')
        AND (
            private.is_super_admin()
            OR (
                (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
                AND private.is_business_admin(((storage.foldername(name))[1])::UUID)
            )
        )
    );
