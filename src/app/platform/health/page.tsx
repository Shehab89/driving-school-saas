import { Shell } from "@/components/ui";
import { requirePage } from "@/server/auth/session";
import { platformHealth } from "@/server/services/platform";
import { platformI18n } from "@/components/platform-parts";

export const dynamic = "force-dynamic";

function bytes(n: string | number) {
  const v = Number(n);
  return v > 1e9 ? `${(v / 1e9).toFixed(1)} GB` : v > 1e6 ? `${(v / 1e6).toFixed(1)} MB` : `${Math.round(v / 1e3)} kB`;
}

/** A status page for the people who run Drivolt: database, background jobs, e-mail queue, set-up. */
export default async function PlatformHealthPage() {
  const actor = await requirePage("platform:view_stats");
  const { pt, dateTime } = await platformI18n();
  const h = await platformHealth();
  const failed24 = h.outbox.filter((o) => o.status === "failed").reduce((a, o) => a + o.n, 0);
  const queueOld = h.queue.oldest ? Date.now() - new Date(h.queue.oldest).getTime() > 10 * 60_000 : false;
  const checks = [
    { label: pt("Database"), ok: h.dbMs < 500 ? "ok" : "warn", detail: pt("answers in {ms} ms", { ms: h.dbMs }) },
    { label: pt("Background jobs (reminders, e-mails)"), ok: h.schedulerAlive ? "ok" : "bad", detail: h.lastBeat ? pt("last run {date}", { date: dateTime(h.lastBeat) }) : pt("never ran") },
    { label: pt("E-mail queue"), ok: queueOld ? "warn" : "ok", detail: pt("{count} waiting", { count: h.queue.due }) },
    { label: pt("Failed messages, last 24 hours"), ok: failed24 === 0 ? "ok" : failed24 < 5 ? "warn" : "bad", detail: String(failed24) },
  ];
  const allOk = checks.every((c) => c.ok === "ok");
  const CONFIG: Record<string, string> = {
    app_url: pt("Public address (https)"),
    email: pt("E-mail sending (Resend)"),
    email_from: pt("Sender address"),
    operator: pt("Company details on the privacy page"),
    stripe: pt("Online payments (Stripe)"),
    push: pt("Phone notifications"),
    whatsapp: pt("WhatsApp"),
    scheduler: pt("Built-in job scheduler"),
  };
  return (
    <Shell role={actor.role} title="Drivolt">
      <div className="page-title"><div><h1>{pt("System health")}</h1><p className="muted">{allOk ? pt("All systems are working.") : pt("Something needs a look, see below.")}</p></div></div>
      <div className="grid two">
        <section className="card">
          <h2>{pt("Status")}</h2>
          {checks.map((c) => (
            <div key={c.label} className="status-row"><span className={`status-dot ${c.ok}`} /><span className="grow">{c.label}</span><span className="small muted">{c.detail}</span></div>
          ))}
        </section>
        <section className="card">
          <h2>{pt("Set-up")}</h2>
          {h.config.map((c) => (
            <div key={c.key} className="status-row"><span className={`status-dot ${c.ok ? "ok" : c.key === "stripe" || c.key === "push" || c.key === "whatsapp" ? "" : "warn"}`} /><span className="grow">{CONFIG[c.key] ?? c.key}</span><span className="small muted" dir="ltr">{c.ok ? pt("ready") : pt("not set up")}{c.detail ? ` · ${c.detail}` : ""}</span></div>
          ))}
          <p className="small muted">{pt("Grey items are optional.")}</p>
        </section>
      </div>
      <section className="card table-wrap">
        <h2>{pt("Background jobs")}</h2>
        {h.jobs.length === 0 ? <p className="muted">{pt("No job has run yet. They start about 15 seconds after the server starts.")}</p> : (
          <table>
            <thead><tr><th>{pt("Job")}</th><th>{pt("Last run")}</th><th>{pt("Took")}</th><th>{pt("Runs")}</th><th>{pt("Failures")}</th><th>{pt("Last error")}</th></tr></thead>
            <tbody>{h.jobs.map((j) => (
              <tr key={j.name}><td><span className={`status-dot ${j.last_error ? "bad" : "ok"}`} /> {j.name}</td><td className="small">{dateTime(j.last_run_at)}</td><td className="small">{j.last_ms ?? "—"} ms</td><td>{j.runs}</td><td>{j.failures}</td><td className="small">{j.last_error ?? ""}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
      <div className="grid two">
        <section className="card">
          <h2>{pt("Messages, last 24 hours")}</h2>
          {h.outbox.length === 0 ? <p className="muted">{pt("None.")}</p> : (
            <div className="table-wrap"><table><tbody>{h.outbox.map((o, i) => <tr key={i}><td>{o.channel}</td><td>{o.status}</td><td className="num">{o.n}</td></tr>)}</tbody></table></div>
          )}
          <h3>{pt("Latest failures")}</h3>
          {h.failures.length === 0 ? <p className="muted">{pt("None.")}</p> : (
            <div className="table-wrap"><table><tbody>{h.failures.map((f, i) => <tr key={i}><td className="small">{dateTime(f.created_at)}</td><td>{f.school_name ?? "Drivolt"}</td><td>{f.type}</td><td className="small">{f.last_error}</td></tr>)}</tbody></table></div>
          )}
        </section>
        <section className="card">
          <h2>{pt("Server and database")}</h2>
          <dl className="kv">
            <dt>{pt("App version")}</dt><dd dir="ltr" style={{ overflowWrap: "anywhere" }}>{h.app.version ?? "—"}{h.app.branch ? ` (${h.app.branch})` : ""}</dd>
            <dt>{pt("Environment")}</dt><dd dir="ltr">{h.app.environment ?? "—"}</dd>
            <dt>{pt("Running for")}</dt><dd>{pt("{hours} hours", { hours: (h.app.uptimeS / 3600).toFixed(1) })}</dd>
            <dt>{pt("Memory used")}</dt><dd>{h.app.memoryMb} MB</dd>
            <dt>{pt("Database size")}</dt><dd>{bytes(h.db.size_bytes)}</dd>
            <dt>{pt("Database connections")}</dt><dd>{h.db.connections}</dd>
            <dt>{pt("Database updates applied")}</dt><dd dir="ltr" style={{ overflowWrap: "anywhere" }}>{h.db.migrations} · {h.db.last_migration}</dd>
            <dt>PostgreSQL / Node</dt><dd dir="ltr" style={{ overflowWrap: "anywhere" }}>{h.db.version.split(" ")[0]} / {h.app.node}</dd>
          </dl>
          <h3>{pt("Largest tables")}</h3>
          <div className="table-wrap"><table><tbody>{h.tables.map((t) => <tr key={t.name}><td dir="ltr">{t.name}</td><td className="num">{Math.max(0, Number(t.rows))}</td><td className="num">{bytes(t.size_bytes)}</td></tr>)}</tbody></table></div>
        </section>
      </div>
    </Shell>
  );
}
