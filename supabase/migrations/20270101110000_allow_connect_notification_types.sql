-- Allow OURSELL Connect voice/video call and chat notification types so
-- rpc_connect_start_call no longer fails with CHECK violation (23514) and
-- falls through to the misleading SUPABASE_SERVICE_ROLE_KEY error.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'LOW_STOCK', 'PLAN_LIMIT', 'SYNC', 'SUPPORT', 'ORDER', 'SYSTEM',
    'INCOMING_VOICE_CALL', 'INCOMING_VIDEO_CALL', 'MISSED_CALL',
    'GROUP_ADDED', 'GROUP_MESSAGE', 'PRIVATE_MESSAGE', 'OLLIE_ALERT'
  ));
