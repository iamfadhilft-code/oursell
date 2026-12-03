'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Archive,
  Trash2,
  Globe2,
  Monitor,
  Apple,
  Smartphone,
  BarChart3,
  Settings,
  FileText,
  Layers,
  RefreshCw,
  ShieldCheck,
  Loader2,
  Send,
  EyeOff,
} from 'lucide-react';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import type {
  DownloadEvent,
  PackageType,
  PlatformStatus,
  ReleaseChannel,
  SoftwareArchitecture,
  SoftwarePlatform,
  SoftwarePlatformName,
  SoftwareRelease,
} from '@/types/downloads';

type SubTab =
  | 'overview'
  | 'releases'
  | 'upload'
  | 'platforms'
  | 'release-notes'
  | 'analytics'
  | 'settings';

interface R2Status {
  configured: boolean;
  bucket: string;
  hasPublicUrl: boolean;
  publicUrl: string | null;
}

const ARCH_BY_PLATFORM: Record<SoftwarePlatformName, SoftwareArchitecture[]> = {
  windows: ['x64', 'arm64'],
  macos: ['universal', 'arm64', 'x64'],
  android: ['arm64-v8a', 'armeabi-v7a', 'universal'],
  ios: ['arm64'],
  pwa: ['web'],
};

const PKG_BY_PLATFORM: Record<SoftwarePlatformName, PackageType[]> = {
  windows: ['EXE', 'MSI'],
  macos: ['DMG', 'PKG'],
  android: ['APK', 'AAB'],
  ios: ['APP_STORE', 'TESTFLIGHT'],
  pwa: ['PWA'],
};

async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function DevCoreSoftwareSection() {
  const { theme, setActionNotice } = useDevCoreStore();
  const isDark = theme === 'dark';

  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [platforms, setPlatforms] = useState<SoftwarePlatform[]>([]);
  const [releases, setReleases] = useState<SoftwareRelease[]>([]);
  const [events, setEvents] = useState<DownloadEvent[]>([]);
  const [r2Status, setR2Status] = useState<R2Status>({
    configured: false,
    bucket: 'oursell-downloads',
    hasPublicUrl: false,
    publicUrl: null,
  });

  // Upload Software Form State
  const [upPlatform, setUpPlatform] = useState<SoftwarePlatformName>('windows');
  const [upArch, setUpArch] = useState<SoftwareArchitecture>('x64');
  const [upPkg, setUpPkg] = useState<PackageType>('EXE');
  const [upChannel, setUpChannel] = useState<ReleaseChannel>('STABLE');
  const [upVersion, setUpVersion] = useState('1.0.0');
  const [upMinOs, setUpMinOs] = useState('Windows 10 (64-bit)');
  const [upNotes, setUpNotes] = useState('');
  const [upStoreUrl, setUpStoreUrl] = useState('');
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upChecksum, setUpChecksum] = useState('');
  const [hashing, setHashing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Release comparison state
  const [compareA, setCompareA] = useState<string>('');
  const [compareB, setCompareB] = useState<string>('');

  // Release Notes Editor State
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [editingNotesText, setEditingNotesText] = useState('');

  const cardCls = isDark
    ? 'bg-[#111717] border-[#232D2B] text-slate-100'
    : 'bg-white border-slate-200/80 text-slate-900';
  const subCardCls = isDark
    ? 'bg-[#0B0F12] border-[#1D2625]'
    : 'bg-slate-50 border-slate-200/80';
  const inputCls = isDark
    ? 'bg-[#0B0F12] border-[#232D2B] text-white placeholder:text-slate-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const loadSoftwareData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/devcore/software');
      const data = await res.json();
      if (data.success) {
        setPlatforms(data.platforms || []);
        setReleases(data.releases || []);
        setEvents(data.events || []);
        if (data.r2Status) setR2Status(data.r2Status);
      } else {
        setActionNotice({ message: data.error || 'Failed to load software data', type: 'error' });
      }
    } catch (err: any) {
      setActionNotice({ message: err?.message || 'Network error loading software data', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSoftwareData();
  }, []);

  const handlePlatformSelectChange = (p: SoftwarePlatformName) => {
    setUpPlatform(p);
    setUpArch(ARCH_BY_PLATFORM[p][0]);
    setUpPkg(PKG_BY_PLATFORM[p][0]);
    setUpFile(null);
    setUpChecksum('');
    if (p === 'windows') setUpMinOs('Windows 10 (64-bit)');
    if (p === 'macos') setUpMinOs('macOS 12 Monterey');
    if (p === 'android') setUpMinOs('Android 8.0 (API 26)');
    if (p === 'ios') setUpMinOs('iOS 15.0');
    if (p === 'pwa') setUpMinOs('Modern Browser');
  };

  const handleFilePicked = async (file: File | null) => {
    setUpFile(file);
    setUpChecksum('');
    if (!file) return;
    setHashing(true);
    try {
      const hash = await computeFileSha256(file);
      setUpChecksum(hash);
    } catch {
      setActionNotice({ message: 'Failed to compute SHA-256 checksum in browser.', type: 'error' });
    } finally {
      setHashing(false);
    }
  };

  const handleUploadAndSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    setUploadProgress(0);

    try {
      const isStoreOrPwa = ['APP_STORE', 'TESTFLIGHT', 'PWA'].includes(upPkg);
      let storageKey: string | null = null;
      let publicUrl: string | null = upStoreUrl.trim() || null;
      let fileName: string | null = null;
      let fileSize = 0;

      if (!isStoreOrPwa) {
        if (!upFile) {
          setActionNotice({ message: 'Please select an installer file to upload.', type: 'error' });
          setUploading(false);
          return;
        }
        if (!upChecksum || upChecksum.length !== 64) {
          setActionNotice({ message: 'Valid SHA-256 checksum is required.', type: 'error' });
          setUploading(false);
          return;
        }

        // 1. Request secure R2 presigned upload URL
        const urlRes = await fetch('/api/devcore/software/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform: upPlatform,
            packageType: upPkg,
            channel: upChannel,
            version: upVersion.trim(),
            fileName: upFile.name,
            fileSize: upFile.size,
            mimeType: upFile.type,
            checksumSha256: upChecksum,
          }),
        });
        const urlData = await urlRes.json();
        if (!urlData.success) {
          setActionNotice({ message: urlData.error || 'Failed to authorize R2 upload.', type: 'error' });
          setUploading(false);
          return;
        }

        // 2. Upload directly to Cloudflare R2 via XHR for progress tracking
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('PUT', urlData.uploadUrl, true);
          xhr.setRequestHeader('Content-Type', urlData.contentType || 'application/octet-stream');
          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable) {
              setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
            }
          };
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) resolve();
            else reject(new Error(`R2 upload failed with HTTP ${xhr.status}`));
          };
          xhr.onerror = () => reject(new Error('Network error uploading to Cloudflare R2 (check R2 CORS).'));
          xhr.send(upFile);
        });

        storageKey = urlData.storageKey;
        publicUrl = urlData.publicUrl;
        fileName = upFile.name;
        fileSize = upFile.size;
      }

      // 3. Save release metadata in Supabase as DRAFT (never auto-published)
      const createRes = await fetch('/api/devcore/software', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_RELEASE',
          platform: upPlatform,
          architecture: upArch,
          version: upVersion.trim(),
          releaseChannel: upChannel,
          packageType: upPkg,
          fileName,
          fileSize,
          storageKey,
          publicDownloadUrl: publicUrl,
          checksumSha256: upChecksum || null,
          minimumOsVersion: upMinOs.trim(),
          releaseNotes: upNotes,
        }),
      });
      const createData = await createRes.json();
      if (!createData.success) {
        setActionNotice({ message: createData.error || 'Failed to save release draft.', type: 'error' });
        setUploading(false);
        return;
      }

      setActionNotice({
        message: `Draft release v${upVersion} saved! Review and click Publish in Releases.`,
        type: 'success',
      });
      setUpNotes('');
      setUpFile(null);
      setUpChecksum('');
      setUploadProgress(0);
      await loadSoftwareData();
      setSubTab('releases');
    } catch (err: any) {
      setActionNotice({ message: err?.message || 'Upload failed', type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleReleaseAction = async (id: string, action: 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE') => {
    const res = await fetch('/api/devcore/software', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    const data = await res.json();
    if (data.success) {
      setActionNotice({ message: `Release ${action.toLowerCase()}ed successfully.`, type: 'success' });
      await loadSoftwareData();
    } else {
      setActionNotice({ message: data.error || `Failed to ${action.toLowerCase()} release`, type: 'error' });
    }
  };

  const handleDeleteRelease = async (id: string) => {
    const res = await fetch(`/api/devcore/software?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.success) {
      setActionNotice({ message: 'Unused draft release deleted.', type: 'success' });
      await loadSoftwareData();
    } else {
      setActionNotice({ message: data.error || 'Could not delete release', type: 'error' });
    }
  };

  const handleSaveNotes = async (id: string) => {
    const res = await fetch('/api/devcore/software', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'UPDATE', releaseNotes: editingNotesText }),
    });
    const data = await res.json();
    if (data.success) {
      setActionNotice({ message: 'Release notes updated.', type: 'success' });
      setEditingNotesId(null);
      await loadSoftwareData();
    } else {
      setActionNotice({ message: data.error || 'Failed to update release notes', type: 'error' });
    }
  };

  const handlePlatformSave = async (
    platformName: SoftwarePlatformName,
    platformStatus: PlatformStatus,
    minimumSupportedVersion: string,
    storeUrl: string,
    testflightUrl: string
  ) => {
    const res = await fetch('/api/devcore/software', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'UPDATE_PLATFORM',
        platformName,
        platformStatus,
        minimumSupportedVersion,
        storeUrl,
        testflightUrl,
      }),
    });
    const data = await res.json();
    if (data.success) {
      setActionNotice({ message: `${platformName.toUpperCase()} platform updated.`, type: 'success' });
      await loadSoftwareData();
    } else {
      setActionNotice({ message: data.error || 'Failed to update platform', type: 'error' });
    }
  };

  // Computed Analytics
  const stats = useMemo(() => {
    const published = releases.filter((r) => r.release_status === 'PUBLISHED');
    const drafts = releases.filter((r) => r.release_status === 'DRAFT');
    const byPlatform: Record<string, number> = { windows: 0, macos: 0, android: 0, ios: 0, pwa: 0 };
    const byVersion: Record<string, number> = {};
    const byDay: Record<string, number> = {};
    let requestedCount = 0;
    let completedCount = 0;

    events.forEach((ev) => {
      byPlatform[ev.platform] = (byPlatform[ev.platform] || 0) + 1;
      if (ev.version) {
        const key = `${ev.platform.toUpperCase()} v${ev.version}`;
        byVersion[key] = (byVersion[key] || 0) + 1;
      }
      const day = ev.created_at.slice(0, 10);
      byDay[day] = (byDay[day] || 0) + 1;
      if (ev.event_status === 'COMPLETED') completedCount++;
      else requestedCount++;
    });

    const latestPublished = published[0] || null;
    return {
      totalReleases: releases.length,
      publishedCount: published.length,
      draftCount: drafts.length,
      totalEvents: events.length,
      requestedCount,
      completedCount,
      byPlatform,
      byVersion: Object.entries(byVersion).sort((a, b) => b[1] - a[1]).slice(0, 8),
      dailyTrend: Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0])).slice(-14),
      latestPublished,
    };
  }, [releases, events]);

  const compareReleaseA = releases.find((r) => r.id === compareA);
  const compareReleaseB = releases.find((r) => r.id === compareB);

  const tabs: Array<{ id: SubTab; label: string; icon: React.ElementType }> = [
    { id: 'overview', label: 'Overview', icon: Layers },
    { id: 'releases', label: 'Releases', icon: Download },
    { id: 'upload', label: 'Upload Software', icon: Upload },
    { id: 'platforms', label: 'Platform Management', icon: Monitor },
    { id: 'release-notes', label: 'Release Notes', icon: FileText },
    { id: 'analytics', label: 'Download Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Sub-navigation */}
      <div className={`rounded-3xl border p-5 sm:p-6 ${cardCls}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2.5">
              <Download className="w-6 h-6 text-emerald-500" />
              <span>Software Management</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Manage OURSELL installers in Cloudflare R2, release metadata in Supabase, and multi-platform distribution.
            </p>
          </div>
          <button
            onClick={loadSoftwareData}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${subCardCls}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : isDark
                    ? 'bg-[#0B0F12] text-slate-300 hover:bg-[#192221]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. OVERVIEW */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`rounded-2xl border p-5 ${cardCls}`}>
              <p className="text-xs text-slate-400">Total Releases</p>
              <p className="text-3xl font-black mt-1">{stats.totalReleases}</p>
            </div>
            <div className={`rounded-2xl border p-5 ${cardCls}`}>
              <p className="text-xs text-slate-400">Published Releases</p>
              <p className="text-3xl font-black text-emerald-500 mt-1">{stats.publishedCount}</p>
            </div>
            <div className={`rounded-2xl border p-5 ${cardCls}`}>
              <p className="text-xs text-slate-400">Draft Releases</p>
              <p className="text-3xl font-black text-amber-400 mt-1">{stats.draftCount}</p>
            </div>
            <div className={`rounded-2xl border p-5 ${cardCls}`}>
              <p className="text-xs text-slate-400">Total Download Events</p>
              <p className="text-3xl font-black mt-1">{stats.totalEvents}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className={`rounded-3xl border p-6 ${cardCls}`}>
              <h2 className="text-sm font-black uppercase tracking-wider mb-4">Platform Availability</h2>
              <div className="space-y-3">
                {platforms.map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-2xl border p-3.5 flex items-center justify-between ${subCardCls}`}
                  >
                    <div className="flex items-center gap-3">
                      {p.platform_name === 'windows' && <Monitor className="w-4 h-4 text-emerald-500" />}
                      {p.platform_name === 'macos' && <Apple className="w-4 h-4 text-emerald-500" />}
                      {(p.platform_name === 'android' || p.platform_name === 'ios') && (
                        <Smartphone className="w-4 h-4 text-emerald-500" />
                      )}
                      {p.platform_name === 'pwa' && <Globe2 className="w-4 h-4 text-emerald-500" />}
                      <div>
                        <p className="text-xs font-bold">{p.display_name}</p>
                        <p className="text-[11px] text-slate-400">{p.minimum_supported_version || '—'}</p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                        p.platform_status === 'ACTIVE'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {p.platform_status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`rounded-3xl border p-6 ${cardCls}`}>
              <h2 className="text-sm font-black uppercase tracking-wider mb-4">Downloads by Platform</h2>
              <div className="space-y-3">
                {Object.entries(stats.byPlatform).map(([plat, count]) => {
                  const pct = stats.totalEvents > 0 ? Math.round((count / stats.totalEvents) * 100) : 0;
                  return (
                    <div key={plat} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="uppercase">{plat}</span>
                        <span>
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800/40 overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              {stats.latestPublished && (
                <div className={`mt-6 rounded-2xl border p-4 ${subCardCls}`}>
                  <p className="text-[10px] uppercase text-slate-400 font-bold">Latest Published Release</p>
                  <p className="text-sm font-black mt-1">
                    {stats.latestPublished.product_name} {stats.latestPublished.platform.toUpperCase()} v
                    {stats.latestPublished.version} ({stats.latestPublished.release_channel})
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. RELEASES */}
      {subTab === 'releases' && (
        <div className="space-y-6">
          <div className={`rounded-3xl border p-6 ${cardCls}`}>
            <h2 className="text-base font-black mb-4">All Software Releases</h2>
            {releases.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                No releases yet. Go to Upload Software to create your first release.
              </p>
            ) : (
              <div className="space-y-3">
                {releases.map((rel) => (
                  <div
                    key={rel.id}
                    className={`rounded-2xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${subCardCls}`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black">
                          {rel.platform.toUpperCase()} v{rel.version}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-300">
                          {rel.release_channel}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            rel.release_status === 'PUBLISHED'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : rel.release_status === 'DRAFT'
                              ? 'bg-amber-500/20 text-amber-400'
                              : 'bg-slate-500/20 text-slate-400'
                          }`}
                        >
                          {rel.release_status}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {rel.architecture} • {rel.package_type} • {formatBytes(rel.file_size)}
                        </span>
                      </div>
                      {rel.checksum_sha256 && (
                        <p className="text-[10px] font-mono text-slate-500 break-all">
                          SHA-256: {rel.checksum_sha256}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {rel.release_status !== 'PUBLISHED' && (
                        <button
                          onClick={() => handleReleaseAction(rel.id, 'PUBLISH')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" /> Publish
                        </button>
                      )}
                      {rel.release_status === 'PUBLISHED' && (
                        <button
                          onClick={() => handleReleaseAction(rel.id, 'UNPUBLISH')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 text-xs font-bold cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5" /> Unpublish
                        </button>
                      )}
                      {rel.release_status !== 'ARCHIVED' && (
                        <button
                          onClick={() => handleReleaseAction(rel.id, 'ARCHIVE')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-500/15 text-slate-300 text-xs font-bold cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" /> Archive
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteRelease(rel.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-400 text-xs font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Compare Versions */}
          {releases.length >= 2 && (
            <div className={`rounded-3xl border p-6 ${cardCls}`}>
              <h3 className="text-sm font-black uppercase tracking-wider mb-4">Compare Versions</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <select
                  value={compareA}
                  onChange={(e) => setCompareA(e.target.value)}
                  className={`rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                >
                  <option value="">Select Release A...</option>
                  {releases.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.platform.toUpperCase()} v{r.version} ({r.release_channel} - {r.package_type})
                    </option>
                  ))}
                </select>
                <select
                  value={compareB}
                  onChange={(e) => setCompareB(e.target.value)}
                  className={`rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                >
                  <option value="">Select Release B...</option>
                  {releases.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.platform.toUpperCase()} v{r.version} ({r.release_channel} - {r.package_type})
                    </option>
                  ))}
                </select>
              </div>
              {compareReleaseA && compareReleaseB && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  {[compareReleaseA, compareReleaseB].map((rel) => (
                    <div key={rel.id} className={`rounded-2xl border p-4 space-y-1.5 ${subCardCls}`}>
                      <p className="font-black text-sm">
                        {rel.platform.toUpperCase()} v{rel.version}
                      </p>
                      <p>Channel: {rel.release_channel}</p>
                      <p>Status: {rel.release_status}</p>
                      <p>Size: {formatBytes(rel.file_size)}</p>
                      <p>Min OS: {rel.minimum_os_version || '—'}</p>
                      <p className="text-slate-400 whitespace-pre-line pt-1">{rel.release_notes || 'No notes'}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. UPLOAD SOFTWARE */}
      {subTab === 'upload' && (
        <form onSubmit={handleUploadAndSaveDraft} className={`rounded-3xl border p-6 space-y-5 ${cardCls}`}>
          <div>
            <h2 className="text-base font-black">Upload Software &amp; Create Release Draft</h2>
            <p className="text-xs text-slate-400 mt-1">
              Files upload directly to Cloudflare R2 via presigned URLs. Releases always save as Draft first for validation before publishing.
            </p>
          </div>

          {!r2Status.configured && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Cloudflare R2 credentials not configured yet</p>
                <p className="mt-0.5">
                  Binary uploads (.exe, .msi, .dmg, .pkg, .apk) require R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in environment variables.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5">Platform</label>
              <select
                value={upPlatform}
                onChange={(e) => handlePlatformSelectChange(e.target.value as SoftwarePlatformName)}
                className={`w-full rounded-xl border px-3 py-2.5 text-xs font-semibold ${inputCls}`}
              >
                <option value="windows">Windows</option>
                <option value="macos">macOS</option>
                <option value="android">Android</option>
                <option value="ios">iOS (Store / TestFlight)</option>
                <option value="pwa">PWA</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5">Architecture</label>
              <select
                value={upArch}
                onChange={(e) => setUpArch(e.target.value as SoftwareArchitecture)}
                className={`w-full rounded-xl border px-3 py-2.5 text-xs font-semibold ${inputCls}`}
              >
                {ARCH_BY_PLATFORM[upPlatform].map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5">Package Type</label>
              <select
                value={upPkg}
                onChange={(e) => setUpPkg(e.target.value as PackageType)}
                className={`w-full rounded-xl border px-3 py-2.5 text-xs font-semibold ${inputCls}`}
              >
                {PKG_BY_PLATFORM[upPlatform].map((pkg) => (
                  <option key={pkg} value={pkg}>
                    {pkg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5">Release Channel</label>
              <select
                value={upChannel}
                onChange={(e) => setUpChannel(e.target.value as ReleaseChannel)}
                className={`w-full rounded-xl border px-3 py-2.5 text-xs font-semibold ${inputCls}`}
              >
                <option value="STABLE">STABLE</option>
                <option value="BETA">BETA</option>
                <option value="ALPHA">ALPHA</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5">Semantic Version</label>
              <input
                type="text"
                required
                value={upVersion}
                onChange={(e) => setUpVersion(e.target.value)}
                placeholder="1.0.0"
                className={`w-full rounded-xl border px-3 py-2.5 text-xs ${inputCls}`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5">Minimum OS Version</label>
              <input
                type="text"
                value={upMinOs}
                onChange={(e) => setUpMinOs(e.target.value)}
                placeholder="Windows 10 (64-bit)"
                className={`w-full rounded-xl border px-3 py-2.5 text-xs ${inputCls}`}
              />
            </div>
          </div>

          {['APP_STORE', 'TESTFLIGHT', 'PWA'].includes(upPkg) ? (
            <div>
              <label className="block text-xs font-bold mb-1.5">HTTPS Store / Web URL</label>
              <input
                type="url"
                value={upStoreUrl}
                onChange={(e) => setUpStoreUrl(e.target.value)}
                placeholder="https://apps.apple.com/..."
                className={`w-full rounded-xl border px-3 py-2.5 text-xs ${inputCls}`}
              />
            </div>
          ) : (
            <div className={`rounded-2xl border p-4 space-y-3 ${subCardCls}`}>
              <label className="block text-xs font-bold">Installer File ({upPkg})</label>
              <input
                type="file"
                onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-500 file:text-slate-950 hover:file:bg-emerald-400 cursor-pointer"
              />
              {hashing && (
                <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Computing SHA-256 checksum...
                </p>
              )}
              {upChecksum && (
                <div className="text-[11px] font-mono text-emerald-400 break-all flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>SHA-256: {upChecksum}</span>
                </div>
              )}
              {uploading && uploadProgress > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-bold">
                    <span>Uploading to Cloudflare R2...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-emerald-500 transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold mb-1.5">Release Notes</label>
            <textarea
              rows={4}
              value={upNotes}
              onChange={(e) => setUpNotes(e.target.value)}
              placeholder="What's new in this release..."
              className={`w-full rounded-xl border px-3 py-2.5 text-xs ${inputCls}`}
            />
          </div>

          <button
            type="submit"
            disabled={uploading || hashing}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition cursor-pointer disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{uploading ? 'Uploading & Saving Draft...' : 'Save as Draft'}</span>
          </button>
        </form>
      )}

      {/* 4. PLATFORM MANAGEMENT */}
      {subTab === 'platforms' && (
        <div className="space-y-4">
          {platforms.map((p) => (
            <PlatformEditorRow key={p.id} platform={p} cardCls={cardCls} inputCls={inputCls} onSave={handlePlatformSave} />
          ))}
        </div>
      )}

      {/* 5. RELEASE NOTES */}
      {subTab === 'release-notes' && (
        <div className={`rounded-3xl border p-6 space-y-4 ${cardCls}`}>
          <h2 className="text-base font-black">Release Notes Manager</h2>
          {releases.map((rel) => (
            <div key={rel.id} className={`rounded-2xl border p-4 space-y-2 ${subCardCls}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-black">
                  {rel.platform.toUpperCase()} v{rel.version} ({rel.release_channel} • {rel.release_status})
                </span>
                {editingNotesId === rel.id ? (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSaveNotes(rel.id)}
                      className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => setEditingNotesId(null)}
                      className="px-3 py-1 rounded-lg bg-slate-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      setEditingNotesId(rel.id);
                      setEditingNotesText(rel.release_notes || '');
                    }}
                    className="px-3 py-1 rounded-lg border border-emerald-500/40 text-emerald-400 text-xs font-bold cursor-pointer"
                  >
                    Edit Notes
                  </button>
                )}
              </div>
              {editingNotesId === rel.id ? (
                <textarea
                  rows={4}
                  value={editingNotesText}
                  onChange={(e) => setEditingNotesText(e.target.value)}
                  className={`w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
                />
              ) : (
                <p className="text-xs text-slate-400 whitespace-pre-line">{rel.release_notes || 'No release notes.'}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 6. DOWNLOAD ANALYTICS */}
      {subTab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className={`rounded-3xl border p-6 ${cardCls}`}>
            <h2 className="text-sm font-black uppercase tracking-wider mb-4">
              Requests vs Confirmed Completions
            </h2>
            <div className="grid grid-cols-2 gap-4 mb-6">
              <div className={`rounded-2xl border p-4 ${subCardCls}`}>
                <p className="text-xs text-slate-400">Download Requests</p>
                <p className="text-2xl font-black mt-1">{stats.requestedCount}</p>
              </div>
              <div className={`rounded-2xl border p-4 ${subCardCls}`}>
                <p className="text-xs text-slate-400">Confirmed Installs/Completions</p>
                <p className="text-2xl font-black text-emerald-400 mt-1">{stats.completedCount}</p>
              </div>
            </div>

            <h3 className="text-xs font-bold uppercase text-slate-400 mb-3">Most Popular Releases</h3>
            <div className="space-y-2">
              {stats.byVersion.length === 0 ? (
                <p className="text-xs text-slate-400">No download events recorded yet.</p>
              ) : (
                stats.byVersion.map(([label, cnt]) => (
                  <div key={label} className={`rounded-xl border px-3 py-2 flex justify-between text-xs ${subCardCls}`}>
                    <span className="font-bold">{label}</span>
                    <span className="font-mono text-emerald-400">{cnt}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className={`rounded-3xl border p-6 ${cardCls}`}>
            <h2 className="text-sm font-black uppercase tracking-wider mb-4">Daily Download Trend (Last 14 Days)</h2>
            {stats.dailyTrend.length === 0 ? (
              <p className="text-xs text-slate-400">No trend data yet.</p>
            ) : (
              <div className="space-y-2.5">
                {stats.dailyTrend.map(([day, count]) => (
                  <div key={day} className="flex items-center gap-3 text-xs">
                    <span className="w-24 font-mono text-slate-400 shrink-0">{day}</span>
                    <div className="flex-1 h-3 rounded-full bg-slate-800/40 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(6, (count / Math.max(...stats.dailyTrend.map((d) => d[1]))) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="w-8 text-right font-bold">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. SETTINGS */}
      {subTab === 'settings' && (
        <div className={`rounded-3xl border p-6 space-y-4 ${cardCls}`}>
          <h2 className="text-base font-black">Distribution &amp; Storage Settings</h2>
          <div className={`rounded-2xl border p-4 space-y-2 text-xs ${subCardCls}`}>
            <div className="flex items-center justify-between">
              <span className="font-bold">Cloudflare R2 Status</span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-bold ${
                  r2Status.configured ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                }`}
              >
                {r2Status.configured ? 'Configured' : 'Missing Credentials'}
              </span>
            </div>
            <p>Bucket: <code className="font-mono">{r2Status.bucket}</code></p>
            <p>CDN Public URL: <code className="font-mono">{r2Status.publicUrl || 'Using signed R2 URLs'}</code></p>
            <p>Auto-Updater Endpoint: <code className="font-mono">/api/downloads/updates</code></p>
          </div>
        </div>
      )}
    </div>
  );
}

function PlatformEditorRow({
  platform,
  cardCls,
  inputCls,
  onSave,
}: {
  platform: SoftwarePlatform;
  cardCls: string;
  inputCls: string;
  onSave: (
    platformName: SoftwarePlatformName,
    platformStatus: PlatformStatus,
    minimumSupportedVersion: string,
    storeUrl: string,
    testflightUrl: string
  ) => Promise<void>;
}) {
  const [status, setStatus] = useState<PlatformStatus>(platform.platform_status);
  const [minVer, setMinVer] = useState(platform.minimum_supported_version || '');
  const [storeUrl, setStoreUrl] = useState(platform.store_url || '');
  const [tfUrl, setTfUrl] = useState(platform.testflight_url || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await onSave(platform.platform_name, status, minVer, storeUrl, tfUrl);
    setSaving(false);
  };

  return (
    <div className={`rounded-2xl border p-5 space-y-3 ${cardCls}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black">{platform.display_name}</h3>
        <button
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save'}</span>
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as PlatformStatus)}
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          >
            <option value="ACTIVE">ACTIVE</option>
            <option value="COMING_SOON">COMING_SOON</option>
            <option value="BETA_ONLY">BETA_ONLY</option>
            <option value="MAINTENANCE">MAINTENANCE</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Min Supported OS</label>
          <input
            type="text"
            value={minVer}
            onChange={(e) => setMinVer(e.target.value)}
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Store URL (Play / App Store)</label>
          <input
            type="url"
            value={storeUrl}
            onChange={(e) => setStoreUrl(e.target.value)}
            placeholder="https://..."
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">TestFlight URL (iOS Beta)</label>
          <input
            type="url"
            value={tfUrl}
            onChange={(e) => setTfUrl(e.target.value)}
            placeholder="https://testflight.apple.com/..."
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>
      </div>
    </div>
  );
}
