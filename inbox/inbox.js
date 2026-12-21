import { CONFIG } from "./config.js?v=1";
import { SERVICES, PRODUCTIONS, PACKS } from "./listino.js?v=1";

const $ = (s) => document.querySelector(s);
const show = (id) => {
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
  const bar = document.getElementById("bottombar");
  bar.hidden = !["list", "quotes", "works", "stats", "team", "reel"].includes(id);
  bar.querySelectorAll("button").forEach((b) => b.classList.toggle("is-on", b.dataset.go === id));
};
const toast = (t) => { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2200); };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
// vocali registrati dalla chat del sito (Supabase Storage, bucket "vocali")
const VOICE_RE = /(https:\/\/[^\s<]+\/storage\/v1\/object\/public\/vocali\/[0-9a-f-]+\.(?:m4a|webm|ogg))/i;
const hasVoice = (b) => (b.answers || []).some(([, v]) => VOICE_RE.test(String(v)));
const answerHtml = (v) => {
  const m = String(v).match(VOICE_RE);
  if (!m) return linkify(v);
  const len = (String(v).match(/\((\d+:\d{2})\)/) || [])[1];
  return `<span class="voice-ans"><span class="voice-ans__label">🎙 Vocale${len ? " · " + len : ""}</span><audio controls preload="metadata" src="${esc(m[1])}"></audio><a href="${esc(m[1])}" target="_blank" rel="noopener" download>Scarica</a></span>`;
};
const when = (d) => {
  const dt = new Date(d), diff = (Date.now() - dt) / 36e5;
  if (diff < 1) return Math.max(1, Math.round(diff * 60)) + " min fa";
  if (diff < 24) return Math.round(diff) + " h fa";
  return dt.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
};

const STATUSES = [
  ["nuovo", "Nuovo"], ["trattativa", "In trattativa"], ["preventivo", "Preventivo inviato"],
  ["confermato", "Confermato"], ["chiuso", "Chiuso"],
];
const statusLabel = (s) => (STATUSES.find(([k]) => k === s) || [, s])[1];

// ── Backend: Supabase vero oppure demo locale (?demo)
const DEMO = new URLSearchParams(location.search).has("demo");
let sb = null, user = null, briefs = [], filter = "attivi", current = null;

const demoData = () => [
  { id: "d1", created_at: new Date(Date.now() - 18 * 6e4).toISOString(), status: "nuovo", notes: "", type: "Videoclip", who: "Kiane", contact_name: "Marco Rossi", email: "marco@example.com", phone: "+39 333 1234567", instagram: "@kiane", budget: "750 – 1.500 €",
    answers: [["Progetto", "Videoclip"], ["Artista / brand", "Kiane"], ["Di cosa parla", "Nostalgia di Napoli vista da Milano"], ["Brano", "https://wetransfer.com/esempio"], ["Idea", "Ho qualche spunto"], ["Dettagli idea", "Treno notturno, neon, una valigia arancione"], ["Reference", "Le trova Riccardo"], ["Cosa serve", "Regia, Montaggio"], ["Uscita", "1–3 mesi"], ["Dove", "Milano"], ["Budget", "750 – 1.500 €"]] },
  { id: "d2", created_at: new Date(Date.now() - 26 * 36e5).toISOString(), status: "preventivo", notes: "Preventivo 2.400 € inviato il 28/11, anticipo 40%.", type: "Fashion film", who: "Brand X", contact_name: "Giulia Bianchi", email: "giulia@example.com", phone: "", instagram: "", budget: "Oltre 3.000 €",
    answers: [["Progetto", "Fashion film"], ["Artista / brand", "Brand X"], ["Di cosa parla", "Capsule collection invernale"], ["Idea", "Propone Riccardo"], ["Cosa serve", "Regia, Produzione completa"], ["Uscita", "Entro 1 mese"], ["Budget", "Oltre 3.000 €"]] },
];

async function init() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (DEMO) { user = { email: "demo" }; briefs = demoData(); apps = demoApps(); teamBadge(); return openList(); }
  localStorage.setItem("rs_notrack", "1"); // su questo dispositivo le tue visite al sito non si contano
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey) return show("setup");
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  if (!user) { show("login"); $("#loginEmail").value = CONFIG.ownerEmail; return; }
  await load();
  await loadApps();
  await loadQuotes();
  subscribe();
  openList();
}

async function load() {
  if (DEMO) return;
  const { data, error } = await sb.from("briefs").select("*").order("created_at", { ascending: false }).limit(500);
  if (error) return toast("Errore nel caricamento");
  briefs = data;
}

function subscribe() {
  sb.channel("briefs").on("postgres_changes", { event: "*", schema: "public", table: "briefs" }, async (p) => {
    if (p.eventType === "INSERT") toast("Nuovo brief: " + p.new.who);
    await load(); render();
    if (current) { const b = briefs.find((x) => x.id === current.id); if (b) current = b; }
  }).subscribe();
  sb.channel("applications").on("postgres_changes", { event: "*", schema: "public", table: "applications" }, async (p) => {
    if (p.eventType === "INSERT") toast(`Nuova candidatura: ${p.new.first_name} ${p.new.last_name}`);
    await loadApps(); if (!$("#team").hidden) renderTeam();
  }).subscribe();
  document.addEventListener("visibilitychange", async () => { if (!document.hidden) { await load(); render(); await loadApps(); } });
}

// ── Login
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#loginErr").textContent = "";
  const { data, error } = await sb.auth.signInWithPassword({ email: $("#loginEmail").value.trim(), password: $("#loginPass").value });
  if (error) { $("#loginErr").textContent = "Email o password non corretti."; return; }
  user = data.user; await load(); subscribe(); openList();
});

// ── Lista
const TABS = [["attivi", "Attivi", (b) => b.status !== "chiuso"], ["nuovo", "Nuovi", (b) => b.status === "nuovo"], ["trattativa", "Trattativa", (b) => b.status === "trattativa"], ["preventivo", "Preventivo", (b) => b.status === "preventivo"], ["confermato", "Confermati", (b) => b.status === "confermato"], ["chiuso", "Chiusi", (b) => b.status === "chiuso"], ["tutti", "Tutti", () => true]];

function render() {
  const nNew = briefs.filter((b) => b.status === "nuovo").length;
  $("#counts").textContent = nNew ? `${nNew} ${nNew === 1 ? "nuovo brief" : "nuovi brief"}` : `${briefs.length} brief in totale`;
  $("#tabs").innerHTML = TABS.map(([k, l, f]) => { const n = briefs.filter(f).length; return `<button class="${k === filter ? "is-on" : ""}" data-k="${k}">${l}${n ? `<b>${n}</b>` : ""}</button>`; }).join("");
  const list = briefs.filter(TABS.find(([k]) => k === filter)[2]);
  $("#cards").innerHTML = list.map((b) => `
    <li><button class="card ${b.status === "nuovo" ? "is-new" : ""}" data-id="${b.id}">
      <div class="card__row"><span class="card__who">${hasVoice(b) ? '<span class="card__voice" title="Contiene un vocale">🎙</span>' : ""}${esc(b.who)}</span><span class="pill pill--${b.status}">${statusLabel(b.status)}</span></div>
      <div class="card__meta">${esc(b.type)} · ${esc(b.contact_name)}${b.budget ? " · " + esc(b.budget) : ""}</div>
      <div class="card__meta">${when(b.created_at)}</div>
    </button></li>`).join("");
  $("#empty").hidden = list.length > 0;
  if (navigator.setAppBadge) nNew ? navigator.setAppBadge(nNew).catch(() => {}) : navigator.clearAppBadge?.().catch(() => {});
}

// Avviso: Instagram non si aggiorna (token revocato, password cambiata…)
async function igCheck() {
  try {
    const f = await fetch("../data/feed.json", { cache: "no-store" }).then((r) => r.json());
    const st = f.igStatus; const el = $("#igBanner");
    const days = st?.lastOk ? Math.floor((Date.now() - new Date(st.lastOk)) / 864e5) : 0;
    if (st && !st.ok && days >= 2) { el.innerHTML = `<span>Instagram non si aggiorna da ${days} giorni: i nuovi post non arrivano sul sito. Va ricollegato (scrivimelo e lo sistemiamo).</span>`; el.hidden = false; } else el.hidden = true;
  } catch {}
}

function openList() {
  current = null; show("list"); render(); notifUi(); igCheck();
  const id = location.hash.slice(1);
  if (id.startsWith("c-")) openApp(id.slice(2)); else if (id) openDetail(id);
}

$("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; filter = b.dataset.k; render(); });
$("#cards").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) openDetail(c.dataset.id); });

// ── Dettaglio
function openDetail(id) {
  const b = briefs.find((x) => x.id === id); if (!b) return;
  current = b; history.replaceState(null, "", "#" + id);
  show("detail"); window.scrollTo(0, 0);
  $("#dDate").textContent = new Date(b.created_at).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  $("#dType").textContent = b.type;
  $("#dWho").textContent = b.who;
  $("#dContact").textContent = [b.contact_name, b.email, b.phone, b.instagram].filter(Boolean).join(" · ");
  const first = b.contact_name.split(" ")[0];
  const msg = encodeURIComponent(`Ciao ${first}, sono Riccardo di RSPRODUCTION. Ho letto il brief per ${b.who}, `);
  const wa = b.phone ? b.phone.replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^(?!\+)/, "+39").replace("+", "") : "";
  $("#dActions").innerHTML = [
    wa && `<a class="is-main" href="https://wa.me/${wa}?text=${msg}"><span>💬</span>WhatsApp</a>`,
    `<a href="mailto:${esc(b.email)}?subject=${encodeURIComponent("Il tuo progetto: " + b.who)}&body=${msg}"><span>✉️</span>Email</a>`,
    b.phone && `<a href="tel:${esc(b.phone.replace(/\s/g, ""))}"><span>📞</span>Chiama</a>`,
    b.instagram && `<a href="https://instagram.com/${esc(b.instagram.replace(/^@/, ""))}" target="_blank" rel="noopener"><span>📷</span>Instagram</a>`,
  ].filter(Boolean).join("");
  $("#dQuotes").innerHTML = briefQuotesHtml(b);
  $("#dStatus").innerHTML = STATUSES.map(([k, l]) => `<button data-s="${k}" class="${k === b.status ? "is-on" : ""}">${l}</button>`).join("");
  $("#dAnswers").innerHTML = (b.answers || []).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${answerHtml(v)}</dd></div>`).join("");
  $("#dNotes").value = b.notes || "";
  $("#saved").textContent = "";
  // aperto = letto: da "nuovo" passa a "in trattativa" solo se lo scegli tu
}

async function update(fields) {
  Object.assign(current, fields);
  if (DEMO) return true;
  const { error } = await sb.from("briefs").update(fields).eq("id", current.id);
  if (error) { toast("Non salvato, riprova"); return false; }
  return true;
}

$("#dStatus").addEventListener("click", async (e) => {
  const btn = e.target.closest("button"); if (!btn) return;
  if (await update({ status: btn.dataset.s })) { [...$("#dStatus").children].forEach((x) => x.classList.toggle("is-on", x === btn)); toast(statusLabel(btn.dataset.s)); }
});

let noteTimer;
$("#dNotes").addEventListener("input", () => {
  $("#saved").textContent = "…"; clearTimeout(noteTimer);
  noteTimer = setTimeout(async () => { if (await update({ notes: $("#dNotes").value })) $("#saved").textContent = "salvato"; }, 700);
});

$("#backBtn").addEventListener("click", () => { history.replaceState(null, "", location.pathname + location.search); openList(); });
$("#delBtn").addEventListener("click", async () => {
  if (!confirm(`Eliminare definitivamente il brief di ${current.who}? Non si può annullare.`)) return;
  if (!DEMO) { const { error } = await sb.from("briefs").delete().eq("id", current.id); if (error) return toast("Non eliminato"); }
  briefs = briefs.filter((b) => b.id !== current.id); toast("Eliminato"); $("#backBtn").click();
});

// ── Notifiche push
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

function notifUi() {
  const canPush = "PushManager" in window && "Notification" in window;
  $("#installBanner").hidden = standalone || !/iPhone|iPad/.test(navigator.userAgent);
  $("#notifBanner").hidden = !canPush || !standalone || Notification.permission === "granted";
}

$("#notifBtn").addEventListener("click", async () => {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return toast("Notifiche non consentite");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(CONFIG.vapidPublicKey) });
    const j = sub.toJSON();
    if (!DEMO) {
      const { error } = await sb.from("push_subs").upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
      if (error) return toast("Iscrizione non salvata");
    }
    notifUi(); toast("Notifiche attive ✓");
  } catch { toast("Impossibile attivare le notifiche qui"); }
});

// ── Menu
$("#menuBtn").addEventListener("click", () => { $("#who").textContent = "Collegato come " + (user?.email || ""); $("#sheet").showModal(); });
$("#closeSheet").addEventListener("click", () => $("#sheet").close());
$("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") $("#sheet").close(); });
$("#testNotif").addEventListener("click", async () => {
  if (Notification.permission !== "granted") return toast("Prima attiva le notifiche");
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification("Nuovo brief · Videoclip", { body: "Prova — le notifiche funzionano", icon: "icon-192.png" });
});
$("#logoutBtn").addEventListener("click", async () => { if (sb) await sb.auth.signOut(); location.reload(); });

// ─────────────────────────────────────────────────────────────
//  LAVORI: aggiunti dall'app → tabella "works" → compaiono subito sul sito
// ─────────────────────────────────────────────────────────────
const ROLES = ["Regia", "Co-regia", "Riprese", "Montaggio", "Color", "VFX", "2° assistente camera"];
let works = [], editing = null;
const ytId = (u) => (String(u).match(/(?:youtu\.be\/|v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/) || [])[1] || null;
const isIg = (u) => /^https:\/\/(www\.)?instagram\.com\/(p|reel|tv)\//i.test(u);
const workThumb = (w) => w.cover || (w.youtube ? `https://i.ytimg.com/vi/${w.youtube}/mqdefault.jpg` : null);

async function loadWorks() {
  if (DEMO) { works = works.length ? works : [{ id: "w1", title: "Nuovo video", artist: "Artista demo", role: "Regia", url: "https://www.youtube.com/watch?v=QTJHE4pM_YI", youtube: "QTJHE4pM_YI", date: "2026-12-01", credits: "", visible: true }]; return; }
  const { data, error } = await sb.from("works").select("*").order("date", { ascending: false });
  if (error) return toast("Errore nel caricamento dei lavori");
  works = data;
}

function renderWorks() {
  $("#wlist").innerHTML = works.map((w) => `
    <li><button class="witem ${w.visible ? "" : "is-hidden"}" data-id="${w.id}">
      ${workThumb(w) ? `<img src="${workThumb(w)}" alt="" />` : `<span class="wph">📷</span>`}
      <span><b>${w.featured ? "★ " : ""}${esc(w.title)}</b><small>${esc(w.artist)} · ${esc(w.role)} · ${new Date(w.date).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" })}${w.visible ? "" : " · nascosto"}</small></span>
    </button></li>`).join("");
  $("#wempty").hidden = works.length > 0;
  $("#wCount").textContent = `${works.length} lavori · tocca per modificare`;
}

async function openWorks() { show("works"); await loadWorks(); renderWorks(); }

function openWorkForm(w = null) {
  editing = w;
  show("workForm"); window.scrollTo(0, 0);
  $("#wFormTitle").textContent = w ? "Modifica lavoro" : "Nuovo lavoro";
  $("#wDel").hidden = !w;
  $("#wUrl").value = w?.url || "";
  $("#wTitle").value = w?.title || "";
  $("#wArtist").value = w?.artist || "";
  $("#wDate").value = w?.date || new Date().toISOString().slice(0, 10);
  $("#wCredits").value = w?.credits || "";
  $("#wVisible").checked = w ? w.visible : true;
  $("#wFeatured").checked = !!w?.featured;
  $("#wCover").value = w?.cover || "";
  const role = w?.role || "Regia";
  $("#wRole").innerHTML = ROLES.map((r) => `<button type="button" data-r="${r}" class="${r === role ? "is-on" : ""}">${r}</button>`).join("");
  $("#wSave").textContent = w ? "Salva modifiche" : "Pubblica sul sito";
  updatePreview();
}

function updatePreview() {
  const id = ytId($("#wUrl").value), cover = $("#wCover")?.value.trim();
  const src = /^https:\/\//.test(cover || "") ? cover : id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  $("#wPreview").hidden = !src;
  if (src) $("#wThumb").src = src;
}
$("#wCover")?.addEventListener("input", updatePreview);

// Incollando un link YouTube compila da solo titolo e artista ("Artista - Titolo (Official Video)")
$("#wUrl").addEventListener("input", async () => {
  updatePreview();
  const url = $("#wUrl").value.trim();
  if (!ytId(url) || $("#wTitle").value) return;
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`).then((x) => x.json());
    const clean = String(r.title || "").replace(/\s*[([](official|video|videoclip|ufficiale|visual|prod\.?)[^)\]]*[)\]]/gi, "").trim();
    const [a, ...t] = clean.split(/\s[-–—]\s/);
    if (t.length) { $("#wArtist").value ||= a.trim(); $("#wTitle").value ||= t.join(" - ").trim(); }
    else { $("#wTitle").value ||= clean; $("#wArtist").value ||= r.author_name || ""; }
  } catch {}
});

$("#wRole").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  [...$("#wRole").children].forEach((x) => x.classList.toggle("is-on", x === b));
});

$("#wForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = $("#wUrl").value.trim();
  if (!ytId(url) && !isIg(url)) return toast("Incolla un link YouTube o Instagram");
  const row = {
    url, youtube: ytId(url),
    title: $("#wTitle").value.trim(), artist: $("#wArtist").value.trim(),
    role: $("#wRole .is-on")?.dataset.r || "Regia",
    date: $("#wDate").value, credits: $("#wCredits").value.trim(), visible: $("#wVisible").checked,
    featured: $("#wFeatured").checked, cover: $("#wCover").value.trim() || null,
  };
  $("#wSave").disabled = true;
  let error = null;
  if (DEMO) { editing ? Object.assign(editing, row) : works.unshift({ id: "w" + Date.now(), ...row }); }
  else ({ error } = editing ? await sb.from("works").update(row).eq("id", editing.id) : await sb.from("works").insert(row));
  $("#wSave").disabled = false;
  if (error) return toast("Non salvato: controlla i campi");
  toast(editing ? "Modifiche salvate ✓" : "Pubblicato sul sito ✓");
  openWorks();
});

$("#wDel").addEventListener("click", async () => {
  if (!editing || !confirm(`Togliere "${editing.title}" dal sito? Non si può annullare.`)) return;
  if (!DEMO) { const { error } = await sb.from("works").delete().eq("id", editing.id); if (error) return toast("Non eliminato"); }
  else works = works.filter((w) => w !== editing);
  toast("Tolto dal sito"); openWorks();
});

$("#wBack").addEventListener("click", openWorks);
$("#addWorkBtn").addEventListener("click", () => openWorkForm());
$("#wlist").addEventListener("click", (e) => { const b = e.target.closest(".witem"); if (b) openWorkForm(works.find((w) => w.id === b.dataset.id)); });
$("#bottombar").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  ({ quotes: openQuotes, works: openWorks, stats: openStats, team: openTeam, reel: openReel })[b.dataset.go]?.() ?? openList();
});

// ─────────────────────────────────────────────────────────────
//  VISITE DEL SITO (in diretta, visibili solo a te)
// ─────────────────────────────────────────────────────────────
let live = [], liveEv = [], stats = null, period = "7", statsTimer = null, statsChan = null;
const LIVE_MS = 75e3, DAY = 864e5;
const flag = (cc) => (cc && /^[A-Za-z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map((ch) => 127397 + ch.charCodeAt(0))) : "🌍");
const PAGE = { home: "Home", work: "Lavori", about: "Chi siamo", contact: "Racconta il progetto" };
const CITY_IT = { Milan: "Milano", Naples: "Napoli", Rome: "Roma", Turin: "Torino", Florence: "Firenze", Venice: "Venezia", Genoa: "Genova", Padua: "Padova", Syracuse: "Siracusa", Leghorn: "Livorno", Mantua: "Mantova", Munich: "Monaco di Baviera", Cologne: "Colonia", Paris: "Parigi", London: "Londra", Lisbon: "Lisbona", Brussels: "Bruxelles", Geneva: "Ginevra", Zurich: "Zurigo", Lucerne: "Lucerna", Athens: "Atene", Moscow: "Mosca", Seville: "Siviglia" };
const countryIt = (() => { try { const dn = new Intl.DisplayNames(["it"], { type: "region" }); return (cc, name) => (cc ? dn.of(cc.toUpperCase()) : name); } catch { return (cc, name) => name; } })();
const langIt = (() => { try { const dn = new Intl.DisplayNames(["it"], { type: "language" }); return (l) => { try { return dn.of(l); } catch { return l; } }; } catch { return (l) => l; } })();
const place = (v) => [CITY_IT[v.city] || v.city, countryIt(v.cc, v.country)].filter(Boolean).join(", ") || "Posizione sconosciuta";
const source = (r) => {
  if (!r) return "Diretto / link salvato";
  if (/instagram/i.test(r)) return "Instagram";
  if (/facebook|fb\./i.test(r)) return "Facebook";
  if (/google/i.test(r)) return "Google";
  if (/youtube/i.test(r)) return "YouTube";
  if (/tiktok/i.test(r)) return "TikTok";
  if (/whatsapp|wa\.me/i.test(r)) return "WhatsApp";
  if (/rsproduction/i.test(r)) return "Diretto / link salvato";
  return r.replace(/^www\./, "");
};
const mmss = (s) => { s = Math.max(0, Math.round(s)); return s >= 3600 ? Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m" : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "–");

const periodStart = (p) => {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (p === "today") return d;
  if (p === "365") { d.setDate(1); d.setMonth(d.getMonth() - 11); return d; }
  d.setDate(d.getDate() - (+p - 1)); return d;
};
const bucketOf = (p) => (p === "today" ? "hour" : p === "365" ? "month" : "day");

// demo (?demo) per vedere la schermata senza dati veri
const demoStats = (p) => {
  const n = { today: 34, 7: 212, 30: 870, 365: 9400 }[p];
  const B = bucketOf(p), start = periodStart(p), series = [];
  const steps = B === "hour" ? new Date().getHours() + 1 : B === "month" ? 12 : +p;
  for (let k = 0; k < steps; k++) { const t = new Date(start); B === "hour" ? t.setHours(k) : B === "month" ? t.setMonth(start.getMonth() + k) : t.setDate(start.getDate() + k); series.push({ t: t.toISOString(), n: Math.round((n / steps) * (0.5 + Math.random())) }); }
  return { visits: n, returning: Math.round(n * .28), mobile: Math.round(n * .74), avg_sec: 96, engaged: Math.round(n * .6), series,
    places: [["Milan", "Italy", "IT", .34], ["Naples", "Italy", "IT", .27], ["Rome", "Italy", "IT", .12], ["Caserta", "Italy", "IT", .07], ["Lugano", "Switzerland", "CH", .03]].map(([city, country, cc, f]) => ({ city, country, cc, n: Math.round(n * f) })),
    sources: [["l.instagram.com", .52], ["", .25], ["www.google.com", .12], ["youtube.com", .06]].map(([k, f]) => ({ k, n: Math.round(n * f) })),
    os: [["iPhone", .55], ["Android", .19], ["Mac", .16], ["Windows", .1]].map(([k, f]) => ({ k, n: Math.round(n * f) })),
    browsers: [["Instagram", .45], ["Safari", .3], ["Chrome", .2], ["Firefox", .05]].map(([k, f]) => ({ k, n: Math.round(n * f) })),
    langs: [["it-IT", .9], ["en-US", .07], ["fr-FR", .03]].map(([k, f]) => ({ k, n: Math.round(n * f) })),
    videos: [["Yamal — Le One", .21], ["Diego — Le One, NiceKidd", .14], ["Miez a Via — Baby Gang feat. Geolier", .11], ["Raffaella Fico — Le One, Higashi", .07]].map(([k, f]) => ({ k, n: Math.round(n * f) })),
    artists: [["Le One", .09], ["Baby Gang", .06], ["Ntò", .03]].map(([k, f]) => ({ k, n: Math.round(n * f) })),
    funnel: { visits: n, works: Math.round(n * .71), played: Math.round(n * .33), chat: Math.round(n * .09), contact: Math.round(n * .05), brief: Math.round(n * .035) } };
};
const demoLive = () => [
  { sid: "a", first_seen: new Date(Date.now() - 140e3).toISOString(), last_seen: new Date().toISOString(), city: "Napoli", country: "Italia", cc: "IT", device: "mobile", os: "iPhone", browser: "Instagram", page: "work", referrer: "l.instagram.com", is_return: true, visit_no: 3 },
  { sid: "b", first_seen: new Date(Date.now() - 40e3).toISOString(), last_seen: new Date().toISOString(), city: "Milano", country: "Italia", cc: "IT", device: "desktop", os: "Mac", browser: "Safari", page: "contact", referrer: "www.google.com", is_return: false, visit_no: 1 },
];
const demoLiveEv = () => [{ sid: "a", type: "play", label: "Yamal — Le One" }, { sid: "a", type: "artist", label: "Le One" }, { sid: "b", type: "chat_start", label: "Videoclip" }];

async function loadLive() {
  if (DEMO) { live = demoLive(); liveEv = demoLiveEv(); return; }
  const since = new Date(Date.now() - LIVE_MS).toISOString();
  const { data } = await sb.from("visits").select("*").gte("last_seen", since).order("last_seen", { ascending: false }).limit(200);
  live = data || [];
  if (live.length) { const { data: ev } = await sb.from("visit_events").select("sid, type, label, at").in("sid", live.map((v) => v.sid)).order("at"); liveEv = ev || []; } else liveEv = [];
}
async function loadStats() {
  if (DEMO) { stats = demoStats(period); return; }
  const { data, error } = await sb.rpc("visit_stats", { p_from: periodStart(period).toISOString(), p_bucket: bucketOf(period) });
  if (error) { toast("Statistiche non disponibili"); return; }
  stats = data;
}

function renderLive() {
  const now = Date.now();
  const L = live.filter((v) => now - new Date(v.last_seen) < LIVE_MS);
  $("#sLive").textContent = L.length;
  $("#sLiveLbl").textContent = L.length === 1 ? "persona sul sito adesso" : "persone sul sito adesso";
  $(".live").classList.toggle("is-zero", !L.length);
  $("#sNow").innerHTML = L.map((v) => {
    const ev = liveEv.filter((e) => e.sid === v.sid);
    const seen = [...new Set(ev.filter((e) => e.type === "play").map((e) => e.label.split(" — ")[0]))];
    const tags = [
      v.is_return ? `<span class="tag tag--ret">torna · ${v.visit_no}ª volta</span>` : `<span class="tag">prima volta</span>`,
      ev.some((e) => e.type === "brief") ? `<span class="tag tag--hot">ha inviato un brief</span>` : ev.some((e) => e.type === "chat_start") ? `<span class="tag tag--hot">sta compilando la chat</span>` : "",
      ev.some((e) => e.type === "audio") ? `<span class="tag">audio acceso</span>` : "",
    ].join("");
    return `<li><span class="fl">${flag(v.cc)}</span><span class="who"><b>${esc(place(v))}</b>
      <span>${esc(v.os || (v.device === "mobile" ? "Telefono" : "Computer"))}${v.browser ? " · " + esc(v.browser) : ""} · da ${esc(source(v.utm || v.referrer))} · ${mmss((now - new Date(v.first_seen)) / 1000)}</span>
      <em>Ora su: ${esc(PAGE[v.page] || "Home")}${seen.length ? " · ha guardato " + esc(seen.join(", ")) : ""}</em>${tags}</span><span class="dot"></span></li>`;
  }).join("");
}

function renderStats() {
  if (!stats) return;
  const S = stats, V = S.visits || 0;
  $("#sVisits").textContent = V;
  $("#sRet").textContent = pct(S.returning, V);
  $("#sTime").textContent = mmss(S.avg_sec || 0);
  $("#sMobile").textContent = pct(S.mobile, V);

  // grafico: ore di oggi / giorni / mesi
  const B = bucketOf(period), start = periodStart(period);
  const keys = [], lab = [];
  const steps = B === "hour" ? 24 : B === "month" ? 12 : +period;
  for (let k = 0; k < steps; k++) {
    const t = new Date(start);
    if (B === "hour") t.setHours(k); else if (B === "month") t.setMonth(start.getMonth() + k); else t.setDate(start.getDate() + k);
    keys.push(t.getTime());
    lab.push(B === "hour" ? (k % 3 === 0 ? String(k) : "") : B === "month" ? t.toLocaleDateString("it-IT", { month: "short" }).replace(".", "") : steps > 7 ? (k % 5 === 0 || k === steps - 1 ? String(t.getDate()) : "") : t.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", ""));
  }
  const map = new Map((S.series || []).map((x) => [new Date(x.t).getTime(), x.n]));
  const vals = keys.map((k) => map.get(k) || 0), max = Math.max(1, ...vals);
  const nowKey = (() => { const t = new Date(); if (B === "hour") t.setMinutes(0, 0, 0); else { t.setHours(0, 0, 0, 0); if (B === "month") t.setDate(1); } return t.getTime(); })();
  const bars = $("#sBars");
  bars.classList.toggle("many", steps > 7); bars.style.setProperty("--n", steps);
  bars.innerHTML = vals.map((n, k) => `<div class="${keys[k] === nowKey ? "is-today" : ""}"><b>${steps <= 12 && n ? n : ""}</b><i style="height:${Math.max(3, (n / max) * 80)}px" title="${n}"></i><small>${lab[k]}</small></div>`).join("");

  // percorso fino al brief
  const F = S.funnel || {};
  const rows = [["Visitano il sito", F.visits], ["Arrivano ai Lavori", F.works], ["Aprono un video", F.played], ["Iniziano la chat", F.chat], ["Lasciano i contatti", F.contact], ["Inviano il brief", F.brief]];
  $("#sFunnel").innerHTML = rows.map(([l, n]) => `<li><i style="width:${V ? ((n || 0) / V) * 100 : 0}%"></i><span>${l}</span><b>${n || 0}<small>${pct(n || 0, V)}</small></b></li>`).join("");

  const list = (rows, icon = () => "", name = (k) => k) => {
    const mx = Math.max(1, ...rows.map((r) => r.n));
    return rows.map((r) => `<li><span>${icon(r)}</span><span>${esc(name(r))}</span><b>${r.n}</b><span class="meter"><i style="width:${(r.n / mx) * 100}%"></i></span></li>`).join("") || '<li class="muted">Ancora niente in questo periodo.</li>';
  };
  // le fonti uguali (es. due indirizzi di Instagram) si sommano
  const merged = (arr, fn) => { const m = new Map(); (arr || []).forEach((r) => { const k = fn(r); m.set(k, (m.get(k) || 0) + r.n); }); return [...m].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n); };
  $("#sVideos").innerHTML = list(S.videos || [], () => "▶️", (r) => r.k);
  $("#sArtists").innerHTML = list(S.artists || [], () => "🎤", (r) => r.k);
  $("#sPlaces").innerHTML = list(S.places || [], (r) => flag(r.cc), (r) => place(r));
  $("#sRefs").innerHTML = list(merged(S.sources, (r) => source(r.k)), (r) => ({ Instagram: "📸", Google: "🔎", YouTube: "▶️", Facebook: "👥", TikTok: "🎵", WhatsApp: "💬" }[r.k] || "🔗"), (r) => r.k);
  $("#sOs").innerHTML = list(S.os || [], (r) => ({ iPhone: "📱", Android: "📱", iPad: "📱", Mac: "💻", Windows: "💻", Linux: "💻" }[r.k] || "❔"), (r) => (r.k === "?" ? "Sconosciuto" : r.k));
  $("#sBrowsers").innerHTML = list(S.browsers || [], () => "🌐", (r) => (r.k === "Instagram" ? "Dentro Instagram" : r.k === "Facebook" ? "Dentro Facebook" : r.k === "TikTok" ? "Dentro TikTok" : r.k === "?" ? "Sconosciuto" : r.k));
  $("#sLangs").innerHTML = list(merged(S.langs, (r) => (r.k || "?").split("-")[0]), () => "🗣", (r) => (r.k === "?" ? "Sconosciuta" : langIt(r.k)));
  $("#sUpd").textContent = "rsproduction.it in diretta · aggiornato " + new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

async function refreshStats() { await Promise.all([loadLive(), loadStats()]); renderLive(); renderStats(); }

async function openStats() {
  show("stats"); window.scrollTo(0, 0);
  await refreshStats();
  if (!DEMO && !statsChan) {
    let t = null;
    const later = () => { clearTimeout(t); t = setTimeout(async () => { if ($("#stats").hidden) return; await loadLive(); renderLive(); }, 800); };
    statsChan = sb.channel("visits")
      .on("postgres_changes", { event: "*", schema: "public", table: "visits" }, later)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "visit_events" }, later)
      .subscribe();
  }
  clearInterval(statsTimer);
  statsTimer = setInterval(async () => { if ($("#stats").hidden) return; renderLive(); }, 10000);
}
$("#sPeriod").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  period = b.dataset.p;
  $("#sPeriod").querySelectorAll("button").forEach((x) => x.classList.toggle("is-on", x === b));
  await loadStats(); renderStats();
});

// ─────────────────────────────────────────────────────────────
//  CANDIDATURE "LAVORA CON NOI"
// ─────────────────────────────────────────────────────────────
let apps = [], tFilter = "tutte", tOldFirst = localStorage.getItem("rs_team_order") !== "new", tRole = "", curApp = null, tNoteTimer = null;
const A_STATUSES = [["nuova", "Nuova"], ["contattato", "Contattato"], ["colloquio", "Colloquio / prova"], ["team", "Nel team"], ["scartata", "Scartata"]];
const aLabel = (s) => (A_STATUSES.find(([k]) => k === s) || [, s])[1];
const T_TABS = [["tutte", "Tutti", () => true], ["attive", "Da gestire", (a) => ["nuova", "contattato", "colloquio"].includes(a.status)], ["nuova", "Nuove", (a) => a.status === "nuova"], ["team", "Nel team", (a) => a.status === "team"], ["scartata", "Scartate", (a) => a.status === "scartata"]];
const fullName = (a) => `${a.first_name} ${a.last_name}`;
const waNum = (p) => (p ? p.replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^(?!\+)/, "+39").replace("+", "") : "");

const demoApps = () => [
  { id: "a1", created_at: new Date(Date.now() - 25 * 6e4).toISOString(), status: "nuova", notes: "", first_name: "Luca", last_name: "Esposito", instagram: "@luca.vfx", email: "luca@example.com", phone: "+39 333 0000000", city: "Napoli", roles: ["VFX artist", "3D artist"], experience: "3–5 anni", availability: ["Napoli", "Trasferte in Italia"], portfolio: "https://vimeo.com/esempio", message: "Lavoro in Blender e After Effects, ho fatto VFX per videoclip rap." },
  { id: "a2", created_at: new Date(Date.now() - 30 * 36e5).toISOString(), status: "contattato", notes: "Sentito il 2/12, disponibile da gennaio.", first_name: "Sara", last_name: "Romano", instagram: "@sara.dop", email: "sara@example.com", phone: "", city: "Milano", roles: ["Operatore camera", "Assistente camera"], experience: "1–3 anni", availability: ["Milano"], portfolio: null, message: null },
];

async function loadApps() {
  if (DEMO) return;
  // tutti i candidati, senza limite: si caricano a blocchi da 1000
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("applications").select("*").order("created_at", { ascending: true }).order("id").range(from, from + 999);
    if (error) { toast("Candidature non aggiornate, riprova"); return; }
    all.push(...data);
    if (data.length < 1000) break;
  }
  apps = all;
  teamBadge();
}
function teamBadge() { const n = apps.filter((a) => a.status === "nuova").length; const el = $("#teamBadge"); el.textContent = n; el.hidden = !n; }

function renderTeam() {
  const nNew = apps.filter((a) => a.status === "nuova").length;
  $("#tCount").textContent = nNew ? `${nNew} ${nNew === 1 ? "nuova candidatura" : "nuove candidature"}` : `${apps.length} candidature in totale`;
  $("#tTabs").innerHTML = T_TABS.map(([k, l, f]) => { const n = apps.filter(f).length; return `<button class="${k === tFilter ? "is-on" : ""}" data-k="${k}">${l}${n ? `<b>${n}</b>` : ""}</button>`; }).join("");
  const base = apps.filter(T_TABS.find(([k]) => k === tFilter)[2]);
  const roles = [...new Set(base.flatMap((a) => a.roles || []))].sort();
  if (tRole && !roles.includes(tRole)) tRole = "";
  $("#tRoles").innerHTML = roles.length > 1 ? [`<button class="${!tRole ? "is-on" : ""}" data-r="">Tutti i ruoli</button>`, ...roles.map((r) => `<button class="${r === tRole ? "is-on" : ""}" data-r="${esc(r)}">${esc(r)}</button>`)].join("") : "";
  const list = base.filter((a) => !tRole || (a.roles || []).includes(tRole)).sort((a, b) => (tOldFirst ? 1 : -1) * (new Date(a.created_at) - new Date(b.created_at)));
  $("#tOrder").textContent = tOldFirst ? "Dal più vecchio al più nuovo ⇅" : "Dal più nuovo al più vecchio ⇅";
  $("#tCards").innerHTML = list.map((a) => `
    <li><button class="card ${a.status === "nuova" ? "is-new" : ""}" data-id="${a.id}">
      <div class="card__row"><span class="card__who">${esc(fullName(a))}</span><span class="pill pill--${a.status}">${aLabel(a.status)}</span></div>
      <div class="card__roles">${(a.roles || []).map((r) => `<span>${esc(r)}</span>`).join("")}</div>
      <div class="card__meta">${esc(a.city)}${a.experience ? " · " + esc(a.experience) : ""} · ${when(a.created_at)}</div>
    </button></li>`).join("");
  $("#tEmpty").hidden = list.length > 0;
  teamBadge();
}
async function openTeam() { show("team"); window.scrollTo(0, 0); await loadApps(); renderTeam(); }
$("#tTabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; tFilter = b.dataset.k; renderTeam(); });
$("#tRoles").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; tRole = b.dataset.r; renderTeam(); });
$("#tCards").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) openApp(c.dataset.id); });

function openApp(id) {
  const a = apps.find((x) => x.id === id); if (!a) return openTeam();
  curApp = a; history.replaceState(null, "", "#c-" + id);
  show("teamDetail"); window.scrollTo(0, 0);
  $("#tDate").textContent = new Date(a.created_at).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  $("#tRolesTxt").textContent = (a.roles || []).join(" · ");
  $("#tName").textContent = fullName(a);
  $("#tWhere").textContent = [a.city, a.email, a.phone, a.instagram].filter(Boolean).join(" · ");
  const msg = encodeURIComponent(`Ciao ${a.first_name}, sono Riccardo di RSPRODUCTION. Ho visto la tua candidatura come ${(a.roles || [])[0] || "creativo"}, `);
  const wa = waNum(a.phone);
  $("#tActions").innerHTML = [
    wa && `<a class="is-main" href="https://wa.me/${wa}?text=${msg}"><span>💬</span>WhatsApp</a>`,
    a.phone && `<a href="tel:${esc(a.phone.replace(/\s/g, ""))}"><span>📞</span>Chiama</a>`,
    `<a href="mailto:${esc(a.email)}?subject=${encodeURIComponent("RSPRODUCTION · la tua candidatura")}&body=${msg}"><span>✉️</span>Email</a>`,
    a.instagram && `<a href="https://instagram.com/${esc(a.instagram.replace(/^@/, ""))}" target="_blank" rel="noopener"><span>📷</span>Instagram</a>`,
    a.portfolio && `<a href="${esc(a.portfolio)}" target="_blank" rel="noopener"><span>🎬</span>Showreel</a>`,
  ].filter(Boolean).join("");
  $("#tStatus").innerHTML = A_STATUSES.map(([k, l]) => `<button data-s="${k}" class="${k === a.status ? "is-on" : ""}">${l}</button>`).join("");
  const rows = [["Ruoli", (a.roles || []).join(", ")], ["Città", a.city], ["Esperienza", a.experience], ["Disponibile per", (a.availability || []).join(", ")], ["Showreel / portfolio", a.portfolio], ["Email", a.email], ["Telefono", a.phone], ["Instagram", a.instagram], ["Su di sé", a.message]].filter(([, v]) => v);
  $("#tAnswers").innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${linkify(v)}</dd></div>`).join("");
  $("#tNotes").value = a.notes || "";
  $("#tSaved").textContent = "";
}
async function updateApp(fields) {
  Object.assign(curApp, fields);
  if (DEMO) return true;
  const { error } = await sb.from("applications").update(fields).eq("id", curApp.id);
  if (error) { toast("Non salvato, riprova"); return false; }
  return true;
}
$("#tStatus").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b || !curApp) return;
  if (await updateApp({ status: b.dataset.s })) { $("#tStatus").querySelectorAll("button").forEach((x) => x.classList.toggle("is-on", x === b)); toast(aLabel(b.dataset.s)); teamBadge(); }
});
$("#tNotes").addEventListener("input", () => {
  $("#tSaved").textContent = "…"; clearTimeout(tNoteTimer);
  tNoteTimer = setTimeout(async () => { if (await updateApp({ notes: $("#tNotes").value })) $("#tSaved").textContent = "salvato"; }, 700);
});
$("#tBack").addEventListener("click", () => { history.replaceState(null, "", location.pathname + location.search); openTeam(); });
// I candidati non si cancellano dall'app: chi non serve si mette in "Scartata" e resta in "Tutti".
$("#tOrder").addEventListener("click", () => { tOldFirst = !tOldFirst; localStorage.setItem("rs_team_order", tOldFirst ? "old" : "new"); renderTeam(); });


// ─────────────────────────────────────────────────────────────
//  PREVENTIVI: listino della tua app "Quote Builder", PDF e WhatsApp
//  tabella "quotes" (un preventivo per riga) + "quote_settings" (dati aziendali)
// ─────────────────────────────────────────────────────────────
const Q_STATUSES = [["bozza", "Bozza"], ["inviato", "Inviato"], ["accettato", "Accettato"], ["rifiutato", "Rifiutato"]];
const qLabel = (s) => (Q_STATUSES.find(([k]) => k === s) || [, s])[1];
const Q_TABS = [["tutti", "Tutti", () => true], ["bozza", "Bozze", (q) => q.status === "bozza"], ["inviato", "Inviati", (q) => q.status === "inviato"], ["accettato", "Accettati", (q) => q.status === "accettato"], ["rifiutato", "Rifiutati", (q) => q.status === "rifiutato"]];
const UNITS = [["fisso", "forfait"], ["giorno", "al giorno"], ["unita", "a pezzo"], ["ora", "all'ora"]];
const UNIT_SHORT = { fisso: "", giorno: "/giorno", unita: "/pz", ora: "/ora" };
const SECTION = { team: "Troupe", attrezzatura: "Attrezzatura", post: "Post-produzione", extra: "Extra" };
const SVC = new Map(SERVICES.map((s) => [s.id, s]));
const r2 = (n) => Math.round((+n || 0) * 100) / 100;
// 1.200 € / 1.250,50 € (con il punto delle migliaia anche sotto i 10.000)
const eur = (n) => { const v = r2(n), [i, d] = Math.abs(v).toFixed(v % 1 ? 2 : 0).split("."); return (v < 0 ? "−" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (d ? "," + d : "") + " €"; };
const uid = () => Math.random().toString(36).slice(2, 10);
const timed = (l) => l.unit === "giorno" || l.unit === "ora";
const lineTot = (l) => r2((+l.price || 0) * (+l.qty || 0) * (timed(l) ? (+l.days || 0) : 1));
const QSET0 = {
  companyName: "RSPRODUCTION", tagline: "Casa di produzione", address: "", vatNumber: "", taxCode: "",
  email: "info@rsproduction.it", phone: "", website: "rsproduction.it", iban: "",
  deposit: 50, revisions: 2, urgency: 25, validity: 30,
  delivery: "7–14 giorni lavorativi dalla data di ripresa",
  payment: "Acconto alla conferma del preventivo, saldo alla consegna del materiale finale. Pagamento tramite bonifico bancario.",
  footer: "Eventuali modifiche al progetto successive all'accettazione potranno comportare una revisione del preventivo.",
};
const TYPE_MAP = [[/videoclip|music/i, "official-video"], [/fashion/i, "fashion-film"], [/pubblicit|spot|adv|campagna/i, "spot"], [/reel|tiktok/i, "reel"], [/one.?take/i, "one-take"], [/foto|shooting/i, "shooting"], [/evento|aftermovie/i, "evento"], [/aziend/i, "aziendale"], [/corto/i, "cortometraggio"], [/document/i, "documentario"], [/live/i, "live"], [/lyric/i, "lyrics"], [/backstage/i, "backstage"]];
let quotes = [], qFilter = "tutti", qCur = null, qDirty = false, qSet = { ...QSET0 };

function calc(d) {
  const sub = r2(d.lines.reduce((s, l) => s + lineTot(l), 0));
  const disc = r2(Math.min(sub, sub * (+d.discPct || 0) / 100 + (+d.discEur || 0)));
  const net = r2(sub - disc);
  const urg = d.urgency ? r2(net * (+d.urgPct || 0) / 100) : 0;
  const taxable = r2(net + urg);
  const iva = d.iva ? r2(taxable * .22) : 0, rit = d.rit ? r2(taxable * .2) : 0;
  const total = r2(taxable + iva - rit), dep = r2(total * (+d.deposit || 0) / 100);
  return { sub, disc, urg, iva, rit, total, dep, bal: r2(total - dep) };
}
const sumRows = (d, c) => [
  ["Subtotale", eur(c.sub)], c.disc && ["Sconto", "− " + eur(c.disc)], c.urg && [`Urgenza +${d.urgPct}%`, eur(c.urg)],
  c.iva && ["IVA 22%", eur(c.iva)], c.rit && ["Ritenuta d'acconto 20%", "− " + eur(c.rit)], ["Totale", eur(c.total), "is-tot"],
  +d.deposit > 0 && [`Acconto ${d.deposit}% alla conferma`, eur(c.dep)], +d.deposit > 0 && ["Saldo alla consegna", eur(c.bal)],
].filter(Boolean).map(([k, v, cls]) => `<div class="${cls || ""}"><span>${k}</span><b>${v}</b></div>`).join("");

async function loadQuotes() {
  if (DEMO) return;
  const [q, s] = await Promise.all([
    sb.from("quotes").select("*").order("created_at", { ascending: false }).limit(500),
    sb.from("quote_settings").select("data").eq("id", 1).maybeSingle(),
  ]);
  if (q.error) return toast("Errore nel caricamento dei preventivi");
  quotes = q.data;
  if (s.data?.data) qSet = { ...QSET0, ...s.data.data };
}

function renderQuotes() {
  $("#qTabs").innerHTML = Q_TABS.map(([k, l, f]) => `<button data-k="${k}" class="${k === qFilter ? "is-on" : ""}">${l}<b>${quotes.filter(f).length}</b></button>`).join("");
  const list = quotes.filter(Q_TABS.find((t) => t[0] === qFilter)[2]);
  $("#qCards").innerHTML = list.map((q) => `
    <li><button class="card" data-id="${q.id}">
      <div class="card__row"><span class="card__who">${esc(q.data?.company || q.client_name || "Senza cliente")}</span><span class="qbadge qbadge--${q.status}">${qLabel(q.status)}</span></div>
      <div class="card__meta">${esc(q.code)}${q.title ? " · " + esc(q.title) : ""}</div>
      <div class="card__row"><span class="card__meta">${when(q.updated_at || q.created_at)}</span><b class="qtot">${eur(q.total)}</b></div>
    </button></li>`).join("");
  $("#qEmpty").hidden = list.length > 0;
  const acc = quotes.filter((q) => q.status === "accettato").reduce((s, q) => s + +q.total, 0);
  const open = quotes.filter((q) => q.status === "inviato").reduce((s, q) => s + +q.total, 0);
  $("#qCount").textContent = quotes.length ? `Accettati ${eur(acc)} · in attesa ${eur(open)}` : "Crea il primo preventivo";
}
async function openQuotes() { show("quotes"); window.scrollTo(0, 0); await loadQuotes(); renderQuotes(); }

const nextCode = () => {
  const y = new Date().getFullYear(), re = new RegExp(`^RS-${y}-(\\d+)$`);
  const n = quotes.map((q) => +((q.code.match(re) || [])[1] || 0));
  return `RS-${y}-${String(Math.max(0, ...n) + 1).padStart(3, "0")}`;
};

function newQuote(b = null) {
  const story = b ? ((b.answers || []).find(([k]) => /di cosa parla/i.test(k)) || [])[1] || "" : "";
  const prod = b ? (TYPE_MAP.find(([re]) => re.test(b.type || "")) || [])[1] || null : null;
  return {
    id: null, code: nextCode(), status: "bozza", brief_id: b?.id || null, client_name: b?.contact_name || "",
    title: "", total: 0, created_at: new Date().toISOString(),
    data: { company: b?.who || "", email: b?.email || "", phone: b?.phone || "", description: story, prod, lines: [],
      discPct: 0, discEur: 0, urgency: false, urgPct: qSet.urgency, iva: false, rit: false,
      deposit: qSet.deposit, revisions: qSet.revisions, delivery: qSet.delivery, payment: qSet.payment, validity: qSet.validity, notes: "" },
  };
}

function openQuote(q) {
  qCur = JSON.parse(JSON.stringify(q)); qDirty = false; qAllProds = false;
  show("quoteForm"); window.scrollTo(0, 0);
  $("#qCode").textContent = qCur.code;
  $("#qDel").hidden = !qCur.id; $("#qDup").hidden = !qCur.id;
  $$q("[data-f]").forEach((el) => (el.value = qCur[el.dataset.f] ?? ""));
  $$q("[data-d]").forEach((el) => { const v = qCur.data[el.dataset.d]; el.type === "checkbox" ? (el.checked = !!v) : (el.value = v ?? ""); });
  $("#qUrgPct").textContent = qCur.data.urgPct;
  document.querySelector(".qmore").open = false;
  if (!qCur.title) autoTitle();
  renderQStatus(); renderProds(); renderExtras(); renderLines(); renderSum();
}
const $$q = (s) => [...document.querySelectorAll("#qForm " + s)];
const renderQStatus = () => { $("#qStatus").innerHTML = Q_STATUSES.map(([k, l]) => `<button type="button" data-s="${k}" class="${k === qCur.status ? "is-on" : ""}">${l}</button>`).join(""); };

// i tipi che usi di più in vista, gli altri sotto "Altro"
const MAIN_PRODS = ["official-video", "reel", "one-take", "shooting", "fashion-film", "spot"];
const PROD_NAME = { "official-video": "Videoclip", reel: "Reel", "one-take": "One Take", shooting: "Shooting foto", "fashion-film": "Fashion film", spot: "Spot" };
const prodName = (p) => PROD_NAME[p.id] || p.n;
const EXTRAS = ["pilota-drone", "operatore-fpv", "operatore-vhs", "vfx", "color-grading", "montaggio", "fotografo-backstage", "bts-videomaker", "export-916", "teaser", "revisioni-extra", "trasferte"];
let qAllProds = false;

function renderProds() {
  const d = qCur.data, list = PRODUCTIONS.filter((p) => qAllProds || MAIN_PRODS.includes(p.id) || p.id === d.prod);
  $("#qProds").innerHTML = list.map((p) => `<button type="button" data-p="${p.id}" class="${p.id === d.prod ? "is-on" : ""}">${esc(prodName(p))}</button>`).join("") +
    (qAllProds ? "" : `<button type="button" data-more>Altro…</button>`);
  const p = PRODUCTIONS.find((x) => x.id === d.prod), main = d.lines.find((l) => l.main);
  $("#qVariants").innerHTML = p ? p.v.map((v) => `
    <button type="button" class="qvar ${main?.vid === v.id ? "is-on" : ""}" data-v="${v.id}">
      <span class="qvar__h"><b>${p.v.length > 1 ? esc(v.n) : esc(prodName(p))}</b><b>${v.p ? eur(v.p) : "da definire"}</b></span>
      ${v.d ? `<small>${esc(v.d)}</small>` : ""}
    </button>`).join("") : "";
}
function renderExtras() {
  const d = qCur.data, p = PRODUCTIONS.find((x) => x.id === d.prod), main = d.lines.find((l) => l.main);
  const inc = new Set(main?.inc || []);
  const ids = [...new Set([...(p?.sug || []), ...EXTRAS])].filter((id) => SVC.has(id) && !inc.has(id));
  const has = new Set(d.lines.map((l) => l.sid));
  $("#qExtras").innerHTML = ids.map((id) => { const s = SVC.get(id); return `<button type="button" data-x="${id}" class="${has.has(id) ? "is-on" : ""}">${esc(s.n)} <i>${eur(s.p)}</i></button>`; }).join("");
}
function renderLines() {
  const L = qCur.data.lines;
  $("#qLines").innerHTML = L.length ? L.map((l, i) => `
    <li class="qline" data-i="${i}">
      <span class="qline__name">${esc(l.name)}${timed(l) ? `<span class="qdays"><button type="button" data-act="d-">−</button>${l.days} ${l.unit === "giorno" ? (+l.days === 1 ? "giorno" : "giorni") : "ore"}<button type="button" data-act="d+">+</button></span>` : ""}</span>
      <label class="qline__price"><input data-l="price" type="number" inputmode="decimal" min="0" value="${l.price}" aria-label="Prezzo" />€</label>
      <button type="button" class="qline__x" data-act="rm" aria-label="Togli">✕</button>
    </li>`).join("") : `<li class="muted qline--empty">Scegli cosa fai qui sopra.</li>`;
}
function renderSum() {
  const d = qCur.data, c = calc(d);
  qCur.total = c.total;
  $("#qSum").innerHTML = sumRows(d, c);
  $("#qTotBar").textContent = eur(c.total);
}

// salvataggio automatico (niente tasto Salva)
let qSaveT = null;
const touch = () => {
  qDirty = true; renderSum();
  clearTimeout(qSaveT);
  qSaveT = setTimeout(() => { if (qCur && (qCur.data.lines.length || qCur.data.company || qCur.client_name)) saveQuote(true).then((ok) => ok && ($("#qCode").textContent = qCur.code + " · salvato")); }, 900);
};
const autoTitle = () => { const p = PRODUCTIONS.find((x) => x.id === qCur.data.prod); if (!qCur.titleTouched) { qCur.title = [p && prodName(p), qCur.data.company].filter(Boolean).join(" — "); const el = $$q('[data-f="title"]')[0]; if (el) el.value = qCur.title; } };
const addLine = (l) => { qCur.data.lines.push({ id: uid(), qty: 1, days: 1, desc: "", ...l }); renderLines(); renderExtras(); touch(); };
const addService = (s) => addLine({ sid: s.id, name: s.n, unit: s.u, price: s.p });

$("#qForm").addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.f) { qCur[el.dataset.f] = el.value; if (el.dataset.f === "title") qCur.titleTouched = true; return touch(); }
  if (el.dataset.d) {
    const k = el.dataset.d;
    qCur.data[k] = el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? 0 : +el.value) : el.value;
    if (k === "company") autoTitle();
    return touch();
  }
  if (el.dataset.l) { const l = qCur.data.lines[+el.closest(".qline").dataset.i]; l.price = el.value === "" ? 0 : +el.value; touch(); }
});
$("#qForm").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = qCur.data, li = b.closest(".qline"), l = li && d.lines[+li.dataset.i];
  if (b.dataset.act === "rm") { d.lines.splice(+li.dataset.i, 1); renderLines(); renderProds(); renderExtras(); return touch(); }
  if (b.dataset.act === "d+" || b.dataset.act === "d-") { l.days = Math.max(1, (+l.days || 1) + (b.dataset.act === "d+" ? 1 : -1)); renderLines(); return touch(); }
  if (b.parentElement.id === "qStatus") return setQStatus(b.dataset.s);
  if (b.hasAttribute("data-more")) { qAllProds = true; return renderProds(); }
  if (b.dataset.p) { d.prod = b.dataset.p; autoTitle(); renderProds(); renderExtras(); const p = PRODUCTIONS.find((x) => x.id === d.prod); if (p.v.length === 1) $(`[data-v="${p.v[0].id}"]`).click(); return; }
  if (b.dataset.v) {
    // la produzione scelta è UNA voce principale: se ne scegli un'altra la sostituisce
    const p = PRODUCTIONS.find((x) => x.id === d.prod), v = p.v.find((x) => x.id === b.dataset.v);
    const inc = v.inc.map((id) => SVC.get(id)?.n).filter(Boolean).join(", ");
    d.lines = d.lines.filter((x) => !x.main);
    d.lines.unshift({ id: uid(), main: true, vid: v.id, inc: v.inc, qty: 1, days: 1, unit: "fisso", price: v.p,
      name: p.v.length > 1 ? `${prodName(p)} — ${v.n}` : prodName(p), desc: [v.d, inc && "Include: " + inc].filter(Boolean).join(" ") });
    renderProds(); renderExtras(); renderLines(); return touch();
  }
  if (b.dataset.x) {
    const i = d.lines.findIndex((x) => x.sid === b.dataset.x);
    if (i >= 0) { d.lines.splice(i, 1); renderLines(); renderExtras(); return touch(); }
    return addService(SVC.get(b.dataset.x));
  }
});

async function saveQuote(silent = false) {
  const row = { code: qCur.code, status: qCur.status, brief_id: qCur.brief_id, client_name: qCur.client_name, title: qCur.title, total: calc(qCur.data).total, data: qCur.data, updated_at: new Date().toISOString() };
  if (DEMO) { if (!qCur.id) qCur.id = "q" + Date.now(); Object.assign(qCur, row); }
  else {
    const res = qCur.id ? await sb.from("quotes").update(row).eq("id", qCur.id).select().single() : await sb.from("quotes").insert(row).select().single();
    if (res.error) { toast("Non salvato, riprova"); return false; }
    Object.assign(qCur, res.data);
  }
  const i = quotes.findIndex((q) => q.id === qCur.id), copy = JSON.parse(JSON.stringify(qCur));
  i >= 0 ? (quotes[i] = copy) : quotes.unshift(copy);
  qDirty = false; $("#qDel").hidden = false; $("#qDup").hidden = false;
  if (!silent) toast("Salvato ✓");
  return true;
}

async function setQStatus(s) {
  qCur.status = s; renderQStatus();
  if (!(await saveQuote(true))) return;
  toast(qLabel(s));
  // preventivo inviato / accettato → aggiorna anche lo stato del brief collegato
  const b = briefs.find((x) => x.id === qCur.brief_id);
  const to = s === "inviato" ? "preventivo" : s === "accettato" ? "confermato" : null;
  if (b && to && ["nuovo", "trattativa", "preventivo"].includes(b.status) && b.status !== to) {
    b.status = to;
    if (!DEMO) await sb.from("briefs").update({ status: to }).eq("id", b.id);
  }
}

function printQuote() {
  const q = qCur, d = q.data, c = calc(d), s = qSet;
  const date = new Date(q.created_at || Date.now()), until = new Date(date.getTime() + (+d.validity || 30) * 864e5);
  const qtyTxt = (l) => l.unit === "fisso" ? (+l.qty === 1 ? "forfait" : `${l.qty} ×`) : l.unit === "unita" ? `${l.qty} pz` : `${+l.qty !== 1 ? l.qty + " × " : ""}${l.days} ${l.unit === "giorno" ? (+l.days === 1 ? "giorno" : "giorni") : (+l.days === 1 ? "ora" : "ore")}`;
  const contacts = [s.address, s.vatNumber && "P.IVA " + s.vatNumber, s.taxCode && "C.F. " + s.taxCode, s.email, s.phone, s.website].filter(Boolean).map(esc).join(" · ");
  $("#qPrint").innerHTML = `
    <div class="qp">
      <header class="qp__head">
        <div><div class="qp__brand">${esc(s.companyName)}</div><div class="qp__tag">${esc(s.tagline)}</div></div>
        <div class="qp__meta"><b>Preventivo</b><span>${esc(q.code)}</span><span>${date.toLocaleDateString("it-IT")}</span><span>Valido fino al ${until.toLocaleDateString("it-IT")}</span></div>
      </header>
      <section class="qp__to"><small>Per</small><b>${esc(q.client_name || d.company)}</b>${d.company && q.client_name ? `<span>${esc(d.company)}</span>` : ""}<span>${[d.email, d.phone].filter(Boolean).map(esc).join(" · ")}</span></section>
      <h1 class="qp__title">${esc(q.title)}</h1>
      ${d.description ? `<p class="qp__desc">${esc(d.description)}</p>` : ""}
      <table class="qp__tab">
        <thead><tr><th>Voce</th><th>Quantità</th><th>Prezzo</th><th>Totale</th></tr></thead>
        <tbody>${d.lines.map((l) => `<tr><td><b>${esc(l.name)}</b>${l.desc ? `<small>${esc(l.desc)}</small>` : ""}</td><td>${qtyTxt(l)}</td><td>${eur(l.price)}${UNIT_SHORT[l.unit]}</td><td>${eur(lineTot(l))}</td></tr>`).join("")}</tbody>
      </table>
      <div class="qp__sum">${sumRows(d, c)}</div>
      <div class="qp__cond">
        <div><small>Tempi di consegna</small>${esc(d.delivery)}</div>
        <div><small>Revisioni</small>${d.revisions} ${+d.revisions === 1 ? "revisione inclusa" : "revisioni incluse"}. Ulteriori revisioni quotate a parte.</div>
        <div><small>Pagamento</small>${esc(d.payment)}${s.iban ? `<br />IBAN ${esc(s.iban)}` : ""}</div>
        ${d.notes ? `<div><small>Note</small>${esc(d.notes)}</div>` : ""}
      </div>
      <div class="qp__sign"><div><small>Per ${esc(s.companyName)}</small><i></i></div><div><small>Per accettazione (data e firma)</small><i></i></div></div>
      <footer class="qp__foot">${esc(s.footer)}${contacts ? `<br />${esc(s.companyName)} · ${contacts}` : ""}</footer>
    </div>`;
  const t = document.title;
  document.title = `Preventivo ${q.code} ${q.data.company || q.client_name}`.trim();
  window.print();
  setTimeout(() => (document.title = t), 1500);
}

function waQuote() {
  const q = qCur, d = q.data, c = calc(d), first = (q.client_name || "").split(" ")[0];
  const txt = [
    `Ciao${first ? " " + first : ""}, ecco il preventivo ${q.code}${q.title ? " per " + q.title : ""}:`, "",
    ...d.lines.map((l) => `• ${l.name} — ${eur(lineTot(l))}`), "",
    c.disc ? `Sconto: −${eur(c.disc)}` : "", c.urg ? `Urgenza: ${eur(c.urg)}` : "", c.iva ? `IVA 22%: ${eur(c.iva)}` : "",
    `Totale: ${eur(c.total)}`, +d.deposit > 0 ? `Acconto ${d.deposit}% alla conferma: ${eur(c.dep)}` : "", "",
    `${d.revisions} revisioni incluse · consegna ${d.delivery}.`, "Riccardo — RSPRODUCTION",
  ].filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n");
  window.open(`https://wa.me/${waNum(d.phone)}?text=${encodeURIComponent(txt)}`, "_blank");
}

// listino: pacchetti + tutte le voci, con ricerca
function renderPick() {
  const term = $("#qSearch").value.trim().toLowerCase();
  const hit = (t) => !term || t.toLowerCase().includes(term);
  const packs = PACKS.filter((p) => hit(p.n + " " + p.d));
  let html = packs.length ? `<h3>Pacchetti</h3>` + packs.map((p) => `<button type="button" class="qpi" data-pack="${p.id}"><span><b>${esc(p.n)}</b><small>${esc(p.d)}</small></span><i>${eur(p.p)}${UNIT_SHORT[p.u]}</i></button>`).join("") : "";
  let group = "";
  for (const s of SERVICES) {
    if (!hit(s.n + " " + s.g + " " + SECTION[s.s])) continue;
    const g = `${SECTION[s.s]} · ${s.g}`;
    if (g !== group) { html += `<h3>${esc(g)}</h3>`; group = g; }
    html += `<button type="button" class="qpi" data-svc="${s.id}"><span><b>${esc(s.n)}</b></span><i>${s.from ? "da " : ""}${eur(s.p)}${UNIT_SHORT[s.u]}</i></button>`;
  }
  $("#qPickList").innerHTML = html || `<p class="muted">Niente con "${esc(term)}". Usa "Voce libera".</p>`;
}
$("#qAdd").addEventListener("click", () => { $("#qSearch").value = ""; renderPick(); $("#qPick").showModal(); });
$("#qSearch").addEventListener("input", renderPick);
$("#qPickClose").addEventListener("click", () => $("#qPick").close());
$("#qPick").addEventListener("click", (e) => {
  if (e.target.id === "qPick") return $("#qPick").close();
  const b = e.target.closest(".qpi"); if (!b) return;
  if (b.dataset.svc) addService(SVC.get(b.dataset.svc));
  else { const p = PACKS.find((x) => x.id === b.dataset.pack); addLine({ name: p.n, desc: [p.d, "Include: " + p.inc.map((id) => SVC.get(id)?.n).filter(Boolean).join(", ")].join(" "), unit: p.u, price: p.p }); }
  b.classList.add("is-added"); toast("Aggiunto ✓");
});
$("#qAddFree").addEventListener("click", () => { addLine({ name: "Nuova voce", unit: "fisso", price: 0 }); $("#qLines").lastElementChild.querySelector(".qline__name").select(); });

$("#qPdf").addEventListener("click", async () => { if (qDirty) await saveQuote(true); printQuote(); });
$("#qWa").addEventListener("click", async () => { if (qCur.status === "bozza") await setQStatus("inviato"); else if (qDirty) await saveQuote(true); waQuote(); });
$("#qDup").addEventListener("click", () => { const c = JSON.parse(JSON.stringify(qCur)); Object.assign(c, { id: null, code: nextCode(), status: "bozza", created_at: new Date().toISOString() }); openQuote(c); toast("Copia creata: modificala e salva"); });
$("#qBack").addEventListener("click", async () => {
  clearTimeout(qSaveT);
  if (qDirty && (qCur.data.lines.length || qCur.client_name || qCur.title)) await saveQuote(true);
  const from = qCur.brief_id && current?.id === qCur.brief_id;
  qCur = null; from ? openDetail(current.id) : openQuotes();
});
$("#qDel").addEventListener("click", async () => {
  if (!qCur.id || !confirm(`Eliminare il preventivo ${qCur.code}? Non si può annullare.`)) return;
  if (!DEMO) { const { error } = await sb.from("quotes").delete().eq("id", qCur.id); if (error) return toast("Non eliminato"); }
  quotes = quotes.filter((q) => q.id !== qCur.id); qCur = null; toast("Eliminato"); openQuotes();
});
$("#addQuoteBtn").addEventListener("click", () => openQuote(newQuote()));
$("#qTabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; qFilter = b.dataset.k; renderQuotes(); });
$("#qCards").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) openQuote(quotes.find((q) => q.id === c.dataset.id)); });

// dati aziendali e condizioni predefinite
$("#qSetBtn").addEventListener("click", () => {
  document.querySelectorAll("#qSetForm [data-k]").forEach((el) => (el.value = qSet[el.dataset.k] ?? ""));
  $("#qSetDlg").showModal();
});
$("#qSetClose").addEventListener("click", () => $("#qSetDlg").close());
$("#qSetForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  document.querySelectorAll("#qSetForm [data-k]").forEach((el) => (qSet[el.dataset.k] = el.type === "number" ? +el.value || 0 : el.value.trim()));
  if (!DEMO) { const { error } = await sb.from("quote_settings").upsert({ id: 1, data: qSet }); if (error) return toast("Non salvato, riprova"); }
  $("#qSetDlg").close(); toast("Salvato ✓");
});

// dal brief: crea un preventivo già compilato, o apri quelli esistenti
function briefQuotesHtml(b) {
  const mine = quotes.filter((q) => q.brief_id === b.id);
  return `<button type="button" class="qfrom" data-newq><span>📄</span>${mine.length ? "Nuovo preventivo" : "Crea preventivo"}</button>` +
    mine.map((q) => `<button type="button" class="qfrom qfrom--old" data-q="${q.id}"><span>${esc(q.code)}</span>${eur(q.total)} · ${qLabel(q.status)}</button>`).join("");
}
$("#dQuotes").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || !current) return;
  if (b.dataset.q) return openQuote(quotes.find((q) => q.id === b.dataset.q));
  openQuote(newQuote(current));
});

init();

// ─────────────────────────────────────────────────────────────
//  REEL MAKER: amici con codice e quanti Reel creano / pubblicano
//  (rsproduction.it/reelmaker — tabelle in supabase/reelmaker.sql)
// ─────────────────────────────────────────────────────────────
let friends = [], rEvents = [], rPeriod = "tutto", rCur = null, rChan = null;
const R_PERIODS = [["7", "7 giorni"], ["30", "30 giorni"], ["tutto", "Sempre"]];
const R_KINDS = [["generati", "creati"], ["salvati", "salvati"], ["pubblicati", "pubblicati"]];
const R_URL = "https://rsproduction.it/reelmaker/";
const newCode = () => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = crypto.getRandomValues(new Uint8Array(8)); return [...b].map((x) => A[x % A.length]).join(""); };
const demoFriends = () => [
  { code: "KIANE123", name: "Kiane", active: true, created_at: new Date(Date.now() - 20 * DAY).toISOString(), last_seen: new Date(Date.now() - 3 * 36e5).toISOString() },
  { code: "UGO45678", name: "Ugo", active: true, created_at: new Date(Date.now() - 12 * DAY).toISOString(), last_seen: new Date(Date.now() - DAY).toISOString() },
  { code: "RICC9999", name: "Riccardo", active: true, created_at: new Date(Date.now() - 30 * DAY).toISOString(), last_seen: new Date().toISOString() },
];
const demoREvents = () => [["KIANE123", "generati", 12], ["KIANE123", "pubblicati", 10], ["UGO45678", "generati", 100], ["UGO45678", "salvati", 30], ["RICC9999", "generati", 40], ["RICC9999", "pubblicati", 10]]
  .map(([code, kind, n], i) => ({ id: i, code, kind, n, at: new Date(Date.now() - i * 5 * 36e5).toISOString(), detail: kind === "pubblicati" ? { quando: "bozze", profili: ["RSPRODUCTION"] } : { modo: "video", stile: "urban" } }));

async function loadReel() {
  if (DEMO) { if (!friends.length) { friends = demoFriends(); rEvents = demoREvents(); } return; }
  const [f, e] = await Promise.all([
    sb.from("reel_friends").select("*").order("created_at"),
    sb.from("reel_events").select("id, code, kind, n, detail, at").order("at", { ascending: false }).limit(5000),
  ]);
  if (f.error || e.error) { toast("REEL MAKER: esegui prima supabase/reelmaker.sql"); return; }
  friends = f.data || []; rEvents = e.data || [];
  if (!rChan) rChan = sb.channel("reel-events").on("postgres_changes", { event: "INSERT", schema: "public", table: "reel_events" }, (p) => {
    rEvents.unshift(p.new); const sc = document.querySelector(".screen:not([hidden])")?.id;
    if (sc === "reel") renderReel(); else if (sc === "reelDetail" && rCur?.code === p.new.code) openFriend(rCur.code);
  }).subscribe();
}
function sums(code) {
  const from = rPeriod === "tutto" ? 0 : Date.now() - Number(rPeriod) * DAY, s = { generati: 0, salvati: 0, pubblicati: 0 };
  for (const e of rEvents) if ((!code || e.code === code) && new Date(e.at) >= from && s[e.kind] != null) s[e.kind] += e.n;
  return s;
}
const totHtml = (s) => R_KINDS.map(([k, l]) => `<div><b>${s[k]}</b><span>Reel ${l}</span></div>`).join("");
function renderReel() {
  $("#rTabs").innerHTML = R_PERIODS.map(([k, l]) => `<button class="${k === rPeriod ? "is-on" : ""}" data-p="${k}">${l}</button>`).join("");
  $("#rTot").innerHTML = totHtml(sums());
  const rows = friends.map((f) => ({ f, s: sums(f.code) })).sort((a, b) => b.s.generati + b.s.pubblicati * 3 - (a.s.generati + a.s.pubblicati * 3));
  $("#rCount").textContent = `${friends.filter((f) => f.active).length} amici con accesso`;
  $("#rCards").innerHTML = rows.map(({ f, s }) => `
    <li><button class="card ${f.active ? "" : "is-off"}" data-code="${esc(f.code)}">
      <div class="card__row"><span class="card__who">${esc(f.name)}</span><span class="pill">${f.active ? (f.last_seen ? when(f.last_seen) : "mai entrato") : "disattivato"}</span></div>
      <div class="rnums"><span><b>${s.generati}</b> creati</span><span><b>${s.salvati}</b> salvati</span><span class="pub"><b>${s.pubblicati}</b> pubblicati</span></div>
    </button></li>`).join("");
  $("#rEmpty").hidden = friends.length > 0;
}
async function openReel() { show("reel"); window.scrollTo(0, 0); await loadReel(); renderReel(); }
$("#rTabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; rPeriod = b.dataset.p; renderReel(); });
$("#rCards").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) openFriend(c.dataset.code); });
$("#rBack").addEventListener("click", openReel);

$("#rAdd").addEventListener("click", async () => {
  const name = (prompt("Nome dell'amico (lo vedi solo tu)") || "").trim().slice(0, 60); if (!name) return;
  const row = { code: newCode(), name, active: true };
  if (!DEMO) { const { error } = await sb.from("reel_friends").insert(row); if (error) return toast("Non salvato: esegui supabase/reelmaker.sql"); }
  friends.push({ ...row, created_at: new Date().toISOString(), last_seen: null });
  openFriend(row.code);
});

function openFriend(code) {
  const f = friends.find((x) => x.code === code); if (!f) return openReel();
  rCur = f; show("reelDetail"); window.scrollTo(0, 0);
  $("#rName").textContent = f.name;
  $("#rSeen").textContent = f.last_seen ? "Ultimo accesso " + when(f.last_seen) : "Non ancora entrato";
  const all = rPeriod; rPeriod = "tutto"; $("#rDTot").innerHTML = totHtml(sums(f.code)); rPeriod = all;
  const link = `${R_URL}#c=${f.code}`, msg = encodeURIComponent(`Ciao ${f.name}! Ecco REEL MAKER, l'app per fare i Reel: ${link}\nAprila con Safari e poi Condividi → «Aggiungi alla schermata Home». Il codice è già dentro il link (codice: ${f.code}).`);
  $("#rActions").innerHTML = [
    `<a class="is-main" href="https://wa.me/?text=${msg}"><span>💬</span>Manda link</a>`,
    `<a href="#" data-copy="${esc(link)}"><span>🔗</span>Copia link</a>`,
    `<a href="#" data-copy="${esc(f.code)}"><span>🔑</span>${esc(f.code)}</a>`,
  ].join("");
  $("#rActive").innerHTML = `<button data-a="1" class="${f.active ? "is-on" : ""}">Può entrare</button><button data-a="0" class="${!f.active ? "is-on" : ""}">Bloccato</button>`;
  const ev = rEvents.filter((e) => e.code === f.code).slice(0, 60);
  const what = (e) => {
    const d = e.detail || {}, n = e.n === 1 ? "1 Reel" : `${e.n} Reel`;
    if (e.kind === "pubblicati") return `📤 ${n} su Marimar${d.quando ? " · " + ({ bozze: "bozze", programma: "programmati", migliori: "orari migliori", subito: "subito" }[d.quando] || d.quando) : ""}${d.profili?.length ? " · " + d.profili.join(", ") : ""}`;
    if (e.kind === "salvati") return `💾 ${n} salvati sul telefono`;
    return `✨ ${n} creati${d.modo === "montaggio" ? " (montaggio)" : ""}`;
  };
  $("#rEvents").innerHTML = ev.length ? ev.map((e) => `<li>${esc(what(e))}<span>${when(e.at)}</span></li>`).join("") : `<li class="muted">Ancora niente.</li>`;
}
$("#rActions").addEventListener("click", async (e) => {
  const a = e.target.closest("[data-copy]"); if (!a) return; e.preventDefault();
  try { await navigator.clipboard.writeText(a.dataset.copy); toast("Copiato"); } catch { prompt("Copia:", a.dataset.copy); }
});
$("#rActive").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b || !rCur) return;
  const active = b.dataset.a === "1"; if (active === rCur.active) return;
  if (!DEMO) { const { error } = await sb.from("reel_friends").update({ active }).eq("code", rCur.code); if (error) return toast("Non salvato, riprova"); }
  rCur.active = active; toast(active ? `${rCur.name} può di nuovo entrare` : `${rCur.name} è bloccato`); openFriend(rCur.code);
});
$("#rDel").addEventListener("click", async () => {
  if (!rCur || !confirm(`Eliminare ${rCur.name} e tutti i suoi numeri? Non potrà più entrare.`)) return;
  if (!DEMO) { const { error } = await sb.from("reel_friends").delete().eq("code", rCur.code); if (error) return toast("Non eliminato"); }
  friends = friends.filter((f) => f !== rCur); rEvents = rEvents.filter((e) => e.code !== rCur.code); rCur = null; openReel();
});
