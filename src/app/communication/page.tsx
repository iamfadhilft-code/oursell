'use client';
import React, { Suspense } from 'react';
import { PosSidebar } from '@/components/layout/PosSidebar';
import { PosHeader } from '@/components/layout/PosHeader';
import { CommunicationWorkspace } from '@/components/connect/CommunicationWorkspace';

export default function CommunicationPage() {
  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      <PosSidebar />
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        <PosHeader />
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              Loading OURSELL Connect...
            </div>
          }
        >
          <CommunicationWorkspace />
        </Suspense>
      </div>
    </div>
  );
}
