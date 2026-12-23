// REEL MAKER web — stesse schermate dell'app iPhone: Home (cerchio +) → Scegli la parte / Montaggi → Il testo + Lo stile → I tuoi Reel (in verticale).
import { FN, FN_HEADERS } from "./config.js";
import { probe, loadAudio, analyse, to16k, fromWhisper, align, estimate, slice, applyDict, learn, changes, dict, clean } from "./media.js";
import { makeReels, regenerate, at } from "./director.js";
import { makeAura } from "./aura.js";
import { STYLES, W, H, drawFrame, drawSample, loadFonts, wordAt, styleOf, styleName, fontsFor } from "./render.js";
import { loadFontList, FONTS, preset, COUNT, CATS, EMOJI, ensureFont } from "./textlib.js";
import { exportReel, support, frames, frameAt, forget as forgetSinks } from "./export.js";
import { M, QUANDO, NET_NAME, connect, forget as forgetMarimar, refresh, label, send, setCode } from "./marimar.js";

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
function ask(text, yes) {
  return new Promise((ok) => {
    $("#askText").textContent = text; $("#askYes").textContent = yes; $("#ask").showModal();
    $("#askYes").onclick = () => { $("#ask").close(); ok(true); };
    $("#askNo").onclick = () => { $("#ask").close(); ok(false); };
  });
}

// ── stato
const S = { mode: "video", file: null, info: null, part: [0, 0], clips: [], clipInfo: [], song: null, songFromVideo: false, audio: null, an: null, words: [], heard: null, reels: [], blobs: new Map(), poster: null,
  style: localStorage.getItem("rm_stile") ?? "urban", mine: false,
  font: JSON.parse(localStorage.getItem("rm_font") || "null"),
  opts: { count: 6, maxDur: 15, intensity: 0.7, beatSync: true, reduceFlashes: false, emoji: false, ...JSON.parse(localStorage.getItem("rm_regolazioni") || "{}") } };
if (S.style === "null") S.style = null;
const saveOpts = () => localStorage.setItem("rm_regolazioni", JSON.stringify(S.opts));
const master = () => ({ mode: S.mode, dur: S.audio.duration, an: S.an, words: S.words, clips: S.mode === "video" ? [{ duration: S.info.duration }] : S.clipInfo, partStart: S.part[0], style: S.style, font: S.font, opts: S.opts });
const files = () => (S.mode === "video" ? [S.file] : S.mode === "aura" ? [...AU.clips.map((c) => c.file), AU.A.file] : S.clips);
const AU = { A: null, clips: [], song: null, songFromVideo: false, loading: 0, hint: false }; // AURA EDITS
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
  fetch(FN + "conta", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code, kind, n, detail: { modo: S.mode, stile: S.style || "sorprendimi", ...detail } }), keepalive: true }).catch(() => {});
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
  setCode(code); goHome();
  // ricontrollo in silenzio: se Riccardo ha bloccato il codice, si torna alla porta
  if (code !== "PROVA") fetch(FN + "entra", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code }) })
    .then((r) => { if (r.status === 401) { localStorage.removeItem("rm_code"); code = null; show("gate"); $("#gateErr").textContent = "Il tuo codice non è più attivo."; } }).catch(() => {});
}

// ── 1. HOME
async function goHome() {
  show("home"); homeLoading(false);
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
    S.mode = "video"; S.file = f; S.info = info; S.reels = []; S.blobs.clear(); S.heard = null; S.poster = null; forgetSinks(); resetVideos();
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
$("#goMontaggi").onclick = () => { hint = false; montUi(); $("#montaggi").showModal(); };
$("#montClose").onclick = () => $("#montaggi").close();
function missing() {
  if (loadingClips) return "Sto caricando le clip… se sono su iCloud ci vuole un po'.";
  if (loadingSong) return "Sto caricando la canzone…";
  if (!S.clips.length) return "Scegli almeno una clip dal rullino.";
  if (!S.song) return "Scegli la canzone."; return null;
}
function montUi() {
  const n = S.clips.length;
  $("#clipsSub").textContent = !n ? "Una o più clip dal rullino (anche una sola)" : n === 1 ? "1 clip scelta: la taglio in più punti" : `${n} clip scelte`;
  $("#clipsLbl").textContent = loadingClips ? "Carico le clip…" : n ? "Cambia clip" : "Scegli le clip";
  $("#clipsRow").classList.toggle("on", n > 0); $("#clipsRow .end use").setAttribute("href", n ? "#i-check" : "#i-next");
  $("#songSub").textContent = S.song ? (S.songFromVideo ? "Audio di " : "") + S.song.name.replace(/\.[^.]+$/, "") : "Un file audio (mp3, m4a, wav) o l'audio di un video";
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
$("#monta").onclick = async () => {
  if (missing()) { hint = true; return montUi(); }
  $("#montaggi").close();
  work.on("Leggo la canzone");
  try {
    S.mode = "montaggio"; S.reels = []; S.blobs.clear(); S.part = [0, 0]; S.heard = null; resetVideos();
    S.audio = await loadAudio(S.song); work.set(0.6);
    S.an = analyse(S.audio); work.set(1);
    S.poster = await grabPoster(S.clips[0], Math.min(1, S.clipInfo[0].duration / 2));
    work.off(); openSetup();
  } catch (e) { work.off(); fail(e, "Non riesco a leggere la canzone."); }
};

// ── 2. IL TESTO E LO STILE
function openSetup() {
  show("setup"); setMine(S.mine);
  $("#autoTxt").textContent = S.mode === "montaggio" ? "Ascolto la canzone e scrivo ogni parola a tempo. Poi puoi correggerla." : "Ascolto il video e scrivo ogni parola a tempo. Poi puoi correggerla.";
  renderStyles(); renderOpts(); startPreviews();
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
  const list = [[null, "Sorprendimi"], ...Object.entries(STYLES).map(([k, s]) => [k, s.name])];
  if (S.style && !STYLES[S.style]) list.splice(1, 0, [S.style, styleName(S.style)]);
  $("#styles").innerHTML = list.map(([k, n]) => `<button class="scard ${k === S.style ? "on" : ""}" data-s="${k ?? ""}"><canvas width="224" height="380"></canvas><span>${esc(S.font && k === S.style ? S.font[0] : n)}</span></button>`).join("")
    + `<button class="scard all" id="openLib"><span class="allbox">2000 STILI<br/>2647 FONT</span><span>Tutti gli stili</span></button>`;
  $("#openLib").onclick = () => openLib({ style: S.style, font: S.font }, (st, f) => { S.style = st; S.font = f; localStorage.setItem("rm_stile", String(st)); localStorage.setItem("rm_font", JSON.stringify(f)); renderStyles(); startPreviews(); });
  previews.length = 0;
  document.querySelectorAll("#styles .scard:not(.all)").forEach((b, i) => {
    const c = b.querySelector("canvas").getContext("2d"); c.setTransform(224 / W, 0, 0, 380 / H, 0, 0);
    previews.push({ c, style: b.dataset.s || null, font: b.dataset.s && b.dataset.s === S.style ? S.font : null });
    if (b.dataset.s) fontsFor(b.dataset.s, b.dataset.s === S.style ? S.font : null);
    b.onclick = () => { if ((b.dataset.s || null) !== S.style) { S.font = null; localStorage.setItem("rm_font", "null"); } S.style = b.dataset.s || null; localStorage.setItem("rm_stile", String(S.style)); document.querySelectorAll("#styles .scard").forEach((x) => x.classList.toggle("on", x === b)); };
  });
}
function startPreviews() {
  cancelAnimationFrame(prevRaf); prevT0 = performance.now();
  const keys = Object.keys(STYLES);
  const loop = () => {
    const e = (performance.now() - prevT0) / 1000, k = Math.floor(e / 2.4), t = e % 2.4;
    for (const p of previews) drawSample(p.c, p.style || keys[k % keys.length], t, S.poster, p.font); // Sorprendimi: gira tra gli stili
    prevRaf = requestAnimationFrame(loop);
  };
  document.fonts.ready.then(loop);
}
function stopPreviews() { cancelAnimationFrame(prevRaf); }

function renderOpts() {
  const o = S.opts;
  $("#countLbl").textContent = `Reel da creare: ${o.count}`;
  $("#crea").textContent = `Crea ${o.count} Reel`;
  document.querySelectorAll("#durSeg button").forEach((b) => b.classList.toggle("on", +b.dataset.d === o.maxDur));
  $("#intensity").value = o.intensity; $("#beatSync").checked = o.beatSync; $("#reduceFlashes").checked = o.reduceFlashes; $("#autoEmoji").checked = !!o.emoji;
}
$("#cMinus").onclick = () => { S.opts.count = Math.max(1, S.opts.count - 1); saveOpts(); renderOpts(); };
$("#cPlus").onclick = () => { S.opts.count = Math.min(12, S.opts.count + 1); saveOpts(); renderOpts(); };
document.querySelectorAll("#durSeg button").forEach((b) => (b.onclick = () => { S.opts.maxDur = +b.dataset.d; saveOpts(); renderOpts(); }));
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
    let heardOk = null, noVoice = false; step("ascoltavo la voce");
    try { heardOk = await heard(); }
    catch (e) {
      work.off();
      if (e.name === "AbortError") { step(null); return startPreviews(); }
      if (e.name === "NoVoice") noVoice = true; // sul telefono creo lo stesso, subito
      else if (!S.mine) { if (!(await ask(e.message + " Creo i Reel senza testo?", "Crea senza testo"))) { step(null); return startPreviews(); } }
    }
    S.words = S.mine ? (heardOk && align(text, heardOk, S.audio.duration)) || estimate(text, S.an) : heardOk || [];
    // il testo sentito resta scritto in «Lo incollo io»: se ci sono parole sbagliate le correggi lì (o toccando la parola nel Reel) e ricrei
    let fixHint = false;
    if (!S.mine && heardOk?.length) {
      let out = "", last = 0, n = 0;
      for (const w of heardOk) { if (out && (w.s - last > 0.7 || n >= 7)) { out += "\n"; n = 0; } else if (out) out += " "; out += w.w; last = w.e; n++; }
      $("#paste").value = out; setMine(true); fixHint = true;
    }
    work.on("Creo i Reel"); work.set(0.5); step("creavo i Reel");
    await loadFonts(); await fontsFor(S.style || "urban", S.font).catch(() => {});
    S.reels = makeReels(master(), S.opts.count); S.blobs.clear();
    count("generati", S.reels.length);
    work.set(1); work.off(); openResults();
    if (fixHint) toast("Parole sbagliate? Tocca «Testo»: cambi tutto, una frase o una parola, e me lo ricordo.", 6000);
    else if (noVoice && !S.mine) toast("Reel creati senza testo: la voce online non è ancora attiva. Tocca «Testo» e incolla le parole.", 8000);
    setTimeout(() => step(null), 6000); // anche l'anteprima è partita
  } catch (e) { step(null); work.off(); fail(e, "Qualcosa non va."); startPreviews(); }
};

/** Parole sentite nell'audio (Whisper nel telefono). Una volta sola per pezzo. */
let worker = null;
/** Voce intelligente online: Whisper large-v3 sul server (Groq). Se non risponde, uso il modello nel telefono. */
async function cloudReady() {
  if (!code || (LOCAL && code === "PROVA" && !localStorage.getItem("rm_cloud_test"))) return false;
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
  // richiesta vuota: se la voce online è attiva risponde 400 («Audio vuoto»). Così non carico megabyte per niente.
  try { return (await fetch(FN + "trascrivi", { method: "POST", signal: ctl.signal, headers: { ...FN_HEADERS, "x-reel-code": code } })).status === 400; }
  catch { return false; } finally { clearTimeout(tm); }
}
async function cloudHeard(a16) {
  const n = a16.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a16[i])) * 32767, true);
  const lang = { italian: "it", neapolitan: "it", english: "en", spanish: "es", french: "fr" }[$("#lang").value] || "";
  const vocab = [...new Set(dict().map(([, to]) => to))].slice(0, 40).join(", ");
  const prompt = ($("#lang").value === "neapolitan" ? "Rap in napoletano. " : "") + (vocab ? "Nomi e parole: " + vocab + "." : "");
  const ctl = new AbortController(), stop = () => ctl.abort(), tm = setTimeout(stop, 90000); abort.signal.addEventListener("abort", stop, { once: true });
  try {
    const r = await fetch(FN + "trascrivi", { method: "POST", signal: ctl.signal, body: buf,
      headers: { ...FN_HEADERS, "Content-Type": "audio/wav", "x-reel-code": code, "x-lang": lang, "x-prompt": encodeURIComponent(prompt) } });
    if (!r.ok) return null;
    const { words, segs } = await r.json(); if (!words?.length) return null;
    const starts = new Set((segs || []).map((t) => t.toFixed(2)));
    return words.map((w) => ({ w: clean(w.w), s: w.s, e: Math.max(w.e, w.s + 0.08), ...(starts.has((+w.s).toFixed(2)) ? { ls: true } : {}) })).filter((w) => w.w);
  } catch (e) { if (abort.signal.aborted) throw new DOMException("Annullato", "AbortError"); return null; }
  finally { clearTimeout(tm); }
}

async function heard() {
  if (S.heard) return S.heard;
  work.on("Ascolto", S.mode === "montaggio" ? "Scrivo le parole della canzone." : "Scrivo le parole del video.");
  if (await cloudReady()) {
    work.set(0.2, "Ascolto", "Con la voce intelligente: capisce anche il rap e il napoletano.");
    const t0 = performance.now(), est = (S.audio.duration / 30) + 4, timer = setInterval(() => work.set(0.2 + 0.75 * (1 - Math.exp(-((performance.now() - t0) / 1000) / est))), 300);
    const w = await cloudHeard(await to16k(S.audio)).finally(() => clearInterval(timer));
    if (w) { work.off(); S.heard = applyDict(w); return S.heard; }
  }
  if (abort.signal.aborted) throw new DOMException("Annullato", "AbortError");
  // telefono: MAI il modello voce nella pagina. Occupa troppa memoria e Safari chiude tutto (e il testo veniva sbagliato).
  if (PHONE) { work.off(); throw Object.assign(new Error("La voce online non risponde."), { name: "NoVoice" }); }
  const phone = false, level = 0; // sul computer: modello small
  const audio = await to16k(S.audio);
  const webgpu = !!(navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null)));
  worker ||= new Worker(new URL("./asr-worker.js", import.meta.url), { type: "module" });
  const fl = {}, sig = abort.signal;
  const out = await new Promise((resolve, reject) => {
    let timer = null;
    sig.addEventListener("abort", () => { clearInterval(timer); worker?.terminate(); worker = null; reject(new DOMException("Annullato", "AbortError")); }, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.type === "load") {
        fl[data.file] = data; const L = Object.values(fl).reduce((s, f) => s + f.loaded, 0), T = Object.values(fl).reduce((s, f) => s + f.total, 0);
        work.set((L / T) * 0.4, "Scarico la voce", "Solo la prima volta. Poi funziona senza internet.");
      } else if (data.type === "ready") {
        const est = (audio.length / 16000) * (data.device === "webgpu" ? 0.15 : 0.6) + 3, t0 = performance.now();
        work.set(0.4, "Ascolto", "Tutto sul telefono. Il tuo video non esce da qui.");
        timer = setInterval(() => work.set(0.4 + 0.58 * (1 - Math.exp(-((performance.now() - t0) / 1000) / est))), 300);
      } else if (data.type === "done") { clearInterval(timer); resolve(data.chunks); }
      else if (data.type === "error") { clearInterval(timer); worker.terminate(); worker = null; reject(new Error("Il telefono non riesce a trascrivere.")); }
    };
    // napoletano: il modello voce non ha il dialetto, ascolta come italiano (la lingua più vicina); poi correggi tu nel testo
    const lang = $("#lang").value === "neapolitan" ? "italian" : $("#lang").value || null;
    worker.postMessage({ audio, language: lang, webgpu, phone, level }, [audio.buffer]);
  });
  work.off();
  S.heard = applyDict(fromWhisper(out)); // nomi e parole che hai già corretto, scritti giusti
  return S.heard;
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

let io = null;
function openResults(focus = 0) {
  show("results");
  const total = S.reels.length;
  $("#pager").innerHTML = S.reels.map((r, i) => `
    <div class="page" data-i="${i}">
      <canvas width="720" height="1280"></canvas>
      <svg class="paused" hidden><use href="#i-play"/></svg>
      <div class="info"><span class="n">${r.aura != null ? "AURA EDIT " : ""}${r.n} di ${total}</span><span class="t">${esc(r.title || "Reel " + r.n)}</span>
        <span class="m">${meta(r)}</span>${r.aura != null ? "" : `<span class="h">Tocca una parola per cambiarla</span>`}</div>
      <div class="acts">
        ${r.aura != null ? "" : `<button class="act" data-a="style"><span>${ico("text")}</span>Stile</button>`}
        ${r.aura != null ? "" : `<button class="act" data-a="text"><span>${ico("quote")}</span>Testo</button>`}
        <button class="act" data-a="regen"><span>${ico("regen")}</span>Rigenera</button>
        <button class="act save" data-a="save"><span>${ico("down")}</span>Salva</button>
      </div>
    </div>`).join("");
  document.querySelectorAll(".page").forEach((pg) => {
    const i = +pg.dataset.i, cv = pg.querySelector("canvas"), ctx = cv.getContext("2d"); ctx.setTransform(720 / W, 0, 0, 1280 / H, 0, 0);
    pg._ctx = ctx;
    cv.onclick = (e) => {
      const r = cv.getBoundingClientRect(), y = (e.clientY - r.top) / r.height, reel = S.reels[i];
      const wi = P.i === i ? wordAt(reel, P.t, y) : null;
      if (wi != null) { pause(true); return openWord(i, wi); }
      P.i === i && P.playing ? pause(true) : play(i);
    };
    pg.querySelector('[data-a="style"]')?.addEventListener("click", () => openStyleSheet(i));
    pg.querySelector('[data-a="text"]')?.addEventListener("click", () => { pause(true); openText(i); });
    pg.querySelector('[data-a="regen"]').onclick = () => { const o = S.reels[i], r = o.aura != null ? makeAura(AU.A, AU.clips, AU.songData, o.variant + 3, o.n) : regenerate(master(), o); S.reels[i] = r; count("generati", 1); refreshPage(i); play(i); };
    pg.querySelector('[data-a="save"]').onclick = () => { pause(true); saveReels([S.reels[i]]); };
    still(i);
  });
  io?.disconnect();
  io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting && e.intersectionRatio > 0.6) play(+e.target.dataset.i); }, { root: $("#pager"), threshold: [0.6] });
  document.querySelectorAll(".page").forEach((p) => io.observe(p));
  $("#pager").scrollTop = focus * $("#pager").clientHeight;
}
const meta = (r) => `${Math.round(r.dur)} s · ${r.aura != null ? "aura💫" : r.font ? r.font[0] : styleName(r.style)}${S.blobs.has(r.id) ? " · salvato" : ""}`;
function refreshPage(i) {
  const r = S.reels[i], pg = document.querySelector(`.page[data-i="${i}"]`); if (!pg) return;
  pg.querySelector(".t").textContent = r.title || "Reel " + r.n;
  pg.querySelector(".m").textContent = meta(r);
}
/** Primo fotogramma con testo, finché la pagina non è quella attiva. Uno alla volta: ogni video aperto pesa. */
let stillQ = Promise.resolve();
const still = (i) => (stillQ = stillQ.then(() => drawStill(i)).catch(() => {}));
function trimVideos(keep) { if (PHONE) for (const [c, v] of videos) if (c !== keep) { v.pause(); v.removeAttribute("src"); v.load(); videos.delete(c); } }
async function drawStill(i) {
  const reel = S.reels[i], pg = document.querySelector(`.page[data-i="${i}"]`); if (!pg) return;
  const t = (reel.words.find((w) => w.key)?.s ?? reel.words[0]?.s ?? 0.8) + 0.25, p = at(reel, t); trimVideos(p.clip); const v = videoFor(p.clip);
  await seek(v, Math.max(0, p.src)); if (P.i === i && P.playing) return;
  if (v.readyState >= 2) return drawFrame(pg._ctx, reel, t, v, v.videoWidth, v.videoHeight);
  const c = await frameAt(files()[p.clip], p.src).catch(() => null); if (!live()) drawFrame(pg._ctx, reel, t, c, c?.width, c?.height);
}

/** Piano B dell'anteprima: se Safari non dà le immagini del video (risparmio energetico, file pesanti) le decodifico io, come nell'esportazione. */
let byHand = false;
async function decodeSeg(reel, k, run, dec) {
  if (k >= reel.segs.length || dec.has(k)) return;
  const g = reel.segs[k], end = g.src + (g.t1 - g.t0) * g.speed; dec.set(k, null); dec.delete(k - 2);
  const on = () => P.run === run && P.playing && P.t < g.t1;
  try {
    for await (const c of frames(files()[g.clip], Math.max(0, g.src), end)) {
      const t = g.t0 + (c.timestamp - g.src) / g.speed;
      while (on() && dec.get(k) && P.t < t) await new Promise(requestAnimationFrame);
      if (!on()) return; dec.set(k, c.canvas);
    }
  } catch (e) { console.warn("anteprima", e); }
}

// anteprima: video muti + audio del Reel da Web Audio, sincronizzati sull'orologio dell'audio
const P = { i: -1, actx: null, src: null, t0: 0, t: 0, playing: false, raf: 0 };
async function play(i) {
  if (current !== "results") return;
  stopPlayer(false);
  P.i = i; const reel = S.reels[i], pg = document.querySelector(`.page[data-i="${i}"]`); if (!pg) return;
  pg.querySelector(".paused").hidden = true;
  P.actx ||= new (window.AudioContext || window.webkitAudioContext)();
  P.actx.resume().catch(() => {});
  const first = at(reel, P.t >= reel.dur - 0.1 ? 0 : P.t);
  const startAt = P.t >= reel.dur - 0.1 ? 0 : P.t;
  const v = slotVideo(reel, reel.segs.indexOf(first.seg)); await seek(v, Math.max(0, first.src));
  if (P.i !== i) return;
  const src = P.actx.createBufferSource(); src.buffer = reel.audio || slice(S.audio, reel.a, reel.b, 0.005); src.connect(P.actx.destination);
  P.src = src; P.t0 = P.actx.currentTime + 0.05 - startAt; src.start(P.actx.currentTime + 0.05, startAt); P.playing = true;
  src.onended = () => { if (P.src === src && P.playing) { P.t = 0; play(i); } }; // in loop, come nell'app
  const run = (P.run = (P.run || 0) + 1); // riproduzione nuova: quella di prima smette di decodificare
  let shown = null, okAt = performance.now(); const dec = new Map();
  const loop = () => {
    if (!P.playing || P.i !== i) return;
    // l'audio è l'orologio; tolgo la latenza dell'uscita così immagine e suono coincidono
    P.t = Math.max(0, P.actx.currentTime - P.t0 - (P.actx.outputLatency || 0));
    const p = at(reel, P.t), k = reel.segs.indexOf(p.seg);
    if (byHand) {
      decodeSeg(reel, k, run, dec); decodeSeg(reel, k + 1, run, dec);
      shown = dec.get(k) || shown;
      drawFrame(pg._ctx, reel, P.t, shown, shown?.videoWidth || shown?.width, shown?.videoHeight || shown?.height); pg._live = true;
      P.raf = requestAnimationFrame(loop); return;
    }
    const vv = slotVideo(reel, k);
    if (k + 1 < reel.segs.length) slotVideo(reel, k + 1); // il prossimo pezzo si prepara in anticipo
    dropSlots(new Set([reel.id + ":" + k, reel.id + ":" + (k + 1)]));
    if (vv.paused) { vv.playbackRate = p.seg.speed; vv.play().catch((e) => { if (e.name === "NotAllowedError") byHand = true; }); }
    // tiene il video agganciato all'audio: piccole correzioni di velocità, salto solo se è molto indietro
    const drift = vv.currentTime - p.src;
    if (Math.abs(drift) > 0.25 && !vv.seeking) vv.currentTime = p.src;
    else vv.playbackRate = p.seg.speed * (1 - Math.max(-0.08, Math.min(0.08, drift * 1.5)));
    if (vv.readyState >= 2 && !vv.seeking) { shown = vv; okAt = performance.now(); }
    else if (performance.now() - okAt > 500) { byHand = true; dropSlots(new Set()); shown = null; }
    drawFrame(pg._ctx, reel, P.t, shown, shown?.videoWidth, shown?.videoHeight);
    P.raf = requestAnimationFrame(loop);
  };
  loop();
}
function pause(showIcon) {
  stopPlayer(false);
  const pg = document.querySelector(`.page[data-i="${P.i}"]`); if (pg && showIcon) pg.querySelector(".paused").hidden = false;
}
function stopPlayer(reset = true) {
  P.playing = false; cancelAnimationFrame(P.raf);
  try { P.src?.stop(); } catch {} P.src = null;
  for (const v of videos.values()) v.pause(); dropSlots(new Set());
  if (reset) { P.i = -1; P.t = 0; }
}
$("#pager").addEventListener("scroll", () => { if (P.playing) { /* la pagina nuova parte da sola */ } }, { passive: true });
$("#resClose").onclick = async () => { if (await ask("Tornare all'inizio? I Reel non salvati si perdono.", "Torna all'inizio")) { S.reels = []; S.blobs.clear(); goHome(); } };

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
    S.mode = "aura"; S.audio = sa; S.blobs.clear(); forgetSinks(); resetVideos();
    S.reels = [0, 1, 2].map((v) => makeAura(AU.A, AU.clips, AU.songData, v, v + 1));
    count("generati", 3); work.set(1); work.off(); openResults();
  } catch (e) { work.off(); fail(e, "Non riesco a creare gli AURA EDITS."); }
};

// ── Cambia stile (di un Reel)
let styleFor = 0;
function openStyleSheet(i) {
  pause(false); styleFor = i;
  $("#styleList").innerHTML = Object.entries(STYLES).map(([k, s]) => `<button class="scard ${S.reels[i].style === k ? "on" : ""}" data-s="${k}"><canvas width="224" height="380"></canvas><span>${esc(s.name)}</span></button>`).join("")
    + `<button class="scard all" id="openLib2"><span class="allbox">2000 STILI<br/>2647 FONT</span><span>Tutti gli stili</span></button>`;
  $("#openLib2").onclick = () => { $("#styleSheet").close(); const r = S.reels[styleFor]; openLib({ style: r.style, font: r.font }, (st, f) => { r.style = st || "urban"; r.font = f; S.blobs.delete(r.id); fontsFor(r.style, r.font).then(() => { refreshPage(styleFor); play(styleFor); }); }); };
  document.querySelectorAll("#styleList .scard:not(.all)").forEach((b) => {
    const c = b.querySelector("canvas").getContext("2d"); c.setTransform(224 / W, 0, 0, 380 / H, 0, 0); drawSample(c, b.dataset.s, 1.2, S.poster);
    b.onclick = () => {
      const r = S.reels[styleFor]; r.style = b.dataset.s; r.font = null; S.blobs.delete(r.id);
      document.querySelectorAll("#styleList .scard").forEach((x) => x.classList.toggle("on", x === b));
      refreshPage(styleFor); play(styleFor);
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
  $("#wordSheet").showModal(); drawSel();
}
function edit(f) {
  const r = S.reels[wSel.i], w = r.words[wSel.wi]; f(w); S.blobs.delete(r.id);
  document.querySelectorAll("#wColors button").forEach((b) => b.classList.toggle("on", b.dataset.c === w.color));
  $("#wReset").hidden = !(w.color || (w.scale && w.scale !== 1) || w.dy); drawSel();
}
function drawSel() { const r = S.reels[wSel.i], w = r.words[wSel.wi], pg = document.querySelector(`.page[data-i="${wSel.i}"]`); P.t = w.s + 0.3; const p = at(r, P.t), v = videoFor(p.clip); drawFrame(pg._ctx, r, P.t, v.readyState >= 2 ? v : null, v.videoWidth, v.videoHeight);
  if (v.readyState < 2 || Math.abs(v.currentTime - p.src) > 0.2) seek(v, Math.max(0, p.src)).then(() => { if (wSel && $("#wordSheet").open && v.readyState >= 2 && Math.abs(v.currentTime - p.src) < 0.2) drawSel(); }); }
$("#wText").oninput = (e) => edit((w) => (w.w = e.target.value));
$("#wScale").oninput = (e) => edit((w) => (w.scale = +e.target.value));
$("#wDy").oninput = (e) => edit((w) => (w.dy = +e.target.value));
$("#wKey").onchange = (e) => edit((w) => (w.key = e.target.checked));
$("#wReset").onclick = () => { edit((w) => { delete w.color; delete w.scale; delete w.dy; }); $("#wScale").value = 1; $("#wDy").value = 0; };
$("#wDone").onclick = () => { $("#wordSheet").close(); };
$("#wordSheet").addEventListener("close", () => { if (wSel) { const now = S.reels[wSel.i].words[wSel.wi]?.w; if (now && now !== wSel.was) { learn([wSel.was], now); spread(); } refreshPage(wSel.i); play(wSel.i); } });

// ── Testo del Reel: tutto, una frase o una parola
let tSel = null;
const phrases = (ws) => { const out = []; let cur = []; ws.forEach((w, k) => { if (cur.length && (w.ls || w.s - ws[k - 1].e > 0.7 || cur.length >= 7)) { out.push(cur); cur = []; } cur.push(k); }); if (cur.length) out.push(cur); return out; };
function openText(i) {
  const r = S.reels[i]; tSel = { i, tab: "all" };
  $("#tText").value = phrases(r.words).map((p) => p.map((k) => r.words[k].w).join(" ")).join("\n");
  textTab("all"); $("#textSheet").showModal();
}
function textTab(t) {
  tSel.tab = t; document.querySelectorAll("#tTabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
  $("#tAll").hidden = t !== "all"; $("#tLine").hidden = t !== "line"; $("#tWord").hidden = t !== "word"; $("#tSave").hidden = t === "word";
  const r = S.reels[tSel.i];
  if (t === "line") {
    $("#tLines").innerHTML = phrases(r.words).map((p, n) => `<label class="tline"><span>${fmtT(r.words[p[0]].s)}</span><input data-p="${n}" value="${esc(p.map((k) => r.words[k].w).join(" "))}" /></label>`).join("");
  }
  if (t === "word") {
    $("#tWords").innerHTML = r.words.map((w, k) => `<button data-k="${k}">${esc(w.w)}</button>`).join("");
    document.querySelectorAll("#tWords button").forEach((b) => (b.onclick = () => { $("#textSheet").close(); openWord(tSel.i, +b.dataset.k); }));
  }
}
const fmtT = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
document.querySelectorAll("#tTabs button").forEach((b) => (b.onclick = () => textTab(b.dataset.t)));
$("#tClose").onclick = () => $("#textSheet").close();
$("#textSheet").addEventListener("close", () => { if (tSel && !$("#wordSheet").open) { refreshPage(tSel.i); play(tSel.i); } });
/** Parole nuove al posto delle vecchie, negli stessi tempi; impara le differenze. */
function rewrite(r, idx, text) {
  const old = idx.map((k) => r.words[k]), heardLike = old.map((w) => ({ w: w.w, s: w.s, e: w.e }));
  const a = old[0]?.s ?? 0, b = old[old.length - 1]?.e ?? r.dur;
  let nw = align(text, heardLike, r.dur) || [];
  if (!nw.length) return null;
  nw = nw.map((w) => ({ ...w, s: Math.max(a, Math.min(b, w.s)), e: Math.max(a, Math.min(b, w.e)) }));
  for (const w of nw) { const o = old.find((x) => x.w.toLowerCase() === w.w.toLowerCase() && Math.abs(x.s - w.s) < 0.3); if (o) Object.assign(w, { ...o, s: w.s, e: w.e, w: w.w }); }
  for (const [x, y] of changes(old.map((w) => w.w), nw.map((w) => w.w))) learn(x, y.join(" "));
  return nw;
}
$("#tSave").onclick = () => {
  const r = S.reels[tSel.i];
  if (tSel.tab === "all" && !r.words.length) { // Reel senza parole: le metto a tempo sulle parti cantate di questo pezzo
    const nw = estimate($("#tText").value, { voiced: S.an.voiced.slice(Math.floor(r.a * 20), Math.ceil(r.b * 20)), duration: r.dur });
    if (!nw.length) return toast("Scrivi almeno una parola."); r.words = nw; }
  else if (tSel.tab === "all") { const nw = rewrite(r, r.words.map((_, k) => k), $("#tText").value); if (!nw) return toast("Scrivi almeno una parola."); r.words = nw; }
  else { const P = phrases(r.words); let ws = r.words.slice();
    for (let n = P.length - 1; n >= 0; n--) { const inp = document.querySelector(`#tLines input[data-p="${n}"]`), before = P[n].map((k) => r.words[k].w).join(" ");
      if (!inp || inp.value.trim() === before) continue; const nw = rewrite(r, P[n], inp.value); if (!nw) continue; nw[0].ls = true; ws.splice(P[n][0], P[n].length, ...nw); }
    r.words = ws; }
  r.title = r.words.slice(0, 6).map((w) => w.w).join(" "); S.blobs.delete(r.id); spread();
  $("#textSheet").close(); toast("Testo aggiornato. Le correzioni le ricordo per la prossima volta.");
};
/** Le correzioni valgono anche per gli altri Reel e per quelli che rigeneri. */
function spread() {
  if (S.words?.length) S.words = applyDict(S.words);
  if (S.heard?.length) S.heard = applyDict(S.heard);
  S.reels.forEach((r, k) => { if (k === tSel?.i && $("#textSheet").open) return; const nw = applyDict(r.words); if (nw.map((w) => w.w).join(" ") !== r.words.map((w) => w.w).join(" ")) { r.words = nw; S.blobs.delete(r.id); refreshPage(k); } });
}

// ── Salva
async function render(reel, onP, signal) {
  if (S.blobs.has(reel.id)) { onP(1); return S.blobs.get(reel.id); }
  await loadFonts(); await fontsFor(reel.style, reel.font).catch(() => {});
  const blob = await exportReel(reel, files(), S.audio, onP, signal);
  S.blobs.set(reel.id, blob); return blob;
}
let toShare = [];
async function saveReels(reels) {
  exp.on(reels.length > 1 ? `Reel 1 di ${reels.length}` : "Preparo il Reel");
  try {
    let fresh = 0;
    for (const [k, r] of reels.entries()) { if (!S.blobs.has(r.id)) fresh++; await render(r, (p) => exp.set((k + p) / reels.length, reels.length > 1 ? `Reel ${k + 1} di ${reels.length}` : "Preparo il Reel"), abort.signal); }
    exp.off(); if (fresh) count("salvati", fresh);
    reels.forEach((r) => refreshPage(S.reels.indexOf(r)));
    toShare = reels;
    $("#readyTitle").textContent = reels.length > 1 ? `${reels.length} REEL PRONTI` : "REEL PRONTO";
    $("#readyText").textContent = IOS ? "Tocca «Salva nelle Foto», poi «Salva video»." : "Tocca per scaricarlo o mandarlo.";
    $("#ready").showModal();
  } catch (e) { exp.off(); fail(e, "Esportazione non riuscita."); }
}
$("#saveAll").onclick = async () => { pause(false); if (await ask(`Salvare tutti i ${S.reels.length} Reel?`, "Salva nelle Foto")) saveReels(S.reels); };
$("#readyClose").onclick = () => $("#ready").close();
$("#readyShare").onclick = async () => {
  const fs = toShare.map((r) => new File([S.blobs.get(r.id)], `REEL MAKER ${r.n}.mp4`, { type: "video/mp4" }));
  $("#ready").close();
  try { if (navigator.canShare?.({ files: fs })) { await navigator.share({ files: fs }); toast("Salvato ✓"); return; } } catch (e) { if (e.name === "AbortError") return; }
  for (const f of fs) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
};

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
    const n = await send(S.reels, (r, onP) => render(r, onP, abort.signal), (p, t) => exp.set(p, t));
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
