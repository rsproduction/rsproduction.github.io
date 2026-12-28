// REEL MAKER web — disegna un fotogramma del Reel (1080x1920): immagine, colore, effetti sul beat, parole animate.
import { at } from "./director.js";
import { preset, withFont, ensureFont } from "./textlib.js";
import { PALS } from "./mix.js";

export const W = 1080, H = 1920;
const ORANGE = "#ff6a13";
/** Dove Instagram e TikTok NON coprono il video (frazioni dello schermo): sotto `bot` ci sono nome e descrizione, a destra di `right` (nella metà bassa) i pulsanti. */
export const SAFE = { top: 0.11, bot: 0.745, right: 0.88 };
const SIDE = 0.76; // larghezza massima del testo nella metà bassa: resta centrato e non tocca i pulsanti

/** Stili pronti. lays = composizioni del testo adatte: single una parola, giant a tutta larghezza, line frase che si compone, karaoke frase intera con la parola accesa, stack impilate, cascade a scalare, scatter sparse. */
export const STYLES = {
  urban: { name: "Urban Rap", font: "Archivo", weight: 900, stretch: 1.28, size: 112, keySize: 1.5, y: 0.56, keyRate: 0.3, upper: true, color: "#ffffff", keyColor: "#ff5a6e", keyGlow: "#ff5a6e", neon: ["#ff5a6e", "#6f9bff"], anim: "smear", wash: true, lays: ["single", "stack"] },
  underground: { name: "Underground", font: "Dela Gothic One", weight: 400, stretch: 1.0, size: 104, keySize: 1.5, y: 0.55, keyRate: 0.25, upper: true, color: "#ffffff", keyFont: "Rubik Wet Paint", keyColor: "#d7ff3e", keyGlow: "#9dff00", anim: "glitch", lays: ["single", "giant"] },
  pulito: { name: "Pulito", font: "Anton", weight: 400, stretch: 1.0, size: 120, keySize: 1.3, y: 0.62, keyRate: 0.25, upper: true, color: "#ffffff", keyColor: ORANGE, keyGlow: ORANGE, anim: "pop", lays: ["single", "karaoke"] },
  manifesto: { name: "Manifesto", font: "Bebas Neue", weight: 400, gfont: true, size: 190, keySize: 1.25, y: 0.5, keyRate: 0.3, upper: true, color: "#ffffff", keyColor: "#ffd400", keyGlow: "#ffb000", anim: "slide", lays: ["stack", "giant"] },
  editoriale: { name: "Editoriale", font: "Instrument Serif", weight: 400, italic: true, gfont: true, size: 150, keySize: 1.35, y: 0.52, keyRate: 0.25, upper: false, color: "#ffffff", keyColor: "#ffe2b8", keyGlow: "#c98a3a", anim: "slide", lays: ["cascade", "line"] },
  magazine: { name: "Magazine", font: "Playfair Display", weight: 900, italic: true, gfont: true, size: 128, keySize: 1.45, y: 0.5, keyRate: 0.3, upper: false, color: "#ffffff", keyColor: "#ff3a1d", keyGlow: "#ff3a1d", anim: "zoom", lays: ["cascade", "stack"] },
  karaoke: { name: "Karaoke", font: "Montserrat", weight: 900, gfont: true, size: 118, keySize: 1.0, y: 0.7, keyRate: 0.2, upper: true, color: "#ffffff", keyColor: "#ffd23e", keyGlow: "#ffb000", stroke: 7, anim: "bounce", lays: ["karaoke"] },
  vhs: { name: "VHS", font: "VT323", weight: 400, gfont: true, size: 170, keySize: 1.2, y: 0.7, keyRate: 0.2, upper: true, color: "#f4f4e8", keyColor: "#fff04a", keyGlow: "#fff04a", anim: "type", lays: ["line"] },
  retro: { name: "Retro", font: "Bungee", weight: 400, gfont: true, size: 116, keySize: 1.25, y: 0.54, keyRate: 0.3, upper: true, color: "#ffe8b8", keyColor: "#ffb52e", keyGlow: "#d8432e", stroke: 9, anim: "bounce", lays: ["stack", "single"] },
  graffiti: { name: "Graffiti", font: "Permanent Marker", weight: 400, gfont: true, size: 146, keySize: 1.3, y: 0.52, keyRate: 0.3, upper: false, color: "#ffffff", keyColor: "#ff3b7f", keyGlow: "#ff3b7f", anim: "zoom", lays: ["scatter"] },
  gotico: { name: "Gotico", font: "Pirata One", weight: 400, gfont: true, size: 230, keySize: 1.25, y: 0.55, keyRate: 0.35, upper: false, color: "#ffffff", keyColor: "#ffffff", keyGlow: "#b026ff", anim: "slide", lays: ["giant", "single"] },
  etichetta: { name: "Etichetta", font: "Kanit", weight: 900, italic: true, gfont: true, size: 116, keySize: 1.2, y: 0.58, keyRate: 0.3, upper: true, color: "#ffffff", keyColor: "#e3001b", keyGlow: "#e3001b", box: "#ffffff", anim: "box", lays: ["stack", "single"] },
  contorno: { name: "Contorno", font: "Unbounded", weight: 800, gfont: true, size: 104, keySize: 1.35, y: 0.5, keyRate: 0.3, upper: true, color: "#ffffff", keyColor: "#2ef3ff", keyGlow: "#2ef3ff", stroke: 5, solid: true, anim: "outline", lays: ["stack", "single"] },
  onda: { name: "Onda", font: "Syne", weight: 800, gfont: true, size: 122, keySize: 1.25, y: 0.6, keyRate: 0.25, upper: false, color: "#ffffff", keyColor: "#b388ff", keyGlow: "#7c4dff", anim: "wave", lays: ["line", "scatter"] },
};
/** EDIT TESTO SEMPLICE: come il Reel di riferimento di Kiane (28-12-2026): il verso intero su una riga, piccolo, maiuscolo, oro, solo ombra. Fuori da STYLES: non entra in «Tutti diversi». */
const plainText = (name, color) => ({ name, font: "Inter", weight: 700, gfont: true, size: 44.5, keySize: 1, y: 0.7, keyRate: 0, upper: true, color, keyColor: color, keyGlow: "#000000", anim: "sub", lays: ["frase"] });
export const SIMPLE = { giallo: plainText("Giallo", "#f4b414"), bianco: plainText("Bianco", "#ffffff") };
/** Testo minuscolo: come i sottotitoli del video di riferimento (Ziko La Neuf, «Perdonami»): Kanit, giallo caldo. */
const LOWTEXT = { font: "Kanit", weight: 400, size: 53 }, LOWGOLD = "#f8d044";
/** Lo stile di un Reel: uno dei 3 dell'app, oppure uno dei 2000 (t0…t1999), con l'eventuale font scelto a mano. */
export function styleOf(id, font) {
  const base = STYLES[id] || SIMPLE[id] || (typeof id === "string" && id[0] === "t" && preset(+id.slice(1))) || STYLES.urban;
  return withFont(base, font);
}
export const styleName = (id) => (STYLES[id] || SIMPLE[id] || (typeof id === "string" && id[0] === "t" && preset(+id.slice(1))) || STYLES.urban).name;
/** Stile di questo Reel con i suoi colori. */
function lookOf(reel) {
  const st = { stretch: 1, neon: ["#ff5a6e", "#6f9bff"], ...styleOf(reel.style, reel.font) }, p = reel.pal != null && (Array.isArray(reel.pal) ? reel.pal : PALS[reel.pal]);
  if (reel.tcase) { st.upper = reel.tcase === "up"; st.low = reel.tcase === "low"; }
  if (st.low && SIMPLE[reel.style] && !reel.font) { Object.assign(st, LOWTEXT); if (reel.style === "giallo") st.color = st.keyColor = LOWGOLD; }
  const out = p ? { ...st, keyColor: p[0], keyGlow: p[1], neon: [p[0], p[2]] } : st, c = reel.tcolor;
  return c ? { ...out, color: c, keyColor: c, neon: [c, c] } : out; // colore scelto a mano in Edit
}
/** Carica i font che servono a uno stile (i 2000 usano i font Google a richiesta). */
export async function fontsFor(id, font) {
  const st = styleOf(id, font); if (st.gfont) await ensureFont(st.font, st.weight, st.italic);
  if (SIMPLE[id]) await ensureFont(LOWTEXT.font, LOWTEXT.weight, false);
}
export const FONT_CSS = "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Anton&family=Dela+Gothic+One&family=Rubik+Wet+Paint&display=block";
export async function loadFonts() {
  await Promise.all(["900 100px Archivo", "100px Anton", "100px 'Dela Gothic One'", "100px 'Rubik Wet Paint'"].map((f) => document.fonts.load(f).catch(() => {})));
}

const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/** Immagine a pieno schermo (cover) con zoom e spostamento. */
function drawCover(ctx, img, iw, ih, zoom, dx, dy, alpha = 1, ox = 0) {
  const s = Math.max(W / iw, H / ih) * zoom, w = iw * s, h = ih * s;
  const x = (W - w) / 2 + dx * W + ox, y = (H - h) / 2 + dy * H;
  ctx.globalAlpha = alpha; ctx.drawImage(img, x, y, w, h); ctx.globalAlpha = 1;
}

/**
 * Disegna il fotogramma al tempo t. `img` è la sorgente già alla posizione giusta (video, canvas).
 * beatPulse: quanto è vicino l'ultimo taglio/beat (0..1), calcolato qui.
 */
export function drawFrame(ctx, reel, t, img, iw, ih) {
  const { seg } = at(reel, t), st = lookOf(reel), since = t - seg.t0;
  ctx.save();
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (img && iw) {
    // zoom "punch" che scende dopo il taglio, leggera deriva lenta
    const fxk = reel.intensity ?? 0.7, dr = seg.dr ?? 0.02, run = Math.min(1, since / Math.max(0.5, seg.t1 - seg.t0));
    const kick = seg.fx === "punch" || seg.fx === "flash" ? 0.1 * fxk * Math.exp(-since * 9) : 0;
    const z = seg.zoom * (dr >= 0 ? 1 + dr * run : 1 - dr * (1 - run)) + kick, dir = hash(seg.t0) > 0.5 ? 1 : -1;
    const look = reel.aura != null && t >= reel.aura - 0.001;
    if (look) ctx.filter = "contrast(1.12) saturate(0.88) brightness(0.98)";
    if (seg.fx === "whip" && since < 0.12) {
      // whip pan: copie scivolate e sfocate
      const p = 1 - since / 0.12;
      for (let k = 0; k < 4; k++) drawCover(ctx, img, iw, ih, z, seg.dx, seg.dy, k ? 0.35 : 1, dir * p * (k * 70 + 40));
    } else if (seg.fx === "zoom" && since < 0.2) {
      // zoom rapido: arriva da vicino lasciando la scia
      const p = 1 - ease(since / 0.2);
      for (let k = 0; k < 4; k++) drawCover(ctx, img, iw, ih, z * (1 + p * (0.35 + k * 0.12) * (0.5 + fxk)), seg.dx, seg.dy, k ? 0.3 : 1);
    } else if (seg.fx === "spin" && since < 0.24) {
      const p = 1 - ease(since / 0.24);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(dir * p * 0.5); ctx.translate(-W / 2, -H / 2);
      for (let k = 0; k < 3; k++) drawCover(ctx, img, iw, ih, z * (1 + p * (0.9 + k * 0.1)), seg.dx, seg.dy, k ? 0.35 : 1);
      ctx.restore();
    } else if (seg.fx === "glitch" && since < 0.2) {
      // strisce spostate a scatti
      const p = 1 - since / 0.2, n = Math.floor(since * 30);
      drawCover(ctx, img, iw, ih, z, seg.dx, seg.dy);
      for (let k = 0; k < 7; k++) {
        const y = hash(n * 13 + k + seg.t0) * H, h = 40 + hash(n * 7 + k * 3) * 190;
        ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip(); drawCover(ctx, img, iw, ih, z * 1.03, seg.dx, seg.dy, 1, (hash(n + k * 5) - 0.5) * 420 * p * fxk);
        ctx.globalCompositeOperation = "screen"; ctx.fillStyle = k % 2 ? `rgba(255,20,70,${0.35 * p})` : `rgba(0,220,255,${0.3 * p})`; ctx.fillRect(0, y, W, h); ctx.restore();
      }
    } else drawCover(ctx, img, iw, ih, z, seg.dx, seg.dy);
    ctx.filter = "none";
  }
  if (reel.aura != null) { drawAura(ctx, reel, t, seg, since); ctx.restore(); return; }
  grade(ctx, reel.img);
  const cutNow = seg.t0 > 0 && !reel.calm;
  // lampo bianco sui beat forti
  if (seg.fx === "flash" && !reel.calm && since < 0.12) { ctx.fillStyle = `rgba(255,255,255,${0.32 * (1 - since / 0.12)})`; ctx.fillRect(0, 0, W, H); }
  if (seg.fx === "dip" && cutNow && since < 0.2) { ctx.fillStyle = `rgba(0,0,0,${1 - since / 0.2})`; ctx.fillRect(0, 0, W, H); }
  // onda di colore a cavallo del taglio (stile reference), nei colori del Reel
  if (cutNow && since < 0.22 && (seg.fx === "wash" || (st.wash && since < 0.18))) {
    const big = seg.fx === "wash", p = since / (big ? 0.22 : 0.18), g = ctx.createLinearGradient(0, H * (1 - p * 1.4), 0, H * (1.4 - p * 1.4)), [c1, c2] = st.wash ? st.neon : [st.keyColor, st.neon[1]];
    g.addColorStop(0, rgba(c1, 0)); g.addColorStop(0.5, rgba(c1, (big ? 0.7 : 0.35) * (1 - p))); g.addColorStop(1, rgba(c2, (big ? 0.6 : 0.3) * (1 - p)));
    ctx.globalCompositeOperation = "screen"; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
  }
  border(ctx, reel);
  drawWords(ctx, reel, t, st);
  ctx.restore();
}
function border(ctx, reel) {
  if (reel.frame === "cinema") { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, 300); ctx.fillRect(0, H - 300, W, 300); }
  else if (reel.frame === "cornice") { ctx.fillStyle = "#000"; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(64, 210, W - 128, H - 420); ctx.fill("evenodd"); }
}
const rgba = (h, a) => { const v = parseInt(h.slice(1), 16); return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`; };
const dark = (h) => { const v = parseInt(h.slice(1), 16); return (0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255)) < 140; };

/** AURA EDITS: intro pulita, poi colore da edit + vignetta + bande nere; la scritta aura💫 al centro sempre. */
const BAND = 1240;
function drawAura(ctx, reel, t, seg, since) {
  if (t >= reel.aura - 0.001) {
    if (seg.fx === "flash" && since < 0.1) { ctx.fillStyle = `rgba(255,255,255,${0.22 * (1 - since / 0.1)})`; ctx.fillRect(0, 0, W, H); }
    auraFrame(ctx);
  }
  auraWord(ctx);
}
function auraFrame(ctx) {
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.22, W / 2, H / 2, H * 0.62);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    const bh = (H - BAND) / 2; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh);
}
function auraWord(ctx) {
  ctx.font = "700 68px -apple-system, 'SF Pro Display', 'Helvetica Neue', Arial, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
  ctx.shadowColor = "rgba(0,0,0,0.85)"; ctx.shadowBlur = 14; ctx.fillText("aura💫", W / 2, H / 2); ctx.shadowBlur = 0;
}

/** Colore dell'immagine. Solo fusioni di colore: i filtri del canvas su iPhone non funzionano. */
const TINT = { bn: [["saturation", "#808080", 1], ["overlay", "#808080", 0.35]], caldo: [["soft-light", "#ff8428", 0.55], ["multiply", "#ffeed8", 1]], freddo: [["soft-light", "#1e6eff", 0.5], ["multiply", "#dcebff", 1]],
  notte: [["multiply", "#8d95d8", 1], ["screen", "#280046", 0.35]], vhs: [["soft-light", "#ff3c96", 0.28], ["screen", "#142234", 0.55]] };
/** Le tinte di un Reel, da ricreare in After Effects: [fusione, colore, opacità]. */
export const tints = (reel) => (reel.aura != null ? [] : TINT[reel.img] || []);
function grade(ctx, img = "scuro", flat = false) { // flat: solo le ombre, senza le fusioni di colore
  if (img === "intatto") return; // video già finito: non tocco i colori
  if (!flat) for (const [op, c, a] of TINT[img] || []) { ctx.globalCompositeOperation = op; ctx.fillStyle = rgba(c, a); ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over"; }
  if (img === "vhs") { ctx.fillStyle = "rgba(0,0,0,0.17)"; ctx.beginPath(); for (let y = 0; y < H; y += 8) ctx.rect(0, y, W, 3); ctx.fill(); }
  const soft = img === "pulito" || img === "vhs";
  if (!soft) { ctx.fillStyle = "rgba(8,6,14,0.16)"; ctx.fillRect(0, 0, W, H); }
  const v = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.25, W / 2, H * 0.5, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, `rgba(0,0,0,${soft ? 0.28 : 0.55})`);
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  const b = ctx.createLinearGradient(0, H * 0.55, 0, H);
  b.addColorStop(0, "rgba(0,0,0,0)"); b.addColorStop(1, `rgba(0,0,0,${soft ? 0.45 : 0.78})`);
  ctx.fillStyle = b; ctx.fillRect(0, H * 0.55, W, H * 0.45);
}

/** La parola attiva: una alla volta, dalla sua entrata fino alla parola dopo. */
function current(reel, t) {
  const ws = reel.words;
  for (let i = ws.length - 1; i >= 0; i--) {
    const w = ws[i]; if (w.s > t) continue;
    const next = ws[i + 1], end = Math.min(next ? next.s : Infinity, w.h ?? Math.max(w.e + 0.35, w.s + 0.25));
    return t < end ? { w, i, age: t - w.s, left: end - t } : null;
  }
  return null;
}

/** Sottotitoli: un verso intero alla volta. Se è troppo lungo per una riga lo divido in parti simili, così non resta mai una parola da sola. */
const LINE = 37;
function verses(ws, out) {
  let v = [];
  const close = () => {
    if (!v.length) return; const tot = v.reduce((n, i) => n + ws[i].w.length + 1, 0), k = Math.ceil(tot / LINE); let part = [], len = 0, done = 0;
    for (const i of v) { const l = ws[i].w.length + 1; if (part.length && done < k - 1 && len + l / 2 > tot / k) { out.push(part); part = []; len = 0; done++; } part.push(i); len += l; }
    out.push(part); v = [];
  };
  const own = ws.filter((w) => w.ls).length > ws.length / 14; // il testo ha già i suoi a capo: li rispetto, una pausa in mezzo non spezza la riga
  ws.forEach((w, i) => { if (i && (w.ls || w.s - ws[i - 1].e > (own ? 1.5 : 0.5))) close(); v.push(i); }); close();
}
/** Le parole a gruppi, per le composizioni con più parole insieme: ogni gruppo è una frase breve. */
const MAXW = { karaoke: 4, line: 5, stack: 3, cascade: 3, scatter: 3 };
function groupsOf(ws, lay, fixed) {
  const out = []; let cur = null, len = 0;
  if (fixed) { ws.forEach((w, i) => (i && !w.ls ? out[out.length - 1].push(i) : out.push([i]))); return out; } // sistemate a mano in Edit: le frasi sono quelle, punto
  if (!MAXW[lay]) verses(ws, out); // sottotitoli; con una parola alla volta serve solo a Edit
  else for (let i = 0; i < ws.length; i++) {
    const w = ws[i], p = ws[i - 1];
    if (!cur || cur.length >= MAXW[lay] || w.s - p.e > 0.6 || w.ls || len + w.w.length > 24) { cur = []; len = 0; out.push(cur); }
    cur.push(i); len += w.w.length + 1;
  }
  return out;
}
/** Le frasi di un Reel come si vedono sullo schermo: [[posti delle parole]]. */
export const linesOf = (reel) => groupsOf(reel.words, layOf(reel, lookOf(reel)), reel.fixed);
/** Fine di una frase: quella scelta a mano (h), se no poco dopo l'ultima parola. Mai oltre la frase dopo. */
const endOf = (ws, G, next) => { const l = ws[G[G.length - 1]]; return Math.min(next ? ws[next[0]].s : Infinity, Math.max(l.h ?? Math.max(l.e + 0.45, l.s + 0.4), ws[G[0]].s + 0.05)); };
/** I pezzi di testo per la timeline: [{ ids, s, e }]. */
export const spans = (reel) => { const L = linesOf(reel); return L.map((ids, k) => ({ ids, s: reel.words[ids[0]].s, e: Math.min(reel.dur, endOf(reel.words, ids, L[k + 1])) })); };
export const isLow = (reel) => !lookOf(reel).upper;
function groupAt(reel, t, lay) {
  const ws = reel.words, out = groupsOf(ws, lay, reel.fixed);
  for (let g = out.length - 1; g >= 0; g--) {
    const G = out[g], s = ws[G[0]].s; if (s > t) continue;
    const end = endOf(ws, G, out[g + 1]);
    return t < end ? { ids: G, s, left: end - t } : null;
  }
  return null;
}
const fontOf = (st, key, size) => { const k = key && st.keyFont; return `${st.italic && !k ? "italic " : ""}${k ? 400 : st.weight} ${size}px '${k || st.font}'`; };
/** La parola come va scritta. Minuscolo: tutto piccolo, tranne le parole che hai scritto TUTTE MAIUSCOLE apposta («ohhh PERDONAMI»). */
const shout = (w) => (w.match(/\p{L}/gu) || []).length > 1 && w === w.toLocaleUpperCase("it-IT"), CAPS = new WeakMap();
function written(ws, w, st) {
  if (!st.low) return st.upper ? w.w.toLocaleUpperCase("it-IT") : w.w;
  let c = CAPS.get(ws); if (!c || c.n !== ws.length) CAPS.set(ws, (c = { n: ws.length, all: ws.filter((x) => shout(x.w)).length > ws.length * 0.3 })); // testo incollato tutto in maiuscolo: allora non è apposta
  return !c.all && shout(w.w) ? w.w : w.w.toLocaleLowerCase("it-IT");
}
const layOf = (reel, st) => reel.lay || st.lays?.[0] || "single";

/** Dove sta ogni parola visibile al tempo t: [{ i, w, text, key, size, tw, cx, cy, rot, age, out }]. Serve al disegno e al tocco. */
function place(ctx, reel, t, st) {
  const lay = layOf(reel, st), P = layout(ctx, reel, t, st, lay), k = reel.tsize || 1, Y = H * (reel.y ?? st.y);
  // Edit: grandezza e posizione di tutto il testo (tsize, ox, oy) e spostamento di frasi e parole (dx); dy è già dentro
  for (const p of P) {
    if (k !== 1 && !ROWS.has(lay)) { p.size *= k; p.tw *= k; p.cx = W / 2 + (p.cx - W / 2) * k; p.cy = Y + (p.cy - Y) * k; }
    p.cx += W * ((reel.ox || 0) + (p.w.dx || 0)); p.cy += H * (reel.oy || 0);
  }
  return P;
}
const ROWS = new Set(["line", "karaoke", "frase"]); // qui la grandezza cambia prima di andare a capo
function layout(ctx, reel, t, st, lay) {
  const Y = H * (reel.y ?? st.y), side = (x) => W * (Y > H * 0.5 ? Math.min(x, SIDE) : x), box = st.anim === "box" ? 0.56 : 0;
  const make = (i, base, keySize) => {
    const w = reel.words[i], key = !!w.key, text = written(reel.words, w, st), size = base * (key ? keySize : 1) * (w.scale || 1) * (ROWS.has(lay) ? reel.tsize || 1 : 1);
    ctx.font = fontOf(st, key, size); return { i, w, key, text, size, tw: ctx.measureText(text).width * st.stretch, rot: 0, age: t - w.s };
  };
  const fit = (p, max) => { if (p.tw > max) { p.size *= max / p.tw; p.tw = max; } return p; };
  if (lay === "single" || lay === "giant") {
    const c = current(reel, t); if (!c) return [];
    const p = make(c.i, st.size, st.keySize), max = side(0.86);
    if (lay === "giant") { const k = Math.min(side(0.9) / p.tw, (st.size * 2.3) / p.size); p.size *= k; p.tw *= k; } else fit(p, max);
    return [{ ...p, cx: W / 2, cy: Math.min(Y, H * SAFE.bot - p.size * 0.55) + H * (c.w.dy || 0), out: c.left < 0.06 ? c.left / 0.06 : 1 }];
  }
  const g = groupAt(reel, t, lay); if (!g) return [];
  const out = g.left < 0.08 ? g.left / 0.08 : 1, n = g.ids.length, P = [];
  if (lay === "line" || lay === "karaoke" || lay === "frase") {
    // frase su una o più righe
    const max = side(0.86);
    const items = g.ids.map((i) => fit(make(i, st.size * 0.86, 1 + (st.keySize - 1) * 0.4), max * 0.98)), rows = [[]]; let x = 0;
    if (lay === "frase") { const one = items.reduce((a, p, q) => a + p.tw + (q ? p.size * 0.26 : 0), 0) + 1; if (one > max && one < max * 1.16) for (const p of items) { p.size *= max / one; p.tw *= max / one; } } // sfora di poco: la stringo e resta su una riga
    for (const p of items) { const gap = p.size * (0.26 + box); if (x && x + gap + p.tw > max) { rows.push([]); x = 0; } rows[rows.length - 1].push(p); x += (x ? gap : 0) + p.tw; }
    const hs = rows.map((R) => Math.max(...R.map((p) => p.size)) * 1.12), tot = hs.reduce((a, b) => a + b, 0); let y = Y - tot / 2;
    rows.forEach((R, k) => { const w = R.reduce((a, p, q) => a + p.tw + (q ? p.size * (0.26 + box) : 0), 0); let cx = W / 2 - w / 2; R.forEach((p, q) => { if (q) cx += p.size * (0.26 + box); P.push({ ...p, cx: cx + p.tw / 2, cy: y + hs[k] / 2 }); cx += p.tw; }); y += hs[k]; });
  } else {
    // una parola per riga
    const items = g.ids.map((i) => make(i, st.size, st.keySize));
    if (lay === "stack") for (const p of items) { const k = Math.max(0.75, Math.min(1.7, side(box ? 0.7 : 0.8) / p.tw)); p.size *= k; p.tw *= k; }
    items.forEach((p) => fit(p, side(lay === "stack" ? 0.84 : 0.72)));
    const lh = lay === "scatter" ? 1.2 : box ? 1.36 : 1.0; let tot = items.reduce((a, p) => a + p.size * lh, 0); if (tot > H * 0.42) { const k = (H * 0.42) / tot; for (const p of items) { p.size *= k; p.tw *= k; } tot = H * 0.42; }
    let y = Y - tot / 2;
    items.forEach((p, k) => {
      const h = p.size * lh, room = Math.max(0, side(0.86) / 2 - p.tw / 2), R = hash(p.i * 3.7 + (reel.seed % 97));
      const cx = lay === "cascade" ? W / 2 + (n === 1 ? 0 : (k / (n - 1) - 0.5) * 2 * room * (reel.seed % 2 ? 1 : -1)) : lay === "scatter" ? W / 2 + (R - 0.5) * 2 * room : W / 2;
      P.push({ ...p, cx, cy: y + h / 2, rot: lay === "scatter" ? (hash(p.i * 9.1 + 2) - 0.5) * 0.22 : 0 }); y += h;
    });
  }
  // tutto il blocco resta tra il bordo alto e i pulsanti del social
  const top = Math.min(...P.map((p) => p.cy - p.size * 0.6)), bot = Math.max(...P.map((p) => p.cy + p.size * 0.6)), sh = top < H * 0.09 ? H * 0.09 - top : bot > H * SAFE.bot ? H * SAFE.bot - bot : 0;
  for (const p of P) { p.cy += sh + H * (p.w.dy || 0); p.out = out; if (lay === "frase") p.age = t - g.s; /* la frase esce tutta insieme, quindi resta sempre centrata */ if (lay === "karaoke") { p.age = t - g.s; p.on = t >= p.w.s && (p.i === g.ids[n - 1] || t < reel.words[p.i + 1].s); } }
  return P.filter((p) => p.age >= 0);
}

function drawWords(ctx, reel, t, st) {
  for (const p of place(ctx, reel, t, st)) {
    ctx.save();
    if (p.rot) { ctx.translate(p.cx, p.cy); ctx.rotate(p.rot); ctx.translate(-p.cx, -p.cy); }
    if (p.on === undefined) drawWord(ctx, st, p, t);
    else { // karaoke: la frase c'è tutta, si accende la parola cantata
      const c = p.w.color; if (p.on) { const k = 1 + 0.1 * (1 - ease((t - p.w.s) / 0.18)); ctx.translate(p.cx, p.cy); ctx.scale(k, k); ctx.translate(-p.cx, -p.cy); }
      drawWord(ctx, { ...st, anim: ["smear", "glitch", "type", "wave"].includes(st.anim) ? "slide" : st.anim }, { ...p, key: p.on, w: p.on || !c ? p.w : { ...p.w, color: null }, out: p.out * (p.on ? 1 : 0.8) }, t);
    }
    ctx.restore();
  }
}

function drawWord(ctx, st, { w, i, text, key, size, tw, cx, cy, age, out }, t) {
  ctx.font = fontOf(st, key, size); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const put = (fn, sx = 1, sy = 1, ox = 0, oy = 0) => { ctx.save(); ctx.translate(cx + ox, cy + oy); ctx.scale(st.stretch * sx, sy); fn(); ctx.restore(); };
  const plain = (color) => () => { ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 24; ctx.fillStyle = color; ctx.fillText(text, 0, 0); };

  if (st.anim === "smear") {
    const p = ease(age / 0.1), sx = 1 + (1 - p) * 0.9;
    ctx.globalAlpha = out;
    if (key) {
      const col = w.color || st.neon[i % 2];
      // lama di luce che apre la parola
      const reveal = ease(age / 0.2), half = tw / 2 + 20;
      ctx.save(); ctx.beginPath(); ctx.rect(cx - half, cy - size, half * 2 * reveal, size * 2); ctx.clip();
      put(() => {
        ctx.lineJoin = "round"; ctx.lineWidth = 5; ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 40;
        ctx.strokeText(text, 0, 0); ctx.shadowBlur = 14; ctx.strokeText(text, 0, 0);
        ctx.lineWidth = 2.4; ctx.shadowBlur = 0; ctx.strokeStyle = "#fff6f8"; ctx.strokeText(text, 0, 0);
        // sfarfallio leggero
        if (hash(Math.floor(t * 24) + i) > 0.9) { ctx.globalAlpha *= 0.6; ctx.strokeText(text, 0, 0); }
      }, 1, 1);
      ctx.restore();
      if (reveal < 1) { const x = cx - half + half * 2 * reveal, g = ctx.createLinearGradient(x - 40, 0, x + 40, 0); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.95)"); g.addColorStop(1, "rgba(255,255,255,0)"); ctx.fillStyle = g; ctx.fillRect(x - 40, cy - size * 0.9, 80, size * 1.8); }
    } else {
      const c0 = w.color || st.color;
      if (p < 1) for (let k = 3; k >= 1; k--) { ctx.globalAlpha = out * 0.22 * (1 - p); put(plain(c0), sx + k * 0.12, 1, -k * 26 * (1 - p)); }
      ctx.globalAlpha = out * (0.4 + 0.6 * p); put(plain(c0), sx, 1);
    }
  } else if (st.anim === "glitch") {
    const p = ease(age / 0.2), j = (1 - p) * 28, shake = key ? Math.sin(t * 70) * 6 * (1 - ease(age / 0.3)) : 0;
    const color = w.color || (key ? st.keyColor : st.color);
    ctx.globalAlpha = out;
    if (key) { ctx.save(); ctx.shadowColor = st.keyGlow; ctx.shadowBlur = 50; put(() => { ctx.fillStyle = color; ctx.fillText(text, 0, 0); }, 1, 1, shake, 0); ctx.restore(); }
    // separazione rosso/ciano
    const ch = j + 3 * (hash(Math.floor(t * 12) + i) > 0.8 ? 1 : 0);
    ctx.globalCompositeOperation = "screen";
    put(() => { ctx.fillStyle = "#ff2a4a"; ctx.fillText(text, 0, 0); }, 1, 1, -ch + shake, (hash(i) - 0.5) * j);
    put(() => { ctx.fillStyle = "#22e6ff"; ctx.fillText(text, 0, 0); }, 1, 1, ch + shake, -(hash(i) - 0.5) * j);
    ctx.globalCompositeOperation = "source-over";
    put(plain(color), 1, 1, shake);
    // fetta spostata durante l'entrata
    if (p < 1) { ctx.save(); const sy = cy - size * 0.1 + (hash(i + 3) - 0.5) * size * 0.5; ctx.beginPath(); ctx.rect(0, sy, W, size * 0.18); ctx.clip(); put(plain(color), 1, 1, j * 2.2); ctx.restore(); }
  } else if (st.anim && st.anim !== "pop") {
    drawMore(ctx, st, text, w, i, age, out, key, size, tw, cx, cy, t, put);
  } else {
    // pop: entra un po' più grande e si assesta, parola chiave arancione
    const p = age / 0.16, s = p < 1 ? 0.7 + 0.42 * ease(p) : 1.12 - 0.12 * ease((age - 0.16) / 0.12);
    ctx.globalAlpha = out * Math.min(1, age / 0.05 + 0.2);
    put(() => {
      ctx.lineJoin = "round"; ctx.lineWidth = 14; ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = w.color || (key ? st.keyColor : st.color); ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 18; ctx.fillText(text, 0, 0);
    }, s, s);
  }
  ctx.globalAlpha = 1;
}

/** Le animazioni in più dei 2000 stili. */
function drawMore(ctx, st, text, w, i, age, out, key, size, tw, cx, cy, t, put) {
  const col = w.color || (key ? st.keyColor : st.color), A = st.anim === "outline" && st.solid && !key ? "slide" : st.anim; // solid: contorno solo sulle parole chiave
  const body = (fill = true) => () => {
    ctx.lineJoin = "round";
    if (st.stroke || A === "outline") { ctx.lineWidth = A === "outline" ? Math.max(5, st.stroke) : st.stroke * 2; ctx.strokeStyle = A === "outline" ? col : "rgba(0,0,0,0.9)"; if (A === "outline") { ctx.shadowColor = st.keyGlow; ctx.shadowBlur = key ? 30 : 0; } ctx.strokeText(text, 0, 0); ctx.shadowBlur = 0; }
    if (fill && A !== "outline") { ctx.fillStyle = col; ctx.shadowColor = key ? st.keyGlow : "rgba(0,0,0,0.6)"; ctx.shadowBlur = key ? 34 : 20; ctx.fillText(text, 0, 0); }
    if (A === "outline" && key) { ctx.fillStyle = col; ctx.globalAlpha *= 0.25; ctx.fillText(text, 0, 0); }
  };
  ctx.globalAlpha = out;
  if (A === "bounce") { const p = age / 0.32, y = p < 1 ? -Math.abs(Math.cos(p * Math.PI * 1.5)) * 90 * (1 - p) : 0; put(body(), 1, 1, 0, y); }
  else if (A === "sub") { // sottotitolo: nessun contorno, un'ombra netta in basso a destra e una morbida che lo stacca dalle clip chiare
    ctx.globalAlpha = out * Math.min(1, age / 0.06 + 0.3);
    put(() => {
      ctx.fillStyle = col; ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = size * 0.4; ctx.fillText(text, 0, 0);
      ctx.shadowColor = "rgba(0,0,0,0.85)"; ctx.shadowBlur = size * 0.08; ctx.shadowOffsetX = ctx.shadowOffsetY = ctx.canvas.width / W * size * 0.07; ctx.fillText(text, 0, 0);
    });
  }
  else if (A === "slide") { const p = ease(age / 0.18); ctx.globalAlpha = out * p; put(body(), 1, 1, 0, (1 - p) * 120); }
  else if (A === "zoom") { const p = ease(age / 0.2), s = 2.2 - 1.2 * p; ctx.globalAlpha = out * p; put(body(), s, s); }
  else if (A === "type") {
    // macchina da scrivere: la parola si scopre lettera per lettera, con il cursore
    const chars = [...text], n = Math.min(chars.length, Math.floor(age / 0.04) + 1), cur = ctx.measureText(chars.slice(0, n).join("")).width * st.stretch;
    const x0 = cx - tw / 2;
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - 40, cy - size, cur + 40, size * 2); ctx.clip(); put(body()); ctx.restore();
    if (n < chars.length || Math.floor(t * 3) % 2) { ctx.fillStyle = col; ctx.fillRect(x0 + cur + 6, cy - size * 0.42, Math.max(4, size * 0.06), size * 0.84); }
  }
  else if (A === "box") {
    const p = ease(age / 0.14), pad = size * 0.28, bw = (tw + pad * 2) * p, bh = size * 1.25;
    const bg = key && st.box !== st.keyColor ? st.keyColor : st.box; ctx.fillStyle = bg; ctx.beginPath();
    (ctx.roundRect ? ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 14) : ctx.rect(cx - bw / 2, cy - bh / 2, bw, bh)); ctx.fill();
    if (p > 0.6) { ctx.globalAlpha = out * Math.min(1, (p - 0.6) / 0.3); put(() => { ctx.fillStyle = w.color && w.color !== bg ? w.color : dark(bg) ? "#ffffff" : "#000000"; ctx.fillText(text, 0, 0); }); }
  }
  else if (A === "wave") {
    const chars = [...text], full = ctx.measureText(text).width; let x = -full / 2;
    put(() => { ctx.textAlign = "left"; for (let k = 0; k < chars.length; k++) { const c = chars[k], cw = ctx.measureText(c).width, a = Math.max(0, Math.min(1, (age - k * 0.03) / 0.12));
      ctx.save(); ctx.globalAlpha = out * a; ctx.translate(x, Math.sin(t * 7 + k * 0.7) * 10 + (1 - a) * 40); ctx.lineJoin = "round";
      if (st.stroke) { ctx.lineWidth = st.stroke * 2; ctx.strokeStyle = "rgba(0,0,0,0.9)"; ctx.strokeText(c, 0, 0); }
      ctx.fillStyle = col; ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 16; ctx.fillText(c, 0, 0); ctx.restore(); x += cw; } });
  }
  else put(body());
}

/** La parola sotto al dito (x, y in 0..1) al tempo t. */
let ruler = null;
export function wordAt(reel, t, x, y) {
  ruler ||= document.createElement("canvas").getContext("2d");
  const P = place(ruler, reel, t, lookOf(reel)); let best = null, bd = 1e9;
  for (const p of P) { const dx = Math.max(0, Math.abs(x * W - p.cx) - p.tw / 2), dy = Math.max(0, Math.abs(y * H - p.cy) - p.size * 0.5), d = dx + dy; if (dx < (P.length === 1 ? W : 60) && dy < 90 && d < bd) { bd = d; best = p.i; } }
  return best;
}

/** Il riquadro delle parole visibili al tempo t (tutte o solo quelle in `ids`), in frazioni dello schermo. */
export function boxOf(reel, t, ids) {
  ruler ||= document.createElement("canvas").getContext("2d");
  const P = place(ruler, reel, t, lookOf(reel)).filter((p) => !ids || ids.includes(p.i)); if (!P.length) return null;
  return { x0: Math.min(...P.map((p) => p.cx - p.tw / 2)) / W, x1: Math.max(...P.map((p) => p.cx + p.tw / 2)) / W, y0: Math.min(...P.map((p) => p.cy - p.size * 0.6)) / H, y1: Math.max(...P.map((p) => p.cy + p.size * 0.6)) / H };
}

/** Fotogramma di prova per le schede degli stili. */
/** Anteprima viva dello stile sul fotogramma del tuo video: "Il tuo stile", in loop di 2,4 s (come nell'app). */
export function drawSample(ctx, style, t, poster, font, word, tcase) {
  const st = lookOf({ style, font, tcase });
  const fake = { style, tcase, intensity: 0.7, segs: [{ t0: 0, t1: 99, zoom: 1.04 + 0.02 * t, dx: 0, dy: 0, fx: "none", src: 0, speed: 1, clip: 0 }],
    words: word ? [{ w: word, s: 0.05, e: 2.3, key: true }] : [{ w: "Il", s: 0.1, e: 0.4 }, { w: "tuo", s: 0.5, e: 0.8 }, { w: "stile", s: 0.9, e: 2.2, key: true }] };
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (poster) { const s = Math.max(W / poster.width, H / poster.height) * fake.segs[0].zoom; ctx.drawImage(poster, (W - poster.width * s) / 2, (H - poster.height * s) / 2, poster.width * s, poster.height * s); }
  else { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#1b1420"); g.addColorStop(1, "#05050a"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  grade(ctx);
  ctx.save(); drawWords(ctx, fake, t, { ...st, size: st.size * (SIMPLE[style] ? 2 : 1.25) }); ctx.restore();
}
/** I testi da ricreare in un programma di montaggio, uno per frase o uno per parola quando nel Reel entrano una alla volta:
 *  [{ s, e, lane, anim, key, rows, cx, cy, drop, rot, box, P }]. */
export function pieces(reel) {
  if (reel.aura != null) return [{ s: 0, e: reel.dur, lane: 0, anim: "", rows: [[{ text: "aura💫", size: 68, color: "#ffffff", font: "Helvetica Neue", weight: 700, italic: false, stroke: 0, own: true }]], cx: W / 2, cy: H / 2, drop: 24, rot: 0, wide: 1 }];
  ruler ||= document.createElement("canvas").getContext("2d");
  const st = lookOf(reel), lay = layOf(reel, st), A = st.anim || "pop", out = [], ws = reel.words;
  const look = (p, key) => {
    let color = p.w.color || (key ? st.keyColor : st.color), hollow = false, glow = key && A !== "sub" ? st.keyGlow : null;
    if (A === "smear" && key && lay !== "karaoke") { color = glow = p.w.color || st.neon[p.i % 2]; hollow = true; }
    if (A === "outline" && (key || !st.solid)) hollow = true;
    if (A === "box") { const bg = key && st.box !== st.keyColor ? st.keyColor : st.box; color = p.w.color && p.w.color !== bg ? p.w.color : dark(bg) ? "#ffffff" : "#000000"; glow = null; }
    const f = key && st.keyFont; return { text: p.text, size: p.size, color, font: f || st.font, weight: f ? 400 : st.weight, italic: !!st.italic && !f, stroke: hollow ? Math.max(5, st.stroke || 0) : A === "pop" ? 7 : A === "box" ? 0 : st.stroke || 0, hollow, glow };
  };
  const add = (P, s, e, lane, on) => {
    if (!P.length || e <= s) return; const R = []; for (const p of P) { const l = R[R.length - 1]; if (l && Math.abs(l[0].cy - p.cy) < p.size * 0.4) l.push(p); else R.push([p]); }
    const key = on ?? (P.length === 1 && P[0].key), k = (p) => (on === undefined ? p.key : on), p = P[0];
    // linea di base della riga di mezzo: Final Cut appoggia lì il testo
    const x0 = Math.min(...P.map((q) => q.cx - q.tw / 2)), x1 = Math.max(...P.map((q) => q.cx + q.tw / 2));
    out.push({ s, e, lane, key, on, anim: on === false ? "" : on ? "lit" : A, rows: R.map((r) => r.map((q) => look(q, k(q)))), cx: (x0 + x1) / 2, cy: R[0][0].cy, drop: p.size * 0.35, rot: p.rot || 0, wide: st.stretch, P,
      box: A === "box" && P.length === 1 ? { w: p.tw + p.size * 0.56, h: p.size * 1.25, color: key && st.box !== st.keyColor ? st.keyColor : st.box } : null });
  };
  for (const g of spans(reel)) {
    const end = (k) => (g.ids[k + 1] != null ? Math.min(g.e, ws[g.ids[k + 1]].s) : g.e), all = place(ruler, reel, Math.max(g.s, g.e - 0.12), st).filter((p) => g.ids.includes(p.i));
    if (lay === "frase") add(all, g.s, g.e, 0);
    else if (lay === "karaoke") { add(all, g.s, g.e, 0, false); g.ids.forEach((i, k) => add(all.filter((p) => p.i === i), Math.max(g.s, ws[i].s), end(k), 1, true)); }
    else if (lay === "single" || lay === "giant") g.ids.forEach((i, k) => { const w = ws[i], n = ws[i + 1], s = Math.max(g.s, w.s), e = Math.min(reel.dur, n ? n.s : Infinity, w.h ?? Math.max(w.e + 0.35, w.s + 0.25)); add(place(ruler, reel, s + Math.min(0.1, (e - s) / 2), st).filter((p) => p.i === i), s, e, 0); });
    else g.ids.forEach((i, k) => { const s = Math.max(g.s, ws[i].s); add(place(ruler, reel, Math.max(s, g.e - 0.12), st).filter((p) => p.i === i), s, g.e, k); }); // entrano una alla volta e restano
  }
  return out;
}
/** Ombre, bande e cornice come immagine trasparente: { from, canvas }, o null se il Reel non ne ha. */
export function overlay(reel) {
  const plain = reel.img === "intatto" && !["cinema", "cornice"].includes(reel.frame); if (reel.aura == null && plain) return null;
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H; const c = canvas.getContext("2d");
  if (reel.aura != null) auraFrame(c); else { grade(c, reel.img, true); border(c, reel); }
  return { from: reel.aura || 0, canvas };
}
/** Un testo come immagine trasparente a pieno schermo, identico al Reel già entrato (per Premiere). */
export function pieceImage(reel, T) {
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H; const c = canvas.getContext("2d"), st = lookOf(reel);
  if (reel.aura != null) auraWord(c);
  else for (const p of T.P) {
    c.save(); if (p.rot) { c.translate(p.cx, p.cy); c.rotate(p.rot); c.translate(-p.cx, -p.cy); }
    const q = { ...p, age: 99, out: T.on === false ? 0.8 : 1 }; if (T.on !== undefined) { q.key = T.on; if (!T.on && p.w.color) q.w = { ...p.w, color: null }; }
    drawWord(c, T.on !== undefined && ["smear", "glitch", "type", "wave"].includes(st.anim) ? { ...st, anim: "slide" } : st, q, 1000); c.restore();
  }
  return canvas;
}

// ── Movimenti e transizioni, per rifarli nei programmi di montaggio. Gli stessi conti di drawFrame e drawWord.
const FXT = { whip: 0.12, zoom: 0.2, spin: 0.24, glitch: 0.2, punch: 0.4, flash: 0.4 };
export const cutTime = (s) => FXT[s.fx] || 0;
/** Inquadratura di un pezzo dopo `since` secondi: { k ingrandimento, x, y in pixel, r gradi in senso orario }. */
export function camera(reel, s, since) {
  const I = reel.intensity ?? 0.7, dr = s.dr ?? 0.02, run = Math.min(1, since / Math.max(0.5, s.t1 - s.t0)), dir = hash(s.t0) > 0.5 ? 1 : -1; let x = s.dx * W, r = 0;
  let k = s.zoom * (dr >= 0 ? 1 + dr * run : 1 - dr * (1 - run)) + (s.fx === "punch" || s.fx === "flash" ? 0.1 * I * Math.exp(-since * 9) : 0);
  if (s.fx === "whip" && since < 0.12) { const p = 1 - since / 0.12; x += dir * p * 150; k *= 1 + p * 0.29; } // un po' più grande, se no si vede il bordo
  else if (s.fx === "zoom" && since < 0.2) k *= 1 + (1 - ease(since / 0.2)) * 0.45 * (0.5 + I);
  else if (s.fx === "spin" && since < 0.24) { const p = 1 - ease(since / 0.24); k *= 1 + p * 0.9; r = (dir * p * 90) / Math.PI; }
  else if (s.fx === "glitch" && since < 0.2) { const p = 1 - since / 0.2; x += (hash(Math.floor(since * 30) + s.t0) - 0.5) * 240 * p * I; k *= 1 + 0.24 * p * I; }
  return { k, x, y: s.dy * H, r };
}
/** Luce o colore sul taglio: { kind, d durata, o opacità iniziale }, o null. */
export function hit(reel, s) {
  if (s.fx === "flash" && !reel.calm) return reel.aura != null ? { kind: "flash", d: 0.1, o: 0.22 } : { kind: "flash", d: 0.12, o: 0.32 };
  if (reel.aura != null || reel.calm || !(s.t0 > 0)) return null;
  if (s.fx === "dip") return { kind: "dip", d: 0.2, o: 1 };
  if (s.fx === "wash") return { kind: "wash", d: 0.22, o: 1 };
  if (s.fx === "glitch") return { kind: "glitch", d: 0.2, o: 1 };
  return lookOf(reel).wash ? { kind: "wash", d: 0.18, o: 0.5 } : null;
}
export function hitImage(reel, kind) {
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H; const c = canvas.getContext("2d"), st = lookOf(reel);
  if (kind === "wash") { const g = c.createLinearGradient(0, 0, 0, H), [c1, c2] = st.wash ? st.neon : [st.keyColor, st.neon[1]]; g.addColorStop(0, rgba(c1, 0)); g.addColorStop(0.35, rgba(c1, 0.7)); g.addColorStop(0.7, rgba(c2, 0.6)); g.addColorStop(1, rgba(c2, 0)); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  else if (kind === "glitch") for (let k = 0; k < 7; k++) { c.fillStyle = k % 2 ? "rgba(255,20,70,0.45)" : "rgba(0,220,255,0.4)"; c.fillRect(0, hash(k * 3.3 + 1) * H, W, 40 + hash(k * 7.7) * 190); }
  else { c.fillStyle = kind === "flash" ? "#ffffff" : "#000000"; c.fillRect(0, 0, W, H); }
  return canvas;
}
/** Quanto dura l'entrata di un testo. */
export const enterTime = (T) => ({ smear: T.key ? 0.2 : 0.1, glitch: 0.3, bounce: 0.32, slide: 0.18, zoom: 0.2, pop: 0.28, wave: 1e9, box: 0.14, lit: 0.18, outline: T.key ? 0 : 0.18, type: 0.04 * [...T.rows[0][0].text].length })[T.anim] || 0;
/** Il testo durante l'entrata: { sx, sy, x, y in pixel, o opacità, w quanto se ne è scoperto da sinistra }. */
export function enter(T, age) {
  const m = { sx: 1, sy: 1, x: 0, y: 0, o: 1, w: 1 }, A = T.anim === "outline" ? (T.key || T.rows[0][0].hollow ? "" : "slide") : T.anim;
  if (A === "smear") { if (T.key) m.w = ease(age / 0.2); else { const p = ease(age / 0.1); m.sx = 1 + (1 - p) * 0.9; m.o = 0.4 + 0.6 * p; } }
  else if (A === "glitch") { const p = ease(age / 0.2); m.x = (hash(Math.floor(age * 30) * 5 + T.s) - 0.5) * 110 * (1 - p) + (T.key ? Math.sin(age * 70) * 6 * (1 - ease(age / 0.3)) : 0); m.y = (hash(Math.floor(age * 30) + T.s) - 0.5) * 30 * (1 - p); }
  else if (A === "bounce") { const p = age / 0.32; m.y = p < 1 ? -Math.abs(Math.cos(p * Math.PI * 1.5)) * 90 * (1 - p) : 0; }
  else if (A === "slide") { const p = ease(age / 0.18); m.o = p; m.y = (1 - p) * 120; }
  else if (A === "zoom") { const p = ease(age / 0.2); m.o = p; m.sx = m.sy = 2.2 - 1.2 * p; }
  else if (A === "pop") { const p = age / 0.16; m.sx = m.sy = p < 1 ? 0.7 + 0.42 * ease(p) : 1.12 - 0.12 * ease((age - 0.16) / 0.12); m.o = Math.min(1, age / 0.05 + 0.2); }
  else if (A === "box") { const p = ease(age / 0.14); m.o = Math.max(0, Math.min(1, (p - 0.6) / 0.3)); m.box = Math.max(0.02, p); }
  else if (A === "lit") m.sx = m.sy = 1 + 0.1 * (1 - ease(age / 0.18));
  else if (A === "wave") { const a = Math.min(1, age / 0.2); m.o = a; m.y = Math.sin((T.s + age) * 7) * 10 + (1 - a) * 40; }
  else if (A === "type") m.w = Math.min(1, (Math.floor(age / 0.04) + 1) / [...T.rows[0][0].text].length);
  return m;
}
