import { CONFIG } from "./config.js?v=1";

const $ = (s) => document.querySelector(s);
const show = (id) => {
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
  const bar = document.getElementById("bottombar");
  bar.hidden = !["list", "works", "stats", "team"].includes(id);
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
  ({ works: openWorks, stats: openStats, team: openTeam })[b.dataset.go]?.() ?? openList();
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

init();
