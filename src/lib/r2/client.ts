import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getSupabaseServerClient,
  isSupabaseServerConfigured,
} from '@/lib/supabase/server';

export const DEFAULT_STORAGE_BUCKET = 'documents';
export const FALLBACK_PRIVATE_BUCKET = 'business-documents';
export const FALLBACK_PUBLIC_BUCKET = 'product-images';
export const R2_BUCKET_NAME = DEFAULT_STORAGE_BUCKET;

export function getMissingR2EnvVars(): string[] {
  const missing: string[] = [];
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()) {
    missing.push('NEXT_PUBLIC_SUPABASE_URL');
  }
  if (
    !(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
    ).trim()
  ) {
    missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }
  return missing;
}

export function getR2Config() {
  return {
    provider: 'supabase' as const,
    bucketName: DEFAULT_STORAGE_BUCKET,
  };
}

export function checkIsR2Configured(): boolean {
  return isSupabaseServerConfigured;
}

export const isR2Configured = isSupabaseServerConfigured;

export function getR2NotConfiguredError(): string {
  const missing = getMissingR2EnvVars();
  if (missing.length > 0) {
    return `Supabase Storage is not configured. Missing environment variables: ${missing.join(', ')}.`;
  }
  return 'Supabase Storage is not configured on the server.';
}

export type R2Category =
  | 'communication_private'
  | 'communication_group'
  | 'communication_attachment'
  | 'ollie_attachment'
  | 'product'
  | 'customer_upload'
  | 'invoice'
  | 'document'
  | 'backup';

const CATEGORY_FOLDER_MAP: Record<R2Category, string> = {
  communication_private: 'communication/private',
  communication_group: 'communication/groups',
  communication_attachment: 'communication/attachments',
  ollie_attachment: 'ollie-ai/attachments',
  product: 'products',
  customer_upload: 'customer-uploads',
  invoice: 'invoices',
  document: 'documents',
  backup: 'backups',
};

const CATEGORY_BUCKET_MAP: Record<R2Category, { primary: string; fallback: string }> = {
  communication_private: { primary: 'communication', fallback: FALLBACK_PRIVATE_BUCKET },
  communication_group: { primary: 'communication', fallback: FALLBACK_PRIVATE_BUCKET },
  communication_attachment: { primary: 'communication', fallback: FALLBACK_PRIVATE_BUCKET },
  ollie_attachment: { primary: 'communication', fallback: FALLBACK_PRIVATE_BUCKET },
  product: { primary: 'products', fallback: FALLBACK_PUBLIC_BUCKET },
  customer_upload: { primary: 'customer-uploads', fallback: FALLBACK_PRIVATE_BUCKET },
  invoice: { primary: 'invoices', fallback: FALLBACK_PRIVATE_BUCKET },
  document: { primary: 'documents', fallback: FALLBACK_PRIVATE_BUCKET },
  backup: { primary: 'backups', fallback: FALLBACK_PRIVATE_BUCKET },
};

export function resolveStorageBucketForCategory(category: R2Category): {
  primary: string;
  fallback: string;
} {
  return CATEGORY_BUCKET_MAP[category] || { primary: 'documents', fallback: FALLBACK_PRIVATE_BUCKET };
}

export function isLegacyR2Reference(bucket?: string | null, key?: string | null): boolean {
  const b = (bucket || '').trim().toLowerCase();
  const k = (key || '').trim();
  if (b === 'oursell-storage' || b === 'oursell-downloads') return true;
  if (k.startsWith('oursell/')) return true;
  return false;
}

export class LegacyR2MigrationError extends Error {
  readonly code = 'LEGACY_R2_FILE_REQUIRES_MIGRATION';
  constructor(message = 'This file was stored in legacy Cloudflare R2 storage and requires migration to Supabase Storage.') {
    super(message);
    this.name = 'LegacyR2MigrationError';
  }
}

export function sanitizeR2FileName(name: string): string {
  const clean = (name || 'file')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return clean || 'file';
}

function generateRandomHex(bytes = 12): string {
  const arr = new Uint8Array(bytes);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, bytes * 2);
}

export function buildR2ObjectKey(params: {
  businessId: string;
  category: R2Category;
  fileName: string;
  entityId?: string | null;
}): string {
  const folder = CATEGORY_FOLDER_MAP[params.category] || 'documents';
  const cleanName = sanitizeR2FileName(params.fileName);
  const uniquePrefix = `${Date.now()}-${generateRandomHex(12)}`;
  const subFolder = params.entityId ? `${params.entityId}/` : '';
  return `${params.businessId}/${folder}/${subFolder}${uniquePrefix}-${cleanName}`;
}

export const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export function validateUploadFile(
  mimeType: string,
  sizeBytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: 'File is empty or has invalid size.' };
  }
  if (sizeBytes > MAX_UPLOAD_SIZE_BYTES) {
    return { ok: false, error: 'File exceeds the maximum allowed size of 25 MB.' };
  }
  const normalizedMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    return {
      ok: false,
      error: `File type "${normalizedMime || 'unknown'}" is not permitted. Allowed: images, PDF, TXT, CSV, Word, Excel, PowerPoint.`,
    };
  }
  return { ok: true };
}

function resolveClient(client?: SupabaseClient | null): SupabaseClient {
  const sb = client || (getSupabaseServerClient() as unknown as SupabaseClient | null);
  if (!sb) {
    throw new Error(getR2NotConfiguredError());
  }
  return sb;
}

async function withStorageRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === maxAttempts) throw err;
      await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
    }
  }
  throw lastErr;
}

export async function uploadBufferToR2(params: {
  key: string;
  buffer: Buffer | Uint8Array;
  mimeType: string;
  bucket?: string;
  fallbackBucket?: string;
  supabase?: SupabaseClient | null;
}): Promise<{ bucket: string; key: string }> {
  const sb = resolveClient(params.supabase);
  const primaryBucket = params.bucket || DEFAULT_STORAGE_BUCKET;

  const tryUpload = async (targetBucket: string) => {
    const { error } = await sb.storage
      .from(targetBucket)
      .upload(params.key, params.buffer, {
        contentType: params.mimeType,
        upsert: false,
      });
    if (error) {
      throw error;
    }
    return { bucket: targetBucket, key: params.key };
  };

  try {
    return await withStorageRetry(() => tryUpload(primaryBucket));
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || '').toLowerCase();
    if (
      params.fallbackBucket &&
      params.fallbackBucket !== primaryBucket &&
      (msg.includes('bucket') || msg.includes('not found'))
    ) {
      return await withStorageRetry(() => tryUpload(params.fallbackBucket!));
    }
    throw new Error((err as { message?: string })?.message || 'Supabase Storage upload failed.');
  }
}

export async function createR2PresignedUploadUrl(params: {
  key: string;
  mimeType: string;
  sizeBytes: number;
  bucket?: string;
  expiresInSeconds?: number;
  supabase?: SupabaseClient | null;
}): Promise<string> {
  const sb = resolveClient(params.supabase);
  const targetBucket = params.bucket || DEFAULT_STORAGE_BUCKET;
  const { data, error } = await sb.storage
    .from(targetBucket)
    .createSignedUploadUrl(params.key);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to create Supabase signed upload URL.');
  }
  return data.signedUrl;
}

export async function createR2PresignedDownloadUrl(params: {
  key: string;
  bucket?: string | null;
  fileName?: string;
  inline?: boolean;
  expiresInSeconds?: number;
  supabase?: SupabaseClient | null;
}): Promise<string> {
  if (isLegacyR2Reference(params.bucket, params.key)) {
    throw new LegacyR2MigrationError();
  }

  const sb = resolveClient(params.supabase);
  const targetBucket = params.bucket || DEFAULT_STORAGE_BUCKET;
  const safeName = params.fileName ? sanitizeR2FileName(params.fileName) : undefined;
  const expiresIn = params.expiresInSeconds ?? 900;

  const { data, error } = await sb.storage
    .from(targetBucket)
    .createSignedUrl(params.key, expiresIn, {
      download: params.inline ? undefined : safeName || true,
    });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to create Supabase signed download URL.');
  }

  return data.signedUrl;
}

export async function headR2Object(
  key: string,
  bucket = DEFAULT_STORAGE_BUCKET,
  supabase?: SupabaseClient | null
): Promise<{ exists: boolean; contentLength?: number; contentType?: string }> {
  if (isLegacyR2Reference(bucket, key)) {
    return { exists: false };
  }
  try {
    const sb = resolveClient(supabase);
    const parts = key.split('/');
    const fileName = parts.pop() || key;
    const folder = parts.join('/');
    const { data, error } = await sb.storage.from(bucket).list(folder, {
      limit: 10,
      search: fileName,
    });
    if (error || !data) return { exists: false };
    const found = data.find((item) => item.name === fileName);
    if (!found) return { exists: false };
    const meta = (found.metadata || {}) as { size?: number; mimetype?: string };
    return {
      exists: true,
      contentLength: typeof meta.size === 'number' ? meta.size : undefined,
      contentType: typeof meta.mimetype === 'string' ? meta.mimetype : undefined,
    };
  } catch {
    return { exists: false };
  }
}

export async function deleteR2Object(
  key: string,
  bucket = DEFAULT_STORAGE_BUCKET,
  supabase?: SupabaseClient | null
): Promise<boolean> {
  if (isLegacyR2Reference(bucket, key)) {
    return true;
  }
  try {
    const sb = resolveClient(supabase);
    const { error } = await sb.storage.from(bucket).remove([key]);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteR2ObjectsBatch(
  keys: string[],
  bucket = DEFAULT_STORAGE_BUCKET,
  supabase?: SupabaseClient | null
): Promise<{ deleted: string[]; failed: string[] }> {
  if (keys.length === 0) return { deleted: [], failed: [] };

  const legacyKeys: string[] = [];
  const supabaseKeys: string[] = [];
  for (const k of keys) {
    if (isLegacyR2Reference(bucket, k)) {
      legacyKeys.push(k);
    } else {
      supabaseKeys.push(k);
    }
  }

  const deleted: string[] = [...legacyKeys];
  const failed: string[] = [];

  if (supabaseKeys.length === 0) {
    return { deleted, failed };
  }

  const sb = resolveClient(supabase);
  for (let i = 0; i < supabaseKeys.length; i += 100) {
    const chunk = supabaseKeys.slice(i, i + 100);
    try {
      const { error } = await sb.storage.from(bucket).remove(chunk);
      if (error) {
        failed.push(...chunk);
      } else {
        deleted.push(...chunk);
      }
    } catch {
      failed.push(...chunk);
    }
  }

  return { deleted, failed };
}
