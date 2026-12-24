// REEL MAKER web — il "regista": sceglie i pezzi migliori, i tagli sui beat e le parole di ogni Reel.
import { energyAt, markKeys } from "./media.js";
import { styleOf } from "./render.js";
import { rng, recipes, recipeUnlike } from "./mix.js";
import { autoEmoji } from "./textlib.js";

let uid = 0;

/**
 * m = { mode: "video"|"montaggio", dur, an, words, clips: [{duration}], style }
 * I tempi del Reel partono da 0; `a` è dove inizia nel "master" (pezzo di video scelto o canzone).
 */
export function makeReels(m, count = 6, seed = Date.now() % 100000) {
  const wins = windows(m, count, seed), R = recipes(m, count, seed), share = m.clips.map(() => []); // share: pezzi di clip già usati dagli altri Reel
  return wins.map((w, i) => plan(m, w.a, w.b, seed + i * 101, i + 1, R[i], share));
}

/** Un Reel nuovo: altri tagli, altra composizione, altri colori e (quando si può) altro pezzo. Lo stile cambia solo se non l'hai scelto tu. */
export function regenerate(m, reel, others = [], seed = Date.now() % 100000) {
  const mm = { ...m, style: reel.auto ? null : reel.style, font: reel.font }, rec = recipeUnlike(mm, reel, others.filter((x) => x !== reel), seed);
  const share = m.clips.map((_, c) => reel.segs.filter((s) => s.clip === c).map((s) => s.src)); // non riparte dagli stessi momenti
  // testo incollato a mano in questo Reel: resta sullo stesso pezzo con le sue parole, cambia tutto il resto
  if (reel.own) { const words = reel.words.map((w) => ({ ...w, s: w.s + reel.a, e: w.e + reel.a })); return { ...plan({ ...mm, words }, reel.a, reel.b, seed, reel.n, rec, share), own: true }; }
  const w = windows(m, 1, seed, others.length ? others : [reel])[0] || reel;
  return plan(mm, w.a, w.b, seed, reel.n, rec, share);
}

// durata dei Reel dalle Regolazioni: fino a 15 s, 15-30 s, 30-60 s
const span = (m) => { const mx = m.opts?.maxDur || 15; return mx === 15 ? [8, 15] : mx === 30 ? [15, 30] : [30, 60]; };

// parole di un pezzo a gruppi di tre: due ritornelli in punti diversi hanno gli stessi gruppi, quindi lo stesso testo
const low = (w) => w.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");
function textOf(m, a, b) { const W = m.words.filter((x) => x.s >= a - 0.05 && x.s < b - 0.15).map((x) => low(x.w)).filter(Boolean), g = new Set(); for (let i = 0; i + 2 < W.length; i++) g.add(W.slice(i, i + 3).join(" ")); return { g, head: W.slice(0, 4).join(" ") }; }
/** Quanto due testi si somigliano, da 0 a 1. Stesso inizio = quasi uguali: è la prima cosa che si legge. */
function alike(x, y) { let n = 0; for (const k of x.g) if (y.g.has(k)) n++; const s = n / Math.max(1, Math.min(x.g.size, y.g.size)); return x.head && x.head === y.head ? Math.max(s, 0.9) : s; }

/** I pezzi da montare: energia e voce contano, ma prima di tutto non devono ripetere secondi e parole già presi. */
function windows(m, count, seed, avoid = []) {
  const r = rng(seed), { dur, an } = m; let [lo, hi] = span(m);
  if (hi === 15) lo = Math.min(lo, Math.max(5, dur * 0.6)); // pezzo corto: Reel un po' più brevi, ma diversi
  if (dur - lo < 1.5) return Array.from({ length: count }, () => ({ a: 0, b: dur })); // non c'è spazio per spostarsi
  hi = Math.min(hi, dur);
  const beats = an.beats.length > 8 ? an.beats : Array.from({ length: Math.floor(dur * 2) }, (_, i) => i * 0.5);
  const phr = m.words.filter((w, i) => !i || w.ls || w.s - m.words[i - 1].e > 0.45); // inizi di frase
  const out = avoid.map((x) => ({ a: x.a, b: x.b, ...textOf(m, x.a, x.b) })), made = [];
  if (dur <= hi + 0.01 && !avoid.length) { const w = { a: 0, b: dur }; made.push(w); out.push({ ...w, ...textOf(m, 0, dur) }); } // il primo Reel tiene il pezzo intero
  while (made.length < count) {
    let best = null, bestV = -1e9;
    for (let tries = 0; tries < 160; tries++) {
      const L = lo + r() * (hi - lo); let a = tries % 16 ? beats[Math.floor(r() * beats.length)] : 0; if (a + L > dur) a = Math.max(0, dur - L);
      // se c'è testo, parti poco prima di una frase
      const w = phr.find((x) => x.s >= a - 0.2 && x.s - a < 3) || m.words.find((x) => x.s >= a - 0.2 && x.s - a < 2.5); if (w && w.s + lo < dur) a = Math.max(0, w.s - 0.25);
      const b = Math.min(dur, snap(beats, a + L) ?? a + L), len = b - a;
      if (len < lo * 0.85) continue;
      let e = 0; for (let t = a; t < b; t += 0.5) e += energyAt(an, t); e /= len * 2;
      const wd = m.words.filter((x) => x.s >= a && x.e <= b).length / len, T = textOf(m, a, b);
      let near = 0, all = 0, same = 0, start = 0;
      for (const o of out) { const v = Math.max(0, Math.min(b, o.b) - Math.max(a, o.a)) / Math.min(len, o.b - o.a); near = Math.max(near, v); all += v; same = Math.max(same, alike(T, o)); if (Math.abs(a - o.a) < 1.5) start = 1; }
      const v = e * 0.6 + Math.min(0.5, wd * 0.15) - near * 1.4 - (all / Math.max(1, out.length)) * 0.6 - same * 1.4 - start * 0.8 + r() * 0.12;
      if (v > bestV) { bestV = v; best = { a, b, ...T }; }
    }
    best ||= { a: 0, b: hi, ...textOf(m, 0, hi) };
    out.push(best); made.push({ a: best.a, b: best.b });
  }
  return made;
}
const snap = (beats, t) => { let b = null; for (const x of beats) if (Math.abs(x - t) < 0.6 && (b === null || Math.abs(x - t) < Math.abs(b - t))) b = x; return b; };

// inquadrature del video unico: [zoom dei pezzi in fila, deriva lenta (+ avvicina, - allontana)]
const CAM = { scatti: [[1, 1.14, 1.06, 1.22], 0.02], stretto: [[1.3, 1.08, 1.45, 1.18], 0.03], spinta: [[1, 1.05], 0.1], allarga: [[1.12, 1, 1.24], -0.09] };
/** Lo stacco di un taglio, secondo la famiglia del Reel. */
function fxOf(cut, hard, r) {
  if (cut === "netto") return "none"; if (cut === "whip") return r() < 0.7 ? "whip" : "none"; if (cut === "zoom") return hard || r() < 0.5 ? "zoom" : "none";
  if (cut === "beat") return hard ? "flash" : "punch"; return hard ? cut : cut === "dip" ? "none" : "punch"; // glitch, dip, spin, wash: sui colpi forti
}

export function plan(m, a, b, seed, n, rec, share) {
  const r = rng(seed), dur = b - a, o = m.opts || {};
  rec ||= recipes(m, 1, seed)[0]; const style = m.style || rec.style, st = styleOf(style);
  if (o.beatSync === false) { m = { ...m, an: { ...m.an, beats: Array.from({ length: Math.ceil(m.dur / 0.6) }, (_, i) => i * 0.6), strong: [] } }; }
  // tagli: sui beat, più fitti quando la musica spinge
  const beats = m.an.beats.filter((t) => t > a + 0.2 && t < b - 0.2).map((t) => t - a);
  const strong = new Set(m.an.strong.filter((t) => t > a && t < b).map((t) => (t - a).toFixed(2)));
  const cuts = [0], dens = rec.dens; // ogni Reel ha il suo ritmo di tagli
  for (let i = 0; i < beats.length;) {
    const e = energyAt(m.an, beats[i] + a), step = m.mode === "montaggio" ? (e > 0.7 ? 1 : e > 0.35 ? 2 : 4) : (e > 0.6 ? 2 : 4);
    i += Math.max(1, Math.min(m.mode === "montaggio" ? 4 : 8, Math.round(step * dens))); // nei montaggi almeno un taglio a battuta
    if (i < beats.length && beats[i] - cuts[cuts.length - 1] > (m.mode === "montaggio" ? 0.3 : 0.9)) cuts.push(beats[i]);
  }
  cuts.push(dur);
  share ||= m.clips.map(() => []); const segs = [], [Z, drift] = CAM[rec.cam], z0 = Math.floor(r() * Z.length); let last = -1;
  for (let k = 0; k < cuts.length - 1; k++) {
    const t0 = cuts[k], t1 = cuts[k + 1], len = t1 - t0, e = energyAt(m.an, t0 + a);
    const seg = { t0, t1, zoom: 1, dx: 0, dy: 0, dr: drift, fx: k === 0 ? "none" : fxOf(rec.cut, strong.has(t0.toFixed(2)), r) };
    if (o.reduceFlashes && ["flash", "glitch", "dip", "wash"].includes(seg.fx)) seg.fx = "punch";
    if (m.mode === "montaggio") {
      // prima le clip meno usate, contando anche gli altri Reel, e mai due volte di fila la stessa
      const ok = share.map((u, i) => [u.length, i]).filter(([, i]) => i !== last || share.length === 1), min = Math.min(...ok.map(([u]) => u)), pool = ok.filter(([u]) => u === min).map(([, i]) => i);
      const c = pool[Math.floor(r() * pool.length)]; last = c;
      const cd = m.clips[c].duration, speed = len > 1.6 && e > 0.5 && r() < 0.5 ? 0.5 : 1, need = len * speed;
      // dentro la clip: il momento più lontano da quelli già visti
      let src = 0, far = -1; if (cd > need + 0.2) for (let q = 0; q < 8; q++) { const x = 0.1 + r() * (cd - need - 0.2), d = Math.min(1e6, ...share[c].map((u) => Math.abs(u - x))); if (d > far) { far = d; src = x; } }
      share[c].push(src); seg.clip = c; seg.speed = speed; seg.src = src;
      seg.zoom = (rec.cam === "stretto" ? 1.16 : 1) + r() * 0.08; seg.dr = drift * 0.7;
    } else {
      seg.clip = 0; seg.speed = 1; seg.src = m.partStart + a + t0;
      seg.zoom = Z[(k + z0) % Z.length] + r() * 0.03; const room = Math.min(0.09, (seg.zoom - 1) * 0.45); seg.dx = (r() - 0.5) * 2 * room; seg.dy = (r() - 0.5) * room; // mai oltre il bordo dell'immagine
    }
    segs.push(seg);
  }
  const words = markKeys(m.words.map((x, gi) => ({ ...x, gi })).filter((x) => x.s >= a - 0.05 && x.s < b - 0.15).map((x) => ({ ...x, s: Math.max(0, x.s - a), e: Math.min(dur, x.e - a) })), st.keyRate, seed);
  const title = words.slice(0, 6).map((w) => w.w).join(" ");
  const shown = o.emoji ? autoEmoji(words, seed) : words;
  return { font: m.font || null, id: `r${Date.now().toString(36)}${(uid++).toString(36)}`, n, a, b, dur, style, auto: !m.style, lay: rec.lay, y: rec.y, pal: rec.pal, img: rec.img, cut: rec.cut, frame: rec.frame, dens, seed, segs, words: shown, title, intensity: o.intensity ?? 0.7, calm: !!o.reduceFlashes };
}

/** Che pezzo di sorgente serve al tempo t del Reel. */
export function at(reel, t) {
  let seg = reel.segs[reel.segs.length - 1];
  for (const s of reel.segs) if (t < s.t1) { seg = s; break; }
  return { seg, clip: seg.clip, src: seg.src + (t - seg.t0) * seg.speed };
}
