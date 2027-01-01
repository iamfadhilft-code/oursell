'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { db } from '@/db/posDb';
import { getCached, setCached, isCacheFresh } from '@/lib/clientCache';
import FoodDashStorefront from '@/components/storefront/FoodDashStorefront';
import {
  FOOD_DASH_DEFAULT_THEME,
  PromoBannerItem,
  StoreCustomizationConfig,
  StoreSettingsConfig,
  StorefrontPayload,
  StorefrontProduct,
  THEME_PRESET_PALETTES,
  resolveCustomizationWithDefaults,
} from '@/types/storefront';
import { Palette, Image as ImageIcon, Type, Zap, QrCode, Monitor, Smartphone, Save, Eye, Upload, RotateCcw, CheckCircle2, AlertCircle, Loader2, Download, ExternalLink, Plus, Trash2, Copy, Check, Printer } from 'lucide-react';

type StudioTab = 'theme' | 'images' | 'text' | 'products' | 'qr_settings';

export default function PosStoreCustomizationPage() {
  const { canManageStoreCustomization, isAdmin } = useRoleAccess();

  const [tab, setTab] = useState<StudioTab>('theme');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewView, setPreviewView] = useState<'home' | 'menu'>('home');

  const custCacheKey = 'customization:active';
  const initialCustCache = getCached<{
    storeMeta: StorefrontPayload['store'];
    config: StoreCustomizationConfig;
    settings: StoreSettingsConfig;
    products: StorefrontProduct[];
    isLocalOnly: boolean;
  }>(custCacheKey)?.data;

  const [loading, setLoading] = useState(!initialCustCache);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);

  const [storeMeta, setStoreMeta] = useState<StorefrontPayload['store'] | null>(initialCustCache?.storeMeta || null);
  const [isLocalOnly, setIsLocalOnly] = useState(initialCustCache?.isLocalOnly || false);
  const [config, setConfig] = useState<StoreCustomizationConfig | null>(initialCustCache?.config || null);
  const [settings, setSettings] = useState<StoreSettingsConfig>(
    initialCustCache?.settings || {
      paymentMode: 'AFTER_PAY',
      liveCartLabel: 'Live Cart',
      liveCartMessage: 'Please wait a few minutes while your order is prepared.',
      liveCartEtaMinutes: 10,
      pickLabel: 'Pick',
      pickMessage: 'Your order will be ready for collection. Please come after approximately 30 minutes.',
      pickEtaMinutes: 30,
      openingHours: { mon_fri: '09:00 AM - 10:00 PM', sat_sun: '09:00 AM - 11:00 PM' },
    }
  );
  const [products, setProducts] = useState<StorefrontProduct[]>(initialCustCache?.products || []);
  const [storeQrUrl, setStoreQrUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const publicStoreUrl = storeMeta ? `${origin}/store/${encodeURIComponent(storeMeta.slug)}` : '';

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadCustomization = useCallback(async (forceRefresh = false) => {
    const cacheKey = 'customization:active';
    const cached = getCached<any>(cacheKey)?.data;
    if (!cached) {
      setLoading(true);
    } else if (!forceRefresh && isCacheFresh(cacheKey, 30_000)) {
      setLoading(false);
      return;
    }
    const fetchWithTimeout = async (url: string, timeoutMs = 5000) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, { cache: 'no-store', signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      const [custRes, prodRes] = await Promise.all([
        fetchWithTimeout('/api/pos/customization').catch(() => null),
        fetchWithTimeout('/api/pos/products').catch(() => null),
      ]);
      const custData = custRes ? await custRes.json().catch(() => null) : null;
      const prodData = prodRes ? await prodRes.json().catch(() => null) : null;

      let resolvedStore = custRes?.ok && custData?.success && custData?.store ? custData.store : null;
      let resolvedDraft = custData?.draftConfig || null;
      let localMode = Boolean(custData?.isLocalOnly);

      if (!resolvedStore) {
        const localBrand = useBrandAuthStore.getState().currentBrand;
        if (localBrand && useBrandAuthStore.getState().isAuthenticated) {
          resolvedStore = {
            id: localBrand.id,
            slug: localBrand.brandId,
            name: localBrand.brandName,
            currency: localBrand.currency || '₹',
            storeType: 'RETAIL',
          };
          localMode = true;
        }
      }

      if (!resolvedStore) {
        setError(custData?.error || 'Please sign in to a store to open the customization studio.');
        setStoreMeta(null);
        setConfig(null);
      } else {
        setIsLocalOnly(localMode);
        if (localMode && !resolvedDraft && typeof window !== 'undefined') {
          try {
            const savedRaw = localStorage.getItem(`oursell_customization_${resolvedStore.slug.toLowerCase()}`);
            if (savedRaw) {
              const saved = JSON.parse(savedRaw);
              resolvedDraft = saved?.config || null;
              if (saved?.settings) setSettings(saved.settings);
            }
          } catch {}
        }

        setStoreMeta(resolvedStore);
        setConfig(resolveCustomizationWithDefaults(resolvedStore, resolvedDraft));
        if (custData?.settings) {
          setSettings(custData.settings);
        }
        setError(null);

        if (typeof window !== 'undefined' && resolvedStore?.slug) {
          const url = `${window.location.origin}/store/${encodeURIComponent(resolvedStore.slug)}`;
          const qrImg = await QRCode.toDataURL(url, {
            width: 360,
            margin: 2,
            color: { dark: '#1F1F1F', light: '#FFFFFF' },
          }).catch(() => '');
          if (qrImg) setStoreQrUrl(qrImg);
        }
      }

      if (prodRes?.ok && prodData?.success && !prodData?.isLocalOnly) {
        const mappedProds: StorefrontProduct[] = (prodData.products || []).map((p: any) => ({
          id: p.id,
          title: p.title,
          description: p.description || '',
          category: p.category || 'General',
          sellingPrice: Number(p.sellingPrice || 0),
          mrp: Number(p.mrp || p.sellingPrice || 0),
          taxRate: Number(p.taxRate || 5),
          stock: Number(p.stock || 0),
          unit: p.unit || 'Pcs',
          image: p.image || '',
          isFeatured: Boolean(p.isFeatured),
          displayOrder: Number(p.displayOrder || 0),
        }));
        setProducts(mappedProds);
        if (resolvedStore) {
          setCached('customization:active', {
            storeMeta: resolvedStore,
            config: resolveCustomizationWithDefaults(resolvedStore, resolvedDraft),
            settings: custData?.settings || settings,
            products: mappedProds,
            isLocalOnly: localMode,
          });
        }
      } else if (resolvedStore) {
        const localProds = await Promise.race([
          db.products
            .toArray()
            .then((all) =>
              all.filter((p) => {
                const sid = (p as { storeId?: string }).storeId;
                return !sid || sid.toLowerCase() === resolvedStore.slug.toLowerCase();
              })
            )
            .catch(() => []),
          new Promise<never[]>((resolve) => setTimeout(() => resolve([]), 2000)),
        ]);
        setProducts(
          localProds.map((p, idx) => ({
            id: p.id,
            title: p.title,
            description: (p as { description?: string }).description || '',
            category: p.category || 'General',
            sellingPrice: Number(p.sellingPrice || 0),
            mrp: Number(p.mrp || p.sellingPrice || 0),
            taxRate: Number(p.taxRate || 5),
            stock: Number(p.stock || 0),
            unit: p.unit || 'Pcs',
            image: p.image || (p as { imageUrl?: string }).imageUrl || '',
            isFeatured: false,
            displayOrder: idx,
          }))
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Error loading customization studio');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomization();
  }, [loadCustomization]);

  const handleAction = async (
    action: 'SAVE_DRAFT' | 'PUBLISH' | 'RESTORE_DEFAULT' | 'SAVE_SETTINGS'
  ) => {
    setSaving(true);
    setError(null);
    try {
      if (isLocalOnly && storeMeta && typeof window !== 'undefined') {
        const nextConfig =
          action === 'RESTORE_DEFAULT'
            ? resolveCustomizationWithDefaults(storeMeta, null)
            : config;
        if (action === 'RESTORE_DEFAULT') {
          setConfig(nextConfig);
        }
        localStorage.setItem(
          `oursell_customization_${storeMeta.slug.toLowerCase()}`,
          JSON.stringify({ config: nextConfig, settings })
        );
        setRestoreConfirmOpen(false);
        showToast(
          action === 'PUBLISH'
            ? 'Changes saved locally to your store preview!'
            : action === 'RESTORE_DEFAULT'
            ? 'Restored original Food Dash theme palette.'
            : action === 'SAVE_SETTINGS'
            ? 'Payment & fulfilment settings saved locally.'
            : 'Draft saved locally.'
        );
        return;
      }

      const res = await fetch('/api/pos/customization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          config: action === 'SAVE_DRAFT' || action === 'PUBLISH' ? config : undefined,
          settings: action === 'SAVE_SETTINGS' ? settings : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || `Could not perform ${action}`);
      } else {
        if (data.draftConfig && storeMeta) {
          setConfig(resolveCustomizationWithDefaults(data.store || storeMeta, data.draftConfig));
        }
        if (data.settings) setSettings(data.settings);
        setRestoreConfirmOpen(false);
        showToast(
          action === 'PUBLISH'
            ? 'Changes published live to your public storefront!'
            : action === 'RESTORE_DEFAULT'
            ? 'Restored original Food Dash theme palette (products, orders & QR preserved).'
            : action === 'SAVE_SETTINGS'
            ? 'Payment & fulfilment settings saved.'
            : 'Draft saved.'
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Network error saving changes');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadImage = async (
    file: File,
    folder: string,
    onDone: (publicUrl: string) => void
  ) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Unsupported image format. Please choose PNG, JPG, or WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Image exceeds the 2 MB upload limit.');
      return;
    }

    setUploadingField(folder);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', folder);
      const res = await fetch('/api/pos/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.url) {
        setError(data?.error || 'Upload failed');
      } else {
        onDone(data.url);
        showToast('Image uploaded successfully.');
      }
    } catch (err: any) {
      setError(err?.message || 'Image upload failed');
    } finally {
      setUploadingField(null);
    }
  };

  const previewPayload: StorefrontPayload | null = useMemo(() => {
    if (!storeMeta || !config) return null;
    return {
      found: true,
      store: {
        ...storeMeta,
        name: config.storeName,
        logoUrl: config.logoUrl,
        coverImageUrl: config.coverImageUrl,
        shortDescription: config.tagline,
        taxRateDefault: 5,
        contactPhone: config.aboutUs.phone,
        contactEmail: config.aboutUs.email,
      },
      settings,
      customization: config,
      products,
      tables: [{ id: 'preview-t1', tableNumber: '1', tableName: 'Table 1', capacity: 4, status: 'AVAILABLE' }],
      promotions: [],
    };
  }, [storeMeta, config, settings, products]);

  if (!canManageStoreCustomization) {
    return (
      <div className="flex h-screen bg-[#f4f7f8]">
        <PosSidebar />
        <div className="flex-1 flex flex-col">
          <PosHeader />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white rounded-[18px] p-8 border border-[#E9E0D3] max-w-md text-center space-y-2">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
              <h2 className="text-lg font-black">Access Denied</h2>
              <p className="text-xs text-slate-600">
                You need &quot;manage_store_customization&quot; permission to customize storefront branding.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#f4f7f8] text-[#24212C] overflow-hidden">
      <PosSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <PosHeader />

        {/* Studio Action Toolbar */}
        <div className="bg-white border-b border-[#E9E0D3] px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 no-print">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FFF3BF] text-[#25A56A] flex items-center justify-center">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-black leading-none">Store Customization Studio</h1>
              <p className="text-[11px] text-[#77716C] mt-0.5">
                Fixed Food Dash Layout • Independent Branding for {storeMeta?.name}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Desktop / Mobile Preview Switch */}
            <div className="bg-[#F5EFE4] p-1 rounded-xl flex items-center gap-1 mr-2">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 ${
                  previewViewport === 'desktop' ? 'bg-white shadow-xs text-[#24212C]' : 'text-[#77716C]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 ${
                  previewViewport === 'mobile' ? 'bg-white shadow-xs text-[#24212C]' : 'text-[#77716C]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Mobile</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPreviewView((v) => (v === 'home' ? 'menu' : 'home'))}
              className="px-3.5 py-2 rounded-xl border border-[#E9E0D3] text-xs font-bold hover:bg-[#FAF3E6]/70 inline-flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview: {previewView === 'home' ? 'Homepage' : 'Menu Page'}</span>
            </button>

            <button
              type="button"
              onClick={() => setRestoreConfirmOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-amber-200 text-amber-800 bg-amber-50 text-xs font-bold hover:bg-amber-100 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Default Theme</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleAction('SAVE_DRAFT')}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Draft</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleAction('PUBLISH')}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-extrabold hover:bg-orange-700 inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Publish Changes</span>
            </button>
          </div>
        </div>

        {(toast || error) && (
          <div className="px-6 pt-3 no-print">
            {toast && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                {toast}
              </div>
            )}
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                {error}
              </div>
            )}
          </div>
        )}

        {loading ? (
          <div className="flex-1 flex items-center justify-center text-[#77716C]">
            <Loader2 className="w-7 h-7 animate-spin text-[#25A56A] mr-2" />
            <span className="text-sm font-semibold">Loading customization studio...</span>
          </div>
        ) : !config || !previewPayload ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-600 p-8 text-center">
            <AlertCircle className="w-9 h-9 text-red-500 mb-3" />
            <h2 className="text-base font-extrabold text-[#24212C] mb-1">
              Unable to load Customization Studio
            </h2>
            <p className="text-xs text-[#77716C] max-w-md mb-4">
              {error || 'Store session not found. Please sign in to your store account first.'}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => loadCustomization(true)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                Retry
              </button>
              <Link
                href="/login"
                className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
              >
                Go to Store Login
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex overflow-hidden">
            {/* LEFT PANEL: CUSTOMIZATION CONTROLS */}
            <div className="w-[410px] bg-white border-r border-[#E9E0D3] flex flex-col shrink-0 no-print">
              <div className="grid grid-cols-5 border-b border-[#E9E0D3] text-[11px] font-bold">
                {[
                  { id: 'theme', label: 'Theme', icon: Palette },
                  { id: 'images', label: 'Images', icon: ImageIcon },
                  { id: 'text', label: 'Text', icon: Type },
                  { id: 'products', label: 'Featured', icon: Zap },
                  { id: 'qr_settings', label: 'QR & Pay', icon: QrCode },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id as StudioTab)}
                      className={`py-3 px-1 flex flex-col items-center gap-1 border-b-2 transition ${
                        tab === item.id
                          ? 'border-orange-600 text-[#25A56A] bg-[#FFF8ED]'
                          : 'border-transparent text-[#77716C] hover:text-[#24212C]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
                {/* TAB 1: THEME & COLORS */}
                {tab === 'theme' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="font-black uppercase text-[11px] text-[#77716C] mb-2.5">
                        Preset Colour Palettes
                      </h3>
                      <div className="grid grid-cols-1 gap-2">
                        {THEME_PRESET_PALETTES.map((preset) => (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => setConfig({ ...config, theme: { ...preset.theme } })}
                            className={`p-3 rounded-[14px] border text-left flex items-center justify-between transition ${
                              config.theme.paletteName === preset.name
                                ? 'border-orange-600 bg-[#FFF8ED]'
                                : 'border-[#E9E0D3] hover:bg-[#FAF3E6]/70'
                            }`}
                          >
                            <span className="font-bold">{preset.name}</span>
                            <div className="flex items-center gap-1.5">
                              {[preset.theme.primaryColor, preset.theme.heroBackgroundColor, preset.theme.buttonColor, preset.theme.textColor].map(
                                (c, i) => (
                                  <span
                                    key={i}
                                    className="w-4 h-4 rounded-full border border-black/10"
                                    style={{ backgroundColor: c }}
                                  />
                                )
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h3 className="font-black uppercase text-[11px] text-[#77716C]">
                        Individual Colour Pickers
                      </h3>
                      {[
                        { key: 'primaryColor', label: 'Primary Accent Colour' },
                        { key: 'secondaryColor', label: 'Secondary Colour' },
                        { key: 'accentColor', label: 'Highlight Accent Colour' },
                        { key: 'heroBackgroundColor', label: 'Hero Background (Peach Default)' },
                        { key: 'surfaceColor', label: 'Card Surface Colour' },
                        { key: 'backgroundColor', label: 'Page Background Colour' },
                        { key: 'buttonColor', label: 'Button Colour' },
                        { key: 'textColor', label: 'Heading & Body Text Colour' },
                        { key: 'navColor', label: 'Navigation Text Colour' },
                        { key: 'cardAccentColor', label: 'Card Dashed Border Colour' },
                      ].map(({ key, label }) => {
                        const val = (config.theme as any)[key] || FOOD_DASH_DEFAULT_THEME.primaryColor;
                        return (
                          <div key={key} className="flex items-center justify-between gap-3">
                            <span className="font-semibold text-slate-700">{label}</span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-[#77716C]">{val}</span>
                              <input
                                type="color"
                                value={val}
                                onChange={(e) =>
                                  setConfig({
                                    ...config,
                                    theme: { ...config.theme, paletteName: 'Custom', [key]: e.target.value },
                                  })
                                }
                                className="w-8 h-8 rounded-lg cursor-pointer border border-[#E9E0D3]"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 2: IMAGE CUSTOMIZATION (Supabase Storage) */}
                {tab === 'images' && (
                  <div className="space-y-5">
                    {[
                      {
                        label: 'Store Logo',
                        folder: 'logo',
                        url: config.logoUrl,
                        onSet: (url: string) => setConfig({ ...config, logoUrl: url }),
                      },
                      {
                        label: 'Store Discovery Cover Image',
                        folder: 'cover',
                        url: config.coverImageUrl,
                        onSet: (url: string) => setConfig({ ...config, coverImageUrl: url }),
                      },
                      {
                        label: 'Homepage Hero Platter Image',
                        folder: 'hero',
                        url: config.hero.heroImageUrl,
                        onSet: (url: string) =>
                          setConfig({ ...config, hero: { ...config.hero, heroImageUrl: url } }),
                      },
                      {
                        label: 'About Us Image',
                        folder: 'about',
                        url: config.aboutUs.imageUrl,
                        onSet: (url: string) =>
                          setConfig({ ...config, aboutUs: { ...config.aboutUs, imageUrl: url } }),
                      },
                    ].map((asset) => (
                      <div key={asset.folder} className="p-4 rounded-[14px] border border-[#E9E0D3] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold">{asset.label}</span>
                          {asset.url && (
                            <button
                              type="button"
                              onClick={() => asset.onSet('')}
                              className="text-[11px] font-bold text-red-500 hover:underline"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        {asset.url && (
                          <img
                            src={asset.url}
                            alt={asset.label}
                            className="w-full h-28 object-cover rounded-xl border border-[#E9E0D3]"
                          />
                        )}
                        <label className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#F5EFE4] hover:bg-slate-200 font-bold cursor-pointer transition">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingField === asset.folder
                              ? 'Uploading...'
                              : asset.url
                              ? 'Replace Image (PNG/JPG/WebP ≤ 2MB)'
                              : 'Upload Image (PNG/JPG/WebP ≤ 2MB)'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUploadImage(file, asset.folder, asset.onSet);
                            }}
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                )}

                {/* TAB 3: TEXT CUSTOMIZATION */}
                {tab === 'text' && (
                  <div className="space-y-4">
                    <div>
                      <label className="font-bold block mb-1">Store Display Name</label>
                      <input
                        type="text"
                        value={config.storeName}
                        onChange={(e) => setConfig({ ...config, storeName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Short Store Tagline (for Directory Card)</label>
                      <input
                        type="text"
                        value={config.tagline}
                        onChange={(e) => setConfig({ ...config, tagline: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Hero Main Heading</label>
                      <textarea
                        rows={2}
                        value={config.hero.heading}
                        onChange={(e) =>
                          setConfig({ ...config, hero: { ...config.hero, heading: e.target.value } })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Accent Highlight Words (comma separated)</label>
                      <input
                        type="text"
                        value={config.hero.highlightWords}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            hero: { ...config.hero, highlightWords: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Hero Description</label>
                      <textarea
                        rows={2}
                        value={config.hero.description}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            hero: { ...config.hero, description: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Order CTA Button Label</label>
                      <input
                        type="text"
                        value={config.hero.ctaText}
                        onChange={(e) =>
                          setConfig({ ...config, hero: { ...config.hero, ctaText: e.target.value } })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Best Delivered Heading</label>
                      <input
                        type="text"
                        value={config.bestDelivered.heading}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            bestDelivered: { ...config.bestDelivered, heading: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Regular Menu Heading</label>
                      <input
                        type="text"
                        value={config.regularMenu.heading}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            regularMenu: { ...config.regularMenu, heading: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">About Us Content</label>
                      <textarea
                        rows={3}
                        value={config.aboutUs.content}
                        onChange={(e) =>
                          setConfig({ ...config, aboutUs: { ...config.aboutUs, content: e.target.value } })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] outline-none focus:border-orange-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="font-bold block mb-1">Contact Phone</label>
                        <input
                          type="text"
                          value={config.aboutUs.phone}
                          onChange={(e) =>
                            setConfig({ ...config, aboutUs: { ...config.aboutUs, phone: e.target.value } })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                        />
                      </div>
                      <div>
                        <label className="font-bold block mb-1">Contact Email</label>
                        <input
                          type="email"
                          value={config.aboutUs.email}
                          onChange={(e) =>
                            setConfig({ ...config, aboutUs: { ...config.aboutUs, email: e.target.value } })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Store Address</label>
                      <input
                        type="text"
                        value={config.aboutUs.address}
                        onChange={(e) =>
                          setConfig({ ...config, aboutUs: { ...config.aboutUs, address: e.target.value } })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                      />
                    </div>
                  </div>
                )}

                {/* TAB 4: FEATURED PRODUCTS & PROMO BANNERS */}
                {tab === 'products' && (
                  <div className="space-y-5">
                    <div className="p-4 rounded-[14px] border border-[#E9E0D3] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold">Best Delivered Section</span>
                        <input
                          type="checkbox"
                          checked={config.bestDelivered.enabled}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              bestDelivered: { ...config.bestDelivered, enabled: e.target.checked },
                            })
                          }
                        />
                      </div>
                      <p className="text-[11px] text-[#77716C]">
                        Select featured products for your circular Best Delivered showcase:
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1.5">
                        {products.map((p) => {
                          const checked = config.bestDelivered.productIds.includes(p.id);
                          return (
                            <label key={p.id} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...config.bestDelivered.productIds, p.id]
                                    : config.bestDelivered.productIds.filter((x) => x !== p.id);
                                  setConfig({
                                    ...config,
                                    bestDelivered: { ...config.bestDelivered, productIds: next },
                                  });
                                }}
                              />
                              <span className="truncate font-semibold">{p.title}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-4 rounded-[14px] border border-[#E9E0D3] space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold">Promotional Banners</span>
                        <input
                          type="checkbox"
                          checked={config.promotionalBanners.enabled}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              promotionalBanners: {
                                ...config.promotionalBanners,
                                enabled: e.target.checked,
                              },
                            })
                          }
                        />
                      </div>

                      {config.promotionalBanners.banners.map((b, idx) => (
                        <div key={b.id} className="p-3 rounded-xl bg-[#FAF3E6]/65 border border-[#E9E0D3] space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="font-bold">Banner #{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setConfig({
                                  ...config,
                                  promotionalBanners: {
                                    ...config.promotionalBanners,
                                    banners: config.promotionalBanners.banners.filter(
                                      (item) => item.id !== b.id
                                    ),
                                  },
                                });
                              }}
                              className="text-red-500 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={b.badge || ''}
                            onChange={(e) => {
                              const next = [...config.promotionalBanners.banners];
                              next[idx] = { ...b, badge: e.target.value };
                              setConfig({
                                ...config,
                                promotionalBanners: { ...config.promotionalBanners, banners: next },
                              });
                            }}
                            placeholder="Badge (e.g. 20% OFF)"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E9E0D3] bg-white"
                          />
                          <input
                            type="text"
                            value={b.title}
                            onChange={(e) => {
                              const next = [...config.promotionalBanners.banners];
                              next[idx] = { ...b, title: e.target.value };
                              setConfig({
                                ...config,
                                promotionalBanners: { ...config.promotionalBanners, banners: next },
                              });
                            }}
                            placeholder="Offer Title"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E9E0D3] bg-white"
                          />
                          <input
                            type="text"
                            value={b.subtitle}
                            onChange={(e) => {
                              const next = [...config.promotionalBanners.banners];
                              next[idx] = { ...b, subtitle: e.target.value };
                              setConfig({
                                ...config,
                                promotionalBanners: { ...config.promotionalBanners, banners: next },
                              });
                            }}
                            placeholder="Offer Description"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E9E0D3] bg-white"
                          />
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => {
                          const newBanner: PromoBannerItem = {
                            id: `promo-${Date.now()}`,
                            title: 'Weekend Special Offer',
                            subtitle: 'Order directly from our menu and save today.',
                            badge: 'LIMITED OFFER',
                            ctaText: 'Order Now',
                          };
                          setConfig({
                            ...config,
                            promotionalBanners: {
                              enabled: true,
                              banners: [...config.promotionalBanners.banners, newBanner],
                            },
                          });
                        }}
                        className="w-full py-2 rounded-xl border border-dashed border-orange-400 text-[#25A56A] font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Promotional Banner</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* TAB 5: PUBLIC STORE QR & BEFORE/AFTER PAY SETTINGS */}
                {tab === 'qr_settings' && (
                  <div className="space-y-5">
                    {/* Public Store QR Code */}
                    <div className="p-4 rounded-[14px] bg-[#FFF8ED] border-2 border-dashed border-[#25A56A]/40 text-center space-y-3">
                      <h3 className="font-black text-sm text-[#1F1F1F]">Public Store QR Code</h3>
                      {storeQrUrl && (
                        <img
                          src={storeQrUrl}
                          alt="Store Public QR Code"
                          className="w-44 h-44 mx-auto rounded-[14px] bg-white p-2 shadow-sm"
                        />
                      )}
                      <div className="text-[11px] font-mono text-slate-600 break-all">
                        {publicStoreUrl}
                      </div>
                      <div className="flex flex-wrap gap-2 justify-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (!storeQrUrl || !storeMeta) return;
                            const a = document.createElement('a');
                            a.href = storeQrUrl;
                            a.download = `${storeMeta.slug}-store-qr.png`;
                            a.click();
                          }}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(publicStoreUrl);
                            setCopiedUrl(true);
                            setTimeout(() => setCopiedUrl(false), 2000);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-white border border-[#E9E0D3] font-bold inline-flex items-center gap-1.5"
                        >
                          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>Copy URL</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="px-3.5 py-2 rounded-xl bg-white border border-[#E9E0D3] font-bold inline-flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                        <Link
                          href={`/store/${storeMeta?.slug}`}
                          target="_blank"
                          className="px-3.5 py-2 rounded-xl bg-orange-600 text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Live</span>
                        </Link>
                      </div>
                    </div>

                    {/* Store Order Payment Mode & Retail Fulfilment Messages */}
                    <div className="p-4 rounded-[14px] border border-[#E9E0D3] space-y-3">
                      <h3 className="font-black text-sm">Order Payment Mode</h3>
                      <select
                        disabled={!isAdmin}
                        value={settings.paymentMode}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            paymentMode: e.target.value as 'BEFORE_PAY' | 'AFTER_PAY',
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-bold outline-none"
                      >
                        <option value="AFTER_PAY">AFTER PAY (Orders queue first -&gt; Pay Order later)</option>
                        <option value="BEFORE_PAY">BEFORE PAY (Pay Order first -&gt; Orders queue after paid)</option>
                      </select>

                      <div>
                        <label className="font-bold block mb-1">Live Cart Message</label>
                        <input
                          type="text"
                          value={settings.liveCartMessage}
                          onChange={(e) => setSettings({ ...settings, liveCartMessage: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                        />
                      </div>
                      <div>
                        <label className="font-bold block mb-1">Pick-Up Message</label>
                        <input
                          type="text"
                          value={settings.pickMessage}
                          onChange={(e) => setSettings({ ...settings, pickMessage: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                        />
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleAction('SAVE_SETTINGS')}
                          className="w-full py-2.5 rounded-xl bg-[#25A56A] text-white font-extrabold hover:bg-[#1B8754]"
                        >
                          Save Payment &amp; Fulfilment Settings
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT PANEL: LIVE FIXED FOOD DASH PREVIEW */}
            <div className="flex-1 overflow-y-auto bg-slate-200/70 p-4 sm:p-6">
              <div className="rounded-[14px] overflow-hidden shadow-2xl border border-slate-300 bg-white">
                <FoodDashStorefront
                  payload={previewPayload}
                  initialView={previewView}
                  previewMode={true}
                  previewCustomization={config}
                  forcedViewport={previewViewport}
                />
              </div>
            </div>
          </div>
        )}

        {/* Restore Default Confirmation Modal */}
        {restoreConfirmOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-[18px] max-w-md w-full p-6 space-y-4 shadow-2xl">
              <h3 className="text-lg font-black">Restore Default Food Dash Theme?</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will restore the original Food Dash colour palette, headings, and visual styling. Your products, orders, uploaded assets, QR codes, and customer records will NOT be deleted.
              </p>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRestoreConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E9E0D3] text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleAction('RESTORE_DEFAULT')}
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-extrabold hover:bg-amber-700"
                >
                  Confirm Restore
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
