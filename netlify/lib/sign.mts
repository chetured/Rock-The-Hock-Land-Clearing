// Electronic signing of customer proposals (www.rthllc.com/sign/?t=<token>).
//
// The owner uploads the proposal PDF for a job on /pay/admin/. That gives the job a
// private signing link. The customer reads the proposal, types their name, draws
// (or types) a signature and agrees. We then build the signed copy: the original
// PDF with a "signed electronically" line on every page, plus a signature
// certificate page (name, email, signature, time, IP address, device, and a
// SHA-256 fingerprint of the original so any later change can be detected).
//
// Kept in Netlify Blobs store "rth-jobs" (never overwritten, so nothing is lost):
//   proposals/<JOB>/manifest          the uploaded proposal (name, size, hash, pages)
//   proposals/<JOB>/c/00000 ...       its bytes, in pieces of up to 4 MB
//   signtoken/<token>                 -> job number, so a link finds its job
//   signed/<JOB>/<sigId>/manifest     the signed copy
//   signed/<JOB>/<sigId>/c/00000 ...
//   signatures/<JOB>/<sigId>          the signature record (audit trail), JSON
// The signed copy is also emailed to PAY_ALERT_TO and to the signer (Resend), and
// attached to the job's row in the Notion "RTH Jobs" database (NOTION_TOKEN).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { store, usd, type Job } from './jobs.mts';

export const PIECE = 4 * 1024 * 1024; // keep every request and response under Netlify's 6 MB limit
export const MAX_PDF = 40 * 1024 * 1024;
export const LEGAL_NAME = 'RTH GROUP LLC DBA Rock The Hock';
const SITE = 'https://www.rthllc.com';

export type FileManifest = { name: string; size: number; pieces: number; sha256: string; pages: number; saved: string };

export type Proposal = {
  name: string;
  size: number;
  sha256: string;
  pages: number;
  uploaded: string;
  token: string; // private signing link: /sign/?t=<token>
};

export type Signature = {
  id: string;
  name: string; // typed full legal name
  email: string;
  method: 'drawn' | 'typed';
  signedAt: string; // ISO, UTC
  ip: string;
  userAgent: string;
  originalSha256: string;
  signedSha256: string;
  signedSize: number;
  agreements: string[]; // the exact statements the signer checked
  emailedOwner?: string;
  emailedSigner?: string;
  notion?: string;
};

// What the signer agrees to, word for word. Stored with every signature.
export const AGREEMENTS = [
  'I agree to use electronic records and signatures for this proposal, and I know I can ask for a paper copy.',
  'I have read the whole proposal, including the terms and conditions and the notice of cancellation.',
  `I accept this proposal and its terms and conditions as a binding contract with ${LEGAL_NAME}, and my electronic signature below has the same effect as my handwritten signature.`,
];

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const randomToken = (len = 32) => {
  const letters = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(len))].map((b) => letters[b % letters.length]).join('');
};

// ---- files kept in pieces ----

export async function saveFile(prefix: string, bytes: Uint8Array, name: string, pages: number): Promise<FileManifest> {
  const s = store();
  const pieces = Math.max(1, Math.ceil(bytes.byteLength / PIECE));
  for (let n = 0; n < pieces; n++) {
    const part = bytes.slice(n * PIECE, (n + 1) * PIECE);
    await s.set(`${prefix}/c/${String(n).padStart(5, '0')}`, part.buffer as ArrayBuffer);
  }
  const m: FileManifest = { name, size: bytes.byteLength, pieces, sha256: await sha256Hex(bytes), pages, saved: new Date().toISOString() };
  await s.setJSON(`${prefix}/manifest`, m);
  return m;
}

export async function readFile(prefix: string): Promise<{ manifest: FileManifest; bytes: Uint8Array } | null> {
  const s = store();
  const manifest = (await s.get(`${prefix}/manifest`, { type: 'json' })) as FileManifest | null;
  if (!manifest) return null;
  const out = new Uint8Array(manifest.size);
  for (let n = 0, at = 0; n < manifest.pieces; n++) {
    const part = (await s.get(`${prefix}/c/${String(n).padStart(5, '0')}`, { type: 'arrayBuffer' })) as ArrayBuffer | null;
    if (!part) return null;
    out.set(new Uint8Array(part), at);
    at += part.byteLength;
  }
  return { manifest, bytes: out };
}

// Streams a stored PDF piece by piece, so files bigger than 6 MB still open.
export async function streamFile(prefix: string, filename: string, download: boolean): Promise<Response> {
  const s = store();
  const manifest = (await s.get(`${prefix}/manifest`, { type: 'json' })) as FileManifest | null;
  if (!manifest) return new Response('Not found', { status: 404 });
  let n = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (n >= manifest.pieces) return controller.close();
      const part = (await s.get(`${prefix}/c/${String(n++).padStart(5, '0')}`, { type: 'arrayBuffer' })) as ArrayBuffer | null;
      if (!part) return controller.error(new Error('Missing piece'));
      controller.enqueue(new Uint8Array(part));
    },
  });
  const safe = filename.replace(/[^\w.\- ]+/g, '').slice(0, 120) || 'proposal.pdf';
  return new Response(body, {
    headers: {
      'content-type': 'application/pdf',
      'content-length': String(manifest.size),
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${safe}"`,
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}

export async function jobForToken(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9]{24,64}$/.test(token)) return null;
  const v = await store().get(`signtoken/${token}`);
  return typeof v === 'string' && v ? v : null;
}

// ---- building the signed copy ----

// The built-in PDF fonts only know basic Western characters.
const ansi = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

const eastern = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    dateStyle: 'long',
    timeStyle: 'long',
  });

export async function buildSignedPdf(
  original: Uint8Array,
  job: Job,
  proposal: Proposal,
  sig: Omit<Signature, 'signedSha256' | 'signedSize'>,
  signaturePng: Uint8Array,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { ignoreEncryption: true, updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const png = await doc.embedPng(signaturePng);
  const when = eastern(sig.signedAt);

  // 1. A small line at the foot of every original page.
  const stamp = ansi(`Signed electronically by ${sig.name} on ${when} - Job ${job.jobNumber} - Signature ID ${sig.id}`);
  for (const page of doc.getPages()) {
    const { width } = page.getSize();
    const size = 6.5;
    const w = font.widthOfTextAtSize(stamp, size);
    page.drawText(stamp, { x: Math.max(12, (width - w) / 2), y: 6, size, font, color: rgb(0.35, 0.35, 0.35) });
  }

  // 2. The signature certificate page.
  const page = doc.addPage([612, 792]);
  const forest = rgb(0.12, 0.27, 0.18);
  const orange = rgb(0.85, 0.42, 0.1);
  const ink = rgb(0.15, 0.15, 0.15);
  let y = 740;
  const left = 54;
  const text = (t: string, opts: { size?: number; f?: typeof font; color?: typeof ink; x?: number } = {}) => {
    page.drawText(ansi(t), { x: opts.x ?? left, y, size: opts.size ?? 10, font: opts.f ?? font, color: opts.color ?? ink });
  };
  const wrap = (t: string, size: number, maxWidth: number, f = font) => {
    const words = ansi(t).split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  };
  const row = (label: string, value: string, f = font) => {
    text(label, { f: bold, size: 9.5 });
    const lines = wrap(value || '-', 9.5, 340, f);
    lines.forEach((l, i) => page.drawText(l, { x: 200, y: y - i * 12, size: 9.5, font: f, color: ink }));
    y -= Math.max(1, lines.length) * 12 + 4;
  };

  text('ELECTRONIC SIGNATURE CERTIFICATE', { f: bold, size: 16, color: forest });
  y -= 18;
  text(LEGAL_NAME, { size: 11, color: orange, f: bold });
  y -= 10;
  page.drawLine({ start: { x: left, y }, end: { x: 558, y }, thickness: 1, color: forest });
  y -= 22;

  text('Document', { f: bold, size: 12, color: forest });
  y -= 18;
  row('Proposal number', job.quoteNumber || '-');
  row('Job number', job.jobNumber);
  row('Work', job.title);
  row('Contract total', `${usd(job.total)} (tax included)`);
  row('File signed', `${proposal.name} (${proposal.pages} pages before this certificate)`);
  row('Original SHA-256', proposal.sha256, mono);
  y -= 8;

  text('Signer', { f: bold, size: 12, color: forest });
  y -= 18;
  row('Full legal name', sig.name);
  row('Email', sig.email);
  row('Signed', `${when} (${sig.signedAt} UTC)`);
  row('IP address', sig.ip || 'unknown');
  row('Device / browser', sig.userAgent.slice(0, 220));
  row('Signature method', sig.method === 'drawn' ? 'Drawn by hand on screen' : 'Typed name, adopted as signature');
  row('Signature ID', sig.id, mono);
  y -= 6;

  text('Signature', { f: bold, size: 9.5 });
  const maxW = 300;
  const maxH = 90;
  const scale = Math.min(maxW / png.width, maxH / png.height, 1);
  const w = png.width * scale;
  const h = png.height * scale;
  page.drawRectangle({ x: 196, y: y - maxH + 8, width: maxW + 8, height: maxH + 4, borderColor: rgb(0.75, 0.75, 0.75), borderWidth: 0.75 });
  page.drawImage(png, { x: 200, y: y - maxH + 10 + (maxH - h) / 2, width: w, height: h });
  y -= maxH + 18;
  text(sig.name, { x: 200, size: 9.5 });
  y -= 22;

  text('The signer checked each of these statements before signing', { f: bold, size: 10, color: forest });
  y -= 15;
  for (const a of sig.agreements) {
    const lines = wrap(a, 9, 480);
    text('[X]', { f: mono, size: 9 });
    lines.forEach((l, i) => page.drawText(l, { x: left + 24, y: y - i * 11.5, size: 9, font, color: ink }));
    y -= lines.length * 11.5 + 5;
  }
  y -= 8;
  const foot = [
    `Signed through ${SITE}/sign/ using a private link sent by ${LEGAL_NAME} for this job only.`,
    'The SHA-256 fingerprint above identifies the exact proposal file the signer saw. Any change to that file changes the fingerprint.',
    `Questions about this record: ${LEGAL_NAME}, (614) 379-2170, info@rthllc.com.`,
  ];
  for (const f of foot) {
    for (const l of wrap(f, 8, 504)) {
      text(l, { size: 8, color: rgb(0.4, 0.4, 0.4) });
      y -= 10.5;
    }
  }

  doc.setTitle(ansi(`Signed proposal ${job.quoteNumber || job.jobNumber} - Rock The Hock`));
  doc.setSubject(ansi(`Signed by ${sig.name} on ${when}`));
  doc.setModificationDate(new Date(sig.signedAt));
  return doc.save();
}

// ---- emails ----

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

export async function emailWithPdf(to: string[], subject: string, text: string, filename: string, pdf: Uint8Array): Promise<string> {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to.length) return 'off';
  if (pdf.byteLength > 30 * 1024 * 1024) return 'too big to attach';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: process.env.CONFIRM_FROM || 'Rock The Hock <info@rthllc.com>',
      reply_to: 'info@rthllc.com',
      to,
      subject,
      text,
      attachments: [{ filename, content: b64(pdf) }],
    }),
  });
  if (!res.ok) console.error('Signed copy email failed', res.status, (await res.text()).slice(0, 300));
  return res.ok ? 'sent' : 'failed';
}

// ---- Notion "RTH Jobs" ----
// Adds "Contract signed", "Signed by" and "Signed contract" (the PDF) to the job's row,
// creating the row if the job has none yet.
const RTH_JOBS_DB = '42cac7342d95812b9401dfcfd6cf7856';
const NOTION_VERSION = '2022-06-28';

export async function findNotionJobPage(token: string, jobNumber: string): Promise<string | null> {
  const db = process.env.NOTION_JOBS_DB || RTH_JOBS_DB;
  const res = await fetch(`https://api.notion.com/v1/databases/${db}/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'notion-version': NOTION_VERSION },
    body: JSON.stringify({ filter: { property: 'Job number', rich_text: { equals: jobNumber } }, page_size: 1 }),
  });
  if (!res.ok) return null;
  const d = (await res.json()) as { results?: { id: string }[] };
  return d.results?.[0]?.id ?? null;
}

export async function notionAttachSigned(
  job: Job,
  sig: Signature,
  pdf: Uint8Array,
  filename: string,
  knownPageId?: string,
): Promise<string> {
  const token = process.env.NOTION_TOKEN;
  if (!token) return 'off';
  const db = process.env.NOTION_JOBS_DB || RTH_JOBS_DB;
  const headers = { authorization: `Bearer ${token}`, 'notion-version': NOTION_VERSION };
  const jsonHeaders = { ...headers, 'content-type': 'application/json' };
  const fail = async (step: string, res: Response) => {
    console.error(`Notion signed contract ${step} failed`, res.status, (await res.text()).slice(0, 300));
    return `failed (${step})`;
  };

  // Make sure the three columns exist (adding an existing column again changes nothing).
  let res = await fetch(`https://api.notion.com/v1/databases/${db}`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({
      properties: { 'Contract signed': { date: {} }, 'Signed by': { rich_text: {} }, 'Signed contract': { files: {} } },
    }),
  });
  if (!res.ok) return fail('columns', res);

  // Upload the PDF to Notion (up to 20 MB in one go).
  let fileProp: unknown[] = [];
  if (pdf.byteLength <= 20 * 1024 * 1024) {
    res = await fetch('https://api.notion.com/v1/file_uploads', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ mode: 'single_part', filename, content_type: 'application/pdf' }),
    });
    if (!res.ok) return fail('upload start', res);
    const up = (await res.json()) as { id: string };
    const fd = new FormData();
    fd.append('file', new Blob([pdf], { type: 'application/pdf' }), filename);
    res = await fetch(`https://api.notion.com/v1/file_uploads/${up.id}/send`, { method: 'POST', headers, body: fd });
    if (!res.ok) return fail('upload', res);
    fileProp = [{ type: 'file_upload', file_upload: { id: up.id }, name: filename }];
  }

  const properties: Record<string, unknown> = {
    'Contract signed': { date: { start: sig.signedAt } },
    'Signed by': { rich_text: [{ type: 'text', text: { content: `${sig.name} <${sig.email}>`.slice(0, 2000) } }] },
    'Signed contract': { files: fileProp },
  };
  const pageId = knownPageId || (await findNotionJobPage(token, job.jobNumber));
  res = pageId
    ? await fetch(`https://api.notion.com/v1/pages/${pageId}`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ properties }) })
    : await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({
          parent: { database_id: db },
          properties: {
            ...properties,
            Job: { title: [{ type: 'text', text: { content: `${job.jobNumber} ${job.title}`.slice(0, 200) } }] },
            'Job number': { rich_text: [{ type: 'text', text: { content: job.jobNumber } }] },
            'Quote number': { rich_text: [{ type: 'text', text: { content: job.quoteNumber || '' } }] },
          },
        }),
      });
  if (!res.ok) return fail('row', res);
  return fileProp.length ? 'saved with PDF' : 'saved (PDF over 20 MB, kept on the website)';
}
