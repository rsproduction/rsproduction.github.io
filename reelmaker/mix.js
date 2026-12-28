// REEL MAKER web — il mazzo: dà a ogni Reel una combinazione sua (stile, composizione del testo, colori, immagine, stacchi, ritmo).
// Nello stesso lavoro una carta non torna finché non sono uscite tutte le altre.
import { STYLES, SIMPLE } from "./render.js";
import { FONTS, preset, COUNT } from "./textlib.js";

export const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s ^ (s << 13)) >>> 0, s = (s ^ (s >>> 17)) >>> 0, s = (s ^ (s << 5)) >>> 0) / 4294967296); };
const shuffle = (list, r) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** n carte mescolate: finite le carte si rimescola, senza mai due uguali di fila. */
function deck(list, n, r) {
  const out = [];
  while (out.length < n) { const s = shuffle(list, r); if (s.length > 1 && s[0] === out[out.length - 1]) s.push(s.shift()); out.push(...s); }
  return out.slice(0, n);
}

/** Colori della parola chiave: [colore, bagliore, secondo neon]. */
export const PALS = [["#ff6a13", "#ff6a13", "#ffd400"], ["#d7ff3e", "#9dff00", "#2ef3ff"], ["#ff2a6d", "#ff2a6d", "#b388ff"], ["#2ef3ff", "#2ef3ff", "#ff5ac8"], ["#ffd400", "#ffb000", "#ff3b3b"], ["#b388ff", "#7c4dff", "#2ef3ff"], ["#ff3b3b", "#ff0000", "#ffffff"], ["#35ff7a", "#00e676", "#ffd400"]];
const IMG = ["scuro", "pulito", "caldo", "freddo", "bn", "vhs", "notte"]; // colore dell'immagine
const CUT = ["beat", "whip", "netto", "glitch", "zoom", "dip", "spin", "wash"]; // famiglia di stacchi
const CALM = ["whip", "netto", "zoom"]; // con «Riduci i lampeggi»
const FRAME = ["pieno", "pieno", "cinema", "pieno", "cornice"];
const RHYTHM = [1, 0.5, 2, 1.5];
const FRAMING = ["scatti", "stretto", "spinta", "allarga"];
const LAYS = ["single", "karaoke", "stack", "line"]; // per gli stili della libreria, che non hanno le loro

/** Un colore nuovo per ogni Reel oltre i primi: gira tutta la ruota dei colori senza ripassare dallo stesso punto. */
function hue(i) {
  const hex = (h, l) => { h = ((h % 360) + 360) % 360; const f = (n) => { const k = (n + h / 30) % 12, a = Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return "#" + f(0) + f(8) + f(4); };
  const h = i * 137.508, l = (h % 360) > 215 && (h % 360) < 290 ? 0.7 : 0.58; // blu e viola scuri non si leggono
  return [hex(h, l), hex(h, 0.5), hex(h + 150, 0.62)];
}
/** Tanti Reel: dopo i 14 stili pronti entrano quelli della libreria, prima uno per font, così ogni Reel ha un carattere suo. */
function styleDeck(keys, n, r) {
  const base = deck(keys, n, r); if (n <= keys.length || !FONTS.length) return base;
  const fam = new Set(), one = [], more = [];
  for (const i of shuffle(Array.from({ length: COUNT }, (_, k) => k), r)) { const p = preset(i); if (!p || (p.color === "#111111" && !p.box)) continue; fam.has(p.font) ? more.push(p.id) : (fam.add(p.font), one.push(p.id)); }
  const bold = (id) => { const p = preset(+id.slice(1)); return p.weight >= 600 || p.fcat === "d"; }; // prima i caratteri pieni: sul video i sottili si leggono poco
  const all = one.concat(more), lib = [...all.filter(bold), ...all.filter((id) => !bold(id))]; let q = 0;
  return base.map((k, i) => (i < keys.length || i % 4 === 3 ? k : lib[q++ % lib.length]));
}

/** Una combinazione per ogni Reel. Con uno stile scelto il carattere resta quello, tutto il resto cambia. */
export function recipes(m, n, seed) {
  const r = rng(seed + 17), calm = m.opts?.reduceFlashes, keys = Object.keys(STYLES);
  if (m.simple && (!m.style || SIMPLE[m.style])) { // testo semplice: scritta e immagine pulite, stacchi netti; cambiano pezzo di canzone, clip, ritmo e inquadrature
    const st = deck(Object.keys(SIMPLE), n, r), rh = deck(RHYTHM, n, r), cam = deck(FRAMING, n, r);
    return Array.from({ length: n }, (_, i) => ({ style: m.style || st[i], lay: "frase", y: null, pal: null, img: "pulito", cut: "netto", frame: "pieno", dens: rh[i], cam: cam[i] }));
  }
  const st = m.style ? [] : styleDeck(keys, n, r), img = deck(IMG, n, r), cut = deck(calm ? CALM : CUT, n, r), fr = deck(FRAME, n, r), rh = deck(RHYTHM, n, r), cam = deck(FRAMING, n, r), pal = deck(PALS.map((_, i) => i), n, r);
  const own = m.style ? [...new Set([...(STYLES[m.style]?.lays || []), ...LAYS])] : null, lays = own && deck(own, n, r), cnt = {}, seen = new Set(), any = (l) => l[Math.floor(r() * l.length)];
  return Array.from({ length: n }, (_, i) => {
    const style = m.style || st[i], L = STYLES[style]?.lays || LAYS, c = (cnt[style] = (cnt[style] ?? -1) + 1);
    // stile scelto a mano: il primo Reel è identico all'anteprima della scheda
    const lay = own ? (i ? lays[i] : L[0]) : L[(c + Math.floor(r() * L.length)) % L.length];
    const x = { style, lay, y: own && !i ? null : ypos(lay, r), pal: (own ? !i : c === 0 && r() < 0.6) ? null : i < 14 ? pal[i] : hue(i), img: img[i], cut: cut[i], frame: fr[i], dens: rh[i], cam: cam[i] };
    // la stessa combinazione non esce mai due volte
    const key = () => [x.style, x.lay, x.img, x.cut, x.frame, x.dens, x.cam].join("|");
    for (let q = 0; q < 60 && seen.has(key()); q++) Object.assign(x, { img: any(IMG), cut: any(calm ? CALM : CUT), frame: any(FRAME), dens: any(RHYTHM), cam: any(FRAMING) });
    seen.add(key()); return x;
  });
}
/** Altezza del testo: mai sotto i pulsanti di Instagram/TikTok. */
const ypos = (lay, r) => { const a = lay === "karaoke" || lay === "line" ? [0.3, 0.62, 0.7, 0.74] : lay === "single" || lay === "giant" ? [0.3, 0.5, 0.58, 0.68] : [0.34, 0.5, 0.6]; return a[Math.floor(r() * a.length)]; };

/** Rigenera: una combinazione lontana da quella di prima, con uno stile che gli altri Reel non usano (se ne restano). */
export function recipeUnlike(m, prev, others, seed) {
  const taken = new Set([prev, ...others].map((x) => x.style)); let best = null, bv = -1;
  for (const c of recipes(m, 24, seed)) {
    const v = (c.style !== prev.style) * 3 + !taken.has(c.style) * 2 + (c.lay !== prev.lay) * 2 + (c.img !== prev.img) * 1.5 + (c.cut !== prev.cut) + (c.dens !== prev.dens) * 0.5 + (c.frame !== prev.frame) * 0.5;
    if (v > bv) { bv = v; best = c; }
  }
  return best;
}
