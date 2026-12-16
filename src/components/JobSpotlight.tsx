// Featured job: one finished driveway repair told start to finish, photo by
// photo. Static files in /public/jobs/<slug>/ so it shows even before the
// jobs tracker has a published before-and-after set. Town/county and month
// only: no customer names or addresses.
import { useState } from 'react';
import { X } from 'lucide-react';
import { BUSINESS } from '@/lib/constants';

const BASE = '/jobs/vinton-driveway-drain/';

type Step = { file: string; tag: string; caption: string };

const STEPS: Step[] = [
  { file: '01-before-ruts', tag: 'Before', caption: 'Severe rutting worn into the gravel.' },
  { file: '02-before-runoff', tag: 'Before', caption: 'Runoff cutting a channel along the drive.' },
  { file: '03-culvert-laid-out', tag: 'Culvert', caption: 'Culvert pipe laid out along the drive.' },
  { file: '04-trench', tag: 'Culvert', caption: 'Trench dug along the edge of the drive.' },
  { file: '05-culvert-in-trench', tag: 'Culvert', caption: '4-inch culvert pipe set in the trench.' },
  { file: '06-culvert-to-pond', tag: 'Culvert', caption: '160 ft of pipe run down to the pond.' },
  { file: '07-square-catch-basin', tag: 'Catch basin', caption: 'Square green catch basin installed.' },
  { file: '08-round-catch-basin', tag: 'Catch basin', caption: 'Round green catch basin installed.' },
  { file: '09-backfill-grade', tag: 'Grading', caption: 'Trench backfilled and the drive graded.' },
  { file: '10-potholes-backdrag', tag: 'Potholes', caption: 'Potholes filled with gravel and back-dragged with the bucket.' },
  { file: '11-harley-rake', tag: 'Harley rake', caption: 'Harley rake grades and dresses the surface.' },
  { file: '12-after-pond', tag: 'After', caption: 'Smooth, graded drive all the way down to the pond.' },
];

const HERO = {
  before: { file: '00-before-main', caption: 'Ruts and washouts on the drive down to the pond.' },
  after: { file: '00-after-main', caption: 'Graded and finished with the Harley rake.' },
};

const REELS = [
  { file: 'reel-1', title: 'The whole job in 36 seconds', caption: 'Ruts to culvert, catch basins, potholes and Harley rake finish.' },
  { file: 'reel-2', title: 'Harley rake finish', caption: 'Back-drag, then the Harley rake grades and dresses the gravel.' },
];

const TAG_STYLE: Record<string, string> = {
  Before: 'bg-charcoal/85 text-white',
  After: 'bg-orange text-white',
};

const src = (file: string) => `${BASE}${file}.jpg`;

export default function JobSpotlight({ bg = 'bg-white' }: { bg?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const { before, after } = HERO;

  return (
    <section id="job-spotlight" className={`section-pad ${bg}`}>
      <div className="container-tight">
        <div className="text-center">
          <span className="eyebrow">Job spotlight · Vinton County, OH · December 2026</span>
          <h2 className="text-3xl sm:text-4xl">Rutted, washed-out driveway: culvert, catch basins and regrade in one day</h2>
          <p className="mx-auto mt-3 max-w-2xl text-charcoal/75">
            Severe ruts and water damage on a gravel drive down to a pond. We ran 160 ft of 4-inch culvert pipe to the pond with a square
            and a round green catch basin, backfilled and graded, filled the potholes with gravel and back-dragged them with the bucket,
            and finished it with a Harley rake.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-6">
          {[before, after].map((s, i) => (
            <figure key={s.file} className="overflow-hidden rounded-2xl border-2 border-forest/10 bg-white shadow-sm">
              <div className="relative">
                <img src={src(s.file)} alt={`${i === 0 ? 'Before' : 'After'}: ${s.caption}`} className="aspect-[3/4] w-full object-cover" />
                <span
                  className={`absolute left-2 top-2 rounded px-2 py-1 text-xs font-bold uppercase tracking-wide sm:text-sm ${i === 0 ? TAG_STYLE.Before : TAG_STYLE.After}`}
                >
                  {i === 0 ? 'Before' : 'After'}
                </span>
              </div>
              <figcaption className="p-3 text-xs text-charcoal/80 sm:text-sm">{s.caption}</figcaption>
            </figure>
          ))}
        </div>

        <h3 className="mt-12 text-center text-2xl text-forest">Watch the job</h3>
        <div className="mx-auto mt-6 grid max-w-3xl grid-cols-2 gap-3 sm:gap-6">
          {REELS.map((r) => (
            <figure key={r.file} className="overflow-hidden rounded-2xl border-2 border-forest/10 bg-charcoal shadow-sm">
              <video
                src={`${BASE}${r.file}.mp4`}
                poster={`${BASE}${r.file}-poster.jpg`}
                controls
                playsInline
                preload="none"
                className="aspect-[9/16] w-full bg-charcoal object-cover"
                aria-label={r.title}
              />
              <figcaption className="bg-white p-3 text-xs text-charcoal/80 sm:text-sm">
                <b className="text-forest">{r.title}</b> · {r.caption}
              </figcaption>
            </figure>
          ))}
        </div>

        <h3 className="mt-12 text-center text-2xl text-forest">Start to finish, step by step</h3>
        <ol className="mt-6 flex snap-x gap-4 overflow-x-auto pb-4 sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.file} className="w-60 shrink-0 snap-start sm:w-auto">
              <button
                type="button"
                onClick={() => setOpen(i)}
                className="group block w-full overflow-hidden rounded-xl border-2 border-forest/10 bg-white text-left shadow-sm hover:shadow-md"
              >
                <div className="relative">
                  <img src={src(s.file)} alt={s.caption} loading="lazy" className="aspect-[3/4] w-full object-cover transition-transform group-hover:scale-105" />
                  <span
                    className={`absolute left-2 top-2 rounded px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${TAG_STYLE[s.tag] ?? 'bg-forest/90 text-white'}`}
                  >
                    {i + 1}. {s.tag}
                  </span>
                </div>
                <p className="px-3 py-2 text-sm text-charcoal/85">{s.caption}</p>
              </button>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a href="#quote" className="btn-primary">
            Get a driveway estimate
          </a>
          <a href={`sms:${BUSINESS.phoneRaw}`} className="btn-dark">
            Text photos of your job: {BUSINESS.phone}
          </a>
        </div>
      </div>

      {open !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-charcoal/90 p-4" onClick={() => setOpen(null)}>
          <button type="button" aria-label="Close" className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20">
            <X className="h-6 w-6" />
          </button>
          <figure className="max-h-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <img src={src(STEPS[open].file)} alt={STEPS[open].caption} className="max-h-[80vh] w-auto rounded-xl object-contain" />
            <figcaption className="mt-3 text-center text-sm font-semibold text-white/90">
              {open + 1}. {STEPS[open].caption}
            </figcaption>
            <div className="mt-3 flex justify-center gap-3">
              <button type="button" className="rounded-full bg-white/10 px-4 py-1.5 text-sm text-white" onClick={() => setOpen((open - 1 + STEPS.length) % STEPS.length)}>
                ‹ Prev
              </button>
              <button type="button" className="rounded-full bg-white/10 px-4 py-1.5 text-sm text-white" onClick={() => setOpen((open + 1) % STEPS.length)}>
                Next ›
              </button>
            </div>
          </figure>
        </div>
      )}
    </section>
  );
}
