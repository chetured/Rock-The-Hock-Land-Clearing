// Business information — single source of truth across the site.
export const BUSINESS = {
  name: 'Rock The Hock Land Clearing',
  legalName: 'RTH Group LLC',
  sisterCompany: 'Red Brick Ranch',
  phone: '(614) 379-2170',
  phoneRaw: '6143792170',
  email: 'info@rthllc.com',
  facebook: 'https://www.facebook.com/rockthehocklandclearing',
  instagram: 'https://www.instagram.com/rockthehocklandclearing/',
  instagramHandle: '@rockthehocklandclearing',
  city: 'Logan',
  region: 'OH',
  county: 'Hocking County',
  serviceArea: [
    'Logan',
    'Nelsonville',
    'Laurelville',
    'Rockbridge',
    'Sugar Grove',
    'Lancaster',
    'Athens',
    'McArthur',
    'New Lexington',
    'Circleville',
    'Southeast Columbus area',
  ],
} as const;

// PASTE YOUR FORMSPREE ENDPOINT ID HERE. Get it from https://formspree.io.
// It looks like "https://formspree.io/f/abcdwxyz" — paste the full URL.
export const FORM_ENDPOINT = 'https://formspree.io/f/xvkkkrnj';

// Base URL for owner's real job photos stored in Supabase storage.
// Every image URL is built as PHOTO_BASE + name + '.jpg'.
export const PHOTO_BASE =
  'https://afwiyqhgtptuzsxwoysn.supabase.co/storage/v1/object/public/quote-photos/site/';

// Google Analytics measurement ID. Replace with your real ID (e.g. G-XXXXXXX).
export const GA_MEASUREMENT_ID = 'G-R3CFMSQF04';

export const SERVICES = [
  {
    id: 'driveway-repair',
    label: 'Gravel driveway repair and refresh',
    blurb: 'Potholes, ruts and washouts fixed for good: re-grade, fix the drainage, then fresh stone packed down.',
  },
  {
    id: 'driveway-cut-ins-gravel',
    label: 'New gravel driveways and cut-ins',
    blurb: 'Cut in a new drive, build the base and lay the stone, plus turnarounds and parking pads.',
  },
  {
    id: 'gravel-dirt-delivery',
    label: 'Gravel, topsoil and fill dirt delivery',
    blurb:
      'Our own dump truck brings gravel, stone, topsoil, fill dirt and mulch. Buy your stone through us and we spread it free.',
  },
  {
    id: 'grading-seed-bed-power-rake',
    label: 'Grading and seed bed prep with a power rake',
    blurb: 'Level and finish ground, re-dress gravel and prep a clean seed bed for grass.',
  },
  {
    id: 'forestry-mulching',
    label: 'Forestry mulching',
    blurb:
      'Grind brush, saplings and small trees into mulch in place. No burn piles, no hauling, soil stays protected.',
  },
  {
    id: 'lot-homesite-clearing',
    label: 'Land and lot clearing',
    blurb: 'Open up a building site, cabin pad, camper spot or pasture.',
  },
  {
    id: 'fence-property-line-clearing',
    label: 'Fence line and property line clearing',
    blurb: 'Clear fence and property lines clean and fast, ready for new fence.',
  },
  {
    id: 'overgrowth-brush-cutting',
    label: 'Overgrowth and brush cutting',
    blurb: 'Reclaim fields, pastures and overgrown acreage.',
  },
  {
    id: 'trails-hunting-lanes-food-plots',
    label: 'Trails, hunting lanes and food plot prep',
    blurb: 'Cut trails, shooting lanes and prep food plots.',
  },
  {
    id: 'post-holes-fence-driving',
    label: 'Post holes and fence post driving',
    blurb: 'Auger post holes and drive fence posts.',
  },
  {
    id: 'septic-tank-installation',
    label: 'Septic tank installation',
    blurb:
      'New and replacement septic tank installs, including excavation and backfill. We walk the site and quote it with you.',
  },
  {
    id: 'debris-haul-off',
    label: 'Debris, brush and dirt haul-off',
    blurb: 'We load it with the track loader and haul it away: brush, stumps, spoil dirt, rock and old concrete.',
  },
  {
    id: 'equipment-hauling',
    label: 'Equipment and material hauling',
    blurb:
      'Long tilt trailer and a flatbed truck for moving skid steers, tractors, mowers, campers and materials.',
  },
] as const;

// Driveway jobs get their own estimate questions (length, problems, photo)
// instead of the acreage and Tier 1/2/3 terrain and brush steps.
export const DRIVEWAY_SERVICE_IDS = ['driveway-repair', 'driveway-cut-ins-gravel', 'grading-seed-bed-power-rake'] as const;

// Service ids that are trucking jobs. When a visitor picks only these, the
// quote form asks what and how much to haul instead of acreage and vegetation.
export const HAULING_SERVICE_IDS = ['gravel-dirt-delivery', 'debris-haul-off', 'equipment-hauling'] as const;

// Public "starting at" trucking prices. Starting guesses, confirm before relying on them.
// Keep in step with /mnt/project-files/quotes/trucking-rates.xlsx (internal bid rate sheet).
export const HAULING_RATES = [
  {
    id: 'delivery',
    title: 'Gravel and dirt delivery',
    price: 'From $275 a load',
    detail: 'Trucking within 15 miles of Logan, plus the material. Farther out is priced by distance.',
  },
  {
    id: 'hourly',
    title: 'Dump truck by the hour',
    price: '$200 an hour',
    detail: 'Truck and driver, 2-hour minimum, counted from when we leave the yard.',
  },
  {
    id: 'haul-off',
    title: 'Debris haul-off',
    price: 'From $450 a load',
    detail: 'Loaded with our track loader and hauled away. Dump and landfill fees at cost.',
  },
  {
    id: 'equipment',
    title: 'Equipment hauling',
    price: 'From $250 each way',
    detail: 'Tilt trailer moves within 25 miles of Logan. $4 a loaded mile beyond that.',
  },
] as const;

export const HAULING_MATERIALS = [
  'Gravel or stone',
  'Topsoil or fill dirt',
  'Mulch',
  'Brush, stumps or debris to haul away',
  'Dirt, rock or concrete to haul away',
  'A machine, vehicle or trailer to move',
  'Something else',
];
export const HAULING_AMOUNTS = ['1 load', '2 to 3 loads', '4 or more loads', 'Not sure'];

// Equipment RTH owns and brings to every job (shown in the "Our equipment" section).
// Images are built by scripts/brand-photos.mjs, which puts our decals on them.
export type EquipmentItem = { label: string; blurb: string; image?: string; contain?: boolean };

export const EQUIPMENT_MAIN = {
  label: 'Cat 289D3 compact track loader',
  image: '/photos/equipment/cat-289d3-compact-track-loader.jpg',
  blurb:
    'The machine that does the work. It runs the dozer blade and power rake that re-shape driveways, and its high-flow hydraulics run the drum mulcher at full power. Wide rubber tracks spread its weight, so it works soft, wet and sloped Hocking County ground without rutting your yard.',
  specs: ['Grades and re-crowns driveways', 'High-flow hydraulics for the mulcher', 'Rubber tracks, low ground pressure', 'Quick-attach for every tool below'],
};

export const EQUIPMENT: readonly EquipmentItem[] = [
  {
    label: '6-way dozer blade',
    image: '/equipment/6-way-dozer-blade.jpg',
    contain: true,
    blurb: 'Angles, tilts and pushes. Cuts the crown back into a driveway, spreads stone evenly and shapes ditches and pads.',
  },
  {
    label: 'Rock Hound rock rake',
    image: '/equipment/rock-hound.jpg',
    contain: true,
    blurb: 'Rakes and sifts rocks, roots and debris out of the soil, and pulls loose stone back onto worn driveway edges.',
  },
  {
    label: 'Raytree 78-inch power rake',
    image: '/photos/equipment/power-rake.jpg',
    blurb: 'Levels and finishes ground after clearing, preps seed beds and food plots, and dresses gravel driveways.',
  },
  {
    label: 'Grapple bucket',
    image: '/equipment/grapple-bucket.jpg',
    contain: true,
    blurb: 'Grabs brush, logs, stumps and storm debris and loads them into the dump truck for haul-off.',
  },
  {
    label: 'Raytree 72-inch drum mulcher',
    image: '/photos/equipment/drum-mulcher.jpg',
    contain: true,
    blurb: 'Grinds brush, saplings and trees up to about 6 to 8 inches into mulch right where they stand. No burn piles, no haul-off.',
  },
  {
    label: 'Top Cat 72-inch brush cutter',
    image: '/photos/equipment/brush-cutter.jpg',
    blurb: 'Knocks down thick weeds, briars and overgrown fields fast, and cleans up fence lines and field edges.',
  },
  {
    label: 'Raytree auger',
    image: '/photos/equipment/auger.jpg',
    blurb: 'Digs clean post holes for fences, decks, pole barns and signs, even in rocky ground.',
  },
  {
    label: 'Hydraulic post driver',
    image: '/equipment/post-driver.jpg',
    contain: true,
    blurb: 'Drives T-posts and pointed wood line posts straight and tight, so fence lines go up fast.',
  },
  {
    label: 'Pallet forks and Cat bucket',
    image: '/photos/equipment/pallet-forks.jpg',
    contain: true,
    blurb: 'Moves stone, logs, septic tanks and materials, and handles the dirt work on driveways and pads.',
  },
];

export const EQUIPMENT_HAULING: readonly EquipmentItem[] = [
  {
    label: 'International 4700 dump truck',
    image: '/photos/equipment/international-4700-dump-truck.jpg',
    blurb: 'Brings in gravel, topsoil and fill, and hauls brush, dirt and debris off your property.',
  },
  {
    label: 'Ford F-350 flatbed and long tilt trailer',
    image: '/photos/equipment/ford-f350-flatbed.jpg',
    blurb: 'Moves our track loader and attachments to your job, so there is no waiting on someone else\'s truck.',
  },
];

export const FAQ_ITEMS = [
  {
    q: 'Who repairs gravel driveways near me in Logan and the Hocking Hills?',
    a: 'Rock The Hock, based in Logan, Ohio. We fix potholes, ruts and washouts, re-grade and re-crown the drive so water runs off, clear ditches and culverts, and bring fresh stone in our own dump truck, spread free when you buy it through us. Call or text (614) 379-2170 or send photos through the estimate form.',
  },
  {
    q: 'How much does it cost to repair or refresh a gravel driveway?',
    a: 'It depends on the length, how much re-grading and drainage work it needs, and how many loads of stone. A short refresh with one or two loads is often a half-day job. Send the rough length and a few photos of the worst spots and we will send a written, itemized quote.',
  },
  {
    q: 'Why do my driveway potholes keep coming back?',
    a: 'Water. When it sits on the drive or runs down the middle, it washes out the fine stone and the holes return after every freeze and thaw. We fix the shape and the drainage first, then add stone, so the repair lasts.',
  },
  {
    q: 'Is there a land clearing company near me in the Hocking Hills?',
    a: 'Yes. Rock The Hock Land Clearing is based in Logan, Ohio, the county seat of Hocking County. We do forestry mulching, land clearing, brush clearing, gravel driveways and septic tank installs across Hocking, Fairfield, Athens, Vinton, Perry and Pickaway counties. Call or text (614) 379-2170.',
  },
  {
    q: 'How much does land clearing cost?',
    a: 'Most land clearing runs about $1,200 to $5,000 an acre. Where your job lands depends on how steep the ground is, how thick the brush is, tree size and how far we haul the machine. Your written quote lists fuel and equipment delivery as their own lines. Send photos and the rough acreage and we\u2019ll get back to you fast.',
  },
  {
    q: 'What is forestry mulching?',
    a: 'One machine cuts and grinds brush and small trees into mulch right where they stand. No burn piles and no hauling, and the mulch protects the soil from erosion.',
  },
  {
    q: 'Do I need to be home for the estimate?',
    a: 'No. Just tell us where the property lines are or mark them, and we\u2019ll send the quote by text or email.',
  },
  {
    q: 'How big a tree can you handle?',
    a: 'Our mulcher handles brush and small to medium trees. Bigger trees we will look at during the site walk.',
  },
  {
    q: 'How soon can you start?',
    a: 'Usually within a few weeks, depending on weather and the schedule. Ask when you request a quote.',
  },
  {
    q: 'What happens to the stumps?',
    a: 'Mulching takes stumps down to about ground level. Let us know if you need them fully removed for building.',
  },
  {
    q: 'What equipment do you bring to a driveway or land clearing job?',
    a: 'We own everything we run: a high-flow Cat 289D3 compact track loader, a 6-way dozer blade, a Rock Hound rock rake, a grapple bucket, a Raytree 72-inch drum mulcher, a Top Cat 72-inch brush cutter, a power rake, an auger, a post driver and pallet forks. We haul it on our Ford F-350 and tilt trailer, and our International 4700 dump truck brings gravel in and hauls debris out.',
  },
  {
    q: 'Do you deliver gravel and haul stuff away?',
    a: 'Yes. We run our own dump truck and tilt trailer, so we can bring in gravel, topsoil and fill, haul off brush and debris, and move equipment. Tell us what and how much in the quote form.',
  },
] as const;
