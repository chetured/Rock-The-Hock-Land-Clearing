import { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Lock, Phone, Search, UserRound } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { BUSINESS } from '@/lib/constants';

type Option = { id: 'deposit' | 'balance'; label: string; amount: number };
type PublicJob = {
  jobNumber: string;
  quoteNumber: string;
  title: string;
  description: string;
  total: number;
  paid: number;
  balance: number;
  status: 'open' | 'paid' | 'closed';
  options: Option[];
  cardFeePercent: number;
};
type Customer = { name: string; email: string; phone: string };

const SAVED = 'rth-pay-customer';
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const input =
  'mt-1 w-full rounded-md border border-charcoal/20 bg-white px-3 py-3 text-base text-charcoal focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30';

// Embedded Stripe payment form (Checkout Studio, ui_mode "form"). Stripe.js must be
// loaded from js.stripe.com (never bundled), so it is added to <head> on demand.
const STRIPE_JS = 'https://js.stripe.com/dahlia/stripe.js';
const APPEARANCE = {
  theme: 'stripe',
  labels: 'auto',
  inputs: 'spaced',
  variables: {
    borderRadius: '4px',
    colorBackground: '#ffffff',
    colorDanger: '#df1b41',
    colorPrimary: '#0570de',
    colorSuccess: '#00c853',
    colorText: '#30313d',
    fontFamily: 'default',
    fontSizeBase: '16px',
    spacingUnit: '4px',
  },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
function loadStripeJs(): Promise<any> {
  const w = window as any;
  if (w.Stripe) return Promise.resolve(w.Stripe);
  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${STRIPE_JS}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = STRIPE_JS;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => (w.Stripe ? resolve(w.Stripe) : reject(new Error('Stripe did not load'))));
    script.addEventListener('error', () => reject(new Error('Could not load the secure payment form.')));
  });
}

async function post<T>(op: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/pay?op=${op}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please call us.');
  return data as T;
}

function validCustomer(c: Customer) {
  return c.name.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()) && c.phone.replace(/\D/g, '').length >= 10;
}

export default function PayPage() {
  const [customer, setCustomer] = useState<Customer>({ name: '', email: '', phone: '' });
  const [registered, setRegistered] = useState(false);
  const [jobNumber, setJobNumber] = useState('');
  const [job, setJob] = useState<PublicJob | null>(null);
  const [option, setOption] = useState<Option['id'] | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [paid, setPaid] = useState<{ amount: number; jobNumber: string } | null | 'checking'>(null);
  const [payForm, setPayForm] = useState<{ clientSecret: string; publishableKey: string } | null>(null);
  const [formReady, setFormReady] = useState(false);

  // Mount the embedded Stripe form once a checkout session is created.
  useEffect(() => {
    if (!payForm) return;
    let cancelled = false;
    let form: any;
    setFormReady(false);
    (async () => {
      try {
        const Stripe = await loadStripeJs();
        if (cancelled) return;
        const stripe = Stripe(payForm.publishableKey);
        const checkout = stripe.initCheckoutFormSdk({ clientSecret: Promise.resolve(payForm.clientSecret), appearance: APPEARANCE });
        form = checkout.createForm({ layout: 'expanded' });
        form.mount('#checkout-form');
        const loadActionsResult = await checkout.loadActions();
        if (cancelled) return;
        if (loadActionsResult.type === 'success') {
          setFormReady(true);
          form.on('confirm', async (event: unknown) => {
            setError('');
            try {
              // On success Stripe sends the customer to /pay/?paid=1&session_id=...
              const result = await loadActionsResult.actions.confirm({ formConfirmEvent: event });
              if (result?.type === 'error') setError(result.error?.message || 'The payment did not go through.');
            } catch (error) {
              console.error('Payment confirmation error:', error);
              setError('The payment did not go through. Please try again or call us.');
            }
          });
        } else {
          setError('Could not load the secure payment form. Please call us.');
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      try {
        form?.unmount?.();
      } catch {
        /* ignore */
      }
    };
  }, [payForm]);

  // Remember the registration on this device, pick up ?job= and the Stripe return.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVED) || 'null');
      if (saved && validCustomer(saved)) {
        setCustomer(saved);
        setRegistered(true);
      }
    } catch {
      /* ignore */
    }
    const q = new URLSearchParams(window.location.search);
    if (q.get('job')) setJobNumber(q.get('job')!.toUpperCase());
    const session = q.get('session_id');
    if (q.get('paid') && session) {
      setPaid('checking');
      fetch(`/api/pay?op=status&session_id=${encodeURIComponent(session)}`)
        .then((r) => r.json())
        .then((d) => setPaid(d.paid ? { amount: d.amount, jobNumber: d.jobNumber } : null))
        .catch(() => setPaid(null));
    }
  }, []);

  async function register(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!validCustomer(customer)) {
      setError('Please enter your full name, email and a 10-digit phone number.');
      return;
    }
    setBusy(true);
    try {
      await post('register', { customer });
      localStorage.setItem(SAVED, JSON.stringify(customer));
      setRegistered(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setJob(null);
    if (!jobNumber.trim()) {
      setError('Enter the job number from your proposal or invoice.');
      return;
    }
    setBusy(true);
    try {
      const { job } = await post<{ job: PublicJob }>('lookup', { customer, jobNumber });
      setJob(job);
      setOption(job.options[0]?.id ?? '');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!job || !option) return;
    setError('');
    setBusy(true);
    try {
      const res = await post<{ url?: string; client_secret?: string; publishable_key?: string }>('checkout', {
        customer,
        jobNumber: job.jobNumber,
        option,
      });
      if (res.client_secret && res.publishable_key) {
        setPayForm({ clientSecret: res.client_secret, publishableKey: res.publishable_key });
        setBusy(false);
      } else if (res.url) {
        window.location.href = res.url;
      } else {
        throw new Error('Could not start the payment. Please call us.');
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const chosen = job?.options.find((o) => o.id === option);
  const fee = chosen && job?.cardFeePercent ? Math.round(chosen.amount * job.cardFeePercent) / 100 : 0;

  return (
    <div className="min-h-screen bg-cream">
      <Header />
      <main className="section-pad">
        <div className="mx-auto max-w-xl">
          <span className="eyebrow">Customers</span>
          <h1 className="text-4xl text-forest sm:text-5xl">Pay for your job</h1>
          <p className="mt-3 text-charcoal/80">
            Pay your deposit or balance online with a card or bank account. Payments are handled by Stripe; we never
            see or store your card number.
          </p>

          {paid === 'checking' && <p className="mt-8 rounded-md bg-white p-5 shadow-sm">Checking your payment...</p>}
          {paid && paid !== 'checking' && (
            <div className="mt-8 rounded-lg border-2 border-green-600 bg-green-50 p-6">
              <CheckCircle2 className="h-10 w-10 text-green-600" />
              <h2 className="mt-2 text-2xl text-green-800">Payment received</h2>
              <p className="mt-2">
                Thank you. We received {usd(paid.amount)} for job {paid.jobNumber}. Stripe emails you a receipt. Questions?
                Call or text {BUSINESS.phone}.
              </p>
            </div>
          )}

          {/* Step 1: simple registration */}
          <section className="mt-8 rounded-lg bg-white p-5 shadow-sm sm:p-6">
            <h2 className="flex items-center gap-2 text-xl text-forest">
              <UserRound className="h-5 w-5 text-orange" /> 1. Your information
            </h2>
            {registered ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <p>
                  <strong>{customer.name}</strong> · {customer.email} · {customer.phone}
                </p>
                <button
                  type="button"
                  className="font-semibold text-orange underline"
                  onClick={() => {
                    setRegistered(false);
                    setJob(null);
                  }}
                >
                  Change
                </button>
              </div>
            ) : (
              <form onSubmit={register} className="mt-3 space-y-3">
                <label className="block text-sm font-semibold">
                  Full name
                  <input
                    className={input}
                    autoComplete="name"
                    value={customer.name}
                    onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                    required
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Email (for your receipt)
                  <input
                    className={input}
                    type="email"
                    autoComplete="email"
                    value={customer.email}
                    onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                    required
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Phone
                  <input
                    className={input}
                    type="tel"
                    autoComplete="tel"
                    value={customer.phone}
                    onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                    required
                  />
                </label>
                <button type="submit" className="btn-primary w-full" disabled={busy}>
                  {busy ? 'Saving...' : 'Continue'}
                </button>
              </form>
            )}
          </section>

          {/* Step 2: job number */}
          <section className={`mt-5 rounded-lg bg-white p-5 shadow-sm sm:p-6 ${registered ? '' : 'opacity-50'}`}>
            <h2 className="flex items-center gap-2 text-xl text-forest">
              <Search className="h-5 w-5 text-orange" /> 2. Find your job
            </h2>
            <form onSubmit={lookup} className="mt-3 space-y-3">
              <label className="block text-sm font-semibold">
                Job number (on your proposal or invoice)
                <input
                  className={`${input} uppercase tracking-wider`}
                  placeholder="1001-ABCD"
                  value={jobNumber}
                  onChange={(e) => setJobNumber(e.target.value.toUpperCase())}
                  disabled={!registered}
                  required
                />
              </label>
              <button type="submit" className="btn-dark w-full" disabled={!registered || busy}>
                {busy && !job ? 'Looking...' : 'Look up my job'}
              </button>
            </form>
          </section>

          {error && <p className="mt-5 rounded-md bg-red-50 p-4 font-semibold text-red-700">{error}</p>}

          {/* Step 3: job and payment */}
          {job && (
            <section className="mt-5 rounded-lg border-2 border-forest bg-white p-5 shadow-sm sm:p-6">
              <h2 className="flex items-center gap-2 text-xl text-forest">
                <CreditCard className="h-5 w-5 text-orange" /> 3. Pay
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <dt className="text-charcoal/60">Job number</dt>
                <dd className="font-semibold">{job.jobNumber}</dd>
                <dt className="text-charcoal/60">Quote number</dt>
                <dd className="font-semibold">{job.quoteNumber || '-'}</dd>
              </dl>
              <h3 className="mt-4 font-sans text-lg font-bold normal-case">{job.title}</h3>
              {job.description && <p className="mt-1 text-sm text-charcoal/80">{job.description}</p>}
              <dl className="mt-4 space-y-1 border-t pt-3 text-sm">
                <div className="flex justify-between">
                  <dt>Job total</dt>
                  <dd>{usd(job.total)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Paid so far</dt>
                  <dd>{usd(job.paid)}</dd>
                </div>
                <div className="flex justify-between text-base font-bold">
                  <dt>Balance due</dt>
                  <dd>{usd(job.balance)}</dd>
                </div>
              </dl>

              {job.options.length === 0 ? (
                <p className="mt-4 rounded-md bg-green-50 p-4 font-semibold text-green-800">
                  {job.status === 'paid' ? 'This job is paid in full. Thank you!' : 'Nothing is due on this job right now.'}
                </p>
              ) : (
                <>
                  {payForm ? (
                    <div className="mt-4">
                      <p className="text-sm text-charcoal/80">
                        Paying <strong>{chosen ? usd(chosen.amount + fee) : ''}</strong> ({chosen?.label}). Enter your payment details below.
                      </p>
                      {!formReady && <p className="mt-3 text-sm text-charcoal/60">Loading secure payment form...</p>}
                      <div id="checkout-form" className="mt-3" />
                      <button
                        type="button"
                        onClick={() => setPayForm(null)}
                        className="mt-3 text-sm font-semibold text-forest underline"
                      >
                        Change amount
                      </button>
                    </div>
                  ) : (
                    <>
                      <fieldset className="mt-4 space-y-2">
                        <legend className="mb-1 text-sm font-semibold">How much do you want to pay?</legend>
                        {job.options.map((o) => (
                          <label
                            key={o.id}
                            className={`flex cursor-pointer items-center justify-between gap-3 rounded-md border-2 p-3 ${
                              option === o.id ? 'border-orange bg-orange/5' : 'border-charcoal/15'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <input type="radio" name="option" checked={option === o.id} onChange={() => setOption(o.id)} />
                              {o.label}
                            </span>
                            <strong>{usd(o.amount)}</strong>
                          </label>
                        ))}
                      </fieldset>
                      {fee > 0 && chosen && (
                        <p className="mt-3 text-sm text-charcoal/80">
                          A {job.cardFeePercent}% card processing fee of {usd(fee)} is added, so the card charge is{' '}
                          <strong>{usd(chosen.amount + fee)}</strong>. To avoid the fee, pay by cash or check.
                        </p>
                      )}
                      <button type="button" onClick={pay} className="btn-primary mt-5 w-full text-lg" disabled={busy || !option}>
                        <Lock className="h-5 w-5" /> {busy ? 'Opening secure checkout...' : 'Pay securely with Stripe'}
                      </button>
                    </>
                  )}
                </>
              )}
            </section>
          )}

          <p className="mt-8 text-sm text-charcoal/70">
            Can't find your job number, or want to pay another way? Call or text{' '}
            <a href={`tel:${BUSINESS.phoneRaw}`} className="inline-flex items-center gap-1 font-semibold text-forest underline">
              <Phone className="h-4 w-4" />
              {BUSINESS.phone}
            </a>
            . Payments go to {BUSINESS.legalName.toUpperCase()} DBA Rock The Hock.
          </p>
          <p id="quote" className="mt-3 text-sm text-charcoal/70">
            Need an estimate instead?{' '}
            <a href="/#quote" className="font-semibold text-orange underline">
              Get an estimate now
            </a>
            .
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
