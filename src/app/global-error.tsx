'use client';

import React from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4f7f8] flex items-center justify-center p-6 text-slate-900 font-sans">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm max-w-md w-full p-8 text-center space-y-4">
          <h1 className="text-xl font-black">OURSELL POS Recovery</h1>
          <p className="text-xs text-slate-500">
            {error?.message || 'A critical application error occurred.'}
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
