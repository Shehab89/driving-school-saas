-- App-store rule (Apple 5.1.1(v), Google Play account deletion): a student who can
-- create an account in the app must also be able to delete it from the app.
-- When nothing is open the data is erased at once; otherwise the request is
-- recorded here, the school is told, and the nightly retention job finishes the
-- erasure as soon as no lesson is planned and no payment is open any more.
ALTER TABLE students ADD COLUMN deletion_requested_at timestamptz;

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
  'invoice_copy','account_deletion'));
