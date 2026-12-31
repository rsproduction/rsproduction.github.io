// REEL MAKER web — disegno di EFFETTI e VOLTI. Codice scritto da zero per REEL MAKER.
// Tre fasi per ogni fotogramma: 1) dietro la persona e colori  2) camera  3) davanti.
import { facesAt, mainAt } from "./people.js";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const out3 = (v) => 1 - Math.pow(1 - clamp(v), 3);
const back = (v) => { v = clamp(v) - 1; return 1 + 2.4 * v * v * v + 1.4 * v * v; };
const soft = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const lines = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);
const FAT = (px) => `900 ${px}px Archivo, "Arial Black", sans-serif`, TALL = (px) => `400 ${px}px Anton, Impact, sans-serif`, UI = (px, w = 600) => `${w} ${px}px -apple-system, "SF Pro Text", system-ui, sans-serif`;

/** Carattere più grande possibile perché il testo stia in w (e al massimo alto max). */
function fit(g, text, font, w, max) { g.font = font(100); const m = g.measureText(text).width || 1; return Math.min(max, (100 * w) / m); }
function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); }

const T = { k: "text", type: "text", label: "Testo" }, C = (d) => ({ k: "color", type: "color", label: "Colore", def: d });
const FORZA = (label, def) => ({ k: "force", type: "range", label, def });

/**
 * Ogni effetto: phase (back = dietro la persona, cam = camera, front = davanti), need (mask = ritaglio, face = volto), fields e draw/cam.
 * c = { g, W, H, k, src, t, age, left, on, f, cut(), o, beats }: on va da 0 a 1 con entrata e uscita morbide.
 */
export const FX = {
  parola: { name: "Parola dietro", ico: "Aa", phase: "back", need: "mask", fields: [{ ...T, def: "PAROLA" }, C("#ffffff")], draw(c) {
    const s = lines(c.o.text), g = c.g; if (!s.length) return;
    const sizes = s.map((x) => fit(g, x, TALL, c.W * 0.96, c.H * 0.34)), tot = sizes.reduce((a, b) => a + b * 0.98, 0);
    let y = clamp((c.f ? c.f.y + c.f.h * 0.35 : c.H * 0.32) - tot * 0.55, c.H * 0.04, c.H * 0.7);
    g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = c.o.color;
    s.forEach((x, i) => { const p = back((c.age - i * 0.08) / 0.35), z = sizes[i]; y += z * 0.98; g.save(); g.globalAlpha = clamp((c.age - i * 0.08) / 0.12) * clamp(c.left / 0.2); g.translate(c.W / 2, y - z * 0.4); g.scale(1.35 - 0.35 * p, 1.35 - 0.35 * p); g.font = TALL(z); g.fillText(x, 0, z * 0.4); g.restore(); });
  } },
  buio: { name: "Luci spente", ico: "🔦", phase: "back", need: "mask", fields: [FORZA("Quanto buio", 0.85)], draw(c) { c.g.fillStyle = `rgba(0,0,0,${c.o.force * c.on})`; c.g.fillRect(0, 0, c.W, c.H); } },
  neon: { name: "Contorno neon", ico: "⚡", phase: "back", need: "mask", fields: [C("#ff6a13")], draw(c) {
    const g = c.g, m = c.glow(c.o.color), beat = 0.75 + 0.25 * pulse(c); g.save();
    g.fillStyle = `rgba(0,0,0,${0.45 * c.on})`; g.fillRect(0, 0, c.W, c.H); // un po' di buio dietro, se no il neon non si vede
    for (const [b, a, d] of [[44, 1, 26], [14, 1, 12], [3, 1, 7]]) { g.globalAlpha = a * c.on * beat; g.filter = `blur(${b * c.k}px)`; for (let n = 0; n < 8; n++) g.drawImage(m, Math.cos(n * 0.785) * d * c.k, Math.sin(n * 0.785) * d * c.k); }
    g.restore();
  } },
  sfoca: { name: "Sfondo sfocato", ico: "◎", phase: "back", need: "mask", fields: [FORZA("Quanto sfocato", 0.5)], draw(c) { blurAll(c, (4 + 32 * c.o.force) * c.on * c.k); } },
  bianconero: { name: "Solo tu a colori", ico: "◐", phase: "back", need: "mask", fields: [], draw(c) { const g = c.g; g.save(); g.globalCompositeOperation = "saturation"; g.globalAlpha = c.on; g.fillStyle = "#808080"; g.fillRect(0, 0, c.W, c.H); g.restore(); } },
  colore: { name: "Sfondo pieno", ico: "■", phase: "back", need: "mask", fields: [C("#ff6a13")], draw(c) { const g = c.g, r = soft(c.age / 0.4) * Math.hypot(c.W, c.H), p = c.f ? [c.f.x + c.f.w / 2, c.f.y + c.f.h / 2] : [c.W / 2, c.H / 2]; g.save(); g.globalAlpha = clamp(c.left / 0.2); g.fillStyle = c.o.color; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); g.restore(); } },
  scia: { name: "Copie di te", ico: "≋", phase: "back", need: "mask", fields: [FORZA("Distanza", 0.5)], draw(c) {
    const g = c.g, m = c.cut(), d = (0.1 + 0.3 * c.o.force) * c.W * out3(c.age / 0.5) * clamp(c.left / 0.25);
    g.save(); for (const n of [3, 2, 1]) for (const s of [-1, 1]) { g.globalAlpha = (0.62 - n * 0.14) * c.on; g.drawImage(m, s * d * n * 0.62, 0, c.W, c.H); } g.restore();
  } },
  copertina: { name: "Copertina", ico: "▤", phase: "back", need: "mask", fields: [{ ...T, label: "Testata", def: "RAP" }, { k: "sub", type: "text", label: "Righe davanti", def: "ESCLUSIVA\nil nuovo singolo" }, C("#ffffff")], draw(c) {
    const g = c.g, s = lines(c.o.text)[0] || ""; if (!s) return; const z = fit(g, s, TALL, c.W * 0.92, c.H * 0.26);
    g.save(); g.globalAlpha = c.on; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = c.o.color; g.font = TALL(z); g.fillText(s, c.W / 2, c.H * 0.05 + z * 0.92 - (1 - out3(c.age / 0.4)) * z * 0.4); g.restore();
  }, over(c) {
    const g = c.g; let y = c.H * 0.6; g.save(); g.globalAlpha = c.on; g.textAlign = "left"; g.textBaseline = "top"; g.fillStyle = c.o.color; shade(g, c);
    lines(c.o.sub).forEach((x, i) => { const z = fit(g, x, i ? (p) => UI(p, 600) : FAT, c.W * 0.7, (i ? 38 : 60) * c.k); g.font = i ? UI(z, 600) : FAT(z); g.fillText(x, c.W * 0.06 - (1 - out3((c.age - 0.15 - i * 0.1) / 0.35)) * 60 * c.k, y); y += z * 1.25; }); g.restore();
  } },
  tono: { name: "Colore immagine", ico: "◑", phase: "back", fields: [{ k: "look", type: "pick", label: "Look", def: "notte", opts: { notte: "Notte", caldo: "Caldo", bn: "Bianco e nero", acido: "Acido", vhs: "VHS" } }, FORZA("Quanto", 0.8)], draw(c) {
    const g = c.g, a = c.o.force * c.on, lay = (op, col, al) => { g.globalCompositeOperation = op; g.globalAlpha = al * a; g.fillStyle = col; g.fillRect(0, 0, c.W, c.H); };
    g.save();
    if (c.o.look === "bn") { lay("saturation", "#808080", 1); lay("overlay", "#777777", 0.5); }
    if (c.o.look === "notte") { lay("multiply", "#6f86c9", 0.75); lay("overlay", "#20304f", 0.35); }
    if (c.o.look === "caldo") { lay("soft-light", "#ff9a3c", 0.7); lay("multiply", "#ffe9cf", 0.6); }
    if (c.o.look === "acido") { lay("overlay", "#7cff3a", 0.4); lay("soft-light", "#c000ff", 0.45); }
    if (c.o.look === "vhs") { lay("saturation", "#808080", 0.3); lay("soft-light", "#3a6bff", 0.35); g.globalCompositeOperation = "source-over"; g.globalAlpha = 0.16 * a; g.fillStyle = "#000"; for (let y = 0; y < c.H; y += 6 * c.k) g.fillRect(0, y, c.W, 2 * c.k); }
    g.restore();
  } },

  segui: { name: "Segui il viso", ico: "⌖", phase: "cam", need: "face", fields: [FORZA("Quanto vicino", 0.4)], cam(c) { return aim(c, 1 + (0.15 + 0.85 * c.o.force) * c.on); } },
  zoom: { name: "Zoom secco", ico: "⤢", phase: "cam", need: "face", fields: [FORZA("Quanto", 0.4)], cam(c) { return aim(c, 1 + (0.15 + 0.65 * c.o.force) * out3(c.age / 0.12) * (c.left < 0.08 ? 0 : 1)); } },
  spinta: { name: "Spinta lenta", ico: "→", phase: "cam", need: "face", fields: [FORZA("Quanto", 0.4)], cam(c) { return aim(c, 1 + (0.1 + 0.6 * c.o.force) * soft(c.age / c.dur)); } },
  battito: { name: "Zoom a tempo", ico: "♥", phase: "cam", need: "face", beat: true, fields: [FORZA("Quanto", 0.4)], cam(c) { return aim(c, 1 + (0.05 + 0.25 * c.o.force) * pulse(c) * c.on); } },
  scossa: { name: "Scossa a tempo", ico: "〰", phase: "cam", beat: true, fields: [FORZA("Quanto", 0.5)], cam(c) { const p = pulse(c) * c.on * c.o.force, f = Math.floor(c.t * 30); return { z: 1 + 0.08 * p, x: 0.5, y: 0.5, dx: (rnd(f) - 0.5) * 0.06 * p, dy: (rnd(f + 9) - 0.5) * 0.04 * p, split: 18 * p }; } },

  scritta: { name: "Titolo", ico: "T", phase: "front", fields: [{ ...T, def: "IL TITOLO\nqui sotto" }, C("#ffffff")], draw(c) {
    const g = c.g, s = lines(c.o.text); g.save(); g.textAlign = "center"; g.textBaseline = "middle"; let y = spot(c, s.length * 110 * c.k);
    s.forEach((x, i) => { const z = fit(g, x, FAT, c.W * 0.78, (i ? 62 : 92) * c.k), p = out3((c.age - i * 0.1) / 0.3), w = (g.font = FAT(z), g.measureText(x).width) + z * 0.7, h = z * 1.35; y += h / 2; g.globalAlpha = p * clamp(c.left / 0.2); g.fillStyle = i % 2 ? "#000" : c.o.color; round(g, c.W / 2 - w / 2, y - h / 2 + (1 - p) * 40 * c.k, w, h, z * 0.18); g.fill(); g.fillStyle = i % 2 ? c.o.color : ink(c.o.color); g.fillText(x, c.W / 2, y + z * 0.04 + (1 - p) * 40 * c.k); y += h / 2 + 8 * c.k; }); g.restore();
  } },
  timbro: { name: "Timbro", ico: "✹", phase: "front", fields: [{ ...T, def: "ORIGINALE" }, C("#ff2d2d")], draw(c) {
    const g = c.g, x = lines(c.o.text)[0] || ""; if (!x) return; const z = fit(g, x, FAT, c.W * 0.62, 130 * c.k), p = clamp(c.age / 0.14); g.save(); g.translate(c.W / 2, spot(c, z * 1.6) + z * 0.8); g.rotate(-0.14); const s = 2.6 - 1.6 * p * p; g.scale(s, s); g.globalAlpha = clamp(c.age / 0.08) * clamp(c.left / 0.15) * 0.95;
    g.font = FAT(z); g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(x).width + z * 0.7; g.strokeStyle = g.fillStyle = c.o.color; g.lineWidth = z * 0.09; round(g, -w / 2, -z * 0.75, w, z * 1.5, z * 0.16); g.stroke(); g.fillText(x, 0, z * 0.05); g.restore();
  } },
  numero: { name: "Contatore", ico: "123", phase: "front", fields: [{ k: "to", type: "text", label: "Numero vero da raggiungere", def: "1000" }, { ...T, label: "Scritta sotto", def: "ascolti" }, C("#ffffff")], draw(c) {
    const g = c.g, { n, dec, pre, post } = figure(c.o.to), say = (x) => pre + (n == null ? "" : x.toLocaleString("it-IT", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: true })) + post, v = say(n * out3(c.age / Math.min(1.6, c.dur * 0.6)));
    const full = say(n), z = fit(g, full, FAT, c.W * 0.74, 190 * c.k), y = spot(c, z * 1.5); g.save(); shade(g, c); g.globalAlpha = c.on; g.fillStyle = c.o.color; g.textAlign = "center"; g.textBaseline = "top"; g.font = FAT(z); g.fillText(v, c.W / 2, y); g.font = UI(46 * c.k, 700); g.fillText(c.o.text, c.W / 2, y + z * 1.05); g.restore();
  } },
  lista: { name: "Lista spuntata", ico: "☑", phase: "front", fields: [{ ...T, label: "Una voce per riga", def: "beat\ntesto\nvideo" }, C("#2ddf6b")], draw(c) {
    const g = c.g, s = lines(c.o.text).slice(0, 6), h = 84 * c.k, w = c.W * 0.66, H = s.length * h + 40 * c.k, x = (c.W - w) / 2, y = spot(c, H), p = out3(c.age / 0.35); g.save(); g.globalAlpha = p * clamp(c.left / 0.2); g.translate(0, (1 - p) * 50 * c.k); g.fillStyle = "rgba(18,18,20,.82)"; round(g, x, y, w, H, 34 * c.k); g.fill(); g.textBaseline = "middle"; g.textAlign = "left";
    s.forEach((t, i) => { const cy = y + 20 * c.k + h * (i + 0.5), q = back((c.age - 0.4 - (i * Math.min(0.7, (c.dur * 0.7) / s.length))) / 0.25), r = 22 * c.k, cx = x + 54 * c.k; g.lineWidth = 4 * c.k; g.strokeStyle = "#8a8a8e"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); if (q > 0 && c.age > 0.4) { g.fillStyle = c.o.color; g.beginPath(); g.arc(cx, cy, r * Math.max(0, q), 0, 7); g.fill(); g.strokeStyle = "#000"; g.lineWidth = 5 * c.k; g.beginPath(); g.moveTo(cx - r * 0.42 * q, cy); g.lineTo(cx - r * 0.08 * q, cy + r * 0.34 * q); g.lineTo(cx + r * 0.45 * q, cy - r * 0.32 * q); g.stroke(); } const z = fit(g, t, UI, w - 130 * c.k, 42 * c.k); g.font = UI(z); g.fillStyle = "#fff"; g.fillText(t, x + 98 * c.k, cy); }); g.restore();
  } },
  notifiche: { name: "Notifiche", ico: "💬", phase: "front", fields: [{ ...T, label: "Una notifica per riga", def: "Quando esce?\nQuesta è una hit" }, { k: "sub", type: "text", label: "Titolo", def: "Messaggio" }], draw(c) {
    const g = c.g, s = lines(c.o.text).slice(0, 4), w = c.W * 0.8, h = 128 * c.k, x = (c.W - w) / 2, gap = Math.min(0.6, (c.dur * 0.6) / Math.max(1, s.length)), y0 = spot(c, s.length * (h + 14 * c.k)); g.save(); g.textAlign = "left"; g.textBaseline = "alphabetic";
    s.forEach((t, i) => { const p = back((c.age - i * gap) / 0.35); if (c.age < i * gap) return; const y = y0 + i * (h + 14 * c.k) - (1 - p) * 60 * c.k; g.globalAlpha = clamp((c.age - i * gap) / 0.15) * clamp(c.left / 0.2); g.fillStyle = "rgba(240,240,245,.92)"; round(g, x, y, w, h, 34 * c.k); g.fill(); g.fillStyle = "#ff6a13"; round(g, x + 22 * c.k, y + 24 * c.k, 80 * c.k, 80 * c.k, 20 * c.k); g.fill(); g.fillStyle = "#000"; g.font = UI(32 * c.k, 700); g.fillText(lines(c.o.sub)[0] || "", x + 126 * c.k, y + 54 * c.k); const z = fit(g, t, (q) => UI(q, 400), w - 160 * c.k, 34 * c.k); g.font = UI(z, 400); g.fillText(t, x + 126 * c.k, y + 98 * c.k); }); g.restore();
  } },
  coriandoli: { name: "Coriandoli", ico: "🎉", phase: "front", fields: [FORZA("Quanti", 0.5)], draw(c) {
    const g = c.g, n = Math.round(80 + 320 * c.o.force), cols = ["#ff6a13", "#ffd400", "#2ddf6b", "#2f7bff", "#ff2d8a", "#fff"]; g.save(); g.globalAlpha = clamp(c.left / 0.3);
    for (let i = 0; i < n; i++) { const a = rnd(i) * Math.PI * 2, v = (0.5 + rnd(i + 0.3) * 1.3) * c.W, d = 1 - Math.exp(-c.age * 2.2), x = c.W / 2 + Math.cos(a) * v * d * 0.75, y = c.H * 0.36 + Math.sin(a) * v * d * 0.75 + 0.11 * c.H * c.age * c.age * (0.6 + rnd(i + 0.7)); if (y > c.H + 40) continue; g.save(); g.translate(x, y); g.rotate(c.age * (rnd(i + 0.5) * 12 - 6)); g.scale(1, Math.cos(c.age * 9 + i)); g.fillStyle = cols[i % cols.length]; const z = (18 + rnd(i + 0.9) * 22) * c.k; g.fillRect(-z / 2, -z / 4, z, z / 2); g.restore(); } g.restore();
  } },
  mirino: { name: "Mirino sul viso", ico: "⛶", phase: "front", need: "face", fields: [{ ...T, label: "Etichetta", def: "REC" }, C("#ff6a13")], draw(c) {
    if (!c.f) return; const g = c.g, z = 1.6 - 0.5 * out3(c.age / 0.3), w = c.f.w * z, h = c.f.h * z, x = c.f.x + c.f.w / 2 - w / 2, y = c.f.y + c.f.h / 2 - h / 2, l = w * 0.22; g.save(); g.globalAlpha = c.on; g.strokeStyle = c.o.color; g.lineWidth = 7 * c.k; g.beginPath();
    for (const [a, b, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(a + sx * l, b); g.lineTo(a, b); g.lineTo(a, b + sy * l); } g.stroke();
    if (c.o.text) { g.font = UI(32 * c.k, 700); const q = g.measureText(c.o.text).width + 26 * c.k; g.fillStyle = c.o.color; g.fillRect(x, y - 54 * c.k, q, 44 * c.k); g.fillStyle = ink(c.o.color); g.textBaseline = "middle"; g.fillText(c.o.text, x + 13 * c.k, y - 31 * c.k); } g.restore();
  } },
};

/** Cosa metto sui volti. */
export const FACES = {
  sfoca: { name: "Sfocato", ico: "◌" }, pixel: { name: "Pixel", ico: "▦" }, barra: { name: "Barra occhi", ico: "▬" }, emoji: { name: "Emoji", ico: "😎" },
  passamontagna: { name: "Passamontagna", ico: "🥷" }, robot: { name: "Robot", ico: "🤖" }, teschio: { name: "Teschio neon", ico: "💀" },
};

/** «1,5M», «100K», «+1.000 €»: il numero e quello che gli sta intorno. Punto e virgola sono delle migliaia solo davanti a tre cifre, mai dopo uno zero né con K e M («1,125M»). */
export function figure(s) {
  const m = /^(\D*?)(-?\d(?:[\d.,\s]*\d)?)([^]*)$/.exec(String(s ?? "").trim()); if (!m) return { n: null, dec: 0, pre: String(s ?? "").trim(), post: "" };
  let x = m[2].replace(/\s/g, ""); const a = x.lastIndexOf("."), b = x.lastIndexOf(",");
  if (a >= 0 && b >= 0) x = a > b ? x.replace(/,/g, "") : x.replace(/\./g, "").replace(",", ".");
  else if ((x.match(/[.,]/g) || []).length > 1 || (/^-?[1-9]\d{0,2}[.,]\d{3}$/.test(x) && !/^\s*([kmb]|mln|mld)(?![a-z])/i.test(m[3]))) x = x.replace(/[.,]/g, "");
  else x = x.replace(",", ".");
  return { n: parseFloat(x) || 0, dec: Math.min(3, (x.split(".")[1] || "").length), pre: m[1], post: m[3] };
}
function pulse(c) { let b = -9; for (const x of c.beats) { if (x > c.t) break; b = x; } return b < 0 ? 0 : Math.exp(-(c.t - b) * 7); }
const ink = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 140 ? "#000" : "#fff"; };
const shade = (g, c) => { g.shadowColor = "rgba(0,0,0,.65)"; g.shadowBlur = 22 * c.k; };
/** Dove mettere una scritta alta h senza coprire il viso, sopra la descrizione di Instagram. */
function spot(c, h) {
  const lo = c.H * (c.H > c.W ? 0.11 : 0.05), hi = c.H * (c.H > c.W ? 0.745 : 0.95), f = c.f; if (!f) return clamp(hi - h, lo, hi);
  const under = f.y + f.h * 1.08, over = f.y - h - 20 * c.k;
  if (under + h <= hi) return Math.max(under, hi - h - c.H * 0.08); if (over >= lo) return over; return Math.max(lo, hi - h);
}
function aim(c, z) { const f = c.f; return { z, x: f ? clamp((f.x + f.w / 2) / c.W) : 0.5, y: f ? clamp((f.y + f.h / 2) / c.H) : 0.42, face: true }; }
const blurAll = (c, px) => { if (px < 0.5) return; const g = c.g; g.save(); g.filter = `blur(${px}px)`; g.drawImage(c.copy(), -px, -px, c.W + 2 * px, c.H + 2 * px); g.restore(); };

const newC = () => document.createElement("canvas");
const fresh = (cv, w, h) => { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const g = cv.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.filter = "none"; g.clearRect(0, 0, w, h); return g; };

/** Safari vecchi non hanno ctx.filter: lì la sfocatura si fa rimpicciolendo e ingrandendo. */
const hasFilter = typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;

/** Un pittore per ogni uso (anteprima, esportazione): tiene le tele di appoggio. */
export class Painter {
  constructor(cutter) { this.cutter = cutter; for (const n of ["stage", "person", "tint", "tmp", "tiny"]) this[n] = newC(); }
  /** Libera subito la memoria delle tele: su iPhone non basta lasciarle andare. */
  free() { for (const n of ["stage", "person", "tint", "tmp", "tiny"]) this[n].width = this[n].height = 0; }

  /** plan = { fx: [{ id, a, b, o }], faces: { mode, emoji, all, off:Set } | null }. img è già grande W×H. */
  draw(g, img, t, W, H, plan, tracks, beats) {
    const act = (plan.fx || []).filter((e) => t >= e.a && t < e.b), k = Math.min(W, H) / 1080;
    const m = act.length ? mainAt(tracks, t) : null, f = m && { x: m.x * W, y: m.y * H, w: m.w * W, h: m.h * H, ang: m.ang };
    const S = fresh(this.stage, W, H); S.drawImage(img, 0, 0, W, H);
    let cutDone = false, self = this;
    const cut = () => { if (!cutDone && self.cutter) { cutDone = true; const p = fresh(self.person, W, H); p.imageSmoothingQuality = "high"; p.drawImage(self.cutter.mask(img, t), 0, 0, W, H); p.globalCompositeOperation = "source-in"; p.drawImage(img, 0, 0, W, H); } return self.person; };
    const ctxOf = (e, g) => { const age = t - e.a, left = e.b - t; return { g, W, H, k, t, age, left, dur: e.b - e.a, on: soft(age / 0.3) * soft(left / 0.25), f, o: e.o, beats, cut,
      copy: () => { const q = fresh(self.tmp, W, H); q.drawImage(g.canvas, 0, 0); return self.tmp; },
      glow: (col) => { cut(); const q = fresh(self.tint, W, H); q.drawImage(self.person, 0, 0); q.globalCompositeOperation = "source-in"; q.fillStyle = col; q.fillRect(0, 0, W, H); return self.tint; } }; };
    const by = (ph) => act.filter((e) => FX[e.id].phase === ph);

    // 1. dietro: prima i colori di tutta l'immagine, poi quello che sta dietro, poi la persona sopra
    const backs = by("back"), masked = backs.filter((e) => FX[e.id].need === "mask"), plain = backs.filter((e) => FX[e.id].need !== "mask");
    if (masked.length) { cut(); for (const e of masked) FX[e.id].draw(ctxOf(e, S)); S.drawImage(this.person, 0, 0); }
    for (const e of plain) FX[e.id].draw(ctxOf(e, S));

    if (plan.faces) this.cover(S, img, t, W, H, plan.faces, tracks, k);

    // 2. camera
    let cam = null; for (const e of by("cam")) { const q = FX[e.id].cam(ctxOf(e, S)); if (!cam) { cam = q; continue; } const p = cam.face ? cam : q; // il punto lo decide chi guarda il viso
      cam = { z: cam.z * q.z, x: p.x, y: p.y, face: p.face, dx: (cam.dx || 0) + (q.dx || 0), dy: (cam.dy || 0) + (q.dy || 0), split: Math.max(cam.split || 0, q.split || 0) }; }
    let ox = 0, oy = 0, z = 1;
    if (cam) { z = Math.max(1, cam.z); const w = W / z, h = H / z, tx = cam.face ? 0.5 : cam.x, ty = cam.face ? 0.42 : cam.y; const pull = cam.face ? soft((z - 1) / 0.25) : 1; ox = clamp((cam.x * W - w * tx) * pull + (W - w) * 0.5 * (1 - pull) + (cam.dx || 0) * W, 0, W - w); oy = clamp((cam.y * H - h * ty) * pull + (H - h) * 0.5 * (1 - pull) + (cam.dy || 0) * H, 0, H - h); }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.filter = "none"; g.imageSmoothingQuality = "high";
    g.drawImage(this.stage, ox, oy, W / z, H / z, 0, 0, W, H);
    if (cam?.split > 1) this.split(g, W, H, cam.split * k);

    // 3. davanti (il volto va spostato insieme alla camera)
    if (f) { f.x = (f.x - ox) * z; f.y = (f.y - oy) * z; f.w *= z; f.h *= z; }
    for (const e of act) { const F = FX[e.id]; if (F.phase === "front") F.draw(ctxOf(e, g)); if (F.over) F.over(ctxOf(e, g)); }
    g.restore();
  }

  /** Rosso e azzurro che si staccano. */
  split(g, W, H, d) {
    const q = fresh(this.tmp, W, H); q.drawImage(g.canvas, 0, 0);
    const one = (col, dx) => { const p = fresh(this.tint, W, H); p.drawImage(this.tmp, 0, 0); p.globalCompositeOperation = "multiply"; p.fillStyle = col; p.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter"; g.drawImage(this.tint, dx, 0); };
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H); one("#ff0000", -d); one("#00ffff", d); g.globalCompositeOperation = "source-over";
  }

  cover(g, img, t, W, H, o, tracks, k) {
    for (const { id, f } of facesAt(tracks, t)) {
      if (o.off.has(id)) continue;
      const cx = (f.x + f.w / 2) * W, cy = (f.y + f.h / 2) * H, w = f.w * W, h = f.h * H;
      if (o.mode === "sfoca" || o.mode === "pixel") this.hide(g, img, cx, cy, w * 1.12, h * 1.08, W, H, o.mode);
      else { g.save(); g.translate(cx, cy); g.rotate(f.ang); (MASKS[o.mode] || MASKS.emoji)(g, w, h, o, k, t); g.restore(); }
    }
  }

  /** Sfocatura che non si può togliere: il volto si riduce a pochi punti prima di ingrandirlo. */
  hide(g, img, cx, cy, w, h, W, H, mode) {
    const n = mode === "pixel" ? 8 : 5, m = Math.round((n * h) / w), x = cx - w / 2, y = cy - h / 2, q = fresh(this.tiny, n, m);
    q.imageSmoothingQuality = "high"; const sx = img.width / W, sy = img.height / H;
    q.drawImage(img, x * sx, y * sy, w * sx, h * sy, 0, 0, n, m);
    q.globalCompositeOperation = "destination-over"; q.fillStyle = "#777"; q.fillRect(0, 0, n, m); // volto a metà fuori dal bordo: niente buchi trasparenti
    g.save(); g.beginPath(); g.ellipse(cx, cy, w / 2, h / 2, 0, 0, 7); g.clip(); g.imageSmoothingEnabled = mode !== "pixel"; g.imageSmoothingQuality = "high"; g.drawImage(this.tiny, x, y, w, h); g.restore();
  }
}

// maschere disegnate: coprono il volto, non lo trasformano in quello di un'altra persona
const MASKS = {
  barra(g, w, h) { g.fillStyle = "#000"; g.fillRect(-w * 0.56, -h * 0.14, w * 1.12, h * 0.24); },
  emoji(g, w, h, o) { const z = Math.max(w, h) * 1.12; g.font = `${z}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000"; g.fillText(o.emoji || "😎", 0, z * 0.05); },
  passamontagna(g, w, h) {
    g.fillStyle = "#0d0d0f"; g.beginPath(); g.ellipse(0, 0, w * 0.6, h * 0.58, 0, 0, 7); g.fill();
    g.strokeStyle = "rgba(255,255,255,.07)"; g.lineWidth = w * 0.012; for (let i = -7; i <= 7; i++) { g.beginPath(); g.ellipse(0, 0, Math.abs(i) * w * 0.078 + 1, h * 0.56, 0, 0, 7); g.stroke(); }
    for (const s of [-1, 1]) { g.fillStyle = "#fff"; g.beginPath(); g.ellipse(s * w * 0.21, -h * 0.03, w * 0.13, h * 0.055, s * 0.12, 0, 7); g.fill(); g.fillStyle = "#111"; g.beginPath(); g.arc(s * w * 0.21, -h * 0.03, h * 0.042, 0, 7); g.fill(); }
    g.strokeStyle = "#ff6a13"; g.lineWidth = w * 0.03; g.beginPath(); g.ellipse(0, h * 0.24, w * 0.17, h * 0.05, 0, 0, 7); g.stroke();
  },
  robot(g, w, h, o, k, t) {
    const L = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); L.addColorStop(0, "#d9dde3"); L.addColorStop(0.5, "#8d949e"); L.addColorStop(1, "#4d535c");
    g.fillStyle = L; round(g, -w * 0.58, -h * 0.56, w * 1.16, h * 1.12, w * 0.3); g.fill(); g.fillStyle = "#0a0a0c"; round(g, -w * 0.47, -h * 0.2, w * 0.94, h * 0.27, w * 0.13); g.fill();
    g.save(); g.shadowColor = "#ff6a13"; g.shadowBlur = w * 0.12; g.fillStyle = "#ff6a13"; const p = Math.sin(t * 3) * w * 0.05; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * w * 0.2 + p, -h * 0.065, w * 0.07, 0, 7); g.fill(); } g.restore();
    g.fillStyle = "#1c1f24"; for (let i = -2; i <= 2; i++) { round(g, i * w * 0.12 - w * 0.035, h * 0.22, w * 0.07, h * 0.13, w * 0.02); g.fill(); }
  },
  teschio(g, w, h) {
    g.fillStyle = "#050507"; g.beginPath(); g.ellipse(0, 0, w * 0.6, h * 0.58, 0, 0, 7); g.fill();
    g.save(); g.shadowColor = "#39e6ff"; g.shadowBlur = w * 0.14; g.strokeStyle = "#c9f8ff"; g.lineWidth = w * 0.035; g.lineJoin = "round";
    g.beginPath(); g.moveTo(-w * 0.27, h * 0.2); g.bezierCurveTo(-w * 0.68, h * 0.05, -w * 0.5, -h * 0.5, 0, -h * 0.5); g.bezierCurveTo(w * 0.5, -h * 0.5, w * 0.68, h * 0.05, w * 0.27, h * 0.2); g.lineTo(w * 0.24, h * 0.44); g.lineTo(-w * 0.24, h * 0.44); g.closePath(); g.stroke();
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * w * 0.21, -h * 0.06, w * 0.13, h * 0.09, 0, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(0, h * 0.08); g.lineTo(-w * 0.06, h * 0.17); g.lineTo(w * 0.06, h * 0.17); g.closePath(); g.stroke(); g.beginPath(); for (let i = -2; i <= 2; i++) { g.moveTo(i * w * 0.085, h * 0.27); g.lineTo(i * w * 0.085, h * 0.42); } g.stroke(); g.restore();
  },
};

if (!hasFilter) { // ripiego per Safari senza ctx.filter
  const small = newC();
  const soften = (g, src, px, W, H) => { const n = Math.max(2, px * 0.7), q = fresh(small, Math.max(2, Math.round(W / n)), Math.max(2, Math.round(H / n))); q.imageSmoothingQuality = "high"; q.drawImage(src, 0, 0, small.width, small.height); g.imageSmoothingQuality = "high"; g.drawImage(small, 0, 0, W, H); };
  FX.sfoca.draw = (c) => { const px = (4 + 32 * c.o.force) * c.on * c.k; if (px > 0.5) soften(c.g, c.copy(), px, c.W, c.H); };
  FX.neon.draw = (c) => { const g = c.g, m = c.glow(c.o.color); g.save(); g.fillStyle = `rgba(0,0,0,${0.45 * c.on})`; g.fillRect(0, 0, c.W, c.H); for (const [b, d] of [[44, 26], [14, 12], [3, 7]]) { g.globalAlpha = c.on * (0.75 + 0.25 * pulse(c)); for (let n = 0; n < 8; n++) { g.save(); g.translate(Math.cos(n * 0.785) * d * c.k, Math.sin(n * 0.785) * d * c.k); soften(g, m, b * c.k, c.W, c.H); g.restore(); } } g.restore(); };
}

export const defaults = (id) => Object.fromEntries(FX[id].fields.map((f) => [f.k, f.def]));

/** «Fai tu»: una scelta di effetti sui colpi della musica, senza parole inventate. */
export function auto(dur, beats, strong, seed) {
  const pool = ["zoom", "neon", "battito", "scia", "buio", "spinta", "bianconero", "scossa", "sfoca", "segui"], out = [];
  let n = Math.floor(seed * 97), t = Math.min(0.6, dur * 0.1);
  const snap = (x) => { let b = x, d = 0.7; for (const y of strong.length ? strong : beats) if (Math.abs(y - x) < d) { d = Math.abs(y - x); b = y; } return b; };
  const list = beats.length ? pool : pool.filter((i) => !FX[i].beat);
  while (t < dur - 0.8 && out.length < 40) { const a = Math.max(0, snap(t)), len = 1.6 + rnd(n) * 1.6, b = Math.min(dur, Math.max(a + 0.8, snap(a + len))); n += 1 + Math.floor(rnd(n + 3) * 3); const id = list[n % list.length]; if (out[out.length - 1]?.id !== id) out.push({ id, a, b, o: defaults(id) }); t = b + 0.7 + rnd(n + 5) * 1.4; }
  return out;
}
