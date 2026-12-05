// Top bar shared by the owner pages: office board, payments, dispatch.
export default function AdminNav({ here }: { here: 'office' | 'pay' | 'jobs' }) {
  const link = (href: string, id: string, label: string) => (
    <a href={href} className={`rounded px-3 py-1.5 text-sm font-semibold ${here === id ? 'bg-white text-forest' : 'text-white hover:bg-white/10'}`}>
      {label}
    </a>
  );
  return (
    <nav className="flex flex-wrap items-center gap-1 bg-forest px-4 py-2">
      <span className="mr-3 font-bold text-white">RTH Office</span>
      {link('/office/', 'office', 'Jobs board')}
      {link('/pay/admin/', 'pay', 'Payments')}
      {link('/jobs/admin/', 'jobs', 'Dispatch and photos')}
    </nav>
  );
}
