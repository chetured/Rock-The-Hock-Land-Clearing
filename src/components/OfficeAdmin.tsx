// The RTH office at /office/: every job from first call to final payment on one
// board. Uses the same admin key as /pay/admin/ and /jobs/admin/ (PAY_ADMIN_KEY).
import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminNav from '@/components/office/AdminNav';
import JobPanel from '@/components/office/JobPanel';
import { CATEGORY_LABELS } from '@/components/office/templates';
import { ago, inputCls, usd, usd0, when, type Job, type Lead, type OfficeData, type Settings } from '@/components/office/types';

const KEY = 'rth-pay-admin-key'; // shared with /pay/admin/ and /jobs/admin/

function LeadPanel({ lead, onStart, onArchive, onRestore, onClose }: { lead: Lead; onStart: () => void; onArchive: () => void; onRestore: () => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="h-full w-full max-w-xl overflow-y-auto bg-cream p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs text-charcoal/60">{lead.source} lead · {when(lead.received)}</div>
            <h2 className="text-2xl text-forest">{lead.name || 'No name'}</h2>
          </div>
          <button onClick={onClose} className="text-2xl" aria-label="Close">×</button>
        </div>
        <div className="mt-3 space-y-1 rounded bg-white p-3 text-sm">
          {lead.phone && (
            <div>
              {lead.phone} · <a className="underline" href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}>Call</a> · <a className="underline" href={`sms:${lead.phone.replace(/[^\d+]/g, '')}`}>Text</a>
            </div>
          )}
          {lead.email && <div><a className="underline" href={`mailto:${lead.email}`}>{lead.email}</a></div>}
          {(lead.address || lead.town) && <div>{[lead.address, lead.town].filter(Boolean).join(', ')}</div>}
          {lead.services.length > 0 && <div><b>Wants:</b> {lead.services.join(', ')}</div>}
          {(lead.terrainTier || lead.brushTier) && <div><b>Their rating:</b> {[lead.terrainTier, lead.brushTier].filter(Boolean).join(' · ')}</div>}
          {lead.details && <pre className="whitespace-pre-wrap font-sans text-sm">{lead.details}</pre>}
          <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
            {lead.mapsUrl && <a className="underline" target="_blank" rel="noreferrer" href={lead.mapsUrl}>Map pin</a>}
            {lead.filesPage && <a className="underline" target="_blank" rel="noreferrer" href={lead.filesPage}>Photos and videos</a>}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {lead.status === 'archived' ? (
            <button className="btn-dark !py-2" onClick={onRestore}>Put back in New leads</button>
          ) : (
            <>
              <button className="btn-primary !py-2" onClick={onStart}>{lead.jobNumber ? 'Open the quote' : 'Start a quote'}</button>
              <button className="btn-dark !py-2" onClick={onArchive}>Not a fit / archive</button>
            </>
          )}
        </div>
        <p className="mt-3 text-xs text-charcoal/60">Calling or texting the customer is up to you; nothing is sent from here.</p>
      </div>
    </div>
  );
}

function SettingsForm({ settings, save }: { settings: Settings; save: (s: Settings) => Promise<void> }) {
  const [s, setS] = useState(settings);
  const text = (k: keyof Settings, label: string, hint = '') => (
    <label className="text-xs font-semibold">
      {label}
      <input className={inputCls} value={String(s[k])} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
      {hint && <span className="font-normal text-charcoal/60">{hint}</span>}
    </label>
  );
  return (
    <form
      className="grid gap-3 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        save({ ...s, taxRate: Number(s.taxRate), depositPercent: Number(s.depositPercent), deliveryRate: Number(s.deliveryRate), deliveryPerMile: Number(s.deliveryPerMile), fuelGph: Number(s.fuelGph), diesel: Number(s.diesel) });
      }}
    >
      <p className="text-sm text-charcoal/70 sm:col-span-2">These are private: they print on proposals only, never on the website.</p>
      {text('preparedBy', '"Prepared by" name on proposals')}
      {text('signerName', 'Printed name under the RTH signature line')}
      {text('signerTitle', 'Signer title')}
      {text('venmo', 'Venmo handle in payment terms', 'Leave blank to leave Venmo off')}
      {text('mailAddress', 'Mailing address for the Notice of Cancellation')}
      {text('cardFeeNote', 'Card fee wording')}
      {text('taxRate', 'Default tax rate (0.0725 = 7.25%)')}
      {text('taxLabel', 'Default tax line wording')}
      {text('depositPercent', 'Default deposit %')}
      {text('deliveryRate', 'Equipment delivery $ per trip')}
      {text('deliveryPerMile', '$ per loaded mile past 25')}
      {text('fuelGph', 'Fuel burn, gallons per machine hour')}
      {text('diesel', 'Diesel $ per gallon')}
      <div className="sm:col-span-2">
        <button className="btn-primary !py-2">Save settings</button>
      </div>
    </form>
  );
}

export default function OfficeAdmin() {
  const [key, setKey] = useState('');
  const [authed, setAuthed] = useState(false);
  const [data, setData] = useState<OfficeData | null>(null);
  const [tab, setTab] = useState<'board' | 'list' | 'settings'>('board');
  const [openJob, setOpenJob] = useState('');
  const [openLead, setOpenLead] = useState('');
  const [showLost, setShowLost] = useState(false);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  const api = useCallback(
    async <T,>(path: string, body?: unknown, method?: string): Promise<T> => {
      const res = await fetch(path, {
        method: method || (body === undefined ? 'GET' : 'POST'),
        headers: { 'content-type': 'application/json', 'x-admin-key': key },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      return d as T;
    },
    [key],
  );

  const load = useCallback(
    async (note?: string) => {
      try {
        const d = await api<OfficeData>('/api/office?op=all');
        setData(d);
        setAuthed(true);
        sessionStorage.setItem(KEY, key);
        if (note) setMsg(note);
      } catch (err) {
        setMsg((err as Error).message);
      }
    },
    [api, key],
  );

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) setKey(saved);
    const want = new URLSearchParams(window.location.search).get('job');
    if (want) setOpenJob(want.toUpperCase());
  }, []);
  useEffect(() => {
    if (key && !authed && sessionStorage.getItem(KEY) === key) load();
  }, [key, authed, load]);

  const q = search.trim().toLowerCase();
  const match = (s: string) => !q || s.toLowerCase().includes(q);
  const jobs = useMemo(() => (data?.jobs ?? []).filter((j) => match(`${j.jobNumber} ${j.quoteNumber} ${j.title} ${j.customer?.name || j.customerName || ''} ${j.customer?.town || ''}`)), [data, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const newLeads = (data?.leads ?? []).filter((l) => l.status === 'new' && match(`${l.name} ${l.town} ${l.services.join(' ')}`));
  const archived = (data?.leads ?? []).filter((l) => l.status === 'archived');
  const job = data?.jobs.find((j) => j.jobNumber === openJob);
  const lead = data?.leads.find((l) => l.id === openLead);

  const sum = (list: Job[], f: (j: Job) => number) => list.reduce((a, j) => a + f(j), 0);
  const live = (data?.jobs ?? []).filter((j) => !j.lost);
  const stats = [
    { label: 'Quotes out', value: usd0(sum(live.filter((j) => j.stage === 'sent'), (j) => j.total)) },
    { label: 'Signed work', value: usd0(sum(live.filter((j) => ['signed', 'deposit', 'scheduled', 'done', 'paid'].includes(j.stage)), (j) => j.total)) },
    { label: 'Collected', value: usd0(sum(live, (j) => j.paid)) },
    { label: 'Still owed on signed jobs', value: usd0(sum(live.filter((j) => j.signature), (j) => Math.max(0, j.total - j.paid))) },
  ];

  async function startQuote(leadId?: string) {
    try {
      const { job: j } = await api<{ job: Job }>('/api/office?op=start-quote', leadId ? { leadId } : {});
      await load();
      setOpenLead('');
      setOpenJob(j.jobNumber);
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function addLead() {
    const name = prompt('Customer name');
    if (name === null) return;
    const phone = prompt('Phone') || '';
    const town = prompt('Town / address') || '';
    const details = prompt('What do they need?') || '';
    try {
      await api('/api/office?op=lead-add', { lead: { name, phone, town, details, source: 'Phone' } });
      await load('Lead added.');
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  const card = (j: Job) => (
    <button key={j.jobNumber} onClick={() => setOpenJob(j.jobNumber)} className="w-full rounded-lg bg-white p-3 text-left shadow-sm hover:ring-2 hover:ring-orange">
      <div className="flex justify-between gap-2">
        <span className="font-semibold">{j.customer?.name || j.customerName || 'Customer not entered'}</span>
        <span className="font-semibold text-forest">{j.total ? usd0(j.total) : ''}</span>
      </div>
      <div className="text-xs text-charcoal/70">{j.title}</div>
      <div className="text-xs text-charcoal/50">{[j.customer?.town, j.quote ? CATEGORY_LABELS[j.quote.category] : ''].filter(Boolean).join(' · ')}</div>
      {j.stage !== 'paid' && <div className="mt-1 text-xs font-semibold text-orange-dark">→ {j.next}</div>}
      {j.ticket?.scheduled && j.stage === 'scheduled' && <div className="text-xs">{j.ticket.scheduled}</div>}
      {j.paid > 0 && j.stage !== 'paid' && <div className="text-xs text-green-700">paid {usd0(j.paid)}</div>}
    </button>
  );

  return (
    <div className="min-h-screen bg-cream">
      <AdminNav here="office" />
      <div className="px-4 py-4">
        {!authed ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load();
            }}
            className="mx-auto mt-8 flex max-w-md gap-2"
          >
            <input className={inputCls} type="password" placeholder="Admin key" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn-primary !py-2">Open</button>
          </form>
        ) : null}
        {msg && (
          <p className="mx-auto mt-2 max-w-3xl break-words rounded bg-white p-3 text-sm font-semibold" onClick={() => setMsg('')}>
            {msg}
          </p>
        )}

        {authed && data && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-primary !py-2" onClick={() => startQuote()}>+ New quote</button>
              <button className="btn-dark !py-2" onClick={addLead}>+ Lead from a call</button>
              <input className={`${inputCls} !mt-0 max-w-xs`} placeholder="Search name, town, job #" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="ml-auto flex gap-1 text-sm">
                {(['board', 'list', 'settings'] as const).map((t) => (
                  <button key={t} onClick={() => setTab(t)} className={`rounded px-3 py-1.5 font-semibold ${tab === t ? 'bg-forest text-white' : 'bg-white'}`}>
                    {t === 'board' ? 'Board' : t === 'list' ? 'List' : 'Settings'}
                  </button>
                ))}
                <button onClick={() => load('Refreshed.')} className="rounded bg-white px-3 py-1.5" title="Refresh">↻</button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {stats.map((s) => (
                <div key={s.label} className="rounded-lg bg-white p-3 shadow-sm">
                  <div className="text-xs text-charcoal/60">{s.label}</div>
                  <div className="text-xl font-bold text-forest">{s.value}</div>
                </div>
              ))}
            </div>

            {tab === 'board' && (
              <div className="mt-4 flex gap-3 overflow-x-auto pb-4">
                {data.stages.map((s) => {
                  const list = s.id === 'lead' ? [] : jobs.filter((j) => j.stage === s.id && !j.lost);
                  const count = s.id === 'lead' ? newLeads.length : list.length;
                  return (
                    <div key={s.id} className="w-56 shrink-0">
                      <div className="mb-2 flex items-baseline justify-between px-1">
                        <h3 className="text-sm font-bold text-forest">{s.label}</h3>
                        <span className="text-xs text-charcoal/60">
                          {count}
                          {list.length ? ` · ${usd0(sum(list, (j) => j.total))}` : ''}
                        </span>
                      </div>
                      <div className="space-y-2 rounded-lg bg-forest/5 p-2" style={{ minHeight: 120 }}>
                        {s.id === 'lead' &&
                          newLeads.map((l) => (
                            <button key={l.id} onClick={() => setOpenLead(l.id)} className="w-full rounded-lg bg-white p-3 text-left shadow-sm hover:ring-2 hover:ring-orange">
                              <div className="font-semibold">{l.name || l.phone || 'No name'}</div>
                              <div className="text-xs text-charcoal/70">{l.services.join(', ') || l.details.slice(0, 60)}</div>
                              <div className="text-xs text-charcoal/50">{[l.town, l.source, ago(l.received)].filter(Boolean).join(' · ')}</div>
                              <div className="mt-1 text-xs font-semibold text-orange-dark">→ Call them, then start a quote</div>
                            </button>
                          ))}
                        {list.map(card)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'list' && (
              <div className="mt-4 overflow-x-auto rounded-lg bg-white shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead className="bg-forest text-white">
                    <tr>
                      <th className="p-2">Job #</th>
                      <th className="p-2">Customer</th>
                      <th className="p-2">Work</th>
                      <th className="p-2">Stage</th>
                      <th className="p-2 text-right">Total</th>
                      <th className="p-2 text-right">Paid</th>
                      <th className="p-2">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs
                      .filter((j) => showLost || !j.lost)
                      .map((j) => (
                        <tr key={j.jobNumber} className="cursor-pointer border-t hover:bg-cream" onClick={() => setOpenJob(j.jobNumber)}>
                          <td className="p-2 font-mono text-xs">{j.jobNumber}</td>
                          <td className="p-2">{j.customer?.name || j.customerName}</td>
                          <td className="p-2">{j.title}</td>
                          <td className="p-2 text-xs">{j.lost ? 'Lost' : data.stages.find((s) => s.id === j.stage)?.label}</td>
                          <td className="p-2 text-right">{usd(j.total)}</td>
                          <td className="p-2 text-right">{usd(j.paid)}</td>
                          <td className="p-2 text-xs">{when(j.updated)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'settings' && (
              <div className="mx-auto mt-4 max-w-3xl">
                <SettingsForm
                  settings={data.settings}
                  save={async (s) => {
                    try {
                      await api('/api/office?op=settings', { settings: s });
                      await load('Settings saved.');
                    } catch (err) {
                      setMsg((err as Error).message);
                    }
                  }}
                />
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-4 text-xs text-charcoal/70">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={showLost} onChange={(e) => setShowLost(e.target.checked)} /> Show lost jobs and archived leads
              </label>
            </div>
            {showLost && (
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {jobs.filter((j) => j.lost).map(card)}
                {archived.map((l) => (
                  <button key={l.id} onClick={() => setOpenLead(l.id)} className="rounded-lg bg-white p-3 text-left text-sm opacity-70 shadow-sm">
                    {l.name} · archived lead {l.archivedReason ? `(${l.archivedReason})` : ''}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {job && data && (
        <JobPanel key={job.jobNumber} job={job} api={api} settings={data.settings} crew={data.crew} fleet={data.fleet} adminKey={key} onChange={load} onClose={() => setOpenJob('')} />
      )}
      {lead && (
        <LeadPanel
          lead={lead}
          onClose={() => setOpenLead('')}
          onStart={() => startQuote(lead.id)}
          onArchive={async () => {
            const reason = prompt('Why? (not a fit, too far, no answer...)');
            if (reason === null) return;
            await api('/api/office?op=lead-archive', { id: lead.id, reason });
            setOpenLead('');
            load('Lead archived.');
          }}
          onRestore={async () => {
            await api('/api/office?op=lead-restore', { id: lead.id });
            setOpenLead('');
            load('Lead restored.');
          }}
        />
      )}
    </div>
  );
}
