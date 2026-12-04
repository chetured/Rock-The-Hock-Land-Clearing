// Crew job ticket at /ticket/?t=<private link>. Opened on a phone from the text
// or email the office sends. Shows everything needed for the job and nothing
// about price. The crew member accepts the job, checks out equipment, logs any
// stone bought, takes BEFORE photos, then AFTER photos and marks it complete.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Circle,
  ClipboardList,
  Map as MapIcon,
  Navigation,
  Phone,
  Truck,
  Video,
} from 'lucide-react';
import {
  fmtTime,
  imgUrl,
  uploadMedia,
  uploadPhoto,
  videoUrl,
  type FleetItem,
  type Material,
  type Media,
} from '@/lib/jobMedia';

type CrewTicketData = {
  jobNumber: string;
  status: 'draft' | 'sent' | 'accepted' | 'started' | 'signed-off';
  title: string;
  scheduled: string;
  address: string;
  town: string;
  siteContact: string;
  scope: string;
  crewNotes: string;
  refPhotos: Media[];
  crew: string[];
  truck: string;
  truckId: string;
  equipmentPlanned: string[];
  equipmentTaken: string[];
  equipmentCheckedOutAt?: string;
  materialsPlanned: string;
  materials: Material[];
  fleet: FleetItem[];
  before: Media[];
  after: Media[];
  completion?: { summary: string; hours: string; issues: string; cleanedUp: boolean; at: string; by: string };
  history: { at: string; by: string; text: string }[];
  acceptedAt?: string;
  startedAt?: string;
  signedOffAt?: string;
  signedOffBy?: string;
};
type Links = { maps: string; directions: string; earth: string } | null;

const NAME_KEY = 'rth-crew-name';
const card = 'rounded-xl bg-white p-4 shadow-sm';
const input = 'mt-1 w-full rounded-lg border border-charcoal/25 bg-white px-3 py-3 text-base';
const KIND_TITLES: Record<FleetItem['kind'], string> = {
  truck: 'Trucks',
  trailer: 'Trailers',
  machine: 'Machines',
  attachment: 'Attachments',
  tool: 'Tools',
};

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) {
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 text-xl text-forest">
        {done ? <CheckCircle2 className="h-6 w-6 text-green-600" /> : <Circle className="h-6 w-6 text-charcoal/30" />}
        <span>
          Step {n}: {title}
        </span>
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function MediaGrid({ items }: { items: Media[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map((m) => (
        <figure key={m.id} className="overflow-hidden rounded-lg border border-charcoal/10 bg-cream">
          {m.kind === 'video' ? (
            <video src={videoUrl(m.id)} controls playsInline preload="metadata" className="aspect-[4/3] w-full bg-black object-contain" />
          ) : (
            <a href={imgUrl(m.id)} target="_blank" rel="noreferrer">
              <img src={imgUrl(m.id)} alt={m.caption || m.label} loading="lazy" className="aspect-[4/3] w-full object-cover" />
            </a>
          )}
          <figcaption className="p-2 text-[11px] leading-tight text-charcoal/80">
            <span className="block font-bold text-forest">{m.label}</span>
            {m.caption}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

type Pending = { key: string; file: File; preview: string; caption: string; progress: number; error?: string };

// Pick or take photos and videos, label each one, then send them.
function MediaPicker({
  phase,
  token,
  disabled,
  onSent,
}: {
  phase: 'before' | 'after';
  token: string;
  disabled?: boolean;
  onSent: (items: { id: string; kind: 'photo' | 'video'; caption: string; takenAt: string }[]) => Promise<void>;
}) {
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const photoCam = useRef<HTMLInputElement>(null);
  const videoCam = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);

  function add(files: FileList | null) {
    if (!files) return;
    const next = [...files].map((file) => ({
      key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
      file,
      preview: URL.createObjectURL(file),
      caption: '',
      progress: 0,
    }));
    setPending((p) => [...p, ...next]);
  }

  async function send() {
    setBusy(true);
    setMsg('');
    const done: { id: string; kind: 'photo' | 'video'; caption: string; takenAt: string }[] = [];
    const left: Pending[] = [];
    for (const p of pending) {
      try {
        const r = await uploadMedia(p.file, { t: token }, (progress) =>
          setPending((all) => all.map((x) => (x.key === p.key ? { ...x, progress } : x))),
        );
        done.push({ ...r, caption: p.caption, takenAt: new Date(p.file.lastModified || Date.now()).toISOString() });
      } catch (e) {
        left.push({ ...p, error: (e as Error).message, progress: 0 });
      }
    }
    try {
      if (done.length) await onSent(done);
      setPending(left);
      setMsg(left.length ? `${left.length} did not send. Try again on better signal.` : `Sent ${done.length}. Each one is labeled and time-stamped.`);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  }

  const word = phase === 'before' ? 'BEFORE' : 'AFTER';
  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" disabled={disabled} onClick={() => photoCam.current?.click()} className="btn-primary !px-2 !py-3 !text-sm">
          <Camera className="h-5 w-5" /> Photo
        </button>
        <button type="button" disabled={disabled} onClick={() => videoCam.current?.click()} className="btn-primary !px-2 !py-3 !text-sm">
          <Video className="h-5 w-5" /> Video
        </button>
        <button type="button" disabled={disabled} onClick={() => library.current?.click()} className="btn-dark !px-2 !py-3 !text-sm">
          From phone
        </button>
      </div>
      <input ref={photoCam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => (add(e.target.files), (e.target.value = ''))} />
      <input ref={videoCam} type="file" accept="video/*" capture="environment" className="hidden" onChange={(e) => (add(e.target.files), (e.target.value = ''))} />
      <input ref={library} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => (add(e.target.files), (e.target.value = ''))} />

      {pending.length > 0 && (
        <div className="mt-3 space-y-2">
          {pending.map((p) => (
            <div key={p.key} className="flex gap-2 rounded-lg border border-orange/40 bg-orange/5 p-2">
              {p.file.type.startsWith('video/') ? (
                <video src={p.preview} className="h-20 w-24 shrink-0 rounded bg-black object-cover" muted />
              ) : (
                <img src={p.preview} alt="" className="h-20 w-24 shrink-0 rounded object-cover" />
              )}
              <div className="flex-1">
                <label className="block text-xs font-semibold">
                  {word} label (what is this?)
                  <input
                    className="mt-1 w-full rounded border border-charcoal/25 px-2 py-2 text-sm"
                    placeholder={phase === 'before' ? 'e.g. washout at the culvert' : 'e.g. culvert end after new stone'}
                    value={p.caption}
                    onChange={(e) => setPending((all) => all.map((x) => (x.key === p.key ? { ...x, caption: e.target.value } : x)))}
                  />
                </label>
                {busy && <div className="mt-1 h-1.5 rounded bg-charcoal/10"><div className="h-1.5 rounded bg-orange" style={{ width: `${Math.round(p.progress * 100)}%` }} /></div>}
                {p.error && <p className="mt-1 text-xs font-semibold text-red-700">{p.error}</p>}
                {!busy && (
                  <button type="button" className="mt-1 text-xs font-semibold text-red-700 underline" onClick={() => setPending((all) => all.filter((x) => x.key !== p.key))}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
          <button type="button" disabled={busy} onClick={send} className="btn-primary w-full !py-3">
            {busy ? 'Sending…' : `Send ${pending.length} ${word.toLowerCase()} item(s)`}
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm font-semibold text-forest">{msg}</p>}
    </div>
  );
}

export default function CrewTicket() {
  const [token, setToken] = useState('');
  const [ticket, setTicket] = useState<CrewTicketData | null>(null);
  const [links, setLinks] = useState<Links>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [name, setName] = useState('');
  const [taken, setTaken] = useState<string[]>([]);
  const [mat, setMat] = useState({ item: '', qty: '', unit: 'tons', supplier: '', cost: '' });
  const [receipt, setReceipt] = useState<File | null>(null);
  const [done, setDone] = useState({ summary: '', hours: '', issues: '', cleanedUp: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('t') || '';
    setToken(t);
    setName(localStorage.getItem(NAME_KEY) || '');
    if (!t) {
      setError('Open this page from the link in your job text or email.');
      return;
    }
    fetch(`/api/dispatch/ticket?t=${encodeURIComponent(t)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Could not open the ticket');
        apply(d);
      })
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function apply(d: { ticket: CrewTicketData; links: Links }) {
    setTicket(d.ticket);
    setLinks(d.links);
    const planned = [...new Set([...(d.ticket.truckId ? [d.ticket.truckId] : []), ...d.ticket.equipmentPlanned])];
    setTaken(d.ticket.equipmentCheckedOutAt ? d.ticket.equipmentTaken : planned);
    if (!name && d.ticket.crew[0]) setName(d.ticket.crew[0]);
  }

  async function post(op: string, body: Record<string, unknown>) {
    setBusy(true);
    setMsg('');
    try {
      const who = name.trim();
      if (who) localStorage.setItem(NAME_KEY, who);
      const res = await fetch(`/api/dispatch/${op}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ t: token, crew: who, ...body }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      apply(d);
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const steps = useMemo(() => (ticket?.scope || '').split('\n').map((s) => s.trim()).filter(Boolean), [ticket?.scope]);
  const fleetByKind = useMemo(() => {
    const out: Record<string, FleetItem[]> = {};
    for (const f of ticket?.fleet ?? []) (out[f.kind] ||= []).push(f);
    return out;
  }, [ticket?.fleet]);

  if (error)
    return (
      <div className="min-h-screen bg-cream p-6">
        <h1 className="text-2xl text-forest">Rock The Hock job ticket</h1>
        <p className="mt-4 rounded-lg bg-white p-4 font-semibold">{error}</p>
      </div>
    );
  if (!ticket) return <div className="min-h-screen bg-cream p-6 text-forest">Loading your job ticket…</div>;

  const signedOff = ticket.status === 'signed-off';
  const accepted = !!ticket.acceptedAt;

  return (
    <div className="min-h-screen bg-cream pb-16">
      <header className="bg-forest px-4 py-5 text-white">
        <p className="text-xs font-bold uppercase tracking-wide text-orange-light">Rock The Hock job ticket · {ticket.jobNumber}</p>
        <h1 className="mt-1 text-2xl leading-tight">{ticket.title}</h1>
        <p className="mt-2 text-sm text-white/85">
          {ticket.scheduled && <span className="mr-3">📅 {ticket.scheduled}</span>}
          {ticket.crew.length > 0 && <span className="mr-3">👷 {ticket.crew.join(', ')}</span>}
          {ticket.truck && (
            <span className="inline-flex items-center gap-1">
              <Truck className="h-4 w-4" /> {ticket.truck}
            </span>
          )}
        </p>
        {signedOff && (
          <p className="mt-3 rounded bg-green-700 px-3 py-2 text-sm font-bold">
            Complete. Signed off by {ticket.signedOffBy} · {fmtTime(ticket.signedOffAt)}
          </p>
        )}
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-3 pt-4">
        <section className={card}>
          <h2 className="text-xl text-forest">Where</h2>
          <p className="mt-1 text-lg font-semibold">{ticket.address || ticket.town}</p>
          {links && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              <a href={links.directions} target="_blank" rel="noreferrer" className="btn-primary !px-2 !py-3 !text-sm">
                <Navigation className="h-5 w-5" /> Directions
              </a>
              <a href={links.maps} target="_blank" rel="noreferrer" className="btn-dark !px-2 !py-3 !text-sm">
                <MapIcon className="h-5 w-5" /> Map
              </a>
              <a href={links.earth} target="_blank" rel="noreferrer" className="btn-dark !px-2 !py-3 !text-sm">
                Earth
              </a>
            </div>
          )}
          {ticket.siteContact && (
            <p className="mt-3 text-sm">
              <Phone className="mr-1 inline h-4 w-4" />
              On site: <strong>{ticket.siteContact}</strong>
            </p>
          )}
        </section>

        <section className={card}>
          <h2 className="flex items-center gap-2 text-xl text-forest">
            <ClipboardList className="h-6 w-6" /> What to do
          </h2>
          <ol className="mt-2 list-decimal space-y-2 pl-6 text-base">
            {steps.map((s, i) => (
              <li key={i}>{s.replace(/^\d+[.)]\s*/, '')}</li>
            ))}
          </ol>
          {ticket.crewNotes && (
            <div className="mt-4 whitespace-pre-wrap rounded-lg border-l-4 border-orange bg-orange/5 p-3 text-sm">
              <strong className="block text-forest">Notes from the office</strong>
              {ticket.crewNotes}
            </div>
          )}
          {ticket.materialsPlanned && (
            <p className="mt-3 text-sm">
              <strong>Stone / material:</strong> {ticket.materialsPlanned}
            </p>
          )}
          {ticket.refPhotos.length > 0 && (
            <>
              <h3 className="mt-4 font-heading text-lg uppercase text-forest">Job photos from the office</h3>
              <MediaGrid items={ticket.refPhotos} />
            </>
          )}
        </section>

        <section className={card}>
          <label className="block text-sm font-semibold">
            Your name (goes on every photo and sign-off)
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="First and last name" />
          </label>
        </section>

        <Step n={1} done={accepted} title="Accept the job">
          {accepted ? (
            <p className="text-sm">Accepted {fmtTime(ticket.acceptedAt)}</p>
          ) : (
            <button type="button" disabled={busy || !name.trim()} onClick={() => post('accept', {})} className="btn-primary w-full !py-4 text-lg">
              I accept this job
            </button>
          )}
        </Step>

        <Step n={2} done={!!ticket.equipmentCheckedOutAt} title="Check out equipment">
          <p className="text-sm text-charcoal/70">Check everything you are taking. Items the office picked are already checked.</p>
          {(['truck', 'trailer', 'machine', 'attachment', 'tool'] as const).map((kind) =>
            fleetByKind[kind]?.length ? (
              <fieldset key={kind} className="mt-3">
                <legend className="text-sm font-bold uppercase text-forest">{KIND_TITLES[kind]}</legend>
                {fleetByKind[kind].map((f) => (
                  <label key={f.id} className="flex items-center gap-3 border-b border-charcoal/10 py-2 text-base">
                    <input
                      type="checkbox"
                      className="h-6 w-6 accent-orange"
                      disabled={signedOff}
                      checked={taken.includes(f.id)}
                      onChange={(e) => setTaken((t) => (e.target.checked ? [...t, f.id] : t.filter((x) => x !== f.id)))}
                    />
                    <span className="flex-1">{f.name}</span>
                    {ticket.equipmentPlanned.includes(f.id) && <span className="text-[11px] font-bold uppercase text-orange">office pick</span>}
                  </label>
                ))}
              </fieldset>
            ) : null,
          )}
          {!signedOff && (
            <button type="button" disabled={busy || !name.trim()} onClick={() => post('checkout', { equipment: taken })} className="btn-primary mt-3 w-full !py-3">
              Save equipment checkout
            </button>
          )}
          {ticket.equipmentCheckedOutAt && <p className="mt-2 text-xs text-charcoal/70">Last saved {fmtTime(ticket.equipmentCheckedOutAt)}</p>}
        </Step>

        <Step n={3} done={ticket.materials.length > 0} title="Stone and materials bought">
          <p className="text-sm text-charcoal/70">Log every load of stone or material you pick up for this job. Add a photo of the ticket or receipt.</p>
          {ticket.materials.length > 0 && (
            <ul className="mt-2 divide-y divide-charcoal/10 text-sm">
              {ticket.materials.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-2 py-2">
                  <span>
                    <strong>
                      {m.qty} {m.unit} {m.item}
                    </strong>
                    {m.supplier && ` from ${m.supplier}`}
                    {m.cost && ` · $${m.cost}`}
                    <span className="block text-xs text-charcoal/60">
                      {m.by} · {fmtTime(m.at)}
                      {m.receipt && (
                        <>
                          {' · '}
                          <a className="underline" href={imgUrl(m.receipt)} target="_blank" rel="noreferrer">
                            receipt
                          </a>
                        </>
                      )}
                    </span>
                  </span>
                  <button type="button" className="text-xs text-red-700 underline" onClick={() => post('material', { remove: m.id })}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="col-span-2 block text-xs font-semibold">
              Material
              <input className={input} value={mat.item} onChange={(e) => setMat({ ...mat, item: e.target.value })} placeholder="#57 limestone, 304, crusher run…" />
            </label>
            <label className="block text-xs font-semibold">
              Amount
              <input className={input} inputMode="decimal" value={mat.qty} onChange={(e) => setMat({ ...mat, qty: e.target.value })} />
            </label>
            <label className="block text-xs font-semibold">
              Unit
              <select className={input} value={mat.unit} onChange={(e) => setMat({ ...mat, unit: e.target.value })}>
                <option>tons</option>
                <option>yards</option>
                <option>each</option>
                <option>feet</option>
              </select>
            </label>
            <label className="block text-xs font-semibold">
              Where from
              <input className={input} value={mat.supplier} onChange={(e) => setMat({ ...mat, supplier: e.target.value })} />
            </label>
            <label className="block text-xs font-semibold">
              Paid ($)
              <input className={input} inputMode="decimal" value={mat.cost} onChange={(e) => setMat({ ...mat, cost: e.target.value })} />
            </label>
            <label className="col-span-2 block text-xs font-semibold">
              Receipt photo
              <input type="file" accept="image/*" capture="environment" className="mt-1 block w-full text-sm" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          <button
            type="button"
            disabled={busy || !mat.item.trim() || !name.trim()}
            className="btn-dark mt-3 w-full !py-3"
            onClick={async () => {
              let receiptId = '';
              if (receipt) {
                try {
                  receiptId = await uploadPhoto(receipt, { t: token });
                } catch (e) {
                  setMsg(`Receipt photo did not send: ${(e as Error).message}`);
                }
              }
              if (await post('material', { material: { ...mat, receipt: receiptId } })) {
                setMat({ item: '', qty: '', unit: 'tons', supplier: '', cost: '' });
                setReceipt(null);
              }
            }}
          >
            Add material
          </button>
        </Step>

        <Step n={4} done={ticket.before.length > 0} title="BEFORE photos and videos">
          <p className="text-sm text-charcoal/70">
            Before you touch anything: take wide shots from the road and the house, then close-ups of every problem spot. A slow walk-through video helps too.
          </p>
          <MediaPicker
            phase="before"
            token={token}
            disabled={signedOff || !name.trim()}
            onSent={async (items) => {
              if (!(await post('photos', { phase: 'before', items }))) throw new Error('Could not save to the ticket. Try again.');
            }}
          />
          <MediaGrid items={ticket.before} />
        </Step>

        <Step n={5} done={signedOff} title="AFTER photos, then mark complete">
          <p className="text-sm text-charcoal/70">Stand in the same spots as the before photos so they line up.</p>
          <MediaPicker
            phase="after"
            token={token}
            disabled={signedOff || !name.trim()}
            onSent={async (items) => {
              if (!(await post('photos', { phase: 'after', items }))) throw new Error('Could not save to the ticket. Try again.');
            }}
          />
          <MediaGrid items={ticket.after} />

          {signedOff && ticket.completion ? (
            <div className="mt-4 rounded-lg bg-green-50 p-3 text-sm">
              <p className="font-bold text-green-800">
                Signed off by {ticket.completion.by} · {fmtTime(ticket.completion.at)}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{ticket.completion.summary}</p>
              {ticket.completion.hours && <p className="mt-1">Hours on site: {ticket.completion.hours}</p>}
              {ticket.completion.issues && <p className="mt-1 whitespace-pre-wrap">Issues: {ticket.completion.issues}</p>}
            </div>
          ) : (
            <div className="mt-4 space-y-2 border-t border-charcoal/10 pt-4">
              <label className="block text-sm font-semibold">
                What did you do? (required)
                <textarea className={input} rows={4} value={done.summary} onChange={(e) => setDone({ ...done, summary: e.target.value })} />
              </label>
              <label className="block text-sm font-semibold">
                Hours on site
                <input className={input} inputMode="decimal" value={done.hours} onChange={(e) => setDone({ ...done, hours: e.target.value })} />
              </label>
              <label className="block text-sm font-semibold">
                Problems, extra work, or anything the office should know
                <textarea className={input} rows={3} value={done.issues} onChange={(e) => setDone({ ...done, issues: e.target.value })} />
              </label>
              <label className="flex items-center gap-3 text-base">
                <input type="checkbox" className="h-6 w-6 accent-orange" checked={done.cleanedUp} onChange={(e) => setDone({ ...done, cleanedUp: e.target.checked })} />
                Site cleaned up, gates closed, nothing left behind
              </label>
              <button
                type="button"
                disabled={busy || !name.trim() || !done.summary.trim() || !ticket.after.length}
                onClick={() => post('photos', { phase: 'after', signOff: true, completion: done })}
                className="btn-primary w-full !py-4 text-lg"
              >
                Mark job complete and sign off
              </button>
              {!ticket.after.length && <p className="text-xs text-charcoal/70">Send at least one AFTER photo first.</p>}
            </div>
          )}
        </Step>

        {msg && <p className="sticky bottom-3 rounded-lg bg-charcoal p-3 text-sm font-semibold text-white">{msg}</p>}

        {ticket.history.length > 0 && (
          <section className={card}>
            <h2 className="text-lg text-forest">Job log</h2>
            <ul className="mt-2 space-y-1 text-xs text-charcoal/80">
              {[...ticket.history].reverse().map((h, i) => (
                <li key={i}>
                  <strong>{fmtTime(h.at)}</strong> · {h.by}: {h.text}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
