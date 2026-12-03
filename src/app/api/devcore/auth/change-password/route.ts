import { NextRequest, NextResponse } from 'next/server';
import { requireDevCoreSession } from '@/lib/auth/serverSession';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { hashPassword } from '@/utils/cryptoUtils';

export async function POST(request: NextRequest) {
  try {
    const guard = await requireDevCoreSession(request);
    if (!guard.authorized || !guard.user) {
      return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { username, currentPassword, newPassword } = body;

    const trimmedUser = (username || guard.user.username || '').trim().toLowerCase();
    const trimmedCurrent = (currentPassword || '').trim();
    const trimmedNew = (newPassword || '').trim();

    if (!trimmedUser || !trimmedCurrent || !trimmedNew) {
      return NextResponse.json(
        { success: false, error: 'All fields are required.' },
        { status: 400 }
      );
    }

    if (trimmedNew.length < 6) {
      return NextResponse.json(
        { success: false, error: 'New password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { hash: newHash, salt: newSalt } = await hashPassword(trimmedNew);
    const { data: rpcData, error: rpcErr } = await (supabase as any).rpc('rpc_devcore_change_password', {
      p_username: trimmedUser,
      p_current_password: trimmedCurrent,
      p_new_password_hash: newHash,
      p_new_salt: newSalt,
    });

    if (rpcErr) {
      return NextResponse.json({ success: false, error: rpcErr.message }, { status: 500 });
    }

    const result = (rpcData || {}) as { success?: boolean; status?: number; error?: string };
    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error || 'Failed to change password.' },
        { status: result.status || 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Failed to change password';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
