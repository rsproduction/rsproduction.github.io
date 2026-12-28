// REEL MAKER web — lettura dei file (video, clip, canzone), audio, analisi (beat, energia) e testo sincronizzato.
import { Input, BlobSource, ALL_FORMATS, AudioBufferSink } from "mediabunny";

/** Durata e dimensioni di un video/audio, senza caricarlo tutto in memoria. */
export async function probe(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const [v, a] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
  const duration = await input.computeDuration();
  const out = { duration, hasVideo: !!v, hasAudio: !!a, width: 0, height: 0 };
  if (v) { out.width = v.displayWidth; out.height = v.displayHeight; out.canDecodeVideo = await v.canDecode(); }
  if (a) out.canDecodeAudio = await a.canDecode();
  return out;
}

/** Fotogrammi al secondo del video, per esportarlo com'è (sopra i 31 li dimezzo). */
export async function fpsOf(file) {
  try {
    const v = await new Input({ source: new BlobSource(file), formats: ALL_FORMATS }).getPrimaryVideoTrack();
    let f = (await v.computePacketStats(120)).averagePacketRate; while (f > 31) f /= 2;
    return f >= 12 ? f : 30;
  } catch { return 30; }
}

/** Audio del file tra start ed end (secondi), come AudioBuffer stereo. Prima Mediabunny (legge solo il pezzo), poi il decoder del browser. */
export async function loadAudio(file, start = 0, end = Infinity) {
  try {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    if (!track) return silence(Math.max(0.1, (Number.isFinite(end) ? end : await input.computeDuration()) - start));
    if (await track.canDecode()) {
      if (!Number.isFinite(end)) end = await input.computeDuration();
      const sr = track.sampleRate, ch = Math.min(2, track.numberOfChannels), len = Math.max(1, Math.round((end - start) * sr));
      const out = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: sr });
      const L = out.getChannelData(0), R = out.getChannelData(1);
      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, end)) {
        const off = Math.round((timestamp - start) * sr), a = buffer.getChannelData(0), b = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels) - 1);
        for (let i = Math.max(0, -off); i < buffer.length && off + i < len; i++) { L[off + i] = a[i]; R[off + i] = b[i]; }
      }
      return out;
    }
  } catch (e) { console.warn("audio via Mediabunny non riuscito", e); }
  // ripiego (iPhone senza decoder audio WebCodecs): copio SOLO la traccia audio del pezzo in un piccolo file,
  // senza ricodificare e senza caricare il video in memoria, poi la decodifica il browser.
  const ctx = new OfflineAudioContext(2, 1, 44100);
  try {
    const small = await audioOnly(file, start, end);
    const buf = await ctx.decodeAudioData(small.buffer);
    return small.trimmed ? buf : slice(buf, start, Number.isFinite(end) ? end : buf.duration);
  } catch (e) { console.warn("estrazione audio non riuscita", e); }
  // ultimo ripiego: tutto il file in memoria, solo se è leggero (su iPhone un file grande chiude Safari)
  if (file.size > 120e6) throw new Error("Questo telefono non riesce a leggere l'audio di un video così pesante. Aggiorna iOS, oppure scegli un video più leggero (es. registrato in 1080p).");
  const all = await ctx.decodeAudioData(await file.arrayBuffer());
  return slice(all, start, Number.isFinite(end) ? end : all.duration);
}

async function audioOnly(file, start, end) {
  const { Output, Mp4OutputFormat, BufferTarget, Conversion } = await import("mediabunny");
  const run = async (trim) => {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const conv = await Conversion.init({ input, output, tracks: "primary", video: { discard: true }, ...(trim ? { trim: { start, ...(Number.isFinite(end) ? { end } : {}) } } : {}) });
    if (!conv.isValid) throw new Error("conversione non valida");
    await conv.execute();
    return { buffer: output.target.buffer, trimmed: trim };
  };
  try { return await run(true); } catch { return await run(false); }
}

export function silence(sec, sr = 44100) { return new AudioBuffer({ length: Math.max(1, Math.round(sec * sr)), numberOfChannels: 2, sampleRate: sr }); }

/** Pezzo di un AudioBuffer, con dissolvenza di 15 ms ai bordi per evitare i click. */
export function slice(buf, a, b, fade = 0.015) {
  const sr = buf.sampleRate, s = Math.max(0, Math.round(a * sr)), e = Math.min(buf.length, Math.round(b * sr)), len = Math.max(1, e - s);
  const out = new AudioBuffer({ length: len, numberOfChannels: buf.numberOfChannels, sampleRate: sr }), f = Math.round(fade * sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = out.getChannelData(c); d.set(buf.getChannelData(c).subarray(s, s + len));
    for (let i = 0; i < f && i < len; i++) { const g = i / f; d[i] *= g; d[len - 1 - i] *= g; }
  }
  return out;
}

/** Mono 16 kHz per Whisper. */
export async function to16k(buf) {
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * 16000)), 16000);
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
  return (await ctx.startRendering()).getChannelData(0);
}

/** Spostamento fisso dei beat trovati rispetto al colpo vero, misurato con click di prova. */
const BEAT_LAG = 0.063; // dal frame della FFT all'attacco del colpo, come nell'app
/** Beat, beat forti (inizio battuta), energia (0..1 ogni 0,1 s) e parti con suono. */
export function analyse(buf) {
  const sr0 = buf.sampleRate, L0 = buf.getChannelData(0), R0 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L0;
  // energia ogni 10 ms (per energia e parti con suono)
  const hop0 = Math.round(sr0 * 0.01), n0 = Math.floor(buf.length / hop0), rms = new Float32Array(n0);
  for (let f = 0; f < n0; f++) { let e = 0; for (let i = f * hop0, end = i + hop0; i < end; i++) { const x = (L0[i] + R0[i]) * 0.5; e += x * x; } rms[f] = Math.sqrt(e / hop0); }
  // beat: stesso metodo dell'app iPhone (FFT 2048 a 22050 Hz, flusso spettrale su 32 bande, programmazione dinamica)
  const rate = 22050, ratio = sr0 / rate, m = Math.floor(buf.length / ratio), x = new Float32Array(m);
  for (let i = 0; i < m; i++) { const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio)); let s = 0; for (let j = a; j < b; j++) s += (L0[j] + R0[j]) * 0.5; x[i] = s / (b - a); }
  const N = 2048, hop = 512, half = N / 2, n = Math.floor((m - N) / hop), fps = rate / hop;
  if (n < 100) return { duration: buf.duration, bpm: 0, beats: [], strong: [], energy: energyOf(rms), voiced: voicedOf(rms) };
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const bin = (f) => Math.floor(f * N / rate), edges = [];
  for (let i = 0; i <= 32; i++) edges.push(Math.min(half - 1, Math.max((edges[edges.length - 1] ?? 0) + 1, bin(30 * Math.pow(9500 / 30, i / 32)))));
  const re = new Float32Array(N), im = new Float32Array(N), mag = new Float32Array(half), pb = new Float32Array(32);
  const flux = new Float32Array(n), low = new Float32Array(n); let pl = 0;
  const rev = new Uint16Array(N); for (let i = 0, j = 0; i < N; i++) { rev[i] = j; let bit = N >> 1; while (j & bit) { j ^= bit; bit >>= 1; } j |= bit; }
  const cs = new Float32Array(half), sn = new Float32Array(half); for (let i = 0; i < half; i++) { cs[i] = Math.cos(-2 * Math.PI * i / N); sn[i] = Math.sin(-2 * Math.PI * i / N); }
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < N; i++) { re[rev[i]] = x[f * hop + i] * win[i]; im[rev[i]] = 0; }
    for (let size = 2; size <= N; size <<= 1) { const h = size >> 1, st = N / size;
      for (let s = 0; s < N; s += size) for (let k = 0; k < h; k++) { const c = cs[k * st], d = sn[k * st], a = s + k, b = a + h, tr = re[b] * c - im[b] * d, ti = re[b] * d + im[b] * c; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
    for (let i = 0; i < half; i++) mag[i] = Math.hypot(re[i], im[i]);
    let fl = 0; for (let b = 0; b < 32; b++) { const a = edges[b], e = Math.max(a + 1, edges[b + 1]); let s = 0; for (let i = a; i < e; i++) s += mag[i]; const v = Math.log1p(s / (e - a) * 4); fl += Math.max(0, v - pb[b]); pb[b] = v; }
    flux[f] = fl; let l = 0; for (let i = 1; i < bin(130); i++) l += mag[i]; low[f] = Math.max(0, l - pl); pl = l;
  }
  let mean = 0, sq = 0; for (let f = 0; f < n; f++) { mean += flux[f]; sq += flux[f] * flux[f]; } mean /= n;
  const sd = Math.max(1e-6, Math.sqrt(Math.max(0, sq / n - mean * mean))), on = Float32Array.from(flux, (v) => (v - mean) / sd);
  let P = 0, bestV = -Infinity;
  for (let lag = Math.floor(fps * 60 / 200); lag <= Math.floor(fps * 60 / 55); lag++) { let s = 0; for (let f = lag; f < n; f++) s += on[f] * on[f - lag]; s /= n - lag; const b = 60 * fps / lag, w = Math.exp(-0.5 * Math.pow(Math.log2(b / 118) / 0.8, 2)); if (s * w > bestV) { bestV = s * w; P = lag; } }
  const D = new Float32Array(n), B = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { D[i] = on[i]; let mx = 0, q = -1; const a = Math.max(0, i - 2 * P), b = i - Math.floor(P / 2);
    for (let j = a; j < b; j++) { const l = Math.log((i - j) / P), v = D[j] - 100 * l * l; if (q < 0 || v > mx) { mx = v; q = j; } }
    if (q >= 0 && mx > 0) { D[i] += mx; B[i] = q; } }
  let i = n - 1, hiD = -Infinity; for (let j = Math.max(0, n - P); j < n; j++) if (D[j] > hiD) { hiD = D[j]; i = j; }
  const frames = []; while (i >= 0) { frames.push(i); i = B[i]; } frames.reverse();
  const beats = frames.map((f) => f / fps + BEAT_LAG);
  let bar = 0, barV = -1; for (let o = 0; o < 4; o++) { let v = 0, c = 0; for (let k = o; k < frames.length; k += 4) { v += low[frames[k]] + (low[frames[k] + 1] || 0); c++; } v /= Math.max(1, c); if (v > barV) { barV = v; bar = o; } }
  const strong = beats.filter((_, k) => k % 4 === bar);
  return { duration: buf.duration, bpm: Math.round(600 * fps / P) / 10, beats, strong, energy: energyOf(rms), voiced: voicedOf(rms) };
}
function energyOf(rms) {
  const n = rms.length, E = new Float32Array(Math.ceil(n / 10));
  for (let i = 0; i < E.length; i++) { let s = 0, c = 0; for (let f = i * 10 - 50; f < i * 10 + 50; f++) if (f >= 0 && f < n) { s += rms[f]; c++; } E[i] = c ? s / c : 0; }
  const sorted = Array.from(E).sort((a, b) => a - b), lo = sorted[Math.floor(sorted.length * 0.05)] || 0, top = sorted[Math.floor(sorted.length * 0.97)] || 1;
  for (let i = 0; i < E.length; i++) E[i] = Math.min(1, Math.max(0, (E[i] - lo) / Math.max(1e-6, top - lo)));
  return E;
}
function voicedOf(rms) {
  const n = rms.length;
  // parti con suono (per distribuire il testo se non si trascrive)
  const sr2 = Array.from(rms).sort((a, b) => a - b), thr = Math.max(0.006, Math.min((sr2[Math.floor(sr2.length * 0.1)] || 0) * 1.5, (sr2[Math.floor(sr2.length * 0.5)] || 0) * 0.7));
  const voiced = new Uint8Array(Math.ceil(n / 5)); for (let i = 0; i < voiced.length; i++) { let s = 0; for (let f = i * 5; f < i * 5 + 5 && f < n; f++) s += rms[f]; voiced[i] = s / 5 > thr ? 1 : 0; }
  return voiced;
}
export const energyAt = (an, t) => an.energy[Math.max(0, Math.min(an.energy.length - 1, Math.round(t * 10)))] || 0;

// ── Testo
const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const EMO = "\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\uFE0F\\u200D", GLUE = new RegExp(`\\s+(?=[${EMO}]+(?:\\s|$))`, "gu"); // un'emoji da sola resta attaccata alla parola prima
export const tokens = (text) => text.replace(/\[[^\]]*\]/g, " ").replace(GLUE, (s) => (s.includes("\n") ? s : "")).split(/\s+/).map((w) => w.trim()).filter((w) => norm(w));
const EDGE = new RegExp(`^[^\\p{L}\\p{N}'’${EMO}]+|[^\\p{L}\\p{N}'’!?${EMO}]+$`, "gu");
export const clean = (w) => w.replace(EDGE, "");
/** Due parole che si somigliano (una correzione, non un testo nuovo). */
export const alike = (a, b) => norm(a) === norm(b) || (!!norm(a) && !!norm(b) && similarity(norm(a), norm(b)) > 0.5);
/** Testo scritto a mano al posto di queste parole: resta esattamente quello scritto, anche se è tutto diverso. I tempi sono quelli delle parole di prima. */
export function retime(old, text) {
  const P = [], LS = new Set(), ok = new RegExp(`[\\p{L}\\p{N}&+€$%#@${EMO}]`, "u");
  for (const line of text.split(/\n/)) { const T = line.split(/\s+/).filter((w) => ok.test(w)); if (T.length) LS.add(P.length); P.push(...T); }
  const n = P.length, m = old.length; if (!n || !m) return null;
  const sim = (i, j) => { const a = norm(P[i]), b = norm(old[j].w); return a === b ? 1 : a && b ? similarity(a, b) : 0; };
  const W = m + 1, D = new Float32Array((n + 1) * W), T = new Uint8Array((n + 1) * W), gap = 0.6;
  for (let i = 1; i <= n; i++) { D[i * W] = i * gap; T[i * W] = 1; } for (let j = 1; j <= m; j++) { D[j] = j * gap; T[j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const d = D[(i - 1) * W + j - 1] + 1 - sim(i - 1, j - 1), u = D[(i - 1) * W + j] + gap, l = D[i * W + j - 1] + gap, b = Math.min(d, u, l); D[i * W + j] = b; T[i * W + j] = b === d ? 0 : b === u ? 1 : 2;
  }
  const at = new Array(n).fill(-1); let hits = 0;
  for (let i = n, j = m; i > 0 || j > 0;) { const t = i && j ? T[i * W + j] : i ? 1 : 2; if (!t) { at[--i] = --j; if (sim(i, j) > 0.5) hits++; } else if (t === 1) i--; else j--; }
  const mk = (i, s, e, o) => ({ w: P[i], s, e, ...(o?.key ? { key: true } : {}), ...(LS.has(i) ? { ls: true } : {}) });
  const share = (from, to, s, e) => { const L = []; let tot = 0; for (let i = from; i < to; i++) tot += (L[i] = P[i].length + 2); let x = s; const out = []; for (let i = from; i < to; i++) { const d = ((e - s) * L[i]) / tot; out.push(mk(i, x, x + d * 0.95, old[at[i]])); x += d; } return out; };
  if (!hits && n !== m) return share(0, n, old[0].s, Math.max(old[m - 1].e, old[0].s + n * 0.06)); // tutto diverso: si divide lo stesso tempo
  const out = []; let i = 0;
  while (i < n) { // ogni parola agganciata, con quelle aggiunte subito dopo (o prima della prima)
    let k = i + 1; if (at[i] < 0) while (at[k] < 0) k++; const a = at[i] < 0 ? at[k++] : at[i]; while (k < n && at[k] < 0) k++;
    const o = old[a], nx = old[a + 1]; out.push(...(k - i === 1 ? [mk(i, o.s, o.e, o)] : share(i, k, o.s, Math.max(o.e, Math.min(nx ? nx.s : Infinity, o.s + 0.35 * (k - i)))))); i = k;
  }
  return out;
}

// napoletano scritto da te ↔ italiano sentito dal modello voce: così le parole in dialetto si agganciano lo stesso
const NAP = { nun: "non", o: "lo", a: "la", chesto: "questo", chesta: "questa", chisto: "questo", chista: "questa", chello: "quello", chella: "quella", chillo: "quello", chilli: "quelli",
  comme: "come", pecche: "perche", je: "io", ije: "io", nuje: "noi", vuje: "voi", isso: "lui", essa: "lei", lloro: "loro", core: "cuore", sorde: "soldi", sord: "soldi", frate: "fratello", fratm: "fratello",
  guaglione: "ragazzo", guagliona: "ragazza", guagliu: "ragazzi", cca: "qua", lla: "la", mo: "ora", sempe: "sempre", nient: "niente", cu: "con", pe: "per", nce: "ci", stu: "questo", sta: "questa",
  ammore: "amore", cchiu: "piu", nisciuno: "nessuno", tutt: "tutto", tutte: "tutti", dint: "dentro", dinto: "dentro", fore: "fuori", ncoppa: "sopra", sotto: "sotto", aret: "dietro", nnanz: "davanti",
  sta: "sta", tengo: "ho", tiene: "hai", tene: "ha", tenimmo: "abbiamo", aggio: "ho", agg: "ho", haje: "hai", simmo: "siamo", site: "siete", so: "sono", si: "sei", e: "e", fa: "fa", fatto: "fatto",
  saccio: "so", vulesse: "vorrei", voglio: "voglio", vaco: "vado", vaje: "vai", jamme: "andiamo", jammo: "andiamo", veco: "vedo", vide: "vedi", dico: "dico", dice: "dice", parla: "parla",
  mamma: "mamma", pate: "padre", figlio: "figlio", notte: "notte", juorno: "giorno", ajere: "ieri", dimane: "domani", vita: "vita", munno: "mondo", strada: "strada", via: "via", casa: "casa",
  napule: "napoli", buono: "buono", bbuono: "buono", malamente: "male", tropp: "troppo", poco: "poco", niente: "niente", ancora: "ancora", ogne: "ogni", quann: "quando", quanno: "quando", addo: "dove", add: "dove" };
const napIt = (w) => NAP[w] || (w.endsWith("e") && NAP[w.slice(0, -1)]) || null;

function similarity(a, b) {
  const it = napIt(a); if (it && it !== a) return Math.max(similarity0(a, b), similarity0(it, b));
  return similarity0(a, b);
}
function similarity0(a, b) {
  if (!a || !b) return 0; if (a === b) return 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

/** Parole di Whisper → [{w, s, e}] */
export function fromWhisper(chunks) {
  return (chunks || []).map((c) => ({ w: clean(c.text.trim()), s: c.timestamp[0] ?? 0, e: c.timestamp[1] ?? (c.timestamp[0] ?? 0) + 0.3 })).filter((x) => x.w)
    .map((x) => ({ ...x, e: Math.max(x.e, x.s + 0.08) }));
}

/** Buchi dell'ascolto: tratti di almeno `min` secondi dove il suono c'è ma non è uscita quasi nessuna parola. Partono dove comincia la voce (dal silenzio Whisper si blocca). */
export function holes(words, a16, min = 5, sr = 16000) {
  const dur = a16.length / sr, hop = sr / 2, R = [];
  for (let i = 0; i + hop <= a16.length; i += hop) { let e = 0; for (let k = i; k < i + hop; k += 4) e += a16[k] * a16[k]; R.push(Math.sqrt((e * 4) / hop)); }
  const ref = R.slice().sort((a, b) => a - b)[Math.floor(R.length * 0.6)] || 0; let G = [], cur = 0;
  for (const w of [...words].sort((a, b) => a.s - b.s)) { if (w.s - cur >= min / 2) G.push([cur, w.s]); cur = Math.max(cur, Math.min(w.e, w.s + 1.6)); } if (dur - cur >= min / 2) G.push([cur, dur]);
  // poche parole isolate tra due buchi di solito sono inventate: riascolto tutto insieme
  G = G.reduce((o, g) => { const p = o[o.length - 1]; if (p && g[0] - p[1] < 3) p[1] = g[1]; else o.push(g); return o; }, []);
  return G.map(([a, b]) => { let i = Math.floor(a * 2); while (i < b * 2 && !(R[i] > ref * 0.12)) i++; return [Math.max(a, i / 2), b]; }).filter(([a, b]) => b - a >= min);
}

/** Volume livellato: le parti dette piano (intro, voce lontana) diventano forti come il resto, così si capiscono. */
export function level(a16, sr = 16000) {
  const hop = sr / 4, n = Math.ceil(a16.length / hop), g = new Float32Array(n + 1), out = new Float32Array(a16.length);
  for (let i = 0; i < n; i++) { let e = 0, c = 0; for (let k = Math.max(0, (i - 1) * hop); k < Math.min(a16.length, (i + 2) * hop); k += 4) { e += a16[k] * a16[k]; c++; } g[i] = Math.min(5, 0.3 / Math.max(0.02, Math.sqrt(e / c))); }
  g[n] = g[n - 1];
  for (let k = 0; k < a16.length; k++) { const i = Math.floor(k / hop), f = k / hop - i; out[k] = Math.max(-1, Math.min(1, a16[k] * (g[i] * (1 - f) + g[i + 1] * f))); }
  return out;
}

/** Pezzi corti per la voce online: sui pezzi lunghi un'intro parlata le fa inventare le parole e saltare anche mezzo minuto.
 *  Ogni pezzo [da, a] prende anche un po' di audio prima e dopo; taglio dove c'è meno suono. In secondi. */
export function shorts(a16, sr = 16000) {
  const dur = a16.length / sr, max = Math.max(12, Math.min(23, dur / 10)), out = []; let from = 0;
  while (dur - from > max + 3) {
    let cut = from + max, low = Infinity;
    for (let t = from + max - 4; t < from + max; t += 0.1) { let e = 0; for (let i = Math.round((t - 0.15) * sr), z = i + 0.3 * sr; i < z; i += 3) e += a16[i] * a16[i]; if (e < low) { low = e; cut = t; } }
    out.push([from, cut]); from = cut;
  }
  out.push([from, dur]); return out;
}
/** Cuce due ascolti vicini che si sovrappongono: passa dall'uno all'altro su una parola sentita uguale da tutti e due, se no al taglio. */
export function sew(A, B, cut) {
  let best = null;
  A.forEach((a, i) => B.forEach((b, j) => { if (norm(a.w) === norm(b.w) && Math.abs(a.s - b.s) < 0.25 && Math.abs(a.s - cut) < 1.6 && i && j) { const d = Math.abs(a.s - cut); if (!best || d < best[2]) best = [i, j, d]; } }));
  if (best) return [...A.slice(0, best[0]), ...B.slice(best[1])];
  const L = A.filter((w) => (w.s + w.e) / 2 < cut), last = L[L.length - 1];
  return [...L, ...B.filter((w) => (w.s + w.e) / 2 >= cut && !(last && norm(w.w) === norm(last.w) && w.s - last.s < 0.4))];
}
/** Dopo una pausa la voce segna la prima parola troppo presto (ci mette dentro anche il silenzio): la porto dove attacca davvero. */
export function tighten(words, a16, sr = 16000) {
  if (words.length < 6) return words;
  const per = words.map((w) => (w.e - w.s) / (norm(w.w).length + 1)).sort((a, b) => a - b)[words.length >> 1];
  // suono della sola fascia della voce (300-3400 Hz circa), ogni 10 ms
  const hop = sr / 100, n = Math.floor(a16.length / hop), E = new Float32Array(n); let lp = 0, lo = 0;
  for (let f = 0; f < n; f++) { let e = 0; for (let i = f * hop; i < (f + 1) * hop; i++) { lp += 0.7 * (a16[i] - lp); lo += 0.11 * (lp - lo); const x = lp - lo; e += x * x; } E[f] = Math.log(1e-7 + e / hop); }
  const mean = (a, b) => { a = Math.max(0, a); b = Math.min(n, b); let s = 0; for (let i = a; i < b; i++) s += E[i]; return b > a ? s / (b - a) : -16; };
  return words.map((w) => {
    const len = (norm(w.w).length + 1) * per; if (!w.b || w.e - w.s < len * 1.5 + 0.08) return w; // b = comincia una frase
    // l'attacco: il salto di suono più forte, non più vicino alla fine di quanto dura la parola
    const a = Math.round(w.s * 100), b = Math.round((w.e - len * 0.6) * 100); let at = -1, top = 0;
    for (let f = a + 4; f <= b; f++) { const up = mean(f, f + 8) - mean(f - 12, f), v = up - 0.6 * Math.abs(f / 100 - (w.e - len)); if (v > top) { top = v; at = f; } }
    const s = top > 0.7 ? at / 100 : w.e - len * 1.25; return s > w.s + 0.05 ? { ...w, s } : w;
  });
}

/** Testo incollato agganciato alle parole sentite: il testo resta quello dell'utente, i tempi arrivano dall'audio. */
export function align(text, heard, duration) {
  const P = tokens(text); if (!P.length) return heard;
  const LS = new Set(); { let k = 0; for (const line of text.replace(/\[[^\]]*\]/g, " ").split(/\n/)) { const n = tokens(line).length; if (n) LS.add(k); k += n; } }
  if (!heard.length) return null;
  const A = P.map(norm), B = heard.map((h) => norm(h.w)), n = A.length, m = B.length, gap = -0.45, W = m + 1;
  const D = new Float32Array((n + 1) * W), T = new Uint8Array((n + 1) * W);
  const free = -0.02; // righe incollate prima o dopo il pezzo sentito (canzone intera, video corto): saltarle non costa quasi niente
  for (let i = 1; i <= n; i++) { D[i * W] = i * free; T[i * W] = 1; }
  for (let j = 1; j <= m; j++) { D[j] = j * gap; T[j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = similarity(A[i - 1], B[j - 1]), d = D[(i - 1) * W + j - 1] + (s > 0.5 ? s : s - 0.6), u = D[(i - 1) * W + j] + (j === m ? free : gap), l = D[i * W + j - 1] + gap;
    if (d >= u && d >= l) { D[i * W + j] = d; T[i * W + j] = 0; } else if (u >= l) { D[i * W + j] = u; T[i * W + j] = 1; } else { D[i * W + j] = l; T[i * W + j] = 2; }
  }
  const time = new Array(n).fill(null), from = new Array(n).fill(-1), used = new Set(); let hits = 0;
  for (let i = n, j = m; i > 0 || j > 0;) {
    const t = i > 0 && j > 0 ? T[i * W + j] : i > 0 ? 1 : 2;
    if (t === 0) { if (similarity(A[i - 1], B[j - 1]) > 0.34) hits++; time[i - 1] = [heard[j - 1].s, heard[j - 1].e]; from[i - 1] = j - 1; used.add(j - 1); i--; j--; } else if (t === 1) i--; else j--;
  }
  if (!hits) return null;
  // una riga comincia dove attacca la voce, anche se le sue prime parole sono state capite diverse
  for (const i of LS) if (time[i]) for (let j = from[i] - 1, k = 0; j >= 0 && k < 3 && !used.has(j) && heard[j + 1].s - heard[j].s < 0.8; j--, k++) if (heard[j].b) { time[i] = [heard[j].s, time[i][1]]; break; }
  // le parole non agganciate si dividono lo spazio tra le vicine
  const out = [];
  for (let i = 0; i < n;) {
    if (time[i]) { out.push({ w: clean(P[i]) || P[i], s: time[i][0], e: time[i][1], ...(LS.has(i) ? { ls: true } : {}) }); i++; continue; }
    let k = i; while (k < n && !time[k]) k++;
    const from = i ? time[i - 1][1] : Math.max(0, (time[k]?.[0] ?? duration) - (k - i) * 0.35), to = k < n ? time[k][0] : Math.min(duration, from + (k - i) * 0.35), step = Math.max(0.05, (to - from) / (k - i));
    if ((!i || k === n) && k - i > 3 && (to - from) / (k - i) < 0.12) { i = k; continue; } // non c'è posto: queste righe non sono in questo pezzo
    for (let q = i; q < k; q++) out.push({ w: clean(P[q]) || P[q], s: from + (q - i) * step, e: from + (q - i + 0.9) * step, ...(LS.has(q) ? { ls: true } : {}) });
    i = k;
  }
  return out;
}

/** Stima veloce senza trascrivere: le parole si spargono dove c'è suono, in proporzione alla lunghezza. */
export function estimate(text, an) {
  const P = tokens(text); if (!P.length) return [];
  const LS = new Set(); let li = 0; for (const l of text.split(/\n+/)) { LS.add(li); li += tokens(l).length; } // inizio di ogni riga incollata
  let slots = []; an.voiced.forEach((v, i) => v && slots.push(i * 0.05));
  // poche parti cantate per tante parole: uso tutta la durata, sempre in ordine di tempo
  if (slots.length < P.length) { const n = Math.max(P.length, Math.ceil(an.duration / 0.05)); slots = Array.from({ length: n }, (_, i) => (i * an.duration) / n); }
  const weights = P.map((w) => norm(w).length + 2), tot = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  return P.map((w, i) => {
    const a = slots[Math.floor((acc / tot) * (slots.length - 1))]; acc += weights[i];
    const b = slots[Math.min(slots.length - 1, Math.floor((acc / tot) * (slots.length - 1)))];
    return { w: clean(w) || w, s: a, e: Math.max(a + 0.12, b), ...(LS.has(i) ? { ls: true } : {}) };
  });
}

// parole che non diventano mai "chiave"
const STOP = new Set("il lo la i gli le un uno una di a da in con su per tra fra e o ma se che chi non mi ti si ci vi ne è e' sono sei ho hai ha io tu lui lei noi voi loro del della dei delle al alla ai alle nel nella sul sulla come quando anche più già poi qui là the a an and or of to in on is are i you it my me we be do so".split(" "));
/** Segna le parole chiave (lunghe, non comuni, ben distribuite). */
export function markKeys(words, rate = 0.25, seed = 1) {
  let r = seed * 9301 + 49297; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  let since = 0;
  return words.map((x) => {
    const k = norm(x.w), cand = k.length >= 5 && !STOP.has(k);
    const key = cand && since >= 2 && rnd() < rate * 2.2;
    since = key ? 0 : since + 1;
    return { ...x, key };
  });
}

// ── Dizionario che impara: ogni parola o frase che correggi la ricorda, e la volta dopo la scrive giusta da solo.
const SEED = [[["chiano", "e", "macchiavelli"], "Kiane Machiavelli"], [["kiane", "e", "machiavelli"], "Kiane Machiavelli"], [["macchiavelli"], "Machiavelli"], [["chiane"], "Kiane"], [["kiane"], "Kiane"]];
/** Si impara solo da parole vere: «la» corretto in «una» vale per quel punto, non per tutti i «la» del testo. */
const worth = (from) => from.some((w) => w.length >= 4 && !STOP.has(w));
export function dict() { try { return [...JSON.parse(localStorage.getItem("rm_dict") || "[]").filter(([f]) => worth(f)), ...SEED]; } catch { return SEED; } }
/** Impara: le parole sentite (prima) diventano quelle che hai scritto (dopo). */
export function learn(before, after) {
  const from = before.map(norm).filter(Boolean), to = after.trim(); if (!from.length || !to || from.length > 6 || !worth(from)) return;
  if (from.join(" ") === tokens(to).map(norm).join(" ")) return; // cambiato solo maiuscole o punteggiatura: niente da imparare
  let L = []; try { L = JSON.parse(localStorage.getItem("rm_dict") || "[]"); } catch {}
  L = L.filter(([f]) => f.join(" ") !== from.join(" ")); L.unshift([from, to]); localStorage.setItem("rm_dict", JSON.stringify(L.slice(0, 500)));
}
/** Applica il dizionario alle parole [{w,s,e}]: sostituisce parole o frasi intere, tenendo i tempi. */
export function applyDict(words) {
  const D = dict().sort((a, b) => b[0].length - a[0].length), N = words.map((w) => norm(w.w)), out = [];
  for (let i = 0; i < words.length;) {
    let hit = null;
    for (const [from, to] of D) { const k = from.length; if (i + k > words.length) continue;
      let ok = true; for (let q = 0; q < k && ok; q++) ok = N[i + q] === from[q] || (from[q].length > 4 && similarity0(N[i + q], from[q]) >= 0.8);
      if (ok) { hit = [k, to]; break; } }
    if (!hit) { out.push(words[i]); i++; continue; }
    const [k, to] = hit, T = tokens(to), a = words[i].s, b = words[i + k - 1].e, step = (b - a) / T.length;
    T.forEach((t, q) => out.push({ ...words[i], ls: q ? undefined : words[i].ls, h: q === T.length - 1 ? words[i + k - 1].h : undefined, d: undefined, alt: undefined, w: clean(t) || t, s: a + q * step, e: a + (q + 1) * step - 0.02 }));
    i += k;
  }
  return out;
}
/** Le parole che sono cambiate tra prima e dopo, a gruppi: per imparare dalle correzioni. */
export function changes(before, after) {
  const A = before.map(norm), B = after.map(norm), n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0, ra = [], rb = [];
  const flush = () => { if (ra.length && rb.length) out.push([ra, rb]); ra = []; rb = []; };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { flush(); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) rb.push(after[j++]);
    else ra.push(before[i++]);
  }
  flush(); return out;
}
