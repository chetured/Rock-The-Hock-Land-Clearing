// Public page at /before-and-after/: every published before-and-after set,
// driveway repair first, with type-of-work filters.
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import QuoteForm from '@/components/QuoteForm';
import Gallery from '@/components/Gallery';
import BeforeAfterGallery from '@/components/BeforeAfterGallery';
import JobSpotlight from '@/components/JobSpotlight';
import { BUSINESS } from '@/lib/constants';

export default function BeforeAfterPage() {
  return (
    <div className="min-h-screen bg-cream">
      <Header />
      <main>
        <section className="bg-forest px-4 py-16 text-center text-white sm:py-20">
          <span className="eyebrow text-orange-light">Logan · Hocking Hills · Southeast Ohio</span>
          <h1 className="mx-auto max-w-4xl text-4xl font-bold leading-[1.05] sm:text-5xl">
            Before &amp; after: driveway repair and land clearing
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-white/85">
            Every Rock The Hock job is photographed by our crew when we pull in and again when we sign off. Washed-out gravel driveways,
            potholes, drainage fixes, overgrown lots and fence lines, start to finish.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a href="#quote" className="btn-primary w-full text-lg sm:w-auto">
              Get an estimate now
            </a>
            <a href={`sms:${BUSINESS.phoneRaw}`} className="btn-secondary w-full text-lg sm:w-auto">
              Text photos of your driveway
            </a>
          </div>
        </section>
        <JobSpotlight bg="bg-white" />
        <BeforeAfterGallery filters heading="Finished jobs" eyebrow="Before & after" />
        <Gallery />
        <QuoteForm />
      </main>
      <Footer />
    </div>
  );
}
