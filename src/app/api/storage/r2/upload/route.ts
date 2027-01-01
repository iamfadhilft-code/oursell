import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, checkRateLimit, isValidUuid } from '@/lib/auth/connectSession';
import {
  checkIsR2Configured,
  getMissingR2EnvVars,
  getR2NotConfiguredError,
  resolveStorageBucketForCategory,
  buildR2ObjectKey,
  validateUploadFile,
  uploadBufferToR2,
  createR2PresignedDownloadUrl,
  type R2Category,
} from '@/lib/r2/client';
import { getOrInitShopStorageUsage, recalculateShopStorageUsage } from '@/lib/r2/quotas';

const ALLOWED_CATEGORIES = new Set<R2Category>([
  'communication_private',
  'communication_group',
  'communication_attachment',
  'ollie_attachment',
  'product',
  'customer_upload',
  'invoice',
  'document',
  'backup',
]);

export async function POST(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = checkRateLimit(`r2-upload:${ctx.staffId}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `Upload rate limit exceeded. Try again in ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  if (!checkIsR2Configured()) {
    return NextResponse.json(
      {
        success: false,
        code: 'R2_NOT_CONFIGURED',
        missingEnvVars: getMissingR2EnvVars(),
        error: getR2NotConfiguredError(),
      },
      { status: 503 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const categoryRaw = (formData.get('category') as string) || 'communication_attachment';
    const entityIdRaw = (formData.get('entityId') as string) || null;

    if (!file) {
      return NextResponse.json({ success: false, error: 'No file provided.' }, { status: 400 });
    }

    const category = ALLOWED_CATEGORIES.has(categoryRaw as R2Category)
      ? (categoryRaw as R2Category)
      : 'communication_attachment';

    const entityId = entityIdRaw && isValidUuid(entityIdRaw) ? entityIdRaw : null;

    const validation = validateUploadFile(file.type, file.size);
    if (!validation.ok) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const { primary: targetBucket, fallback: fallbackBucket } = resolveStorageBucketForCategory(category);
    const r2Key = buildR2ObjectKey({
      businessId: ctx.businessId,
      category,
      fileName: file.name,
      entityId,
    });

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let fileRow: Record<string, any> | null = null;
    let usedSessionRpc = false;

    if (ctx.session.sessionToken) {
      const { data: prepRes, error: prepErr } = await (ctx.supabase as any).rpc(
        'rpc_storage_prepare_upload',
        {
          p_session_token: ctx.session.sessionToken,
          p_category: category,
          p_entity_id: entityId,
          p_bucket: targetBucket,
          p_key: r2Key,
          p_file_name: file.name,
          p_mime_type: file.type || 'application/octet-stream',
          p_size_bytes: file.size,
          p_fallback_bucket: fallbackBucket,
        }
      );

      if (prepErr) {
        throw new Error(prepErr.message || 'Failed to register file metadata.');
      }
      if (!prepRes?.success || !prepRes?.file) {
        const status =
          prepRes?.code === 'STORAGE_QUOTA_EXCEEDED'
            ? 413
            : prepRes?.code === 'FORBIDDEN'
            ? 403
            : 400;
        return NextResponse.json(
          {
            success: false,
            code: prepRes?.code,
            error: prepRes?.error || 'Failed to prepare file upload.',
            usage: prepRes?.usage,
          },
          { status }
        );
      }

      fileRow = prepRes.file;
      usedSessionRpc = true;
    } else {
      // Fallback for JWT / service-role requests without a staff sessionToken
      if (
        (category === 'communication_private' ||
          category === 'communication_group' ||
          category === 'communication_attachment') &&
        entityId
      ) {
        const { data: membership } = await ctx.supabase
          .from('conversation_members')
          .select('id')
          .eq('conversation_id', entityId)
          .eq('staff_id', ctx.staffId)
          .eq('business_id', ctx.businessId)
          .maybeSingle();

        if (!membership) {
          return NextResponse.json(
            { success: false, error: 'You are not a member of this conversation.' },
            { status: 403 }
          );
        }
      }

      const usage = await getOrInitShopStorageUsage(ctx.supabase, ctx.businessId);
      if (usage.used_bytes + file.size > usage.total_quota_bytes) {
        return NextResponse.json(
          {
            success: false,
            code: 'STORAGE_QUOTA_EXCEEDED',
            error: `Shop storage quota exceeded (${usage.plan_tier}). Please free up space or upgrade your plan.`,
            usage,
          },
          { status: 413 }
        );
      }

      const { data: insertedRow, error: insertErr } = await ctx.supabase
        .from('storage_files')
        .insert({
          business_id: ctx.businessId,
          uploaded_by: ctx.staffId,
          category,
          entity_id: entityId,
          r2_bucket: targetBucket,
          r2_key: r2Key,
          file_name: file.name,
          mime_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
          status: 'pending',
        })
        .select('*')
        .single();

      if (insertErr || !insertedRow) {
        throw new Error(insertErr?.message || 'Failed to register file metadata.');
      }
      fileRow = insertedRow;
    }

    if (!fileRow) {
      throw new Error('Failed to register file metadata.');
    }

    let actualBucket = targetBucket;
    try {
      const uploaded = await uploadBufferToR2({
        key: r2Key,
        buffer,
        mimeType: file.type || 'application/octet-stream',
        bucket: targetBucket,
        fallbackBucket,
        supabase: ctx.supabase,
      });
      actualBucket = uploaded.bucket;
    } catch (uploadErr) {
      if (usedSessionRpc && ctx.session.sessionToken) {
        await (ctx.supabase as any).rpc('rpc_storage_finalize_upload', {
          p_session_token: ctx.session.sessionToken,
          p_file_id: fileRow.id,
          p_status: 'failed',
          p_actual_bucket: null,
        });
      } else {
        await ctx.supabase
          .from('storage_files')
          .update({ status: 'failed' })
          .eq('id', fileRow.id);
      }
      throw uploadErr;
    }

    if (usedSessionRpc && ctx.session.sessionToken) {
      const { error: finErr } = await (ctx.supabase as any).rpc('rpc_storage_finalize_upload', {
        p_session_token: ctx.session.sessionToken,
        p_file_id: fileRow.id,
        p_status: 'active',
        p_actual_bucket: actualBucket,
      });
      if (finErr) {
        console.error('[R2 Upload Finalize Error]:', finErr);
      }
    } else {
      await ctx.supabase
        .from('storage_files')
        .update({ status: 'active', r2_bucket: actualBucket })
        .eq('id', fileRow.id);

      await recalculateShopStorageUsage(ctx.supabase, ctx.businessId);
    }

    const signedUrl = await createR2PresignedDownloadUrl({
      key: r2Key,
      bucket: actualBucket,
      fileName: file.name,
      inline: true,
      expiresInSeconds: 900,
      supabase: ctx.supabase,
    });

    return NextResponse.json({
      success: true,
      file: {
        ...fileRow,
        r2_bucket: actualBucket,
        status: 'active',
        signed_url: signedUrl,
      },
    });
  } catch (err) {
    console.error('[R2 Upload Error]:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'File upload failed.',
      },
      { status: 500 }
    );
  }
}
