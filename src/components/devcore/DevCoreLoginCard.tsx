'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import {
  ShieldCheck,
  Lock,
  User,
  AlertCircle,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
} from 'lucide-react';

export function DevCoreLoginCard() {
  const { login, isLoading } = useDevCoreStore();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const res = await login(username, password);
    if (!res.success) {
      setErrorMessage(res.error || 'Authentication denied. Invalid credentials.');
    } else if (typeof window !== 'undefined' && window.location.pathname.startsWith('/devcore/login')) {
      const params = new URLSearchParams(window.location.search);
      const target = params.get('redirect') || '/devcore';
      window.location.href = target;
    }
  };

  return (
    <div className="min-h-screen dot-grid-warm text-[#24212C] flex flex-col justify-between py-8 sm:py-12 px-4 font-sans relative overflow-hidden">
      {/* Subtle ambient accents distinguishing Admin Portal */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -start-24 w-96 h-96 rounded-full bg-[#6941E8]/[0.07] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -end-24 w-96 h-96 rounded-full bg-[#25A56A]/[0.06] blur-3xl"
      />

      <div className="max-w-[420px] w-full mx-auto relative z-10">
        {/* Top bar */}
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#77716C] hover:text-[#24212C] transition min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to home</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#6941E8] bg-[#F3EEFF] border border-[#6941E8]/25 px-2.5 py-1 rounded-full">
            <ShieldCheck className="w-3 h-3" />
            OURSELL Admin
          </span>
        </div>

        {/* Centered White Admin Login Card */}
        <div className="bg-white border border-[#E9E0D3] rounded-[20px] p-6 sm:p-8 shadow-[0_8px_30px_rgba(20,35,60,0.08)] space-y-6 animate-oursell-fade-up relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r from-[#6941E8] via-[#25A56A] to-[#FFD84D]" />

          <div className="text-center space-y-2.5 pt-1">
            <div className="w-12 h-12 rounded-[14px] bg-[#F3EEFF] border border-[#6941E8]/25 text-[#6941E8] flex items-center justify-center mx-auto shadow-[0_4px_12px_rgba(105,65,232,0.12)]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-[24px] font-bold text-[#24212C] tracking-tight">
                Administrator Login
              </h1>
              <p className="text-[13px] text-[#77716C] mt-1">
                Platform super-admin console &bull; Authorized personnel only.
              </p>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-[12px] text-[#C9363B] text-[12px] font-medium flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#E5484D] shrink-0 mt-0.5" />
              <div className="leading-snug">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
            <input type="text" name="decoy_devcore_user" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />
            <input type="password" name="decoy_devcore_pass" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />

            <div>
              <label
                htmlFor="devcore_root_username"
                className="block text-[12px] font-semibold text-[#24212C] mb-1.5"
              >
                Admin Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                <input
                  id="devcore_root_username"
                  type="text"
                  name="devcore_root_username"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  required
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin.username"
                  className="w-full ps-10 pe-4 py-3 min-h-[46px] bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] rounded-[11px] text-[#24212C] placeholder:text-[#98A2B3] focus:outline-none focus:border-[#6941E8] focus:ring-2 focus:ring-[#6941E8]/15 text-[14px] transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="devcore_root_password"
                className="block text-[12px] font-semibold text-[#24212C] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                <input
                  id="devcore_root_password"
                  type={showPassword ? 'text' : 'password'}
                  name="devcore_root_password"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full ps-10 pe-11 py-3 min-h-[46px] bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] rounded-[11px] text-[#24212C] placeholder:text-[#98A2B3] focus:outline-none focus:border-[#6941E8] focus:ring-2 focus:ring-[#6941E8]/15 text-[14px] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute end-3 top-1/2 -translate-y-1/2 p-1 text-[#98A2B3] hover:text-[#24212C] transition cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 py-3 min-h-[46px] bg-[#25A56A] hover:bg-[#1B8754] active:scale-[0.99] text-white font-bold text-[14px] rounded-[12px] transition shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In to Admin Console</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-[#E9E0D3] text-center text-[11px] text-[#77716C]">
            Protected Dev Core session &bull; Separate from store staff accounts
          </div>
        </div>
      </div>

      <footer className="text-center text-[12px] text-[#77716C] pt-6 relative z-10">
        Powered by <span className="font-bold text-[#24212C]">OURSELL Admin</span>
      </footer>
    </div>
  );
}
