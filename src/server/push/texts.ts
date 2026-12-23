import type { NotificationType } from "../services/notifications";
import { formatTime } from "@/lib/time";

/** Notification types that also go to the phone apps as a push message. */
export const PUSH_TYPES: NotificationType[] = [
  "lesson_reminder",
  "lesson_starting_soon",
  "instructor_lesson_soon",
  "lesson_rescheduled",
  "lesson_cancelled",
  "slot_opened",
];

type Lang = "en" | "nl" | "ar";
type Snap = { start_time?: string | Date; pickup_address?: string | null; instructor_name?: string };

const T: Record<Lang, Record<string, string>> = {
  en: {
    lesson_reminder: "Driving lesson tomorrow at {time}",
    lesson_starting_soon: "Your driving lesson starts at {time}",
    instructor_lesson_soon: "Next lesson at {time} with {student}",
    lesson_rescheduled: "Your lesson has moved to {day} {time}",
    lesson_cancelled: "Your lesson on {day} at {time} is cancelled",
    slot_opened: "An earlier lesson is free: {day} {time}. Book it before someone else does.",
    place: "Meeting point: {place}",
  },
  nl: {
    lesson_reminder: "Morgen rijles om {time}",
    lesson_starting_soon: "Je rijles begint om {time}",
    instructor_lesson_soon: "Volgende les om {time} met {student}",
    lesson_rescheduled: "Je les is verplaatst naar {day} {time}",
    lesson_cancelled: "Je les van {day} om {time} gaat niet door",
    slot_opened: "Er is een eerdere les vrij: {day} {time}. Boek hem snel.",
    place: "Ophaalplek: {place}",
  },
  ar: {
    lesson_reminder: "درس القيادة غدًا الساعة {time}",
    lesson_starting_soon: "يبدأ درس القيادة الساعة {time}",
    instructor_lesson_soon: "الدرس التالي الساعة {time} مع {student}",
    lesson_rescheduled: "تم نقل درسك إلى {day} الساعة {time}",
    lesson_cancelled: "أُلغي درسك يوم {day} الساعة {time}",
    slot_opened: "يوجد موعد درس أبكر: {day} الساعة {time}. احجزه بسرعة.",
    place: "مكان اللقاء: {place}",
  },
};

export interface PushText {
  title: string;
  body: string;
  /** Page the app opens when the message is tapped (path on the app's own server). */
  path: string;
}

/** Short phone texts in the recipient's language. Title = the school's name. */
export function pushText(type: NotificationType, payload: Record<string, unknown>, opts: { locale: string | null; timezone: string; school: string; lessonId: string | null }): PushText {
  const lang: Lang = opts.locale === "nl" || opts.locale === "ar" ? opts.locale : "en";
  const lesson = (payload.lesson ?? {}) as Snap;
  const start = lesson.start_time ? new Date(lesson.start_time) : null;
  const time = start ? formatTime(start, opts.timezone) : "";
  const day = start ? new Intl.DateTimeFormat(lang === "ar" ? "ar" : lang === "nl" ? "nl-NL" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: opts.timezone }).format(start) : "";
  const fill = (s: string) =>
    s.replace("{time}", time).replace("{day}", day).replace("{student}", String(payload.student_name ?? "")).replace("{place}", String(lesson.pickup_address ?? ""));
  const lines = [fill(T[lang][type] ?? T[lang].lesson_reminder!)];
  if ((type === "lesson_starting_soon" || type === "instructor_lesson_soon") && lesson.pickup_address) lines.push(fill(T[lang].place!));
  const path =
    type === "slot_opened" ? "/student/book"
    : type === "instructor_lesson_soon" ? (opts.lessonId ? `/lessons/${opts.lessonId}` : "/instructor")
    : opts.lessonId && type !== "lesson_cancelled" ? `/student/lessons/${opts.lessonId}` : "/student";
  return { title: opts.school, body: lines.join("\n"), path };
}
