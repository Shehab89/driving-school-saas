import type { Translate } from "@/i18n";

/**
 * How a lesson is named on screen: the school's own lesson type plus the
 * number ("Dubbele les · #12"), or the plain "Lesson #12" for lessons booked
 * before schools named their types.
 */
export function lessonLabel(t: Translate, l: { lesson_number: number; lesson_name?: string | null }): string {
  return l.lesson_name ? `${l.lesson_name} · #${l.lesson_number}` : t("common.lessonNo", { number: l.lesson_number });
}
