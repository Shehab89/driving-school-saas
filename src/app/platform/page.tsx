import Link from "next/link";
import { Flash, Shell, sp, type SearchParams } from "@/components/ui";
import { ColumnChart, StatTile } from "@/components/charts";
import { requirePage } from "@/server/auth/session";
import { platformDashboard, type AttentionItem } from "@/server/services/platform";
import { actionLabel, platformI18n } from "@/components/platform-parts";

/** The platform owner's home: money, growth, what needs attention today. */
export default async function PlatformOverview({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await requirePage("platform:view_stats");
  const { pt, date, dateTime, money } = await platformI18n();
  const { kpis: k, attention, growth, recent } = await platformDashboard();
  const eur = (c: number) => money(c);
  const arpa = k.paying ? Math.round(k.mrr_cents / k.paying) : 0;
  const conversion = k.cohort ? Math.round((k.cohort_paying / k.cohort) * 100) : null;
  const ATTN: Record<AttentionItem["kind"], (a: AttentionItem) => string> = {
    trial_ended: (a) => pt("Trial ended on {date}: choose a paid plan or extend", { date: date(a.date) }),
    trial_ending: (a) => pt("Trial ends on {date}", { date: date(a.date) }),
    past_due: () => pt("Payment is late"),
    deletion_due: (a) => pt("Closed: delete the data before {date}", { date: date(a.date) }),
    owner_not_activated: () => pt("The owner has not accepted the invitation"),
    failed_emails: (a) => pt("{count} e-mails could not be delivered this week", { count: a.count ?? 0 }),
    suspended: () => pt("Paused"),
  };
  const TAG: Record<AttentionItem["kind"], string> = { trial_ended: pt("Trial"), trial_ending: pt("Trial"), past_due: pt("Billing"), deletion_due: pt("Privacy"), owner_not_activated: pt("Owner"), failed_emails: pt("E-mail"), suspended: pt("Paused") };
  const TONE: Record<AttentionItem["kind"], string> = { trial_ended: "danger", past_due: "danger", deletion_due: "danger", trial_ending: "warning", owner_not_activated: "warning", failed_emails: "warning", suspended: "" };
  return (
    <Shell role={actor.role} title="Drivolt">
      <div className="page-title"><div><h1>{pt("Overview")}</h1><p className="muted">{pt("How the whole service is doing, and what needs you today.")}</p></div>
        <Link className="btn primary" href="/platform/schools?new=1">{pt("New school")}</Link>
      </div>
      <Flash searchParams={q} />

      <div className="kpi-grid">
        <StatTile label={pt("Monthly recurring revenue")} value={eur(k.mrr_cents)}>
          <div className="kpi-sub">{pt("{amount} a year", { amount: eur(k.mrr_cents * 12) })} · {pt("excl. BTW")}</div>
        </StatTile>
        <StatTile label={pt("Paying schools")} value={k.paying}>
          <div className="kpi-sub">{pt("Average {amount} per school", { amount: eur(arpa) })}</div>
        </StatTile>
        <StatTile label={pt("Schools on trial")} value={k.schools_trial}>
          <div className="kpi-sub">{conversion === null ? pt("Trial to paid: not enough data yet") : pt("Trial to paid: {pct}%", { pct: conversion })}</div>
        </StatTile>
        <StatTile label={pt("Late payments")} value={k.past_due}>
          <div className="kpi-sub">{pt("{count} schools left in the last 30 days", { count: k.churned_30d })}</div>
        </StatTile>
        <StatTile label={pt("Lessons given, last 30 days")} value={k.lessons_30d} delta={{ now: k.lessons_30d, prev: k.lessons_prev_30d, label: pt("vs the 30 days before") }} />
        <StatTile label={pt("Active students")} value={k.active_students}>
          <div className="kpi-sub">{pt("{count} instructors", { count: k.instructors })} · {pt("{count} lessons in the next 7 days", { count: k.upcoming_7d })}</div>
        </StatTile>
      </div>

      <div className="grid two">
        <section className="card">
          <div className="spread"><h2>{pt("Needs your attention")}</h2><span className="badge">{attention.length}</span></div>
          {attention.length === 0 ? (
            <p className="muted">{pt("Nothing right now. All schools look fine.")}</p>
          ) : (
            <ul className="attn-list">
              {attention.slice(0, 15).map((a, i) => (
                <li key={i}>
                  <span><Link href={`/platform/schools/${a.schoolId}`}><strong>{a.schoolName}</strong></Link><div className="small muted">{ATTN[a.kind](a)}</div></span>
                  <span className={`badge ${TONE[a.kind]}`}>{TAG[a.kind]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>{pt("Growth")}</h2>
          <p className="small muted">{pt("Schools using Drivolt at the end of each month")}</p>
          <ColumnChart data={growth.map((g, i) => ({ key: g.month, label: g.month.slice(5), value: g.schools, tip: `${g.month}: ${g.schools}`, highlight: i === growth.length - 1 }))} format={(v) => String(Math.round(v))} ariaLabel={pt("Growth")} height={120} labelValues="all" />
          <p className="small muted" style={{ marginTop: 14 }}>{pt("Lessons given per month")}</p>
          <ColumnChart data={growth.map((g, i) => ({ key: g.month, label: g.month.slice(5), value: g.lessons, tip: `${g.month}: ${g.lessons}`, highlight: i === growth.length - 1 }))} format={(v) => String(Math.round(v))} ariaLabel={pt("Lessons given per month")} height={120} />
        </section>
      </div>

      <div className="grid two">
        <section className="card">
          <h2>{pt("Schools")}</h2>
          <dl className="kv">
            <dt>{pt("Using Drivolt now")}</dt><dd>{k.schools_live}</dd>
            <dt>{pt("Paying")}</dt><dd>{k.schools_active}</dd>
            <dt>{pt("Paused")}</dt><dd>{k.schools_suspended}</dd>
            <dt>{pt("Closed")}</dt><dd>{k.schools_closed}</dd>
            <dt>{pt("New in the last 30 days")}</dt><dd>{k.new_schools_30d}</dd>
          </dl>
          <p><Link href="/platform/schools">{pt("All schools")} →</Link></p>
        </section>
        <section className="card">
          <div className="spread"><h2>{pt("E-mail and system")}</h2><Link href="/platform/health" className="small">{pt("System health")} →</Link></div>
          <dl className="kv">
            <dt>{pt("Sent, last 24 hours")}</dt><dd>{k.emails_sent_24h}</dd>
            <dt>{pt("Failed, last 24 hours")}</dt><dd>{k.emails_failed_24h > 0 ? <span className="badge danger">{k.emails_failed_24h}</span> : 0}</dd>
            <dt>{pt("Waiting to be sent")}</dt><dd>{k.queue}</dd>
          </dl>
          <h3 style={{ marginTop: 14 }}>{pt("Recent platform activity")}</h3>
          {recent.length === 0 ? <p className="muted small">{pt("No platform actions yet.")}</p> : (
            <ul className="attn-list">
              {recent.map((r, i) => (
                <li key={i}><span className="small">{actionLabel(r.action, pt)}{r.school_name ? ` · ${r.school_name}` : ""}<div className="muted">{r.admin_email}</div></span><span className="small muted">{dateTime(r.created_at)}</span></li>
              ))}
            </ul>
          )}
          <p><Link href="/platform/audit">{pt("Audit log")} →</Link></p>
        </section>
      </div>
    </Shell>
  );
}
