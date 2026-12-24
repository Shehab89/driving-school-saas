import Link from "next/link";
import type { PortalTranslate } from "@/i18n/portal";
import { getI18n } from "@/i18n/server";
import { portalTranslator } from "@/i18n/portal";
import { formatDate, formatDateTime, formatMoney } from "@/lib/time";
import { dateFieldLabels } from "./date-field-labels";
import { healthBand } from "@/server/services/platform";

const TZ = "Europe/Amsterdam";

/** Translations and formatting in the admin's own language, for the platform console. */
export async function platformI18n() {
  const { locale, t } = await getI18n();
  const pt = portalTranslator(locale);
  return {
    pt,
    locale,
    dateLabels: dateFieldLabels(t),
    date: (d: Date | string | null) => (d ? formatDate(d, TZ, locale) : "—"),
    dateTime: (d: Date | string | null) => (d ? formatDateTime(d, TZ, locale) : "—"),
    money: (cents: number, currency = "EUR") => formatMoney(cents, currency, locale),
  };
}

/** Readable names for what was done, in the audit log and activity lists. */
export function actionLabel(action: string, pt: PortalTranslate): string {
  const L: Record<string, string> = {
    "school.created": pt("School created"),
    "school.status_changed": pt("School status changed"),
    "school.profile_updated": pt("School details changed"),
    "subscription.changed": pt("Plan changed"),
    "subscription.trial_extended": pt("Trial extended"),
    "subscription.paid_until_set": pt("Paid-until date set"),
    "plan.created": pt("Plan created"),
    "plan.updated": pt("Plan changed"),
    "platform.settings_updated": pt("Platform settings changed"),
    "platform.admin_invited": pt("Platform admin invited"),
    "platform.admin_disabled": pt("Platform admin turned off"),
    "platform.admin_enabled": pt("Platform admin turned on"),
    "platform.admin_signed_out": pt("Signed out everywhere"),
    "platform.note_added": pt("Note added"),
    "platform.note_pinned": pt("Note pinned"),
    "platform.note_deleted": pt("Note deleted"),
    "support.viewed": pt("Support view opened"),
    "support.owner_reset_sent": pt("Owner sent a password link"),
    "support.owner_invite_resent": pt("Owner invitation sent again"),
    "support.mfa_reset": pt("Two-step sign-in reset"),
    "support.export_downloaded": pt("School data downloaded"),
    "user.mfa_enabled": pt("Two-step sign-in turned on"),
    "user.mfa_disabled": pt("Two-step sign-in turned off"),
    "user.mfa_recovery_code_used": pt("Recovery code used"),
    "user.mfa_recovery_codes_renewed": pt("New recovery codes made"),
  };
  return L[action] ?? action;
}

export function HealthPill({ score, pt }: { score: number; pt: PortalTranslate }) {
  const band = healthBand(score);
  const label = band === "good" ? pt("Healthy") : band === "watch" ? pt("Watch") : pt("At risk");
  return <span className={`health-pill ${band}`} title={pt("Health score {score} of 100", { score })}>{label} · {score}</span>;
}

export function schoolStatusLabel(status: string, pt: PortalTranslate): string {
  return ({ trial: pt("Trial"), active: pt("Active"), suspended: pt("Paused"), closed: pt("Closed") } as Record<string, string>)[status] ?? status;
}

export function subStatusLabel(status: string | null, pt: PortalTranslate): string {
  if (!status) return pt("No plan");
  return ({ trialing: pt("Trial"), active: pt("Paying"), past_due: pt("Payment late"), cancelled: pt("Stopped") } as Record<string, string>)[status] ?? status;
}

export function SchoolStatusBadge({ status, pt }: { status: string; pt: PortalTranslate }) {
  const tone = status === "active" ? "success" : status === "trial" ? "info" : status === "suspended" ? "warning" : "";
  return <span className={`badge ${tone}`}>{schoolStatusLabel(status, pt)}</span>;
}

/** Tabs inside a section (links, so every view has its own address). */
export function SubNav({ items, current }: { items: Array<{ href: string; label: string; key: string }>; current: string }) {
  return (
    <nav className="subnav">
      {items.map((i) => <Link key={i.key} href={i.href} className={i.key === current ? "on" : undefined}>{i.label}</Link>)}
    </nav>
  );
}
