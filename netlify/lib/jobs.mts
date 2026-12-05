// Jobs customers can pay for on www.rthllc.com/pay/, kept in Netlify Blobs
// (store "rth-jobs"). Jobs are added and edited at www.rthllc.com/pay/admin/.
//
//   jobs/<JOB NUMBER>        one Job
//   customers/<email>        a customer's simple registration (name, email, phone)
//   payments/<session id>    one paid Stripe Checkout session
//   rate/<hour>/<ip hash>    lookup counter, so job numbers can't be guessed by a bot
import { getStore } from '@netlify/blobs';

export type Payment = {
  sessionId: string;
  amount: number; // dollars applied to the job (card fee not included)
  fee: number; // card fee charged on top, if any
  paidAt: string;
  name: string;
  email: string;
  phone: string;
  method: string; // "Stripe" or how it was marked by hand (cash, check, Venmo...)
  paymentIntent?: string;
};

export type Job = {
  jobNumber: string; // what the customer types, like 1001-K7QX
  quoteNumber: string; // proposal number, like RTH-261130-01
  title: string; // short public name of the work
  description: string; // what the customer sees under the title
  total: number; // contract total in dollars, tax included
  depositPercent: number; // first payment offered, 50 by our standard terms
  paid: number; // dollars received through the site or marked by hand
  status: 'open' | 'paid' | 'closed';
  customerName?: string; // private, only shown on the admin page
  notes?: string; // private, only shown on the admin page
  created: string;
  updated: string;
  payments: Payment[];
  proposal?: import('./sign.mts').Proposal; // PDF uploaded for e-signing
  signature?: import('./sign.mts').Signature; // the customer's e-signature, once signed
  voidedSignatures?: import('./sign.mts').Signature[]; // earlier signatures cleared by the owner (files kept)
  // Office (www.rthllc.com/office/): the whole lead -> quote -> paid flow on one record.
  customer?: import('./office.mts').JobCustomer; // private contact details and job site
  quote?: import('./office.mts').Quote; // the quote builder's inputs; total above is computed from it
  leadId?: string; // the website estimate request this job came from
  quoteEdited?: string; // quote changed after the proposal PDF was made
  proposalSentAt?: string; // when the owner marked the signing link as sent
  lost?: { at: string; reason: string }; // customer said no / not a fit
  events?: { at: string; text: string }[]; // office timeline
};

// The first job, loaded the first time the store is empty. No names or
// addresses here: this repository is public.
const SEED_VERSION = 2;
const SEED_JOBS: Job[] = [
  {
    jobNumber: '1001-RMDR',
    quoteNumber: 'RTH-261130-01',
    title: 'Driveway drain and gravel repair',
    description: 'Driveway drain line, catch basin and gravel repair per proposal RTH-261130-01.',
    total: 2350,
    depositPercent: 50,
    paid: 0,
    status: 'open',
    created: '2026-12-04T00:00:00.000Z',
    updated: '2026-12-04T00:00:00.000Z',
    payments: [],
  },
];

export const store = () => getStore({ name: 'rth-jobs', consistency: 'strong' });

export const normJobNumber = (v: unknown) =>
  (typeof v === 'string' ? v : '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);

let seeded = false;
async function seed() {
  if (seeded) return;
  seeded = true;
  const s = store();
  // Bump SEED_VERSION when a seed job changes; unpaid seed jobs are then refreshed once.
  const flag = `seeded/v${SEED_VERSION}`;
  if ((await s.get(flag)) !== null) return;
  for (const j of SEED_JOBS) {
    const prev = (await s.get(`jobs/${j.jobNumber}`, { type: 'json' })) as Job | null;
    if (!prev || !(prev.paid > 0)) await s.setJSON(`jobs/${j.jobNumber}`, j);
  }
  await s.set(flag, new Date().toISOString());
}

export async function getJob(jobNumber: string): Promise<Job | null> {
  await seed();
  const n = normJobNumber(jobNumber);
  if (!n) return null;
  return ((await store().get(`jobs/${n}`, { type: 'json' })) as Job | null) ?? null;
}

export async function saveJob(job: Job): Promise<void> {
  job.updated = new Date().toISOString();
  job.paid = round2(job.paid);
  if (job.status !== 'closed') job.status = balance(job) <= 0 ? 'paid' : 'open';
  await store().setJSON(`jobs/${job.jobNumber}`, job);
}

export async function listJobs(): Promise<Job[]> {
  await seed();
  const s = store();
  const { blobs } = await s.list({ prefix: 'jobs/' });
  const jobs = await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' }) as Promise<Job | null>));
  return jobs.filter((j): j is Job => !!j).sort((a, b) => b.created.localeCompare(a.created));
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const balance = (j: Job) => round2(Math.max(0, j.total - j.paid));

export type PayOption = { id: 'deposit' | 'balance'; label: string; amount: number };

// What the customer may pay right now: the deposit first (if nothing is paid yet),
// or the rest of the balance.
export function payOptions(j: Job): PayOption[] {
  const bal = balance(j);
  if (j.status !== 'open' || bal <= 0) return [];
  const out: PayOption[] = [];
  const deposit = round2((j.total * (j.depositPercent || 0)) / 100);
  if (j.paid <= 0 && deposit > 0 && deposit < bal) {
    out.push({ id: 'deposit', label: `${j.depositPercent}% deposit to get on the schedule`, amount: deposit });
  }
  out.push({ id: 'balance', label: j.paid > 0 ? 'Remaining balance' : 'Pay in full', amount: bal });
  return out;
}

// Card fee added on top of a card payment, from CARD_FEE_PERCENT (off unless set).
export const cardFeePercent = () => {
  const p = Number(process.env.CARD_FEE_PERCENT || 0);
  return Number.isFinite(p) && p > 0 && p <= 3 ? p : 0;
};

// What anyone who knows the job number may see. No customer name, address or notes.
export function publicJob(j: Job) {
  return {
    jobNumber: j.jobNumber,
    quoteNumber: j.quoteNumber,
    title: j.title,
    description: j.description,
    total: j.total,
    paid: j.paid,
    balance: balance(j),
    status: j.status,
    signed: !!j.signature,
    options: payOptions(j),
    cardFeePercent: cardFeePercent(),
  };
}

// A job number nobody can guess: next number in sequence plus 4 random letters.
export async function newJobNumber(): Promise<string> {
  const jobs = await listJobs();
  const max = jobs.reduce((m, j) => Math.max(m, parseInt(j.jobNumber, 10) || 1000), 1000);
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const rand = crypto.getRandomValues(new Uint8Array(4));
  return `${max + 1}-${[...rand].map((b) => letters[b % letters.length]).join('')}`;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Customer = { name: string; email: string; phone: string };

export function cleanCustomer(raw: unknown): Customer | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const c = { name: str(r.name, 120), email: str(r.email, 200).toLowerCase(), phone: str(r.phone, 40) };
  if (c.name.length < 2 || !EMAIL_RE.test(c.email) || c.phone.replace(/\D/g, '').length < 10) return null;
  return c;
}

// Emails a payment alert to PAY_ALERT_TO through Resend (off until both are set).
export async function alertEmail(subject: string, text: string): Promise<string> {
  const key = process.env.RESEND_API_KEY;
  const to = (process.env.PAY_ALERT_TO || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!key || !to.length) return 'off';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.CONFIRM_FROM || 'Rock The Hock <info@rthllc.com>', to, subject, text }),
  });
  if (!res.ok) console.error('Payment alert email failed', res.status, (await res.text()).slice(0, 300));
  return res.ok ? 'ok' : 'failed';
}

export const usd = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Constant-time string compare for the admin key.
export function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function ipHash(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip || 'unknown'));
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
