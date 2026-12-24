// REEL MAKER web — libreria testi: 2647 font Google (caricati solo quando servono), 2000 stili di testo, emoji.
// Gli stili si generano sempre uguali dal loro numero (t0…t1999): non serve scaricare niente oltre alla lista dei font.

export let FONTS = []; // [famiglia, categoria s/d/r/h/m, peso]
let ready = null;
export function loadFontList() {
  return (ready ||= fetch(new URL("./fonts.json", import.meta.url)).then((r) => r.json()).then((l) => (FONTS = l)).catch(() => (FONTS = [])));
}

// font caricati a richiesta, un <link> per famiglia+peso
const asked = new Map();
export function ensureFont(family, weight = 400, italic = false) {
  const k = family + ":" + weight + (italic ? ":i" : "");
  if (!asked.has(k)) {
    const l = document.createElement("link"); l.rel = "stylesheet";
    l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:${italic ? `ital,wght@1,${weight}` : `wght@${weight}`}&display=block`;
    document.head.append(l);
    asked.set(k, new Promise((ok) => { l.onload = ok; l.onerror = ok; }).then(() => document.fonts.load(`${italic ? "italic " : ""}${weight} 80px '${family}'`)).catch(() => {}));
  }
  return asked.get(k);
}

export const CATS = [["tutti", "Tutti"], ["rap", "Rap"], ["neon", "Neon"], ["glitch", "Glitch"], ["pop", "Pop"], ["mano", "Scritto a mano"], ["eleganti", "Eleganti"], ["box", "Box"], ["contorno", "Contorno"], ["retro", "Retrò"]];
export const ANIMS = ["pop", "smear", "glitch", "bounce", "type", "slide", "zoom", "box", "outline", "wave"];
const ANIM_NAME = { pop: "Pop", smear: "Neon", glitch: "Glitch", bounce: "Rimbalzo", type: "Macchina da scrivere", slide: "Scivola", zoom: "Zoom", box: "Box", outline: "Contorno", wave: "Onda" };
const PAL = [ // [colore, colore chiave, bagliore]
  ["#ffffff", "#ff6a13", "#ff6a13"], ["#ffffff", "#d7ff3e", "#9dff00"], ["#ffffff", "#ff2a6d", "#ff2a6d"], ["#ffffff", "#2ef3ff", "#2ef3ff"],
  ["#fff6d6", "#ffd400", "#ffb000"], ["#ffffff", "#b388ff", "#7c4dff"], ["#f2f2f2", "#ff3b3b", "#ff0000"], ["#ffffff", "#35ff7a", "#00e676"],
  ["#ffe8f2", "#ff5ac8", "#ff00aa"], ["#e9f3ff", "#6f9bff", "#2962ff"], ["#111111", "#ff6a13", "#ff6a13"], ["#fff3e0", "#ff8f00", "#ff6d00"],
  ["#ffffff", "#ffffff", "#ffffff"], ["#d8fff6", "#00ffd0", "#00bfa5"], ["#fdf1ff", "#e040fb", "#aa00ff"], ["#fffde7", "#c6ff00", "#aeea00"],
  ["#ffebee", "#ff1744", "#d50000"], ["#e0f7fa", "#18ffff", "#00b8d4"], ["#ffffff", "#ffab40", "#ff9100"], ["#fafafa", "#9e9e9e", "#616161"],
];
const BOX = ["#ff6a13", "#000000", "#ffffff", "#ff2a6d", "#ffd400", "#2ef3ff", "#7c4dff", "#00e676"];

// numero casuale fisso dal numero dello stile
const rnd = (n) => { let x = (n + 1) * 2654435761 >>> 0; return () => ((x = (x ^ (x << 13)) >>> 0, x = (x ^ (x >>> 17)) >>> 0, x = (x ^ (x << 5)) >>> 0) % 100000) / 100000; };

const cache = new Map();
// per gli stili pronti lascio fuori i Noto delle altre lingue (giapponese, devanagari…): restano nel catalogo font
let P_ = null; const pool = () => (P_ ||= FONTS.filter(([f]) => !/^Noto (Sans|Serif|Kufi|Naskh|Nastaliq|Rashi)? ?\S/.test(f) || /^Noto (Sans|Serif)( Display)?$/.test(f)));
/** Lo stile numero i (0…1999). Serve la lista dei font già caricata. */
export function preset(i) {
  if (cache.has(i)) return cache.get(i);
  if (!FONTS.length) return null;
  const r = rnd(i), anim = ANIMS[i % ANIMS.length], P = pool();
  // font: i primi 400 (i più usati) escono più spesso, poi tutto il catalogo
  const fi = r() < 0.45 ? Math.floor(r() * Math.min(400, P.length)) : Math.floor(r() * P.length);
  const [family, cat, weight] = P[fi], pal = PAL[Math.floor(r() * PAL.length)];
  const hand = cat === "h", upper = !hand && r() < 0.72;
  const size = hand ? 128 : cat === "d" ? 108 : 104;
  const st = {
    id: "t" + i, n: i + 1, name: `${family}${weight >= 700 ? " " + (weight >= 900 ? "Black" : "Bold") : ""}`, sub: ANIM_NAME[anim],
    font: family, weight, gfont: true, stretch: cat === "s" && upper && r() < 0.3 ? 1.18 : 1, size, keySize: 1.25 + r() * 0.35,
    y: [0.5, 0.56, 0.62, 0.7][Math.floor(r() * 4)], keyRate: 0.25, upper, color: pal[0], keyColor: pal[1], keyGlow: pal[2], neon: [pal[1], pal[2]],
    anim, box: anim === "box" ? BOX[Math.floor(r() * BOX.length)] : null, stroke: anim === "outline" || r() < 0.25 ? 4 + Math.floor(r() * 10) : 0, fcat: cat,
  };
  st.cats = ["tutti", anim === "smear" ? "neon" : anim === "glitch" ? "glitch" : anim === "pop" || anim === "bounce" || anim === "zoom" ? "pop" : anim === "box" ? "box" : anim === "outline" ? "contorno" : "rap"];
  if (cat === "h") st.cats.push("mano"); if (cat === "r") st.cats.push("eleganti"); if (cat === "d" && r() < 0.5) st.cats.push("retro"); if (cat === "m") st.cats.push("retro");
  if (st.box && st.box === st.color) st.color = st.box === "#ffffff" ? "#000000" : "#ffffff";
  cache.set(i, st); return st;
}
export const COUNT = 2000;

/** Stile con il font cambiato a mano (dal catalogo dei 2647 font). */
export function withFont(st, f) { return f ? { ...st, font: f[0], weight: f[2], gfont: true, italic: false, keyFont: null, name: f[0], stretch: 1 } : st; }

// ── EMOJI: tutte quelle del telefono (Unicode), raggruppate
const range = (a, b) => { const o = []; for (let c = a; c <= b; c++) { const s = String.fromCodePoint(c); if (/\p{Extended_Pictographic}/u.test(s) && /\p{Emoji_Presentation}/u.test(s)) o.push(s); } return o; };
function split(s) { try { return [...new Intl.Segmenter("it", { granularity: "grapheme" }).segment(s)].map((x) => x.segment); } catch { return [...s]; } }
export const EMOJI = [
  ["Top", split("🔥💯💫✨⚡️💥💸💰👑🖤❤️💔😈👿💀☠️🥶🥵😮‍💨🤑😎🫡🙏🏽💪🏽🤞🏽✌🏽👀🗣️🎤🎧🎶🎵🚀🌙⭐️🌟💎🔫🩸🍾🥂🏆🎯🌪️🌊🫠😤😭😂🤯")],
  ["Facce", range(0x1f600, 0x1f64f).concat(range(0x1f910, 0x1f92f), range(0x1f970, 0x1f97f), range(0x1fae0, 0x1faef))],
  ["Persone", range(0x1f440, 0x1f4af).concat(range(0x1f466, 0x1f487), range(0x1f9d0, 0x1f9ff))],
  ["Natura", range(0x1f330, 0x1f37f).concat(range(0x1f400, 0x1f43f), range(0x1f980, 0x1f9af))],
  ["Cose", range(0x1f380, 0x1f3ff).concat(range(0x1f4b0, 0x1f4ff), range(0x1f500, 0x1f5ff), range(0x1fa70, 0x1faff))],
  ["Viaggi", range(0x1f680, 0x1f6ff).concat(range(0x1f300, 0x1f32f))],
  ["Simboli", range(0x2600, 0x27bf).concat(range(0x1f7e0, 0x1f7f0), range(0x1f900, 0x1f90f))],
].map(([n, l]) => [n, [...new Set(l)]]);

// emoji automatiche sulle parole chiave (italiano e slang)
const AUTO = [[/^(core|ammore|vas[eo])/i, "❤️"], [/^(sord|denar|turnes)/i, "💸"], [/^(guaglion|uagli|fra(t|tm)|frà)/i, "🫂"], [/^(napul|vesuvi)/i, "🌋"], [/^(sole|'o sole)/i, "☀️"], [/^(o mare|mar)/i, "🌊"], [/^(ammacc|scugnizz)/i, "😈"], [/^(mamm|mammà)/i, "🙏🏽"], [/fuoc|fiamm|brucia|fire|hot/i, "🔥"], [/sold|cash|money|euro|para|grana|ricc/i, "💸"], [/cuor|amor|ti amo|love|bacio/i, "❤️"], [/cuore spezz|lacrim|pian|triste|sad/i, "💔"],
  [/morte|morto|dead|mort/i, "💀"], [/re\b|regina|king|queen|corona|boss/i, "👑"], [/notte|luna|night|moon/i, "🌙"], [/stell|star|sogn|dream/i, "✨"], [/diamant|ice|gioiell|oro|gold/i, "💎"],
  [/strad|street|quartier|blocco|zona|city|citt/i, "🏙️"], [/fumo|smoke|canna|weed/i, "💨"], [/freddo|ice|gel|cold/i, "🥶"], [/soldi|vincer|win|primo|campion/i, "🏆"], [/musica|beat|rap|flow|barre|mic/i, "🎤"],
  [/occhi|guard|vedo|eyes/i, "👀"], [/forza|forte|pal|strong/i, "💪🏽"], [/pace|peace/i, "✌🏽"], [/dio|prego|pray|bless/i, "🙏🏽"], [/vola|razzo|alto|sky|cielo/i, "🚀"], [/mare|onda|wave|ocean/i, "🌊"], [/cuore|heart/i, "🖤"]];
const KEYS = ["🔥", "💯", "💫", "⚡️", "😈", "👀", "🫡", "💥"];
/** Aggiunge un'emoji alle parole chiave (una ogni tanto): quella giusta se la parola la suggerisce. */
export function autoEmoji(words, seed = 1) {
  let k = 0;
  return words.map((w, i) => {
    if (w.emoji === false || /\p{Extended_Pictographic}/u.test(w.w)) return w;
    const hit = AUTO.find(([re]) => re.test(w.w));
    if (hit) return { ...w, w: `${w.w} ${hit[1]}` };
    if (w.key && (i + seed) % 3 === 0) return { ...w, w: `${w.w} ${KEYS[(k++ + seed) % KEYS.length]}` };
    return w;
  });
}
