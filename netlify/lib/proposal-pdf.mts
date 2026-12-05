// Builds the customer proposal PDF from a job's quote, with RTH's standard
// layout and contract terms (same sections as the hand-built proposals).
// Text may use <b>bold</b>; everything else is plain.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { LOGO_PNG_BASE64 } from './logo.mts';
import { quoteTotals, type Settings } from './office.mts';
import { BRUSH, CANCEL_NOTICE, CO, TERRAIN, standardTerms } from './terms.mts';
import type { Job } from './jobs.mts';

const W = 612;
const H = 792;
const M = 43; // 0.6 in margins
const TOP = H - 54; // below the green band
const BOTTOM = 54;
const GREEN = rgb(0x1f / 255, 0x4d / 255, 0x2b / 255);
const LIGHT = rgb(0xe8 / 255, 0xef / 255, 0xe6 / 255);
const CREAM = rgb(1, 0xf4 / 255, 0xd6 / 255);
const GREY = rgb(0.33, 0.33, 0.33);
const LINE = rgb(0.8, 0.8, 0.8);
const BLACK = rgb(0.1, 0.1, 0.1);

const money = (x: number) => `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qtyStr = (q: number) => (Number.isInteger(q) ? q.toLocaleString('en-US') : q.toLocaleString('en-US', { maximumFractionDigits: 2 }));

// Standard PDF fonts only know the Windows-1252 characters.
const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function clean(s: string): string {
  return s
    .replace(/[‐-‒]/g, '-')
    .replace(/ /g, ' ')
    .replace(/[\r\t]/g, ' ')
    .split('')
    .filter((c) => c === '\n' || (c >= ' ' && c.charCodeAt(0) <= 0xff && !(c.charCodeAt(0) >= 0x7f && c.charCodeAt(0) < 0xa0)) || EXTRA.includes(c))
    .join('');
}

type Word = { text: string; bold: boolean };

function words(rich: string): Word[] {
  const out: Word[] = [];
  let bold = false;
  for (const part of clean(rich).split(/(<\/?b>)/)) {
    if (part === '<b>') bold = true;
    else if (part === '</b>') bold = false;
    else
      part.split(/ +/).forEach((w, i) => {
        if (!w) return;
        // Punctuation right after a bold run ("<b>Hock</b>,") stays on the same word.
        if (i === 0 && out.length && !/^ /.test(part)) out[out.length - 1].text += w;
        else out.push({ text: w, bold });
      });
  }
  return out;
}

class Writer {
  doc: PDFDocument;
  font!: PDFFont;
  bold!: PDFFont;
  page!: PDFPage;
  y = TOP;
  constructor(doc: PDFDocument) {
    this.doc = doc;
  }
  async init() {
    this.font = await this.doc.embedFont(StandardFonts.Helvetica);
    this.bold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.y = TOP;
  }
  need(h: number) {
    if (this.y - h < BOTTOM) this.newPage();
  }
  width(w: Word, size: number) {
    return (w.bold ? this.bold : this.font).widthOfTextAtSize(w.text, size);
  }
  // Wraps rich text into lines that fit the width.
  lines(rich: string, size: number, maxW: number): Word[][] {
    const out: Word[][] = [];
    for (const para of rich.split('\n')) {
      let line: Word[] = [];
      let lw = 0;
      const space = this.font.widthOfTextAtSize(' ', size);
      for (const w of words(para)) {
        const ww = this.width(w, size);
        if (line.length && lw + space + ww > maxW) {
          out.push(line);
          line = [];
          lw = 0;
        }
        lw += (line.length ? space : 0) + ww;
        line.push(w);
      }
      out.push(line);
    }
    return out;
  }
  drawLine(line: Word[], x: number, y: number, size: number, color = BLACK) {
    const space = this.font.widthOfTextAtSize(' ', size);
    for (const w of line) {
      this.page.drawText(w.text, { x, y, size, font: w.bold ? this.bold : this.font, color });
      x += this.width(w, size) + space;
    }
  }
  para(rich: string, o: { size?: number; indent?: number; gap?: number; color?: ReturnType<typeof rgb>; bullet?: boolean } = {}) {
    const size = o.size ?? 9.5;
    const lead = size * 1.28;
    const x = M + (o.indent ?? 0) + (o.bullet ? 10 : 0);
    const lines = this.lines(rich, size, W - M - x);
    lines.forEach((line, i) => {
      this.need(lead);
      this.y -= lead;
      if (o.bullet && i === 0) this.page.drawText('-', { x: x - 9, y: this.y, size, font: this.font, color: o.color ?? BLACK });
      this.drawLine(line, x, this.y, size, o.color);
    });
    this.y -= o.gap ?? 2;
  }
  heading(text: string) {
    this.need(40);
    this.y -= 18;
    this.page.drawText(clean(text), { x: M, y: this.y, size: 13, font: this.bold, color: GREEN });
    this.y -= 4;
  }
  // A table; cols are widths, align 'l' or 'r'. Rows can be shaded.
  table(rows: { cells: string[]; shade?: ReturnType<typeof rgb>; bold?: boolean; head?: boolean }[], cols: number[], align: string, size = 8.6) {
    const lead = size * 1.25;
    for (const r of rows) {
      const wrapped = r.cells.map((c, i) => this.lines(r.bold || r.head ? `<b>${c}</b>` : c, size, cols[i] - 8));
      const h = Math.max(...wrapped.map((l) => l.length)) * lead + 5;
      this.need(h);
      let x = M;
      if (r.shade || r.head) this.page.drawRectangle({ x: M, y: this.y - h, width: cols.reduce((a, b) => a + b, 0), height: h, color: r.head ? GREEN : r.shade });
      wrapped.forEach((lines, i) => {
        lines.forEach((line, k) => {
          const lw = line.reduce((a, w) => a + this.width(w, size), 0) + Math.max(0, line.length - 1) * this.font.widthOfTextAtSize(' ', size);
          const tx = align[i] === 'r' ? x + cols[i] - 4 - lw : x + 4;
          this.drawLine(line, tx, this.y - 3 - (k + 1) * lead + 2, size, r.head ? rgb(1, 1, 1) : BLACK);
        });
        x += cols[i];
      });
      this.y -= h;
      this.page.drawLine({ start: { x: M, y: this.y }, end: { x: M + cols.reduce((a, b) => a + b, 0), y: this.y }, thickness: 0.4, color: LINE });
    }
    this.y -= 4;
  }
}

// "Title. The rest" -> bold title, when the first sentence is short.
const boldLead = (s: string) => {
  const m = s.match(/^(.{3,60}?[.:])\s+(.+)$/);
  return m ? `<b>${m[1]}</b> ${m[2]}` : s;
};
const linesOf = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export async function buildProposalPdf(job: Job, settings: Settings): Promise<{ bytes: Uint8Array; pages: number; name: string }> {
  const q = job.quote!;
  const c = job.customer ?? { name: job.customerName || '', phone: '', email: '', address: '', town: '', directions: '' };
  const tt = quoteTotals(q);
  const doc = await PDFDocument.create();
  const date = new Date(`${q.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  doc.setTitle(`${q.heading || job.title} - proposal ${job.quoteNumber}`);
  doc.setAuthor('RTH GROUP LLC');
  const w = new Writer(doc);
  await w.init();

  // ---- top block ----
  const logo = await doc.embedPng(Uint8Array.from(atob(LOGO_PNG_BASE64), (ch) => ch.charCodeAt(0)));
  w.page.drawImage(logo, { x: M, y: TOP - 84, width: 80, height: 80 });
  const x0 = M + 92;
  let y = TOP - 14;
  const title = w.lines(`<b>Proposal: ${q.heading || job.title}</b>`, 15, W - M - x0);
  for (const l of title) {
    w.drawLine(l, x0, y, 15, GREEN);
    y -= 18;
  }
  const info = [
    `Prepared for <b>${c.name || 'Owner'}</b>${c.phone ? `  -  ${c.phone}` : ''}${c.email ? `  -  ${c.email}` : ''}`,
    c.address || c.town ? `Site: ${[c.address, c.town].filter(Boolean).join(', ')}${c.directions ? `. ${c.directions}` : ''}` : '',
    `Prepared by <b>${settings.preparedBy ? `${settings.preparedBy}, ` : ''}${CO}</b>  -  (614) 379-2170  -  info@rthllc.com`,
    `Proposal ${job.quoteNumber}  -  Job number ${job.jobNumber}  -  ${date}  -  Valid 30 days`,
  ].filter(Boolean);
  for (const t of info) {
    for (const l of w.lines(t, 9, W - M - x0)) {
      w.drawLine(l, x0, y, 9);
      y -= 11.5;
    }
  }
  w.y = Math.min(TOP - 92, y - 4);

  // ---- price summary ----
  w.heading('Your price');
  const sum: { cells: string[]; shade?: ReturnType<typeof rgb>; bold?: boolean }[] = [];
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const secs = [
    ...(tt.delivery ? [{ name: 'Equipment delivery', amount: tt.delivery }] : []),
    ...tt.sections,
    ...(tt.fuel ? [{ name: 'Fuel surcharge', amount: tt.fuel }] : []),
  ];
  secs.forEach((s, i) => sum.push({ cells: [`<b>${letters[i]}.</b> ${s.name}`, money(s.amount)] }));
  if (tt.tax) {
    sum.push({ cells: ['Project price before tax', money(tt.subtotal)] });
    sum.push({ cells: [`${q.taxLabel}`, money(tt.tax)] });
  }
  sum.push({ cells: [tt.tax ? 'Total with tax' : 'Total', money(tt.total)], shade: CREAM, bold: true });
  w.table(sum, [380, 146], 'lr', 9.5);
  w.para(
    `Fixed price for the work described, with equipment delivery and fuel shown as their own line items. ${q.days ? `${q.days} on site, ` : ''}start date to be set together, weather and ground conditions permitting.`,
    { size: 8.5, color: GREY },
  );

  if (q.asked) {
    w.heading('What you asked for');
    for (const p of linesOf(q.asked)) w.para(p, { gap: 3 });
  }

  w.heading('Job classification');
  w.table(
    [
      { cells: ['Rating', 'Tier', 'What it means'], head: true },
      { cells: ['<b>Terrain</b>', `Tier ${q.terrainTier}`, TERRAIN[q.terrainTier].replace(/^Tier \d: /, '')] },
      { cells: ['<b>Brush density</b>', `Tier ${q.brushTier}`, BRUSH[q.brushTier].replace(/^Tier \d: /, '')] },
    ],
    [110, 60, 356],
    'lll',
  );
  if (q.tierNote) w.para(q.tierNote, { size: 8.5, color: GREY });

  if (q.steps.trim()) {
    w.heading("How we'll do it");
    linesOf(q.steps).forEach((s, i) => w.para(boldLead(/^\d+\./.test(s) ? s : `${i + 1}. ${s}`), { gap: 3 }));
  }

  // ---- breakdown ----
  w.heading('Price breakdown');
  const rows: { cells: string[]; shade?: ReturnType<typeof rgb>; bold?: boolean; head?: boolean }[] = [
    { cells: ['Item', 'Qty', 'Unit', 'Rate', 'Amount'], head: true },
  ];
  let k = 0;
  if (tt.delivery) {
    rows.push({ cells: [`${letters[k++]}. Equipment delivery`, '', '', '', ''], shade: LIGHT, bold: true });
    if (q.deliveryTrips) rows.push({ cells: ['Equipment delivery (drop-off and pick-up)', qtyStr(q.deliveryTrips), 'trip', money(q.deliveryRate), money(q.deliveryTrips * q.deliveryRate)] });
    if (q.deliveryMiles) rows.push({ cells: ['Delivery mileage beyond 25 miles', qtyStr(q.deliveryMiles), 'mi', money(q.deliveryPerMile), money(q.deliveryMiles * q.deliveryPerMile)] });
  }
  for (const s of tt.sections) {
    rows.push({ cells: [`${letters[k++]}. ${s.name}`, '', '', '', ''], shade: LIGHT, bold: true });
    const items = q.lines.filter((l) => l.section === s.name);
    for (const l of items) rows.push({ cells: [l.desc, qtyStr(l.qty), l.unit, money(l.rate), money(l.qty * l.rate)] });
    if (items.length > 1) rows.push({ cells: [`Section ${letters[k - 1]} total`, '', '', '', money(s.amount)], bold: true });
  }
  if (tt.fuel) {
    rows.push({ cells: [`${letters[k++]}. Fuel surcharge`, '', '', '', ''], shade: LIGHT, bold: true });
    rows.push({ cells: [`Fuel surcharge (machine hours x ${q.fuelGph} gal/hr diesel)`, qtyStr(q.fuelHours), 'hr', money(q.fuelGph * q.diesel), money(tt.fuel)] });
  }
  if (tt.tax) {
    rows.push({ cells: ['Project price before tax', '', '', '', money(tt.subtotal)] });
    rows.push({ cells: [q.taxLabel, '', '', '', money(tt.tax)] });
  }
  rows.push({ cells: [tt.tax ? 'Total with tax' : 'Total', '', '', '', money(tt.total)], shade: CREAM, bold: true });
  w.table(rows, [286, 52, 44, 68, 76], 'lrlrr');

  const adds = linesOf(q.adds);
  if (adds.length) {
    w.heading('Optional adds (not in the total)');
    for (const a of adds) w.para(boldLead(a), { bullet: true });
  }

  // ---- assumptions ----
  const driveway = q.category === 'driveway' || q.lines.some((l) => /gravel|grad|rut|driveway/i.test(`${l.section} ${l.desc}`));
  const clearing = ['clearing', 'mulching', 'fence-line'].includes(q.category);
  const digging = ['excavation', 'driveway'].includes(q.category) || q.lines.some((l) => /trench|dig|excavat|culvert|pipe/i.test(l.desc));
  const balanceDue = Math.round((tt.total - tt.deposit) * 100) / 100;
  const pays = ['Cash', 'check', settings.venmo ? `Venmo (${settings.venmo})` : '', `online at rthllc.com/pay (job number ${job.jobNumber})`].filter(Boolean).join(', ');
  const assumptions = [
    ...linesOf(q.assumptions),
    `Job classification: Terrain Tier ${q.terrainTier} and Brush Density Tier ${q.brushTier}.`,
    'Owner provides access for a truck and trailer, confirms the right to have the work done (including any shared-easement owners), and marks wells, septic, drain tile and private buried lines. We call Ohio811 before digging.',
    ...(driveway
      ? [
          '<b>Gravel:</b> grading reuses the gravel already on the drive. If new gravel is needed to fill ruts or low spots, it will be charged extra by the ton, and we will tell you before we add it.',
          '<b>No guarantee on driveway repairs or ruts:</b> results depend heavily on the weather, so driveway and rut repairs carry no guarantee (see the terms and conditions).',
        ]
      : []),
    ...(clearing
      ? [
          'This job does not involve cutting down any large trees. No trees larger than 8 inches in diameter will be mulched, cut or removed.',
          'Material that cannot be mulched is pushed into a designated area on site, chosen with you at the site walk. No haul-off.',
          'Unusable steep ground is left out of the measured area.',
        ]
      : []),
    tt.tax ? `Sales tax: ${q.taxLabel} is added to the project price as its own line.` : '',
    `Payment: ${q.depositPercent}% (${money(tt.deposit)}) due upfront to schedule, the rest (${money(balanceDue)}) due when the job is complete. ${pays} accepted; ${settings.cardFeeNote}. No work in rain or snow; weather and machine breakdowns can delay the schedule. Full terms and conditions follow below and are part of this agreement.`,
  ].filter(Boolean);
  w.heading('Assumptions and terms');
  for (const a of assumptions) w.para(a, { bullet: true });

  // ---- terms ----
  w.heading('Terms and conditions');
  standardTerms({ driveway, clearing, digging, venmo: settings.venmo, cardFeeNote: settings.cardFeeNote }).forEach(([t, x], i) =>
    w.para(`<b>${i + 1}. ${t}.</b> ${x}`, { size: 7.6, gap: 1.5 }),
  );
  w.y -= 4;
  w.para('By signing below, Owner confirms that Owner has read and agrees to this proposal and these terms and conditions, including the limitation of liability, indemnity and claim deadlines above.');
  w.need(110);
  const sigRows = [
    ['Owner signature: ______________________________', 'Date: ____________'],
    [`Printed name: ${c.name}`, ''],
    [`For ${CO}: ______________________________`, 'Date: ____________'],
    [`Printed name: ${settings.signerName ? `${settings.signerName}, ` : '______________________, '}${settings.signerTitle || 'Authorized member'}, on behalf of RTH GROUP LLC (not individually)`, ''],
  ];
  for (const [a, b] of sigRows) {
    w.y -= 17;
    w.drawLine(words(a), M, w.y, 9.5);
    if (b) w.drawLine(words(b), M + 360, w.y, 9.5);
  }
  w.y -= 8;
  w.para('<b>You, the buyer, may cancel this transaction at any time prior to midnight of the third business day after the date of this transaction. See the attached notice of cancellation for an explanation of this right.</b>');

  // ---- notice of cancellation ----
  w.newPage();
  w.heading('NOTICE OF CANCELLATION');
  w.para('Date of transaction: ____________________', { size: 10, gap: 6 });
  for (const p of CANCEL_NOTICE) w.para(p, { size: 10, gap: 6 });
  w.para(
    `To cancel this transaction, mail or deliver a signed and dated copy of this cancellation notice or any other written notice, or send a telegram, to <b>${CO}</b>, by email to <b>info@rthllc.com</b> or by mail to ${settings.mailAddress ? `<b>${settings.mailAddress}</b>` : '______________________________________'}, NOT LATER THAN MIDNIGHT OF ____________________.`,
    { size: 10, gap: 6 },
  );
  w.para('I HEREBY CANCEL THIS TRANSACTION.', { size: 10, gap: 16 });
  w.para("Buyer's signature: ______________________________   Date: ____________", { size: 10 });

  // ---- header and footer on every page ----
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawRectangle({ x: 0, y: H - 36, width: W, height: 36, color: GREEN });
    p.drawText('ROCK THE HOCK  |  RTH GROUP LLC', { x: M, y: H - 23, size: 11, font: w.bold, color: rgb(1, 1, 1) });
    const right = 'Driveways  -  Excavation  -  Land clearing';
    p.drawText(right, { x: W - M - w.font.widthOfTextAtSize(right, 9), y: H - 23, size: 9, font: w.font, color: rgb(1, 1, 1) });
    p.drawText(`${CO}  -  (614) 379-2170  -  info@rthllc.com  -  rthllc.com`, { x: M, y: 32, size: 8, font: w.font, color: GREY });
    const pn = `Proposal ${job.quoteNumber}  -  page ${i + 1} of ${pages.length}`;
    p.drawText(pn, { x: W - M - w.font.widthOfTextAtSize(pn, 8), y: 32, size: 8, font: w.font, color: GREY });
  });

  const bytes = await doc.save();
  const who = (c.name.split(/\s+/).pop() || job.jobNumber).replace(/[^\w-]+/g, '');
  return { bytes, pages: pages.length, name: `RTH-proposal-${job.quoteNumber || job.jobNumber}-${who}.pdf` };
}
