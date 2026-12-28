// REEL MAKER web — AURA EDITS (come ReelCore/Aura.swift dell'app):
// prima il video "aura" con il suo audio e la scritta aura💫, poi stacco secco sul drop della canzone
// con l'edit tagliato a tempo, bande nere sopra e sotto, colore più contrastato.
import { plan } from "./director.js";
import { slice } from "./media.js";

const L = 12, MAX_INTRO = 20;

/** Dove far partire la canzone: le salite di energia più forti, agganciate al beat. Fino a n punti diversi. */
export function starts(an, D, n = 3) {
  const e = an.energy, cand = [];
  if (e.length > 40) for (let i = 10; i < e.length - 10; i++) {
    const t = i / 10; if (t >= D - L) break;
    let after = 0, before = 0; for (let k = 0; k < 10; k++) { after += e[i + k]; before += e[i - 10 + k]; }
    cand.push([t, (after - before) / 10 + e[i] * 0.3]);
  }
  cand.sort((x, y) => y[1] - x[1]);
  const out = [];
  for (const [t] of cand) { if (out.every((o) => Math.abs(o - t) > L * 0.8)) out.push(t); if (out.length === n) break; }
  if (!out.length) out.push(Math.min(Math.max(0, D * 0.3), Math.max(0, D - L)));
  return out.map((t) => { let b = t, d = 0.4; for (const x of an.beats) if (Math.abs(x - t) < d) { d = Math.abs(x - t); b = x; } return b; });
}

/** Audio dell'edit: intro aura + pezzo della canzone, uno dopo l'altro. */
function join(intro, song) {
  const sr = song.sampleRate, n1 = intro ? Math.round(intro.duration * sr) : 0;
  const out = new AudioBuffer({ length: n1 + song.length, numberOfChannels: 2, sampleRate: sr });
  for (let c = 0; c < 2; c++) {
    const d = out.getChannelData(c);
    if (intro) { // l'audio del video aura può avere un'altra frequenza: lo riporto a quella della canzone
      const src = intro.getChannelData(Math.min(c, intro.numberOfChannels - 1)), k = intro.sampleRate / sr;
      for (let i = 0; i < n1; i++) d[i] = src[Math.min(src.length - 1, Math.floor(i * k))];
    }
    d.set(song.getChannelData(Math.min(c, song.numberOfChannels - 1)), n1);
  }
  return out;
}

/** La scritta aura💫, dall'inizio alla fine: un testo come gli altri, così Edit funziona anche qui. */
export function auraText(reel) { return Object.assign(reel, { style: "aura", fixed: true, words: [{ w: "aura💫", s: 0, e: reel.dur, h: reel.dur, ls: true }] }); }

let uid = 0;
/**
 * Un AURA EDIT. A = { file, info, audio (AudioBuffer dell'intro o null) }, clips = [{file, info}], song = { audio, an }.
 * Restituisce un Reel come quelli del regista, con il suo audio (reel.audio) e reel.aura = durata dell'intro.
 * Indici clip: le clip dell'edit, poi il video aura in fondo (o solo il video aura se non ci sono clip).
 */
export function makeAura(A, clips, song, variant, n) {
  const intro = Math.min(A.info.duration, MAX_INTRO), D = song.audio.duration;
  const ss = starts(song.an, D, 3), s0 = ss[variant % ss.length], len = Math.min(L, D - s0);
  const src = clips.length ? clips.map((c) => ({ duration: c.info.duration })) : [{ duration: A.info.duration }];
  const m = { mode: "montaggio", dur: D, an: song.an, words: [], clips: src, style: "pulito", opts: { intensity: 0.8 } };
  const edit = plan(m, s0, s0 + len, 7 + variant * 31 + Math.floor(variant / 3) * 101, n);
  const auraIdx = clips.length ? clips.length : 0;
  const segs = [{ t0: 0, t1: intro, clip: auraIdx, src: 0, speed: 1, zoom: 1, dx: 0, dy: 0, fx: "none" },
    ...edit.segs.map((s, k) => ({ ...s, t0: s.t0 + intro, t1: s.t1 + intro, fx: k === 0 ? "none" : s.fx }))]; // stacco secco sul drop
  const dur = intro + len;
  return auraText({ id: `a${Date.now().toString(36)}${(uid++).toString(36)}`, n, a: 0, b: dur, dur, seed: variant, segs,
    title: "AURA EDIT", aura: intro, variant, intensity: 0.8, calm: false, audio: join(A.audio, slice(song.audio, s0, s0 + len, 0.004)) });
}
