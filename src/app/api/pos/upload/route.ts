import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_store_customization', 'manage_inventory', 'manage_barcode_products', 'inventory_edit'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const rawFolder = String(formData.get('folder') || 'assets').replace(/[^a-zA-Z0-9_-]/g, '');
    const folder = rawFolder || 'assets';

    if (!file) {
      return NextResponse.json({ success: false, error: 'No image file provided' }, { status: 400 });
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { success: false, error: 'Unsupported format. Please upload PNG, JPG, or WebP.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'File exceeds the 2 MB size limit.' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Storage service unavailable' }, { status: 503 });
    }

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'image';
    const businessKey = guard.session.businessId || guard.session.storeSlug;
    const objectPath = `${businessKey}/${folder}/${Date.now()}-${baseName}.${ext}`;

    const arrayBuffer = await file.arrayBuffer();
    const { error: uploadError } = await supabase.storage
      .from('store-media')
      .upload(objectPath, arrayBuffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json({ success: false, error: uploadError.message }, { status: 500 });
    }

    const { data: pubData } = supabase.storage.from('store-media').getPublicUrl(objectPath);

    return NextResponse.json({
      success: true,
      url: pubData.publicUrl,
      path: objectPath,
      mimeType: file.type,
      size: file.size,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Image upload failed' },
      { status: 500 }
    );
  }
}
