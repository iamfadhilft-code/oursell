import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import crypto from 'crypto';

interface RpcLoginResponse {
  success?: boolean;
  status?: number;
  error?: string;
  user?: {
    id: string;
    name: string;
    username: string;
    email: string;
    role: string;
    permissions: string[];
    mustChangePassword: boolean;
    isPermanent: boolean;
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { username, password } = body;

    const trimmedUser = (username || '').trim().toLowerCase();
    const trimmedPass = (password || '').trim();

    if (!trimmedUser || !trimmedPass) {
      return NextResponse.json(
        { success: false, error: 'Username and password are required.' },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get('x-forwarded-for') || '127.0.0.1';
    const supabase = getSupabaseServerClient();

    if (!supabase) {
      // Fallback bootstrap authentication when Supabase is not configured
      if (trimmedUser === 'devcore') {
        const initialSeedHash = '077eee4d64f151dc462e86983fe8fcf256a373c2a0b3d4103336003d02194940';
        const initialSalt = 'dc_salt_6001_seed';
        const computedHash = crypto
          .createHash('sha256')
          .update(`${initialSalt}:${trimmedPass}`)
          .digest('hex');

        if (computedHash === initialSeedHash) {
          const fallbackUser = {
            id: 'acc-devcore-root',
            name: 'Dev Core',
            username: 'devcore',
            email: 'devcore@oursell.internal',
            role: 'SUPER_ADMIN',
            permissions: ['all'],
            mustChangePassword: false,
            isPermanent: true,
          };
          const response = NextResponse.json({ success: true, user: fallbackUser });
          response.cookies.set(
            'devcore_session',
            JSON.stringify({
              id: fallbackUser.id,
              username: fallbackUser.username,
              role: fallbackUser.role,
              timestamp: Date.now(),
            }),
            {
              httpOnly: true,
              secure: process.env.NODE_ENV === 'production',
              sameSite: 'lax',
              path: '/',
              maxAge: 3600 * 12,
            }
          );
          return response;
        }
      }

      return NextResponse.json(
        { success: false, error: 'Supabase database connection is not configured.' },
        { status: 503 }
      );
    }

    const { data: rpcData, error: rpcError } = await (supabase as any).rpc('rpc_devcore_login', {
      p_username: trimmedUser,
      p_password: trimmedPass,
      p_ip_address: ipAddress,
    });

    if (rpcError) {
      return NextResponse.json(
        { success: false, error: `Authentication RPC failed: ${rpcError.message}` },
        { status: 500 }
      );
    }

    const result = (rpcData || {}) as RpcLoginResponse;
    if (!result.success || !result.user) {
      return NextResponse.json(
        { success: false, error: result.error || 'Invalid administrator credentials.' },
        { status: result.status || 401 }
      );
    }

    const user = result.user;
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role || 'SUPER_ADMIN',
        permissions: Array.isArray(user.permissions) ? user.permissions : ['all'],
        mustChangePassword: Boolean(user.mustChangePassword),
        isPermanent: Boolean(user.isPermanent),
      },
    });

    response.cookies.set(
      'devcore_session',
      JSON.stringify({
        id: user.id,
        username: user.username,
        role: user.role || 'SUPER_ADMIN',
        timestamp: Date.now(),
      }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 3600 * 12,
      }
    );

    return response;
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown authentication error';
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
