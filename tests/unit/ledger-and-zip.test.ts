import { describe, expect, it } from "vitest";
import { ledgerSummary, type JournalRow } from "@/server/services/bookkeeping";
import { crc32, zip } from "@/lib/zip";

const row = (o: Partial<JournalRow>): JournalRow => ({
  id: "x", invoice_date: "2026-11-02", invoice_number: "2026-00001", customer_number: "S-1", customer_name: "A", description: "Les",
  net_cents: 5000, vat_rate_bps: 2100, vat_cents: 1050, gross_cents: 6050, currency: "EUR", status: "paid", paid_date: "2026-11-03", method: "cash", ...o,
});

describe("ledger summary", () => {
  it("adds up turnover and VAT per rate, leaves cancelled and refunded invoices out, and splits paid by method", () => {
    const s = ledgerSummary([
      row({}),
      row({ method: "pin" }),
      row({ status: "open", method: null, paid_date: null }),
      row({ status: "void", net_cents: 0, vat_cents: 0, gross_cents: 0 }),
      row({ status: "refunded" }),
      row({ vat_rate_bps: 0, net_cents: 4000, vat_cents: 0, gross_cents: 4000, method: "online" }),
    ]);
    expect(s.count).toBe(5);
    expect(s.voidCount).toBe(1);
    expect(s.net_cents).toBe(5000 * 3 + 4000);
    expect(s.vat_cents).toBe(1050 * 3);
    expect(s.paid_cents).toBe(6050 * 2 + 4000);
    expect(s.open_cents).toBe(6050);
    expect(s.byRate).toEqual([{ vat_rate_bps: 2100, net_cents: 15000, vat_cents: 3150 }, { vat_rate_bps: 0, net_cents: 4000, vat_cents: 0 }]);
    expect(s.byMethod.map((m) => m.method).sort()).toEqual(["cash", "online", "pin"]);
  });
});

describe("zip", () => {
  it("writes a valid archive that standard tools can read", () => {
    const a = Buffer.from("%PDF-1.4 hello");
    const b = Buffer.from("second file é");
    const z = zip([{ name: "Factuur-2026-00001.pdf", data: a }, { name: "Factuur-2026-00002.pdf", data: b }]);
    expect(z.readUInt32LE(0)).toBe(0x04034b50);
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    // End of central directory says 2 entries
    expect(z.readUInt16LE(z.length - 22 + 10)).toBe(2);
    // stored data round-trips (method 0, so the bytes are as written)
    const nameLen = z.readUInt16LE(26);
    expect(z.subarray(30 + nameLen, 30 + nameLen + a.length).equals(a)).toBe(true);
  });
});
