'use client';
import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import type { OllieConversation, OllieMessage } from '@/types/connect';
import {
  Sparkles,
  X,
  Send,
  Plus,
  History,
  Trash2,
  Loader2,
  AlertTriangle,
  Bot,
  MessageSquarePlus,
} from 'lucide-react';

const SUGGESTED_QUESTIONS = [
  'How much did we sell today?',
  'Which products have low stock?',
  "What were yesterday's sales?",
  'Which products sold the most this week?',
  'Show products that need restocking.',
];

export function OllieFloatingAssistant() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<OllieConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<OllieMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aiNotConfigured, setAiNotConfigured] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);

  const isPosRegister = pathname?.startsWith('/pos/register');

  const buildHeaders = async (includeJson = false): Promise<HeadersInit> => {
    const headers: Record<string, string> = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    const sb = getSupabaseBrowserClient();
    if (sb) {
      try {
        const { data } = await sb.auth.getSession();
        if (data?.session?.access_token) {
          headers.Authorization = `Bearer ${data.session.access_token}`;
        }
      } catch {
        // ignore
      }
    }
    return headers;
  };

  const fetchWithAuth = async (url: string, init?: RequestInit): Promise<Response> => {
    const includeJson = Boolean(init?.body);
    let res = await fetch(url, {
      cache: 'no-store',
      ...init,
      headers: {
        ...(await buildHeaders(includeJson)),
        ...(init?.headers || {}),
      },
    });
    if (res.status === 401) {
      const authState = useBrandAuthStore.getState();
      if (authState.isAuthenticated && authState.currentBrand && authState.currentAccount) {
        await authState.checkSession();
        res = await fetch(url, {
          cache: 'no-store',
          ...init,
          headers: {
            ...(await buildHeaders(includeJson)),
            ...(init?.headers || {}),
          },
        });
      }
    }
    return res;
  };

  const loadConversations = async () => {
    try {
      const res = await fetchWithAuth('/api/ollie/conversations');
      const data = await res.json().catch(() => null);
      if (data?.success) setConversations(data.conversations || []);
    } catch {
      // ignore
    }
  };

  const loadMessages = async (convId: string) => {
    try {
      const res = await fetchWithAuth(`/api/ollie/chat?conversationId=${convId}`);
      const data = await res.json().catch(() => null);
      if (data?.success) setMessages(data.messages || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadConversations();
    }
  }, [isOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const handleNewChat = () => {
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
    await fetchWithAuth(`/api/ollie/conversations?id=${convId}`, { method: 'DELETE' });
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || loading) return;

    setInput('');
    setErrorMsg(null);
    setAiNotConfigured(false);
    setLoading(true);

    // Optimistic user message
    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        conversation_id: activeConvId || '',
        business_id: '',
        role: 'user',
        content: text,
        attachments: [],
        metadata: {},
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const res = await fetchWithAuth('/api/ollie/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConvId,
          message: text,
        }),
      });
      const data = await res.json().catch(() => null);

      if (data?.conversationId && !activeConvId) {
        setActiveConvId(data.conversationId);
        loadConversations();
      }

      if (!res.ok || !data?.success) {
        if (data?.code === 'AI_NOT_CONFIGURED') {
          setAiNotConfigured(true);
        }
        setErrorMsg(data?.error || 'Ollie AI could not process your request.');
        return;
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        data.userMessage,
        data.assistantMessage,
      ]);
    } catch {
      setErrorMsg('Network error contacting Ollie AI.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="no-print">
      {/* Floating AI Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          aria-label="Open Ollie AI Shop Assistant"
          className={`fixed right-5 z-40 group flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-tr from-slate-900 via-teal-900 to-emerald-700 text-white shadow-xl shadow-teal-950/25 hover:scale-105 active:scale-95 transition-all duration-200 border border-white/15 ${
            isPosRegister ? 'bottom-20 sm:bottom-20' : 'bottom-5'
          }`}
        >
          <span className="relative flex items-center justify-center w-7 h-7 rounded-full bg-[#C4F12A] text-slate-900 font-black">
            <Sparkles className="w-4 h-4" />
          </span>
          <span className="text-xs font-extrabold tracking-wide pr-1 hidden sm:inline">
            Ollie AI
          </span>
        </button>
      )}

      {/* Ollie AI Chat Drawer/Card */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Ollie AI Shop Assistant"
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[400px] h-[min(620px,calc(100vh-5rem))] bg-white rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-slate-900 via-teal-900 to-emerald-800 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-[#C4F12A] text-slate-900 flex items-center justify-center shadow-sm">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold leading-tight flex items-center gap-1.5">
                  Ollie AI
                  <span className="px-1.5 py-0.5 rounded-md bg-white/15 text-[9px] font-bold uppercase tracking-wider">
                    Shop Assistant
                  </span>
                </h3>
                <p className="text-[11px] text-teal-100/80">
                  Live sales, stock & billing insights
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={handleNewChat}
                className="p-1.5 rounded-xl hover:bg-white/10 text-white/80 hover:text-white transition"
                title="New Chat"
                aria-label="New Ollie AI Chat"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
              <button
                onClick={() => setShowHistory((v) => !v)}
                className={`p-1.5 rounded-xl transition ${
                  showHistory ? 'bg-white/20 text-white' : 'hover:bg-white/10 text-white/80'
                }`}
                title="Previous Conversations"
                aria-label="Previous Conversations"
              >
                <History className="w-4 h-4" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-white/80 hover:text-white transition"
                title="Close Ollie AI"
                aria-label="Close Ollie AI"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* History Drawer */}
          {showHistory ? (
            <div className="flex-1 overflow-y-auto p-4 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Previous Conversations
                </span>
                <button
                  onClick={handleNewChat}
                  className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> New Chat
                </button>
              </div>
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">
                  No previous Ollie AI chats yet.
                </p>
              ) : (
                conversations.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => handleSelectConversation(c.id)}
                    className={`p-3 rounded-2xl border cursor-pointer flex items-center justify-between gap-2 transition ${
                      c.id === activeConvId
                        ? 'bg-teal-50 border-teal-300'
                        : 'bg-white border-slate-200 hover:border-teal-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{c.title}</p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(c.updated_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      onClick={(e) => handleDeleteConversation(c.id, e)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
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
              {/* Messages Area */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC]">
                {messages.length === 0 && (
                  <div className="space-y-4 py-2">
                    <div className="p-4 rounded-2xl bg-white border border-slate-200 text-xs text-slate-700 leading-relaxed">
                      <p className="font-bold text-slate-900 mb-1">
                        Hi! I&apos;m Ollie, your shop assistant.
                      </p>
                      <p className="text-slate-500">
                        Ask me about today&apos;s sales, low-stock items, top-selling products, or billing help using your live shop data.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        Suggested Questions
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {SUGGESTED_QUESTIONS.map((q) => (
                          <button
                            key={q}
                            onClick={() => sendMessage(q)}
                            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-teal-400 hover:bg-teal-50/50 text-[11px] font-semibold text-slate-700 text-left transition"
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
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          isUser
                            ? 'bg-slate-900 text-white rounded-br-sm'
                            : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-xs'
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  );
                })}

                {loading && (
                  <div className="flex justify-start">
                    <div className="px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                      <span>Checking shop data...</span>
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        {aiNotConfigured ? 'AI API Key Required' : 'Ollie AI Notice'}
                      </p>
                      <p className="mt-0.5">{errorMsg}</p>
                    </div>
                  </div>
                )}

                <div ref={endRef} />
              </div>

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask Ollie about sales, stock, products..."
                  className="flex-1 px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-teal-500"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message to Ollie AI"
                  className="p-2.5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white transition disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
