import { CONFIG } from "./config.js?v=1";

const $ = (s) => document.querySelector(s);
const show = (id) => {
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
  const bar = document.getElementById("bottombar");
  bar.hidden = !["list", "works", "stats"].includes(id);
  bar.querySelectorAll("button").forEach((b) => b.classList.toggle("is-on", b.dataset.go === id));
};
const toast = (t) => { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2200); };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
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
  if (DEMO) { user = { email: "demo" }; briefs = demoData(); return openList(); }
  localStorage.setItem("rs_notrack", "1"); // su questo dispositivo le tue visite al sito non si contano
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey) return show("setup");
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  if (!user) { show("login"); $("#loginEmail").value = CONFIG.ownerEmail; return; }
  await load();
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
  document.addEventListener("visibilitychange", async () => { if (!document.hidden) { await load(); render(); } });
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
      <div class="card__row"><span class="card__who">${esc(b.who)}</span><span class="pill pill--${b.status}">${statusLabel(b.status)}</span></div>
      <div class="card__meta">${esc(b.type)} · ${esc(b.contact_name)}${b.budget ? " · " + esc(b.budget) : ""}</div>
      <div class="card__meta">${when(b.created_at)}</div>
    </button></li>`).join("");
  $("#empty").hidden = list.length > 0;
  if (navigator.setAppBadge) nNew ? navigator.setAppBadge(nNew).catch(() => {}) : navigator.clearAppBadge?.().catch(() => {});
}

function openList() {
  current = null; show("list"); render(); notifUi();
  const id = location.hash.slice(1); if (id) openDetail(id);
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
  $("#dAnswers").innerHTML = (b.answers || []).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${linkify(v)}</dd></div>`).join("");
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
  ({ works: openWorks, stats: openStats })[b.dataset.go]?.() ?? openList();
});

// ─────────────────────────────────────────────────────────────
//  VISITE DEL SITO (in diretta, visibili solo a te)
// ─────────────────────────────────────────────────────────────
let visits = [], statsTimer = null, statsChan = null;
const LIVE_MS = 75e3, DAY = 864e5;
const flag = (cc) => (cc && /^[A-Za-z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map((ch) => 127397 + ch.charCodeAt(0))) : "🌍");
const PAGE = { home: "Home", work: "Lavori", about: "Chi siamo", contact: "Racconta il progetto" };
const CITY_IT = { Milan: "Milano", Naples: "Napoli", Rome: "Roma", Turin: "Torino", Florence: "Firenze", Venice: "Venezia", Genoa: "Genova", Padua: "Padova", Syracuse: "Siracusa", Leghorn: "Livorno", Mantua: "Mantova", "Reggio Calabria": "Reggio Calabria", Munich: "Monaco di Baviera", Cologne: "Colonia", Paris: "Parigi", London: "Londra", Lisbon: "Lisbona", Brussels: "Bruxelles", Geneva: "Ginevra", Zurich: "Zurigo", Lucerne: "Lucerna", Vienna: "Vienna", Athens: "Atene", Moscow: "Mosca", Seville: "Siviglia" };
const countryIt = (() => { try { const dn = new Intl.DisplayNames(["it"], { type: "region" }); return (cc, name) => (cc ? dn.of(cc.toUpperCase()) : name); } catch { return (cc, name) => name; } })();
const place = (v) => [CITY_IT[v.city] || v.city, countryIt(v.cc, v.country)].filter(Boolean).join(", ") || "Posizione sconosciuta";
const source = (r) => {
  if (!r) return "Diretto / link salvato";
  if (/instagram/.test(r)) return "Instagram";
  if (/facebook|fb\./.test(r)) return "Facebook";
  if (/google/.test(r)) return "Google";
  if (/youtube/.test(r)) return "YouTube";
  if (/tiktok/.test(r)) return "TikTok";
  if (/whatsapp|wa\.me/.test(r)) return "WhatsApp";
  if (/rsproduction/.test(r)) return "Diretto / link salvato";
  return r.replace(/^www\./, "");
};
const ago = (d) => { const s = Math.max(0, (Date.now() - new Date(d)) / 1000); return s < 60 ? "adesso" : s < 3600 ? Math.round(s / 60) + " min" : Math.round(s / 3600) + " h"; };

const demoVisits = () => {
  const P = [["Milano", "Italia", "IT"], ["Napoli", "Italia", "IT"], ["Roma", "Italia", "IT"], ["Torino", "Italia", "IT"], ["Caserta", "Italia", "IT"], ["Lugano", "Svizzera", "CH"], ["Parigi", "Francia", "FR"]];
  const R = ["l.instagram.com", "", "www.google.com", "", "l.instagram.com", "youtube.com"];
  return Array.from({ length: 140 }, (_, i) => {
    const p = P[i % 7 === 6 ? 6 : i % 5], t = Date.now() - (i < 3 ? i * 20e3 : Math.random() * 7 * DAY);
    return { sid: "d" + i, first_seen: new Date(t - 60e3).toISOString(), last_seen: new Date(t).toISOString(), city: p[0], country: p[1], cc: p[2], device: i % 3 ? "mobile" : "desktop", page: ["home", "work", "work", "contact"][i % 4], referrer: R[i % 6], views: 1 };
  });
};

async function loadVisits() {
  if (DEMO) { if (!visits.length) visits = demoVisits(); return; }
  const since = new Date(Date.now() - 7 * DAY).toISOString();
  const { data, error } = await sb.from("visits").select("*").gte("first_seen", since).order("first_seen", { ascending: false }).limit(5000);
  if (error) return toast("Visite non disponibili");
  visits = data;
}

function renderStats() {
  const now = Date.now();
  const live = visits.filter((v) => now - new Date(v.last_seen) < LIVE_MS).sort((a, b) => new Date(b.last_seen) - new Date(a.last_seen));
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const week = visits.filter((v) => now - new Date(v.first_seen) < 7 * DAY);
  $("#sLive").textContent = live.length;
  $("#sLiveLbl").textContent = live.length === 1 ? "persona sul sito adesso" : "persone sul sito adesso";
  $(".live").classList.toggle("is-zero", !live.length);
  $("#sToday").textContent = week.filter((v) => new Date(v.first_seen) >= today0).length;
  $("#sWeek").textContent = week.length;
  $("#sMobile").textContent = week.length ? Math.round((week.filter((v) => v.device === "mobile").length / week.length) * 100) + "%" : "–";

  // ultimi 7 giorni, un giorno per barra
  const days = Array.from({ length: 7 }, (_, k) => { const d = new Date(today0); d.setDate(d.getDate() - (6 - k)); return d; });
  const counts = days.map((d) => week.filter((v) => { const f = new Date(v.first_seen); return f >= d && f < new Date(d.getTime() + DAY); }).length);
  const max = Math.max(1, ...counts);
  $("#sBars").innerHTML = days.map((d, k) => `<div class="${k === 6 ? "is-today" : ""}"><b>${counts[k] || ""}</b><i style="height:${Math.max(3, (counts[k] / max) * 80)}px"></i><small>${k === 6 ? "oggi" : d.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "")}</small></div>`).join("");

  // chi c'è adesso
  $("#sNow").innerHTML = live.map((v) => `<li><span class="fl">${flag(v.cc)}</span><span class="who"><b>${esc(place(v))}</b><span>${v.device === "mobile" ? "📱 Telefono" : "💻 Computer"} · ${esc(PAGE[v.page] || v.page || "Home")} · da ${esc(source(v.referrer))}</span></span><span class="dot"></span></li>`).join("");
  $("#sNowEmpty").hidden = live.length > 0;

  // classifiche
  const top = (key) => { const m = new Map(); week.forEach((v) => { const k = key(v); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8); };
  const list = (rows, icon) => { const mx = Math.max(1, ...rows.map((r) => r[1])); return rows.map(([k, n]) => `<li><span>${icon(k)}</span><span>${esc(k.split("|")[0])}</span><b>${n}</b><span class="meter"><i style="width:${(n / mx) * 100}%"></i></span></li>`).join("") || '<li class="muted">Ancora nessuna visita.</li>'; };
  $("#sPlaces").innerHTML = list(top((v) => `${place(v)}|${v.cc || ""}`), (k) => flag(k.split("|")[1]));
  $("#sRefs").innerHTML = list(top((v) => source(v.referrer)), (k) => ({ Instagram: "📸", Google: "🔎", YouTube: "▶️", Facebook: "👥", TikTok: "🎵", WhatsApp: "💬" }[k] || "🔗"));
  $("#sUpd").textContent = "rsproduction.it in diretta · aggiornato " + new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

async function openStats() {
  show("stats"); window.scrollTo(0, 0);
  await loadVisits(); renderStats();
  if (!DEMO && !statsChan) {
    statsChan = sb.channel("visits").on("postgres_changes", { event: "*", schema: "public", table: "visits" }, (p) => {
      if (!p.new?.sid) return;
      const i = visits.findIndex((v) => v.sid === p.new.sid);
      if (i >= 0) visits[i] = p.new; else visits.unshift(p.new);
      if (!$("#stats").hidden) renderStats();
    }).subscribe();
  }
  clearInterval(statsTimer);
  statsTimer = setInterval(() => { if (!$("#stats").hidden) renderStats(); }, 10000);
}

init();
