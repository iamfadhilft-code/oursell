'use client';
import React, { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { getCached, setCached } from '@/lib/clientCache';
import type { StorageFileRecord, StorageUsageSummary } from '@/types/connect';

const FILES_CACHE_KEY = 'connect_files_v1';
interface CachedFilesPayload {
  files: StorageFileRecord[];
  usage: StorageUsageSummary | null;
  r2Configured: boolean;
  missingEnvVars: string[];
}
import {
  HardDrive,
  Upload,
  FileText,
  Image as ImageIcon,
  Download,
  Trash2,
  AlertTriangle,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function SharedFilesPanel({
  currentStaffId,
  isAdmin,
}: {
  currentStaffId: string;
  isAdmin: boolean;
}) {
  const initialCache = getCached<CachedFilesPayload>(FILES_CACHE_KEY)?.data;
  const [files, setFiles] = useState<StorageFileRecord[]>(() => initialCache?.files || []);
  const [usage, setUsage] = useState<StorageUsageSummary | null>(() => initialCache?.usage || null);
  const [r2Configured, setR2Configured] = useState(() => initialCache?.r2Configured ?? true);
  const [missingEnvVars, setMissingEnvVars] = useState<string[]>(() => initialCache?.missingEnvVars || []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedFile, setFailedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<{ url: string; mime: string; name: string } | null>(null);

  const buildAuthHeaders = async (): Promise<Record<string, string>> => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return {};
    try {
      const { data } = await sb.auth.getSession();
      return data?.session?.access_token
        ? { Authorization: `Bearer ${data.session.access_token}` }
        : {};
    } catch {
      return {};
    }
  };

  const loadFiles = async (silent = false) => {
    if (!silent && !getCached<CachedFilesPayload>(FILES_CACHE_KEY)) {
      setLoading(true);
    }
    try {
      let headers = await buildAuthHeaders();
      let res = await fetch('/api/storage/r2/files', { cache: 'no-store', headers });
      if (res.status === 401) {
        const authState = useBrandAuthStore.getState();
        if (authState.isAuthenticated && authState.currentBrand && authState.currentAccount) {
          await authState.checkSession();
          headers = await buildAuthHeaders();
          res = await fetch('/api/storage/r2/files', { cache: 'no-store', headers });
        }
      }
      const data = await res.json().catch(() => null);
      if (data?.success) {
        const payload: CachedFilesPayload = {
          files: data.files || [],
          usage: data.usage || null,
          r2Configured: Boolean(data.r2Configured),
          missingEnvVars: Array.isArray(data.missingEnvVars) ? data.missingEnvVars : [],
        };
        setFiles(payload.files);
        setUsage(payload.usage);
        setR2Configured(payload.r2Configured);
        setMissingEnvVars(payload.missingEnvVars);
        setCached(FILES_CACHE_KEY, payload);
        setErrorMsg(null);
      } else {
        setErrorMsg(data?.error || 'Failed to load shared files.');
      }
    } catch {
      setErrorMsg('Network error loading shared files.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiles();
  }, []);

  const uploadFile = async (file: File) => {
    if (!r2Configured) {
      setErrorMsg('Cloud storage is not configured on the server.');
      return;
    }
    setErrorMsg(null);
    setFailedFile(null);
    setUploading(true);
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', 'document');

    const headers = await buildAuthHeaders();
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/storage/r2/upload');
    if (headers.Authorization) {
      xhr.setRequestHeader('Authorization', headers.Authorization);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      setUploading(false);
      try {
        const res = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && res.success) {
          setFailedFile(null);
          loadFiles();
        } else {
          setFailedFile(file);
          setErrorMsg(res.error || 'Upload failed.');
        }
      } catch {
        setFailedFile(file);
        setErrorMsg('Upload failed with unexpected response.');
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      setFailedFile(file);
      setErrorMsg('Network error during file upload.');
    };
    xhr.send(formData);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadFile(file);
    e.target.value = '';
  };

  const handleOpenFile = async (file: StorageFileRecord, inline: boolean) => {
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch(`/api/storage/r2/download-url?fileId=${file.id}&inline=${inline}`, {
        headers,
      });
      const data = await res.json();
      if (!data.success) {
        setErrorMsg(data.error || 'Could not generate file link.');
        return;
      }
      if (inline && (file.mime_type.startsWith('image/') || file.mime_type === 'application/pdf')) {
        setPreviewUrl({ url: data.url, mime: file.mime_type, name: file.file_name });
      } else {
        window.open(data.url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setErrorMsg('Failed to fetch signed download URL.');
    }
  };

  const handleDelete = async (fileId: string) => {
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch(`/api/storage/r2/files?fileId=${fileId}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (data.success) {
        loadFiles();
      } else {
        setErrorMsg(data.error || 'Could not delete file.');
      }
    } catch {
      setErrorMsg('Network error deleting file.');
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-white rounded-[18px] border border-[#E9E0D3] overflow-hidden">
      {/* Header + Quota */}
      <div className="p-5 border-b border-[#E9E0D3] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#24212C] flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-[#25A56A]" />
            Shared Business & Team Files
          </h2>
          <p className="text-xs text-[#77716C] mt-0.5">
            Secured in cloud storage with private signed URLs &amp; shop-level isolation.
          </p>
        </div>

        <label
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-bold transition shadow-sm ${
            uploading || !r2Configured
              ? 'bg-slate-300 cursor-not-allowed'
              : 'bg-[#25A56A] hover:bg-[#1B8754] cursor-pointer'
          }`}
          title={!r2Configured ? 'Cloud storage is unavailable' : 'Upload Document'}
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          <span>{uploading ? `Uploading ${uploadProgress}%` : 'Upload Document'}</span>
          <input type="file" className="hidden" onChange={handleUpload} disabled={uploading || !r2Configured} />
        </label>
      </div>

      {/* Quota Bar */}
      {usage && (
        <div className="px-5 py-3 bg-[#FAF3E6]/65 border-b border-[#E9E0D3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
              <span>
                Storage Used ({usage.plan_tier}): {formatBytes(usage.used_bytes)} /{' '}
                {formatBytes(usage.total_quota_bytes)}
              </span>
              <span>{usage.percent_used}%</span>
            </div>
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  usage.percent_used > 90
                    ? 'bg-red-500'
                    : usage.percent_used > 75
                    ? 'bg-amber-500'
                    : 'bg-[#25A56A]'
                }`}
                style={{ width: `${Math.min(100, usage.percent_used)}%` }}
              />
            </div>
          </div>
          <span className="text-xs text-[#77716C] font-medium">{usage.file_count} active files</span>
        </div>
      )}

      {!r2Configured && (
        <div className="mx-5 mt-4 p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-bold">Cloud storage is currently unavailable</p>
            <p className="mt-0.5">
              Please verify your Supabase project connection
              {missingEnvVars.length > 0 ? ` (missing: ${missingEnvVars.join(', ')})` : ''} to enable uploads &amp; downloads.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <div className="flex items-center gap-2 shrink-0">
            {failedFile && (
              <button
                onClick={() => uploadFile(failedFile)}
                disabled={uploading}
                className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                Retry Upload
              </button>
            )}
            <button
              onClick={() => {
                setErrorMsg(null);
                setFailedFile(null);
              }}
              className="text-red-500 hover:text-red-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* File List */}
      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <div className="flex items-center justify-center h-40 text-[#77716C] text-sm">
            Loading files...
          </div>
        ) : files.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-[#77716C] text-sm">
            <FileText className="w-10 h-10 mb-2 text-slate-300" />
            <p>No shared files yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {files.map((f) => {
              const isImg = f.mime_type.startsWith('image/');
              const isPdf = f.mime_type === 'application/pdf';
              const canDel = isAdmin || f.uploaded_by === currentStaffId;
              return (
                <div
                  key={f.id}
                  className="p-3.5 rounded-[14px] border border-[#E9E0D3] hover:border-[#25A56A]/35 transition bg-white flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center shrink-0">
                      {isImg ? <ImageIcon className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#24212C] truncate" title={f.file_name}>
                        {f.file_name}
                      </p>
                      <p className="text-[11px] text-[#77716C] mt-0.5">
                        {formatBytes(f.size_bytes)} • {f.uploader_name || 'Staff'}
                      </p>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#F5EFE4] text-[10px] font-semibold text-slate-600">
                        {f.category.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#E9E0D3]/70">
                    {(isImg || isPdf) && (
                      <button
                        onClick={() => handleOpenFile(f, true)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#25A56A] hover:bg-[#E9F8F0] flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Preview
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenFile(f, false)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:bg-[#F5EFE4] flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                    {canDel && (
                      <button
                        onClick={() => handleDelete(f.id)}
                        className="p-1.5 rounded-lg text-[#77716C] hover:text-red-600 hover:bg-red-50"
                        title="Delete file"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-[#E9E0D3] flex items-center justify-between">
              <span className="font-bold text-sm text-[#24212C] truncate">{previewUrl.name}</span>
              <button
                onClick={() => setPreviewUrl(null)}
                className="p-1.5 rounded-xl hover:bg-[#F5EFE4] text-[#77716C]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#F5EFE4] flex items-center justify-center p-4">
              {previewUrl.mime.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl.url} alt={previewUrl.name} className="max-h-[75vh] rounded-xl object-contain" />
              ) : (
                <iframe src={previewUrl.url} title={previewUrl.name} className="w-full h-[75vh] rounded-xl border-0" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
