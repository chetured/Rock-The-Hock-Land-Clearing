// Before-and-after sets from finished jobs. The crew takes the photos on the
// job ticket; the owner picks the pair and publishes it at /jobs/admin/.
// Loaded in the browser from /api/dispatch/public, so a new set shows up
// without rebuilding the site.
import { useEffect, useMemo, useState } from 'react';
import BeforeAfterSlider from '@/components/BeforeAfterSlider';
import { CATEGORY_LABELS, CATEGORY_ORDER, imgUrl } from '@/lib/jobMedia';

export type PublicSet = {
  slug: string;
  title: string;
  caption: string;
  category: string;
  town: string;
  month: string;
  before: string[];
  after: string[];
};

type Props = {
  categories?: string[]; // only these kinds of work
  limit?: number;
  hideEmpty?: boolean; // render nothing until there is at least one set
  filters?: boolean; // show the type-of-work buttons
  eyebrow?: string;
  heading?: string;
  intro?: string;
  showAllLink?: boolean;
  bg?: string;
};

function SetCard({ s }: { s: PublicSet }) {
  const [more, setMore] = useState(false);
  const extra = s.before.length + s.after.length - 2;
  return (
    <article className="overflow-hidden rounded-2xl border-2 border-forest/10 bg-white shadow-sm">
      <BeforeAfterSlider before={imgUrl(s.before[0])} after={imgUrl(s.after[0])} alt={s.title} />
      <div className="p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-orange">
          {CATEGORY_LABELS[s.category] || 'Our work'} · {s.town ? `${s.town}, OH` : 'Southeast Ohio'} · {s.month}
        </p>
        <h3 className="mt-1 text-xl text-forest">{s.title}</h3>
        {s.caption && <p className="mt-1 text-sm text-charcoal/80">{s.caption}</p>}
        {extra > 0 && (
          <button type="button" onClick={() => setMore(!more)} className="mt-2 text-sm font-semibold text-forest underline">
            {more ? 'Fewer photos' : `See ${extra} more photo${extra === 1 ? '' : 's'}`}
          </button>
        )}
        {more &&
          (['before', 'after'] as const).map((side) =>
            s[side].length > 1 ? (
              <div key={side} className="mt-2">
                <p className="text-xs font-bold uppercase text-charcoal/60">{side}</p>
                <div className="mt-1 grid grid-cols-3 gap-1">
                  {s[side].slice(1).map((id) => (
                    <a key={id} href={imgUrl(id)} target="_blank" rel="noreferrer">
                      <img src={imgUrl(id)} alt={`${side} photo: ${s.title}`} loading="lazy" className="aspect-[4/3] w-full rounded object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            ) : null,
          )}
      </div>
    </article>
  );
}

export default function BeforeAfterGallery({
  categories,
  limit,
  hideEmpty,
  filters,
  eyebrow = 'Before & after',
  heading = 'Before & after',
  intro = 'Real Rock The Hock jobs, photographed by our crew at the start and the finish. Drag the handle to compare.',
  showAllLink,
  bg = 'bg-cream',
}: Props) {
  const [sets, setSets] = useState<PublicSet[] | null>(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    fetch('/api/dispatch/public')
      .then((r) => (r.ok ? r.json() : { sets: [] }))
      .then((d) => setSets(d.sets ?? []))
      .catch(() => setSets([]));
  }, []);

  const mine = useMemo(() => (sets ?? []).filter((s) => !categories || categories.includes(s.category)), [sets, categories]);
  const kinds = CATEGORY_ORDER.filter((c) => mine.some((s) => s.category === c));
  const shown = mine.filter((s) => filter === 'all' || s.category === filter).slice(0, limit ?? 999);

  if (hideEmpty && !shown.length) return null;

  return (
    <section id="before-and-after" className={`section-pad ${bg}`}>
      <div className="container-tight">
        <div className="text-center">
          <span className="eyebrow">{eyebrow}</span>
          <h2 className="text-3xl sm:text-4xl">{heading}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-charcoal/75">{intro}</p>
        </div>
        {filters && kinds.length > 1 && (
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {['all', ...kinds].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-full border-2 px-4 py-1.5 text-sm font-semibold ${filter === k ? 'border-orange bg-orange text-white' : 'border-forest/20 bg-white text-forest'}`}
              >
                {k === 'all' ? 'All jobs' : CATEGORY_LABELS[k]}
              </button>
            ))}
          </div>
        )}
        {sets === null ? (
          <p className="mt-10 text-center text-sm text-charcoal/60">Loading job photos…</p>
        ) : shown.length ? (
          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {shown.map((s) => (
              <SetCard key={s.slug} s={s} />
            ))}
          </div>
        ) : (
          <p className="mx-auto mt-10 max-w-xl rounded-xl bg-white p-6 text-center text-charcoal/80">
            Our crew photographs every job before and after. The first sets are being added now. In the meantime, see our recent work below or text us
            photos of your driveway for a free estimate.
          </p>
        )}
        {showAllLink && mine.length > 0 && (
          <div className="mt-8 text-center">
            <a href="/before-and-after/" className="btn-dark">
              See all before &amp; after photos
            </a>
          </div>
        )}
      </div>
    </section>
  );
}
