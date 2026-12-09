/**
 * A small, dependency-free PDF writer for invoices (A4, the built-in
 * Helvetica fonts, WinAnsi encoding). Enough for a clean one- or multi-page
 * invoice without pulling a PDF library or a headless browser into the server.
 *
 * Limits: Helvetica has no Arabic, Cyrillic or CJK letters. Such characters
 * are printed as "?" in the PDF; the e-mail and the invoice page show them
 * correctly. Latin letters with accents (é, ü, ç …) and € are fine.
 */
import { invoiceDocument, type InvoiceDocument } from "./document";
import type { InvoiceView } from "../services/invoices";

const W = 595.28;
const H = 841.89;
const M = 50; // margin

// Helvetica advance widths (1/1000 em) for characters 32..126, from the Adobe AFM.
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/** Map a JS string to WinAnsi (cp1252) bytes; anything not in it becomes "?". */
const CP1252_EXTRA: Record<number, number> = { 0x20ac: 0x80, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2013: 0x96, 0x2014: 0x97, 0x2022: 0x95, 0x2026: 0x85 };
export function toWinAnsi(s: string): number[] {
  const out: number[] = [];
  for (const ch of s.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    if (c === 0x202f || c === 0x2009) out.push(0x20); // narrow/thin spaces from Intl
    else if (c >= 0x20 && c <= 0x7e) out.push(c);
    else if (c >= 0xa0 && c <= 0xff) out.push(c);
    else if (CP1252_EXTRA[c]) out.push(CP1252_EXTRA[c]!);
    else out.push(0x3f);
  }
  return out;
}

function width(s: string, size: number, bold = false) {
  let w = 0;
  for (const b of toWinAnsi(s)) w += b >= 32 && b <= 126 ? HELV[b - 32]! : 556;
  return (w * size * (bold ? 1.06 : 1)) / 1000;
}

function pdfString(s: string) {
  let out = "(";
  for (const b of toWinAnsi(s)) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) out += "\\" + String.fromCharCode(b);
    else if (b < 0x20 || b > 0x7e) out += "\\" + b.toString(8).padStart(3, "0");
    else out += String.fromCharCode(b);
  }
  return out + ")";
}

function wrap(text: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (width(next, size) <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3)).join(" ");
}

class Page {
  ops: string[] = [];
  text(x: number, y: number, s: string, size = 10, bold = false, color = "0 0 0") {
    this.ops.push(`BT ${color} rg /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfString(s)} Tj ET`);
  }
  right(xRight: number, y: number, s: string, size = 10, bold = false, color = "0 0 0") {
    this.text(xRight - width(s, size, bold), y, s, size, bold, color);
  }
  line(x1: number, y1: number, x2: number, y2: number, color = "0.8 0.82 0.85", w = 0.7) {
    this.ops.push(`${color} RG ${w} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }
  rect(x: number, y: number, w: number, h: number, color: string) {
    this.ops.push(`${color} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }
}

function layout(doc: InvoiceDocument): Page[] {
  const pages: Page[] = [];
  const accent = rgb(doc.accent);
  const grey = "0.42 0.45 0.49";
  let p = new Page();
  pages.push(p);

  // Header band
  p.rect(0, H - 8, W, 8, accent);
  let y = H - M - 10;
  p.text(M, y, doc.seller.name, 16, true);
  p.right(W - M, y, doc.title, 20, true, accent);
  let ly = y - 18;
  for (const l of doc.seller.lines) {
    p.text(M, ly, l, 9.5, false, grey);
    ly -= 13;
  }
  const meta: Array<[string, string]> = [["Factuurnummer", doc.number], ["Factuurdatum", doc.issued], ["Vervaldatum", doc.due]];
  let my = y - 22;
  for (const [k, v] of meta) {
    p.right(W - M - 110, my, k, 9.5, false, grey);
    p.right(W - M, my, v, 9.5, true);
    my -= 14;
  }
  if (doc.statusText) {
    my -= 4;
    p.right(W - M, my, doc.statusText, 11, true, doc.status === "paid" ? "0.10 0.50 0.25" : "0.75 0.15 0.15");
    my -= 14;
  }
  y = Math.min(ly, my) - 20;

  // Bill to
  p.text(M, y, "Factuur aan", 9, false, grey);
  y -= 15;
  p.text(M, y, doc.buyer.name, 11, true);
  for (const l of doc.buyer.lines) {
    y -= 13;
    p.text(M, y, l, 9.5, false, grey);
  }
  y -= 30;

  // Table
  const cols = { desc: M, qty: 320, unit: 395, vat: 445, amount: W - M };
  const header = () => {
    p.rect(M - 6, y - 6, W - 2 * M + 12, 20, "0.96 0.965 0.975");
    p.text(cols.desc, y, "Omschrijving", 9, true, grey);
    p.right(cols.qty, y, "Aantal", 9, true, grey);
    p.right(cols.unit, y, "Prijs excl.", 9, true, grey);
    p.right(cols.vat, y, "Btw", 9, true, grey);
    p.right(cols.amount, y, "Bedrag excl. btw", 9, true, grey);
    y -= 24;
  };
  header();
  const vatPct = doc.vatLabel.replace(/^Btw\s*/, "");
  for (const line of doc.lines) {
    const desc = wrap(line.description, 10, cols.qty - cols.desc - 40);
    const needed = desc.length * 13 + 10;
    if (y - needed < M + 140) {
      p = new Page();
      pages.push(p);
      p.rect(0, H - 8, W, 8, accent);
      y = H - M - 10;
      p.text(M, y, `${doc.title} ${doc.number} (vervolg)`, 10, true);
      y -= 30;
      header();
    }
    p.text(cols.desc, y, desc[0]!, 10);
    p.right(cols.qty, y, String(line.quantity), 10);
    p.right(cols.unit, y, doc.money(line.unit_net_cents), 10);
    p.right(cols.vat, y, vatPct, 10);
    p.right(cols.amount, y, doc.money(line.net_cents), 10);
    for (const more of desc.slice(1)) {
      y -= 13;
      p.text(cols.desc, y, more, 10);
    }
    y -= 10;
    p.line(M, y, W - M, y);
    y -= 16;
  }

  // Totals
  y -= 4;
  const totals: Array<[string, string, boolean]> = [["Subtotaal excl. btw", doc.subtotal, false], [doc.vatLabel, doc.vat, false], ["Totaal", doc.total, true]];
  for (const [k, v, strong] of totals) {
    if (strong) {
      p.line(330, y + 12, W - M, y + 12, "0.2 0.2 0.2", 1);
      y -= 4;
    }
    p.right(cols.unit + 40, y, k, strong ? 12 : 10, strong);
    p.right(cols.amount, y, v, strong ? 12 : 10, strong);
    y -= strong ? 20 : 16;
  }
  y -= 14;

  for (const n of doc.notes) {
    for (const l of wrap(n, 9.5, W - 2 * M)) {
      p.text(M, y, l, 9.5, false, "0.2 0.2 0.2");
      y -= 13;
    }
    y -= 4;
  }

  // Footer on every page
  const footer = [doc.seller.name, doc.seller.coc && `KvK ${doc.seller.coc}`, doc.seller.vat && `Btw-id ${doc.seller.vat}`, doc.seller.iban && `IBAN ${doc.seller.iban}`].filter(Boolean).join("  ·  ");
  pages.forEach((pg, i) => {
    pg.line(M, M + 14, W - M, M + 14);
    pg.text(M, M, footer, 8.5, false, grey);
    if (pages.length > 1) pg.right(W - M, M, `${i + 1}/${pages.length}`, 8.5, false, grey);
  });
  return pages;
}

/** Serialise pages into a PDF file. */
function serialize(pages: Page[], title: string): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body); // returns the 1-based object number
  const catalog = add(""); // placeholder, filled later
  const pagesObj = add("");
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const pg of pages) {
    const stream = pg.ops.join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfString(title)} /Producer (DriveDesk) >>`);

  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

export function invoicePdf(inv: InvoiceView): Buffer {
  const doc = invoiceDocument(inv);
  return serialize(layout(doc), `Factuur ${doc.number} – ${doc.seller.name}`);
}
