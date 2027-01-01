'use client';

import React, { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { usePosStore } from '@/store/usePosStore';
import { db } from '@/db/posDb';
import { getCached } from '@/lib/clientCache';
import {
  buildDishPlaceholderImage,
  DESIGN_SIZES,
  DESIGN_THEMES,
  loadSavedDesigns,
  loadSavedMenus,
  saveDesigns,
  type DesignDocType,
  type DesignDocument,
  type DesignSizeId,
  type DesignThemeId,
  type MenuDishItem,
} from '@/types/studio';
import type { Product } from '@/types/pos';
import {
  Palette,
  Download,
  Printer,
  Plus,
  Trash2,
  Save,
  Package,
  UtensilsCrossed,
  Sparkles,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  Megaphone,
  Tag,
} from 'lucide-react';

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function DesignStudioInner() {
  const searchParams = useSearchParams();
  const menuIdParam = searchParams.get('menuId');
  const { activeBrandId, brandName, currency } = usePosStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedDesigns, setSavedDesigns] = useState<DesignDocument[]>([]);

  const [docType, setDocType] = useState<DesignDocType>('MENU');
  const [sizeId, setSizeId] = useState<DesignSizeId>('A4_PORTRAIT');
  const [themeId, setThemeId] = useState<DesignThemeId>('WARM_EMERALD');
  const [headline, setHeadline] = useState('SPECIAL MENU');
  const [subheadline, setSubheadline] = useState('Freshly Prepared Everyday');
  const [storeTitle, setStoreTitle] = useState(brandName || 'OURSELL STORE');
  const [badgeText, setBadgeText] = useState('LIMITED TIME');
  const [footerText, setFooterText] = useState('Thank you for visiting us!');
  const [contactInfo, setContactInfo] = useState('Call / WhatsApp for orders');
  const [showPrices, setShowPrices] = useState(true);
  const [showImages, setShowImages] = useState(true);
  const [showDescriptions, setShowDescriptions] = useState(true);
  const [items, setItems] = useState<MenuDishItem[]>([]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3500);
  };

  useEffect(() => {
    if (brandName) setStoreTitle(brandName.toUpperCase());
  }, [brandName]);

  // Load saved designs & initial menu / inventory items
  useEffect(() => {
    const slug = activeBrandId || 'default';
    setSavedDesigns(loadSavedDesigns(slug));
    const menus = loadSavedMenus(slug);
    const chosenMenu = menuIdParam ? menus.find((m) => m.id === menuIdParam) : menus[0];
    if (chosenMenu && chosenMenu.items.length > 0) {
      setDocType('MENU');
      setHeadline(chosenMenu.name.toUpperCase());
      setSubheadline(chosenMenu.subtitle || 'Freshly Prepared Everyday');
      setItems(chosenMenu.items.map((it) => ({ ...it, selected: true })));
      return;
    }

    // Fallback to Inventory products so Design Studio always has real store items ready
    const cachedProds = getCached<Product[]>(`products:${slug}`)?.data;
    if (cachedProds && cachedProds.length > 0) {
      setItems(
        cachedProds.slice(0, 12).map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category || 'Specials',
          price: Number(p.sellingPrice) || 0,
          unit: p.unit || 'Pcs',
          description: p.brand || '',
          image: p.image || buildDishPlaceholderImage(p.title, p.category || 'Store'),
          stock: p.stock,
          selected: true,
        }))
      );
      return;
    }

    db.products
      .limit(12)
      .toArray()
      .then((prods) => {
        if (prods.length > 0) {
          setItems(
            prods.map((p) => ({
              id: p.id,
              title: p.title,
              category: p.category || 'Specials',
              price: Number(p.sellingPrice) || 0,
              unit: p.unit || 'Pcs',
              description: p.brand || '',
              image: p.image || buildDishPlaceholderImage(p.title, p.category || 'Store'),
              stock: p.stock,
              selected: true,
            }))
          );
        }
      })
      .catch(() => {});
  }, [activeBrandId, menuIdParam]);

  const theme = DESIGN_THEMES[themeId];
  const size = DESIGN_SIZES[sizeId];
  const visibleItems = items.filter((it) => it.selected && it.title.trim().length > 0);

  // High-resolution offline-safe Canvas renderer (exact 1:1 preview & PNG export!)
  const renderToCanvas = useCallback(
    async (canvas: HTMLCanvasElement) => {
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = size.width;
      const H = size.height;
      const pad = Math.round(W * 0.06);

      // Background
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, W, H);

      // Decorative accent glow circles
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.arc(W * 0.9, H * 0.08, W * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(W * 0.08, H * 0.92, W * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Inner framed card border
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = Math.max(3, Math.round(W * 0.004));
      drawRoundedRect(ctx, pad * 0.6, pad * 0.6, W - pad * 1.2, H - pad * 1.2, 32);
      ctx.stroke();

      // Header top accent bar
      ctx.fillStyle = theme.accent;
      drawRoundedRect(ctx, pad * 0.6, pad * 0.6, W - pad * 1.2, 18, 12);
      ctx.fill();

      let cursorY = pad + 42;

      // Store name & badge
      ctx.textAlign = 'center';
      if (badgeText.trim()) {
        ctx.font = `800 ${Math.round(W * 0.022)}px system-ui, -apple-system, sans-serif`;
        const bw = Math.min(W - pad * 2, ctx.measureText(badgeText.toUpperCase()).width + 48);
        const bh = Math.round(W * 0.044);
        ctx.fillStyle = theme.badgeBg;
        drawRoundedRect(ctx, (W - bw) / 2, cursorY - bh * 0.72, bw, bh, bh / 2);
        ctx.fill();
        ctx.fillStyle = theme.badgeText;
        ctx.fillText(badgeText.toUpperCase(), W / 2, cursorY + bh * 0.04);
        cursorY += bh + 22;
      }

      ctx.fillStyle = theme.accent;
      ctx.font = `800 ${Math.round(W * 0.028)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText((storeTitle || 'OURSELL STORE').toUpperCase(), W / 2, cursorY);
      cursorY += Math.round(W * 0.068);

      // Headline
      ctx.fillStyle = theme.text;
      const headFontSize =
        docType === 'NOTICE' || docType === 'POSTER'
          ? Math.round(W * 0.068)
          : Math.round(W * 0.056);
      ctx.font = `900 ${headFontSize}px system-ui, -apple-system, sans-serif`;
      const headLines = wrapCanvasText(ctx, headline || 'DESIGN TITLE', W - pad * 2.4, 2);
      for (const hl of headLines) {
        ctx.fillText(hl, W / 2, cursorY);
        cursorY += headFontSize * 1.12;
      }

      // Subheadline
      if (subheadline.trim()) {
        ctx.fillStyle = theme.muted;
        const subSize = Math.round(W * 0.028);
        ctx.font = `600 ${subSize}px system-ui, -apple-system, sans-serif`;
        const subLines = wrapCanvasText(ctx, subheadline, W - pad * 2.6, 2);
        for (const sl of subLines) {
          ctx.fillText(sl, W / 2, cursorY);
          cursorY += subSize * 1.35;
        }
      }

      // Divider
      cursorY += 16;
      ctx.fillStyle = theme.accent;
      drawRoundedRect(ctx, W / 2 - 70, cursorY, 140, 6, 3);
      ctx.fill();
      cursorY += 42;

      const footerReserve = 150;
      const availableH = Math.max(180, H - cursorY - footerReserve);

      if (docType === 'NOTICE') {
        // Large centered notice body card
        ctx.fillStyle = theme.surface;
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 3;
        drawRoundedRect(ctx, pad * 1.1, cursorY, W - pad * 2.2, Math.min(availableH, H * 0.45), 28);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = theme.text;
        ctx.textAlign = 'center';
        const bodySize = Math.round(W * 0.032);
        ctx.font = `600 ${bodySize}px system-ui, -apple-system, sans-serif`;
        const noticeText =
          visibleItems.length > 0
            ? visibleItems.map((i) => `${i.title}${showPrices && i.price > 0 ? ` — ${currency}${i.price}` : ''}`).join('\n')
            : subheadline || 'Notice details here.';
        const rawLines = noticeText.split('\n').slice(0, 8);
        let ly = cursorY + Math.round(W * 0.075);
        for (const rl of rawLines) {
          const wrapped = wrapCanvasText(ctx, rl, W - pad * 3.2, 2);
          for (const wLine of wrapped) {
            ctx.fillText(wLine, W / 2, ly);
            ly += bodySize * 1.48;
          }
        }
      } else {
        // Grid/List of menu or offer items
        const isWide = W >= H;
        const cols = isWide ? 2 : visibleItems.length > 6 ? 2 : 1;
        const colGap = 24;
        const cardW = (W - pad * 2 - colGap * (cols - 1)) / cols;
        const maxRows = Math.max(1, Math.min(Math.ceil(visibleItems.length / cols), isWide ? 4 : 7));
        const rowGap = 18;
        const cardH = Math.min(
          isWide ? 148 : 132,
          Math.max(82, (availableH - rowGap * (maxRows - 1)) / maxRows)
        );

        // Preload local/data-URL & CORS-allowed images safely
        const loadImg = (src?: string): Promise<HTMLImageElement | null> =>
          new Promise((resolve) => {
            if (!src || !showImages) return resolve(null);
            const img = new Image();
            img.crossOrigin = 'anonymous';
            const timer = setTimeout(() => resolve(null), 1500);
            img.onload = () => {
              clearTimeout(timer);
              resolve(img);
            };
            img.onerror = () => {
              clearTimeout(timer);
              resolve(null);
            };
            img.src = src;
          });

        const drawSlice = visibleItems.slice(0, cols * maxRows);
        const loadedImgs = await Promise.all(drawSlice.map((it) => loadImg(it.image)));

        ctx.textAlign = 'left';
        drawSlice.forEach((item, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = pad + col * (cardW + colGap);
          const y = cursorY + row * (cardH + rowGap);

          // Card surface
          ctx.fillStyle = theme.surface;
          ctx.strokeStyle = theme.border;
          ctx.lineWidth = 2;
          drawRoundedRect(ctx, x, y, cardW, cardH, 20);
          ctx.fill();
          ctx.stroke();

          let textX = x + 22;
          const imgSize = Math.round(cardH - 28);
          const imgEl = loadedImgs[idx];
          if (showImages && imgEl) {
            ctx.save();
            drawRoundedRect(ctx, x + 14, y + 14, imgSize, imgSize, 14);
            ctx.clip();
            ctx.drawImage(imgEl, x + 14, y + 14, imgSize, imgSize);
            ctx.restore();
            textX = x + 14 + imgSize + 18;
          }

          const priceReserve = showPrices ? 130 : 20;
          const textMaxW = Math.max(80, x + cardW - textX - priceReserve);

          ctx.fillStyle = theme.text;
          const titleFontSize = Math.round(Math.min(30, cardH * 0.24));
          ctx.font = `800 ${titleFontSize}px system-ui, -apple-system, sans-serif`;
          const titleLines = wrapCanvasText(ctx, item.title, textMaxW, 2);
          let ty = y + (showDescriptions && item.description ? cardH * 0.36 : cardH * 0.56);
          for (const tl of titleLines) {
            ctx.fillText(tl, textX, ty);
            ty += titleFontSize * 1.15;
          }

          if (showDescriptions && item.description) {
            ctx.fillStyle = theme.muted;
            ctx.font = `500 ${Math.round(Math.min(20, cardH * 0.16))}px system-ui, -apple-system, sans-serif`;
            const descLines = wrapCanvasText(ctx, item.description, textMaxW, 1);
            if (descLines[0]) ctx.fillText(descLines[0], textX, Math.min(y + cardH - 18, ty + 6));
          }

          if (showPrices) {
            ctx.textAlign = 'right';
            ctx.fillStyle = theme.accent;
            ctx.font = `900 ${Math.round(Math.min(34, cardH * 0.28))}px system-ui, -apple-system, sans-serif`;
            ctx.fillText(`${currency}${Number(item.price || 0).toFixed(0)}`, x + cardW - 22, y + cardH * 0.58);
            ctx.textAlign = 'left';
          }
        });
      }

      // Footer
      ctx.textAlign = 'center';
      const footY = H - pad - 40;
      if (footerText.trim()) {
        ctx.fillStyle = theme.text;
        ctx.font = `800 ${Math.round(W * 0.024)}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(footerText, W / 2, footY);
      }
      if (contactInfo.trim()) {
        ctx.fillStyle = theme.muted;
        ctx.font = `600 ${Math.round(W * 0.02)}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(contactInfo, W / 2, footY + Math.round(W * 0.032));
      }
    },
    [
      size,
      theme,
      docType,
      headline,
      subheadline,
      storeTitle,
      badgeText,
      footerText,
      contactInfo,
      showPrices,
      showImages,
      showDescriptions,
      visibleItems,
      currency,
    ]
  );

  useEffect(() => {
    if (canvasRef.current) {
      renderToCanvas(canvasRef.current).catch(() => {});
    }
  }, [renderToCanvas]);

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    await renderToCanvas(canvas);
    try {
      const link = document.createElement('a');
      link.download = `${(headline || 'oursell-design').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('High-resolution PNG downloaded!');
    } catch {
      showToast('Could not export image (try disabling external image URLs or uploading photos directly).');
    }
  };

  const handlePrint = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    await renderToCanvas(canvas);
    const dataUrl = canvas.toDataURL('image/png');
    const win = window.open('', '_blank', 'width=900,height=1100');
    if (!win) return;
    win.document.write(
      `<html><head><title>${headline}</title><style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#fff}img{max-width:100%;max-height:100vh;object-fit:contain}@media print{img{width:100%;height:auto}}</style></head><body><img src="${dataUrl}" onload="window.print();"/></body></html>`
    );
    win.document.close();
  };

  const handleSaveDesign = () => {
    const slug = activeBrandId || 'default';
    const doc: DesignDocument = {
      id: `dsn-${Date.now()}`,
      brandId: slug,
      docType,
      sizeId,
      themeId,
      headline,
      subheadline,
      storeName: storeTitle,
      badgeText,
      footerText,
      contactInfo,
      showPrices,
      showImages,
      showDescriptions,
      items,
      updatedAt: new Date().toISOString(),
    };
    const next = [doc, ...savedDesigns.filter((d) => d.headline !== doc.headline)].slice(0, 20);
    setSavedDesigns(next);
    saveDesigns(slug, next);
    showToast('Design saved locally!');
  };

  const handleLoadFromInventory = async () => {
    const prods = await db.products.toArray().catch(() => []);
    const filtered = activeBrandId ? prods.filter((p) => !p.brandId || p.brandId === activeBrandId) : prods;
    if (filtered.length === 0) {
      showToast('No products found in Inventory yet.');
      return;
    }
    setItems(
      filtered.slice(0, 14).map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category || 'Products',
        price: Number(p.sellingPrice) || 0,
        unit: p.unit || 'Pcs',
        description: p.brand || '',
        image: p.image || buildDishPlaceholderImage(p.title, p.category || 'Store'),
        stock: p.stock,
        selected: true,
      }))
    );
    showToast(`Loaded ${Math.min(14, filtered.length)} products from Inventory.`);
  };

  const handleLoadFromMenu = () => {
    const menus = loadSavedMenus(activeBrandId || 'default');
    if (menus.length === 0) {
      showToast('No saved Menu yet. Extract one in the Menu section first!');
      return;
    }
    const latest = menus[0];
    setDocType('MENU');
    setHeadline(latest.name.toUpperCase());
    setSubheadline(latest.subtitle || 'Freshly Prepared Daily');
    setItems(latest.items.map((it) => ({ ...it, selected: true })));
    showToast(`Loaded menu "${latest.name}" (${latest.items.length} items).`);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#FAF3E6]">
      <PosSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <PosHeader />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 pb-24 md:pb-8 space-y-4">
          {/* Top Bar */}
          <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/25 text-[#25A56A] flex items-center justify-center shrink-0">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-[#24212C]">Design Studio</h1>
                <p className="text-xs text-[#77716C]">
                  Design editable Menus, Posters, Promo Flyers &amp; Notices — export high-res PNG or Print anytime (works offline).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveDesign}
                className="px-3.5 py-2 rounded-xl border border-[#E9E0D3] hover:bg-[#FAF3E6] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5 text-[#25A56A]" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-3.5 py-2 rounded-xl bg-[#24212C] hover:bg-[#332E3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5 text-[#FFD84D]" />
                <span>Print / PDF</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                className="px-4 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>

          {notice && (
            <div className="px-4 py-2.5 rounded-xl bg-[#E9F8F0] border border-[#25A56A]/30 text-[#156E44] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left Controls */}
            <div className="xl:col-span-5 space-y-4">
              {/* Type & Size */}
              <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-4 space-y-4 text-xs">
                <div>
                  <label className="font-extrabold uppercase tracking-wider text-[10px] text-[#77716C] block mb-2">
                    Design Type
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { id: 'MENU', label: 'Menu', icon: UtensilsCrossed },
                      { id: 'POSTER', label: 'Poster', icon: ImageIcon },
                      { id: 'OFFER', label: 'Offer', icon: Tag },
                      { id: 'NOTICE', label: 'Notice', icon: Megaphone },
                    ].map((dt) => {
                      const Icon = dt.icon;
                      return (
                        <button
                          key={dt.id}
                          type="button"
                          onClick={() => {
                            setDocType(dt.id as DesignDocType);
                            if (dt.id === 'NOTICE') setHeadline('IMPORTANT NOTICE');
                            if (dt.id === 'OFFER') setHeadline('MEGA OFFER TODAY');
                            if (dt.id === 'POSTER') setHeadline('GRAND SPECIALS');
                            if (dt.id === 'MENU') setHeadline('SPECIAL MENU');
                          }}
                          className={`p-2 rounded-xl border font-bold flex flex-col items-center gap-1 transition ${
                            docType === dt.id
                              ? 'bg-[#E9F8F0] border-[#25A56A] text-[#156E44]'
                              : 'bg-white border-[#E9E0D3] text-[#5B5550] hover:bg-[#FAF3E6]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{dt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="font-extrabold uppercase tracking-wider text-[10px] text-[#77716C] block mb-2">
                    Canvas Size
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.values(DESIGN_SIZES) as Array<(typeof DESIGN_SIZES)[DesignSizeId]>).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => setSizeId(sz.id)}
                        className={`px-3 py-1.5 rounded-lg border font-bold transition ${
                          sizeId === sz.id
                            ? 'bg-[#25A56A] border-[#25A56A] text-white'
                            : 'bg-[#FAF3E6]/65 border-[#E9E0D3] text-[#5B5550] hover:bg-[#F5EFE4]'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="font-extrabold uppercase tracking-wider text-[10px] text-[#77716C] block mb-2">
                    Color Theme
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {(Object.values(DESIGN_THEMES) as Array<(typeof DESIGN_THEMES)[DesignThemeId]>).map((th) => (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => setThemeId(th.id)}
                        className={`p-1.5 rounded-xl border text-center transition ${
                          themeId === th.id ? 'border-[#25A56A] ring-2 ring-[#25A56A]/25' : 'border-[#E9E0D3]'
                        }`}
                        title={th.name}
                      >
                        <div className="h-6 rounded-lg flex overflow-hidden border border-black/5">
                          <span className="flex-1" style={{ background: th.bg }} />
                          <span className="w-3" style={{ background: th.accent }} />
                        </div>
                        <span className="text-[9px] font-bold text-[#5B5550] block mt-1 truncate">
                          {th.name.split(' ')[0]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Copy Controls */}
              <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-bold block mb-1">Store Name</label>
                    <input
                      type="text"
                      value={storeTitle}
                      onChange={(e) => setStoreTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Top Badge</label>
                    <input
                      type="text"
                      value={badgeText}
                      onChange={(e) => setBadgeText(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold block mb-1">Headline</label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] font-extrabold"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Subheadline / Details</label>
                  <input
                    type="text"
                    value={subheadline}
                    onChange={(e) => setSubheadline(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-bold block mb-1">Footer Text</label>
                    <input
                      type="text"
                      value={footerText}
                      onChange={(e) => setFooterText(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Phone / Contact</label>
                    <input
                      type="text"
                      value={contactInfo}
                      onChange={(e) => setContactInfo(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  {[
                    { label: 'Show Prices', checked: showPrices, set: setShowPrices },
                    { label: 'Show Photos', checked: showImages, set: setShowImages },
                    { label: 'Show Descriptions', checked: showDescriptions, set: setShowDescriptions },
                  ].map((opt) => (
                    <label key={opt.label} className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={opt.checked}
                        onChange={(e) => opt.set(e.target.checked)}
                        className="accent-[#25A56A]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Items Picker */}
              <div className="bg-white rounded-[18px] border border-[#E9E0D3] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#24212C]">Design Items ({visibleItems.length})</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleLoadFromMenu}
                      className="px-2.5 py-1 rounded-lg bg-[#E9F8F0] text-[#156E44] font-bold inline-flex items-center gap-1"
                    >
                      <UtensilsCrossed className="w-3 h-3" />
                      <span>From Menu</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadFromInventory}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF3E6] border border-[#E9E0D3] text-[#24212C] font-bold inline-flex items-center gap-1"
                    >
                      <Package className="w-3 h-3" />
                      <span>Inventory</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => [
                          ...prev,
                          {
                            id: `dsn-it-${Date.now()}`,
                            title: 'New Item',
                            category: 'Special',
                            price: 99,
                            unit: 'Pcs',
                            description: '',
                            image: buildDishPlaceholderImage('New Item', 'Special'),
                            stock: 10,
                            selected: true,
                          },
                        ])
                      }
                      className="p-1.5 rounded-lg bg-[#25A56A] text-white"
                      title="Add item"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {items.map((it) => (
                    <div key={it.id} className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF3E6]/65 border border-[#E9E0D3]">
                      <input
                        type="checkbox"
                        checked={it.selected}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, selected: e.target.checked } : x))
                          )
                        }
                        className="accent-[#25A56A]"
                      />
                      <input
                        type="text"
                        value={it.title}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, title: e.target.value } : x))
                          )
                        }
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white border border-[#E9E0D3] font-semibold"
                      />
                      <input
                        type="number"
                        value={it.price}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, price: Number(e.target.value) || 0 } : x))
                          )
                        }
                        className="w-16 px-2 py-1 rounded-lg bg-white border border-[#E9E0D3] font-mono font-bold text-right"
                      />
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                        className="p-1 text-[#77716C] hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Live Canvas Preview */}
            <div className="xl:col-span-7 bg-white rounded-[18px] border border-[#E9E0D3] p-4 sm:p-6 flex flex-col items-center gap-3 sticky top-4">
              <div className="w-full flex items-center justify-between text-xs">
                <span className="font-bold text-[#24212C] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#25A56A]" />
                  Live Print Preview ({size.width} × {size.height}px)
                </span>
                <span className="text-[11px] text-[#77716C]">{size.ratioLabel}</span>
              </div>
              <div className="w-full bg-[#F5EFE4] rounded-[14px] p-4 flex items-center justify-center overflow-auto max-h-[76vh]">
                <canvas
                  ref={canvasRef}
                  className="max-w-full max-h-[70vh] rounded-xl shadow-xl border border-black/10"
                  style={{ width: 'auto', height: 'auto' }}
                />
              </div>

              {savedDesigns.length > 0 && (
                <div className="w-full pt-3 border-t border-[#E9E0D3] flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#77716C] flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" />
                    Saved:
                  </span>
                  {savedDesigns.slice(0, 6).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setDocType(d.docType);
                        setSizeId(d.sizeId);
                        setThemeId(d.themeId);
                        setHeadline(d.headline);
                        setSubheadline(d.subheadline);
                        setStoreTitle(d.storeName);
                        setBadgeText(d.badgeText);
                        setFooterText(d.footerText);
                        setContactInfo(d.contactInfo);
                        setShowPrices(d.showPrices);
                        setShowImages(d.showImages);
                        setShowDescriptions(d.showDescriptions);
                        setItems(d.items);
                      }}
                      className="px-2.5 py-1 rounded-full bg-[#FAF3E6] border border-[#E9E0D3] hover:border-[#25A56A] font-semibold"
                    >
                      {d.headline}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function DesignStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#FAF3E6] text-xs font-bold text-[#77716C]">
          Loading Design Studio...
        </div>
      }
    >
      <DesignStudioInner />
    </Suspense>
  );
}
