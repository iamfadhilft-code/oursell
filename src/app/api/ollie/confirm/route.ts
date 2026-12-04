import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, isValidUuid } from '@/lib/auth/connectSession';
import { getOllieSupabaseClient, setOllieSessionCookie } from '@/lib/ollie/ollieSession';

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';

  const rl = checkRateLimit(`ollie-confirm:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        code: 'RATE_LIMITED',
        error: `Too many confirmation attempts. Please wait ${rl.retryAfterSec}s.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const staffId = typeof body.staffId === 'string' ? body.staffId.trim() : '';
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';

    if (!isValidUuid(staffId) || !isValidUuid(businessId)) {
      return NextResponse.json(
        {
          success: false,
          code: 'INVALID_REQUEST',
          error: 'Invalid user selection. Please enter your registered ID again.',
        },
        { status: 400 }
      );
    }

    const supabase = getOllieSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        {
          success: false,
          code: 'DB_UNAVAILABLE',
          error: 'Unable to connect to Supabase right now. Please try again.',
        },
        { status: 503 }
      );
    }

    const { data, error } = await (supabase as any).rpc('rpc_ollie_confirm_identity', {
      p_staff_id: staffId,
      p_business_id: businessId,
    });

    if (error) {
      return NextResponse.json(
        {
          success: false,
          code: 'DB_ERROR',
          error: 'Failed to create your verified session. Please try again.',
        },
        { status: 503 }
      );
    }

    if (!data?.success || !data?.session_token || !data?.user) {
      return NextResponse.json(
        {
          success: false,
          code: data?.code || 'CONFIRM_FAILED',
          error: data?.error || 'Could not confirm identity.',
        },
        { status: 404 }
      );
    }

    const expiresAtMs =
      typeof data.expires_at === 'number' && data.expires_at > Date.now()
        ? data.expires_at
        : Date.now() + 7 * 24 * 60 * 60 * 1000;

    const response = NextResponse.json({
      success: true,
      user: data.user,
    });
    setOllieSessionCookie(response, data.session_token, expiresAtMs);
    return response;
  } catch {
    return NextResponse.json(
      {
        success: false,
        code: 'SERVER_ERROR',
        error: 'An unexpected error occurred while confirming your identity.',
      },
      { status: 500 }
    );
  }
}
