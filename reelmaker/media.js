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
const BEAT_LAG = 0.004;
/** Beat, beat forti (inizio battuta), energia (0..1 ogni 0,1 s) e parti con suono. */
export function analyse(buf) {
  const sr = buf.sampleRate, hop = Math.round(sr * 0.01), n = Math.floor(buf.length / hop);
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  // tre bande (cassa < 150 Hz, medi, alti > 2 kHz) con filtri semplici, energia ogni 10 ms
  const rms = new Float32Array(n), bl = new Float32Array(n), bm = new Float32Array(n), bh = new Float32Array(n);
  const k1 = 1 - Math.exp(-2 * Math.PI * 150 / sr), k2 = 1 - Math.exp(-2 * Math.PI * 2000 / sr);
  let l1 = 0, l2 = 0, m1 = 0;
  for (let f = 0; f < n; f++) {
    let e = 0, el = 0, em = 0, eh = 0;
    for (let i = f * hop, end = i + hop; i < end; i++) {
      const x = (L[i] + R[i]) * 0.5; l1 += k1 * (x - l1); l2 += k1 * (l1 - l2); m1 += k2 * (x - m1);
      const lo = l2, mid = m1 - l2, hi = x - m1; e += x * x; el += lo * lo; em += mid * mid; eh += hi * hi;
    }
    rms[f] = Math.sqrt(e / hop); bl[f] = Math.log1p(2e4 * el / hop); bm[f] = Math.log1p(2e4 * em / hop); bh[f] = Math.log1p(2e4 * eh / hop);
  }
  // inizio dei colpi: quanto sale ogni banda (la cassa pesa di più), meno la media locale
  const raw = new Float32Array(n), lowOn = new Float32Array(n);
  for (let f = 1; f < n; f++) {
    const dl = Math.max(0, bl[f] - bl[f - 1]);
    lowOn[f] = dl; raw[f] = 1.5 * dl + Math.max(0, bm[f] - bm[f - 1]) + Math.max(0, bh[f] - bh[f - 1]);
  }
  const onset = new Float32Array(n); let acc = 0;
  for (let f = 0; f < n; f++) { acc += raw[f] - (f >= 40 ? raw[f - 40] : 0); onset[f] = Math.max(0, raw[f] - acc / Math.min(f + 1, 40)); }
  let mean = 0, sq = 0; for (let f = 0; f < n; f++) { mean += onset[f]; sq += onset[f] * onset[f]; }
  mean /= Math.max(1, n); const sd = Math.sqrt(Math.max(1e-9, sq / Math.max(1, n) - mean * mean));
  const on = Float32Array.from(onset, (v) => v / sd);
  // tempo: autocorrelazione 60-200 BPM, preferenza intorno a 120, poi periodo preciso (frazioni di frame)
  const ac = (lag) => { let v = 0; for (let f = lag; f < n; f++) v += on[f] * on[f - lag]; return v / Math.max(1, n - lag); };
  const A = new Float32Array(206); for (let lag = 14; lag <= 205; lag++) A[lag] = ac(lag);
  let best = 50, bestV = -Infinity;
  for (let lag = 30; lag <= 100; lag++) {
    const bpm = 6000 / lag, v = (A[lag] + 0.5 * A[2 * lag] + 0.25 * A[Math.round(lag / 2)]) * Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    if (v > bestV) { bestV = v; best = lag; }
  }
  const y0 = A[best - 1], y1 = A[best], y2 = A[best + 1], den = y0 - 2 * y1 + y2;
  const P = best + (den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / den)) : 0);
  // beat: programmazione dinamica (Ellis 2007), come nell'app: segue la canzone senza scivolare fuori tempo
  const D = new Float32Array(n), B = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let m = -Infinity, q = -1; const a = Math.max(0, Math.floor(i - 2 * P)), b = Math.ceil(i - P / 2);
    for (let j = a; j < b; j++) { const l = Math.log((i - j) / P), v = D[j] - 100 * l * l; if (v > m) { m = v; q = j; } }
    D[i] = on[i] + (q >= 0 && m > 0 ? m : 0); if (q >= 0 && m > 0) B[i] = q;
  }
  let i = n - 1, hiD = -Infinity; for (let j = Math.max(0, Math.floor(n - P)); j < n; j++) if (D[j] > hiD) { hiD = D[j]; i = j; }
  const frames = []; while (i >= 0) { frames.push(i); i = B[i]; } frames.reverse();
  const beats = frames.map((f) => Math.max(0, f * 0.01 + BEAT_LAG));
  // battuta: il beat con più cassa ogni 4
  let bar = 0, barV = -1;
  for (let o = 0; o < 4; o++) { let v = 0; for (let k = o; k < frames.length; k += 4) v += lowOn[frames[k]] + 0.5 * (lowOn[frames[k] + 1] || 0); if (v > barV) { barV = v; bar = o; } }
  const strong = beats.filter((_, k) => k % 4 === bar);
  // energia ogni 0,1 s, lisciata su 1 s, normalizzata
  const E = new Float32Array(Math.ceil(n / 10));
  for (let i = 0; i < E.length; i++) { let s = 0, c = 0; for (let f = i * 10 - 50; f < i * 10 + 50; f++) if (f >= 0 && f < n) { s += rms[f]; c++; } E[i] = c ? s / c : 0; }
  const sorted = Array.from(E).sort((a, b) => a - b), lo = sorted[Math.floor(sorted.length * 0.05)] || 0, top = sorted[Math.floor(sorted.length * 0.97)] || 1;
  for (let i = 0; i < E.length; i++) E[i] = Math.min(1, Math.max(0, (E[i] - lo) / Math.max(1e-6, top - lo)));
  // parti con suono (per distribuire il testo se non si trascrive)
  const sr2 = Array.from(rms).sort((a, b) => a - b), thr = Math.max(0.006, Math.min((sr2[Math.floor(sr2.length * 0.1)] || 0) * 1.5, (sr2[Math.floor(sr2.length * 0.5)] || 0) * 0.7));
  const voiced = new Uint8Array(Math.ceil(n / 5)); for (let i = 0; i < voiced.length; i++) { let s = 0; for (let f = i * 5; f < i * 5 + 5 && f < n; f++) s += rms[f]; voiced[i] = s / 5 > thr ? 1 : 0; }
  return { duration: buf.duration, bpm: Math.round(6000 / P), beats, strong, energy: E, voiced };
}
export const energyAt = (an, t) => an.energy[Math.max(0, Math.min(an.energy.length - 1, Math.round(t * 10)))] || 0;

// ── Testo
const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const tokens = (text) => text.replace(/\[[^\]]*\]/g, " ").split(/\s+/).map((w) => w.trim()).filter((w) => norm(w));
export const clean = (w) => w.replace(/^[^\p{L}\p{N}'’]+|[^\p{L}\p{N}'’!?]+$/gu, "");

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

/** Testo incollato agganciato alle parole sentite: il testo resta quello dell'utente, i tempi arrivano dall'audio. */
export function align(text, heard, duration) {
  const P = tokens(text); if (!P.length) return heard;
  if (!heard.length) return null;
  const A = P.map(norm), B = heard.map((h) => norm(h.w)), n = A.length, m = B.length, gap = -0.45, W = m + 1;
  const D = new Float32Array((n + 1) * W), T = new Uint8Array((n + 1) * W);
  for (let i = 1; i <= n; i++) { D[i * W] = i * gap; T[i * W] = 1; }
  for (let j = 1; j <= m; j++) { D[j] = j * gap; T[j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = similarity(A[i - 1], B[j - 1]), d = D[(i - 1) * W + j - 1] + (s > 0.5 ? s : s - 0.6), u = D[(i - 1) * W + j] + gap, l = D[i * W + j - 1] + gap;
    if (d >= u && d >= l) { D[i * W + j] = d; T[i * W + j] = 0; } else if (u >= l) { D[i * W + j] = u; T[i * W + j] = 1; } else { D[i * W + j] = l; T[i * W + j] = 2; }
  }
  const time = new Array(n).fill(null);
  for (let i = n, j = m; i > 0 || j > 0;) {
    const t = i > 0 && j > 0 ? T[i * W + j] : i > 0 ? 1 : 2;
    if (t === 0) { if (similarity(A[i - 1], B[j - 1]) > 0.34) time[i - 1] = [heard[j - 1].s, heard[j - 1].e]; i--; j--; } else if (t === 1) i--; else j--;
  }
  if (!time.some(Boolean)) return null;
  // le parole non agganciate si dividono lo spazio tra le vicine
  const out = [];
  for (let i = 0; i < n;) {
    if (time[i]) { out.push({ w: clean(P[i]) || P[i], s: time[i][0], e: time[i][1] }); i++; continue; }
    let k = i; while (k < n && !time[k]) k++;
    const from = i ? time[i - 1][1] : Math.max(0, (time[k]?.[0] ?? duration) - (k - i) * 0.35), to = k < n ? time[k][0] : Math.min(duration, from + (k - i) * 0.35), step = Math.max(0.05, (to - from) / (k - i));
    for (let q = i; q < k; q++) out.push({ w: clean(P[q]) || P[q], s: from + (q - i) * step, e: from + (q - i + 0.9) * step });
    i = k;
  }
  return out;
}

/** Stima veloce senza trascrivere: le parole si spargono dove c'è suono, in proporzione alla lunghezza. */
export function estimate(text, an) {
  const P = tokens(text); if (!P.length) return [];
  const slots = []; an.voiced.forEach((v, i) => v && slots.push(i * 0.05));
  if (slots.length < P.length) for (let t = 0; t < an.duration; t += 0.05) slots.push(t);
  const weights = P.map((w) => norm(w).length + 2), tot = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  return P.map((w, i) => {
    const a = slots[Math.floor((acc / tot) * (slots.length - 1))]; acc += weights[i];
    const b = slots[Math.min(slots.length - 1, Math.floor((acc / tot) * (slots.length - 1)))];
    return { w: clean(w) || w, s: a, e: Math.max(a + 0.12, b) };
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
