// Job tickets for the crew and before-and-after photos (see ../lib/dispatch.mts).
//
// Owner, at www.rthllc.com/jobs/admin/  (header x-admin-key: PAY_ADMIN_KEY):
//   GET  /api/dispatch/all                 tickets, crew, fleet and payment jobs
//   GET  /api/dispatch/new-number          a fresh job number
//   POST /api/dispatch/save                add or edit a ticket
//   POST /api/dispatch/send   {jobNumber}  text + email the ticket link to the assigned crew
//   POST /api/dispatch/crew   [crew]       save the crew list
//   POST /api/dispatch/fleet  [fleet]      save the trucks / machines / attachments list
//   POST /api/dispatch/publish {...}       website before-and-after fields
//   POST /api/dispatch/delete {jobNumber}
//
// Crew, with the private link www.rthllc.com/ticket/?t=TOKEN (no prices shown):
//   GET  /api/dispatch/ticket?t=           the job ticket
//   POST /api/dispatch/accept     {t, crew}              take the job
//   POST /api/dispatch/checkout   {t, crew, equipment}   equipment and truck taken
//   POST /api/dispatch/material   {t, crew, material}    stone/material bought (or {remove})
//   POST /api/dispatch/photos     {t, crew, phase, items, note}           label + time stamp each item
//   POST /api/dispatch/photos     {t, crew, phase: 'after', signOff: true, completion}  mark complete
//
// Both:  POST /api/dispatch/upload?t=   raw image bytes (<= 4 MB) -> {id}
// Public: GET /api/dispatch/public (published before-and-after sets), GET /api/dispatch/img/:id
import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { json, listJobs, normJobNumber, sameSecret, str } from '../lib/jobs.mts';
import {
  CATEGORIES,
  alertOwner,
  blankTicket,
  crewView,
  getCrew,
  getFleet,
  getTicket,
  listTickets,
  mapLinks,
  mediaLabel,
  newToken,
  nextJobNumber,
  publicSet,
  saveTicket,
  sendEmail,
  sendText,
  store,
  ticketByToken,
  ticketUrl,
  type Category,
  type CrewMember,
  type FleetItem,
  type Ticket,
} from '../lib/dispatch.mts';

const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_PHOTOS = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ids = (v: unknown, max = 60) =>
  (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && x.length <= max).slice(0, 100);
const slugId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

function imageType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  return null;
}

const isAdmin = (req: Request) => {
  const k = process.env.PAY_ADMIN_KEY || '';
  return k.length >= 12 && sameSecret(req.headers.get('x-admin-key') || '', k);
};

async function photoExists(id: string) {
  return UUID.test(id) && !!(await store().getMetadata(`img/${id}`));
}

// Videos go through the chunked uploader (/api/upload, store "estimate-uploads")
// and are played back from /api/media/:id.
async function videoExists(id: string) {
  if (!UUID.test(id)) return false;
  const m = (await getStore({ name: 'estimate-uploads', consistency: 'strong' }).get(`${id}/manifest`, { type: 'json' })) as {
    done?: boolean;
    type?: string;
  } | null;
  return !!m?.done && String(m.type).startsWith('video/');
}

function ticketMessage(t: Ticket, fleet: FleetItem[]) {
  const truck = fleet.find((f) => f.id === t.truck)?.name;
  const links = mapLinks(t);
  return [
    `RTH job ticket ${t.jobNumber}: ${t.title}`,
    t.scheduled && `When: ${t.scheduled}`,
    (t.address || t.town) && `Where: ${t.address || t.town}`,
    truck && `Truck: ${truck}`,
    links && `Directions: ${links.directions}`,
    `Open your ticket (accept, check out equipment, photos): ${ticketUrl(t)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function readJson(req: Request) {
  return (await req.json().catch(() => ({}))) as Record<string, unknown>;
}

export default async (req: Request, context: Context) => {
  const op = context.params.op || '';
  const url = new URL(req.url);
  const s = store();

  // ---------- Public ----------
  if (op === 'img' && req.method === 'GET') {
    const id = context.params.id || '';
    if (!UUID.test(id)) return new Response('Not found', { status: 404 });
    const res = await s.getWithMetadata(`img/${id}`, { type: 'arrayBuffer' });
    if (!res) return new Response('Not found', { status: 404 });
    return new Response(res.data as ArrayBuffer, {
      headers: {
        'content-type': String(res.metadata?.type || 'image/jpeg'),
        'cache-control': 'public, max-age=31536000, immutable',
        'x-robots-tag': 'noindex',
      },
    });
  }
  if (op === 'public' && req.method === 'GET') {
    const sets = (await listTickets())
      .filter((t) => t.published)
      .sort((a, b) => (b.signedOffAt || b.updated).localeCompare(a.signedOffAt || a.updated))
      .map(publicSet)
      .filter((p) => p.before.length && p.after.length);
    return new Response(JSON.stringify({ sets }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
    });
  }

  const admin = isAdmin(req);

  // ---------- Upload (owner or crew link) ----------
  if (op === 'upload' && req.method === 'POST') {
    if (!admin) {
      const t = await ticketByToken(url.searchParams.get('t') || '');
      if (!t) return json({ error: 'This ticket link is not valid' }, 401);
    }
    const buf = new Uint8Array(await req.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > MAX_IMAGE) return json({ error: 'Photo too big (4 MB max)' }, 413);
    const type = imageType(buf);
    if (!type) return json({ error: 'That file is not a photo' }, 415);
    const id = crypto.randomUUID();
    await s.set(`img/${id}`, buf.buffer, { metadata: { type, at: new Date().toISOString() } });
    return json({ id });
  }

  // ---------- Crew ticket ----------
  if (['ticket', 'accept', 'checkout', 'material', 'photos'].includes(op)) {
    const body = req.method === 'POST' ? await readJson(req) : {};
    const t = await ticketByToken(str(body.t, 80) || url.searchParams.get('t') || '');
    if (!t) return json({ error: 'This ticket link is not valid. Ask the office for a new one.' }, 404);
    const [crew, fleet] = await Promise.all([getCrew(), getFleet()]);
    const view = () => json({ ticket: crewView(t, crew, fleet), links: mapLinks(t) });
    if (op === 'ticket') return view();

    const who = str(body.crew, 60) || crew.find((c) => c.id === t.assignees[0])?.name || 'Crew';
    const now = new Date().toISOString();
    if (t.status === 'signed-off' && op !== 'material') return json({ error: 'This job is signed off. Ask the office to reopen it.' }, 409);

    if (op === 'accept') {
      if (!t.acceptedAt) t.acceptedAt = now;
      if (t.status === 'draft' || t.status === 'sent') t.status = 'accepted';
      t.history.push({ at: now, by: who, text: 'Accepted the job' });
      await saveTicket(t);
      await alertOwner(`RTH ${t.jobNumber} accepted by ${who}`, `${t.title}\n${t.town}`);
      return view();
    }

    if (op === 'checkout') {
      const valid = new Set(fleet.map((f) => f.id));
      t.equipmentTaken = ids(body.equipment).filter((id) => valid.has(id));
      t.equipmentCheckedOutAt = now;
      if (t.status === 'draft' || t.status === 'sent') t.status = 'accepted';
      if (!t.acceptedAt) t.acceptedAt = now;
      const names = t.equipmentTaken.map((id) => fleet.find((f) => f.id === id)?.name).join(', ');
      t.history.push({ at: now, by: who, text: `Checked out: ${names || 'nothing'}` });
      await saveTicket(t);
      return view();
    }

    if (op === 'material') {
      if (typeof body.remove === 'string') {
        t.materials = t.materials.filter((m) => m.id !== body.remove);
      } else {
        const m = (body.material ?? {}) as Record<string, unknown>;
        const item = str(m.item, 80);
        if (!item) return json({ error: 'What material? (for example #57 limestone)' }, 400);
        const receipt = str(m.receipt, 40);
        t.materials.push({
          id: crypto.randomUUID(),
          item,
          qty: str(m.qty, 20),
          unit: str(m.unit, 20),
          supplier: str(m.supplier, 80),
          cost: str(m.cost, 20),
          receipt: (await photoExists(receipt)) ? receipt : '',
          by: who,
          at: now,
        });
        t.history.push({ at: now, by: who, text: `Material: ${str(m.qty, 20)} ${str(m.unit, 20)} ${item}`.replace(/\s+/g, ' ') });
      }
      await saveTicket(t);
      return view();
    }

    // photos  {phase, items: [{id, kind, caption, takenAt}], note}
    // and sign-off  {phase: 'after', signOff: true, completion: {summary, hours, issues, cleanedUp}}
    const phase = body.phase === 'after' ? 'after' : body.phase === 'before' ? 'before' : null;
    if (!phase) return json({ error: 'Before or after?' }, 400);
    const have = new Set([...t.before, ...t.after, ...t.refPhotos].map((p) => p.id));
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, MAX_PHOTOS) as Record<string, unknown>[];
    let added = 0;
    for (const raw of items) {
      const id = str(raw?.id, 40);
      const kind = raw?.kind === 'video' ? 'video' : 'photo';
      if (have.has(id)) continue;
      if (!(kind === 'video' ? await videoExists(id) : await photoExists(id))) continue;
      if (t[phase].length >= MAX_PHOTOS) return json({ error: `${MAX_PHOTOS} photos and videos max for each side` }, 400);
      const taken = str(raw?.takenAt, 40);
      const takenAt = taken && !Number.isNaN(Date.parse(taken)) ? new Date(taken).toISOString() : now;
      t[phase].push({
        id,
        kind,
        label: mediaLabel(phase, t[phase].length + 1, takenAt, who),
        caption: str(raw?.caption, 200),
        takenAt,
        at: now,
        by: who,
      });
      have.add(id);
      added++;
    }
    const note = str(body.note, 1000);
    if (added) t.history.push({ at: now, by: who, text: `Added ${added} ${phase} photo(s)/video(s)` });
    if (note) t.history.push({ at: now, by: who, text: `Note (${phase}): ${note}` });
    if (phase === 'before' && t.before.length && !t.startedAt) {
      t.startedAt = now;
      t.status = 'started';
    }
    const signOff = phase === 'after' && body.signOff === true;
    if (signOff) {
      const c = (body.completion ?? {}) as Record<string, unknown>;
      const summary = str(c.summary, 3000);
      if (!t.after.some((p) => p.kind === 'photo')) return json({ error: 'Take at least one AFTER photo before you mark the job complete' }, 400);
      if (!summary) return json({ error: 'Write what you did before you mark the job complete' }, 400);
      t.completion = { summary, hours: str(c.hours, 20), issues: str(c.issues, 3000), cleanedUp: c.cleanedUp === true, at: now, by: who };
      t.signedOffAt = now;
      t.signedOffBy = who;
      t.status = 'signed-off';
      t.history.push({ at: now, by: who, text: 'Marked the job complete and signed off' });
    }
    await saveTicket(t);
    if (signOff) {
      await alertOwner(
        `RTH ${t.jobNumber} complete, signed off by ${who}`,
        `${t.title}\n${t.before.length} before / ${t.after.length} after photos and videos\n${t.completion?.summary.slice(0, 300)}\nReview and publish: https://www.rthllc.com/jobs/admin/`,
      );
    }
    return view();
  }

  // ---------- Owner ----------
  if (!(process.env.PAY_ADMIN_KEY || '').length) return json({ error: 'Set PAY_ADMIN_KEY (12+ characters) in Netlify first.' }, 503);
  if (!admin) return json({ error: 'Wrong admin key' }, 401);

  if (op === 'all' && req.method === 'GET') {
    const [tickets, crew, fleet, jobs] = await Promise.all([listTickets(), getCrew(), getFleet(), listJobs()]);
    const payJobs = jobs.map((j) => ({ jobNumber: j.jobNumber, quoteNumber: j.quoteNumber, title: j.title, status: j.status }));
    return json({ tickets, crew, fleet, payJobs });
  }
  if (op === 'new-number' && req.method === 'GET') return json({ jobNumber: await nextJobNumber() });

  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const b = await readJson(req);

  if (op === 'crew') {
    const list: CrewMember[] = (Array.isArray(b.crew) ? b.crew : []).slice(0, 50).map((raw) => {
      const r = (raw ?? {}) as Record<string, unknown>;
      const name = str(r.name, 80);
      return { id: str(r.id, 40) || slugId(name) || crypto.randomUUID(), name, phone: str(r.phone, 30), email: str(r.email, 120), role: str(r.role, 60) };
    }).filter((c) => c.name);
    await s.setJSON('crew', list);
    return json({ crew: list });
  }
  if (op === 'fleet') {
    const kinds = ['truck', 'trailer', 'machine', 'attachment', 'tool'] as const;
    const list: FleetItem[] = (Array.isArray(b.fleet) ? b.fleet : []).slice(0, 100).map((raw) => {
      const r = (raw ?? {}) as Record<string, unknown>;
      const name = str(r.name, 80);
      return { id: str(r.id, 40) || slugId(name) || crypto.randomUUID(), name, kind: kinds.find((k) => k === r.kind) ?? 'tool' };
    }).filter((f) => f.name);
    await s.setJSON('fleet', list);
    return json({ fleet: list });
  }

  if (op === 'delete') {
    const t = await getTicket(normJobNumber(b.jobNumber));
    if (!t) return json({ error: 'No such ticket' }, 404);
    await Promise.all([...t.refPhotos, ...t.before, ...t.after].map((p) => s.delete(`img/${p.id}`)));
    await s.delete(`token/${t.token}`);
    await s.delete(`tickets/${t.jobNumber}`);
    return json({ ok: true });
  }

  if (op === 'save') {
    const jobNumber = normJobNumber(b.jobNumber) || (await nextJobNumber());
    const t = (await getTicket(jobNumber)) ?? blankTicket(jobNumber);
    const now = new Date().toISOString();
    const text = (k: keyof Ticket, max: number) => {
      if (typeof b[k] === 'string') (t as Record<string, unknown>)[k] = str(b[k], max);
    };
    text('title', 120);
    text('scheduled', 80);
    text('address', 200);
    text('town', 60);
    text('lat', 20);
    text('lng', 20);
    text('siteContact', 120);
    text('scope', 4000);
    text('crewNotes', 4000);
    text('materialsPlanned', 1000);
    text('quoteNumber', 60);
    text('proposalUrl', 400);
    text('ownerNotes', 4000);
    if (!t.title) return json({ error: 'A ticket needs a title' }, 400);
    if (CATEGORIES.includes(b.category as Category)) t.category = b.category as Category;
    const [crew, fleet] = await Promise.all([getCrew(), getFleet()]);
    if (Array.isArray(b.assignees)) t.assignees = ids(b.assignees).filter((id) => crew.some((c) => c.id === id));
    if (typeof b.truck === 'string') t.truck = fleet.some((f) => f.id === b.truck) ? b.truck : '';
    if (Array.isArray(b.equipmentPlanned)) t.equipmentPlanned = ids(b.equipmentPlanned).filter((id) => fleet.some((f) => f.id === id));
    if (Array.isArray(b.refPhotos)) {
      // [{id, caption}] in the order the office wants them shown.
      const keep: Ticket['refPhotos'] = [];
      for (const raw of (b.refPhotos as Record<string, unknown>[]).slice(0, MAX_PHOTOS)) {
        const id = str(raw?.id, 40);
        const caption = str(raw?.caption, 200);
        const prev = t.refPhotos.find((p) => p.id === id);
        if (prev) keep.push({ ...prev, caption });
        else if (await photoExists(id))
          keep.push({ id, kind: 'photo', label: mediaLabel('job photo', keep.length + 1, now, 'Office'), caption, takenAt: now, at: now, by: 'Office' });
      }
      t.refPhotos = keep;
    }
    if (b.reopen === true && t.status === 'signed-off') {
      t.status = t.startedAt ? 'started' : 'accepted';
      delete t.signedOffAt;
      delete t.signedOffBy;
      t.history.push({ at: now, by: 'Office', text: 'Reopened the job' });
    }
    if (b.newLink === true) {
      await s.delete(`token/${t.token}`);
      t.token = newToken();
      t.history.push({ at: now, by: 'Office', text: 'Made a new ticket link (old one stops working)' });
    }
    await saveTicket(t);
    return json({ ticket: t, url: ticketUrl(t) });
  }

  if (op === 'send') {
    const t = await getTicket(normJobNumber(b.jobNumber));
    if (!t) return json({ error: 'No such ticket' }, 404);
    const [crew, fleet] = await Promise.all([getCrew(), getFleet()]);
    const people = crew.filter((c) => t.assignees.includes(c.id));
    if (!people.length) return json({ error: 'Assign someone first' }, 400);
    const msg = ticketMessage(t, fleet);
    const results: string[] = [];
    for (const p of people) {
      const texted = p.phone ? await sendText(p.phone, msg) : false;
      const emailed = p.email ? await sendEmail(p.email, `RTH job ticket ${t.jobNumber}: ${t.title}`, msg) : false;
      results.push(`${p.name}: text ${texted ? 'sent' : p.phone ? 'failed (check Twilio settings)' : 'no phone'}, email ${emailed ? 'sent' : p.email ? 'failed (check Resend settings)' : 'no email'}`);
    }
    const now = new Date().toISOString();
    t.sentAt = now;
    if (t.status === 'draft') t.status = 'sent';
    t.history.push({ at: now, by: 'Office', text: `Sent ticket. ${results.join('; ')}` });
    await saveTicket(t);
    return json({ ticket: t, results, url: ticketUrl(t), message: msg });
  }

  if (op === 'publish') {
    const t = await getTicket(normJobNumber(b.jobNumber));
    if (!t) return json({ error: 'No such ticket' }, 404);
    const photoIds = new Set([...t.before, ...t.after].map((p) => p.id));
    if (typeof b.webTitle === 'string') t.webTitle = str(b.webTitle, 90);
    if (typeof b.webCaption === 'string') t.webCaption = str(b.webCaption, 400);
    if (typeof b.town === 'string') t.town = str(b.town, 60);
    if (CATEGORIES.includes(b.category as Category)) t.category = b.category as Category;
    if (typeof b.coverBefore === 'string') t.coverBefore = photoIds.has(b.coverBefore) ? b.coverBefore : '';
    if (typeof b.coverAfter === 'string') t.coverAfter = photoIds.has(b.coverAfter) ? b.coverAfter : '';
    if (Array.isArray(b.hiddenPhotos)) t.hiddenPhotos = ids(b.hiddenPhotos).filter((id) => photoIds.has(id));
    if (typeof b.published === 'boolean') {
      if (b.published && (!t.webTitle || !t.before.length || !t.after.length))
        return json({ error: 'To publish, add a website title and have at least one before and one after photo.' }, 400);
      t.published = b.published;
    }
    await saveTicket(t);
    return json({ ticket: t });
  }

  return json({ error: 'Not found' }, 404);
};

export const config: Config = { path: ['/api/dispatch/:op', '/api/dispatch/img/:id'] };
