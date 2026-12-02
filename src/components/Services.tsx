import {
  Trees,
  Home,
  Scissors,
  Fence,
  Footprints,
  Route,
  Wrench,
  FenceIcon,
  Ruler,
  Droplets,
  Truck,
  Trash2,
  Caravan,
} from 'lucide-react';
import { SERVICES } from '@/lib/constants';
import { SERVICE_PAGES, pageUrl } from '@/lib/pages';

const ICONS = [
  Trees,
  Home,
  Scissors,
  Fence,
  Footprints,
  Route,
  Wrench,
  FenceIcon,
  Ruler,
  Droplets,
  Truck,
  Trash2,
  Caravan,
];

export default function Services() {
  return (
    <section id="services" className="section-pad bg-cream">
      <div className="container-tight">
        <div className="text-center">
          <span className="eyebrow">What we do</span>
          <h2 className="text-3xl sm:text-4xl">Services</h2>
          <p className="mx-auto mt-3 max-w-xl text-charcoal/75">
            A track loader, a dump truck and a trailer. Pick what you need and we’ll quote it free.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s, i) => {
            const Icon = ICONS[i] ?? Trees;
            const page = SERVICE_PAGES.find((p) => p.presetService === s.label);
            return (
              <article
                key={s.id}
                className="flex flex-col rounded-xl border-2 border-forest/10 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
              >
                <Icon className="h-9 w-9 text-forest" />
                <h3 className="mt-4 text-lg normal-case">{s.label}</h3>
                <p className="mt-2 flex-1 text-sm text-charcoal/70">{s.blurb}</p>
                {page && (
                  <a
                    href={pageUrl(page)}
                    className="mt-3 text-sm font-semibold text-forest underline decoration-orange/60 underline-offset-2 hover:text-orange"
                  >
                    More about {page.navLabel.toLowerCase()}
                  </a>
                )}
                <a
                  href="#quote"
                  data-service={s.label}
                  className="mt-4 inline-flex items-center gap-1 text-sm font-bold uppercase tracking-wide text-orange hover:text-orange-dark"
                >
                  Get an estimate for this →
                </a>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
