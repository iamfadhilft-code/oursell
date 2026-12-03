import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';
import {
  checkIsR2Configured,
  getMissingR2EnvVars,
  getR2NotConfiguredError,
  createR2PresignedDownloadUrl,
  LegacyR2MigrationError,
} from '@/lib/r2/client';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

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

  const { searchParams } = new URL(request.url);
  const fileId = searchParams.get('fileId');
  const r2Key = searchParams.get('r2Key');
  const inline = searchParams.get('inline') === 'true';

  if (!fileId && !r2Key) {
    return NextResponse.json(
      { success: false, error: 'Missing fileId or r2Key parameter.' },
      { status: 400 }
    );
  }

  let query = ctx.supabase
    .from('storage_files')
    .select('*')
    .eq('business_id', ctx.businessId)
    .eq('status', 'active');

  if (fileId && isValidUuid(fileId)) {
    query = query.eq('id', fileId);
  } else if (r2Key) {
    query = query.eq('r2_key', r2Key);
  } else {
    return NextResponse.json({ success: false, error: 'Invalid file identifier.' }, { status: 400 });
  }

  const { data: fileRow, error } = await query.maybeSingle();
  if (error || !fileRow) {
    return NextResponse.json({ success: false, error: 'File not found or access denied.' }, { status: 404 });
  }

  // Enforce conversation membership for communication attachments
  if (
    (fileRow.category === 'communication_private' ||
      fileRow.category === 'communication_group' ||
      fileRow.category === 'communication_attachment') &&
    fileRow.entity_id
  ) {
    const { data: member } = await ctx.supabase
      .from('conversation_members')
      .select('id')
      .eq('conversation_id', fileRow.entity_id)
      .eq('staff_id', ctx.staffId)
      .eq('business_id', ctx.businessId)
      .maybeSingle();

    if (!member) {
      return NextResponse.json(
        { success: false, error: 'You do not have permission to access this file.' },
        { status: 403 }
      );
    }
  }

  // Enforce owner check for Ollie AI attachments
  if (fileRow.category === 'ollie_attachment' && fileRow.uploaded_by && fileRow.uploaded_by !== ctx.staffId) {
    return NextResponse.json(
      { success: false, error: 'You do not have permission to access this Ollie AI attachment.' },
      { status: 403 }
    );
  }

  try {
    const signedUrl = await createR2PresignedDownloadUrl({
      key: fileRow.r2_key,
      bucket: fileRow.r2_bucket,
      fileName: fileRow.file_name,
      inline,
      expiresInSeconds: 900,
      supabase: ctx.supabase,
    });

    return NextResponse.json({
      success: true,
      url: signedUrl,
      expiresInSeconds: 900,
      fileName: fileRow.file_name,
      mimeType: fileRow.mime_type,
      sizeBytes: fileRow.size_bytes,
    });
  } catch (err) {
    if (err instanceof LegacyR2MigrationError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to generate download URL.' },
      { status: 500 }
    );
  }
}
