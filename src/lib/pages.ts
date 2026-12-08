// Landing pages: every service, rental and town gets its own prerendered URL
// (scripts/prerender.mjs) with a "Service in Area | Rock The Hock" title.
import type { LandingPage } from '@/content/types';
import { CLEARING_SERVICES } from '@/content/services-clearing';
import { SITE_SERVICES } from '@/content/services-site';
import { RENTAL_PAGES as RENTAL_LIST } from '@/content/rentals';
import { TOWN_PAGES } from '@/content/towns';
import { PHOTOS } from '@/lib/photos';

export type { LandingPage, Faq, PageSection, PagePhoto } from '@/content/types';

type PhotoKey = keyof typeof PHOTOS;
const PAGE_PHOTOS: Record<string, PhotoKey[]> = {
  'land-clearing': ['logDecking', 'laneThroughTrees'],
  'forestry-mulching': ['mulcherPackage', 'hillsidePasture'],
  'brush-clearing': ['overgrownField', 'hillsidePasture'],
  'lot-clearing': ['logDecking', 'laneToBridge'],
  'fence-line-clearing': ['forksStone', 'overgrownField'],
  'food-plot-trail-clearing': ['laneThroughTrees', 'overgrownField'],
  'gravel-driveways': ['drivewayGrading', 'hillsideDrive'],
  'driveway-repair': ['hillsideDrive', 'drivewayGrading'],
  'septic-tank-installation': ['forksStone', 'drivewayGrading'],
  'gravel-delivery-hauling': ['hillsideDrive', 'forksStone'],
  'post-hole-digging': ['forksStone', 'cat289d3'],
  'skid-steer-rental': ['cat289d3', 'forksStone'],
  'forestry-mulcher-rental': ['mulcherPackage', 'laneRaking'],
  'skid-steer-attachment-rental': ['drivewayGrading', 'forksStone'],
  'logan-oh': ['laneRaking', 'logDecking'],
  'hocking-hills': ['laneThroughTrees', 'hillsideDrive'],
  'rockbridge-oh': ['laneToBridge', 'overgrownField'],
  'laurelville-oh': ['hillsidePasture', 'forksStone'],
  'sugar-grove-oh': ['overgrownField', 'laneThroughTrees'],
  'nelsonville-oh': ['hillsidePasture', 'logDecking'],
  'lancaster-oh': ['drivewayGrading', 'overgrownField'],
  'athens-oh': ['hillsideDrive', 'hillsidePasture'],
  'mcarthur-oh': ['laneThroughTrees', 'laneToBridge'],
};
const withPhotos = (pages: LandingPage[]) =>
  pages.map((p) => ({ ...p, photos: p.photos ?? (PAGE_PHOTOS[p.slug] ?? []).map((k) => PHOTOS[k]) }));

// Driveway work is what we want to be known for, so those pages lead every list.
const DRIVEWAY_FIRST = ['driveway-repair', 'gravel-driveways', 'gravel-delivery-hauling'];
const byDrivewayFirst = (a: LandingPage, b: LandingPage) => {
  const rank = (p: LandingPage) => (DRIVEWAY_FIRST.includes(p.slug) ? DRIVEWAY_FIRST.indexOf(p.slug) : 99);
  return rank(a) - rank(b);
};
export const SERVICE_PAGES: LandingPage[] = withPhotos([...SITE_SERVICES, ...CLEARING_SERVICES].sort(byDrivewayFirst));
export const RENTAL_PAGES: LandingPage[] = withPhotos(RENTAL_LIST);
// Every town page answers "land clearing near me" for that town (Shay, 2026-12-08).
const town = (p: LandingPage) => p.area.replace(/, OH$/, '');
const withNearMe = (p: LandingPage): LandingPage => ({
  ...p,
  faqs: [
    ...p.faqs,
    {
      q: `Is there land clearing near me in ${town(p)}?`,
      a: `Yes. Rock The Hock does land clearing, forestry mulching, brush clearing and gravel driveway repair in and around ${town(p)}, from our base in Logan. We bring our own track loader, mulcher and dump truck. Call or text (614) 379-2170 or send photos through the estimate form for a free, written quote.`,
    },
  ],
});
export const LOCATION_PAGES: LandingPage[] = withPhotos(TOWN_PAGES).map(withNearMe);
// Rental pages are hidden for now (Shay, 2026-11-25): kept in content but not built or linked.
export const ALL_PAGES: LandingPage[] = [...SERVICE_PAGES, ...LOCATION_PAGES];

export const pageH1 = (p: LandingPage) => `${p.service} in ${p.area}`;
export const pageTitle = (p: LandingPage) => `${pageH1(p)} | Rock The Hock`;

export function findPage(path: string): LandingPage | undefined {
  const slug = path.replace(/^\/+|\/+$/g, '');
  return ALL_PAGES.find((p) => p.slug === slug);
}

export const pageUrl = (p: LandingPage) => `/${p.slug}/`;
