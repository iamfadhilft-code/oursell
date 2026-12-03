'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[OURSELL Route Error]', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#f4f7f8] flex items-center justify-center p-6 text-slate-900">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm max-w-md w-full p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-black tracking-tight">Something went wrong</h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {error?.message || 'An unexpected error occurred while rendering this page.'}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
          <Link
            href="/pos/register"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
          >
            <Home className="w-3.5 h-3.5" />
            <span>POS Register</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
