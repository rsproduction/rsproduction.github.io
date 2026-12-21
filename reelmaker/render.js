// REEL MAKER web — disegna un fotogramma del Reel (1080x1920): immagine, colore, effetti sul beat, parole animate.
import { at } from "./director.js";
import { preset, withFont, ensureFont } from "./textlib.js";

export const W = 1080, H = 1920;
const ORANGE = "#ff6a13";

/** Stili presi dall'app: Urban Rap (la reference), Underground, Pulito. */
export const STYLES = {
  urban: { name: "Urban Rap", font: "Archivo", weight: 900, stretch: 1.28, size: 112, keySize: 1.5, y: 0.56, keyRate: 0.3, upper: true, color: "#ffffff", neon: ["#ff5a6e", "#6f9bff"], anim: "smear", sample: "PAROLE" },
  underground: { name: "Underground", font: "Dela Gothic One", weight: 400, stretch: 1.0, size: 104, keySize: 1.5, y: 0.55, keyRate: 0.25, upper: true, color: "#ffffff", keyFont: "Rubik Wet Paint", keyColor: "#d7ff3e", keyGlow: "#9dff00", anim: "glitch", sample: "GLITCH" },
  pulito: { name: "Pulito", font: "Anton", weight: 400, stretch: 1.0, size: 120, keySize: 1.3, y: 0.62, keyRate: 0.25, upper: true, color: "#ffffff", keyColor: ORANGE, anim: "pop", sample: "PULITO" },
};
/** Lo stile di un Reel: uno dei 3 dell'app, oppure uno dei 2000 (t0…t1999), con l'eventuale font scelto a mano. */
export function styleOf(id, font) {
  const base = STYLES[id] || (typeof id === "string" && id[0] === "t" && preset(+id.slice(1))) || STYLES.urban;
  return withFont(base, font);
}
export const styleName = (id) => (STYLES[id] || (typeof id === "string" && id[0] === "t" && preset(+id.slice(1))) || STYLES.urban).name;
/** Carica i font che servono a uno stile (i 2000 usano i font Google a richiesta). */
export async function fontsFor(id, font) {
  const st = styleOf(id, font); if (st.gfont) await ensureFont(st.font, st.weight);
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
  const { seg } = at(reel, t), st = styleOf(reel.style, reel.font), since = t - seg.t0;
  ctx.save();
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (img && iw) {
    // zoom "punch" che scende dopo il taglio, leggera deriva lenta
    const fxk = reel.intensity ?? 0.7;
    const kick = seg.fx === "punch" || seg.fx === "flash" ? 0.1 * fxk * Math.exp(-since * 9) : 0;
    const drift = 1 + 0.02 * Math.min(1, since / Math.max(0.5, seg.t1 - seg.t0));
    const z = seg.zoom * drift + kick;
    if (seg.fx === "whip" && since < 0.12) {
      // whip pan: copie scivolate e sfocate
      const p = 1 - since / 0.12, dir = hash(seg.t0) > 0.5 ? 1 : -1;
      for (let k = 0; k < 4; k++) drawCover(ctx, img, iw, ih, z, seg.dx, seg.dy, k ? 0.35 : 1, dir * p * (k * 70 + 40));
    } else {
      const look = reel.aura != null && t >= reel.aura - 0.001;
      if (look) ctx.filter = "contrast(1.12) saturate(0.88) brightness(0.98)";
      drawCover(ctx, img, iw, ih, z, seg.dx, seg.dy); ctx.filter = "none";
    }
  }
  if (reel.aura != null) { drawAura(ctx, reel, t, seg, since); ctx.restore(); return; }
  grade(ctx);
  // lampo bianco sui beat forti
  if (seg.fx === "flash" && !reel.calm && since < 0.12) { ctx.fillStyle = `rgba(255,255,255,${0.32 * (1 - since / 0.12)})`; ctx.fillRect(0, 0, W, H); }
  // onda di colore rosso/blu a cavallo del taglio (stile reference)
  if (reel.style === "urban" && !reel.calm && seg.t0 > 0 && since < 0.18) {
    const p = since / 0.18, g = ctx.createLinearGradient(0, H * (1 - p * 1.4), 0, H * (1.4 - p * 1.4));
    g.addColorStop(0, "rgba(255,40,70,0)"); g.addColorStop(0.5, `rgba(255,40,70,${0.35 * (1 - p)})`); g.addColorStop(1, `rgba(60,110,255,${0.3 * (1 - p)})`);
    ctx.globalCompositeOperation = "screen"; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
  }
  drawWords(ctx, reel, t, st);
  ctx.restore();
}

/** AURA EDITS: intro pulita, poi colore da edit + vignetta + bande nere; la scritta aura💫 al centro sempre. */
const BAND = 1240;
function drawAura(ctx, reel, t, seg, since) {
  if (t >= reel.aura - 0.001) {
    if (seg.fx === "flash" && since < 0.1) { ctx.fillStyle = `rgba(255,255,255,${0.22 * (1 - since / 0.1)})`; ctx.fillRect(0, 0, W, H); }
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.22, W / 2, H / 2, H * 0.62);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    const bh = (H - BAND) / 2; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh);
  }
  ctx.font = "700 68px -apple-system, 'SF Pro Display', 'Helvetica Neue', Arial, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
  ctx.shadowColor = "rgba(0,0,0,0.85)"; ctx.shadowBlur = 14; ctx.fillText("aura💫", W / 2, H / 2); ctx.shadowBlur = 0;
}

function grade(ctx) {
  ctx.fillStyle = "rgba(8,6,14,0.16)"; ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.25, W / 2, H * 0.5, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  const b = ctx.createLinearGradient(0, H * 0.55, 0, H);
  b.addColorStop(0, "rgba(0,0,0,0)"); b.addColorStop(1, "rgba(0,0,0,0.78)");
  ctx.fillStyle = b; ctx.fillRect(0, H * 0.55, W, H * 0.45);
}

/** La parola attiva: una alla volta, dalla sua entrata fino alla parola dopo. */
function current(reel, t) {
  const ws = reel.words;
  for (let i = ws.length - 1; i >= 0; i--) {
    const w = ws[i]; if (w.s > t) continue;
    const next = ws[i + 1], end = Math.min(next ? next.s : Infinity, Math.max(w.e + 0.35, w.s + 0.25));
    return t < end ? { w, i, age: t - w.s, left: end - t } : null;
  }
  return null;
}

function drawWords(ctx, reel, t, st) {
  const c = current(reel, t); if (!c) return;
  const { w, i, age, left } = c, key = w.key;
  const text = st.upper ? w.w.toLocaleUpperCase("it-IT") : w.w;
  const font = key && st.keyFont ? st.keyFont : st.font, weight = key && st.keyFont ? 400 : st.weight;
  let size = st.size * (key ? st.keySize : 1) * (w.scale || 1);
  ctx.font = `${weight} ${size}px '${font}'`;
  let tw = ctx.measureText(text).width * st.stretch;
  const max = W * 0.86; if (tw > max) { size *= max / tw; ctx.font = `${weight} ${size}px '${font}'`; tw = max; }
  const cx = W / 2, cy = H * (st.y + (w.dy || 0)), out = left < 0.06 ? left / 0.06 : 1;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";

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
  const col = w.color || (key ? st.keyColor : st.color), A = st.anim;
  const body = (fill = true) => () => {
    ctx.lineJoin = "round";
    if (st.stroke || A === "outline") { ctx.lineWidth = A === "outline" ? Math.max(5, st.stroke) : st.stroke * 2; ctx.strokeStyle = A === "outline" ? col : "rgba(0,0,0,0.9)"; if (A === "outline") { ctx.shadowColor = st.keyGlow; ctx.shadowBlur = key ? 30 : 0; } ctx.strokeText(text, 0, 0); ctx.shadowBlur = 0; }
    if (fill && A !== "outline") { ctx.fillStyle = col; ctx.shadowColor = key ? st.keyGlow : "rgba(0,0,0,0.6)"; ctx.shadowBlur = key ? 34 : 20; ctx.fillText(text, 0, 0); }
    if (A === "outline" && key) { ctx.fillStyle = col; ctx.globalAlpha *= 0.25; ctx.fillText(text, 0, 0); }
  };
  ctx.globalAlpha = out;
  if (A === "bounce") { const p = age / 0.32, y = p < 1 ? -Math.abs(Math.cos(p * Math.PI * 1.5)) * 90 * (1 - p) : 0; put(body(), 1, 1, 0, y); }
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
    ctx.fillStyle = key && st.box !== st.keyColor ? st.keyColor : st.box; ctx.beginPath();
    (ctx.roundRect ? ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 14) : ctx.rect(cx - bw / 2, cy - bh / 2, bw, bh)); ctx.fill();
    if (p > 0.6) { ctx.globalAlpha = out * Math.min(1, (p - 0.6) / 0.3); put(() => { ctx.fillStyle = w.color || (["#ffffff", "#ffd400", "#2ef3ff", "#00e676"].includes(st.box) ? "#000000" : "#ffffff"); ctx.fillText(text, 0, 0); }); }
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

/** La parola mostrata al tempo t, se il tocco (x,y in 0..1) cade sulla sua fascia. */
export function wordAt(reel, t, y) {
  const c = current(reel, t); if (!c) return null;
  const st = styleOf(reel.style, reel.font), cy = st.y + (c.w.dy || 0);
  return Math.abs(y - cy) < 0.09 ? c.i : null;
}

/** Fotogramma di prova per le schede degli stili. */
/** Anteprima viva dello stile sul fotogramma del tuo video: "Il tuo stile", in loop di 2,4 s (come nell'app). */
export function drawSample(ctx, style, t, poster, font, word) {
  const st = styleOf(style, font);
  const fake = { style, intensity: 0.7, segs: [{ t0: 0, t1: 99, zoom: 1.04 + 0.02 * t, dx: 0, dy: 0, fx: "none", src: 0, speed: 1, clip: 0 }],
    words: word ? [{ w: word, s: 0.05, e: 2.3, key: true }] : [{ w: "Il", s: 0.1, e: 0.4 }, { w: "tuo", s: 0.5, e: 0.8 }, { w: "stile", s: 0.9, e: 2.2, key: true }] };
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (poster) { const s = Math.max(W / poster.width, H / poster.height) * fake.segs[0].zoom; ctx.drawImage(poster, (W - poster.width * s) / 2, (H - poster.height * s) / 2, poster.width * s, poster.height * s); }
  else { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#1b1420"); g.addColorStop(1, "#05050a"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  grade(ctx);
  ctx.save(); drawWords(ctx, fake, t, { ...st, size: st.size * 1.25 }); ctx.restore();
}
