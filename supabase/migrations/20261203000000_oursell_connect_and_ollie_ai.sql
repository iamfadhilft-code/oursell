-- ==============================================================================
-- OURSELL CONNECT + OLLIE AI + CLOUDFLARE R2 + RETENTION
-- Additive Migration Only — Preserves all existing tables, columns, and data.
-- ==============================================================================

-- 1. PRIVATE HELPER FOR CURRENT STAFF ID
CREATE OR REPLACE FUNCTION private.current_staff_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
    SELECT s.id
    FROM public.staff_records s
    WHERE s.user_id = (SELECT auth.uid())
      AND s.is_active = TRUE
    LIMIT 1;
$$;

-- ==============================================================================
-- 2. CLOUDFLARE R2 STORAGE & QUOTA TABLES
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.storage_files (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    uploaded_by UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    category TEXT NOT NULL CHECK (category IN (
        'communication_private',
        'communication_group',
        'communication_attachment',
        'ollie_attachment',
        'product',
        'invoice',
        'document',
        'backup'
    )),
    entity_id UUID,
    r2_bucket TEXT NOT NULL,
    r2_key TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'deleted', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_storage_files_business_status
    ON public.storage_files (business_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.shop_storage_usage (
    business_id UUID PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
    used_bytes BIGINT NOT NULL DEFAULT 0 CHECK (used_bytes >= 0),
    quota_bytes BIGINT NOT NULL DEFAULT 524288000 CHECK (quota_bytes >= 0),
    extra_quota_bytes BIGINT NOT NULL DEFAULT 0 CHECK (extra_quota_bytes >= 0),
    file_count INTEGER NOT NULL DEFAULT 0 CHECK (file_count >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==============================================================================
-- 3. OURSELL CONNECT (P2P & GROUP COMMUNICATION)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('direct', 'group')),
    name TEXT,
    description TEXT,
    avatar_url TEXT,
    is_shop_wide BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    last_message_at TIMESTAMPTZ,
    last_message_preview TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_business_last_msg
    ON public.conversations (business_id, last_message_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS public.conversation_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    muted_until TIMESTAMPTZ,
    last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (conversation_id, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_conversation_members_staff
    ON public.conversation_members (staff_id, business_id);

CREATE INDEX IF NOT EXISTS idx_conversation_members_conv
    ON public.conversation_members (conversation_id);

CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    content TEXT,
    message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'file', 'call_log', 'system')),
    reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
    reactions JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    pinned_by UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    edited_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_created
    ON public.messages (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_business_created
    ON public.messages (business_id, created_at);

CREATE TABLE IF NOT EXISTS public.message_reads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'delivered' CHECK (status IN ('delivered', 'read')),
    read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (message_id, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_message_reads_conv_staff
    ON public.message_reads (conversation_id, staff_id);

CREATE TABLE IF NOT EXISTS public.message_attachments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    storage_file_id UUID REFERENCES public.storage_files(id) ON DELETE SET NULL,
    r2_key TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_message_attachments_msg
    ON public.message_attachments (message_id);

CREATE INDEX IF NOT EXISTS idx_message_attachments_created
    ON public.message_attachments (business_id, created_at);

CREATE TABLE IF NOT EXISTS public.user_presence (
    staff_id UUID PRIMARY KEY REFERENCES public.staff_records(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'away', 'busy', 'offline')),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_presence_business
    ON public.user_presence (business_id, status);

CREATE TABLE IF NOT EXISTS public.calls (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
    caller_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    call_type TEXT NOT NULL CHECK (call_type IN ('voice', 'video')),
    is_group BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'active', 'ended', 'missed', 'rejected', 'failed')),
    max_participants INTEGER NOT NULL DEFAULT 8,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    answered_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calls_business_created
    ON public.calls (business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.call_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    call_id UUID NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'joined', 'left', 'rejected', 'missed')),
    is_muted BOOLEAN NOT NULL DEFAULT FALSE,
    is_camera_on BOOLEAN NOT NULL DEFAULT FALSE,
    joined_at TIMESTAMPTZ,
    left_at TIMESTAMPTZ,
    UNIQUE (call_id, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_call_participants_staff
    ON public.call_participants (staff_id, call_id);

-- ==============================================================================
-- 4. OLLIE AI CONVERSATIONS & MESSAGES
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.ollie_conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'New Chat',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ollie_conversations_owner
    ON public.ollie_conversations (business_id, staff_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.ollie_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.ollie_conversations(id) ON DELETE CASCADE,
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ollie_messages_conv
    ON public.ollie_messages (conversation_id, created_at ASC);

-- ==============================================================================
-- 5. NOTIFICATIONS (ADDITIVE) & PREFERENCES
-- ==============================================================================

ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS staff_id UUID REFERENCES public.staff_records(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS action_url TEXT;

CREATE INDEX IF NOT EXISTS idx_notifications_staff_unread
    ON public.notifications (business_id, staff_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff_records(id) ON DELETE CASCADE,
    new_private_message BOOLEAN NOT NULL DEFAULT TRUE,
    new_group_message BOOLEAN NOT NULL DEFAULT TRUE,
    incoming_call BOOLEAN NOT NULL DEFAULT TRUE,
    missed_call BOOLEAN NOT NULL DEFAULT TRUE,
    ollie_alerts BOOLEAN NOT NULL DEFAULT TRUE,
    web_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    push_subscription JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (staff_id)
);

-- ==============================================================================
-- 6. P2P RETENTION POLICIES & AUDIT LOGS
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.retention_policies (
    business_id UUID PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
    p2p_retention_days INTEGER NOT NULL DEFAULT 7 CHECK (p2p_retention_days >= 1),
    cleanup_interval_days INTEGER NOT NULL DEFAULT 14 CHECK (cleanup_interval_days >= 1),
    last_cleanup_at TIMESTAMPTZ,
    next_cleanup_at TIMESTAMPTZ DEFAULT (now() + interval '14 days'),
    updated_by UUID REFERENCES public.staff_records(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.retention_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_key TEXT NOT NULL UNIQUE,
    business_id UUID REFERENCES public.businesses(id) ON DELETE SET NULL,
    status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'partial_failure', 'failed')),
    retention_days INTEGER NOT NULL DEFAULT 7,
    messages_deleted INTEGER NOT NULL DEFAULT 0,
    calls_deleted INTEGER NOT NULL DEFAULT 0,
    r2_objects_deleted INTEGER NOT NULL DEFAULT 0,
    r2_objects_failed INTEGER NOT NULL DEFAULT 0,
    failed_r2_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
    error_message TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_retention_logs_started
    ON public.retention_logs (started_at DESC);

-- ==============================================================================
-- 7. ROW LEVEL SECURITY (RLS)
-- ==============================================================================

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'storage_files', 'shop_storage_usage', 'conversations', 'conversation_members',
        'messages', 'message_reads', 'message_attachments', 'user_presence',
        'calls', 'call_participants', 'ollie_conversations', 'ollie_messages',
        'notification_preferences', 'retention_policies', 'retention_logs'
    ]
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END LOOP;
END $$;

-- Helper: check conversation membership
CREATE OR REPLACE FUNCTION private.is_conversation_member(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.conversation_members cm
        WHERE cm.conversation_id = p_conversation_id
          AND cm.staff_id = private.current_staff_id()
    );
$$;

-- Storage Files & Usage
DROP POLICY IF EXISTS storage_files_select ON public.storage_files;
CREATE POLICY storage_files_select ON public.storage_files
    FOR SELECT USING (private.is_business_member(business_id) OR private.is_super_admin());

DROP POLICY IF EXISTS storage_files_insert ON public.storage_files;
CREATE POLICY storage_files_insert ON public.storage_files
    FOR INSERT WITH CHECK (private.is_business_member(business_id) OR private.is_super_admin());

DROP POLICY IF EXISTS storage_files_update ON public.storage_files;
CREATE POLICY storage_files_update ON public.storage_files
    FOR UPDATE USING (private.is_business_member(business_id) OR private.is_super_admin());

DROP POLICY IF EXISTS shop_storage_usage_select ON public.shop_storage_usage;
CREATE POLICY shop_storage_usage_select ON public.shop_storage_usage
    FOR SELECT USING (private.is_business_member(business_id) OR private.is_super_admin());

-- Conversations (Only members can see; no blind admin override on private DMs)
DROP POLICY IF EXISTS conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations
    FOR SELECT USING (
        private.is_business_member(business_id)
        AND private.is_conversation_member(id)
    );

DROP POLICY IF EXISTS conversations_insert ON public.conversations;
CREATE POLICY conversations_insert ON public.conversations
    FOR INSERT WITH CHECK (private.is_business_member(business_id));

DROP POLICY IF EXISTS conversations_update ON public.conversations;
CREATE POLICY conversations_update ON public.conversations
    FOR UPDATE USING (
        private.is_business_member(business_id)
        AND private.is_conversation_member(id)
    );

-- Conversation Members
DROP POLICY IF EXISTS conversation_members_select ON public.conversation_members;
CREATE POLICY conversation_members_select ON public.conversation_members
    FOR SELECT USING (
        private.is_business_member(business_id)
        AND private.is_conversation_member(conversation_id)
    );

DROP POLICY IF EXISTS conversation_members_insert ON public.conversation_members;
CREATE POLICY conversation_members_insert ON public.conversation_members
    FOR INSERT WITH CHECK (private.is_business_member(business_id));

DROP POLICY IF EXISTS conversation_members_update ON public.conversation_members;
CREATE POLICY conversation_members_update ON public.conversation_members
    FOR UPDATE USING (
        private.is_business_member(business_id)
        AND (staff_id = private.current_staff_id() OR private.is_conversation_member(conversation_id))
    );

-- Messages (Strictly conversation members only)
DROP POLICY IF EXISTS messages_select ON public.messages;
CREATE POLICY messages_select ON public.messages
    FOR SELECT USING (
        private.is_business_member(business_id)
        AND private.is_conversation_member(conversation_id)
    );

DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages
    FOR INSERT WITH CHECK (
        private.is_business_member(business_id)
        AND private.is_conversation_member(conversation_id)
        AND sender_id = private.current_staff_id()
    );

DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages
    FOR UPDATE USING (
        private.is_business_member(business_id)
        AND private.is_conversation_member(conversation_id)
    );

-- Message Reads & Attachments
DROP POLICY IF EXISTS message_reads_select ON public.message_reads;
CREATE POLICY message_reads_select ON public.message_reads
    FOR SELECT USING (
        private.is_business_member(business_id)
        AND private.is_conversation_member(conversation_id)
    );

DROP POLICY IF EXISTS message_reads_upsert ON public.message_reads;
CREATE POLICY message_reads_upsert ON public.message_reads
    FOR ALL USING (
        private.is_business_member(business_id)
        AND staff_id = private.current_staff_id()
    );

DROP POLICY IF EXISTS message_attachments_select ON public.message_attachments;
CREATE POLICY message_attachments_select ON public.message_attachments
    FOR SELECT USING (
        private.is_business_member(business_id)
        AND private.is_conversation_member(conversation_id)
    );

DROP POLICY IF EXISTS message_attachments_insert ON public.message_attachments;
CREATE POLICY message_attachments_insert ON public.message_attachments
    FOR INSERT WITH CHECK (
        private.is_business_member(business_id)
        AND private.is_conversation_member(conversation_id)
    );

-- Presence & Calls
DROP POLICY IF EXISTS user_presence_select ON public.user_presence;
CREATE POLICY user_presence_select ON public.user_presence
    FOR SELECT USING (private.is_business_member(business_id));

DROP POLICY IF EXISTS user_presence_upsert ON public.user_presence;
CREATE POLICY user_presence_upsert ON public.user_presence
    FOR ALL USING (
        private.is_business_member(business_id)
        AND staff_id = private.current_staff_id()
    );

DROP POLICY IF EXISTS calls_select ON public.calls;
CREATE POLICY calls_select ON public.calls
    FOR SELECT USING (
        private.is_business_member(business_id)
        AND (
            caller_id = private.current_staff_id()
            OR EXISTS (
                SELECT 1 FROM public.call_participants cp
                WHERE cp.call_id = id AND cp.staff_id = private.current_staff_id()
            )
        )
    );

DROP POLICY IF EXISTS call_participants_select ON public.call_participants;
CREATE POLICY call_participants_select ON public.call_participants
    FOR SELECT USING (
        private.is_business_member(business_id)
        AND EXISTS (
            SELECT 1 FROM public.call_participants cp
            WHERE cp.call_id = call_id AND cp.staff_id = private.current_staff_id()
        )
    );

-- Ollie AI (Strictly owner staff_id)
DROP POLICY IF EXISTS ollie_conversations_all ON public.ollie_conversations;
CREATE POLICY ollie_conversations_all ON public.ollie_conversations
    FOR ALL USING (
        private.is_business_member(business_id)
        AND staff_id = private.current_staff_id()
    );

DROP POLICY IF EXISTS ollie_messages_all ON public.ollie_messages;
CREATE POLICY ollie_messages_all ON public.ollie_messages
    FOR ALL USING (
        private.is_business_member(business_id)
        AND EXISTS (
            SELECT 1 FROM public.ollie_conversations oc
            WHERE oc.id = conversation_id AND oc.staff_id = private.current_staff_id()
        )
    );

-- Notification Preferences
DROP POLICY IF EXISTS notification_preferences_all ON public.notification_preferences;
CREATE POLICY notification_preferences_all ON public.notification_preferences
    FOR ALL USING (
        private.is_business_member(business_id)
        AND staff_id = private.current_staff_id()
    );

-- Retention Policies & Logs (Admin only)
DROP POLICY IF EXISTS retention_policies_admin ON public.retention_policies;
CREATE POLICY retention_policies_admin ON public.retention_policies
    FOR ALL USING (private.is_business_admin(business_id) OR private.is_super_admin());

DROP POLICY IF EXISTS retention_logs_admin ON public.retention_logs;
CREATE POLICY retention_logs_admin ON public.retention_logs
    FOR SELECT USING (
        (business_id IS NOT NULL AND private.is_business_admin(business_id))
        OR private.is_super_admin()
    );

-- ==============================================================================
-- 8. REALTIME PUBLICATION (BEST EFFORT)
-- ==============================================================================
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['messages', 'conversation_members', 'user_presence', 'calls', 'call_participants', 'notifications']
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', t);
        EXCEPTION WHEN duplicate_object THEN
            NULL;
        END;
    END LOOP;
END $$;
