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
    const r2Configured = checkIsR2Configured();

    // Prefer session-token-verified SECURITY DEFINER RPC (works without SUPABASE_SERVICE_ROLE_KEY)
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_storage_list_files',
        {
          p_session_token: ctx.session.sessionToken,
          p_limit: 150,
        }
      );
      if (rpcErr) {
        throw rpcErr;
      }
      if (rpcRes?.success) {
        return NextResponse.json({
          success: true,
          r2Configured,
          missingEnvVars: r2Configured ? [] : getMissingR2EnvVars(),
          usage: rpcRes.usage,
          files: rpcRes.files || [],
        });
      }
    }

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

  // Prefer session-token-verified SECURITY DEFINER RPC (works without SUPABASE_SERVICE_ROLE_KEY)
  if (ctx.session.sessionToken) {
    const { data: authRes, error: authErr } = await (ctx.supabase as any).rpc(
      'rpc_storage_authorize_file',
      {
        p_session_token: ctx.session.sessionToken,
        p_file_id: fileId,
        p_r2_key: null,
        p_operation: 'delete',
      }
    );
    if (authErr) {
      return NextResponse.json(
        { success: false, error: authErr.message || 'Failed to authorize file deletion.' },
        { status: 500 }
      );
    }
    if (!authRes?.success || !authRes?.file) {
      const status =
        authRes?.code === 'NOT_FOUND'
          ? 404
          : authRes?.code === 'FORBIDDEN'
          ? 403
          : authRes?.code === 'UNAUTHORIZED'
          ? 401
          : 400;
      return NextResponse.json(
        { success: false, error: authRes?.error || 'File not found.' },
        { status }
      );
    }

    const fileRow = authRes.file;
    if (checkIsR2Configured()) {
      const deleted = await deleteR2Object(fileRow.r2_key, fileRow.r2_bucket, ctx.supabase);
      if (!deleted) {
        return NextResponse.json(
          { success: false, error: 'Failed to delete object from Supabase Storage.' },
          { status: 502 }
        );
      }
    }

    const { data: markRes, error: markErr } = await (ctx.supabase as any).rpc(
      'rpc_storage_mark_deleted',
      {
        p_session_token: ctx.session.sessionToken,
        p_file_id: fileId,
      }
    );
    if (markErr || !markRes?.success) {
      return NextResponse.json(
        { success: false, error: markErr?.message || markRes?.error || 'Failed to mark file deleted.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, usage: markRes.usage });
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
