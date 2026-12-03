import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, checkRateLimit, isValidUuid } from '@/lib/auth/connectSession';
import {
  isR2Configured,
  R2_BUCKET_NAME,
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

  if (!isR2Configured) {
    return NextResponse.json(
      {
        success: false,
        code: 'R2_NOT_CONFIGURED',
        error:
          'Cloudflare R2 storage is not configured. Please set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in server environment variables.',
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

    // Verify conversation membership if uploading to a conversation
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

    const validation = validateUploadFile(file.type, file.size);
    if (!validation.ok) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    // Check shop storage quota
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

    const r2Key = buildR2ObjectKey({
      businessId: ctx.businessId,
      category,
      fileName: file.name,
      entityId,
    });

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Record pending metadata first
    const { data: fileRow, error: insertErr } = await ctx.supabase
      .from('storage_files')
      .insert({
        business_id: ctx.businessId,
        uploaded_by: ctx.staffId,
        category,
        entity_id: entityId,
        r2_bucket: R2_BUCKET_NAME,
        r2_key: r2Key,
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        status: 'pending',
      })
      .select('*')
      .single();

    if (insertErr || !fileRow) {
      throw new Error(insertErr?.message || 'Failed to register file metadata.');
    }

    try {
      await uploadBufferToR2({
        key: r2Key,
        buffer,
        mimeType: file.type || 'application/octet-stream',
      });
    } catch (uploadErr) {
      await ctx.supabase
        .from('storage_files')
        .update({ status: 'failed' })
        .eq('id', fileRow.id);
      throw uploadErr;
    }

    await ctx.supabase
      .from('storage_files')
      .update({ status: 'active' })
      .eq('id', fileRow.id);

    await recalculateShopStorageUsage(ctx.supabase, ctx.businessId);

    const signedUrl = await createR2PresignedDownloadUrl({
      key: r2Key,
      fileName: file.name,
      inline: true,
      expiresInSeconds: 900,
    });

    return NextResponse.json({
      success: true,
      file: {
        ...fileRow,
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
