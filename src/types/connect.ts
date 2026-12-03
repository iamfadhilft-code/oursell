export type ConversationType = 'direct' | 'group';
export type MessageType = 'text' | 'image' | 'file' | 'call_log' | 'system';
export type PresenceStatus = 'online' | 'away' | 'busy' | 'offline';
export type CallType = 'voice' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'missed' | 'rejected' | 'failed';
export type CallParticipantStatus = 'invited' | 'joined' | 'left' | 'rejected' | 'missed';

export interface StaffMemberSummary {
  id: string;
  business_id: string;
  employee_id: string;
  name: string;
  email: string | null;
  role: string;
  avatar_url: string | null;
  outlet_id: string | null;
  is_active: boolean;
  presence?: {
    status: PresenceStatus;
    last_seen_at: string;
  } | null;
}

export interface ConversationMember {
  id: string;
  conversation_id: string;
  business_id: string;
  staff_id: string;
  role: 'admin' | 'member';
  muted_until: string | null;
  last_read_at: string;
  joined_at: string;
  staff?: StaffMemberSummary;
}

export interface Conversation {
  id: string;
  business_id: string;
  type: ConversationType;
  name: string | null;
  description: string | null;
  avatar_url: string | null;
  is_shop_wide: boolean;
  created_by: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
  members?: ConversationMember[];
  unread_count?: number;
  other_member?: StaffMemberSummary | null;
}

export interface MessageAttachment {
  id: string;
  message_id: string | null;
  conversation_id: string;
  business_id: string;
  storage_file_id: string | null;
  r2_key: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  signed_url?: string;
}

export interface MessageRead {
  id: string;
  message_id: string;
  staff_id: string;
  status: 'delivered' | 'read';
  read_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  business_id: string;
  sender_id: string;
  content: string | null;
  message_type: MessageType;
  reply_to_id: string | null;
  reply_to?: {
    id: string;
    sender_id: string;
    sender_name?: string;
    content: string | null;
    message_type: MessageType;
  } | null;
  reactions: Record<string, string[]>;
  is_pinned: boolean;
  pinned_by: string | null;
  edited_at: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
  sender?: StaffMemberSummary;
  attachments?: MessageAttachment[];
  reads?: MessageRead[];
}

export interface CallRecord {
  id: string;
  business_id: string;
  conversation_id: string | null;
  caller_id: string;
  call_type: CallType;
  is_group: boolean;
  status: CallStatus;
  max_participants: number;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number;
  created_at: string;
  caller?: StaffMemberSummary;
  participants?: Array<{
    id: string;
    call_id: string;
    staff_id: string;
    status: CallParticipantStatus;
    is_muted: boolean;
    is_camera_on: boolean;
    joined_at: string | null;
    left_at: string | null;
    staff?: StaffMemberSummary;
  }>;
}

export interface StorageUsageSummary {
  business_id: string;
  used_bytes: number;
  quota_bytes: number;
  extra_quota_bytes: number;
  total_quota_bytes: number;
  file_count: number;
  plan_tier: string;
  percent_used: number;
}

export interface StorageFileRecord {
  id: string;
  business_id: string;
  uploaded_by: string | null;
  category: string;
  entity_id: string | null;
  r2_bucket: string;
  r2_key: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  created_at: string;
  uploader_name?: string;
}

export interface OllieConversation {
  id: string;
  business_id: string;
  staff_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface OllieMessage {
  id: string;
  conversation_id: string;
  business_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments: Array<{
    file_name: string;
    mime_type: string;
    r2_key?: string;
    size_bytes?: number;
  }>;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  business_id: string | null;
  staff_id: string | null;
  type: string;
  title: string;
  message: string;
  is_read: boolean;
  action_url: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationPreferences {
  new_private_message: boolean;
  new_group_message: boolean;
  incoming_call: boolean;
  missed_call: boolean;
  ollie_alerts: boolean;
  web_push_enabled: boolean;
}
