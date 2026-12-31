// REEL MAKER web — sezioni EFFETTI, VOLTI e CONTROLLO VIDEO (interfaccia). Il disegno è in effects.js, i volti in people.js, il controllo in check.js.
import { Input, BlobSource, ALL_FORMATS, CanvasSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource } from "mediabunny";
import { probe, fpsOf, loadAudio, analyse } from "./media.js";
import { support } from "./export.js";
import { track, facesAt, putHand, loadBody, Cutter } from "./people.js";
import { FX, FACES, Painter, defaults, auto } from "./effects.js";
import { check } from "./check.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${(Math.max(0, s) % 60).toFixed(1).padStart(4, "0")}`;
const COLORS = ["#ffffff", "#ff6a13", "#ffd400", "#ff2d2d", "#ff2d8a", "#a34bff", "#2f7bff", "#39e6ff", "#2ddf6b", "#000000"];
const EMO = ["😎", "🥶", "😈", "👽", "🤡", "💀", "🐺", "🦍", "🔥", "💎", "👑", "🌹"];
const MAX = () => (app.phone ? 300 : 600); // secondi: sul telefono audio e video insieme devono stare in memoria
let app = {}, X = null, ctl = null; // X = il lavoro aperto

// ── lavoro in corso (dentro la finestra: le altre schermate restano sotto)
const busy = {
  on(t) { ctl = new AbortController(); this.set(0, t); $("#labBusy").hidden = false; return ctl.signal; },
  set(p, t) { $("#labPct").textContent = `${Math.round(p * 100)}%`; $("#labBar").style.width = `${p * 100}%`; if (t) $("#labStage").textContent = t; },
  /** Un lavoro vecchio non deve nascondere quello nuovo: spegne solo il suo. */
  off(sig) { if (!sig || ctl?.signal === sig) $("#labBusy").hidden = true; },
};
const say = (t) => { $("#labMsg").textContent = t || ""; $("#labMsg").hidden = !t; };
const oops = (e, f, sig) => { busy.off(sig); if (e?.name !== "AbortError" && !sig?.aborted) { console.warn(e); say(e?.message || f); } };

function stop() { if (!X) return; X.v?.pause(); cancelAnimationFrame(X.raf); X.raf = 0; const u = $("#labPlay use"); if (u) u.setAttribute("href", "#i-play"); }
function drop() { if (!X) return; stop(); if (X.v) { X.v.onseeked = X.v.onloadeddata = X.v.onended = null; X.v.removeAttribute("src"); X.v.load(); URL.revokeObjectURL(X.url); } X.painter?.free(); if (X.buf) X.buf.width = X.buf.height = 0; X = null; }

const TITLE = { effetti: ['EFF<span class="o">ETTI</span>', "Scritte dietro la testa, neon, zoom a tempo, timbri. Il video resta intero, con il suo audio."],
  volti: ['VO<span class="o">LTI</span>', "Copro i volti e li seguo da solo: sfocato, pixel, emoji o maschera. Il video non esce da qui."],
  controllo: ['CONTROLLO <span class="o">VIDEO</span>', "Prima di pubblicare guardo e ascolto il file: formato, volume, pezzi neri, audio che manca."] };
export function openLab(mode) {
  ctl?.abort(); drop(); done = null; X = { mode }; say(""); busy.off();
  $("#labTitle").innerHTML = TITLE[mode][0]; $("#labSub").textContent = TITLE[mode][1];
  $("#labStart").hidden = false; $("#labEdit").hidden = $("#labRes").hidden = true; $("#labGo").hidden = true;
  $("#labDeepRow").hidden = mode !== "volti"; if (!$("#lab").open) $("#lab").showModal();
}

/** L'encoder AAC dei browser accetta di sicuro solo 44,1 e 48 kHz: il resto lo porto a 48. */
async function usual(b) {
  if (b.sampleRate === 44100 || b.sampleRate === 48000) return b;
  const c = new OfflineAudioContext(2, Math.max(1, Math.round(b.duration * 48000)), 48000), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(); return c.startRendering();
}

/** Aspetta che il video si possa disegnare. iPhone a volte legge solo la durata finché non ci si sposta: mi sposto io, e dopo 5 secondi vado avanti lo stesso. */
const ready = (v, sig) => new Promise((ok, no) => {
  const tm = setTimeout(() => (v.readyState >= 1 ? ok() : no(new Error("Il browser non riesce ad aprire questo video."))), 5000), end = (f, x) => { clearTimeout(tm); v.onloadedmetadata = v.onloadeddata = v.onseeked = v.onerror = null; f(x); };
  v.onloadedmetadata = () => { try { v.currentTime = 0.05; } catch {} }; v.onloadeddata = v.onseeked = () => { if (v.readyState >= 2) end(ok); };
  v.onerror = () => end(no, new Error("Il browser non riesce ad aprire questo video.")); sig.addEventListener("abort", () => end(no, new DOMException("Annullato", "AbortError")), { once: true }); v.load();
});

async function open(f) {
  const x = X, mode = x.mode; say("");
  if (mode === "controllo") return verdict(f, true);
  const sig = busy.on("Apro il video");
  try {
    const info = await probe(f);
    if (!info.hasVideo) throw new Error("Nel file non c'è video.");
    if (!info.canDecodeVideo) throw new Error("Il browser non riesce a leggere questo video. Prova a esportarlo in H.264.");
    if (info.duration > MAX()) throw new Error(`Massimo ${MAX() / 60} minuti: scegli un video più corto.`);
    const ok = await support(); if (!ok.ok) throw new Error(ok.why);
    const k = Math.min(1, 1920 / Math.max(info.width, info.height)), even = (n) => Math.max(2, Math.round((n * k) / 2) * 2);
    const W = even(info.width), H = even(info.height), fps = await fpsOf(f);
    const audio = info.hasAudio ? await usual(await loadAudio(f)) : null, an = audio ? analyse(audio) : { beats: [], strong: [] };
    if (sig.aborted || X !== x) return busy.off(sig);
    busy.set(0.1, mode === "volti" ? "Cerco i volti" : "Preparo il riconoscimento");
    const tracks = await track(f, info.duration, mode === "volti" && $("#labDeep").checked, (p) => busy.set(0.1 + p * 0.85, "Cerco i volti"), sig);
    const seg = mode === "effetti" ? await loadBody() : null;
    if (sig.aborted || X !== x) return busy.off(sig);
    const p = Math.min(1, 960 / Math.max(W, H)), cv = $("#labCv"); cv.width = Math.round(W * p); cv.height = Math.round(H * p);
    const v = document.createElement("video"); v.playsInline = true; v.muted = true; v.preload = "auto"; const url = URL.createObjectURL(f); v.src = url;
    Object.assign(X, { file: f, info, W, H, fps, dur: info.duration, audio, beats: an.beats, strong: an.strong, tracks, seg, v, url, sel: -1, t: 0, buf: Object.assign(document.createElement("canvas"), { width: cv.width, height: cv.height }),
      painter: new Painter(seg && new Cutter(seg)), plan: { fx: [], faces: mode === "volti" ? { mode: "sfoca", emoji: "😎", off: new Set() } : null } });
    await ready(v, sig); if (X !== x) return busy.off(sig);
    v.onseeked = v.onloadeddata = () => X?.v === v && paint(); v.onended = () => { stop(); }; busy.off(sig); $("#labStart").hidden = true; $("#labEdit").hidden = false; $("#labGo").hidden = false; $("#labGo").textContent = "Crea il video";
    $("#labFx").hidden = mode !== "effetti"; $("#labVolti").hidden = mode !== "volti";
    if (mode === "effetti" && !tracks.length) say("Non ho trovato volti: gli effetti che seguono il viso restano al centro.");
    if (mode === "volti" && !tracks.length) say("Non ho trovato volti. Coprili a mano, o riprova con «Cerca anche i volti piccoli».");
    ui(); go(Math.min(0.1, X.dur / 2));
  } catch (e) { if (x.v) { x.v.onseeked = x.v.onloadeddata = null; URL.revokeObjectURL(x.url); x.v = null; } oops(e, "Non riesco ad aprire questo video.", sig); }
}

// ── anteprima
function paint() {
  const v = X?.v; if (!v || v.readyState < 2) return;
  X.t = v.currentTime; const cv = $("#labCv"), b = X.buf, g = b.getContext("2d"); g.drawImage(v, 0, 0, b.width, b.height);
  const c = cv.getContext("2d"); X.painter.draw(c, b, X.t, cv.width, cv.height, X.plan, X.tracks, X.beats);
  if (X.mode === "volti" && v.paused) for (const { id, f } of facesAt(X.tracks, X.t)) { c.lineWidth = 4; c.strokeStyle = X.plan.faces.off.has(id) ? "#8a8a8e" : "#ff6a13"; c.setLineDash(X.plan.faces.off.has(id) ? [10, 8] : []); c.strokeRect(f.x * cv.width, f.y * cv.height, f.w * cv.width, f.h * cv.height); c.setLineDash([]); }
  head();
}
function head() { $("#labClock").textContent = `${clock(X.t)} / ${clock(X.dur)}`; $("#labHead").style.left = `${(X.t / X.dur) * 100}%`; if (document.activeElement !== $("#labSeek") || !X.v.paused) $("#labSeek").value = X.t / X.dur; }
function go(t) { X.v.currentTime = Math.max(0, Math.min(X.dur - 0.05, t)); }
function play() {
  if (!X.v.paused) { stop(); return paint(); }
  if (X.v.currentTime >= X.dur - 0.1) X.v.currentTime = 0;
  const x = X; X.v.muted = false; X.v.play().then(() => { if (X !== x) return; $("#labPlay use").setAttribute("href", "#i-pause"); let last = -1; const loop = () => { if (X !== x || x.v.paused) return; if (x.v.currentTime !== last) { last = x.v.currentTime; paint(); } x.raf = requestAnimationFrame(loop); }; loop(); }).catch(() => {});
}

// ── comandi
const now = () => X.plan.fx[X.sel];
function ui() { X.mode === "effetti" ? uiFx() : uiFaces(); }
function uiFx() {
  const P = X.plan.fx;
  $("#labTrack").innerHTML = P.map((e, i) => `<button class="lb ${i === X.sel ? "on" : ""}" data-i="${i}" style="left:${(e.a / X.dur) * 100}%;width:${((e.b - e.a) / X.dur) * 100}%;top:${row(i) * 26}px">${esc(FX[e.id].name)}</button>`).join("") + `<i id="labHead"></i>`;
  $("#labTrack").style.height = `${Math.max(1, ...P.map((_, i) => row(i) + 1)) * 26}px`;
  $("#labTrack").querySelectorAll(".lb").forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); pick(+b.dataset.i); }));
  $("#labGrid").innerHTML = [["back", "Dietro di te e colori"], ["cam", "Camera"], ["front", "Davanti"]].map(([ph, n]) => `<p class="regh">${n}</p><div class="fxgrid">${Object.entries(FX).filter(([, f]) => f.phase === ph).map(([id, f]) => `<button data-id="${id}" ${f.beat && !X.beats.length ? "disabled" : ""}><b>${esc(f.ico)}</b>${esc(f.name)}</button>`).join("")}</div>`).join("");
  $("#labGrid").querySelectorAll("[data-id]").forEach((b) => (b.onclick = () => add(b.dataset.id)));
  pane(); $("#labGo").classList.toggle("dim", !P.length); head();
}
/** Riga della timeline: gli effetti che si accavallano vanno uno sotto l'altro. */
function row(i) { const P = X.plan.fx, r = []; for (let k = 0; k <= i; k++) { let q = 0; while (P.some((o, j) => j < k && r[j] === q && o.a < P[k].b && P[k].a < o.b)) q++; r[k] = q; } return r[i]; }
function add(id) { stop(); say(""); const len = Math.min(X.dur, 2.5), a = Math.max(0, Math.min(X.v.currentTime < 0.2 ? 0 : X.v.currentTime, X.dur - len)); X.plan.fx.push({ id, a, b: a + len, o: defaults(id) }); pick(X.plan.fx.length - 1); $("#labBody").scrollTo({ top: 0, behavior: "smooth" }); }
function pick(i) { stop(); X.sel = i; uiFx(); const e = now(); if (e && (X.v.currentTime < e.a + 0.3 || X.v.currentTime >= e.b - 0.2)) go(e.a + (e.b - e.a) * 0.6); else paint(); }
function pane() {
  const B = $("#labPane"), e = now(); B.hidden = !e; if (!e) return; const F = FX[e.id];
  B.innerHTML = `<div class="row-between"><b class="wide t16">${esc(F.name)}</b><button class="tbtn" data-x="copy">Duplica</button><button class="tbtn o" data-x="del">Elimina</button></div>
    <label class="sl">Inizio <b data-l="a">${clock(e.a)}</b><input type="range" data-t="a" min="0" max="${X.dur}" step="0.05" value="${e.a}"></label>
    <label class="sl">Fine <b data-l="b">${clock(e.b)}</b><input type="range" data-t="b" min="0" max="${X.dur}" step="0.05" value="${e.b}"></label>`
    + F.fields.map((f) => f.type === "text" ? `<label class="sl">${f.label}<textarea class="field" rows="2" data-k="${f.k}">${esc(e.o[f.k])}</textarea></label>`
      : f.type === "range" ? `<label class="sl">${f.label}<input type="range" data-k="${f.k}" min="0" max="1" step="0.05" value="${e.o[f.k]}"></label>`
      : f.type === "color" ? `<div class="colors">${COLORS.map((c) => `<button data-c="${c}" class="${e.o.color === c ? "on" : ""}" style="background:${c}" aria-label="${c}"></button>`).join("")}</div>`
      : `<div class="chips">${Object.entries(f.opts).map(([k, n]) => `<button data-o="${k}" data-f="${f.k}" class="${e.o[f.k] === k ? "on" : ""}">${n}</button>`).join("")}</div>`).join("");
  const redraw = () => X.v.paused && paint();
  B.querySelectorAll("[data-t]").forEach((r) => { r.oninput = () => { const m = Math.min(0.5, X.dur); let v = +r.value; if (r.dataset.t === "a") { e.a = Math.min(v, X.dur - m); e.b = Math.max(e.b, e.a + m); } else { e.b = Math.max(v, m); e.a = Math.min(e.a, e.b - m); } B.querySelector('[data-t="a"]').value = e.a; B.querySelector('[data-t="b"]').value = e.b; B.querySelector('[data-l="a"]').textContent = clock(e.a); B.querySelector('[data-l="b"]').textContent = clock(e.b); const el = $(`#labTrack [data-i="${X.sel}"]`); el.style.left = `${(e.a / X.dur) * 100}%`; el.style.width = `${((e.b - e.a) / X.dur) * 100}%`; stop(); go(r.dataset.t === "a" ? e.a + 0.35 : e.b - 0.3); }; r.onchange = uiFx; });
  B.querySelectorAll("[data-k]").forEach((r) => (r.oninput = () => { e.o[r.dataset.k] = r.type === "range" ? +r.value : r.value; redraw(); }));
  B.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { e.o.color = b.dataset.c; pane(); redraw(); }));
  B.querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => { e.o[b.dataset.f] = b.dataset.o; pane(); redraw(); }));
  B.querySelector('[data-x="del"]').onclick = () => { X.plan.fx.splice(X.sel, 1); X.sel = -1; uiFx(); redraw(); };
  B.querySelector('[data-x="copy"]').onclick = () => { const d = e.b - e.a, a = Math.min(e.b, X.dur - d); X.plan.fx.push({ id: e.id, a, b: a + d, o: { ...e.o } }); pick(X.plan.fx.length - 1); };
}
function uiFaces() {
  const o = X.plan.faces;
  $("#labModes").innerHTML = Object.entries(FACES).map(([k, f]) => `<button data-m="${k}" class="${o.mode === k ? "on" : ""}"><b>${f.ico}</b>${f.name}</button>`).join("");
  $("#labModes").querySelectorAll("button").forEach((b) => (b.onclick = () => { o.mode = b.dataset.m; X.touched = true; uiFaces(); if (X.v.paused) paint(); }));
  $("#labEmo").hidden = o.mode !== "emoji"; $("#labEmo").innerHTML = EMO.map((e) => `<button class="${o.emoji === e ? "on" : ""}">${e}</button>`).join("");
  $("#labEmo").querySelectorAll("button").forEach((b) => (b.onclick = () => { o.emoji = b.textContent; X.touched = true; uiFaces(); if (X.v.paused) paint(); }));
  const n = X.tracks.length, off = o.off.size;
  $("#labCount").textContent = n ? `${off === n ? "Nessun volto coperto" : off ? `${n - off} su ${n} coperti` : n === 1 ? "1 volto trovato, coperto" : `${n} volti trovati, tutti coperti`}. Tocca un volto nel video per scoprirlo o coprirlo. A ogni stacco la stessa persona conta come un volto nuovo.` : "";
  $("#handGo").hidden = !!X.hand; $("#handPane").hidden = !X.hand;
  if (X.hand) $("#handTxt").textContent = !X.hand.s.length ? "Vai al momento giusto e tocca il volto nel video." : `Coperto da ${clock(X.hand.s[0].t)} a ${clock(Math.min(X.dur, X.hand.s[X.hand.s.length - 1].t + X.hand.hold))}. Se si muove, vai più avanti e toccalo di nuovo: lo seguo da un punto all'altro.`;
  $("#labGo").classList.toggle("dim", !n || off === n); $("#labTrack").innerHTML = `<i id="labHead"></i>`; $("#labTrack").style.height = "10px"; head();
}

// ── creazione del video
async function create() {
  const x = X; if (!x?.file) return;
  if (x.mode === "effetti" ? !x.plan.fx.length : !x.tracks.length || x.plan.faces.off.size === x.tracks.length) return say(x.mode === "effetti" ? "Aggiungi almeno un effetto, oppure tocca «Fai tu»." : "Non c'è nessun volto da coprire.");
  stop(); say(""); const sig = busy.on("Creo il video"); app.wake(true); let out = null, painter = null; const big = [];
  try {
    await document.fonts.ready; await Promise.all(['900 40px Archivo', '400 40px Anton'].map((f) => document.fonts.load(f).catch(() => {})));
    const sup = await support(), { W, H, fps, dur } = x, cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = cv.getContext("2d", { alpha: false });
    const buf = Object.assign(document.createElement("canvas"), { width: W, height: H }), bg = buf.getContext("2d", { alpha: false }); big.push(cv, buf);
    out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const rate = Math.round(Math.max(3e6, Math.min(16e6 * Math.max(0.3, (W * H) / (1080 * 1920)), (320e6 * 8) / dur)));
    const video = new CanvasSource(cv, { codec: sup.codec, bitrate: rate, keyFrameInterval: 2, latencyMode: "quality" }); out.addVideoTrack(video, { frameRate: fps });
    const sound = x.audio && new AudioBufferSource({ codec: "aac", bitrate: 256_000 }); if (sound) out.addAudioTrack(sound);
    await out.start(); const sounding = sound?.add(x.audio); sounding?.catch(() => {});
    const input = new Input({ source: new BlobSource(x.file), formats: ALL_FORMATS }), sink = new CanvasSink(await input.getPrimaryVideoTrack(), { width: W, height: H, fit: "fill", poolSize: 2 });
    painter = new Painter(x.seg && new Cutter(x.seg)); const total = Math.max(1, Math.round(dur * fps)); let n = 0, any = false;
    for await (const c of sink.canvasesAtTimestamps(Array.from({ length: total }, (_, i) => i / fps))) {
      if (sig.aborted) throw new DOMException("Annullato", "AbortError");
      const t = n / fps; if (c) { bg.drawImage(c.canvas, 0, 0, W, H); any = true; }
      if (any) painter.draw(g, buf, t, W, H, x.plan, x.tracks, x.beats); else { g.fillStyle = "#000"; g.fillRect(0, 0, W, H); }
      await video.add(t, 1 / fps); if (++n % 5 === 0) busy.set(n / total);
    }
    await sounding; await out.finalize();
    const f = new File([out.target.buffer], `${x.file.name.replace(/\.[^.]+$/, "")} - ${x.mode === "effetti" ? "effetti" : "volti"}.mp4`, { type: "video/mp4" });
    app.wake(false); if (X !== x) return; app.count("salvati", 1, { modo: x.mode }); await verdict(f, false, x.audio);
  } catch (e) { await out?.cancel().catch(() => {}); app.wake(false); oops(e, "Non sono riuscito a creare il video.", sig); }
  finally { painter?.free(); for (const c of big) c.width = c.height = 0; }
}

// ── controllo
let done = null;
async function verdict(f, only, audio) {
  const x = X; say(""); const sig = busy.on("Controllo il video"); let L = null;
  try { L = await check(f, (p) => sig.aborted || busy.set(p), sig, audio); }
  catch (e) { if (only || X !== x) return oops(e, "Non riesco a controllare questo video.", sig); console.warn(e); L = []; } // il video è già pronto: il controllo non lo deve bloccare
  busy.off(sig); if (X !== x) return; done = f; x.saved = only;
  const bad = L.filter((r) => r.s === "no").length, w = L.filter((r) => r.s === "warn").length;
  $("#labStart").hidden = $("#labEdit").hidden = $("#labGo").hidden = true; $("#labRes").hidden = false;
  $("#resHead").textContent = !L.length ? "Il video è pronto" : bad ? "Da sistemare" : w ? (w === 1 ? "Una cosa da guardare" : `${w} cose da guardare`) : only ? "Pronto da pubblicare" : "Pronto e controllato";
  $("#resName").textContent = f.name;
  $("#resList").innerHTML = L.sort((a, b) => ({ no: 0, warn: 1, ok: 2 }[a.s] - { no: 0, warn: 1, ok: 2 }[b.s])).map((r) => `<div class="ck ${r.s}"><i>${r.s === "ok" ? "✓" : r.s === "warn" ? "!" : "✕"}</i><span><b>${esc(r.t)}</b><small>${esc(r.d)}</small></span></div>`).join("");
  $("#resSave").hidden = $("#resText").hidden = $("#resBack").hidden = only; $("#resOther").hidden = !only;
}
export function openCheck(f) { openLab("controllo"); return verdict(f, true); }

export function initLab(deps) {
  app = deps;
  $("#goFx").onclick = () => openLab("effetti"); $("#goFaces").onclick = () => openLab("volti"); $("#goCheck").onclick = () => openLab("controllo");
  $("#pickLab").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f && X) open(f); };
  $("#labClose").onclick = async () => { const lost = done && X && !X.saved ? "Chiudo? Il video creato non è ancora salvato." : !X?.v || $("#labEdit").hidden ? "" : X.plan.fx.length ? "Chiudo? Gli effetti messi si perdono." : X.touched ? "Chiudo? Il lavoro sui volti si perde." : ""; if (lost && !(await app.ask(lost, "Chiudi", "Resta qui"))) return; $("#lab").close(); };
  $("#lab").addEventListener("cancel", (e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); $("#labClose").click(); });
  $("#lab").addEventListener("close", () => { if ($("#lab").open) return; /* già riaperta: openLab ha ripulito, non tocco il lavoro nuovo */ ctl?.abort(); drop(); done = null; busy.off(); });
  $("#labStop").onclick = () => ctl?.abort();
  $("#labPlay").onclick = play; $("#labSeek").oninput = (e) => { stop(); go(+e.target.value * X.dur); };
  $("#labTrack").onclick = (e) => { const r = $("#labTrack").getBoundingClientRect(); stop(); go(((e.clientX - r.left) / r.width) * X.dur); };
  $("#labAuto").onclick = async () => { if (X.plan.fx.length && !(await app.ask("Metto io gli effetti al posto dei tuoi?", "Fai tu"))) return; stop(); X.plan.fx = auto(X.dur, X.beats, X.strong, Math.random()); X.sel = -1; uiFx(); go(X.plan.fx[0] ? X.plan.fx[0].a + 0.4 : 0); };
  $("#labGo").onclick = create;
  $("#labCv").onclick = (e) => {
    if (!X?.v) return; if (X.mode !== "volti" || !X.v.paused) return play();
    const r = e.currentTarget.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height, o = X.plan.faces.off;
    if (X.hand) { X.touched = true; if (!X.hand.s.length) X.tracks.push(X.hand); putHand(X.hand, X.t, px, py, +$("#handSize").value, X.W / X.H); say(""); uiFaces(); return paint(); }
    const hit = facesAt(X.tracks, X.t).filter(({ f }) => px >= f.x && px <= f.x + f.w && py >= f.y && py <= f.y + f.h).sort((a, b) => a.f.w - b.f.w)[0];
    if (!hit) return play(); X.touched = true; o.has(hit.id) ? o.delete(hit.id) : o.add(hit.id); uiFaces(); paint();
  };
  $("#handGo").onclick = () => { stop(); X.hand = { id: Math.max(-1, ...X.tracks.map((o) => o.id)) + 1, q: 1, hold: 2, s: [] }; $("#handHold").value = 2; uiFaces(); paint(); };
  $("#handOk").onclick = () => { X.hand = null; uiFaces(); };
  $("#handDel").onclick = () => { X.tracks = X.tracks.filter((o) => o !== X.hand); X.hand = null; uiFaces(); paint(); };
  $("#handSize").oninput = (e) => { if (!X.hand) return; for (const p of X.hand.s) { const cx = p.x + p.w / 2, cy = p.y + p.h / 2, k = +e.target.value / p.w; p.w *= k; p.h *= k; p.x = cx - p.w / 2; p.y = cy - p.h / 2; } paint(); };
  $("#handHold").oninput = (e) => { if (!X.hand) return; X.hand.hold = +e.target.value; uiFaces(); paint(); };
  $("#resSave").onclick = async () => { const x = X; if (await app.share(done)) x.saved = true; };
  $("#resText").onclick = async () => { const f = done; if (X && !X.saved && !(await app.ask("Passo al testo? Il video senza testo non è ancora salvato: se poi torni indietro si perde.", "Continua", "Prima lo salvo"))) return; $("#lab").close(); app.openVideo(f); };
  $("#resBack").onclick = () => { $("#labRes").hidden = true; $("#labEdit").hidden = $("#labGo").hidden = false; paint(); };
}
