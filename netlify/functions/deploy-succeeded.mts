// Netlify event function: runs after every successful deploy.
// On production deploys it tells IndexNow (Bing, DuckDuckGo, Yahoo, Yandex)
// about every page in the sitemap so new and changed pages get crawled fast.
// The key file lives at /eaa60f5339184832acc9e7fe0578740b.txt (public/).
const KEY = 'eaa60f5339184832acc9e7fe0578740b';
const HOST = 'www.rthllc.com';
const SITE = `https://${HOST}`;

export default async (req: Request) => {
  let context = '';
  try {
    const body = await req.json();
    context = body?.payload?.context ?? '';
  } catch {
    /* ignore */
  }
  if (context !== 'production') return new Response('skip: not production');

  const xml = await fetch(`${SITE}/sitemap.xml`).then((r) => r.text());
  const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).slice(0, 10000);
  if (!urlList.length) return new Response('no urls');

  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }),
  });
  console.log(`indexnow: submitted ${urlList.length} urls, status ${res.status}`);
  return new Response(`indexnow ${res.status}`);
};
