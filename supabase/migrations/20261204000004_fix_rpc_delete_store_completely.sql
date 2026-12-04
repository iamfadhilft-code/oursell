-- Fix PL/pgSQL unassigned RECORD error when deleting by store slug (e.g. 'brd-9842')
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
    v_biz public.businesses%ROWTYPE;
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

    DELETE FROM public.retention_logs WHERE business_id = v_biz.id;
    DELETE FROM public.support_inbox WHERE business_id = v_biz.id;
    DELETE FROM public.brand_applications
    WHERE assigned_business_id = v_biz.id
       OR (COALESCE(TRIM(v_biz.contact_email), '') <> '' AND LOWER(COALESCE(email, '')) = LOWER(TRIM(v_biz.contact_email)));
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
