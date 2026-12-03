import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export async function verifyEnterpriseApiKey(request: NextRequest) {
  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!authHeader || !token.startsWith('sk_ent_live_') || token.length < 24) {
    return {
      authorized: false as const,
      response: NextResponse.json(
        {
          error: 'Unauthorized',
          message: 'Valid Enterprise Bearer token required (Authorization: Bearer sk_ent_live_...).',
        },
        { status: 401 }
      ),
    };
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return {
      authorized: false as const,
      response: NextResponse.json({ error: 'Database unavailable' }, { status: 503 }),
    };
  }

  const keyHash = hashApiKey(token);
  const { data: ent, error } = await supabase
    .from('enterprise_settings')
    .select('business_id, businesses!inner(id, slug, name, is_active)')
    .eq('api_key_hash', keyHash)
    .maybeSingle();

  if (error || !ent) {
    return {
      authorized: false as const,
      response: NextResponse.json(
        { error: 'Unauthorized', message: 'Invalid or revoked Enterprise API key.' },
        { status: 401 }
      ),
    };
  }

  const biz = (ent as any).businesses;
  if (!biz || !biz.is_active) {
    return {
      authorized: false as const,
      response: NextResponse.json({ error: 'Store inactive' }, { status: 403 }),
    };
  }

  return {
    authorized: true as const,
    supabase,
    businessId: biz.id as string,
    storeSlug: biz.slug as string,
    storeName: biz.name as string,
  };
}
