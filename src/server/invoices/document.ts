/**
 * The content of a Dutch invoice ("factuur"), independent of how it is shown:
 * the PDF (./pdf.ts) and the invoice summary in e-mails both use it, so they
 * always agree with each other and with the invoice page.
 *
 * What the Belastingdienst asks on an invoice (factuureisen): a unique,
 * sequential invoice number, the invoice date, the supplier's name, address
 * and VAT (btw-id) number, the customer's name, what was supplied and when,
 * the price excluding VAT per unit, the VAT rate and the VAT amount, the
 * total, and an exemption note when no VAT is charged. The KvK number is
 * required on business documents by the Handelsregisterwet.
 */
import { DateTime } from "luxon";
import type { InvoiceView } from "../services/invoices";

export interface InvoiceLine {
  description: string;
  quantity: number;
  /** Price per unit excluding VAT, in cents. */
  unit_net_cents: number;
  /** Line amount excluding VAT, in cents. The lines add up to the invoice subtotal exactly. */
  net_cents: number;
}

export interface InvoiceDocument {
  number: string;
  title: string;
  status: "open" | "paid" | "void" | "refunded";
  statusText: string | null;
  issued: string;
  due: string;
  seller: { name: string; lines: string[]; coc: string | null; vat: string | null; iban: string | null };
  buyer: { name: string; lines: string[] };
  lines: InvoiceLine[];
  vatLabel: string;
  subtotal: string;
  vat: string;
  total: string;
  notes: string[];
  money: (cents: number) => string;
  accent: string;
}

/**
 * Split each line into its net amount. When prices include VAT the net
 * subtotal on the invoice is shared out over the lines in proportion to their
 * gross amounts, and the last line takes the rounding cents, so the lines
 * always add up to the subtotal printed below them.
 */
export function netLines(inv: Pick<InvoiceView, "items" | "subtotal_cents" | "prices_include_vat" | "vat_rate_bps">): InvoiceLine[] {
  const gross = inv.items.reduce((a, it) => a + it.amount_cents, 0);
  const splitNeeded = inv.prices_include_vat && inv.vat_rate_bps > 0 && gross > 0;
  let left = inv.subtotal_cents;
  return inv.items.map((it, i) => {
    let net = it.amount_cents;
    if (splitNeeded) {
      net = i === inv.items.length - 1 ? left : Math.round((it.amount_cents * inv.subtotal_cents) / gross);
      left -= net;
    }
    const q = Math.max(1, it.quantity);
    return { description: it.description, quantity: it.quantity, unit_net_cents: Math.round(net / q), net_cents: net };
  });
}

export function formatVatPercent(bps: number) {
  return `${(bps / 100).toLocaleString("nl-NL", { maximumFractionDigits: 2 })}%`;
}

/** Build the invoice in Dutch (the legal document); amounts in the invoice currency. */
export function invoiceDocument(inv: InvoiceView): InvoiceDocument {
  const s = inv.school;
  const fmt = new Intl.NumberFormat("nl-NL", { style: "currency", currency: inv.currency || "EUR" });
  const money = (c: number) => fmt.format(c / 100);
  const day = (d: Date | string) =>
    (typeof d === "string" ? DateTime.fromISO(d, { zone: s.timezone }) : DateTime.fromJSDate(d, { zone: s.timezone })).setLocale("nl").toFormat("d LLLL yyyy");
  const status: InvoiceDocument["status"] = inv.status === "void" ? "void" : inv.payment?.status === "refunded" || inv.status === "refunded" ? "refunded" : inv.paid_at ? "paid" : "open";
  const statusText =
    status === "void" ? "GEANNULEERD" : status === "refunded" ? "TERUGBETAALD" : status === "paid" ? `BETAALD op ${day(inv.paid_at!)}` : null;

  const notes: string[] = [];
  if (inv.vat_rate_bps === 0) notes.push(s.vat_exemption_note || "Er is geen btw in rekening gebracht.");
  if (status === "open" && s.iban) notes.push(`Graag betalen vóór ${day(inv.due_date)} op ${s.iban} t.n.v. ${s.name}, onder vermelding van factuurnummer ${inv.invoice_number}.`);
  if (status === "open" && inv.payment && ["pending", "overdue", "failed"].includes(inv.payment.status)) notes.push("U kunt ook online betalen via de link in de e-mail of in de app.");
  if (status === "void" && inv.void_reason) notes.push(`Deze factuur is geannuleerd: ${inv.void_reason}`);
  if (status === "refunded") notes.push("Het betaalde bedrag is terugbetaald.");

  return {
    number: inv.invoice_number,
    title: "FACTUUR",
    status,
    statusText,
    issued: day(inv.issued_at),
    due: day(inv.due_date),
    seller: {
      name: s.name,
      lines: [...(s.address ? s.address.split(/\r?\n|,\s*/).map((l) => l.trim()).filter(Boolean) : []), s.email, s.phone].filter((x): x is string => Boolean(x)),
      coc: s.coc,
      vat: s.vat_number,
      iban: s.iban,
    },
    buyer: { name: inv.student.name, lines: [`Leerlingnummer ${inv.student.student_number}`, inv.student.email].filter((x): x is string => Boolean(x)) },
    lines: netLines(inv),
    vatLabel: `Btw ${formatVatPercent(inv.vat_rate_bps)}`,
    subtotal: money(inv.subtotal_cents),
    vat: money(inv.tax_cents),
    total: money(inv.total_cents),
    notes,
    money,
    accent: s.brand_color && /^#[0-9a-f]{6}$/i.test(s.brand_color) ? s.brand_color : "#1f6feb",
  };
}

/** File name for the PDF, e.g. "Factuur-2026-00012.pdf". */
export function invoiceFileName(number: string) {
  return `Factuur-${number.replace(/[^A-Za-z0-9-]/g, "_")}.pdf`;
}

/** Short summary for e-mails (shown above the attached PDF). */
export function invoiceSummaryRows(doc: InvoiceDocument): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Invoice / Factuur", doc.number],
    ["Date / Datum", doc.issued],
    ["Excl. VAT / Excl. btw", doc.subtotal],
    [doc.vatLabel, doc.vat],
    ["Total / Totaal", doc.total],
  ];
  if (doc.statusText) rows.push(["Status", doc.statusText]);
  if (doc.seller.coc) rows.push(["KvK", doc.seller.coc]);
  if (doc.seller.vat) rows.push(["BTW-id", doc.seller.vat]);
  return rows;
}
