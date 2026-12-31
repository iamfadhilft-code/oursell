'use client';
import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { BarcodeStudioShell } from '@/components/barcode-studio/BarcodeStudioShell';

export default function StoreBarcodeStudioPage() {
  const params = useParams();
  const storeSlug = (params?.storeSlug as string) || '';

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-slate-900 font-sans flex flex-col">
      <header className="no-print h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={storeSlug ? `/shop/${storeSlug}` : '/'}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition border border-slate-200 shrink-0"
            title="Back to Store Home"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-bold text-sm text-slate-900 truncate">
              OURSELL Barcode Studio {storeSlug ? `• ${storeSlug}` : ''}
            </h1>
            <span className="text-[11px] text-slate-500 block truncate">
              A4 Sticker Sheets &amp; Continuous Thermal Rolls
            </span>
          </div>
        </div>

        <Link
          href={storeSlug ? `/shop/${storeSlug}/pos` : '/pos/register'}
          className="px-3.5 py-1.5 bg-[#1769E8] hover:bg-[#1255BF] text-white rounded-xl text-xs font-bold transition shadow-xs shrink-0"
        >
          Open POS
        </Link>
      </header>

      <main className="flex-1 p-3 sm:p-6 max-w-[1600px] w-full mx-auto">
        <BarcodeStudioShell storeSlugOverride={storeSlug} />
      </main>
    </div>
  );
}
