// Owner jobs tracker at /jobs/admin/: create a job ticket from a proposal,
// assign the crew and a truck, send the ticket by text and email, follow
// progress (equipment, stone, before/after photos, sign-off) and publish
// before-and-after photos to the website. Same PAY_ADMIN_KEY as /pay/admin/.
import { useEffect, useMemo, useState } from 'react';
import { CATEGORY_LABELS, CATEGORY_ORDER, fmtTime, imgUrl, uploadPhoto, videoUrl, type FleetItem, type Material, type Media } from '@/lib/jobMedia';
import BeforeAfterSlider from '@/components/BeforeAfterSlider';

type CrewMember = { id: string; name: string; phone: string; email: string; role: string };
type Ticket = {
  jobNumber: string;
  token: string;
  status: 'draft' | 'sent' | 'accepted' | 'started' | 'signed-off';
  title: string;
  scheduled: string;
  address: string;
  town: string;
  lat: string;
  lng: string;
  siteContact: string;
  scope: string;
  crewNotes: string;
  refPhotos: Media[];
  assignees: string[];
  truck: string;
  equipmentPlanned: string[];
  equipmentTaken: string[];
  equipmentCheckedOutAt?: string;
  materialsPlanned: string;
  materials: Material[];
  before: Media[];
  after: Media[];
  completion?: { summary: string; hours: string; issues: string; cleanedUp: boolean; at: string; by: string };
  quoteNumber: string;
  proposalUrl: string;
  ownerNotes: string;
  category: string;
  published: boolean;
  webTitle: string;
  webCaption: string;
  coverBefore: string;
  coverAfter: string;
  hiddenPhotos: string[];
  history: { at: string; by: string; text: string }[];
  sentAt?: string;
  acceptedAt?: string;
  startedAt?: string;
  signedOffAt?: string;
  signedOffBy?: string;
  created: string;
  updated: string;
};
type PayJob = { jobNumber: string; quoteNumber: string; title: string; status: string };

const KEY = 'rth-pay-admin-key'; // shared with /pay/admin/
const SITE = 'https://www.rthllc.com';
const input = 'mt-1 w-full rounded border border-charcoal/25 bg-white px-2 py-2 text-sm';
const label = 'block text-xs font-semibold';
const STATUS: Record<Ticket['status'], [string, string]> = {
  draft: ['Draft', 'bg-charcoal/15 text-charcoal'],
  sent: ['Sent to crew', 'bg-blue-100 text-blue-800'],
  accepted: ['Accepted', 'bg-yellow-100 text-yellow-900'],
  started: ['Started', 'bg-orange/20 text-orange-dark'],
  'signed-off': ['Complete', 'bg-green-100 text-green-800'],
};
const EDIT_FIELDS = [
  'jobNumber', 'title', 'category', 'scheduled', 'address', 'town', 'lat', 'lng', 'siteContact', 'scope', 'crewNotes',
  'materialsPlanned', 'quoteNumber', 'proposalUrl', 'ownerNotes',
] as const;
type Form = Record<(typeof EDIT_FIELDS)[number], string> & {
  assignees: string[];
  truck: string;
  equipmentPlanned: string[];
  refPhotos: { id: string; caption: string }[];
};
const blankForm = (): Form => ({
  jobNumber: '', title: '', category: 'driveway', scheduled: '', address: '', town: '', lat: '', lng: '', siteContact: '',
  scope: '', crewNotes: '', materialsPlanned: '', quoteNumber: '', proposalUrl: '', ownerNotes: '',
  assignees: [], truck: '', equipmentPlanned: [], refPhotos: [],
});
const formFrom = (t: Ticket): Form => ({
  ...blankForm(),
  ...Object.fromEntries(EDIT_FIELDS.map((k) => [k, (t as unknown as Record<string, string>)[k] ?? ''])),
  assignees: t.assignees,
  truck: t.truck,
  equipmentPlanned: t.equipmentPlanned,
  refPhotos: t.refPhotos.map((p) => ({ id: p.id, caption: p.caption })),
});

function Thumbs({ items, onPick, picked, hidden, onHide }: { items: Media[]; onPick?: (id: string) => void; picked?: string; hidden?: string[]; onHide?: (id: string) => void }) {
  return (
    <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
      {items.map((m) => (
        <figure key={m.id} className={`overflow-hidden rounded border-2 bg-cream ${picked === m.id ? 'border-orange' : 'border-transparent'} ${hidden?.includes(m.id) ? 'opacity-40' : ''}`}>
          {m.kind === 'video' ? (
            <video src={videoUrl(m.id)} controls preload="metadata" className="aspect-[4/3] w-full bg-black" />
          ) : (
            <a href={imgUrl(m.id)} target="_blank" rel="noreferrer">
              <img src={imgUrl(m.id)} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
            </a>
          )}
          <figcaption className="p-1 text-[10px] leading-tight">
            <b className="block">{m.label}</b>
            {m.caption}
            {m.kind === 'photo' && (onPick || onHide) && (
              <span className="mt-1 flex gap-2">
                {onPick && <button type="button" className="font-bold text-orange underline" onClick={() => onPick(m.id)}>{picked === m.id ? 'cover ✓' : 'use as cover'}</button>}
                {onHide && <button type="button" className="underline" onClick={() => onHide(m.id)}>{hidden?.includes(m.id) ? 'show' : 'hide'}</button>}
              </span>
            )}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

export default function JobsAdmin() {
  const [key, setKey] = useState('');
  const [authed, setAuthed] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [crew, setCrew] = useState<CrewMember[]>([]);
  const [fleet, setFleet] = useState<FleetItem[]>([]);
  const [payJobs, setPayJobs] = useState<PayJob[]>([]);
  const [open, setOpen] = useState<string | null>(null); // job number, or '' for new
  const [form, setForm] = useState<Form>(blankForm());
  const [web, setWeb] = useState({ webTitle: '', webCaption: '', coverBefore: '', coverAfter: '', hiddenPhotos: [] as string[] });
  const [tab, setTab] = useState<'jobs' | 'settings'>('jobs');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function api(path: string, body?: unknown) {
    const res = await fetch(`/api/dispatch/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-key': key },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
    return d;
  }

  async function load() {
    try {
      const d = await api('all');
      setTickets(d.tickets);
      setCrew(d.crew);
      setFleet(d.fleet);
      setPayJobs(d.payJobs);
      setAuthed(true);
      sessionStorage.setItem(KEY, key);
      return d.tickets as Ticket[];
    } catch (e) {
      setMsg((e as Error).message);
      setAuthed(false);
      return [];
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) setKey(saved);
  }, []);
  useEffect(() => {
    if (key && !authed && sessionStorage.getItem(KEY) === key)
      load().then((list) => {
        const want = new URLSearchParams(window.location.search).get('job');
        const t = want && list.find((x) => x.jobNumber === want.toUpperCase());
        if (t) openTicket(t);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = useMemo(() => tickets.find((t) => t.jobNumber === open) ?? null, [tickets, open]);

  function openTicket(t: Ticket | null) {
    setMsg('');
    if (!t) {
      setOpen('');
      setForm(blankForm());
      return;
    }
    setOpen(t.jobNumber);
    setForm(formFrom(t));
    setWeb({ webTitle: t.webTitle, webCaption: t.webCaption, coverBefore: t.coverBefore, coverAfter: t.coverAfter, hiddenPhotos: t.hiddenPhotos });
    window.scrollTo({ top: 0 });
  }

  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setMsg('');
    try {
      const m = await fn();
      if (m) setMsg(m);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  }

  const save = (extra: Record<string, unknown> = {}) =>
    run(async () => {
      const d = await api('save', { ...form, ...extra });
      const list = await load();
      const t = list.find((x) => x.jobNumber === d.ticket.jobNumber);
      if (t) openTicket(t);
      return `Saved ${d.ticket.jobNumber}. Crew link: ${d.url}`;
    });

  const linkPayJob = (n: string) => {
    const j = payJobs.find((p) => p.jobNumber === n);
    if (j) setForm((f) => ({ ...f, jobNumber: j.jobNumber, quoteNumber: j.quoteNumber, title: f.title || j.title }));
  };

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (k: 'assignees' | 'equipmentPlanned', id: string) =>
    setForm((f) => ({ ...f, [k]: f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id] }));

  function exportAll() {
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), tickets, crew, fleet }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rth-jobs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }

  if (!authed)
    return (
      <div className="min-h-screen bg-cream px-4 py-8">
        <div className="mx-auto max-w-md">
          <h1 className="text-3xl text-forest">RTH jobs tracker</h1>
          <form className="mt-4 flex gap-2" onSubmit={(e) => (e.preventDefault(), load())}>
            <input type="password" className={input} placeholder="Admin key (same as payments)" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn-primary !py-2">Open</button>
          </form>
          {msg && <p className="mt-3 rounded bg-white p-3 text-sm font-semibold">{msg}</p>}
        </div>
      </div>
    );

  return (
    <div className="min-h-screen bg-cream px-3 py-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-3xl text-forest">RTH jobs tracker</h1>
          <nav className="flex flex-wrap gap-2 text-sm font-semibold">
            <button className={tab === 'jobs' ? 'btn-primary !py-2' : 'btn-dark !py-2'} onClick={() => setTab('jobs')}>Jobs</button>
            <button className={tab === 'settings' ? 'btn-primary !py-2' : 'btn-dark !py-2'} onClick={() => setTab('settings')}>Crew and equipment</button>
            <a className="btn-dark !py-2" href="/office/">Jobs board</a>
            <a className="btn-dark !py-2" href="/pay/admin/">Payments</a>
            <a className="btn-dark !py-2" href="/before-and-after/" target="_blank" rel="noreferrer">Website gallery</a>
            <button className="btn-dark !py-2" onClick={exportAll}>Download all (JSON)</button>
          </nav>
        </div>
        {msg && <p className="mt-3 break-all rounded bg-white p-3 text-sm font-semibold">{msg}</p>}

        {tab === 'settings' && <Settings crew={crew} fleet={fleet} api={api} onSaved={load} />}

        {tab === 'jobs' && open === null && (
          <>
            <button className="btn-primary mt-4" onClick={() => openTicket(null)}>+ New job ticket</button>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tickets.map((t) => (
                <button key={t.jobNumber} onClick={() => openTicket(t)} className="rounded-lg bg-white p-3 text-left shadow-sm hover:shadow">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold">{t.jobNumber}</span>
                    <span className={`rounded px-2 py-0.5 text-xs font-bold ${STATUS[t.status][1]}`}>{STATUS[t.status][0]}</span>
                  </div>
                  <p className="mt-1 font-semibold text-forest">{t.title}</p>
                  <p className="text-xs text-charcoal/70">
                    {[t.scheduled, t.town, t.assignees.map((id) => crew.find((c) => c.id === id)?.name).join(', ')].filter(Boolean).join(' · ')}
                  </p>
                  <p className="mt-1 text-xs">
                    {t.before.length} before · {t.after.length} after{t.published ? ' · on website' : ''}
                  </p>
                </button>
              ))}
              {!tickets.length && <p className="text-sm">No job tickets yet.</p>}
            </div>
          </>
        )}

        {tab === 'jobs' && open !== null && (
          <div className="mt-4 space-y-4">
            <button className="text-sm font-semibold underline" onClick={() => (setOpen(null), load())}>← All jobs</button>

            <section className="grid gap-3 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2">
              <h2 className="text-xl text-forest sm:col-span-2">{current ? `Job ${current.jobNumber}` : 'New job ticket'}</h2>
              {!current && payJobs.length > 0 && (
                <label className={`${label} sm:col-span-2`}>
                  Start from a job in Payments (links the proposal / quote number)
                  <select className={input} defaultValue="" onChange={(e) => linkPayJob(e.target.value)}>
                    <option value="">Choose…</option>
                    {payJobs.map((j) => (
                      <option key={j.jobNumber} value={j.jobNumber}>{j.jobNumber} · {j.quoteNumber} · {j.title}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex items-end gap-2">
                <label className={`${label} flex-1`}>
                  Job number (blank = new)
                  <input className={input} value={form.jobNumber} onChange={set('jobNumber')} disabled={!!current} />
                </label>
                {!current && (
                  <button type="button" className="btn-dark !px-3 !py-2 !text-xs" onClick={() => run(async () => { const d = await api('new-number'); setForm((f) => ({ ...f, jobNumber: d.jobNumber })); })}>
                    New number
                  </button>
                )}
              </div>
              <label className={label}>Type of work
                <select className={input} value={form.category} onChange={set('category')}>
                  {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                </select>
              </label>
              <label className={`${label} sm:col-span-2`}>Job title (crew sees this)
                <input className={input} value={form.title} onChange={set('title')} placeholder="Driveway drain and gravel repair" />
              </label>
              <label className={label}>When
                <input className={input} value={form.scheduled} onChange={set('scheduled')} placeholder="Mon Dec 8, 7:30 AM" />
              </label>
              <label className={label}>On-site contact (name and phone, optional)
                <input className={input} value={form.siteContact} onChange={set('siteContact')} />
              </label>
              <label className={`${label} sm:col-span-2`}>Job address
                <input className={input} value={form.address} onChange={set('address')} />
              </label>
              <label className={label}>Town (also used on the website)
                <input className={input} value={form.town} onChange={set('town')} placeholder="Logan" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className={label}>Pin latitude<input className={input} value={form.lat} onChange={set('lat')} placeholder="39.54" /></label>
                <label className={label}>Pin longitude<input className={input} value={form.lng} onChange={set('lng')} placeholder="-82.40" /></label>
              </div>
              <label className={`${label} sm:col-span-2`}>What to do (one step per line)
                <textarea className={input} rows={6} value={form.scope} onChange={set('scope')} />
              </label>
              <label className={`${label} sm:col-span-2`}>Notes for the crew
                <textarea className={input} rows={3} value={form.crewNotes} onChange={set('crewNotes')} />
              </label>
              <label className={`${label} sm:col-span-2`}>Stone / material to buy
                <input className={input} value={form.materialsPlanned} onChange={set('materialsPlanned')} placeholder="About 10 t #57 limestone from …" />
              </label>

              <div className="sm:col-span-2">
                <p className={label}>Job photos for the crew (from the proposal or site visit)</p>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="mt-1 text-sm"
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = '';
                    run(async () => {
                      const added: { id: string; caption: string }[] = [];
                      for (const f of files) added.push({ id: await uploadPhoto(f, { adminKey: key }), caption: f.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ') });
                      setForm((fm) => ({ ...fm, refPhotos: [...fm.refPhotos, ...added] }));
                      return `${added.length} photo(s) added. Save the ticket to keep them.`;
                    });
                  }}
                />
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {form.refPhotos.map((p, i) => (
                    <div key={p.id} className="rounded border border-charcoal/10 p-1">
                      <img src={imgUrl(p.id)} alt="" className="aspect-[4/3] w-full rounded object-cover" />
                      <input className="mt-1 w-full rounded border px-1 py-1 text-xs" value={p.caption} onChange={(e) => setForm((f) => ({ ...f, refPhotos: f.refPhotos.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)) }))} />
                      <button type="button" className="text-xs text-red-700 underline" onClick={() => setForm((f) => ({ ...f, refPhotos: f.refPhotos.filter((_, j) => j !== i) }))}>remove</button>
                    </div>
                  ))}
                </div>
              </div>

              <fieldset className="rounded border border-charcoal/15 p-2">
                <legend className={label}>Assign to</legend>
                {crew.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.assignees.includes(c.id)} onChange={() => toggle('assignees', c.id)} />
                    {c.name} <span className="text-xs text-charcoal/60">{c.role}{!c.phone && !c.email ? ' · add phone/email under Crew and equipment' : ''}</span>
                  </label>
                ))}
              </fieldset>
              <label className={label}>Truck
                <select className={input} value={form.truck} onChange={set('truck')}>
                  <option value="">None</option>
                  {fleet.filter((f) => f.kind === 'truck').map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>
              <fieldset className="rounded border border-charcoal/15 p-2 sm:col-span-2">
                <legend className={label}>Equipment to take (crew confirms at checkout)</legend>
                <div className="grid gap-1 sm:grid-cols-3">
                  {fleet.filter((f) => f.kind !== 'truck').map((f) => (
                    <label key={f.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={form.equipmentPlanned.includes(f.id)} onChange={() => toggle('equipmentPlanned', f.id)} />
                      {f.name}
                    </label>
                  ))}
                </div>
              </fieldset>

              <h3 className="mt-2 text-lg text-forest sm:col-span-2">Office only (never shown to the crew)</h3>
              <label className={label}>Quote / proposal number<input className={input} value={form.quoteNumber} onChange={set('quoteNumber')} /></label>
              <label className={label}>Proposal link (PDF, Drive…)<input className={input} value={form.proposalUrl} onChange={set('proposalUrl')} /></label>
              <label className={`${label} sm:col-span-2`}>Private notes<textarea className={input} rows={2} value={form.ownerNotes} onChange={set('ownerNotes')} /></label>

              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button className="btn-primary !py-2" disabled={busy} onClick={() => save()}>Save ticket</button>
                {current && (
                  <>
                    <button
                      className="btn-primary !py-2"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api('save', form);
                          const d = await api('send', { jobNumber: current.jobNumber });
                          await load();
                          return `Sent. ${d.results.join(' | ')}`;
                        })
                      }
                    >
                      Save and send to crew (text + email)
                    </button>
                    <button className="btn-dark !py-2" onClick={() => navigator.clipboard.writeText(`${SITE}/ticket/?t=${current.token}`).then(() => setMsg('Crew link copied.'))}>Copy crew link</button>
                    <a className="btn-dark !py-2" href={`/ticket/?t=${current.token}`} target="_blank" rel="noreferrer">Open crew view</a>
                    {current.status === 'signed-off' && <button className="btn-dark !py-2" onClick={() => save({ reopen: true })}>Reopen job</button>}
                    <button className="btn-dark !py-2" onClick={() => confirm('Make a new crew link? The old link stops working.') && save({ newLink: true })}>New crew link</button>
                    <button className="!py-2 text-sm text-red-700 underline" onClick={() => confirm(`Delete ${current.jobNumber} and all its photos?`) && run(async () => { await api('delete', { jobNumber: current.jobNumber }); setOpen(null); await load(); return 'Deleted.'; })}>Delete</button>
                  </>
                )}
              </div>
            </section>

            {current && (
              <section className="rounded-lg bg-white p-4 shadow-sm">
                <h2 className="text-xl text-forest">Progress</h2>
                <p className="mt-1 text-sm">
                  <span className={`rounded px-2 py-0.5 text-xs font-bold ${STATUS[current.status][1]}`}>{STATUS[current.status][0]}</span>{' '}
                  {current.sentAt && `Sent ${fmtTime(current.sentAt)} · `}
                  {current.acceptedAt && `Accepted ${fmtTime(current.acceptedAt)} · `}
                  {current.startedAt && `Started ${fmtTime(current.startedAt)} · `}
                  {current.signedOffAt && `Signed off ${fmtTime(current.signedOffAt)} by ${current.signedOffBy}`}
                </p>
                <p className="mt-2 text-sm"><b>Equipment checked out:</b> {current.equipmentTaken.map((id) => fleet.find((f) => f.id === id)?.name || id).join(', ') || 'not yet'}</p>
                <div className="mt-2 text-sm">
                  <b>Stone and materials bought:</b>{' '}
                  {current.materials.length ? (
                    <ul className="list-disc pl-5">
                      {current.materials.map((m) => (
                        <li key={m.id}>
                          {m.qty} {m.unit} {m.item}{m.supplier && ` from ${m.supplier}`}{m.cost && ` · $${m.cost}`} · {m.by}, {fmtTime(m.at)}
                          {m.receipt && <> · <a className="underline" href={imgUrl(m.receipt)} target="_blank" rel="noreferrer">receipt</a></>}
                        </li>
                      ))}
                    </ul>
                  ) : 'none yet'}
                </div>
                {current.completion && (
                  <div className="mt-2 rounded bg-green-50 p-2 text-sm">
                    <b>Work done:</b> <span className="whitespace-pre-wrap">{current.completion.summary}</span>
                    {current.completion.hours && <><br /><b>Hours:</b> {current.completion.hours}</>}
                    {current.completion.issues && <><br /><b>Issues:</b> {current.completion.issues}</>}
                    <br /><b>Site cleaned up:</b> {current.completion.cleanedUp ? 'yes' : 'not checked'}
                  </div>
                )}
                <h3 className="mt-3 font-semibold">Before ({current.before.length})</h3>
                <Thumbs items={current.before} />
                <h3 className="mt-3 font-semibold">After ({current.after.length})</h3>
                <Thumbs items={current.after} />
                <details className="mt-3 text-xs">
                  <summary className="cursor-pointer font-semibold">Job log ({current.history.length})</summary>
                  <ul className="mt-1 space-y-0.5">
                    {[...current.history].reverse().map((h, i) => <li key={i}><b>{fmtTime(h.at)}</b> · {h.by}: {h.text}</li>)}
                  </ul>
                </details>
              </section>
            )}

            {current && (
              <section className="rounded-lg bg-white p-4 shadow-sm">
                <h2 className="text-xl text-forest">Website before &amp; after</h2>
                <p className="text-xs text-charcoal/70">Shown on rthllc.com/before-and-after/ with the town only. No customer name or address.</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label className={label}>Website title<input className={input} value={web.webTitle} onChange={(e) => setWeb({ ...web, webTitle: e.target.value })} placeholder="Washed-out gravel driveway rebuilt" /></label>
                  <label className={label}>Town shown<input className={input} value={form.town} onChange={set('town')} /></label>
                  <label className={`${label} sm:col-span-2`}>Short caption<textarea className={input} rows={2} value={web.webCaption} onChange={(e) => setWeb({ ...web, webCaption: e.target.value })} placeholder="New drain line and #57 stone, crowned so water runs off." /></label>
                </div>
                <p className="mt-3 text-sm font-semibold">Pick the BEFORE cover photo (hide any you don't want public)</p>
                <Thumbs items={current.before.filter((m) => m.kind === 'photo')} picked={web.coverBefore} onPick={(id) => setWeb({ ...web, coverBefore: id })} hidden={web.hiddenPhotos} onHide={(id) => setWeb({ ...web, hiddenPhotos: web.hiddenPhotos.includes(id) ? web.hiddenPhotos.filter((x) => x !== id) : [...web.hiddenPhotos, id] })} />
                <p className="mt-3 text-sm font-semibold">Pick the matching AFTER cover photo</p>
                <Thumbs items={current.after.filter((m) => m.kind === 'photo')} picked={web.coverAfter} onPick={(id) => setWeb({ ...web, coverAfter: id })} hidden={web.hiddenPhotos} onHide={(id) => setWeb({ ...web, hiddenPhotos: web.hiddenPhotos.includes(id) ? web.hiddenPhotos.filter((x) => x !== id) : [...web.hiddenPhotos, id] })} />
                {(web.coverBefore || current.before[0]) && (web.coverAfter || current.after[0]) && (
                  <div className="mt-3 max-w-lg">
                    <p className="text-xs font-semibold">Preview (drag the handle)</p>
                    <BeforeAfterSlider before={imgUrl(web.coverBefore || current.before.find((m) => m.kind === 'photo')?.id || '')} after={imgUrl(web.coverAfter || current.after.find((m) => m.kind === 'photo')?.id || '')} alt={web.webTitle} />
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {[true, false].map((pub) => (
                    <button
                      key={String(pub)}
                      className={pub ? 'btn-primary !py-2' : 'btn-dark !py-2'}
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api('publish', { jobNumber: current.jobNumber, ...web, town: form.town, published: pub, category: form.category });
                          await load();
                          return pub ? 'Published. It shows on the website within a minute.' : 'Saved (not on the website).';
                        })
                      }
                    >
                      {pub ? (current.published ? 'Update on website' : 'Publish to website') : current.published ? 'Take off website' : 'Save without publishing'}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Settings({ crew, fleet, api, onSaved }: { crew: CrewMember[]; fleet: FleetItem[]; api: (p: string, b?: unknown) => Promise<{ crew?: CrewMember[] }>; onSaved: () => Promise<unknown> }) {
  const [c, setC] = useState(crew);
  const [f, setF] = useState(fleet);
  const [msg, setMsg] = useState('');
  useEffect(() => setC(crew), [crew]);
  useEffect(() => setF(fleet), [fleet]);
  const save = async (path: 'crew' | 'fleet') => {
    try {
      await api(path, path === 'crew' ? { crew: c } : { fleet: f });
      await onSaved();
      setMsg('Saved.');
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg bg-white p-4 shadow-sm">
        <h2 className="text-xl text-forest">Crew (drivers and operators)</h2>
        <p className="text-xs text-charcoal/70">Tickets are texted to the phone and emailed to the email here.</p>
        {c.map((m, i) => (
          <div key={i} className="mt-2 grid grid-cols-2 gap-1 border-t pt-2">
            {(['name', 'role', 'phone', 'email'] as const).map((k) => (
              <input key={k} className={input} placeholder={k} value={m[k]} onChange={(e) => setC(c.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
            ))}
            <button className="col-span-2 text-left text-xs text-red-700 underline" onClick={() => setC(c.filter((_, j) => j !== i))}>remove</button>
          </div>
        ))}
        <div className="mt-2 flex gap-2">
          <button className="btn-dark !py-2 !text-xs" onClick={() => setC([...c, { id: '', name: '', phone: '', email: '', role: 'Operator / driver' }])}>+ Add person</button>
          <button className="btn-primary !py-2 !text-xs" onClick={() => save('crew')}>Save crew</button>
        </div>
      </section>
      <section className="rounded-lg bg-white p-4 shadow-sm">
        <h2 className="text-xl text-forest">Trucks, trailers, machines and attachments</h2>
        {f.map((m, i) => (
          <div key={i} className="mt-1 flex gap-1">
            <input className={input} value={m.name} onChange={(e) => setF(f.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <select className={`${input} !w-32`} value={m.kind} onChange={(e) => setF(f.map((x, j) => (j === i ? { ...x, kind: e.target.value as FleetItem['kind'] } : x)))}>
              {['truck', 'trailer', 'machine', 'attachment', 'tool'].map((k) => <option key={k}>{k}</option>)}
            </select>
            <button className="text-xs text-red-700" onClick={() => setF(f.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <div className="mt-2 flex gap-2">
          <button className="btn-dark !py-2 !text-xs" onClick={() => setF([...f, { id: '', name: '', kind: 'attachment' }])}>+ Add item</button>
          <button className="btn-primary !py-2 !text-xs" onClick={() => save('fleet')}>Save list</button>
        </div>
      </section>
      {msg && <p className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}
