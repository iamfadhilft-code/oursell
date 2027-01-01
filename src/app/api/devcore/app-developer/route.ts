import { NextRequest, NextResponse } from 'next/server';
import { requireDevCoreSession } from '@/lib/auth/serverSession';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { callGeminiApi, getGeminiApiKey, getGeminiModel } from '@/lib/ai/gemini';
import { callOpenRouterApi, getOpenRouterApiKey, getOpenRouterDefaultModel } from '@/lib/ai/openrouter';

export const maxDuration = 60;

const DEFAULT_REPO = process.env.GITHUB_REPO || 'iamfadhilft-code/oursell';
const DEFAULT_BRANCH = process.env.GITHUB_BRANCH || 'main';

const OURSELL_DEVELOPER_SYSTEM_PROMPT = `You are the OURSELL App Developer AI embedded inside the DevCore Super Admin Console.
You help the founder develop, debug, optimize, and maintain the OURSELL platform itself (NOT a separate toy app).

EXACT OURSELL ARCHITECTURE:
- Framework: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS.
- Theme tokens: Warm Cream background (#FAF3E6), Surface (#FFFFFF), Border (#E9E0D3), Primary Emerald (#25A56A / #1B8754 / soft #E9F8F0), Ink (#24212C), Muted (#77716C), Accent Gold (#FFD84D).
- Hosting & CI/CD: Vercel (auto-deploys on push to GitHub repo "${DEFAULT_REPO}", branch "${DEFAULT_BRANCH}").
- Database & Storage: Supabase Postgres + Storage (region ap-south-1 Mumbai).
  - Auth model: Custom HTTP-only cookie "staff_sessions" verified by public._get_valid_staff_session(p_session_token) — NOT Supabase Auth JWT (auth.users is typically 0 rows).
  - Crucial pattern: Whenever a server API runs without SUPABASE_SERVICE_ROLE_KEY, direct table reads/writes hit RLS (42501). Always solve via session-token-verified SECURITY DEFINER RPCs with explicit GRANT EXECUTE TO anon, authenticated.
  - Storage: Private buckets (documents, communication, customer-uploads, invoices, backups) use public.storage_access_grants + private.has_valid_storage_grant() for exact-key, short-lived server-issued upload/download/delete grants.
- Offline-First Engine: Dexie IndexedDB (Oursell_POS_DB v7 with sync_queue), Zustand persist (oursell-pos-storage), Service Worker v5 (oursell-shell-v5 + oursell-static-v5 caching /_next/static/* and warming POS/Backoffice routes), durable SWR cache (src/lib/clientCache.ts). All offline sync replays through /api/store/data (rpc_store_data_mutate).
- Key Modules: POS Register, Orders, Shifts, Tables, Kiosk, Inventory, Menu (/backoffice/menu), Design Studio (/backoffice/design-studio), Barcode Studio (/backoffice/barcodes), CRM/Khata, Purchasing, Expenses, Analytics, Staff, Connect Chat/Calls/Files, DevCore.

DEEP PLATFORM KNOWLEDGE:
- Supabase: RLS policies, 42501 permission denied, 23514 check constraints, 23502 not-null, 22P02 invalid UUID, RPC timeouts (split large migrations), indexes on (business_id, created_at), connection pooling.
- Vercel: Read-only filesystem at runtime (code edits must commit to GitHub to redeploy), serverless function latency, India edge PoPs (Mumbai/Bengaluru), environment variables, optimizePackageImports, bundle splitting.
- Cloudflare: Custom domain (.com/.in/.app) is REQUIRED for Cloudflare DNS/CDN proxy (cannot attach *.vercel.app directly). Vercel already includes global CDN + Indian PoPs, so Cloudflare DNS proxy in front of Vercel rarely reduces latency and can add a hop; Cloudflare shines for R2 object storage, Turnstile bot protection, WAF rules, or Workers if you own a custom domain.

RESPONSE RULES:
- Give concrete, production-ready TypeScript/React/SQL fixes matching OURSELL's exact theme and SECURITY DEFINER RPC patterns.
- For errors, structure clearly: **Root Cause** → **Exact Fix (SQL / Code)** → **How to Verify**.
- Never suggest disabling RLS blindly (e.g. USING (true)) on private business/tenant tables.
- Be honest about runtime limits: committing code changes requires GITHUB_TOKEN on Vercel; AI calls depend on the configured provider API key quota.
- Keep answers crisp, structured, and easy to copy-paste (match the user's language — if they speak or write in Malayalam, reply clearly in natural Malayalam while keeping SQL/TypeScript/identifiers in English).
- When voice mode is active (indicated in prompt or Malayalam voice input), start with 1–2 short spoken-friendly sentences summarizing the answer/fix, then put detailed SQL/code blocks after a blank line.`;

function getEnvStatus() {
  return {
    supabaseUrl: Boolean((process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()),
    supabaseAnonKey: Boolean(
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
    ),
    supabaseServiceRoleKey: Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()),
    geminiApiKey: Boolean((process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim()),
    geminiModel: getGeminiModel(),
    openrouterApiKey: Boolean(getOpenRouterApiKey()),
    openrouterModel: getOpenRouterDefaultModel(),
    openaiApiKey: Boolean((process.env.OPENAI_API_KEY || '').trim()),
    githubToken: Boolean((process.env.GITHUB_TOKEN || '').trim()),
    githubRepo: DEFAULT_REPO,
    githubBranch: DEFAULT_BRANCH,
    vercelToken: Boolean((process.env.VERCEL_TOKEN || '').trim()),
    vercelEnv: process.env.VERCEL_ENV || 'local',
    vercelRegion: process.env.VERCEL_REGION || 'local',
    commitSha: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || 'local',
  };
}

function buildSmartFallbackReply(prompt: string, env: ReturnType<typeof getEnvStatus>): string {
  const q = prompt.toLowerCase();

  if (q.includes('42501') || q.includes('row-level security') || q.includes('rls')) {
    return [
      '**Root Cause (RLS 42501 in OURSELL)**',
      'OURSELL uses custom `staff_sessions` cookie auth instead of Supabase Auth JWT (`auth.users` has 0 rows). When `SUPABASE_SERVICE_ROLE_KEY` is missing on Vercel, direct `.from(...)` queries run as `anon` and fail RLS.',
      '',
      '**Exact Fix Pattern**',
      '1. Create a `SECURITY DEFINER` RPC in Supabase that starts with `SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token);` and strictly scopes every query by `business_id = v_sess.business_id`.',
      '2. Grant execute explicitly: `GRANT EXECUTE ON FUNCTION public.your_rpc(...) TO anon, authenticated;`',
      '3. Call it from your Next.js API route when `sessionToken` exists instead of direct `.from(...)`.',
      '',
      '_Add `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` in Vercel Environment Variables to unlock full AI code generation & file-aware debugging._',
    ].join('\n');
  }

  if (q.includes('23514') || q.includes('check constraint')) {
    return [
      '**Root Cause (Check Constraint 23514)**',
      'A column value (e.g. `notifications.type` or `storage_files.category`) is not listed in the table `CHECK (...)` constraint.',
      '',
      '**Exact Fix Pattern**',
      '```sql',
      'ALTER TABLE public.<table_name> DROP CONSTRAINT IF EXISTS <constraint_name>;',
      'ALTER TABLE public.<table_name> ADD CONSTRAINT <constraint_name> CHECK (<column> IN (...existing..., \'NEW_VALUE\'));',
      '```',
    ].join('\n');
  }

  if (q.includes('cloudflare') || q.includes('vercel') || q.includes('domain') || q.includes('lag') || q.includes('speed')) {
    return [
      '**Cloudflare + Vercel + Speed Facts for Kerala**',
      '- **Can you add `*.vercel.app` directly to Cloudflare?** No. Cloudflare DNS proxy requires your own domain (`.com`, `.in`, `.app`).',
      '- **Will Cloudflare reduce loading on Vercel?** Usually **no** — Vercel already uses a global Edge CDN with PoPs in India (Mumbai / Bengaluru), and your Supabase DB is already in `ap-south-1` (Mumbai). Putting Cloudflare in front adds an extra network hop.',
      '- **What ACTUALLY eliminates lag in OURSELL:**',
      '  1. Service Worker v5 caching `/_next/static/*` JS/CSS + route warming (already live).',
      '  2. SWR + Durable `localStorage` + Dexie IndexedDB v7 caching (instant 0ms tab switches).',
      '  3. `SECURITY DEFINER` RPC batching instead of sequential client Supabase calls.',
      '  4. `optimizePackageImports` + `compress: true` in `next.config.ts` (already enabled).',
      '- **When to buy a domain + Cloudflare:** Great later for branding (`oursell.in`), Turnstile anti-bot protection, WAF rules, or R2 object storage.',
    ].join('\n');
  }

  return [
    '**OURSELL App Developer — Readiness Summary**',
    `- **AI Engine:** ${env.geminiApiKey ? 'Gemini Connected' : env.openrouterApiKey ? `OpenRouter Connected (${env.openrouterModel})` : env.openaiApiKey ? 'OpenAI Connected' : 'Not configured yet (add `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` in Vercel)'}`,
    `- **GitHub Auto-Deploy:** ${env.githubToken ? `Connected (${env.githubRepo})` : 'Not configured yet (add `GITHUB_TOKEN` fine-grained PAT for repo write + Vercel auto-deploy)'}`,
    `- **Supabase Service Role:** ${env.supabaseServiceRoleKey ? 'Configured' : 'Using anon + session-verified SECURITY DEFINER RPC mode'}`,
    `- **Runtime:** Vercel \`${env.vercelEnv}\` (${env.vercelRegion}) · commit \`${env.commitSha}\``,
    '',
    'Ask me to diagnose **RLS 42501**, **check constraint 23514**, **Cloudflare vs Vercel speed**, or add `GEMINI_API_KEY` + `GITHUB_TOKEN` on Vercel to turn this into a full live code-editing & auto-deploy console from any browser or phone.',
  ].join('\n');
}

function isSafeRepoPath(filePath: string): boolean {
  const clean = filePath.trim().replace(/\\/g, '/');
  if (!clean || clean.startsWith('/') || clean.includes('..')) return false;
  if (/^\.env/i.test(clean) || clean.includes('/.env')) return false;
  if (clean.startsWith('.git/') || clean.startsWith('node_modules/')) return false;
  return true;
}

function encodeRepoPath(filePath: string): string {
  return filePath
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export async function GET(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action') || 'status';
  const env = getEnvStatus();

  if (action === 'status') {
    const start = Date.now();
    let dbOk = false;
    let dbLatencyMs = 0;
    let dbError: string | null = null;
    let businessCount: number | null = null;
    let bucketCount: number | null = null;

    try {
      const sb = getSupabaseAdminClient() || getSupabaseServerClient();
      if (sb) {
        const { error } = await sb.from('businesses').select('id', { count: 'exact', head: true });
        dbLatencyMs = Date.now() - start;
        if (!error) {
          dbOk = true;
        } else {
          // Even if RLS blocks head count on anon, database is reachable if error came from Postgres
          dbOk = error.code === '42501' || error.code === 'PGRST116';
          dbError = error.message;
        }
        const admin = getSupabaseAdminClient();
        if (admin) {
          const [bRes, stRes] = await Promise.all([
            admin.from('businesses').select('id', { count: 'exact', head: true }),
            admin.storage.listBuckets(),
          ]);
          businessCount = bRes.count ?? null;
          bucketCount = stRes.data?.length ?? null;
        }
      } else {
        dbError = 'Supabase client unavailable';
      }
    } catch (err: any) {
      dbLatencyMs = Date.now() - start;
      dbError = err?.message || 'Database ping failed';
    }

    return NextResponse.json({
      success: true,
      env,
      health: {
        dbOk,
        dbLatencyMs,
        dbError,
        businessCount,
        bucketCount,
        checkedAt: new Date().toISOString(),
      },
    });
  }

  if (action === 'list_files' || action === 'read_file') {
    const ghToken = (process.env.GITHUB_TOKEN || '').trim();
    if (!ghToken) {
      return NextResponse.json(
        { success: false, code: 'GITHUB_NOT_CONFIGURED', error: 'Set GITHUB_TOKEN in environment variables to browse repo files.' },
        { status: 503 }
      );
    }
    const targetPath = (searchParams.get('path') || '').replace(/^\/+/, '');
    if (targetPath && !isSafeRepoPath(targetPath)) {
      return NextResponse.json({ success: false, error: 'Restricted or invalid path.' }, { status: 400 });
    }

    const encodedPath = targetPath ? encodeRepoPath(targetPath) : '';
    const ghUrl = `https://api.github.com/repos/${DEFAULT_REPO}/contents/${encodedPath}?ref=${encodeURIComponent(DEFAULT_BRANCH)}`;
    const ghRes = await fetch(ghUrl, {
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      cache: 'no-store',
    });
    const ghData = await ghRes.json().catch(() => null);
    if (!ghRes.ok) {
      return NextResponse.json(
        { success: false, error: ghData?.message || `GitHub API returned ${ghRes.status}` },
        { status: ghRes.status }
      );
    }

    if (action === 'read_file' && ghData?.type === 'file') {
      const rawBase64 = typeof ghData.content === 'string' ? ghData.content.replace(/\n/g, '') : '';
      const decoded = rawBase64 ? Buffer.from(rawBase64, 'base64').toString('utf8') : '';
      return NextResponse.json({
        success: true,
        path: ghData.path,
        sha: ghData.sha,
        size: ghData.size,
        content: decoded,
      });
    }

    return NextResponse.json({
      success: true,
      entries: Array.isArray(ghData)
        ? ghData.map((e: any) => ({ name: e.name, path: e.path, type: e.type, size: e.size }))
        : [],
    });
  }

  return NextResponse.json({ success: false, error: 'Unknown action.' }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || 'chat');
    const env = getEnvStatus();

    if (action === 'commit_file') {
      const ghToken = (process.env.GITHUB_TOKEN || '').trim();
      if (!ghToken) {
        return NextResponse.json(
          { success: false, code: 'GITHUB_NOT_CONFIGURED', error: 'GITHUB_TOKEN is required to commit changes to GitHub.' },
          { status: 503 }
        );
      }

      const filePath = String(body.path || '').trim().replace(/^\/+/, '');
      const content = typeof body.content === 'string' ? body.content : '';
      const commitMessage = String(body.message || `DevCore App Developer update: ${filePath}`).trim().slice(0, 140);
      const branch = String(body.branch || DEFAULT_BRANCH).trim();

      if (!isSafeRepoPath(filePath)) {
        return NextResponse.json({ success: false, error: 'Restricted or invalid file path.' }, { status: 400 });
      }
      if (!content) {
        return NextResponse.json({ success: false, error: 'File content cannot be empty.' }, { status: 400 });
      }

      const encodedFilePath = encodeRepoPath(filePath);
      // Fetch current SHA if file exists
      let existingSha: string | undefined;
      const getRes = await fetch(
        `https://api.github.com/repos/${DEFAULT_REPO}/contents/${encodedFilePath}?ref=${encodeURIComponent(branch)}`,
        {
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: 'application/vnd.github+json',
          },
          cache: 'no-store',
        }
      );
      if (getRes.ok) {
        const existingJson = await getRes.json().catch(() => null);
        existingSha = existingJson?.sha;
      }

      const putRes = await fetch(`https://api.github.com/repos/${DEFAULT_REPO}/contents/${encodedFilePath}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: commitMessage,
          content: Buffer.from(content, 'utf8').toString('base64'),
          branch,
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      });
      const putJson = await putRes.json().catch(() => null);
      if (!putRes.ok) {
        return NextResponse.json(
          { success: false, error: putJson?.message || `GitHub commit failed (${putRes.status})` },
          { status: putRes.status }
        );
      }

      return NextResponse.json({
        success: true,
        commitSha: putJson?.commit?.sha,
        htmlUrl: putJson?.commit?.html_url,
        message: `Committed ${filePath} to ${branch}. Vercel auto-deployment triggered.`,
      });
    }

    // Chat / Code Generation / Error Fixing
    const prompt = String(body.prompt || '').trim();
    const history: Array<{ role: 'user' | 'assistant'; content: string }> = Array.isArray(body.history)
      ? body.history.slice(-12)
      : [];
    const contextText = typeof body.context === 'string' && body.context.trim() ? `\n\nATTACHED_CONTEXT:\n${body.context.slice(0, 12000)}` : '';

    if (!prompt) {
      return NextResponse.json({ success: false, error: 'Prompt is required.' }, { status: 400 });
    }

    const geminiKey = getGeminiApiKey();
    const openrouterKey = getOpenRouterApiKey();
    const openaiKey = (process.env.OPENAI_API_KEY || '').trim();

    if (!geminiKey && !openrouterKey && !openaiKey) {
      return NextResponse.json({
        success: true,
        provider: 'diagnostics-fallback',
        reply: buildSmartFallbackReply(prompt + contextText, env),
      });
    }

    if (geminiKey) {
      const aiRes = await callGeminiApi({
        systemPrompt: OURSELL_DEVELOPER_SYSTEM_PROMPT,
        history: history.map((m) => ({ role: m.role, content: String(m.content || '') })),
        userMessage: prompt + contextText,
        temperature: 0.2,
        maxOutputTokens: 4096,
      });
      if (aiRes.ok) {
        return NextResponse.json({
          success: true,
          provider: `gemini (${aiRes.model || getGeminiModel()})`,
          reply: aiRes.text,
        });
      }
      if (!openrouterKey && !openaiKey) {
        throw new Error(aiRes.error);
      }
    }

    if (openrouterKey) {
      const orRes = await callOpenRouterApi({
        systemPrompt: OURSELL_DEVELOPER_SYSTEM_PROMPT,
        history: history.map((m) => ({ role: m.role, content: String(m.content || '') })),
        userMessage: prompt + contextText,
        temperature: 0.2,
        maxTokens: 4096,
      });
      if (orRes.ok) {
        return NextResponse.json({
          success: true,
          provider: `openrouter (${orRes.model})`,
          reply: orRes.text,
        });
      }
      if (!openaiKey) {
        throw new Error(orRes.error);
      }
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
        temperature: 0.2,
        max_tokens: 4096,
        messages: [
          { role: 'system', content: OURSELL_DEVELOPER_SYSTEM_PROMPT },
          ...history.map((m) => ({ role: m.role, content: String(m.content || '') })),
          { role: 'user', content: prompt + contextText },
        ],
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.error?.message || `OpenAI API returned ${res.status}`);
    }
    const reply = json?.choices?.[0]?.message?.content || 'No response generated.';
    return NextResponse.json({ success: true, provider: 'openai', reply });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'App Developer request failed.' },
      { status: 500 }
    );
  }
}
