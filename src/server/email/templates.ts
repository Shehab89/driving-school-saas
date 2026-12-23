/**
 * Transactional e-mail templates. Plain functions returning subject/html/text;
 * every interpolated value is HTML-escaped.
 */
import { formatDate, formatMoney, formatTime, formatTimeRange, durationMinutes } from "@/lib/time";
import { readableOn } from "@/lib/color";
import type { NotificationType } from "../services/notifications";

export interface SchoolBrand {
  name: string;
  timezone: string;
  currency: string;
  locale: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  /** The school's own colour (#rrggbb) for buttons, and its logo; both optional. */
  brand_color?: string | null;
  logo_url?: string | null;
}

interface LessonSnap {
  lesson_number: number;
  /** The school's own lesson type ("Dubbele les"); missing in older snapshots. */
  lesson_name?: string | null;
  start_time: string;
  end_time: string;
  student_first_name: string;
  instructor_name: string;
  vehicle: string | null;
  price_cents?: number;
  currency?: string;
  pickup_address?: string | null;
}

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Block = { kind: "p"; text: string } | { kind: "kv"; rows: Array<[string, string]> } | { kind: "button"; label: string; url: string };

function layout(school: SchoolBrand, heading: string, blocks: Block[]): { html: string; text: string } {
  const button = school.brand_color && /^#[0-9a-f]{6}$/i.test(school.brand_color)
    ? { bg: school.brand_color, fg: readableOn(school.brand_color) }
    : { bg: "#1f6feb", fg: "#fff" };
  const logo = school.logo_url
    ? `<img src="${escapeHtml(school.logo_url)}" alt="${escapeHtml(school.name)}" style="display:block;max-height:48px;max-width:200px;margin:0 0 20px">`
    : "";
  const htmlBlocks = blocks
    .map((b) => {
      if (b.kind === "p") return `<p style="margin:0 0 16px;line-height:1.5;white-space:pre-line">${escapeHtml(b.text)}</p>`;
      if (b.kind === "kv")
        return `<table role="presentation" style="border-collapse:collapse;margin:0 0 16px">${b.rows
          .map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#555">${escapeHtml(k)}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(v)}</td></tr>`)
          .join("")}</table>`;
      return `<p style="margin:24px 0"><a href="${escapeHtml(b.url)}" style="background:${button.bg};color:${button.fg};padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block">${escapeHtml(b.label)}</a></p>`;
    })
    .join("\n");
  const footer = [school.name, school.address, school.phone, school.email].filter(Boolean).join(" · ");
  const html = `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1b1f24">
<div style="max-width:560px;margin:0 auto;padding:24px">
<div style="background:#fff;border-radius:8px;padding:28px">
${logo}<h1 style="font-size:20px;margin:0 0 20px">${escapeHtml(heading)}</h1>
${htmlBlocks}
</div>
<p style="font-size:12px;color:#6a737d;text-align:center;margin-top:16px">${escapeHtml(footer)}</p>
</div></body></html>`;
  const text = [
    heading,
    "",
    ...blocks.map((b) =>
      b.kind === "p" ? b.text : b.kind === "kv" ? b.rows.map(([k, v]) => `${k}: ${v}`).join("\n") : `${b.label}: ${b.url}`,
    ),
    "",
    "—",
    footer,
  ].join("\n\n");
  return { html, text };
}

function lessonRows(l: LessonSnap, school: SchoolBrand): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Lesson", l.lesson_name ? `${l.lesson_name} · #${l.lesson_number}` : `#${l.lesson_number}`],
    ["Date", formatDate(l.start_time, school.timezone, school.locale)],
    ["Time", formatTimeRange(l.start_time, l.end_time, school.timezone)],
    ["Instructor", l.instructor_name],
  ];
  if (l.vehicle) rows.push(["Vehicle", l.vehicle]);
  return rows;
}

/** A school's own wording: replaces the subject and/or the opening paragraph. {name} and {school} are filled in. */
export interface TemplateOverride {
  subject?: string | null;
  intro?: string | null;
}

/** Notification types a school may reword (student-facing; security e-mails stay fixed). */
export const OVERRIDABLE_TYPES: NotificationType[] = [
  "student_welcome",
  "lesson_booked",
  "lesson_reminder",
  "lesson_rescheduled",
  "lesson_cancelled",
  "lesson_completed_payment_request",
  "booking_payment_request",
  "package_payment_request",
  "payment_succeeded",
  "payment_overdue",
  "feedback_received",
  "slot_opened",
  "lesson_starting_soon",
  "invoice_sent",
];

/** The invoice an e-mail is about: summary rows and a link; the PDF itself is attached by the worker. */
export interface InvoiceExtra {
  rows: Array<[string, string]>;
  url: string;
}

export function renderEmail(
  type: NotificationType,
  payload: Record<string, unknown>,
  school: SchoolBrand,
  override?: TemplateOverride | null,
  invoice?: InvoiceExtra | null,
): Rendered {
  const lesson = payload.lesson as LessonSnap | undefined;
  const name = (lesson?.student_first_name ?? (payload.name as string | undefined) ?? "there").trim();
  const money = (cents: unknown, cur?: unknown) => formatMoney(Number(cents), String(cur ?? school.currency), school.locale);
  const custom = override && OVERRIDABLE_TYPES.includes(type) ? override : null;
  const fill = (t: string) => t.replace(/\{name\}/g, name).replace(/\{school\}/g, school.name);
  const r = (subject: string, heading: string, blocks: Block[]): Rendered => {
    if (custom?.intro) {
      const i = blocks.findIndex((b) => b.kind === "p");
      if (i >= 0) blocks = blocks.map((b, j) => (j === i ? { kind: "p", text: fill(custom.intro!) } : b));
    }
    if (invoice) {
      blocks = [
        ...blocks,
        { kind: "kv", rows: invoice.rows },
        ...(type === "invoice_copy" ? [] : [{ kind: "p" as const, text: "Your invoice is attached to this e-mail as a PDF. You can also open it in the app." }]),
      ];
    }
    return { subject: custom?.subject ? fill(custom.subject) : subject, ...layout(school, heading, blocks) };
  };

  switch (type) {
    case "student_welcome":
      return r(`Welcome to ${school.name}`, `Welcome, ${name}!`, [
        { kind: "p", text: `Your student account at ${school.name} is ready. From your dashboard you can see your level, your instructor's feedback, upcoming lessons and payments, and reschedule lessons.` },
        { kind: "button", label: "Activate my account", url: String(payload.activation_url) },
        { kind: "p", text: "This link is valid for 7 days." },
      ]);
    case "user_invite":
      return r(`You're invited to ${school.name}`, `Hi ${name}`, [
        { kind: "p", text: `You have been invited to ${school.name} as ${String(payload.role).replace("_", " ")}. Set your password to get started.` },
        { kind: "button", label: "Set my password", url: String(payload.activation_url) },
        { kind: "p", text: "This link is valid for 7 days." },
      ]);
    case "lesson_booked":
      return r(`Lesson booked: ${formatDate(lesson!.start_time, school.timezone, school.locale)}`, "Your lesson is booked", [
        { kind: "p", text: `Hi ${name}, your driving lesson has been booked.` },
        { kind: "kv", rows: lessonRows(lesson!, school) },
      ]);
    case "lesson_reminder":
      return r(`Reminder: driving lesson ${formatDate(lesson!.start_time, school.timezone, school.locale)}`, "See you soon!", [
        { kind: "p", text: `Hi ${name}, this is a reminder of your upcoming driving lesson.` },
        { kind: "kv", rows: lessonRows(lesson!, school) },
        { kind: "p", text: "Please bring your ID/learner permit." },
      ]);
    case "lesson_starting_soon": {
      const mins = Math.max(1, Math.round((new Date(lesson!.start_time).getTime() - Date.now()) / 60000));
      return r(`Your driving lesson starts in ${mins} minutes`, "Your lesson starts soon", [
        { kind: "p", text: `Hi ${name}, your driving lesson starts at ${formatTime(lesson!.start_time, school.timezone)}.` },
        { kind: "kv", rows: [...lessonRows(lesson!, school), ...(lesson!.pickup_address ? [["Meeting place", lesson!.pickup_address] as [string, string]] : [])] },
        { kind: "p", text: "Please bring your ID/learner permit. Running late? Let your instructor know." },
      ]);
    }
    case "instructor_lesson_soon": {
      const mins = Math.max(1, Math.round((new Date(lesson!.start_time).getTime() - Date.now()) / 60000));
      const who = String(payload.student_name ?? lesson!.student_first_name);
      return r(`In ${mins} min: lesson with ${who}`, "Your next lesson", [
        { kind: "kv", rows: [
          ["Student", who],
          ["Time", formatTimeRange(lesson!.start_time, lesson!.end_time, school.timezone)],
          ...(lesson!.pickup_address ? [["Meeting place", lesson!.pickup_address] as [string, string]] : []),
          ...(payload.student_phone ? [["Phone", String(payload.student_phone)] as [string, string]] : []),
          ...(lesson!.vehicle ? [["Vehicle", lesson!.vehicle] as [string, string]] : []),
        ] },
        { kind: "p", text: "You can switch these e-mails off in your profile in the instructor app." },
      ]);
    }
    case "invoice_copy":
      return r(`Copy of invoice ${String(payload.invoice_number ?? "")} – ${String(payload.student_name ?? "")}`, "Invoice copy for your records", [
        { kind: "p", text: `Invoice ${String(payload.invoice_number ?? "")} for ${String(payload.student_name ?? "")} was issued. Your copy is attached as a PDF. All invoices are also under Bookkeeping in the portal.` },
      ]);
    case "account_deletion": {
      const who = `${String(payload.student_name ?? "")} (${String(payload.student_number ?? "")})`;
      return payload.erased
        ? r(`${who} deleted their account`, "A student deleted their account", [
            { kind: "p", text: `${who} deleted their account in the student app. Their personal data has been erased; lessons, invoices and payments stay without their name (invoices keep the billed name, as tax law requires).` },
            { kind: "p", text: "You don't need to do anything." },
          ])
        : r(`${who} asked to delete their account`, "A student asked to delete their account", [
            { kind: "p", text: `${who} asked in the student app to delete their account. It can't be erased yet because something is still open:` },
            { kind: "kv", rows: [["Planned lessons", String(payload.upcoming ?? 0)], ["Open payments", String(payload.open_payments ?? 0)]] },
            { kind: "p", text: "Cancel or finish the planned lessons and settle the open payments. The account is then erased automatically the next night. The law gives you one month to handle this request." },
            ...(payload.url ? [{ kind: "button" as const, label: "Open the student", url: String(payload.url) }] : []),
          ]);
    }
    case "invoice_sent":
      return r(`Invoice ${String(payload.invoice_number ?? "")} – ${school.name}`, "Your invoice", [
        { kind: "p", text: `Hi ${name}, here is your invoice from ${school.name}.` },
        ...(payload.pay_url ? [{ kind: "button" as const, label: "Pay online", url: String(payload.pay_url) }] : []),
      ]);
    case "lesson_rescheduled": {
      const prev = payload.previous as { start_time: string; end_time: string } | undefined;
      return r("Your lesson has been rescheduled", "New lesson time", [
        { kind: "p", text: `Hi ${name}, your lesson has been moved.` },
        ...(prev ? [{ kind: "kv" as const, rows: [["Previous", `${formatDate(prev.start_time, school.timezone, school.locale)} ${formatTimeRange(prev.start_time, prev.end_time, school.timezone)}`]] as Array<[string, string]> }] : []),
        { kind: "kv", rows: lessonRows(lesson!, school) },
      ]);
    }
    case "lesson_cancelled":
      return r("Your lesson has been cancelled", "Lesson cancelled", [
        { kind: "p", text: `Hi ${name}, the following lesson has been cancelled${payload.reason ? `: ${String(payload.reason)}` : "."}` },
        { kind: "kv", rows: lessonRows(lesson!, school) },
        { kind: "p", text: "Contact us or use your dashboard to book a new lesson." },
      ]);
    case "slot_opened":
      return r(`An earlier lesson time is free: ${formatDate(lesson!.start_time, school.timezone, school.locale)}`, "An earlier time just opened up", [
        { kind: "p", text: `Hi ${name}, you asked us to tell you when an earlier lesson time opens. This one just became free:` },
        { kind: "kv", rows: [["Date", formatDate(lesson!.start_time, school.timezone, school.locale)], ["Time", formatTimeRange(lesson!.start_time, lesson!.end_time, school.timezone)], ["Instructor", lesson!.instructor_name]] },
        { kind: "button", label: "Book it", url: String(payload.book_url) },
        { kind: "p", text: "A few students got this message; whoever books first gets the time. You can switch these messages off in the app under Book." },
      ]);
    case "announcement": {
      const paragraphs = String(payload.body ?? "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
      return r(`${String(payload.subject)} – ${school.name}`, String(payload.subject), [
        { kind: "p", text: `Hi ${name},` },
        ...paragraphs.map((text) => ({ kind: "p" as const, text })),
      ]);
    }
    case "lesson_completed_payment_request": {
      const amount = money(payload.amount_cents, payload.currency);
      const due = formatDate(`${String(payload.due_date)}T12:00:00Z`, school.timezone, school.locale);
      if (payload.is_cancellation_fee) {
        return r(`Late cancellation fee – ${amount}`, "Late cancellation fee", [
          { kind: "p", text: `Hi ${name}, a late cancellation fee applies to your recently cancelled lesson.` },
          { kind: "kv", rows: [["Amount due", amount], ["Pay before", due], ["Reference", `Invoice ${String(payload.invoice_number)}`]] },
          { kind: "button", label: "Pay now", url: String(payload.pay_url) },
        ]);
      }
      if (payload.price_updated) {
        return r(`Updated amount – ${amount} due`, "Updated payment request", [
          { kind: "p", text: `Hi ${name}, the price of your driving lesson has been updated. This replaces the earlier payment request.` },
          { kind: "kv", rows: [...lessonRows(lesson!, school), ["Amount due", amount], ["Pay before", due], ["Invoice", String(payload.invoice_number)]] },
          { kind: "button", label: `Pay ${amount}`, url: String(payload.pay_url) },
        ]);
      }
      return r(`Lesson completed – ${amount} due`, "Thanks for your lesson!", [
        { kind: "p", text: `Hi ${name}, your driving lesson on ${formatDate(lesson!.start_time, school.timezone, school.locale)} has been completed.` },
        { kind: "kv", rows: [...lessonRows(lesson!, school), ["Duration", `${durationMinutes(lesson!.start_time, lesson!.end_time)} min`], ["Amount due", amount], ["Pay before", due], ["Invoice", String(payload.invoice_number)]] },
        { kind: "button", label: `Pay ${amount}`, url: String(payload.pay_url) },
        { kind: "p", text: "Payments are processed securely by our payment provider. We never see your card details." },
      ]);
    }
    case "payment_succeeded":
      return r(`Payment received – ${money(payload.amount_cents, payload.currency)}`, "Payment received", [
        { kind: "p", text: `Thank you! We received your payment of ${money(payload.amount_cents, payload.currency)}.` },
        { kind: "kv", rows: [["Reference", String(payload.reference ?? "")]] },
      ]);
    case "payment_overdue":
      return r(`Payment overdue – ${money(payload.amount_cents, payload.currency)}`, "Payment reminder", [
        { kind: "p", text: `Hi ${name}, we have not yet received payment of ${money(payload.amount_cents, payload.currency)} (due ${formatDate(`${String(payload.due_date)}T12:00:00Z`, school.timezone, school.locale)}).` },
        { kind: "button", label: "Pay now", url: String(payload.pay_url) },
        { kind: "p", text: "If you already paid, please ignore this message." },
      ]);
    case "reschedule_request_received":
      return r("We received your reschedule request", "Reschedule request received", [
        { kind: "p", text: `Hi ${name}, we received your request to move lesson #${lesson?.lesson_number}. The school will confirm shortly.` },
        { kind: "kv", rows: [["Requested time", `${formatDate(String(payload.requested_start), school.timezone, school.locale)} ${formatTimeRange(String(payload.requested_start), String(payload.requested_end), school.timezone)}`]] },
      ]);
    case "handoff_requested":
      return r(`WhatsApp: ${String(payload.contact ?? "a contact")} needs help`, "A WhatsApp conversation needs you", [
        { kind: "p", text: `The assistant handed a conversation to the team. Reason: ${String(payload.reason ?? "not given")}` },
        { kind: "kv", rows: [["Contact", String(payload.contact ?? "")], ["Last message", String(payload.last_message ?? "")]] },
        { kind: "button", label: "Open inbox", url: String(payload.inbox_url) },
      ]);
    case "feedback_received":
      return r(`New feedback from ${lesson?.instructor_name ?? "your instructor"}`, "New feedback on your lesson", [
        { kind: "p", text: `Hi ${name}, your instructor wrote feedback on lesson #${lesson?.lesson_number} (${lesson ? formatDate(lesson.start_time, school.timezone, school.locale) : ""}).` },
        ...(payload.next_focus ? [{ kind: "kv" as const, rows: [["Next lesson focus", String(payload.next_focus)]] as Array<[string, string]> }] : []),
        { kind: "button", label: "Read it in the app", url: String(payload.app_url ?? "") },
      ]);
    case "password_reset":
      return r(`${school.name}: reset your password`, "Reset your password", [
        { kind: "p", text: "We received a request to reset the password of your account. Click the button to choose a new password." },
        ...(payload.school_slug ? [{ kind: "kv" as const, rows: [["School ID", String(payload.school_slug)]] as Array<[string, string]> }] : []),
        { kind: "button", label: "Choose a new password", url: String(payload.reset_url) },
        { kind: "p", text: "This link is valid for 1 hour and can be used once. If you did not ask for this, you can ignore this e-mail; your password stays the same." },
      ]);
    case "password_changed":
      return r(`${school.name}: your password was changed`, "Your password was changed", [
        { kind: "p", text: "The password of your account was just changed, and you were signed out on other devices." },
        { kind: "p", text: `If this wasn't you, reset your password straight away and contact ${school.name}.` },
      ]);
    case "booking_payment_request": {
      const amount = money(payload.amount_cents, payload.currency);
      const due = formatDate(`${String(payload.due_date)}T12:00:00Z`, school.timezone, school.locale);
      return r(`Please pay for your lesson – ${amount}`, "Your lesson is booked – payment in advance", [
        { kind: "p", text: `Hi ${name}, ${school.name} asks for payment before the lesson.` },
        { kind: "kv", rows: [...lessonRows(lesson!, school), ["Amount due", amount], ["Pay before", due], ["Invoice", String(payload.invoice_number)]] },
        { kind: "button", label: `Pay ${amount}`, url: String(payload.pay_url) },
        { kind: "p", text: "If you cancel within the school's cancellation policy, an unpaid invoice is cancelled automatically." },
      ]);
    }
    case "package_payment_request": {
      const amount = money(payload.amount_cents, payload.currency);
      return r(`${String(payload.package_name)} – ${amount}`, "Your lesson package", [
        { kind: "p", text: `Hi ${name}, here is the payment request for your lesson package. The lessons are added to your account as soon as the payment is confirmed.` },
        { kind: "kv", rows: [["Package", String(payload.package_name)], ["Lessons", String(payload.lesson_count)], ["Amount", amount], ["Invoice", String(payload.invoice_number)]] },
        { kind: "button", label: `Pay ${amount}`, url: String(payload.pay_url) },
      ]);
    }
    case "payment_failed":
      return r(`Payment not completed – ${money(payload.amount_cents, payload.currency)}`, "Your payment did not go through", [
        { kind: "p", text: `Hi ${name}, your payment of ${money(payload.amount_cents, payload.currency)} (${String(payload.reference ?? "")}) did not go through. No money was taken.` },
        { kind: "button", label: "Try again", url: String(payload.pay_url) },
      ]);
    case "payment_refunded":
      return r(`Refund – ${money(payload.amount_cents, payload.currency)}`, "Your payment was refunded", [
        { kind: "p", text: `Hi ${name}, ${school.name} refunded ${money(payload.amount_cents, payload.currency)} (${String(payload.reference ?? "")}). Depending on your bank it can take a few working days to appear.` },
      ]);
    case "payment_disputed":
      return r(`Payment disputed – ${money(payload.amount_cents, payload.currency)}`, "A payment was disputed", [
        { kind: "p", text: `A customer disputed a payment of ${money(payload.amount_cents, payload.currency)} (${String(payload.reference ?? "")}) with their bank. Respond to the dispute in your Stripe dashboard; the payment is marked "disputed" until the bank decides.` },
      ]);
    case "whatsapp_link_code":
      return r(`${school.name}: your verification code`, "Verification code", [
        { kind: "p", text: `Someone asked to link a WhatsApp number to your student account. If this was you, reply in WhatsApp with this code:` },
        { kind: "kv", rows: [["Code", String(payload.code)]] },
        { kind: "p", text: "The code is valid for 15 minutes. If this wasn't you, ignore this e-mail." },
      ]);
  }
}
