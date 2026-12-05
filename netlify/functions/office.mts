// The office at www.rthllc.com/office/: one screen for the whole job flow
// lead -> quote -> proposal -> e-sign -> deposit -> schedule -> done -> paid.
// Every call needs the header  x-admin-key: <PAY_ADMIN_KEY>.
//
//   GET  /api/office?op=all                      jobs (with stage), leads, crew, fleet, settings
//   GET  /api/office?op=preview&job=             proposal PDF from the current quote (not saved)
//   POST /api/office?op=settings      {settings}
//   POST /api/office?op=lead-add      {lead}                 a call or text, typed in by hand
//   POST /api/office?op=lead-archive  {id, reason} / lead-restore {id}
//   POST /api/office?op=start-quote   {leadId?}              new job (customer filled from the lead)
//   POST /api/office?op=save          {jobNumber, customer, quote, title?, description?}
//   POST /api/office?op=make-proposal {jobNumber}            PDF -> ready to e-sign, returns the link
//   POST /api/office?op=mark-sent     {jobNumber}
//   POST /api/office?op=lost          {jobNumber, reason} / reopen {jobNumber}
//   POST /api/office?op=schedule      {jobNumber, scheduled, assignees, truck, equipmentPlanned, crewNotes, siteContact}
//
// Payments, invoices, e-sign uploads and crew tickets keep their own endpoints
// (/api/jobs, /api/sign, /api/dispatch); the office page calls those too.
import type { Config } from '@netlify/functions';
import { getJob, json, listJobs, newJobNumber, sameSecret, saveJob, store, str, type Job } from '../lib/jobs.mts';
import { blankTicket, getCrew, getFleet, getTicket, listTickets, saveTicket, type Category, type Ticket } from '../lib/dispatch.mts';
import { randomToken, saveFile } from '../lib/sign.mts';
import { buildProposalPdf } from '../lib/proposal-pdf.mts';
import {
  DEFAULT_SETTINGS,
  STAGES,
  addEvent,
  cleanCustomer,
  cleanQuote,
  getLead,
  getSettings,
  listLeads,
  newLeadId,
  nextQuoteNumber,
  quoteTotals,
  saveLead,
  saveSettings,
  stageOf,
  type Lead,
  type Settings,
} from '../lib/office.mts';

const SITE = 'https://www.rthllc.com';
const TICKET_CATEGORY: Record<string, Category> = {
  driveway: 'driveway',
  clearing: 'clearing',
  mulching: 'mulching',
  'fence-line': 'fence-line',
  excavation: 'excavation',
};

function ticketSummary(t: Ticket | null) {
  if (!t) return null;
  return {
    status: t.status,
    scheduled: t.scheduled,
    assignees: t.assignees,
    truck: t.truck,
    equipmentPlanned: t.equipmentPlanned,
    crewNotes: t.crewNotes,
    siteContact: t.siteContact,
    before: t.before.length,
    after: t.after.length,
    materials: t.materials.map((m) => ({ item: m.item, qty: m.qty, unit: m.unit, cost: m.cost })),
    completion: t.completion,
    sentAt: t.sentAt,
    acceptedAt: t.acceptedAt,
    startedAt: t.startedAt,
    signedOffAt: t.signedOffAt,
    history: t.history.slice(-30),
  };
}

// Crew scope: the quote's steps, never prices.
const crewScope = (job: Job) =>
  (job.quote?.steps || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');

export default async (req: Request) => {
  const adminKey = process.env.PAY_ADMIN_KEY || '';
  if (adminKey.length < 12) return json({ error: 'Set PAY_ADMIN_KEY (12+ characters) in Netlify first.' }, 503);
  if (!sameSecret(req.headers.get('x-admin-key') || '', adminKey)) return json({ error: 'Wrong admin key' }, 401);

  const url = new URL(req.url);
  const op = url.searchParams.get('op') || '';

  if (req.method === 'GET' && op === 'all') {
    const [jobs, tickets, leads, crew, fleet, settings] = await Promise.all([listJobs(), listTickets(), listLeads(), getCrew(), getFleet(), getSettings()]);
    const byJob = new Map(tickets.map((t) => [t.jobNumber, t]));
    return json({
      stages: STAGES,
      jobs: jobs.map((j) => {
        const t = byJob.get(j.jobNumber) ?? null;
        return { ...j, ...stageOf(j, t), ticket: ticketSummary(t) };
      }),
      leads,
      crew: crew.map((c) => ({ id: c.id, name: c.name, role: c.role })),
      fleet,
      settings,
    });
  }

  if (req.method === 'GET' && op === 'preview') {
    const job = await getJob(url.searchParams.get('job') || '');
    if (!job?.quote) return json({ error: 'Save a quote first.' }, 400);
    const pdf = await buildProposalPdf(job, await getSettings());
    return new Response(new Uint8Array(pdf.bytes).buffer as ArrayBuffer, {
      headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${pdf.name}"`, 'cache-control': 'no-store' },
    });
  }

  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  if (op === 'settings') {
    const r = (b.settings ?? {}) as Record<string, unknown>;
    const num = (k: keyof Settings, min: number, max: number) => {
      const v = Number(r[k]);
      return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : (DEFAULT_SETTINGS[k] as number);
    };
    const s: Settings = {
      preparedBy: str(r.preparedBy, 120),
      signerName: str(r.signerName, 120),
      signerTitle: str(r.signerTitle, 60) || DEFAULT_SETTINGS.signerTitle,
      venmo: str(r.venmo, 60),
      mailAddress: str(r.mailAddress, 200),
      taxRate: num('taxRate', 0, 0.2),
      taxLabel: str(r.taxLabel, 80) || DEFAULT_SETTINGS.taxLabel,
      depositPercent: num('depositPercent', 0, 100),
      deliveryRate: num('deliveryRate', 0, 5000),
      deliveryPerMile: num('deliveryPerMile', 0, 100),
      fuelGph: num('fuelGph', 0, 50),
      diesel: num('diesel', 0, 20),
      cardFeeNote: str(r.cardFeeNote, 200) || DEFAULT_SETTINGS.cardFeeNote,
    };
    await saveSettings(s);
    return json({ settings: s });
  }

  if (op === 'lead-add') {
    const r = (b.lead ?? {}) as Record<string, unknown>;
    const lead: Lead = {
      id: newLeadId(),
      received: new Date().toISOString(),
      source: str(r.source, 40) || 'Phone',
      name: str(r.name, 120),
      phone: str(r.phone, 40),
      email: str(r.email, 200).toLowerCase(),
      address: str(r.address, 200),
      town: str(r.town, 60),
      services: (Array.isArray(r.services) ? r.services : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 10),
      details: str(r.details, 4000),
      mapsUrl: '',
      filesPage: '',
      terrainTier: '',
      brushTier: '',
      status: 'new',
    };
    if (!lead.name && !lead.phone) return json({ error: 'Enter at least a name or phone.' }, 400);
    await saveLead(lead);
    return json({ lead });
  }

  if (op === 'lead-archive' || op === 'lead-restore') {
    const lead = await getLead(str(b.id, 60));
    if (!lead) return json({ error: 'Lead not found' }, 404);
    lead.status = op === 'lead-archive' ? 'archived' : lead.jobNumber ? 'quoting' : 'new';
    lead.archivedReason = op === 'lead-archive' ? str(b.reason, 200) : undefined;
    await saveLead(lead);
    return json({ lead });
  }

  if (op === 'start-quote') {
    const lead = b.leadId ? await getLead(str(b.leadId, 60)) : null;
    if (lead?.jobNumber) {
      const existing = await getJob(lead.jobNumber);
      if (existing) return json({ job: existing });
    }
    const [jobs, settings] = await Promise.all([listJobs(), getSettings()]);
    const jobNumber = await newJobNumber();
    const now = new Date().toISOString();
    const svc = lead?.services?.join(', ') || '';
    const job: Job = {
      jobNumber,
      quoteNumber: await nextQuoteNumber(jobs),
      title: svc ? svc.slice(0, 120) : 'New job',
      description: '',
      total: 0,
      depositPercent: settings.depositPercent,
      paid: 0,
      status: 'open',
      customerName: lead?.name || '',
      created: now,
      updated: now,
      payments: [],
      customer: {
        name: lead?.name || '',
        phone: lead?.phone || '',
        email: lead?.email || '',
        address: lead?.address || '',
        town: lead?.town || '',
        directions: '',
      },
      leadId: lead?.id,
    };
    addEvent(job, lead ? `Started a quote from the ${lead.source.toLowerCase()} lead of ${lead.received.slice(0, 10)}` : 'Started a quote');
    await saveJob(job);
    if (lead) {
      lead.status = 'quoting';
      lead.jobNumber = jobNumber;
      await saveLead(lead);
    }
    return json({ job });
  }

  const job = await getJob(str(b.jobNumber, 40));
  if (!job) return json({ error: 'Job not found' }, 404);

  if (op === 'save') {
    const settings = await getSettings();
    if (b.customer) {
      job.customer = cleanCustomer(b.customer);
      job.customerName = job.customer.name;
    }
    if (b.quote) {
      const q = cleanQuote(b.quote, settings);
      const totals = quoteTotals(q);
      if (job.signature && Math.abs(totals.total - job.total) > 0.004) {
        return json({ error: 'This proposal is already signed. Clear the signature on the job first if the price really changed.' }, 409);
      }
      const changed = JSON.stringify(q) !== JSON.stringify(job.quote ?? null);
      job.quote = q;
      job.total = totals.total;
      job.depositPercent = q.depositPercent;
      if (changed && job.proposal && !job.signature) addEvent(job, 'Quote changed after the proposal PDF was made (remake the proposal)');
      if (changed && job.proposal) job.quoteEdited = new Date().toISOString();
    }
    const title = str(b.title, 120) || job.quote?.heading || job.title;
    job.title = title;
    if (typeof b.description === 'string') job.description = str(b.description, 1000);
    if (!job.description && job.quote) job.description = `${job.quote.heading || title} per proposal ${job.quoteNumber}.`;
    if (typeof b.notes === 'string') job.notes = str(b.notes, 2000);
    await saveJob(job);
    return json({ job });
  }

  if (op === 'make-proposal') {
    if (!job.quote) return json({ error: 'Build and save the quote first.' }, 400);
    if (!(job.total > 0)) return json({ error: 'The quote total is $0. Add line items first.' }, 400);
    if (job.signature) return json({ error: 'This job is already signed. Clear the signature first to send a new version.' }, 409);
    if (!job.customer?.name) return json({ error: "Add the customer's name first." }, 400);
    const pdf = await buildProposalPdf(job, await getSettings());
    const m = await saveFile(`proposals/${job.jobNumber}`, pdf.bytes, pdf.name, pdf.pages);
    const token = job.proposal?.token || randomToken();
    const remade = !!job.proposal;
    job.proposal = { name: pdf.name, size: m.size, sha256: m.sha256, pages: pdf.pages, uploaded: m.saved, token };
    delete job.quoteEdited;
    addEvent(job, `${remade ? 'Remade' : 'Made'} the proposal PDF (${pdf.pages} pages, total $${job.total.toFixed(2)})`);
    await saveJob(job);
    await store().set(`signtoken/${token}`, job.jobNumber);
    return json({ job, link: `${SITE}/sign/?t=${token}` });
  }

  if (op === 'mark-sent') {
    job.proposalSentAt = new Date().toISOString();
    addEvent(job, 'Marked the proposal as sent to the customer');
    await saveJob(job);
    return json({ job });
  }

  if (op === 'lost') {
    job.lost = { at: new Date().toISOString(), reason: str(b.reason, 200) };
    addEvent(job, `Marked lost${job.lost.reason ? `: ${job.lost.reason}` : ''}`);
    await saveJob(job);
    return json({ job });
  }
  if (op === 'reopen') {
    delete job.lost;
    addEvent(job, 'Reopened');
    await saveJob(job);
    return json({ job });
  }

  if (op === 'schedule') {
    const [crew, fleet] = await Promise.all([getCrew(), getFleet()]);
    const t = (await getTicket(job.jobNumber)) ?? blankTicket(job.jobNumber);
    const ids = (v: unknown, ok: (id: string) => boolean) =>
      (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && ok(x)).slice(0, 30);
    t.title = job.title;
    t.scheduled = str(b.scheduled, 80);
    t.address = job.customer?.address || t.address;
    t.town = job.customer?.town || t.town;
    if (!t.scope) t.scope = crewScope(job);
    if (typeof b.crewNotes === 'string') t.crewNotes = str(b.crewNotes, 4000);
    if (typeof b.siteContact === 'string') t.siteContact = str(b.siteContact, 120);
    if (job.customer?.directions && !t.crewNotes.includes(job.customer.directions)) {
      t.crewNotes = [job.customer.directions, t.crewNotes].filter(Boolean).join('\n');
    }
    t.assignees = ids(b.assignees, (id) => crew.some((c) => c.id === id));
    if (typeof b.truck === 'string') t.truck = fleet.some((f) => f.id === b.truck) ? b.truck : '';
    if (Array.isArray(b.equipmentPlanned)) t.equipmentPlanned = ids(b.equipmentPlanned, (id) => fleet.some((f) => f.id === id));
    t.quoteNumber = job.quoteNumber;
    t.category = TICKET_CATEGORY[job.quote?.category || ''] ?? 'other';
    t.history.push({ at: new Date().toISOString(), by: 'Office', text: `Scheduled for ${t.scheduled || 'a date to be set'}` });
    await saveTicket(t);
    addEvent(job, `Scheduled for ${t.scheduled || 'a date to be set'}`);
    await saveJob(job);
    return json({ job, ticket: ticketSummary(t) });
  }

  return json({ error: 'Not found' }, 404);
};

export const config: Config = { path: '/api/office' };
