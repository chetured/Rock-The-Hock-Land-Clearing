// Owner side of job payments, used by www.rthllc.com/pay/admin/.
// Every call needs the header  x-admin-key: <PAY_ADMIN_KEY>  (a long password
// set only in Netlify environment variables).
//
//   GET    /api/jobs                       -> {jobs, customers}
//   GET    /api/jobs?op=new-number         -> {jobNumber}
//   POST   /api/jobs   {job fields}        -> {job}   add or update a job
//   POST   /api/jobs?op=mark-paid {jobNumber, amount, method, note} -> {job}  cash/check/Venmo
//   POST   /api/jobs?op=invoice {jobNumber, option, name, email} -> {invoice}  Stripe emails an invoice
//   DELETE /api/jobs?job=<JOB NUMBER>      -> {ok}
import type { Config } from '@netlify/functions';
import { cents, stripe } from '../lib/stripe.mts';
import {
  EMAIL_RE,
  payOptions,
  getJob,
  json,
  listJobs,
  newJobNumber,
  normJobNumber,
  round2,
  sameSecret,
  saveJob,
  store,
  str,
  type Job,
} from '../lib/jobs.mts';

const money = (v: unknown) => {
  const n = round2(Number(String(v ?? '').replace(/[$,\s]/g, '')));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

export default async (req: Request) => {
  const adminKey = process.env.PAY_ADMIN_KEY || '';
  if (adminKey.length < 12) return json({ error: 'Set PAY_ADMIN_KEY (12+ characters) in Netlify first.' }, 503);
  if (!sameSecret(req.headers.get('x-admin-key') || '', adminKey)) return json({ error: 'Wrong admin key' }, 401);

  const url = new URL(req.url);
  const op = url.searchParams.get('op');

  if (req.method === 'GET') {
    if (op === 'new-number') return json({ jobNumber: await newJobNumber() });
    const s = store();
    const jobs = await listJobs();
    const { blobs } = await s.list({ prefix: 'customers/' });
    const customers = (await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' })))).filter(Boolean);
    return json({ jobs, customers });
  }

  if (req.method === 'DELETE') {
    const n = normJobNumber(url.searchParams.get('job'));
    if (!n) return json({ error: 'Which job?' }, 400);
    const gone = await getJob(n);
    if (gone?.proposal) await store().delete(`signtoken/${gone.proposal.token}`);
    // Signed copies and signature records stay in storage for the files.
    await store().delete(`jobs/${n}`);
    return json({ ok: true });
  }

  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  if (op === 'invoice') {
    if (!process.env.STRIPE_SECRET_KEY) return json({ error: 'Add STRIPE_SECRET_KEY in Netlify first.' }, 503);
    const job = await getJob(str(b.jobNumber, 40));
    if (!job) return json({ error: 'Job not found' }, 404);
    const options = payOptions(job);
    const option = options.find((o) => o.id === b.option) ?? options[0];
    if (!option) return json({ error: 'Nothing is due on this job.' }, 400);
    const email = str(b.email, 200).toLowerCase();
    const name = str(b.name, 120) || job.customerName || '';
    if (!EMAIL_RE.test(email)) return json({ error: "Enter the customer's email" }, 400);
    const meta = {
      job_number: job.jobNumber,
      quote_number: job.quoteNumber,
      option: option.id,
      amount: option.amount.toFixed(2),
    };
    try {
      // Reuse the Stripe customer with this email, or create one.
      const found = await stripe(`customers?email=${encodeURIComponent(email)}&limit=1`, 'GET');
      const customer = found.data?.[0] ?? (await stripe('customers', 'POST', { email, name }));
      const invoice = await stripe('invoices', 'POST', {
        customer: customer.id,
        collection_method: 'send_invoice',
        days_until_due: 7,
        auto_advance: 'false',
        description: `Rock The Hock job ${job.jobNumber} (quote ${job.quoteNumber}). You can also pay at www.rthllc.com/pay/?job=${job.jobNumber}`,
        metadata: meta,
      });
      await stripe('invoiceitems', 'POST', {
        customer: customer.id,
        invoice: invoice.id,
        amount: cents(option.amount),
        currency: 'usd',
        description: `${job.title} - ${option.label} (job ${job.jobNumber}, quote ${job.quoteNumber})`.slice(0, 500),
        metadata: meta,
      });
      await stripe(`invoices/${invoice.id}/finalize`, 'POST', {}, `finalize-${invoice.id}`);
      const sent = await stripe(`invoices/${invoice.id}/send`, 'POST', {}, `send-${invoice.id}`);
      const note = `Invoice ${sent.number} for $${option.amount.toFixed(2)} emailed to ${email} on ${new Date().toISOString().slice(0, 10)}`;
      job.notes = [job.notes, note].filter(Boolean).join(' | ').slice(0, 2000);
      await saveJob(job);
      return json({ invoice: { id: sent.id, number: sent.number, url: sent.hosted_invoice_url, amount: option.amount }, job });
    } catch (err) {
      console.error('Invoice failed', err);
      return json({ error: (err as Error).message }, 502);
    }
  }

  if (op === 'mark-paid') {
    const job = await getJob(str(b.jobNumber, 40));
    if (!job) return json({ error: 'Job not found' }, 404);
    const amount = money(b.amount);
    if (!(amount > 0)) return json({ error: 'Enter the amount received' }, 400);
    job.payments = [
      ...(job.payments ?? []),
      {
        sessionId: `manual-${Date.now()}`,
        amount,
        fee: 0,
        paidAt: new Date().toISOString(),
        name: str(b.note, 200),
        email: '',
        phone: '',
        method: str(b.method, 40) || 'Cash/check',
      },
    ];
    job.paid = round2(job.paid + amount);
    await saveJob(job);
    return json({ job });
  }

  const jobNumber = normJobNumber(b.jobNumber) || (await newJobNumber());
  const total = money(b.total);
  const title = str(b.title, 120);
  if (!title || !(total > 0)) return json({ error: 'A job needs a title and a total.' }, 400);
  const prev = await getJob(jobNumber);
  const depositPercent = Math.min(100, Math.max(0, Number(b.depositPercent ?? prev?.depositPercent ?? 50) || 0));
  const now = new Date().toISOString();
  const status = (['open', 'paid', 'closed'] as const).find((s) => s === b.status) ?? prev?.status ?? 'open';
  const job: Job = {
    ...(prev ?? {}),
    jobNumber,
    quoteNumber: str(b.quoteNumber, 60),
    title,
    description: str(b.description, 1000),
    total,
    depositPercent,
    paid: prev?.paid ?? 0,
    status: status === 'paid' ? 'open' : status, // recalculated from the balance in saveJob
    customerName: str(b.customerName, 120),
    notes: str(b.notes, 2000),
    created: prev?.created ?? now,
    updated: now,
    payments: prev?.payments ?? [],
    proposal: prev?.proposal,
    signature: prev?.signature,
    voidedSignatures: prev?.voidedSignatures,
  };
  await saveJob(job);
  return json({ job });
};

export const config: Config = { path: '/api/jobs' };
