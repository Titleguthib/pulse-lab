// ใช้เว็บได้ตอนไม่มีเน็ต: มีเน็ตใช้ของใหม่เสมอ ไม่มีเน็ตใช้ชุดที่เก็บไว้ล่าสุด
const NAME = "pulse-lab-v4", FONT = "pulse-lab-font";
const FILES = ["./", "style.css?v=4", "ppg.js?v=4", "quality.js?v=4", "app.js?v=4", "manifest.webmanifest", "icon.svg", "icon-192.png", "bio.js?v=4", "lab.css?v=4",
  "waves/", "waves/waves.css?v=4", "waves/waves.js?v=4", "hand/", "hand/hand.css?v=4", "hand/game.js?v=4", "hand/hand.js?v=4", "file/", "file/file.css?v=4", "file/read.js?v=4", "file/file.js?v=4"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("pulse-lab-") && n !== NAME && n !== FONT).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(FONT).then(async c => { const old = await c.match(e.request); if (old && u.hostname.endsWith("gstatic.com")) return old; try { const r = await fetch(e.request); c.put(e.request, r.clone()); return r; } catch { return old || Response.error(); } }));
    return;
  }
  if (u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(NAME);
    try { const r = await fetch(e.request, { cache: "no-cache" }); if (r.ok && r.status === 200) c.put(e.request, r.clone()); return r; }
    catch { return (await c.match(e.request)) || (await c.match(u.pathname.replace(/index\.html$/, ""), { ignoreSearch: true })) || Response.error(); }
  })());
});
