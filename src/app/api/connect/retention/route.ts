import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireConnectContext } from '@/lib/auth/connectSession';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { deleteR2ObjectsBatch, isR2Configured } from '@/lib/r2/client';
import { recalculateShopStorageUsage } from '@/lib/r2/quotas';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request, { adminOnly: true });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const [policyRes, logsRes] = await Promise.all([
    ctx.supabase
      .from('retention_policies')
      .select('*')
      .eq('business_id', ctx.businessId)
      .maybeSingle(),
    ctx.supabase
      .from('retention_logs')
      .select('*')
      .eq('business_id', ctx.businessId)
      .order('started_at', { ascending: false })
      .limit(20),
  ]);

  const policy = policyRes.data || {
    business_id: ctx.businessId,
    p2p_retention_days: 7,
    cleanup_interval_days: 14,
    last_cleanup_at: null,
    next_cleanup_at: null,
  };

  return NextResponse.json({
    success: true,
    policy,
    logs: logsRes.data || [],
  });
}

export async function PUT(request: NextRequest) {
  const auth = await requireConnectContext(request, { adminOnly: true });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json();
    const retentionDays = Math.min(365, Math.max(1, Number(body.p2p_retention_days || 7)));
    const intervalDays = Math.min(90, Math.max(1, Number(body.cleanup_interval_days || 14)));

    const { data, error } = await ctx.supabase
      .from('retention_policies')
      .upsert({
        business_id: ctx.businessId,
        p2p_retention_days: retentionDays,
        cleanup_interval_days: intervalDays,
        updated_by: ctx.staffId,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, policy: data });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update retention policy.' },
      { status: 500 }
    );
  }
}

/**
 * Executes P2P retention cleanup.
 * Can be called by:
 * 1) Scheduled cron with `Authorization: Bearer <CRON_SECRET>`
 * 2) Authenticated Store Admin manually triggering cleanup for their shop
 */
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET || process.env.RETENTION_CRON_SECRET || '';
  const authHeader = request.headers.get('authorization') || '';
  const isCronCall = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  let targetBusinessId: string | null = null;
  let supabase = getSupabaseAdminClient() as unknown as SupabaseClient | null;

  if (!isCronCall) {
    const auth = await requireConnectContext(request, { adminOnly: true });
    if (!auth.ok) return auth.response;
    targetBusinessId = auth.ctx.businessId;
    supabase = auth.ctx.supabase;
  }

  if (!supabase) {
    return NextResponse.json(
      { success: false, error: 'Database admin client unavailable for retention job.' },
      { status: 503 }
    );
  }

  try {
    // Determine businesses to process
    let businessIds: string[] = [];
    if (targetBusinessId) {
      businessIds = [targetBusinessId];
    } else {
      const { data: allBiz } = await supabase.from('businesses').select('id').eq('is_active', true);
      businessIds = (allBiz || []).map((b) => b.id);
    }

    const results = [];

    for (const bizId of businessIds) {
      // Prevent duplicate/concurrent cleanup jobs for same business within 10 minutes
      const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
      const { data: runningJob } = await supabase
        .from('retention_logs')
        .select('id')
        .eq('business_id', bizId)
        .eq('status', 'running')
        .gte('started_at', tenMinAgo)
        .maybeSingle();

      if (runningJob) {
        results.push({ businessId: bizId, skipped: true, reason: 'Cleanup already running' });
        continue;
      }

      const { data: policy } = await supabase
        .from('retention_policies')
        .select('*')
        .eq('business_id', bizId)
        .maybeSingle();

      const retentionDays = policy?.p2p_retention_days ?? 7;
      const intervalDays = policy?.cleanup_interval_days ?? 14;
      const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
      const jobKey = `p2p-cleanup:${bizId}:${new Date().toISOString().slice(0, 16)}`;

      const { data: logRow, error: logErr } = await supabase
        .from('retention_logs')
        .insert({
          job_key: jobKey,
          business_id: bizId,
          status: 'running',
          retention_days: retentionDays,
        })
        .select('*')
        .single();

      if (logErr || !logRow) {
        results.push({ businessId: bizId, skipped: true, reason: 'Duplicate job key' });
        continue;
      }

      try {
        // 1. Identify expired P2P/group messages ONLY (never touches sales, invoices, inventory, or Ollie AI)
        const { data: expiredMsgs } = await supabase
          .from('messages')
          .select('id')
          .eq('business_id', bizId)
          .lt('created_at', cutoffIso)
          .limit(2000);

        const expiredMsgIds = (expiredMsgs || []).map((m) => m.id);
        let r2DeletedCount = 0;
        let r2FailedKeys: string[] = [];

        if (expiredMsgIds.length > 0) {
          // 2. Identify attachments strictly linked to these expired messages
          const { data: expiredAtts } = await supabase
            .from('message_attachments')
            .select('id, r2_key, storage_file_id')
            .eq('business_id', bizId)
            .in('message_id', expiredMsgIds);

          const r2Keys = Array.from(
            new Set((expiredAtts || []).map((a) => a.r2_key).filter(Boolean))
          );
          const storageFileIds = Array.from(
            new Set((expiredAtts || []).map((a) => a.storage_file_id).filter(Boolean) as string[])
          );

          // 3. Delete Supabase Storage objects grouped by bucket
          if (r2Keys.length > 0 && isR2Configured) {
            const bucketById = new Map<string, string>();
            if (storageFileIds.length > 0) {
              const { data: sfRows } = await supabase
                .from('storage_files')
                .select('id, r2_bucket')
                .in('id', storageFileIds)
                .eq('business_id', bizId);
              for (const row of sfRows || []) {
                if (row.id && row.r2_bucket) bucketById.set(row.id, row.r2_bucket);
              }
            }

            const keysByBucket = new Map<string, string[]>();
            for (const att of expiredAtts || []) {
              if (!att.r2_key) continue;
              const b = (att.storage_file_id ? bucketById.get(att.storage_file_id) : undefined) || 'communication';
              const list = keysByBucket.get(b) || [];
              if (!list.includes(att.r2_key)) list.push(att.r2_key);
              keysByBucket.set(b, list);
            }

            for (const [bucket, bucketKeys] of keysByBucket.entries()) {
              const batchRes = await deleteR2ObjectsBatch(bucketKeys, bucket, supabase);
              r2DeletedCount += batchRes.deleted.length;
              r2FailedKeys.push(...batchRes.failed);
            }
          }

          // 4. Mark storage_files deleted for successfully deleted keys
          if (storageFileIds.length > 0 && r2FailedKeys.length === 0) {
            await supabase
              .from('storage_files')
              .update({ status: 'deleted', deleted_at: new Date().toISOString() })
              .in('id', storageFileIds)
              .eq('business_id', bizId);
          }

          // 5. Delete expired messages (cascades to message_reads & message_attachments)
          await supabase
            .from('messages')
            .delete()
            .in('id', expiredMsgIds)
            .eq('business_id', bizId);
        }

        // 6. Delete expired non-active call records
        const { data: expiredCalls } = await supabase
          .from('calls')
          .select('id')
          .eq('business_id', bizId)
          .neq('status', 'active')
          .lt('created_at', cutoffIso)
          .limit(1000);

        const expiredCallIds = (expiredCalls || []).map((c) => c.id);
        if (expiredCallIds.length > 0) {
          await supabase
            .from('calls')
            .delete()
            .in('id', expiredCallIds)
            .eq('business_id', bizId);
        }

        await recalculateShopStorageUsage(supabase, bizId);

        const nowIso = new Date().toISOString();
        const nextIso = new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000).toISOString();

        await supabase
          .from('retention_policies')
          .upsert({
            business_id: bizId,
            p2p_retention_days: retentionDays,
            cleanup_interval_days: intervalDays,
            last_cleanup_at: nowIso,
            next_cleanup_at: nextIso,
            updated_at: nowIso,
          });

        const finalStatus = r2FailedKeys.length > 0 ? 'partial_failure' : 'completed';
        await supabase
          .from('retention_logs')
          .update({
            status: finalStatus,
            messages_deleted: expiredMsgIds.length,
            calls_deleted: expiredCallIds.length,
            r2_objects_deleted: r2DeletedCount,
            r2_objects_failed: r2FailedKeys.length,
            failed_r2_keys: r2FailedKeys,
            completed_at: nowIso,
          })
          .eq('id', logRow.id);

        results.push({
          businessId: bizId,
          status: finalStatus,
          messages_deleted: expiredMsgIds.length,
          calls_deleted: expiredCallIds.length,
          r2_objects_deleted: r2DeletedCount,
          r2_objects_failed: r2FailedKeys.length,
        });
      } catch (innerErr) {
        await supabase
          .from('retention_logs')
          .update({
            status: 'failed',
            error_message: innerErr instanceof Error ? innerErr.message : 'Unknown error',
            completed_at: new Date().toISOString(),
          })
          .eq('id', logRow.id);
        results.push({
          businessId: bizId,
          status: 'failed',
          error: innerErr instanceof Error ? innerErr.message : 'Unknown error',
        });
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Retention job failed.' },
      { status: 500 }
    );
  }
}
