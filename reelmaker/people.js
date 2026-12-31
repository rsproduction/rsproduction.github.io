// REEL MAKER web — trova i volti e ritaglia la persona, tutto nel telefono (MediaPipe).
// Dalla rete arrivano solo la libreria e i due modelli (circa 0,5 MB in tutto i modelli): i video non escono mai.
import { Input, BlobSource, ALL_FORMATS, CanvasSink } from "mediabunny";

const LIB = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0";
const MODELS = "https://storage.googleapis.com/mediapipe-models/";
const FACE = MODELS + "face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite";
const BODY = MODELS + "image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";

let lib = null, faceP = null, bodyP = null;
const once = () => (lib ||= (async () => { const m = await import(`${LIB}/vision_bundle.mjs`); return { m, files: await m.FilesetResolver.forVisionTasks(`${LIB}/wasm`) }; })().catch((e) => { lib = null; throw e; }));
/** Prima la scheda grafica, se non va il processore. */
async function make(kind, model, opts) {
  const { m, files } = await once();
  for (const delegate of ["GPU", "CPU"]) {
    try { return await m[kind].createFromOptions(files, { baseOptions: { modelAssetPath: model, delegate }, runningMode: "IMAGE", ...opts }); }
    catch (e) { if (delegate === "CPU") throw e; }
  }
}
const noNet = (e) => { console.warn(e); throw new Error("Non riesco a scaricare il riconoscimento dei volti. Serve internet la prima volta."); };
export const loadFaces = () => (faceP ||= make("FaceDetector", FACE, { minDetectionConfidence: 0.35 }).catch((e) => { faceP = null; noNet(e); }));
export const loadBody = () => (bodyP ||= make("ImageSegmenter", BODY, { outputConfidenceMasks: true, outputCategoryMask: false }).catch((e) => { bodyP = null; noNet(e); }));

const iou = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w <= 0 || h <= 0 ? 0 : (w * h) / (a.w * a.h + b.w * b.h - w * h);
};

/** I riquadri da guardare: tutto il fotogramma e quadrati sovrapposti, così si trovano anche i volti piccoli o lontani. */
function tiles(w, h, deep) {
  const out = [[0, 0, w, h]];
  const add = (s) => {
    const nx = Math.max(1, Math.ceil((w - s) / (s * 0.6)) + 1), ny = Math.max(1, Math.ceil((h - s) / (s * 0.6)) + 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([nx > 1 ? ((w - s) * i) / (nx - 1) : 0, ny > 1 ? ((h - s) * j) / (ny - 1) : 0, s, s]);
  };
  const s = Math.min(w, h); add(s); if (deep) add(s * 0.55);
  return out;
}

const tile = typeof document === "undefined" ? null : document.createElement("canvas");
/** Guarda un riquadro (in pixel) e restituisce i volti che ci trova, in pixel del fotogramma: tutta la testa, non solo la faccia. */
function see(det, img, x, y, tw, th) {
  const k = 256 / Math.max(tw, th), g = tile.getContext("2d"); tile.width = Math.round(tw * k); tile.height = Math.round(th * k); // cambiare misura svuota la tela
  g.drawImage(img, x, y, tw, th, 0, 0, tile.width, tile.height);
  return det.detect(tile).detections.map((d) => {
    const b = d.boundingBox, [e1, e2] = d.keypoints || [], ang = e1 && e2 ? Math.atan2((e2.y - e1.y) * tile.height, (e2.x - e1.x) * tile.width) : 0;
    const fw = b.width / k, fh = b.height / k, cx = x + (b.originX + b.width / 2) / k, cy = y + (b.originY + b.height / 2) / k;
    return { x: cx - fw * 0.62, y: cy - fh * 0.88, w: fw * 1.24, h: fh * 1.52, ang: Math.abs(ang) < 1.2 ? ang : 0, score: d.categories[0]?.score || 0 };
  });
}
/** Quanto del più piccolo sta dentro l'altro: due riquadri uno nell'altro sono lo stesso volto. */
const inside = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w <= 0 || h <= 0 ? 0 : (w * h) / Math.min(a.w * a.h, b.w * b.h); };
/**
 * Volti di un fotogramma, x, y, w, h da 0 a 1. Ogni candidato lo riguardo da vicino: finestre e pieghe lì non reggono.
 * known = dove c'erano volti un attimo prima: lì basta meno sicurezza, così chi si gira non si scopre.
 */
function detect(det, img, w, h, deep, known) {
  const got = []; for (const q of tiles(w, h, deep)) got.push(...see(det, img, ...q));
  got.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const f of got) {
    if (keep.some((o) => inside(o, f) > 0.5)) continue;
    const was = known.some((o) => iou({ x: o.x * w, y: o.y * h, w: o.w * w, h: o.h * h }, f) > 0.2); if (!was && f.score < 0.5) continue;
    const side = Math.max(f.w, f.h) * 1.7, cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    const near = see(det, img, cx - side / 2, cy - side / 2, side, side).filter((o) => Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy) < side * 0.2 && o.w > f.w * 0.5 && o.w < f.w * 1.8).sort((a, b) => b.score - a.score)[0];
    const score = near ? (near.score + f.score) / 2 : 0;
    if (score >= (was ? 0.45 : 0.72)) keep.push({ ...near, score });
  }
  return keep.map((f) => ({ ...f, x: f.x / w, y: f.y / h, w: f.w / w, h: f.h / h }));
}

export const RATE = 12; // volte al secondo in cui cerco i volti
/**
 * Segue i volti in tutto il video. deep = cerca anche quelli piccoli (più lento).
 * Restituisce [{ id, s: [{ t, x, y, w, h, ang }] }]: ogni stacco crea volti nuovi.
 */
export async function track(file, dur, deep, onP = () => {}, signal) {
  const det = await loadFaces();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }), v = await input.getPrimaryVideoTrack();
  if (!v || !(await v.canDecode())) throw new Error("Il browser non riesce a leggere questo video. Prova a esportarlo in H.264.");
  const k = Math.min(1, 960 / Math.max(v.displayWidth, v.displayHeight)), w = Math.round(v.displayWidth * k), h = Math.round(v.displayHeight * k);
  const sink = new CanvasSink(v, { width: w, height: h, fit: "fill", poolSize: 2 });
  const times = []; for (let t = 0; t < dur; t += 1 / RATE) times.push(t);
  const all = [], jumps = [], eye = document.createElement("canvas"); eye.width = eye.height = 24; const eg = eye.getContext("2d", { willReadFrequently: true });
  let n = 0, old = null, oldH = null, cutAt = -1;
  for await (const c of sink.canvasesAtTimestamps(times)) {
    if (signal?.aborted) throw new DOMException("Annullato", "AbortError");
    const t = times[n++]; if (!c) continue;
    // stacco: da qui i volti sono altri. Cambiano insieme immagine e colori; se ci si muove e basta, cambia solo l'immagine.
    eg.drawImage(c.canvas, 0, 0, 24, 24); const px = eg.getImageData(0, 0, 24, 24).data; let diff = 0, hue = 0; const H = new Float32Array(64);
    for (let i = 0; i < px.length; i += 4) { H[(px[i] >> 6) * 16 + (px[i + 1] >> 6) * 4 + (px[i + 2] >> 6)]++; if (old) diff += Math.abs(px[i] - old[i]) + Math.abs(px[i + 1] - old[i + 1]) + Math.abs(px[i + 2] - old[i + 2]); }
    if (oldH) for (let i = 0; i < 64; i++) hue += Math.abs(H[i] - oldH[i]);
    if (diff / 1728 > 38 && hue / 1152 > 0.18) cutAt = t; jumps.push([t, diff / 1728]); old = px; oldH = H;
    const near = all.filter((o) => t - o.s[o.s.length - 1].t < 0.9), free = new Set(near.filter((o) => o.s[o.s.length - 1].t >= cutAt));
    for (const f of detect(det, c.canvas, w, h, deep, near.map((o) => o.s[o.s.length - 1]))) {
      let best = null, bv = 0.12;
      for (const o of free) { const v = iou(o.s[o.s.length - 1], f); if (v > bv) { bv = v; best = o; } }
      const p = { t, x: f.x, y: f.y, w: f.w, h: f.h, ang: f.ang, q: f.score };
      if (best) { best.s.push(p); free.delete(best); } else all.push({ id: all.length, s: [p] });
    }
    if (n % 4 === 0) { onP(n / times.length); await new Promise((r) => setTimeout(r)); }
  }
  // visto una volta sola: lo tengo se è sicuro (inquadrature lampo), se no è quasi sempre un errore
  const good = all.filter((o) => o.s.length > 1 || dur < 0.5 || o.s[0].q >= 0.8), at = softCuts(jumps);
  return good.flatMap((o) => split(o.s, at)).map((s) => ({ s })).map((o, id) => ({ id, q: o.s.reduce((a, p) => a + p.q, 0) / o.s.length, s: smooth(o.s) }));
}

/** Stacchi tra inquadrature simili (stessa stanza, stessi colori): un salto isolato, molto più forte dei fotogrammi intorno. D = [[t, quanto cambia]]. */
export function softCuts(D) {
  return D.filter(([, d], i) => {
    if (d < 9) return false; const by = []; for (let k = -4; k <= 4; k++) if (k && D[i + k]) by.push(D[i + k][1]);
    by.sort((a, b) => a - b); return d > 2.5 * (by[by.length >> 1] || 0) && d >= Math.max(D[i - 1]?.[1] || 0, D[i + 1]?.[1] || 0);
  }).map(([t]) => t);
}
/** Taglia un volto a ogni stacco: un volto diviso resta coperto, due persone unite no. */
function split(s, at) {
  const out = [[]]; for (const p of s) { const c = out[out.length - 1], l = c[c.length - 1]; if (l && at.some((t) => t > l.t && t <= p.t)) out.push([p]); else c.push(p); } return out;
}
function smooth(s) {
  const K = [0.25, 0.5, 0.25];
  return s.map((p, i) => {
    const o = { t: p.t };
    for (const k of ["x", "y", "w", "h", "ang"]) { let v = 0, q = 0; for (let d = -1; d <= 1; d++) { const n = s[i + d]; if (!n || Math.abs(n.t - p.t) > 0.25) continue; v += n[k] * K[d + 1]; q += K[d + 1]; } o[k] = v / q; }
    return o;
  });
}

const EDGE = 0.25; // tengo il volto un po' prima e un po' dopo: chi va coperto non deve scoprirsi per un attimo
/** Dov'è un volto al tempo t, o null se non c'è. */
export function faceAt(o, t) {
  const s = o.s, last = s[s.length - 1];
  if (t < s[0].t - EDGE || t > last.t + (o.hold || EDGE)) return null; // hold: messo a mano, resta finché non lo sposti
  if (t <= s[0].t) return s[0]; if (t >= last.t) return last;
  let a = 0, b = s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (s[m].t <= t) a = m; else b = m; }
  const p = s[a], q = s[b], u = (t - p.t) / (q.t - p.t || 1), r = {};
  for (const k of ["x", "y", "w", "h", "ang"]) r[k] = p[k] + (q[k] - p[k]) * u;
  return r;
}
/** Un volto coperto a mano: ogni tocco è una posizione in quel momento, in mezzo si sposta da solo. */
export function putHand(o, t, x, y, size, ratio) {
  const w = size, h = size * 1.25 * ratio, p = { t, x: x - w / 2, y: y - h / 2, w, h, ang: 0 };
  o.s = [...o.s.filter((q) => Math.abs(q.t - t) > 0.05), p].sort((a, b) => a.t - b.t);
}
/** Tutti i volti presenti al tempo t: [{ id, f }]. */
export const facesAt = (tracks, t) => tracks.map((o) => ({ id: o.id, f: faceAt(o, t) })).filter((x) => x.f);
/** Il volto principale: grande e sicuro. Quelli dubbi (una piega, un ginocchio) non devono comandare la camera. */
export function mainAt(tracks, t) {
  let r = null, best = 0;
  for (const o of tracks) { if (o.q < 0.6) continue; const f = faceAt(o, t), v = f ? f.w * f.h * (o.q - 0.45) ** 2 * Math.min(1, o.s.length / 6) : 0; if (v > best) { best = v; r = f; } }
  return r;
}

/** Ritaglio della persona. Tiene memoria del fotogramma prima, così il bordo non trema. */
export class Cutter {
  constructor(seg) { this.seg = seg; this.last = null; this.t = -1; this.in = document.createElement("canvas"); this.in.width = this.in.height = 256; this.g = this.in.getContext("2d"); this.out = document.createElement("canvas"); }
  /** Una tela piccola: bianca dove c'è la persona, trasparente fuori. */
  mask(img, t) {
    this.g.drawImage(img, 0, 0, 256, 256);
    const r = this.seg.segment(this.in), M = r.confidenceMasks, m = M[M.length - 1], w = m.width, h = m.height, p = m.getAsFloat32Array();
    const near = this.last && this.last.length === p.length && t >= this.t && t - this.t < 0.12, now = new Float32Array(p.length);
    let diff = 0; if (near) { for (let i = 0; i < p.length; i += 7) diff += Math.abs(p[i] - this.last[i]); diff /= p.length / 7; }
    const keep = near && diff < 0.12 ? 0.35 : 0; // con uno stacco la memoria va buttata
    if (this.out.width !== w || this.out.height !== h) { this.out.width = w; this.out.height = h; }
    const o = this.out.getContext("2d"), im = o.createImageData(w, h);
    for (let i = 0; i < p.length; i++) {
      const v = (now[i] = keep ? p[i] * (1 - keep) + this.last[i] * keep : p[i]), a = Math.max(0, Math.min(1, (v - 0.35) / 0.35));
      im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255 * a * a * (3 - 2 * a);
    }
    o.putImageData(im, 0, 0); this.last = now; this.t = t; for (const x of M) x.close(); r.close?.();
    return this.out;
  }
}
