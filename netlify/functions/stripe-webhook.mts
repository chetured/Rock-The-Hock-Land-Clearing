// Stripe tells the site when a job payment goes through, so the job's balance
// updates and an alert email goes out.
//
//   POST /api/stripe-webhook   (called by Stripe, signed)
//
// In Stripe: Developers > Webhooks > Add endpoint
//   URL     https://www.rthllc.com/api/stripe-webhook
//   Events  checkout.session.completed, checkout.session.async_payment_succeeded
// Then copy the endpoint's "Signing secret" into Netlify as STRIPE_WEBHOOK_SECRET.
// Optional: PAY_ALERT_TO = email address(es) for payment alerts (uses RESEND_API_KEY).
import type { Config } from '@netlify/functions';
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

async function applyPayment(session: Session): Promise<string> {
  if (session.payment_status !== 'paid') return 'not paid yet';
  const s = store();
  const payKey = `payments/${session.id}`;
  if ((await s.get(payKey)) !== null) return 'already recorded';

  const m = session.metadata ?? {};
  const job = await getJob(m.job_number || '');
  const amount = round2(Number(m.amount) || 0);
  const fee = round2(Number(m.fee) || 0);
  const payment = {
    sessionId: session.id,
    amount,
    fee,
    paidAt: new Date().toISOString(),
    name: m.customer_name || session.customer_details?.name || '',
    email: session.customer_details?.email || session.customer_email || '',
    phone: m.customer_phone || session.customer_details?.phone || '',
    method: 'Stripe',
    paymentIntent: session.payment_intent,
  };
  await s.setJSON(payKey, { ...payment, jobNumber: m.job_number, quoteNumber: m.quote_number });

  if (job) {
    job.payments = [...(job.payments ?? []), payment];
    job.paid = round2(job.paid + amount);
    await saveJob(job);
  }

  const lines = [
    `Payment received through rthllc.com/pay`,
    ``,
    `Job: ${m.job_number || '?'}${job ? ` - ${job.title}` : ' (job not found!)'}`,
    `Quote: ${m.quote_number || ''}`,
    `Paid: ${usd(amount)}${fee ? ` + ${usd(fee)} card fee` : ''} (${m.option || ''})`,
    job ? `Job total ${usd(job.total)}, paid so far ${usd(job.paid)}, balance ${usd(balance(job))}` : '',
    ``,
    `Customer: ${payment.name}`,
    `Email: ${payment.email}`,
    `Phone: ${payment.phone}`,
    ``,
    `Stripe: https://dashboard.stripe.com/payments/${session.payment_intent ?? ''}`,
    `Jobs: https://www.rthllc.com/pay/admin/`,
  ];
  await alertEmail(
    `PAID ${usd(amount)} - job ${m.job_number || '?'} - Rock The Hock`,
    lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'),
  ).catch((e) => console.error('Alert error', e));
  return 'recorded';
}

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return json({ error: 'Webhook not set up' }, 503);
  const raw = await req.text();
  const ok = await verifyStripeSignature(raw, req.headers.get('stripe-signature') || '', secret);
  if (!ok) return json({ error: 'Bad signature' }, 400);

  const event = JSON.parse(raw) as { type: string; data: { object: Session } };
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const result = await applyPayment(event.data.object);
    return json({ received: true, result });
  }
  return json({ received: true });
};

export const config: Config = { path: '/api/stripe-webhook' };
