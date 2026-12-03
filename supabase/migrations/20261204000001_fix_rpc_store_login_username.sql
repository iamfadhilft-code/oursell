-- Allow store admins to log in with their registered username (brand_applications.requested_username),
-- store slug, or email local-part in addition to email, employee_id, and name.
CREATE OR REPLACE FUNCTION public.rpc_store_login(
    p_store_slug text,
    p_identifier text,
    p_secret text,
    p_role_intent text DEFAULT 'STAFF'::text,
    p_remember_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_biz RECORD;
    v_staff RECORD;
    v_clean_slug TEXT := LOWER(TRIM(COALESCE(p_store_slug, '')));
    v_clean_id TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
    v_clean_secret TEXT := TRIM(COALESCE(p_secret, ''));
    v_valid_secret BOOLEAN := FALSE;
    v_raw_token TEXT;
    v_token_hash TEXT;
    v_expires TIMESTAMPTZ;
BEGIN
    IF v_clean_slug = '' OR v_clean_id = '' OR v_clean_secret = '' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store slug, identifier, and password/PIN are required.');
    END IF;

    SELECT * INTO v_biz
    FROM public.businesses
    WHERE LOWER(slug) = v_clean_slug
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Store not found.');
    END IF;

    IF v_biz.is_active = FALSE OR v_biz.registration_status <> 'ACTIVE' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'This store is inactive or suspended.');
    END IF;

    SELECT * INTO v_staff
    FROM public.staff_records
    WHERE business_id = v_biz.id
      AND (
          LOWER(COALESCE(email, '')) = v_clean_id
          OR UPPER(employee_id) = UPPER(v_clean_id)
          OR LOWER(name) = v_clean_id
          OR LOWER(split_part(COALESCE(email, ''), '@', 1)) = v_clean_id
          OR (
              role = 'STORE_ADMIN'
              AND (
                  v_clean_id = v_clean_slug
                  OR EXISTS (
                      SELECT 1
                      FROM public.brand_applications ba
                      WHERE ba.status = 'APPROVED'
                        AND LOWER(TRIM(COALESCE(ba.requested_username, ''))) = v_clean_id
                        AND (
                            ba.assigned_business_id = v_biz.id
                            OR LOWER(COALESCE(ba.email, '')) = LOWER(COALESCE(v_biz.contact_email, ''))
                            OR LOWER(COALESCE(ba.brand_name, '')) = LOWER(COALESCE(v_biz.name, ''))
                        )
                  )
              )
          )
      )
    ORDER BY created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Invalid Employee ID or Email for this store.');
    END IF;

    IF v_staff.is_active = FALSE THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'This employee account is deactivated.');
    END IF;

    IF v_staff.pin_hash IS NOT NULL THEN
        IF v_staff.pin_hash = v_clean_secret THEN
            v_valid_secret := TRUE;
        ELSIF v_staff.pin_hash LIKE '$2%' AND crypt(v_clean_secret, v_staff.pin_hash) = v_staff.pin_hash THEN
            v_valid_secret := TRUE;
        END IF;
    END IF;

    IF NOT v_valid_secret AND v_staff.password_hash IS NOT NULL THEN
        IF v_staff.password_hash = v_clean_secret THEN
            v_valid_secret := TRUE;
        ELSIF v_staff.password_hash LIKE '$2%' AND crypt(v_clean_secret, v_staff.password_hash) = v_staff.password_hash THEN
            v_valid_secret := TRUE;
        END IF;
    END IF;

    IF NOT v_valid_secret THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Incorrect Password or Access PIN.');
    END IF;

    IF UPPER(COALESCE(p_role_intent, 'STAFF')) = 'ADMIN' AND v_staff.role <> 'STORE_ADMIN' THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Access denied: This account does not possess Store Administrator privileges.');
    END IF;

    v_raw_token := encode(gen_random_bytes(32), 'hex');
    v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');
    v_expires := NOW() + (GREATEST(1, LEAST(90, COALESCE(p_remember_days, 30))) || ' days')::INTERVAL;

    INSERT INTO public.staff_sessions (business_id, staff_id, token_hash, role, expires_at)
    VALUES (v_biz.id, v_staff.id, v_token_hash, v_staff.role, v_expires);

    UPDATE public.staff_records SET last_login_at = NOW() WHERE id = v_staff.id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'session_token', v_raw_token,
        'expires_at', EXTRACT(EPOCH FROM v_expires) * 1000,
        'staff', jsonb_build_object(
            'id', v_staff.id,
            'employee_id', v_staff.employee_id,
            'name', v_staff.name,
            'email', COALESCE(v_staff.email, v_staff.employee_id),
            'role', v_staff.role,
            'permissions', v_staff.permissions,
            'can_give_discount', v_staff.can_give_discount
        ),
        'business', jsonb_build_object(
            'id', v_biz.id,
            'slug', v_biz.slug,
            'name', v_biz.name,
            'business_category', v_biz.business_category,
            'store_type', COALESCE(v_biz.store_type, 'RETAIL'),
            'currency', COALESCE(v_biz.currency, '₹')
        )
    );
END;
$function$;
