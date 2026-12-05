// Starting points for the quote builder, one per kind of job. Every number is
// a starting guess the owner edits per job. Rates follow the RTH bid sheets:
// machine + operator $125/hr, mulching $225/hr, site walk $75/hr, delivery $150/trip.
export type QuoteLine = { section: string; desc: string; qty: number; unit: string; rate: number };
export type Quote = {
  category: string;
  heading: string;
  asked: string;
  terrainTier: number;
  brushTier: number;
  tierNote: string;
  lines: QuoteLine[];
  deliveryTrips: number;
  deliveryRate: number;
  deliveryMiles: number;
  deliveryPerMile: number;
  fuelHours: number;
  fuelGph: number;
  diesel: number;
  taxRate: number;
  taxLabel: string;
  depositPercent: number;
  days: string;
  steps: string;
  adds: string;
  assumptions: string;
  date: string;
};

export const CATEGORY_LABELS: Record<string, string> = {
  driveway: 'Driveway repair / gravel',
  clearing: 'Land clearing',
  mulching: 'Forestry mulching',
  'fence-line': 'Fence line clearing',
  excavation: 'Excavation / drainage',
  hauling: 'Stone delivery',
  other: 'Other',
};

type Tpl = Pick<Quote, 'heading' | 'lines' | 'deliveryTrips' | 'fuelHours' | 'days' | 'steps' | 'adds' | 'assumptions' | 'tierNote'>;

export const TEMPLATES: Record<string, Tpl> = {
  driveway: {
    heading: 'Driveway grading and gravel repair',
    lines: [
      { section: 'Driveway grading', desc: 'Site walk: check drainage, mark soft spots and problem areas', qty: 1, unit: 'hr', rate: 75 },
      { section: 'Driveway grading', desc: 'Grade and smooth the ruts with a rock hound / power rake, about 300 ft x 12 ft (reuses the gravel already on the drive)', qty: 1, unit: 'lot', rate: 650 },
      { section: 'Stone', desc: '#57 limestone, delivered and tailgate spread (free spreading when you buy the stone through us)', qty: 10, unit: 't', rate: 42 },
    ],
    deliveryTrips: 2,
    fuelHours: 8,
    days: 'About 1 working day',
    steps: [
      'Walk and mark. We walk the drive with you, find the soft spots, ruts and where the water runs, and agree on the work area.',
      'Grade and smooth. With a rock hound / power rake on the skid steer we loosen and level the existing gravel, fill the ruts and low spots, and rake out rocks.',
      'Shape for water. We shape a slight crown or cross-slope so water sheds off the drive instead of running down the middle.',
      'Stone. Any stone you buy through us is delivered and spread from the dump truck tailgate.',
      'Clean up. A final pass, and we pick up anything we brought.',
    ].join('\n'),
    adds: [
      'New driveway gravel, if needed: charged extra by the ton, delivered and spread. We tell you before we add it.',
      'Culvert, ditch or drain work: priced on request.',
      'Seed and straw on disturbed edges: priced on request.',
    ].join('\n'),
    assumptions: 'Sizes are from your photos and confirmed at the site walk.',
    tierNote: 'The tiers rate the driveway work area only.',
  },
  clearing: {
    heading: 'Land clearing, approximately 2 acres',
    lines: [
      { section: 'Clearing', desc: 'Site walk and flagging of the work limits', qty: 2, unit: 'hr', rate: 75 },
      { section: 'Clearing', desc: 'Clearing and mulching with drum mulcher on Cat 289D3', qty: 10, unit: 'hr', rate: 225 },
      { section: 'Clearing', desc: 'Edges and clean-up pass', qty: 2, unit: 'hr', rate: 225 },
    ],
    deliveryTrips: 2,
    fuelHours: 12,
    days: 'About 2 working days',
    steps: [
      'Walk and flag. We walk the area with you, flag the work limits, trees to keep and the spot for anything that cannot be mulched.',
      'Clear and mulch. The drum mulcher on the skid steer grinds brush and saplings up to 8 in into mulch that stays on the ground.',
      'Push what will not mulch. Material that cannot be mulched is pushed into the designated area on site.',
      'Edges and clean up. A final pass along the edges so the line is neat.',
    ].join('\n'),
    adds: ['Stump grinding or removal: priced on request.', 'Seed and straw: priced on request.'].join('\n'),
    assumptions: 'Area measured on satellite, with unusable steep ground left out.',
    tierNote: 'The tiers rate the area to be cleared.',
  },
  mulching: {
    heading: 'Brush mulching, approximately 4 acres',
    lines: [
      { section: 'Brush mulching', desc: 'Site walk and flagging of the work limits', qty: 2, unit: 'hr', rate: 75 },
      { section: 'Brush mulching', desc: 'Forestry mulching with drum mulcher on Cat 289D3', qty: 22, unit: 'hr', rate: 225 },
      { section: 'Brush mulching', desc: 'Edges and clean-up pass', qty: 2, unit: 'hr', rate: 225 },
    ],
    deliveryTrips: 2,
    fuelHours: 24,
    days: '5 to 10 working days',
    steps: [
      'Walk and flag. We walk the area with you and flag the limits and anything to keep.',
      'Mulch. The drum mulcher grinds brush and saplings up to 8 in into mulch that stays on the ground.',
      'Push what will not mulch. Material that cannot be mulched is pushed into the designated area on site.',
      'Edges and clean up. A final pass along the edges.',
    ].join('\n'),
    adds: 'Seed and straw: priced on request.',
    assumptions: 'Area measured on satellite, with unusable steep ground left out.',
    tierNote: 'The tiers rate the area to be mulched.',
  },
  'fence-line': {
    heading: 'Fence line clearing, about 1,000 ft',
    lines: [
      { section: 'Fence line', desc: 'Walk the line and flag it', qty: 1, unit: 'hr', rate: 75 },
      { section: 'Fence line', desc: 'Clear and mulch a strip along the fence line with the drum mulcher / brush cutter', qty: 8, unit: 'hr', rate: 225 },
    ],
    deliveryTrips: 2,
    fuelHours: 8,
    days: 'About 1 working day',
    steps: [
      'Walk and flag. We walk the line with you and flag it, plus anything to keep.',
      'Clear the strip. We mulch brush and saplings along the line, keeping clear of the fence.',
      'Clean up. A final pass.',
    ].join('\n'),
    adds: 'Fence repair or new fence: not included.',
    assumptions: 'Length measured on satellite and confirmed at the site walk.',
    tierNote: 'The tiers rate the fence line strip.',
  },
  excavation: {
    heading: 'Excavation and drainage',
    lines: [
      { section: 'Excavation', desc: 'Site walk: mark the work, check fall and outlet', qty: 1, unit: 'hr', rate: 75 },
      { section: 'Excavation', desc: 'Machine and operator (Cat 289D3 skid steer)', qty: 8, unit: 'hr', rate: 125 },
      { section: 'Excavation', desc: 'Laborer', qty: 4, unit: 'hr', rate: 40 },
      { section: 'Materials', desc: 'Pipe, fittings, stone and fabric (estimate)', qty: 1, unit: 'lot', rate: 300 },
    ],
    deliveryTrips: 2,
    fuelHours: 8,
    days: 'About 1 working day',
    steps: [
      'Walk and mark. We mark the work with you and call Ohio811 before digging.',
      'Dig and set. We dig, set the pipe or structure on grade and bed it in stone.',
      'Backfill and clean up. We backfill, compact, and clean up the area.',
    ].join('\n'),
    adds: 'Extra pipe or structures beyond the plan: priced per foot / each.',
    assumptions: 'Sizes are from your photos and confirmed at the site walk.',
    tierNote: 'The tiers rate the work area only.',
  },
  hauling: {
    heading: 'Stone delivery and spreading',
    lines: [
      { section: 'Stone', desc: '#57 limestone', qty: 10, unit: 't', rate: 42 },
      { section: 'Stone', desc: 'Dump truck delivery with free tailgate spreading', qty: 1, unit: 'load', rate: 165 },
    ],
    deliveryTrips: 0,
    fuelHours: 0,
    days: 'Delivery on one day',
    steps: [
      'Deliver. We pick up the stone and bring it in the dump truck.',
      'Spread. We spread it from the tailgate along the drive or where you choose.',
    ].join('\n'),
    adds: 'Grading and shaping with the skid steer after spreading: priced per hour.',
    assumptions: 'Truck access to the drop area is needed.',
    tierNote: 'The tiers rate the drop area.',
  },
  other: {
    heading: '',
    lines: [{ section: 'Work', desc: 'Describe the work', qty: 1, unit: 'lot', rate: 500 }],
    deliveryTrips: 2,
    fuelHours: 4,
    days: '',
    steps: '',
    adds: '',
    assumptions: '',
    tierNote: '',
  },
};

// Mulching production (acres per hour) by brush tier, and time factor by terrain tier.
export const ACRES_PER_HOUR = [0, 0.3, 0.18, 0.1];
export const TERRAIN_FACTOR = [0, 1, 1.25, 1.6];

export const round2 = (n: number) => Math.round(n * 100) / 100;

// Same math as netlify/lib/office.mts quoteTotals().
export function totals(q: Quote) {
  const map = new Map<string, number>();
  for (const l of q.lines) if (l.desc && l.qty) map.set(l.section || 'Work', round2((map.get(l.section || 'Work') ?? 0) + l.qty * l.rate));
  const delivery = round2(q.deliveryTrips * q.deliveryRate + q.deliveryMiles * q.deliveryPerMile);
  const fuel = round2(q.fuelHours * q.fuelGph * q.diesel);
  const subtotal = round2([...map.values()].reduce((a, b) => a + b, 0) + delivery + fuel);
  const tax = round2(subtotal * q.taxRate);
  const total = round2(subtotal + tax);
  return { sections: [...map.entries()], delivery, fuel, subtotal, tax, total, deposit: round2((total * q.depositPercent) / 100) };
}
