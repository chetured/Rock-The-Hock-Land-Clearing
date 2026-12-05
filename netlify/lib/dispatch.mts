// Job tickets for the crew, plus the before-and-after photos they take.
// Kept in the same Netlify Blobs store as the payment jobs ("rth-jobs") and
// keyed by the same job number, so one job number ties together the proposal
// (quote number), the customer's payments and the crew's ticket.
//
//   tickets/<JOB NUMBER>   one Ticket (crew side: no prices, no payments)
//   crew                   the crew list (drivers and operators)
//   fleet                  trucks, trailers, machines and attachments
//   img/<uuid>             a photo (reference photo, before or after)
//
// A ticket is opened by the crew with a private link: /ticket/?t=<token>.
import { findNotionJobPage } from './sign.mts';
import { getStore } from '@netlify/blobs';
import { listJobs } from './jobs.mts';

export const store = () => getStore({ name: 'rth-jobs', consistency: 'strong' });

export const CATEGORIES = ['driveway', 'clearing', 'mulching', 'fence-line', 'excavation', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export type CrewMember = { id: string; name: string; phone: string; email: string; role: string };
export type FleetItem = { id: string; name: string; kind: 'truck' | 'trailer' | 'machine' | 'attachment' | 'tool' };
// One photo or video on a ticket. Every item is labeled and time-stamped:
// label is made by the server ("BEFORE 3 · Mon Dec 8, 9:14 AM · Isiah Saunders"),
// caption is what the crew typed ("washout at the culvert").
export type Photo = {
  id: string;
  kind: 'photo' | 'video';
  label: string;
  caption: string;
  takenAt: string; // from the phone's file time, when it has one
  at: string; // when it reached the server
  by: string;
};
export type Completion = {
  summary: string; // what was done
  hours: string;
  issues: string; // problems, extra work, anything the office should know
  cleanedUp: boolean;
  at: string;
  by: string;
};
export type Status = 'draft' | 'sent' | 'accepted' | 'started' | 'signed-off';
export type HistoryItem = { at: string; by: string; text: string };
// Stone and other material the crew picks up for the job (entered on the ticket).
export type Material = {
  id: string;
  item: string; // "#57 limestone"
  qty: string; // "8"
  unit: string; // "tons"
  supplier: string;
  cost: string; // what the crew paid, from the receipt
  receipt: string; // photo id of the receipt, if any
  by: string;
  at: string;
};

export type Ticket = {
  jobNumber: string;
  token: string; // secret in the crew's ticket link
  status: Status;
  // What the crew sees.
  title: string; // "Driveway drain and gravel repair"
  scheduled: string; // "2026-12-08" or free text like "Mon Dec 8, 7:30 AM"
  address: string;
  town: string;
  lat: string;
  lng: string;
  siteContact: string; // optional name/phone the crew may call on site
  scope: string; // what to do, one step per line
  crewNotes: string; // owner's notes for the crew
  refPhotos: Photo[]; // reference photos from the proposal / site visit
  assignees: string[]; // crew ids
  truck: string; // fleet id of the truck
  equipmentPlanned: string[]; // fleet ids the owner wants on the job
  equipmentTaken: string[]; // fleet ids the crew checked out
  equipmentCheckedOutAt?: string;
  materialsPlanned: string; // owner's note of stone/material to buy, e.g. "about 10 t #57 limestone"
  materials: Material[]; // what the crew actually bought
  before: Photo[];
  after: Photo[];
  completion?: Completion;
  // Owner only (never sent to the crew).
  quoteNumber: string;
  proposalUrl: string;
  ownerNotes: string;
  category: Category;
  // Website "Before & after" fields.
  published: boolean;
  webTitle: string;
  webCaption: string;
  coverBefore: string;
  coverAfter: string;
  hiddenPhotos: string[];
  history: HistoryItem[];
  notionPageId?: string;
  sentAt?: string;
  acceptedAt?: string;
  startedAt?: string;
  signedOffAt?: string;
  signedOffBy?: string;
  created: string;
  updated: string;
};

// What a crew member's link shows: everything but prices and owner-only fields.
export function crewView(t: Ticket, crew: CrewMember[], fleet: FleetItem[]) {
  const names = (ids: string[]) => ids.map((id) => crew.find((c) => c.id === id)?.name).filter(Boolean) as string[];
  return {
    jobNumber: t.jobNumber,
    status: t.status,
    title: t.title,
    scheduled: t.scheduled,
    address: t.address,
    town: t.town,
    lat: t.lat,
    lng: t.lng,
    siteContact: t.siteContact,
    scope: t.scope,
    crewNotes: t.crewNotes,
    refPhotos: t.refPhotos,
    crew: names(t.assignees),
    truck: fleet.find((f) => f.id === t.truck)?.name || '',
    truckId: t.truck,
    equipmentPlanned: t.equipmentPlanned,
    equipmentTaken: t.equipmentTaken,
    equipmentCheckedOutAt: t.equipmentCheckedOutAt,
    materialsPlanned: t.materialsPlanned,
    materials: t.materials,
    fleet,
    before: t.before,
    after: t.after,
    completion: t.completion,
    history: t.history.filter((h) => h.by !== 'Office'),
    acceptedAt: t.acceptedAt,
    startedAt: t.startedAt,
    signedOffAt: t.signedOffAt,
    signedOffBy: t.signedOffBy,
  };
}

// RTH's own fleet (Shay, 2026-11 and 2026-12). Editable on /jobs/admin/.
export const DEFAULT_FLEET: FleetItem[] = [
  { id: 'f350', name: '2011 Ford F-350 flatbed (white)', kind: 'truck' },
  { id: 'intl4700', name: '2002 International 4700 dump truck', kind: 'truck' },
  { id: 'tilt-trailer', name: 'Tilt trailer (black)', kind: 'trailer' },
  { id: 'cat289d3', name: 'Cat 289D3 track loader', kind: 'machine' },
  { id: 'cat-bucket', name: 'Cat bucket', kind: 'attachment' },
  { id: 'pallet-forks', name: 'Pallet forks', kind: 'attachment' },
  { id: 'power-rake', name: 'Raytree RMSC78 power rake', kind: 'attachment' },
  { id: 'rock-hound', name: 'Wolverine Rock Hound', kind: 'attachment' },
  { id: 'dozer-blade', name: '6-way dozer blade', kind: 'attachment' },
  { id: 'grapple', name: 'Grapple bucket', kind: 'attachment' },
  { id: 'drum-mulcher', name: 'Raytree RMDM72SS drum mulcher', kind: 'attachment' },
  { id: 'brush-cutter', name: 'Top Cat HDRC brush cutter', kind: 'attachment' },
  { id: 'auger', name: 'Raytree RMA42 auger', kind: 'attachment' },
  { id: 'post-driver', name: 'GIYI GY-D680 post driver', kind: 'attachment' },
  { id: 'chainsaw', name: 'Chainsaw + fuel', kind: 'tool' },
  { id: 'hand-tools', name: 'Shovels, rakes, tape, marking paint', kind: 'tool' },
];

// Only operator/driver as of 2026-12-04. Phone and email are added on /jobs/admin/
// (never in this public repository).
export const DEFAULT_CREW: CrewMember[] = [{ id: 'isiah', name: 'Isiah Saunders', phone: '', email: '', role: 'Operator / driver' }];
export const getCrew = async () => ((await store().get('crew', { type: 'json' })) as CrewMember[] | null) ?? DEFAULT_CREW;
export const getFleet = async () => ((await store().get('fleet', { type: 'json' })) as FleetItem[] | null) ?? DEFAULT_FLEET;

export async function getTicket(jobNumber: string): Promise<Ticket | null> {
  if (!jobNumber) return null;
  return ((await store().get(`tickets/${jobNumber}`, { type: 'json' })) as Ticket | null) ?? null;
}

export async function saveTicket(t: Ticket): Promise<void> {
  t.updated = new Date().toISOString();
  t.history = t.history.slice(-200);
  await syncNotion(t).catch((e) => console.error('Notion job sync failed', e));
  await store().setJSON(`tickets/${t.jobNumber}`, t);
  // Lets a crew link find its ticket without listing every job.
  await store().set(`token/${t.token}`, t.jobNumber);
}

export async function ticketByToken(token: string): Promise<Ticket | null> {
  if (!/^[A-Za-z0-9_-]{20,}$/.test(token)) return null;
  const jobNumber = await store().get(`token/${token}`, { type: "text" });
  if (!jobNumber) return null;
  const t = await getTicket(jobNumber);
  return t && t.token === token ? t : null;
}

export async function listTickets(): Promise<Ticket[]> {
  const s = store();
  const { blobs } = await s.list({ prefix: 'tickets/' });
  const all = await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' }) as Promise<Ticket | null>));
  return all.filter((t): t is Ticket => !!t).sort((a, b) => b.created.localeCompare(a.created));
}

export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Next job number across payment jobs and tickets: sequence + 4 random letters.
export async function nextJobNumber(): Promise<string> {
  const nums = [...(await listJobs()).map((j) => j.jobNumber), ...(await listTickets()).map((t) => t.jobNumber)];
  const max = nums.reduce((m, n) => Math.max(m, parseInt(n, 10) || 1000), 1000);
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const rand = crypto.getRandomValues(new Uint8Array(4));
  return `${max + 1}-${[...rand].map((b) => letters[b % letters.length]).join('')}`;
}

export function blankTicket(jobNumber: string): Ticket {
  const now = new Date().toISOString();
  return {
    jobNumber,
    token: newToken(),
    status: 'draft',
    title: '',
    scheduled: '',
    address: '',
    town: '',
    lat: '',
    lng: '',
    siteContact: '',
    scope: '',
    crewNotes: '',
    refPhotos: [],
    assignees: [],
    truck: '',
    equipmentPlanned: [],
    equipmentTaken: [],
    materialsPlanned: '',
    materials: [],
    before: [],
    after: [],
    quoteNumber: '',
    proposalUrl: '',
    ownerNotes: '',
    category: 'driveway',
    published: false,
    webTitle: '',
    webCaption: '',
    coverBefore: '',
    coverAfter: '',
    hiddenPhotos: [],
    history: [],
    created: now,
    updated: now,
  };
}

// Map links built from the address or a dropped pin.
export function mapLinks(t: Pick<Ticket, 'address' | 'lat' | 'lng'>) {
  const pin = t.lat && t.lng ? `${t.lat},${t.lng}` : '';
  const q = encodeURIComponent(pin || t.address);
  if (!q) return null;
  return {
    maps: `https://www.google.com/maps/search/?api=1&query=${q}`,
    directions: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    earth: `https://earth.google.com/web/search/${q}`,
  };
}

// ---- Website "Before & after" ----
export type PublicSet = {
  slug: string;
  title: string;
  caption: string;
  category: Category;
  town: string;
  month: string;
  before: string[];
  after: string[];
};

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export function publicSet(t: Ticket): PublicSet {
  const keep = (list: Photo[], cover: string) => {
    const ids = list.filter((p) => p.kind === 'photo').map((p) => p.id).filter((id) => !t.hiddenPhotos.includes(id));
    return cover && ids.includes(cover) ? [cover, ...ids.filter((id) => id !== cover)] : ids;
  };
  const when = t.signedOffAt || t.updated;
  return {
    slug: `${slugify(t.webTitle || t.category)}-${t.jobNumber.toLowerCase()}`,
    title: t.webTitle,
    caption: t.webCaption,
    category: t.category,
    town: t.town,
    month: new Date(when).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' }),
    before: keep(t.before, t.coverBefore),
    after: keep(t.after, t.coverAfter),
  };
}

// ---- Texts and emails ----
export async function sendText(to: string, body: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  const digits = to.replace(/\D/g, '');
  if (!sid || !auth || !from || digits.length < 10) return false;
  const number = digits.length === 10 ? `+1${digits}` : `+${digits}`;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${sid}:${auth}`)}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: number, From: from, Body: body.slice(0, 1500) }),
  });
  if (!res.ok) console.error('Text failed', res.status, (await res.text()).slice(0, 300));
  return res.ok;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.CONFIRM_FROM || 'Rock The Hock <info@rthllc.com>', to: [to], subject, text }),
  });
  if (!res.ok) console.error('Email failed', res.status, (await res.text()).slice(0, 300));
  return res.ok;
}

// Texts the owner (ALERT_SMS_TO, same as estimate alerts) and emails PAY_ALERT_TO.
export async function alertOwner(subject: string, body: string): Promise<void> {
  const phones = (process.env.ALERT_SMS_TO || '').split(',').map((s) => s.trim()).filter(Boolean);
  const emails = (process.env.PAY_ALERT_TO || '').split(',').map((s) => s.trim()).filter(Boolean);
  await Promise.all([
    ...phones.map((p) => sendText(p, `${subject}\n${body}`).catch(() => false)),
    ...emails.map((e) => sendEmail(e, subject, body).catch(() => false)),
  ]);
}

export const SITE = 'https://www.rthllc.com';
export const ticketUrl = (t: Ticket) => `${SITE}/ticket/?t=${t.token}`;

// "BEFORE 3 · Mon Dec 8, 9:14 AM · Isiah Saunders" (Ohio time).
export function mediaLabel(phase: string, n: number, whenIso: string, by: string): string {
  const when = new Date(whenIso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });
  return `${phase.toUpperCase()} ${n} · ${when} · ${by}`;
}

// ---- Notion mirror ----
// Every save copies the ticket to the "RTH Jobs" Notion database (next to RTH Leads
// in Task Command Center), so there is a record to search and sort outside the site.
// Uses the same NOTION_TOKEN as the lead alerts; share RTH Jobs with that integration.
const RTH_JOBS_DB = '42cac7342d95812b9401dfcfd6cf7856';
const STATUS_NAMES: Record<Status, string> = {
  draft: 'Draft',
  sent: 'Sent to crew',
  accepted: 'Accepted',
  started: 'Started',
  'signed-off': 'Complete',
};
const rt = (s: string) => ({ rich_text: s ? [{ type: 'text', text: { content: s.slice(0, 2000) } }] : [] });
const day = (iso?: string) => ({ date: iso ? { start: iso } : null });

async function syncNotion(t: Ticket): Promise<void> {
  const token = process.env.NOTION_TOKEN;
  if (!token) return;
  const [crew, fleet] = await Promise.all([getCrew(), getFleet()]);
  const fleetName = (id: string) => fleet.find((f) => f.id === id)?.name || id;
  const links = mapLinks(t);
  const materials = t.materials
    .map((m) => [m.qty, m.unit, m.item, m.supplier && `from ${m.supplier}`, m.cost && `$${m.cost}`].filter(Boolean).join(' '))
    .join('; ');
  const properties: Record<string, unknown> = {
    Job: { title: [{ type: 'text', text: { content: `${t.jobNumber} ${t.title}`.slice(0, 200) } }] },
    'Job number': rt(t.jobNumber),
    Status: { select: { name: STATUS_NAMES[t.status] } },
    Scheduled: rt(t.scheduled),
    Town: rt(t.town),
    Address: rt(t.address),
    Type: { select: { name: t.category } },
    Crew: rt(t.assignees.map((id) => crew.find((c) => c.id === id)?.name || id).join(', ')),
    Truck: rt(t.truck ? fleetName(t.truck) : ''),
    'Equipment taken': rt(t.equipmentTaken.map(fleetName).join(', ')),
    'Stone and materials': rt(materials || (t.materialsPlanned ? `Planned: ${t.materialsPlanned}` : '')),
    'Quote number': rt(t.quoteNumber),
    'Before photos': { number: t.before.length },
    'After photos': { number: t.after.length },
    Accepted: day(t.acceptedAt),
    Started: day(t.startedAt),
    'Signed off': day(t.signedOffAt),
    'Signed off by': rt(t.signedOffBy || ''),
    'Work done': rt(t.completion?.summary || ''),
    Hours: rt(t.completion?.hours || ''),
    Issues: rt(t.completion?.issues || ''),
    'On website': { checkbox: t.published },
    'Admin page': { url: `${SITE}/jobs/admin/?job=${encodeURIComponent(t.jobNumber)}` },
    Map: { url: links?.maps || null },
  };
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'notion-version': '2022-06-28' };
  // A signed proposal may already have made this job's row (see sign.mts): reuse it.
  if (!t.notionPageId) t.notionPageId = (await findNotionJobPage(token, t.jobNumber)) ?? undefined;
  const res = t.notionPageId
    ? await fetch(`https://api.notion.com/v1/pages/${t.notionPageId}`, { method: 'PATCH', headers, body: JSON.stringify({ properties }) })
    : await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers,
        body: JSON.stringify({ parent: { database_id: process.env.NOTION_JOBS_DB || RTH_JOBS_DB }, properties }),
      });
  if (!res.ok) {
    console.error('Notion job sync failed', res.status, (await res.text()).slice(0, 300));
    return;
  }
  if (!t.notionPageId) t.notionPageId = ((await res.json()) as { id: string }).id;
}
