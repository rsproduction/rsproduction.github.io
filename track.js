// Visite anonime: niente cookie, niente nomi. Un codice casuale per scheda (sessionStorage)
// e un contatore di visite su questo dispositivo (per capire chi torna).
// Non conta: Riccardo (rsproduction.it/?io o app RS Inbox aperta su questo browser), bot, anteprime.
(() => {
  const cfg = window.SITE && window.SITE.supabase;
  const q = new URLSearchParams(location.search);
  if (q.has("io")) localStorage.setItem("rs_notrack", "1");
  window.rsTrack = () => {};
  if (!cfg || localStorage.getItem("rs_notrack") || navigator.webdriver || /bot|crawl|spider|headless/i.test(navigator.userAgent)) return;

  let sid = sessionStorage.getItem("rs_sid"), isNew = false;
  if (!sid) {
    sid = crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    sessionStorage.setItem("rs_sid", sid); isNew = true;
  }
  const visitNo = (() => { let n = +localStorage.getItem("rs_visits") || 0; if (isNew) { n += 1; localStorage.setItem("rs_visits", n); } return Math.max(1, n); })();

  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Altro";
  const browser = /Instagram/.test(ua) ? "Instagram" : /FBAN|FBAV/.test(ua) ? "Facebook" : /TikTok|musical_ly/i.test(ua) ? "TikTok" : /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Altro";
  const utm = [q.get("utm_source"), q.get("utm_campaign")].filter(Boolean).join(" · ");
  const section = () => [...document.querySelectorAll("main > section[id]")].find((s) => { const r = s.getBoundingClientRect(); return r.top < innerHeight / 2 && r.bottom > innerHeight / 2; })?.id || "home";

  const post = (body) => fetch(`${cfg.url}/functions/v1/track`, {
    method: "POST", keepalive: true,
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sid, ...body }),
  }).catch(() => {});

  post({
    first: true, page: section(), device: matchMedia("(pointer: coarse)").matches ? "mobile" : "desktop",
    ref: document.referrer ? new URL(document.referrer).hostname : "", utm,
    os, browser, lang: (navigator.language || "").slice(0, 10), screen: `${screen.width}×${screen.height}`, visitNo,
  });
  setInterval(() => { if (!document.hidden) post({ page: section() }); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) post({ page: section() }); });
  // la sezione cambia → battito subito (così in diretta vedi dove sono)
  let last = "home";
  addEventListener("scroll", () => { clearTimeout(window.__rsT); window.__rsT = setTimeout(() => { const s = section(); if (s !== last) { last = s; post({ page: s }); } }, 700); }, { passive: true });

  // eventi: video aperto, artista cliccato, filtro, audio, chat
  const once = new Set();
  window.rsTrack = (type, label = "") => {
    const k = type + "|" + label;
    if (["chat_start", "chat_contact", "brief", "audio"].includes(type)) { if (once.has(k)) return; once.add(k); }
    post({ ev: { type, label: String(label).slice(0, 80) }, page: section() });
  };
})();
