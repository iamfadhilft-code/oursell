import { NextRequest, NextResponse } from 'next/server';
import { requireStoreSession } from '@/lib/auth/serverSession';
import {
  createSupabasePublicServerClient,
  createSupabaseServerClient,
  getSupabaseAdminClient,
} from '@/lib/supabase/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toUuidOrNull(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  return UUID_REGEX.test(val.trim()) ? val.trim() : null;
}

async function getDbClient() {
  const ssr = await createSupabaseServerClient();
  if (ssr) {
    try {
      const { data } = await ssr.auth.getUser();
      if (data?.user) {
        return ssr;
      }
    } catch {
      // Fall through to admin client if session is cookie-based
    }
  }
  return getSupabaseAdminClient();
}

export async function GET(request: NextRequest) {
  const guard = await requireStoreSession(request);
  if (!guard.authorized || !guard.session?.businessId) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const entity = (searchParams.get('entity') || 'summary').toLowerCase();
  const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit') || 300)));

  // 1. Prefer session-token-verified SECURITY DEFINER RPC (works even without SUPABASE_SERVICE_ROLE_KEY)
  if (guard.session.sessionToken) {
    const rpcClient = createSupabasePublicServerClient();
    if (rpcClient) {
      const customerId = toUuidOrNull(searchParams.get('customerId'));
      const { data: rpcRes, error: rpcErr } = await (rpcClient as any).rpc('rpc_store_data_get', {
        p_session_token: guard.session.sessionToken,
        p_entity: entity,
        p_limit: limit,
        p_customer_id: customerId,
      });
      if (!rpcErr && rpcRes) {
        if (rpcRes.success) return NextResponse.json(rpcRes);
        const status = rpcRes.code === 'UNAUTHORIZED' ? 401 : 400;
        return NextResponse.json(rpcRes, { status });
      }
    }
  }

  const supabase = await getDbClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  const businessId = guard.session.businessId;
  const outletRestriction = guard.session.role === 'STORE_STAFF' ? guard.session.outletId || null : null;

  try {
    switch (entity) {
      case 'products': {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'categories': {
        const { data, error } = await supabase
          .from('categories')
          .select('*')
          .eq('business_id', businessId)
          .order('name', { ascending: true });
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'customers': {
        const { data, error } = await supabase
          .from('customers')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'customer_credit_ledger': {
        const customerId = searchParams.get('customerId');
        let query = supabase
          .from('customer_credit_ledger')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (customerId) query = query.eq('customer_id', customerId);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'suppliers': {
        const { data, error } = await supabase
          .from('suppliers')
          .select('*')
          .eq('business_id', businessId)
          .order('name', { ascending: true });
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'purchase_orders': {
        let query = supabase
          .from('purchase_orders')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (outletRestriction) query = query.eq('outlet_id', outletRestriction);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'invoices': {
        let query = supabase
          .from('invoices')
          .select('*, invoice_items(*)')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (outletRestriction) query = query.eq('outlet_id', outletRestriction);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'refunds': {
        let query = supabase
          .from('refunds')
          .select('*, refund_items(*)')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (outletRestriction) query = query.eq('outlet_id', outletRestriction);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'shifts': {
        let query = supabase
          .from('shifts')
          .select('*')
          .eq('business_id', businessId)
          .order('opened_at', { ascending: false })
          .limit(limit);
        if (outletRestriction) query = query.eq('outlet_id', outletRestriction);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'expenses': {
        let query = supabase
          .from('store_expenses')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (outletRestriction) query = query.eq('outlet_id', outletRestriction);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'promotions': {
        const { data, error } = await supabase
          .from('promotions')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false });
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'held_carts': {
        let query = supabase
          .from('held_carts')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false });
        if (outletRestriction) query = query.eq('outlet_id', outletRestriction);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'barcodes': {
        const [recordsRes, logsRes] = await Promise.all([
          supabase.from('barcode_records').select('*').eq('business_id', businessId).order('updated_at', { ascending: false }).limit(limit),
          supabase.from('barcode_print_logs').select('*').eq('business_id', businessId).order('printed_at', { ascending: false }).limit(100),
        ]);
        if (recordsRes.error) throw recordsRes.error;
        return NextResponse.json({
          success: true,
          data: recordsRes.data || [],
          printLogs: logsRes.data || [],
        });
      }

      case 'stock_movements': {
        let query = supabase
          .from('stock_movements')
          .select('*, products(title, sku)')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (outletRestriction) query = query.eq('outlet_id', outletRestriction);
        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'notifications': {
        const { data, error } = await supabase
          .from('notifications')
          .select('*')
          .eq('business_id', businessId)
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) throw error;
        return NextResponse.json({ success: true, data: data || [] });
      }

      case 'register_bootstrap': {
        const [productsRes, customersRes, promosRes, heldRes, activeShiftRes, outletsRes, settingsRes, bizRes] =
          await Promise.all([
            supabase.from('products').select('*').eq('business_id', businessId).eq('is_active', true).order('title'),
            supabase.from('customers').select('*').eq('business_id', businessId).eq('is_active', true).order('name'),
            supabase.from('promotions').select('*').eq('business_id', businessId).eq('is_active', true),
            supabase.from('held_carts').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
            supabase.from('shifts').select('*').eq('business_id', businessId).eq('status', 'OPEN').order('opened_at', { ascending: false }).limit(1),
            supabase.from('outlets').select('*').eq('business_id', businessId).eq('is_active', true),
            supabase.from('store_settings').select('*').eq('business_id', businessId).maybeSingle(),
            supabase.from('businesses').select('*').eq('id', businessId).maybeSingle(),
          ]);

        return NextResponse.json({
          success: true,
          products: productsRes.data || [],
          customers: customersRes.data || [],
          promotions: promosRes.data || [],
          heldCarts: heldRes.data || [],
          activeShift: activeShiftRes.data?.[0] || null,
          outlets: outletsRes.data || [],
          settings: settingsRes.data || null,
          business: bizRes.data || null,
        });
      }

      case 'analytics': {
        const [invRes, itemsRes, expRes, prodRes, custRes] = await Promise.all([
          supabase.from('invoices').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).limit(1000),
          supabase.from('invoice_items').select('*').eq('business_id', businessId).limit(3000),
          supabase.from('store_expenses').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).limit(500),
          supabase.from('products').select('id, title, stock, cost_price, selling_price, low_stock_threshold, category_name').eq('business_id', businessId),
          supabase.from('customers').select('id, name, current_balance, loyalty_points').eq('business_id', businessId),
        ]);
        return NextResponse.json({
          success: true,
          invoices: invRes.data || [],
          invoiceItems: itemsRes.data || [],
          expenses: expRes.data || [],
          products: prodRes.data || [],
          customers: custRes.data || [],
        });
      }

      default:
        return NextResponse.json({ success: false, error: `Unknown entity: ${entity}` }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Database read failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireStoreSession(request);
  if (!guard.authorized || !guard.session?.businessId) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { entity, action, payload = {} } = body;

    // 1. Prefer session-token-verified SECURITY DEFINER RPC (works even without SUPABASE_SERVICE_ROLE_KEY)
    if (guard.session.sessionToken && entity !== 'migration') {
      const rpcClient = createSupabasePublicServerClient();
      if (rpcClient) {
        const { data: rpcRes, error: rpcErr } = await (rpcClient as any).rpc('rpc_store_data_mutate', {
          p_session_token: guard.session.sessionToken,
          p_entity: String(entity || ''),
          p_action: String(action || ''),
          p_payload: payload || {},
        });
        if (!rpcErr && rpcRes) {
          if (rpcRes.success) return NextResponse.json(rpcRes);
          const status = rpcRes.code === 'UNAUTHORIZED' ? 401 : 400;
          return NextResponse.json(rpcRes, { status });
        }
      }
    }

    const supabase = await getDbClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const businessId = guard.session.businessId;
    const sessionOutletId = guard.session.outletId || null;

    if (entity === 'products') {
      if (action === 'upsert') {
        const id = toUuidOrNull(payload.id);
        const categoryName = String(payload.categoryName || payload.category || 'General').trim();
        let categoryId = toUuidOrNull(payload.categoryId);

        if (!categoryId && categoryName) {
          const { data: catRow } = await supabase
            .from('categories')
            .upsert({ business_id: businessId, name: categoryName }, { onConflict: 'business_id,name' })
            .select('id')
            .maybeSingle();
          categoryId = catRow?.id || null;
        }

        const record = {
          business_id: businessId,
          category_id: categoryId,
          category_name: categoryName,
          barcode: String(payload.barcode || `890${Date.now().toString().slice(-10)}`).trim(),
          sku: String(payload.sku || `SKU-${Date.now().toString().slice(-6)}`).trim(),
          title: String(payload.title || 'Unnamed Product').trim(),
          brand_name: payload.brandName ? String(payload.brandName).trim() : null,
          description: payload.description ? String(payload.description).trim() : null,
          selling_price: Number(payload.sellingPrice ?? 0),
          cost_price: Number(payload.costPrice ?? 0),
          mrp: Number(payload.mrp ?? payload.sellingPrice ?? 0),
          tax_rate: Number(payload.taxRate ?? 5),
          stock: Number(payload.stock ?? 0),
          low_stock_threshold: Number(payload.lowStockThreshold ?? 10),
          unit: String(payload.unit || 'pcs'),
          image_url: payload.imageUrl || null,
          storage_path: payload.storagePath || null,
          is_active: payload.isActive ?? true,
        };

        const query = id
          ? supabase.from('products').update(record).eq('id', id).eq('business_id', businessId).select('*').single()
          : supabase.from('products').insert(record).select('*').single();

        const { data, error } = await query;
        if (error) throw error;

        // Keep barcode_records synchronized
        await supabase.from('barcode_records').upsert(
          {
            business_id: businessId,
            product_id: data.id,
            product_name: data.title,
            product_sku: data.sku,
            barcode_value: data.barcode,
            barcode_type: 'EAN13',
            selling_price: data.selling_price,
            label_size: '50x25',
          },
          { onConflict: 'business_id,barcode_value' }
        );

        return NextResponse.json({ success: true, data });
      }

      if (action === 'adjust_stock') {
        const productId = toUuidOrNull(payload.productId);
        if (!productId) {
          return NextResponse.json({ success: false, error: 'Valid productId is required' }, { status: 400 });
        }
        const { data, error } = await supabase.rpc('adjust_product_stock', {
          p_business_id: businessId,
          p_product_id: productId,
          p_movement_type: String(payload.type || 'RESTOCK'),
          p_quantity: Number(payload.quantity || 0),
          p_reason: payload.reason || 'Manual stock adjustment',
          p_performed_by: guard.session.name,
          p_outlet_id: toUuidOrNull(payload.outletId) || sessionOutletId || undefined,
        });
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'delete') {
        const id = toUuidOrNull(payload.id);
        if (!id) return NextResponse.json({ success: false, error: 'Invalid ID' }, { status: 400 });
        const { error } = await supabase.from('products').delete().eq('id', id).eq('business_id', businessId);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
    }

    if (entity === 'customers') {
      if (action === 'upsert') {
        const id = toUuidOrNull(payload.id);
        const record = {
          business_id: businessId,
          name: String(payload.name || '').trim(),
          phone: payload.phone ? String(payload.phone).trim() : null,
          email: payload.email ? String(payload.email).trim() : null,
          address: payload.address ? String(payload.address).trim() : null,
          credit_limit: Number(payload.creditLimit ?? 5000),
          current_balance: Number(payload.currentBalance ?? 0),
          loyalty_points: Number(payload.loyaltyPoints ?? 0),
          is_active: payload.isActive ?? true,
        };
        const { data, error } = id
          ? await supabase.from('customers').update(record).eq('id', id).eq('business_id', businessId).select('*').single()
          : await supabase.from('customers').insert(record).select('*').single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'khata_payment') {
        const customerId = toUuidOrNull(payload.customerId);
        if (!customerId) {
          return NextResponse.json({ success: false, error: 'Valid customerId required' }, { status: 400 });
        }
        const { data, error } = await supabase.rpc('record_customer_khata_payment', {
          p_business_id: businessId,
          p_customer_id: customerId,
          p_amount: Number(payload.amount || 0),
          p_payment_mode: String(payload.paymentMode || 'CASH'),
          p_notes: String(payload.notes || 'Khata Repayment'),
        });
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }
    }

    if (entity === 'suppliers') {
      if (action === 'upsert') {
        const id = toUuidOrNull(payload.id);
        const record = {
          business_id: businessId,
          name: String(payload.name || '').trim(),
          company_name: payload.companyName ? String(payload.companyName).trim() : null,
          contact_person: payload.contactPerson ? String(payload.contactPerson).trim() : null,
          phone: payload.phone ? String(payload.phone).trim() : null,
          email: payload.email ? String(payload.email).trim() : null,
          address: payload.address ? String(payload.address).trim() : null,
          gstin: payload.gstin ? String(payload.gstin).trim() : null,
          payment_terms: payload.paymentTerms ? String(payload.paymentTerms).trim() : null,
          outstanding_balance: Number(payload.outstandingBalance ?? 0),
          is_active: true,
        };
        const { data, error } = id
          ? await supabase.from('suppliers').update(record).eq('id', id).eq('business_id', businessId).select('*').single()
          : await supabase.from('suppliers').insert(record).select('*').single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }
    }

    if (entity === 'purchase_orders') {
      if (action === 'create') {
        const supplierId = toUuidOrNull(payload.supplierId);
        if (!supplierId) {
          return NextResponse.json({ success: false, error: 'Valid supplierId required' }, { status: 400 });
        }
        const { data, error } = await supabase
          .from('purchase_orders')
          .insert({
            business_id: businessId,
            outlet_id: toUuidOrNull(payload.outletId) || sessionOutletId,
            supplier_id: supplierId,
            supplier_name: payload.supplierName || null,
            po_number: String(payload.poNumber || `PO-${Date.now().toString().slice(-6)}`),
            items: payload.items || [],
            total_cost: Number(payload.totalCost || 0),
            status: 'ORDERED',
            expected_delivery: payload.expectedDelivery || null,
            notes: payload.notes || null,
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'receive') {
        const poId = toUuidOrNull(payload.poId);
        if (!poId) {
          return NextResponse.json({ success: false, error: 'Valid poId required' }, { status: 400 });
        }
        const { data, error } = await supabase.rpc('receive_purchase_order', {
          p_business_id: businessId,
          p_po_id: poId,
          p_performed_by: guard.session.name,
        });
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'cancel') {
        const poId = toUuidOrNull(payload.poId);
        if (!poId) return NextResponse.json({ success: false, error: 'Valid poId required' }, { status: 400 });
        const { error } = await supabase
          .from('purchase_orders')
          .update({ status: 'CANCELLED' })
          .eq('id', poId)
          .eq('business_id', businessId);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
    }

    if (entity === 'invoices') {
      if (action === 'checkout') {
        const { data, error } = await supabase.rpc('process_pos_checkout', {
          p_business_id: businessId,
          p_invoice_number: String(payload.invoiceNumber || `INV-${Date.now()}`),
          p_idempotency_key: String(payload.idempotencyKey || payload.invoiceNumber || `idem-${Date.now()}`),
          p_cashier_id: guard.session.employeeId || guard.session.accountId,
          p_cashier_name: guard.session.name,
          p_customer_id: toUuidOrNull(payload.customerId) || undefined,
          p_customer_name: payload.customerName || undefined,
          p_customer_phone: payload.customerPhone || undefined,
          p_outlet_id: toUuidOrNull(payload.outletId) || sessionOutletId || undefined,
          p_terminal_id: toUuidOrNull(payload.terminalId) || undefined,
          p_shift_id: toUuidOrNull(payload.shiftId) || undefined,
          p_subtotal: Number(payload.subtotal || 0),
          p_discount_amount: Number(payload.discountAmount || 0),
          p_tax_amount: Number(payload.taxAmount || 0),
          p_donation_amount: Number(payload.donationAmount || 0),
          p_grand_total: Number(payload.grandTotal || 0),
          p_payment_method: String(payload.paymentMethod || 'CASH'),
          p_cash_tendered: payload.cashTendered !== undefined ? Number(payload.cashTendered) : undefined,
          p_change_due: payload.changeDue !== undefined ? Number(payload.changeDue) : undefined,
          p_card_ref_code: payload.cardRefCode || undefined,
          p_upi_ref: payload.upiRef || undefined,
          p_split_details: payload.splitDetails || undefined,
          p_notes: payload.notes || undefined,
          p_items: Array.isArray(payload.items) ? payload.items : [],
        });
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'refund') {
        const invoiceId = toUuidOrNull(payload.invoiceId);
        if (!invoiceId) {
          return NextResponse.json({ success: false, error: 'Valid invoiceId required' }, { status: 400 });
        }
        const { data, error } = await supabase.rpc('process_order_refund', {
          p_business_id: businessId,
          p_invoice_id: invoiceId,
          p_refund_mode: String(payload.refundMode || 'CASH'),
          p_processed_by: guard.session.name,
          p_reason: String(payload.reason || 'Customer return'),
          p_items: Array.isArray(payload.items) ? payload.items : [],
        });
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }
    }

    if (entity === 'shifts') {
      if (action === 'open') {
        const { data, error } = await supabase
          .from('shifts')
          .insert({
            business_id: businessId,
            outlet_id: toUuidOrNull(payload.outletId) || sessionOutletId,
            terminal_id: toUuidOrNull(payload.terminalId),
            shift_number: payload.shiftNumber || `SHF-${Date.now().toString().slice(-6)}`,
            cashier_id: guard.session.employeeId || guard.session.accountId,
            cashier_name: guard.session.name,
            opening_cash: Number(payload.openingCash || 0),
            expected_cash: Number(payload.openingCash || 0),
            status: 'OPEN',
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'close') {
        const shiftId = toUuidOrNull(payload.shiftId);
        if (!shiftId) return NextResponse.json({ success: false, error: 'Valid shiftId required' }, { status: 400 });

        const closingCash = Number(payload.closingCash || 0);
        const expectedCash = Number(payload.expectedCash || 0);
        const diff = closingCash - expectedCash;
        const varianceType = Math.abs(diff) < 0.01 ? 'MATCHED' : diff > 0 ? 'OVERAGE' : 'SHORTAGE';

        const { data, error } = await supabase
          .from('shifts')
          .update({
            status: 'CLOSED',
            closed_at: new Date().toISOString(),
            closing_cash: closingCash,
            cash_difference: diff,
            variance_type: varianceType,
            notes: payload.notes || null,
          })
          .eq('id', shiftId)
          .eq('business_id', businessId)
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'cash_movement') {
        const shiftId = toUuidOrNull(payload.shiftId);
        if (!shiftId) return NextResponse.json({ success: false, error: 'Valid shiftId required' }, { status: 400 });
        const { data: shift } = await supabase
          .from('shifts')
          .select('pay_ins, pay_outs, expected_cash')
          .eq('id', shiftId)
          .eq('business_id', businessId)
          .single();
        if (!shift) return NextResponse.json({ success: false, error: 'Shift not found' }, { status: 404 });

        const amount = Math.abs(Number(payload.amount || 0));
        const isPayIn = payload.type === 'PAY_IN';
        const { data, error } = await supabase
          .from('shifts')
          .update({
            pay_ins: isPayIn ? Number(shift.pay_ins || 0) + amount : shift.pay_ins,
            pay_outs: !isPayIn ? Number(shift.pay_outs || 0) + amount : shift.pay_outs,
            expected_cash: Number(shift.expected_cash || 0) + (isPayIn ? amount : -amount),
          })
          .eq('id', shiftId)
          .eq('business_id', businessId)
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }
    }

    if (entity === 'expenses') {
      if (action === 'create') {
        const shiftId = toUuidOrNull(payload.shiftId);
        const amount = Number(payload.amount || 0);
        const { data, error } = await supabase
          .from('store_expenses')
          .insert({
            business_id: businessId,
            outlet_id: toUuidOrNull(payload.outletId) || sessionOutletId,
            shift_id: shiftId,
            title: String(payload.title || 'Store Expense').trim(),
            category: String(payload.category || 'OPERATIONS'),
            amount,
            payment_method: String(payload.paymentMethod || 'CASH'),
            paid_to: payload.paidTo ? String(payload.paidTo).trim() : null,
            notes: payload.notes ? String(payload.notes).trim() : null,
            recorded_by: guard.session.name,
          })
          .select('*')
          .single();
        if (error) throw error;

        if (shiftId && (payload.paymentMethod === 'CASH' || !payload.paymentMethod)) {
          const { data: shift } = await supabase
            .from('shifts')
            .select('expenses_total, expected_cash')
            .eq('id', shiftId)
            .eq('business_id', businessId)
            .maybeSingle();
          if (shift) {
            await supabase
              .from('shifts')
              .update({
                expenses_total: Number(shift.expenses_total || 0) + amount,
                expected_cash: Number(shift.expected_cash || 0) - amount,
              })
              .eq('id', shiftId);
          }
        }
        return NextResponse.json({ success: true, data });
      }

      if (action === 'delete') {
        const id = toUuidOrNull(payload.id);
        if (!id) return NextResponse.json({ success: false, error: 'Invalid ID' }, { status: 400 });
        const { error } = await supabase.from('store_expenses').delete().eq('id', id).eq('business_id', businessId);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
    }

    if (entity === 'promotions') {
      if (action === 'create') {
        const { data, error } = await supabase
          .from('promotions')
          .insert({
            business_id: businessId,
            code: String(payload.code || '').trim().toUpperCase(),
            title: String(payload.title || payload.code || 'Promo').trim(),
            promo_type: String(payload.promoType || 'PERCENTAGE'),
            discount_value: Number(payload.discountValue || 0),
            min_cart_value: Number(payload.minCartValue || 0),
            buy_qty: payload.buyQty ? Number(payload.buyQty) : null,
            get_qty: payload.getQty ? Number(payload.getQty) : null,
            is_active: true,
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }
      if (action === 'toggle') {
        const id = toUuidOrNull(payload.id);
        if (!id) return NextResponse.json({ success: false, error: 'Invalid ID' }, { status: 400 });
        const { error } = await supabase
          .from('promotions')
          .update({ is_active: Boolean(payload.isActive) })
          .eq('id', id)
          .eq('business_id', businessId);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
    }

    if (entity === 'held_carts') {
      if (action === 'save') {
        const { data, error } = await supabase
          .from('held_carts')
          .insert({
            business_id: businessId,
            outlet_id: toUuidOrNull(payload.outletId) || sessionOutletId,
            held_number: String(payload.heldNumber || `HLD-${Date.now().toString().slice(-6)}`),
            cashier_id: guard.session.employeeId || guard.session.accountId,
            customer_name: payload.customerName || 'Walk-in Customer',
            customer_phone: payload.customerPhone || null,
            items: payload.items || [],
            subtotal: Number(payload.subtotal || 0),
            discount: Number(payload.discount || 0),
            tax: Number(payload.tax || 0),
            total: Number(payload.total || 0),
            notes: payload.notes || null,
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'delete') {
        const id = toUuidOrNull(payload.id);
        if (id) {
          await supabase.from('held_carts').delete().eq('id', id).eq('business_id', businessId);
        } else if (payload.heldNumber) {
          await supabase.from('held_carts').delete().eq('held_number', String(payload.heldNumber)).eq('business_id', businessId);
        }
        return NextResponse.json({ success: true });
      }
    }

    if (entity === 'barcodes') {
      if (action === 'upsert') {
        const { data, error } = await supabase
          .from('barcode_records')
          .upsert(
            {
              business_id: businessId,
              product_id: toUuidOrNull(payload.productId),
              product_name: String(payload.productName || 'Product'),
              product_sku: String(payload.productSku || 'SKU-001'),
              barcode_value: String(payload.barcodeValue || ''),
              barcode_type: String(payload.barcodeType || 'EAN13'),
              selling_price: Number(payload.sellingPrice || 0),
              label_size: String(payload.labelSize || '50x25'),
            },
            { onConflict: 'business_id,barcode_value' }
          )
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'log_print') {
        const { data, error } = await supabase
          .from('barcode_print_logs')
          .insert({
            business_id: businessId,
            product_id: toUuidOrNull(payload.productId),
            product_name: String(payload.productName || 'Product'),
            barcode_value: String(payload.barcodeValue || ''),
            label_count: Math.max(1, Number(payload.labelCount || 1)),
            label_size: String(payload.labelSize || '50x25'),
            printed_by: guard.session.name,
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, data });
      }

      if (action === 'delete') {
        const id = toUuidOrNull(payload.id);
        if (!id) return NextResponse.json({ success: false, error: 'Invalid ID' }, { status: 400 });
        const { error } = await supabase.from('barcode_records').delete().eq('id', id).eq('business_id', businessId);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
    }

    if (entity === 'notifications') {
      if (action === 'mark_read' && payload.id) {
        await supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', String(payload.id))
          .eq('business_id', businessId);
        return NextResponse.json({ success: true });
      }
      if (action === 'mark_all_read') {
        await supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('business_id', businessId)
          .eq('is_read', false);
        return NextResponse.json({ success: true });
      }
    }

    if (entity === 'migration' && action === 'import_local_data') {
      const results = {
        productsImported: 0,
        customersImported: 0,
        suppliersImported: 0,
        expensesImported: 0,
        invoicesImported: 0,
        barcodesImported: 0,
      };

      const products = Array.isArray(payload.products) ? payload.products : [];
      for (const p of products) {
        if (!p.title || !p.barcode) continue;
        const { error } = await supabase.from('products').upsert(
          {
            business_id: businessId,
            title: String(p.title),
            barcode: String(p.barcode),
            sku: String(p.sku || `SKU-${String(p.barcode).slice(-6)}`),
            category_name: String(p.category || p.category_name || 'General'),
            selling_price: Number(p.sellingPrice ?? p.selling_price ?? 0),
            cost_price: Number(p.costPrice ?? p.cost_price ?? 0),
            mrp: Number(p.mrp ?? p.sellingPrice ?? 0),
            tax_rate: Number(p.taxRate ?? p.tax_rate ?? 5),
            stock: Number(p.stock ?? 0),
            low_stock_threshold: Number(p.lowStockThreshold ?? 10),
            unit: String(p.unit || 'pcs'),
            image_url: p.imageUrl || p.image_url || null,
            is_active: p.isActive ?? true,
          },
          { onConflict: 'business_id,barcode' }
        );
        if (!error) results.productsImported += 1;
      }

      const customers = Array.isArray(payload.customers) ? payload.customers : [];
      for (const c of customers) {
        if (!c.name) continue;
        const phone = c.phone ? String(c.phone).trim() : null;
        if (phone) {
          const { data: existing } = await supabase
            .from('customers')
            .select('id')
            .eq('business_id', businessId)
            .eq('phone', phone)
            .maybeSingle();
          if (existing) continue;
        }
        const { error } = await supabase.from('customers').insert({
          business_id: businessId,
          name: String(c.name),
          phone,
          email: c.email || null,
          address: c.address || null,
          credit_limit: Number(c.creditLimit ?? 5000),
          current_balance: Number(c.currentBalance ?? 0),
          loyalty_points: Number(c.loyaltyPoints ?? 0),
          is_active: true,
        });
        if (!error) results.customersImported += 1;
      }

      const suppliers = Array.isArray(payload.suppliers) ? payload.suppliers : [];
      for (const s of suppliers) {
        if (!s.name) continue;
        const { data: existing } = await supabase
          .from('suppliers')
          .select('id')
          .eq('business_id', businessId)
          .ilike('name', String(s.name))
          .maybeSingle();
        if (existing) continue;
        const { error } = await supabase.from('suppliers').insert({
          business_id: businessId,
          name: String(s.name),
          company_name: s.companyName || null,
          contact_person: s.contactPerson || null,
          phone: s.phone || null,
          email: s.email || null,
          address: s.address || null,
          gstin: s.gstin || null,
          outstanding_balance: Number(s.outstandingBalance ?? 0),
          is_active: true,
        });
        if (!error) results.suppliersImported += 1;
      }

      const expenses = Array.isArray(payload.expenses) ? payload.expenses : [];
      for (const ex of expenses) {
        if (!ex.title) continue;
        const { error } = await supabase.from('store_expenses').insert({
          business_id: businessId,
          outlet_id: sessionOutletId,
          title: String(ex.title),
          category: String(ex.category || 'OPERATIONS'),
          amount: Number(ex.amount || 0),
          payment_method: String(ex.paymentMethod || 'CASH'),
          paid_to: ex.paidTo || null,
          notes: ex.notes ? `[Migrated] ${ex.notes}` : '[Migrated from Browser Local DB]',
          recorded_by: ex.recordedBy || guard.session.name,
        });
        if (!error) results.expensesImported += 1;
      }

      const orders = Array.isArray(payload.orders) ? payload.orders : [];
      for (const o of orders) {
        const invNum = String(o.invoiceNumber || '');
        if (!invNum) continue;
        const { data: rpcRes, error } = await supabase.rpc('process_pos_checkout', {
          p_business_id: businessId,
          p_invoice_number: invNum,
          p_idempotency_key: `migrate-${invNum}`,
          p_cashier_id: String(o.cashierId || guard.session.employeeId || 'MIGRATED'),
          p_cashier_name: String(o.cashierName || guard.session.name),
          p_customer_name: o.customerName || undefined,
          p_outlet_id: sessionOutletId || undefined,
          p_subtotal: Number(o.subtotal || 0),
          p_discount_amount: Number(o.discountTotal || 0),
          p_tax_amount: Number(o.taxTotal || 0),
          p_donation_amount: Number(o.donationAmount || 0),
          p_grand_total: Number(o.grandTotal || 0),
          p_payment_method: String(o.paymentMethod || 'CASH'),
          p_notes: o.notes ? `[Migrated] ${o.notes}` : '[Migrated from Local Browser]',
          p_items: Array.isArray(o.items)
            ? o.items.map((it: any) => ({
                title: it.title || 'Item',
                quantity: Number(it.quantity || 1),
                unit_price: Number(it.unitPrice || 0),
                discount: Number(it.discount || 0),
                tax_rate: Number(it.taxRate || 5),
                line_total: Number(it.totalPrice || 0),
                barcode: it.barcode || null,
              }))
            : [],
        });
        if (!error && rpcRes && !(rpcRes as any).deduplicated) {
          results.invoicesImported += 1;
        }
      }

      const barcodes = Array.isArray(payload.barcodeRecords) ? payload.barcodeRecords : [];
      for (const b of barcodes) {
        if (!b.barcodeValue) continue;
        const { error } = await supabase.from('barcode_records').upsert(
          {
            business_id: businessId,
            product_name: String(b.productName || 'Product'),
            product_sku: String(b.productSku || 'SKU-001'),
            barcode_value: String(b.barcodeValue),
            barcode_type: String(b.barcodeType || 'EAN13'),
            selling_price: Number(b.sellingPrice || 0),
            label_size: String(b.labelSize || '50x25'),
          },
          { onConflict: 'business_id,barcode_value' }
        );
        if (!error) results.barcodesImported += 1;
      }

      await supabase.from('store_storage_quotas').upsert(
        {
          business_id: businessId,
          backup_status: 'HEALTHY',
          last_backup_at: new Date().toISOString(),
        },
        { onConflict: 'business_id' }
      );

      return NextResponse.json({ success: true, results });
    }

    return NextResponse.json(
      { success: false, error: `Unsupported operation: ${entity}/${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Operation failed' }, { status: 500 });
  }
}
