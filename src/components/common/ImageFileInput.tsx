'use client';

import React, { useRef, useState } from 'react';
import { Upload, X, Link as LinkIcon, Cloud } from 'lucide-react';
import {
  uploadImageViaApi,
  type MediaEntityType,
  type StorageBucketId,
} from '@/lib/supabase/storage';

interface ImageFileInputProps {
  value: string;
  onChange: (value: string) => void;
  onStoragePath?: (storagePath: string) => void;
  bucketId?: StorageBucketId;
  entityType?: MediaEntityType;
  entityId?: string;
  label?: string;
  className?: string;
}

export function ImageFileInput({
  value,
  onChange,
  onStoragePath,
  bucketId = 'product-images',
  entityType = 'PRODUCT',
  entityId,
  label = 'Product Image',
  className = '',
}: ImageFileInputProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');

  const uploadCompressedDataUrl = async (dataUrl: string, fileName: string) => {
    try {
      const asset = await uploadImageViaApi(dataUrl, {
        bucketId,
        entityType,
        entityId,
        fileName,
      });
      onChange(asset.publicUrl);
      if (onStoragePath) onStoragePath(asset.storagePath);
      setUploadError(null);
    } catch (err: any) {
      // If user is offline, preserve compressed local data URL so offline queue can still function
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        onChange(dataUrl);
        setUploadError('Saved locally (offline). Upload will sync when online.');
      } else {
        onChange(dataUrl);
        setUploadError(err?.message || 'Cloud storage upload failed; keeping compressed preview.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Resize and compress image file, then upload to Supabase Storage
  const processImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload a valid image file (PNG, JPG, WebP, etc.).');
      return;
    }

    setUploadError(null);
    setIsProcessing(true);
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (!result) {
        setIsProcessing(false);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxDim = 800;
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
          void uploadCompressedDataUrl(compressedDataUrl, file.name);
        } else {
          void uploadCompressedDataUrl(result, file.name);
        }
      };
      img.onerror = () => {
        void uploadCompressedDataUrl(result, file.name);
      };
      img.src = result;
    };
    reader.onerror = () => {
      setIsProcessing(false);
      setUploadError('Failed to read image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processImageFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processImageFile(e.target.files[0]);
    }
  };

  const handleClear = () => {
    onChange('');
    if (onStoragePath) onStoragePath('');
    setUrlInput('');
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleApplyUrl = () => {
    if (urlInput.trim()) {
      onChange(urlInput.trim());
      setShowUrlInput(false);
      setUploadError(null);
    }
  };

  const isCloudUrl = value.includes('supabase.co/storage/');

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between">
        <label className="block font-bold text-slate-700 text-xs">{label}</label>
        <button
          type="button"
          onClick={() => {
            setShowUrlInput(!showUrlInput);
            if (!showUrlInput && value && !value.startsWith('data:')) {
              setUrlInput(value);
            }
          }}
          className="text-[11px] text-[#25A56A] hover:text-[#25A56A] font-semibold flex items-center gap-1 transition"
        >
          <LinkIcon className="w-3 h-3" />
          <span>{showUrlInput ? 'Choose from files' : 'Paste URL instead'}</span>
        </button>
      </div>

      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {showUrlInput ? (
        <div className="flex gap-2">
          <input
            type="url"
            placeholder="https://example.com/product.jpg"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyUrl();
              }
            }}
            className="flex-1 px-3 py-2 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl text-xs outline-none focus:border-[#25A56A]"
          />
          <button
            type="button"
            onClick={handleApplyUrl}
            className="px-3 py-2 bg-[#25A56A] hover:bg-[#1B8754] text-white font-bold rounded-xl text-xs transition"
          >
            Apply
          </button>
          {value && (
            <button
              type="button"
              onClick={handleClear}
              className="p-2 text-[#77716C] hover:text-rose-500 transition"
              title="Clear Image"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : value ? (
        <div className="relative flex items-center gap-3 p-2.5 bg-[#FAF3E6]/65 border border-[#E9E0D3] rounded-xl">
          <div className="w-14 h-14 rounded-lg bg-white border border-[#E9E0D3] overflow-hidden shrink-0 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value} alt="Asset preview" className="w-full h-full object-cover" />
          </div>
          <div className="flex-1 min-w-0 text-xs">
            <p className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
              {isProcessing ? 'Uploading to Supabase Storage...' : 'Image ready'}
              {isCloudUrl && <Cloud className="w-3.5 h-3.5 text-[#25A56A] shrink-0" />}
            </p>
            <p className="text-[11px] text-[#77716C]">
              {isCloudUrl ? 'Stored in Supabase Storage' : value.startsWith('data:') ? 'Local compressed preview' : 'External Web URL'}
            </p>
            <div className="flex items-center gap-3 mt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[11px] font-bold text-[#25A56A] hover:text-[#25A56A] hover:underline"
              >
                Change file
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={handleClear}
                className="text-[11px] font-bold text-rose-500 hover:text-rose-600 hover:underline"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`cursor-pointer border-2 border-dashed rounded-xl p-4 text-center transition flex flex-col items-center justify-center gap-1.5 ${
            isDragging
              ? 'border-teal-500 bg-[#E9F8F0]'
              : 'border-[#E9E0D3] bg-[#FAF3E6]/65 hover:bg-[#FAF3E6]/70 hover:border-teal-400'
          }`}
        >
          <div className="w-9 h-9 rounded-full bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center shadow-xs">
            {isProcessing ? (
              <div className="w-4 h-4 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
          </div>
          <div>
            <p className="text-xs font-bold text-slate-700">
              {isProcessing ? 'Uploading to Supabase Storage...' : 'Click to select image from files'}
            </p>
            <p className="text-[11px] text-[#77716C]">or drag and drop file here (PNG, JPG, WebP)</p>
          </div>
        </div>
      )}

      {uploadError && (
        <p className="text-[11px] text-amber-600 font-medium">{uploadError}</p>
      )}
    </div>
  );
}
