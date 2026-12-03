import { NextRequest, NextResponse } from 'next/server';
import { requireStoreSession } from '@/lib/auth/serverSession';
import { createSupabaseServerClient, getSupabaseServerClient } from '@/lib/supabase/server';
import {
  dataUrlToBuffer,
  type MediaEntityType,
  type StorageBucketId,
  uploadBufferToStorage,
} from '@/lib/supabase/storage';

const ALLOWED_BUCKETS: StorageBucketId[] = [
  'store-assets',
  'product-images',
  'staff-avatars',
  'business-documents',
];

const ALLOWED_ENTITIES: MediaEntityType[] = [
  'BUSINESS_LOGO',
  'PRODUCT',
  'STAFF_AVATAR',
  'DOCUMENT',
];

export async function POST(request: NextRequest) {
  const guard = await requireStoreSession(request);
  if (!guard.authorized || !guard.session) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const businessId = guard.session.businessId;
  if (!businessId) {
    return NextResponse.json(
      { success: false, error: 'Store businessId is not resolved for this session.' },
      { status: 400 }
    );
  }

  // Prefer SSR client when Supabase Auth session exists, otherwise server/admin client
  const ssrClient = await createSupabaseServerClient();
  const hasJwt = ssrClient ? Boolean((await ssrClient.auth.getUser()).data?.user) : false;
  const supabase = (hasJwt ? ssrClient : null) || getSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Supabase Storage unavailable.' }, { status: 503 });
  }

  try {
    const formData = await request.formData();
    const rawBucket = String(formData.get('bucketId') || 'product-images') as StorageBucketId;
    const rawEntity = String(formData.get('entityType') || 'PRODUCT') as MediaEntityType;
    const entityId = formData.get('entityId') ? String(formData.get('entityId')) : null;
    const fileNameInput = formData.get('fileName') ? String(formData.get('fileName')) : 'asset.jpg';
    const file = formData.get('file') as File | null;
    const dataUrl = formData.get('dataUrl') ? String(formData.get('dataUrl')) : '';

    const bucketId: StorageBucketId = ALLOWED_BUCKETS.includes(rawBucket)
      ? rawBucket
      : 'product-images';
    const entityType: MediaEntityType = ALLOWED_ENTITIES.includes(rawEntity)
      ? rawEntity
      : 'PRODUCT';

    let buffer: Buffer;
    let mimeType = 'image/jpeg';
    let finalFileName = fileNameInput;

    if (file && typeof file.arrayBuffer === 'function') {
      const arrayBuf = await file.arrayBuffer();
      buffer = Buffer.from(arrayBuf);
      mimeType = file.type || 'image/jpeg';
      finalFileName = file.name || fileNameInput;
    } else if (dataUrl.startsWith('data:')) {
      const decoded = dataUrlToBuffer(dataUrl);
      if (!decoded) {
        return NextResponse.json({ success: false, error: 'Invalid base64 data URL.' }, { status: 400 });
      }
      buffer = decoded.buffer;
      mimeType = decoded.mimeType;
      if (!finalFileName.includes('.')) {
        finalFileName = `${finalFileName}.${decoded.ext}`;
      }
    } else {
      return NextResponse.json(
        { success: false, error: 'No file or image data provided.' },
        { status: 400 }
      );
    }

    if (buffer.byteLength > 10 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: 'Uploaded file exceeds the 10MB limit.' },
        { status: 400 }
      );
    }

    const asset = await uploadBufferToStorage(supabase, {
      businessId,
      bucketId,
      entityType,
      entityId,
      fileName: finalFileName,
      mimeType,
      buffer,
      uploadedBy: guard.session.userId || guard.session.name,
    });

    return NextResponse.json({ success: true, asset });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Storage upload failed.' },
      { status: 500 }
    );
  }
}
