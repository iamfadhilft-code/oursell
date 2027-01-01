'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useDevCoreStore } from '@/store/useDevCoreStore';
import {
  Code2,
  Send,
  RefreshCw,
  Database,
  Cloud,
  GitBranch,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  FolderOpen,
  FileCode2,
  Copy,
  Check,
  Loader2,
  Wrench,
  Zap,
  Globe,
  Trash2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneCall,
  Square,
} from 'lucide-react';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  ts: string;
}

interface EnvStatus {
  supabaseUrl: boolean;
  supabaseAnonKey: boolean;
  supabaseServiceRoleKey: boolean;
  geminiApiKey: boolean;
  geminiModel?: string;
  openrouterApiKey?: boolean;
  openrouterModel?: string;
  openaiApiKey: boolean;
  githubToken: boolean;
  githubRepo: string;
  githubBranch: string;
  vercelEnv: string;
  vercelRegion: string;
  commitSha: string;
}

interface HealthInfo {
  dbOk: boolean;
  dbLatencyMs: number;
  dbError: string | null;
  businessCount: number | null;
  bucketCount: number | null;
  checkedAt: string;
}

interface RepoEntry {
  name: string;
  path: string;
  type: 'file' | 'dir';
  size?: number;
}

const CHAT_KEY = 'oursell_devcore_appdev_chat_v1';

const QUICK_PROMPTS = [
  {
    label: 'Fix Supabase Error',
    icon: Database,
    prompt: 'Diagnose this Supabase error and give me the exact SECURITY DEFINER RPC or SQL migration fix matching OURSELL architecture: ',
  },
  {
    label: 'Speed & Lag Audit',
    icon: Zap,
    prompt: 'Audit loading lag on OURSELL (Next.js 16 + Vercel + Supabase ap-south-1 + Dexie + SW v5) and list the highest-impact optimizations I should apply next.',
  },
  {
    label: 'Cloudflare vs Vercel',
    icon: Globe,
    prompt: 'Explain honestly when Cloudflare helps OURSELL on Vercel (with and without a custom domain), including R2, Turnstile, WAF, and latency in Kerala.',
  },
  {
    label: 'New OURSELL Feature',
    icon: Sparkles,
    prompt: 'Design and write code for a new OURSELL feature matching our warm cream & emerald theme (#25A56A, #FAF3E6, #E9E0D3, #24212C) with offline support and Supabase RPC persistence: ',
  },
];

export function DevCoreAppDeveloperSection() {
  const { theme } = useDevCoreStore();
  const isDark = theme === 'dark';

  const [env, setEnv] = useState<EnvStatus | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [messages, setMessages] = useState<ChatMsg[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(CHAT_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [prompt, setPrompt] = useState('');
  const [contextCode, setContextCode] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [aiEngine, setAiEngine] = useState<'server' | 'puter'>('server');

  // Two-way Voice Conversation state (Malayalam ml-IN default + EN / AR)
  const [voiceLang, setVoiceLang] = useState<'ml-IN' | 'en-IN' | 'ar-SA'>('ml-IN');
  const [isListening, setIsListening] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsTokenRef = useRef(0);
  const liveModeRef = useRef(false);
  const autoSpeakRef = useRef(true);
  const sendingRef = useRef(false);
  const manualStopRef = useRef(false);
  const aiEngineRef = useRef<'server' | 'puter'>('server');
  const voiceLangRef = useRef<'ml-IN' | 'en-IN' | 'ar-SA'>('ml-IN');
  const messagesRef = useRef<ChatMsg[]>([]);
  const contextCodeRef = useRef('');
  liveModeRef.current = liveMode;
  autoSpeakRef.current = autoSpeak;
  sendingRef.current = sending;
  aiEngineRef.current = aiEngine;
  voiceLangRef.current = voiceLang;
  messagesRef.current = messages;
  contextCodeRef.current = contextCode;

  // Live GitHub Repo Browser & Editor
  const [repoPath, setRepoPath] = useState('src');
  const [repoEntries, setRepoEntries] = useState<RepoEntry[]>([]);
  const [loadingRepo, setLoadingRepo] = useState(false);
  const [openFilePath, setOpenFilePath] = useState<string | null>(null);
  const [openFileContent, setOpenFileContent] = useState('');
  const [commitMsg, setCommitMsg] = useState('');
  const [committing, setCommitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-40)));
    } catch {}
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/devcore/app-developer?action=status', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setEnv(data.env);
        setHealth(data.health);
      } else if (data?.error) {
        setStatusBanner({ text: data.error, tone: 'err' });
      }
    } catch (err: any) {
      setStatusBanner({ text: err?.message || 'Failed to load diagnostics.', tone: 'err' });
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const loadRepoDir = async (dirPath: string) => {
    setLoadingRepo(true);
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/devcore/app-developer?action=list_files&path=${encodeURIComponent(dirPath)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setStatusBanner({ text: data?.error || 'Could not list repo files.', tone: 'err' });
        return;
      }
      setRepoPath(dirPath);
      setRepoEntries(data.entries || []);
    } catch (err: any) {
      setStatusBanner({ text: err?.message || 'Network error listing repo files.', tone: 'err' });
    } finally {
      setLoadingRepo(false);
    }
  };

  const openRepoFile = async (path: string) => {
    setLoadingRepo(true);
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/devcore/app-developer?action=read_file&path=${encodeURIComponent(path)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setStatusBanner({ text: data?.error || 'Could not read file.', tone: 'err' });
        return;
      }
      setOpenFilePath(data.path);
      setOpenFileContent(data.content || '');
      setContextCode(`FILE: ${data.path}\n${(data.content || '').slice(0, 10000)}`);
      setCommitMsg(`Update ${data.path} via DevCore App Developer`);
    } catch (err: any) {
      setStatusBanner({ text: err?.message || 'Network error reading file.', tone: 'err' });
    } finally {
      setLoadingRepo(false);
    }
  };

  const handleCommitFile = async () => {
    if (!openFilePath || !openFileContent.trim()) return;
    setCommitting(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/devcore/app-developer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'commit_file',
          path: openFilePath,
          content: openFileContent,
          message: commitMsg || `Update ${openFilePath}`,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setStatusBanner({ text: data?.error || 'Commit failed.', tone: 'err' });
        return;
      }
      setStatusBanner({ text: data.message || 'Committed to GitHub & Vercel deploy triggered!', tone: 'ok' });
    } catch (err: any) {
      setStatusBanner({ text: err?.message || 'Network error committing file.', tone: 'err' });
    } finally {
      setCommitting(false);
    }
  };

  // Preload browser voices & cleanup speech recognition/audio on unmount
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {}
    }
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      if (audioRef.current) {
        try {
          audioRef.current.pause();
        } catch {}
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        try {
          URL.revokeObjectURL(audioUrlRef.current);
        } catch {}
        audioUrlRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
    };
  }, []);

  // Strip markdown/code blocks so spoken replies sound natural
  const toSpokenText = (raw: string, lang: 'ml-IN' | 'en-IN' | 'ar-SA'): string => {
    const codeNote =
      lang === 'ml-IN'
        ? ' കോഡ് താഴെ നൽകിയിട്ടുണ്ട്. '
        : lang === 'ar-SA'
        ? ' الكود موجود بالأسفل. '
        : ' The code is shown below. ';
    return raw
      .replace(/```[\s\S]*?```/g, codeNote)
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/[#*_>~-]+/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);
  };

  const stopSpeaking = () => {
    ttsTokenRef.current += 1;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      try {
        URL.revokeObjectURL(audioUrlRef.current);
      } catch {}
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setIsSpeaking(false);
    setSpeakingMsgId(null);
  };

  const playCloudTts = async (cleanText: string, lang: 'ml-IN' | 'en-IN' | 'ar-SA', msgId?: string, onEnd?: () => void) => {
    const myToken = ++ttsTokenRef.current;
    try {
      setVoiceError(null);
      setIsSpeaking(true);
      setSpeakingMsgId(msgId || null);
      const res = await fetch('/api/devcore/app-developer/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText, lang }),
      });
      if (myToken !== ttsTokenRef.current) return;
      if (!res.ok) {
        stopSpeaking();
        setVoiceError('Could not play voice reply right now.');
        liveModeRef.current = false;
        setLiveMode(false);
        return;
      }
      const blob = await res.blob();
      if (myToken !== ttsTokenRef.current) return;
      const blobUrl = URL.createObjectURL(blob);
      audioUrlRef.current = blobUrl;
      const audio = new Audio(blobUrl);
      audioRef.current = audio;
      audio.onended = () => {
        if (myToken !== ttsTokenRef.current) return;
        stopSpeaking();
        onEnd?.();
      };
      audio.onerror = () => {
        if (myToken !== ttsTokenRef.current) return;
        stopSpeaking();
        setVoiceError('Audio playback failed. Click "Speak" on the reply to retry.');
        liveModeRef.current = false;
        setLiveMode(false);
      };
      await audio.play();
    } catch {
      if (myToken !== ttsTokenRef.current) return;
      stopSpeaking();
      setVoiceError('Voice playback was blocked by browser autoplay. Click "Speak" to play.');
      liveModeRef.current = false;
      setLiveMode(false);
    }
  };

  const speakReply = (text: string, onEnd?: () => void, msgId?: string) => {
    const lang = voiceLangRef.current;
    const clean = toSpokenText(text, lang);
    if (!clean) {
      onEnd?.();
      return;
    }
    stopSpeaking();
    setVoiceError(null);

    // 1. Use local OS browser voice ONLY when a real matching language voice is installed
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const voices = window.speechSynthesis.getVoices() || [];
      const langPrefix = lang.split('-')[0].toLowerCase();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));

      if (matchedVoice) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = lang;
        utter.voice = matchedVoice;
        utter.rate = 1.0;
        utter.pitch = 1.0;
        utter.onstart = () => {
          setIsSpeaking(true);
          setSpeakingMsgId(msgId || null);
        };
        utter.onend = () => {
          setIsSpeaking(false);
          setSpeakingMsgId(null);
          onEnd?.();
        };
        utter.onerror = () => {
          setIsSpeaking(false);
          setSpeakingMsgId(null);
          playCloudTts(clean, lang, msgId, onEnd);
        };
        window.speechSynthesis.speak(utter);
        return;
      }
    }

    // 2. Seamless server-side Malayalam/Arabic/English cloud TTS (works on every Windows/Mac/iOS/Android browser!)
    playCloudTts(clean, lang, msgId, onEnd);
  };

  const stopListening = () => {
    manualStopRef.current = true;
    try {
      recognitionRef.current?.stop();
    } catch {}
    setIsListening(false);
    setInterimTranscript('');
  };

  const startListening = () => {
    if (typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setVoiceError('Speech recognition is not supported in this browser. Please use Chrome or Edge.');
      liveModeRef.current = false;
      setLiveMode(false);
      return;
    }
    manualStopRef.current = false;
    setVoiceError(null);
    stopSpeaking();

    try {
      recognitionRef.current?.abort();
    } catch {}

    const activeLang = voiceLangRef.current;
    const recognition = new SR();
    recognition.lang = activeLang;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    let finalText = '';

    recognition.onstart = () => {
      setIsListening(true);
      setInterimTranscript('');
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const chunk = res[0]?.transcript || '';
        if (res.isFinal) {
          finalText += (finalText ? ' ' : '') + chunk.trim();
        } else {
          interim += chunk;
        }
      }
      setInterimTranscript((finalText + ' ' + interim).trim());
    };

    recognition.onerror = (ev: any) => {
      setIsListening(false);
      if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
        setVoiceError('Microphone permission denied. Please allow mic access in browser settings.');
        liveModeRef.current = false;
        setLiveMode(false);
      } else if (ev?.error !== 'no-speech' && ev?.error !== 'aborted') {
        setVoiceError(`Voice recognition error: ${ev.error}`);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      const captured = finalText.trim();
      setInterimTranscript('');
      if (manualStopRef.current) {
        manualStopRef.current = false;
        return;
      }
      if (captured) {
        sendPromptText(captured, true);
      } else if (liveModeRef.current && !sendingRef.current) {
        // Keep hands-free live loop listening cleanly after silence
        setTimeout(() => {
          if (liveModeRef.current && !sendingRef.current && !manualStopRef.current) {
            startListening();
          }
        }, 400);
      }
    };

    try {
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const toggleLiveVoiceMode = () => {
    if (liveModeRef.current) {
      liveModeRef.current = false;
      setLiveMode(false);
      stopListening();
      stopSpeaking();
    } else {
      liveModeRef.current = true;
      autoSpeakRef.current = true;
      setLiveMode(true);
      setAutoSpeak(true);
      startListening();
    }
  };

  const loadPuterScript = (): Promise<any> => {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined') return reject(new Error('Browser only'));
      const w = window as any;
      if (w.puter?.ai?.chat) return resolve(w.puter);

      const existing = document.getElementById('oursell-puter-sdk') as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener('load', () => resolve((window as any).puter), { once: true });
        existing.addEventListener('error', () => reject(new Error('Failed to load Puter.js SDK.')), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.id = 'oursell-puter-sdk';
      script.src = 'https://js.puter.com/v2/';
      script.async = true;
      script.onload = () => {
        if ((window as any).puter?.ai?.chat) resolve((window as any).puter);
        else reject(new Error('Puter AI SDK unavailable.'));
      };
      script.onerror = () => reject(new Error('Could not load https://js.puter.com/v2/.'));
      document.body.appendChild(script);
    });
  };

  const sendPromptText = async (rawPrompt: string, fromVoice = false) => {
    const clean = rawPrompt.trim();
    if (!clean || sendingRef.current) return;

    const currentEngine = aiEngineRef.current;
    const currentLang = voiceLangRef.current;
    const currentHistory = messagesRef.current;
    const currentContext = contextCodeRef.current;

    const userMsg: ChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      ts: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setPrompt('');
    sendingRef.current = true;
    setSending(true);
    try {
      const apiPrompt = fromVoice
        ? `${clean}\n\n[Voice mode: respond concisely in ${currentLang === 'ml-IN' ? 'Malayalam' : currentLang === 'ar-SA' ? 'Arabic' : 'English'} first (1-2 spoken sentences), then include any code/SQL clearly below.]`
        : clean;

      let replyText = '';
      let providerLabel = '';

      if (currentEngine === 'puter') {
        const puter = await loadPuterScript();
        const contextNote = currentContext ? `\n\nATTACHED_CONTEXT:\n${currentContext.slice(0, 8000)}` : '';
        const historyTranscript = currentHistory
          .slice(-6)
          .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content}`)
          .join('\n\n');
        const fullPrompt = [
          'You are the OURSELL App Developer AI inside DevCore. Stack: Next.js 16, React 19, TypeScript, Tailwind warm cream/emerald (#25A56A, #FAF3E6, #E9E0D3, #24212C), Vercel, Supabase Postgres (ap-south-1, custom staff_sessions cookie + SECURITY DEFINER RPCs, storage_access_grants), Dexie IndexedDB v7 offline sync, Service Worker v5.',
          historyTranscript ? `Recent context:\n${historyTranscript}` : '',
          `User request:\n${apiPrompt}${contextNote}`,
        ]
          .filter(Boolean)
          .join('\n\n');

        const puterRes = await puter.ai.chat(fullPrompt, { model: 'gemini-helium' });
        if (typeof puterRes === 'string') {
          replyText = puterRes;
        } else if (puterRes?.error) {
          throw new Error(puterRes.error?.message || String(puterRes.error));
        } else if (typeof puterRes?.message?.content === 'string') {
          replyText = puterRes.message.content;
        } else if (Array.isArray(puterRes?.message?.content)) {
          replyText = puterRes.message.content
            .map((part: any) => (typeof part === 'string' ? part : part?.text || ''))
            .join('\n');
        } else if (typeof puterRes?.text === 'string') {
          replyText = puterRes.text;
        } else {
          replyText = JSON.stringify(puterRes);
        }
        providerLabel = 'puter (gemini-helium)';
      } else {
        const res = await fetch('/api/devcore/app-developer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'chat',
            prompt: apiPrompt,
            context: currentContext || undefined,
            history: currentHistory.slice(-10).map((m) => ({ role: m.role, content: m.content })),
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          const errText = `Error: ${data?.error || `Request failed (${res.status}). If using gemini-4-hydrogen on a large prompt, try a shorter request or switch to Puter.js (gemini-helium).`}`;
          setMessages((prev) => [
            ...prev,
            { id: `e-${Date.now()}`, role: 'assistant', content: errText, ts: new Date().toISOString() },
          ]);
          return;
        }
        replyText = data.reply || '';
        providerLabel = data.provider || 'server';
      }

      const assistantMsgId = `a-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          content: replyText,
          provider: providerLabel,
          ts: new Date().toISOString(),
        },
      ]);

      if (autoSpeakRef.current || fromVoice) {
        speakReply(
          replyText,
          () => {
            if (liveModeRef.current) {
              startListening();
            }
          },
          assistantMsgId
        );
      } else if (liveModeRef.current) {
        startListening();
      }
    } catch (err: any) {
      const msg =
        err?.message ||
        err?.error?.message ||
        (typeof err === 'string' ? err : 'Network error reaching AI engine.');
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `Error: ${msg}`,
          ts: new Date().toISOString(),
        },
      ]);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await sendPromptText(prompt, false);
  };

  const cardCls = isDark
    ? 'bg-[#0E1729] border border-slate-800 text-slate-100'
    : 'bg-white border border-[#E9E0D3] text-[#24212C]';
  const mutedCls = isDark ? 'text-slate-400' : 'text-[#77716C]';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className={`${cardCls} rounded-[18px] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-[14px] bg-[#E9F8F0] border border-[#25A56A]/25 text-[#25A56A] flex items-center justify-center shrink-0">
            <Code2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight">App Developer</h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#F3EEFF] text-[#6941E8] border border-[#6941E8]/20">
                OURSELL Self-Dev Console
              </span>
            </div>
            <p className={`text-xs mt-0.5 ${mutedCls} max-w-2xl`}>
              Develop, debug, and evolve OURSELL directly from DevCore — aware of your Supabase RPCs, RLS, Storage grants, Dexie offline engine, Vercel deployments, and Cloudflare options.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          disabled={loadingStatus}
          className="px-4 py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold inline-flex items-center gap-1.5 self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          <span>Refresh Diagnostics</span>
        </button>
      </div>

      {/* Live Health Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            icon: Database,
            title: 'Supabase DB',
            value: loadingStatus
              ? 'Checking...'
              : health?.dbOk
              ? `Healthy (${health.dbLatencyMs}ms)`
              : 'Needs Attention',
            sub: env?.supabaseServiceRoleKey ? 'Service Role active' : 'Anon + RPC mode',
            ok: Boolean(health?.dbOk),
          },
          {
            icon: Cloud,
            title: 'Vercel Runtime',
            value: env ? `${env.vercelEnv} (${env.vercelRegion})` : 'Checking...',
            sub: env ? `Commit: ${env.commitSha}` : '',
            ok: true,
          },
          {
            icon: Sparkles,
            title: 'AI Engine',
            value: env?.geminiApiKey
              ? `Gemini (${env.geminiModel || 'gemini-4-hydrogen'})`
              : env?.openrouterApiKey
              ? `OpenRouter (${env.openrouterModel || 'openrouter/free'})`
              : env?.openaiApiKey
              ? 'OpenAI Ready'
              : 'Puter.js Ready',
            sub:
              env?.geminiApiKey || env?.openrouterApiKey || env?.openaiApiKey
                ? 'Server API + Puter.js'
                : 'Add OPENROUTER_API_KEY / GEMINI_API_KEY',
            ok: true,
          },
          {
            icon: GitBranch,
            title: 'GitHub Auto-Deploy',
            value: env?.githubToken ? 'Connected' : 'Read/Draft Only',
            sub: env ? env.githubRepo : '',
            ok: Boolean(env?.githubToken),
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className={`${cardCls} rounded-[14px] p-4 flex items-center gap-3`}>
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  card.ok ? 'bg-[#E9F8F0] text-[#25A56A]' : 'bg-amber-50 text-amber-600'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className={`text-[10px] font-bold uppercase tracking-wider ${mutedCls}`}>{card.title}</p>
                <p className="text-xs font-extrabold truncate">{card.value}</p>
                <p className={`text-[10px] truncate ${mutedCls}`}>{card.sub}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: AI Developer & Error Fixer Chat */}
        <div className={`xl:col-span-7 ${cardCls} rounded-[18px] overflow-hidden flex flex-col min-h-[540px]`}>
          <div className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${isDark ? 'border-slate-800' : 'border-[#E9E0D3]'}`}>
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#25A56A]" />
              <span className="text-xs font-extrabold">OURSELL AI Engineer &amp; Voice Assistant</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {/* AI Engine Switcher: Server Gemini Interactions API vs Puter.js Browser AI */}
              <select
                value={aiEngine}
                onChange={(e) => setAiEngine(e.target.value as 'server' | 'puter')}
                aria-label="AI Engine"
                className={`px-2 py-1 rounded-lg border text-[11px] font-bold outline-none ${
                  isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-[#E9F8F0] border-[#25A56A]/35 text-[#156E44]'
                }`}
              >
                <option value="server">Server API (gemini-4-hydrogen)</option>
                <option value="puter">Puter.js (gemini-helium)</option>
              </select>

              {/* Language Switcher for Voice (Malayalam default) */}
              <select
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value as 'ml-IN' | 'en-IN' | 'ar-SA')}
                aria-label="Voice Language"
                className={`px-2 py-1 rounded-lg border text-[11px] font-bold outline-none ${
                  isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-[#FAF3E6] border-[#E9E0D3] text-[#24212C]'
                }`}
              >
                <option value="ml-IN">മലയാളം (ML)</option>
                <option value="en-IN">English (IN)</option>
                <option value="ar-SA">العربية (AR)</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) stopSpeaking();
                  setAutoSpeak((v) => !v);
                }}
                title={autoSpeak ? 'Auto-speak replies ON' : 'Auto-speak replies OFF'}
                className={`p-1.5 rounded-lg border text-[11px] transition ${
                  autoSpeak
                    ? 'bg-[#E9F8F0] border-[#25A56A]/40 text-[#156E44]'
                    : isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-400'
                    : 'bg-white border-[#E9E0D3] text-[#77716C]'
                }`}
              >
                {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={toggleLiveVoiceMode}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition ${
                  liveMode
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-[#24212C] hover:bg-[#332E3D] text-white'
                }`}
              >
                {liveMode ? <Square className="w-3 h-3" /> : <PhoneCall className="w-3 h-3 text-[#FFD84D]" />}
                <span>{liveMode ? 'Stop Voice' : 'Live Voice'}</span>
              </button>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className={`text-[11px] font-semibold inline-flex items-center gap-1 hover:text-red-500 px-1.5 ${mutedCls}`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {(isListening || isSpeaking || voiceError) && (
            <div
              className={`px-4 py-2 border-b text-[11px] font-semibold flex items-center justify-between gap-2 ${
                voiceError
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : isListening
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-[#E9F8F0] border-[#25A56A]/25 text-[#156E44]'
              }`}
            >
              <span className="truncate">
                {voiceError
                  ? voiceError
                  : isListening
                  ? `Listening (${voiceLang})... ${
                      interimTranscript ||
                      `Speak clearly in ${voiceLang === 'ml-IN' ? 'Malayalam' : voiceLang === 'ar-SA' ? 'Arabic' : 'English'}`
                    }`
                  : 'Speaking reply...'}
              </span>
              {isSpeaking && (
                <button type="button" onClick={stopSpeaking} className="underline shrink-0">
                  Stop
                </button>
              )}
              {voiceError && (
                <button type="button" onClick={() => setVoiceError(null)} className="underline shrink-0">
                  Dismiss
                </button>
              )}
            </div>
          )}

          {/* Quick Chips */}
          <div className={`px-4 py-2.5 border-b flex flex-wrap gap-1.5 ${isDark ? 'border-slate-800 bg-slate-900/40' : 'border-[#E9E0D3] bg-[#FAF3E6]/60'}`}>
            {QUICK_PROMPTS.map((qp) => {
              const Icon = qp.icon;
              return (
                <button
                  key={qp.label}
                  type="button"
                  onClick={() => setPrompt(qp.prompt)}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 transition ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 hover:border-[#25A56A] text-slate-200'
                      : 'bg-white border-[#E9E0D3] hover:border-[#25A56A] text-[#24212C]'
                  }`}
                >
                  <Icon className="w-3 h-3 text-[#25A56A]" />
                  <span>{qp.label}</span>
                </button>
              );
            })}
          </div>

          {/* Message History */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[420px]">
            {messages.length === 0 ? (
              <div className={`py-14 text-center text-xs space-y-2 ${mutedCls}`}>
                <Code2 className="w-10 h-10 mx-auto text-[#25A56A]/60" />
                <p className="font-bold">Paste any error log, SQL issue, or feature prompt for OURSELL.</p>
                <p className="max-w-md mx-auto">
                  Knows your exact Supabase RPCs, RLS policies, Storage grants, Dexie offline engine, Vercel setup, and Cloudflare trade-offs.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-[14px] px-4 py-3 text-xs whitespace-pre-wrap leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#25A56A] text-white'
                        : isDark
                        ? 'bg-slate-800/90 text-slate-100 border border-slate-700'
                        : 'bg-[#FAF3E6] text-[#24212C] border border-[#E9E0D3]'
                    }`}
                  >
                    {m.content}
                    {m.role === 'assistant' && (
                      <div className="mt-2 pt-2 border-t border-black/10 flex items-center justify-between gap-2 text-[10px] opacity-75">
                        <span>{m.provider ? `via ${m.provider}` : 'OURSELL DevCore'}</span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              isSpeaking && speakingMsgId === m.id
                                ? stopSpeaking()
                                : speakReply(m.content, undefined, m.id)
                            }
                            className="inline-flex items-center gap-1 font-bold hover:opacity-100"
                            title="Play spoken reply"
                          >
                            {isSpeaking && speakingMsgId === m.id ? (
                              <Square className="w-3 h-3" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                            <span>{isSpeaking && speakingMsgId === m.id ? 'Stop' : 'Speak'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(m.content).catch(() => {});
                              setCopiedId(m.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            className="inline-flex items-center gap-1 font-bold hover:opacity-100"
                          >
                            {copiedId === m.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          {/* Optional Error / Code Context */}
          <form onSubmit={handleSend} className={`p-3 border-t space-y-2 ${isDark ? 'border-slate-800' : 'border-[#E9E0D3]'}`}>
            {contextCode && (
              <div className="px-3 py-1.5 rounded-lg bg-[#E9F8F0] text-[#156E44] text-[10px] font-bold flex items-center justify-between">
                <span className="truncate">Attached context ({contextCode.length} chars)</span>
                <button type="button" onClick={() => setContextCode('')} className="hover:underline">
                  Remove
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => (isListening ? stopListening() : startListening())}
                title={`Speak in ${voiceLang === 'ml-IN' ? 'Malayalam' : voiceLang}`}
                aria-label="Voice input microphone"
                className={`w-[44px] h-[44px] rounded-xl border flex items-center justify-center shrink-0 transition ${
                  isListening
                    ? 'bg-rose-600 border-rose-600 text-white animate-pulse'
                    : isDark
                    ? 'bg-slate-900 border-slate-700 text-[#25A56A] hover:bg-slate-800'
                    : 'bg-[#E9F8F0] border-[#25A56A]/30 text-[#25A56A] hover:bg-[#D1F2E1]'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <textarea
                rows={2}
                value={interimTranscript || prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="മലയാളത്തിൽ സംസാരിക്കൂ (🎤) അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യൂ — error, SQL, feature prompt..."
                className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs outline-none focus:border-[#25A56A] resize-none ${
                  isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-[#FAF3E6]/65 border-[#E9E0D3] text-[#24212C]'
                }`}
              />
              <button
                type="submit"
                disabled={sending || !prompt.trim()}
                className="px-4 py-2.5 h-[44px] rounded-xl bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Run</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: GitHub Repo Editor & Setup Readiness */}
        <div className="xl:col-span-5 space-y-4">
          {/* Env Readiness */}
          <div className={`${cardCls} rounded-[18px] p-4 space-y-3 text-xs`}>
            <h3 className="font-extrabold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#25A56A]" />
              <span>Environment &amp; Integration Status</span>
            </h3>
            <div className="space-y-1.5">
              {[
                { label: 'NEXT_PUBLIC_SUPABASE_URL', ok: env?.supabaseUrl },
                { label: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', ok: env?.supabaseAnonKey },
                { label: 'SUPABASE_SERVICE_ROLE_KEY', ok: env?.supabaseServiceRoleKey },
                {
                  label: 'OPENROUTER_API_KEY / GEMINI_API_KEY / OPENAI_API_KEY',
                  ok: env?.openrouterApiKey || env?.geminiApiKey || env?.openaiApiKey,
                },
                { label: 'GITHUB_TOKEN (enables live commit → Vercel deploy)', ok: env?.githubToken },
              ].map((item) => (
                <div
                  key={item.label}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl ${
                    isDark ? 'bg-slate-900/60' : 'bg-[#FAF3E6]/70'
                  }`}
                >
                  <span className="font-mono text-[10.5px] truncate">{item.label}</span>
                  {item.ok ? (
                    <span className="text-[10px] font-bold text-[#25A56A] shrink-0">Connected</span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-600 shrink-0">Missing</span>
                  )}
                </div>
              ))}
            </div>
            <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Vercel has a read-only filesystem at runtime. Add <strong>OPENROUTER_API_KEY</strong> (or <strong>GEMINI_API_KEY</strong>) and a scoped <strong>GITHUB_TOKEN</strong> in Vercel Environment Variables to edit &amp; commit OURSELL files directly from this console and trigger auto-deploy.
              </span>
            </div>
          </div>

          {/* Live GitHub Repo Browser */}
          <div className={`${cardCls} rounded-[18px] p-4 space-y-3 text-xs`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-extrabold flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#25A56A]" />
                <span>GitHub Code Editor</span>
              </h3>
              <button
                type="button"
                onClick={() => loadRepoDir(repoPath)}
                disabled={loadingRepo || !env?.githubToken}
                className="px-2.5 py-1 rounded-lg bg-[#E9F8F0] text-[#156E44] font-bold disabled:opacity-40"
              >
                {loadingRepo ? 'Loading...' : 'Browse'}
              </button>
            </div>

            {statusBanner && (
              <div
                className={`p-2.5 rounded-xl text-[11px] font-semibold ${
                  statusBanner.tone === 'ok'
                    ? 'bg-[#E9F8F0] text-[#156E44] border border-[#25A56A]/30'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {statusBanner.text}
              </div>
            )}

            {repoEntries.length > 0 && (
              <div className="max-h-40 overflow-y-auto space-y-1 border rounded-xl p-2 border-[#E9E0D3]/60">
                {repoPath.includes('/') && (
                  <button
                    type="button"
                    onClick={() => loadRepoDir(repoPath.split('/').slice(0, -1).join('/') || 'src')}
                    className="w-full text-left px-2 py-1 rounded-lg hover:bg-[#FAF3E6] font-mono text-[11px]"
                  >
                    .. (up)
                  </button>
                )}
                {repoEntries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => (entry.type === 'dir' ? loadRepoDir(entry.path) : openRepoFile(entry.path))}
                    className={`w-full flex items-center gap-2 px-2 py-1 rounded-lg text-left text-[11px] font-mono ${
                      isDark ? 'hover:bg-slate-800' : 'hover:bg-[#FAF3E6]'
                    }`}
                  >
                    {entry.type === 'dir' ? (
                      <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : (
                      <FileCode2 className="w-3.5 h-3.5 text-[#25A56A] shrink-0" />
                    )}
                    <span className="truncate">{entry.name}</span>
                  </button>
                ))}
              </div>
            )}

            {openFilePath && (
              <div className="space-y-2">
                <p className="font-mono text-[10.5px] font-bold text-[#25A56A] truncate">{openFilePath}</p>
                <textarea
                  rows={8}
                  value={openFileContent}
                  onChange={(e) => setOpenFileContent(e.target.value)}
                  className={`w-full p-2.5 rounded-xl border font-mono text-[10.5px] ${
                    isDark ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-[#FAF3E6]/65 border-[#E9E0D3]'
                  }`}
                />
                <input
                  type="text"
                  value={commitMsg}
                  onChange={(e) => setCommitMsg(e.target.value)}
                  placeholder="Commit message"
                  className={`w-full px-3 py-1.5 rounded-lg border text-[11px] ${
                    isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-[#E9E0D3]'
                  }`}
                />
                <button
                  type="button"
                  onClick={handleCommitFile}
                  disabled={committing}
                  className="w-full py-2 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5"
                >
                  {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitBranch className="w-3.5 h-3.5" />}
                  <span>Commit &amp; Deploy to Vercel</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
