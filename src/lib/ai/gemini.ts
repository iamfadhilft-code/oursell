/**
 * Shared Gemini API helper supporting the official Interactions API
 * (`POST /v1beta/interactions` with `x-goog-api-key`, e.g. `gemini-4-hydrogen`)
 * with clean fallback to classic `generateContent`.
 * Reads credentials strictly from server environment variables (`GEMINI_API_KEY` / `GOOGLE_AI_API_KEY`).
 */

export interface GeminiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface GeminiCallParams {
  systemPrompt?: string;
  history?: GeminiChatMessage[];
  userMessage: string;
  image?: {
    base64Data: string;
    mimeType: string;
  };
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
}

export type GeminiResult =
  | { ok: true; text: string; model: string; endpoint: 'interactions' | 'generateContent' }
  | { ok: false; code: 'AI_NOT_CONFIGURED' | 'AI_PROVIDER_ERROR' | 'AI_EMPTY_RESPONSE'; error: string };

export function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim();
}

export function getGeminiModel(): string {
  return (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim();
}

function extractTextFromInteractionResponse(data: any): string {
  if (!data || typeof data !== 'object') return '';

  // 1. Live Interactions API format: { steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] }
  if (Array.isArray(data.steps)) {
    const parts: string[] = [];
    for (const step of data.steps) {
      if (step?.type === 'model_output') {
        if (typeof step.output_text === 'string' && step.output_text.trim()) {
          parts.push(step.output_text);
        } else if (Array.isArray(step.content)) {
          for (const item of step.content) {
            if ((item?.type === 'text' || typeof item?.text === 'string') && item?.text) {
              parts.push(String(item.text));
            }
          }
        }
      }
    }
    if (parts.length > 0) return parts.join('\n').trim();
  }

  // 2. Alternate top-level fields
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (Array.isArray(data.outputs)) {
    const parts: string[] = [];
    for (const out of data.outputs) {
      if (typeof out?.text === 'string' && out.text) parts.push(out.text);
      else if (typeof out === 'string' && out) parts.push(out);
    }
    if (parts.length > 0) return parts.join('\n').trim();
  }

  // 3. Classic generateContent format
  const classicText = data?.candidates?.[0]?.content?.parts
    ?.map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n')
    .trim();
  return classicText || '';
}

function buildConversationPrompt(params: GeminiCallParams): string {
  const sections: string[] = [];
  if (params.systemPrompt?.trim()) {
    sections.push(`INSTRUCTIONS:\n${params.systemPrompt.trim()}`);
  }
  if (params.history && params.history.length > 0) {
    const transcript = params.history
      .slice(-10)
      .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${String(m.content || '').trim()}`)
      .join('\n\n');
    if (transcript) {
      sections.push(`CONVERSATION HISTORY:\n${transcript}`);
    }
  }
  sections.push(`USER REQUEST:\n${params.userMessage.trim()}`);
  return sections.join('\n\n');
}

export async function callGeminiApi(params: GeminiCallParams): Promise<GeminiResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'GEMINI_API_KEY is not configured in server environment variables.',
    };
  }

  const model = getGeminiModel();
  const promptText = buildConversationPrompt(params);

  // 1. Prefer official Gemini Interactions API (`POST /v1beta/interactions`)
  try {
    const inputPayload = params.image
      ? [
          { type: 'text', text: promptText },
          {
            type: 'image',
            data: params.image.base64Data,
            mime_type: params.image.mimeType,
          },
        ]
      : promptText;

    const interactionsBody: Record<string, any> = {
      model,
      input: inputPayload,
    };

    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(interactionsBody),
      cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (res.ok) {
      const text = extractTextFromInteractionResponse(data);
      if (text) {
        return { ok: true, text, model, endpoint: 'interactions' };
      }
      return {
        ok: false,
        code: 'AI_EMPTY_RESPONSE',
        error: 'Gemini Interactions API returned an empty response.',
      };
    }

    // Fall back to classic generateContent only if Interactions rejects the model/input shape
    if (res.status !== 400 && res.status !== 404 && res.status !== 405) {
      return {
        ok: false,
        code: 'AI_PROVIDER_ERROR',
        error: data?.error?.message || `Gemini Interactions API returned ${res.status}`,
      };
    }
  } catch {
    // Continue to classic generateContent fallback
  }

  // 2. Classic `generateContent` fallback
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(fallbackModel)}:generateContent`;

  const userParts: Array<Record<string, any>> = [{ text: params.userMessage }];
  if (params.image) {
    userParts.push({
      inline_data: {
        mime_type: params.image.mimeType,
        data: params.image.base64Data,
      },
    });
  }

  const contents = [
    ...(params.history || []).slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    })),
    { role: 'user', parts: userParts },
  ];

  const body: Record<string, any> = {
    contents,
    generationConfig: {
      temperature: params.temperature ?? 0.2,
      maxOutputTokens: params.maxOutputTokens ?? 2048,
      ...(params.responseMimeType ? { responseMimeType: params.responseMimeType } : {}),
    },
  };
  if (params.systemPrompt?.trim()) {
    body.systemInstruction = { parts: [{ text: params.systemPrompt }] };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return {
      ok: false,
      code: 'AI_PROVIDER_ERROR',
      error: data?.error?.message || `Gemini API returned ${res.status}`,
    };
  }

  const text = extractTextFromInteractionResponse(data);
  if (!text) {
    return {
      ok: false,
      code: 'AI_EMPTY_RESPONSE',
      error: 'Gemini API returned an empty response.',
    };
  }

  return { ok: true, text, model: fallbackModel, endpoint: 'generateContent' };
}
