// Visite anonime: niente cookie, un codice casuale per scheda (sessionStorage).
// Non conta: Riccardo (telefono/PC dove è aperta l'app RS Inbox), bot, anteprime.
(() => {
  const cfg = window.SITE && window.SITE.supabase;
  if (/[?&]io\b/.test(location.search)) localStorage.setItem("rs_notrack", "1"); // apri rsproduction.it/?io una volta: da quel browser non conti più
  if (!cfg || localStorage.getItem("rs_notrack") || navigator.webdriver || /bot|crawl|spider|headless/i.test(navigator.userAgent)) return;
  let sid = sessionStorage.getItem("rs_sid");
  if (!sid) { sid = crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)); sessionStorage.setItem("rs_sid", sid); }
  const section = () => [...document.querySelectorAll("main > section[id]")].find((s) => { const r = s.getBoundingClientRect(); return r.top < innerHeight / 2 && r.bottom > innerHeight / 2; })?.id || "home";
  const send = (first) => fetch(`${cfg.url}/functions/v1/track`, {
    method: "POST", keepalive: true,
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sid, first, page: section(), ref: first ? (document.referrer ? new URL(document.referrer).hostname : "") : undefined, device: matchMedia("(pointer: coarse)").matches ? "mobile" : "desktop" }),
  }).catch(() => {});
  send(true);
  setInterval(() => { if (!document.hidden) send(false); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) send(false); });
})();
