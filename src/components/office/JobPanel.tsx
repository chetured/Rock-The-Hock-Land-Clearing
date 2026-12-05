// One job, start to finish: customer, quote, proposal + e-sign, payments,
// schedule + crew, work done, timeline.
import { useEffect, useMemo, useState } from 'react';
import { ACRES_PER_HOUR, CATEGORY_LABELS, TEMPLATES, TERRAIN_FACTOR, round2, totals, type Quote, type QuoteLine } from './templates';
import { inputCls, usd, when, type Api, type Customer, type Fleet, type Crew, type Job, type Settings } from './types';

const SITE = 'https://www.rthllc.com';
const TERRAIN = ['', 'Tier 1: flat to gentle, firm', 'Tier 2: moderate slopes, rocks, gullies or wet spots', 'Tier 3: steep, rocky or wet'];
const BRUSH = ['', 'Tier 1: light, little underbrush, no large trees', 'Tier 2: moderate brush, saplings up to 4 in', 'Tier 3: heavy brush, saplings 4 to 8 in'];

function blankQuote(category: string, s: Settings): Quote {
  const t = TEMPLATES[category] ?? TEMPLATES.other;
  return {
    category,
    asked: '',
    terrainTier: 1,
    brushTier: 1,
    deliveryRate: s.deliveryRate,
    deliveryMiles: 0,
    deliveryPerMile: s.deliveryPerMile,
    fuelGph: s.fuelGph,
    diesel: s.diesel,
    taxRate: s.taxRate,
    taxLabel: s.taxLabel,
    depositPercent: s.depositPercent,
    date: new Date().toISOString().slice(0, 10),
    ...t,
    lines: t.lines.map((l) => ({ ...l })),
  };
}

function Section({ n, title, done, children, open: start = false }: { n: number; title: string; done?: boolean; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(start);
  // Opens by itself when the job reaches this step.
  useEffect(() => {
    if (start) setOpen(true);
  }, [start]);
  return (
    <section className="rounded-lg border border-charcoal/10 bg-white">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-green-600 text-white' : 'bg-forest/10 text-forest'}`}>
          {done ? '✓' : n}
        </span>
        <span className="flex-1 font-semibold text-forest">{title}</span>
        <span className="text-charcoal/50">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="border-t border-charcoal/10 px-4 py-4">{children}</div>}
    </section>
  );
}

const num = (v: string) => {
  const x = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(x) ? x : 0;
};

export default function JobPanel({
  job,
  api,
  settings,
  crew,
  fleet,
  adminKey,
  onChange,
  onClose,
}: {
  job: Job;
  api: Api;
  settings: Settings;
  crew: Crew[];
  fleet: Fleet[];
  adminKey: string;
  onChange: (msg?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [customer, setCustomer] = useState<Customer>(
    job.customer ?? { name: job.customerName || '', phone: '', email: '', address: '', town: '', directions: '' },
  );
  const [quote, setQuote] = useState<Quote>(job.quote ?? blankQuote('driveway', settings));
  const [acres, setAcres] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const t = useMemo(() => totals(quote), [quote]);
  const tk = job.ticket;
  const [sched, setSched] = useState({
    scheduled: tk?.scheduled || '',
    assignees: tk?.assignees?.length ? tk.assignees : crew[0] ? [crew[0].id] : [],
    truck: tk?.truck || '',
    equipmentPlanned: tk?.equipmentPlanned || [],
    crewNotes: tk?.crewNotes || '',
    siteContact: tk?.siteContact || '',
  });

  const signLink = job.proposal ? `${SITE}/sign/?t=${job.proposal.token}` : '';
  const payLink = `${SITE}/pay/?job=${job.jobNumber}`;
  const balance = round2(Math.max(0, job.total - job.paid));
  const first = (customer.name || '').split(/\s+/)[0] || 'there';

  const setQ = (patch: Partial<Quote>) => {
    setQuote((q) => ({ ...q, ...patch }));
    setDirty(true);
  };
  const setLine = (i: number, patch: Partial<QuoteLine>) => setQ({ lines: quote.lines.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
  const setC = (patch: Partial<Customer>) => {
    setCustomer((c) => ({ ...c, ...patch }));
    setDirty(true);
  };

  async function run(label: string, fn: () => Promise<string | void>) {
    setBusy(label);
    setMsg('');
    try {
      const m = await fn();
      if (m) setMsg(m);
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  const save = () =>
    run('save', async () => {
      await api('/api/office?op=save', { jobNumber: job.jobNumber, customer, quote, title: quote.heading || job.title });
      setDirty(false);
      await onChange();
      return 'Saved.';
    });

  function applyTemplate(category: string) {
    const fresh = blankQuote(category, settings);
    const keep = quote.asked;
    setQuote({ ...fresh, asked: keep, terrainTier: quote.terrainTier, brushTier: quote.brushTier, date: quote.date });
    setDirty(true);
  }

  // Mulching hours from acres and tiers (RTH bid sheet), then the lines and fuel follow.
  function fillFromAcres() {
    const a = num(acres);
    if (!(a > 0)) return setMsg('Type the net acres first.');
    const hrs = Math.ceil((a / ACRES_PER_HOUR[quote.brushTier]) * TERRAIN_FACTOR[quote.terrainTier]);
    const lines = quote.lines.map((l) => (/mulch/i.test(l.desc) && l.unit === 'hr' ? { ...l, qty: hrs } : l));
    const edges = lines.filter((l) => /edge/i.test(l.desc) && l.unit === 'hr').reduce((s, l) => s + l.qty, 0);
    setQ({
      lines,
      fuelHours: hrs + edges,
      heading: quote.heading.replace(/approximately [\d.]+ acres?/i, `approximately ${a} acres`),
    });
    setMsg(`${a} acres at Terrain ${quote.terrainTier} / Brush ${quote.brushTier}: about ${hrs} mulching hours.`);
  }

  async function openPdf(url: string, name: string) {
    const res = await fetch(url, { headers: { 'x-admin-key': adminKey } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
    const blobUrl = URL.createObjectURL(await res.blob());
    const w = window.open(blobUrl, '_blank');
    if (!w) {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = name;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 120_000);
  }

  const copy = (text: string, what: string) => navigator.clipboard?.writeText(text).then(() => setMsg(`Copied ${what}: ${text}`), () => setMsg(text));

  const smsBody = `Hi ${first}, here is your Rock The Hock proposal ${job.quoteNumber} for ${job.title}. You can read and sign it here: ${signLink}`;
  const mailBody = `Hi ${first},\n\nThanks for having us out. Your proposal ${job.quoteNumber} for ${job.title} is ready (${usd(job.total)} with tax). You can read it and sign it online here:\n${signLink}\n\nAfter you sign, you can pay the deposit to get on the schedule. Questions? Call or text (614) 379-2170.\n\nRock The Hock`;
  const paySms = `Hi ${first}, you can pay for your Rock The Hock job ${job.jobNumber} here: ${payLink}`;

  const stageDone = {
    quote: !!job.quote && job.total > 0,
    proposal: !!job.proposal,
    signed: !!job.signature,
    deposit: job.paid > 0,
    scheduled: !!tk && (!!tk.scheduled || tk.status !== 'draft'),
    done: tk?.status === 'signed-off',
    paid: job.total > 0 && balance <= 0,
  };

  const timeline = [
    ...(job.events ?? []).map((e) => ({ at: e.at, text: e.text })),
    ...(job.signature ? [{ at: job.signature.signedAt, text: `Signed by ${job.signature.name}` }] : []),
    ...job.payments.map((p) => ({ at: p.paidAt, text: `Payment ${usd(p.amount)} (${p.method})` })),
    ...(tk?.history ?? []).filter((h) => h.by !== 'Office').map((h) => ({ at: h.at, text: `${h.by}: ${h.text}` })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const machines = fleet.filter((f) => f.kind !== 'truck');
  const trucks = fleet.filter((f) => f.kind === 'truck');

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="h-full w-full max-w-3xl overflow-y-auto bg-cream shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center gap-3 bg-forest px-4 py-3 text-white">
          <div className="flex-1">
            <div className="text-xs opacity-80">
              Job {job.jobNumber} · Quote {job.quoteNumber}
            </div>
            <div className="font-semibold">{customer.name || 'New customer'} · {quote.heading || job.title}</div>
            <div className="text-xs text-orange-light">Next: {job.next}</div>
          </div>
          <div className="text-right">
            <div className="text-lg font-bold">{usd(dirty ? t.total : job.total)}</div>
            <div className="text-xs opacity-80">paid {usd(job.paid)}</div>
          </div>
          <button onClick={() => onChange('Refreshed.')} className="ml-2 rounded px-2 text-xl leading-none" title="Refresh this job">
            ↻
          </button>
          <button onClick={onClose} className="rounded px-2 text-2xl leading-none" aria-label="Close">
            ×
          </button>
        </div>

        {msg && <p className="mx-4 mt-3 break-words rounded bg-white p-3 text-sm font-semibold">{msg}</p>}
        {job.lost && (
          <p className="mx-4 mt-3 rounded bg-red-50 p-3 text-sm">
            Marked lost {when(job.lost.at)}{job.lost.reason ? `: ${job.lost.reason}` : ''}.{' '}
            <button className="font-semibold underline" onClick={() => run('reopen', async () => (await api('/api/office?op=reopen', { jobNumber: job.jobNumber }), await onChange('Reopened.')))}>
              Reopen
            </button>
          </p>
        )}

        <div className="space-y-3 p-4">
          {/* 1. Customer */}
          <Section n={1} title="Customer and job site" done={!!customer.name && !!(customer.address || customer.town)} open={!job.quote}>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ['name', 'Name'],
                  ['phone', 'Phone'],
                  ['email', 'Email'],
                  ['town', 'Town'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="text-xs font-semibold">
                  {label}
                  <input className={inputCls} value={customer[k]} onChange={(e) => setC({ [k]: e.target.value })} />
                </label>
              ))}
              <label className="text-xs font-semibold sm:col-span-2">
                Job site address
                <input className={inputCls} value={customer.address} onChange={(e) => setC({ address: e.target.value })} />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Directions (printed on the proposal and given to the crew)
                <input className={inputCls} value={customer.directions} onChange={(e) => setC({ directions: e.target.value })} placeholder="Second drive past the barn" />
              </label>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              {customer.phone && <a className="underline" href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`}>Call</a>}
              {customer.phone && <a className="underline" href={`sms:${customer.phone.replace(/[^\d+]/g, '')}`}>Text</a>}
              {customer.email && <a className="underline" href={`mailto:${customer.email}`}>Email</a>}
              {(customer.address || customer.town) && (
                <a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([customer.address, customer.town, 'OH'].filter(Boolean).join(', '))}`}>
                  Map
                </a>
              )}
            </div>
          </Section>

          {/* 2. Quote */}
          <Section n={2} title={`Quote: ${usd(t.total)} with tax`} done={stageDone.quote} open={!job.proposal}>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-xs font-semibold">
                Kind of job
                <select
                  className={inputCls}
                  value={quote.category}
                  onChange={(e) => {
                    if (!job.quote || confirm('Load the starting lines for this kind of job? Your current lines are replaced.')) applyTemplate(e.target.value);
                    else setQ({ category: e.target.value });
                  }}
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold">
                Terrain
                <select className={inputCls} value={quote.terrainTier} onChange={(e) => setQ({ terrainTier: Number(e.target.value) })}>
                  {[1, 2, 3].map((n) => <option key={n} value={n}>{TERRAIN[n]}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold">
                Brush density
                <select className={inputCls} value={quote.brushTier} onChange={(e) => setQ({ brushTier: Number(e.target.value) })}>
                  {[1, 2, 3].map((n) => <option key={n} value={n}>{BRUSH[n]}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Proposal title
                <input className={inputCls} value={quote.heading} onChange={(e) => setQ({ heading: e.target.value })} />
              </label>
              <label className="text-xs font-semibold">
                Proposal date
                <input type="date" className={inputCls} value={quote.date} onChange={(e) => setQ({ date: e.target.value })} />
              </label>
              <label className="text-xs font-semibold sm:col-span-3">
                What the customer asked for (plain words, shown first on the proposal)
                <textarea className={inputCls} rows={3} value={quote.asked} onChange={(e) => setQ({ asked: e.target.value })} />
              </label>
            </div>

            {['clearing', 'mulching', 'fence-line'].includes(quote.category) && (
              <div className="mt-3 flex flex-wrap items-end gap-2 rounded bg-cream p-2 text-xs">
                <label className="font-semibold">
                  Net acres (steep ground left out)
                  <input className={`${inputCls} w-28`} inputMode="decimal" value={acres} onChange={(e) => setAcres(e.target.value)} />
                </label>
                <button type="button" className="btn-dark !px-3 !py-1.5 !text-xs" onClick={fillFromAcres}>
                  Work out mulching hours from acres + tiers
                </button>
              </div>
            )}

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs">
                <thead>
                  <tr className="text-left text-charcoal/60">
                    <th className="p-1">Section</th>
                    <th className="p-1">Line item</th>
                    <th className="p-1 w-16">Qty</th>
                    <th className="p-1 w-14">Unit</th>
                    <th className="p-1 w-20">Rate $</th>
                    <th className="p-1 w-20 text-right">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {quote.lines.map((l, i) => (
                    <tr key={i} className="align-top">
                      <td className="p-1"><input className={inputCls} value={l.section} onChange={(e) => setLine(i, { section: e.target.value })} /></td>
                      <td className="p-1"><textarea className={inputCls} rows={2} value={l.desc} onChange={(e) => setLine(i, { desc: e.target.value })} /></td>
                      <td className="p-1"><input className={inputCls} inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: num(e.target.value) })} /></td>
                      <td className="p-1"><input className={inputCls} value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} /></td>
                      <td className="p-1"><input className={inputCls} inputMode="decimal" value={l.rate} onChange={(e) => setLine(i, { rate: num(e.target.value) })} /></td>
                      <td className="p-1 pt-3 text-right font-semibold">{usd(l.qty * l.rate)}</td>
                      <td className="p-1 pt-3">
                        <button type="button" className="text-red-700" title="Remove line" onClick={() => setQ({ lines: quote.lines.filter((_, k) => k !== i) })}>
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              className="mt-1 text-xs font-semibold text-orange underline"
              onClick={() => setQ({ lines: [...quote.lines, { section: quote.lines[quote.lines.length - 1]?.section || 'Work', desc: '', qty: 1, unit: 'lot', rate: 0 }] })}
            >
              + Add a line
            </button>

            <div className="mt-3 grid gap-2 rounded bg-cream p-2 text-xs sm:grid-cols-4">
              <div className="font-semibold text-forest sm:col-span-4">Equipment delivery and fuel (always their own lines)</div>
              <label className="font-semibold">Delivery trips<input className={inputCls} inputMode="decimal" value={quote.deliveryTrips} onChange={(e) => setQ({ deliveryTrips: num(e.target.value) })} /></label>
              <label className="font-semibold">$ per trip<input className={inputCls} inputMode="decimal" value={quote.deliveryRate} onChange={(e) => setQ({ deliveryRate: num(e.target.value) })} /></label>
              <label className="font-semibold">Loaded miles past 25<input className={inputCls} inputMode="decimal" value={quote.deliveryMiles} onChange={(e) => setQ({ deliveryMiles: num(e.target.value) })} /></label>
              <label className="font-semibold">$ per extra mile<input className={inputCls} inputMode="decimal" value={quote.deliveryPerMile} onChange={(e) => setQ({ deliveryPerMile: num(e.target.value) })} /></label>
              <label className="font-semibold">Machine hours (fuel)<input className={inputCls} inputMode="decimal" value={quote.fuelHours} onChange={(e) => setQ({ fuelHours: num(e.target.value) })} /></label>
              <label className="font-semibold">Gallons per hour<input className={inputCls} inputMode="decimal" value={quote.fuelGph} onChange={(e) => setQ({ fuelGph: num(e.target.value) })} /></label>
              <label className="font-semibold">Diesel $/gal<input className={inputCls} inputMode="decimal" value={quote.diesel} onChange={(e) => setQ({ diesel: num(e.target.value) })} /></label>
              <div className="pt-5 text-right">Delivery {usd(t.delivery)} · Fuel {usd(t.fuel)}</div>
              <label className="font-semibold">Tax rate %<input className={inputCls} inputMode="decimal" value={round2(quote.taxRate * 100)} onChange={(e) => setQ({ taxRate: num(e.target.value) / 100 })} /></label>
              <label className="font-semibold sm:col-span-2">Tax line wording<input className={inputCls} value={quote.taxLabel} onChange={(e) => setQ({ taxLabel: e.target.value })} /></label>
              <label className="font-semibold">Deposit %<input className={inputCls} inputMode="decimal" value={quote.depositPercent} onChange={(e) => setQ({ depositPercent: num(e.target.value) })} /></label>
            </div>

            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              <label className="font-semibold">How long on site<input className={inputCls} value={quote.days} onChange={(e) => setQ({ days: e.target.value })} placeholder="About 1 working day" /></label>
              <label className="font-semibold">What the tiers rate<input className={inputCls} value={quote.tierNote} onChange={(e) => setQ({ tierNote: e.target.value })} /></label>
              <label className="font-semibold sm:col-span-2">
                How we'll do it (one step per line, "Title. What we do"). The crew sees these steps too, never the prices.
                <textarea className={inputCls} rows={5} value={quote.steps} onChange={(e) => setQ({ steps: e.target.value })} />
              </label>
              <label className="font-semibold">
                Optional adds, not in the total (one per line)
                <textarea className={inputCls} rows={4} value={quote.adds} onChange={(e) => setQ({ adds: e.target.value })} />
              </label>
              <label className="font-semibold">
                Job-specific assumptions (standard ones are added for you)
                <textarea className={inputCls} rows={4} value={quote.assumptions} onChange={(e) => setQ({ assumptions: e.target.value })} />
              </label>
            </div>

            <div className="mt-3 rounded border border-forest/20 bg-white p-3 text-sm">
              {t.delivery > 0 && <div className="flex justify-between"><span>Equipment delivery</span><span>{usd(t.delivery)}</span></div>}
              {t.sections.map(([name, amt]) => (
                <div key={name} className="flex justify-between"><span>{name}</span><span>{usd(amt)}</span></div>
              ))}
              {t.fuel > 0 && <div className="flex justify-between"><span>Fuel surcharge</span><span>{usd(t.fuel)}</span></div>}
              <div className="flex justify-between border-t pt-1"><span>Before tax</span><span>{usd(t.subtotal)}</span></div>
              <div className="flex justify-between"><span>{quote.taxLabel}</span><span>{usd(t.tax)}</span></div>
              <div className="flex justify-between text-base font-bold text-forest"><span>Total with tax</span><span>{usd(t.total)}</span></div>
              <div className="flex justify-between text-xs text-charcoal/60"><span>{quote.depositPercent}% deposit</span><span>{usd(t.deposit)}</span></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-primary !py-2" disabled={!!busy} onClick={save}>{busy === 'save' ? 'Saving...' : dirty ? 'Save quote' : 'Saved'}</button>
              <button
                className="btn-dark !py-2"
                disabled={!!busy}
                onClick={() =>
                  run('preview', async () => {
                    if (dirty) {
                      await api('/api/office?op=save', { jobNumber: job.jobNumber, customer, quote, title: quote.heading || job.title });
                      setDirty(false);
                      await onChange();
                    }
                    await openPdf(`/api/office?op=preview&job=${encodeURIComponent(job.jobNumber)}`, 'proposal-preview.pdf');
                  })
                }
              >
                {busy === 'preview' ? 'Building...' : 'Preview proposal PDF'}
              </button>
            </div>
          </Section>

          {/* 3. Proposal + e-sign */}
          <Section n={3} title={job.signature ? `Signed by ${job.signature.name}` : job.proposal ? 'Proposal ready to sign' : 'Proposal and e-signature'} done={stageDone.signed} open={!!job.quote && !job.signature}>
            {job.signature ? (
              <div className="space-y-2 text-sm">
                <p className="font-semibold text-green-700">
                  Signed by {job.signature.name} ({job.signature.email}) on {when(job.signature.signedAt)}.
                </p>
                <button
                  className="underline"
                  onClick={() => run('dl', () => openPdf(`/api/sign?op=admin-pdf&job=${encodeURIComponent(job.jobNumber)}&which=signed`, `Signed-proposal-${job.quoteNumber}.pdf`))}
                >
                  Open the signed copy
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                {job.quoteEdited && job.proposal && (
                  <p className="rounded bg-yellow-50 p-2 text-xs font-semibold">The quote changed after this PDF was made. Make the proposal again so the customer signs the new numbers (the link stays the same).</p>
                )}
                {dirty && <p className="rounded bg-yellow-50 p-2 text-xs font-semibold">Save the quote first.</p>}
                <button
                  className="btn-primary !py-2"
                  disabled={!!busy || dirty || !stageDone.quote}
                  onClick={() =>
                    run('make', async () => {
                      const { link } = await api<{ link: string }>('/api/office?op=make-proposal', { jobNumber: job.jobNumber });
                      await onChange();
                      return `Proposal made. Signing link: ${link}`;
                    })
                  }
                >
                  {busy === 'make' ? 'Making the PDF...' : job.proposal ? 'Make the proposal again' : 'Make the proposal (PDF + signing link)'}
                </button>
                {job.proposal && (
                  <>
                    <div className="rounded bg-cream p-3">
                      <div className="text-xs text-charcoal/60">Private signing link for the customer</div>
                      <div className="break-all font-mono text-xs">{signLink}</div>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
                        <button className="underline" onClick={() => copy(signLink, 'signing link')}>Copy link</button>
                        {customer.phone && <a className="underline" href={`sms:${customer.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(smsBody)}`}>Text it from my phone</a>}
                        {customer.email && (
                          <a className="underline" href={`mailto:${customer.email}?subject=${encodeURIComponent(`Your Rock The Hock proposal ${job.quoteNumber}`)}&body=${encodeURIComponent(mailBody)}`}>
                            Email it from my email
                          </a>
                        )}
                        <button className="underline" onClick={() => run('dl', () => openPdf(`/api/sign?op=admin-pdf&job=${encodeURIComponent(job.jobNumber)}&which=proposal`, job.proposal!.name))}>
                          Open the PDF
                        </button>
                      </div>
                      <p className="mt-2 text-xs text-charcoal/60">Nothing is sent to the customer until you send it yourself.</p>
                    </div>
                    {job.proposalSentAt ? (
                      <p className="text-xs">Marked sent {when(job.proposalSentAt)}. Waiting for the signature.</p>
                    ) : (
                      <button className="btn-dark !py-1.5 !text-xs" onClick={() => run('sent', async () => (await api('/api/office?op=mark-sent', { jobNumber: job.jobNumber }), await onChange('Marked as sent.')))}>
                        I sent it to the customer
                      </button>
                    )}
                  </>
                )}
                <p className="text-xs text-charcoal/60">
                  Have your own PDF instead? Upload it on <a className="underline" href="/pay/admin/">Payments</a> for this job.
                </p>
              </div>
            )}
          </Section>

          {/* 4. Payments */}
          <Section n={4} title={`Payments: ${usd(job.paid)} of ${usd(job.total)} paid`} done={stageDone.paid} open={!!job.signature && !stageDone.paid}>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded bg-cream p-2"><div className="text-xs">Deposit ({job.depositPercent}%)</div><div className="font-bold">{usd(round2((job.total * job.depositPercent) / 100))}</div></div>
                <div className="rounded bg-cream p-2"><div className="text-xs">Paid</div><div className="font-bold text-green-700">{usd(job.paid)}</div></div>
                <div className="rounded bg-cream p-2"><div className="text-xs">Still owed</div><div className="font-bold text-orange-dark">{usd(balance)}</div></div>
              </div>
              {job.payments.map((p) => (
                <div key={p.sessionId} className="text-xs text-green-700">
                  {when(p.paidAt)} · {usd(p.amount)} · {p.method} {p.name}
                </div>
              ))}
              {balance > 0 && job.total > 0 && (
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  <button className="underline" onClick={() => copy(payLink, 'pay link')}>Copy pay link</button>
                  {customer.phone && <a className="underline" href={`sms:${customer.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(paySms)}`}>Text the pay link</a>}
                  <button
                    className="underline"
                    onClick={() =>
                      run('invoice', async () => {
                        const email = prompt("Customer's email for the Stripe invoice", customer.email || '');
                        if (!email) return;
                        const option = job.paid > 0 ? 'balance' : confirm(`OK = invoice the ${job.depositPercent}% deposit. Cancel = invoice the full amount.`) ? 'deposit' : 'balance';
                        if (!confirm(`Stripe will email an invoice to ${email} now. Send it?`)) return;
                        const { invoice } = await api<{ invoice: { number: string; amount: number } }>('/api/jobs?op=invoice', { jobNumber: job.jobNumber, email, name: customer.name, option });
                        await onChange();
                        return `Invoice ${invoice.number} for ${usd(invoice.amount)} emailed to ${email}.`;
                      })
                    }
                  >
                    Email a Stripe invoice
                  </button>
                  <button
                    className="underline"
                    onClick={() =>
                      run('paid', async () => {
                        const amount = prompt('Amount received (cash, check, Venmo...)', String(job.paid > 0 ? balance : round2((job.total * job.depositPercent) / 100)));
                        if (!amount) return;
                        const method = prompt('How was it paid? (Cash, Check, Venmo...)', 'Check') || 'Cash/check';
                        await api('/api/jobs?op=mark-paid', { jobNumber: job.jobNumber, amount, method });
                        await onChange();
                        return 'Payment recorded.';
                      })
                    }
                  >
                    Record cash / check / Venmo
                  </button>
                </div>
              )}
              <p className="text-xs text-charcoal/60">Card and bank payments on the pay page are added here automatically.</p>
            </div>
          </Section>

          {/* 5. Schedule */}
          <Section n={5} title={tk?.scheduled ? `Scheduled: ${tk.scheduled}` : 'Schedule the crew'} done={stageDone.scheduled} open={job.paid > 0 && !stageDone.scheduled}>
            <div className="grid gap-2 text-xs sm:grid-cols-2">
              <label className="font-semibold">
                Date and time
                <input className={inputCls} value={sched.scheduled} onChange={(e) => setSched({ ...sched, scheduled: e.target.value })} placeholder="Mon Dec 8, 7:30 AM" />
              </label>
              <label className="font-semibold">
                Truck
                <select className={inputCls} value={sched.truck} onChange={(e) => setSched({ ...sched, truck: e.target.value })}>
                  <option value="">Choose</option>
                  {trucks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>
              <div className="font-semibold">
                Crew
                {crew.map((c) => (
                  <label key={c.id} className="mt-1 flex items-center gap-2 font-normal">
                    <input
                      type="checkbox"
                      checked={sched.assignees.includes(c.id)}
                      onChange={(e) => setSched({ ...sched, assignees: e.target.checked ? [...sched.assignees, c.id] : sched.assignees.filter((x) => x !== c.id) })}
                    />
                    {c.name} <span className="text-charcoal/50">{c.role}</span>
                  </label>
                ))}
              </div>
              <div className="font-semibold">
                Machines and attachments
                <div className="mt-1 grid max-h-40 grid-cols-1 gap-0.5 overflow-y-auto">
                  {machines.map((f) => (
                    <label key={f.id} className="flex items-center gap-2 font-normal">
                      <input
                        type="checkbox"
                        checked={sched.equipmentPlanned.includes(f.id)}
                        onChange={(e) =>
                          setSched({ ...sched, equipmentPlanned: e.target.checked ? [...sched.equipmentPlanned, f.id] : sched.equipmentPlanned.filter((x) => x !== f.id) })
                        }
                      />
                      {f.name}
                    </label>
                  ))}
                </div>
              </div>
              <label className="font-semibold">
                Site contact for the crew (optional)
                <input className={inputCls} value={sched.siteContact} onChange={(e) => setSched({ ...sched, siteContact: e.target.value })} placeholder={customer.name ? `${first}, ${customer.phone}` : ''} />
              </label>
              <label className="font-semibold">
                Notes for the crew
                <textarea className={inputCls} rows={2} value={sched.crewNotes} onChange={(e) => setSched({ ...sched, crewNotes: e.target.value })} />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className="btn-primary !py-2"
                disabled={!!busy}
                onClick={() =>
                  run('sched', async () => {
                    await api('/api/office?op=schedule', { jobNumber: job.jobNumber, ...sched });
                    await onChange();
                    return 'Schedule saved. The crew ticket is ready (no prices on it).';
                  })
                }
              >
                Save schedule
              </button>
              {tk && (
                <button
                  className="btn-dark !py-2"
                  disabled={!!busy}
                  onClick={() =>
                    run('send', async () => {
                      if (!confirm('Text and email the job ticket to the assigned crew now?')) return;
                      const r = await api<{ results: string[] }>(`/api/dispatch/send`, { jobNumber: job.jobNumber });
                      await onChange();
                      return `Ticket sent. ${r.results.join('; ')}`;
                    })
                  }
                >
                  {tk.sentAt ? 'Send the ticket again' : 'Send ticket to crew'}
                </button>
              )}
              {tk && (
                <a className="self-center text-xs underline" href={`/jobs/admin/?job=${encodeURIComponent(job.jobNumber)}`}>
                  Full ticket: photos, materials, website before/after
                </a>
              )}
            </div>
            {tk && (
              <p className="mt-2 text-xs text-charcoal/70">
                Ticket: {tk.status}
                {tk.sentAt ? ` · sent ${when(tk.sentAt)}` : ''}
                {tk.acceptedAt ? ` · accepted ${when(tk.acceptedAt)}` : ''}
                {tk.startedAt ? ` · started ${when(tk.startedAt)}` : ''}
              </p>
            )}
          </Section>

          {/* 6. Work done */}
          <Section n={6} title={stageDone.done ? 'Work done' : 'Work and photos'} done={stageDone.done} open={stageDone.scheduled && !stageDone.paid}>
            {tk ? (
              <div className="space-y-2 text-sm">
                <p>
                  Before photos: <b>{tk.before}</b> · After photos: <b>{tk.after}</b>
                  {tk.signedOffAt ? ` · signed off ${when(tk.signedOffAt)}` : ''}
                </p>
                {tk.completion && (
                  <div className="rounded bg-cream p-2 text-xs">
                    <div><b>Done:</b> {tk.completion.summary}</div>
                    {tk.completion.hours && <div><b>Hours:</b> {tk.completion.hours}</div>}
                    {tk.completion.issues && <div><b>Issues:</b> {tk.completion.issues}</div>}
                  </div>
                )}
                {tk.materials.length > 0 && (
                  <div className="text-xs">
                    <b>Material bought:</b> {tk.materials.map((m) => `${m.qty} ${m.unit} ${m.item}${m.cost ? ` ($${m.cost})` : ''}`).join(', ')}
                  </div>
                )}
                {stageDone.done && balance > 0 && <p className="font-semibold text-orange-dark">Final bill: {usd(balance)} still owed. Use Payments above.</p>}
              </div>
            ) : (
              <p className="text-sm text-charcoal/60">Schedule the crew first. The crew takes before and after photos on their ticket.</p>
            )}
          </Section>

          {/* Timeline */}
          <Section n={7} title="Timeline">
            <ul className="space-y-1 text-xs">
              {timeline.map((e, i) => (
                <li key={i}>
                  <span className="text-charcoal/50">{when(e.at)}</span> {e.text}
                </li>
              ))}
              {!timeline.length && <li className="text-charcoal/50">Nothing yet.</li>}
            </ul>
          </Section>

          <div className="flex flex-wrap gap-3 pt-2 text-xs">
            {!job.lost && (
              <button
                className="text-red-700 underline"
                onClick={() =>
                  run('lost', async () => {
                    const reason = prompt('Why was it lost? (price, timing, went with someone else...)');
                    if (reason === null) return;
                    await api('/api/office?op=lost', { jobNumber: job.jobNumber, reason });
                    await onChange('Marked lost.');
                    onClose();
                  })
                }
              >
                Mark lost
              </button>
            )}
            {job.paid <= 0 && (
              <button
                className="text-red-700 underline"
                onClick={() =>
                  run('del', async () => {
                    if (!confirm(`Delete job ${job.jobNumber} for good?`)) return;
                    await api(`/api/jobs?job=${encodeURIComponent(job.jobNumber)}`, undefined, 'DELETE');
                    await onChange('Deleted.');
                    onClose();
                  })
                }
              >
                Delete job
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
