import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export interface ExternalProductMetadata {
  source: string;
  canonicalBarcode: string;
  rawCode: string;
  codeType: 'BARCODE' | 'QR_GS1' | 'QR_JSON' | 'QR_URL' | 'QR_TEXT';
  title?: string;
  brand?: string;
  category?: string;
  unit?: string;
  description?: string;
  image?: string;
  suggestedPrice?: number;
}

const GTIN_REGEX = /^\d{8,14}$/;

function isSafePublicUrl(rawUrl: string): URL | null {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      host.startsWith('[::1]') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^0\./.test(host)
    ) {
      return null;
    }
    return u;
  } catch {
    return null;
  }
}

function deterministicQrKey(raw: string): string {
  const hash = createHash('sha256').update(raw.trim()).digest('hex').slice(0, 12).toUpperCase();
  return `QR-${hash}`;
}

function parseScannedCode(raw: string): {
  canonicalBarcode: string;
  codeType: ExternalProductMetadata['codeType'];
  numericGtin: string | null;
  jsonPayload?: Record<string, any>;
  url?: URL;
} {
  const trimmed = raw.trim();

  // 1. Plain numeric EAN/UPC/GTIN barcode
  if (GTIN_REGEX.test(trimmed)) {
    return { canonicalBarcode: trimmed, codeType: 'BARCODE', numericGtin: trimmed };
  }

  // 2. JSON QR code payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        const candidateCode = String(
          parsed.gtin || parsed.ean || parsed.upc || parsed.barcode || parsed.sku || ''
        ).trim();
        const canonical = candidateCode || deterministicQrKey(trimmed);
        return {
          canonicalBarcode: canonical.slice(0, 64),
          codeType: 'QR_JSON',
          numericGtin: GTIN_REGEX.test(candidateCode) ? candidateCode : null,
          jsonPayload: parsed,
        };
      }
    } catch {
      // Not valid JSON, continue parsing
    }
  }

  // 3. GS1 Digital Link or public URL QR code
  const safeUrl = isSafePublicUrl(trimmed);
  if (safeUrl) {
    // Match GS1 Digital Link path: /01/<gtin>
    const gs1Match = safeUrl.pathname.match(/\/01\/(\d{8,14})(?:\/|$)/);
    if (gs1Match) {
      return {
        canonicalBarcode: gs1Match[1],
        codeType: 'QR_GS1',
        numericGtin: gs1Match[1],
        url: safeUrl,
      };
    }
    // Check common query params for embedded barcode
    for (const key of ['gtin', 'ean', 'upc', 'barcode', 'code']) {
      const val = (safeUrl.searchParams.get(key) || '').trim();
      if (GTIN_REGEX.test(val)) {
        return {
          canonicalBarcode: val,
          codeType: 'QR_GS1',
          numericGtin: val,
          url: safeUrl,
        };
      }
    }
    return {
      canonicalBarcode: deterministicQrKey(safeUrl.origin + safeUrl.pathname + safeUrl.search),
      codeType: 'QR_URL',
      numericGtin: null,
      url: safeUrl,
    };
  }

  // 4. Embedded GTIN inside plain text QR (e.g. "GTIN:8901030000015" or "EAN 8901030000015")
  const embedded = trimmed.match(/(?:gtin|ean|upc|barcode)[:\s=]+(\d{8,14})/i);
  if (embedded) {
    return {
      canonicalBarcode: embedded[1],
      codeType: 'QR_GS1',
      numericGtin: embedded[1],
    };
  }

  // 5. Generic non-numeric QR/code string
  return {
    canonicalBarcode: trimmed.length <= 64 ? trimmed : deterministicQrKey(trimmed),
    codeType: 'QR_TEXT',
    numericGtin: null,
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 3500): Promise<any | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json', 'User-Agent': 'OURSELL-POS/1.0' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function lookupOpenFacts(
  barcode: string,
  subdomain: 'world.openfoodfacts.org' | 'world.openbeautyfacts.org' | 'world.openproductsfacts.org',
  sourceLabel: string
): Promise<Partial<ExternalProductMetadata> | null> {
  const json = await fetchJsonWithTimeout(
    `https://${subdomain}/api/v0/product/${encodeURIComponent(barcode)}.json`,
    3800
  );
  if (!json || json.status !== 1 || !json.product) return null;
  const p = json.product;
  const title = String(p.product_name || p.product_name_en || p.generic_name || '').trim();
  if (!title) return null;
  return {
    source: sourceLabel,
    title,
    brand: p.brands ? String(p.brands).split(',')[0].trim() : '',
    category: p.categories_tags?.[0]
      ? String(p.categories_tags[0]).replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')
      : 'Grocery',
    unit: p.quantity ? String(p.quantity).trim() : 'Pcs',
    description: p.generic_name ? String(p.generic_name).trim().slice(0, 200) : '',
    image: String(p.image_front_url || p.image_front_small_url || p.image_url || '').trim(),
  };
}

async function lookupUpcItemDb(barcode: string): Promise<Partial<ExternalProductMetadata> | null> {
  const json = await fetchJsonWithTimeout(
    `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`,
    3800
  );
  const item = json?.items?.[0];
  if (!item?.title) return null;
  const image = Array.isArray(item.images) && item.images.length > 0 ? String(item.images[0] || '') : '';
  const priceCandidates = [item.msrp, item.lowest_recorded_price, item.highest_recorded_price]
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0);
  const rawCat = String(item.category || '').split('>').pop()?.trim() || 'Supermarket';
  return {
    source: 'UPCitemdb',
    title: String(item.title).trim(),
    brand: String(item.brand || '').trim(),
    category: rawCat,
    unit: String(item.size || 'Pcs').trim(),
    description: String(item.description || '').trim().slice(0, 200),
    image: image.startsWith('https://') || image.startsWith('http://') ? image : '',
    suggestedPrice: priceCandidates.length > 0 ? priceCandidates[0] : undefined,
  };
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function extractMeta(html: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const r1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i');
    const r2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i');
    const m = html.match(r1) || html.match(r2);
    if (m?.[1]) return decodeHtmlEntities(m[1]);
  }
  return '';
}

async function lookupPublicUrlMetadata(url: URL): Promise<Partial<ExternalProductMetadata> | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'follow',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'Mozilla/5.0 (compatible; OURSELL-POS/1.0)',
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return null;

    // Limit read to first ~150KB for speed & memory safety
    const rawHtml = (await res.text()).slice(0, 150_000);
    const ogTitle =
      extractMeta(rawHtml, ['og:title', 'twitter:title']) ||
      decodeHtmlEntities(rawHtml.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '');
    const ogImageRaw = extractMeta(rawHtml, ['og:image', 'twitter:image', 'og:image:secure_url']);
    const ogImage = ogImageRaw
      ? (() => {
          try {
            return new URL(ogImageRaw, url.toString()).toString();
          } catch {
            return '';
          }
        })()
      : '';
    const ogDesc = extractMeta(rawHtml, ['og:description', 'description', 'twitter:description']);
    const brand = extractMeta(rawHtml, ['product:brand', 'og:site_name']);
    const priceRaw = extractMeta(rawHtml, ['product:price:amount', 'og:price:amount']);
    const price = Number(priceRaw);

    if (!ogTitle && !ogImage) return null;
    return {
      source: 'Public QR Product Page',
      title: ogTitle.slice(0, 140),
      brand: brand.slice(0, 60),
      category: 'General',
      unit: 'Pcs',
      description: ogDesc.slice(0, 200),
      image: ogImage,
      suggestedPrice: Number.isFinite(price) && price > 0 ? price : undefined,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchUniversalExternalLookup(rawCode: string): Promise<ExternalProductMetadata | null> {
  const parsed = parseScannedCode(rawCode);

  // 1. JSON QR payload directly contains product details
  if (parsed.codeType === 'QR_JSON' && parsed.jsonPayload) {
    const jp = parsed.jsonPayload;
    const title = String(jp.title || jp.name || jp.productName || jp.product || '').trim();
    const image = String(jp.image || jp.imageUrl || jp.img || jp.photo || '').trim();
    const price = Number(jp.sellingPrice ?? jp.price ?? jp.mrp ?? 0);
    if (title || image) {
      return {
        source: 'QR Product Data',
        canonicalBarcode: parsed.canonicalBarcode,
        rawCode,
        codeType: parsed.codeType,
        title: title || 'QR Product',
        brand: String(jp.brand || '').trim(),
        category: String(jp.category || 'General').trim(),
        unit: String(jp.unit || 'Pcs').trim(),
        description: String(jp.description || '').trim().slice(0, 200),
        image: image.startsWith('http://') || image.startsWith('https://') ? image : '',
        suggestedPrice: Number.isFinite(price) && price > 0 ? price : undefined,
      };
    }
  }

  // 2. Numeric GTIN/EAN/UPC barcode (direct or extracted from GS1 QR): query 4 public databases in parallel
  let bestMeta: Partial<ExternalProductMetadata> | null = null;
  if (parsed.numericGtin) {
    const gtin = parsed.numericGtin;
    const results = await Promise.all([
      lookupOpenFacts(gtin, 'world.openfoodfacts.org', 'OpenFoodFacts'),
      lookupOpenFacts(gtin, 'world.openbeautyfacts.org', 'OpenBeautyFacts'),
      lookupOpenFacts(gtin, 'world.openproductsfacts.org', 'OpenProductsFacts'),
      lookupUpcItemDb(gtin),
    ]);

    const hits = results.filter((r): r is Partial<ExternalProductMetadata> => Boolean(r?.title));
    if (hits.length > 0) {
      // Prefer a hit that has BOTH title and image, then merge missing fields from other hits
      bestMeta = hits.find((h) => h.image) || hits[0];
      for (const h of hits) {
        if (!bestMeta.image && h.image) bestMeta.image = h.image;
        if (!bestMeta.brand && h.brand) bestMeta.brand = h.brand;
        if (!bestMeta.suggestedPrice && h.suggestedPrice) bestMeta.suggestedPrice = h.suggestedPrice;
        if (!bestMeta.description && h.description) bestMeta.description = h.description;
      }
    }
  }

  // 3. Public URL QR code fallback (fetches Open Graph product title + image + price)
  if ((!bestMeta || !bestMeta.image) && parsed.url) {
    const urlMeta = await lookupPublicUrlMetadata(parsed.url);
    if (urlMeta) {
      if (!bestMeta) {
        bestMeta = urlMeta;
      } else {
        if (!bestMeta.image && urlMeta.image) bestMeta.image = urlMeta.image;
        if (!bestMeta.title && urlMeta.title) bestMeta.title = urlMeta.title;
        if (!bestMeta.suggestedPrice && urlMeta.suggestedPrice) bestMeta.suggestedPrice = urlMeta.suggestedPrice;
      }
    }
  }

  if (!bestMeta) {
    return null;
  }

  return {
    source: bestMeta.source || 'Public Catalog',
    canonicalBarcode: parsed.canonicalBarcode,
    rawCode,
    codeType: parsed.codeType,
    title: bestMeta.title,
    brand: bestMeta.brand,
    category: bestMeta.category || 'Grocery',
    unit: bestMeta.unit || 'Pcs',
    description: bestMeta.description,
    image: bestMeta.image,
    suggestedPrice: bestMeta.suggestedPrice,
  };
}

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const { searchParams } = new URL(request.url);
    const rawBarcode = (searchParams.get('barcode') || '').trim();
    if (!rawBarcode) {
      return NextResponse.json({ success: false, error: 'Barcode or QR value is required' }, { status: 400 });
    }

    const parsed = parseScannedCode(rawBarcode);
    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    // 1. Check canonical barcode FIRST (prevents duplicates across GS1 QR & raw EAN scans)
    const lookupKeys = Array.from(new Set([parsed.canonicalBarcode, rawBarcode].filter(Boolean)));
    for (const key of lookupKeys) {
      const { data, error } = await (supabase as any).rpc('rpc_pos_barcode_product', {
        p_session_token: guard.session.sessionToken,
        p_action: 'LOOKUP',
        p_barcode: key,
      });

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      if (data?.found && data?.product) {
        return NextResponse.json({
          success: true,
          found: true,
          canonicalBarcode: data.product.barcode,
          product: data.product,
          externalMetadata: null,
        });
      }
    }

    // 2. Query universal public product databases & QR metadata
    const externalMetadata = await fetchUniversalExternalLookup(rawBarcode);

    return NextResponse.json({
      success: true,
      found: false,
      canonicalBarcode: parsed.canonicalBarcode,
      codeType: parsed.codeType,
      product: null,
      externalMetadata,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Barcode/QR lookup failed' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_barcode_products', 'manage_inventory', 'inventory_edit'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json();
    const { barcode, product } = body;

    if (!barcode || !product?.title) {
      return NextResponse.json(
        { success: false, error: 'Barcode/QR code and product title are required.' },
        { status: 400 }
      );
    }

    const parsed = parseScannedCode(String(barcode));
    const canonicalCode = parsed.canonicalBarcode;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_barcode_product', {
      p_session_token: guard.session.sessionToken,
      p_action: 'REGISTER',
      p_barcode: canonicalCode,
      p_product: product,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Product registration failed' },
      { status: 500 }
    );
  }
}
