import { db } from '@/db/posDb';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { setCached, storeDataGet, storeDataMutate, isUuid } from '@/lib/clientCache';
import { Product, Customer, Order, StoreExpense, ShiftSession } from '@/types/pos';

export interface SyncStatus {
  isOnline: boolean;
  isCloudConfigured: boolean;
  pendingOrdersCount: number;
  lastSyncAt: string | null;
  syncHistory: Array<{ timestamp: string; status: 'SUCCESS' | 'FAILED' | 'PENDING'; details: string }>;
}

export interface StoreBackupData {
  version: string;
  storeId: string;
  exportedAt: string;
  brand?: any;
  products: any[];
  orders: any[];
  customers: any[];
  barcodes: any[];
  accounts: any[];
}

const SYNC_HISTORY_KEY = 'oursell_sync_history';

/**
 * Resolves a store's UUID from slug or existing business record
 */
export async function resolveStoreBusinessId(storeSlugOrId: string): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;

  const clean = (storeSlugOrId || '').trim().toLowerCase();

  // Check if it's already a valid UUID
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (clean && uuidRegex.test(clean)) {
    return clean;
  }

  try {
    if (clean) {
      const { data, error } = await supabase
        .from('businesses')
        .select('id')
        .eq('slug', clean)
        .maybeSingle();

      if (!error && data?.id) {
        return data.id;
      }
    }

    // Never fall back to an arbitrary other store (.limit(1)) to prevent cross-tenant writes.
    // Instead, check exact slug via public RPC if direct RLS read returned nothing.
    if (clean) {
      const { data: rpcStores } = await (supabase as any).rpc('rpc_list_public_stores', {
        p_query: clean,
        p_category: null,
      });
      if (Array.isArray(rpcStores)) {
        const exact = rpcStores.find(
          (row: any) => String(row?.slug || '').trim().toLowerCase() === clean
        );
        if (exact?.id) return exact.id;
      }
    }
  } catch (err) {
    console.warn('Failed to resolve business UUID by slug:', err);
  }

  return null;
}

/**
 * Checks connection and local offline transaction queue
 */
export async function getStoreSyncStatus(storeId: string): Promise<SyncStatus> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const isCloud = isSupabaseConfigured;

  let pendingCount = 0;
  try {
    const [allOrders, allExpenses, allQueue] = await Promise.all([
      db.orders.toArray(),
      db.store_expenses.toArray(),
      db.sync_queue ? db.sync_queue.where('status').equals('PENDING').toArray().catch(() => []) : Promise.resolve([]),
    ]);

    const orders = storeId ? allOrders.filter((o) => !o.brandId || o.brandId === storeId) : allOrders;
    const pendingOrders = orders.filter((o: any) => o.syncedToCloud === false).length;

    const expenses = storeId ? allExpenses.filter((e) => !e.brandId || e.brandId === storeId) : allExpenses;
    const pendingExpenses = expenses.filter((e: any) => e.syncedToCloud === false).length;

    const pendingQueue = storeId ? allQueue.filter((q) => !q.brandId || q.brandId === storeId).length : allQueue.length;

    pendingCount = pendingOrders + pendingExpenses + pendingQueue;
  } catch (err) {
    console.warn('Error reading local offline queue:', err);
  }

  let history: any[] = [];
  try {
    const raw = localStorage.getItem(`${SYNC_HISTORY_KEY}_${storeId || 'default'}`);
    if (raw) history = JSON.parse(raw);
  } catch {}

  const lastSuccess = history.find((h) => h.status === 'SUCCESS');

  return {
    isOnline,
    isCloudConfigured: isCloud,
    pendingOrdersCount: pendingCount,
    lastSyncAt: lastSuccess?.timestamp || null,
    syncHistory: history.slice(0, 5),
  };
}

/**
 * Exports full store database as an offline backup file
 */
export async function exportStoreBackup(storeId: string): Promise<string> {
  const [brand, prods, ords, custs, bars, accs] = await Promise.all([
    db.brands.where('brandId').equals(storeId).first(),
    db.products.where('brandId').equals(storeId).toArray(),
    db.orders.where('brandId').equals(storeId).toArray(),
    db.customers.where('brandId').equals(storeId).toArray(),
    db.barcodes.where('brandId').equals(storeId).toArray(),
    db.accounts.where('storeId').equals(storeId).toArray(),
  ]);

  const backup: StoreBackupData = {
    version: '3.0',
    storeId,
    exportedAt: new Date().toISOString(),
    brand,
    products: prods,
    orders: ords,
    customers: custs,
    barcodes: bars,
    accounts: accs,
  };

  return JSON.stringify(backup, null, 2);
}

/**
 * Restores store database from a backup JSON string
 */
export async function importStoreBackup(jsonData: string, targetStoreId: string): Promise<{ success: boolean; message: string }> {
  try {
    const data: StoreBackupData = JSON.parse(jsonData);
    if (!data.storeId || !Array.isArray(data.products)) {
      return { success: false, message: 'Invalid backup file structure.' };
    }

    if (data.products.length > 0) {
      await db.products.bulkPut(data.products);
    }
    if (data.customers && data.customers.length > 0) {
      await db.customers.bulkPut(data.customers);
    }
    if (data.barcodes && data.barcodes.length > 0) {
      await db.barcodes.bulkPut(data.barcodes);
    }
    if (data.orders && data.orders.length > 0) {
      await db.orders.bulkPut(data.orders);
    }
    if (data.accounts && data.accounts.length > 0) {
      await db.accounts.bulkPut(data.accounts);
    }

    return {
      success: true,
      message: `Restored ${data.products.length} products, ${data.orders?.length || 0} orders, and ${data.customers?.length || 0} customers successfully.`,
    };
  } catch (err: any) {
    return { success: false, message: `Backup restoration failed: ${err?.message || 'Invalid JSON'}` };
  }
}

/**
 * Pulls master catalog & business records from Supabase Cloud into local Dexie store
 */
export async function pullStoreFromCloud(storeSlug: string): Promise<{
  success: boolean;
  message: string;
  counts?: { products: number; customers: number; barcodes: number };
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { success: false, message: 'Network offline. Cannot pull from Cloud.' };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { success: false, message: 'Supabase credentials not configured.' };
  }

  try {
    const cleanSlug = storeSlug.trim().toLowerCase();
    let business: any = null;
    let cloudProducts: any[] = [];
    let cloudBarcodes: any[] = [];
    let cloudCustomers: any[] = [];

    const { data: directBiz, error: bizErr } = await supabase
      .from('businesses')
      .select('*')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (!bizErr && directBiz) {
      business = directBiz;
      const businessId = business.id;
      const [prodRes, barRes, custRes] = await Promise.all([
        supabase.from('products').select('*').eq('business_id', businessId),
        supabase.from('barcode_records').select('*').eq('business_id', businessId),
        supabase.from('customers').select('*').eq('business_id', businessId),
      ]);
      cloudProducts = prodRes.data || [];
      cloudBarcodes = barRes.data || [];
      cloudCustomers = custRes.data || [];
    } else if (typeof window !== 'undefined') {
      // Fallback to authenticated server API when browser client has no Supabase JWT (cookie session)
      const [bootRes, barRes] = await Promise.all([
        fetch('/api/store/data?entity=register_bootstrap').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/store/data?entity=barcodes').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      if (bootRes?.success && bootRes.business) {
        business = bootRes.business;
        cloudProducts = Array.isArray(bootRes.products) ? bootRes.products : [];
        cloudCustomers = Array.isArray(bootRes.customers) ? bootRes.customers : [];
      }
      if (barRes?.success && Array.isArray(barRes.data)) {
        cloudBarcodes = barRes.data;
      }
    }

    if (!business) {
      return { success: false, message: `Store "${cleanSlug}" not found on Supabase Cloud.` };
    }

    const resolvedSlug = (business.slug || cleanSlug).toLowerCase();

    // Fetch live authoritative subscription plan so local cache never reverts to Starter
    let resolvedPlanTier: 'Starter' | 'Professional' | 'Enterprise' = 'Starter';
    try {
      const planRes = await fetch(`/api/store/plan?storeId=${encodeURIComponent(resolvedSlug)}`, {
        cache: 'no-store',
      });
      const planData = await planRes.json().catch(() => null);
      if (planData?.success && planData?.plan?.id) {
        const pid = String(planData.plan.id).toLowerCase();
        resolvedPlanTier =
          pid === 'enterprise' ? 'Enterprise' : pid === 'professional' ? 'Professional' : 'Starter';

        await db.store_subscriptions
          .put({
            id: `sub-${resolvedSlug}`,
            storeId: resolvedSlug,
            storeName: business.name || resolvedSlug.toUpperCase(),
            plan: resolvedPlanTier,
            planId: pid,
            billingCycle: planData.plan.billingCycle || 'MONTHLY',
            amount: Number(planData.plan.monthlyPrice) || 0,
            annualPrice: Number(planData.plan.annualPrice) || 0,
            currency: business.currency || '₹',
            status: planData.plan.status || 'ACTIVE',
            startDate: new Date().toISOString(),
            nextBillingDate:
              planData.plan.currentPeriodEnd || new Date(Date.now() + 30 * 86400000).toISOString(),
            paymentMethod: 'Prepaid Cloud',
            autoRenew: true,
            staffLimit: planData.plan.limits?.staff ?? 1,
            outletLimit: planData.plan.limits?.outlets ?? null,
            terminalLimit: planData.plan.limits?.terminals ?? null,
            productLimit: planData.plan.limits?.products ?? null,
          })
          .catch(() => {});
      }
    } catch {
      // Offline fallback: preserve existing cached planTier if any
      const existingBrand = await db.brands.get(business.id).catch(() => null);
      if (existingBrand?.planTier) {
        resolvedPlanTier = existingBrand.planTier as 'Starter' | 'Professional' | 'Enterprise';
      }
    }

    // Hydrate local brand cache so fresh browser profiles know store metadata
    await db.brands
      .put({
        id: business.id,
        brandId: resolvedSlug,
        brandName: business.name || resolvedSlug.toUpperCase(),
        ownerName: business.owner_name || 'Store Administrator',
        username: resolvedSlug,
        email: business.contact_email || `${resolvedSlug}@oursell.app`,
        phone: business.contact_phone || '',
        businessCategory: business.business_category || 'Supermarket',
        planTier: resolvedPlanTier,
        outletCount: 1,
        terminalCount: 1,
        currency: business.currency || '₹',
        taxRateDefault: 5,
        passwordHash: '',
        status: business.is_active === false ? 'SUSPENDED' : 'ACTIVE',
        createdAt: business.created_at || new Date().toISOString(),
      })
      .catch(() => {});

    // Pull Products
    if (cloudProducts.length > 0) {
      const localProds: Product[] = cloudProducts.map((p) => ({
        id: p.id,
        brandId: resolvedSlug,
        barcode: p.barcode,
        sku: p.sku,
        title: p.title,
        brand: p.brand_name || resolvedSlug,
        category: p.category_name || 'General',
        unit: (p.unit as any) || 'Pcs',
        costPrice: Number(p.cost_price) || 0,
        mrp: Number(p.mrp) || 0,
        sellingPrice: Number(p.selling_price) || 0,
        taxRate: Number(p.tax_rate) || 5,
        stock: p.stock,
        lowStockThreshold: p.low_stock_threshold || 10,
        image: p.image_url || undefined,
        isActive: Boolean(p.is_active),
      }));
      await db.products.bulkPut(localProds);
    }

    // Pull Barcodes
    if (cloudBarcodes.length > 0) {
      const localBars = cloudBarcodes.map((b) => ({
        id: b.id,
        brandId: resolvedSlug,
        productId: b.product_id || '',
        productName: b.product_name,
        productSku: b.product_sku,
        sellingPrice: Number(b.selling_price) || 0,
        barcodeValue: b.barcode_value,
        barcodeType: (b.barcode_type as any) || 'EAN13',
        labelSize: b.label_size || '50x25mm',
        createdAt: b.created_at || new Date().toISOString(),
        updatedAt: b.updated_at || new Date().toISOString(),
      }));
      await db.barcodes.bulkPut(localBars);
    }

    // Pull Customers
    if (cloudCustomers.length > 0) {
      const localCusts: Customer[] = cloudCustomers.map((c) => ({
        id: c.id,
        brandId: resolvedSlug,
        name: c.name,
        phone: c.phone || '',
        email: c.email || undefined,
        address: c.address || undefined,
        creditLimit: Number(c.credit_limit) || 5000,
        storeCreditBalance: Number(c.current_balance) || 0,
        loyaltyPoints: c.loyalty_points || 0,
        createdAt: c.created_at || new Date().toISOString(),
      }));
      await db.customers.bulkPut(localCusts);
    }

    const prodCount = cloudProducts.length;
    const custCount = cloudCustomers.length;
    const barCount = cloudBarcodes.length;

    // Also hydrate remaining store entities into IndexedDB + durable SWR cache (non-destructive)
    await hydrateStoreForOffline(resolvedSlug).catch(() => {});

    return {
      success: true,
      message: `Cloud sync complete: ${prodCount} products, ${custCount} customers, ${barCount} barcodes loaded.`,
      counts: { products: prodCount, customers: custCount, barcodes: barCount },
    };
  } catch (err: any) {
    return { success: false, message: `Cloud pull failed: ${err?.message || 'Network error'}` };
  }
}

/**
 * Silently hydrates all store datasets (products, customers, invoices/orders, expenses,
 * shifts, suppliers, POs, promotions, held carts, barcodes, credit ledger) into IndexedDB
 * and durable SWR cache so every section works seamlessly offline and after F5 refreshes.
 * NEVER overwrites or deletes unsynced local records (syncedToCloud === false).
 */
export async function hydrateStoreForOffline(storeSlug: string): Promise<{ success: boolean; syncedEntities: number }> {
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { success: false, syncedEntities: 0 };
  }

  const slug = (storeSlug || '').trim().toLowerCase();
  let syncedEntities = 0;

  try {
    const [bootRes, barRes, invRes, expRes, shiftRes, supRes, poRes, ledgerRes] = await Promise.all([
      storeDataGet<any>('register_bootstrap').catch(() => null),
      storeDataGet<any>('barcodes').catch(() => null),
      storeDataGet<any>('invoices', { limit: '200' }).catch(() => null),
      storeDataGet<any>('expenses', { limit: '300' }).catch(() => null),
      storeDataGet<any>('shifts', { limit: '100' }).catch(() => null),
      storeDataGet<any>('suppliers', { limit: '200' }).catch(() => null),
      storeDataGet<any>('purchase_orders', { limit: '200' }).catch(() => null),
      storeDataGet<any>('customer_credit_ledger', { limit: '300' }).catch(() => null),
    ]);

    const resolvedSlug = String(bootRes?.business?.slug || slug || 'default').toLowerCase();

    if (bootRes?.success) {
      if (Array.isArray(bootRes.products)) {
        const localProds: Product[] = bootRes.products
          .filter((p: any) => p.is_active !== false)
          .map((p: any) => ({
            id: p.id,
            brandId: resolvedSlug,
            barcode: p.barcode,
            sku: p.sku || '',
            title: p.title,
            brand: p.brand_name || resolvedSlug,
            category: p.category_name || 'General',
            unit: (p.unit as any) || 'Pcs',
            costPrice: Number(p.cost_price) || 0,
            mrp: Number(p.mrp || p.selling_price) || 0,
            sellingPrice: Number(p.selling_price) || 0,
            taxRate: Number(p.tax_rate) || 5,
            stock: Number(p.stock) || 0,
            lowStockThreshold: Number(p.low_stock_threshold) || 10,
            image: p.image_url || undefined,
            isActive: true,
          }));
        if (localProds.length > 0) {
          await db.products.bulkPut(localProds).catch(() => {});
        }
        setCached(`products:${resolvedSlug}`, localProds);
        syncedEntities++;
      }

      if (Array.isArray(bootRes.customers)) {
        const localCusts: Customer[] = bootRes.customers.map((c: any) => ({
          id: c.id,
          brandId: resolvedSlug,
          name: c.name,
          phone: c.phone || '',
          email: c.email || undefined,
          address: c.address || undefined,
          creditLimit: Number(c.credit_limit) || 5000,
          storeCreditBalance: Number(c.current_balance) || 0,
          loyaltyPoints: Number(c.loyalty_points) || 0,
          createdAt: c.created_at || new Date().toISOString(),
        }));
        if (localCusts.length > 0) {
          await db.customers.bulkPut(localCusts).catch(() => {});
        }
        setCached(`crm_customers:${resolvedSlug}`, localCusts);
        syncedEntities++;
      }

      if (Array.isArray(bootRes.promotions)) {
        const localPromos = bootRes.promotions.map((pr: any) => ({
          id: pr.id,
          brandId: resolvedSlug,
          code: pr.code,
          title: pr.title || pr.code,
          promoType: pr.promo_type || 'PERCENTAGE',
          discountValue: Number(pr.discount_value) || 0,
          minCartValue: Number(pr.min_cart_value) || 0,
          buyQty: pr.buy_qty || undefined,
          getQty: pr.get_qty || undefined,
          isActive: pr.is_active !== false,
        }));
        if (localPromos.length > 0) {
          await db.promotions.bulkPut(localPromos as any).catch(() => {});
        }
        syncedEntities++;
      }
    }

    if (barRes?.success && Array.isArray(barRes.data)) {
      const localBars = barRes.data.map((b: any) => ({
        id: b.id,
        brandId: resolvedSlug,
        productId: b.product_id || '',
        productName: b.product_name,
        productSku: b.product_sku || '',
        sellingPrice: Number(b.selling_price) || 0,
        barcodeValue: b.barcode_value,
        barcodeType: (b.barcode_type as any) || 'EAN13',
        labelSize: b.label_size || '50x25mm',
        createdAt: b.created_at || new Date().toISOString(),
        updatedAt: b.updated_at || new Date().toISOString(),
      }));
      if (localBars.length > 0) {
        await db.barcodes.bulkPut(localBars).catch(() => {});
      }
      syncedEntities++;
    }

    if (invRes?.success && Array.isArray(invRes.data)) {
      const existingOrders = await db.orders.toArray().catch(() => []);
      const unsyncedOrders = existingOrders.filter((o: any) => o.syncedToCloud === false && (!o.brandId || o.brandId === resolvedSlug));
      const unsyncedNumbers = new Set(unsyncedOrders.map((o) => o.orderNumber));

      const cloudOrders: Order[] = invRes.data
        .filter((inv: any) => !unsyncedNumbers.has(inv.invoice_number))
        .map((inv: any) => ({
          id: inv.id,
          brandId: resolvedSlug,
          orderNumber: inv.invoice_number || inv.id.slice(0, 8),
          items: Array.isArray(inv.invoice_items)
            ? inv.invoice_items.map((ii: any) => ({
                productId: ii.product_id || ii.id,
                title: ii.product_title || 'Item',
                quantity: Number(ii.quantity || 1),
                unitPrice: Number(ii.unit_price || 0),
                discount: Number(ii.discount || 0),
                taxRate: Number(ii.tax_rate || 5),
                lineTotal: Number(ii.line_total || 0),
              }))
            : [],
          subtotal: Number(inv.subtotal || 0),
          discountAmount: Number(inv.discount_amount ?? inv.discount_total ?? 0),
          taxAmount: Number(inv.tax_amount ?? inv.tax_total ?? 0),
          grandTotal: Number(inv.grand_total || 0),
          paymentMethod: inv.payment_method || 'CASH',
          status: inv.order_status || inv.status || 'COMPLETED',
          customerId: inv.customer_id || undefined,
          customerName: inv.customer_name || undefined,
          customerPhone: inv.customer_phone || undefined,
          cashierId: inv.cashier_id || 'admin',
          cashierName: inv.cashier_name || 'Admin',
          createdAt: inv.created_at || new Date().toISOString(),
          syncedToCloud: true,
        }));
      if (cloudOrders.length > 0) {
        await db.orders.bulkPut(cloudOrders).catch(() => {});
      }
      setCached(`backoffice_orders:${resolvedSlug}`, [...unsyncedOrders, ...cloudOrders]);
      syncedEntities++;
    }

    if (expRes?.success && Array.isArray(expRes.data)) {
      const existingExp = await db.store_expenses.toArray().catch(() => []);
      const unsyncedExp = existingExp.filter((e: any) => e.syncedToCloud === false && (!e.brandId || e.brandId === resolvedSlug));

      const cloudExp: StoreExpense[] = expRes.data.map((e: any) => ({
        id: e.id,
        brandId: resolvedSlug,
        category: e.category || 'OTHER',
        amount: Number(e.amount || 0),
        notes: e.notes || e.title || '',
        paidByCashier: e.recorded_by || e.paid_by_cashier || 'Admin',
        createdAt: e.created_at || new Date().toISOString(),
        syncedToCloud: true,
      }));
      if (cloudExp.length > 0) {
        await db.store_expenses.bulkPut(cloudExp).catch(() => {});
      }
      setCached(`expenses:${resolvedSlug}`, [...unsyncedExp, ...cloudExp]);
      syncedEntities++;
    }

    if (shiftRes?.success && Array.isArray(shiftRes.data)) {
      const cloudShifts: ShiftSession[] = shiftRes.data.map((s: any) => ({
        id: s.id,
        brandId: resolvedSlug,
        shiftNumber: s.shift_number || 'Shift #01',
        cashierId: s.cashier_id || '',
        cashierName: s.cashier_name || 'Staff',
        openingFloat: Number(s.opening_cash ?? s.opening_float ?? 0),
        closingCash: s.closing_cash !== null && s.closing_cash !== undefined ? Number(s.closing_cash) : undefined,
        expectedCash: Number(s.expected_cash ?? 0),
        cashSales: Number(s.cash_sales ?? 0),
        cardSales: Number(s.card_sales ?? 0),
        upiSales: Number(s.upi_sales ?? 0),
        khataSales: Number(s.khata_sales ?? 0),
        totalSales: Number(s.total_sales ?? 0),
        payIns: Number(s.pay_ins ?? 0),
        payOuts: Number(s.pay_outs ?? 0),
        expensesTotal: Number(s.expenses_total ?? 0),
        status: s.status || 'OPEN',
        openedAt: s.opened_at || new Date().toISOString(),
        closedAt: s.closed_at || undefined,
      }));
      if (cloudShifts.length > 0) {
        await db.shifts.bulkPut(cloudShifts as any).catch(() => {});
      }
      syncedEntities++;
    }

    if (supRes?.success && Array.isArray(supRes.data)) {
      const cloudSups = supRes.data.map((s: any) => ({
        id: s.id,
        brandId: resolvedSlug,
        name: s.name,
        companyName: s.company_name || undefined,
        phone: s.phone || '',
        email: s.email || undefined,
        address: s.address || undefined,
        gstin: s.gstin || undefined,
        outstandingBalance: Number(s.outstanding_balance) || 0,
      }));
      if (cloudSups.length > 0) {
        await db.suppliers.bulkPut(cloudSups as any).catch(() => {});
      }
      syncedEntities++;
    }

    if (poRes?.success && Array.isArray(poRes.data)) {
      const cloudPos = poRes.data.map((po: any) => ({
        id: po.id,
        brandId: resolvedSlug,
        poNumber: po.po_number,
        supplierId: po.supplier_id,
        supplierName: po.supplier_name || '',
        items: Array.isArray(po.items) ? po.items : [],
        totalCost: Number(po.total_cost) || 0,
        status: po.status || 'ORDERED',
        createdAt: po.created_at || new Date().toISOString(),
      }));
      if (cloudPos.length > 0) {
        await db.purchase_orders.bulkPut(cloudPos as any).catch(() => {});
      }
      syncedEntities++;
    }

    if (ledgerRes?.success && Array.isArray(ledgerRes.data)) {
      const cloudLedger = ledgerRes.data.map((l: any) => ({
        id: l.id,
        brandId: resolvedSlug,
        customerId: l.customer_id,
        type: l.type,
        amount: Number(l.amount) || 0,
        orderId: l.order_id || undefined,
        balanceAfter: Number(l.balance_after) || 0,
        notes: l.notes || '',
        createdAt: l.created_at || new Date().toISOString(),
      }));
      if (cloudLedger.length > 0) {
        await db.customer_credit_ledger.bulkPut(cloudLedger as any).catch(() => {});
      }
      syncedEntities++;
    }

    return { success: syncedEntities > 0, syncedEntities };
  } catch {
    return { success: false, syncedEntities };
  }
}

/**
 * Syncs pending local transactions (Orders, Expenses, and queued offline mutations)
 * through authenticated `/api/store/data` RPCs (works with or without SUPABASE_SERVICE_ROLE_KEY).
 */
export async function syncPendingTransactions(storeId: string): Promise<{
  success: boolean;
  syncedCount: number;
  message: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      success: false,
      syncedCount: 0,
      message: 'Network is offline. Transactions remain securely queued in local IndexedDB.',
    };
  }

  try {
    const [allOrders, allExpenses, allQueue] = await Promise.all([
      db.orders.toArray(),
      db.store_expenses.toArray(),
      db.sync_queue ? db.sync_queue.where('status').equals('PENDING').sortBy('createdAt').catch(() => []) : Promise.resolve([]),
    ]);

    const pendingOrders = (storeId ? allOrders.filter((o) => !o.brandId || o.brandId === storeId) : allOrders).filter(
      (o: any) => o.syncedToCloud === false
    );
    const pendingExpenses = (storeId ? allExpenses.filter((e) => !e.brandId || e.brandId === storeId) : allExpenses).filter(
      (e: any) => e.syncedToCloud === false
    );
    const pendingQueue = storeId ? allQueue.filter((q) => !q.brandId || q.brandId === storeId) : allQueue;

    const totalPending = pendingOrders.length + pendingExpenses.length + pendingQueue.length;
    if (totalPending === 0) {
      return {
        success: true,
        syncedCount: 0,
        message: 'All local records and transactions are already synchronized with Cloud.',
      };
    }

    let synced = 0;
    let authBlocked = false;

    // 1. Sync pending Orders idempotently via rpc_store_data_mutate ('invoices'/'checkout')
    for (const order of pendingOrders) {
      const itemsPayload = (order.items || []).map((item) => ({
        product_id: isUuid(item.productId) ? item.productId : '',
        title: item.title || 'Item',
        quantity: Math.max(1, Number(item.quantity) || 1),
        unit_price: Number(item.unitPrice) || 0,
        discount: Number(item.discount) || 0,
        tax_rate: Number(item.taxRate) || 5,
        line_total: Number(item.lineTotal) || 0,
        barcode: item.barcode || null,
        notes: null,
      }));

      const res = await storeDataMutate<any>('invoices', 'checkout', {
        invoiceNumber: order.orderNumber,
        idempotencyKey: order.orderNumber,
        customerId: isUuid(order.customerId) ? order.customerId : undefined,
        customerName: order.customerName || undefined,
        customerPhone: order.customerPhone || undefined,
        shiftId: isUuid(order.shiftId) ? order.shiftId : undefined,
        subtotal: Number(order.subtotal) || 0,
        discountAmount: Number(order.discountAmount) || 0,
        taxAmount: Number(order.taxAmount) || 0,
        donationAmount: Number((order as any).donationAmount) || 0,
        grandTotal: Number(order.grandTotal) || 0,
        paymentMethod: order.paymentMethod || 'CASH',
        cashTendered: order.cashTendered,
        changeDue: order.changeDue,
        cardRefCode: order.cardRefCode,
        upiRef: order.upiRef,
        splitDetails: order.splitDetails,
        notes: order.notes,
        items: itemsPayload,
      });

      if (res.ok) {
        await db.orders.update(order.id, { syncedToCloud: true } as any).catch(() => {});
        synced++;
      } else if (res.status === 401) {
        authBlocked = true;
        break;
      }
    }

    // 2. Sync pending Expenses via rpc_store_data_mutate ('expenses'/'create')
    if (!authBlocked) {
      for (const exp of pendingExpenses) {
        const res = await storeDataMutate<any>('expenses', 'create', {
          title: exp.notes || exp.category || 'Store Expense',
          category: exp.category || 'OPERATIONS',
          amount: Number(exp.amount) || 0,
          paymentMethod: 'CASH',
          notes: exp.notes || '',
          recordedBy: exp.paidByCashier || 'Staff',
          shiftId: isUuid(exp.shiftId) ? exp.shiftId : undefined,
        });

        if (res.ok) {
          if (res.data?.id && res.data.id !== exp.id) {
            await db.store_expenses.delete(exp.id).catch(() => {});
            await db.store_expenses
              .put({ ...exp, id: res.data.id, syncedToCloud: true } as any)
              .catch(() => {});
          } else {
            await db.store_expenses.update(exp.id, { syncedToCloud: true } as any).catch(() => {});
          }
          synced++;
        } else if (res.status === 401) {
          authBlocked = true;
          break;
        }
      }
    }

    // 3. Replay generic FIFO offline mutation queue
    if (!authBlocked && pendingQueue.length > 0) {
      for (const item of pendingQueue) {
        const res = await storeDataMutate<any>(item.entity, item.action, item.payload);
        if (res.ok) {
          await db.sync_queue.delete(item.id).catch(() => {});
          synced++;
        } else if (res.status === 401) {
          authBlocked = true;
          break;
        } else if (!res.offline) {
          const nextAttempts = (item.attempts || 0) + 1;
          await db.sync_queue
            .update(item.id, {
              attempts: nextAttempts,
              lastError: res.error || 'Sync failed',
              status: nextAttempts >= 5 ? 'FAILED' : 'PENDING',
            })
            .catch(() => {});
        }
      }
    }

    const logEntry = {
      timestamp: new Date().toISOString(),
      status: synced > 0 ? ('SUCCESS' as const) : ('FAILED' as const),
      details: authBlocked
        ? `Session expired — synced ${synced} of ${totalPending}. Please sign in to finish syncing.`
        : `Synchronized ${synced} of ${totalPending} offline change(s) to Cloud.`,
    };

    try {
      const key = `${SYNC_HISTORY_KEY}_${storeId || 'default'}`;
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      localStorage.setItem(key, JSON.stringify([logEntry, ...existing].slice(0, 10)));
    } catch {}

    return {
      success: synced > 0 || totalPending === 0,
      syncedCount: synced,
      message: logEntry.details,
    };
  } catch (err: any) {
    return {
      success: false,
      syncedCount: 0,
      message: `Synchronization error: ${err?.message || 'Failed connecting to Cloud'}`,
    };
  }
}

/**
 * Pushes a newly created/edited product to Supabase Cloud via authenticated server API
 */
export async function pushProductToCloud(_storeSlug: string, product: Product): Promise<boolean> {
  const res = await storeDataMutate('products', 'upsert', {
    id: isUuid(product.id) ? product.id : undefined,
    barcode: product.barcode,
    sku: product.sku,
    title: product.title,
    brandName: product.brand || '',
    categoryName: product.category || 'General',
    unit: product.unit || 'pcs',
    costPrice: product.costPrice,
    mrp: product.mrp,
    sellingPrice: product.sellingPrice,
    taxRate: product.taxRate,
    stock: product.stock,
    lowStockThreshold: product.lowStockThreshold,
    imageUrl: product.image || null,
    isActive: product.isActive,
  });
  return res.ok;
}

/**
 * Pushes a newly created/edited customer to Supabase Cloud via authenticated server API
 */
export async function pushCustomerToCloud(_storeSlug: string, customer: Customer): Promise<boolean> {
  const res = await storeDataMutate('customers', 'upsert', {
    id: isUuid(customer.id) ? customer.id : undefined,
    name: customer.name,
    phone: customer.phone,
    email: customer.email || '',
    address: customer.address || '',
    creditLimit: customer.creditLimit,
    currentBalance: customer.storeCreditBalance,
    loyaltyPoints: customer.loyaltyPoints,
  });
  return res.ok;
}
