'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BarcodePrintBatch,
  BarcodePrintLogSummary,
  BarcodeTemplate,
  BatchItemSnapshot,
  BatchProductChange,
  DEFAULT_A4_CONFIG,
  DEFAULT_THERMAL_CONFIG,
  ExportType,
  LabelLayoutConfig,
  StudioDashboardStats,
  StudioProduct,
  normalizeLayoutConfig,
} from '@/lib/barcode-studio/types';
import {
  buildBatchItemSnapshots,
  calculateLayoutMetrics,
  expandItemsToLabels,
  generateDefaultBatchName,
} from '@/lib/barcode-studio/layoutEngine';
import {
  ExportProgress,
  generateBatchPdfBlob,
  generateBatchZipBlob,
  renderSheetOrRollPngBlob,
  renderSingleLabelPngBlob,
  triggerBlobDownload,
  triggerBrowserPrint,
} from '@/lib/barcode-studio/renderEngine';
import {
  createTemplate,
  fetchStudioDashboard,
  fetchStudioProducts,
  recordPrintBatch,
} from '@/lib/barcode-studio/apiClient';
import { sanitizeFilename } from '@/utils/barcodeUtils';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { getCached, setCached, isCacheFresh } from '@/lib/clientCache';
import { FormatSelectorCards } from './FormatSelectorCards';
import { ProductSelectionPanel } from './ProductSelectionPanel';
import { LabelSettingsPanel } from './LabelSettingsPanel';
import { LivePrintPreview } from './LivePrintPreview';
import { TemplatesPanel } from './TemplatesPanel';
import { PrintHistoryPanel } from './PrintHistoryPanel';
import { SingleBarcodeAssignModal } from './SingleBarcodeAssignModal';
import {
  AlertTriangle,
  Barcode,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  History,
  LayoutTemplate,
  Loader2,
  Lock,
  Printer,
  Receipt,
  RefreshCw,
  Sparkles,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';

interface BarcodeStudioShellProps {
  storeSlugOverride?: string;
}

type StudioSection = 'generate' | 'templates' | 'history';

export function BarcodeStudioShell({ storeSlugOverride }: BarcodeStudioShellProps) {
  const { isAdmin, canManageBarcodeProducts, activeBrandId } = useRoleAccess();
  const effectiveSlug = storeSlugOverride || activeBrandId || '';

  const studioCacheKey = `barcode_studio:${effectiveSlug || 'default'}`;
  const initialStudioCache = getCached<{
    storeName: string;
    currency: string;
    stats: StudioDashboardStats;
    templates: BarcodeTemplate[];
    recentBatches: BarcodePrintBatch[];
    recentLogs: BarcodePrintLogSummary[];
    products: StudioProduct[];
    categories: string[];
    brands: string[];
  }>(studioCacheKey)?.data;

  const [activeSection, setActiveSection] = useState<StudioSection>('generate');
  const [loading, setLoading] = useState(!initialStudioCache);
  const [authRequired, setAuthRequired] = useState(false);
  const [dataSource, setDataSource] = useState<'supabase' | 'offline'>('supabase');
  const [storeName, setStoreName] = useState(initialStudioCache?.storeName || '');
  const [currency, setCurrency] = useState(initialStudioCache?.currency || '₹');

  const [stats, setStats] = useState<StudioDashboardStats>(
    initialStudioCache?.stats || {
      totalLabelsGenerated: 0,
      totalBatches: 0,
      totalProducts: 0,
      productsWithBarcode: 0,
      productsMissingBarcode: 0,
      templateCount: 0,
    }
  );
  const [products, setProducts] = useState<StudioProduct[]>(initialStudioCache?.products || []);
  const [categories, setCategories] = useState<string[]>(initialStudioCache?.categories || []);
  const [brands, setBrands] = useState<string[]>(initialStudioCache?.brands || []);
  const [templates, setTemplates] = useState<BarcodeTemplate[]>(initialStudioCache?.templates || []);
  const [batches, setBatches] = useState<BarcodePrintBatch[]>(initialStudioCache?.recentBatches || []);
  const [recentLogs, setRecentLogs] = useState<BarcodePrintLogSummary[]>(initialStudioCache?.recentLogs || []);

  // Active Generator State
  const [config, setConfig] = useState<LabelLayoutConfig>(DEFAULT_THERMAL_CONFIG);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [batchName, setBatchName] = useState('');
  const [regenNotice, setRegenNotice] = useState<BatchProductChange[] | null>(null);

  // Modals & UI feedback
  const [assigningProduct, setAssigningProduct] = useState<StudioProduct | null>(null);
  const [saveTplModalOpen, setSaveTplModalOpen] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplDefault, setNewTplDefault] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);

  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const generatorAnchorRef = useRef<HTMLDivElement>(null);
  const initializedDefaultsRef = useRef(false);

  const showNotice = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setNotice({ text, tone });
    setTimeout(() => {
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    const cacheKey = `barcode_studio:${effectiveSlug || 'default'}`;
    const hasCache = Boolean(getCached(cacheKey)?.data);
    if (!silent && !hasCache) setLoading(true);
    try {
      const [dash, prodRes] = await Promise.all([
        fetchStudioDashboard(effectiveSlug),
        fetchStudioProducts(effectiveSlug),
      ]);

      setAuthRequired(false);
      setDataSource(dash.source === 'supabase' && prodRes.source === 'supabase' ? 'supabase' : 'offline');
      setStoreName(dash.store.name);
      setCurrency(dash.store.currency || '₹');
      setStats(dash.stats);
      setTemplates(dash.templates);
      setBatches(dash.recentBatches);
      setRecentLogs(dash.recentLogs);
      setProducts(prodRes.products);
      setCategories(prodRes.categories);
      setBrands(prodRes.brands);
      setCached(cacheKey, {
        storeName: dash.store.name,
        currency: dash.store.currency || '₹',
        stats: dash.stats,
        templates: dash.templates,
        recentBatches: dash.recentBatches,
        recentLogs: dash.recentLogs,
        products: prodRes.products,
        categories: prodRes.categories,
        brands: prodRes.brands,
      });

      // Apply store default template on initial load
      if (!initializedDefaultsRef.current && dash.templates.length > 0) {
        const def = dash.templates.find((t) => t.isDefault) || dash.templates[0];
        if (def) {
          setConfig(normalizeLayoutConfig({ ...def.config, formatType: def.formatType }));
          setActiveTemplateId(def.id);
        }
        initializedDefaultsRef.current = true;
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthRequired(true);
      } else {
        showNotice(err instanceof Error ? err.message : 'Failed to load Barcode Studio data.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [effectiveSlug, showNotice]);

  useEffect(() => {
    const cacheKey = `barcode_studio:${effectiveSlug || 'default'}`;
    if (isCacheFresh(cacheKey, 30_000)) {
      setLoading(false);
      return;
    }
    loadAll(Boolean(getCached(cacheKey)?.data));
  }, [loadAll, effectiveSlug]);

  const productHints = useMemo(() => {
    const map = new Map<string, string | null | undefined>();
    for (const p of products) map.set(p.id, p.barcodeType);
    return map;
  }, [products]);

  const selectedSnapshots = useMemo(
    () => buildBatchItemSnapshots(products, selectedIds, quantities, config),
    [products, selectedIds, quantities, config]
  );

  const totalLabels = useMemo(
    () => selectedSnapshots.reduce((s, it) => s + Math.max(1, it.quantity), 0),
    [selectedSnapshots]
  );

  const metrics = useMemo(() => calculateLayoutMetrics(config, totalLabels), [config, totalLabels]);

  const updateConfig = (patch: Partial<LabelLayoutConfig>) => {
    setConfig((prev) => normalizeLayoutConfig({ ...prev, ...patch }));
  };

  const handleToggleProduct = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (!quantities[id]) setQuantities((q) => ({ ...q, [id]: 1 }));
      return [...prev, id];
    });
  };

  const handleQuantityChange = (id: string, qty: number) => {
    setQuantities((prev) => ({ ...prev, [id]: qty }));
  };

  const handleApplyBulkQuantity = (qty: number) => {
    setQuantities((prev) => {
      const next = { ...prev };
      for (const id of selectedIds) next[id] = qty;
      return next;
    });
    showNotice(`Set quantity to ${qty} for ${selectedIds.length} selected product(s).`);
  };

  const handleApplyTemplate = (tpl: BarcodeTemplate) => {
    setConfig(normalizeLayoutConfig({ ...tpl.config, formatType: tpl.formatType }));
    setActiveTemplateId(tpl.id);
    setActiveSection('generate');
    showNotice(`Applied template "${tpl.name}".`);
    generatorAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleQuickShortcut = (mode: 'A4_SHEET' | 'THERMAL_ROLL' | 'QUICK') => {
    setActiveSection('generate');
    if (mode === 'A4_SHEET') {
      const def = templates.find((t) => t.formatType === 'A4_SHEET' && t.isDefault);
      if (def) {
        setConfig(normalizeLayoutConfig({ ...def.config, formatType: 'A4_SHEET' }));
        setActiveTemplateId(def.id);
      } else {
        setConfig(DEFAULT_A4_CONFIG);
        setActiveTemplateId(null);
      }
    } else if (mode === 'THERMAL_ROLL') {
      const def = templates.find((t) => t.formatType === 'THERMAL_ROLL' && t.isDefault);
      if (def) {
        setConfig(normalizeLayoutConfig({ ...def.config, formatType: 'THERMAL_ROLL' }));
        setActiveTemplateId(def.id);
      } else {
        setConfig(DEFAULT_THERMAL_CONFIG);
        setActiveTemplateId(null);
      }
    } else if (selectedIds.length === 0 && products.length > 0) {
      const firstValid = products.find((p) => p.barcode && p.barcode.trim()) || products[0];
      setSelectedIds([firstValid.id]);
      setQuantities((q) => ({ ...q, [firstValid.id]: q[firstValid.id] || 1 }));
    }
    setTimeout(() => generatorAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const recordBatchSafely = async (exportType: ExportType, items: BatchItemSnapshot[]) => {
    if (dataSource !== 'supabase') return;
    try {
      const activeTpl = templates.find((t) => t.id === activeTemplateId) || null;
      const computedName = batchName.trim() || (exportType === 'TEST_PRINT' ? `Test Label • ${items[0]?.productName || 'Sample'}` : generateDefaultBatchName(items, config));
      const countLabels = exportType === 'TEST_PRINT' ? 1 : items.reduce((s, it) => s + Math.max(1, it.quantity), 0);
      await recordPrintBatch({
        batchName: computedName,
        formatType: config.formatType,
        paperDimensions: metrics.dimensionsSummary,
        exportType,
        totalLabels: countLabels,
        totalProducts: exportType === 'TEST_PRINT' ? 1 : items.length,
        estimatedPages: exportType === 'TEST_PRINT' ? 1 : metrics.estimatedPages,
        templateId: activeTpl?.id || null,
        templateName: activeTpl?.name || null,
        settings: config,
        itemsSnapshot: exportType === 'TEST_PRINT' ? items.slice(0, 1).map((x) => ({ ...x, quantity: 1 })) : items,
        status: 'COMPLETED',
      });
      await loadAll(true);
    } catch (err) {
      console.warn('Batch history log notice:', err);
    }
  };

  const handleTestPrint = async () => {
    if (selectedSnapshots.length === 0) return;
    try {
      // Strictly prints ONE sample label only — never accidentally prints the entire batch!
      const singleSample = [{ ...selectedSnapshots[0], quantity: 1 }];
      await triggerBrowserPrint(singleSample, config, currency, {
        isTestPrint: true,
        productHints,
      });
      await recordBatchSafely('TEST_PRINT', singleSample);
      showNotice(`Test label opened for "${singleSample[0].productName}" (1 label only).`);
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Test print failed.', 'error');
    }
  };

  const handleExport = async (type: ExportType, pageIndex = 0) => {
    if (selectedSnapshots.length === 0) return;

    const controller = new AbortController();
    exportAbortRef.current = controller;

    const safePrefix = sanitizeFilename(batchName.trim() || storeName || 'oursell-barcodes', 40);

    try {
      if (type === 'PRINT') {
        await triggerBrowserPrint(selectedSnapshots, config, currency, {
          isTestPrint: false,
          productHints,
        });
        await recordBatchSafely('PRINT', selectedSnapshots);
        showNotice(`Direct print dialog opened for ${totalLabels} label(s).`);
        return;
      }

      if (type === 'PDF') {
        setExportProgress({ phase: 'Preparing vector PDF', processed: 0, total: totalLabels, percent: 2 });
        const blob = await generateBatchPdfBlob(selectedSnapshots, config, currency, {
          dpi: config.exportDpi,
          signal: controller.signal,
          onProgress: setExportProgress,
          batchName,
          productHints,
        });
        triggerBlobDownload(blob, `${safePrefix}_${config.formatType === 'A4_SHEET' ? 'A4' : `${config.rollWidthMm}mm`}_${totalLabels}labels.pdf`);
        await recordBatchSafely('PDF', selectedSnapshots);
        showNotice(`PDF exported (${totalLabels} labels, vector barcode precision).`);
        return;
      }

      if (type === 'PNG') {
        setExportProgress({ phase: 'Rendering high-res PNG', processed: 0, total: 1, percent: 25 });
        const expanded = expandItemsToLabels(selectedSnapshots, config, productHints);
        const first = expanded[0];
        const blob = await renderSingleLabelPngBlob(first, config, currency, config.exportDpi);
        triggerBlobDownload(blob, `${sanitizeFilename(first.productName)}_${sanitizeFilename(first.normalizedBarcode || 'label')}.png`);
        await recordBatchSafely('PNG', [{ ...selectedSnapshots[0], quantity: 1 }]);
        showNotice(`Single label PNG exported at ${config.exportDpi} DPI.`);
        return;
      }

      if (type === 'PNG_SHEET') {
        setExportProgress({ phase: 'Rendering full sheet PNG', processed: 0, total: totalLabels, percent: 10 });
        const blob = await renderSheetOrRollPngBlob(selectedSnapshots, config, currency, pageIndex, {
          dpi: config.exportDpi,
          signal: controller.signal,
          onProgress: setExportProgress,
          productHints,
        });
        triggerBlobDownload(blob, `${safePrefix}_${config.formatType === 'A4_SHEET' ? `page${pageIndex + 1}` : 'roll_strip'}.png`);
        await recordBatchSafely('PNG_SHEET', selectedSnapshots);
        showNotice(`Sheet / roll PNG exported successfully.`);
        return;
      }

      if (type === 'ZIP') {
        setExportProgress({ phase: 'Preparing ZIP export', processed: 0, total: totalLabels, percent: 2 });
        const blob = await generateBatchZipBlob(selectedSnapshots, config, currency, {
          dpi: config.exportDpi,
          signal: controller.signal,
          onProgress: setExportProgress,
          productHints,
        });
        triggerBlobDownload(blob, `${safePrefix}_${totalLabels}labels.zip`);
        await recordBatchSafely('ZIP', selectedSnapshots);
        showNotice(`ZIP archive downloaded (${totalLabels} PNG labels).`);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        showNotice('Export cancelled before completion.');
      } else {
        showNotice(err instanceof Error ? err.message : 'Export failed.', 'error');
      }
    } finally {
      setExportProgress(null);
      exportAbortRef.current = null;
    }
  };

  const handleSaveCurrentAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplName.trim()) return;
    setSavingTpl(true);
    try {
      const created = await createTemplate({
        name: newTplName.trim(),
        description: newTplDesc.trim(),
        formatType: config.formatType,
        isDefault: newTplDefault,
        config,
      });
      setActiveTemplateId(created.id);
      setSaveTplModalOpen(false);
      setNewTplName('');
      setNewTplDesc('');
      setNewTplDefault(false);
      await loadAll(true);
      showNotice(`Saved template "${created.name}" to Supabase.`);
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : 'Could not save template.', 'error');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleRegenerateFromHistory = (payload: {
    batchName: string;
    settings: LabelLayoutConfig;
    items: BatchItemSnapshot[];
    changes: BatchProductChange[];
  }) => {
    setConfig(normalizeLayoutConfig(payload.settings));
    setBatchName(payload.batchName);
    const nextIds: string[] = [];
    const nextQty: Record<string, number> = {};
    for (const item of payload.items) {
      if (products.some((p) => p.id === item.productId)) {
        nextIds.push(item.productId);
        nextQty[item.productId] = item.quantity;
      }
    }
    setSelectedIds(nextIds);
    setQuantities((prev) => ({ ...prev, ...nextQty }));
    setRegenNotice(payload.changes.length > 0 ? payload.changes : null);
    setActiveSection('generate');
    showNotice(`Loaded "${payload.batchName}" (${nextIds.length} product(s)) into the generator.`);
    setTimeout(() => generatorAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[#77716C] gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#25A56A]" />
        <span className="text-xs font-semibold">Loading OURSELL Barcode Studio...</span>
      </div>
    );
  }

  if (authRequired) {
    return (
      <div className="max-w-md mx-auto my-16 bg-white border border-[#E9E0D3] rounded-2xl p-8 text-center shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-[#24212C]">Sign in to Barcode Studio</h2>
        <p className="text-xs text-[#77716C] leading-relaxed">
          Please sign in with your authorized OURSELL store account to access your store&apos;s inventory, templates, and print history.
        </p>
        <Link
          href="/login"
          className="inline-flex items-center justify-center w-full py-2.5 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold"
        >
          Go to Store Login
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-[#24212C]">
      {/* 1. STUDIO HERO HEADER & NAVIGATION */}
      <div className="bg-white border border-[#E9E0D3] rounded-2xl p-5 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#25A56A] text-white flex items-center justify-center shadow-md shadow-[#25A56A]/20 shrink-0">
              <Barcode className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-extrabold tracking-tight text-[#24212C]">
                  OURSELL Barcode Studio
                </h1>
                {dataSource === 'supabase' ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Cloud Synced
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    <WifiOff className="w-3 h-3" /> Offline Cache
                  </span>
                )}
              </div>
              <p className="text-xs text-[#77716C] mt-0.5">
                Bulk Barcode Generator, Label Designer &amp; High-Precision Printing for A4 Sheets and Continuous Thermal Rolls
                {storeName ? ` • ${storeName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleQuickShortcut('QUICK')}
              className="px-4 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-[#25A56A]/20 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" /> Quick Generate
            </button>
            <button
              type="button"
              onClick={() => loadAll()}
              title="Refresh live data"
              className="p-2 rounded-xl border border-[#E9E0D3] hover:bg-[#FFF8ED] text-[#77716C] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3 Main Navigation Sections */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E9E0D3]/60">
          <div className="flex items-center gap-1.5 bg-[#FFF8ED] p-1 rounded-xl border border-[#E9E0D3]/80">
            {([
              ['generate', 'Generate Barcodes', Printer],
              ['templates', `Barcode Templates (${templates.length})`, LayoutTemplate],
              ['history', `Print History (${batches.length})`, History],
            ] as const).map(([key, label, Icon]) => {
              const active = activeSection === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveSection(key)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-[#25A56A] text-white shadow-xs'
                      : 'text-[#77716C] hover:text-[#24212C] hover:bg-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => handleQuickShortcut('A4_SHEET')}
              className="px-3 py-1.5 rounded-lg border border-[#E9E0D3] hover:border-[#25A56A]/50 hover:text-[#25A56A] text-[#5A544E] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#25A56A]" /> A4 Sheet Generator
            </button>
            <button
              type="button"
              onClick={() => handleQuickShortcut('THERMAL_ROLL')}
              className="px-3 py-1.5 rounded-lg border border-[#E9E0D3] hover:border-[#25A56A]/50 hover:text-[#25A56A] text-[#5A544E] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5 text-[#25A56A]" /> Thermal Roll Generator
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            notice.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.tone === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="p-0.5 hover:opacity-70 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. DASHBOARD METRIC CARDS + RECENT ACTIVITY */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E9E0D3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#77716C]">
              Total Generated Labels
            </span>
            <Printer className="w-4 h-4 text-[#25A56A]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#24212C] mt-1">
            {stats.totalLabelsGenerated.toLocaleString()}
          </div>
          <span className="text-[10px] text-[#77716C]">{stats.totalBatches} completed batch(es)</span>
        </div>

        <div className="bg-white border border-[#E9E0D3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#77716C]">
              Active Products
            </span>
            <Barcode className="w-4 h-4 text-[#25A56A]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#24212C] mt-1">
            {stats.totalProducts}
          </div>
          <span className="text-[10px] text-emerald-700 font-semibold">
            {stats.productsWithBarcode} with barcode
          </span>
        </div>

        <div className="bg-white border border-[#E9E0D3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#77716C]">
              Missing Barcodes
            </span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-amber-600 mt-1">
            {stats.productsMissingBarcode}
          </div>
          <span className="text-[10px] text-[#77716C]">Assign anytime without touching stock</span>
        </div>

        <div className="bg-white border border-[#E9E0D3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#77716C]">
              Saved Templates
            </span>
            <Sparkles className="w-4 h-4 text-[#25A56A]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#24212C] mt-1">
            {templates.length}
          </div>
          <span className="text-[10px] text-[#77716C]">A4 &amp; Thermal presets synced</span>
        </div>
      </div>

      {/* Recently Generated Batches & Recent Print Jobs Strip (shown on Generate view when history exists) */}
      {activeSection === 'generate' && (batches.length > 0 || recentLogs.length > 0) && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-white border border-[#E9E0D3] rounded-2xl p-4 space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#24212C]">Recently Generated Barcode Batches</h3>
              <button
                type="button"
                onClick={() => setActiveSection('history')}
                className="text-[11px] font-bold text-[#25A56A] hover:underline cursor-pointer"
              >
                View All →
              </button>
            </div>
            {batches.length === 0 ? (
              <p className="text-[11px] text-[#77716C]">No batches yet.</p>
            ) : (
              <div className="divide-y divide-[#E9E0D3]/60">
                {batches.slice(0, 3).map((b) => (
                  <div key={b.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#24212C] truncate">{b.batchName}</div>
                      <div className="text-[10px] text-[#77716C]">
                        {b.paperDimensions} • {b.exportType}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-[#25A56A] shrink-0">
                      {b.totalLabels} lbl
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E9E0D3] rounded-2xl p-4 space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#24212C]">Recent Print Jobs</h3>
              <Clock className="w-3.5 h-3.5 text-[#A19A90]" />
            </div>
            {recentLogs.length === 0 ? (
              <p className="text-[11px] text-[#77716C]">No print jobs logged yet.</p>
            ) : (
              <div className="divide-y divide-[#E9E0D3]/60">
                {recentLogs.slice(0, 3).map((l) => (
                  <div key={l.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#24212C] truncate">{l.productName}</div>
                      <div className="text-[10px] text-[#77716C] font-mono">
                        {l.barcodeValue} • {l.printedBy}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-[#77716C] shrink-0">
                      {l.labelCount}× • {l.exportType}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. MAIN ACTIVE SECTION */}
      <div ref={generatorAnchorRef}>
        {activeSection === 'generate' && (
          <div className="space-y-4">
            {regenNotice && regenNotice.length > 0 && (
              <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Regenerated with updated live inventory data</div>
                    <div className="text-[11px]">
                      {regenNotice.length} product(s) had changed price, name, SKU, or barcode since the original batch.
                    </div>
                  </div>
                </div>
                <button type="button" onClick={() => setRegenNotice(null)} className="p-0.5 hover:opacity-70 cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="grid xl:grid-cols-12 gap-5 items-start">
              {/* LEFT: Format Selection + Products + Settings */}
              <div className="xl:col-span-7 space-y-5 min-w-0">
                <FormatSelectorCards config={config} onChange={updateConfig} />

                <ProductSelectionPanel
                  products={products}
                  categories={categories}
                  brands={brands}
                  selectedIds={selectedIds}
                  quantities={quantities}
                  config={config}
                  metrics={metrics}
                  currency={currency}
                  onToggleProduct={handleToggleProduct}
                  onSetSelectedIds={setSelectedIds}
                  onQuantityChange={handleQuantityChange}
                  onApplyBulkQuantity={handleApplyBulkQuantity}
                  onAssignBarcode={(p) => setAssigningProduct(p)}
                />

                <LabelSettingsPanel
                  config={config}
                  templates={templates}
                  activeTemplateId={activeTemplateId}
                  onChange={updateConfig}
                  onApplyTemplate={handleApplyTemplate}
                  onSaveAsTemplate={() => {
                    setNewTplName('');
                    setNewTplDesc('');
                    setNewTplDefault(false);
                    setSaveTplModalOpen(true);
                  }}
                />
              </div>

              {/* RIGHT: Sticky Live Print Preview & Export Actions */}
              <div className="xl:col-span-5 xl:sticky xl:top-4 min-w-0">
                <LivePrintPreview
                  items={selectedSnapshots}
                  productHints={productHints}
                  config={config}
                  metrics={metrics}
                  currency={currency}
                  batchName={batchName}
                  onBatchNameChange={setBatchName}
                  exportProgress={exportProgress}
                  onCancelExport={() => exportAbortRef.current?.abort()}
                  onExport={handleExport}
                  onTestPrint={handleTestPrint}
                />
              </div>
            </div>
          </div>
        )}

        {activeSection === 'templates' && (
          <TemplatesPanel
            templates={templates}
            currentConfig={config}
            canManage={canManageBarcodeProducts || isAdmin}
            onRefresh={() => loadAll(true)}
            onApply={handleApplyTemplate}
            onNotice={showNotice}
          />
        )}

        {activeSection === 'history' && (
          <PrintHistoryPanel
            batches={batches}
            recentLogs={recentLogs}
            currency={currency}
            isAdmin={isAdmin}
            onRefresh={() => loadAll(true)}
            onRegenerate={handleRegenerateFromHistory}
            onNotice={showNotice}
          />
        )}
      </div>

      {/* Explicit Single-Product Barcode Assignment Modal */}
      {assigningProduct && (
        <SingleBarcodeAssignModal
          product={assigningProduct}
          allProducts={products}
          currency={currency}
          onClose={() => setAssigningProduct(null)}
          onSaved={(updated) => {
            setProducts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
            setAssigningProduct(null);
            showNotice(`Barcode ${updated.barcode} assigned to "${updated.title}". Stock unchanged.`);
            loadAll(true);
          }}
        />
      )}

      {/* Save Current Settings as Template Modal */}
      {saveTplModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#24212C]/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#E9E0D3] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9E0D3] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookmarkPlus className="w-4 h-4 text-[#25A56A]" />
                <h3 className="font-bold text-sm text-[#24212C]">Save Current Settings as Template</h3>
              </div>
              <button
                type="button"
                onClick={() => setSaveTplModalOpen(false)}
                className="p-1.5 rounded-lg text-[#77716C] hover:bg-[#F5EFE4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCurrentAsTemplate} className="p-5 space-y-3.5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#FFF8ED] border border-[#E9E0D3] text-[11px] font-mono text-[#5A544E]">
                {metrics.dimensionsSummary}
              </div>
              <div>
                <label className="block font-semibold text-[#5A544E] mb-1">Template Name *</label>
                <input
                  type="text"
                  required
                  value={newTplName}
                  onChange={(e) => setNewTplName(e.target.value)}
                  placeholder="e.g. Store 58mm Fast Sticker"
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CCBD] focus:outline-none focus:border-[#25A56A]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#5A544E] mb-1">Description (optional)</label>
                <input
                  type="text"
                  value={newTplDesc}
                  onChange={(e) => setNewTplDesc(e.target.value)}
                  placeholder="Notes about printer model or label roll"
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CCBD] focus:outline-none focus:border-[#25A56A]"
                />
              </div>
              <label className="flex items-center gap-2 font-semibold text-[#5A544E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newTplDefault}
                  onChange={(e) => setNewTplDefault(e.target.checked)}
                  className="accent-[#25A56A]"
                />
                Set as default for {config.formatType === 'A4_SHEET' ? 'A4 Sheets' : 'Thermal Rolls'}
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E9E0D3]/60">
                <button
                  type="button"
                  onClick={() => setSaveTplModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E9E0D3] font-semibold text-[#5A544E] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTpl}
                  className="px-4 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  {savingTpl ? 'Saving...' : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
