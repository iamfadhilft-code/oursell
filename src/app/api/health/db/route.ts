import { NextResponse } from 'next/server';
import { getSupabaseConfigStatus } from '@/lib/supabase/config';
import {
  createSupabasePublicServerClient,
  createSupabaseServerClient,
  getSupabaseAdminClient,
} from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type HealthStatus = 'CONNECTED' | 'CONFIGURATION_ERROR' | 'DATABASE_ERROR';

const REQUIRED_TABLES = [
  'businesses',
  'profiles',
  'products',
  'invoices',
  'customers',
  'staff_records',
  'categories',
  'pricing_plans',
  'dev_core_users',
] as const;

export async function GET() {
  const config = getSupabaseConfigStatus();
  const warnings: string[] = [];

  if (!config.configured || !config.hasUrl || (!config.hasAnonKey && !config.hasPublishableKey)) {
    return NextResponse.json(
      {
        status: 'CONFIGURATION_ERROR' as HealthStatus,
        message: 'Supabase URL or public API key is missing or invalid.',
        config,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }

  if (!config.matchesExpectedProject) {
    return NextResponse.json(
      {
        status: 'CONFIGURATION_ERROR' as HealthStatus,
        message: `Connected project ref "${config.projectRef}" does not match expected production project "${config.expectedProjectRef}".`,
        config,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }

  if (!config.hasServiceRoleKey) {
    warnings.push(
      'SUPABASE_SERVICE_ROLE_KEY is not configured on the server; privileged admin routes and non-JWT store queries will be restricted by RLS.'
    );
  }

  const publicClient = createSupabasePublicServerClient();
  const ssrClient = await createSupabaseServerClient();
  const adminClient = getSupabaseAdminClient();

  if (!publicClient) {
    return NextResponse.json(
      {
        status: 'CONFIGURATION_ERROR' as HealthStatus,
        message: 'Unable to initialize Supabase server client.',
        config,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }

  // 1. Verify real database connectivity via SECURITY DEFINER RPC + public pricing_plans read
  let rpcConnected = false;
  let activeStoreCount = 0;
  let rpcError: string | null = null;

  try {
    const { data: stores, error } = await (publicClient as any).rpc('discover_active_stores', {
      p_query: '',
    });
    if (error) {
      rpcError = error.message;
    } else {
      rpcConnected = true;
      activeStoreCount = Array.isArray(stores) ? stores.length : 0;
    }
  } catch (err: any) {
    rpcError = err?.message || 'Database RPC connectivity check failed';
  }

  if (!rpcConnected) {
    return NextResponse.json(
      {
        status: 'DATABASE_ERROR' as HealthStatus,
        message: rpcError || 'Database connectivity check failed.',
        config,
        warnings,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }

  // 2. Verify Supabase Auth availability
  let authAvailable = false;
  let authAuthenticated = false;
  let authError: string | null = null;
  try {
    if (ssrClient) {
      const { data, error } = await ssrClient.auth.getUser();
      if (!error || error.name === 'AuthSessionMissingError' || error.message?.includes('Auth session missing')) {
        authAvailable = true;
        authAuthenticated = Boolean(data?.user);
      } else {
        authError = error.message;
      }
    }
  } catch (err: any) {
    authError = err?.message || 'Auth check failed';
  }

  // 3. Verify required table accessibility (using adminClient if configured, else ssrClient/publicClient)
  const queryClient = adminClient || ssrClient || publicClient;
  const tableChecks: Record<string, { ok: boolean; status: string }> = {};

  await Promise.all(
    REQUIRED_TABLES.map(async (table) => {
      try {
        const { error } = await (queryClient as any).from(table).select('id').limit(1);
        if (error) {
          tableChecks[table] = { ok: false, status: error.code || error.message };
        } else {
          tableChecks[table] = { ok: true, status: adminClient ? 'READABLE_ADMIN' : 'READABLE_SCOPED' };
        }
      } catch (err: any) {
        tableChecks[table] = { ok: false, status: err?.message || 'ERROR' };
      }
    })
  );

  const pricingOk = tableChecks.pricing_plans?.ok ?? false;
  const overallStatus: HealthStatus = rpcConnected && pricingOk ? 'CONNECTED' : 'DATABASE_ERROR';

  return NextResponse.json(
    {
      status: overallStatus,
      config,
      connectivity: {
        rpcConnected,
        activeStoreCount,
        authAvailable,
        authAuthenticated,
        authError,
        queryMode: adminClient ? 'ADMIN_SERVICE_ROLE' : authAuthenticated ? 'AUTHENTICATED_USER' : 'PUBLIC_ANON',
      },
      tables: tableChecks,
      warnings,
      timestamp: new Date().toISOString(),
    },
    { status: overallStatus === 'CONNECTED' ? 200 : 503 }
  );
}
