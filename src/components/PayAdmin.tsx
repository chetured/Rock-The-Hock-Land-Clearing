// Owner page at /pay/admin/: add jobs customers can pay for, see payments and
// who registered. Needs the PAY_ADMIN_KEY set in Netlify.
import { useEffect, useState } from 'react';

type Payment = { sessionId: string; amount: number; fee: number; paidAt: string; name: string; email: string; phone: string; method: string };
type Job = {
  jobNumber: string;
  quoteNumber: string;
  title: string;
  description: string;
  total: number;
  depositPercent: number;
  paid: number;
  status: 'open' | 'paid' | 'closed';
  customerName?: string;
  notes?: string;
  created: string;
  payments: Payment[];
};
type Customer = { name: string; email: string; phone: string; registered: string; lastSeen?: string; jobs?: string[] };

const KEY = 'rth-pay-admin-key';
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const input = 'mt-1 w-full rounded border border-charcoal/25 bg-white px-2 py-2 text-sm';
const blank = { jobNumber: '', quoteNumber: '', title: '', description: '', total: '', depositPercent: '50', customerName: '', notes: '', status: 'open' };

export default function PayAdmin() {
  const [key, setKey] = useState('');
  const [authed, setAuthed] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [form, setForm] = useState<Record<string, string>>(blank);
  const [msg, setMsg] = useState('');

  async function api(path: string, init: RequestInit = {}) {
    const res = await fetch(`/api/jobs${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-admin-key': key, ...(init.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  async function load() {
    try {
      const d = await api('');
      setJobs(d.jobs);
      setCustomers(d.customers);
      setAuthed(true);
      sessionStorage.setItem(KEY, key);
    } catch (err) {
      setMsg((err as Error).message);
      setAuthed(false);
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) setKey(saved);
  }, []);
  useEffect(() => {
    if (key && !authed && sessionStorage.getItem(KEY) === key) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    try {
      const { job } = await api('', { method: 'POST', body: JSON.stringify(form) });
      setMsg(`Saved job ${job.jobNumber}. Customers pay at www.rthllc.com/pay/?job=${job.jobNumber}`);
      setForm(blank);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function newNumber() {
    const { jobNumber } = await api('?op=new-number');
    setForm((f) => ({ ...f, jobNumber }));
  }

  async function markPaid(j: Job) {
    const amount = prompt(`Amount received for job ${j.jobNumber} (cash, check, Venmo...)`);
    if (!amount) return;
    const method = prompt('How was it paid? (Cash, Check, Venmo...)', 'Check') || 'Cash/check';
    try {
      await api('?op=mark-paid', { method: 'POST', body: JSON.stringify({ jobNumber: j.jobNumber, amount, method }) });
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function emailInvoice(j: Job) {
    const email = prompt(`Customer email for job ${j.jobNumber}. Stripe will email them an invoice with a Pay button.`);
    if (!email) return;
    const name = prompt('Customer name (shown on the invoice)', j.customerName || '') || '';
    const option = j.paid > 0 ? 'balance' : confirm(`OK = invoice the ${j.depositPercent}% deposit. Cancel = invoice the full amount.`) ? 'deposit' : 'balance';
    setMsg('Sending invoice...');
    try {
      const { invoice } = await api('?op=invoice', { method: 'POST', body: JSON.stringify({ jobNumber: j.jobNumber, email, name, option }) });
      setMsg(`Invoice ${invoice.number} for ${usd(invoice.amount)} emailed to ${email}.`);
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function remove(j: Job) {
    if (!confirm(`Delete job ${j.jobNumber}? Payments already made stay in Stripe.`)) return;
    await api(`?job=${encodeURIComponent(j.jobNumber)}`, { method: 'DELETE' });
    load();
  }

  const edit = (j: Job) =>
    setForm({
      jobNumber: j.jobNumber,
      quoteNumber: j.quoteNumber,
      title: j.title,
      description: j.description,
      total: String(j.total),
      depositPercent: String(j.depositPercent),
      customerName: j.customerName || '',
      notes: j.notes || '',
      status: j.status,
    });

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-xs font-semibold">
      {label}
      <input className={input} value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...props} />
    </label>
  );

  return (
    <div className="min-h-screen bg-cream px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-3xl text-forest">RTH job payments: admin</h1>
        {!authed ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load();
            }}
            className="mt-4 flex max-w-md gap-2"
          >
            <input className={input} type="password" placeholder="Admin key" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn-primary !py-2">Open</button>
          </form>
        ) : null}
        {msg && <p className="mt-3 rounded bg-white p-3 text-sm font-semibold">{msg}</p>}

        {authed && (
          <>
            <form onSubmit={save} className="mt-6 grid gap-3 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2">
              <h2 className="text-xl text-forest sm:col-span-2">Add or edit a job</h2>
              <div className="flex items-end gap-2">
                <div className="flex-1">{field('jobNumber', 'Job number (blank = new random one)')}</div>
                <button type="button" onClick={newNumber} className="btn-dark !px-3 !py-2 !text-xs">
                  New number
                </button>
              </div>
              {field('quoteNumber', 'Quote / proposal number', { placeholder: 'RTH-261130-01' })}
              {field('title', 'Title the customer sees', { required: true, placeholder: 'Driveway gravel repair' })}
              {field('total', 'Job total $ (tax included)', { required: true, inputMode: 'decimal' })}
              <label className="block text-xs font-semibold sm:col-span-2">
                Description the customer sees (no address needed)
                <textarea className={input} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </label>
              {field('depositPercent', 'Deposit % offered first', { inputMode: 'numeric' })}
              <label className="block text-xs font-semibold">
                Status
                <select className={input} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="open">Open (can be paid)</option>
                  <option value="closed">Closed (no payments)</option>
                </select>
              </label>
              {field('customerName', 'Customer name (private)')}
              {field('notes', 'Private notes')}
              <div className="flex gap-2 sm:col-span-2">
                <button className="btn-primary !py-2">Save job</button>
                <button type="button" className="btn-dark !py-2" onClick={() => setForm(blank)}>
                  Clear
                </button>
              </div>
            </form>

            <h2 className="mt-8 text-xl text-forest">Jobs</h2>
            <div className="mt-2 overflow-x-auto rounded-lg bg-white shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-forest text-white">
                  <tr>
                    <th className="p-2">Job #</th>
                    <th className="p-2">Quote #</th>
                    <th className="p-2">Title / customer</th>
                    <th className="p-2 text-right">Total</th>
                    <th className="p-2 text-right">Paid</th>
                    <th className="p-2">Status</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((j) => (
                    <tr key={j.jobNumber} className="border-t align-top">
                      <td className="p-2 font-mono font-semibold">{j.jobNumber}</td>
                      <td className="p-2">{j.quoteNumber}</td>
                      <td className="p-2">
                        {j.title}
                        {j.customerName && <div className="text-xs text-charcoal/60">{j.customerName}</div>}
                        {j.notes && <div className="text-xs text-charcoal/60">{j.notes}</div>}
                        {j.payments?.map((p) => (
                          <div key={p.sessionId} className="text-xs text-green-700">
                            {new Date(p.paidAt).toLocaleDateString()} {usd(p.amount)} {p.method} {p.name} {p.email}
                          </div>
                        ))}
                      </td>
                      <td className="p-2 text-right">{usd(j.total)}</td>
                      <td className="p-2 text-right">{usd(j.paid)}</td>
                      <td className="p-2">{j.status}</td>
                      <td className="space-x-2 whitespace-nowrap p-2 text-xs">
                        <button className="underline" onClick={() => edit(j)}>Edit</button>
                        <button className="underline" onClick={() => emailInvoice(j)}>Email invoice</button>
                        <button className="underline" onClick={() => markPaid(j)}>Mark paid</button>
                        <button className="underline" onClick={() => navigator.clipboard?.writeText(`https://www.rthllc.com/pay/?job=${j.jobNumber}`)}>
                          Copy pay link
                        </button>
                        <button className="text-red-700 underline" onClick={() => remove(j)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h2 className="mt-8 text-xl text-forest">Registered customers</h2>
            <div className="mt-2 overflow-x-auto rounded-lg bg-white shadow-sm">
              <table className="w-full text-left text-sm">
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.email} className="border-t">
                      <td className="p-2">{c.name}</td>
                      <td className="p-2">{c.email}</td>
                      <td className="p-2">{c.phone}</td>
                      <td className="p-2">{(c.jobs || []).join(', ')}</td>
                      <td className="p-2 text-xs text-charcoal/60">{(c.lastSeen || c.registered || '').slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
