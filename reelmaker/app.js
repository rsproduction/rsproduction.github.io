// REEL MAKER web — stesse schermate dell'app iPhone: Home (cerchio +) → Scegli la parte / Montaggi → Il testo + Lo stile → I tuoi Reel (in verticale).
import { FN, FN_HEADERS } from "./config.js";
import { probe, fpsOf, loadAudio, analyse, to16k, fromWhisper, holes, level, shorts, sew, tighten, align, retime, alike, estimate, slice, applyDict, learn, changes, dict, clean } from "./media.js";
import { makeReels, regenerate, at } from "./director.js";
import { makeAura, auraText } from "./aura.js";
import { STYLES, SIMPLE, W, H, drawFrame, drawSample, loadFonts, wordAt, linesOf, spans, isLow, SAFE, boxOf, styleOf, styleName, fontsFor } from "./render.js";
import { loadFontList, FONTS, preset, COUNT, CATS, EMOJI, ensureFont } from "./textlib.js";
import { exportReel, support, frames, frameAt, forget as forgetSinks } from "./export.js";
import { M, QUANDO, NET_NAME, connect, forget as forgetMarimar, refresh, label, send, setCode } from "./marimar.js";
import * as J from "./jobs.js";
import { initLab, openCheck } from "./lab.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clock = (s) => { s = Math.max(0, s); return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`; };
const ico = (id) => `<svg><use href="#i-${id}"/></svg>`;
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // iPad si presenta come Mac
const PHONE = IOS || /Android|Mobi/.test(navigator.userAgent);
// segno a che punto sono: se il telefono chiude la pagina, alla riapertura so dove è successo
const step = (n) => { try { n ? localStorage.setItem("rm_step", n) : localStorage.removeItem("rm_step"); } catch {} };
let current = "home";
const show = (id) => { document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id)); current = id; if (id !== "setup") stopPreviews(); if (id !== "results") stopPlayer(); };
const toast = (t, ms = 2600) => { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), ms); };
const fail = (e, fallback) => { if (e?.name !== "AbortError") toast(e?.message || fallback, 5000); };

/** Avviso come quelli di iOS: restituisce true se si conferma. */
function ask(text, yes, no = "Annulla") {
  return new Promise((ok) => {
    $("#askText").textContent = text; $("#askYes").textContent = yes; $("#askNo").textContent = no; $("#ask").showModal();
    $("#askYes").onclick = () => { $("#ask").close(); ok(true); };
    $("#askNo").onclick = () => { $("#ask").close(); ok(false); };
  });
}

// ── stato
const S = { mode: "video", file: null, info: null, part: [0, 0], clips: [], clipInfo: [], song: null, songFromVideo: false, audio: null, an: null, words: [], heard: null, reels: [], blobs: new Map(), poster: null,
  style: null, mine: false, // null = «Tutti diversi»: ogni Reel ha il suo stile
  font: null, artist: "",
  opts: { count: 6, maxDur: 15, intensity: 0.7, beatSync: true, reduceFlashes: false, emoji: false, caseS: "up", caseM: "", ...JSON.parse(localStorage.getItem("rm_regolazioni") || "{}") } };
const saveOpts = () => localStorage.setItem("rm_regolazioni", JSON.stringify(S.opts));
/** Maiuscolo o minuscolo: una scelta per il testo semplice (parte maiuscolo) e una per i Montaggi (parte «come lo stile»). */
const caseNow = () => (S.simple ? S.opts.caseS : S.opts.caseM) || null;
const master = () => ({ mode: S.mode, dur: S.audio.duration, an: S.an, words: S.words, clips: S.mode === "video" ? [{ duration: S.info.duration }] : S.clipInfo, partStart: S.part[0], style: S.style, font: S.font, simple: S.simple, whole: S.whole, fps: S.fps, tcase: caseNow(), opts: S.opts });
const files = () => (S.mode === "video" ? [S.file] : S.mode === "aura" ? [...AU.clips.map((c) => c.file), AU.A.file] : S.clips);
const AU = { A: null, clips: [], song: null, songFromVideo: false, artist: "", loading: 0, hint: false }; // AURA EDITS
if (LOCAL) window.__rm = S; // solo in prova sul Mac

// ── cerchio di lavoro (come la schermata "Working" dell'app)
let abort = null, lock = null;
async function wake(on) { try { if (on && !lock && navigator.wakeLock) lock = await navigator.wakeLock.request("screen"); if (!on && lock) { await lock.release(); lock = null; } } catch {} }
const work = {
  on(stage, sub = "Tutto sul telefono. Il tuo video non esce da qui.") { abort = new AbortController(); $("#stage").textContent = stage; $("#stageSub").textContent = sub; this.set(0); $("#working").hidden = false; wake(true); },
  set(p, stage, sub) { if (p != null) { const v = Math.max(0, Math.min(1, p)); $("#ringFg").style.strokeDashoffset = 603.2 * (1 - v); $("#ringPct").textContent = Math.round(v * 100); } if (stage) $("#stage").textContent = stage; if (sub != null) $("#stageSub").textContent = sub; },
  off() { $("#working").hidden = true; wake(false); },
};
$("#workStop").onclick = () => abort?.abort();
// esportazione (sopra i Reel, come nell'app)
const exp = {
  on(lbl) { abort = new AbortController(); this.set(0, lbl); $("#exporting").hidden = false; wake(true); },
  set(p, lbl) { $("#expPct").textContent = `${Math.round(p * 100)}%`; $("#expBar").style.width = `${p * 100}%`; if (lbl != null) $("#expLbl").textContent = lbl; },
  off() { $("#exporting").hidden = true; wake(false); },
};
$("#expStop").onclick = () => abort?.abort();

// ── conteggi per il pannello di Riccardo (non bloccano mai l'app)
let code = localStorage.getItem("rm_code");
function count(kind, n, detail = {}) {
  if (!code || code === "PROVA") return;
  fetch(FN + "conta", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code, kind, n, detail: { modo: S.simple ? "testo semplice" : S.mode, stile: S.style || "sorprendimi", ...detail } }), keepalive: true }).catch(() => {});
}

// ── codice d'accesso
async function enter(c) {
  c = (c || "").trim().toUpperCase().replace(/\s+/g, "");
  if (LOCAL && c === "PROVA") { code = c; localStorage.setItem("rm_code", c); localStorage.setItem("rm_name", "Prova"); return; }
  const r = await fetch(FN + "entra", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code: c }) });
  if (r.status === 401) throw new Error("Codice non valido o disattivato.");
  if (!r.ok) throw new Error("Non riesco a controllare il codice. Riprova tra poco.");
  const { name } = await r.json();
  code = c; localStorage.setItem("rm_code", c); localStorage.setItem("rm_name", name); setCode(c);
}
$("#gateGo").onclick = async () => { $("#gateErr").textContent = ""; try { await enter($("#gateCode").value); goHome(); } catch (e) { $("#gateErr").textContent = e.message; } };
$("#gateCode").addEventListener("keydown", (e) => e.key === "Enter" && $("#gateGo").click());

// audio: su iPhone il suono delle pagine web è muto col tasto silenzioso, e l'audio parte solo da un tocco
try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
function unlockAudio() {
  P.actx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (P.actx.state !== "running") P.actx.resume().catch(() => {});
  try { const b = P.actx.createBuffer(1, 1, 22050), s = P.actx.createBufferSource(); s.buffer = b; s.connect(P.actx.destination); s.start(0); } catch {}
}
for (const ev of ["pointerdown", "touchend", "click"]) document.addEventListener(ev, unlockAudio, { capture: true, passive: true });

async function init() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  loadFonts(); loadFontList();
  const died = localStorage.getItem("rm_step"); step(null);
  if (died) setTimeout(() => toast(`L'ultima volta la pagina si è chiusa mentre: ${died}. Se ricapita dillo a Riccardo.`, 7000), 800);
  const fromLink = new URLSearchParams(location.hash.slice(1)).get("c");
  if (fromLink) history.replaceState(null, "", location.pathname);
  if (fromLink && fromLink.toUpperCase() !== code) { try { await enter(fromLink); } catch (e) { $("#gateCode").value = fromLink; $("#gateErr").textContent = e.message; return show("gate"); } }
  if (!code) return show("gate");
  setCode(code); goHome(); J.sweep().catch(() => {});
  // ricontrollo in silenzio: se Riccardo ha bloccato il codice, si torna alla porta
  if (code !== "PROVA") fetch(FN + "entra", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code }) })
    .then((r) => { if (r.status === 401) { localStorage.removeItem("rm_code"); code = null; show("gate"); $("#gateErr").textContent = "Il tuo codice non è più attivo."; } }).catch(() => {});
}

// ── 1. HOME
async function goHome() {
  show("home"); homeLoading(false); jobsCard();
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  $("#installHint").hidden = standalone;
  $("#installHint").innerHTML = IOS ? "Per averla come un'app: Condividi → Aggiungi alla schermata Home" : "Per averla come un'app: menu ⋮ → Installa app";
  const s = await support().catch((e) => ({ ok: false, why: e.message }));
  $("#support").hidden = s.ok; $("#support").textContent = s.ok ? "" : s.why;
}
function homeLoading(on) { $("#homeSpin").hidden = !on; $("#plusIco").style.visibility = on ? "hidden" : ""; $("#homeTitle").textContent = on ? "Carico il video" : "Scegli un video"; }
for (const id of ["#pickVideo", "#pickFile"]) $(id).onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) openVideo(f); };

async function openVideo(f) {
  homeLoading(true);
  try {
    const info = await probe(f);
    if (!info.hasVideo) throw new Error("Nel file non c'è video.");
    S.mode = "video"; S.simple = S.whole = false; S.file = f; S.info = info; S.reels = []; S.blobs.clear(); S.heard = null; S.poster = null; forgetSinks(); resetVideos();
    openTrim();
  } catch (e) { fail(e, "Non riesco ad aprire questo video."); }
  homeLoading(false);
}

// ── SCEGLI LA PARTE
let trimUrl = null;
const tv = $("#trimVideo");
function openTrim() {
  if (trimUrl) URL.revokeObjectURL(trimUrl);
  trimUrl = URL.createObjectURL(S.file); tv.src = trimUrl; tv.load();
  const d = S.info.duration;
  $("#trimStart").max = $("#trimEnd").max = d.toFixed(2);
  $("#trimStart").value = 0; $("#trimEnd").value = d.toFixed(2);
  trimLabels(); $("#trim").showModal();
}
function trimLabels() {
  $("#trimA").textContent = clock(+$("#trimStart").value); $("#trimB").textContent = clock(+$("#trimEnd").value);
  $("#trimLen").textContent = `Parte scelta: ${clock(+$("#trimEnd").value - +$("#trimStart").value)}`;
}
const seekTo = (t) => { try { tv.currentTime = t; } catch {} };
$("#trimStart").oninput = () => { let a = +$("#trimStart").value; if (+$("#trimEnd").value - a < 3) $("#trimEnd").value = Math.min(S.info.duration, a + 3); tv.pause(); seekTo(a); trimLabels(); };
$("#trimEnd").oninput = () => { let b = +$("#trimEnd").value; if (b - +$("#trimStart").value < 3) $("#trimStart").value = Math.max(0, b - 3); tv.pause(); seekTo(b); trimLabels(); };
$("#trimEnd").onchange = () => seekTo(Math.max(+$("#trimStart").value, +$("#trimEnd").value - 2));
$("#trimPlay").onclick = () => { seekTo(+$("#trimStart").value); tv.play().catch(() => {}); };
tv.ontimeupdate = () => { if (!tv.paused && tv.currentTime >= +$("#trimEnd").value) { tv.pause(); seekTo(+$("#trimStart").value); } };
tv.onclick = () => (tv.paused ? tv.play() : tv.pause());
$("#trimCancel").onclick = () => { tv.pause(); $("#trim").close(); };
$("#trimUse").onclick = () => usePart(+$("#trimStart").value, +$("#trimEnd").value);
$("#trimAll").onclick = () => usePart(0, S.info.duration);
const freeTrim = () => { tv.pause(); tv.removeAttribute("src"); tv.load(); if (trimUrl) { URL.revokeObjectURL(trimUrl); trimUrl = null; } };
async function usePart(a, b) {
  tv.pause(); $("#trim").close();
  if (b - a > 600) return toast("Massimo 10 minuti: scegli una parte più corta.", 4000);
  freeTrim(); // su iPhone ogni video aperto pesa: qui non serve più
  work.on("Leggo l'audio"); step("leggevo l'audio");
  try {
    S.part = [a, b];
    S.audio = await loadAudio(S.file, a, b); work.set(0.6);
    S.an = analyse(S.audio); work.set(1);
    S.poster = await grabPoster(S.file, a + (b - a) * 0.3);
    work.off(); openSetup();
  } catch (e) { work.off(); fail(e, "Non riesco a leggere l'audio di questo video."); }
  step(null);
}
/** Un fotogramma del video per le anteprime degli stili. */
function grabPoster(file, t) {
  return new Promise((ok) => {
    const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = URL.createObjectURL(file); v.load();
    const done = (img) => { const u = v.src; v.onerror = v.onseeked = v.onloadeddata = null; v.removeAttribute("src"); v.load(); URL.revokeObjectURL(u); ok(img); };
    const tm = setTimeout(() => done(null), 4000);
    v.onloadeddata = () => { try { v.currentTime = t; } catch { clearTimeout(tm); done(null); } };
    v.onseeked = () => { clearTimeout(tm); const c = document.createElement("canvas"); c.width = 360; c.height = Math.round(360 * (v.videoHeight / v.videoWidth || 16 / 9)); c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); done(c); };
    v.onerror = () => { clearTimeout(tm); done(null); };
  });
}

// ── MONTAGGI
let hint = false, loadingClips = false, loadingSong = false;
let wantSimple = false; // EDIT TESTO SEMPLICE: stesse clip e canzone dei montaggi, ma solo una scritta pulita in basso
function openMont(simple) {
  wantSimple = simple; hint = false;
  $("#montTitle").innerHTML = simple ? `EDIT <span class="o">TESTO SEMPLICE</span>` : `MON<span class="o">TAGGI</span>`;
  $("#montSub").textContent = simple ? "Un video già finito resta intero com'è: aggiungo solo il testo, pulito, in basso al centro. Con le clip e una canzone invece monto i Reel a tempo." : "Scegli le clip e la canzone. Le taglio a tempo di musica, con effetti e testo sincronizzato. Poi puoi modificare tutto.";
  montUi(); $("#montaggi").showModal();
}
$("#goMontaggi").onclick = () => openMont(false);
$("#goSimple").onclick = () => openMont(true);
$("#montClose").onclick = () => $("#montaggi").close();
/** Un video solo, senza canzone (o con la sua): non lo monto, resta intero con il suo audio. */
const wholeVideo = () => wantSimple && S.clips.length === 1 && (S.song ? S.song.name === S.clips[0].name && S.song.size === S.clips[0].size : S.clipInfo[0].hasAudio);
function missing() {
  if (loadingClips) return "Sto caricando le clip… se sono su iCloud ci vuole un po'.";
  if (loadingSong) return "Sto caricando la canzone…";
  if (!S.clips.length) return wantSimple ? "Scegli il video." : "Scegli almeno una clip dal rullino.";
  if (wholeVideo()) return S.clipInfo[0].duration > 600 ? "Il video dura più di 10 minuti: scegline uno più corto." : null;
  if (!S.song) return "Scegli la canzone."; return null;
}
function montUi() {
  const n = S.clips.length, all = wholeVideo();
  $("#clipsTitle").textContent = wantSimple ? "Il video" : "Le clip"; $("#songTitle").textContent = wantSimple ? "La canzone (facoltativa)" : "La canzone";
  $("#songNone").hidden = !(wantSimple && S.song); $("#monta").textContent = all ? "Avanti" : "Monta";
  $("#montFoot").textContent = all ? "Poi scegli il testo: lo incolli tu o lo trascrivo dalla voce del video." : "Il testo lo scegli dopo: lo incolli tu o lo trascrivo dalla canzone.";
  $("#clipsSub").textContent = !n ? (wantSimple ? "Il video finito, oppure più clip da montare" : "Una o più clip dal rullino (anche una sola)") : all ? "Resta intero, con il suo audio" : n === 1 ? "1 clip scelta: la taglio in più punti" : `${n} clip scelte`;
  $("#clipsLbl").textContent = loadingClips ? "Carico le clip…" : n ? (wantSimple && n === 1 ? "Cambia video" : "Cambia clip") : wantSimple ? "Scegli il video o le clip" : "Scegli le clip";
  $("#clipsRow").classList.toggle("on", n > 0); $("#clipsRow .end use").setAttribute("href", n ? "#i-check" : "#i-next");
  $("#songSub").textContent = S.song ? (S.songFromVideo ? "Audio di " : "") + S.song.name.replace(/\.[^.]+$/, "") : wantSimple ? "Solo se vuoi montare le clip su una canzone" : "Un file audio (mp3, m4a, wav) o l'audio di un video";
  for (const [row, on] of [["#songRow", S.song && !S.songFromVideo], ["#songVidRow", S.song && S.songFromVideo]]) { $(row).classList.toggle("on", !!on); $(row + " .end use").setAttribute("href", on ? "#i-check" : "#i-next"); }
  const m = missing(); $("#montaWhy").hidden = !(m && (hint || loadingClips || loadingSong)); $("#montaWhy").textContent = m || "";
  $("#monta").classList.toggle("dim", !!m);
}
$("#pickClips").onchange = async (e) => {
  const fs = [...e.target.files].slice(0, 60); e.target.value = ""; if (!fs.length) return;
  loadingClips = true; montUi();
  const ok = [], info = [];
  for (const f of fs) { try { const p = await probe(f); if (p.hasVideo && p.duration > 0.3) { ok.push(f); info.push(p); } } catch {} }
  loadingClips = false; S.clips = ok; S.clipInfo = info; forgetSinks(); montUi();
  if (!ok.length) toast("Non riesco ad aprire queste clip.", 4000); else if (ok.length < fs.length) toast("Alcune clip non si aprono: le ho saltate.", 4000);
};
async function pickSong(f, fromVideo) {
  loadingSong = true; montUi();
  try { const p = await probe(f); if (!p.hasAudio) throw new Error("In questo file non c'è audio."); S.song = f; S.songFromVideo = fromVideo; }
  catch (e) { fail(e, "Non riesco a leggere la canzone."); }
  loadingSong = false; montUi();
}
$("#pickSong").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) pickSong(f, false); };
$("#pickSongVid").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) pickSong(f, true); };
$("#songNone").onclick = () => { S.song = null; S.songFromVideo = false; montUi(); };
$("#monta").onclick = async () => {
  if (missing()) { hint = true; return montUi(); }
  $("#montaggi").close(); const all = wholeVideo();
  work.on(all ? "Leggo l'audio" : "Leggo la canzone");
  try {
    S.whole = all;
    if (all) {
      Object.assign(S, { mode: "video", simple: true, file: S.clips[0], info: S.clipInfo[0], part: [0, S.clipInfo[0].duration], reels: [], heard: null }); S.blobs.clear(); forgetSinks(); resetVideos();
      S.audio = await loadAudio(S.file); work.set(0.6); S.fps = await fpsOf(S.file);
      S.an = analyse(S.audio); work.set(1);
      S.poster = await grabPoster(S.file, S.info.duration / 2);
      work.off(); return openSetup();
    }
    S.mode = "montaggio"; S.simple = wantSimple; S.reels = []; S.blobs.clear(); S.part = [0, 0]; S.heard = null; resetVideos();
    S.audio = await loadAudio(S.song); work.set(0.6);
    S.an = analyse(S.audio); work.set(1);
    S.poster = await grabPoster(S.clips[0], Math.min(1, S.clipInfo[0].duration / 2));
    work.off(); openSetup();
  } catch (e) { work.off(); fail(e, "Non riesco a leggere la canzone."); }
};

// ── 2. IL TESTO E LO STILE
let setupKey = "", setupSimple = false;
function openSetup() {
  // il testo e lo stile valgono per questo audio: con un video o una canzone diversi si riparte puliti (prima restavano le parole del lavoro di prima)
  const f = S.mode === "video" ? S.file : S.song, key = [S.mode, f.name, f.size, ...S.part].join("|");
  if (key !== setupKey) { setupKey = key; $("#paste").value = ""; S.mine = false; S.style = S.simple ? "giallo" : null; S.font = null; S.artist = guessArtist(sources()); }
  if (S.simple !== setupSimple) { setupSimple = S.simple; S.style = S.simple ? "giallo" : null; S.font = null; }
  $("#countBlock").hidden = $("#durSeg").hidden = !!S.whole;
  if (S.whole && !S.style) S.style = "giallo";
  $("#styleTitle").textContent = S.simple ? "Il colore del testo" : "Lo stile";
  show("setup"); setMine(S.mine); artUi();
  $("#autoTxt").textContent = S.mode === "montaggio" ? "Ascolto la canzone e scrivo ogni parola a tempo. Poi puoi correggerla." : "Ascolto il video e scrivo ogni parola a tempo. Poi puoi correggerla.";
  renderStyles(); renderMine(); renderOpts(); startPreviews(); if (S.simple) $(".regs").open = true; // maiuscolo o minuscolo: si vede subito
}
$("#setupBack").onclick = () => goHome();
function setMine(m) {
  S.mine = m;
  document.querySelectorAll(".choice").forEach((b) => b.classList.toggle("on", (b.dataset.m === "mine") === m));
  $("#paste").hidden = !m; $("#autoTxt").hidden = m;
}
document.querySelectorAll(".choice").forEach((b) => (b.onclick = () => { setMine(b.dataset.m === "mine"); if (S.mine) $("#paste").focus(); }));
$("#paste").onfocus = () => ($("#typingDone").hidden = false);
$("#paste").onblur = () => setTimeout(() => ($("#typingDone").hidden = true), 150);
$("#typingDone").onclick = () => $("#paste").blur();

const previews = []; let prevRaf = 0, prevT0 = 0;
function renderStyles() {
  const list = [[null, S.simple ? "Metà e metà" : "Tutti diversi"], ...Object.entries(S.simple ? SIMPLE : STYLES).map(([k, s]) => [k, s.name])];
  if (S.whole) list.shift(); else if (S.simple) list.push(list.shift()); // prima giallo e bianco
  if (S.style && !STYLES[S.style] && !SIMPLE[S.style]) list.splice(1, 0, [S.style, styleName(S.style)]);
  $("#styles").innerHTML = list.map(([k, n]) => `<button class="scard ${k === S.style ? "on" : ""}" data-s="${k ?? ""}"><canvas width="224" height="380"></canvas><span>${esc(S.font && k === S.style ? S.font[0] : n)}</span></button>`).join("")
    + (S.simple ? "" : `<button class="scard all" id="openLib"><span class="allbox">2000 STILI<br/>2647 FONT</span><span>Tutti gli stili</span></button>`);
  if (!S.simple) $("#openLib").onclick = () => openLib({ style: S.style, font: S.font }, (st, f) => { S.style = st; S.font = f; renderStyles(); startPreviews(); });
  previews.length = 0;
  document.querySelectorAll("#styles .scard:not(.all)").forEach((b, i) => {
    const c = b.querySelector("canvas").getContext("2d"); c.setTransform(224 / W, 0, 0, 380 / H, 0, 0);
    previews.push({ c, style: b.dataset.s || null, font: b.dataset.s && b.dataset.s === S.style ? S.font : null });
    if (b.dataset.s) fontsFor(b.dataset.s, b.dataset.s === S.style ? S.font : null);
    b.onclick = () => { if ((b.dataset.s || null) !== S.style) S.font = null; S.style = b.dataset.s || null; document.querySelectorAll("#styles .scard").forEach((x) => x.classList.toggle("on", x === b)); };
  });
}
function startPreviews() {
  cancelAnimationFrame(prevRaf); prevT0 = performance.now();
  const keys = Object.keys(S.simple ? SIMPLE : STYLES);
  const loop = () => {
    const e = (performance.now() - prevT0) / 1000, k = Math.floor(e / 2.4), t = e % 2.4;
    for (const p of previews) { // solo le schede che si vedono: disegnarle tutte scalda il telefono
      const b = p.c.canvas.getBoundingClientRect(); if (b.right < 0 || b.left > innerWidth || b.bottom < 0 || b.top > innerHeight) continue;
      drawSample(p.c, p.style || keys[k % keys.length], t, S.poster, p.font, null, caseNow()); // Tutti diversi: gira tra gli stili
    }
    prevRaf = requestAnimationFrame(loop);
  };
  document.fonts.ready.then(loop);
}
function stopPreviews() { cancelAnimationFrame(prevRaf); }

// ── I MIEI STILI: stile, carattere e regolazioni salvati con un nome (su questo dispositivo)
const myStyles = () => { try { const l = JSON.parse(localStorage.getItem("rm_stili") || "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };
const putStyles = (l) => { try { localStorage.setItem("rm_stili", JSON.stringify(l)); } catch { toast("Memoria piena: non riesco a salvare lo stile."); } renderMine(); };
const KEPT = ["maxDur", "intensity", "beatSync", "reduceFlashes", "emoji", "caseS", "caseM"];
function renderMine() {
  const L = myStyles().filter((x) => !!x.simple === !!S.simple);
  $("#myStyles").innerHTML = `<button class="o" data-new>＋ Salva questo</button>` + L.map((x) => `<span class="mychip"><button data-id="${esc(x.id)}">${esc(x.name)}</button><button data-del="${esc(x.id)}" aria-label="Elimina ${esc(x.name)}">×</button></span>`).join("");
  $("#myStyles [data-new]").onclick = async () => {
    const name = await askName(S.font ? S.font[0] : S.style ? styleName(S.style) : "Il mio stile"); if (!name) return;
    putStyles([...myStyles().filter((x) => x.name !== name || !!x.simple !== !!S.simple), { id: Date.now().toString(36), name, simple: !!S.simple, style: S.style, font: S.font, opts: Object.fromEntries(KEPT.map((k) => [k, S.opts[k]])) }]); toast("Stile salvato ✓");
  };
  $("#myStyles").querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => { const x = myStyles().find((y) => y.id === b.dataset.id); if (!x) return; S.style = x.style; S.font = x.font; if (S.whole && !S.style) S.style = "giallo"; Object.assign(S.opts, x.opts); saveOpts(); renderStyles(); renderOpts(); startPreviews(); toast(`«${x.name}» pronto`); }));
  $("#myStyles").querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { const x = myStyles().find((y) => y.id === b.dataset.del); if (x && (await ask(`Elimino lo stile «${x.name}»?`, "Elimina"))) putStyles(myStyles().filter((y) => y.id !== x.id)); }));
}
function askName(now) {
  return new Promise((ok) => {
    let out = null; const d = $("#nameDlg"), i = $("#nameIn"); i.value = now;
    $("#nameOk").onclick = () => { out = i.value.trim().slice(0, 30); if (out) d.close(); }; $("#nameNo").onclick = () => d.close();
    i.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("#nameOk").click(); } };
    d.addEventListener("close", () => ok(out), { once: true }); d.showModal(); i.select();
  });
}

function renderOpts() {
  const o = S.opts;
  if (document.activeElement !== $("#cNum") || $("#cNum").value.replace(/\D/g, "")) $("#cNum").value = o.count;
  document.querySelectorAll("#cQuick button").forEach((b) => b.classList.toggle("on", +b.dataset.n === o.count));
  $("#crea").textContent = S.whole ? "Metti il testo" : `Crea ${o.count} Reel`;
  document.querySelectorAll("#durSeg button").forEach((b) => b.classList.toggle("on", +b.dataset.d === o.maxDur));
  $("#caseSeg [data-c=\"\"]").hidden = !!S.simple; document.querySelectorAll("#caseSeg button").forEach((b) => b.classList.toggle("on", b.dataset.c === (caseNow() || "")));
  $("#fxOpts").hidden = !!S.whole;
  $("#intensity").value = o.intensity; $("#beatSync").checked = o.beatSync; $("#reduceFlashes").checked = o.reduceFlashes; $("#autoEmoji").checked = !!o.emoji;
}
// quanti Reel: numero libero (9999 è solo il massimo di cifre della casella)
const setCount = (n) => { S.opts.count = Math.max(1, Math.min(9999, Math.round(n) || 1)); saveOpts(); renderOpts(); };
$("#cMinus").onclick = () => setCount(S.opts.count - 1);
$("#cPlus").onclick = () => setCount(S.opts.count + 1);
$("#cNum").oninput = (e) => { const n = parseInt(e.target.value.replace(/\D/g, ""), 10); if (n > 0) { S.opts.count = Math.min(9999, n); saveOpts(); renderOpts(); } };
$("#cNum").onfocus = (e) => e.target.select();
$("#cNum").onblur = () => renderOpts();
$("#cNum").onkeydown = (e) => { if (e.key === "Enter") e.target.blur(); };
document.querySelectorAll("#cQuick button").forEach((b) => (b.onclick = () => setCount(+b.dataset.n)));
document.querySelectorAll("#durSeg button").forEach((b) => (b.onclick = () => { S.opts.maxDur = +b.dataset.d; saveOpts(); renderOpts(); }));
document.querySelectorAll("#caseSeg button").forEach((b) => (b.onclick = () => { S.opts[S.simple ? "caseS" : "caseM"] = b.dataset.c; saveOpts(); renderOpts(); }));
$("#intensity").oninput = (e) => { S.opts.intensity = +e.target.value; saveOpts(); };
$("#beatSync").onchange = (e) => { S.opts.beatSync = e.target.checked; saveOpts(); };
$("#reduceFlashes").onchange = (e) => { S.opts.reduceFlashes = e.target.checked; saveOpts(); };
$("#autoEmoji").onchange = (e) => { S.opts.emoji = e.target.checked; saveOpts(); };
$("#lang").value = localStorage.getItem("rm_lingua") ?? "italian";
$("#lang").onchange = () => localStorage.setItem("rm_lingua", $("#lang").value);

$("#crea").onclick = async () => {
  $("#paste").blur(); stopPreviews();
  const text = $("#paste").value.trim();
  if (S.mine && !text) return toast("Incolla prima il testo, oppure scegli «Trascrivi tu».");
  try {
    let heardOk = null, noVoice = null; step("ascoltavo la voce");
    for (;;) try { heardOk = await heard(); break; }
    catch (e) {
      work.off();
      if (e.name === "AbortError") { step(null); return startPreviews(); }
      if (e.name === "NoVoice") { // sul telefono: se può andare meglio propongo di riprovare, se no creo lo stesso
        if (e.retry && (await ask(e.message + " Riprovo?", "Riprova", S.mine ? "Continua con tempi stimati" : "Crea senza testo"))) continue;
        noVoice = e.message;
      } else if (!S.mine) { if (!(await ask(e.message + " Creo i Reel senza testo?", "Crea senza testo"))) { step(null); return startPreviews(); } }
      break;
    }
    S.words = S.mine ? (heardOk && align(text, heardOk, S.audio.duration)) || estimate(text, S.an) : heardOk || [];
    // il testo sentito resta scritto in «Lo incollo io»: se ci sono parole sbagliate le correggi lì (o toccando la parola nel Reel) e ricrei
    let fixHint = false;
    if (!S.mine && heardOk?.length) {
      let out = "", last = 0, n = 0;
      for (const w of heardOk) { if (out && (w.s - last > 0.7 || n >= 7)) { out += "\n"; n = 0; } else if (out) out += " "; out += w.w; last = w.e; n++; }
      $("#paste").value = out; setMine(true); fixHint = true;
    }
    work.on(S.whole ? "Metto il testo" : "Creo i Reel"); work.set(0.5); step("creavo i Reel");
    await loadFonts(); if (S.opts.count > 12 && !S.whole) await loadFontList(); // tanti Reel: servono anche gli stili della libreria
    const sig = abort.signal, made = await makeReels(master(), S.opts.count, undefined, (p) => work.set(0.5 + p * 0.45), sig);
    if (sig.aborted) throw stopped();
    S.reels = made; S.blobs.clear();
    await firstFonts(S.reels);
    count("generati", S.reels.length);
    work.set(1); work.off(); openResults(); startJob();
    const nd = fixHint ? (S.words || []).filter((w) => w.d).length : 0;
    if (nd) toast(`${nd === 1 ? "1 parola dubbia" : nd + " parole dubbie"} da controllare: tocca «Testo», ${nd === 1 ? "è" : "sono"} in arancione.`, 7000);
    else if (fixHint) toast("Parole sbagliate? Tocca «Testo»: cambi tutto, una frase o una parola, e me lo ricordo.", 6000);
    else if (noVoice) toast(noVoice + (S.mine ? " I tempi delle parole sono stimati: possono non seguire la voce." : " Reel creati senza testo: tocca «Testo» e incolla le parole."), 8000);
    setTimeout(() => step(null), 6000); // anche l'anteprima è partita
  } catch (e) { step(null); work.off(); fail(e, "Qualcosa non va."); startPreviews(); }
};

/** Parole sentite nell'audio (Whisper nel telefono). Una volta sola per pezzo. */
let worker = null;
/** Voce intelligente online: Whisper large-v3 sul server (Groq). Se non risponde, sul computer uso il modello nella pagina. */
// perché la voce online non ha trascritto: [messaggio, ha senso riprovare]
const WHY = {
  off: ["La voce online non è ancora attiva.", false],
  code: ["Il tuo codice REEL MAKER non è più attivo: chiedi a Riccardo.", false],
  busy: ["La voce online è occupata o ha un problema.", true],
  net: ["Non riesco a usare la voce online: la rete è assente o troppo lenta.", true],
  empty: ["Non ho sentito parole in questo pezzo.", false],
};
const stopped = () => new DOMException("Annullato", "AbortError");
/** fetch con un tempo massimo, che si ferma anche con «Annulla». */
async function cloudFetch(init, ms, sig, read) {
  if (sig.aborted) throw stopped();
  const ctl = new AbortController(), stop = () => ctl.abort(), tm = setTimeout(stop, ms); sig.addEventListener("abort", stop, { once: true });
  try { return await read(await fetch(FN + "trascrivi", { method: "POST", signal: ctl.signal, ...init, headers: { ...FN_HEADERS, "x-reel-code": code, ...init.headers } })); }
  catch (e) { if (sig.aborted) throw stopped(); return { why: "net" }; }
  finally { clearTimeout(tm); sig.removeEventListener("abort", stop); }
}
/** Il motivo di una risposta non riuscita del server (chiave di WHY). */
async function whyNot(r) {
  if (r.status === 401) return "code";
  if (r.status === 404 || (r.status === 503 && (await r.json().catch(() => ({}))).error === "no_key")) return "off";
  return "busy";
}
/** Se la voce online è pronta restituisce null, se no il motivo (chiave di WHY). */
async function cloudReady(sig) {
  if (!code || (LOCAL && code === "PROVA" && !localStorage.getItem("rm_cloud_test"))) return "off";
  // richiesta vuota: se la voce online è attiva risponde 400 («Audio vuoto»). Così non carico megabyte per niente.
  const { why } = await cloudFetch({}, 8000, sig, async (r) => ({ why: r.status === 400 ? null : await whyNot(r) }));
  return why;
}
/** Trascrive online a pezzi corti (vedi shorts), tre alla volta, poi li ricuce. Restituisce { words } oppure { why }. */
async function cloudHeard(a16, sig) {
  const lang = { italian: "it", neapolitan: "it", english: "en", spanish: "es", french: "fr" }[$("#lang").value] || "";
  const vocab = [...new Set(dict().map(([, to]) => to))].slice(0, 40).join(", ");
  const prompt = ($("#lang").value === "neapolitan" ? "Rap in napoletano. " : "") + (vocab ? "Nomi e parole: " + vocab + "." : "");
  const loud = level(a16), dur = a16.length / 16000;
  /** Un ascolto da a a b secondi: [{w, s, e, b?, d?, alt?}] nei tempi dell'audio intero. b = comincia una frase. */
  const listen = async (a, b) => {
    const body = wav16(loud.subarray(Math.round(a * 16000), Math.round(b * 16000)));
    for (let k = 0; ; k++) {
      const r = await cloudFetch({ body, headers: { "Content-Type": "audio/wav", "x-lang": lang, "x-prompt": encodeURIComponent(prompt) } }, 45000, sig, async (r) => (r.ok ? await r.json() : { why: await whyNot(r) }));
      if (r.why && r.why !== "code" && r.why !== "off" && k < 2) { await new Promise((ok) => setTimeout(ok, 2500 + k * 5000)); if (sig.aborted) throw stopped(); continue; } // occupata: ci riprovo tra poco
      if (r.why) return r;
      const ws = r.words || [], starts = new Set((r.segs || []).map((t) => t.toFixed(2)));
      return { words: ws.map((w, i) => ({ w: clean(w.w), s: w.s + a, e: Math.max(w.e, w.s + 0.08) + a, ...(!i || starts.has((+w.s).toFixed(2)) || /[.,?!]$/.test(ws[i - 1].w) ? { b: true } : {}), ...(starts.has((+w.s).toFixed(2)) ? { ls: true } : {}), ...(w.d ? { d: true, alt: w.alt } : {}) })).filter((w) => w.w) }; // d = parola dubbia: il secondo ascolto sente altro
    }
  };
  const P = shorts(a16), got = new Array(P.length); let next = 0, done = 0, why = null;
  const worker = async () => { while (next < P.length && !why) { const k = next++, r = await listen(Math.max(0, P[k][0] - 1.5), Math.min(dur, P[k][1] + 1.5)); if (r.why) why = r.why; else { got[k] = r.words; work.set(0.2 + 0.65 * (++done / P.length)); } } };
  await Promise.all([worker(), worker(), worker()]);
  if (why) return { why };
  let all = got.reduce((A, B, k) => (k ? sew(A, B, P[k][0]) : B), []);
  // dove c'è voce ma non è uscito niente riascolto spostando un po' il pezzo
  let more = 0;
  for (const [from, to] of holes(all, a16).slice(0, 4)) for (let a = from; to - a > 2.5 && more < 6; a += 10) {
    more++; work.set(0.88, "Riascolto un pezzo", "Qui c'è voce ma non avevo capito le parole.");
    const r = await listen(a, Math.min(dur, a + 11, to + 1)); if (r.why) break;
    const W = r.words.filter((w) => w.s >= a - 0.1 && w.s < Math.min(to, a + 10)), hi = Math.min(to, a + 10);
    if (W.length >= 4 && new Set(W.map((w) => w.w.toLowerCase())).size > W.length * 0.45) all = [...all.filter((w) => w.s < a - 0.05 || w.s >= hi), ...W].sort((x, y) => x.s - y.s);
  }
  all = tighten(all, a16);
  for (let i = 1; i < all.length; i++) if (all[i].s < all[i - 1].s + 0.03) all[i].s = all[i - 1].s + 0.03; // sempre in ordine
  for (const w of all) w.e = Math.max(w.e, w.s + 0.08);
  return all.length ? { words: all } : { why: "empty" };
}
/** Audio mono 16 kHz in un file WAV. */
function wav16(a16) {
  const n = a16.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a16[i])) * 32767, true);
  return buf;
}

async function heard() {
  if (S.heard) return S.heard;
  work.on("Ascolto", S.mode === "montaggio" ? "Scrivo le parole della canzone." : "Scrivo le parole del video.");
  const sig = abort.signal; // «Annulla» vale per tutto l'ascolto, anche mentre controllo la voce online
  let why = await cloudReady(sig);
  if (!why) {
    work.set(0.2, "Ascolto", "Con la voce intelligente: capisce anche il rap e il napoletano.");
    const r = await cloudHeard(await to16k(S.audio), sig);
    if (sig.aborted) throw stopped();
    if (r.words) { work.off(); S.heard = applyDict(r.words); return S.heard; }
    why = r.why;
  }
  // telefono: MAI il modello voce nella pagina. Occupa troppa memoria e Safari chiude tutto (e il testo veniva sbagliato).
  if (PHONE) { work.off(); throw Object.assign(new Error(WHY[why][0]), { name: "NoVoice", retry: WHY[why][1] }); }
  const audio = await to16k(S.audio);
  const webgpu = !!(navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null)));
  if (sig.aborted) throw stopped();
  // computer: parto dal modello small. Se l'ultima volta la pagina si è chiusa mentre ascoltava (memoria finita), scendo di un modello e lo ricordo
  const phone = false, tried = localStorage.getItem("rm_asr_try"); let level = +(localStorage.getItem("rm_asr_level") || 0);
  if (tried != null) { level = Math.min(2, +tried + 1); localStorage.setItem("rm_asr_level", level); }
  localStorage.setItem("rm_asr_try", level);
  const fl = {};
  /** Un ascolto. Con ms: se non finisce in tempo lascia perdere e restituisce null. */
  const listen = (audio, ms) => new Promise((resolve, reject) => {
    const secs = audio.length / 16000; let timer = null; worker ||= new Worker(new URL("./asr-worker.js", import.meta.url), { type: "module" });
    const late = ms && setTimeout(() => { worker?.terminate(); worker = null; resolve(null); }, ms);
    sig.addEventListener("abort", () => { clearInterval(timer); clearTimeout(late); worker?.terminate(); worker = null; reject(new DOMException("Annullato", "AbortError")); }, { once: true });
    worker.onmessage = ({ data }) => {
      if (ms && data.type !== "done" && data.type !== "error") return; // riascolto: il cerchio lo muovo da fuori
      if (data.type === "load") {
        fl[data.file] = data; const L = Object.values(fl).reduce((s, f) => s + f.loaded, 0), T = Object.values(fl).reduce((s, f) => s + f.total, 0);
        work.set((L / T) * 0.4, "Scarico la voce", "Solo la prima volta. Poi funziona senza internet.");
      } else if (data.type === "ready") {
        const est = secs * (data.device === "webgpu" ? 0.15 : 0.6) + 3, t0 = performance.now();
        work.set(0.4, "Ascolto", "Tutto sul telefono. Il tuo video non esce da qui.");
        timer = setInterval(() => work.set(0.4 + 0.58 * (1 - Math.exp(-((performance.now() - t0) / 1000) / est))), 300);
      } else if (data.type === "done") { clearInterval(timer); clearTimeout(late); resolve(data.chunks); }
      else if (data.type === "error") { clearInterval(timer); clearTimeout(late); worker.terminate(); worker = null; reject(new Error("Il telefono non riesce a trascrivere.")); }
    };
    // napoletano: il modello voce non ha il dialetto, ascolta come italiano (la lingua più vicina); poi correggi tu nel testo
    const lang = $("#lang").value === "neapolitan" ? "italian" : $("#lang").value || null;
    worker.postMessage({ audio, language: lang, webgpu, phone, level }, [audio.buffer]);
  });
  let got;
  try {
    const all = audio.slice(); got = fromWhisper(await listen(audio)); // audio passa al lavoratore: tengo una copia per i riascolti
    got = await fillHoles(got, all, listen, sig);
  } finally { localStorage.removeItem("rm_asr_try"); }
  work.off();
  S.heard = applyDict(got); // nomi e parole che hai già corretto, scritti giusti
  return S.heard;
}

/** Dove c'è voce ma non è uscito niente (di solito un'intro parlata o in un'altra lingua confonde l'ascolto lungo) riascolto a pezzi corti. */
async function fillHoles(words, a16, listen, sig) {
  let tries = 0;
  for (const [from, to] of holes(words, a16).slice(0, 3)) {
    const found = []; let a = from;
    while (to - a > 2.5 && tries < 10) {
      work.set(Math.min(0.99, 0.9 + tries * 0.01), "Riascolto un pezzo", "Qui c'è voce ma non avevo capito le parole."); let best = null;
      for (const [sh, len] of [[0, 7.5], [0, 12], [0.7, 9]]) {
        if (tries++ >= 10 || sig.aborted) break;
        const s = a + sh, e = Math.min(a16.length / 16000, Math.min(s + len, to + 1)), out = await listen(level(a16.subarray(Math.round(s * 16000), Math.round(e * 16000))), navigator.gpu ? 15000 : 45000).catch((x) => { if (x.name === "AbortError") throw x; return null; });
        const W = fromWhisper(out).map((w) => ({ ...w, s: w.s + s, e: Math.min(e, w.e + s) })).filter((w) => w.s >= a - 0.1 && w.s < to - 0.05 && w.s < e);
        // le prime parole a volte escono segnate troppo presto, staccate dalle altre: le riattacco
        for (let k = 1; k <= 4 && k < W.length; k++) if (W[k].s - W[k - 1].e > 2) { for (let q = k - 1; q >= 0; q--) { W[q].s = W[q + 1].s - 0.22; W[q].e = W[q + 1].s - 0.02; } break; }
        if (W.length >= 4 && new Set(W.map((w) => w.w.toLowerCase())).size > W.length * 0.45) { best = { W, e }; break; }
      }
      if (best) { found.push(...best.W); a = Math.max(a + 3, best.W[best.W.length - 1].e); } else a += 11;
    }
    if (found.length) words = [...words.filter((w) => w.s < from - 0.05 || w.s >= to - 0.05), ...found];
  }
  return words.sort((x, y) => x.s - y.s);
}

// ── 3. I TUOI REEL — pagine a tutto schermo, si scorrono in verticale
const videos = new Map(), urls = new Map();
const urlFor = (clip) => { if (!urls.has(clip)) urls.set(clip, URL.createObjectURL(files()[clip])); return urls.get(clip); };
const newVideo = (clip) => { const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = urlFor(clip); v.load(); return v; }; // load(): senza, su iPhone Safari legge solo la durata e lo sfondo resta nero
function videoFor(clip) {
  if (videos.has(clip)) return videos.get(clip);
  const v = newVideo(clip); videos.set(clip, v); return v;
}
// anteprima: un video per ogni pezzo, quello dopo già posizionato sul suo punto, così il taglio arriva esatto sul beat
const slots = new Map(); // "reel:pezzo" -> video
function slotVideo(reel, k) {
  const key = reel.id + ":" + k; let v = slots.get(key); if (v) return v;
  const g = reel.segs[k]; v = newVideo(g.clip); v._seg = g; v._ready = false;
  const go = () => { try { v.currentTime = Math.max(0, g.src); } catch {} };
  v.addEventListener("seeked", () => { v._ready = true; }, { once: true });
  v.readyState >= 1 ? go() : v.addEventListener("loadedmetadata", go, { once: true });
  slots.set(key, v); return v;
}
function dropSlots(keep) { for (const [k, v] of slots) if (!keep.has(k)) { v.pause(); v.removeAttribute("src"); v.load(); slots.delete(k); } }
function resetVideos() { dropSlots(new Set()); for (const v of videos.values()) v.pause(); videos.clear(); for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); }
const seek = (v, t) => new Promise((ok) => { let d = false; const done = () => { if (d) return; d = true; v.removeEventListener("seeked", done); ok(); }; v.addEventListener("seeked", done); if (v.readyState < 1) v.addEventListener("loadedmetadata", () => { v.currentTime = t; }, { once: true }); else v.currentTime = t; setTimeout(done, 2500); });

/** I font dei primi Reel; quelli degli altri arrivano quando ci si avvicina. */
const firstFonts = (reels) => Promise.all(reels.slice(0, 3).map((r) => fontsFor(r.style, r.font).catch(() => {})));

// Le pagine sono segnaposto vuoti: riempio solo quella che si vede e le vicine, così 1000 Reel pesano come 5.
let io = null, pages = [];
const NEAR = 2, full = new Set();
/** La pagina di un Reel, solo se in questo momento è riempita. */
const pageAt = (i) => (full.has(i) ? pages[i] : null);
function fillAround(i) {
  for (const k of [...full]) if (Math.abs(k - i) > NEAR) emptyPage(k);
  for (const k of [i, i + 1, i - 1, i + 2, i - 2]) if (k >= 0 && k < S.reels.length && !full.has(k)) fillPage(k);
}
function emptyPage(i) {
  const pg = pages[i], cv = pg.querySelector("canvas"); if (cv) cv.width = cv.height = 0; // iPhone libera la memoria solo così
  full.delete(i); pg._ctx = null; pg._live = pg._still = false; pg.replaceChildren();
}
function openResults(focus = 0) {
  show("results"); full.clear();
  $("#pager").innerHTML = S.reels.map((_, i) => `<div class="page" data-i="${i}"></div>`).join(""); pages = [...$("#pager").children];
  io?.disconnect();
  io = new IntersectionObserver((es) => {
    const top = es.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]; if (!top) return;
    const i = +top.target.dataset.i; fillAround(i);
    if (document.querySelector("dialog[open]")) return; /* con un pannello aperto non parte niente sotto */
    if (top.intersectionRatio > 0.6) play(i);
  }, { root: $("#pager"), threshold: [0.01, 0.6] });
  pages.forEach((p) => io.observe(p));
  fillAround(focus); $("#pager").scrollTop = focus * $("#pager").clientHeight;
}
function fillPage(i) {
  const r = S.reels[i], pg = pages[i], total = S.reels.length; full.add(i);
  fontsFor(r.style, r.font).catch(() => {});
  pg.innerHTML = `
      <canvas width="720" height="1280"></canvas>
      <svg class="paused" hidden><use href="#i-play"/></svg>
      <div class="info"><button class="n" data-a="jump">${r.aura != null ? "AURA EDIT " : ""}${r.n} di ${total}${total > 12 ? " ▾" : ""}</button><span class="t">${esc(r.title || "Reel " + r.n)}</span>
        <span class="m">${meta(r)}</span>${r.aura != null ? "" : `<span class="h">Tocca una parola per cambiarla</span>`}</div>
      <div class="acts">
        <button class="act" data-a="edit"><span>${ico("move")}</span>Edit</button>
        ${r.aura != null ? "" : `<button class="act" data-a="style"><span>${ico("text")}</span>Stile</button>`}
        ${r.aura != null ? "" : `<button class="act" data-a="text"><span>${ico("quote")}</span>Testo</button>`}
        ${r.whole ? "" : `<button class="act" data-a="regen"><span>${ico("regen")}</span>Rigenera</button>`}
        <button class="act" data-a="fc"><span>${ico("clap")}</span>Apri in</button>
        <button class="act save" data-a="save"><span>${ico("down")}</span>Salva</button>
      </div>`;
    const cv = pg.querySelector("canvas"), ctx = cv.getContext("2d"); ctx.setTransform(720 / W, 0, 0, 1280 / H, 0, 0);
    pg._ctx = ctx;
    cv.onclick = (e) => {
      if (ed) return; // in Edit il dito sposta il testo
      const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, reel = S.reels[i];
      const wi = P.i === i && reel.aura == null ? wordAt(reel, P.t, x, y) : null;
      if (wi != null) { pause(true); return openWord(i, wi); }
      P.i === i && P.playing ? pause(true) : play(i);
    };
    pg.querySelector('[data-a="edit"]')?.addEventListener("click", () => openEdit(i));
    pg.querySelector('[data-a="style"]')?.addEventListener("click", () => openStyleSheet(i));
    pg.querySelector('[data-a="text"]')?.addEventListener("click", () => { pause(true); openText(i); });
    const regen = pg.querySelector('[data-a="regen"]'); if (regen) regen.onclick = async () => { const o = S.reels[i], r = o.aura != null ? keepText(o, makeAura(AU.A, AU.clips, AU.songData, o.variant + 3, o.n)) : regenerate(master(), o, S.reels); await fontsFor(r.style, r.font).catch(() => {}); if (S.reels[i] !== o) return; S.reels[i] = r; count("generati", 1); refreshPage(i); play(i); };
    pg.querySelector('[data-a="fc"]')?.addEventListener("click", () => { pause(true); inReel = S.reels[i]; $("#inDlg").showModal(); });
    pg.querySelector('[data-a="save"]').onclick = () => { pause(true); saveReels([S.reels[i]]); };
    pg.querySelector('[data-a="jump"]').onclick = () => openJump(i);
    still(i);
}
/** Rigenera un AURA EDIT tenendo i testi sistemati in Edit. */
function keepText(o, r) {
  r.words = structuredClone(o.words).filter((w) => w.s < r.dur - 0.2); for (const w of r.words) { w.e = Math.min(w.e, r.dur); if (w.h != null) w.h = w.h >= o.dur - 0.05 ? r.dur : Math.min(w.h, r.dur); }
  for (const k of EDKEYS) if (o[k] != null) r[k] = o[k]; return r;
}
/** Vai a un Reel preciso, senza scorrerli tutti. */
function openJump(i) {
  if (S.reels.length <= 12) return; pause(true);
  $("#jumpLbl").textContent = `Da 1 a ${S.reels.length}`; $("#jumpNum").value = i + 1; $("#jump").showModal(); $("#jumpNum").select();
}
$("#jumpForm").onsubmit = (e) => { e.preventDefault(); const n = parseInt($("#jumpNum").value.replace(/\D/g, ""), 10); $("#jump").close(); if (n > 0) goTo(Math.min(n, S.reels.length) - 1); };
$("#jumpNo").onclick = () => $("#jump").close();
function goTo(i) { fillAround(i); $("#pager").scrollTop = i * $("#pager").clientHeight; if (P.i === i) play(i); }
const meta = (r) => `${Math.round(r.dur)} s · ${r.aura != null ? "aura💫" : r.font ? r.font[0] : styleName(r.style)}${S.blobs.has(r.id) || r.saved ? " · salvato" : ""}`;
/** Il Reel è cambiato: il video già esportato non vale più. */
const changed = (r) => { S.blobs.delete(r.id); delete r.saved; };
function refreshPage(i) {
  const r = S.reels[i], pg = pageAt(i); if (!pg) return saveSoon();
  pg.querySelector(".t").textContent = r.title || "Reel " + r.n;
  pg.querySelector(".m").textContent = meta(r);
  saveSoon(); // ogni modifica passa di qui
}
/** Primo fotogramma con testo, finché la pagina non è quella attiva. Uno alla volta: ogni video aperto pesa. */
let stillQ = Promise.resolve();
const still = (i) => (stillQ = stillQ.then(() => drawStill(i)).catch(() => {}));
function trimVideos(keep) { if (PHONE) for (const [c, v] of videos) if (c !== keep) { v.pause(); v.removeAttribute("src"); v.load(); videos.delete(c); } }
const editing = () => ["#wordSheet", "#editor"].map($).find((d) => d.open);
const sheetClosed = () => new Promise((ok) => (editing() ? editing().addEventListener("close", ok, { once: true }) : ok()));
async function drawStill(i) {
  await sheetClosed(); // il pannello parola usa gli stessi video: mentre è aperto aspetto
  const reel = S.reels[i], pg = pageAt(i); if (!pg) return;
  await fontsFor(reel.style, reel.font).catch(() => {});
  const live = () => pageAt(i) !== pg || (P.i === i && pg._live); if (live()) return; // pagina attiva già disegnata dall'anteprima o dal pannello: non la tocco, anche in pausa
  const t = (reel.words.find((w) => w.key)?.s ?? reel.words[0]?.s ?? 0.8) + 0.25, p = at(reel, t); trimVideos(p.clip); const v = videoFor(p.clip);
  await seek(v, Math.max(0, p.src)); if (live()) return;
  if (editing()) return drawStill(i); // aperto nel frattempo: il video è già su un altro punto, rifaccio dopo
  pg._still = true;
  if (v.readyState >= 2) return drawFrame(pg._ctx, reel, t, v, v.videoWidth, v.videoHeight);
  const c = await frameAt(files()[p.clip], p.src).catch(() => null); if (!live()) drawFrame(pg._ctx, reel, t, c, c?.width, c?.height);
}

/** Piano B dell'anteprima: se Safari non dà le immagini del video (risparmio energetico, file pesanti) le decodifico io, come nell'esportazione. */
let byHand = false;
async function decodeSeg(reel, k, run, dec) {
  if (k >= reel.segs.length || dec.has(k)) return;
  const g = reel.segs[k], end = g.src + (g.t1 - g.t0) * g.speed; dec.set(k, null); dec.delete(k - 2);
  const on = () => P.run === run && P.playing;
  try {
    for await (const c of frames(files()[g.clip], Math.max(0, g.src), end)) {
      const t = g.t0 + (c.timestamp - g.src) / g.speed;
      while (on() && dec.get(k) && P.t < t) await new Promise(requestAnimationFrame);
      if (!on()) return; dec.set(k, c.canvas); dec.last = c.canvas; // telefono lento: meglio in ritardo che nero
      if (P.t >= g.t1) return;
    }
  } catch (e) { console.warn("anteprima", e); }
}

// anteprima: video muti + audio del Reel da Web Audio, sincronizzati sull'orologio dell'audio
const P = { i: -1, actx: null, src: null, t0: 0, t: 0, playing: false, raf: 0, run: 0 };
async function play(i) {
  if (current !== "results") return;
  stopPlayer(false); const run = P.run; // se nel frattempo si mette in pausa (o si apre un pannello) non parto più
  P.i = i; const reel = S.reels[i], pg = pageAt(i); if (!pg) return;
  pg.querySelector(".paused").hidden = true;
  P.actx ||= new (window.AudioContext || window.webkitAudioContext)();
  P.actx.resume().catch(() => {});
  const first = at(reel, P.t >= reel.dur - 0.1 ? 0 : P.t);
  const startAt = P.t >= reel.dur - 0.1 ? 0 : P.t;
  const v = slotVideo(reel, reel.segs.indexOf(first.seg)); await seek(v, Math.max(0, first.src));
  if (P.run !== run) return;
  const src = P.actx.createBufferSource(); src.buffer = reel.audio || slice(S.audio, reel.a, reel.b, 0.005); src.connect(P.actx.destination);
  P.src = src; P.t0 = P.actx.currentTime + 0.05 - startAt; src.start(P.actx.currentTime + 0.05, startAt); P.playing = true;
  src.onended = () => { if (P.src === src && P.playing) { P.t = 0; play(i); } }; // in loop, come nell'app
  let shown = null, okAt = performance.now(), shownKey = "", miss = 0, hand = byHand; const dec = new Map(); // hand: solo per questa riproduzione
  const loop = () => {
    if (!P.playing || P.i !== i) return;
    // l'audio è l'orologio; tolgo la latenza dell'uscita così immagine e suono coincidono
    P.t = Math.max(0, P.actx.currentTime - P.t0 - (P.actx.outputLatency || 0));
    const p = at(reel, P.t), k = reel.segs.indexOf(p.seg);
    if (hand ||= byHand) {
      decodeSeg(reel, k, run, dec); decodeSeg(reel, k + 1, run, dec);
      shown = dec.get(k) || dec.last || shown;
      drawFrame(pg._ctx, reel, P.t, shown, shown?.videoWidth || shown?.width, shown?.videoHeight || shown?.height); pg._live = true;
      P.raf = requestAnimationFrame(loop); return;
    }
    const vv = slotVideo(reel, k);
    if (k + 1 < reel.segs.length) slotVideo(reel, k + 1); // il prossimo pezzo si prepara in anticipo
    dropSlots(new Set([reel.id + ":" + k, reel.id + ":" + (k + 1), shownKey])); // quello mostrato resta finché il nuovo non è pronto: niente lampi neri sui tagli
    if (shown && shownKey !== reel.id + ":" + k) shown.pause?.();
    if (vv.paused) { vv.playbackRate = p.seg.speed; vv.play().catch((e) => { if (e.name === "NotAllowedError") byHand = true; }); }
    // tiene il video agganciato all'audio: piccole correzioni di velocità, salto solo se è molto indietro
    const drift = vv.currentTime - p.src;
    if (Math.abs(drift) > 0.25 && !vv.seeking) vv.currentTime = p.src;
    else vv.playbackRate = p.seg.speed * (1 - Math.max(-0.08, Math.min(0.08, drift * 1.5)));
    if (vv.readyState >= 2 && !vv.seeking) { shown = vv; shownKey = reel.id + ":" + k; okAt = performance.now(); miss = 0; }
    else if (++miss > (shown ? 20 : 4) && performance.now() - okAt > 700) { // manca da tanti giri, non solo da un giro lento
      hand = true; let keep = null;
      if (shown?.videoWidth) { keep = document.createElement("canvas"); keep.width = 540; keep.height = Math.round(540 * shown.videoHeight / shown.videoWidth); keep.getContext("2d").drawImage(shown, 0, 0, keep.width, keep.height); }
      dropSlots(new Set()); shown = keep;
    }
    drawFrame(pg._ctx, reel, P.t, shown, shown?.videoWidth || shown?.width, shown?.videoHeight || shown?.height); pg._live = true;
    P.raf = requestAnimationFrame(loop);
  };
  loop();
}
function pause(showIcon) {
  stopPlayer(false);
  const pg = pageAt(P.i); if (pg && showIcon) pg.querySelector(".paused").hidden = false;
}
function stopPlayer(reset = true) {
  P.run++; P.playing = false; cancelAnimationFrame(P.raf);
  try { P.src?.stop(); } catch {} P.src = null;
  for (const v of videos.values()) v.pause(); dropSlots(new Set());
  if (reset) { P.i = -1; P.t = 0; }
}
$("#pager").addEventListener("scroll", () => { if (P.playing) { /* la pagina nuova parte da sola */ } }, { passive: true });
$("#resClose").onclick = async () => {
  pause(false);
  if (!(await jobSaved()) && !(await ask(S.job?.saved ? "Non sono riuscito a salvare le ultime modifiche. Se torni all'inizio le perdi." : "Non sono riuscito a salvare questo lavoro. Se torni all'inizio lo perdi.", "Torna all'inizio"))) return;
  if (S.job && !S.job.failed) toast("Lavoro salvato in «I miei lavori» ✓");
  S.job = null; S.reels = []; S.blobs.clear(); goHome();
};

// ── I MIEI LAVORI: si salvano da soli appena creati e a ogni modifica
let saveQ = Promise.resolve(), saveTm = 0;
const pure = (r) => { const { audio, ...x } = r; return x; }; // l'audio degli AURA EDITS lo ricreo alla riapertura
function sources() { return S.mode === "video" ? [S.file] : S.mode === "aura" ? [...files(), AU.song] : [...S.clips, S.song]; }
/** Fotografia del lavoro adesso: da qui in poi le modifiche nuove non la toccano. */
function snap() {
  const n = S.reels.length, name = (S.mode === "video" ? S.file : S.mode === "aura" ? AU.song : S.song).name || "";
  const p0 = pageAt(0), cv = (p0?._live || p0?._still) && p0.querySelector("canvas"); // la prima pagina è vuota se si è andati avanti: tengo la miniatura di prima
  if (cv) try { const c = document.createElement("canvas"); c.width = 108; c.height = 192; c.getContext("2d").drawImage(cv, 0, 0, 108, 192); S.job.thumb = c.toDataURL("image/jpeg", 0.7); } catch {}
  return { row: { mode: S.mode, simple: !!S.simple, n, title: (S.mode !== "aura" && S.reels.find((r) => r.title)?.title) || name.replace(/\.[^.]+$/, "") || "Lavoro" }, blobs: new Map(S.blobs),
    data: structuredClone({ srcs: sources().map((f) => ({ name: f.name || "", size: f.size })), mode: S.mode, simple: !!S.simple, whole: !!S.whole, fps: S.fps, part: S.part, info: S.info, clipInfo: S.clipInfo, songFromVideo: S.mode === "aura" ? AU.songFromVideo : S.songFromVideo, words: S.words, an: S.mode === "aura" ? AU.songData.an : S.an,
      aura: S.mode === "aura" ? { A: AU.A.info, clips: AU.clips.map((c) => c.info) } : null, reels: S.reels.map(pure) }) };
}
function startJob() {
  const job = (S.job = J.newJob()); job.artist = S.mode === "aura" ? AU.artist : S.artist;
  const first = snap(); // appare subito in «I miei lavori», anche se la copia dei video non finisce
  saveQ = saveQ.then(() => J.putState(job, first.data, first.row, first.blobs).then(() => { job.saved = true; }, () => {}));
  copySources(job); return job;
}
/** Copia i video scelti accanto al lavoro. */
function copySources(job) {
  const src = sources();
  saveQ = saveQ.then(async () => {
    try { await J.putSources(job, src); await Promise.race([stillQ, new Promise((ok) => setTimeout(ok, 4000))]); job.ready = true; }
    catch (e) { await noRoom(job, e); }
  });
  saveNow();
}
/** I video non ci stanno: il lavoro resta lo stesso, con testi, stili e tagli. Alla riapertura si riscelgono i video. */
async function noRoom(job, e) {
  console.warn("copia dei video non riuscita", e); job.lite = true;
  await J.dropFiles(job.id).catch(() => {}); // copia a metà: libero lo spazio
  toast(`${J.isFull(e) ? "Spazio finito" : "Non riesco a copiare i video"}: il lavoro resta in «I miei lavori», ma per riaprirlo dovrai riscegliere il video.`, 8000);
}
async function jobFailed(job, e) {
  console.warn("salvataggio non riuscito", e); job.failed = true;
  toast(J.isFull(e) ? (job.saved ? "Spazio finito: le ultime modifiche non sono salvate." : "Spazio finito: questo lavoro non è salvato.") + " Elimina qualche lavoro vecchio da «I miei lavori»." : "Non riesco a salvare questo lavoro nel browser: salva i Reel nelle Foto prima di chiudere.", 8000);
}
function saveSoon() { if (S.job && !S.job.failed) { clearTimeout(saveTm); saveTm = setTimeout(saveNow, 900); } }
function saveNow() {
  clearTimeout(saveTm); const job = S.job; if (!job) return saveQ;
  let shot = job.ready || job.lite ? snap() : null; // pagina che si chiude o lavoro lasciato: conta com'è adesso
  return (saveQ = saveQ.then(async () => {
    if (!job.ready && !job.lite) return; if (!shot) { if (S.job !== job) return; shot = snap(); }
    try { await J.putState(job, shot.data, shot.row, shot.blobs); job.failed = false; job.saved = true; } catch (e) { await jobFailed(job, e); }
  }));
}
/** Aspetta che il lavoro aperto sia al sicuro. */
async function jobSaved() {
  const job = S.job; if (!job) return false; 
  const slow = setTimeout(() => { work.on("Salvo il lavoro", "Copio i video nella memoria del telefono: non chiudere."); work.set(0.6); $("#workStop").hidden = true; }, 400);
  await saveNow(); clearTimeout(slow); if (!$("#working").hidden) work.off(); $("#workStop").hidden = false;
  return !job.failed;
}
document.addEventListener("visibilitychange", () => { if (document.hidden && S.reels.length) saveNow(); });

const mb = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1).replace(".", ",") + " GB" : Math.max(1, Math.round(n / 1e6)) + " MB");
const MODE = { video: "Video", montaggio: "Montaggio", aura: "Aura edits" };
const day = (t) => { const d = new Date(t), h = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }), g = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return g === 0 ? `oggi ${h}` : g === 1 ? `ieri ${h}` : d.toLocaleDateString("it-IT", { day: "numeric", month: "short" }); };
const akey = (a) => (a || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""); // «Nnedy 17» e «NNEDY17» sono la stessa persona
let artists = []; // nomi già usati, dal più recente
function readArtists(L) { const m = new Map(); for (const x of L) if (akey(x.artist) && !m.has(akey(x.artist))) m.set(akey(x.artist), x.artist); artists = [...m.values()]; }
/** Se il nome di un file contiene un artista già usato lo propongo da solo. */
const guessArtist = (fs) => { const n = fs.filter(Boolean).map((f) => akey(f.name)).join("|"); return artists.filter((a) => akey(a).length > 2 && n.includes(akey(a))).sort((a, b) => b.length - a.length)[0] || ""; };
/** Chiede l'artista: nome, "" = nessuno, null = annullato. */
function askArtist(now = "") {
  return new Promise((ok) => {
    let out = null; const done = (v) => { out = v; $("#artDlg").close(); };
    $("#artName").value = now; $("#artChips").innerHTML = artists.slice(0, 30).map((a, k) => `<button type="button" data-k="${k}">${esc(a)}</button>`).join("");
    $("#artChips").querySelectorAll("button").forEach((b) => (b.onclick = () => done(artists[b.dataset.k])));
    $("#artOk").onclick = () => { const v = $("#artName").value.trim().replace(/\s+/g, " ").toUpperCase(); done(artists.find((a) => akey(v) && akey(a) === akey(v)) || (akey(v) ? v : "")); };
    $("#artName").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("#artOk").click(); } };
    $("#artNo").onclick = () => $("#artDlg").close();
    $("#artDlg").addEventListener("close", () => ok(out), { once: true });
    $("#artDlg").showModal();
  });
}
const artUi = () => { for (const [id, a] of [["#artRow", S.artist], ["#aArtRow", AU.artist]]) { $(id + " span").textContent = a || "Scrivi il nome dell'artista"; $(id).classList.toggle("on", !!a); } };
for (const [id, o] of [["#artRow", S], ["#aArtRow", AU]]) $(id).onclick = async () => { const a = await askArtist(o.artist); if (a === null) return; o.artist = a; if (a && !artists.some((x) => akey(x) === akey(a))) artists.unshift(a); artUi(); };

async function jobsCard() {
  const L = await J.list().catch(() => []); readArtists(L);
  $("#jobsSub").textContent = L.length ? `${L.length === 1 ? "1 lavoro salvato" : L.length + " lavori salvati"} su questo dispositivo` : "Qui ritrovi tutto quello che crei";
}
$("#goJobs").onclick = async () => { await renderJobs(); $("#jobs").showModal(); };
$("#jobsClose").onclick = () => $("#jobs").close();
async function renderJobs() {
  let L; try { L = await J.list(); } catch { $("#jobsList").innerHTML = `<p class="hint warn">Questo browser non permette di salvare i lavori (navigazione privata?).</p>`; return; }
  readArtists(L); const shut = new Set([...document.querySelectorAll("#jobsList details:not([open])")].map((d) => d.dataset.a));
  const G = new Map(); for (const x of L) { const k = akey(x.artist); if (!G.has(k)) G.set(k, []); G.get(k).push(x); }
  const none = G.get(""); if (none) { G.delete(""); G.set("", none); } // senza artista: in fondo
  const card = (x) => `<div class="job"><button class="jopen" data-j="${x.id}">${x.thumb ? `<img src="${x.thumb}" alt="" />` : `<span class="noimg"></span>`}<span class="txt"><b>${esc(x.title)}</b><small>${x.simple ? "Testo semplice" : MODE[x.mode]} · ${x.n === 1 ? "1 video" : x.n + " Reel"}</small><small>${day(x.when)} · ${x.lite ? "video da riscegliere" : mb(x.size)}</small></span></button>
    <span class="jend"><button class="jdel" data-j="${x.id}" aria-label="Elimina">${ico("x")}</button><button class="jart" data-j="${x.id}">Artista</button></span></div>`;
  $("#jobsList").innerHTML = L.length ? [...G].map(([k, xs]) => `<details class="jgroup" data-a="${k}" ${shut.has(k) ? "" : "open"}><summary><b class="wide">${k ? esc(xs[0].artist) : "SENZA ARTISTA"}</b><small>${xs.length === 1 ? "1 lavoro" : xs.length + " lavori"}</small><svg class="chev"><use href="#i-chev-down"/></svg></summary>${k ? `<button class="jname" data-a="${k}">Cambia nome artista</button>` : ""}${xs.map(card).join("")}</details>`).join("") : `<p class="hint">Ancora niente. Crea un Reel: lo ritrovi qui, da solo.</p>`;
  const give = async (xs) => { const a = await askArtist(xs[0].artist); if (a === null) return; try { await J.setArtist(xs.map((x) => x.id), a); } catch (e) { fail(e, "Non riesco a salvare il nome."); } renderJobs(); };
  $("#jobsList").querySelectorAll(".jart").forEach((b) => (b.onclick = () => give(L.filter((x) => x.id === b.dataset.j))));
  $("#jobsList").querySelectorAll(".jname").forEach((b) => (b.onclick = () => give(G.get(b.dataset.a))));
  $("#jobsList").querySelectorAll(".jopen").forEach((b) => (b.onclick = () => openJob(b.dataset.j)));
  $("#jobsList").querySelectorAll(".jdel").forEach((b) => (b.onclick = async () => {
    const x = L.find((y) => y.id === b.dataset.j);
    if (!(await ask(`Eliminare «${x.title}»? Non si può recuperare.`, "Elimina"))) return;
    try { await J.remove(x.id); } catch (e) { fail(e, "Non riesco a eliminarlo."); } renderJobs(); jobsCard();
  }));
}
/** I video di questo lavoro non sono in memoria: si riscelgono dal telefono. */
function pickAgain(srcs) {
  return new Promise((ok) => {
    let out = null; $("#againList").textContent = [...new Set(srcs.map((s) => s.name))].join("\n"); $("#againErr").textContent = ""; $("#pickAgain").value = "";
    $("#pickAgain").onchange = (e) => {
      const fs = [...e.target.files]; e.target.value = ""; if (!fs.length) return;
      const got = srcs.map((s) => fs.find((f) => f.name === s.name && f.size === s.size) || fs.find((f) => f.name === s.name)), lost = srcs.filter((_, k) => !got[k]);
      if (srcs.length === 1) out = [fs[0]]; else if (!lost.length) out = got; else return ($("#againErr").textContent = `Manca: ${[...new Set(lost.map((s) => s.name))].join(", ")}. Sceglili tutti insieme.`);
      $("#again").close();
    };
    $("#againNo").onclick = () => $("#again").close();
    $("#again").addEventListener("close", () => ok(out), { once: true }); $("#again").showModal();
  });
}
async function openJob(id) {
  $("#jobs").close(); work.on("Riapro il lavoro", "Ritrovi testi, stili e tagli come li avevi lasciati."); step("riaprivo un lavoro"); let sig = abort.signal;
  try {
    let { data: d, files: fs, blobs, job } = await J.load(id); work.set(0.2);
    const back = d.srcs && fs.length < d.srcs.length;
    if (back) {
      work.off(); fs = await pickAgain(d.srcs); if (!fs) return step(null);
      if (d.mode === "video" && Math.abs((await probe(fs[0])).duration - d.info.duration) > 0.5) throw new Error("Questo è un altro video: scegli quello del lavoro.");
      work.on("Riapro il lavoro", "Ritrovi testi, stili e tagli come li avevi lasciati."); job.ready = false; sig = abort.signal;
    }
    if (sig.aborted) throw stopped();
    const song = d.mode === "video" ? null : fs[fs.length - 1];
    const audio = d.mode === "video" ? await loadAudio(fs[0], d.part[0], d.part[1]) : await loadAudio(song); work.set(0.7);
    let au = null;
    if (d.mode === "aura") {
      const A = { file: fs[fs.length - 2], info: d.aura.A }; A.audio = A.info.hasAudio ? await loadAudio(A.file, 0, Math.min(A.info.duration, 20)).catch(() => null) : null;
      au = { A, clips: d.aura.clips.map((info, k) => ({ file: fs[k], info })), song, songFromVideo: d.songFromVideo, songData: { audio, an: d.an } };
      for (const r of d.reels) if (r.style !== "aura") auraText(r); // fatti prima che la scritta si potesse cambiare
      for (const r of d.reels) r.audio = makeAura(A, au.clips, au.songData, r.variant, r.n).audio;
    }
    await loadFonts(); if (d.reels.length > 12) await loadFontList(); await firstFonts(d.reels); work.set(0.9);
    if (sig.aborted) throw stopped();
    forgetSinks(); resetVideos(); if (au) Object.assign(AU, au);
    Object.assign(S, { mode: d.mode, simple: !!d.simple, whole: !!d.whole, fps: d.fps, part: d.part, info: d.info, words: d.words, an: d.an, audio, heard: null, reels: d.reels, blobs, job });
    if (d.mode === "video") S.file = fs[0];
    if (d.mode === "montaggio") Object.assign(S, { clips: fs.slice(0, -1), clipInfo: d.clipInfo, song, songFromVideo: d.songFromVideo });
    S.poster = d.mode === "video" ? await grabPoster(S.file, S.part[0] + 1) : null;
    S.artist = AU.artist = job.artist; setupKey = ""; work.set(1); work.off(); openResults(); if (back) copySources(job);
  } catch (e) { work.off(); fail(e, "Non riesco a riaprire questo lavoro."); }
  step(null);
}

// ── AURA EDITS (come AuraSheet dell'app)
$("#goAura").onclick = () => { AU.hint = false; auraUi(); $("#aura").showModal(); };
$("#auraClose").onclick = () => $("#aura").close();
const mark = (row, on) => { $(row).classList.toggle("on", !!on); $(row + " .end use").setAttribute("href", on ? "#i-check" : "#i-next"); };
function auraMissing() {
  if (AU.loading) return "Sto caricando…";
  if (!AU.A) return "Scegli il video aura."; if (!AU.song) return "Scegli la canzone."; return null;
}
function auraUi() {
  $("#aVidSub").textContent = AU.A ? "Video scelto" : "Il momento con aura: parte con il suo audio";
  $("#aVidLbl").textContent = AU.A ? "Cambia video" : "Scegli il video aura"; mark("#aVidRow", AU.A);
  const n = AU.clips.length;
  $("#aClipsSub").textContent = n ? (n === 1 ? "1 clip scelta" : `${n} clip scelte`) : "Facoltative: senza clip uso il video aura";
  $("#aClipsLbl").textContent = n ? "Cambia clip" : "Scegli le clip"; mark("#aClipsRow", n);
  $("#aSongSub").textContent = AU.song ? (AU.songFromVideo ? "Audio di " : "") + AU.song.name.replace(/\.[^.]+$/, "") : "Parte dal drop, dopo il video aura";
  mark("#aSongRow", AU.song && !AU.songFromVideo); mark("#aSongVidRow", AU.song && AU.songFromVideo);
  if (!AU.artist && AU.song) AU.artist = guessArtist([AU.song, AU.A?.file]); artUi();
  const m = auraMissing(); $("#auraWhy").hidden = !(m && (AU.hint || AU.loading)); $("#auraWhy").textContent = m || "";
  $("#auraGo").classList.toggle("dim", !!m);
}
async function pickOne(f, check) { AU.loading++; auraUi(); try { const p = await probe(f); check(p); return p; } catch (e) { fail(e, "Non riesco ad aprire questo file."); return null; } finally { AU.loading--; auraUi(); } }
$("#pickAura").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  const p = await pickOne(f, (p) => { if (!p.hasVideo) throw new Error("Nel file non c'è video."); }); if (p) { AU.A = { file: f, info: p }; auraUi(); } };
$("#pickAuraClips").onchange = async (e) => { const fs = [...e.target.files].slice(0, 40); e.target.value = ""; if (!fs.length) return;
  AU.loading++; auraUi(); const ok = [];
  for (const f of fs) { try { const p = await probe(f); if (p.hasVideo && p.duration > 0.3) ok.push({ file: f, info: p }); } catch {} }
  AU.loading--; AU.clips = ok; auraUi(); if (ok.length < fs.length) toast("Alcune clip non si aprono: le ho saltate.", 4000); };
for (const [id, fromVideo] of [["#pickAuraSong", false], ["#pickAuraSongVid", true]]) $(id).onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  const p = await pickOne(f, (p) => { if (!p.hasAudio) throw new Error("In questo file non c'è audio."); }); if (p) { AU.song = f; AU.songFromVideo = fromVideo; auraUi(); } };
$("#auraGo").onclick = async () => {
  if (auraMissing()) { AU.hint = true; return auraUi(); }
  $("#aura").close(); work.on("Leggo il video aura", "Tutto sul telefono. I tuoi video non escono da qui.");
  try {
    const intro = Math.min(AU.A.info.duration, 20);
    AU.A.audio = AU.A.info.hasAudio ? await loadAudio(AU.A.file, 0, intro).catch(() => null) : null; work.set(0.3, "Leggo la canzone");
    const sa = await loadAudio(AU.song); work.set(0.7, "Creo gli edit");
    AU.songData = { audio: sa, an: analyse(sa) };
    S.mode = "aura"; S.simple = S.whole = false; S.audio = sa; S.blobs.clear(); forgetSinks(); resetVideos();
    S.reels = [0, 1, 2].map((v) => makeAura(AU.A, AU.clips, AU.songData, v, v + 1));
    count("generati", 3); work.set(1); work.off(); openResults(); startJob();
  } catch (e) { work.off(); fail(e, "Non riesco a creare gli AURA EDITS."); }
};

// ── Cambia stile (di un Reel)
let styleFor = 0;
const asChosen = (r) => Object.assign(r, { auto: false, lay: null, y: null, pal: null }); // stile scelto a mano: come nella scheda, e «Rigenera» lo tiene
function openStyleSheet(i) {
  pause(false); styleFor = i;
  $("#styleList").innerHTML = Object.entries(S.simple ? { ...SIMPLE, ...STYLES } : STYLES).map(([k, s]) => `<button class="scard ${S.reels[i].style === k ? "on" : ""}" data-s="${k}"><canvas width="224" height="380"></canvas><span>${esc(s.name)}</span></button>`).join("")
    + `<button class="scard all" id="openLib2"><span class="allbox">2000 STILI<br/>2647 FONT</span><span>Tutti gli stili</span></button>`;
  $("#openLib2").onclick = () => { $("#styleSheet").close(); const r = S.reels[styleFor]; openLib({ style: r.style, font: r.font }, (st, f) => { r.style = st || "urban"; r.font = f; asChosen(r); changed(r); fontsFor(r.style, r.font).then(() => { refreshPage(styleFor); play(styleFor); }); }); };
  document.querySelectorAll("#styleList .scard:not(.all)").forEach((b) => {
    const c = b.querySelector("canvas").getContext("2d"); c.setTransform(224 / W, 0, 0, 380 / H, 0, 0); fontsFor(b.dataset.s).catch(() => {}).then(() => drawSample(c, b.dataset.s, 1.2, S.poster));
    b.onclick = () => {
      const r = S.reels[styleFor]; r.style = b.dataset.s; r.font = null; asChosen(r); changed(r);
      document.querySelectorAll("#styleList .scard").forEach((x) => x.classList.toggle("on", x === b));
      const n = styleFor; fontsFor(r.style).catch(() => {}).then(() => { refreshPage(n); play(n); });
    };
  });
  $("#styleSheet").showModal();
}
$("#styleDone").onclick = () => $("#styleSheet").close();

// ── Parola (come il pannello parola dell'app)
const COLORS = ["#ffffff", "#ff6a13", "#ff2a3c", "#ffd400", "#35ff7a", "#2ef3ff", "#6f9bff", "#ff3df0", "#111111"];
let wSel = null;
function openWord(i, wi) {
  wSel = { i, wi, was: S.reels[i].words[wi].w }; const w = S.reels[i].words[wi];
  $("#wText").value = w.w; $("#wScale").value = w.scale || 1; $("#wDy").value = w.dy || 0; $("#wKey").checked = !!w.key;
  $("#wColors").innerHTML = COLORS.map((c) => `<button data-c="${c}" style="background:${c}" class="${w.color === c ? "on" : ""}"></button>`).join("");
  $("#wReset").hidden = !(w.color || w.scale || w.dy);
  document.querySelectorAll("#wColors button").forEach((b) => (b.onclick = () => edit((w) => (w.color = b.dataset.c))));
  altUi(); $("#wordSheet").showModal(); drawSel();
}
/** Parola dubbia: riascolta, confermala o prendi quella sentita dal secondo ascolto. */
function altUi() {
  const w = S.reels[wSel.i].words[wSel.wi], alt = (w.d && w.alt || []).map((x) => clean(x)).filter(Boolean);
  $("#wAlt").innerHTML = `<button data-x="play">▶ Riascolta</button>${w.d ? `<button data-x="ok">✓ È giusta</button>${alt.map((x) => `<button data-x="alt" data-w="${esc(x)}">${esc(x)}</button>`).join("")}` : ""}`;
  $("#wAlt").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    if (b.dataset.x === "play") return hearWord();
    if (b.dataset.x === "alt") { $("#wText").value = b.dataset.w; edit((w) => (w.w = b.dataset.w)); }
    sure(wSel.i, wSel.wi); altUi();
  }));
}
/** La parola è controllata: non è più dubbia in nessun Reel (gi = posto nel testo intero). */
function sure(i, wi) {
  const w = S.reels[i].words[wi], gi = w.gi; delete w.d; delete w.alt;
  if (gi == null || S.reels[i].own) return;
  if (S.words?.[gi]) { delete S.words[gi].d; delete S.words[gi].alt; }
  for (const r of S.reels) if (!r.own) for (const x of r.words) if (x.gi === gi) { delete x.d; delete x.alt; }
}
let hearSrc = null;
function hearWord() {
  const r = S.reels[wSel.i], w = r.words[wSel.wi], buf = r.audio || S.audio, off = r.audio ? 0 : r.a;
  P.actx ||= new (window.AudioContext || window.webkitAudioContext)(); P.actx.resume().catch(() => {});
  try { hearSrc?.stop(); } catch {}
  const a = Math.max(0, off + w.s - 0.9), b = Math.min(buf.duration, off + w.e + 0.7);
  hearSrc = P.actx.createBufferSource(); hearSrc.buffer = buf; hearSrc.connect(P.actx.destination); hearSrc.start(0, a, Math.max(0.1, b - a));
}
function edit(f) {
  const r = S.reels[wSel.i], w = r.words[wSel.wi]; f(w); changed(r);
  document.querySelectorAll("#wColors button").forEach((b) => b.classList.toggle("on", b.dataset.c === w.color));
  $("#wReset").hidden = !(w.color || (w.scale && w.scale !== 1) || w.dy); drawSel();
}
function drawSel() { const r = S.reels[wSel.i], w = r.words[wSel.wi], pg = pageAt(wSel.i); pg._live = true; P.t = w.s + 0.3; const p = at(r, P.t), v = videoFor(p.clip); drawFrame(pg._ctx, r, P.t, v.readyState >= 2 ? v : null, v.videoWidth, v.videoHeight);
  if (v.readyState < 2 || Math.abs(v.currentTime - p.src) > 0.2) seek(v, Math.max(0, p.src)).then(() => { if (wSel && $("#wordSheet").open && v.readyState >= 2 && Math.abs(v.currentTime - p.src) < 0.2) drawSel(); }); }
$("#wText").oninput = (e) => { edit((w) => (w.w = e.target.value)); if (S.reels[wSel.i].words[wSel.wi].d) { sure(wSel.i, wSel.wi); altUi(); } };
$("#wScale").oninput = (e) => edit((w) => (w.scale = +e.target.value));
$("#wDy").oninput = (e) => edit((w) => (w.dy = +e.target.value));
$("#wKey").onchange = (e) => edit((w) => (w.key = e.target.checked));
$("#wReset").onclick = () => { edit((w) => { delete w.color; delete w.scale; delete w.dy; }); $("#wScale").value = 1; $("#wDy").value = 0; };
$("#wDone").onclick = () => { $("#wordSheet").close(); };
$("#wordSheet").addEventListener("close", () => { try { hearSrc?.stop(); } catch {} if (wSel && S.reels[wSel.i]) { const now = S.reels[wSel.i].words[wSel.wi]?.w; if (now && now !== wSel.was) { learn([wSel.was], now); spread(); } refreshPage(wSel.i); play(wSel.i); } });

// ── EDIT: come Final Cut Pro. Sopra il video, sotto la timeline: i testi sono pezzi viola che si trascinano, si allungano dai bordi e si tagliano.
let ed = null; // { i, ids: parole scelte, all: tutto il testo, words: timeline a parole, z: pixel al secondo, tab, undo, redo }. Le correzioni fatte qui valgono solo qui
const EDKEYS = ["ox", "oy", "tsize", "tcolor", "tcase", "fixed", "title"], TLPAD = 14, TLH = { rule: 22, clip: 28, clipH: 40, film: 74, filmH: 40, wave: 116, waveH: 34, tot: 152 };
const edReel = () => S.reels[ed.i];
const edShot = () => { const r = edReel(), o = { words: structuredClone(r.words) }; for (const k of EDKEYS) o[k] = r[k]; return o; };
const edPut = (o) => { const r = edReel(); r.words = structuredClone(o.words); for (const k of EDKEYS) o[k] == null ? delete r[k] : (r[k] = o[k]); };
/** Prima di ogni modifica: così si torna indietro di un passo. Dalla prima modifica le frasi restano quelle che vedi (fixed). */
function edMark() {
  ed.undo.push(edShot()); if (ed.undo.length > 80) ed.undo.splice(1, 1); ed.redo = [];
  const r = edReel(); if (!r.fixed) { const L = linesOf(r); for (const w of r.words) delete w.ls; for (const g of L) r.words[g[0]].ls = true; r.fixed = true; }
}
function edStep(from, to) { edStop(); const o = ed[from].pop(); if (!o) return; ed[to].push(edShot()); edPut(o); edGo(P.t, true); }
function openEdit(i) {
  pause(false); if (P.i !== i) { P.i = i; P.t = 0; }
  const pg = pageAt(i);
  ed = { i, ids: [], all: false, words: false, tab: "text", z: innerWidth < 760 ? 64 : 90, undo: [], redo: [], cv: pg.querySelector("canvas"), first: null }; ed.first = edShot();
  $("#edStage").append(ed.cv); $("#editor").showModal();
  edPeaks(); edThumbs(); edGo(P.t, true); const t = $("#tl"); t.scrollLeft = P.t * ed.z - t.clientWidth / 3; edTime();
}
/** I pezzi della timeline: frasi, oppure parole. */
function edClips() {
  const r = edReel(), L = spans(r); if (!ed.words) return L;
  return L.flatMap((g) => g.ids.map((i, k) => ({ ids: [i], s: r.words[i].s, e: Math.max(r.words[i].s + 0.05, g.ids[k + 1] != null ? r.words[g.ids[k + 1]].s : g.e), last: g.ids[k + 1] == null })));
}
const edSel = () => (ed.all ? edReel().words.map((_, k) => k) : ed.ids);
const edAt = (t) => edClips().find((c) => t >= c.s - 0.001 && t < c.e);
/** Va al tempo t. pick: sceglie il testo che c'è lì. */
function edGo(t, pick) {
  P.t = Math.max(0, Math.min(edReel().dur - 0.02, t)); if (pick && !ed.all) ed.ids = edAt(P.t)?.ids || [];
  edUi(); edSeek();
}
/** Sceglie un pezzo e porta il video dove si legge. */
function edPick(ids) { ed.all = false; ed.ids = ids; const c = edClips().find((x) => x.ids[0] === ids[0]); if (c && !(P.t >= c.s && P.t < c.e)) P.t = c.s + Math.min(0.1, (c.e - c.s) / 2); edUi(); edSeek(); }
/** Sceglie il pezzo che contiene questa parola (dopo una modifica i posti cambiano). */
const edFind = (w) => { const k = edReel().words.indexOf(w), c = edClips().find((x) => x.ids.includes(k)); if (c) edPick(c.ids); else edGo(P.t, true); };

function edUi() {
  const r = edReel(), C = edClips(), ws = r.words, sel = new Set(edSel()); $("#edUndo").disabled = !ed.undo.length; $("#edRedo").disabled = !ed.redo.length;
  $("#tlIn").style.width = r.dur * ed.z + TLPAD * 2 + "px";
  $("#tlClips").innerHTML = C.map((c, n) => `<div class="tc${sel.has(c.ids[0]) ? " on" : ""}" data-n="${n}" style="left:${(TLPAD + c.s * ed.z).toFixed(1)}px;width:${Math.max(3, (c.e - c.s) * ed.z - 1).toFixed(1)}px"><i></i><span>${esc(c.ids.map((i) => ws[i].w).join(" "))}</span><i class="r"></i></div>`).join("");
  $("#edAll").classList.toggle("on", ed.all); $("#edWords").classList.toggle("on", ed.words);
  $("#edCase").textContent = isLow(r) ? "aa" : "AA";
  document.querySelectorAll("#edTools [data-p]").forEach((b) => b.classList.toggle("on", b.dataset.p === ed.tab));
  $("#edHint").textContent = ed.note || (!ws.length ? "Qui non c'è testo: tocca «Aggiungi»" : ""); ed.note = "";
  edPane(); edTime(); edWave();
}
const edApply = (f) => { const r = edReel(); for (const i of edSel()) f(r.words[i]); };
/** La riga sotto il video: il testo scelto, la grandezza o il colore. */
function edPane() {
  const r = edReel(), B = $("#edPane"), sel = edSel(), w = r.words[sel[0]], all = ed.all;
  if (!w) { B.innerHTML = `<p class="edempty">Tocca un testo nella timeline</p>`; return; }
  const every = all && S.reels.length > 1 ? `<button class="eb s" data-x="every">Su tutti i Reel</button>` : "";
  if (ed.tab === "size") {
    B.innerHTML = `<span class="aa small">A</span><input type="range" id="edSize" min="0.5" max="2.5" step="0.05" value="${(all ? r.tsize : w.scale) || 1}" aria-label="Grandezza" /><span class="aa">A</span>${every}`;
    let m = false; $("#edSize").oninput = (e) => { if (!m) { edMark(); m = true; } const v = +e.target.value; all ? (r.tsize = v) : edApply((x) => (x.scale = v)); edPaint(); }; $("#edSize").onchange = () => { m = false; $("#edUndo").disabled = false; };
  } else if (ed.tab === "color") {
    const c0 = all ? r.tcolor : w.color;
    B.innerHTML = `<div class="colors">${["#f4b414", ...COLORS].map((c) => `<button data-c="${c}" style="background:${c}" class="${c0 === c ? "on" : ""}" aria-label="Colore ${c}"></button>`).join("")}</div>${every}`;
    B.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { edMark(); const c = b.dataset.c; if (all) { r.tcolor = c; r.words.forEach((x) => delete x.color); } else edApply((x) => (x.color = c)); edUi(); edPaint(); }));
  } else if (all) {
    B.innerHTML = `<button class="eb" data-x="mid">Al centro</button><button class="eb" data-x="back">Posizione di prima</button>${every}`;
    B.querySelector('[data-x="mid"]').onclick = () => { edMark(); const b = boxOf(r, P.t); if (b) edShift(0.5 - (b.x0 + b.x1) / 2, 0); edUi(); edPaint(); };
    B.querySelector('[data-x="back"]').onclick = () => { edMark(); delete r.ox; delete r.oy; r.words.forEach((x) => { delete x.dx; delete x.dy; }); edUi(); edPaint(); };
  } else edTextRow(B, r, sel);
  B.querySelector('[data-x="every"]')?.addEventListener("click", () => {
    for (const o of S.reels) if (o !== r) { for (const k of ["ox", "oy", "tsize", "tcolor", "tcase"]) r[k] == null ? delete o[k] : (o[k] = r[k]); changed(o); }
    ed.every = true; toast(`Fatto: stessa posizione, grandezza e colore su tutti i ${S.reels.length} Reel.`);
  });
}
function edTextRow(B, r, ids) {
  B.innerHTML = `<input class="field" id="edText" enterkeyhint="done" autocomplete="off" autocapitalize="off" aria-label="Testo scelto" />`;
  const inp = $("#edText"), was = ids.map((i) => r.words[i].w).join(" "), base = structuredClone(r.words), first = base[ids[0]], tail = base[ids[ids.length - 1]]; let marked = false; inp.value = was;
  const put = (text) => { // riparto sempre dalle parole di prima: i tempi non si rovinano mentre scrivi
    const old = r.words; r.words = structuredClone(base); const nw = rewrite(r, ids, text, false); if (!nw) { r.words = old; return; }
    if (!marked) { const now = r.words; r.words = old; edMark(); if (!ed.words) { now.forEach((w, k) => (r.words[k].ls ? (w.ls = true) : delete w.ls)); base.forEach((w, k) => (r.words[k].ls ? (w.ls = true) : delete w.ls)); } r.words = now; marked = true; }
    nw.forEach((w) => delete w.ls); if (first.ls || !ed.words) nw[0].ls = true; if (tail.h != null) nw[nw.length - 1].h = tail.h;
    r.words.splice(ids[0], ids.length, ...nw); ed.ids = nw.map((_, k) => ids[0] + k); const el = $("#tlClips .on span"); if (el) el.textContent = text; edPaint();
  };
  inp.oninput = () => put(inp.value);
  inp.onfocus = () => edStop();
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") inp.blur(); };
  inp.onchange = () => { if (!inp.value.trim()) { inp.value = was; put(was); } if (ed.words) ed.ids = ed.ids.slice(0, 1); edUi(); };
}

// ── timeline
const tx = (t) => TLPAD + t * ed.z, xt = (x) => (x - TLPAD) / ed.z;
/** Posizione della testina e orologio. In riproduzione la timeline scorre da sola. */
function edTime(follow) {
  const x = tx(P.t), T = $("#tl"); $("#tlHead").style.transform = `translateX(${x}px)`; $("#edClock").textContent = clock(P.t);
  if (follow && (x > T.scrollLeft + T.clientWidth * 0.6 || x < T.scrollLeft)) T.scrollLeft = x - T.clientWidth * (x < T.scrollLeft ? 0.1 : 0.6);
}
function edZoom(z, at) {
  const T = $("#tl"), r = edReel(), min = (T.clientWidth - TLPAD * 2) / r.dur, x = at ?? tx(P.t) - T.scrollLeft, t = xt(T.scrollLeft + x);
  ed.z = Math.max(Math.min(min, 60), Math.min(420, z)); $("#tlIn").style.width = r.dur * ed.z + TLPAD * 2 + "px"; T.scrollLeft = tx(t) - x; edUi();
}
/** Forma d'onda del Reel, un valore ogni 10 ms. */
function edPeaks() {
  const r = edReel(), b = r.audio || S.audio, L = b.getChannelData(0), hop = b.sampleRate / 100, a0 = r.audio ? 0 : r.a * b.sampleRate, n = Math.ceil(r.dur * 100), K = new Float32Array(n); let top = 0.01;
  for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.floor(a0 + i * hop), z = Math.min(L.length, k + hop); k < z; k += 5) { const v = Math.abs(L[k]); if (v > m) m = v; } K[i] = m; if (m > top) top = m; }
  ed.peaks = K; ed.top = top;
}
/** Miniature del video: poche, una alla volta, solo mentre non si riproduce. */
async function edThumbs() {
  const me = ed, r = edReel(), n = Math.max(6, Math.min(PHONE ? 26 : 48, Math.ceil(r.dur / 0.8))); me.th = r.dur / n; me.thumbs = [];
  await new Promise((ok) => setTimeout(ok, 350));
  for (let k = 0; k < n; k++) {
    while (ed === me && (me.run || me.busy || me.drag)) await new Promise((ok) => setTimeout(ok, 200)); if (ed !== me) return;
    const p = at(r, (k + 0.5) * me.th), im = await frameAt(files()[p.clip], p.src).catch(() => null); if (ed !== me) return; if (!im) continue;
    const c = document.createElement("canvas"); c.width = 46; c.height = 80; c.getContext("2d").drawImage(im, 0, 0, 46, 80); me.thumbs[k] = c; edWave();
  }
}
/** Righello, video e audio: disegno solo la parte che si vede. */
let waveRaf = 0;
function edWave() { cancelAnimationFrame(waveRaf); waveRaf = requestAnimationFrame(() => {
  if (!ed) return; const T = $("#tl"), cv = $("#tlCv"), w = T.clientWidth, h = TLH.tot, d = Math.min(3, devicePixelRatio || 1), r = edReel(), sl = T.scrollLeft, z = ed.z, c = cv.getContext("2d");
  if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = h * d; cv.style.width = w + "px"; cv.style.height = h + "px"; } c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
  const x0 = Math.max(0, TLPAD - sl), x1 = Math.min(w, tx(r.dur) - sl); if (x1 <= x0) return;
  const stepS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * z >= 58) || 60; c.font = "10px -apple-system, sans-serif"; c.fillStyle = "#8e8e93"; c.strokeStyle = "#48484a"; c.beginPath();
  for (let k = Math.max(0, Math.floor(xt(sl) / stepS)); k * stepS <= r.dur; k++) { const x = tx(k * stepS) - sl; if (x > w) break; c.moveTo(x + 0.5, 6); c.lineTo(x + 0.5, TLH.rule); const t = k * stepS; c.fillText(stepS < 1 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}` : fmtT(t), x + 4, 14); for (let q = 1; q < 5; q++) { const y = x + (q * stepS * z) / 5; c.moveTo(y + 0.5, 17); c.lineTo(y + 0.5, TLH.rule); } } c.stroke();
  // video
  c.save(); c.beginPath(); c.roundRect ? c.roundRect(x0, TLH.film, x1 - x0, TLH.filmH, 5) : c.rect(x0, TLH.film, x1 - x0, TLH.filmH); c.clip(); c.fillStyle = "#1f3a5f"; c.fillRect(x0, TLH.film, x1 - x0, TLH.filmH);
  const tw = 23; for (let k = Math.floor((sl - TLPAD) / tw); ; k++) { const x = TLPAD + k * tw - sl; if (x > x1) break; const m = ed.thumbs?.[Math.floor(xt(x + sl + tw / 2) / ed.th)]; if (m && x + tw > x0) c.drawImage(m, x, TLH.film, tw - 0.5, TLH.filmH); }
  if (r.segs.length > 1) { c.fillStyle = "#000"; for (const s of r.segs) { const x = tx(s.t0) - sl; if (x > x0 && x < x1) c.fillRect(x - 0.75, TLH.film, 1.5, TLH.filmH); } } c.restore();
  // audio
  c.fillStyle = "#12351f"; c.fillRect(x0, TLH.wave, x1 - x0, TLH.waveH); c.fillStyle = "#3fbf6d";
  for (let x = Math.floor(x0); x < x1; x++) { let m = 0; for (let i = Math.max(0, Math.floor(xt(x + sl) * 100)), e = Math.max(i + 1, Math.floor(xt(x + 1 + sl) * 100)); i < e && i < ed.peaks.length; i++) if (ed.peaks[i] > m) m = ed.peaks[i]; const y = Math.pow(m / ed.top, 1.6) * TLH.waveH; c.fillRect(x, TLH.wave + TLH.waveH - y, 1, y); }
}); }
$("#tl").addEventListener("scroll", edWave, { passive: true });
addEventListener("resize", () => ed && edUi());

/** Aggancio come in Final Cut: alla testina, ai bordi degli altri testi, all'inizio e alla fine. */
function edSnap(t, skip) {
  const r = edReel(), E = [0, r.dur, P.t]; edClips().forEach((c) => { if (!skip.has(c.ids[0])) E.push(c.s, c.e); });
  let b = null; for (const x of E) if (Math.abs(x - t) * ed.z < 8 && (b == null || Math.abs(x - t) < Math.abs(b - t))) b = x; return b;
}
/** Sposta nel tempo il testo scelto. Le frasi si possono anche scavalcare; le parole restano tra le loro vicine. */
function edMove(ids, d) {
  const r = edReel(), ws = r.words, a = ids[0], b = ids[ids.length - 1], mv = (w) => { w.s += d; w.e += d; if (w.h != null) w.h += d; };
  if (ed.all) { d = Math.max(-ws[0].s, Math.min(r.dur - 0.2 - Math.max(...ws.map((w) => w.s)), d)); ws.forEach(mv); return ws[a]; }
  if (ed.words) { const lo = a ? ws[a - 1].s + 0.05 : 0, hi = (ws[a + 1] ? ws[a + 1].s : r.dur) - 0.05; d = Math.max(lo - ws[a].s, Math.min(Math.max(lo, hi) - ws[a].s, d)); mv(ws[a]); return ws[a]; }
  d = Math.max(-ws[a].s, Math.min(r.dur - 0.2 - ws[a].s, d)); const me = ids.map((i) => ws[i]); me.forEach(mv);
  const G = linesOf(r).map((g) => g.map((i) => ws[i])), mine = G.find((g) => g[0] === me[0]);
  for (const g of G) if (g !== mine && Math.abs(g[0].s - mine[0].s) < 0.12) { d = mine[0].s >= g[0].s ? g[0].s + 0.12 - mine[0].s : g[0].s - 0.12 - mine[0].s; me.forEach(mv); break; } // mai due testi nello stesso istante
  r.words = G.sort((x, y) => x[0].s - y[0].s).flat(); return me[0];
}
/** Allunga o accorcia il testo scelto da un bordo. */
function edTrim(c, side, t) {
  const r = edReel(), ws = r.words, g = c.ids.map((i) => ws[i]), prev = ws[c.ids[0] - 1], last = g[g.length - 1], nx = ws[c.ids[c.ids.length - 1] + 1];
  if (side < 0) { t = Math.max(prev ? prev.s + 0.08 : 0, Math.min(c.e - 0.15, t)); g.forEach((w, k) => { if (!k || w.s < t + k * 0.03) w.s = t + k * 0.03; w.e = Math.max(w.e, w.s + 0.05); }); }
  else if (ed.words && !c.last) { nx.s = Math.max(g[0].s + 0.08, Math.min((ws[c.ids[0] + 2]?.s ?? r.dur) - 0.05, t)); nx.e = Math.max(nx.e, nx.s + 0.05); }
  else last.h = Math.max(g[0].s + 0.15, Math.min(nx ? nx.s : r.dur, t));
  return g[0];
}
$("#tlClips").onpointerdown = (e) => {
  const el = e.target.closest(".tc"); if (!el || !ed || e.button) return; const touch = e.pointerType === "touch", c = edClips()[+el.dataset.n];
  if (ed.run) edStop();
  if (touch && !el.classList.contains("on")) return; // col dito: prima si tocca per sceglierlo, così scorrere resta facile
  e.preventDefault(); document.activeElement?.blur?.(); el.setPointerCapture(e.pointerId);
  const T = $("#tl"), B = el.getBoundingClientRect(), hw = Math.min(touch ? 16 : 8, B.width / 3), side = ed.all ? 0 : e.clientX - B.left < hw ? -1 : B.right - e.clientX < hw ? 1 : 0;
  const X0 = e.clientX + T.scrollLeft, skip = new Set(ed.all ? edSel() : c.ids), ref = ed.all ? edClips()[0] : c, els = ed.all ? [...document.querySelectorAll("#tlClips .tc")] : [el]; let d = 0, on = false;
  const mv = (m) => {
    if (!on && Math.abs(m.clientX - e.clientX) < 4) return; if (!on) { on = true; ed.drag = true; document.querySelectorAll("#tlClips .on").forEach((x) => ed.all || x.classList.remove("on")); els.forEach((x) => x.classList.add("on", "mv")); }
    const V = T.getBoundingClientRect(); if (m.clientX > V.right - 28) T.scrollLeft += 10; else if (m.clientX < V.left + 28) T.scrollLeft -= 10;
    d = (m.clientX + T.scrollLeft - X0) / ed.z; let s = null;
    if (side <= 0) { s = edSnap(ref.s + d, skip); if (s != null) d = s - ref.s; } if ((side > 0 || (!side && s == null)) && !ed.all) { s = edSnap(c.e + d, skip); if (s != null) d = s - c.e; }
    if (side <= 0) d = Math.max(-ref.s, d);
    $("#tlSnap").hidden = s == null; if (s != null) $("#tlSnap").style.transform = `translateX(${tx(s)}px)`;
    if (!side) els.forEach((x) => (x.style.transform = `translateX(${d * ed.z}px)`));
    else { const s1 = side < 0 ? Math.min(c.e - 0.15, c.s + d) : c.s, e1 = side > 0 ? Math.max(c.s + 0.15, c.e + d) : c.e; el.style.left = tx(s1) + "px"; el.style.width = (e1 - s1) * ed.z - 1 + "px"; }
    $("#edHint").textContent = (side < 0 ? "Inizio " : side > 0 ? "Fine " : "") + clock((side > 0 ? c.e : ref.s) + d) + `  (${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(2).replace(".", ",")} s)`;
  };
  const up = (u) => {
    el.removeEventListener("pointermove", mv); if (!ed) return; ed.drag = false; $("#tlSnap").hidden = true;
    if (!on || u.type === "pointercancel") { if (on) edUi(); else if (!touch || !ed.all) edPick(c.ids); return; }
    edMark(); const w = side ? edTrim(c, side, (side < 0 ? c.s : c.e) + d) : edMove(c.ids, d);
    if (ed.all) edGo(P.t); else { const k = edReel().words.indexOf(w), n = edClips().find((x) => x.ids.includes(k)); if (n && !side) P.t = n.s; edFind(w); }
  };
  el.addEventListener("pointermove", mv); for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, up, { once: true });
};
$("#tlClips").onclick = (e) => { const el = e.target.closest(".tc"); if (el && ed && !el.classList.contains("on")) edPick(edClips()[+el.dataset.n].ids); };
$("#tlClips").ondblclick = () => { if (!ed) return; ed.tab = "text"; ed.all = false; edUi(); $("#edText")?.focus(); $("#edText")?.select(); };
// la testina si trascina dal righello; un tocco sul video o sull'audio la porta lì
$("#tlRule").onpointerdown = (e) => {
  if (!ed) return; e.preventDefault(); edStop(); document.activeElement?.blur?.(); const T = $("#tl"), R = $("#tlRule"), go = (m) => { const V = T.getBoundingClientRect(); if (m.clientX > V.right - 20) T.scrollLeft += 12; else if (m.clientX < V.left + 20) T.scrollLeft -= 12; edGo(xt(m.clientX - V.left + T.scrollLeft), true); };
  R.setPointerCapture(e.pointerId); go(e); R.addEventListener("pointermove", go); for (const n of ["pointerup", "pointercancel"]) R.addEventListener(n, () => R.removeEventListener("pointermove", go), { once: true });
};
$("#tl").onclick = (e) => { if (!ed || e.target.closest(".tc") || e.target.id === "tlRule") return; edStop(); ed.all = false; edGo(xt(e.clientX - $("#tl").getBoundingClientRect().left + $("#tl").scrollLeft), true); };
$("#tl").addEventListener("wheel", (e) => { if (!ed || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); edZoom(ed.z * Math.exp(-e.deltaY * 0.01), e.clientX - $("#tl").getBoundingClientRect().left); }, { passive: false });
{ let g = null; const D = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); // due dita: zoom della timeline
  $("#tl").addEventListener("touchstart", (e) => { if (e.touches.length === 2 && ed) g = { d: D(e), z: ed.z }; }, { passive: true });
  $("#tl").addEventListener("touchmove", (e) => { if (g && e.touches.length === 2 && ed) { e.preventDefault(); edZoom((g.z * D(e)) / g.d, (e.touches[0].clientX + e.touches[1].clientX) / 2 - $("#tl").getBoundingClientRect().left); } }, { passive: false });
  $("#tl").addEventListener("touchend", () => (g = null), { passive: true }); }

// ── strumenti
document.querySelectorAll("#edTools [data-p]").forEach((b) => (b.onclick = () => { ed.tab = b.dataset.p; if (ed.tab === "text") ed.all = false; if (!ed.all && !ed.ids.length) ed.ids = edAt(P.t)?.ids || []; edUi(); edPaint(); if (ed.tab === "text") $("#edText")?.focus(); }));
$("#edAll").onclick = () => { edStop(); ed.all = !ed.all; ed.note = ed.all ? "Tutto il testo: trascinalo sul video o nella timeline" : ""; if (ed.all && ed.tab === "text") $("#edText")?.blur(); edGo(P.t, true); };
$("#edWords").onclick = () => { edStop(); ed.words = !ed.words; ed.all = false; if (ed.words && ed.z < 110) edZoom(130); edGo(P.t, true); };
$("#edCaseBtn").onclick = () => { const r = edReel(); edMark(); r.tcase = isLow(r) ? "up" : "low"; fontsFor(r.style, r.font).catch(() => {}).then(() => ed && edPaint()); edUi(); edPaint(); };
$("#edZin").onclick = () => edZoom(ed.z * 1.6); $("#edZout").onclick = () => edZoom(ed.z / 1.6);
$("#edDel").onclick = edDelete;
function edDelete() {
  const sel = edSel(); if (!sel.length) return; edStop(); edMark(); const r = edReel(), nx = r.words[sel[sel.length - 1] + 1]; if (nx && r.words[sel[0]].ls) nx.ls = true;
  r.words.splice(sel[0], sel.length); ed.all = false; edGo(P.t, true);
}
/** Taglia il testo in due alla testina. */
$("#edCut").onclick = edSplit;
function edSplit() {
  edStop(); const r = edReel(), g = spans(r).find((c) => P.t > c.s && P.t < c.e); if (!g) return void ($("#edHint").textContent = "Porta la testina su un testo");
  if (g.ids.length < 2) return void ($("#edHint").textContent = "È una parola sola: non si può dividere");
  let k = g.ids.findIndex((i, q) => q && r.words[i].s >= P.t - 0.08); if (k < 1) k = g.ids.length - 1;
  edMark(); const w = r.words[g.ids[k]], d = P.t - w.s; if (Math.abs(d) < 1.2) { w.s = P.t; w.e = Math.max(w.e, w.s + 0.05); for (let q = k + 1; q < g.ids.length; q++) { const x = r.words[g.ids[q]]; if (x.s < r.words[g.ids[q - 1]].s + 0.03) x.s = r.words[g.ids[q - 1]].s + 0.03; x.e = Math.max(x.e, x.s + 0.05); } }
  w.ls = true; ed.words = false; edFind(w);
}
/** Un testo nuovo alla testina. */
$("#edAdd").onclick = () => {
  edStop(); const r = edReel(); edMark(); let t = Math.min(P.t, r.dur - 0.3); if (r.words.some((w) => w.ls && Math.abs(w.s - t) < 0.12)) t += 0.12;
  const G = linesOf(r).map((g) => g.map((i) => r.words[i])), w = { w: "Testo", s: t, e: t + 0.3, h: Math.min(r.dur, t + 1.5), ls: true };
  const on = r.aura != null && spans(r).find((c) => t > c.s && t < c.e); // la scritta aura riprende dopo il testo nuovo
  if (on && on.e - w.h > 0.4) { const back = on.ids.map((i, k) => ({ ...r.words[i], s: w.h + k * 0.03, e: on.e, ls: !k })); G.push(back); }
  r.words = [...G, [w]].sort((x, y) => x[0].s - y[0].s).flat(); ed.words = false; ed.all = false; ed.tab = "text"; P.t = t + 0.02; edFind(w); $("#edText")?.focus(); $("#edText")?.select();
};
$("#edUndo").onclick = () => edStep("undo", "redo"); $("#edRedo").onclick = () => edStep("redo", "undo");
/** Tastiera, come in Final Cut: spazio, frecce, virgola e punto per spostare di un fotogramma, ⌘B taglia, ⌘Z, ⌘A, canc. */
$("#editor").addEventListener("keydown", (e) => {
  if (!ed || /INPUT/.test(e.target.tagName) && e.target.type !== "range") return; const f = 1 / (edReel().fps || 30), cmd = e.metaKey || e.ctrlKey, k = e.key; let ok = true;
  const near = (dir) => { const C = edClips(), t = P.t, x = dir > 0 ? C.find((c) => c.s > t + 0.01) : [...C].reverse().find((c) => c.s < t - 0.01); if (x) { ed.all = false; edGo(x.s + 0.001, true); edTime(true); } };
  if (k === " ") ed.run ? $("#edPlay").click() : edPlay();
  else if (cmd && k.toLowerCase() === "z") e.shiftKey ? edStep("redo", "undo") : edStep("undo", "redo");
  else if (cmd && k.toLowerCase() === "a") { ed.all = true; edUi(); edPaint(); }
  else if (cmd && k.toLowerCase() === "b") edSplit();
  else if (cmd && (k === "+" || k === "=")) edZoom(ed.z * 1.4); else if (cmd && k === "-") edZoom(ed.z / 1.4);
  else if (cmd) ok = false;
  else if (k === "ArrowLeft" || k === "ArrowRight") { edStop(); edGo(P.t + (k === "ArrowLeft" ? -f : f) * (e.shiftKey ? 10 : 1), true); edTime(true); }
  else if (k === "ArrowUp" || k === "ArrowDown") { edStop(); near(k === "ArrowDown" ? 1 : -1); }
  else if (k === "," || k === "." || k === ";" || k === ":") { if (edSel().length) { edStop(); edMark(); const d = (k === "," || k === ";" ? -f : f) * (e.shiftKey ? 10 : 1), w = edMove(edSel(), d); ed.all ? edGo(P.t) : edFind(w); } }
  else if (k === "Backspace" || k === "Delete") edDelete();
  else ok = false;
  if (ok) e.preventDefault();
});

// ── il video: si trascina il testo, con i limiti di Instagram
/** Sposta le parole scelte di una parte dello schermo. */
function edShift(dx, dy, from) {
  const r = edReel(), z = (v) => (Math.abs(v) < 0.0005 ? 0 : v);
  if (ed.all) { r.ox = z((from ? from.ox : r.ox || 0) + dx); r.oy = z((from ? from.oy : r.oy || 0) + dy); }
  else edSel().forEach((i, k) => { const w = r.words[i], f = from?.w[k] || w; w.dx = z((f.dx || 0) + dx); w.dy = z((f.dy || 0) + dy); });
}
let edRaf = 0;
function edPaint(guide) {
  if (!ed) return; if (guide !== undefined) ed.guide = guide; if (P.playing) return;
  cancelAnimationFrame(edRaf); edRaf = requestAnimationFrame(() => { if (!ed || P.playing) return;
    const r = edReel(), pg = pageAt(ed.i), v = videoFor(at(r, P.t).clip), im = ed.img || (v.readyState >= 2 ? v : null), c = pg._ctx; pg._live = true;
    drawFrame(c, r, P.t, im, im?.videoWidth || im?.width, im?.videoHeight || im?.height);
    const b = boxOf(r, P.t, edSel()), under = b && (b.y1 > SAFE.bot + 0.012 || (b.x1 > SAFE.right + 0.01 && b.y1 > 0.5)); c.save();
    if (ed.guide != null || under) { // dove Instagram copre: descrizione sotto, pulsanti a destra
      c.fillStyle = under ? "rgba(255,59,48,.38)" : "rgba(0,0,0,.45)"; c.fillRect(0, H * (SAFE.bot + 0.012), W, H); c.fillRect(W * SAFE.right, H * 0.5, W, H * (SAFE.bot + 0.012 - 0.5));
      c.fillStyle = "#fff"; c.font = "600 34px -apple-system, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(under ? "Qui Instagram copre il testo: spostalo più su" : "Qui sotto Instagram mette la descrizione", W / 2, H * 0.88);
    }
    if (ed.guide) { c.strokeStyle = "#ffcc00"; c.lineWidth = 4; c.beginPath(); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.stroke(); }
    if (b) { c.strokeStyle = "#ffcc00"; c.lineWidth = 4; c.strokeRect(b.x0 * W - 16, b.y0 * H - 8, (b.x1 - b.x0) * W + 32, (b.y1 - b.y0) * H + 16); }
    c.restore(); });
}
/** Porta il video al tempo P.t e ridisegna. Con richieste ravvicinate conta solo l'ultima. */
async function edSeek() {
  edPaint(); if (ed.busy) return; const me = ed; me.busy = true;
  try { while (ed === me && !P.playing) {
    const p = at(edReel(), P.t), src = Math.max(0, p.src), v = videoFor(p.clip); if (me.at === p.clip + ":" + src.toFixed(3)) break;
    me.at = p.clip + ":" + src.toFixed(3); if (v.readyState < 2 || Math.abs(v.currentTime - src) > 0.02) await seek(v, src);
    if (ed !== me) return; me.img = v.readyState >= 2 ? null : await frameAt(files()[p.clip], src).catch(() => null); edPaint();
  } } finally { me.busy = false; }
}
function edPlay() {
  document.activeElement?.blur?.(); $("#edPlay use").setAttribute("href", "#i-pause"); $("#edHint").textContent = ""; ed.at = null; play(ed.i); const me = ed, C = edClips(), E = [...document.querySelectorAll("#tlClips .tc")]; let on = -1;
  const tick = () => { if (ed !== me || !me.run) return; edTime(true); const k = C.findIndex((c) => P.t >= c.s && P.t < c.e); if (k !== on) { E[on]?.classList.remove("now"); E[k]?.classList.add("now"); on = k; } requestAnimationFrame(tick); };
  me.run = true; requestAnimationFrame(tick);
}
function edStop() { if (!ed?.run) return; ed.run = false; pause(false); $("#edPlay use").setAttribute("href", "#i-play"); ed.at = null; document.querySelectorAll("#tlClips .now").forEach((x) => x.classList.remove("now")); }
$("#edPlay").onclick = () => { if (ed.run) { edStop(); edGo(P.t, true); } else edPlay(); };
$("#edStage").onpointerdown = (e) => {
  if (!ed || e.target !== ed.cv || !edReel().words.length) return; e.preventDefault(); document.activeElement?.blur?.();
  if (ed.run) { edStop(); edGo(P.t, true); }
  const B = ed.cv.getBoundingClientRect(), x = (e.clientX - B.left) / B.width, y = (e.clientY - B.top) / B.height, hit = wordAt(edReel(), P.t, x, y);
  if (!ed.all && hit != null && !ed.ids.includes(hit)) edPick(edClips().find((c) => c.ids.includes(hit)).ids);
  const r = edReel(), b0 = boxOf(r, P.t, edSel()); if (!b0) return;
  const from = { ox: r.ox || 0, oy: r.oy || 0, w: edSel().map((i) => ({ dx: r.words[i].dx, dy: r.words[i].dy })) }; let moved = false;
  ed.cv.setPointerCapture(e.pointerId);
  const mv = (m) => {
    let dx = (m.clientX - e.clientX) / B.width, dy = (m.clientY - e.clientY) / B.height; if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
    if (!moved) { moved = true; edMark(); $("#edHint").textContent = ""; $("#edUndo").disabled = false; }
    const cx = (b0.x0 + b0.x1) / 2, cy = (b0.y0 + b0.y1) / 2, mid = Math.abs(cx + dx - 0.5) < 0.018; if (mid) dx = 0.5 - cx; // si aggancia al centro
    dx = Math.max(0.03 - cx, Math.min(0.97 - cx, dx)); dy = Math.max(0.03 - cy, Math.min(0.97 - cy, dy)); // non esce mai dallo schermo
    edShift(dx, dy, from); edPaint(mid);
  };
  const up = () => { ed?.cv.removeEventListener("pointermove", mv); if (!ed) return; edPaint(null); if (moved && !ed.all && !ed.told) { ed.told = true; $("#edHint").textContent = "Hai spostato solo questo. Per spostarli tutti tocca «Tutto»"; } };
  ed.cv.addEventListener("pointermove", mv); for (const n of ["pointerup", "pointercancel"]) ed.cv.addEventListener(n, up, { once: true });
};
$("#edCancel").onclick = async () => { edStop(); if (ed.undo.length > 2 && !(await ask("Tolgo tutte le modifiche fatte adesso?", "Toglile", "Continua"))) return; edPut(ed.first); ed.drop = true; $("#editor").close(); };
$("#edDone").onclick = () => $("#editor").close();
$("#editor").addEventListener("close", () => {
  if (!ed) return; edStop(); cancelAnimationFrame(edRaf); const me = ed, i = me.i, r = S.reels[i], pg = pageAt(i);
  if (!me.drop && me.undo.length) {
    r.title = r.words.slice(0, 6).map((w) => w.w).join(" "); changed(r);
  }
  ed = null; if (pg) pg.prepend(me.cv); refreshPage(i); play(i);
});

// «Apri in» da dentro Edit: chiude tenendo le modifiche, poi chiede con che programma
$("#edOpenIn").onclick = () => { const r = S.reels[ed.i]; $("#editor").addEventListener("close", () => { pause(true); const i = S.reels.indexOf(r); if (pageAt(i)) { pageAt(i)._live = false; still(i); } inReel = r; $("#inDlg").showModal(); }, { once: true }); $("#editor").close(); };

// ── Testo del Reel: tutto, una frase o una parola
let tSel = null;
const phrases = (ws) => { const out = []; let cur = []; ws.forEach((w, k) => { if (cur.length && (w.ls || w.s - ws[k - 1].e > 0.7 || cur.length >= 7)) { out.push(cur); cur = []; } cur.push(k); }); if (cur.length) out.push(cur); return out; };
const phrasesOf = (r) => (r.fixed ? linesOf(r) : phrases(r.words));
function openText(i) {
  const r = S.reels[i]; tSel = { i, tab: "all" };
  $("#tText").value = phrasesOf(r).map((p) => p.map((k) => r.words[k].w).join(" ")).join("\n");
  const nd = r.words.filter((w) => w.d).length;
  document.querySelector('#tTabs button[data-t="word"]').textContent = nd ? `Una parola (${nd})` : "Una parola";
  textTab(nd ? "word" : "all"); $("#textSheet").showModal(); // se ci sono dubbi apro subito lì
}
function textTab(t) {
  tSel.tab = t; document.querySelectorAll("#tTabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
  $("#tAll").hidden = t !== "all"; $("#tLine").hidden = t !== "line"; $("#tWord").hidden = t !== "word"; $("#tSave").hidden = t === "word";
  const r = S.reels[tSel.i];
  if (t === "line") {
    $("#tLines").innerHTML = phrasesOf(r).map((p, n) => `<label class="tline"><span>${fmtT(r.words[p[0]].s)}</span><input data-p="${n}" value="${esc(p.map((k) => r.words[k].w).join(" "))}" /></label>`).join("");
  }
  if (t === "word") {
    $("#tWords").innerHTML = r.words.map((w, k) => `<button data-k="${k}"${w.d ? ' class="dub"' : ""}>${esc(w.w)}</button>`).join("");
    $("#tWordHint").textContent = r.words.some((w) => w.d) ? "In arancione le parole di cui non sono sicuro: toccale, riascoltale e correggile." : "Tocca la parola da cambiare.";
    document.querySelectorAll("#tWords button").forEach((b) => (b.onclick = () => { $("#textSheet").close(); openWord(tSel.i, +b.dataset.k); }));
  }
}
const fmtT = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
document.querySelectorAll("#tTabs button").forEach((b) => (b.onclick = () => textTab(b.dataset.t)));
$("#tClose").onclick = () => $("#textSheet").close();
$("#textSheet").addEventListener("close", () => { if (tSel && S.reels[tSel.i] && !$("#wordSheet").open) { refreshPage(tSel.i); play(tSel.i); } });
/** Parole nuove al posto delle vecchie, negli stessi tempi; impara le differenze. */
function rewrite(r, idx, text, teach = true, whole = false) {
  const old = idx.map((k) => r.words[k]), heardLike = old.map((w) => ({ w: w.w, s: w.s, e: w.e }));
  const a = old[0]?.s ?? 0, b = old[old.length - 1]?.e ?? r.dur;
  let nw = (whole && align(text, heardLike, r.dur)) || retime(old, text) || []; // whole: può essere la canzone intera, prendo solo le righe di questo pezzo
  if (!nw.length) return null;
  nw = nw.map((w) => ({ ...w, s: Math.max(a, Math.min(b, w.s)), e: Math.max(a, Math.min(b, w.e)) }));
  for (const w of nw) { const o = old.find((x) => x.w.toLowerCase() === w.w.toLowerCase() && Math.abs(x.s - w.s) < 0.3); if (o) Object.assign(w, { ...o, s: w.s, e: w.e, w: w.w, ls: w.ls, h: undefined }); }
  if (old[old.length - 1]?.h != null) nw[nw.length - 1].h = old[old.length - 1].h;
  for (const k of ["dx", "dy", "scale", "color"]) if (old[0][k] != null && old.every((w) => w[k] === old[0][k])) for (const w of nw) w[k] ??= old[0][k]; // resta dove l'avevi messa
  if (teach && old.some((o) => nw.some((w) => alike(o.w, w.w)))) for (const [x, y] of changes(old.map((w) => w.w), nw.map((w) => w.w))) learn(x, y.join(" "));
  return nw;
}
$("#tSave").onclick = () => {
  const r = S.reels[tSel.i];
  let long = false;
  if (tSel.tab === "all" && !r.words.length) { // Reel senza parole: le metto a tempo sulle parti cantate di questo pezzo
    const nw = estimate($("#tText").value, { voiced: S.an.voiced.slice(Math.floor(r.a * 20), Math.ceil(r.b * 20)), duration: r.dur });
    if (!nw.length) return toast("Scrivi almeno una parola."); r.words = nw; r.own = true; long = nw.length / r.dur > 6; } // own: «Rigenera» tiene queste parole
  else if (tSel.tab === "all") { const nw = rewrite(r, r.words.map((_, k) => k), $("#tText").value, true, true); if (!nw) return toast("Scrivi almeno una parola."); r.words = nw; long = nw.length / r.dur > 6; }
  else { const P = phrasesOf(r); let ws = r.words.slice();
    for (let n = P.length - 1; n >= 0; n--) { const inp = document.querySelector(`#tLines input[data-p="${n}"]`), before = P[n].map((k) => r.words[k].w).join(" ");
      if (!inp || inp.value.trim() === before) continue; const nw = rewrite(r, P[n], inp.value); if (!nw) continue; nw[0].ls = true; ws.splice(P[n][0], P[n].length, ...nw); }
    r.words = ws; }
  r.title = r.words.slice(0, 6).map((w) => w.w).join(" "); changed(r); spread();
  $("#textSheet").close();
  if (long) toast(`Il testo è troppo lungo per un Reel di ${Math.round(r.dur)} secondi: incolla solo le parole di questo pezzo.`, 7000);
  else toast("Testo aggiornato. Le correzioni le ricordo per la prossima volta.");
};
/** Le correzioni valgono anche per gli altri Reel e per quelli che rigeneri. */
function spread() {
  if (S.words?.length) S.words = applyDict(S.words);
  if (S.heard?.length) S.heard = applyDict(S.heard);
  S.reels.forEach((r, k) => { if (k === tSel?.i && $("#textSheet").open) return; const nw = applyDict(r.words); if (nw.map((w) => w.w).join(" ") !== r.words.map((w) => w.w).join(" ")) { r.words = nw; changed(r); refreshPage(k); } });
}

// ── Salva
const KEEP = 12; // video già pronti che tengo da parte: gli altri si rifanno quando servono
async function render(reel, onP, signal, keep = true) {
  if (S.blobs.has(reel.id)) { onP(1); return S.blobs.get(reel.id); }
  await loadFonts(); await fontsFor(reel.style, reel.font).catch(() => {});
  const blob = await exportReel(reel, files(), S.audio, onP, signal);
  if (!keep) return blob;
  S.blobs.set(reel.id, blob); while (S.blobs.size > KEEP) S.blobs.delete(S.blobs.keys().next().value);
  saveSoon(); return blob;
}
let toShare = [], afterShare = null; // toShare: [Reel, video]
const fileOf = (r, blob) => new File([blob], `REEL MAKER ${S.reels.length > 99 ? String(r.n).padStart(4, "0") : r.n}.mp4`, { type: "video/mp4" });
const download = (f) => { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
async function saveReels(reels) {
  exp.on(reels.length > 1 ? `Reel 1 di ${reels.length}` : "Preparo il Reel");
  try {
    let fresh = 0; const got = [];
    for (const [k, r] of reels.entries()) { if (!S.blobs.has(r.id)) fresh++; got.push([r, await render(r, (p) => exp.set((k + p) / reels.length, reels.length > 1 ? `Reel ${k + 1} di ${reels.length}` : "Preparo il Reel"), abort.signal)]); }
    exp.off(); if (fresh) count("salvati", fresh);
    reels.forEach((r) => refreshPage(S.reels.indexOf(r)));
    toShare = got; afterShare = null; $("#readyClose").textContent = "Chiudi";
    $("#readyTitle").textContent = reels.length > 1 ? `${reels.length} REEL PRONTI` : "REEL PRONTO";
    $("#readyText").textContent = IOS ? "Tocca «Salva nelle Foto», poi «Salva video»." : "Tocca per scaricarlo o mandarlo.";
    $("#readyIn").hidden = $("#readyCheck").hidden = got.length !== 1;
    $("#ready").showModal();
  } catch (e) { exp.off(); fail(e, "Esportazione non riuscita."); }
}
// ── Apri in Final Cut, Premiere o After Effects: uno zip con progetto, video originali e carattere. Lo apri dal computer.
let fcFile = null, inReel = null;
const APPN = { fcp: "Final Cut", premiere: "Premiere", ae: "After Effects" };
$("#inNo").onclick = () => $("#inDlg").close();
document.querySelectorAll("#inDlg [data-app]").forEach((b) => (b.onclick = () => { $("#inDlg").close(); toEditor(b.dataset.app, inReel); }));
async function toEditor(app, r) {
  const lbl = `Preparo il progetto ${APPN[app]}`; exp.on(lbl);
  try {
    const src = files()[r.segs[0].clip]?.name?.replace(/\.[^.]+$/, ""), z = await (await import("./fcp.js")).openIn(app, r, files(), S.audio, (S.whole && src) || `${r.title || "REEL MAKER"}${S.reels.length > 1 ? " " + r.n : ""}`, (p) => exp.set(p, lbl), abort.signal);
    exp.off(); fcFile = new File([z.blob], z.name, { type: "application/zip" });
    $("#fcText").textContent = `${APPN[app]} · ${z.titles ? `${z.titles} ${z.titles === 1 ? "testo" : "testi"} già a tempo · ` : ""}${mb(fcFile.size)}`;
    $("#fcSteps").replaceChildren(...["Sul computer apri lo zip.", ...z.steps].map((t) => Object.assign(document.createElement("li"), { textContent: t })));
    $("#fcSend").textContent = PHONE ? "Mandalo al computer" : "Scarica"; $("#fcDlg").showModal();
  } catch (e) { exp.off(); fail(e, `Progetto ${APPN[app]} non riuscito.`); }
}
$("#fcClose").onclick = () => { $("#fcDlg").close(); fcFile = null; };
$("#fcSend").onclick = async () => {
  if (PHONE && navigator.canShare?.({ files: [fcFile] })) { try { await navigator.share({ files: [fcFile] }); return; } catch (e) { if (e.name === "AbortError") return; } }
  download(fcFile); toast("Scaricato ✓");
};
$("#saveAll").onclick = async () => { pause(false); if (S.reels.length > KEEP) return openBulk(); if (await ask(`Salvare tutti i ${S.reels.length} Reel?`, "Salva nelle Foto")) saveReels(S.reels); };
$("#readyIn").onclick = () => { inReel = toShare[0][0]; $("#ready").close(); $("#inDlg").showModal(); };
$("#readyCheck").onclick = () => openCheck(fileOf(...toShare[0]));
$("#readyClose").onclick = () => { $("#ready").close(); const f = afterShare; afterShare = null; toShare = []; f?.(false); };
$("#readyShare").onclick = async () => {
  const fs = toShare.map(([r, b]) => fileOf(r, b)), next = afterShare;
  if (!next) $("#ready").close(); // a gruppi resta aperto finché il gruppo non è salvato
  try { if (navigator.canShare?.({ files: fs })) { await navigator.share({ files: fs }); if (next) { afterShare = null; toShare = []; $("#ready").close(); return next(true); } toast("Salvato ✓"); return; } } catch (e) { if (e.name === "AbortError") return; }
  fs.forEach(download); if (next) { afterShare = null; toShare = []; $("#ready").close(); next(true); }
};

/** Salva o condivide un file solo (EFFETTI e VOLTI). */
async function shareOne(f) {
  if (PHONE && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === "AbortError") return false; } }
  download(f); return true;
}
initLab({ phone: PHONE, ask, openVideo, count, wake, share: shareOne });

// ── Salva tanti Reel: uno alla volta, ognuno esce dalla memoria appena è salvato.
const GROUP = 10; // iPhone vuole un tocco per ogni salvataggio nelle Foto: li do a gruppi
const FOLDER = !PHONE && "showDirectoryPicker" in window;
const num = (id) => Math.max(1, Math.min(S.reels.length, parseInt($(id).value.replace(/\D/g, ""), 10) || 1));
let pace = 0; // secondi di lavoro per ogni secondo di Reel, misurati qui
const mins = (s) => (s < 90 ? "circa 1 minuto" : s < 5400 ? `circa ${Math.round(s / 60)} minuti` : `circa ${Math.round(s / 360) / 10} ore`.replace(".", ","));
function openBulk() {
  const first = S.reels.findIndex((r) => !r.saved);
  $("#bulkFrom").value = first < 0 ? 1 : first + 1; $("#bulkTo").value = S.reels.length;
  $("#bulkHow").textContent = FOLDER ? "Scegli una cartella: ci metto i video uno dopo l'altro, da solo. Lascia aperta questa pagina."
    : IOS ? `Li preparo a gruppi di ${GROUP}: a ogni gruppo tocchi «Salva nelle Foto». Tieni l'app aperta e lo schermo acceso.`
    : "Li scarico uno dopo l'altro. Se il browser chiede di scaricare più file, tocca «Consenti». Lascia aperta questa pagina.";
  bulkUi(); $("#bulk").showModal();
}
function bulkUi() {
  const a = num("#bulkFrom"), b = Math.max(a, num("#bulkTo")), list = S.reels.slice(a - 1, b), done = S.reels.filter((r) => r.saved).length, secs = list.reduce((n, r) => n + r.dur, 0);
  $("#bulkGo").textContent = `Salva ${list.length} Reel`;
  const gb = (secs * 0.9) / 1000; // 7,2 Mbit al secondo
  $("#bulkInfo").textContent = `Spazio: circa ${gb >= 1 ? gb.toFixed(1).replace(".", ",") + " GB" : Math.max(1, Math.round(gb * 1000)) + " MB"}${pace ? `. Tempo: ${mins(secs * pace)}` : ""}.${done ? ` Già salvati: ${done}.` : ""}`;
}
$("#bulkFrom").oninput = $("#bulkTo").oninput = bulkUi;
$("#bulkNo").onclick = () => $("#bulk").close();
$("#bulkGo").onclick = async () => {
  const a = num("#bulkFrom"), b = Math.max(a, num("#bulkTo")), list = S.reels.slice(a - 1, b); let dir = null;
  if (FOLDER) { try { dir = await window.showDirectoryPicker({ mode: "readwrite", id: "reelmaker" }); } catch (e) { if (e.name === "AbortError") return; } }
  $("#bulk").close(); saveMany(list, dir);
};
async function saveMany(list, dir) {
  const bad = []; let ok = 0, group = [], spent = 0, secs = 0; const total = list.length, left = list.reduce((n, r) => n + r.dur, 0);
  const saved = (r) => { r.saved = true; ok++; const i = S.reels.indexOf(r); refreshPage(i); }; // resta segnato anche se il telefono chiude l'app a metà
  const lbl = (k) => `Reel ${k + 1} di ${total}${secs ? ` · ancora ${mins((left - secs) * (spent / secs))}` : ""}`;
  exp.on(lbl(0)); const sig = abort.signal;
  try {
    for (const [k, r] of list.entries()) {
      const t = performance.now(); let blob = null;
      for (let q = 0; q < 2 && !blob; q++) try { blob = await render(r, (p) => exp.set((k + p) / total, lbl(k)), sig, false); } catch (e) { if (e.name === "AbortError") throw e; console.warn("Reel", r.n, e); }
      if (sig.aborted) throw stopped();
      spent += (performance.now() - t) / 1000; secs += r.dur; pace = spent / secs;
      if (!blob) { bad.push(r.n); if (bad.length >= 5 && !ok && !group.length) throw new Error("Non riesco a creare i video su questo dispositivo."); }
      else if (dir) { const f = fileOf(r, blob), w = await (await dir.getFileHandle(f.name, { create: true })).createWritable(); await w.write(f); await w.close(); saved(r); }
      else if (IOS) group.push([r, blob]);
      else { download(fileOf(r, blob)); saved(r); await new Promise((go) => setTimeout(go, 1200)); } // troppo ravvicinati il browser ne perde qualcuno
      if (group.length && (group.length === GROUP || k === total - 1)) {
        toShare = group; group = [];
        $("#readyTitle").textContent = `REEL ${toShare[0][0].n}-${toShare[toShare.length - 1][0].n} PRONTI`; $("#readyClose").textContent = "Fermati qui";
        $("#readyText").textContent = `Tocca «Salva nelle Foto», poi «Salva video».${k < total - 1 ? " Poi preparo i prossimi." : ""}`;
        const rs = toShare.map(([x]) => x); $("#readyIn").hidden = true; $("#ready").showModal();
        if (!(await new Promise((go) => (afterShare = go)))) throw stopped();
        rs.forEach(saved);
      }
    }
    exp.off(); toast(bad.length ? `${ok} Reel salvati. Non riusciti: ${bad.slice(0, 8).join(", ")}${bad.length > 8 ? "…" : ""}.` : dir || IOS ? `${ok} Reel salvati ✓` : `${ok} Reel scaricati: controlla che nella cartella Download ci siano tutti, sono numerati.`, 8000);
  } catch (e) {
    exp.off();
    if (e.name === "AbortError") toast(ok ? `Fermato: ${ok} Reel già salvati. Con «Salva tutti» riparti da lì.` : "Fermato.", 6000);
    else fail(e, "Salvataggio interrotto."), ok && toast(`${ok} Reel sono già salvati: con «Salva tutti» riparti da lì.`, 7000);
  }
  if (ok) { count("salvati", ok); saveSoon(); }
}

// ── PUBBLICA (Marimar), come MarimarSheet dell'app
let pubErr = "", confirmNow = false, pubLoading = false;
$("#publish").onclick = () => { pause(false); openPub(); };
$("#pubClose").onclick = () => $("#pub").close();
async function openPub() { confirmNow = false; $("#pub").showModal(); await openPubAgain(); }
async function openPubAgain() {
  pubErr = ""; renderPub();
  if (M.token) { pubLoading = true; renderPub(); try { await refresh(); } catch (e) { pubErr = e.message; } pubLoading = false; renderPub(); }
}
const dot = (on) => `<span class="dot">${on ? ico("check") : ""}</span>`;
function renderPub() {
  const B = $("#pubBody"), F = $("#pubFoot");
  if (!M.token) {
    B.innerHTML = `<p class="wide t26">MARI<span class="o">MAR</span></p>
      <p class="sub">Collega il planner una volta sola: poi i Reel vanno da qui a Marimar, che li programma e li pubblica anche col Mac spento.</p>
      <div class="steps">${["Apri Marimar › Impostazioni › API.", "Crea un token «Lettura e scrittura» e copialo (lo vedi una volta sola).", "Torna qui, incollalo e tocca «Collega»."].map((t, k) => `<div><b class="num">${k + 1}</b><span>${t}</span></div>`).join("")}</div>
      <a class="cardbtn" href="https://marimar.dazehub.app/settings?tab=api" target="_blank" rel="noopener">Apri Marimar</a>
      <input id="mTok" class="field" type="password" placeholder="mrm_…" autocomplete="off" />
      ${pubErr ? `<p class="warn">⚠︎ ${esc(pubErr)}</p>` : ""}`;
    F.innerHTML = `<button class="big" id="mGo">${pubLoading ? "Collego…" : "Collega"}</button>`;
    $("#mGo").onclick = async () => { if (pubLoading) return; const tok = $("#mTok").value; /* prima di ridisegnare, se no il campo si svuota */ pubErr = ""; pubLoading = true; renderPub(); try { await connect(tok); } catch (e) { pubErr = e.message; } pubLoading = false; renderPub(); };
    return;
  }
  if (!M.brands.length) { B.innerHTML = pubErr ? `<p class="warn">⚠︎ ${esc(pubErr)}</p>` : `<p class="sub">Apro Marimar…</p>`;
    F.innerHTML = pubErr ? `<button class="big" id="mRetry">Riprova</button><button class="cardbtn" id="mNew">Usa un altro token</button>` : "";
    $("#mRetry")?.addEventListener("click", openPubAgain); $("#mNew")?.addEventListener("click", () => { forgetMarimar(); pubErr = ""; renderPub(); }); return; }
  M.start ||= new Date(Date.now() + 3600e3);
  const waiting = M.plan(S.reels).length, ev = M.everyHours;
  const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  B.innerHTML = `
    ${pubErr ? `<p class="warn">⚠︎ ${esc(pubErr)}</p>` : ""}
    <div class="sec"><h3>Profili</h3>
      ${M.brands.map((b) => `<button class="opt ${M.chosen.has(b.id) ? "on" : ""}" data-b="${b.id}">${dot(M.chosen.has(b.id))}<span><b>${esc(label(b))}</b><small>${esc(M.nets(b).map((n) => NET_NAME[n]).join(" · ") || "Nessun account collegato")}</small></span></button>`).join("")}
      ${M.brands.length > 1 ? `<div class="smallrow"><button data-allb>Tutti</button><button data-noneb>Nessuno</button></div>` : ""}
      ${M.chosen.size > 1 ? `<div class="seg"><button data-all="0" class="${!M.toAll ? "on" : ""}">A turno</button><button data-all="1" class="${M.toAll ? "on" : ""}">Su tutti</button></div>
        <p class="foot">${M.toAll ? `Ogni Reel esce su tutti i ${M.chosen.size} profili.` : `I Reel si dividono tra i ${M.chosen.size} profili: ognuno esce su un profilo solo, a turno.`}</p>` : ""}
    </div>
    <div class="sec"><h3>Dove</h3>
      ${M.available.length ? M.available.map((n) => { const accs = M.picked.flatMap((b) => b.connections || []).filter((c) => c.network === n), names = accs.map((c) => c.username || c.name).filter(Boolean).map((x) => (x.startsWith("@") ? x : "@" + x));
        return `<button class="opt ${M.networks.has(n) ? "on" : ""}" data-n="${n}">${dot(M.networks.has(n))}<span><b>${NET_NAME[n]}</b>${names.length ? `<small>${esc(names.join(", "))}</small>` : ""}</span>${accs.some((c) => (c.status || "ok") !== "ok") ? `<span class="re">Da ricollegare</span>` : ""}</button>`; }).join("")
        : `<p class="sub">${M.chosen.size ? "I profili scelti non hanno account collegati in Marimar." : "Scegli almeno un profilo."}</p>`}
    </div>
    <div class="sec"><h3>Didascalia</h3><textarea id="mCap" class="editor" style="height:120px" placeholder="Testo del post, hashtag… (uguale per tutti)">${esc(M.caption)}</textarea></div>
    <div class="sec"><h3>Quando</h3>
      <div class="seg">${Object.entries(QUANDO).map(([k, [l]]) => `<button data-q="${k}" class="${M.quando === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <p class="foot" style="${M.quando === "subito" ? "color:#ff9f0a" : ""}">${QUANDO[M.quando][1]}</p>
      ${M.quando === "programma" ? `<div class="dt"><span>Il primo</span><input id="mStart" type="datetime-local" value="${local(M.start)}" /></div>
        <div class="dt stepper"><span>${ev % 24 === 0 ? (ev === 24 ? "Uno al giorno" : `Uno ogni ${ev / 24} giorni`) : `Uno ogni ${ev} ore`}</span><span><button id="mLess">−</button><button id="mMore">+</button></span></div>` : ""}
    </div>
    <p class="foot">${waiting} post da mandare. Quelli già mandati a un profilo non li rimando. Li ritrovi nel planner di Marimar, dove puoi spostarli o cambiarli.</p>
    <div class="foot-links"><a href="https://marimar.dazehub.app/planner" target="_blank" rel="noopener">Apri il planner</a><button id="mOut">Scollega Marimar</button></div>`;
  const ready = waiting > 0 && M.networks.size > 0;
  F.innerHTML = `<button class="big ${ready ? "" : "dim"}" id="mSend">${!waiting ? (M.chosen.size ? "Già su Marimar" : "Scegli un profilo") : M.quando === "bozze" ? `Metti ${waiting} post nel planner` : M.quando === "subito" ? `Pubblica ${waiting} post adesso` : `Programma ${waiting} post`}</button>`;
  B.querySelectorAll("[data-b]").forEach((b) => (b.onclick = () => { const id = +b.dataset.b; M.chosen.has(id) ? M.chosen.delete(id) : M.chosen.add(id); M.fixNetworks(); M.save(); renderPub(); }));
  B.querySelector("[data-allb]")?.addEventListener("click", () => { M.chosen = new Set(M.brands.map((b) => b.id)); M.networks = new Set(M.available.filter((n) => n !== "facebook")); M.save(); renderPub(); });
  B.querySelector("[data-noneb]")?.addEventListener("click", () => { M.chosen = new Set(); M.save(); renderPub(); });
  B.querySelectorAll("[data-all]").forEach((b) => (b.onclick = () => { M.toAll = b.dataset.all === "1"; M.save(); renderPub(); }));
  B.querySelectorAll("[data-n]").forEach((b) => (b.onclick = () => { const n = b.dataset.n; M.networks.has(n) ? M.networks.delete(n) : M.networks.add(n); M.save(); renderPub(); }));
  B.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { M.quando = b.dataset.q; M.save(); renderPub(); }));
  $("#mCap").oninput = (e) => { M.caption = e.target.value; M.save(); };
  $("#mStart")?.addEventListener("change", (e) => { const d = new Date(e.target.value); if (!isNaN(d)) M.start = d; });
  $("#mLess")?.addEventListener("click", () => { M.everyHours = Math.max(1, M.everyHours - (M.everyHours > 24 ? 24 : 1)); M.save(); renderPub(); });
  $("#mMore")?.addEventListener("click", () => { M.everyHours = Math.min(168, M.everyHours + (M.everyHours >= 24 ? 24 : 1)); M.save(); renderPub(); });
  $("#mOut").onclick = async () => { if (await ask("Scollegare Marimar da questo telefono?", "Scollega")) { forgetMarimar(); renderPub(); } };
  $("#mSend").onclick = async () => {
    if (!ready) return;
    if (M.quando === "subito" && !(await ask(`Pubblicare subito ${waiting} post su ${M.picked.map(label).join(", ")}?`, "Pubblica adesso"))) return;
    go();
  };
}
async function go() {
  $("#pub").close();
  exp.on("Preparo i Reel");
  try {
    const n = await send(S.reels, (r, onP) => render(r, onP, abort.signal, S.reels.length <= KEEP), (p, t) => exp.set(p, t));
    exp.off();
    count("pubblicati", n, { quando: M.quando, profili: M.picked.map(label), reti: [...M.networks] });
    toast(n ? (M.quando === "bozze" ? `${n} post nelle bozze di Marimar ✓` : M.quando === "subito" ? `${n} post in uscita ✓` : `${n} post programmati ✓`) : "Niente da mandare.", 4000);
  } catch (e) {
    exp.off();
    if (M.lastSent) count("pubblicati", M.lastSent, { quando: M.quando, profili: M.picked.map(label), reti: [...M.networks] });
    if (e.name !== "AbortError") { pubErr = e.message; $("#pub").showModal(); renderPub(); }
  }
}

// ── TUTTI GLI STILI (2000) E I FONT (2647)
const FCATS = [["tutti", "Tutti"], ["d", "Display"], ["s", "Sans"], ["r", "Serif"], ["h", "Scritto a mano"], ["m", "Mono"]];
const L = { tab: "stili", cat: "tutti", q: "", pick: null, done: null, shown: 0, list: [], io: null };
async function openLib(cur, done) {
  pause(false); stopPreviews();
  L.pick = { ...cur }; L.done = done; L.q = ""; $("#libSearch").value = ""; L.cat = "tutti";
  $("#lib").showModal(); $("#libBody").innerHTML = `<p class="sub" style="padding:20px">Carico i font…</p>`;
  await loadFontList(); libTab(L.tab);
}
function libTab(t) {
  L.tab = t; L.cat = "tutti";
  document.querySelectorAll("#libTabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
  $("#libTitle").innerHTML = t === "stili" ? `TUTTI GLI <span class="o">STILI</span>` : `TUTTI I <span class="o">FONT</span>`;
  $("#libSearch").placeholder = t === "stili" ? "Cerca uno stile (es. neon, box, Bebas…)" : "Cerca un font (es. Bebas, Graffiti, Marker…)";
  libRender();
}
document.querySelectorAll("#libTabs button").forEach((b) => (b.onclick = () => libTab(b.dataset.t)));
$("#libSearch").oninput = (e) => { L.q = e.target.value.trim().toLowerCase(); libRender(); };
$("#libClose").onclick = () => { $("#lib").close(); };
$("#libDone").onclick = () => { $("#lib").close(); L.done?.(L.pick.style, L.pick.font); };
$("#lib").addEventListener("close", () => { if (current === "setup") startPreviews(); });
function libRender() {
  const cats = L.tab === "stili" ? CATS : FCATS;
  $("#libCats").innerHTML = cats.map(([k, n]) => `<button data-c="${k}" class="${L.cat === k ? "on" : ""}">${n}</button>`).join("");
  $("#libCats").querySelectorAll("button").forEach((b) => (b.onclick = () => { L.cat = b.dataset.c; libRender(); }));
  if (L.tab === "stili") {
    const all = []; for (let i = 0; i < COUNT; i++) { const st = preset(i); if (!st) continue;
      if (L.cat !== "tutti" && !st.cats.includes(L.cat)) continue;
      if (L.q && !(st.name + " " + st.sub + " " + st.cats.join(" ") + " " + st.n).toLowerCase().includes(L.q)) continue; all.push(st); }
    L.list = all;
  } else {
    L.list = FONTS.filter((f) => (L.cat === "tutti" || f[1] === L.cat) && (!L.q || f[0].toLowerCase().includes(L.q)));
  }
  L.shown = 0; L.io?.disconnect();
  $("#libBody").innerHTML = `<p class="foot" style="margin:0 6px 10px">${L.list.length} ${L.tab === "stili" ? "stili" : "font"}${L.tab === "font" ? " · il font va sullo stile che hai scelto" : ""}</p><div class="${L.tab === "stili" ? "sgrid" : "flist"}" id="libList"></div><button class="more" id="libMore" hidden>Mostra altri</button>`;
  // ogni anteprima si disegna (e il suo font si scarica) solo quando entra nello schermo
  L.io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { L.io.unobserve(e.target); e.target._draw?.(); } }, { root: $("#libBody"), rootMargin: "300px" });
  $("#libMore").onclick = libMore; libMore();
  const more = new IntersectionObserver((es) => { if (es[0].isIntersecting && L.shown < L.list.length) libMore(); }, { root: $("#libBody"), rootMargin: "600px" });
  more.observe($("#libMore"));
}
function libMore() {
  const box = $("#libList"), next = L.list.slice(L.shown, L.shown + 60); L.shown += next.length;
  $("#libMore").hidden = L.shown >= L.list.length;
  for (const it of next) {
    const b = document.createElement("button");
    if (L.tab === "stili") {
      b.className = "scard" + (L.pick.style === it.id ? " on" : "");
      b.innerHTML = `<canvas width="180" height="320"></canvas><span>${esc(it.name)}</span><small>${esc(it.sub)} · n° ${it.n}</small>`;
      const c = b.querySelector("canvas").getContext("2d"); c.setTransform(180 / W, 0, 0, 320 / H, 0, 0);
      const draw = () => drawSample(c, it.id, 1.6, S.poster, null, "Stile");
      b._draw = () => { draw(); ensureFont(it.font, it.weight).then(draw); };
      b.onclick = () => { L.pick = { style: it.id, font: null }; box.querySelectorAll(".scard").forEach((x) => x.classList.toggle("on", x === b)); toast(`${it.name} · ${it.sub}`, 1500); };
    } else {
      const on = L.pick.font && L.pick.font[0] === it[0] && L.pick.font[2] === it[2];
      b.className = on ? "on" : "";
      b.innerHTML = `<span class="fn" style="font-family:'${it[0].replace(/'/g, "")}',system-ui;font-weight:${it[2]}">${esc(it[0])}</span><small>${it[2] >= 700 ? (it[2] >= 900 ? "Black" : "Bold") : ""}</small>`;
      b._draw = () => ensureFont(it[0], it[2]);
      b.onclick = () => { L.pick = { style: L.pick.style || "pulito", font: it }; box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); toast(`Font: ${it[0]}`, 1500); };
    }
    box.append(b); L.io.observe(b);
  }
}

// ── EMOJI nel pannello parola
let emoTab = 0;
function renderEmoji() {
  $("#emoTabs").innerHTML = EMOJI.map(([n], k) => `<button data-k="${k}" class="${k === emoTab ? "on" : ""}">${n}</button>`).join("");
  $("#emoTabs").querySelectorAll("button").forEach((b) => (b.onclick = () => { emoTab = +b.dataset.k; renderEmoji(); }));
  $("#emoGrid").innerHTML = EMOJI[emoTab][1].map((e) => `<button>${e}</button>`).join("");
  $("#emoGrid").querySelectorAll("button").forEach((b) => (b.onclick = () => { const v = ($("#wText").value.trim() + " " + b.textContent).trim(); $("#wText").value = v; edit((w) => (w.w = v)); }));
}
renderEmoji();

init();
