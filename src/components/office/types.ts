import type { Quote } from './templates';

export type Payment = { sessionId: string; amount: number; fee: number; paidAt: string; name: string; email: string; method: string };
export type Customer = { name: string; phone: string; email: string; address: string; town: string; directions: string };
export type TicketSummary = {
  status: 'draft' | 'sent' | 'accepted' | 'started' | 'signed-off';
  scheduled: string;
  assignees: string[];
  truck: string;
  equipmentPlanned: string[];
  crewNotes: string;
  siteContact: string;
  before: number;
  after: number;
  materials: { item: string; qty: string; unit: string; cost: string }[];
  completion?: { summary: string; hours: string; issues: string; cleanedUp: boolean; at: string; by: string };
  sentAt?: string;
  acceptedAt?: string;
  startedAt?: string;
  signedOffAt?: string;
  history: { at: string; by: string; text: string }[];
};
export type Job = {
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
  updated: string;
  payments: Payment[];
  proposal?: { name: string; pages: number; uploaded: string; token: string };
  signature?: { id: string; name: string; email: string; signedAt: string };
  customer?: Customer;
  quote?: Quote;
  leadId?: string;
  quoteEdited?: string;
  proposalSentAt?: string;
  lost?: { at: string; reason: string };
  events?: { at: string; text: string }[];
  stage: string;
  next: string;
  ticket: TicketSummary | null;
};
export type Lead = {
  id: string;
  received: string;
  source: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  town: string;
  services: string[];
  details: string;
  mapsUrl: string;
  filesPage: string;
  terrainTier: string;
  brushTier: string;
  status: 'new' | 'quoting' | 'archived';
  jobNumber?: string;
  archivedReason?: string;
};
export type Settings = {
  preparedBy: string;
  signerName: string;
  signerTitle: string;
  venmo: string;
  mailAddress: string;
  taxRate: number;
  taxLabel: string;
  depositPercent: number;
  deliveryRate: number;
  deliveryPerMile: number;
  fuelGph: number;
  diesel: number;
  cardFeeNote: string;
};
export type Crew = { id: string; name: string; role: string };
export type Fleet = { id: string; name: string; kind: string };
export type OfficeData = { stages: { id: string; label: string }[]; jobs: Job[]; leads: Lead[]; crew: Crew[]; fleet: Fleet[]; settings: Settings };

export type Api = <T = Record<string, unknown>>(path: string, body?: unknown, method?: string) => Promise<T>;

export const usd = (n: number) => `$${(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const usd0 = (n: number) => `$${Math.round(n || 0).toLocaleString('en-US')}`;
export const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
export const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`;
};
export const inputCls = 'mt-1 w-full rounded border border-charcoal/25 bg-white px-2 py-1.5 text-sm';
