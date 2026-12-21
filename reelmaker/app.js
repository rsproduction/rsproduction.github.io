// REEL MAKER web — interfaccia e flusso: codice → video/montaggio → testo → stile → Reel → salva / pubblica.
import { FN, FN_HEADERS } from "./config.js";
import { probe, loadAudio, analyse, to16k, fromWhisper, align, estimate } from "./media.js";
import { makeReels, regenerate, at } from "./director.js";
import { STYLES, W, H, drawFrame, drawSample, loadFonts } from "./render.js";
import { exportReel, support, forget as forgetSinks } from "./export.js";
import { M, QUANDO, NET_NAME, connect, forget as forgetMarimar, refresh, label, send, setCode } from "./marimar.js";
import { slice } from "./media.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
let lastScreen = "home";
const show = (id) => { document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id)); lastScreen = id; window.scrollTo(0, 0); };
const toast = (t, ms = 2600) => { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), ms); };
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

// ── stato
const S = { mode: "video", file: null, info: null, part: [0, 0], clips: [], clipInfo: [], song: null, audio: null, an: null, words: [], heard: null, style: localStorage.getItem("rm_stile") || "urban", reels: [], blobs: new Map(), urls: new Map() };
const master = () => ({ mode: S.mode, dur: S.audio.duration, an: S.an, words: S.words, clips: S.mode === "video" ? [{ duration: S.info.duration }] : S.clipInfo, partStart: S.part[0], style: S.style });
const files = () => (S.mode === "video" ? [S.file] : S.clips);
if (LOCAL) window.__rm = S; // solo in prova sul Mac

// ── lavoro lungo con barra
let abort = null;
const busy = {
  on(title, text = "", stoppable = false) { $("#busyTitle").textContent = title; $("#busyText").textContent = text; $("#busyBar").style.width = "0%"; $("#busyStop").hidden = !stoppable; $("#busy").hidden = false; wake(true); },
  set(p, text) { if (p != null) $("#busyBar").style.width = `${Math.round(Math.min(1, p) * 100)}%`; if (text != null) $("#busyText").textContent = text; },
  off() { $("#busy").hidden = true; wake(false); },
};
$("#busyStop").onclick = () => abort?.abort();
let lock = null;
async function wake(on) { try { if (on && !lock && navigator.wakeLock) lock = await navigator.wakeLock.request("screen"); if (!on && lock) { await lock.release(); lock = null; } } catch {} }

// ── conteggi per il pannello di Riccardo (non bloccano mai l'app)
let code = localStorage.getItem("rm_code");
function count(kind, n, detail = {}) {
  if (!code || code === "PROVA") return;
  fetch(FN + "conta", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code, kind, n, detail: { modo: S.mode, stile: S.style, ...detail } }), keepalive: true }).catch(() => {});
}

// ── codice d'accesso
async function enter(c) {
  c = (c || "").trim().toUpperCase().replace(/\s+/g, "");
  if (LOCAL && c === "PROVA") { code = c; localStorage.setItem("rm_code", c); localStorage.setItem("rm_name", "Prova"); return "Prova"; }
  const r = await fetch(FN + "entra", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code: c }) });
  if (r.status === 401) throw new Error("Codice non valido o disattivato.");
  if (!r.ok) throw new Error("Non riesco a controllare il codice. Riprova tra poco.");
  const { name } = await r.json();
  code = c; localStorage.setItem("rm_code", c); localStorage.setItem("rm_name", name); setCode(c);
  return name;
}
$("#gateGo").onclick = async () => {
  $("#gateErr").textContent = "";
  try { await enter($("#gateCode").value); goHome(); } catch (e) { $("#gateErr").textContent = e.message; }
};
$("#gateCode").addEventListener("keydown", (e) => e.key === "Enter" && $("#gateGo").click());

async function init() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  loadFonts();
  const fromLink = new URLSearchParams(location.hash.slice(1)).get("c");
  if (fromLink) history.replaceState(null, "", location.pathname);
  if (fromLink && fromLink.toUpperCase() !== code) { try { await enter(fromLink); } catch (e) { $("#gateCode").value = fromLink; $("#gateErr").textContent = e.message; return show("gate"); } }
  if (!code) return show("gate");
  setCode(code);
  goHome();
  // ricontrollo in silenzio: se Riccardo ha disattivato il codice, si torna alla porta
  if (code !== "PROVA") fetch(FN + "entra", { method: "POST", headers: { ...FN_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify({ code }) })
    .then((r) => { if (r.status === 401) { localStorage.removeItem("rm_code"); code = null; show("gate"); $("#gateErr").textContent = "Il tuo codice non è più attivo."; } }).catch(() => {});
}

async function goHome() {
  show("home");
  const name = localStorage.getItem("rm_name");
  $("#hello").textContent = name ? `Ciao ${name}. Scegli cosa fare.` : "";
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (!standalone) { $("#installHint").hidden = false; $("#installHint").innerHTML = ios ? "📲 Per averla come un'app: tocca <b>Condividi</b> in Safari → <b>Aggiungi alla schermata Home</b>." : "📲 Per averla come un'app: menu ⋮ di Chrome → <b>Aggiungi a schermata Home</b> / <b>Installa app</b>."; }
  const s = await support().catch((e) => ({ ok: false, why: e.message }));
  $("#support").textContent = s.ok ? "" : "⚠️ " + s.why;
}
document.querySelectorAll("[data-back]").forEach((b) => (b.onclick = () => (b.dataset.back === "home" ? goHome() : show(b.dataset.back))));

// ── VIDEO + TESTO → SCEGLI LA PARTE
let trimUrl = null;
$("#pickVideo").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  busy.on("APRO IL VIDEO", f.name);
  try {
    const info = await probe(f);
    if (!info.hasVideo) throw new Error("Nel file non c'è video.");
    S.mode = "video"; S.file = f; S.info = info; S.reels = []; forgetSinks();
    if (trimUrl) URL.revokeObjectURL(trimUrl);
    trimUrl = URL.createObjectURL(f);
    const v = $("#trimVideo"); v.src = trimUrl;
    const d = info.duration;
    for (const id of ["#trimStart", "#trimEnd"]) { $(id).max = d.toFixed(2); }
    $("#trimStart").value = 0; $("#trimEnd").value = Math.min(d, 60).toFixed(2);
    trimLabels(); busy.off(); show("trim");
  } catch (err) { busy.off(); toast(err.message || "Non riesco ad aprire il video.", 4000); }
};
function trimLabels() {
  let a = +$("#trimStart").value, b = +$("#trimEnd").value;
  if (b - a < 3) { if (document.activeElement === $("#trimStart")) a = Math.max(0, b - 3); else b = Math.min(S.info.duration, a + 3); $("#trimStart").value = a; $("#trimEnd").value = b; }
  $("#trimA").textContent = mmss(a); $("#trimB").textContent = mmss(b);
  $("#trimLen").textContent = `Parte scelta: ${mmss(b - a)} su ${mmss(S.info.duration)}`;
}
const trimVideo = $("#trimVideo");
let loopEnd = null;
for (const [id, edge] of [["#trimStart", "a"], ["#trimEnd", "b"]]) {
  $(id).oninput = () => { trimLabels(); trimVideo.pause(); trimVideo.currentTime = +$(id).value; };
  $(id).onchange = () => { const a = +$("#trimStart").value; loopEnd = +$("#trimEnd").value; trimVideo.currentTime = edge === "a" ? a : Math.max(a, loopEnd - 2); trimVideo.play().catch(() => {}); };
}
trimVideo.ontimeupdate = () => { if (loopEnd && trimVideo.currentTime >= loopEnd) trimVideo.currentTime = +$("#trimStart").value; };
trimVideo.onclick = () => (trimVideo.paused ? trimVideo.play() : trimVideo.pause());
$("#trimUse").onclick = () => usePart(+$("#trimStart").value, +$("#trimEnd").value);
$("#trimAll").onclick = () => usePart(0, S.info.duration);
async function usePart(a, b) {
  trimVideo.pause(); loopEnd = null;
  if (b - a > 600) return toast("Massimo 10 minuti: scegli una parte più corta.");
  busy.on("LEGGO L'AUDIO", "Cerco i beat e le parti forti…");
  try {
    S.part = [a, b];
    S.audio = await loadAudio(S.file, a, b);
    S.an = analyse(S.audio); S.heard = null;
    busy.off(); openTesto();
  } catch (e) { busy.off(); toast(e.message || "Non riesco a leggere l'audio.", 4000); }
}

// ── MONTAGGI
$("#goMontaggi").onclick = () => { show("montaggi"); montaWhy(); };
$("#pickClips").onchange = async (e) => {
  const fs = [...e.target.files]; e.target.value = ""; if (!fs.length) return;
  busy.on("APRO LE CLIP", "");
  const ok = [], info = [];
  for (const [i, f] of fs.slice(0, 60).entries()) {
    busy.set(i / fs.length, f.name);
    try { const p = await probe(f); if (p.hasVideo && p.duration > 0.3) { ok.push(f); info.push(p); } } catch {}
  }
  busy.off();
  S.clips = ok; S.clipInfo = info; forgetSinks();
  $("#clipsLbl").textContent = ok.length ? `${ok.length} ${ok.length === 1 ? "clip scelta" : "clip scelte"} (${mmss(info.reduce((s, x) => s + x.duration, 0))} in tutto)` : "Nessuna clip leggibile: riprova";
  if (ok.length < fs.length) toast(`${fs.length - ok.length} file non leggibili saltati.`);
  montaWhy();
};
$("#pickSong").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  busy.on("APRO LA CANZONE", f.name);
  try { const p = await probe(f); if (!p.hasAudio) throw new Error("In questo file non c'è audio."); S.song = f; $("#songLbl").textContent = `${f.name} · ${mmss(p.duration)}`; }
  catch (err) { toast(err.message || "Non riesco a leggere la canzone.", 4000); }
  busy.off(); montaWhy();
};
function montaWhy() { $("#montaWhy").textContent = !S.clips.length ? "Manca almeno una clip." : !S.song ? "Manca la canzone." : ""; }
$("#monta").onclick = async () => {
  if (!S.clips.length || !S.song) return montaWhy();
  busy.on("LEGGO LA CANZONE", "Cerco i beat…");
  try {
    S.mode = "montaggio"; S.reels = []; S.part = [0, 0];
    S.audio = await loadAudio(S.song); S.an = analyse(S.audio); S.heard = null;
    busy.off(); openTesto();
  } catch (e) { busy.off(); toast(e.message || "Non riesco a leggere la canzone.", 4000); }
};

// ── TESTO
let tMode = "trascrivi";
function openTesto() { show("testo"); setTMode(S.audio && S.an.voiced.some(Boolean) ? tMode : "niente"); }
$("#testoBack").onclick = () => (S.mode === "video" ? show("trim") : show("montaggi"));
function setTMode(m) {
  tMode = m;
  document.querySelectorAll("#testoMode button").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
  $("#tTrascrivi").hidden = m !== "trascrivi"; $("#tIncolla").hidden = m !== "incolla"; $("#tNiente").hidden = m !== "niente";
  $("#testoGo").textContent = m === "trascrivi" ? "Trascrivi" : "Avanti";
}
document.querySelectorAll("#testoMode button").forEach((b) => (b.onclick = () => setTMode(b.dataset.m)));
$("#lang").value = localStorage.getItem("rm_lingua") ?? "italian";
$("#lang").onchange = () => localStorage.setItem("rm_lingua", $("#lang").value);

$("#testoGo").onclick = async () => {
  try {
    if (tMode === "niente") S.words = [];
    else if (tMode === "trascrivi") { S.words = await heard(); if (!S.words.length) toast("Non ho sentito parole: i Reel saranno senza testo.", 3500); }
    else {
      const text = $("#paste").value.trim();
      if (!text) return toast("Incolla prima il testo.");
      if ($("#pasteSync").checked) {
        let h = null; try { h = await heard(); } catch (e) { toast("Trascrizione non riuscita: uso la stima veloce.", 3500); }
        S.words = (h && align(text, h, S.audio.duration)) || estimate(text, S.an);
      } else S.words = estimate(text, S.an);
    }
    openStile();
  } catch (e) { busy.off(); if (e.name !== "AbortError") toast(e.message || "Qualcosa non va.", 4500); }
};

/** Parole sentite nell'audio (Whisper nel telefono). Una volta sola per pezzo. */
let worker = null;
async function heard() {
  if (S.heard) return S.heard;
  busy.on("TRASCRIVO", "Preparo l'ascolto…", true);
  abort = new AbortController();
  const audio = await to16k(S.audio);
  const webgpu = !!(navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null)));
  worker ||= new Worker(new URL("./asr-worker.js", import.meta.url), { type: "module" });
  const files = {};
  const out = await new Promise((resolve, reject) => {
    let timer = null;
    const stop = () => { clearInterval(timer); worker.terminate(); worker = null; reject(new DOMException("Annullato", "AbortError")); };
    abort.signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.type === "load") {
        files[data.file] = data; const L = Object.values(files).reduce((s, f) => s + f.loaded, 0), T = Object.values(files).reduce((s, f) => s + f.total, 0);
        busy.set((L / T) * 0.4, `Scarico il modello voce (solo la prima volta): ${Math.round(L / 1e6)} di ${Math.round(T / 1e6)} MB`);
      } else if (data.type === "ready") {
        // stima del tempo: la GPU è molto più veloce del processore
        const est = audio.length / 16000 * (data.device === "webgpu" ? 0.15 : 0.6) + 3, t0 = performance.now();
        busy.set(0.4, data.device === "webgpu" ? "Ascolto (con la scheda grafica)…" : "Ascolto (con il processore, ci vuole un po')…");
        timer = setInterval(() => busy.set(0.4 + 0.58 * (1 - Math.exp(-((performance.now() - t0) / 1000) / est))), 400);
      } else if (data.type === "done") { clearInterval(timer); resolve(data.chunks); }
      else if (data.type === "error") { clearInterval(timer); worker.terminate(); worker = null; reject(new Error("Il telefono non ce la fa a trascrivere (" + data.message.slice(0, 80) + "). Usa «Incolla» con la stima veloce.")); }
    };
    worker.postMessage({ audio, language: $("#lang").value || null, webgpu }, [audio.buffer]);
  });
  busy.off();
  S.heard = fromWhisper(out);
  return S.heard;
}

// ── STILE
function openStile() {
  show("stile");
  $("#styles").innerHTML = Object.entries(STYLES).map(([k, s]) => `<button data-s="${k}" class="${k === S.style ? "on" : ""}"><canvas width="270" height="480"></canvas>${esc(s.name)}</button>`).join("");
  document.querySelectorAll("#styles button").forEach((b) => {
    const c = b.querySelector("canvas").getContext("2d"); c.scale(270 / W, 480 / H);
    document.fonts.ready.then(() => drawSample(c, b.dataset.s));
    b.onclick = () => { S.style = b.dataset.s; localStorage.setItem("rm_stile", S.style); document.querySelectorAll("#styles button").forEach((x) => x.classList.toggle("on", x === b)); };
  });
  $("#genera").textContent = S.reels.length ? "Applica lo stile" : "Genera 6 Reel";
}
$("#genera").onclick = async () => {
  await loadFonts();
  if (S.reels.length) S.reels.forEach((r) => (r.style = S.style)), S.blobs.clear();
  else { S.reels = makeReels(master(), 6); count("generati", S.reels.length); }
  openRisultati();
};

// ── RISULTATI
const posters = new Map(); // clip → <video> per le miniature e l'anteprima
function videoFor(clip) {
  if (posters.has(clip)) return posters.get(clip);
  const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = URL.createObjectURL(files()[clip]);
  posters.set(clip, v); return v;
}
function resetVideos() { for (const v of posters.values()) { v.pause(); URL.revokeObjectURL(v.src); } posters.clear(); }
const seek = (v, t) => new Promise((ok) => { const done = () => { v.removeEventListener("seeked", done); ok(); }; if (v.readyState < 1) v.addEventListener("loadedmetadata", () => { v.currentTime = t; }, { once: true }); else v.currentTime = t; v.addEventListener("seeked", done); setTimeout(done, 2500); });

async function thumb(reel, canvas) {
  const ctx = canvas.getContext("2d"); ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  const t = reel.words.find((w) => w.key)?.s + 0.25 || reel.words[0]?.s + 0.2 || Math.min(1, reel.dur / 2);
  const p = at(reel, t), v = videoFor(p.clip);
  await seek(v, Math.max(0, p.src));
  drawFrame(ctx, reel, t, v, v.videoWidth, v.videoHeight);
}
let thumbsJob = 0;
async function openRisultati() {
  show("risultati");
  if (lastFiles !== files()) { resetVideos(); lastFiles = files(); }
  $("#grid").innerHTML = S.reels.map((r, i) => `<button class="reel" data-i="${i}"><canvas width="216" height="384"></canvas><i>${r.n} · ${Math.round(r.dur)}s</i>${S.blobs.has(r.id) ? "<em>✓</em>" : ""}</button>`).join("");
  document.querySelectorAll(".reel").forEach((b) => (b.onclick = () => openPlayer(+b.dataset.i)));
  const job = ++thumbsJob;
  for (const [i, r] of S.reels.entries()) { if (job !== thumbsJob) return; const c = document.querySelector(`.reel[data-i="${i}"] canvas`); if (c) await thumb(r, c).catch(() => {}); }
}
let lastFiles = null;
$("#resHome").onclick = () => { if (confirm("Tornare all'inizio? I Reel non salvati si perdono.")) { S.reels = []; S.blobs.clear(); goHome(); } };
$("#cambiaStile").onclick = () => openStile();
$("#altri").onclick = () => { S.reels = makeReels(master(), 6); S.blobs.clear(); count("generati", S.reels.length); openRisultati(); };

// ── parole
$("#resText").onclick = () => { renderChips(); $("#words").showModal(); };
$("#wordsClose").onclick = () => { $("#words").close(); openRisultati(); };
function renderChips() {
  const keys = new Set(S.reels.flatMap((r) => r.words.filter((w) => w.key).map((w) => w.gi)));
  $("#chips").innerHTML = S.words.length ? S.words.map((w, i) => `<button data-i="${i}" class="${keys.has(i) ? "k" : ""}">${esc(w.w)}</button>`).join("") : `<p class="muted">Nessun testo.</p>`;
  document.querySelectorAll("#chips button").forEach((b) => (b.onclick = () => {
    const i = +b.dataset.i, now = prompt("Correggi la parola", S.words[i].w); if (now == null || !now.trim()) return;
    S.words[i].w = now.trim(); for (const r of S.reels) for (const w of r.words) if (w.gi === i) { w.w = S.words[i].w; S.blobs.delete(r.id); }
    renderChips();
  }));
}

// ── anteprima
const P = { reel: null, i: 0, actx: null, src: null, t0: 0, playing: false, raf: 0 };
const plCtx = $("#plCanvas").getContext("2d");
plCtx.setTransform(540 / W, 0, 0, 960 / H, 0, 0);
function openPlayer(i) { P.i = i; P.reel = S.reels[i]; $("#player").showModal(); drawPlayer(0); play(); }
function stopPlayer() { P.playing = false; cancelAnimationFrame(P.raf); try { P.src?.stop(); } catch {} P.src = null; for (const v of posters.values()) v.pause(); $("#plPlay").textContent = "▶"; }
$("#plClose").onclick = () => { stopPlayer(); $("#player").close(); openRisultati(); };
$("#plPlay").onclick = () => (P.playing ? stopPlayer() : play());
$("#plRegen").onclick = () => { stopPlayer(); const r = regenerate(master(), P.reel); r.style = P.reel.style; S.reels[P.i] = r; P.reel = r; count("generati", 1); play(); };
$("#plSave").onclick = () => { stopPlayer(); saveOne(P.reel); };
async function play() {
  P.actx ||= new (window.AudioContext || window.webkitAudioContext)();
  await P.actx.resume();
  const buf = slice(S.audio, P.reel.a, P.reel.b), src = P.actx.createBufferSource();
  src.buffer = buf; src.connect(P.actx.destination);
  const first = at(P.reel, 0), v = videoFor(first.clip); await seek(v, first.src);
  P.src = src; P.t0 = P.actx.currentTime + 0.05; src.start(P.t0); P.playing = true; $("#plPlay").textContent = "❚❚";
  src.onended = () => { if (P.src === src) stopPlayer(); };
  const loop = () => { if (!P.playing) return; drawPlayer(Math.max(0, P.actx.currentTime - P.t0)); P.raf = requestAnimationFrame(loop); };
  loop();
}
function drawPlayer(t) {
  const p = at(P.reel, t), v = videoFor(p.clip);
  for (const [c, x] of posters) if (c !== p.clip && !x.paused) x.pause();
  if (P.playing) {
    if (v.paused) v.play().catch(() => {});
    v.playbackRate = p.seg.speed;
    if (Math.abs(v.currentTime - p.src) > 0.3) v.currentTime = p.src;
  }
  drawFrame(plCtx, P.reel, t, v.readyState >= 2 ? v : null, v.videoWidth, v.videoHeight);
}

// ── esporta e salva
async function render(reel, onP, signal) {
  if (S.blobs.has(reel.id)) { onP(1); return S.blobs.get(reel.id); }
  await loadFonts();
  const blob = await exportReel(reel, files(), S.audio, onP, signal);
  S.blobs.set(reel.id, blob); return blob;
}
const fileOf = (r) => new File([S.blobs.get(r.id)], `REEL MAKER ${r.n}.mp4`, { type: "video/mp4" });
let toShare = [];
async function saveOne(reel) {
  abort = new AbortController();
  busy.on("CREO IL REEL", "", true);
  try {
    const fresh = !S.blobs.has(reel.id);
    await render(reel, (p) => busy.set(p, `${Math.round(p * 100)}%`), abort.signal);
    busy.off(); if (fresh) count("salvati", 1);
    ready([reel]);
  } catch (e) { busy.off(); if (e.name !== "AbortError") toast(e.message || "Esportazione non riuscita.", 5000); }
}
$("#salvaTutti").onclick = async () => {
  abort = new AbortController();
  busy.on("CREO I REEL", "", true);
  try {
    let fresh = 0;
    for (const [k, r] of S.reels.entries()) { if (!S.blobs.has(r.id)) fresh++; await render(r, (p) => busy.set((k + p) / S.reels.length, `Reel ${k + 1} di ${S.reels.length}`), abort.signal); }
    busy.off(); if (fresh) count("salvati", fresh);
    ready(S.reels);
  } catch (e) { busy.off(); if (e.name !== "AbortError") toast(e.message || "Esportazione non riuscita.", 5000); }
};
function ready(reels) {
  toShare = reels;
  $("#readyTitle").textContent = reels.length > 1 ? `${reels.length} REEL PRONTI` : "REEL PRONTO";
  $("#readyText").textContent = /iPhone|iPad/.test(navigator.userAgent) ? "Tocca «Salva / Condividi» e poi «Salva video» per averlo nelle Foto." : "Tocca «Salva / Condividi» per scaricarlo o mandarlo.";
  $("#ready").showModal();
}
$("#readyClose").onclick = () => { $("#ready").close(); openRisultati(); };
$("#readyShare").onclick = async () => {
  const fs = toShare.map(fileOf);
  try {
    if (navigator.canShare?.({ files: fs })) { await navigator.share({ files: fs }); return; }
  } catch (e) { if (e.name === "AbortError") return; }
  for (const f of fs) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
};

// ── PUBBLICA (Marimar)
let pubReels = [], confirmNow = false;
$("#pubblica").onclick = () => openPub(S.reels);
$("#homeMarimar").onclick = () => openPub([]);
$("#pubClose").onclick = () => $("#pub").close();
async function openPub(reels) {
  pubReels = reels; confirmNow = false; $("#pub").showModal(); renderPub();
  if (M.token) { try { await refresh(); } catch (e) { pubErr = e.message; } renderPub(); }
}
let pubErr = "";
function renderPub() {
  const B = $("#pubBody");
  if (!M.token) {
    B.innerHTML = `<section><h2 class="wide">MARI<span style="color:var(--o)">MAR</span></h2>
      <p class="muted">Collega il planner una volta sola: poi i Reel vanno da qui a Marimar, che li programma e li pubblica.</p>
      <ol class="steps"><li><b>1</b>Apri Marimar › Impostazioni › API.</li><li><b>2</b>Crea un token «Lettura e scrittura» e copialo (lo vedi una volta sola).</li><li><b>3</b>Incollalo qui sotto. Resta solo su questo telefono.</li></ol>
      <a class="ghost" style="display:grid;place-items:center;text-decoration:none" href="https://marimar.dazehub.app/settings?tab=api" target="_blank" rel="noopener">Apri Marimar</a>
      <input id="mTok" class="field" type="password" placeholder="mrm_…" autocomplete="off" />
      <button class="big" id="mGo">Collega</button>
      <p class="warn">${esc(pubErr)}</p></section>`;
    $("#mGo").onclick = async () => { pubErr = ""; $("#mGo").disabled = true; try { await connect($("#mTok").value); } catch (e) { pubErr = e.message; } renderPub(); };
    return;
  }
  if (!M.brands.length) { B.innerHTML = `<p class="muted">Apro Marimar…</p><p class="warn">${esc(pubErr)}</p><button class="ghost" id="mOut">Scollega Marimar</button>`; $("#mOut").onclick = () => { forgetMarimar(); renderPub(); }; return; }
  const waiting = M.plan(pubReels).length, nowStr = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  M.start ||= new Date(Date.now() + 3600e3);
  const ev = M.everyHours, everyTxt = ev % 24 === 0 ? (ev === 24 ? "Uno al giorno" : `Uno ogni ${ev / 24} giorni`) : `Uno ogni ${ev} ore`;
  B.innerHTML = `
    ${pubErr ? `<p class="warn">${esc(pubErr)}</p>` : ""}
    <section><h3>Profili</h3>
      ${M.brands.map((b) => `<button class="opt ${M.chosen.has(b.id) ? "on" : ""}" data-b="${b.id}"><span class="dot"></span><span><b>${esc(label(b))}</b><small>${esc(M.nets(b).map((n) => NET_NAME[n]).join(" · ") || "Nessun account collegato")}</small></span></button>`).join("")}
      ${M.chosen.size > 1 ? `<div class="seg"><button data-all="0" class="${!M.toAll ? "on" : ""}">A turno</button><button data-all="1" class="${M.toAll ? "on" : ""}">Su tutti</button></div>
      <p class="muted tiny">${M.toAll ? `Ogni Reel esce su tutti i ${M.chosen.size} profili.` : `I Reel si dividono tra i ${M.chosen.size} profili: ognuno esce su un profilo solo, a turno.`}</p>` : ""}
    </section>
    <section><h3>Dove</h3>
      ${M.available.length ? M.available.map((n) => { const accs = M.picked.flatMap((b) => b.connections || []).filter((c) => c.network === n), names = accs.map((c) => c.username || c.name).filter(Boolean).map((x) => (x.startsWith("@") ? x : "@" + x));
        return `<button class="opt ${M.networks.has(n) ? "on" : ""}" data-n="${n}"><span class="dot"></span><span><b>${NET_NAME[n]}</b><small>${esc(names.join(", "))}${accs.some((c) => (c.status || "ok") !== "ok") ? " · <span class='warn'>Da ricollegare</span>" : ""}</small></span></button>`; }).join("")
        : `<p class="muted">${M.chosen.size ? "I profili scelti non hanno account collegati in Marimar." : "Scegli almeno un profilo."}</p>`}
    </section>
    <section><h3>Didascalia</h3><textarea id="mCap" class="field" rows="4" placeholder="Testo del post, hashtag… (uguale per tutti)">${esc(M.caption)}</textarea></section>
    <section><h3>Quando</h3>
      <div class="seg">${Object.entries(QUANDO).map(([k, [l]]) => `<button data-q="${k}" class="${M.quando === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <p class="tiny ${M.quando === "subito" ? "warn" : "muted"}">${QUANDO[M.quando][1]}</p>
      ${M.quando === "programma" ? `<label class="row">Il primo <input id="mStart" class="field small" type="datetime-local" value="${nowStr(M.start)}" /></label>
        <div class="row"><span>${everyTxt}</span><span><button class="icon" id="mLess">−</button> <button class="icon" id="mMore">+</button></span></div>` : ""}
    </section>
    ${pubReels.length ? `<p class="muted tiny">${waiting} post da mandare. Quelli già mandati a un profilo non li rimando. Li ritrovi nel planner di Marimar, dove puoi spostarli o cambiarli.</p>
      ${confirmNow ? `<p class="warn">Pubblicare subito ${waiting} post su ${esc(M.picked.map(label).join(", "))}? Non si torna indietro.</p>` : ""}
      <button class="big" id="mSend" ${!waiting || !M.networks.size ? "disabled" : ""}>${!waiting ? (M.chosen.size ? "Già su Marimar" : "Scegli un profilo") : M.quando === "bozze" ? `Metti ${waiting} post nel planner` : M.quando === "subito" ? (confirmNow ? "Sì, pubblica adesso" : `Pubblica ${waiting} post adesso`) : `Programma ${waiting} post`}</button>`
      : `<p class="muted tiny">Le scelte restano salvate: quando hai dei Reel, tocca «Pubblica».</p>`}
    <div class="row" style="margin-top:14px"><a href="https://marimar.dazehub.app/planner" target="_blank" rel="noopener" class="tiny" style="color:var(--o)">Apri il planner</a><button class="ghost" style="width:auto;padding:0 14px;height:38px" id="mOut">Scollega Marimar</button></div>`;
  B.querySelectorAll("[data-b]").forEach((b) => (b.onclick = () => { const id = +b.dataset.b; M.chosen.has(id) ? M.chosen.delete(id) : M.chosen.add(id); M.fixNetworks(); M.save(); renderPub(); }));
  B.querySelectorAll("[data-all]").forEach((b) => (b.onclick = () => { M.toAll = b.dataset.all === "1"; M.save(); renderPub(); }));
  B.querySelectorAll("[data-n]").forEach((b) => (b.onclick = () => { const n = b.dataset.n; M.networks.has(n) ? M.networks.delete(n) : M.networks.add(n); M.save(); renderPub(); }));
  B.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { M.quando = b.dataset.q; confirmNow = false; M.save(); renderPub(); }));
  $("#mCap").oninput = (e) => { M.caption = e.target.value; M.save(); };
  if ($("#mStart")) $("#mStart").onchange = (e) => { const d = new Date(e.target.value); if (!isNaN(d)) M.start = d; };
  if ($("#mLess")) $("#mLess").onclick = () => { M.everyHours = Math.max(1, M.everyHours - (M.everyHours > 24 ? 24 : 1)); M.save(); renderPub(); };
  if ($("#mMore")) $("#mMore").onclick = () => { M.everyHours = Math.min(168, M.everyHours + (M.everyHours >= 24 ? 24 : 1)); M.save(); renderPub(); };
  $("#mOut").onclick = () => { if (confirm("Scollegare Marimar da questo telefono?")) { forgetMarimar(); renderPub(); } };
  if ($("#mSend")) $("#mSend").onclick = () => { if (M.quando === "subito" && !confirmNow) { confirmNow = true; return renderPub(); } go(); };
}
async function go() {
  $("#pub").close();
  abort = new AbortController();
  busy.on("PUBBLICO", "", true);
  try {
    const n = await send(pubReels, (r, onP) => render(r, onP, abort.signal), (p, t) => busy.set(p, t));
    busy.off();
    count("pubblicati", n, { quando: M.quando, profili: M.picked.map(label), reti: [...M.networks] });
    toast(n ? (M.quando === "bozze" ? `${n} post nelle bozze di Marimar ✓` : M.quando === "subito" ? `${n} post in uscita ✓` : `${n} post programmati ✓`) : "Niente da mandare.", 4000);
  } catch (e) {
    busy.off();
    if (M.lastSent) count("pubblicati", M.lastSent, { quando: M.quando, profili: M.picked.map(label), reti: [...M.networks] }); // quelli partiti prima dell'errore
    if (e.name !== "AbortError") { pubErr = e.message; $("#pub").showModal(); renderPub(); } }
}

init();
