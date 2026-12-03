import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data, error } = await ctx.supabase
    .from('ollie_conversations')
    .select('*')
    .eq('business_id', ctx.businessId)
    .eq('staff_id', ctx.staffId)
    .order('updated_at', { ascending: false })
    .limit(40);

  if (error) {
    // Graceful empty list if RLS blocks anon client when service role / JWT is unavailable
    return NextResponse.json({ success: true, conversations: [] });
  }

  return NextResponse.json({ success: true, conversations: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const body = await request.json().catch(() => ({}));
  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 80)
      : 'New Chat';

  const { data, error } = await ctx.supabase
    .from('ollie_conversations')
    .insert({
      business_id: ctx.businessId,
      staff_id: ctx.staffId,
      title,
    })
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create Ollie conversation.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, conversation: data });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id || !isValidUuid(id)) {
    return NextResponse.json({ success: false, error: 'Valid conversation id required.' }, { status: 400 });
  }

  await ctx.supabase
    .from('ollie_conversations')
    .delete()
    .eq('id', id)
    .eq('business_id', ctx.businessId)
    .eq('staff_id', ctx.staffId);

  return NextResponse.json({ success: true });
}
