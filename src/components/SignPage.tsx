// Customer page at /sign/?t=<private token>: read the proposal, then sign it
// electronically. The signed copy (original + signature certificate page) is built
// on the server (netlify/functions/sign.mts) and offered for download here.
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Eraser, FileText, PenLine, Phone } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { BUSINESS } from '@/lib/constants';

type Doc = {
  jobNumber: string;
  quoteNumber: string;
  title: string;
  description: string;
  total: number;
  pages: number;
  fileName: string;
  agreements: string[];
  canPay: boolean;
  signed: { name: string; signedAt: string; id: string } | null;
};

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const input =
  'mt-1 w-full rounded-md border border-charcoal/20 bg-white px-3 py-3 text-base text-charcoal focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30';
const SCRIPT_FONT = "italic 52px 'Segoe Script', 'Brush Script MT', 'Lucida Handwriting', cursive";

function SignaturePad({ onChange }: { onChange: (hasInk: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = ref.current!;
    const ratio = Math.max(2, window.devicePixelRatio || 1);
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext('2d')!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#13233f';
  }, []);

  const point = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <canvas
      ref={ref}
      id="signature-pad"
      aria-label="Sign here with your finger or mouse"
      className="h-40 w-full touch-none select-none rounded-md border-2 border-dashed border-charcoal/30 bg-white"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        last.current = point(e);
        const ctx = ref.current!.getContext('2d')!;
        ctx.beginPath();
        ctx.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2);
        ctx.fillStyle = '#13233f';
        ctx.fill();
      }}
      onPointerMove={(e) => {
        if (!drawing.current || !last.current) return;
        const p = point(e);
        const ctx = ref.current!.getContext('2d')!;
        ctx.beginPath();
        ctx.moveTo(last.current.x, last.current.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        last.current = p;
        onChange(true);
      }}
      onPointerUp={() => {
        drawing.current = false;
        last.current = null;
      }}
      onPointerCancel={() => {
        drawing.current = false;
      }}
    />
  );
}

function clearPad() {
  const c = document.getElementById('signature-pad') as HTMLCanvasElement | null;
  c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
}

function typedSignature(name: string): string {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 180;
  const ctx = c.getContext('2d')!;
  ctx.font = SCRIPT_FONT;
  ctx.fillStyle = '#13233f';
  ctx.textBaseline = 'middle';
  const w = Math.min(ctx.measureText(name).width, 860);
  ctx.fillText(name, (900 - w) / 2, 95, 860);
  return c.toDataURL('image/png');
}

export default function SignPage() {
  const [token, setToken] = useState('');
  const [doc, setDoc] = useState<Doc | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mode, setMode] = useState<'drawn' | 'typed'>('drawn');
  const [hasInk, setHasInk] = useState(false);
  const [agree, setAgree] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);
  const [emailed, setEmailed] = useState('');

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('t') || '';
    setToken(t);
    if (!t) {
      setError('This page needs the signing link from your proposal email or text.');
      setLoading(false);
      return;
    }
    fetch(`/api/sign?op=info&t=${encodeURIComponent(t)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'This signing link is not valid.');
        setDoc(d.doc);
        setAgree(d.doc.agreements.map(() => false));
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  const pdfUrl = `/api/sign?op=pdf&t=${encodeURIComponent(token)}`;
  const ready = name.trim().includes(' ') && /\S+@\S+\.\S+/.test(email) && agree.every(Boolean) && (mode === 'typed' || hasInk);

  async function sign(e: React.FormEvent) {
    e.preventDefault();
    if (!doc || !ready) return;
    setError('');
    setBusy(true);
    try {
      const signature =
        mode === 'typed' ? typedSignature(name.trim()) : (document.getElementById('signature-pad') as HTMLCanvasElement).toDataURL('image/png');
      const res = await fetch('/api/sign?op=sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ t: token, name, email, method: mode, signature, agree }),
      });
      const d = await res.json().catch(() => ({}));
      if (d.doc) setDoc(d.doc);
      if (!res.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
      setEmailed(d.emailedSigner === 'sent' ? email : '');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-cream">
      <Header />
      <main className="section-pad">
        <div className="mx-auto max-w-3xl">
          <span className="eyebrow">Customers</span>
          <h1 className="text-4xl text-forest sm:text-5xl">Review and sign your proposal</h1>

          {loading && <p className="mt-8 rounded-md bg-white p-5 shadow-sm">Loading your proposal...</p>}
          {error && (
            <p className="mt-6 rounded-md border border-red-300 bg-red-50 p-4 font-semibold text-red-800" role="alert">
              {error}
            </p>
          )}

          {doc?.signed && (
            <div className="mt-8 rounded-lg border-2 border-green-600 bg-green-50 p-6">
              <CheckCircle2 className="h-10 w-10 text-green-600" />
              <h2 className="mt-2 text-2xl text-green-800">Signed. Thank you!</h2>
              <p className="mt-2">
                Proposal {doc.quoteNumber} was signed by <strong>{doc.signed.name}</strong> on{' '}
                {new Date(doc.signed.signedAt).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })}.
                {emailed && <> A copy was emailed to {emailed}.</>}
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <a className="btn-dark inline-flex items-center gap-2" href={`/api/sign?op=signed-pdf&t=${encodeURIComponent(token)}`}>
                  <Download className="h-4 w-4" /> Download your signed copy
                </a>
                {doc.canPay && (
                  <a className="btn-primary" href={`/pay/?job=${encodeURIComponent(doc.jobNumber)}`}>
                    Pay your deposit
                  </a>
                )}
              </div>
              <p className="mt-4 text-sm text-charcoal/70">
                Your job number is <strong className="font-mono">{doc.jobNumber}</strong>. Questions? Call or text{' '}
                <a className="underline" href={`tel:${BUSINESS.phoneRaw}`}>{BUSINESS.phone}</a>.
              </p>
            </div>
          )}

          {doc && !doc.signed && (
            <>
              <section className="mt-8 rounded-lg bg-white p-5 shadow-sm sm:p-6">
                <h2 className="flex items-center gap-2 text-xl text-forest">
                  <FileText className="h-5 w-5 text-orange" /> 1. Read the proposal
                </h2>
                <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                  <div><dt className="inline font-semibold">Proposal: </dt><dd className="inline">{doc.quoteNumber}</dd></div>
                  <div><dt className="inline font-semibold">Job number: </dt><dd className="inline font-mono">{doc.jobNumber}</dd></div>
                  <div><dt className="inline font-semibold">Work: </dt><dd className="inline">{doc.title}</dd></div>
                  <div><dt className="inline font-semibold">Total: </dt><dd className="inline">{usd(doc.total)} (tax included)</dd></div>
                </dl>
                <iframe title="Proposal" src={pdfUrl} className="mt-4 hidden h-[70vh] w-full rounded border sm:block" />
                <a className="btn-dark mt-4 inline-flex w-full items-center justify-center gap-2 sm:w-auto" href={pdfUrl} target="_blank" rel="noopener">
                  <FileText className="h-4 w-4" /> Open the full proposal ({doc.pages} pages)
                </a>
                <p className="mt-2 text-sm text-charcoal/70">
                  Please read every page, including the terms and conditions, before you sign.
                </p>
              </section>

              <form onSubmit={sign} className="mt-5 space-y-4 rounded-lg bg-white p-5 shadow-sm sm:p-6">
                <h2 className="flex items-center gap-2 text-xl text-forest">
                  <PenLine className="h-5 w-5 text-orange" /> 2. Sign
                </h2>
                <label className="block text-sm font-semibold">
                  Full legal name
                  <input className={input} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
                </label>
                <label className="block text-sm font-semibold">
                  Email (we send your signed copy here)
                  <input className={input} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </label>

                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Your signature</span>
                    <div className="flex gap-1 text-sm">
                      {(['drawn', 'typed'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMode(m)}
                          className={`rounded px-3 py-1 font-semibold ${mode === m ? 'bg-forest text-white' : 'bg-cream text-charcoal'}`}
                        >
                          {m === 'drawn' ? 'Draw' : 'Type'}
                        </button>
                      ))}
                    </div>
                  </div>
                  {mode === 'drawn' ? (
                    <>
                      <div className="mt-2">
                        <SignaturePad onChange={setHasInk} />
                      </div>
                      <div className="mt-1 flex justify-between text-xs text-charcoal/60">
                        <span>Sign with your finger or mouse</span>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 font-semibold underline"
                          onClick={() => {
                            clearPad();
                            setHasInk(false);
                          }}
                        >
                          <Eraser className="h-3 w-3" /> Clear
                        </button>
                      </div>
                    </>
                  ) : (
                    <div
                      className="mt-2 flex h-40 items-center justify-center rounded-md border-2 border-dashed border-charcoal/30 bg-white px-3 text-4xl text-[#13233f]"
                      style={{ font: SCRIPT_FONT, fontSize: 'clamp(28px, 7vw, 48px)' }}
                    >
                      {name.trim() || 'Type your name above'}
                    </div>
                  )}
                </div>

                <fieldset className="space-y-3">
                  {doc.agreements.map((a, i) => (
                    <label key={i} className="flex gap-3 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1 h-5 w-5 shrink-0 accent-orange"
                        checked={agree[i] || false}
                        onChange={(e) => setAgree(agree.map((v, j) => (j === i ? e.target.checked : v)))}
                      />
                      <span>{a}</span>
                    </label>
                  ))}
                </fieldset>

                <button type="submit" className="btn-primary w-full" disabled={!ready || busy}>
                  {busy ? 'Signing...' : 'Sign proposal'}
                </button>
                <p className="text-xs text-charcoal/60">
                  When you sign we record your name, email, the date and time, your IP address and device, and add a
                  signature certificate page to the proposal. You get a copy by email and can download it here.
                </p>
              </form>
            </>
          )}

          <p className="mt-8 flex items-center gap-2 text-sm text-charcoal/70">
            <Phone className="h-4 w-4" /> {doc?.signed ? 'Questions?' : 'Questions before you sign?'} Call or text{' '}
            <a className="font-semibold underline" href={`tel:${BUSINESS.phoneRaw}`}>{BUSINESS.phone}</a>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
