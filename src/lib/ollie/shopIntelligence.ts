import type { SupabaseClient } from '@supabase/supabase-js';
import type { StaffPermission } from '@/types/pos';

export interface ShopIntelligenceContext {
  shopName: string;
  shopSlug?: string;
  currency: string;
  storeType: string;
  businessCategory?: string | null;
  outletName?: string | null;
  userFullName?: string | null;
  userRegisteredId?: string | null;
  userRole: string;
  canViewFinancialReports: boolean;
  canViewInventory: boolean;
  totalCustomers?: number;
  salesSummary?: {
    today: { total: number; count: number };
    yesterday: { total: number; count: number };
    last7Days: { total: number; count: number };
    thisMonth: { total: number; count: number };
    pendingOrders?: { total: number; count: number };
    topProductsLast7Days: Array<{ title: string; quantity: number; revenue: number }>;
    recentInvoices: Array<{
      invoice_number: string;
      grand_total: number;
      payment_method: string;
      order_status: string;
      payment_status?: string;
      created_at: string;
    }>;
  } | null;
  inventorySummary?: {
    totalActiveProducts: number;
    outOfStock: Array<{ title: string; sku: string | null; barcode: string | null; stock: number }>;
    lowStock: Array<{
      title: string;
      sku: string | null;
      barcode: string | null;
      stock: number;
      low_stock_threshold: number;
    }>;
    matchedProducts: Array<{
      title: string;
      category_name: string | null;
      barcode: string | null;
      sku: string | null;
      selling_price: number;
      mrp: number | null;
      stock: number;
      low_stock_threshold: number | null;
    }>;
    catalogSample?: Array<{
      title: string;
      category_name: string | null;
      selling_price: number;
      stock: number;
    }>;
  } | null;
}

export async function gatherShopIntelligenceByToken(params: {
  supabase: SupabaseClient;
  sessionToken: string;
  userQuery: string;
}): Promise<{ ok: true; intel: ShopIntelligenceContext } | { ok: false; code: string; error: string }> {
  const { supabase, sessionToken, userQuery } = params;

  const { data, error } = await (supabase as any).rpc('rpc_ollie_get_shop_intelligence', {
    p_session_token: sessionToken,
    p_query: userQuery,
  });

  if (error) {
    return {
      ok: false,
      code: 'DB_ERROR',
      error: 'Failed to retrieve verified shop data from Supabase.',
    };
  }

  if (!data?.success || !data?.intelligence) {
    return {
      ok: false,
      code: data?.code || 'SESSION_EXPIRED',
      error: data?.error || 'Your session has expired. Please enter your registered ID again.',
    };
  }

  return {
    ok: true,
    intel: data.intelligence as ShopIntelligenceContext,
  };
}

function hasAnyPerm(perms: StaffPermission[], required: StaffPermission[]): boolean {
  if (perms.includes('all')) return true;
  return required.some((p) => perms.includes(p));
}

export async function gatherShopIntelligence(params: {
  supabase: SupabaseClient;
  businessId: string;
  isAdmin: boolean;
  permissions: StaffPermission[];
  userQuery: string;
}): Promise<ShopIntelligenceContext> {
  const { supabase, businessId, isAdmin, permissions, userQuery } = params;

  const canViewFinancialReports =
    isAdmin || hasAnyPerm(permissions, ['view_order_history', 'manage_orders']);
  const canViewInventory =
    isAdmin ||
    hasAnyPerm(permissions, [
      'inventory_view',
      'inventory_edit',
      'manage_inventory',
      'pos_billing',
      'view_orders',
      'manage_orders',
    ]);

  const { data: biz } = await supabase
    .from('businesses')
    .select('name, slug, currency, store_type, business_category')
    .eq('id', businessId)
    .maybeSingle();

  const ctx: ShopIntelligenceContext = {
    shopName: biz?.name || 'Your Shop',
    shopSlug: biz?.slug,
    currency: biz?.currency || '₹',
    storeType: biz?.store_type || 'RETAIL',
    businessCategory: biz?.business_category || null,
    userRole: isAdmin ? 'STORE_ADMIN' : 'STORE_STAFF',
    canViewFinancialReports,
    canViewInventory,
  };

  if (canViewFinancialReports) {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    const startOf7Days = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const earliest = startOfMonth < startOf7Days ? startOfMonth : startOf7Days;

    const [{ data: invoices }, { data: recentItems }] = await Promise.all([
      supabase
        .from('invoices')
        .select('id, invoice_number, grand_total, payment_method, order_status, created_at')
        .eq('business_id', businessId)
        .gte('created_at', earliest.toISOString())
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase
        .from('invoice_items')
        .select('product_title, quantity, line_total, created_at')
        .eq('business_id', businessId)
        .gte('created_at', startOf7Days.toISOString())
        .limit(1500),
    ]);

    const invList = (invoices || []).filter((i) => i.order_status !== 'CANCELLED' && i.order_status !== 'REFUNDED');
    const sumRange = (from: Date, to?: Date) => {
      const matched = invList.filter((i) => {
        const d = new Date(i.created_at);
        return d >= from && (!to || d < to);
      });
      return {
        total: Math.round(matched.reduce((acc, i) => acc + Number(i.grand_total || 0), 0) * 100) / 100,
        count: matched.length,
      };
    };

    const productPerf = new Map<string, { title: string; quantity: number; revenue: number }>();
    for (const item of recentItems || []) {
      const key = item.product_title || 'Unknown';
      const cur = productPerf.get(key) || { title: key, quantity: 0, revenue: 0 };
      cur.quantity += Number(item.quantity || 0);
      cur.revenue += Number(item.line_total || 0);
      productPerf.set(key, cur);
    }

    ctx.salesSummary = {
      today: sumRange(startOfToday),
      yesterday: sumRange(startOfYesterday, startOfToday),
      last7Days: sumRange(startOf7Days),
      thisMonth: sumRange(startOfMonth),
      topProductsLast7Days: Array.from(productPerf.values())
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 8)
        .map((p) => ({ ...p, revenue: Math.round(p.revenue * 100) / 100 })),
      recentInvoices: invList.slice(0, 8).map((i) => ({
        invoice_number: i.invoice_number,
        grand_total: Number(i.grand_total || 0),
        payment_method: i.payment_method,
        order_status: i.order_status,
        created_at: i.created_at,
      })),
    };
  }

  if (canViewInventory) {
    const { data: products } = await supabase
      .from('products')
      .select('title, category_name, barcode, sku, selling_price, mrp, stock, low_stock_threshold, is_active')
      .eq('business_id', businessId)
      .eq('is_active', true)
      .order('stock', { ascending: true })
      .limit(500);

    const activeProducts = products || [];
    const tokens = userQuery
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ''))
      .filter((t) => t.length >= 3);

    ctx.inventorySummary = {
      totalActiveProducts: activeProducts.length,
      outOfStock: activeProducts
        .filter((p) => Number(p.stock || 0) <= 0)
        .slice(0, 15)
        .map((p) => ({ title: p.title, sku: p.sku, barcode: p.barcode, stock: Number(p.stock || 0) })),
      lowStock: activeProducts
        .filter((p) => {
          const s = Number(p.stock || 0);
          const thresh = Number(p.low_stock_threshold ?? 5);
          return s > 0 && s <= thresh;
        })
        .slice(0, 15)
        .map((p) => ({
          title: p.title,
          sku: p.sku,
          barcode: p.barcode,
          stock: Number(p.stock || 0),
          low_stock_threshold: Number(p.low_stock_threshold ?? 5),
        })),
      matchedProducts:
        tokens.length > 0
          ? activeProducts
              .filter((p) => {
                const hay = `${p.title} ${p.barcode || ''} ${p.sku || ''} ${p.category_name || ''}`.toLowerCase();
                return tokens.some((tok) => hay.includes(tok));
              })
              .slice(0, 10)
              .map((p) => ({
                title: p.title,
                category_name: p.category_name,
                barcode: p.barcode,
                sku: p.sku,
                selling_price: Number(p.selling_price || 0),
                mrp: p.mrp !== null ? Number(p.mrp) : null,
                stock: Number(p.stock || 0),
                low_stock_threshold: p.low_stock_threshold,
              }))
          : [],
    };
  }

  return ctx;
}
