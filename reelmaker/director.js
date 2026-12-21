// REEL MAKER web — il "regista": sceglie i pezzi migliori, i tagli sui beat e le parole di ogni Reel.
import { energyAt, markKeys } from "./media.js";
import { STYLES, styleOf } from "./render.js";
import { autoEmoji } from "./textlib.js";

const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s ^ (s << 13)) >>> 0, s = (s ^ (s >>> 17)) >>> 0, s = (s ^ (s << 5)) >>> 0) / 4294967296); };
let uid = 0;

/**
 * m = { mode: "video"|"montaggio", dur, an, words, clips: [{duration}], style }
 * I tempi del Reel partono da 0; `a` è dove inizia nel "master" (pezzo di video scelto o canzone).
 */
export function makeReels(m, count = 6, seed = Date.now() % 100000) {
  const wins = windows(m, count, seed);
  return wins.map((w, i) => plan(m, w.a, w.b, seed + i * 101, i + 1));
}

/** Un Reel nuovo sullo stesso pezzo o su un altro, con altri tagli. */
export function regenerate(m, reel, seed = Date.now() % 100000) {
  const r = rng(seed); let a = reel.a, b = reel.b;
  if (m.dur > (b - a) + 4 && r() < 0.6) { const w = windows(m, 1, seed, [reel])[0]; if (w) ({ a, b } = w); }
  return plan({ ...m, style: reel.style, font: reel.font }, a, b, seed, reel.n);
}

// durata dei Reel dalle Regolazioni: fino a 15 s, 15-30 s, 30-60 s
const span = (m) => { const mx = m.opts?.maxDur || 15; return mx === 15 ? [8, 15] : mx === 30 ? [15, 30] : [30, 60]; };

function windows(m, count, seed, avoid = []) {
  const r = rng(seed), { dur, an } = m, [lo, hi] = span(m);
  if (dur <= hi + 2) return Array.from({ length: count }, () => ({ a: 0, b: dur }));
  const beats = an.beats.length > 8 ? an.beats : Array.from({ length: Math.floor(dur * 2) }, (_, i) => i * 0.5);
  const out = [...avoid.map((x) => ({ a: x.a, b: x.b }))], made = [];
  for (let k = 0; k < count; k++) {
    const L = lo + r() * (hi - lo); let best = null, bestV = -1e9;
    for (let tries = 0; tries < 60; tries++) {
      let a = beats[Math.floor(r() * beats.length)]; if (a + L > dur) a = Math.max(0, dur - L);
      // se c'è testo, parti poco prima di una frase
      if (m.words.length) { const w = m.words.find((x) => x.s >= a - 0.2); if (w && w.s - a < 2.5) a = Math.max(0, w.s - 0.25); }
      const b = snap(beats, a + L) ?? a + L;
      if (b - a < lo * 0.8 || b > dur + 0.01) continue;
      let e = 0; for (let t = a; t < b; t += 0.5) e += energyAt(an, t); e /= (b - a) * 2;
      const wd = m.words.filter((x) => x.s >= a && x.e <= b).length / (b - a);
      const overlap = out.reduce((s, o) => s + Math.max(0, Math.min(b, o.b) - Math.max(a, o.a)), 0) / (b - a);
      const v = e + Math.min(0.6, wd * 0.15) - overlap * 0.9 + r() * 0.05;
      if (v > bestV) { bestV = v; best = { a, b }; }
    }
    if (!best) best = { a: 0, b: Math.min(dur, hi) };
    out.push(best); made.push(best);
  }
  return made;
}
const snap = (beats, t) => { let b = null; for (const x of beats) if (Math.abs(x - t) < 0.6 && (b === null || Math.abs(x - t) < Math.abs(b - t))) b = x; return b; };

export function plan(m, a, b, seed, n) {
  const r = rng(seed), dur = b - a, o = m.opts || {};
  const style = m.style || Object.keys(STYLES)[Math.floor(r() * Object.keys(STYLES).length)], st = styleOf(style); // nessuno stile = Sorprendimi
  if (o.beatSync === false) { m = { ...m, an: { ...m.an, beats: Array.from({ length: Math.ceil(m.dur / 0.6) }, (_, i) => i * 0.6), strong: [] } }; }
  // tagli: sui beat, più fitti quando la musica spinge
  const beats = m.an.beats.filter((t) => t > a + 0.2 && t < b - 0.2).map((t) => t - a);
  const strong = new Set(m.an.strong.filter((t) => t > a && t < b).map((t) => (t - a).toFixed(2)));
  const cuts = [0], dens = [1, 0.5, 2, 1][Math.floor(r() * 4)]; // ogni Reel ha il suo ritmo di tagli
  for (let i = 0; i < beats.length;) {
    const e = energyAt(m.an, beats[i] + a), step = m.mode === "montaggio" ? (e > 0.7 ? 1 : e > 0.35 ? 2 : 4) : (e > 0.6 ? 2 : 4);
    i += Math.max(1, Math.round(step * dens)); if (i < beats.length && beats[i] - cuts[cuts.length - 1] > (m.mode === "montaggio" ? 0.3 : 0.9)) cuts.push(beats[i]);
  }
  cuts.push(dur);
  const used = new Array(m.clips.length).fill(0), segs = [];
  for (let k = 0; k < cuts.length - 1; k++) {
    const t0 = cuts[k], t1 = cuts[k + 1], len = t1 - t0, e = energyAt(m.an, t0 + a);
    const seg = { t0, t1, zoom: 1, dx: 0, dy: 0, fx: k === 0 ? "none" : strong.has(t0.toFixed(2)) && !o.reduceFlashes ? "flash" : "punch" };
    if (m.mode === "montaggio") {
      // prima le clip meno usate
      const min = Math.min(...used), pool = used.map((u, i) => [u, i]).filter(([u]) => u === min).map(([, i]) => i);
      const c = pool[Math.floor(r() * pool.length)]; used[c]++;
      const cd = m.clips[c].duration, speed = len > 1.6 && e > 0.5 && r() < 0.5 ? 0.5 : 1, need = len * speed;
      seg.clip = c; seg.speed = speed; seg.src = cd > need + 0.2 ? 0.1 + r() * (cd - need - 0.2) : 0;
      seg.zoom = 1 + r() * 0.08; seg.fx = k === 0 ? "none" : r() < 0.35 ? "whip" : seg.fx;
    } else {
      seg.clip = 0; seg.speed = 1; seg.src = m.partStart + a + t0;
      const Z = [1, 1.14, 1.06, 1.22]; seg.zoom = Z[k % Z.length] + r() * 0.03; seg.dx = (r() - 0.5) * 0.06; seg.dy = (r() - 0.5) * 0.04;
    }
    segs.push(seg);
  }
  const words = markKeys(m.words.map((x, gi) => ({ ...x, gi })).filter((x) => x.e > a && x.s < b).map((x) => ({ ...x, s: Math.max(0, x.s - a), e: Math.min(dur, x.e - a) })), st.keyRate, seed);
  const title = words.slice(0, 6).map((w) => w.w).join(" ");
  const shown = o.emoji ? autoEmoji(words, seed) : words;
  return { font: m.font || null, id: `r${Date.now().toString(36)}${(uid++).toString(36)}`, n, a, b, dur, style, seed, segs, words: shown, title, intensity: o.intensity ?? 0.7, calm: !!o.reduceFlashes };
}

/** Che pezzo di sorgente serve al tempo t del Reel. */
export function at(reel, t) {
  let seg = reel.segs[reel.segs.length - 1];
  for (const s of reel.segs) if (t < s.t1) { seg = s; break; }
  return { seg, clip: seg.clip, src: seg.src + (t - seg.t0) * seg.speed };
}
