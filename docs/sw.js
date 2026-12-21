// Плеер без интернета (только вне Telegram: приложение на экране «Домой» или браузер).
// Хранит оболочку: загрузчик, страницу, код (не больше двух последних версий, ~1,3 МБ каждая), фоновый поток, значки.
// Музыка, обложки и каталог — не здесь, а в IndexedDB (player/CACHE.md).
const NAME = 'vinyl-shell-1', KEEP = 2;
const FIXED = ['flacw.js', 'catw.js', 'icon-180.png', 'icon-192.png', 'manifest.webmanifest'];
const root = new URL('./', self.location).href;
// Cloudflare отвечает на /index.html переадресацией, а такой ответ браузер не примет вместо страницы — перекладываем
const clean = async (r) => (r.redirected ? new Response(await r.blob(), { status: 200, headers: { 'Content-Type': r.headers.get('Content-Type') || 'text/html; charset=utf-8' } }) : r);
async function put(c, key, url, init) {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(url + ': ' + r.status);
  await c.put(key, await clean(r));
}
async function prune(c) {
  const js = (await c.keys()).filter((k) => /\/player\.js\?v=/.test(k.url)).sort((a, b) => (a.url < b.url ? 1 : -1));
  for (const k of js.slice(KEEP)) await c.delete(k);
}
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(NAME);
    await put(c, root, root, { cache: 'no-store' });
    await Promise.all(FIXED.concat('app.html').map((f) => put(c, root + f, root + f).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const n of await caches.keys()) if (n !== NAME && n.startsWith('vinyl-shell')) await caches.delete(n);
    await self.clients.claim();
  })());
});
// сеть, но не дольше ms: слабая связь не должна держать пустой экран
const net = (req, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('долго')), ms); fetch(req).then((r) => { clearTimeout(t); res(r); }, (x) => { clearTimeout(t); rej(x); }); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(root)) return;
  const name = u.href.slice(root.length).replace(/[?#].*$/, '');
  if (e.request.mode === 'navigate' && (name === '' || name === 'index.html')) {
    e.respondWith((async () => {
      const c = await caches.open(NAME), hit = await c.match(root);
      const fresh = put(c, root, root, { cache: 'no-store' });
      if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
      return fetch(e.request);
    })());
  } else if (name === 'app.html' || name === 'app') {
    e.respondWith((async () => {
      const c = await caches.open(NAME);
      try { const r = await clean(await net(e.request, 8000)); if (r.ok) await c.put(root + 'app.html', r.clone()); return r; }
      catch (x) { const hit = await c.match(root + 'app.html'); if (hit) return hit; throw x; }
    })());
  } else if (name === 'player.js' && u.search) {
    e.respondWith((async () => {
      const c = await caches.open(NAME), key = root + 'player.js' + u.search;
      const hit = e.request.cache !== 'reload' && await c.match(key);
      if (hit) return hit;
      const r = await fetch(e.request);
      // код другой версии (выкладка ещё не дошла до всех серверов) не запоминаем: без сети он бы не подошёл странице
      if (r.ok) { const t = await r.clone().text(), v = u.searchParams.get('v'); if (t.includes('"' + v + '"')) { await c.put(key, r.clone()); await prune(c); } }
      return r;
    })());
  } else if (FIXED.includes(name)) {
    e.respondWith((async () => {
      const c = await caches.open(NAME), hit = await c.match(root + name);
      const fresh = put(c, root + name, root + name);
      if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
      return fetch(e.request);
    })());
  }
});
