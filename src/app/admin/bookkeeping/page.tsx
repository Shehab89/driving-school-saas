import Link from "next/link";
import { DateTime } from "luxon";
import { withTenant } from "@/lib/db";
import { Badge, Flash, sp, type SearchParams } from "@/components/ui";
import { DateField } from "@/components/date-field";
import { dateFieldLabels } from "@/components/date-field-labels";
import { requireSchoolPage } from "@/server/auth/session";
import { schoolI18n } from "@/server/school";
import { parseRange } from "@/server/services/reports";
import { ledgerSummary, openReceivables, salesJournal } from "@/server/services/bookkeeping";
import { ptKey } from "@/i18n/portal";

export const metadata = { title: "Bookkeeping" };

const STATUS: Record<string, [string, string]> = {
  open: [ptKey("Open"), "pending"],
  overdue: [ptKey("Overdue"), "overdue"],
  paid: [ptKey("Paid"), "paid"],
  void: [ptKey("Cancelled"), "cancelled"],
  refunded: [ptKey("Refunded"), "refunded"],
};
const METHOD: Record<string, string> = {
  online: ptKey("Online (iDEAL / card)"),
  stripe: ptKey("Online (iDEAL / card)"),
  cash: ptKey("Cash"),
  pin: ptKey("PIN"),
  bank_transfer: ptKey("Bank transfer"),
  other: ptKey("Other"),
};

/**
 * The school's books for a period: every invoice it issued (with the PDF),
 * turnover and VAT per rate for the VAT return, what came in and how, and
 * what students still owe. Downloads for the accountant: the sales journal
 * (CSV for Moneybird / e-Boekhouden / Exact), the customer list, and all
 * invoice PDFs of the period in one ZIP.
 */
export default async function BookkeepingPage({ searchParams }: { searchParams: SearchParams }) {
  const q = await sp(searchParams);
  const actor = await requireSchoolPage("payments:read_all");
  const { school, f, pt, t, locale } = await schoolI18n(actor.schoolId);
  const today = DateTime.now().setZone(school.timezone);
  const presets: Array<[string, DateTime, DateTime]> = [
    [pt("This month"), today.startOf("month"), today.endOf("month")],
    [pt("Last month"), today.minus({ months: 1 }).startOf("month"), today.minus({ months: 1 }).endOf("month")],
    [pt("This quarter"), today.startOf("quarter"), today.endOf("quarter")],
    [pt("Last quarter"), today.minus({ quarters: 1 }).startOf("quarter"), today.minus({ quarters: 1 }).endOf("quarter")],
    [pt("This year"), today.startOf("year"), today.endOf("year")],
  ];
  let range;
  let error: string | null = null;
  try {
    range = parseRange(q.from ?? today.startOf("quarter").toISODate()!, q.to ?? today.endOf("quarter").toISODate()!, school.timezone);
  } catch {
    error = pt("Please choose a valid period (at most a year).");
    range = parseRange(today.startOf("quarter").toISODate()!, today.endOf("quarter").toISODate()!, school.timezone);
  }
  const d = await withTenant(actor.schoolId, async (tx) => ({ rows: await salesJournal(tx, range), open: await openReceivables(tx) }));
  const s = ledgerSummary(d.rows);
  const money = (c: number) => f.money(c, school.currency);
  const qs = `from=${range.from}&to=${range.to}`;
  const pct = (bps: number) => `${f.number(bps / 100)}%`;

  return (
    <>
      <div className="page-title">
        <div>
          <h1>{pt("Bookkeeping")}</h1>
          <p>{pt("Every invoice you issued, your turnover and VAT, and what students still owe. Hand the downloads to your accountant.")}</p>
        </div>
      </div>
      <Flash searchParams={q} />
      {error && <div className="flash error" role="alert">{error}</div>}

      <form className="filters card" style={{ padding: 14 }}>
        <div className="field"><label htmlFor="from">{pt("From")}</label><DateField id="from" name="from" defaultValue={range.from} locale={locale} labels={dateFieldLabels(t)} /></div>
        <div className="field"><label htmlFor="to">{pt("Until")}</label><DateField id="to" name="to" defaultValue={range.to} locale={locale} labels={dateFieldLabels(t)} /></div>
        <button className="primary">{pt("Show")}</button>
        <div className="chips" style={{ display: "flex", gap: 6, flexWrap: "wrap", width: "100%" }}>
          {presets.map(([label, a, b]) => {
            const on = a.toISODate() === range.from && b.toISODate() === range.to;
            return <Link key={label} className="chip" aria-current={on ? "true" : undefined} href={`/admin/bookkeeping?from=${a.toISODate()}&to=${b.toISODate()}`}>{label}</Link>;
          })}
        </div>
      </form>

      <div className="grid four stat-grid">
        <div className="card stat"><div className="label">{pt("Turnover excl. VAT")}</div><div className="value">{money(s.net_cents)}</div><div className="small muted">{pt("{n} invoices", { n: s.count })}</div></div>
        <div className="card stat"><div className="label">{pt("VAT charged")}</div><div className="value">{money(s.vat_cents)}</div><div className="small muted">{pt("For your VAT return")}</div></div>
        <div className="card stat"><div className="label">{pt("Received")}</div><div className="value">{money(s.paid_cents)}</div></div>
        <div className="card stat"><div className="label">{pt("Still open")}</div><div className="value">{money(s.open_cents)}</div><div className="small muted">{pt("Of the invoices in this period")}</div></div>
      </div>

      <div className="grid-2" style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))" }}>
        <section className="card">
          <h2>{pt("VAT per rate")}</h2>
          <p className="small muted">{pt("The numbers for your VAT return (btw-aangifte), section 1.")}</p>
          <table>
            <thead><tr><th>{pt("Rate")}</th><th style={{ textAlign: "end" }}>{pt("Turnover excl. VAT")}</th><th style={{ textAlign: "end" }}>{pt("VAT")}</th></tr></thead>
            <tbody>
              {s.byRate.map((r) => <tr key={r.vat_rate_bps}><td>{pct(r.vat_rate_bps)}</td><td className="num" style={{ textAlign: "end" }}>{money(r.net_cents)}</td><td className="num" style={{ textAlign: "end" }}>{money(r.vat_cents)}</td></tr>)}
              {s.byRate.length === 0 && <tr><td colSpan={3} className="muted">{pt("No invoices in this period.")}</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>{pt("How it was paid")}</h2>
          <table>
            <tbody>
              {s.byMethod.map((m) => <tr key={m.method}><td>{pt(METHOD[m.method] ?? m.method)}</td><td className="small muted">{pt("{n} invoices", { n: m.count })}</td><td className="num" style={{ textAlign: "end" }}>{money(m.gross_cents)}</td></tr>)}
              {s.byMethod.length === 0 && <tr><td className="muted">{pt("Nothing paid yet in this period.")}</td></tr>}
            </tbody>
          </table>
          <p className="small" style={{ marginTop: 10 }}>
            <strong>{pt("Students owe you today")}: {money(d.open.gross_cents)}</strong> ({pt("{n} invoices", { n: d.open.count })}
            {d.open.overdue_count > 0 ? <>, <span style={{ color: "var(--danger)" }}>{pt("{n} overdue", { n: d.open.overdue_count })}: {money(d.open.overdue_cents)}</span></> : null})
            {" · "}<Link href="/admin/payments?status=open">{pt("See open payments")}</Link>
          </p>
        </section>
      </div>

      <section className="card" id="downloads">
        <h2>{pt("For your accountant")}</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="btn primary" href={`/api/reports/invoices-zip?${qs}`}>{pt("All invoice PDFs (ZIP)")} ↓</a>
          <a className="btn" href={`/api/reports/bookkeeping?kind=journal&${qs}`}>{pt("Invoices (sales journal)")} ↓</a>
          <a className="btn" href={`/api/reports/bookkeeping?kind=customers&${qs}`}>{pt("Customers")} ↓</a>
          <a className="btn ghost" href={`/api/reports/bookkeeping?kind=journal&format=en&${qs}`}>{pt("Invoices, international CSV")} ↓</a>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>{pt("Files for Moneybird, e-Boekhouden, Exact or your accountant. Import the customers first, then the invoices.")}</p>
      </section>

      <section className="card table-card">
        <h2>{pt("Invoices")} <span className="muted small">({d.rows.length})</span></h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{pt("Number")}</th><th>{pt("Date")}</th><th>{pt("Student")}</th><th style={{ textAlign: "end" }}>{pt("Excl. VAT")}</th><th style={{ textAlign: "end" }}>{pt("VAT")}</th><th style={{ textAlign: "end" }}>{pt("Total")}</th><th>{pt("Status")}</th><th></th></tr></thead>
            <tbody>
              {d.rows.map((r) => {
                const [label, tone] = STATUS[r.status] ?? [r.status, r.status];
                return (
                  <tr key={r.id}>
                    <td><Link href={`/invoices/${r.id}`} dir="ltr">{r.invoice_number}</Link></td>
                    <td className="num">{f.isoDate(r.invoice_date)}</td>
                    <td>{r.customer_name}</td>
                    <td className="num" style={{ textAlign: "end" }}>{money(r.net_cents)}</td>
                    <td className="num" style={{ textAlign: "end" }}>{money(r.vat_cents)}</td>
                    <td className="num" style={{ textAlign: "end" }}><strong>{money(r.gross_cents)}</strong></td>
                    <td><Badge value={tone} label={pt(label)} />{r.status === "paid" && r.method ? <div className="small muted">{pt(METHOD[r.method] ?? r.method)}</div> : null}</td>
                    <td><a className="btn sm ghost" href={`/api/invoices/${r.id}/pdf`} download>PDF</a></td>
                  </tr>
                );
              })}
              {d.rows.length === 0 && <tr><td colSpan={8} className="empty">{pt("No invoices in this period.")}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
