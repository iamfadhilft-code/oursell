'use client';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { getCached, setCached } from '@/lib/clientCache';
import { usePosStore } from '@/store/usePosStore';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { useRoleAccess } from '@/hooks/useRoleAccess';
import type {
  Conversation,
  ChatMessage,
  StaffMemberSummary,
  CallType,
} from '@/types/connect';
import { SharedFilesPanel } from './SharedFilesPanel';
import { CallsPanel } from './CallsPanel';
import { RetentionAdminModal } from './RetentionAdminModal';
import { WebRtcCallModal } from './WebRtcCallModal';
import {
  MessageSquare,
  Users,
  Phone,
  Video,
  FolderOpen,
  Search,
  Plus,
  Send,
  Paperclip,
  Pin,
  Smile,
  Reply,
  Pencil,
  Trash2,
  Check,
  CheckCheck,
  Info,
  ArrowLeft,
  X,
  Clock,
  Shield,
  UserPlus,
  UserMinus,
  Loader2,
  FileText,
  Download,
} from 'lucide-react';

type CommTab = 'chats' | 'private' | 'groups' | 'calls' | 'files';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '✅', '🎉'];
const CONNECT_WORKSPACE_CACHE_KEY = 'connect_workspace_v1';
const connectMsgsCacheKey = (convId: string) => `connect_msgs_v1:${convId}`;

interface CachedWorkspace {
  currentStaffId: string;
  staffList: StaffMemberSummary[];
  conversations: Conversation[];
}

export function CommunicationWorkspace() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { activeBrandId, activeCashier } = usePosStore();
  const { isAdmin } = useRoleAccess();

  const initialTab = (searchParams.get('tab') as CommTab) || 'chats';
  const initialConvId = searchParams.get('conversationId');

  const [activeTab, setActiveTab] = useState<CommTab>(
    ['chats', 'private', 'groups', 'calls', 'files'].includes(initialTab) ? initialTab : 'chats'
  );
  const initialWorkspace = getCached<CachedWorkspace>(CONNECT_WORKSPACE_CACHE_KEY)?.data;
  const [currentStaffId, setCurrentStaffId] = useState<string>(() => initialWorkspace?.currentStaffId || '');
  const [staffList, setStaffList] = useState<StaffMemberSummary[]>(() => initialWorkspace?.staffList || []);
  const [conversations, setConversations] = useState<Conversation[]>(() => initialWorkspace?.conversations || []);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(initialConvId);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    initialConvId ? getCached<ChatMessage[]>(connectMsgsCacheKey(initialConvId))?.data || [] : []
  );
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingConvs, setLoadingConvs] = useState(() => !initialWorkspace);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const currentStaffIdRef = useRef<string>(initialWorkspace?.currentStaffId || '');
  currentStaffIdRef.current = currentStaffId;

  const [convSearch, setConvSearch] = useState('');
  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearchQuery, setMsgSearchQuery] = useState('');
  const [showInfoPanel, setShowInfoPanel] = useState(false);

  const [composerText, setComposerText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Modals
  const [newDmOpen, setNewDmOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupShopWide, setGroupShopWide] = useState(false);
  const [groupSelectedIds, setGroupSelectedIds] = useState<string[]>([]);
  const [retentionOpen, setRetentionOpen] = useState(false);

  // Group edit state
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupDesc, setEditGroupDesc] = useState('');

  // Active call state
  const [activeCall, setActiveCall] = useState<{
    callId: string;
    callType: CallType;
    isGroup: boolean;
    isCaller: boolean;
    participants: StaffMemberSummary[];
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const convChannelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>['channel']> | null>(null);

  const selectedConv = conversations.find((c) => c.id === selectedConvId) || null;

  const loadDirectoryAndConversations = useCallback(async () => {
    const buildHeaders = async (): Promise<HeadersInit> => {
      const sb = getSupabaseBrowserClient();
      if (!sb) return {};
      try {
        const { data } = await sb.auth.getSession();
        return data?.session?.access_token
          ? { Authorization: `Bearer ${data.session.access_token}` }
          : {};
      } catch {
        return {};
      }
    };

    try {
      let headers = await buildHeaders();
      let [staffRes, convRes] = await Promise.all([
        fetch('/api/connect/staff', { cache: 'no-store', headers }),
        fetch('/api/connect/conversations', { cache: 'no-store', headers }),
      ]);

      if (staffRes.status === 401 || convRes.status === 401) {
        const authState = useBrandAuthStore.getState();
        if (authState.isAuthenticated && authState.currentBrand && authState.currentAccount) {
          await authState.checkSession();
          headers = await buildHeaders();
          [staffRes, convRes] = await Promise.all([
            fetch('/api/connect/staff', { cache: 'no-store', headers }),
            fetch('/api/connect/conversations', { cache: 'no-store', headers }),
          ]);
        }
      }

      const staffData = await staffRes.json().catch(() => null);
      const convData = await convRes.json().catch(() => null);

      let nextStaffList = staffList;
      let nextStaffId = currentStaffIdRef.current;
      let nextConvs = conversations;

      if (staffData?.success) {
        nextStaffList = staffData.staff || [];
        nextStaffId = staffData.currentStaffId || '';
        setStaffList(nextStaffList);
        setCurrentStaffId(nextStaffId);
        currentStaffIdRef.current = nextStaffId;
      }
      if (convData?.success) {
        nextConvs = convData.conversations || [];
        setConversations(nextConvs);
      }

      if (staffData?.success && convData?.success) {
        setCached<CachedWorkspace>(CONNECT_WORKSPACE_CACHE_KEY, {
          currentStaffId: nextStaffId,
          staffList: nextStaffList,
          conversations: nextConvs,
        });
      }

      if (!staffRes.ok || !convRes.ok || !staffData?.success || !convData?.success) {
        setErrorBanner(
          staffData?.error || convData?.error || 'Failed to load communication workspace.'
        );
      } else {
        setErrorBanner(null);
      }
    } catch {
      setErrorBanner('Failed to load communication workspace.');
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  useEffect(() => {
    loadDirectoryAndConversations();
  }, [loadDirectoryAndConversations]);

  // Load messages when selected conversation changes (SWR: never flash loader if cached)
  const loadMessages = useCallback(
    async (convId: string, search = '', options?: { silent?: boolean }) => {
      const cacheKey = connectMsgsCacheKey(convId);
      const cached = !search ? getCached<ChatMessage[]>(cacheKey)?.data : null;
      if (cached && !options?.silent) {
        setMessages(cached);
      }
      if (!options?.silent && !cached) {
        setLoadingMsgs(true);
      }
      try {
        const qs = new URLSearchParams({ conversationId: convId, limit: '40' });
        if (search) qs.set('search', search);
        const res = await fetch(`/api/connect/messages?${qs.toString()}`, { cache: 'no-store' });
        const data = await res.json();
        if (data.success) {
          const loaded: ChatMessage[] = data.messages || [];
          setMessages(loaded);
          setHasMoreMessages(Boolean(data.hasMore));
          if (!search) {
            setCached(cacheKey, loaded);
          }

          // Mark as read silently
          const myId = currentStaffIdRef.current;
          const unreadIds = loaded
            .filter((m) => myId && m.sender_id !== myId)
            .map((m) => m.id);
          if (unreadIds.length > 0 && !search) {
            fetch('/api/connect/messages/read', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ conversationId: convId, messageIds: unreadIds }),
            }).catch(() => {});
            setConversations((prev) =>
              prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
            );
          }
        }
      } finally {
        setLoadingMsgs(false);
      }
    },
    []
  );

  useEffect(() => {
    if (selectedConvId) {
      loadMessages(selectedConvId, msgSearchQuery);
      const conv = conversations.find((c) => c.id === selectedConvId);
      if (conv) {
        setEditGroupName(conv.name || '');
        setEditGroupDesc(conv.description || '');
      }
    } else {
      setMessages([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConvId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Realtime subscription for active conversation (messages + updates + typing)
  useEffect(() => {
    if (!selectedConvId || !activeBrandId) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase.channel(`oursell:conv:${selectedConvId}`, {
      config: { broadcast: { self: false } },
    });
    convChannelRef.current = channel;

    channel
      .on('broadcast', { event: 'new-message' }, () => {
        loadMessages(selectedConvId, msgSearchQuery, { silent: true });
        loadDirectoryAndConversations();
      })
      .on('broadcast', { event: 'message-updated' }, () => {
        loadMessages(selectedConvId, msgSearchQuery, { silent: true });
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload?.staffId || payload.staffId === currentStaffIdRef.current) return;
        setTypingUsers((prev) => ({ ...prev, [payload.staffId]: payload.name || 'Someone' }));
        setTimeout(() => {
          setTypingUsers((prev) => {
            const copy = { ...prev };
            delete copy[payload.staffId];
            return copy;
          });
        }, 3000);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      convChannelRef.current = null;
    };
  }, [selectedConvId, activeBrandId, loadMessages, loadDirectoryAndConversations, msgSearchQuery]);

  const handleLoadOlder = async () => {
    if (!selectedConvId || messages.length === 0) return;
    const oldest = messages[0].created_at;
    const res = await fetch(
      `/api/connect/messages?conversationId=${selectedConvId}&before=${encodeURIComponent(oldest)}&limit=40`
    );
    const data = await res.json();
    if (data.success) {
      setMessages((prev) => [...(data.messages || []), ...prev]);
      setHasMoreMessages(Boolean(data.hasMore));
    }
  };

  const broadcastTyping = () => {
    if (!convChannelRef.current || !currentStaffId) return;
    if (typingTimeoutRef.current) return;
    convChannelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { staffId: currentStaffId, name: activeCashier.name },
    });
    typingTimeoutRef.current = setTimeout(() => {
      typingTimeoutRef.current = null;
    }, 2000);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedConvId || (!composerText.trim() && !editingMsg)) return;

    const convId = selectedConvId;
    const text = composerText.trim();
    if (!text) return;

    setSending(true);
    setErrorBanner(null);

    try {
      if (editingMsg) {
        const targetId = editingMsg.id;
        const prevMessages = messages;
        const nowIso = new Date().toISOString();
        const optimistic = messages.map((m) =>
          m.id === targetId ? { ...m, content: text, edited_at: nowIso } : m
        );
        setMessages(optimistic);
        if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), optimistic);
        setEditingMsg(null);
        setComposerText('');

        const res = await fetch(`/api/connect/messages/${targetId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'edit', content: text }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setMessages(prevMessages);
          if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), prevMessages);
          throw new Error(data.error || 'Failed to edit message.');
        }
        convChannelRef.current?.send({
          type: 'broadcast',
          event: 'message-updated',
          payload: { messageId: targetId },
        });
      } else {
        const tempId = `temp-${Date.now()}`;
        const nowIso = new Date().toISOString();
        const currentReply = replyTo;
        const optimisticMsg: ChatMessage = {
          id: tempId,
          conversation_id: convId,
          business_id: activeBrandId || '',
          sender_id: currentStaffId,
          content: text,
          message_type: 'text',
          reply_to_id: currentReply?.id || null,
          reply_to: currentReply
            ? {
                id: currentReply.id,
                sender_id: currentReply.sender_id,
                sender_name: currentReply.sender?.name || 'Staff',
                content: currentReply.deleted_at ? 'Message deleted' : currentReply.content,
                message_type: currentReply.message_type,
              }
            : null,
          reactions: {},
          is_pinned: false,
          pinned_by: null,
          edited_at: null,
          deleted_at: null,
          deleted_by: null,
          created_at: nowIso,
          updated_at: nowIso,
          sender: staffList.find((s) => s.id === currentStaffId),
          attachments: [],
          reads: [],
        };

        const prevMessages = messages;
        const withTemp = [...messages, optimisticMsg];
        setMessages(withTemp);
        setComposerText('');
        setReplyTo(null);

        const res = await fetch('/api/connect/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: convId,
            content: text,
            messageType: 'text',
            replyToId: currentReply?.id || null,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setMessages(prevMessages);
          setComposerText(text);
          if (currentReply) setReplyTo(currentReply);
          throw new Error(data.error || 'Failed to send message.');
        }

        const savedMsg: ChatMessage = {
          ...optimisticMsg,
          ...(data.message || {}),
          id: data.message?.id || tempId,
        };
        setMessages((prev) => {
          const updated = prev.map((m) => (m.id === tempId ? savedMsg : m));
          if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), updated);
          return updated;
        });
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  last_message_at: savedMsg.created_at,
                  last_message_preview: text.slice(0, 120),
                }
              : c
          )
        );

        convChannelRef.current?.send({
          type: 'broadcast',
          event: 'new-message',
          payload: { messageId: savedMsg.id },
        });
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleAttachmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConvId || !selectedConv) return;
    setErrorBanner(null);
    setUploadingFile(true);
    setUploadProgress(0);

    const category = selectedConv.type === 'group' ? 'communication_group' : 'communication_private';
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    formData.append('entityId', selectedConvId);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/storage/r2/upload');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = async () => {
      setUploadingFile(false);
      try {
        const uploadRes = JSON.parse(xhr.responseText);
        if (xhr.status < 200 || xhr.status >= 300 || !uploadRes.success) {
          setErrorBanner(uploadRes.error || 'Attachment upload failed.');
          return;
        }
        const f = uploadRes.file;
        const isImg = String(f.mime_type || '').startsWith('image/');
        await fetch('/api/connect/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: selectedConvId,
            content: isImg ? '' : `Shared file: ${f.file_name}`,
            messageType: isImg ? 'image' : 'file',
            attachments: [
              {
                storageFileId: f.id,
                r2Key: f.r2_key,
                fileName: f.file_name,
                mimeType: f.mime_type,
                sizeBytes: f.size_bytes,
              },
            ],
          }),
        });
        convChannelRef.current?.send({
          type: 'broadcast',
          event: 'new-message',
          payload: {},
        });
        await Promise.all([
          loadMessages(selectedConvId, msgSearchQuery),
          loadDirectoryAndConversations(),
        ]);
      } catch {
        setErrorBanner('Attachment upload failed.');
      }
    };
    xhr.onerror = () => {
      setUploadingFile(false);
      setErrorBanner('Network error uploading attachment.');
    };
    xhr.send(formData);
    e.target.value = '';
  };

  const handleReact = async (messageId: string, emoji: string) => {
    if (!selectedConvId) return;
    const convId = selectedConvId;
    const myId = currentStaffIdRef.current;
    const prevMessages = messages;
    setErrorBanner(null);

    if (myId) {
      const optimistic = messages.map((m) => {
        if (m.id !== messageId) return m;
        const reactions = { ...(m.reactions || {}) };
        const list = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
        const idx = list.indexOf(myId);
        if (idx >= 0) list.splice(idx, 1);
        else list.push(myId);
        if (list.length === 0) delete reactions[emoji];
        else reactions[emoji] = list;
        return { ...m, reactions };
      });
      setMessages(optimistic);
      if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), optimistic);
    }

    try {
      const res = await fetch(`/api/connect/messages/${messageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'react', emoji }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setMessages(prevMessages);
        if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), prevMessages);
        setErrorBanner(data?.error || 'Could not react to message.');
        return;
      }
      if (data.message?.reactions) {
        setMessages((prev) => {
          const updated = prev.map((m) =>
            m.id === messageId ? { ...m, reactions: data.message.reactions } : m
          );
          if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), updated);
          return updated;
        });
      }
      convChannelRef.current?.send({
        type: 'broadcast',
        event: 'message-updated',
        payload: { messageId },
      });
    } catch {
      setMessages(prevMessages);
      if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), prevMessages);
      setErrorBanner('Network error reacting to message.');
    }
  };

  const handlePin = async (messageId: string) => {
    if (!selectedConvId) return;
    const convId = selectedConvId;
    const myId = currentStaffIdRef.current;
    const prevMessages = messages;
    setErrorBanner(null);

    const optimistic = messages.map((m) =>
      m.id === messageId
        ? { ...m, is_pinned: !m.is_pinned, pinned_by: !m.is_pinned ? myId || null : null }
        : m
    );
    setMessages(optimistic);
    if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), optimistic);

    try {
      const res = await fetch(`/api/connect/messages/${messageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pin' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setMessages(prevMessages);
        if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), prevMessages);
        setErrorBanner(data?.error || 'Could not pin/unpin message.');
        return;
      }
      convChannelRef.current?.send({
        type: 'broadcast',
        event: 'message-updated',
        payload: { messageId },
      });
    } catch {
      setMessages(prevMessages);
      if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), prevMessages);
      setErrorBanner('Network error pinning message.');
    }
  };

  const handleDeleteMsg = async (messageId: string) => {
    if (!selectedConvId) return;
    const convId = selectedConvId;
    const prevMessages = messages;
    const nowIso = new Date().toISOString();
    setErrorBanner(null);

    const optimistic = messages.map((m) =>
      m.id === messageId
        ? { ...m, content: null, deleted_at: nowIso, deleted_by: currentStaffIdRef.current || null, is_pinned: false }
        : m
    );
    setMessages(optimistic);
    if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), optimistic);

    try {
      const res = await fetch(`/api/connect/messages/${messageId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setMessages(prevMessages);
        if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), prevMessages);
        setErrorBanner(data?.error || 'Could not delete message.');
        return;
      }
      convChannelRef.current?.send({
        type: 'broadcast',
        event: 'message-updated',
        payload: { messageId },
      });
    } catch {
      setMessages(prevMessages);
      if (!msgSearchQuery) setCached(connectMsgsCacheKey(convId), prevMessages);
      setErrorBanner('Network error deleting message.');
    }
  };

  const handleCreateDm = async (targetStaffId: string) => {
    const res = await fetch('/api/connect/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'direct', targetStaffId }),
    });
    const data = await res.json();
    if (data.success && data.conversation) {
      setNewDmOpen(false);
      await loadDirectoryAndConversations();
      setSelectedConvId(data.conversation.id);
      setActiveTab('chats');
    } else {
      setErrorBanner(data.error || 'Could not start private chat.');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/connect/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'group',
        name: groupName,
        description: groupDesc,
        isShopWide: groupShopWide,
        memberIds: groupSelectedIds,
      }),
    });
    const data = await res.json();
    if (data.success && data.conversation) {
      setNewGroupOpen(false);
      setGroupName('');
      setGroupDesc('');
      setGroupShopWide(false);
      setGroupSelectedIds([]);
      await loadDirectoryAndConversations();
      setSelectedConvId(data.conversation.id);
      setActiveTab('groups');
    } else {
      setErrorBanner(data.error || 'Could not create group.');
    }
  };

  const handleStartCall = async (params: {
    callType: CallType;
    participantIds: string[];
    isGroup: boolean;
    conversationId?: string;
  }) => {
    const res = await fetch('/api/connect/calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!data.success || !data.call) {
      setErrorBanner(data.error || 'Failed to initiate call.');
      return;
    }

    // Broadcast incoming call invite over the already-subscribed GlobalConnectProvider shop channel
    const invitePayload = {
      callId: data.call.id,
      callerId: currentStaffId,
      callerName: activeCashier.name,
      callType: params.callType,
      isGroup: params.isGroup,
      participantIds: params.participantIds,
    };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('oursell:broadcast-call-invite', { detail: invitePayload }));
    }

    const callParticipants = staffList.filter(
      (s) => s.id === currentStaffId || params.participantIds.includes(s.id)
    );

    setActiveCall({
      callId: data.call.id,
      callType: params.callType,
      isGroup: params.isGroup,
      isCaller: true,
      participants: callParticipants,
    });
  };

  const filteredConversations = conversations.filter((c) => {
    if (activeTab === 'private' && c.type !== 'direct') return false;
    if (activeTab === 'groups' && c.type !== 'group') return false;
    if (convSearch.trim()) {
      const title = c.type === 'group' ? c.name || 'Group' : c.other_member?.name || 'Staff';
      return title.toLowerCase().includes(convSearch.toLowerCase());
    }
    return true;
  });

  const pinnedMessages = messages.filter((m) => m.is_pinned && !m.deleted_at);
  const myGroupMembership = selectedConv?.members?.find((m) => m.staff_id === currentStaffId);
  const isGroupAdmin = Boolean(
    selectedConv?.type === 'group' && (myGroupMembership?.role === 'admin' || isAdmin)
  );

  const switchTab = (tab: CommTab) => {
    setActiveTab(tab);
    router.replace(`/communication?tab=${tab}`, { scroll: false });
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-56px)] overflow-hidden p-3 sm:p-4 gap-3 bg-[#FAF3E6]">
      {/* Communication Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 rounded-[14px] border border-[#E9E0D3] shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'chats', label: 'Chats', icon: MessageSquare },
            { id: 'private', label: 'Private Messages', icon: MessageSquare },
            { id: 'groups', label: 'Groups', icon: Users },
            { id: 'calls', label: 'Calls', icon: Phone },
            { id: 'files', label: 'Shared Files', icon: FolderOpen },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => switchTab(tab.id as CommTab)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                  active
                    ? 'bg-[#25A56A] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-[#F5EFE4]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              onClick={() => setRetentionOpen(true)}
              className="px-3 py-1.5 rounded-xl border border-[#E9E0D3] text-xs font-bold text-slate-700 hover:bg-[#FAF3E6]/70 flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 text-[#25A56A]" />
              Retention Policy
            </button>
          )}
        </div>
      </div>

      {errorBanner && (
        <div className="px-4 py-2.5 rounded-[14px] bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between shrink-0">
          <span>{errorBanner}</span>
          <button onClick={() => setErrorBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tab Views */}
      {activeTab === 'files' ? (
        <SharedFilesPanel currentStaffId={currentStaffId} isAdmin={isAdmin} />
      ) : activeTab === 'calls' ? (
        <CallsPanel
          currentStaffId={currentStaffId}
          staffList={staffList}
          onStartCall={(p) => handleStartCall(p)}
        />
      ) : (
        /* 3-Column Chat Layout */
        <div className="flex-1 flex gap-3 overflow-hidden min-h-0">
          {/* Left Sidebar: Conversation List */}
          <div
            className={`${
              selectedConvId ? 'hidden md:flex' : 'flex'
            } w-full md:w-80 bg-white rounded-[18px] border border-[#E9E0D3] flex-col overflow-hidden shrink-0`}
          >
            <div className="p-4 border-b border-[#E9E0D3] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-sm text-[#24212C]">
                  {activeTab === 'groups'
                    ? 'Staff Groups'
                    : activeTab === 'private'
                    ? 'Private Messages'
                    : 'OURSELL Connect'}
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setNewDmOpen(true)}
                    className="p-1.5 rounded-xl bg-[#E9F8F0] text-[#25A56A] hover:bg-[#D1F2E1] transition"
                    title="New Private Chat"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  {isAdmin && (
                    <button
                      onClick={() => setNewGroupOpen(true)}
                      className="p-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition"
                      title="Create Staff Group"
                    >
                      <Users className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#77716C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={(e) => setConvSearch(e.target.value)}
                  placeholder="Search conversations..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#FAF3E6]/65 border border-[#E9E0D3] text-xs focus:outline-none focus:border-[#25A56A]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loadingConvs ? (
                <div className="p-6 text-center text-xs text-[#77716C]">Loading chats...</div>
              ) : filteredConversations.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#77716C]">
                  No conversations yet. Start a private chat or group!
                </div>
              ) : (
                filteredConversations.map((c) => {
                  const isActive = c.id === selectedConvId;
                  const title =
                    c.type === 'group' ? c.name || 'Staff Group' : c.other_member?.name || 'Staff';
                  const isOnline =
                    c.type === 'direct' && c.other_member?.presence?.status === 'online';
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedConvId(c.id)}
                      className={`w-full p-3 rounded-[14px] flex items-center gap-3 text-left transition ${
                        isActive ? 'bg-[#E9F8F0] border border-[#25A56A]/25' : 'hover:bg-[#FAF3E6]/70'
                      }`}
                    >
                      <div className="relative w-10 h-10 rounded-full bg-gradient-to-tr from-teal-700 to-emerald-500 text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {c.type === 'group' ? (
                          <Users className="w-4 h-4" />
                        ) : (
                          title.slice(0, 2).toUpperCase()
                        )}
                        {c.type === 'direct' && (
                          <span
                            className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white ${
                              isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#24212C] truncate">{title}</span>
                          {c.last_message_at && (
                            <span className="text-[10px] text-[#77716C] shrink-0">
                              {new Date(c.last_message_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <p className="text-[11px] text-[#77716C] truncate">
                            {c.last_message_preview || 'No messages yet'}
                          </p>
                          {(c.unread_count || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#25A56A] text-white text-[10px] font-bold shrink-0">
                              {c.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Center: Active Chat */}
          <div
            className={`${
              selectedConvId ? 'flex' : 'hidden md:flex'
            } flex-1 bg-white rounded-[18px] border border-[#E9E0D3] flex-col overflow-hidden min-w-0`}
          >
            {!selectedConv ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
                <div className="w-16 h-16 rounded-[18px] bg-[#E9F8F0] text-[#25A56A] flex items-center justify-center mb-3">
                  <MessageSquare className="w-8 h-8" />
                </div>
                <h3 className="font-bold text-base text-[#24212C]">OURSELL Connect</h3>
                <p className="text-xs text-[#77716C] max-w-xs mt-1">
                  Select a teammate or group chat to message, share files, or start a voice/video call.
                </p>
              </div>
            ) : (
              <>
                {/* Chat Header */}
                <div className="px-4 py-3 border-b border-[#E9E0D3] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      onClick={() => setSelectedConvId(null)}
                      className="md:hidden p-1.5 rounded-xl hover:bg-[#F5EFE4] text-slate-600"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="w-9 h-9 rounded-full bg-[#25A56A] text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {selectedConv.type === 'group' ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        (selectedConv.other_member?.name || 'S').slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#24212C] truncate">
                        {selectedConv.type === 'group'
                          ? selectedConv.name
                          : selectedConv.other_member?.name || 'Staff Member'}
                      </h3>
                      <p className="text-[11px] text-[#77716C] truncate">
                        {Object.keys(typingUsers).length > 0
                          ? `${Object.values(typingUsers).join(', ')} typing...`
                          : selectedConv.type === 'group'
                          ? `${selectedConv.members?.length || 0} members`
                          : selectedConv.other_member?.presence?.status === 'online'
                          ? 'Online'
                          : 'Offline'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setMsgSearchOpen((v) => !v)}
                      className="p-2 rounded-xl text-[#77716C] hover:bg-[#F5EFE4]"
                      title="Search messages"
                    >
                      <Search className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        const targetIds = (selectedConv.members || [])
                          .map((m) => m.staff_id)
                          .filter((id) => id !== currentStaffId);
                        handleStartCall({
                          callType: 'voice',
                          participantIds: targetIds,
                          isGroup: selectedConv.type === 'group',
                          conversationId: selectedConv.id,
                        });
                      }}
                      className="p-2 rounded-xl text-[#25A56A] hover:bg-[#E9F8F0]"
                      title="Voice Call"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        const targetIds = (selectedConv.members || [])
                          .map((m) => m.staff_id)
                          .filter((id) => id !== currentStaffId);
                        handleStartCall({
                          callType: 'video',
                          participantIds: targetIds,
                          isGroup: selectedConv.type === 'group',
                          conversationId: selectedConv.id,
                        });
                      }}
                      className="p-2 rounded-xl text-slate-700 hover:bg-[#F5EFE4]"
                      title="Video Call"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setShowInfoPanel((v) => !v)}
                      className={`p-2 rounded-xl transition ${
                        showInfoPanel ? 'bg-[#E9F8F0] text-[#25A56A]' : 'text-[#77716C] hover:bg-[#F5EFE4]'
                      }`}
                      title="Conversation Info"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Message Search Bar */}
                {msgSearchOpen && (
                  <div className="px-4 py-2 bg-[#FAF3E6]/65 border-b border-[#E9E0D3] flex items-center gap-2">
                    <input
                      type="text"
                      value={msgSearchQuery}
                      onChange={(e) => setMsgSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') loadMessages(selectedConv.id, msgSearchQuery);
                      }}
                      placeholder="Search messages in this chat..."
                      className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-[#E9E0D3] text-xs"
                    />
                    <button
                      onClick={() => loadMessages(selectedConv.id, msgSearchQuery)}
                      className="px-3 py-1.5 rounded-xl bg-[#25A56A] text-white text-xs font-bold"
                    >
                      Find
                    </button>
                    {msgSearchQuery && (
                      <button
                        onClick={() => {
                          setMsgSearchQuery('');
                          loadMessages(selectedConv.id, '');
                        }}
                        className="text-xs text-[#77716C] hover:text-slate-800"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                {/* Pinned Message Banner */}
                {pinnedMessages.length > 0 && (
                  <div className="px-4 py-2 bg-amber-50/80 border-b border-amber-200/70 flex items-center justify-between text-xs text-amber-900">
                    <div className="flex items-center gap-2 truncate">
                      <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="font-semibold">Pinned:</span>
                      <span className="truncate">
                        {pinnedMessages[pinnedMessages.length - 1].content || 'Attachment'}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-amber-700 shrink-0 ml-2">
                      {pinnedMessages.length} pinned
                    </span>
                  </div>
                )}

                {/* Message Stream */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF3E6]/50">
                  {hasMoreMessages && (
                    <div className="text-center">
                      <button
                        onClick={handleLoadOlder}
                        className="px-3 py-1 rounded-full bg-white border border-[#E9E0D3] text-[11px] font-semibold text-slate-600 hover:bg-[#FAF3E6]/70"
                      >
                        Load older messages
                      </button>
                    </div>
                  )}

                  {loadingMsgs ? (
                    <div className="text-center py-8 text-xs text-[#77716C]">Loading messages...</div>
                  ) : (
                    messages.map((m, msgIndex) => {
                      const isMine = m.sender_id === currentStaffId;
                      if (m.message_type === 'system' || m.message_type === 'call_log') {
                        return (
                          <div key={m.id} className="text-center my-2">
                            <span className="px-3 py-1 rounded-full bg-slate-200/70 text-slate-600 text-[11px] font-medium">
                              {m.content}
                            </span>
                          </div>
                        );
                      }

                      const isReadByOther = (m.reads || []).some(
                        (r) => r.staff_id !== currentStaffId && r.status === 'read'
                      );

                      return (
                        <div
                          key={m.id}
                          className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          {!isMine && selectedConv.type === 'group' && (
                            <span className="text-[10px] font-bold text-[#77716C] ml-2 mb-0.5">
                              {m.sender?.name || 'Staff'}
                            </span>
                          )}

                          <div
                            className={`relative max-w-[82%] sm:max-w-[70%] rounded-[14px] px-3.5 py-2.5 text-xs shadow-xs ${
                              m.deleted_at
                                ? 'bg-[#F5EFE4] text-[#77716C] italic border border-[#E9E0D3]'
                                : isMine
                                ? 'bg-[#25A56A] text-white rounded-br-sm'
                                : 'bg-white text-slate-800 border border-[#E9E0D3] rounded-bl-sm'
                            }`}
                          >
                            {/* Reply Quote */}
                            {m.reply_to && !m.deleted_at && (
                              <div
                                className={`mb-1.5 px-2.5 py-1.5 rounded-xl text-[11px] border-l-2 ${
                                  isMine
                                    ? 'bg-[#25A56A]/60 border-[#25A56A]/25 text-teal-50'
                                    : 'bg-[#F5EFE4] border-teal-500 text-slate-600'
                                }`}
                              >
                                <p className="font-bold">{m.reply_to.sender_name}</p>
                                <p className="truncate">{m.reply_to.content || 'Attachment'}</p>
                              </div>
                            )}

                            {/* Attachments */}
                            {!m.deleted_at &&
                              (m.attachments || []).map((att) => {
                                const isImg = att.mime_type.startsWith('image/');
                                return (
                                  <div key={att.id} className="mb-2">
                                    {isImg && att.signed_url ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={att.signed_url}
                                        alt={att.file_name}
                                        className="max-h-56 rounded-xl object-cover cursor-pointer"
                                        onClick={() => window.open(att.signed_url, '_blank')}
                                      />
                                    ) : (
                                      <a
                                        href={att.signed_url || '#'}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`flex items-center gap-2 p-2 rounded-xl border ${
                                          isMine
                                            ? 'bg-[#25A56A]/50 border-teal-500 text-white'
                                            : 'bg-[#FAF3E6]/65 border-[#E9E0D3] text-slate-800'
                                        }`}
                                      >
                                        <FileText className="w-4 h-4 shrink-0" />
                                        <span className="truncate flex-1 font-semibold">
                                          {att.file_name}
                                        </span>
                                        <Download className="w-3.5 h-3.5 shrink-0" />
                                      </a>
                                    )}
                                  </div>
                                );
                              })}

                            {/* Content */}
                            {m.deleted_at ? (
                              <span>This message was deleted.</span>
                            ) : (
                              m.content && <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                            )}

                            {/* Footer: Time + Edited + Read Receipt */}
                            <div
                              className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                                isMine ? 'text-teal-100' : 'text-[#77716C]'
                              }`}
                            >
                              {m.is_pinned && <Pin className="w-2.5 h-2.5" />}
                              {m.edited_at && <span>(edited)</span>}
                              <span>
                                {new Date(m.created_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              {isMine &&
                                (isReadByOther ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#FFD84D]" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                ))}
                            </div>

                            {/* Hover Actions (opens below on top message so header never clips it, zero gap to prevent hover drop) */}
                            {!m.deleted_at && !m.id.startsWith('temp-') && (
                              <div
                                className={`hidden group-hover:flex group-focus-within:flex absolute ${
                                  msgIndex === 0 ? 'top-full pt-1' : 'bottom-full pb-1'
                                } ${isMine ? 'right-0' : 'left-0'} z-20`}
                              >
                                <div className="flex items-center gap-0.5 bg-white border border-[#E9E0D3] rounded-xl px-1.5 py-1 shadow-md">
                                  {QUICK_EMOJIS.map((em) => (
                                    <button
                                      key={em}
                                      type="button"
                                      aria-label={`React ${em}`}
                                      onClick={() => handleReact(m.id, em)}
                                      className="px-1 py-0.5 rounded-lg hover:bg-[#FAF3E6] hover:scale-110 transition text-xs"
                                    >
                                      {em}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    aria-label="Reply"
                                    onClick={() => setReplyTo(m)}
                                    className="p-1 rounded-lg text-[#77716C] hover:text-[#25A56A] hover:bg-[#E9F8F0]"
                                    title="Reply"
                                  >
                                    <Reply className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={m.is_pinned ? 'Unpin' : 'Pin'}
                                    onClick={() => handlePin(m.id)}
                                    className={`p-1 rounded-lg hover:bg-amber-50 ${
                                      m.is_pinned ? 'text-amber-600' : 'text-[#77716C] hover:text-amber-600'
                                    }`}
                                    title={m.is_pinned ? 'Unpin' : 'Pin'}
                                  >
                                    <Pin className="w-3.5 h-3.5" />
                                  </button>
                                  {isMine && (
                                    <button
                                      type="button"
                                      aria-label="Edit"
                                      onClick={() => {
                                        setEditingMsg(m);
                                        setReplyTo(null);
                                        setComposerText(m.content || '');
                                      }}
                                      className="p-1 rounded-lg text-[#77716C] hover:text-[#25A56A] hover:bg-[#E9F8F0]"
                                      title="Edit"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {(isMine || isGroupAdmin) && (
                                    <button
                                      type="button"
                                      aria-label="Delete"
                                      onClick={() => handleDeleteMsg(m.id)}
                                      className="p-1 rounded-lg text-[#77716C] hover:text-red-600 hover:bg-red-50"
                                      title="Delete"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Reactions Row */}
                          {!m.deleted_at && m.reactions && Object.keys(m.reactions).length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {Object.entries(m.reactions).map(([em, users]) => (
                                <button
                                  key={em}
                                  onClick={() => handleReact(m.id, em)}
                                  className={`px-2 py-0.5 rounded-full text-[11px] border flex items-center gap-1 ${
                                    users.includes(currentStaffId)
                                      ? 'bg-[#E9F8F0] border-[#25A56A]/35 text-[#1B8754]'
                                      : 'bg-white border-[#E9E0D3] text-slate-600'
                                  }`}
                                >
                                  <span>{em}</span>
                                  <span className="font-bold">{users.length}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Reply / Edit Banner */}
                {(replyTo || editingMsg) && (
                  <div className="px-4 py-2 bg-[#E9F8F0] border-t border-[#25A56A]/25 flex items-center justify-between text-xs text-[#156E44]">
                    <div className="truncate">
                      <span className="font-bold">
                        {editingMsg ? 'Editing message: ' : `Replying to ${replyTo?.sender?.name || 'Staff'}: `}
                      </span>
                      <span>{editingMsg ? editingMsg.content : replyTo?.content || 'Attachment'}</span>
                    </div>
                    <button
                      onClick={() => {
                        setReplyTo(null);
                        setEditingMsg(null);
                        if (editingMsg) setComposerText('');
                      }}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Upload Progress */}
                {uploadingFile && (
                  <div className="px-4 py-1.5 bg-[#FAF3E6]/65 border-t border-[#E9E0D3] text-[11px] text-slate-600 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#25A56A]" />
                    <span>Uploading attachment... {uploadProgress}%</span>
                  </div>
                )}

                {/* Composer */}
                <form
                  onSubmit={handleSendMessage}
                  className="p-3 border-t border-[#E9E0D3] bg-white flex items-center gap-2"
                >
                  <label
                    className="p-2.5 rounded-xl text-[#77716C] hover:text-[#25A56A] hover:bg-[#E9F8F0] cursor-pointer transition"
                    title="Attach image or document"
                  >
                    <Paperclip className="w-4 h-4" />
                    <input
                      type="file"
                      className="hidden"
                      onChange={handleAttachmentUpload}
                      disabled={uploadingFile}
                    />
                  </label>

                  <input
                    type="text"
                    value={composerText}
                    onChange={(e) => {
                      setComposerText(e.target.value);
                      broadcastTyping();
                    }}
                    placeholder="Write a message..."
                    className="flex-1 px-4 py-2.5 rounded-[14px] bg-[#FAF3E6]/65 border border-[#E9E0D3] text-xs focus:outline-none focus:border-[#25A56A]"
                  />

                  <button
                    type="submit"
                    disabled={sending || !composerText.trim()}
                    className="p-2.5 rounded-[14px] bg-[#25A56A] hover:bg-[#1B8754] text-white transition disabled:opacity-50 shadow-xs"
                    title="Send"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>

          {/* Right Panel: User / Group Info */}
          {showInfoPanel && selectedConv && (
            <div className="w-72 bg-white rounded-[18px] border border-[#E9E0D3] flex flex-col overflow-hidden shrink-0">
              <div className="p-4 border-b border-[#E9E0D3] flex items-center justify-between">
                <h4 className="font-bold text-xs text-[#24212C] uppercase tracking-wider">
                  {selectedConv.type === 'group' ? 'Group Info' : 'Contact Info'}
                </h4>
                <button
                  onClick={() => setShowInfoPanel(false)}
                  className="p-1 rounded-lg hover:bg-[#F5EFE4] text-[#77716C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {selectedConv.type === 'direct' ? (
                  <div className="text-center space-y-2">
                    <div className="w-16 h-16 mx-auto rounded-full bg-[#25A56A] text-white font-bold text-lg flex items-center justify-center">
                      {(selectedConv.other_member?.name || 'S').slice(0, 2).toUpperCase()}
                    </div>
                    <h3 className="font-bold text-sm text-[#24212C]">
                      {selectedConv.other_member?.name}
                    </h3>
                    <p className="text-xs text-[#77716C]">
                      {selectedConv.other_member?.role === 'STORE_ADMIN' ? 'Store Admin' : 'Store Staff'}
                    </p>
                  </div>
                ) : (
                  <>
                    {isGroupAdmin ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editGroupName}
                          onChange={(e) => setEditGroupName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] text-xs font-bold"
                          placeholder="Group Name"
                        />
                        <textarea
                          value={editGroupDesc}
                          onChange={(e) => setEditGroupDesc(e.target.value)}
                          rows={2}
                          className="w-full px-3 py-2 rounded-xl border border-[#E9E0D3] text-xs"
                          placeholder="Group description..."
                        />
                        <button
                          onClick={async () => {
                            await fetch(`/api/connect/conversations/${selectedConv.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'update_info',
                                name: editGroupName,
                                description: editGroupDesc,
                              }),
                            });
                            loadDirectoryAndConversations();
                          }}
                          className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                        >
                          Save Group Info
                        </button>
                      </div>
                    ) : (
                      <div>
                        <h3 className="font-bold text-sm text-[#24212C]">{selectedConv.name}</h3>
                        <p className="text-xs text-[#77716C] mt-1">
                          {selectedConv.description || 'No description.'}
                        </p>
                      </div>
                    )}

                    {/* Members */}
                    <div>
                      <h5 className="text-[11px] font-bold text-[#77716C] uppercase mb-2">
                        Members ({selectedConv.members?.length || 0})
                      </h5>
                      <div className="space-y-2">
                        {(selectedConv.members || []).map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between text-xs p-2 rounded-xl bg-[#FAF3E6]/65"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 truncate">
                                {m.staff?.name || 'Staff'}
                              </p>
                              <p className="text-[10px] text-[#77716C]">
                                {m.role === 'admin' ? 'Group Admin' : 'Member'}
                              </p>
                            </div>
                            {isGroupAdmin && m.staff_id !== currentStaffId && (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={async () => {
                                    await fetch(`/api/connect/conversations/${selectedConv.id}`, {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({
                                        action: 'set_member_role',
                                        staffId: m.staff_id,
                                        role: m.role === 'admin' ? 'member' : 'admin',
                                      }),
                                    });
                                    loadDirectoryAndConversations();
                                  }}
                                  className="p-1 text-[#77716C] hover:text-[#25A56A]"
                                  title="Toggle Group Admin"
                                >
                                  <Shield className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={async () => {
                                    await fetch(`/api/connect/conversations/${selectedConv.id}`, {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({
                                        action: 'remove_member',
                                        staffId: m.staff_id,
                                      }),
                                    });
                                    loadDirectoryAndConversations();
                                  }}
                                  className="p-1 text-[#77716C] hover:text-red-600"
                                  title="Remove member"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {isGroupAdmin && (
                        <div className="mt-3 pt-3 border-t border-[#E9E0D3]">
                          <p className="text-[11px] font-bold text-[#77716C] mb-1.5 flex items-center gap-1">
                            <UserPlus className="w-3.5 h-3.5" /> Add Staff
                          </p>
                          <div className="space-y-1 max-h-32 overflow-y-auto">
                            {staffList
                              .filter(
                                (s) => !(selectedConv.members || []).some((m) => m.staff_id === s.id)
                              )
                              .map((s) => (
                                <button
                                  key={s.id}
                                  onClick={async () => {
                                    await fetch(`/api/connect/conversations/${selectedConv.id}`, {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({
                                        action: 'add_members',
                                        staffIds: [s.id],
                                      }),
                                    });
                                    loadDirectoryAndConversations();
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-[#E9F8F0] text-slate-700 flex items-center justify-between"
                                >
                                  <span>{s.name}</span>
                                  <Plus className="w-3.5 h-3.5 text-[#25A56A]" />
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* New DM Modal */}
      {newDmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] border border-[#E9E0D3] max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#24212C]">Start Private Message</h3>
              <button onClick={() => setNewDmOpen(false)}>
                <X className="w-4 h-4 text-[#77716C]" />
              </button>
            </div>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {staffList.filter((s) => s.id !== currentStaffId).length === 0 ? (
                <div className="py-6 text-center text-xs text-[#77716C]">
                  No other active teammates found in this store yet.
                </div>
              ) : (
                staffList
                  .filter((s) => s.id !== currentStaffId)
                  .map((s) => (
                    <button
                      key={s.id}
                      onClick={() => handleCreateDm(s.id)}
                      className="w-full p-3 rounded-[14px] border border-[#E9E0D3] hover:border-teal-400 hover:bg-[#E9F8F0] flex items-center justify-between text-left"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#24212C]">{s.name}</p>
                        <p className="text-[11px] text-[#77716C]">
                          {s.role === 'STORE_ADMIN' ? 'Admin' : 'Staff'}
                        </p>
                      </div>
                      <MessageSquare className="w-4 h-4 text-[#25A56A]" />
                    </button>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Group Modal */}
      {newGroupOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="bg-white rounded-[18px] border border-[#E9E0D3] max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#24212C]">Create Staff Group</h3>
              <button type="button" onClick={() => setNewGroupOpen(false)}>
                <X className="w-4 h-4 text-[#77716C]" />
              </button>
            </div>

            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name (e.g., Floor Staff, Cashiers)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E0D3] text-xs"
            />
            <textarea
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="Description (optional)"
              rows={2}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E9E0D3] text-xs"
            />

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={groupShopWide}
                onChange={(e) => setGroupShopWide(e.target.checked)}
              />
              Shop-wide group (include all active staff)
            </label>

            {!groupShopWide && (
              <div className="max-h-40 overflow-y-auto space-y-1 border border-[#E9E0D3] rounded-xl p-2">
                {staffList
                  .filter((s) => s.id !== currentStaffId)
                  .map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-[#FAF3E6]/70 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={groupSelectedIds.includes(s.id)}
                        onChange={() =>
                          setGroupSelectedIds((prev) =>
                            prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                          )
                        }
                      />
                      <span>{s.name}</span>
                    </label>
                  ))}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#25A56A] hover:bg-[#1B8754] text-white text-xs font-bold"
            >
              Create Group
            </button>
          </form>
        </div>
      )}

      <RetentionAdminModal isOpen={retentionOpen} onClose={() => setRetentionOpen(false)} />

      {activeCall && activeBrandId && (
        <WebRtcCallModal
          callId={activeCall.callId}
          businessId={activeBrandId}
          currentStaffId={currentStaffId}
          currentStaffName={activeCashier.name}
          callType={activeCall.callType}
          isGroup={activeCall.isGroup}
          isCaller={activeCall.isCaller}
          participants={activeCall.participants}
          onClose={() => setActiveCall(null)}
        />
      )}
    </div>
  );
}
