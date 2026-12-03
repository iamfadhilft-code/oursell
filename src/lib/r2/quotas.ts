import type { SupabaseClient } from '@supabase/supabase-js';
import type { StorageUsageSummary } from '@/types/connect';

const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

export const PLAN_STORAGE_QUOTAS_BYTES: Record<string, number> = {
  starter: 500 * MB,          // 500 MB
  professional: 5 * GB,       // 5 GB
  enterprise: 20 * GB,        // 20 GB
};

export function resolvePlanQuotaBytes(planIdOrTier?: string | null): {
  quotaBytes: number;
  planTier: string;
} {
  const raw = (planIdOrTier || 'starter').toLowerCase();
  if (raw.includes('enterprise')) {
    return { quotaBytes: PLAN_STORAGE_QUOTAS_BYTES.enterprise, planTier: 'Multi-Chain Enterprise' };
  }
  if (raw.includes('pro')) {
    return { quotaBytes: PLAN_STORAGE_QUOTAS_BYTES.professional, planTier: 'Professional' };
  }
  return { quotaBytes: PLAN_STORAGE_QUOTAS_BYTES.starter, planTier: 'Starter' };
}

export async function getOrInitShopStorageUsage(
  supabase: SupabaseClient,
  businessId: string
): Promise<StorageUsageSummary> {
  // 1. Check active subscription plan
  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plan_id, plan_tier, status')
    .eq('business_id', businessId)
    .eq('status', 'ACTIVE')
    .maybeSingle();

  const { quotaBytes, planTier } = resolvePlanQuotaBytes(sub?.plan_id || sub?.plan_tier);

  // 2. Fetch or initialize shop_storage_usage
  const { data: existing } = await supabase
    .from('shop_storage_usage')
    .select('*')
    .eq('business_id', businessId)
    .maybeSingle();

  if (!existing) {
    // Recompute from active storage_files just in case
    const { data: activeFiles } = await supabase
      .from('storage_files')
      .select('size_bytes')
      .eq('business_id', businessId)
      .eq('status', 'active');

    const usedBytes = (activeFiles || []).reduce((acc, f) => acc + Number(f.size_bytes || 0), 0);
    const fileCount = (activeFiles || []).length;

    await supabase.from('shop_storage_usage').upsert({
      business_id: businessId,
      used_bytes: usedBytes,
      quota_bytes: quotaBytes,
      extra_quota_bytes: 0,
      file_count: fileCount,
      updated_at: new Date().toISOString(),
    });

    const totalQuota = quotaBytes;
    return {
      business_id: businessId,
      used_bytes: usedBytes,
      quota_bytes: quotaBytes,
      extra_quota_bytes: 0,
      total_quota_bytes: totalQuota,
      file_count: fileCount,
      plan_tier: planTier,
      percent_used: totalQuota > 0 ? Math.min(100, Math.round((usedBytes / totalQuota) * 1000) / 10) : 0,
    };
  }

  // Sync quota_bytes if subscription plan changed
  if (Number(existing.quota_bytes) !== quotaBytes) {
    await supabase
      .from('shop_storage_usage')
      .update({ quota_bytes: quotaBytes, updated_at: new Date().toISOString() })
      .eq('business_id', businessId);
  }

  const usedBytes = Number(existing.used_bytes || 0);
  const extraBytes = Number(existing.extra_quota_bytes || 0);
  const totalQuota = quotaBytes + extraBytes;

  return {
    business_id: businessId,
    used_bytes: usedBytes,
    quota_bytes: quotaBytes,
    extra_quota_bytes: extraBytes,
    total_quota_bytes: totalQuota,
    file_count: Number(existing.file_count || 0),
    plan_tier: planTier,
    percent_used: totalQuota > 0 ? Math.min(100, Math.round((usedBytes / totalQuota) * 1000) / 10) : 0,
  };
}

export async function recalculateShopStorageUsage(
  supabase: SupabaseClient,
  businessId: string
): Promise<void> {
  const { data: activeFiles } = await supabase
    .from('storage_files')
    .select('size_bytes')
    .eq('business_id', businessId)
    .eq('status', 'active');

  const usedBytes = (activeFiles || []).reduce((acc, f) => acc + Number(f.size_bytes || 0), 0);
  const fileCount = (activeFiles || []).length;

  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plan_id, plan_tier, status')
    .eq('business_id', businessId)
    .eq('status', 'ACTIVE')
    .maybeSingle();

  const { quotaBytes } = resolvePlanQuotaBytes(sub?.plan_id || sub?.plan_tier);

  await supabase.from('shop_storage_usage').upsert({
    business_id: businessId,
    used_bytes: usedBytes,
    quota_bytes: quotaBytes,
    file_count: fileCount,
    updated_at: new Date().toISOString(),
  });
}
