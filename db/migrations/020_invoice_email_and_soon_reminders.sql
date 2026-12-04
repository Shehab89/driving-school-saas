-- 1. Invoices go to the student by e-mail as a PDF.
--    emailed_at: when the invoice was last e-mailed (shown on the invoice page).
ALTER TABLE invoices ADD COLUMN emailed_at timestamptz;

-- 2. A short reminder just before each lesson, to the student and to the
--    instructor ("your lesson starts in 30 minutes"). 0 = off.
ALTER TABLE school_settings
  ADD COLUMN soon_reminder_minutes integer NOT NULL DEFAULT 30 CHECK (soon_reminder_minutes BETWEEN 0 AND 180);
ALTER TABLE lessons ADD COLUMN soon_reminder_handled_at timestamptz;
-- Lessons already in the past never get one.
UPDATE lessons SET soon_reminder_handled_at = now() WHERE start_time <= now();
CREATE INDEX lessons_soon_reminder_due ON lessons(start_time) WHERE soon_reminder_handled_at IS NULL AND status IN ('scheduled','confirmed');

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'student_welcome','user_invite','lesson_booked','lesson_reminder','lesson_rescheduled',
  'lesson_cancelled','lesson_completed_payment_request','payment_succeeded',
  'payment_overdue','reschedule_request_received','handoff_requested',
  'whatsapp_link_code','feedback_received',
  'password_reset','password_changed',
  'booking_payment_request','package_payment_request','payment_failed','payment_refunded','payment_disputed',
  'slot_opened','announcement',
  'invoice_sent','lesson_starting_soon','instructor_lesson_soon'));
