import { NextRequest, NextResponse } from 'next/server';
import { isValidUuid } from '@/lib/auth/connectSession';
import { clearOllieSessionCookie, resolveOllieSession } from '@/lib/ollie/ollieSession';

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

  const { data, error } = await (auth.supabase as any).rpc('rpc_ollie_list_conversations', {
    p_session_token: auth.sessionToken,
  });

  if (error || !data?.success) {
    return NextResponse.json(
      { success: false, error: data?.error || error?.message || 'Failed to load conversations.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, conversations: data.conversations || [] });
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

  const body = await request.json().catch(() => ({}));
  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 80)
      : 'New Chat';

  const { data, error } = await (auth.supabase as any).rpc('rpc_ollie_create_conversation', {
    p_session_token: auth.sessionToken,
    p_title: title,
  });

  if (error || !data?.success || !data?.conversation) {
    return NextResponse.json(
      { success: false, error: data?.error || error?.message || 'Failed to create Ollie conversation.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, conversation: data.conversation });
}

export async function DELETE(request: NextRequest) {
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
  const id = searchParams.get('id');

  if (!id || !isValidUuid(id)) {
    return NextResponse.json({ success: false, error: 'Valid conversation id required.' }, { status: 400 });
  }

  await (auth.supabase as any).rpc('rpc_ollie_delete_conversation', {
    p_session_token: auth.sessionToken,
    p_conversation_id: id,
  });

  return NextResponse.json({ success: true });
}
