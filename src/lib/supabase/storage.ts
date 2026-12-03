import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';

export type StorageBucketId =
  | 'store-assets'
  | 'product-images'
  | 'staff-avatars'
  | 'business-documents';

export type MediaEntityType = 'BUSINESS_LOGO' | 'PRODUCT' | 'STAFF_AVATAR' | 'DOCUMENT';

export interface UploadedAssetResult {
  bucketId: StorageBucketId;
  storagePath: string;
  publicUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export function sanitizeFileName(name: string): string {
  return (name || 'upload.jpg')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'upload.jpg';
}

export function dataUrlToBuffer(dataUrl: string): { buffer: Buffer; mimeType: string; ext: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  const ext = (mimeType.split('/')[1] || 'jpg').replace('jpeg', 'jpg').split('+')[0];
  return { buffer, mimeType, ext };
}

/**
 * Server-side upload to Supabase Storage + media_assets table registration.
 */
export async function uploadBufferToStorage(
  supabase: SupabaseClient<Database>,
  params: {
    businessId: string;
    bucketId: StorageBucketId;
    entityType: MediaEntityType;
    entityId?: string | null;
    fileName: string;
    mimeType: string;
    buffer: Uint8Array | Buffer;
    uploadedBy?: string | null;
  }
): Promise<UploadedAssetResult> {
  const cleanName = sanitizeFileName(params.fileName);
  const storagePath = `${params.businessId}/${params.entityType.toLowerCase()}/${Date.now()}-${cleanName}`;

  const { error: uploadError } = await supabase.storage
    .from(params.bucketId)
    .upload(storagePath, params.buffer, {
      contentType: params.mimeType,
      upsert: true,
    });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
  }

  let resolvedUrl = '';
  if (params.bucketId === 'store-assets' || params.bucketId === 'product-images') {
    const { data: pub } = supabase.storage.from(params.bucketId).getPublicUrl(storagePath);
    resolvedUrl = pub.publicUrl;
  } else {
    const { data: signed, error: signErr } = await supabase.storage
      .from(params.bucketId)
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365);
    if (!signErr && signed?.signedUrl) {
      resolvedUrl = signed.signedUrl;
    } else {
      resolvedUrl = `${params.bucketId}/${storagePath}`;
    }
  }

  await supabase.from('media_assets').insert({
    business_id: params.businessId,
    bucket_id: params.bucketId,
    storage_path: storagePath,
    public_url: resolvedUrl,
    entity_type: params.entityType,
    entity_id: params.entityId || null,
    file_name: cleanName,
    mime_type: params.mimeType,
    size_bytes: params.buffer.byteLength,
    uploaded_by: params.uploadedBy || null,
  });

  return {
    bucketId: params.bucketId,
    storagePath,
    publicUrl: resolvedUrl,
    fileName: cleanName,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.byteLength,
  };
}

/**
 * Browser helper: uploads either a File or a compressed data URL through /api/store/upload
 * so authenticated staff/admins get a persistent Supabase Storage URL + media_assets entry.
 */
export async function uploadImageViaApi(
  fileOrDataUrl: File | string,
  options: {
    bucketId?: StorageBucketId;
    entityType?: MediaEntityType;
    entityId?: string;
    fileName?: string;
  } = {}
): Promise<UploadedAssetResult> {
  const bucketId = options.bucketId || 'product-images';
  const entityType = options.entityType || 'PRODUCT';

  const formData = new FormData();
  formData.append('bucketId', bucketId);
  formData.append('entityType', entityType);
  if (options.entityId) formData.append('entityId', options.entityId);

  if (typeof fileOrDataUrl === 'string') {
    formData.append('dataUrl', fileOrDataUrl);
    formData.append('fileName', options.fileName || 'image.jpg');
  } else {
    formData.append('file', fileOrDataUrl);
    formData.append('fileName', options.fileName || fileOrDataUrl.name);
  }

  const res = await fetch('/api/store/upload', {
    method: 'POST',
    body: formData,
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || 'Upload failed');
  }
  return json.asset as UploadedAssetResult;
}
