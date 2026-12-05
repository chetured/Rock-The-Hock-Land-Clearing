// Stripe tells the site when a job payment goes through, so the job's balance
// updates and an alert email goes out.
//
//   POST /api/stripe-webhook   (called by Stripe, signed)
//
// In Stripe: Developers > Webhooks > Add endpoint
//   URL     https://www.rthllc.com/api/stripe-webhook
//   Events  checkout.session.completed, checkout.session.async_payment_succeeded,
//           invoice.paid, charge.refunded
// Then copy the endpoint's "Signing secret" into Netlify as STRIPE_WEBHOOK_SECRET.
// Optional: PAY_ALERT_TO = email address(es) for payment alerts (uses RESEND_API_KEY).
import type { Config } from '@netlify/functions';
import { stripe } from '../lib/stripe.mts';
import { alertEmail, balance, getJob, json, round2, saveJob, store, usd } from '../lib/jobs.mts';

const TOLERANCE_SECONDS = 300;

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyStripeSignature(raw: string, header: string, secret: string, now = Date.now()): Promise<boolean> {
  const parts = header.split(',').map((p) => p.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > TOLERANCE_SECONDS) return false;
  const expected = await hmacHex(secret, `${t}.${raw}`);
  return sigs.some((s) => s.length === expected.length && [...s].every((c, i) => c === expected[i]));
}

type Session = {
  id: string;
  payment_status: string;
  amount_total: number;
  customer_details?: { email?: string; name?: string; phone?: string };
  customer_email?: string;
  payment_intent?: string;
  metadata?: Record<string, string>;
};

type Invoice = {
  id: string;
  number?: string;
  amount_paid: number;
  customer_email?: string;
  customer_name?: string;
  customer_phone?: string;
  payment_intent?: string;
  hosted_invoice_url?: string;
  metadata?: Record<string, string>;
};

type Charge = {
  id: string;
  amount_refunded: number;
  payment_intent?: string;
  metadata?: Record<string, string>;
};

type Incoming = {
  id: string; // checkout session or invoice id, used to record each payment once
  jobNumber: string;
  quoteNumber: string;
  option: string;
  amount: number;
  fee: number;
  name: string;
  email: string;
  phone: string;
  method: string;
  paymentIntent?: string;
};

async function recordPayment(p: Incoming): Promise<string> {
  const s = store();
  const payKey = `payments/${p.id}`;
  if ((await s.get(payKey)) !== null) return 'already recorded';

  const job = await getJob(p.jobNumber);
  const payment = {
    sessionId: p.id,
    amount: p.amount,
    fee: p.fee,
    paidAt: new Date().toISOString(),
    name: p.name,
    email: p.email,
    phone: p.phone,
    method: p.method,
    paymentIntent: p.paymentIntent,
  };
  await s.setJSON(payKey, { ...payment, jobNumber: p.jobNumber, quoteNumber: p.quoteNumber });
  if (p.paymentIntent) await s.setJSON(`by-intent/${p.paymentIntent}`, { payKey, jobNumber: p.jobNumber, refunded: 0 });

  if (job) {
    job.payments = [...(job.payments ?? []), payment];
    job.paid = round2(job.paid + p.amount);
    await saveJob(job);
  }

  const lines = [
    `Payment received (${p.method})`,
    ``,
    `Job: ${p.jobNumber || '?'}${job ? ` - ${job.title}` : ' (job not found!)'}`,
    `Quote: ${p.quoteNumber || ''}`,
    `Paid: ${usd(p.amount)}${p.fee ? ` + ${usd(p.fee)} card fee` : ''} (${p.option || ''})`,
    job ? `Job total ${usd(job.total)}, paid so far ${usd(job.paid)}, balance ${usd(balance(job))}` : '',
    ``,
    `Customer: ${p.name}`,
    `Email: ${p.email}`,
    `Phone: ${p.phone}`,
    ``,
    `Stripe: https://dashboard.stripe.com/payments/${p.paymentIntent ?? ''}`,
    `Jobs: https://www.rthllc.com/pay/admin/`,
  ];
  await alertEmail(
    `PAID ${usd(p.amount)} - job ${p.jobNumber || '?'} - Rock The Hock`,
    lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'),
  ).catch((e) => console.error('Alert error', e));
  return 'recorded';
}

function fromSession(session: Session): Incoming | null {
  if (session.payment_status !== 'paid') return null;
  const m = session.metadata ?? {};
  return {
    id: session.id,
    jobNumber: m.job_number || '',
    quoteNumber: m.quote_number || '',
    option: m.option || '',
    amount: round2(Number(m.amount) || 0),
    fee: round2(Number(m.fee) || 0),
    name: m.customer_name || session.customer_details?.name || '',
    email: session.customer_details?.email || session.customer_email || '',
    phone: m.customer_phone || session.customer_details?.phone || '',
    method: 'Stripe (pay page)',
    paymentIntent: session.payment_intent,
  };
}

async function fromInvoice(inv: Invoice): Promise<Incoming | null> {
  const m = inv.metadata ?? {};
  if (!m.job_number) return null; // not one of our job invoices
  return {
    id: inv.id,
    jobNumber: m.job_number,
    quoteNumber: m.quote_number || '',
    option: m.option || 'invoice',
    amount: round2(Number(m.amount) || inv.amount_paid / 100),
    fee: 0,
    name: inv.customer_name || '',
    email: inv.customer_email || '',
    phone: inv.customer_phone || '',
    method: `Stripe invoice ${inv.number ?? ''}`.trim(),
    paymentIntent: inv.payment_intent || (await invoiceIntent(inv.id)),
  };
}

// Newer Stripe API versions (basil and later) list an invoice's payments separately
// instead of putting payment_intent on the invoice. Refunds are matched by it.
async function invoiceIntent(invoiceId: string): Promise<string | undefined> {
  try {
    const r = await stripe(`invoice_payments?invoice=${encodeURIComponent(invoiceId)}&limit=10`, 'GET');
    const paid = (r.data ?? []).find((p: { status?: string }) => p.status === 'paid') ?? r.data?.[0];
    return paid?.payment?.payment_intent || undefined;
  } catch (err) {
    console.error('Could not look up invoice payment', err);
    return undefined;
  }
}

// A refund in Stripe puts the refunded amount back on the job's balance.
async function applyRefund(charge: Charge): Promise<string> {
  if (!charge.payment_intent) return 'no payment intent';
  const s = store();
  const key = `by-intent/${charge.payment_intent}`;
  const link = (await s.get(key, { type: 'json' })) as { jobNumber: string; refunded: number } | null;
  if (!link) return 'not a job payment';
  const total = round2(charge.amount_refunded / 100);
  const delta = round2(total - (link.refunded || 0));
  if (delta <= 0) return 'already applied';
  await s.setJSON(key, { ...link, refunded: total });
  const job = await getJob(link.jobNumber);
  if (job) {
    job.paid = round2(Math.max(0, job.paid - delta));
    job.payments = [
      ...(job.payments ?? []),
      { sessionId: `refund-${charge.id}-${total}`, amount: -delta, fee: 0, paidAt: new Date().toISOString(), name: '', email: '', phone: '', method: 'Stripe refund', paymentIntent: charge.payment_intent },
    ];
    await saveJob(job);
  }
  await alertEmail(
    `REFUND ${usd(delta)} - job ${link.jobNumber} - Rock The Hock`,
    `A Stripe refund of ${usd(delta)} was applied to job ${link.jobNumber}.${job ? ` Balance is now ${usd(balance(job))}.` : ''}\nJobs: https://www.rthllc.com/pay/admin/`,
  ).catch((e) => console.error('Alert error', e));
  return 'refund applied';
}

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return json({ error: 'Webhook not set up' }, 503);
  const raw = await req.text();
  const ok = await verifyStripeSignature(raw, req.headers.get('stripe-signature') || '', secret);
  if (!ok) return json({ error: 'Bad signature' }, 400);

  const event = JSON.parse(raw) as { type: string; data: { object: unknown } };
  let result = 'ignored';
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const p = fromSession(event.data.object as Session);
    result = p ? await recordPayment(p) : 'not paid yet';
  } else if (event.type === 'invoice.paid') {
    const p = await fromInvoice(event.data.object as Invoice);
    result = p ? await recordPayment(p) : 'not a job invoice';
  } else if (event.type === 'charge.refunded') {
    result = await applyRefund(event.data.object as Charge);
  }
  return json({ received: true, result });
};

export const config: Config = { path: '/api/stripe-webhook' };
