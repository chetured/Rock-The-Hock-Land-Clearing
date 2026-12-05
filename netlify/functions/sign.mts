// E-signing of customer proposals. See netlify/lib/sign.mts for how files are kept.
//
// Customer (private link www.rthllc.com/sign/?t=<token>):
//   GET  /api/sign?op=info&t=               -> {doc}   job, proposal and signed status
//   GET  /api/sign?op=pdf&t=                the proposal PDF to read
//   GET  /api/sign?op=signed-pdf&t=         the signed copy, once signed
//   POST /api/sign?op=sign  {t, name, email, method, signature (PNG data URL), agree[]}
//
// Owner (header x-admin-key: <PAY_ADMIN_KEY>), used by /pay/admin/:
//   POST /api/sign?op=upload-start  {jobNumber, name, size}   -> {pieceSize}
//   PUT  /api/sign?op=upload-piece&job=&n=   raw bytes (<= 4 MB)
//   POST /api/sign?op=upload-finish {jobNumber}               -> {job, link}
//   GET  /api/sign?op=admin-pdf&job=&which=proposal|signed&sig=   download
//   POST /api/sign?op=reset {jobNumber}   clears a signature so the job can be signed again
//                                          (the old signed copy and record are kept)
import type { Config, Context } from '@netlify/functions';
import { PDFDocument } from 'pdf-lib';
import { EMAIL_RE, getJob, json, normJobNumber, sameSecret, saveJob, store, str, usd } from '../lib/jobs.mts';
import { getTicket } from '../lib/dispatch.mts';
import {
  AGREEMENTS,
  MAX_PDF,
  PIECE,
  buildSignedPdf,
  emailWithPdf,
  jobForToken,
  notionAttachSigned,
  randomToken,
  readFile,
  saveFile,
  sha256Hex,
  streamFile,
  type Signature,
} from '../lib/sign.mts';

const SITE = 'https://www.rthllc.com';

const signedName = (quote: string, job: string) => `Signed-proposal-${(quote || job).replace(/[^\w-]+/g, '')}.pdf`;

function signerView(job: NonNullable<Awaited<ReturnType<typeof getJob>>>) {
  const p = job.proposal!;
  return {
    jobNumber: job.jobNumber,
    quoteNumber: job.quoteNumber,
    title: job.title,
    description: job.description,
    total: job.total,
    pages: p.pages,
    fileName: p.name,
    agreements: AGREEMENTS,
    canPay: job.status === 'open',
    signed: job.signature ? { name: job.signature.name, signedAt: job.signature.signedAt, id: job.signature.id } : null,
  };
}

async function admin(req: Request, url: URL, op: string): Promise<Response> {
  const adminKey = process.env.PAY_ADMIN_KEY || '';
  if (adminKey.length < 12) return json({ error: 'Set PAY_ADMIN_KEY (12+ characters) in Netlify first.' }, 503);
  if (!sameSecret(req.headers.get('x-admin-key') || '', adminKey)) return json({ error: 'Wrong admin key' }, 401);
  const s = store();

  if (op === 'admin-pdf' && req.method === 'GET') {
    const job = await getJob(url.searchParams.get('job') || '');
    if (!job) return json({ error: 'Job not found' }, 404);
    if (url.searchParams.get('which') === 'signed') {
      const id = url.searchParams.get('sig') || job.signature?.id || '';
      if (!/^[A-Za-z0-9]+$/.test(id)) return json({ error: 'Not signed yet' }, 404);
      return streamFile(`signed/${job.jobNumber}/${id}`, signedName(job.quoteNumber, job.jobNumber), true);
    }
    if (!job.proposal) return json({ error: 'No proposal uploaded' }, 404);
    return streamFile(`proposals/${job.jobNumber}`, job.proposal.name, true);
  }

  if (op === 'upload-piece' && req.method === 'PUT') {
    const n = Number(url.searchParams.get('n'));
    const jobNumber = normJobNumber(url.searchParams.get('job'));
    const up = (await s.get(`upload/${jobNumber}`, { type: 'json' })) as { size: number } | null;
    if (!up || !Number.isInteger(n) || n < 0 || n * PIECE >= up.size) return json({ error: 'Bad piece' }, 400);
    const body = await req.arrayBuffer();
    if (!body.byteLength || body.byteLength > PIECE) return json({ error: 'Bad piece size' }, 400);
    await s.set(`upload/${jobNumber}/c/${String(n).padStart(5, '0')}`, body);
    return json({ ok: true });
  }

  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const job = await getJob(str(b.jobNumber, 40));
  if (!job) return json({ error: 'Save the job first, then add its proposal.' }, 404);

  if (op === 'upload-start') {
    if (job.signature) return json({ error: 'This job is already signed. Use "Clear signature" first to send a new version.' }, 409);
    const size = Number(b.size);
    if (!(size > 0 && size <= MAX_PDF)) return json({ error: 'The PDF must be under 40 MB.' }, 413);
    const { blobs } = await s.list({ prefix: `upload/${job.jobNumber}/` });
    await Promise.all(blobs.map((x) => s.delete(x.key)));
    await s.setJSON(`upload/${job.jobNumber}`, { size, name: str(b.name, 120) || 'proposal.pdf' });
    return json({ pieceSize: PIECE });
  }

  if (op === 'upload-finish') {
    if (job.signature) return json({ error: 'This job is already signed.' }, 409);
    const up = (await s.get(`upload/${job.jobNumber}`, { type: 'json' })) as { size: number; name: string } | null;
    if (!up) return json({ error: 'Start the upload again.' }, 400);
    const pieces = Math.ceil(up.size / PIECE);
    const bytes = new Uint8Array(up.size);
    for (let n = 0, at = 0; n < pieces; n++) {
      const part = (await s.get(`upload/${job.jobNumber}/c/${String(n).padStart(5, '0')}`, { type: 'arrayBuffer' })) as ArrayBuffer | null;
      if (!part) return json({ error: `Piece ${n + 1} of ${pieces} is missing. Try again.` }, 409);
      bytes.set(new Uint8Array(part), at);
      at += part.byteLength;
    }
    let pages = 0;
    try {
      pages = (await PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount();
    } catch {
      return json({ error: 'That file is not a PDF we can read.' }, 415);
    }
    const m = await saveFile(`proposals/${job.jobNumber}`, bytes, up.name, pages);
    const token = job.proposal?.token || randomToken();
    job.proposal = { name: up.name, size: m.size, sha256: m.sha256, pages, uploaded: m.saved, token };
    await saveJob(job);
    await s.set(`signtoken/${token}`, job.jobNumber);
    const { blobs } = await s.list({ prefix: `upload/${job.jobNumber}` });
    await Promise.all(blobs.map((x) => s.delete(x.key)));
    return json({ job, link: `${SITE}/sign/?t=${token}` });
  }

  if (op === 'reset') {
    if (!job.signature) return json({ error: 'This job is not signed.' }, 400);
    job.voidedSignatures = [...(job.voidedSignatures ?? []), job.signature];
    job.signature = undefined;
    await saveJob(job);
    return json({ job });
  }

  return json({ error: 'Not found' }, 404);
}

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const op = url.searchParams.get('op') || '';
  if (['upload-start', 'upload-piece', 'upload-finish', 'admin-pdf', 'reset'].includes(op)) return admin(req, url, op);

  if (req.method === 'GET') {
    const jobNumber = await jobForToken(url.searchParams.get('t') || '');
    const job = jobNumber ? await getJob(jobNumber) : null;
    if (!job?.proposal || job.proposal.token !== url.searchParams.get('t')) {
      return json({ error: 'This signing link is not valid. Please call (614) 379-2170.' }, 404);
    }
    if (op === 'info') return json({ doc: signerView(job) });
    if (op === 'pdf') return streamFile(`proposals/${job.jobNumber}`, job.proposal.name, url.searchParams.get('download') === '1');
    if (op === 'signed-pdf' && job.signature) {
      return streamFile(`signed/${job.jobNumber}/${job.signature.id}`, signedName(job.quoteNumber, job.jobNumber), true);
    }
    return json({ error: 'Not found' }, 404);
  }

  if (op !== 'sign' || req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const text = await req.text();
  if (text.length > 1_500_000) return json({ error: 'Signature image is too large. Please clear it and sign again.' }, 413);
  let b: Record<string, unknown> = {};
  try {
    b = (JSON.parse(text || '{}') ?? {}) as Record<string, unknown>;
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  const t = str(b.t, 80);
  const jobNumber = await jobForToken(t);
  const job = jobNumber ? await getJob(jobNumber) : null;
  if (!job?.proposal || job.proposal.token !== t) return json({ error: 'This signing link is not valid.' }, 404);
  if (job.signature) return json({ error: 'This proposal is already signed.', doc: signerView(job) }, 409);

  const name = str(b.name, 120).replace(/\s+/g, ' ');
  const email = str(b.email, 200).toLowerCase();
  const agree = Array.isArray(b.agree) ? b.agree : [];
  if (name.length < 3 || !name.includes(' ')) return json({ error: 'Please type your full legal name (first and last).' }, 400);
  if (!EMAIL_RE.test(email)) return json({ error: 'Please enter your email so we can send you the signed copy.' }, 400);
  if (agree.length !== AGREEMENTS.length || !agree.every((a) => a === true)) {
    return json({ error: 'Please check all three boxes to sign.' }, 400);
  }
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(str(b.signature, 1_400_000));
  if (!m) return json({ error: 'Please sign in the box.' }, 400);
  const png = new Uint8Array(Buffer.from(m[1], 'base64'));
  if (png.byteLength < 200) return json({ error: 'Please sign in the box.' }, 400);

  const original = await readFile(`proposals/${job.jobNumber}`);
  if (!original) return json({ error: 'The proposal file is missing. Please call (614) 379-2170.' }, 500);
  if ((await sha256Hex(original.bytes)) !== job.proposal.sha256) {
    console.error('Proposal hash mismatch', job.jobNumber);
    return json({ error: 'The proposal file could not be verified. Please call (614) 379-2170.' }, 500);
  }

  const base = {
    id: randomToken(12),
    name,
    email,
    method: b.method === 'typed' ? ('typed' as const) : ('drawn' as const),
    signedAt: new Date().toISOString(),
    ip: context.ip || req.headers.get('x-nf-client-connection-ip') || '',
    userAgent: (req.headers.get('user-agent') || '').slice(0, 400),
    originalSha256: job.proposal.sha256,
    agreements: AGREEMENTS,
  };
  let signedPdf: Uint8Array;
  try {
    signedPdf = await buildSignedPdf(original.bytes, job, job.proposal, base, png);
  } catch (err) {
    console.error('Signed PDF build failed', err);
    return json({ error: 'We could not finish the signed copy. Please try again or call (614) 379-2170.' }, 500);
  }
  const sm = await saveFile(`signed/${job.jobNumber}/${base.id}`, signedPdf, signedName(job.quoteNumber, job.jobNumber), original.manifest.pages + 1);
  const sig: Signature = { ...base, signedSha256: sm.sha256, signedSize: sm.size };

  // Save the signature first, so it is on record even if an email or Notion step fails.
  job.signature = sig;
  job.notes = [job.notes, `Proposal e-signed by ${name} on ${sig.signedAt.slice(0, 10)}`].filter(Boolean).join(' | ').slice(0, 2000);
  await saveJob(job);
  await store().setJSON(`signatures/${job.jobNumber}/${sig.id}`, { jobNumber: job.jobNumber, quoteNumber: job.quoteNumber, ...sig });

  // Then copies: owner, signer, Notion.
  const file = signedName(job.quoteNumber, job.jobNumber);
  const owners = (process.env.PAY_ALERT_TO || '').split(',').map((x) => x.trim()).filter(Boolean);
  const [emailedOwner, emailedSigner, notion] = await Promise.all([
    emailWithPdf(
      owners,
      `SIGNED: ${job.quoteNumber || job.jobNumber} ${job.title} (${usd(job.total)})`,
      [
        `${name} (${email}) e-signed proposal ${job.quoteNumber} for job ${job.jobNumber}.`,
        `Signed ${sig.signedAt} from IP ${sig.ip || 'unknown'}.`,
        `Signed copy attached. It is also on ${SITE}/pay/admin/.`,
      ].join('\n'),
      file,
      signedPdf,
    ).catch(() => 'failed'),
    emailWithPdf(
      [email],
      `Your signed Rock The Hock proposal ${job.quoteNumber}`,
      [
        `Hi ${name.split(' ')[0]},`,
        '',
        `Thank you for signing proposal ${job.quoteNumber} (${job.title}). Your signed copy is attached for your records.`,
        job.status === 'open' ? `You can pay your deposit online any time at ${SITE}/pay/?job=${job.jobNumber}` : '',
        '',
        'Questions? Call or text (614) 379-2170.',
        'Rock The Hock',
      ]
        .filter((l, i, a) => l !== '' || a[i - 1] !== '')
        .join('\n'),
      file,
      signedPdf,
    ).catch(() => 'failed'),
    getTicket(job.jobNumber)
      .then((tk) => notionAttachSigned(job, sig, signedPdf, file, tk?.notionPageId))
      .catch((err) => {
        console.error('Notion signed contract failed', err);
        return 'failed';
      }),
  ]);
  const latest = (await getJob(job.jobNumber)) ?? job;
  if (latest.signature?.id === sig.id) {
    latest.signature = { ...latest.signature, emailedOwner, emailedSigner, notion };
    await saveJob(latest);
  }
  return json({ doc: signerView(latest), emailedSigner });
};

export const config: Config = { path: '/api/sign' };
