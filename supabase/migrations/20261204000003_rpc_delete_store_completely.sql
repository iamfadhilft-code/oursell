-- SECURITY DEFINER RPC to completely delete a store, its terminals, outlets, staff, products, and orders
CREATE OR REPLACE FUNCTION public.rpc_delete_store_completely(
    p_store_identifier text,
    p_actor text DEFAULT 'Dev Core Super Admin'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_biz RECORD;
    v_clean_id TEXT := TRIM(COALESCE(p_store_identifier, ''));
BEGIN
    IF v_clean_id = '' OR LOWER(v_clean_id) = 'devcore' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid or protected store identifier.');
    END IF;

    IF v_clean_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT * INTO v_biz FROM public.businesses WHERE id = v_clean_id::uuid LIMIT 1;
    END IF;

    IF v_biz.id IS NULL THEN
        SELECT * INTO v_biz FROM public.businesses WHERE LOWER(slug) = LOWER(v_clean_id) LIMIT 1;
    END IF;

    IF v_biz.id IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'alreadyDeleted', TRUE, 'message', 'Store already removed from database.');
    END IF;

    DELETE FROM public.order_alarms WHERE business_id = v_biz.id;
    DELETE FROM public.order_payments WHERE business_id = v_biz.id;
    DELETE FROM public.order_status_history WHERE business_id = v_biz.id;
    DELETE FROM public.order_push_subscriptions WHERE business_id = v_biz.id;
    DELETE FROM public.customer_order_items WHERE order_id IN (SELECT id FROM public.customer_orders WHERE business_id = v_biz.id);
    DELETE FROM public.customer_orders WHERE business_id = v_biz.id;
    DELETE FROM public.inventory_movements WHERE business_id = v_biz.id;
    DELETE FROM public.stock_movements WHERE business_id = v_biz.id;
    DELETE FROM public.refund_items WHERE refund_id IN (SELECT id FROM public.refunds WHERE business_id = v_biz.id);
    DELETE FROM public.refunds WHERE business_id = v_biz.id;
    DELETE FROM public.invoice_items WHERE business_id = v_biz.id;
    DELETE FROM public.payments WHERE business_id = v_biz.id;
    DELETE FROM public.invoices WHERE business_id = v_biz.id;
    DELETE FROM public.customer_credit_ledger WHERE business_id = v_biz.id;
    DELETE FROM public.customers WHERE business_id = v_biz.id;
    DELETE FROM public.barcode_print_logs WHERE business_id = v_biz.id;
    DELETE FROM public.barcode_records WHERE business_id = v_biz.id;
    DELETE FROM public.product_variants WHERE business_id = v_biz.id;
    DELETE FROM public.products WHERE business_id = v_biz.id;
    DELETE FROM public.categories WHERE business_id = v_biz.id;
    DELETE FROM public.purchase_orders WHERE business_id = v_biz.id;
    DELETE FROM public.suppliers WHERE business_id = v_biz.id;
    DELETE FROM public.store_expenses WHERE business_id = v_biz.id;
    DELETE FROM public.held_carts WHERE business_id = v_biz.id;
    DELETE FROM public.shifts WHERE business_id = v_biz.id;
    DELETE FROM public.promotions WHERE business_id = v_biz.id;
    DELETE FROM public.store_tables WHERE business_id = v_biz.id;
    DELETE FROM public.store_customization_drafts WHERE business_id = v_biz.id;
    DELETE FROM public.store_customizations WHERE business_id = v_biz.id;
    DELETE FROM public.store_settings WHERE business_id = v_biz.id;
    DELETE FROM public.enterprise_settings WHERE business_id = v_biz.id;
    DELETE FROM public.subscription_events WHERE business_id = v_biz.id;
    DELETE FROM public.subscriptions WHERE business_id = v_biz.id;
    DELETE FROM public.store_storage_quotas WHERE business_id = v_biz.id;
    DELETE FROM public.storage_files WHERE business_id = v_biz.id;
    DELETE FROM public.shop_storage_usage WHERE business_id = v_biz.id;
    DELETE FROM public.media_assets WHERE business_id = v_biz.id;
    DELETE FROM public.notifications WHERE business_id = v_biz.id;
    DELETE FROM public.notification_preferences WHERE business_id = v_biz.id;
    DELETE FROM public.call_participants WHERE call_id IN (SELECT id FROM public.calls WHERE business_id = v_biz.id);
    DELETE FROM public.calls WHERE business_id = v_biz.id;
    DELETE FROM public.message_attachments WHERE message_id IN (SELECT id FROM public.messages WHERE business_id = v_biz.id);
    DELETE FROM public.message_reads WHERE message_id IN (SELECT id FROM public.messages WHERE business_id = v_biz.id);
    DELETE FROM public.messages WHERE business_id = v_biz.id;
    DELETE FROM public.conversation_members WHERE conversation_id IN (SELECT id FROM public.conversations WHERE business_id = v_biz.id);
    DELETE FROM public.conversations WHERE business_id = v_biz.id;
    DELETE FROM public.ollie_messages WHERE conversation_id IN (SELECT id FROM public.ollie_conversations WHERE business_id = v_biz.id);
    DELETE FROM public.ollie_conversations WHERE business_id = v_biz.id;
    DELETE FROM public.retention_logs WHERE business_id = v_biz.id;
    DELETE FROM public.retention_policies WHERE business_id = v_biz.id;
    DELETE FROM public.user_presence WHERE business_id = v_biz.id;
    DELETE FROM public.pos_terminals WHERE business_id = v_biz.id;
    DELETE FROM public.outlets WHERE business_id = v_biz.id;
    DELETE FROM public.staff_sessions WHERE business_id = v_biz.id;
    DELETE FROM public.store_memberships WHERE business_id = v_biz.id;
    DELETE FROM public.staff_records WHERE business_id = v_biz.id;
    DELETE FROM public.support_inbox WHERE business_id = v_biz.id;
    DELETE FROM public.brand_applications
    WHERE assigned_business_id = v_biz.id
       OR LOWER(COALESCE(email, '')) = LOWER(COALESCE(v_biz.contact_email, ''));
    DELETE FROM public.businesses WHERE id = v_biz.id;

    INSERT INTO public.dev_core_audit_logs (
        actor,
        actor_role,
        action,
        target_entity,
        target_id,
        details,
        severity
    )
    VALUES (
        COALESCE(NULLIF(TRIM(p_actor), ''), 'Dev Core Super Admin'),
        'SUPER_ADMIN',
        'STORE_DELETED',
        'BUSINESS',
        v_biz.id::text,
        jsonb_build_object('slug', v_biz.slug, 'name', v_biz.name),
        'WARNING'
    );

    RETURN jsonb_build_object(
        'success', TRUE,
        'deletedBusinessId', v_biz.id,
        'deletedSlug', v_biz.slug,
        'deletedName', v_biz.name
    );
END;
$function$;
