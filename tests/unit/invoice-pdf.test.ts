import { describe, expect, it } from "vitest";
import { invoiceDocument, invoiceFileName, netLines } from "@/server/invoices/document";
import { invoicePdf, toWinAnsi } from "@/server/invoices/pdf";
import type { InvoiceView } from "@/server/services/invoices";

function invoice(over: Partial<InvoiceView> = {}): InvoiceView {
  return {
    id: "00000000-0000-0000-0000-000000000001", invoice_number: "2026-00012", status: "open",
    issued_at: new Date("2026-12-04T10:00:00Z"), due_date: "2026-12-18", paid_at: null,
    subtotal_cents: 10000, tax_cents: 2100, total_cents: 12100, currency: "EUR", vat_rate_bps: 2100, prices_include_vat: true,
    void_reason: null, emailed_at: null,
    student: { id: "s", name: "Sanne de Vries", student_number: "S-0042", email: "sanne@example.com" },
    school: { name: "Rijschool Amstel", address: "Hoofdstraat 1, 1234 AB Amsterdam", email: "info@amstel.nl", phone: null, timezone: "Europe/Amsterdam", locale: "nl",
      vat_number: "NL001234567B01", coc: "12345678", iban: "NL91ABNA0417164300", vat_exemption_note: null, brand_color: null },
    items: [
      { description: "Driving lesson #3", quantity: 1, unit_cents: 6050, amount_cents: 6050 },
      { description: "Driving lesson #4", quantity: 1, unit_cents: 6050, amount_cents: 6050 },
    ],
    payment: { status: "pending", pay_token: "t", refund_requested_at: null },
    ...over,
  };
}

describe("invoice lines", () => {
  it("splits prices that include VAT into net lines that add up to the subtotal exactly", () => {
    const inv = invoice({ items: [1, 2, 3].map((n) => ({ description: `L${n}`, quantity: 1, unit_cents: 3333, amount_cents: 3333 })), subtotal_cents: 8264, tax_cents: 1735, total_cents: 9999 });
    const lines = netLines(inv);
    expect(lines.reduce((a, l) => a + l.net_cents, 0)).toBe(8264);
  });
  it("keeps the amounts when prices exclude VAT", () => {
    const lines = netLines(invoice({ prices_include_vat: false, subtotal_cents: 12100, tax_cents: 2541, total_cents: 14641 }));
    expect(lines.map((l) => l.net_cents)).toEqual([6050, 6050]);
  });
});

describe("Dutch invoice document", () => {
  it("has the fields a Dutch invoice needs", () => {
    const d = invoiceDocument(invoice());
    expect(d.number).toBe("2026-00012");
    expect(d.issued).toBe("4 december 2026");
    expect(d.seller).toMatchObject({ coc: "12345678", vat: "NL001234567B01" });
    expect(d.vatLabel).toBe("Btw 21%");
    expect(d.total).toMatch(/121,00/);
    expect(d.notes.join(" ")).toMatch(/NL91ABNA0417164300.*2026-00012/);
  });
  it("prints the exemption note when no VAT is charged", () => {
    const d = invoiceDocument(invoice({ vat_rate_bps: 0, tax_cents: 0, subtotal_cents: 12100, total_cents: 12100, school: { ...invoice().school, vat_exemption_note: "Vrijgesteld van btw (art. 11 Wet OB)" } }));
    expect(d.notes[0]).toBe("Vrijgesteld van btw (art. 11 Wet OB)");
  });
  it("marks paid and cancelled invoices", () => {
    expect(invoiceDocument(invoice({ paid_at: new Date("2026-12-05T10:00:00Z"), status: "paid" })).statusText).toBe("BETAALD op 5 december 2026");
    expect(invoiceDocument(invoice({ status: "void", void_reason: "Wrong amount" })).statusText).toBe("GEANNULEERD");
  });
});

describe("invoice PDF", () => {
  it("is a well-formed PDF with the invoice number and the euro sign", () => {
    const pdf = invoicePdf(invoice());
    const s = pdf.toString("latin1");
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("(2026-00012)");
    expect(s).toContain("\\200"); // € in WinAnsi
    // xref offsets point at the objects
    const xref = Number(s.match(/startxref\n(\d+)/)![1]);
    expect(s.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });
  it("adds pages for long invoices", () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ description: `Driving lesson #${i + 1}`, quantity: 1, unit_cents: 6050, amount_cents: 6050 }));
    const s = invoicePdf(invoice({ items })).toString("latin1");
    expect(Number(s.match(/\/Count (\d+)/)![1])).toBeGreaterThan(1);
  });
  it("encodes text it cannot print safely", () => {
    expect(toWinAnsi("é€")).toEqual([0xe9, 0x80]);
    expect(toWinAnsi("محمد")).toEqual([0x3f, 0x3f, 0x3f, 0x3f]);
    expect(invoiceFileName("2026-00012")).toBe("Factuur-2026-00012.pdf");
  });
});
