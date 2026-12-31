'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { db, seedInitialData } from '@/db/posDb';
import { Brand } from '@/types/pos';
import {
  ArrowLeft,
  Lock,
  User,
  AlertCircle,
  Eye,
  EyeOff,
  Store,
  ArrowRight,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

export default function StoreLoginPage() {
  const params = useParams();
  const router = useRouter();
  const storeSlug = ((params?.storeSlug as string) || 'oursell').toLowerCase();

  const { login, isLoading, loginError } = useBrandAuthStore();

  const [store, setStore] = useState<Brand | null>(null);
  const [loginIntent, setLoginIntent] = useState<'ADMIN' | 'STAFF'>('STAFF');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (storeSlug === 'devcore') {
      router.replace('/devcore');
      return;
    }
    seedInitialData().catch(() => {});
    loadStore();
  }, [storeSlug, router]);

  const loadStore = async () => {
    try {
      let b = await db.brands.where('brandId').equalsIgnoreCase(storeSlug).first();
      if (!b) {
        b = await db.brands.where('username').equalsIgnoreCase(storeSlug).first();
      }
      if (!b && storeSlug === 'oursell') {
        b = await db.brands.where('brandId').equals('oursell').first();
      }
      if (!b && storeSlug === 'resell') {
        b = await db.brands.where('brandId').equals('resell').first();
      }
      setStore(b || null);
    } catch (err) {
      console.warn('Error loading store metadata:', err);
    }
  };

  const handleToggleIntent = (intent: 'ADMIN' | 'STAFF') => {
    setLoginIntent(intent);
    setLocalError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedUser = username.trim().toLowerCase();
    const trimmedPass = password.trim();

    if (!trimmedUser || !trimmedPass) {
      setLocalError('Please enter both your username and password or PIN.');
      return;
    }

    const res = await login(trimmedUser, trimmedPass, {
      storeSlug,
      roleIntent: loginIntent,
      rememberMe,
    });

    if (res.success && res.redirectUrl) {
      router.push(res.redirectUrl);
    } else {
      setLocalError(res.error || 'Authentication failed. Please verify your credentials.');
    }
  };

  const storeDisplayName =
    store?.brandName || (storeSlug === 'oursell' ? 'OURSELL DEMO STORE' : storeSlug.toUpperCase());

  return (
    <div className="min-h-screen dot-grid-warm text-[#24212C] flex flex-col justify-between py-8 sm:py-12 px-4 font-sans relative overflow-hidden">
      {/* Subtle ambient accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -end-24 w-80 h-80 rounded-full bg-[#25A56A]/[0.06] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -start-24 w-80 h-80 rounded-full bg-[#6941E8]/[0.05] blur-3xl"
      />

      <div className="max-w-[420px] w-full mx-auto relative z-10">
        {/* Top bar */}
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#77716C] hover:text-[#24212C] transition min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Switch store</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#25A56A] bg-[#E9F8F0] border border-[#25A56A]/20 px-2.5 py-1 rounded-full">
            <Store className="w-3 h-3" />
            {storeSlug}
          </span>
        </div>

        {/* Centered White Login Card (Reference 4 style) */}
        <div className="bg-white border border-[#E9E0D3] rounded-[20px] p-6 sm:p-8 shadow-[0_8px_30px_rgba(20,35,60,0.07)] space-y-6 animate-oursell-fade-up">
          {/* Logo & Heading */}
          <div className="text-center space-y-2.5">
            <img
              src="/logo.png"
              alt="OURSELL"
              className="w-12 h-12 rounded-[14px] object-cover ring-1 ring-[#E9E0D3] shadow-[0_4px_12px_rgba(20,35,60,0.06)] mx-auto"
            />
            <div>
              <h1 className="text-[24px] font-bold text-[#24212C] tracking-tight">
                {loginIntent === 'ADMIN' ? 'Store Admin Sign In' : 'Sign in to your account'}
              </h1>
              <p className="text-[13px] text-[#77716C] mt-1">
                {storeDisplayName} &bull; Use credentials provided by your administrator.
              </p>
            </div>
          </div>

          {/* Role Toggle (Preserves exact ADMIN / STAFF intent separation) */}
          <div className="grid grid-cols-2 bg-[#FAF3E6] border border-[#E9E0D3] rounded-[12px] p-1">
            <button
              type="button"
              onClick={() => handleToggleIntent('STAFF')}
              className={`py-2 rounded-[9px] text-[12px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                loginIntent === 'STAFF'
                  ? 'bg-white text-[#25A56A] shadow-[0_2px_8px_rgba(20,35,60,0.06)]'
                  : 'text-[#77716C] hover:text-[#24212C]'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Staff</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleIntent('ADMIN')}
              className={`py-2 rounded-[9px] text-[12px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                loginIntent === 'ADMIN'
                  ? 'bg-white text-[#6941E8] shadow-[0_2px_8px_rgba(20,35,60,0.06)]'
                  : 'text-[#77716C] hover:text-[#24212C]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          </div>

          {/* Error Feedback */}
          {(localError || loginError) && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-[12px] text-[#C9363B] text-[12px] font-medium flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#E5484D] shrink-0 mt-0.5" />
              <div className="leading-snug">{localError || loginError}</div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
            <input type="text" name="anti_autofill_login_user" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />
            <input type="password" name="anti_autofill_login_pwd" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />

            <div>
              <label
                htmlFor="store_staff_user_id"
                className="block text-[12px] font-semibold text-[#24212C] mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                <input
                  id="store_staff_user_id"
                  type="text"
                  name="store_staff_user_id"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="your.username"
                  className="w-full ps-10 pe-4 py-3 min-h-[46px] bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] rounded-[11px] text-[#24212C] placeholder:text-[#98A2B3] focus:outline-none focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 text-[14px] transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="store_staff_pin_code"
                className="block text-[12px] font-semibold text-[#24212C] mb-1.5"
              >
                Password or PIN
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                <input
                  id="store_staff_pin_code"
                  type={showPassword ? 'text' : 'password'}
                  name="store_staff_pin_code"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password or PIN"
                  className="w-full ps-10 pe-11 py-3 min-h-[46px] bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] rounded-[11px] text-[#24212C] placeholder:text-[#98A2B3] focus:outline-none focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 text-[14px] transition"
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

            <div className="flex items-center justify-between text-[12px] pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer text-[#77716C] hover:text-[#24212C] transition">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[#E9E0D3] text-[#25A56A] focus:ring-[#25A56A]/30 cursor-pointer accent-[#25A56A]"
                />
                <span className="font-medium">Remember me</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  alert('Please contact your Store Administrator to reset your password or PIN.')
                }
                className="font-semibold text-[#6941E8] hover:underline cursor-pointer"
              >
                Forgot PIN?
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 py-3 min-h-[46px] bg-[#25A56A] hover:bg-[#1B8754] active:scale-[0.99] text-white font-bold text-[14px] rounded-[12px] transition shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      <footer className="text-center text-[12px] text-[#77716C] pt-6 relative z-10">
        Powered by <span className="font-bold text-[#24212C]">OURSELL</span>
      </footer>
    </div>
  );
}
