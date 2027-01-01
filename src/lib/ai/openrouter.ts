/**
 * Shared OpenRouter API helper (`POST https://openrouter.ai/api/v1/chat/completions`).
 * Reads credentials strictly from `process.env.OPENROUTER_API_KEY`.
 * Supports automatic free/fallback model chains for both text chat and multimodal vision.
 */

export interface OpenRouterChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface OpenRouterCallParams {
  systemPrompt?: string;
  history?: OpenRouterChatMessage[];
  userMessage: string;
  image?: {
    base64Data: string;
    mimeType: string;
  };
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export type OpenRouterResult =
  | { ok: true; text: string; model: string }
  | { ok: false; code: 'AI_NOT_CONFIGURED' | 'AI_PROVIDER_ERROR' | 'AI_EMPTY_RESPONSE'; error: string };

export function getOpenRouterApiKey(): string {
  return (process.env.OPENROUTER_API_KEY || '').trim();
}

export function getOpenRouterDefaultModel(): string {
  return (process.env.OPENROUTER_MODEL || 'openrouter/free').trim();
}

export function getOpenRouterVisionModel(): string {
  return (process.env.OPENROUTER_VISION_MODEL || 'particle-ai/particle-1:free').trim();
}

function extractMessageText(message: any): string {
  if (!message) return '';
  if (typeof message.content === 'string') return message.content.trim();
  if (Array.isArray(message.content)) {
    return message.content
      .map((part: any) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  return '';
}

export async function callOpenRouterApi(params: OpenRouterCallParams): Promise<OpenRouterResult> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    return {
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'OPENROUTER_API_KEY is not configured in server environment variables.',
    };
  }

  const candidateModels = params.image
    ? [
        params.model,
        getOpenRouterVisionModel(),
        'particle-ai/particle-1:free',
        'nvidia/nemotron-3.5-super-vl:free',
        'google/gemma-4-31b-it:free',
        'google/gemma-4-26b-a4b-it:free',
        'openrouter/free',
      ]
    : [
        params.model,
        getOpenRouterDefaultModel(),
        'openrouter/free',
        'particle-ai/particle-1:free',
        'google/gemma-4-31b-it:free',
      ];

  const uniqueModels = Array.from(new Set(candidateModels.map((m) => (m || '').trim()).filter(Boolean)));

  const messages: Array<Record<string, any>> = [];
  if (params.systemPrompt?.trim()) {
    messages.push({ role: 'system', content: params.systemPrompt.trim() });
  }
  for (const h of (params.history || []).slice(-10)) {
    messages.push({ role: h.role, content: String(h.content || '') });
  }

  if (params.image) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: params.userMessage },
        {
          type: 'image_url',
          image_url: {
            url: `data:${params.image.mimeType};base64,${params.image.base64Data}`,
          },
        },
      ],
    });
  } else {
    messages.push({ role: 'user', content: params.userMessage });
  }

  const referer = process.env.NEXT_PUBLIC_APP_URL
    ? process.env.NEXT_PUBLIC_APP_URL
    : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '')}`
    : 'https://oursell.app';

  let lastError = 'OpenRouter request failed.';

  for (const model of uniqueModels) {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': referer,
          'X-Title': 'OURSELL',
        },
        body: JSON.stringify({
          model,
          temperature: params.temperature ?? 0.2,
          max_tokens: params.maxTokens ?? 4096,
          messages,
        }),
        signal: AbortSignal.timeout(45000),
        cache: 'no-store',
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        lastError = data?.error?.message || `OpenRouter (${model}) returned ${res.status}`;
        // Retry next fallback model on rate-limit, unavailable, or provider error
        if ([400, 404, 408, 429, 500, 502, 503, 504].includes(res.status)) {
          continue;
        }
        return { ok: false, code: 'AI_PROVIDER_ERROR', error: lastError };
      }

      const text = extractMessageText(data?.choices?.[0]?.message);
      if (text) {
        return { ok: true, text, model: data?.model || model };
      }
      lastError = `OpenRouter (${model}) returned empty content.`;
    } catch (err: any) {
      lastError = err?.message || `OpenRouter (${model}) request error.`;
    }
  }

  return { ok: false, code: 'AI_PROVIDER_ERROR', error: lastError };
}
