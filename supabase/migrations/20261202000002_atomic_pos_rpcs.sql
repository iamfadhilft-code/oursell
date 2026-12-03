-- ==============================================================================
-- OURSELL RETAIL OS: MIGRATION 07 - ATOMIC TRANSACTIONAL POS RPCS & HELPERS
-- Ensures transaction-safe inventory, billing, refunds, PO receipts, and Khata.
-- ==============================================================================

-- 1. SAFE PUBLIC STORE DISCOVERY (Returns non-sensitive store identifiers only)
CREATE OR REPLACE FUNCTION public.discover_active_stores(p_query TEXT)
RETURNS TABLE (
    id UUID,
    slug VARCHAR,
    name VARCHAR,
    logo_url TEXT,
    business_category VARCHAR,
    is_active BOOLEAN,
    registration_status VARCHAR
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT b.id, b.slug, b.name, b.logo_url, b.business_category, b.is_active, b.registration_status
    FROM public.businesses b
    WHERE b.is_active = TRUE
      AND b.registration_status = 'ACTIVE'
      AND (
          LOWER(b.slug) = LOWER(TRIM(p_query))
          OR LOWER(b.slug) LIKE '%' || LOWER(TRIM(p_query)) || '%'
          OR LOWER(b.name) LIKE '%' || LOWER(TRIM(p_query)) || '%'
      )
    ORDER BY
        CASE WHEN LOWER(b.slug) = LOWER(TRIM(p_query)) THEN 0 ELSE 1 END,
        b.created_at ASC
    LIMIT 10;
$$;

-- 2. PRIVATE CREDENTIAL VERIFICATION HELPERS (Callable by service_role / postgres only)
CREATE OR REPLACE FUNCTION private.verify_staff_credentials(
    p_business_id UUID,
    p_identifier TEXT,
    p_secret TEXT
)
RETURNS TABLE (
    staff_id UUID,
    business_id UUID,
    user_id UUID,
    outlet_id UUID,
    employee_id VARCHAR,
    name VARCHAR,
    email VARCHAR,
    role VARCHAR,
    permissions JSONB,
    can_give_discount BOOLEAN,
    is_active BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, private
AS $$
DECLARE
    v_clean_id TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
    v_secret TEXT := TRIM(COALESCE(p_secret, ''));
BEGIN
    RETURN QUERY
    SELECT
        sr.id,
        sr.business_id,
        sr.user_id,
        sr.outlet_id,
        sr.employee_id,
        sr.name,
        sr.email,
        sr.role,
        sr.permissions,
        sr.can_give_discount,
        sr.is_active
    FROM public.staff_records sr
    WHERE sr.business_id = p_business_id
      AND (
          LOWER(COALESCE(sr.email, '')) = v_clean_id
          OR LOWER(sr.employee_id) = v_clean_id
          OR LOWER(sr.name) = v_clean_id
      )
      AND (
          (sr.pin_hash IS NOT NULL AND sr.pin_hash LIKE '$2%' AND sr.pin_hash = extensions.crypt(v_secret, sr.pin_hash))
          OR (sr.password_hash IS NOT NULL AND sr.password_hash LIKE '$2%' AND sr.password_hash = extensions.crypt(v_secret, sr.password_hash))
          OR (sr.pin_hash IS NOT NULL AND sr.pin_hash NOT LIKE '$2%' AND sr.pin_hash = v_secret)
          OR (sr.password_hash IS NOT NULL AND sr.password_hash NOT LIKE '$2%' AND sr.password_hash = v_secret)
      )
    LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION private.hash_secret(p_secret TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = extensions, private
AS $$
    SELECT extensions.crypt(p_secret, extensions.gen_salt('bf'));
$$;

-- 3. ATOMIC POS CHECKOUT (Idempotent, RLS-enforced via SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.process_pos_checkout(
    p_business_id UUID,
    p_invoice_number TEXT,
    p_idempotency_key TEXT,
    p_cashier_id TEXT,
    p_cashier_name TEXT,
    p_customer_id UUID DEFAULT NULL,
    p_customer_name TEXT DEFAULT NULL,
    p_customer_phone TEXT DEFAULT NULL,
    p_outlet_id UUID DEFAULT NULL,
    p_terminal_id UUID DEFAULT NULL,
    p_shift_id UUID DEFAULT NULL,
    p_subtotal NUMERIC DEFAULT 0,
    p_discount_amount NUMERIC DEFAULT 0,
    p_tax_amount NUMERIC DEFAULT 0,
    p_donation_amount NUMERIC DEFAULT 0,
    p_grand_total NUMERIC DEFAULT 0,
    p_payment_method TEXT DEFAULT 'CASH',
    p_cash_tendered NUMERIC DEFAULT NULL,
    p_change_due NUMERIC DEFAULT NULL,
    p_card_ref_code TEXT DEFAULT NULL,
    p_upi_ref TEXT DEFAULT NULL,
    p_split_details JSONB DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_items JSONB DEFAULT '[]'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_existing_invoice RECORD;
    v_invoice_id UUID;
    v_item JSONB;
    v_prod RECORD;
    v_qty INTEGER;
    v_stock_before INTEGER;
    v_stock_after INTEGER;
    v_cust RECORD;
    v_new_balance NUMERIC;
    v_earned_points INTEGER;
BEGIN
    -- 1. Idempotency check (prevents duplicate invoices on retries or offline sync)
    IF p_idempotency_key IS NOT NULL AND p_idempotency_key <> '' THEN
        SELECT id, invoice_number, created_at INTO v_existing_invoice
        FROM public.invoices
        WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key
        LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'success', TRUE,
                'deduplicated', TRUE,
                'invoice_id', v_existing_invoice.id,
                'invoice_number', v_existing_invoice.invoice_number,
                'created_at', v_existing_invoice.created_at
            );
        END IF;
    END IF;

    -- Also guard duplicate invoice_number
    SELECT id, invoice_number, created_at INTO v_existing_invoice
    FROM public.invoices
    WHERE business_id = p_business_id AND invoice_number = p_invoice_number
    LIMIT 1;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', TRUE,
            'deduplicated', TRUE,
            'invoice_id', v_existing_invoice.id,
            'invoice_number', v_existing_invoice.invoice_number,
            'created_at', v_existing_invoice.created_at
        );
    END IF;

    -- 2. Validate Khata credit limit if payment_method = 'KHATA'
    IF p_payment_method = 'KHATA' THEN
        IF p_customer_id IS NULL THEN
            RAISE EXCEPTION 'Customer is required for Khata / Store Credit payment.';
        END IF;

        SELECT * INTO v_cust
        FROM public.customers
        WHERE id = p_customer_id AND business_id = p_business_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Customer record not found.';
        END IF;

        v_new_balance := COALESCE(v_cust.current_balance, 0) + p_grand_total;
        IF v_new_balance > COALESCE(v_cust.credit_limit, 5000) THEN
            RAISE EXCEPTION 'Credit limit exceeded. Limit: %, Projected Balance: %', v_cust.credit_limit, v_new_balance;
        END IF;
    END IF;

    -- 3. Insert Invoice
    INSERT INTO public.invoices (
        business_id, outlet_id, terminal_id, shift_id,
        invoice_number, idempotency_key,
        cashier_id, cashier_name,
        customer_id, customer_name, customer_phone,
        subtotal, discount_amount, tax_amount, donation_amount, grand_total,
        payment_method, payment_status, order_status,
        cash_tendered, change_due, card_ref_code, upi_ref, split_details, notes
    ) VALUES (
        p_business_id, p_outlet_id, p_terminal_id, p_shift_id,
        p_invoice_number, NULLIF(p_idempotency_key, ''),
        p_cashier_id, p_cashier_name,
        p_customer_id, p_customer_name, p_customer_phone,
        p_subtotal, p_discount_amount, p_tax_amount, p_donation_amount, p_grand_total,
        p_payment_method, 'PAID', 'COMPLETED',
        p_cash_tendered, p_change_due, p_card_ref_code, p_upi_ref, p_split_details, p_notes
    )
    RETURNING id INTO v_invoice_id;

    -- 4. Insert Invoice Items + Decrement Stock + Log Stock Movements
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := GREATEST(1, COALESCE((v_item->>'quantity')::INTEGER, 1));

        INSERT INTO public.invoice_items (
            business_id, invoice_id, product_id, product_title,
            quantity, unit_price, discount, tax_rate, line_total, barcode, notes
        ) VALUES (
            p_business_id,
            v_invoice_id,
            NULLIF(v_item->>'product_id', '')::UUID,
            COALESCE(v_item->>'title', 'Item'),
            v_qty,
            COALESCE((v_item->>'unit_price')::NUMERIC, 0),
            COALESCE((v_item->>'discount')::NUMERIC, 0),
            COALESCE((v_item->>'tax_rate')::NUMERIC, 5),
            COALESCE((v_item->>'line_total')::NUMERIC, 0),
            v_item->>'barcode',
            v_item->>'notes'
        );

        IF NULLIF(v_item->>'product_id', '') IS NOT NULL THEN
            SELECT id, title, stock, low_stock_threshold INTO v_prod
            FROM public.products
            WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id
            FOR UPDATE;

            IF FOUND THEN
                v_stock_before := COALESCE(v_prod.stock, 0);
                v_stock_after := GREATEST(0, v_stock_before - v_qty);

                UPDATE public.products
                SET stock = v_stock_after, updated_at = NOW()
                WHERE id = v_prod.id;

                INSERT INTO public.stock_movements (
                    business_id, outlet_id, product_id, movement_type,
                    quantity_delta, stock_before, stock_after,
                    reference_id, reason, performed_by
                ) VALUES (
                    p_business_id, p_outlet_id, v_prod.id, 'SALE',
                    -v_qty, v_stock_before, v_stock_after,
                    p_invoice_number, 'POS Sale Checkout', p_cashier_name
                );

                IF v_stock_after <= COALESCE(v_prod.low_stock_threshold, 10) AND v_stock_before > COALESCE(v_prod.low_stock_threshold, 10) THEN
                    INSERT INTO public.notifications (
                        business_id, outlet_id, type, title, message, metadata
                    ) VALUES (
                        p_business_id,
                        p_outlet_id,
                        'LOW_STOCK',
                        'Low Stock Alert: ' || v_prod.title,
                        v_prod.title || ' dropped to ' || v_stock_after || ' units remaining.',
                        jsonb_build_object('product_id', v_prod.id, 'stock', v_stock_after)
                    );
                END IF;
            END IF;
        END IF;
    END LOOP;

    -- 5. Insert Payment Ledger Entry
    INSERT INTO public.payments (
        business_id, invoice_id, payment_method, amount, reference_id, status
    ) VALUES (
        p_business_id,
        v_invoice_id,
        p_payment_method,
        p_grand_total,
        COALESCE(p_card_ref_code, p_upi_ref),
        'SUCCESS'
    );

    -- 6. Update Customer Loyalty & Credit Ledger
    IF p_customer_id IS NOT NULL THEN
        v_earned_points := FLOOR(GREATEST(0, p_grand_total) / 100)::INTEGER;

        IF p_payment_method = 'KHATA' THEN
            UPDATE public.customers
            SET
                current_balance = COALESCE(current_balance, 0) + p_grand_total,
                loyalty_points = COALESCE(loyalty_points, 0) + v_earned_points,
                updated_at = NOW()
            WHERE id = p_customer_id AND business_id = p_business_id
            RETURNING current_balance INTO v_new_balance;

            INSERT INTO public.customer_credit_ledger (
                business_id, customer_id, type, amount, order_id, balance_after, payment_mode, notes
            ) VALUES (
                p_business_id, p_customer_id, 'CREDIT_GIVEN', p_grand_total, v_invoice_id,
                v_new_balance, 'KHATA', 'Credit purchase invoice ' || p_invoice_number
            );
        ELSE
            UPDATE public.customers
            SET
                loyalty_points = COALESCE(loyalty_points, 0) + v_earned_points,
                updated_at = NOW()
            WHERE id = p_customer_id AND business_id = p_business_id;
        END IF;
    END IF;

    -- 7. Update Active Shift Totals
    IF p_shift_id IS NOT NULL THEN
        UPDATE public.shifts
        SET
            total_sales = COALESCE(total_sales, 0) + p_grand_total,
            cash_sales = COALESCE(cash_sales, 0) + CASE
                WHEN p_payment_method = 'CASH' THEN p_grand_total
                WHEN p_payment_method = 'SPLIT' THEN COALESCE((p_split_details->>'cash')::NUMERIC, 0)
                ELSE 0
            END,
            card_sales = COALESCE(card_sales, 0) + CASE
                WHEN p_payment_method = 'CARD' THEN p_grand_total
                WHEN p_payment_method = 'SPLIT' THEN COALESCE((p_split_details->>'card')::NUMERIC, 0)
                ELSE 0
            END,
            upi_sales = COALESCE(upi_sales, 0) + CASE
                WHEN p_payment_method = 'UPI' THEN p_grand_total
                WHEN p_payment_method = 'SPLIT' THEN COALESCE((p_split_details->>'upi')::NUMERIC, 0)
                ELSE 0
            END,
            khata_sales = COALESCE(khata_sales, 0) + CASE
                WHEN p_payment_method = 'KHATA' THEN p_grand_total
                WHEN p_payment_method = 'SPLIT' THEN COALESCE((p_split_details->>'khata')::NUMERIC, 0)
                ELSE 0
            END,
            expected_cash = COALESCE(expected_cash, 0) + CASE
                WHEN p_payment_method = 'CASH' THEN p_grand_total
                WHEN p_payment_method = 'SPLIT' THEN COALESCE((p_split_details->>'cash')::NUMERIC, 0)
                ELSE 0
            END
        WHERE id = p_shift_id AND business_id = p_business_id AND status = 'OPEN';
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'deduplicated', FALSE,
        'invoice_id', v_invoice_id,
        'invoice_number', p_invoice_number
    );
END;
$$;

-- 4. ATOMIC ORDER REFUND & RESTOCK
CREATE OR REPLACE FUNCTION public.process_order_refund(
    p_business_id UUID,
    p_invoice_id UUID,
    p_refund_mode TEXT,
    p_processed_by TEXT,
    p_reason TEXT DEFAULT 'Customer return',
    p_items JSONB DEFAULT '[]'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_inv RECORD;
    v_refund_id UUID;
    v_refund_num TEXT;
    v_total_refund NUMERIC := 0;
    v_item JSONB;
    v_qty INTEGER;
    v_unit_price NUMERIC;
    v_line_refund NUMERIC;
    v_prod RECORD;
    v_new_balance NUMERIC;
BEGIN
    SELECT * INTO v_inv
    FROM public.invoices
    WHERE id = p_invoice_id AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice not found.';
    END IF;

    IF v_inv.order_status = 'REFUNDED' THEN
        RAISE EXCEPTION 'Invoice % has already been refunded.', v_inv.invoice_number;
    END IF;

    v_refund_num := 'REF-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || SUBSTRING(gen_random_uuid()::TEXT FROM 1 FOR 6);

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := GREATEST(0, COALESCE((v_item->>'quantity')::INTEGER, 0));
        v_unit_price := COALESCE((v_item->>'unit_price')::NUMERIC, 0);
        v_total_refund := v_total_refund + (v_qty * v_unit_price);
    END LOOP;

    IF v_total_refund <= 0 THEN
        RAISE EXCEPTION 'Select at least one item quantity to refund.';
    END IF;

    INSERT INTO public.refunds (
        business_id, invoice_id, outlet_id, refund_number,
        refund_mode, total_refund_amount, reason, processed_by
    ) VALUES (
        p_business_id, p_invoice_id, v_inv.outlet_id, v_refund_num,
        p_refund_mode, v_total_refund, p_reason, p_processed_by
    )
    RETURNING id INTO v_refund_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := GREATEST(0, COALESCE((v_item->>'quantity')::INTEGER, 0));
        IF v_qty > 0 THEN
            v_unit_price := COALESCE((v_item->>'unit_price')::NUMERIC, 0);
            v_line_refund := v_qty * v_unit_price;

            INSERT INTO public.refund_items (
                business_id, refund_id, product_id, product_title,
                quantity, unit_price, refund_amount
            ) VALUES (
                p_business_id,
                v_refund_id,
                NULLIF(v_item->>'product_id', '')::UUID,
                COALESCE(v_item->>'title', 'Returned Item'),
                v_qty,
                v_unit_price,
                v_line_refund
            );

            IF NULLIF(v_item->>'product_id', '') IS NOT NULL THEN
                SELECT id, stock INTO v_prod
                FROM public.products
                WHERE id = (v_item->>'product_id')::UUID AND business_id = p_business_id
                FOR UPDATE;

                IF FOUND THEN
                    UPDATE public.products
                    SET stock = COALESCE(stock, 0) + v_qty, updated_at = NOW()
                    WHERE id = v_prod.id;

                    INSERT INTO public.stock_movements (
                        business_id, outlet_id, product_id, movement_type,
                        quantity_delta, stock_before, stock_after,
                        reference_id, reason, performed_by
                    ) VALUES (
                        p_business_id, v_inv.outlet_id, v_prod.id, 'REFUND',
                        v_qty, COALESCE(v_prod.stock, 0), COALESCE(v_prod.stock, 0) + v_qty,
                        v_refund_num, p_reason, p_processed_by
                    );
                END IF;
            END IF;
        END IF;
    END LOOP;

    UPDATE public.invoices
    SET order_status = 'REFUNDED'
    WHERE id = p_invoice_id AND business_id = p_business_id;

    IF p_refund_mode = 'STORE_CREDIT' AND v_inv.customer_id IS NOT NULL THEN
        UPDATE public.customers
        SET current_balance = GREATEST(0, COALESCE(current_balance, 0) - v_total_refund), updated_at = NOW()
        WHERE id = v_inv.customer_id AND business_id = p_business_id
        RETURNING current_balance INTO v_new_balance;

        INSERT INTO public.customer_credit_ledger (
            business_id, customer_id, type, amount, order_id, balance_after, payment_mode, notes
        ) VALUES (
            p_business_id, v_inv.customer_id, 'PAYMENT_COLLECTED', v_total_refund, p_invoice_id,
            COALESCE(v_new_balance, 0), 'STORE_CREDIT', 'Return credit for invoice ' || v_inv.invoice_number
        );
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'refund_id', v_refund_id,
        'refund_number', v_refund_num,
        'total_refund', v_total_refund
    );
END;
$$;

-- 5. ATOMIC PURCHASE ORDER RECEIPT (GRN)
CREATE OR REPLACE FUNCTION public.receive_purchase_order(
    p_business_id UUID,
    p_po_id UUID,
    p_performed_by TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_po RECORD;
    v_item JSONB;
    v_qty INTEGER;
    v_prod RECORD;
    v_cost NUMERIC;
BEGIN
    SELECT * INTO v_po
    FROM public.purchase_orders
    WHERE id = p_po_id AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Purchase order not found.';
    END IF;

    IF v_po.status = 'RECEIVED' THEN
        RETURN jsonb_build_object('success', TRUE, 'already_received', TRUE);
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_po.items)
    LOOP
        v_qty := GREATEST(0, COALESCE((v_item->>'orderedQty')::INTEGER, (v_item->>'ordered_qty')::INTEGER, 0));
        v_cost := COALESCE((v_item->>'costPrice')::NUMERIC, (v_item->>'cost_price')::NUMERIC, 0);

        IF v_qty > 0 AND NULLIF(COALESCE(v_item->>'productId', v_item->>'product_id'), '') IS NOT NULL THEN
            SELECT id, stock INTO v_prod
            FROM public.products
            WHERE id = COALESCE(v_item->>'productId', v_item->>'product_id')::UUID
              AND business_id = p_business_id
            FOR UPDATE;

            IF FOUND THEN
                UPDATE public.products
                SET
                    stock = COALESCE(stock, 0) + v_qty,
                    cost_price = CASE WHEN v_cost > 0 THEN v_cost ELSE cost_price END,
                    updated_at = NOW()
                WHERE id = v_prod.id;

                INSERT INTO public.stock_movements (
                    business_id, outlet_id, product_id, movement_type,
                    quantity_delta, stock_before, stock_after,
                    reference_id, reason, performed_by
                ) VALUES (
                    p_business_id, v_po.outlet_id, v_prod.id, 'PO_RECEIPT',
                    v_qty, COALESCE(v_prod.stock, 0), COALESCE(v_prod.stock, 0) + v_qty,
                    v_po.po_number, 'Goods Received Note (GRN)', p_performed_by
                );
            END IF;
        END IF;
    END LOOP;

    UPDATE public.purchase_orders
    SET status = 'RECEIVED', received_at = NOW(), updated_at = NOW()
    WHERE id = p_po_id AND business_id = p_business_id;

    RETURN jsonb_build_object('success', TRUE, 'po_number', v_po.po_number);
END;
$$;

-- 6. ATOMIC STOCK ADJUSTMENT
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
    p_business_id UUID,
    p_product_id UUID,
    p_movement_type TEXT,
    p_quantity INTEGER,
    p_reason TEXT DEFAULT NULL,
    p_performed_by TEXT DEFAULT 'Store Admin',
    p_outlet_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_prod RECORD;
    v_delta INTEGER;
    v_after INTEGER;
BEGIN
    SELECT id, title, stock, low_stock_threshold INTO v_prod
    FROM public.products
    WHERE id = p_product_id AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Product not found.';
    END IF;

    IF p_movement_type IN ('RESTOCK', 'PO_RECEIPT', 'REFUND') THEN
        v_delta := ABS(p_quantity);
    ELSIF p_movement_type IN ('DAMAGE', 'EXPIRY', 'SALE') THEN
        v_delta := -ABS(p_quantity);
    ELSE
        v_delta := p_quantity;
    END IF;

    v_after := GREATEST(0, COALESCE(v_prod.stock, 0) + v_delta);

    UPDATE public.products
    SET stock = v_after, updated_at = NOW()
    WHERE id = p_product_id;

    INSERT INTO public.stock_movements (
        business_id, outlet_id, product_id, movement_type,
        quantity_delta, stock_before, stock_after,
        reason, performed_by
    ) VALUES (
        p_business_id, p_outlet_id, p_product_id, p_movement_type,
        v_after - COALESCE(v_prod.stock, 0), COALESCE(v_prod.stock, 0), v_after,
        p_reason, p_performed_by
    );

    RETURN jsonb_build_object('success', TRUE, 'stock_before', v_prod.stock, 'stock_after', v_after);
END;
$$;

-- 7. ATOMIC KHATA REPAYMENT
CREATE OR REPLACE FUNCTION public.record_customer_khata_payment(
    p_business_id UUID,
    p_customer_id UUID,
    p_amount NUMERIC,
    p_payment_mode TEXT DEFAULT 'CASH',
    p_notes TEXT DEFAULT 'Cash Repayment'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_cust RECORD;
    v_new_balance NUMERIC;
BEGIN
    IF p_amount <= 0 THEN
        RAISE EXCEPTION 'Payment amount must be greater than zero.';
    END IF;

    SELECT id, current_balance INTO v_cust
    FROM public.customers
    WHERE id = p_customer_id AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found.';
    END IF;

    v_new_balance := GREATEST(0, COALESCE(v_cust.current_balance, 0) - p_amount);

    UPDATE public.customers
    SET current_balance = v_new_balance, updated_at = NOW()
    WHERE id = p_customer_id;

    INSERT INTO public.customer_credit_ledger (
        business_id, customer_id, type, amount, balance_after, payment_mode, notes
    ) VALUES (
        p_business_id, p_customer_id, 'PAYMENT_COLLECTED', p_amount, v_new_balance, p_payment_mode, p_notes
    );

    RETURN jsonb_build_object('success', TRUE, 'balance_after', v_new_balance);
END;
$$;
