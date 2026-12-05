// The office: one record per job from first call to final payment.
//
// A job number ties everything together in Netlify Blobs store "rth-jobs":
//   leads/<id>            a website estimate request (or one added by hand)
//   jobs/<JOB NUMBER>     the job: customer, quote, proposal, signature, payments
//   tickets/<JOB NUMBER>  the crew's ticket: schedule, crew, before/after photos
//   office/settings       private office settings (names, Venmo, mailing address)
//
// Nothing private lives in this file: the repository is public.
import { balance, round2, store, type Job } from './jobs.mts';
import type { Ticket } from './dispatch.mts';

export type JobCustomer = {
  name: string;
  phone: string;
  email: string;
  address: string; // job site street address
  town: string;
  directions: string; // how to find it ("turn left at the pond")
};

export type QuoteLine = {
  section: string; // "Driveway grading", "Drain", ... (one table group per section)
  desc: string;
  qty: number;
  unit: string;
  rate: number;
};

export const CATEGORIES = ['driveway', 'clearing', 'mulching', 'fence-line', 'excavation', 'hauling', 'other'] as const;
export type QuoteCategory = (typeof CATEGORIES)[number];

export type Quote = {
  category: QuoteCategory;
  heading: string; // "Driveway grading and gravel repair"
  asked: string; // what the customer asked for, in plain words
  terrainTier: number; // 1-3
  brushTier: number; // 1-3
  tierNote: string; // what the tiers rate
  lines: QuoteLine[];
  deliveryTrips: number;
  deliveryRate: number; // per trip
  deliveryMiles: number; // loaded miles beyond 25
  deliveryPerMile: number;
  fuelHours: number; // machine hours
  fuelGph: number;
  diesel: number;
  taxRate: number; // 0.0725
  taxLabel: string; // "Ohio sales tax, Hocking County"
  depositPercent: number;
  days: string; // "About 1 working day"
  steps: string; // how we'll do it, one per line ("Title. text")
  adds: string; // optional adds, one per line
  assumptions: string; // job-specific assumptions, one per line
  date: string; // YYYY-MM-DD on the proposal
};

export type QuoteTotals = {
  sections: { name: string; amount: number }[];
  delivery: number;
  fuel: number;
  subtotal: number;
  tax: number;
  total: number;
  deposit: number;
};

export type Lead = {
  id: string;
  received: string;
  source: string; // "Website" or "Phone" ...
  name: string;
  phone: string;
  email: string;
  address: string;
  town: string;
  services: string[];
  details: string; // everything else the form had, as readable lines
  mapsUrl: string;
  filesPage: string;
  terrainTier: string;
  brushTier: string;
  status: 'new' | 'quoting' | 'archived';
  jobNumber?: string;
  archivedReason?: string;
};

export type Settings = {
  preparedBy: string; // printed on proposals ("Prepared by ...")
  signerName: string; // printed under the contractor signature line
  signerTitle: string;
  venmo: string; // shown in proposal payment terms only (never on the website)
  mailAddress: string; // for the Notice of Cancellation
  taxRate: number;
  taxLabel: string;
  depositPercent: number;
  deliveryRate: number;
  deliveryPerMile: number;
  fuelGph: number;
  diesel: number;
  cardFeeNote: string;
};

export const DEFAULT_SETTINGS: Settings = {
  preparedBy: '',
  signerName: '',
  signerTitle: 'Authorized member',
  venmo: '',
  mailAddress: '',
  taxRate: 0.0725,
  taxLabel: 'Ohio sales tax (7.25%)',
  depositPercent: 50,
  deliveryRate: 150,
  deliveryPerMile: 4,
  fuelGph: 3.5,
  diesel: 4,
  cardFeeNote: 'credit card payments add a 3% card fee',
};

export async function getSettings(): Promise<Settings> {
  const saved = (await store().get('office/settings', { type: 'json' })) as Partial<Settings> | null;
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
}

export async function saveSettings(s: Settings) {
  await store().setJSON('office/settings', s);
}

const n = (v: unknown, d = 0) => {
  const x = Number(String(v ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(x) ? x : d;
};
const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const tier = (v: unknown) => Math.min(3, Math.max(1, Math.round(n(v, 1))));

export function cleanCustomer(raw: unknown): JobCustomer {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    name: t(r.name, 120),
    phone: t(r.phone, 40),
    email: t(r.email, 200).toLowerCase(),
    address: t(r.address, 200),
    town: t(r.town, 60),
    directions: t(r.directions, 400),
  };
}

export function cleanQuote(raw: unknown, settings: Settings): Quote {
  const r = (raw ?? {}) as Record<string, unknown>;
  const lines = (Array.isArray(r.lines) ? r.lines : [])
    .slice(0, 60)
    .map((l: Record<string, unknown>) => ({
      section: t(l?.section, 80) || 'Work',
      desc: t(l?.desc, 600),
      qty: round2(n(l?.qty)),
      unit: t(l?.unit, 20),
      rate: round2(n(l?.rate)),
    }))
    .filter((l) => l.desc && l.qty !== 0);
  const category = CATEGORIES.find((c) => c === r.category) ?? 'driveway';
  return {
    category,
    heading: t(r.heading, 120),
    asked: t(r.asked, 3000),
    terrainTier: tier(r.terrainTier),
    brushTier: tier(r.brushTier),
    tierNote: t(r.tierNote, 300),
    lines,
    deliveryTrips: Math.max(0, n(r.deliveryTrips, 2)),
    deliveryRate: Math.max(0, n(r.deliveryRate, settings.deliveryRate)),
    deliveryMiles: Math.max(0, n(r.deliveryMiles)),
    deliveryPerMile: Math.max(0, n(r.deliveryPerMile, settings.deliveryPerMile)),
    fuelHours: Math.max(0, n(r.fuelHours)),
    fuelGph: Math.max(0, n(r.fuelGph, settings.fuelGph)),
    diesel: Math.max(0, n(r.diesel, settings.diesel)),
    taxRate: Math.min(0.2, Math.max(0, n(r.taxRate, settings.taxRate))),
    taxLabel: t(r.taxLabel, 80) || settings.taxLabel,
    depositPercent: Math.min(100, Math.max(0, n(r.depositPercent, settings.depositPercent))),
    days: t(r.days, 80),
    steps: t(r.steps, 6000),
    adds: t(r.adds, 3000),
    assumptions: t(r.assumptions, 4000),
    date: /^\d{4}-\d{2}-\d{2}$/.test(t(r.date, 10)) ? t(r.date, 10) : new Date().toISOString().slice(0, 10),
  };
}

// Same math in the browser (src/components/OfficeAdmin.tsx) so the preview matches.
export function quoteTotals(q: Quote): QuoteTotals {
  const map = new Map<string, number>();
  for (const l of q.lines) map.set(l.section, round2((map.get(l.section) ?? 0) + l.qty * l.rate));
  const delivery = round2(q.deliveryTrips * q.deliveryRate + q.deliveryMiles * q.deliveryPerMile);
  const fuel = round2(q.fuelHours * q.fuelGph * q.diesel);
  const subtotal = round2([...map.values()].reduce((a, b) => a + b, 0) + delivery + fuel);
  const tax = round2(subtotal * q.taxRate);
  const total = round2(subtotal + tax);
  return {
    sections: [...map.entries()].map(([name, amount]) => ({ name, amount })),
    delivery,
    fuel,
    subtotal,
    tax,
    total,
    deposit: round2((total * q.depositPercent) / 100),
  };
}

// Where a job is in the flow. Worked out from the record, so it can't get out of step.
export const STAGES = [
  { id: 'lead', label: 'New leads' },
  { id: 'quoting', label: 'Quoting' },
  { id: 'sent', label: 'Waiting on signature' },
  { id: 'signed', label: 'Signed: get deposit' },
  { id: 'deposit', label: 'Deposit paid: schedule' },
  { id: 'scheduled', label: 'Scheduled / working' },
  { id: 'done', label: 'Done: final bill' },
  { id: 'paid', label: 'Paid in full' },
] as const;
export type StageId = (typeof STAGES)[number]['id'] | 'lost';

export function stageOf(j: Job, tk: Ticket | null): { stage: StageId; next: string } {
  if (j.lost) return { stage: 'lost', next: '' };
  const bal = balance(j);
  if (tk?.status === 'signed-off') {
    return bal <= 0 ? { stage: 'paid', next: 'All done' } : { stage: 'done', next: 'Send the final bill' };
  }
  if (tk && (tk.scheduled || tk.status !== 'draft')) {
    const next =
      tk.status === 'draft' ? 'Send the ticket to the crew'
      : tk.status === 'sent' ? 'Waiting for the crew to accept'
      : tk.status === 'accepted' ? 'Crew accepted, waiting to start'
      : 'Crew is working';
    return { stage: 'scheduled', next };
  }
  if (j.paid > 0) return { stage: 'deposit', next: 'Pick a date and crew' };
  if (j.signature) return { stage: 'signed', next: 'Collect the deposit' };
  if (j.proposal) return { stage: 'sent', next: j.proposalSentAt ? 'Waiting for the customer to sign' : 'Send the signing link' };
  return { stage: 'quoting', next: j.quote ? 'Make the proposal' : 'Build the quote' };
}

export function addEvent(j: Job, text: string) {
  j.events = [...(j.events ?? []), { at: new Date().toISOString(), text: text.slice(0, 300) }].slice(-200);
}

// Next quote number for a date: RTH-YYMMDD-NN.
export async function nextQuoteNumber(jobs: Job[], date = new Date()): Promise<string> {
  const d = date.toISOString().slice(2, 10).replace(/-/g, '');
  const prefix = `RTH-${d}-`;
  const used = jobs.map((j) => j.quoteNumber).filter((q) => q?.startsWith(prefix)).map((q) => parseInt(q.slice(prefix.length), 10) || 0);
  return `${prefix}${String(Math.max(0, ...used) + 1).padStart(2, '0')}`;
}

// ---- leads ----

export async function listLeads(): Promise<Lead[]> {
  const s = store();
  const { blobs } = await s.list({ prefix: 'leads/' });
  const leads = await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' }) as Promise<Lead | null>));
  return leads.filter((l): l is Lead => !!l).sort((a, b) => b.received.localeCompare(a.received));
}

export const getLead = async (id: string) =>
  /^[A-Za-z0-9-]{6,60}$/.test(id) ? ((await store().get(`leads/${id}`, { type: 'json' })) as Lead | null) : null;

export const saveLead = (l: Lead) => store().setJSON(`leads/${l.id}`, l);

export function newLeadId(when = new Date()) {
  const r = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${when.toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${r}`;
}
