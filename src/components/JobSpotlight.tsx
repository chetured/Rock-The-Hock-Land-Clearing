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
  { file: '01-before-washout', tag: 'Before', caption: 'Rain was washing the gravel off the drive and down into the pond.' },
  { file: '02-before-runoff', tag: 'Before', caption: 'Runoff cutting a ditch along the edge of the drive.' },
  { file: '04-trench', tag: 'Drainage', caption: 'Trench cut along the low edge of the drive.' },
  { file: '05-pipe-in-trench', tag: 'Drainage', caption: 'Pipe set in the trench, tight to the gravel.' },
  { file: '06-catch-basin', tag: 'Drainage', caption: 'Catch basin set at the low spot where the water collects.' },
  { file: '07-pipe-to-pond', tag: 'Drainage', caption: '160 ft of pipe carries the water down to the pond.' },
  { file: '08-gravel-recovered', tag: 'Grading', caption: 'Washed-out gravel pulled back out of the pond and reused on the drive.' },
  { file: '09-back-drag', tag: 'Grading', caption: 'Back-dragging with the bucket to cut down ruts and rebuild the crown.' },
  { file: '10-power-rake', tag: 'Grading', caption: 'Harley power rake grades and dresses the surface.' },
  { file: '11-grate-flush', tag: 'Finish', caption: 'Green grate set flush with the drive so you can drive right over it.' },
  { file: '12-after-pond', tag: 'After', caption: 'Graded and crowned all the way down to the pond.' },
  { file: '13-after-drive', tag: 'After', caption: 'Smooth, firm gravel drive up through the woods.' },
];

const TAG_STYLE: Record<string, string> = {
  Before: 'bg-charcoal/85 text-white',
  After: 'bg-orange text-white',
};

const src = (file: string) => `${BASE}${file}.jpg`;

export default function JobSpotlight({ bg = 'bg-white' }: { bg?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const before = STEPS[0];
  const after = STEPS[STEPS.length - 1];

  return (
    <section id="job-spotlight" className={`section-pad ${bg}`}>
      <div className="container-tight">
        <div className="text-center">
          <span className="eyebrow">Job spotlight · Vinton County, OH · December 2026</span>
          <h2 className="text-3xl sm:text-4xl">Washed-out driveway: drain, regrade and finish in one day</h2>
          <p className="mx-auto mt-3 max-w-2xl text-charcoal/75">
            Every hard rain was carrying this gravel drive into the pond. We set a catch basin with a green grate, ran 160 ft of 4-inch
            pipe to the pond, pulled the lost gravel back out and reused it, back-dragged the ruts with the bucket, and finished it with
            a power rake.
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
            Text us photos: {BUSINESS.phone}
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
