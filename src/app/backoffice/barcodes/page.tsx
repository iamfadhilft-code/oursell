'use client';
import React from 'react';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { BarcodeStudioShell } from '@/components/barcode-studio/BarcodeStudioShell';

export default function BarcodeStudioPage() {
  return (
    <div className="flex h-screen w-full bg-[#F4F7FC] text-slate-900 font-sans overflow-hidden">
      <PosSidebar />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <PosHeader />

        <main className="flex-1 overflow-y-auto p-3 sm:p-6 pb-24 md:pb-8">
          <div className="max-w-[1600px] mx-auto">
            <BarcodeStudioShell />
          </div>
        </main>
      </div>
    </div>
  );
}
