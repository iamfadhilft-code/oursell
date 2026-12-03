import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';
import {
  deleteR2Object,
  checkIsR2Configured,
  getMissingR2EnvVars,
} from '@/lib/r2/client';
import { getOrInitShopStorageUsage, recalculateShopStorageUsage } from '@/lib/r2/quotas';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const usage = await getOrInitShopStorageUsage(ctx.supabase, ctx.businessId);

    // Get conversations the staff member belongs to
    const { data: memberships } = await ctx.supabase
      .from('conversation_members')
      .select('conversation_id')
      .eq('business_id', ctx.businessId)
      .eq('staff_id', ctx.staffId);

    const allowedConvIds = new Set((memberships || []).map((m) => m.conversation_id));

    const { data: files, error } = await ctx.supabase
      .from('storage_files')
      .select('id, business_id, uploaded_by, category, entity_id, r2_bucket, r2_key, file_name, mime_type, size_bytes, status, created_at')
      .eq('business_id', ctx.businessId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(150);

    if (error) throw error;

    // Filter out private/group files from conversations the user doesn't belong to
    const visibleFiles = (files || []).filter((f) => {
      if (
        f.category === 'communication_private' ||
        f.category === 'communication_group' ||
        f.category === 'communication_attachment'
      ) {
        return f.entity_id ? allowedConvIds.has(f.entity_id) : false;
      }
      if (f.category === 'ollie_attachment') {
        return f.uploaded_by === ctx.staffId;
      }
      return true;
    });

    // Map uploader names
    const { data: staffList } = await ctx.supabase
      .from('staff_records')
      .select('id, name')
      .eq('business_id', ctx.businessId);
    const staffMap = new Map((staffList || []).map((s) => [s.id, s.name]));

    const r2Configured = checkIsR2Configured();

    return NextResponse.json({
      success: true,
      r2Configured,
      missingEnvVars: r2Configured ? [] : getMissingR2EnvVars(),
      usage,
      files: visibleFiles.map((f) => ({
        ...f,
        uploader_name: f.uploaded_by ? staffMap.get(f.uploaded_by) || 'Staff' : 'System',
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load shared files.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(request.url);
  const fileId = searchParams.get('fileId');

  if (!fileId || !isValidUuid(fileId)) {
    return NextResponse.json({ success: false, error: 'Valid fileId is required.' }, { status: 400 });
  }

  const { data: fileRow } = await ctx.supabase
    .from('storage_files')
    .select('*')
    .eq('id', fileId)
    .eq('business_id', ctx.businessId)
    .eq('status', 'active')
    .maybeSingle();

  if (!fileRow) {
    return NextResponse.json({ success: false, error: 'File not found.' }, { status: 404 });
  }

  if (fileRow.uploaded_by !== ctx.staffId && !ctx.isAdmin) {
    return NextResponse.json(
      { success: false, error: 'Only the uploader or a store admin can delete this file.' },
      { status: 403 }
    );
  }

  if (checkIsR2Configured()) {
    const deleted = await deleteR2Object(fileRow.r2_key, fileRow.r2_bucket, ctx.supabase);
    if (!deleted) {
      return NextResponse.json(
        { success: false, error: 'Failed to delete object from Supabase Storage.' },
        { status: 502 }
      );
    }
  }

  await ctx.supabase
    .from('storage_files')
    .update({ status: 'deleted', deleted_at: new Date().toISOString() })
    .eq('id', fileId);

  await recalculateShopStorageUsage(ctx.supabase, ctx.businessId);

  return NextResponse.json({ success: true });
}
