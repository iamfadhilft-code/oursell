import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/auth/connectSession';
import { getOllieSupabaseClient } from '@/lib/ollie/ollieSession';

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';

  const rl = checkRateLimit(`ollie-identify:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        code: 'RATE_LIMITED',
        error: `Too many lookup attempts. Please wait ${rl.retryAfterSec}s and try again.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';

    if (!identifier) {
      return NextResponse.json(
        {
          success: false,
          code: 'INVALID_ID',
          error: 'Please enter your registered Shop Number / User ID.',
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
          error: 'Unable to connect to Supabase right now. Please try again shortly.',
        },
        { status: 503 }
      );
    }

    const { data, error } = await (supabase as any).rpc('rpc_ollie_identify_user', {
      p_identifier: identifier,
    });

    if (error) {
      return NextResponse.json(
        {
          success: false,
          code: 'DB_ERROR',
          error: 'Database lookup failed. Please try again.',
        },
        { status: 503 }
      );
    }

    if (!data?.success) {
      const code = data?.code || 'NOT_FOUND';
      const status =
        code === 'INVALID_ID'
          ? 400
          : code === 'DUPLICATE_ID'
          ? 409
          : 404;

      return NextResponse.json(
        {
          success: false,
          code,
          error: data?.error || 'No registered account found for that ID.',
        },
        { status }
      );
    }

    return NextResponse.json({
      success: true,
      candidate: data.candidate,
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        code: 'SERVER_ERROR',
        error: 'An unexpected error occurred while looking up your ID.',
      },
      { status: 500 }
    );
  }
}
