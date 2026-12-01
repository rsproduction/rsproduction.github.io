import { CONFIG } from "./config.js?v=1";

const $ = (s) => document.querySelector(s);
const show = (id) => document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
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

init();
