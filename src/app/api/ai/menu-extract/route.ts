import { NextRequest, NextResponse } from 'next/server';
import { requireStoreSession } from '@/lib/auth/serverSession';
import { callGeminiApi, getGeminiApiKey } from '@/lib/ai/gemini';
import { callOpenRouterApi, getOpenRouterApiKey } from '@/lib/ai/openrouter';

export const maxDuration = 60;

interface ExtractedItemRaw {
  title: string;
  category?: string;
  price?: number;
  unit?: string;
  description?: string;
  isVeg?: boolean;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

function parseRawMenuText(rawText: string): ExtractedItemRaw[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let currentCategory = 'Menu';
  const items: ExtractedItemRaw[] = [];

  for (const line of lines) {
    // Detect section headings (no price, short uppercase/colon line)
    const priceMatch = line.match(/(?:₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d{1,2})?)\s*(?:\/-|rs\.?|inr)?\s*$/i);
    if (!priceMatch) {
      if (line.length >= 2 && line.length <= 40 && !/^\d+$/.test(line)) {
        currentCategory = line.replace(/[:\-]+$/, '').trim() || currentCategory;
      }
      continue;
    }

    const price = Number(priceMatch[1]);
    const titlePart = line
      .slice(0, priceMatch.index)
      .replace(/[-–—:|•]+$/, '')
      .replace(/^\d+[.)]\s*/, '')
      .trim();

    if (titlePart.length < 2) continue;

    items.push({
      title: titlePart.slice(0, 120),
      category: currentCategory,
      price: Number.isFinite(price) && price >= 0 ? price : 0,
      unit: 'Plate',
      description: '',
    });
  }

  return items;
}

function parseJsonFromAi(text: string): ExtractedItemRaw[] {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const tryParse = (str: string) => {
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.items)) return parsed.items;
    return [];
  };

  try {
    return tryParse(candidate);
  } catch {
    const arrMatch = candidate.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try {
        return tryParse(arrMatch[0]);
      } catch {
        return [];
      }
    }
    return [];
  }
}

async function extractWithGemini(base64Data: string, mimeType: string): Promise<ExtractedItemRaw[] | null> {
  if (!getGeminiApiKey()) return null;

  const prompt = [
    'You are reading a photo or scan of a restaurant/cafe/bakery/retail menu.',
    'Extract EVERY visible menu item accurately into a JSON object with shape:',
    '{"items":[{"title":"string","category":"string","price":number,"unit":"string","description":"string","isVeg":boolean|null}]}',
    'Rules:',
    '- Preserve the exact dish/product name (English or transliterated cleanly).',
    '- Extract numeric selling price (use 0 only if no price is printed).',
    '- Group items under their printed heading as "category" (e.g. "Starters", "Biriyani", "Beverages").',
    '- Keep "description" concise (max 100 chars).',
    '- Return JSON ONLY, no commentary.',
  ].join('\n');

  const res = await callGeminiApi({
    userMessage: prompt,
    image: { base64Data, mimeType },
    temperature: 0.1,
    maxOutputTokens: 4096,
    responseMimeType: 'application/json',
  });

  if (!res.ok) {
    throw new Error(res.error);
  }
  return parseJsonFromAi(res.text);
}

async function extractWithOpenRouter(base64Data: string, mimeType: string): Promise<ExtractedItemRaw[] | null> {
  if (!getOpenRouterApiKey()) return null;

  const prompt = [
    'You are reading a photo or scan of a restaurant/cafe/bakery/retail menu.',
    'Extract EVERY visible menu item accurately into a JSON object with shape:',
    '{"items":[{"title":"string","category":"string","price":number,"unit":"string","description":"string","isVeg":boolean|null}]}',
    'Rules:',
    '- Preserve the exact dish/product name (English or transliterated cleanly).',
    '- Extract numeric selling price (use 0 only if no price is printed).',
    '- Group items under their printed heading as "category" (e.g. "Starters", "Biriyani", "Beverages").',
    '- Keep "description" concise (max 100 chars).',
    '- Return JSON ONLY, no commentary or markdown fences.',
  ].join('\n');

  const res = await callOpenRouterApi({
    userMessage: prompt,
    image: { base64Data, mimeType },
    temperature: 0.1,
    maxTokens: 4096,
  });

  if (!res.ok) {
    throw new Error(res.error);
  }
  return parseJsonFromAi(res.text);
}

async function extractWithOpenAi(base64Data: string, mimeType: string): Promise<ExtractedItemRaw[] | null> {
  const openaiKey = process.env.OPENAI_API_KEY || '';
  if (!openaiKey) return null;

  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Extract every visible item from this menu image into JSON {"items":[{"title":"string","category":"string","price":number,"unit":"string","description":"string","isVeg":boolean|null}]}. Return JSON only.',
            },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${base64Data}` },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI extraction failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const json = await res.json();
  const text = json?.choices?.[0]?.message?.content || '';
  return parseJsonFromAi(text);
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_inventory', 'inventory_edit', 'manage_barcode_products'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const contentType = request.headers.get('content-type') || '';
    let base64Data = '';
    let mimeType = 'image/jpeg';
    let rawText = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('image') as File | null;
      const textField = formData.get('rawText');
      if (typeof textField === 'string') rawText = textField.trim();

      if (file) {
        if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
          return NextResponse.json(
            { success: false, error: 'Menu photo must be between 1 byte and 10 MB.' },
            { status: 400 }
          );
        }
        mimeType = file.type || 'image/jpeg';
        const buf = Buffer.from(await file.arrayBuffer());
        base64Data = buf.toString('base64');
      }
    } else {
      const body = await request.json().catch(() => ({}));
      if (typeof body.rawText === 'string') rawText = body.rawText.trim();
      if (typeof body.imageDataUrl === 'string' && body.imageDataUrl.startsWith('data:')) {
        const commaIdx = body.imageDataUrl.indexOf(',');
        const meta = body.imageDataUrl.slice(5, commaIdx);
        mimeType = meta.split(';')[0] || 'image/jpeg';
        base64Data = body.imageDataUrl.slice(commaIdx + 1);
      }
    }

    // 1. Direct text parsing mode (works anytime offline/without AI key)
    if (rawText && !base64Data) {
      const parsedItems = parseRawMenuText(rawText);
      if (parsedItems.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: 'No menu items detected. Use lines like "Chicken Biriyani - 180" or "Masala Dosa 70".',
          },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        provider: 'text-parser',
        items: parsedItems,
      });
    }

    if (!base64Data) {
      return NextResponse.json(
        { success: false, error: 'Please upload a menu photo or paste menu text.' },
        { status: 400 }
      );
    }

    // 2. AI Vision extraction (Gemini -> OpenRouter -> OpenAI fallback chain)
    const hasGemini = Boolean(getGeminiApiKey());
    const hasOpenRouter = Boolean(getOpenRouterApiKey());
    const hasOpenAi = Boolean(process.env.OPENAI_API_KEY);

    if (!hasGemini && !hasOpenRouter && !hasOpenAi) {
      if (rawText) {
        return NextResponse.json({
          success: true,
          provider: 'text-parser',
          items: parseRawMenuText(rawText),
        });
      }
      return NextResponse.json(
        {
          success: false,
          code: 'AI_NOT_CONFIGURED',
          error:
            'Menu photo AI reading requires OPENROUTER_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY in server environment variables. You can still paste menu text or add items manually below.',
        },
        { status: 503 }
      );
    }

    let extracted: ExtractedItemRaw[] | null = null;
    let usedProvider = '';
    const errors: string[] = [];

    if (hasGemini) {
      try {
        extracted = await extractWithGemini(base64Data, mimeType);
        if (extracted && extracted.length > 0) usedProvider = 'gemini';
      } catch (err: any) {
        errors.push(`Gemini: ${err?.message || 'failed'}`);
      }
    }
    if ((!extracted || extracted.length === 0) && hasOpenRouter) {
      try {
        extracted = await extractWithOpenRouter(base64Data, mimeType);
        if (extracted && extracted.length > 0) usedProvider = 'openrouter';
      } catch (err: any) {
        errors.push(`OpenRouter: ${err?.message || 'failed'}`);
      }
    }
    if ((!extracted || extracted.length === 0) && hasOpenAi) {
      try {
        extracted = await extractWithOpenAi(base64Data, mimeType);
        if (extracted && extracted.length > 0) usedProvider = 'openai';
      } catch (err: any) {
        errors.push(`OpenAI: ${err?.message || 'failed'}`);
      }
    }

    if ((!extracted || extracted.length === 0) && errors.length > 0) {
      throw new Error(errors.join(' | '));
    }

    const cleanItems = (extracted || [])
      .filter((it) => it && typeof it.title === 'string' && it.title.trim().length > 0)
      .map((it) => ({
        title: String(it.title).trim().slice(0, 120),
        category: String(it.category || 'Menu').trim().slice(0, 60),
        price: Math.max(0, Number(it.price) || 0),
        unit: String(it.unit || 'Plate').trim().slice(0, 24),
        description: String(it.description || '').trim().slice(0, 160),
        isVeg: typeof it.isVeg === 'boolean' ? it.isVeg : undefined,
      }));

    if (cleanItems.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Could not read any menu items clearly from that image. Try a brighter, closer photo or paste menu text.',
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      provider: usedProvider || (hasOpenRouter ? 'openrouter' : hasGemini ? 'gemini' : 'openai'),
      items: cleanItems,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Menu extraction failed.' },
      { status: 500 }
    );
  }
}
