import { db } from '@/db/posDb';
import {
  BarcodePrintBatch,
  BarcodePrintLogSummary,
  BarcodeTemplate,
  BatchItemSnapshot,
  BatchProductChange,
  ExportType,
  LabelLayoutConfig,
  PaperFormatType,
  StudioDashboardStats,
  StudioProduct,
} from './types';
import { StudioBarcodeFormat } from '@/utils/barcodeUtils';

export interface DashboardPayload {
  store: { id: string; slug: string; name: string; currency: string };
  stats: StudioDashboardStats;
  recentBatches: BarcodePrintBatch[];
  recentLogs: BarcodePrintLogSummary[];
  templates: BarcodeTemplate[];
  source: 'supabase' | 'offline';
}

export interface ProductsPayload {
  products: StudioProduct[];
  categories: string[];
  brands: string[];
  source: 'supabase' | 'offline';
}

export interface CheckBatchChangesPayload {
  batch: {
    id: string;
    batchName: string;
    formatType: PaperFormatType;
    paperDimensions: string;
    templateId?: string | null;
    templateName?: string | null;
    settings: LabelLayoutConfig;
    createdAt: string;
  };
  hasChanges: boolean;
  changes: BatchProductChange[];
  resolvedItems: BatchItemSnapshot[];
}

async function safeJson(res: Response) {
  return res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
}

export async function fetchStudioDashboard(fallbackStoreSlug?: string): Promise<DashboardPayload> {
  const res = await fetch('/api/barcode-studio/dashboard', { cache: 'no-store' });
  if (res.ok) {
    const data = await safeJson(res);
    if (data?.success) {
      return {
        store: data.store,
        stats: data.stats,
        recentBatches: data.recentBatches || [],
        recentLogs: data.recentLogs || [],
        templates: data.templates || [],
        source: 'supabase',
      };
    }
  }

  // If strictly unauthenticated (401), surface the auth requirement directly rather than faking data
  if (res.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  // Offline / transient network fallback: read real local IndexedDB records only (never mock data)
  const slug = fallbackStoreSlug || '';
  const [prods, logs] = await Promise.all([
    slug ? db.products.where('brandId').equals(slug).toArray() : db.products.toArray(),
    slug ? db.barcode_prints.where('brandId').equals(slug).reverse().sortBy('printedAt') : db.barcode_prints.reverse().sortBy('printedAt'),
  ]);

  return {
    store: { id: slug, slug, name: slug || 'Store', currency: '₹' },
    stats: {
      totalLabelsGenerated: logs.reduce((s, l) => s + (l.labelCount || 0), 0),
      totalBatches: 0,
      totalProducts: prods.length,
      productsWithBarcode: prods.filter((p) => Boolean(p.barcode && p.barcode.trim())).length,
      productsMissingBarcode: prods.filter((p) => !p.barcode || !p.barcode.trim()).length,
      templateCount: 0,
    },
    recentBatches: [],
    recentLogs: logs.slice(0, 12).map((l) => ({
      id: l.id,
      productName: l.productName,
      barcodeValue: l.barcodeValue,
      labelCount: l.labelCount,
      labelSize: l.labelSize,
      exportType: 'PRINT',
      paperFormat: l.labelSize.includes('A4') ? 'A4_SHEET' : 'THERMAL_ROLL',
      dimensionsLabel: l.labelSize,
      printedBy: 'Local Cache',
      printedAt: l.printedAt,
    })),
    templates: [],
    source: 'offline',
  };
}

export async function fetchStudioProducts(fallbackStoreSlug?: string): Promise<ProductsPayload> {
  const res = await fetch('/api/barcode-studio/products', { cache: 'no-store' });
  if (res.ok) {
    const data = await safeJson(res);
    if (data?.success) {
      return {
        products: data.products || [],
        categories: data.categories || [],
        brands: data.brands || [],
        source: 'supabase',
      };
    }
  }

  if (res.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  // Offline local IndexedDB fallback (read-only)
  const slug = fallbackStoreSlug || '';
  const localProds = slug ? await db.products.where('brandId').equals(slug).toArray() : await db.products.toArray();
  const mapped: StudioProduct[] = localProds.map((p) => ({
    id: p.id,
    title: p.title,
    sku: p.sku,
    barcode: p.barcode || '',
    category: (p.category || '').trim() || 'General',
    brand: (p.brand || '').trim(),
    unit: p.unit || 'Pcs',
    sellingPrice: Number(p.sellingPrice || 0),
    mrp: Number(p.mrp ?? p.sellingPrice ?? 0),
    stock: Number(p.stock || 0),
    isActive: Boolean(p.isActive),
  }));

  return {
    products: mapped,
    categories: Array.from(new Set(mapped.map((p) => p.category))).sort(),
    brands: Array.from(new Set(mapped.map((p) => p.brand).filter(Boolean))).sort(),
    source: 'offline',
  };
}

export async function createTemplate(payload: {
  name: string;
  description?: string;
  formatType: PaperFormatType;
  isDefault?: boolean;
  config: LabelLayoutConfig;
}): Promise<BarcodeTemplate> {
  const res = await fetch('/api/barcode-studio/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'CREATE', payload }),
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to save template.');
  return data.template;
}

export async function updateTemplate(
  id: string,
  payload: {
    name?: string;
    description?: string;
    formatType?: PaperFormatType;
    isDefault?: boolean;
    config?: LabelLayoutConfig;
  }
): Promise<BarcodeTemplate> {
  const res = await fetch('/api/barcode-studio/templates', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, payload }),
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to update template.');
  return data.template;
}

export async function duplicateTemplate(templateId: string): Promise<BarcodeTemplate> {
  const res = await fetch('/api/barcode-studio/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'DUPLICATE', templateId }),
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to duplicate template.');
  return data.template;
}

export async function setDefaultTemplate(templateId: string): Promise<void> {
  const res = await fetch('/api/barcode-studio/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'SET_DEFAULT', templateId }),
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to set default template.');
}

export async function deleteTemplate(templateId: string): Promise<void> {
  const res = await fetch(`/api/barcode-studio/templates?id=${encodeURIComponent(templateId)}`, {
    method: 'DELETE',
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to delete template.');
}

export async function restoreDefaultTemplates(): Promise<BarcodeTemplate[]> {
  const res = await fetch('/api/barcode-studio/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'RESTORE_DEFAULTS' }),
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to restore starter templates.');
  return data.templates || [];
}

export async function fetchPrintBatches(limit = 60): Promise<BarcodePrintBatch[]> {
  const res = await fetch(`/api/barcode-studio/batches?limit=${limit}`, { cache: 'no-store' });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'Failed to load print history.');
  return data.batches || [];
}

export async function recordPrintBatch(payload: {
  batchName: string;
  formatType: PaperFormatType;
  paperDimensions: string;
  exportType: ExportType;
  totalLabels: number;
  totalProducts: number;
  estimatedPages: number;
  templateId?: string | null;
  templateName?: string | null;
  settings: LabelLayoutConfig;
  itemsSnapshot: BatchItemSnapshot[];
  status?: 'COMPLETED' | 'CANCELLED' | 'FAILED';
}): Promise<BarcodePrintBatch | null> {
  const res = await fetch('/api/barcode-studio/batches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Could not record print batch history.');
  }
  return data.batch || null;
}

export async function checkBatchProductChanges(batchId: string): Promise<CheckBatchChangesPayload> {
  const res = await fetch(`/api/barcode-studio/batches/${encodeURIComponent(batchId)}`, {
    method: 'POST',
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Failed to check product updates for this batch.');
  }
  return {
    batch: data.batch,
    hasChanges: Boolean(data.hasChanges),
    changes: data.changes || [],
    resolvedItems: data.resolvedItems || [],
  };
}

export async function deletePrintBatch(batchId: string): Promise<void> {
  const res = await fetch(`/api/barcode-studio/batches?id=${encodeURIComponent(batchId)}`, {
    method: 'DELETE',
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Failed to delete batch.');
  }
}

export async function assignSingleProductBarcode(payload: {
  productId: string;
  barcodeValue: string;
  barcodeType: StudioBarcodeFormat;
}): Promise<StudioProduct> {
  const res = await fetch('/api/barcode-studio/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await safeJson(res);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Failed to save product barcode.');
  }
  return data.product;
}
