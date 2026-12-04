-- (021 is used by the lesson-types work stacked on this branch.)
-- The school gets a PDF copy of every invoice it issues, for its own records
-- and its accountant. Sent to invoice_copy_email, or the school's e-mail when empty.
ALTER TABLE school_settings
  ADD COLUMN invoice_copy boolean NOT NULL DEFAULT true,
  ADD COLUMN invoice_copy_email text CHECK (invoice_copy_email IS NULL OR (length(invoice_copy_email) <= 254 AND invoice_copy_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'student_welcome','user_invite','lesson_booked','lesson_reminder','lesson_rescheduled',
  'lesson_cancelled','lesson_completed_payment_request','payment_succeeded',
  'payment_overdue','reschedule_request_received','handoff_requested',
  'whatsapp_link_code','feedback_received',
  'password_reset','password_changed',
  'booking_payment_request','package_payment_request','payment_failed','payment_refunded','payment_disputed',
  'slot_opened','announcement',
  'invoice_sent','lesson_starting_soon','instructor_lesson_soon',
  'invoice_copy'));
