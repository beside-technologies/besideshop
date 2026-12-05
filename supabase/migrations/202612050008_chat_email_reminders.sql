-- BesideShop Phase 15: Unanswered Staff Chat Reminder Tracking
-- Tracks whether a 12-hour unanswered-message email reminder has already been sent for a staff message
-- so the hourly send-unread-chat-reminders Edge Function is strictly idempotent and never double-sends.

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS reminder_email_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_messages_unread_staff_reminders
  ON public.messages (created_at)
  WHERE sender_is_staff = true AND reminder_email_sent_at IS NULL;
