'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Monitor,
  Apple,
  Smartphone,
  Globe2,
  Download,
  CheckCircle2,
  ShieldCheck,
  Copy,
  Check,
  Sparkles,
  ExternalLink,
  ChevronRight,
  Languages,
  Clock,
  FileCode2,
  Cpu,
  HardDrive,
  AlertCircle,
  ArrowDown,
} from 'lucide-react';
import type { Language } from '@/types/pos';
import type {
  ReleaseChannel,
  SoftwarePlatform,
  SoftwarePlatformName,
  SoftwareRelease,
  SoftwareReleaseAsset,
} from '@/types/downloads';
import { DOWNLOADS_TRANSLATIONS } from '@/lib/downloadsI18n';
import { detectClientDevice, type DetectedDevice } from '@/lib/deviceDetection';
import { MultiDeviceHeroVisual } from '@/components/downloads/MultiDeviceHeroVisual';
import { triggerPwaInstallPrompt, usePwaInstallAvailable } from '@/components/pwa/PwaManager';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

const PLATFORM_ORDER: SoftwarePlatformName[] = ['windows', 'macos', 'android', 'ios', 'pwa'];

export default function DownloadsPage() {
  const [lang, setLang] = useState<Language>('en');
  const [detected, setDetected] = useState<DetectedDevice>({
    platform: 'pwa',
    architecture: 'web',
    osLabel: 'Web Browser',
    isStandalonePwa: false,
  });
  const [selectedPlatform, setSelectedPlatform] = useState<SoftwarePlatformName>('pwa');
  const [channelFilter, setChannelFilter] = useState<'ALL' | ReleaseChannel>('ALL');
  const [platforms, setPlatforms] = useState<SoftwarePlatform[]>([]);
  const [releases, setReleases] = useState<SoftwareRelease[]>([]);
  const [assets, setAssets] = useState<SoftwareReleaseAsset[]>([]);
  const [pwaVersion, setPwaVersion] = useState('1.0.0');
  const [isLoading, setIsLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pwaNotice, setPwaNotice] = useState<string | null>(null);
  const canPromptPwa = usePwaInstallAvailable();

  const t = DOWNLOADS_TRANSLATIONS[lang];
  const isRtl = lang === 'ar';

  useEffect(() => {
    const dev = detectClientDevice();
    setDetected(dev);
    setSelectedPlatform(dev.platform);

    const savedLang = typeof window !== 'undefined' ? localStorage.getItem('oursell_lang') : null;
    if (savedLang === 'en' || savedLang === 'ml' || savedLang === 'ar') {
      setLang(savedLang);
    }
  }, []);

  useEffect(() => {
    setIsLoading(true);
    fetch('/api/downloads')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setPlatforms(data.platforms || []);
          setReleases(data.releases || []);
          setAssets(data.assets || []);
          if (data.pwaVersion) setPwaVersion(data.pwaVersion);
        }
      })
      .catch((err) => console.warn('Failed to load downloads catalog:', err))
      .finally(() => setIsLoading(false));
  }, []);

  const handleLanguageChange = (next: Language) => {
    setLang(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('oursell_lang', next);
    }
  };

  const handleCopyChecksum = (id: string, checksum: string) => {
    navigator.clipboard?.writeText(checksum).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const handlePwaInstall = async () => {
    const outcome = await triggerPwaInstallPrompt();
    if (outcome === 'accepted') {
      setPwaNotice(t.pwaInstalledBadge);
    } else if (outcome === 'unavailable') {
      setPwaNotice(t.pwaManualHint);
    }
  };

  const platformMap = useMemo(() => {
    const map = new Map<SoftwarePlatformName, SoftwarePlatform>();
    platforms.forEach((p) => map.set(p.platform_name, p));
    return map;
  }, [platforms]);

  const getReleasesForPlatform = (p: SoftwarePlatformName) =>
    releases.filter((r) => r.platform === p);

  const getPrimaryRelease = (p: SoftwarePlatformName): SoftwareRelease | null => {
    const list = getReleasesForPlatform(p);
    if (list.length === 0) return null;
    const stableLatest = list.find((r) => r.release_channel === 'STABLE' && r.is_latest);
    if (stableLatest) return stableLatest;
    const anyStable = list.find((r) => r.release_channel === 'STABLE');
    return anyStable || list[0];
  };

  const getSecondaryInstaller = (
    p: SoftwarePlatformName,
    primary: SoftwareRelease | null
  ): SoftwareRelease | null => {
    const list = getReleasesForPlatform(p);
    if (!primary) return null;
    return (
      list.find(
        (r) =>
          r.id !== primary.id &&
          r.version === primary.version &&
          r.release_channel === primary.release_channel
      ) || null
    );
  };

  const filteredHistory = useMemo(() => {
    return releases.filter((r) => {
      if (channelFilter !== 'ALL' && r.release_channel !== channelFilter) return false;
      return true;
    });
  }, [releases, channelFilter]);

  const recommendedRelease = getPrimaryRelease(detected.platform);
  const recommendedPlatformMeta = platformMap.get(detected.platform);

  const renderPlatformIcon = (p: SoftwarePlatformName, cls = 'w-5 h-5') => {
    switch (p) {
      case 'windows':
        return <Monitor className={cls} />;
      case 'macos':
        return <Apple className={cls} />;
      case 'android':
        return <Smartphone className={cls} />;
      case 'ios':
        return <Smartphone className={cls} />;
      case 'pwa':
        return <Globe2 className={cls} />;
    }
  };

  const scrollToPlatforms = () => {
    document.getElementById('platforms')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleHeroPrimaryCta = () => {
    if (detected.platform === 'pwa') {
      handlePwaInstall();
      scrollToPlatforms();
      return;
    }
    if (recommendedRelease) {
      window.location.href = `/api/downloads/file/${recommendedRelease.id}?source=WEB_PORTAL`;
      return;
    }
    if (detected.platform === 'ios' && recommendedPlatformMeta?.store_url) {
      window.open(recommendedPlatformMeta.store_url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (detected.platform === 'android' && recommendedPlatformMeta?.store_url) {
      window.open(recommendedPlatformMeta.store_url, '_blank', 'noopener,noreferrer');
      return;
    }
    scrollToPlatforms();
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#080B0B] text-[#F8FAFC] font-sans selection:bg-[#10B981] selection:text-slate-950 overflow-x-hidden"
    >
      {/* Floating Pill Top Navigation Bar */}
      <div className="sticky top-3 sm:top-5 z-50 w-full px-3 sm:px-6 max-w-7xl mx-auto">
        <header className="bg-[#070908]/90 backdrop-blur-md border border-[#1f2824] shadow-[0_10px_35px_rgba(0,0,0,0.7)] rounded-full px-4 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 sm:gap-6">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-[#10B981] to-teal-400 flex items-center justify-center font-black text-slate-950 text-sm">
                O
              </div>
              <span className="font-black tracking-tight text-sm text-white">OURSELL</span>
            </Link>

            <nav className="flex items-center gap-4 sm:gap-6 text-xs font-bold tracking-wider overflow-x-auto py-1">
              <Link href="/" className="text-neutral-300 hover:text-white transition uppercase whitespace-nowrap">
                {t.navHome}
              </Link>
              <Link href="/stores" className="text-amber-300 hover:text-white transition uppercase whitespace-nowrap font-black">
                {t.navStore}
              </Link>
              <Link href="/downloads" className="text-[#10B981] uppercase whitespace-nowrap font-black">
                {t.navDownloads}
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Language Switcher: English, Malayalam, Arabic */}
            <div className="flex items-center gap-1 bg-[#111716] border border-[#1f2824] rounded-full p-1">
              <Languages className="w-3.5 h-3.5 text-emerald-400 mx-1.5 hidden sm:block" />
              {(['en', 'ml', 'ar'] as Language[]).map((code) => (
                <button
                  key={code}
                  onClick={() => handleLanguageChange(code)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase transition cursor-pointer ${
                    lang === code
                      ? 'bg-[#10B981] text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            <Link
              href="/login"
              className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition whitespace-nowrap"
            >
              {t.navLogin}
            </Link>
          </div>
        </header>
      </div>

      {/* HERO SECTION */}
      <section className="relative pt-12 pb-16 sm:pt-16 sm:pb-24 px-4 sm:px-6 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10B981]/10 border border-[#10B981]/30 text-[#10B981] text-[11px] font-bold tracking-widest uppercase">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.heroTag}</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white leading-[1.08]">
              {t.heroTitle}
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              {t.heroDesc}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={handleHeroPrimaryCta}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/25 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{t.primaryCta}</span>
              </button>

              <button
                onClick={scrollToPlatforms}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#111716] hover:bg-[#18211f] border border-[#24312C] text-white font-bold text-sm transition cursor-pointer"
              >
                <span>{t.secondaryCta}</span>
                <ArrowDown className="w-4 h-4 text-emerald-400" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <MultiDeviceHeroVisual />
          </div>
        </div>
      </section>

      {/* AUTOMATIC DEVICE DETECTION BANNER */}
      <section className="px-4 sm:px-6 max-w-7xl mx-auto mb-14">
        <div className="bg-gradient-to-r from-[#0F1816] via-[#111D1A] to-[#0E1413] border border-[#10B981]/30 rounded-3xl p-5 sm:p-7 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] flex items-center justify-center shrink-0">
                {renderPlatformIcon(detected.platform, 'w-6 h-6')}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    {t.detectedPrefix}
                  </span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300">
                    {detected.osLabel} ({detected.architecture})
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-white mt-1">
                  {t.recommendedForYou}: {t.platforms[detected.platform].name}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{t.switchPlatformHint}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {detected.platform === 'pwa' ? (
                <button
                  onClick={handlePwaInstall}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-black text-sm transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{t.platforms.pwa.cta}</span>
                </button>
              ) : recommendedRelease ? (
                <a
                  href={`/api/downloads/file/${recommendedRelease.id}?source=WEB_PORTAL`}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-black text-sm transition"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {t.platforms[detected.platform].cta} (v{recommendedRelease.version})
                  </span>
                </a>
              ) : (detected.platform === 'android' || detected.platform === 'ios') &&
                recommendedPlatformMeta?.store_url ? (
                <a
                  href={recommendedPlatformMeta.store_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-black text-sm transition"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t.platforms[detected.platform].cta}</span>
                </a>
              ) : (
                <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold">
                  <Clock className="w-4 h-4" />
                  <span>{t.comingSoon}</span>
                </span>
              )}
            </div>
          </div>

          {/* Manual Platform Selector Tabs */}
          <div className="mt-5 pt-4 border-t border-[#1f2824] flex flex-wrap gap-2">
            {PLATFORM_ORDER.map((p) => {
              const active = selectedPlatform === p;
              const isDetected = detected.platform === p;
              return (
                <button
                  key={p}
                  onClick={() => {
                    setSelectedPlatform(p);
                    document.getElementById(`card-${p}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-[#10B981] text-slate-950'
                      : 'bg-[#0B100F] border border-[#1f2824] text-slate-300 hover:border-emerald-500/40'
                  }`}
                >
                  {renderPlatformIcon(p, 'w-3.5 h-3.5')}
                  <span>{t.platforms[p].name}</span>
                  {isDetected && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded ${
                        active ? 'bg-slate-950/20 text-slate-950' : 'bg-emerald-500/15 text-emerald-400'
                      }`}
                    >
                      Detected
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* FIVE PLATFORM CARDS */}
      <section id="platforms" className="px-4 sm:px-6 max-w-7xl mx-auto mb-20">
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-black text-white">{t.allPlatformsTitle}</h2>
          <p className="text-sm text-slate-400 mt-1">{t.allPlatformsSubtitle}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {PLATFORM_ORDER.map((platformKey) => {
            const meta = platformMap.get(platformKey);
            const primary = getPrimaryRelease(platformKey);
            const secondary = getSecondaryInstaller(platformKey, primary);
            const pTrans = t.platforms[platformKey];
            const isRecommended = detected.platform === platformKey;
            const isSelected = selectedPlatform === platformKey;
            const isPwa = platformKey === 'pwa';
            const isIos = platformKey === 'ios';
            const isAndroid = platformKey === 'android';
            const isMac = platformKey === 'macos';
            const hasStoreUrl = Boolean(meta?.store_url);
            const hasTestflightUrl = Boolean(meta?.testflight_url);
            const platformAssets = primary
              ? assets.filter((a) => a.release_id === primary.id && a.asset_type === 'SCREENSHOT')
              : [];

            return (
              <div
                key={platformKey}
                id={`card-${platformKey}`}
                className={`rounded-3xl border p-6 transition-all flex flex-col justify-between ${
                  isSelected || isRecommended
                    ? 'bg-[#0F1715] border-[#10B981]/50 shadow-[0_0_40px_rgba(16,185,129,0.08)]'
                    : 'bg-[#0B100F] border-[#1f2824] hover:border-[#2d3b35]'
                } ${isPwa ? 'lg:col-span-2' : ''}`}
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 text-[#10B981] flex items-center justify-center shrink-0">
                        {renderPlatformIcon(platformKey, 'w-6 h-6')}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-xl font-black text-white">{pTrans.name}</h3>
                          {isRecommended && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              Recommended
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{pTrans.tagline}</p>
                      </div>
                    </div>

                    {/* Status Badge */}
                    {isPwa ? (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                        v{pwaVersion} • Live
                      </span>
                    ) : primary ? (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                        v{primary.version} • {primary.release_channel}
                      </span>
                    ) : (hasStoreUrl || hasTestflightUrl) ? (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                        Store Available
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                        {t.comingSoon}
                      </span>
                    )}
                  </div>

                  {/* Release Metadata Grid */}
                  {isPwa ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase">{t.versionLabel}</p>
                        <p className="text-sm font-bold text-white mt-0.5">v{pwaVersion}</p>
                      </div>
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase">{t.channelLabel}</p>
                        <p className="text-sm font-bold text-emerald-400 mt-0.5">STABLE</p>
                      </div>
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase">Offline Shell</p>
                        <p className="text-sm font-bold text-white mt-0.5">Service Worker</p>
                      </div>
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase">Updates</p>
                        <p className="text-sm font-bold text-emerald-400 mt-0.5">Auto-Detect</p>
                      </div>
                    </div>
                  ) : primary ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
                          <Cpu className="w-3 h-3" /> {t.archLabel}
                        </p>
                        <p className="text-sm font-bold text-white mt-0.5">{primary.architecture}</p>
                      </div>
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
                          <HardDrive className="w-3 h-3" /> {t.sizeLabel}
                        </p>
                        <p className="text-sm font-bold text-white mt-0.5">{formatBytes(primary.file_size)}</p>
                      </div>
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {t.releaseDateLabel}
                        </p>
                        <p className="text-sm font-bold text-white mt-0.5">{formatDate(primary.published_at)}</p>
                      </div>
                      <div className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                        <p className="text-[10px] text-slate-400 uppercase">Package</p>
                        <p className="text-sm font-bold text-emerald-400 mt-0.5">{primary.package_type}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="my-4 bg-[#080B0B] border border-[#1f2824] rounded-2xl p-4 flex items-center gap-3 text-slate-400 text-xs">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{t.noReleasePublished}</span>
                    </div>
                  )}

                  {/* System Requirements */}
                  <div className="mb-4 text-xs text-slate-300 bg-[#080B0B]/70 border border-[#1f2824] rounded-2xl p-3.5">
                    <span className="font-bold text-white">{t.minOsLabel}: </span>
                    <span>{primary?.minimum_os_version || meta?.minimum_supported_version || pTrans.requirements}</span>
                  </div>

                  {/* Platform-specific Policy / Security Notes */}
                  {isMac && (
                    <div className="mb-4 flex items-start gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3">
                      <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{t.macNotarizedNote}</span>
                    </div>
                  )}
                  {isIos && (
                    <div className="mb-4 flex items-start gap-2 text-xs text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-xl p-3">
                      <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{t.applePolicyNote}</span>
                    </div>
                  )}

                  {/* SHA-256 Checksum */}
                  {primary?.checksum_sha256 && (
                    <div className="mb-4 bg-[#080B0B] border border-[#1f2824] rounded-2xl p-3">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          {isAndroid ? t.verifyIntegrityTitle : t.checksumLabel}
                        </span>
                        <button
                          onClick={() => handleCopyChecksum(primary.id, primary.checksum_sha256!)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                        >
                          {copiedId === primary.id ? (
                            <>
                              <Check className="w-3 h-3" /> {t.copied}
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> {t.copyChecksum}
                            </>
                          )}
                        </button>
                      </div>
                      <code className="block text-[11px] font-mono text-slate-300 break-all">
                        {primary.checksum_sha256}
                      </code>
                    </div>
                  )}

                  {/* iOS Screenshots if published */}
                  {isIos && platformAssets.length > 0 && (
                    <div className="mb-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {platformAssets.map((asset) => (
                        <img
                          key={asset.id}
                          src={asset.asset_url}
                          alt="OURSELL iOS Screenshot"
                          className="rounded-xl border border-[#1f2824] object-cover h-36 w-full"
                        />
                      ))}
                    </div>
                  )}

                  {/* Installation Instructions */}
                  <div className="mb-5">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      {t.installStepsTitle}
                    </p>
                    <ol className="space-y-1.5 text-xs text-slate-300">
                      {pTrans.steps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {isPwa && pwaNotice && (
                    <div className="mb-4 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
                      {pwaNotice}
                    </div>
                  )}
                </div>

                {/* Action CTAs */}
                <div className="pt-4 border-t border-[#1f2824] flex flex-wrap items-center gap-3">
                  {isPwa ? (
                    <>
                      <button
                        onClick={handlePwaInstall}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-black text-sm transition cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>{pTrans.cta}</span>
                      </button>
                      <span className="text-xs text-slate-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        {detected.isStandalonePwa
                          ? t.pwaInstalledBadge
                          : canPromptPwa
                          ? t.pwaInstallReady
                          : t.pwaManualHint}
                      </span>
                    </>
                  ) : (
                    <>
                      {primary && !isIos ? (
                        <a
                          href={`/api/downloads/file/${primary.id}?source=WEB_PORTAL`}
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-black text-sm transition"
                        >
                          <Download className="w-4 h-4" />
                          <span>
                            {pTrans.cta} ({primary.package_type})
                          </span>
                        </a>
                      ) : hasStoreUrl ? (
                        <a
                          href={meta!.store_url!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-slate-950 font-black text-sm transition"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>{pTrans.cta}</span>
                        </a>
                      ) : (
                        <button
                          disabled
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800/70 text-slate-400 font-bold text-sm cursor-not-allowed border border-slate-700/60"
                        >
                          <Clock className="w-4 h-4" />
                          <span>{t.comingSoon}</span>
                        </button>
                      )}

                      {/* Secondary Installer (.msi / .pkg / Google Play / TestFlight) */}
                      {secondary && !isIos && (
                        <a
                          href={`/api/downloads/file/${secondary.id}?source=WEB_PORTAL`}
                          className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#111716] hover:bg-[#192321] border border-[#24312C] text-white font-bold text-xs transition"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{secondary.package_type}</span>
                        </a>
                      )}

                      {isAndroid && hasStoreUrl && primary && (
                        <a
                          href={meta!.store_url!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#111716] hover:bg-[#192321] border border-[#24312C] text-white font-bold text-xs transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{pTrans.secondaryCta}</span>
                        </a>
                      )}

                      {isIos && hasTestflightUrl && (
                        <a
                          href={meta!.testflight_url!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#111716] hover:bg-[#192321] border border-[#24312C] text-white font-bold text-xs transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{pTrans.secondaryCta}</span>
                        </a>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* RELEASE NOTES & VERSION HISTORY */}
      <section className="px-4 sm:px-6 max-w-7xl mx-auto pb-24">
        <div className="bg-[#0B100F] border border-[#1f2824] rounded-3xl p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
                <FileCode2 className="w-5 h-5 text-emerald-400" />
                <span>{t.previousVersionsTitle}</span>
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['ALL', 'STABLE', 'BETA', 'ALPHA'] as const).map((ch) => (
                <button
                  key={ch}
                  onClick={() => setChannelFilter(ch)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    channelFilter === ch
                      ? 'bg-[#10B981] text-slate-950'
                      : 'bg-[#080B0B] border border-[#1f2824] text-slate-300 hover:border-emerald-500/40'
                  }`}
                >
                  {ch === 'ALL'
                    ? t.filterAllChannels
                    : ch === 'STABLE'
                    ? t.stableChannel
                    : ch === 'BETA'
                    ? t.betaChannel
                    : t.alphaChannel}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="py-10 text-center text-sm text-slate-400">Loading release catalog...</div>
          ) : filteredHistory.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              {t.noReleasePublished}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredHistory.map((rel) => (
                <div
                  key={rel.id}
                  className="bg-[#080B0B] border border-[#1f2824] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-white">
                        {rel.product_name} {rel.platform.toUpperCase()} v{rel.version}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                        {rel.release_channel}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-slate-300">
                        {rel.architecture} • {rel.package_type}
                      </span>
                      <span className="text-xs text-slate-400">
                        {formatDate(rel.published_at)} • {formatBytes(rel.file_size)}
                      </span>
                    </div>

                    {rel.release_notes && (
                      <p className="text-xs text-slate-300 whitespace-pre-line">{rel.release_notes}</p>
                    )}

                    {rel.checksum_sha256 && (
                      <p className="text-[10px] font-mono text-slate-500 break-all">
                        SHA-256: {rel.checksum_sha256}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    <a
                      href={`/api/downloads/file/${rel.id}?source=DIRECT_LINK`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111716] hover:bg-[#10B981] hover:text-slate-950 border border-[#24312C] text-white text-xs font-bold transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
