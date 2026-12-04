'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { OllieConversation, OllieMessage } from '@/types/connect';
import type { OllieCandidateProfile, OllieVerifiedUser } from '@/lib/ollie/ollieSession';
import {
  X,
  Send,
  Plus,
  History,
  Trash2,
  Loader2,
  AlertTriangle,
  RotateCcw,
  LogOut,
  RefreshCw,
  UserCheck,
} from 'lucide-react';

const SUGGESTED_QUESTIONS = [
  'How much did we sell today?',
  'Which products have low stock?',
  'Show recent orders and revenue.',
  'What are my account details?',
];

type IdentityPhase = 'checking' | 'unidentified' | 'pending_confirm' | 'verified';

interface LocalPromptBubble {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
}

function getInitials(name?: string | null, fallback?: string | null): string {
  const src = (name || fallback || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

function firstNameOf(fullName?: string | null, fallback?: string | null): string {
  const raw = (fullName || fallback || 'there').trim();
  return raw.split(/\s+/)[0] || raw;
}

export function OllieFloatingAssistant() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [phase, setPhase] = useState<IdentityPhase>('checking');
  const [verifiedUser, setVerifiedUser] = useState<OllieVerifiedUser | null>(null);
  const [pendingCandidate, setPendingCandidate] = useState<OllieCandidateProfile | null>(null);

  const [showProfileCard, setShowProfileCard] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<OllieConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<OllieMessage[]>([]);
  const [onboardingBubbles, setOnboardingBubbles] = useState<LocalPromptBubble[]>([]);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const isPosRegister = pathname?.startsWith('/pos/register');

  const checkSession = useCallback(async () => {
    setPhase('checking');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ollie/session', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.authenticated && data?.user) {
        setVerifiedUser(data.user);
        setPendingCandidate(null);
        setPhase('verified');
        return;
      }
      setVerifiedUser(null);
      setPendingCandidate(null);
      setPhase('unidentified');
      if (data?.expired && data?.error) {
        setOnboardingBubbles([
          { id: `exp-${Date.now()}`, role: 'assistant', content: data.error, isError: true },
        ]);
      } else {
        setOnboardingBubbles([]);
      }
    } catch {
      setPhase('unidentified');
      setErrorMsg('Unable to reach server. Please check your connection.');
    }
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch('/api/ollie/conversations', { cache: 'no-store' });
      if (res.status === 401) {
        setVerifiedUser(null);
        setPhase('unidentified');
        return;
      }
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setConversations(data.conversations || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadMessages = async (convId: string) => {
    try {
      const res = await fetch(`/api/ollie/chat?conversationId=${encodeURIComponent(convId)}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        setVerifiedUser(null);
        setPhase('unidentified');
        return;
      }
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setMessages(data.messages || []);
      }
    } catch {
      setErrorMsg('Could not load conversation messages.');
    }
  };

  useEffect(() => {
    if (isOpen) {
      checkSession();
    } else {
      setShowProfileCard(false);
    }
  }, [isOpen, checkSession]);

  useEffect(() => {
    if (isOpen && phase === 'verified') {
      loadConversations();
    }
  }, [isOpen, phase, loadConversations]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, onboardingBubbles.length, pendingCandidate, loading, phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showProfileCard) setShowProfileCard(false);
        else if (isOpen) setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, showProfileCard]);

  const handleIdentifySubmit = async (identifierText: string) => {
    const clean = identifierText.trim();
    if (!clean || loading) return;

    setInput('');
    setErrorMsg(null);
    setLoading(true);
    setOnboardingBubbles((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: clean },
    ]);

    try {
      const res = await fetch('/api/ollie/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: clean }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success || !data?.candidate) {
        setOnboardingBubbles((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content:
              data?.error ||
              'No registered account found for that ID. Please check your Shop Number / User ID and try again.',
            isError: true,
          },
        ]);
        return;
      }

      setPendingCandidate(data.candidate as OllieCandidateProfile);
      setPhase('pending_confirm');
    } catch {
      setOnboardingBubbles((prev) => [
        ...prev,
        {
          id: `net-${Date.now()}`,
          role: 'assistant',
          content: 'Network error contacting Supabase. Please try again.',
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmYes = async () => {
    if (!pendingCandidate || loading) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/ollie/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: pendingCandidate.staffId,
          businessId: pendingCandidate.businessId,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success || !data?.user) {
        setErrorMsg(data?.error || 'Could not confirm your identity. Please try again.');
        setPendingCandidate(null);
        setPhase('unidentified');
        return;
      }

      const user = data.user as OllieVerifiedUser;
      setVerifiedUser(user);
      setPendingCandidate(null);
      setOnboardingBubbles([]);
      setMessages([]);
      setConversations([]);
      setActiveConvId(null);
      setPhase('verified');
    } catch {
      setErrorMsg('Network error confirming your identity. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmNo = () => {
    setPendingCandidate(null);
    setErrorMsg(null);
    setPhase('unidentified');
    setOnboardingBubbles((prev) => [
      ...prev,
      {
        id: `no-${Date.now()}`,
        role: 'assistant',
        content:
          'No problem! Please enter your registered Shop Number / User ID again so I can find the right account.',
      },
    ]);
  };

  const handleLogoutOrSwitch = async () => {
    setShowProfileCard(false);
    setShowHistory(false);
    setLoading(true);
    try {
      await fetch('/api/ollie/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setVerifiedUser(null);
      setPendingCandidate(null);
      setConversations([]);
      setActiveConvId(null);
      setMessages([]);
      setErrorMsg(null);
      setOnboardingBubbles([
        {
          id: `out-${Date.now()}`,
          role: 'assistant',
          content:
            'You have been logged out. Please enter a registered Shop Number / User ID to continue.',
        },
      ]);
      setPhase('unidentified');
      setLoading(false);
    }
  };

  const handleNewChat = () => {
    if (phase !== 'verified') return;
    setActiveConvId(null);
    setMessages([]);
    setErrorMsg(null);
    setShowHistory(false);
  };

  const handleSelectConversation = async (convId: string) => {
    setActiveConvId(convId);
    setShowHistory(false);
    setErrorMsg(null);
    await loadMessages(convId);
  };

  const handleDeleteConversation = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await fetch(`/api/ollie/conversations?id=${encodeURIComponent(convId)}`, { method: 'DELETE' });
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
  };

  const sendChatMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || loading) return;

    if (phase === 'unidentified') {
      await handleIdentifySubmit(text);
      return;
    }

    if (phase !== 'verified') return;

    setInput('');
    setErrorMsg(null);
    setLoading(true);

    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        conversation_id: activeConvId || '',
        business_id: verifiedUser?.businessId || '',
        role: 'user',
        content: text,
        attachments: [],
        metadata: {},
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const res = await fetch('/api/ollie/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: activeConvId,
          message: text,
        }),
      });
      const data = await res.json().catch(() => null);

      if (res.status === 401) {
        setVerifiedUser(null);
        setMessages([]);
        setConversations([]);
        setActiveConvId(null);
        setPhase('unidentified');
        setOnboardingBubbles([
          {
            id: `exp-${Date.now()}`,
            role: 'assistant',
            content:
              data?.error ||
              'Your session has expired. Please enter your registered Shop Number / User ID again.',
            isError: true,
          },
        ]);
        return;
      }

      if (data?.conversationId && !activeConvId) {
        setActiveConvId(data.conversationId);
        loadConversations();
      }

      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Ollie AI could not process your request.');
        return;
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        data.userMessage,
        data.assistantMessage,
      ]);
    } catch {
      setErrorMsg('Network error contacting Ollie AI. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const renderOllieAvatar = (sizeClass = 'w-8 h-8') => (
    <div
      className={`${sizeClass} rounded-full overflow-hidden border border-emerald-500/40 shadow-sm shrink-0 bg-slate-900`}
    >
      <img src="/ollie-logo.jpg" alt="Ollie AI" className="w-full h-full object-cover" />
    </div>
  );

  const renderUserAvatar = (
    avatarUrl?: string | null,
    name?: string | null,
    fallbackId?: string | null,
    sizeClass = 'w-8 h-8'
  ) => {
    if (avatarUrl) {
      return (
        <div
          className={`${sizeClass} rounded-full overflow-hidden border-2 border-amber-400 shadow-sm shrink-0 bg-amber-100`}
        >
          <img
            src={avatarUrl}
            alt={name || 'User'}
            className="w-full h-full object-cover"
          />
        </div>
      );
    }
    return (
      <div
        className={`${sizeClass} rounded-full border-2 border-amber-400 bg-amber-400 text-slate-900 font-extrabold text-xs flex items-center justify-center shadow-sm shrink-0`}
      >
        {getInitials(name, fallbackId)}
      </div>
    );
  };

  return (
    <div className="no-print">
      {/* Floating OLLIE Launcher Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          aria-label="Open Ollie AI Assistant"
          className={`fixed right-5 z-40 group flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full bg-gradient-to-tr from-slate-950 via-emerald-950 to-teal-800 text-white shadow-xl shadow-emerald-950/30 hover:scale-105 active:scale-95 transition-all duration-200 border border-emerald-400/25 ${
            isPosRegister ? 'bottom-20 sm:bottom-20' : 'bottom-5'
          }`}
        >
          {renderOllieAvatar('w-9 h-9')}
          <span className="text-xs font-extrabold tracking-wide pr-0.5 hidden sm:inline">
            Ollie AI
          </span>
        </button>
      )}

      {/* Ollie AI Chat Card */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Ollie AI Assistant"
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[410px] h-[min(640px,calc(100vh-4.5rem))] bg-[#FDFBF7] rounded-3xl border border-stone-200/90 shadow-2xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          {/* Header */}
          <div className="relative px-4 py-3 bg-white/95 backdrop-blur-sm border-b border-stone-200/70 flex items-center justify-between shrink-0 z-20">
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-100/80 border border-amber-200/80">
              {renderOllieAvatar('w-7 h-7')}
              <span className="text-xs font-black tracking-wider text-slate-900 uppercase">
                OLLIE
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {phase === 'verified' && verifiedUser && (
                <>
                  <button
                    onClick={() => {
                      setShowProfileCard((v) => !v);
                      setShowHistory(false);
                    }}
                    title="Account & Session"
                    aria-label="Account & Session"
                    className="rounded-full transition hover:ring-2 hover:ring-emerald-400/60"
                  >
                    {renderUserAvatar(
                      verifiedUser.avatarUrl,
                      verifiedUser.fullName,
                      verifiedUser.registeredId,
                      'w-8 h-8'
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setShowHistory((v) => !v);
                      setShowProfileCard(false);
                    }}
                    className={`p-2 rounded-full transition ${
                      showHistory
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'hover:bg-stone-100 text-stone-600'
                    }`}
                    title="Conversation History"
                    aria-label="Conversation History"
                  >
                    <History className="w-4 h-4" />
                  </button>
                  <button
                    onClick={handleNewChat}
                    className="p-2 rounded-full hover:bg-stone-100 text-stone-600 transition"
                    title="New Chat"
                    aria-label="New Chat"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </>
              )}

              {phase !== 'verified' && (
                <button
                  onClick={checkSession}
                  className="p-2 rounded-full hover:bg-stone-100 text-stone-600 transition"
                  title="Reset Identification"
                  aria-label="Reset Identification"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}

              <button
                onClick={() => setIsOpen(false)}
                className="p-2 rounded-full hover:bg-stone-100 text-stone-600 transition"
                title="Close Ollie AI"
                aria-label="Close Ollie AI"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Popover Card (Reference Screenshot 5) */}
            {showProfileCard && verifiedUser && (
              <div className="absolute top-16 right-4 w-72 bg-white rounded-3xl shadow-2xl border border-stone-200 p-5 text-center z-30 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex justify-center mb-3">
                  {renderUserAvatar(
                    verifiedUser.avatarUrl,
                    verifiedUser.fullName,
                    verifiedUser.registeredId,
                    'w-14 h-14'
                  )}
                </div>
                <p className="text-sm font-black text-slate-900 uppercase tracking-wide">
                  {verifiedUser.fullName || 'Registered User'}
                </p>
                <p className="text-[11px] font-semibold text-stone-500 mt-1">
                  #{verifiedUser.registeredId}
                  {verifiedUser.organizationName ? ` · ${verifiedUser.organizationName}` : ''}
                  {verifiedUser.outletName ? ` · ${verifiedUser.outletName}` : ''}
                </p>
                <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider mt-1">
                  {verifiedUser.role}
                </p>

                <div className="mt-4 space-y-2">
                  <button
                    onClick={handleLogoutOrSwitch}
                    className="w-full py-2 px-4 rounded-full border border-orange-400 text-orange-700 hover:bg-orange-50 text-xs font-bold flex items-center justify-center gap-2 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Switch Account
                  </button>
                  <button
                    onClick={handleLogoutOrSwitch}
                    className="w-full py-2 px-4 rounded-full border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold flex items-center justify-center gap-2 transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Log out
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Body */}
          {showHistory && phase === 'verified' ? (
            <div className="flex-1 overflow-y-auto p-4 bg-[#FDFBF7] space-y-2">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                  Your Conversations
                </span>
                <button
                  onClick={handleNewChat}
                  className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> New Chat
                </button>
              </div>
              {conversations.length === 0 ? (
                <p className="text-xs text-stone-400 text-center py-8">
                  No previous Ollie AI chats yet.
                </p>
              ) : (
                conversations.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => handleSelectConversation(c.id)}
                    className={`p-3 rounded-2xl border cursor-pointer flex items-center justify-between gap-2 transition ${
                      c.id === activeConvId
                        ? 'bg-emerald-50 border-emerald-300'
                        : 'bg-white border-stone-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{c.title}</p>
                      <p className="text-[10px] text-stone-400">
                        {new Date(c.updated_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      onClick={(e) => handleDeleteConversation(c.id, e)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50"
                      title="Delete conversation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : (
            <>
              {/* Messages Area with subtle warm pattern */}
              <div
                className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[#FDFBF7]"
                style={{
                  backgroundImage:
                    'radial-gradient(rgba(16, 185, 129, 0.045) 1px, transparent 1px), radial-gradient(rgba(217, 119, 6, 0.04) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                  backgroundPosition: '0 0, 12px 12px',
                }}
              >
                {phase === 'checking' && (
                  <div className="flex items-center justify-center py-12 text-xs text-stone-500 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    <span>Checking your session...</span>
                  </div>
                )}

                {/* Step 1 & Step 2: Identification & Confirmation */}
                {(phase === 'unidentified' || phase === 'pending_confirm') && (
                  <>
                    <div className="flex items-start gap-2.5">
                      {renderOllieAvatar('w-8 h-8')}
                      <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white border border-stone-200/80 px-3.5 py-2.5 text-xs text-slate-800 leading-relaxed shadow-xs">
                        <p className="font-semibold">Hi! 👋 Welcome!</p>
                        <p>How can I help you today?</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      {renderOllieAvatar('w-8 h-8')}
                      <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white border border-stone-200/80 px-3.5 py-2.5 text-xs text-slate-800 leading-relaxed shadow-xs">
                        Please enter your registered Shop Number / User ID to continue.
                      </div>
                    </div>

                    {onboardingBubbles.map((b) => (
                      <div
                        key={b.id}
                        className={`flex items-start gap-2.5 ${
                          b.role === 'user' ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {b.role === 'assistant' && renderOllieAvatar('w-8 h-8')}
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                            b.role === 'user'
                              ? 'bg-slate-900 text-white rounded-br-sm'
                              : b.isError
                              ? 'bg-amber-50 border border-amber-200 text-amber-900 rounded-tl-sm'
                              : 'bg-white border border-stone-200/80 text-slate-800 rounded-tl-sm shadow-xs'
                          }`}
                        >
                          {b.content}
                        </div>
                      </div>
                    ))}

                    {phase === 'pending_confirm' && pendingCandidate && (
                      <div className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
                        <div className="flex items-start gap-2.5">
                          {renderOllieAvatar('w-8 h-8')}
                          <div className="flex-1 space-y-2.5">
                            <p className="text-xs font-semibold text-slate-800 pt-1">
                              Is this you?
                            </p>

                            {/* Profile Confirmation Card (Reference Screenshot 4) */}
                            <div className="p-3 rounded-2xl bg-[#FBECC4]/85 border border-amber-300/70 flex items-center gap-3 shadow-xs">
                              {renderUserAvatar(
                                pendingCandidate.avatarUrl,
                                pendingCandidate.fullName,
                                pendingCandidate.registeredId,
                                'w-11 h-11'
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-black text-orange-800 uppercase tracking-wide truncate">
                                  {pendingCandidate.fullName || 'Name unavailable'}
                                </p>
                                <p className="text-[11px] font-semibold text-stone-700 truncate mt-0.5">
                                  #{pendingCandidate.registeredId}
                                  {pendingCandidate.organizationName
                                    ? ` · ${pendingCandidate.organizationName}`
                                    : ''}
                                  {pendingCandidate.outletName
                                    ? ` · ${pendingCandidate.outletName}`
                                    : ''}
                                </p>
                                {pendingCandidate.missingProfile && (
                                  <p className="text-[10px] text-amber-800 mt-0.5">
                                    Some profile details are not set in the database.
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Yes / No Buttons */}
                            <div className="flex items-center gap-2">
                              <button
                                onClick={handleConfirmYes}
                                disabled={loading}
                                className="px-4 py-2 rounded-full bg-white border border-orange-400 text-orange-800 hover:bg-orange-50 text-xs font-bold transition disabled:opacity-50 flex items-center gap-1.5"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                Yes, that&apos;s me
                              </button>
                              <button
                                onClick={handleConfirmNo}
                                disabled={loading}
                                className="px-4 py-2 rounded-full bg-white border border-orange-300 text-orange-700 hover:bg-orange-50 text-xs font-bold transition disabled:opacity-50"
                              >
                                No
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Step 3: Verified Personalized Chat */}
                {phase === 'verified' && verifiedUser && (
                  <>
                    {messages.length === 0 && (
                      <div className="space-y-3.5">
                        <div className="flex items-start gap-2.5">
                          {renderOllieAvatar('w-8 h-8')}
                          <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white border border-stone-200/80 px-3.5 py-2.5 text-xs text-slate-800 leading-relaxed shadow-xs">
                            <p className="font-bold text-slate-900">
                              Welcome back, {firstNameOf(verifiedUser.fullName, verifiedUser.registeredId)}! 👋
                            </p>
                            <p className="mt-1 text-stone-600">
                              I&apos;ve successfully identified your account for{' '}
                              <span className="font-semibold text-slate-800">
                                {verifiedUser.organizationName || 'your shop'}
                              </span>
                              . How can I help you today?
                            </p>
                          </div>
                        </div>

                        <div className="pl-10 space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                            Suggested Questions
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {SUGGESTED_QUESTIONS.map((q) => (
                              <button
                                key={q}
                                onClick={() => sendChatMessage(q)}
                                className="px-3 py-1.5 rounded-full bg-white border border-stone-200 hover:border-emerald-400 hover:bg-emerald-50/50 text-[11px] font-semibold text-slate-700 text-left transition"
                              >
                                {q}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {messages.map((m) => {
                      const isUser = m.role === 'user';
                      return (
                        <div
                          key={m.id}
                          className={`flex items-start gap-2.5 ${
                            isUser ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {!isUser && renderOllieAvatar('w-8 h-8')}
                          <div
                            className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                              isUser
                                ? 'bg-slate-900 text-white rounded-br-sm'
                                : 'bg-white border border-stone-200/80 text-slate-800 rounded-tl-sm shadow-xs'
                            }`}
                          >
                            {m.content}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}

                {loading && (
                  <div className="flex items-start gap-2.5">
                    {renderOllieAvatar('w-8 h-8')}
                    <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-white border border-stone-200 text-xs text-stone-500 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                      <span>
                        {phase === 'verified' ? 'Checking verified shop data...' : 'Looking up your ID...'}
                      </span>
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Ollie AI Notice</p>
                      <p className="mt-0.5">{errorMsg}</p>
                    </div>
                  </div>
                )}

                <div ref={endRef} />
              </div>

              {/* Input Bar (Reference Screenshot 3 & 4) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendChatMessage();
                }}
                className="p-3 bg-white border-t border-stone-200/80 shrink-0"
              >
                <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FDF6F3] border border-stone-200 focus-within:border-emerald-500 transition">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={phase === 'checking' || phase === 'pending_confirm'}
                    placeholder={
                      phase === 'unidentified'
                        ? 'Enter Shop Number / User ID (e.g. A2007)...'
                        : phase === 'pending_confirm'
                        ? 'Please confirm Yes or No above...'
                        : 'Type a message...'
                    }
                    className="flex-1 py-1.5 bg-transparent text-xs text-slate-900 placeholder:text-stone-400 focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={
                      loading ||
                      !input.trim() ||
                      phase === 'checking' ||
                      phase === 'pending_confirm'
                    }
                    aria-label="Send message to Ollie AI"
                    className="w-8 h-8 rounded-full bg-gradient-to-tr from-emerald-700 to-teal-600 hover:from-emerald-600 hover:to-teal-500 text-white flex items-center justify-center transition disabled:opacity-40 shrink-0 shadow-xs"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
