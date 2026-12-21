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

/** Beat, beat forti (inizio battuta), energia (0..1 ogni 0,1 s) e parti con suono. */
export function analyse(buf) {
  const sr = buf.sampleRate, hop = Math.round(sr * 0.01), n = Math.floor(buf.length / hop);
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const rms = new Float32Array(n), hi = new Float32Array(n);
  let prev = 0;
  for (let f = 0; f < n; f++) {
    let e = 0, h = 0;
    for (let i = f * hop, end = i + hop; i < end; i++) { const x = (L[i] + R[i]) * 0.5; e += x * x; const d = x - prev; h += d * d; prev = x; }
    rms[f] = Math.sqrt(e / hop); hi[f] = Math.log1p(1000 * Math.sqrt(h / hop));
  }
  // inizio dei colpi: salita dell'energia alta rispetto ai 50 ms prima
  const onset = new Float32Array(n);
  for (let f = 5; f < n; f++) { let m = 0; for (let k = 1; k <= 5; k++) m += hi[f - k]; onset[f] = Math.max(0, hi[f] - m / 5); }
  // tempo: autocorrelazione tra 70 e 170 BPM, con preferenza intorno a 110
  let best = 50, bestV = -1;
  for (let lag = 35; lag <= 86; lag++) {
    let v = 0; for (let f = lag; f < n; f++) v += onset[f] * onset[f - lag];
    const bpm = 6000 / lag; v *= Math.exp(-0.5 * Math.pow(Math.log2(bpm / 110) / 0.7, 2));
    if (v > bestV) { bestV = v; best = lag; }
  }
  // fase: dove i colpi cadono meglio sulla griglia
  let phase = 0, phaseV = -1;
  for (let p = 0; p < best; p++) { let v = 0; for (let f = p; f < n; f += best) v += onset[f] + 0.5 * (onset[f - 1] || 0) + 0.5 * (onset[f + 1] || 0); if (v > phaseV) { phaseV = v; phase = p; } }
  const beats = [];
  for (let f = phase; f < n; f += best) {
    let k = f; for (let j = Math.max(0, f - 3); j <= Math.min(n - 1, f + 3); j++) if (onset[j] > onset[k]) k = j; // aggancia al colpo vicino
    beats.push(k / 100);
  }
  // battuta: quale dei 4 beat è il più forte
  let bar = 0, barV = -1;
  for (let o = 0; o < 4; o++) { let v = 0; for (let i = o; i < beats.length; i += 4) v += onset[Math.round(beats[i] * 100)] || 0; if (v > barV) { barV = v; bar = o; } }
  const strong = beats.filter((_, i) => i % 4 === bar);
  // energia ogni 0,1 s, lisciata su 1 s, normalizzata
  const E = new Float32Array(Math.ceil(n / 10));
  for (let i = 0; i < E.length; i++) { let s = 0, c = 0; for (let f = i * 10 - 50; f < i * 10 + 50; f++) if (f >= 0 && f < n) { s += rms[f]; c++; } E[i] = c ? s / c : 0; }
  const sorted = Array.from(E).sort((a, b) => a - b), lo = sorted[Math.floor(sorted.length * 0.05)] || 0, top = sorted[Math.floor(sorted.length * 0.97)] || 1;
  for (let i = 0; i < E.length; i++) E[i] = Math.min(1, Math.max(0, (E[i] - lo) / Math.max(1e-6, top - lo)));
  // parti con suono (per distribuire il testo se non si trascrive)
  const sr2 = Array.from(rms).sort((a, b) => a - b), thr = Math.max(0.006, Math.min((sr2[Math.floor(sr2.length * 0.1)] || 0) * 1.5, (sr2[Math.floor(sr2.length * 0.5)] || 0) * 0.7));
  const voiced = new Uint8Array(Math.ceil(n / 5)); for (let i = 0; i < voiced.length; i++) { let s = 0; for (let f = i * 5; f < i * 5 + 5 && f < n; f++) s += rms[f]; voiced[i] = s / 5 > thr ? 1 : 0; }
  return { duration: buf.duration, bpm: Math.round(6000 / best), beats, strong, energy: E, voiced };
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
