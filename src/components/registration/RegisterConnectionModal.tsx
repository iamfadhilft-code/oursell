'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  Store,
  User,
  Mail,
  Phone,
  Check,
  CheckCircle2,
  ShieldAlert,
  Loader2,
  ChevronDown,
} from 'lucide-react';
import { db } from '@/db/posDb';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { BusinessCategory, BrandApplication } from '@/types/pos';

interface RegisterConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RegisterConnectionModal({ isOpen, onClose }: RegisterConnectionModalProps) {
  const router = useRouter();

  // Form State matching Screenshot 2
  const [brandName, setBrandName] = useState('');
  const [category, setCategory] = useState<BusinessCategory>('Supermarket');
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [outlets, setOutlets] = useState<number>(1);
  const [terminals, setTerminals] = useState<number>(2);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  if (!isOpen) return null;

  const foodCategories: BusinessCategory[] = ['Cafe', 'Restaurant'];
  const retailCategories: BusinessCategory[] = ['Supermarket', 'Hypermarket'];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!brandName.trim()) {
      setErrorMsg('Store / Brand Name is required.');
      return;
    }
    if (!ownerName.trim()) {
      setErrorMsg('Owner Full Name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('A valid official email is required.');
      return;
    }
    if (!phone.trim()) {
      setErrorMsg('Mobile number is required.');
      return;
    }
    if (!username.trim()) {
      setErrorMsg('Requested username is required.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);

    try {
      const trimmedUser = username.trim().toLowerCase();
      const trimmedEmail = email.trim().toLowerCase();
      const trimmedBrand = brandName.trim();
      const trimmedOwner = ownerName.trim();
      const trimmedPhone = phone.trim();
      const trimmedLegal = legalName.trim() || trimmedBrand;
      const trimmedGstin = gstin.trim();

      // Check if username is already taken
      const existingApp = await db.brand_applications
        .where('requestedUsername')
        .equalsIgnoreCase(trimmedUser)
        .first();

      const existingBrand = await db.brands
        .where('username')
        .equalsIgnoreCase(trimmedUser)
        .first();

      if (existingApp || existingBrand) {
        setErrorMsg('This username is already taken. Please choose another username.');
        setIsSubmitting(false);
        return;
      }

      const appId = `APP-${Math.floor(100000 + Math.random() * 900000)}`;
      const application: BrandApplication = {
        id: appId,
        brandName: trimmedBrand,
        legalName: trimmedLegal,
        businessCategory: category,
        ownerName: trimmedOwner,
        email: trimmedEmail,
        phone: trimmedPhone,
        requestedUsername: trimmedUser,
        passwordHash: password,
        terminalCount: Number(terminals) || 1,
        outletCount: Number(outlets) || 1,
        gstin: trimmedGstin || undefined,
        status: 'PENDING',
        appliedAt: new Date().toISOString(),
      };

      await db.brand_applications.add(application);

      // Route directly to Dev Core Inbox
      await db.support_inbox.add({
        id: `ticket-${appId}`,
        storeId: appId,
        storeName: trimmedBrand,
        senderName: trimmedOwner,
        senderEmail: trimmedEmail,
        subject: `[New Shop Registration] Activation Request: ${trimmedBrand}`,
        message:
          `New retail store onboarding request submitted via "Get Started" portal.\n\n` +
          `• Brand: ${trimmedBrand} (${category})\n` +
          `• Legal Name: ${trimmedLegal}\n` +
          `• Owner: ${trimmedOwner} (${trimmedPhone})\n` +
          `• Requested Username: ${trimmedUser}\n` +
          `• Outlets: ${Number(outlets) || 1} | POS Terminals: ${Number(terminals) || 1}\n` +
          `• GSTIN: ${trimmedGstin || 'N/A'}\n\n` +
          `Please review application in Dev Core Inbox to Activate or Reject this shop.`,
        status: 'UNREAD',
        priority: 'HIGH',
        replies: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      // Mirror to Supabase Cloud if online
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        try {
          await supabase.from('brand_applications').insert({
            brand_name: trimmedBrand,
            requested_username: trimmedUser,
            owner_name: trimmedOwner,
            email: trimmedEmail,
            phone: trimmedPhone || null,
            business_category: category,
            notes: `Legal: ${trimmedLegal} | Outlets: ${outlets} | Terminals: ${terminals} | GSTIN: ${trimmedGstin || 'N/A'}`,
            status: 'PENDING',
          });

          await supabase.from('support_inbox').insert({
            store_name: trimmedBrand,
            sender_email: trimmedEmail,
            subject: `[New Shop Registration] Activation Request: ${trimmedBrand}`,
            message: `New retail store onboarding request submitted for ${trimmedBrand} by ${trimmedOwner}.`,
            priority: 'HIGH',
            status: 'OPEN',
          });
        } catch (cloudErr) {
          console.warn('Could not mirror application to Supabase:', cloudErr);
        }
      }

      setIsSubmitting(false);
      setSubmittedRef(appId);
    } catch (err: unknown) {
      setIsSubmitting(false);
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    }
  };

  const handleReset = () => {
    setBrandName('');
    setCategory('Supermarket');
    setLegalName('');
    setGstin('');
    setOwnerName('');
    setEmail('');
    setPhone('');
    setOutlets(1);
    setTerminals(2);
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#24212C]/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-white border border-[#E9E0D3] rounded-[20px] shadow-[0_24px_60px_rgba(20,35,60,0.20)] text-start my-auto overflow-hidden animate-oursell-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top warm dot-grid header */}
        <div className="dot-grid-warm px-6 sm:px-8 pt-6 pb-5 border-b border-[#E9E0D3] relative">
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-5 end-5 w-8 h-8 rounded-[10px] border border-[#E9E0D3] bg-white hover:bg-[#FAF3E6] text-[#77716C] hover:text-[#24212C] flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="pe-10">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E9F8F0] border border-[#25A56A]/20 text-[10px] font-bold tracking-wider uppercase text-[#25A56A] mb-2">
              Brand Onboarding Portal
            </span>
            <h2 className="font-editorial font-bold text-3xl text-[#24212C] tracking-tight leading-tight">
              Register Your Retail Brand
            </h2>
            <p className="text-[13px] text-[#77716C] mt-1 leading-relaxed">
              Fill in your company and outlet details to request an isolated Oursell workspace.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8">
        {/* Confirmation Screen */}
        {submittedRef ? (
          <div className="bg-[#FFF8ED] border border-[#E9E0D3] rounded-[16px] p-6 sm:p-8 text-center space-y-4 animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/25 text-[#25A56A] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h3 className="text-xl font-bold text-[#24212C]">Application Submitted to Dev Core!</h3>
            <p className="text-[13px] text-[#77716C] max-w-md mx-auto leading-relaxed">
              Your store application for <span className="text-[#24212C] font-semibold">{brandName}</span>{' '}
              has been routed directly into the Dev Core administration console:
            </p>
            <div className="inline-block px-4 py-2 bg-white text-[#25A56A] font-mono font-bold text-base rounded-[12px] border border-[#25A56A]/30 shadow-[0_2px_8px_rgba(20,35,60,0.04)]">
              {submittedRef}
            </div>
            <p className="text-[12px] text-[#77716C] max-w-md mx-auto">
              Platform developers can now view your application in the{' '}
              <strong className="text-[#24212C]">Dev Core Inbox</strong> to provision your isolated store
              workspace and terminal register.
            </p>

            <div className="pt-4 flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  handleReset();
                  onClose();
                }}
                className="px-8 py-2.5 bg-[#25A56A] hover:bg-[#1B8754] text-white font-bold text-[13px] rounded-[12px] transition shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)] cursor-pointer inline-flex items-center justify-center"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Form State */
          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4 text-xs">
            {/* Anti-autofill decoy inputs */}
            <input type="text" name="decoy_reg_user" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />
            <input type="password" name="decoy_reg_pass" tabIndex={-1} style={{ display: 'none' }} autoComplete="off" />
            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-[12px] text-[#C9363B] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-[#E5484D]" />
                <span className="font-medium">{errorMsg}</span>
              </div>
            )}

            {/* Row 1: Store / Brand Name & Business Category */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Store / Brand Name *
                </label>
                <div className="relative">
                  <Store className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Luxe Boutique"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] ps-10 pe-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Business Category *
                </label>
                <div className="relative">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as BusinessCategory)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] outline-none transition appearance-none cursor-pointer pe-10"
                  >
                    <optgroup label="TYPE 1 – FOOD STORES">
                      {foodCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="TYPE 2 – RETAIL STORES">
                      {retailCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <ChevronDown className="w-4 h-4 absolute end-3.5 top-1/2 -translate-y-1/2 text-[#77716C] pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Row 2: Legal Entity Name & GSTIN / Tax ID */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Legal Entity Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Luxe Retail Pvt Ltd"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  GSTIN / Tax ID (Optional)
                </label>
                <input
                  type="text"
                  placeholder="E.G. 29ABCDE1234F1Z5"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition uppercase font-mono"
                />
              </div>
            </div>

            {/* Row 3: Owner Full Name, Official Email, Mobile Number (3 Columns) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Owner Full Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Rahul Sharma"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] ps-10 pe-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Official Email *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                  <input
                    type="email"
                    required
                    placeholder="owner@brand.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] ps-10 pe-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Mobile Number *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
                  <input
                    type="text"
                    required
                    placeholder="+91 98450 11223"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] ps-10 pe-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition"
                  />
                </div>
              </div>
            </div>

            {/* Row 4: Outlets & Terminals (2 Columns) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Number of Store Outlets
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={outlets}
                  onChange={(e) => setOutlets(Number(e.target.value))}
                  className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] font-tabular outline-none transition"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                  Estimated POS Terminals
                </label>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={terminals}
                  onChange={(e) => setTerminals(Number(e.target.value))}
                  className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] font-tabular outline-none transition"
                />
              </div>
            </div>

            {/* Section: Account Login Credentials */}
            <div className="pt-3 border-t border-[#E9E0D3]">
              <span className="text-[11px] font-bold tracking-wider uppercase text-[#6941E8] block mb-2.5">
                Account Login Credentials
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                    Requested Username *
                  </label>
                  <input
                    type="text"
                    required
                    name="register_store_admin_user"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck="false"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    placeholder="e.g. storeadmin"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                    Password *
                  </label>
                  <input
                    type="password"
                    required
                    name="register_store_admin_password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#24212C] mb-1.5">
                    Confirm Password *
                  </label>
                  <input
                    type="password"
                    required
                    name="register_store_admin_confirm"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-[#FAF3E6]/40 focus:bg-white border border-[#E9E0D3] focus:border-[#25A56A] focus:ring-2 focus:ring-[#25A56A]/15 rounded-[11px] px-3.5 py-2.5 min-h-[42px] text-[14px] text-[#24212C] placeholder:text-[#98A2B3] outline-none transition"
                  />
                </div>
              </div>
            </div>

            {/* Submit Application Button */}
            <div className="pt-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 min-h-[48px] bg-[#25A56A] hover:bg-[#1B8754] active:scale-[0.99] text-white font-bold text-[14px] rounded-[12px] shadow-[0_6px_18px_-4px_rgba(37,165,106,0.35)] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Submitting Application...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4.5 h-4.5 stroke-[2.6]" />
                    <span>Submit Application to Dev Core</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}
