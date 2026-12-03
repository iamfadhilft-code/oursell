import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID || '';
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID || '';
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY || '';
export const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || 'oursell-storage';
const R2_ENDPOINT =
  process.env.R2_ENDPOINT ||
  (R2_ACCOUNT_ID ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '');

export const isR2Configured = Boolean(
  R2_ENDPOINT && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET_NAME
);

let r2Client: S3Client | null = null;

export function getR2Client(): S3Client | null {
  if (!isR2Configured) return null;
  if (!r2Client) {
    r2Client = new S3Client({
      region: 'auto',
      endpoint: R2_ENDPOINT,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return r2Client;
}

export type R2Category =
  | 'communication_private'
  | 'communication_group'
  | 'communication_attachment'
  | 'ollie_attachment'
  | 'product'
  | 'invoice'
  | 'document'
  | 'backup';

const CATEGORY_FOLDER_MAP: Record<R2Category, string> = {
  communication_private: 'communication/private',
  communication_group: 'communication/groups',
  communication_attachment: 'communication/attachments',
  ollie_attachment: 'ollie-ai/attachments',
  product: 'products',
  invoice: 'invoices',
  document: 'documents',
  backup: 'backups',
};

export function sanitizeR2FileName(name: string): string {
  const clean = (name || 'file')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return clean || 'file';
}

export function buildR2ObjectKey(params: {
  businessId: string;
  category: R2Category;
  fileName: string;
  entityId?: string | null;
}): string {
  const folder = CATEGORY_FOLDER_MAP[params.category] || 'documents';
  const cleanName = sanitizeR2FileName(params.fileName);
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const subFolder = params.entityId ? `${params.entityId}/` : '';
  return `oursell/${params.businessId}/${folder}/${subFolder}${uniquePrefix}-${cleanName}`;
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

export function validateUploadFile(mimeType: string, sizeBytes: number): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: 'File is empty or has invalid size.' };
  }
  if (sizeBytes > MAX_UPLOAD_SIZE_BYTES) {
    return { ok: false, error: `File exceeds the maximum allowed size of 25 MB.` };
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

export async function createR2PresignedUploadUrl(params: {
  key: string;
  mimeType: string;
  sizeBytes: number;
  expiresInSeconds?: number;
}): Promise<string> {
  const client = getR2Client();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured on the server.');
  }

  const command = new PutObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: params.key,
    ContentType: params.mimeType,
    ContentLength: params.sizeBytes,
  });

  return await getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? 300,
  });
}

export async function uploadBufferToR2(params: {
  key: string;
  buffer: Buffer | Uint8Array;
  mimeType: string;
}): Promise<void> {
  const client = getR2Client();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured on the server.');
  }

  await client.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: params.key,
      Body: params.buffer,
      ContentType: params.mimeType,
    })
  );
}

export async function createR2PresignedDownloadUrl(params: {
  key: string;
  fileName?: string;
  inline?: boolean;
  expiresInSeconds?: number;
}): Promise<string> {
  const client = getR2Client();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured on the server.');
  }

  const dispositionType = params.inline ? 'inline' : 'attachment';
  const safeName = params.fileName ? sanitizeR2FileName(params.fileName) : undefined;

  const command = new GetObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: params.key,
    ResponseContentDisposition: safeName
      ? `${dispositionType}; filename="${safeName}"`
      : dispositionType,
  });

  return await getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? 900, // 15 minutes
  });
}

export async function headR2Object(key: string): Promise<{ exists: boolean; contentLength?: number }> {
  const client = getR2Client();
  if (!client) return { exists: false };

  try {
    const res = await client.send(
      new HeadObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
      })
    );
    return { exists: true, contentLength: res.ContentLength };
  } catch {
    return { exists: false };
  }
}

export async function deleteR2Object(key: string): Promise<boolean> {
  const client = getR2Client();
  if (!client) return false;

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
      })
    );
    return true;
  } catch {
    return false;
  }
}

export async function deleteR2ObjectsBatch(keys: string[]): Promise<{ deleted: string[]; failed: string[] }> {
  const client = getR2Client();
  if (!client || keys.length === 0) {
    return { deleted: [], failed: keys };
  }

  const deleted: string[] = [];
  const failed: string[] = [];

  // S3 DeleteObjects supports up to 1000 keys per call
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    try {
      const res = await client.send(
        new DeleteObjectsCommand({
          Bucket: R2_BUCKET_NAME,
          Delete: {
            Objects: chunk.map((Key) => ({ Key })),
            Quiet: false,
          },
        })
      );
      const deletedSet = new Set((res.Deleted || []).map((d) => d.Key).filter(Boolean) as string[]);
      for (const k of chunk) {
        if (deletedSet.has(k)) {
          deleted.push(k);
        } else {
          failed.push(k);
        }
      }
    } catch {
      failed.push(...chunk);
    }
  }

  return { deleted, failed };
}
