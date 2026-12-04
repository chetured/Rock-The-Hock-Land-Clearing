// Customer side of "Pay for your job" (www.rthllc.com/pay/).
//
//   POST /api/pay?op=register   {customer}                  -> {ok}
//   POST /api/pay?op=lookup     {customer, jobNumber}       -> {job}
//   POST /api/pay?op=checkout   {customer, jobNumber, option} -> {url}  (Stripe Checkout)
//   GET  /api/pay?op=status&session_id=cs_...              -> {paid, amount, jobNumber}
//
// A customer must register (name, email, phone) before a job can be looked up or paid.
// Settings in Netlify (Project configuration > Environment variables):
//   STRIPE_SECRET_KEY   Stripe secret key (sk_live_... or sk_test_...), or a restricted
//                       key with write access to Checkout Sessions
//   CARD_FEE_PERCENT    optional card fee added on top, 0 to 3 (off when not set)
import type { Config, Context } from '@netlify/functions';
import {
  cardFeePercent,
  cleanCustomer,
  getJob,
  ipHash,
  json,
  payOptions,
  publicJob,
  round2,
  store,
  str,
  type Customer,
} from '../lib/jobs.mts';

const MAX_LOOKUPS_PER_HOUR = 15;
const SITE = 'https://www.rthllc.com';

async function overLimit(context: Context): Promise<boolean> {
  try {
    const s = store();
    const key = `rate/${new Date().toISOString().slice(0, 13)}/${await ipHash(context.ip)}`;
    const count = Number((await s.get(key)) || 0);
    if (count >= MAX_LOOKUPS_PER_HOUR) return true;
    await s.set(key, String(count + 1));
  } catch (err) {
    console.error('Rate check failed', err);
  }
  return false;
}

async function register(c: Customer) {
  const s = store();
  const key = `customers/${c.email}`;
  const prev = (await s.get(key, { type: 'json' })) as (Customer & { registered: string; jobs: string[] }) | null;
  await s.setJSON(key, {
    ...c,
    registered: prev?.registered ?? new Date().toISOString(),
    lastSeen: new Date().toISOString(),
    jobs: prev?.jobs ?? [],
  });
}

async function rememberJob(c: Customer, jobNumber: string) {
  const s = store();
  const key = `customers/${c.email}`;
  const rec = ((await s.get(key, { type: 'json' })) as Record<string, unknown> | null) ?? { ...c };
  const jobs = new Set(Array.isArray(rec.jobs) ? (rec.jobs as string[]) : []);
  jobs.add(jobNumber);
  await s.setJSON(key, { ...rec, jobs: [...jobs], lastSeen: new Date().toISOString() });
}

// Stripe takes form-encoded bodies with bracketed keys.
function form(obj: Record<string, unknown>, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function stripe(path: string, method: 'GET' | 'POST', body?: Record<string, unknown>) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: body ? form(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data?.error?.message ?? 'error'}`);
  return data;
}

const cents = (dollars: number) => Math.round(dollars * 100);

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const op = url.searchParams.get('op');

  if (op === 'status' && req.method === 'GET') {
    const id = url.searchParams.get('session_id') || '';
    if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return json({ error: 'Bad session' }, 400);
    try {
      const s = await stripe(`checkout/sessions/${id}`, 'GET');
      return json({
        paid: s.payment_status === 'paid',
        amount: (s.amount_total ?? 0) / 100,
        jobNumber: s.metadata?.job_number ?? '',
      });
    } catch (err) {
      console.error(err);
      return json({ error: 'Could not check that payment' }, 502);
    }
  }

  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (str(body.company)) return json({ ok: true }); // honeypot
  const customer = cleanCustomer(body.customer);
  if (!customer) return json({ error: 'Please enter your name, email and a 10-digit phone number.' }, 400);

  if (op === 'register') {
    await register(customer);
    return json({ ok: true });
  }

  if (op === 'lookup') {
    if (await overLimit(context)) return json({ error: 'Too many tries. Please call (614) 379-2170.' }, 429);
    await register(customer);
    const job = await getJob(str(body.jobNumber, 40));
    if (!job) {
      return json({ error: 'We could not find that job number. Check your proposal or invoice, or call (614) 379-2170.' }, 404);
    }
    await rememberJob(customer, job.jobNumber);
    return json({ job: publicJob(job) });
  }

  if (op === 'checkout') {
    if (!process.env.STRIPE_SECRET_KEY) {
      return json({ error: 'Online payments are not turned on yet. Please call (614) 379-2170.' }, 503);
    }
    const job = await getJob(str(body.jobNumber, 40));
    if (!job) return json({ error: 'Job not found' }, 404);
    const option = payOptions(job).find((o) => o.id === body.option);
    if (!option) return json({ error: 'This job has nothing due right now.' }, 400);

    const feePct = cardFeePercent();
    const fee = round2((option.amount * feePct) / 100);
    const meta = {
      job_number: job.jobNumber,
      quote_number: job.quoteNumber,
      option: option.id,
      amount: option.amount.toFixed(2),
      fee: fee.toFixed(2),
      customer_name: customer.name,
      customer_phone: customer.phone,
    };
    const lineItems: Record<string, unknown> = {
      0: {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: cents(option.amount),
          product_data: {
            name: `Job ${job.jobNumber}: ${job.title}`.slice(0, 250),
            description: `${option.label} - Quote ${job.quoteNumber}`.slice(0, 500),
          },
        },
      },
    };
    if (fee > 0) {
      lineItems[1] = {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: cents(fee),
          product_data: { name: `Card processing fee (${feePct}%)` },
        },
      };
    }
    try {
      const session = await stripe('checkout/sessions', 'POST', {
        mode: 'payment',
        line_items: lineItems,
        customer_email: customer.email,
        client_reference_id: job.jobNumber,
        metadata: meta,
        payment_intent_data: {
          description: `Rock The Hock job ${job.jobNumber} (quote ${job.quoteNumber}) - ${option.label}`.slice(0, 1000),
          metadata: meta,
        },
        // When a card fee is charged, keep it to cards; otherwise Stripe shows every
        // method turned on in the Stripe dashboard (cards, bank account, wallets).
        ...(fee > 0 ? { payment_method_types: { 0: 'card' } } : {}),
        success_url: `${SITE}/pay/?paid=1&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${SITE}/pay/?job=${encodeURIComponent(job.jobNumber)}`,
      });
      await rememberJob(customer, job.jobNumber);
      return json({ url: session.url });
    } catch (err) {
      console.error('Checkout failed', err);
      return json({ error: 'Could not start the payment. Please try again or call (614) 379-2170.' }, 502);
    }
  }

  return json({ error: 'Not found' }, 404);
};

export const config: Config = { path: '/api/pay' };
