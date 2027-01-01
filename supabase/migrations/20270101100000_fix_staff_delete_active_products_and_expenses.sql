-- Fix staff deletion (add DELETE branch, enforce staff limits on CREATE/reactivate, protect last active admin),
-- filter rpc_pos_barcode_product LIST/LOOKUP to active products only so deleted products never reappear,
-- and add expenses/update support to rpc_store_data_mutate.

CREATE OR REPLACE FUNCTION public.rpc_pos_manage_staff(
    p_session_token text,
    p_action text,
    p_staff_id uuid DEFAULT NULL::uuid,
    p_payload jsonb DEFAULT NULL::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_sess RECORD;
    v_staff RECORD;
    v_existing RECORD;
    v_rows JSONB;
    v_act TEXT := UPPER(TRIM(COALESCE(p_action, 'LIST')));
    v_plan JSONB;
    v_staff_limit INT := 1;
    v_active_count INT := 0;
    v_admin_count INT := 0;
    v_emp_id TEXT;
    v_target_active BOOLEAN;
    v_target_role TEXT;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    IF v_sess.staff_role NOT IN ('STORE_ADMIN', 'SUPER_ADMIN')
       AND NOT public._has_staff_perm(v_sess.staff_role, v_sess.permissions, 'staff_manage') THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store Administrator or "staff_manage" permission required.');
    END IF;

    IF v_act = 'CREATE' AND p_payload IS NOT NULL THEN
        v_target_active := COALESCE((p_payload->>'isActive')::BOOLEAN, TRUE);
        IF v_target_active THEN
            v_plan := public.rpc_get_store_plan_and_usage(v_sess.business_id::TEXT);
            v_staff_limit := GREATEST(1, COALESCE((v_plan->'plan'->'limits'->>'staff')::INT, 1));
            SELECT COUNT(*)::INT INTO v_active_count
            FROM public.staff_records
            WHERE business_id = v_sess.business_id AND is_active = TRUE;

            IF v_active_count >= v_staff_limit THEN
                RETURN jsonb_build_object(
                    'success', FALSE,
                    'code', 'STAFF_LIMIT_EXCEEDED',
                    'error', format('Staff limit reached (%s/%s) for your current plan. Remove or disable a staff member or upgrade your plan.', v_active_count, v_staff_limit)
                );
            END IF;
        END IF;

        IF NULLIF(TRIM(COALESCE(p_payload->>'name', '')), '') IS NULL THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Staff name is required.');
        END IF;

        v_emp_id := UPPER(COALESCE(NULLIF(TRIM(COALESCE(p_payload->>'employeeId', '')), ''), 'EMP-' || RIGHT((EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT::TEXT, 4)));
        IF EXISTS (
            SELECT 1 FROM public.staff_records
            WHERE business_id = v_sess.business_id AND UPPER(employee_id) = v_emp_id
        ) THEN
            v_emp_id := 'EMP-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));
        END IF;

        INSERT INTO public.staff_records (
            business_id, employee_id, name, email, role, permissions, can_give_discount, pin_hash, is_active
        ) VALUES (
            v_sess.business_id,
            v_emp_id,
            TRIM(p_payload->>'name'),
            NULLIF(TRIM(COALESCE(p_payload->>'email', '')), ''),
            CASE WHEN UPPER(COALESCE(p_payload->>'role', '')) = 'STORE_ADMIN' THEN 'STORE_ADMIN' ELSE 'STORE_STAFF' END,
            COALESCE(p_payload->'permissions', '["pos_billing"]'::JSONB),
            COALESCE((p_payload->>'canGiveDiscount')::BOOLEAN, FALSE),
            COALESCE(NULLIF(TRIM(COALESCE(p_payload->>'pin', '')), ''), '1234'),
            v_target_active
        )
        RETURNING * INTO v_staff;

        RETURN jsonb_build_object(
            'success', TRUE,
            'staff', jsonb_build_object(
                'id', v_staff.id,
                'employeeId', v_staff.employee_id,
                'name', v_staff.name,
                'email', v_staff.email,
                'role', v_staff.role,
                'permissions', v_staff.permissions,
                'canGiveDiscount', v_staff.can_give_discount,
                'isActive', v_staff.is_active,
                'lastLoginAt', v_staff.last_login_at,
                'createdAt', v_staff.created_at
            )
        );

    ELSIF v_act = 'UPDATE' AND p_staff_id IS NOT NULL AND p_payload IS NOT NULL THEN
        SELECT * INTO v_existing
        FROM public.staff_records
        WHERE id = p_staff_id AND business_id = v_sess.business_id;

        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Staff member not found.');
        END IF;

        v_target_active := COALESCE((p_payload->>'isActive')::BOOLEAN, v_existing.is_active);
        v_target_role := CASE
            WHEN p_payload ? 'role' AND NULLIF(TRIM(COALESCE(p_payload->>'role', '')), '') IS NOT NULL
                THEN CASE WHEN UPPER(p_payload->>'role') = 'STORE_ADMIN' THEN 'STORE_ADMIN' ELSE 'STORE_STAFF' END
            ELSE v_existing.role
        END;

        IF v_target_active = TRUE AND v_existing.is_active = FALSE THEN
            v_plan := public.rpc_get_store_plan_and_usage(v_sess.business_id::TEXT);
            v_staff_limit := GREATEST(1, COALESCE((v_plan->'plan'->'limits'->>'staff')::INT, 1));
            SELECT COUNT(*)::INT INTO v_active_count
            FROM public.staff_records
            WHERE business_id = v_sess.business_id AND is_active = TRUE AND id <> p_staff_id;

            IF v_active_count >= v_staff_limit THEN
                RETURN jsonb_build_object(
                    'success', FALSE,
                    'code', 'STAFF_LIMIT_EXCEEDED',
                    'error', format('Cannot activate staff member. Staff limit reached (%s/%s).', v_active_count, v_staff_limit)
                );
            END IF;
        END IF;

        IF v_existing.role = 'STORE_ADMIN' AND v_existing.is_active = TRUE AND (v_target_active = FALSE OR v_target_role <> 'STORE_ADMIN') THEN
            SELECT COUNT(*)::INT INTO v_admin_count
            FROM public.staff_records
            WHERE business_id = v_sess.business_id AND role = 'STORE_ADMIN' AND is_active = TRUE AND id <> p_staff_id;

            IF v_admin_count = 0 THEN
                RETURN jsonb_build_object('success', FALSE, 'error', 'Cannot disable or demote the last active Store Administrator.');
            END IF;
        END IF;

        UPDATE public.staff_records
        SET
            name = COALESCE(NULLIF(TRIM(p_payload->>'name'), ''), name),
            email = CASE
                WHEN p_payload ? 'email' THEN NULLIF(TRIM(COALESCE(p_payload->>'email', '')), '')
                ELSE email
            END,
            role = v_target_role,
            permissions = COALESCE(p_payload->'permissions', permissions),
            can_give_discount = COALESCE((p_payload->>'canGiveDiscount')::BOOLEAN, can_give_discount),
            is_active = v_target_active,
            pin_hash = COALESCE(NULLIF(TRIM(COALESCE(p_payload->>'pin', '')), ''), pin_hash),
            updated_at = NOW()
        WHERE id = p_staff_id AND business_id = v_sess.business_id
        RETURNING * INTO v_staff;

        RETURN jsonb_build_object(
            'success', TRUE,
            'staff', jsonb_build_object(
                'id', v_staff.id,
                'employeeId', v_staff.employee_id,
                'name', v_staff.name,
                'email', v_staff.email,
                'role', v_staff.role,
                'permissions', v_staff.permissions,
                'canGiveDiscount', v_staff.can_give_discount,
                'isActive', v_staff.is_active,
                'lastLoginAt', v_staff.last_login_at,
                'createdAt', v_staff.created_at
            )
        );

    ELSIF v_act = 'DELETE' THEN
        IF p_staff_id IS NULL THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Staff ID is required.');
        END IF;

        IF p_staff_id = v_sess.staff_id THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'You cannot delete the currently signed-in account.');
        END IF;

        SELECT * INTO v_existing
        FROM public.staff_records
        WHERE id = p_staff_id AND business_id = v_sess.business_id;

        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', FALSE, 'error', 'Staff member not found.');
        END IF;

        IF v_existing.role = 'STORE_ADMIN' AND v_existing.is_active = TRUE THEN
            SELECT COUNT(*)::INT INTO v_admin_count
            FROM public.staff_records
            WHERE business_id = v_sess.business_id AND role = 'STORE_ADMIN' AND is_active = TRUE AND id <> p_staff_id;

            IF v_admin_count = 0 THEN
                RETURN jsonb_build_object('success', FALSE, 'error', 'Cannot delete the last active Store Administrator.');
            END IF;
        END IF;

        DELETE FROM public.staff_records
        WHERE id = p_staff_id AND business_id = v_sess.business_id;

        RETURN jsonb_build_object('success', TRUE, 'deletedId', p_staff_id);
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', s.id,
        'employeeId', s.employee_id,
        'name', s.name,
        'email', s.email,
        'role', s.role,
        'permissions', s.permissions,
        'canGiveDiscount', s.can_give_discount,
        'isActive', s.is_active,
        'lastLoginAt', s.last_login_at,
        'createdAt', s.created_at
    ) ORDER BY s.created_at ASC), '[]'::JSONB)
    INTO v_rows
    FROM public.staff_records s
    WHERE s.business_id = v_sess.business_id;

    RETURN jsonb_build_object('success', TRUE, 'staffList', v_rows);
END;
$function$;
