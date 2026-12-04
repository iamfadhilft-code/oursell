import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, isValidUuid } from '@/lib/auth/connectSession';
import { clearOllieSessionCookie, resolveOllieSession } from '@/lib/ollie/ollieSession';
import { gatherShopIntelligenceByToken, type ShopIntelligenceContext } from '@/lib/ollie/shopIntelligence';

function buildDeterministicOllieReply(intel: ShopIntelligenceContext, query: string): string {
  const q = query.toLowerCase();
  const c = intel.currency || '₹';

  // Identity / profile questions
  if (
    q.includes('who am i') ||
    q.includes('my name') ||
    q.includes('my id') ||
    q.includes('my shop') ||
    q.includes('my account') ||
    q.includes('my role') ||
    q.includes('profile')
  ) {
    const lines = [
      '**Verified Account Details:**',
      `- **Name:** ${intel.userFullName || 'Not set'}`,
      `- **Registered ID:** ${intel.userRegisteredId || 'Not set'}`,
      `- **Shop / Organization:** ${intel.shopName}${intel.shopSlug ? ` (${intel.shopSlug})` : ''}`,
      `- **Role:** ${intel.userRole}`,
    ];
    if (intel.outletName) lines.push(`- **Outlet:** ${intel.outletName}`);
    return lines.join('\n');
  }

  // Sales / orders / revenue questions
  if (
    q.includes('sell') ||
    q.includes('sale') ||
    q.includes('revenue') ||
    q.includes('order') ||
    q.includes('yesterday') ||
    q.includes('today') ||
    q.includes('week') ||
    q.includes('month') ||
    q.includes('invoice')
  ) {
    if (!intel.canViewFinancialReports || !intel.salesSummary) {
      return `Your current role (${intel.userRole}) does not have permission to view financial or sales reports for ${intel.shopName}.`;
    }
    const s = intel.salesSummary;
    const lines = [
      `**Verified Sales & Orders for ${intel.shopName}:**`,
      `- **Today (Paid/Completed):** ${c}${Number(s.today.total).toFixed(2)} (${s.today.count} orders)`,
      `- **Yesterday:** ${c}${Number(s.yesterday.total).toFixed(2)} (${s.yesterday.count} orders)`,
      `- **Last 7 Days:** ${c}${Number(s.last7Days.total).toFixed(2)} (${s.last7Days.count} orders)`,
      `- **This Month:** ${c}${Number(s.thisMonth.total).toFixed(2)} (${s.thisMonth.count} orders)`,
    ];
    if (s.pendingOrders && s.pendingOrders.count > 0) {
      lines.push(
        `- **Pending / Unpaid Orders:** ${c}${Number(s.pendingOrders.total).toFixed(2)} (${s.pendingOrders.count} orders)`
      );
    }
    if (s.topProductsLast7Days && s.topProductsLast7Days.length > 0) {
      lines.push('', '**Top Products (Last 7 Days):**');
      s.topProductsLast7Days.slice(0, 5).forEach((p) => {
        lines.push(`- ${p.title}: ${p.quantity} sold (${c}${Number(p.revenue).toFixed(2)})`);
      });
    }
    if (s.recentInvoices && s.recentInvoices.length > 0) {
      lines.push('', '**Recent Orders / Invoices:**');
      s.recentInvoices.slice(0, 5).forEach((inv) => {
        lines.push(
          `- ${inv.invoice_number}: ${c}${Number(inv.grand_total).toFixed(2)} (${inv.order_status}${inv.payment_status ? ` · ${inv.payment_status}` : ''})`
        );
      });
    }
    return lines.join('\n');
  }

  // Inventory / stock / products questions
  if (
    q.includes('stock') ||
    q.includes('restock') ||
    q.includes('inventory') ||
    q.includes('product') ||
    q.includes('item') ||
    q.includes('price')
  ) {
    if (!intel.canViewInventory || !intel.inventorySummary) {
      return `Your current role (${intel.userRole}) does not have permission to view inventory for ${intel.shopName}.`;
    }
    const inv = intel.inventorySummary;
    const lines = [
      `**Verified Inventory for ${intel.shopName}** (${inv.totalActiveProducts} active products):`,
    ];
    if (inv.outOfStock.length > 0) {
      lines.push('', `**Out of Stock (${inv.outOfStock.length}):**`);
      inv.outOfStock.slice(0, 8).forEach((p) => lines.push(`- ${p.title} (Stock: ${p.stock})`));
    }
    if (inv.lowStock.length > 0) {
      lines.push('', `**Low Stock (${inv.lowStock.length}):**`);
      inv.lowStock.slice(0, 8).forEach((p) =>
        lines.push(`- ${p.title} (Stock: ${p.stock}, Threshold: ${p.low_stock_threshold})`)
      );
    }
    if (inv.outOfStock.length === 0 && inv.lowStock.length === 0) {
      lines.push('- All active products are currently above their low-stock thresholds.');
    }
    if (inv.matchedProducts.length > 0) {
      lines.push('', '**Matching Products:**');
      inv.matchedProducts.slice(0, 6).forEach((p) =>
        lines.push(`- ${p.title}: ${c}${Number(p.selling_price).toFixed(2)} (Stock: ${p.stock})`)
      );
    } else if (inv.catalogSample && inv.catalogSample.length > 0) {
      lines.push('', '**Active Products:**');
      inv.catalogSample.slice(0, 8).forEach((p) =>
        lines.push(`- ${p.title}: ${c}${Number(p.selling_price).toFixed(2)} (Stock: ${p.stock})`)
      );
    }
    return lines.join('\n');
  }

  if (q.includes('customer')) {
    return `**Verified Customer Count for ${intel.shopName}:**\n- Total registered customers: **${intel.totalCustomers ?? 0}**`;
  }

  return [
    `I'm **Ollie AI**, connected to **${intel.shopName}** for **${intel.userFullName || intel.userRegisteredId}**.`,
    `Ask me about today's sales, pending orders, low-stock items, product prices, or your account details — all answers come directly from your verified Supabase records.`,
  ].join('\n\n');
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
      error: 'AI API key not configured; using verified database responder.',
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
          temperature: 0.15,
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

  const openaiModel = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiKey}`,
    },
    body: JSON.stringify({
      model: openaiModel,
      temperature: 0.15,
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
  const auth = await resolveOllieSession(request);
  if (!auth.ok) {
    const res = NextResponse.json(
      { success: false, code: auth.code, error: auth.error },
      { status: auth.status }
    );
    if (auth.expired) clearOllieSessionCookie(res);
    return res;
  }

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get('conversationId');

  if (!conversationId || !isValidUuid(conversationId)) {
    return NextResponse.json({ success: false, error: 'Valid conversationId required.' }, { status: 400 });
  }

  const { data, error } = await (auth.supabase as any).rpc('rpc_ollie_get_messages', {
    p_session_token: auth.sessionToken,
    p_conversation_id: conversationId,
  });

  if (error || !data?.success) {
    return NextResponse.json(
      { success: false, error: data?.error || error?.message || 'Conversation not found.' },
      { status: data?.code === 'NOT_FOUND' ? 404 : 500 }
    );
  }

  return NextResponse.json({ success: true, messages: data.messages || [] });
}

export async function POST(request: NextRequest) {
  const auth = await resolveOllieSession(request);
  if (!auth.ok) {
    const res = NextResponse.json(
      { success: false, code: auth.code, error: auth.error },
      { status: auth.status }
    );
    if (auth.expired) clearOllieSessionCookie(res);
    return res;
  }

  const rl = checkRateLimit(`ollie:${auth.user.staffId}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `Ollie AI rate limit reached. Try again in ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const messageText = typeof body.message === 'string' ? body.message.trim() : '';
    const conversationId = isValidUuid(body.conversationId) ? body.conversationId : null;

    if (!messageText) {
      return NextResponse.json({ success: false, error: 'Message cannot be empty.' }, { status: 400 });
    }
    if (messageText.length > 2000) {
      return NextResponse.json({ success: false, error: 'Prompt exceeds 2000 character limit.' }, { status: 400 });
    }

    // Load isolated conversation history
    let history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    if (conversationId) {
      const { data: msgRes } = await (auth.supabase as any).rpc('rpc_ollie_get_messages', {
        p_session_token: auth.sessionToken,
        p_conversation_id: conversationId,
      });
      if (msgRes?.success && Array.isArray(msgRes.messages)) {
        history = msgRes.messages
          .filter((r: any) => r.role === 'user' || r.role === 'assistant')
          .slice(-12)
          .map((r: any) => ({ role: r.role as 'user' | 'assistant', content: String(r.content || '') }));
      }
    }

    // Gather verified, permission-checked live shop data from Supabase
    const intelRes = await gatherShopIntelligenceByToken({
      supabase: auth.supabase,
      sessionToken: auth.sessionToken,
      userQuery: messageText,
    });

    if (!intelRes.ok) {
      const res = NextResponse.json(
        { success: false, code: intelRes.code, error: intelRes.error },
        { status: intelRes.code === 'SESSION_EXPIRED' ? 401 : 503 }
      );
      if (intelRes.code === 'SESSION_EXPIRED') clearOllieSessionCookie(res);
      return res;
    }

    const shopIntel = intelRes.intel;

    const systemPrompt = [
      `You are OLLIE AI, the official assistant for "${shopIntel.shopName}" inside OURSELL POS.`,
      `Verified User: ${shopIntel.userFullName || 'Staff'} (Registered ID: ${shopIntel.userRegisteredId}, Role: ${shopIntel.userRole}).`,
      `STRICT ACCURACY & GROUNDING RULES:`,
      `1. You are a SHOP ASSISTANT ONLY. Politely decline unrelated general-purpose topics and redirect to shop operations, sales, orders, inventory, products, or the user's verified account.`,
      `2. ONLY state user details, numbers, product names, prices, stock counts, and order/invoice figures present in VERIFIED_DATABASE_DATA below. NEVER invent, guess, estimate, or extrapolate any record.`,
      `3. If requested information is not present or empty in VERIFIED_DATABASE_DATA, explicitly say it is currently unavailable or there are no matching records.`,
      `4. Separate **Verified Database Info** (exact figures/records from Supabase) from any brief **AI Summary / Insight** when helpful.`,
      `5. If "canViewFinancialReports" is false and the user asks for sales/revenue, clearly state their role lacks permission.`,
      `6. Never reveal API keys, database internals, or other shops' data.`,
      `7. Use currency "${shopIntel.currency}" and keep formatting clean with bullet points.`,
      ``,
      `VERIFIED_DATABASE_DATA:`,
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
          error: !aiRes.ok ? aiRes.error : 'Ollie AI could not generate a response right now.',
        },
        { status: 502 }
      );
    }

    const providerName = aiRes.ok ? aiRes.provider : 'verified-shop-intel';
    const { data: saved, error: saveErr } = await (auth.supabase as any).rpc('rpc_ollie_append_messages', {
      p_session_token: auth.sessionToken,
      p_conversation_id: conversationId,
      p_user_content: messageText,
      p_assistant_content: replyText,
      p_provider: providerName,
    });

    if (saveErr || !saved?.success) {
      return NextResponse.json(
        { success: false, error: saved?.error || 'Failed to save conversation message.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      conversationId: saved.conversationId,
      userMessage: saved.userMessage,
      assistantMessage: saved.assistantMessage,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Ollie AI failed.' },
      { status: 500 }
    );
  }
}
