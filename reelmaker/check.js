// REEL MAKER web — CONTROLLO VIDEO: guarda e ascolta il file finito prima di pubblicarlo. Tutto nel telefono.
import { Input, BlobSource, ALL_FORMATS, CanvasSink } from "mediabunny";
import { loadAudio } from "./media.js";

const it = (n, d = 1) => n.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: d });
const at = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Volume come lo misurano le piattaforme (ITU BS.1770: filtro K, blocchi da 400 ms, soglie -70 e -10) e picco vero (4 volte i campioni).
 * A pezzi di 20 secondi, per non riempire la memoria del telefono.
 */
export async function loudness(buf, signal) {
  const SR = 48000, STEP = 20, PAD = 0.5, hop = SR / 10, sums = []; let peak = 0;
  const piece = (a, b, rate) => { const c = new OfflineAudioContext(2, Math.max(1, Math.round((b - a) * rate)), rate), s = c.createBufferSource(); s.buffer = buf; return { c, s, go: () => { s.start(0, a, b - a); return c.startRendering(); } }; };
  for (let a = 0; a < buf.duration; a += STEP) {
    if (signal?.aborted) throw new DOMException("Annullato", "AbortError");
    const b = Math.min(buf.duration, a + STEP), a0 = Math.max(0, a - PAD), k = piece(a0, b, SR);
    const f1 = k.c.createIIRFilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]), f2 = k.c.createIIRFilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
    k.s.connect(f1).connect(f2).connect(k.c.destination);
    const r = await k.go(), L = r.getChannelData(0), R = r.getChannelData(1);
    for (let i = Math.round((a - a0) * SR); i + hop <= r.length; i += hop) { let e = 0; for (let j = i; j < i + hop; j++) e += L[j] * L[j] + R[j] * R[j]; sums.push(e / hop); }
    const p = piece(a, b, 192000); p.s.connect(p.c.destination); const q = await p.go();
    for (let c = 0; c < 2; c++) { const d = q.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; } }
  }
  const blocks = []; for (let i = 0; i + 4 <= sums.length; i++) blocks.push((sums[i] + sums[i + 1] + sums[i + 2] + sums[i + 3]) / 4);
  const L = (e) => -0.691 + 10 * Math.log10(e || 1e-12), mean = (x) => x.reduce((a, b) => a + b, 0) / (x.length || 1);
  const g1 = blocks.filter((e) => L(e) > -70), rel = L(mean(g1)) - 10, g2 = g1.filter((e) => L(e) > rel);
  return { lufs: g2.length ? L(mean(g2)) : -Infinity, peak: 20 * Math.log10(peak || 1e-9) };
}

/** Silenzio alla fine, in secondi. */
function tail(buf) {
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, lim = 0.00316; let i = buf.length - 1;
  while (i >= 0 && Math.abs(L[i]) < lim && Math.abs(R[i]) < lim) i--;
  return (buf.length - 1 - i) / buf.sampleRate;
}

/** L'indice del file (moov) sta all'inizio? Se no, online parte in ritardo. */
async function fastStart(file) {
  let p = 0;
  for (let n = 0; n < 50 && p + 8 <= file.size; n++) {
    const d = new DataView(await file.slice(p, p + 16).arrayBuffer()); let size = d.getUint32(0); const type = String.fromCharCode(d.getUint8(4), d.getUint8(5), d.getUint8(6), d.getUint8(7));
    if (type === "moov") return true; if (type === "mdat") return false;
    if (size === 1 && d.byteLength >= 16) size = Number(d.getBigUint64(8)); if (size < 8) return null; p += size;
  }
  return null;
}

/** Pezzi neri e immagine ferma, guardando 5 fotogrammi al secondo. */
async function look(track, dur, onP, signal) {
  const w = 48, h = 84, sink = new CanvasSink(track, { width: w, height: h, fit: "fill", poolSize: 1 }), RATE = 5, times = [];
  for (let i = 0; i / RATE < dur; i++) times.push(i / RATE);
  const black = [], still = []; let old = null, n = 0, b0 = null, s0 = null;
  const end = (list, from, t, min) => { if (from != null && t - from >= min - 0.001) list.push([from, t]); return null; };
  for await (const c of sink.canvasesAtTimestamps(times)) {
    if (signal?.aborted) throw new DOMException("Annullato", "AbortError");
    const t = times[n++]; if (!c) continue;
    const d = c.canvas.getContext("2d").getImageData(0, 0, w, h).data; let lum = 0, diff = 0; const y = new Uint8Array(w * h);
    for (let i = 0; i < y.length; i++) { y[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; lum += y[i]; if (old) diff += Math.abs(y[i] - old[i]); }
    lum /= y.length; diff /= y.length;
    if (lum < 8) b0 ??= t; else b0 = end(black, b0, t, 0.2);
    if (old && diff < 0.25 && lum >= 8) s0 ??= t - 1 / RATE; else s0 = end(still, s0, t, 3);
    old = y; if (n % 10 === 0) { onP(n / times.length); await new Promise((r) => setTimeout(r)); }
  }
  end(black, b0, dur, 0.2); end(still, s0, dur, 3);
  return { black, still };
}

/** Controlla un file: elenco di { s: "ok" | "warn" | "no", t: titolo, d: spiegazione }. */
export async function check(file, onP = () => {}, signal, heard = null) { // heard: audio già letto, per non tenerlo in memoria due volte
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const [v, a] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]), out = [], add = (s, t, d) => out.push({ s, t, d });
  if (!v) throw new Error("Nel file non c'è video.");
  const W = v.displayWidth, H = v.displayHeight, vd = await v.computeDuration(), r = W / H;
  if (Math.abs(r - 9 / 16) < 0.01) add(W >= 1080 ? "ok" : "warn", "Formato", W >= 1080 ? `Verticale ${W}×${H}` : `Verticale ma piccolo: ${W}×${H}. Meglio 1080×1920.`);
  else add("warn", "Formato", `${W}×${H}: non è 9:16. Su Reel e TikTok viene tagliato o con le bande.`);
  add(vd < 3 ? "warn" : vd > 180 ? "warn" : "ok", "Durata", vd < 3 ? `${it(vd)} s: sotto i 3 secondi molte app non lo accettano come Reel.` : vd > 180 ? `${at(vd)}: oltre i 3 minuti controlla i limiti dell'app dove lo pubblichi.` : at(vd) + ` (${it(vd)} s)`);
  const fps = (await v.computePacketStats()).averagePacketRate; add(fps < 23 ? "warn" : "ok", "Fotogrammi", `${it(fps, 2)} al secondo${fps < 23 ? ": può sembrare a scatti" : ""}`);
  add(v.codec === "avc" ? "ok" : "warn", "Compatibilità", v.codec === "avc" ? "H.264: si vede ovunque" : `${v.codec === "hevc" ? "HEVC" : v.codec || "Formato sconosciuto"}: su qualche telefono o browser può non partire`);
  const mb = file.size / 1e6; add(mb > 1000 ? "warn" : "ok", "Peso", `${it(mb, mb < 10 ? 1 : 0)} MB${mb > 1000 ? ": caricarlo sarà lento" : ""}`);
  const fast = /\.(mp4|m4v|mov)$/i.test(file.name || "") || /mp4|quicktime/.test(file.type) ? await fastStart(file) : null; if (fast != null) add(fast ? "ok" : "warn", "Partenza online", fast ? "Parte subito" : "Da un sito parte in ritardo (sui social non cambia niente)");
  onP(0.05);

  if (!a) add("no", "Audio", "Non c'è l'audio.");
  else {
    const ad = await a.computeDuration(); add(vd - ad > 0.25 ? "no" : "ok", "Audio fino alla fine", vd - ad > 0.25 ? `Finisce ${it(vd - ad)} s prima del video` : "Dura quanto il video");
    let L = null, z = 0;
    try { const buf = heard || (await loadAudio(file)); onP(0.2); L = await loudness(buf, signal); z = tail(buf); }
    catch (e) { if (e?.name === "AbortError") throw e; console.warn(e); }
    onP(0.45);
    if (!L) add("warn", "Volume", "Questo browser non riesce a leggere l'audio: volume e picchi non controllati.");
    else if (L.lufs === -Infinity) add("no", "Volume", "L'audio c'è ma è muto.");
    else {
      add(L.lufs < -19 ? "warn" : "ok", "Volume", `${it(L.lufs)} LUFS${L.lufs < -19 ? ": basso, accanto agli altri si sentirà piano" : L.lufs > -13 ? ": forte, le app lo abbassano da sole. Il master va bene così." : ""}`);
      add(L.peak > 0.1 ? "warn" : "ok", "Picchi", `${it(L.peak)} dBTP${L.peak > 0.1 ? ": può distorcere dopo la compressione delle app" : ""}`);
      if (z > 0.6) add("warn", "Silenzio in fondo", `Gli ultimi ${it(z)} s sono muti`);
    }
  }
  if (!(await v.canDecode())) add("warn", "Immagine", "Questo browser non legge il video: nero e fermi non controllati.");
  else {
    const { black, still } = await look(v, vd, (p) => onP(0.45 + p * 0.55), signal), say = (l) => l.slice(0, 4).map(([x, y]) => `${at(x)} (${it(y - x)} s)`).join(", ") + (l.length > 4 ? ` e altri ${l.length - 4}` : "");
    add(black.length ? "warn" : "ok", "Pezzi neri", black.length ? `A ${say(black)}. Se li hai voluti va bene.` : "Nessuno");
    add(still.length ? "warn" : "ok", "Immagine ferma", still.length ? `A ${say(still)}` : "Mai per più di 3 secondi");
  }
  onP(1); return out;
}
