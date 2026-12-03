import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, checkRateLimit, isValidUuid } from '@/lib/auth/connectSession';
import { gatherShopIntelligence } from '@/lib/ollie/shopIntelligence';

async function callAiProvider(params: {
  systemPrompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userMessage: string;
}): Promise<{ ok: true; text: string; provider: string } | { ok: false; code: string; error: string }> {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '';
  const openaiKey = process.env.OPENAI_API_KEY || '';

  if (!geminiKey && !openaiKey) {
    return {
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error:
        'Ollie AI is not configured yet. Please set GEMINI_API_KEY (or OPENAI_API_KEY) in your server environment variables.',
    };
  }

  if (geminiKey) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const contents = [
      ...params.history.slice(-10).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.userMessage }] },
    ];

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1024,
        },
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        code: 'AI_PROVIDER_ERROR',
        error: data?.error?.message || `Gemini API returned ${res.status}`,
      };
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return { ok: false, code: 'AI_EMPTY_RESPONSE', error: 'AI returned an empty response.' };
    }
    return { ok: true, text, provider: 'gemini' };
  }

  // OpenAI fallback
  const openaiModel = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiKey}`,
    },
    body: JSON.stringify({
      model: openaiModel,
      temperature: 0.2,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: params.systemPrompt },
        ...params.history.slice(-10),
        { role: 'user', content: params.userMessage },
      ],
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return {
      ok: false,
      code: 'AI_PROVIDER_ERROR',
      error: data?.error?.message || `OpenAI API returned ${res.status}`,
    };
  }

  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    return { ok: false, code: 'AI_EMPTY_RESPONSE', error: 'AI returned an empty response.' };
  }
  return { ok: true, text, provider: 'openai' };
}

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get('conversationId');

  if (!conversationId || !isValidUuid(conversationId)) {
    return NextResponse.json({ success: false, error: 'Valid conversationId required.' }, { status: 400 });
  }

  const { data: conv } = await ctx.supabase
    .from('ollie_conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('business_id', ctx.businessId)
    .eq('staff_id', ctx.staffId)
    .maybeSingle();

  if (!conv) {
    return NextResponse.json({ success: false, error: 'Conversation not found.' }, { status: 404 });
  }

  const { data: messages, error } = await ctx.supabase
    .from('ollie_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .eq('business_id', ctx.businessId)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, messages: messages || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = checkRateLimit(`ollie:${ctx.staffId}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `Ollie AI rate limit reached. Try again in ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const messageText = typeof body.message === 'string' ? body.message.trim() : '';
    let conversationId = isValidUuid(body.conversationId) ? body.conversationId : null;
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];

    if (!messageText) {
      return NextResponse.json({ success: false, error: 'Message cannot be empty.' }, { status: 400 });
    }
    if (messageText.length > 2000) {
      return NextResponse.json({ success: false, error: 'Prompt exceeds 2000 character limit.' }, { status: 400 });
    }

    // Create conversation if none provided
    if (!conversationId) {
      const title = messageText.slice(0, 48) + (messageText.length > 48 ? '...' : '');
      const { data: newConv, error: convErr } = await ctx.supabase
        .from('ollie_conversations')
        .insert({
          business_id: ctx.businessId,
          staff_id: ctx.staffId,
          title,
        })
        .select('id')
        .single();
      if (convErr || !newConv) throw convErr || new Error('Failed to create Ollie conversation.');
      conversationId = newConv.id;
    } else {
      const { data: owned } = await ctx.supabase
        .from('ollie_conversations')
        .select('id, title')
        .eq('id', conversationId)
        .eq('business_id', ctx.businessId)
        .eq('staff_id', ctx.staffId)
        .maybeSingle();

      if (!owned) {
        return NextResponse.json({ success: false, error: 'Ollie conversation not found.' }, { status: 404 });
      }
      if (owned.title === 'New Chat') {
        await ctx.supabase
          .from('ollie_conversations')
          .update({ title: messageText.slice(0, 48) + (messageText.length > 48 ? '...' : '') })
          .eq('id', conversationId);
      }
    }

    // Fetch recent history before inserting current message
    const { data: prevRows } = await ctx.supabase
      .from('ollie_messages')
      .select('role, content')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(12);

    const history = (prevRows || [])
      .filter((r) => r.role === 'user' || r.role === 'assistant')
      .map((r) => ({ role: r.role as 'user' | 'assistant', content: r.content }));

    // Save user message
    const { data: userMsg } = await ctx.supabase
      .from('ollie_messages')
      .insert({
        conversation_id: conversationId,
        business_id: ctx.businessId,
        role: 'user',
        content: messageText,
        attachments,
      })
      .select('*')
      .single();

    // Gather permission-checked live shop data
    const shopIntel = await gatherShopIntelligence({
      supabase: ctx.supabase,
      businessId: ctx.businessId,
      isAdmin: ctx.isAdmin,
      permissions: ctx.session.permissions || [],
      userQuery: messageText,
    });

    const systemPrompt = [
      `You are OLLIE AI, the official shop assistant for "${shopIntel.shopName}" inside OURSELL POS.`,
      `Authenticated User: ${ctx.session.name} (Role: ${shopIntel.userRole}).`,
      `STRICT RULES:`,
      `1. You are a SHOP ASSISTANT ONLY. Politely decline unrelated general-purpose requests (coding homework, politics, etc.) and redirect to shop operations, sales, inventory, products, or billing.`,
      `2. ONLY state numbers, product names, prices, stock counts, and invoice figures present in the VERIFIED_SHOP_DATA JSON below. NEVER invent, estimate, or extrapolate figures.`,
      `3. If the user asks for financial/sales reports and "canViewFinancialReports" is false, clearly inform them that their current staff role does not have permission to view financial reports.`,
      `4. Never reveal API keys, database internals, or other shops' data.`,
      `5. Format answers cleanly with bullet points and the shop currency (${shopIntel.currency}).`,
      ``,
      `VERIFIED_SHOP_DATA:`,
      JSON.stringify(shopIntel),
    ].join('\n');

    const aiRes = await callAiProvider({
      systemPrompt,
      history,
      userMessage: messageText,
    });

    if (!aiRes.ok) {
      return NextResponse.json(
        {
          success: false,
          code: aiRes.code,
          error: aiRes.error,
          conversationId,
          userMessage: userMsg,
        },
        { status: aiRes.code === 'AI_NOT_CONFIGURED' ? 503 : 502 }
      );
    }

    const { data: assistantMsg } = await ctx.supabase
      .from('ollie_messages')
      .insert({
        conversation_id: conversationId,
        business_id: ctx.businessId,
        role: 'assistant',
        content: aiRes.text,
        metadata: { provider: aiRes.provider },
      })
      .select('*')
      .single();

    await ctx.supabase
      .from('ollie_conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', conversationId);

    return NextResponse.json({
      success: true,
      conversationId,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Ollie AI failed.' },
      { status: 500 }
    );
  }
}
