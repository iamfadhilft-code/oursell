import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, checkRateLimit, isValidUuid } from '@/lib/auth/connectSession';
import { gatherShopIntelligence, type ShopIntelligenceContext } from '@/lib/ollie/shopIntelligence';

function buildDeterministicOllieReply(intel: ShopIntelligenceContext, query: string): string {
  const q = query.toLowerCase();
  const c = intel.currency || '₹';

  if (q.includes('sell') || q.includes('sale') || q.includes('revenue') || q.includes('yesterday') || q.includes('today') || q.includes('week') || q.includes('month')) {
    if (!intel.canViewFinancialReports || !intel.salesSummary) {
      return `Your current role (${intel.userRole}) does not have permission to view financial or sales reports for ${intel.shopName}.`;
    }
    const s = intel.salesSummary;
    const lines = [
      `Sales Summary for **${intel.shopName}**:`,
      `- **Today:** ${c}${s.today.total.toFixed(2)} (${s.today.count} orders)`,
      `- **Yesterday:** ${c}${s.yesterday.total.toFixed(2)} (${s.yesterday.count} orders)`,
      `- **Last 7 Days:** ${c}${s.last7Days.total.toFixed(2)} (${s.last7Days.count} orders)`,
      `- **This Month:** ${c}${s.thisMonth.total.toFixed(2)} (${s.thisMonth.count} orders)`,
    ];
    if (s.topProductsLast7Days.length > 0) {
      lines.push('', '**Top Products (Last 7 Days):**');
      s.topProductsLast7Days.slice(0, 5).forEach((p) => {
        lines.push(`- ${p.title}: ${p.quantity} sold (${c}${p.revenue.toFixed(2)})`);
      });
    }
    return lines.join('\n');
  }

  if (q.includes('stock') || q.includes('restock') || q.includes('inventory') || q.includes('product')) {
    if (!intel.canViewInventory || !intel.inventorySummary) {
      return `Your current role (${intel.userRole}) does not have permission to view inventory for ${intel.shopName}.`;
    }
    const inv = intel.inventorySummary;
    const lines = [`Inventory Overview for **${intel.shopName}** (${inv.totalActiveProducts} active products):`];
    if (inv.outOfStock.length > 0) {
      lines.push('', `**Out of Stock (${inv.outOfStock.length}):**`);
      inv.outOfStock.slice(0, 8).forEach((p) => lines.push(`- ${p.title} (Stock: ${p.stock})`));
    }
    if (inv.lowStock.length > 0) {
      lines.push('', `**Low Stock (${inv.lowStock.length}):**`);
      inv.lowStock.slice(0, 8).forEach((p) => lines.push(`- ${p.title} (Stock: ${p.stock}, Threshold: ${p.low_stock_threshold})`));
    }
    if (inv.outOfStock.length === 0 && inv.lowStock.length === 0) {
      lines.push('- All active products are currently above their low-stock thresholds.');
    }
    if (inv.matchedProducts.length > 0) {
      lines.push('', '**Matching Products:**');
      inv.matchedProducts.slice(0, 6).forEach((p) => lines.push(`- ${p.title}: ${c}${Number(p.selling_price).toFixed(2)} (Stock: ${p.stock})`));
    }
    return lines.join('\n');
  }

  return `I'm **Ollie AI**, your shop assistant for **${intel.shopName}**. Ask me about today's sales, yesterday's revenue, low-stock items, or products needing restocking.`;
}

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

    // Create conversation if none provided (graceful stateless fallback if RLS blocks anon insert)
    let persistedConv = true;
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
      if (!convErr && newConv) {
        conversationId = newConv.id;
      } else {
        persistedConv = false;
        conversationId = crypto.randomUUID();
      }
    } else {
      const { data: owned } = await ctx.supabase
        .from('ollie_conversations')
        .select('id, title')
        .eq('id', conversationId)
        .eq('business_id', ctx.businessId)
        .eq('staff_id', ctx.staffId)
        .maybeSingle();

      if (!owned) {
        persistedConv = false;
      } else if (owned.title === 'New Chat') {
        await ctx.supabase
          .from('ollie_conversations')
          .update({ title: messageText.slice(0, 48) + (messageText.length > 48 ? '...' : '') })
          .eq('id', conversationId);
      }
    }

    // Fetch recent history before inserting current message
    const { data: prevRows } = persistedConv
      ? await ctx.supabase
          .from('ollie_messages')
          .select('role, content')
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: true })
          .limit(12)
      : { data: [] };

    const history = (prevRows || [])
      .filter((r) => r.role === 'user' || r.role === 'assistant')
      .map((r) => ({ role: r.role as 'user' | 'assistant', content: r.content }));

    // Save user message (or create transient object if stateless)
    const nowIso = new Date().toISOString();
    let userMsg: any = null;
    if (persistedConv) {
      const { data: insertedUser } = await ctx.supabase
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
      userMsg = insertedUser;
    }
    if (!userMsg) {
      userMsg = {
        id: crypto.randomUUID(),
        conversation_id: conversationId,
        business_id: ctx.businessId,
        role: 'user',
        content: messageText,
        attachments,
        metadata: {},
        created_at: nowIso,
      };
    }

    // Gather permission-checked live shop data
    const shopIntel = await gatherShopIntelligence({
      supabase: ctx.supabase,
      businessId: ctx.businessId,
      isAdmin: ctx.isAdmin,
      permissions: ctx.session.permissions || [],
      userQuery: messageText,
    });
    if (shopIntel.shopName === 'Your Shop' && ctx.session.storeName) {
      shopIntel.shopName = ctx.session.storeName;
    }
    if (ctx.session.currency) {
      shopIntel.currency = ctx.session.currency;
    }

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

    const replyText = aiRes.ok
      ? aiRes.text
      : aiRes.code === 'AI_NOT_CONFIGURED'
      ? buildDeterministicOllieReply(shopIntel, messageText)
      : null;

    if (!replyText) {
      return NextResponse.json(
        {
          success: false,
          code: !aiRes.ok ? aiRes.code : 'AI_PROVIDER_ERROR',
          error: !aiRes.ok ? aiRes.error : 'Ollie AI failed.',
          conversationId,
          userMessage: userMsg,
        },
        { status: 502 }
      );
    }

    const providerName = aiRes.ok ? aiRes.provider : 'verified-shop-intel';
    let assistantMsg: any = null;
    if (persistedConv) {
      const { data: insertedAssistant } = await ctx.supabase
        .from('ollie_messages')
        .insert({
          conversation_id: conversationId,
          business_id: ctx.businessId,
          role: 'assistant',
          content: replyText,
          metadata: { provider: providerName },
        })
        .select('*')
        .single();
      assistantMsg = insertedAssistant;

      await ctx.supabase
        .from('ollie_conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId);
    }
    if (!assistantMsg) {
      assistantMsg = {
        id: crypto.randomUUID(),
        conversation_id: conversationId,
        business_id: ctx.businessId,
        role: 'assistant',
        content: replyText,
        attachments: [],
        metadata: { provider: providerName },
        created_at: new Date().toISOString(),
      };
    }

    return NextResponse.json({
      success: true,
      conversationId: persistedConv ? conversationId : null,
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
