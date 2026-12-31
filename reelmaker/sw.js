// REEL MAKER web — service worker: l'app si apre anche senza rete (tranne trascrizione al primo uso e Pubblica).
// File dell'app: prima la rete (così gli aggiornamenti arrivano subito), poi la copia salvata.
// Librerie e font esterni: prima la copia salvata.
const CACHE = "reelmaker-v27";
const SHELL = ["./", "index.html", "app.css?v=27", "app.js?v=27", "config.js", "media.js", "director.js", "mix.js", "aura.js", "textlib.js", "fonts.json", "render.js", "export.js", "fcp.js", "adobe.js", "marimar.js", "jobs.js", "lab.js", "people.js", "effects.js", "check.js", "asr-worker.js",
  "vendor/mediabunny.min.mjs", "manifest.webmanifest", "icon-192.png", "apple-touch-icon.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("reelmaker-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.pathname.includes("/functions/")) return; // Supabase/Marimar: sempre dalla rete
  const mine = u.origin === location.origin;
  const lib = /fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(u.host);
  if (!mine && !lib) return; // modelli di Whisper: li gestisce già transformers.js
  if (mine) {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok || r.type === "opaque") { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; })));
  }
});
