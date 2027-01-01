'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { usePosStore } from '@/store/usePosStore';
import { db, enqueueOfflineMutation } from '@/db/posDb';
import { getCached, invalidateCached, setCached, storeDataMutate } from '@/lib/clientCache';
import {
  buildDishPlaceholderImage,
  loadSavedMenus,
  saveMenus,
  type MenuDishItem,
  type SavedMenuCollection,
} from '@/types/studio';
import type { Product } from '@/types/pos';
import {
  Camera,
  Upload,
  Sparkles,
  Plus,
  Trash2,
  CheckCircle2,
  Palette,
  Loader2,
  AlertCircle,
  PackagePlus,
  FileText,
  Image as ImageIcon,
  UtensilsCrossed,
} from 'lucide-react';

function makeCodeFromTitle(title: string): string {
  let h = 0;
  const s = title.trim().toLowerCase();
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  return `MNU-${String(h).slice(0, 8).padStart(8, '0')}`;
}

export default function MenuManagerPage() {
  const router = useRouter();
  const { activeBrandId, brandName, currency } = usePosStore();
  const [menuName, setMenuName] = useState('Main Menu');
  const [menuSubtitle, setMenuSubtitle] = useState('Freshly Prepared Daily');
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState<string>('');
  const [rawText, setRawText] = useState('');
  const [showTextBox, setShowTextBox] = useState(false);

  const [items, setItems] = useState<MenuDishItem[]>([]);
  const [existingTitles, setExistingTitles] = useState<Set<string>>(new Set());
  const [savedMenus, setSavedMenus] = useState<SavedMenuCollection[]>([]);

  const [extracting, setExtracting] = useState(false);
  const [savingToInventory, setSavingToInventory] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNoticeMsg(msg);
    setTimeout(() => setNoticeMsg((cur) => (cur === msg ? null : cur)), 4500);
  };

  useEffect(() => {
    const slug = activeBrandId || 'default';
    setSavedMenus(loadSavedMenus(slug));
    // Load existing inventory titles to flag duplicates clearly
    const cached = getCached<Product[]>(`products:${slug}`)?.data;
    if (cached && cached.length > 0) {
      setExistingTitles(new Set(cached.map((p) => p.title.trim().toLowerCase())));
    }
    db.products
      .toArray()
      .then((prods) => {
        const filtered = activeBrandId ? prods.filter((p) => !p.brandId || p.brandId === activeBrandId) : prods;
        setExistingTitles(new Set(filtered.map((p) => p.title.trim().toLowerCase())));
      })
      .catch(() => {});
  }, [activeBrandId]);

  const mapExtractedItems = (rawItems: any[]): MenuDishItem[] =>
    rawItems.map((it, idx) => {
      const title = String(it.title || 'New Item').trim();
      const category = String(it.category || 'Menu').trim();
      const isDuplicate = existingTitles.has(title.toLowerCase());
      return {
        id: `dish-${Date.now()}-${idx}`,
        title,
        category,
        price: Number(it.price) || 0,
        unit: String(it.unit || 'Plate').trim(),
        description: String(it.description || '').trim(),
        isVeg: typeof it.isVeg === 'boolean' ? it.isVeg : undefined,
        image: it.image || buildDishPlaceholderImage(title, category),
        stock: 50,
        selected: !isDuplicate,
        addedToInventory: isDuplicate,
      };
    });

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setErrorMsg(null);
    setPreviewName(file.name);
    const reader = new FileReader();
    reader.onload = () => setPreviewSrc(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);

    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await fetch('/api/ai/menu-extract', { method: 'POST', body: fd });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        if (data?.code === 'AI_NOT_CONFIGURED') {
          setShowTextBox(true);
        }
        setErrorMsg(data?.error || 'Could not analyze menu image.');
        return;
      }

      const mapped = mapExtractedItems(data.items || []);
      setItems((prev) => [...prev, ...mapped]);
      showNotice(`Extracted ${mapped.length} item(s) from menu photo (${data.provider}). Review & save to Inventory!`);
    } catch {
      setErrorMsg('Network error analyzing menu photo. You can paste menu text or add items manually.');
      setShowTextBox(true);
    } finally {
      setExtracting(false);
    }
  };

  const handleParseText = async () => {
    if (!rawText.trim()) return;
    setExtracting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/menu-extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Could not parse menu text.');
        return;
      }
      const mapped = mapExtractedItems(data.items || []);
      setItems((prev) => [...prev, ...mapped]);
      setRawText('');
      setShowTextBox(false);
      showNotice(`Added ${mapped.length} item(s) from text. Review prices & images below.`);
    } catch {
      setErrorMsg('Could not parse menu text.');
    } finally {
      setExtracting(false);
    }
  };

  const handleAddBlankRow = () => {
    const newItem: MenuDishItem = {
      id: `dish-${Date.now()}`,
      title: '',
      category: 'Menu',
      price: 0,
      unit: 'Plate',
      description: '',
      image: buildDishPlaceholderImage('Item', 'Menu'),
      stock: 50,
      selected: true,
    };
    setItems((prev) => [newItem, ...prev]);
  };

  const updateItem = (id: string, patch: Partial<MenuDishItem>) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...patch };
        if (
          (patch.title !== undefined || patch.category !== undefined) &&
          (!next.image || next.image.startsWith('data:image/svg+xml'))
        ) {
          next.image = buildDishPlaceholderImage(next.title || 'Item', next.category || 'Menu');
        }
        return next;
      })
    );
  };

  const handleItemImageUpload = async (itemId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingItemId(itemId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'menu-items');
      const res = await fetch('/api/pos/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data?.success && data?.url) {
        updateItem(itemId, { image: data.url });
      } else {
        // Offline-safe data URL fallback for menu card & Design Studio
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            updateItem(itemId, { image: reader.result });
          }
        };
        reader.readAsDataURL(file);
      }
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          updateItem(itemId, { image: reader.result });
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingItemId(null);
    }
  };

  const persistCurrentMenu = (): SavedMenuCollection => {
    const slug = activeBrandId || 'default';
    const doc: SavedMenuCollection = {
      id: `menu-${Date.now()}`,
      brandId: slug,
      name: menuName.trim() || 'Main Menu',
      subtitle: menuSubtitle.trim() || '',
      items,
      sourceImageName: previewName || undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const nextMenus = [doc, ...savedMenus.filter((m) => m.name !== doc.name)].slice(0, 20);
    setSavedMenus(nextMenus);
    saveMenus(slug, nextMenus);
    return doc;
  };

  const handleSaveToInventory = async () => {
    const slug = activeBrandId || 'default';
    const toAdd = items.filter((it) => it.selected && it.title.trim().length > 0);
    if (toAdd.length === 0) {
      setErrorMsg('Select at least one item with a valid name to add to Inventory.');
      return;
    }

    setSavingToInventory(true);
    setErrorMsg(null);
    let addedCount = 0;
    let skippedDup = 0;
    let offlineQueued = 0;
    const addedIds = new Set<string>();
    const newlyAddedProds: Product[] = [];

    try {
      for (const dish of toAdd) {
        const key = dish.title.trim().toLowerCase();
        if (existingTitles.has(key)) {
          skippedDup++;
          addedIds.add(dish.id);
          continue;
        }

        const barcode = makeCodeFromTitle(dish.title);
        const isHttpImg = dish.image && (dish.image.startsWith('https://') || dish.image.startsWith('http://'));
        const payload = {
          title: dish.title.trim(),
          categoryName: dish.category.trim() || 'Menu',
          barcode,
          sku: barcode,
          unit: dish.unit || 'Plate',
          description: dish.description || '',
          sellingPrice: Number(dish.price) || 0,
          costPrice: 0,
          mrp: Number(dish.price) || 0,
          taxRate: 5,
          stock: Math.max(1, Number(dish.stock) || 50),
          lowStockThreshold: 5,
          imageUrl: isHttpImg ? dish.image : null,
          isActive: true,
        };

        const res = await storeDataMutate<any>('products', 'upsert', payload);
        const localProd: Product = {
          id: res.data?.id || `prod-${Date.now()}-${addedCount}`,
          brandId: slug,
          barcode,
          sku: barcode,
          title: payload.title,
          brand: brandName || slug,
          category: payload.categoryName,
          unit: (payload.unit === 'Kg' || payload.unit === 'Ltr' ? payload.unit : 'Pcs') as 'Pcs' | 'Kg' | 'Ltr',
          costPrice: 0,
          mrp: payload.mrp,
          sellingPrice: payload.sellingPrice,
          taxRate: 5,
          stock: payload.stock,
          lowStockThreshold: 5,
          image: dish.image,
          isActive: true,
        };

        await db.products.put(localProd).catch(() => {});
        newlyAddedProds.push(localProd);
        existingTitles.add(key);
        addedIds.add(dish.id);

        if (res.ok) {
          addedCount++;
        } else if (res.offline) {
          await enqueueOfflineMutation({
            brandId: slug,
            entity: 'products',
            action: 'upsert',
            payload,
            localRecordId: localProd.id,
          });
          offlineQueued++;
          addedCount++;
        }
      }

      if (newlyAddedProds.length > 0) {
        const cached = getCached<Product[]>(`products:${slug}`)?.data || [];
        setCached(`products:${slug}`, [...newlyAddedProds, ...cached]);
        invalidateCached('barcode_studio:', true);
      }

      if (offlineQueued > 0) {
        await usePosStore.getState().refreshPendingSyncCount();
      }

      setItems((prev) =>
        prev.map((it) =>
          addedIds.has(it.id) ? { ...it, addedToInventory: true, selected: false } : it
        )
      );
      setExistingTitles(new Set(existingTitles));
      persistCurrentMenu();

      showNotice(
        `Added ${addedCount} item(s) to Inventory${offlineQueued > 0 ? ` (${offlineQueued} queued offline)` : ''}${
          skippedDup > 0 ? ` · ${skippedDup} duplicate(s) skipped` : ''
        }.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed saving items to Inventory.');
    } finally {
      setSavingToInventory(false);
    }
  };

  const handleOpenInDesignStudio = () => {
    if (items.length === 0) {
      setErrorMsg('Add or extract menu items first to design a menu card.');
      return;
    }
    const saved = persistCurrentMenu();
    router.push(`/backoffice/design-studio?menuId=${encodeURIComponent(saved.id)}`);
  };

  const selectedCount = items.filter((i) => i.selected).length;

  return (
    <div className="flex h-screen overflow-hidden bg-[#FAF3E6]">
      <PosSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <PosHeader />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 pb-24 md:pb-8 space-y-5">
          {/* Header Banner */}
          <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/25 text-[#25A56A] flex items-center justify-center shrink-0">
                <UtensilsCrossed className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-[#24212C] tracking-tight">Menu</h1>
                <p className="text-xs text-[#77716C] mt-0.5 max-w-2xl">
                  Snap or upload a menu photo to extract items with names, prices, categories &amp; images directly into Inventory and Design Studio. (Internal only — never shown on the public storefront.)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleOpenInDesignStudio}
                className="px-4 py-2.5 rounded-xl bg-[#24212C] hover:bg-[#332E3D] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Palette className="w-4 h-4 text-[#FFD84D]" />
                <span>Open in Design Studio</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToInventory}
                disabled={savingToInventory || selectedCount === 0}
                className="px-4 py-2.5 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition shadow-xs"
              >
                {savingToInventory ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackagePlus className="w-4 h-4" />}
                <span>Add {selectedCount > 0 ? `${selectedCount} ` : ''}to Inventory</span>
              </button>
            </div>
          </div>

          {noticeMsg && (
            <div className="p-3.5 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/30 text-[#156E44] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{noticeMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Upload / Camera Capture Zone */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white rounded-[18px] border border-[#E9E0D3] p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#77716C] uppercase mb-1">Menu Title</label>
                  <input
                    type="text"
                    value={menuName}
                    onChange={(e) => setMenuName(e.target.value)}
                    placeholder="e.g. Lunch Special Menu"
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF3E6]/65 border border-[#E9E0D3] text-xs font-semibold outline-none focus:border-[#25A56A]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#77716C] uppercase mb-1">Subtitle</label>
                  <input
                    type="text"
                    value={menuSubtitle}
                    onChange={(e) => setMenuSubtitle(e.target.value)}
                    placeholder="e.g. Served 12 PM – 4 PM"
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF3E6]/65 border border-[#E9E0D3] text-xs font-semibold outline-none focus:border-[#25A56A]"
                  />
                </div>
              </div>

              <div className="border-2 border-dashed border-[#D8CEBE] hover:border-[#25A56A] rounded-[16px] p-6 bg-[#FFFBF2] text-center space-y-3 transition">
                <div className="w-12 h-12 rounded-2xl bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center mx-auto">
                  {extracting ? <Loader2 className="w-6 h-6 animate-spin" /> : <Sparkles className="w-6 h-6" />}
                </div>
                <div>
                  <p className="text-sm font-bold text-[#24212C]">
                    {extracting ? 'Analyzing menu items...' : 'Upload Menu Photo or Take a Picture'}
                  </p>
                  <p className="text-[11px] text-[#77716C] mt-0.5">
                    Supports printed menus, handwritten boards, cafe cards (PNG, JPG, WebP)
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <label className="px-4 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition">
                    <Camera className="w-4 h-4" />
                    <span>Take Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      disabled={extracting}
                      onChange={handlePhotoSelected}
                    />
                  </label>
                  <label className="px-4 py-2 rounded-xl bg-white border border-[#E9E0D3] hover:bg-[#FAF3E6] text-[#24212C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition">
                    <Upload className="w-4 h-4 text-[#25A56A]" />
                    <span>Upload Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={extracting}
                      onChange={handlePhotoSelected}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowTextBox((v) => !v)}
                    className="px-4 py-2 rounded-xl bg-white border border-[#E9E0D3] hover:bg-[#FAF3E6] text-[#24212C] text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <FileText className="w-4 h-4 text-[#25A56A]" />
                    <span>Paste Menu Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddBlankRow}
                    className="px-4 py-2 rounded-xl bg-white border border-[#E9E0D3] hover:bg-[#FAF3E6] text-[#24212C] text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <Plus className="w-4 h-4 text-[#25A56A]" />
                    <span>Add Item</span>
                  </button>
                </div>
              </div>

              {showTextBox && (
                <div className="p-4 rounded-[14px] bg-[#FAF3E6]/70 border border-[#E9E0D3] space-y-2.5">
                  <label className="text-xs font-bold text-[#24212C] block">
                    Paste Menu Text (one item per line, e.g. <code>Chicken Biriyani - 180</code>)
                  </label>
                  <textarea
                    rows={5}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder={'Biriyani\nChicken Biriyani - 180\nBeef Biriyani - 200\n\nBeverages\nLime Juice - 40\nSulaimani Tea - 20'}
                    className="w-full p-3 rounded-xl bg-white border border-[#E9E0D3] text-xs font-mono outline-none focus:border-[#25A56A]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTextBox(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#77716C] hover:bg-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleParseText}
                      disabled={extracting || !rawText.trim()}
                      className="px-4 py-1.5 rounded-lg bg-[#25A56A] text-white text-xs font-bold disabled:opacity-50"
                    >
                      Extract Items from Text
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Source Photo Preview + Saved Menus */}
            <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-5 flex flex-col gap-4">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#77716C] mb-2">
                  Uploaded Menu Preview
                </h3>
                <div className="aspect-[4/3] rounded-[14px] bg-[#FAF3E6] border border-[#E9E0D3] overflow-hidden flex items-center justify-center">
                  {previewSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previewSrc} alt={previewName || 'Menu preview'} className="w-full h-full object-contain" />
                  ) : (
                    <div className="text-center text-[#9E9790] p-4">
                      <ImageIcon className="w-8 h-8 mx-auto mb-1 opacity-50" />
                      <p className="text-[11px]">No photo uploaded yet</p>
                    </div>
                  )}
                </div>
              </div>

              {savedMenus.length > 0 && (
                <div className="pt-2 border-t border-[#E9E0D3]">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#77716C] mb-2">
                    Saved Menus ({savedMenus.length})
                  </h3>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {savedMenus.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#FAF3E6]/70 border border-[#E9E0D3] text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMenuName(m.name);
                            setMenuSubtitle(m.subtitle);
                            setItems(m.items);
                          }}
                          className="text-left min-w-0 flex-1"
                        >
                          <p className="font-bold text-[#24212C] truncate">{m.name}</p>
                          <p className="text-[10px] text-[#77716C]">{m.items.length} items</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => router.push(`/backoffice/design-studio?menuId=${encodeURIComponent(m.id)}`)}
                          className="px-2 py-1 rounded-lg bg-[#25A56A] text-white text-[10px] font-bold shrink-0"
                        >
                          Design
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Extracted / Editable Items List */}
          <div className="bg-white rounded-[18px] border border-[#E9E0D3] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E9E0D3] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[#24212C]">
                  Menu Items ({items.length})
                </h2>
                <p className="text-[11px] text-[#77716C]">
                  Duplicates already in Inventory are automatically unchecked so nothing gets duplicated.
                </p>
              </div>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => persistCurrentMenu()}
                  className="px-3 py-1.5 rounded-lg border border-[#E9E0D3] hover:bg-[#FAF3E6] text-xs font-bold text-[#24212C]"
                >
                  Save Menu Draft
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <div className="p-12 text-center text-[#77716C] text-xs space-y-2">
                <UtensilsCrossed className="w-8 h-8 mx-auto text-[#D6CCBD]" />
                <p className="font-semibold">No items yet. Take a menu photo, upload an image, or paste menu text.</p>
              </div>
            ) : (
              <div className="divide-y divide-[#E9E0D3]/70">
                {items.map((item) => (
                  <div key={item.id} className="p-4 flex flex-col md:flex-row md:items-center gap-3 hover:bg-[#FFFBF2]/70">
                    <div className="flex items-center gap-3 shrink-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) => updateItem(item.id, { selected: e.target.checked })}
                        className="w-4 h-4 accent-[#25A56A] rounded"
                      />
                      <label className="relative w-12 h-12 rounded-xl overflow-hidden border border-[#E9E0D3] bg-[#FAF3E6] shrink-0 cursor-pointer group">
                        {item.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.image} alt={item.title} className="w-full h-full object-cover" />
                        )}
                        <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                          {uploadingItemId === item.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleItemImageUpload(item.id, e)}
                        />
                      </label>
                    </div>

                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => updateItem(item.id, { title: e.target.value })}
                          placeholder="Item name"
                          className="w-full px-3 py-2 rounded-lg border border-[#E9E0D3] font-bold outline-none focus:border-[#25A56A]"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={item.category}
                          onChange={(e) => updateItem(item.id, { category: e.target.value })}
                          placeholder="Category"
                          className="w-full px-3 py-2 rounded-lg border border-[#E9E0D3] outline-none focus:border-[#25A56A]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-[#77716C] font-bold">{currency}</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.price}
                            onChange={(e) => updateItem(item.id, { price: Number(e.target.value) || 0 })}
                            className="w-full pl-6 pr-2 py-2 rounded-lg border border-[#E9E0D3] font-mono font-bold outline-none focus:border-[#25A56A]"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => updateItem(item.id, { description: e.target.value })}
                          placeholder="Short description (optional)"
                          className="w-full px-3 py-2 rounded-lg border border-[#E9E0D3] outline-none focus:border-[#25A56A]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.addedToInventory && (
                        <span className="px-2 py-1 rounded-full bg-[#E9F8F0] text-[#156E44] text-[10px] font-bold whitespace-nowrap">
                          In Inventory
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                        className="p-2 rounded-lg text-[#77716C] hover:text-red-600 hover:bg-red-50"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
