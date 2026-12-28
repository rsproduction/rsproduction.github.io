// REEL MAKER web — «Apri in…»: uno zip con il progetto per Final Cut, Premiere o After Effects, i video originali e il carattere.
import { Input, BlobSource, ALL_FORMATS } from "mediabunny";
import { W, H, pieces, overlay, camera, cutTime, hit, hitImage, enter, enterTime, tints } from "./render.js";
import { slice } from "./media.js";

const RATES = [[1001, 24000], [100, 2400], [100, 2500], [1001, 30000], [100, 3000], [100, 5000], [1001, 60000], [100, 6000]];
const rate = (fps) => RATES.reduce((b, r) => (Math.abs(r[1] / r[0] - fps) < Math.abs(b[1] / b[0] - fps) ? r : b));
/** Tempo in frazione, come lo vuole Final Cut: n fotogrammi, più la partenza del file. */
const T = (n, [a, b], [c, d] = [0, 1]) => { let x = BigInt(n) * BigInt(a) * BigInt(d) + BigInt(c) * BigInt(b), y = BigInt(b) * BigInt(d); const g = ((p, q) => { while (q) [p, q] = [q, p % q]; return p || 1n; })(x, y); x /= g; y /= g; return y === 1n ? `${x}s` : `${x}/${y}s`; };
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rgba = (hex, a = 1) => { const v = hex.replace("#", ""), h = v.length === 3 ? [...v].map((x) => x + x).join("") : v; return [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join(" ") + " " + a; };

/** Il timecode scritto nel file (Final Cut e molte camere non partono da zero): se nel progetto è diverso, i pezzi non si agganciano. */
async function timecode(file) {
  try {
    const rd = async (a, n) => new DataView(await file.slice(a, a + n).arrayBuffer()), kids = async (a, b) => { const o = []; while (a + 8 <= b) { const v = await rd(a, 16); let n = v.getUint32(0), h = 8; const t = String.fromCharCode(v.getUint8(4), v.getUint8(5), v.getUint8(6), v.getUint8(7)); if (n === 1) { n = Number(v.getBigUint64(8)); h = 16; } if (n === 0) n = b - a; if (n < h) break; o.push({ t, a: a + h, b: a + n }); a += n; } return o; };
    const go = async (x, ...path) => { for (const p of path) { x = x && (await kids(x.a, x.b)).find((k) => k.t === p); } return x; };
    const moov = (await kids(0, file.size)).find((x) => x.t === "moov"); if (!moov) return [0, 1];
    for (const trak of (await kids(moov.a, moov.b)).filter((x) => x.t === "trak")) {
      const stbl = await go(trak, "mdia", "minf", "stbl"), sd = await go(stbl, "stsd"); if (!sd) continue;
      const v = await rd(sd.a, 50); if (v.getUint32(12) !== 0x746d6364) continue; // 'tmcd'
      const scale = v.getUint32(32), dur = v.getUint32(36), co = (await go(stbl, "stco")) || (await go(stbl, "co64")), c = await rd(co.a, 16), at = co.t === "co64" ? Number(c.getBigUint64(8)) : c.getUint32(8);
      const n = (await rd(at, 4)).getUint32(0); return scale && dur ? [n * dur, scale] : [0, 1];
    }
  } catch { /* senza timecode si parte da zero */ }
  return [0, 1];
}
async function facts(file, fps) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }), v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
  if (!v) throw new Error("Nel file non c'è video.");
  const f = fps || (await v.computePacketStats(120)).averagePacketRate, c = await v.getColorSpace().catch(() => ({})), tr = c?.transfer;
  return { w: v.displayWidth, h: v.displayHeight, fd: rate(f), dur: await v.computeDuration(), tc: await timecode(file), ch: a ? a.numberOfChannels : 0, sr: a ? a.sampleRate : 0,
    space: tr === "hlg" ? "9-18-9 (Rec. 2020 HLG)" : tr === "pq" ? "9-16-9 (Rec. 2020 PQ)" : "1-1-1 (Rec. 709)" };
}
/** I titoli di Final Cut sono disegnati su un quadro alto 1080 e poi ingranditi: grandezze e posizioni vanno riportate lì. */
const PT = 1080 / H;
export const FACE = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };
/** Il carattere come file da installare (gli stessi di Google Fonts). Se non si trova, il progetto si apre lo stesso. */
async function fontFile(f) {
  const face = FACE[f.weight] + (f.italic ? "_Italic" : ""), pas = f.font.split(/\s+/).map((x) => x[0].toUpperCase() + x.slice(1)).join("");
  try { const r = await fetch(`https://cdn.jsdelivr.net/npm/@expo-google-fonts/${f.font.toLowerCase().replace(/\s+/g, "-")}/${f.weight}${face.replace(/^[A-Za-z]+/, FACE[f.weight])}/${pas}_${f.weight}${face}.ttf`); if (r.ok) return { name: `${f.font} ${FACE[f.weight]}${f.italic ? " Italic" : ""}.ttf`, data: await r.blob() }; } catch { /* senza rete */ }
  return null;
}
function wav(buf) {
  const n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0), o = new DataView(new ArrayBuffer(44 + n * 4)), s = (p, t) => [...t].forEach((c, i) => o.setUint8(p + i, c.charCodeAt(0)));
  s(0, "RIFF"); o.setUint32(4, 36 + n * 4, true); s(8, "WAVEfmt "); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 2, true); o.setUint32(24, buf.sampleRate, true); o.setUint32(28, buf.sampleRate * 4, true); o.setUint16(32, 4, true); o.setUint16(34, 16, true); s(36, "data"); o.setUint32(40, n * 4, true);
  const q = (v) => Math.max(-1, Math.min(1, v)) * 32767; for (let i = 0; i < n; i++) { o.setInt16(44 + i * 4, q(L[i]), true); o.setInt16(46 + i * 4, q(R[i]), true); }
  return new Blob([o], { type: "audio/wav" });
}

const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
/** Zip senza compressione: i video restano dove sono, in memoria passano a pezzetti. */
async function zip(list, onProgress, signal) {
  const total = list.reduce((a, x) => a + x.data.size, 0); if (total > 4e9) throw new Error("Il video è troppo grande per il progetto: massimo 4 GB.");
  const parts = [], dir = []; let at = 0, done = 0; const now = new Date(), tm = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const { name, data } of list) {
    let c = 0xffffffff; for (let a = 0; a < data.size; a += 4194304) { if (signal?.aborted) throw new DOMException("Annullato", "AbortError"); const b = new Uint8Array(await data.slice(a, a + 4194304).arrayBuffer()); for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); onProgress((done += b.length) / total); }
    c = (c ^ 0xffffffff) >>> 0; const nm = new TextEncoder().encode(name), h = new DataView(new ArrayBuffer(30)), d = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true);
    for (const [v, o] of [[h, 4], [d, 6]]) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 6, tm, true); v.setUint16(o + 8, dt, true); v.setUint32(o + 10, c, true); v.setUint32(o + 14, data.size, true); v.setUint32(o + 18, data.size, true); v.setUint16(o + 22, nm.length, true); }
    d.setUint32(42, at, true); parts.push(h.buffer, nm, data); dir.push(d.buffer, nm); at += 30 + nm.length + data.size;
  }
  const size = dir.reduce((a, x) => a + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, list.length, true); e.setUint16(10, list.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...parts, ...dir, e.buffer], { type: "application/zip" });
}

export const png = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => { canvas.width = canvas.height = 0; b ? ok(b) : no(new Error("Immagine non riuscita.")); }, "image/png"));
/** Il Reel in fotogrammi, uguale per tutti i programmi: file, tagli, titoli, ombre e canzone. */
export async function layoutOf(reel, files, audio, app) {
  const used = [...new Set(reel.segs.map((s) => s.clip))], A = {}; for (const c of used) A[c] = await facts(files[c], reel.whole ? reel.fps : 0);
  // fotogrammi al secondo: quelli delle clip se sono tutte uguali (i 50 e 60 li dimezzo), se no 30
  let f0 = reel.fps || 30; if (!reel.whole) { const R = used.map((c) => A[c].fd[1] / A[c].fd[0]); f0 = R.every((x) => Math.abs(x - R[0]) < 0.01) ? R[0] : 30; if (f0 > 31) f0 /= 2; }
  const fd = rate(f0), sec = fd[0] / fd[1], F = (t) => Math.round(t / sec), media = [], names = new Set();
  // un codice diverso a ogni progetto: nella stessa libreria Final Cut scambia i file che si chiamano uguale
  const code = Math.random().toString(36).slice(2, 6), own = (n) => unique(n.replace(/(\.\w+)$/, ` ${code}$1`));
  const unique = (n) => { n = n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/^\.+/, "") || "video.mov"; const [, a, e] = n.match(/^(.*?)(\.[^.]*)?$/); let k = 1, x = n; while (names.has(x.toLowerCase())) x = `${a} ${++k}${e || ""}`; names.add(x.toLowerCase()); return x; };
  for (const c of used) { const x = A[c]; x.n = Math.floor((x.dur * x.fd[1]) / x.fd[0] + 0.01); x.name = unique(files[c].name || `clip ${c + 1}.mov`); x.at = x.tc[0] / x.tc[1]; media.push({ name: x.name, data: files[c] }); }
  let total = F(reel.dur); if (reel.whole) total = Math.min(total, Math.floor((A[reel.segs[0].clip].n * A[reel.segs[0].clip].fd[0]) / A[reel.segs[0].clip].fd[1] / sec + 1e-6));
  let song = null; if (!reel.whole) { const b = reel.audio || slice(audio, reel.a, reel.b); song = { name: own("canzone.wav"), len: b.length, sr: b.sampleRate }; media.push({ name: song.name, data: wav(b) }); }
  let shade = null; const o = overlay(reel); if (o && F(o.from) < total) { shade = { name: own("ombre e bande.png"), a: F(o.from) }; media.push({ name: shade.name, data: await png(o.canvas) }); }
  const cuts = []; reel.segs.forEach((s, i) => {
    const a = F(s.t0), z = i === reel.segs.length - 1 ? total : F(s.t1); if (z <= a || a >= total) return; const x = A[s.clip], sp = s.speed || 1, full = Math.round(x.n / sp);
    // l'inizio del pezzo sta sui fotogrammi del progetto: se no Final Cut avvisa che i titoli sono fuori griglia
    const B = Math.max(Math.ceil(x.at / sec - 1e-6), Math.round((x.at + Math.max(0, s.src) / sp) / sec));
    // un pezzo non può essere più lungo del suo video: il fotogramma che avanza lo lascio vuoto
    const room = Math.floor((x.at + (full * x.fd[0]) / x.fd[1]) / sec - B + 1e-6);
    cuts.push({ s, x, a, z, B, full, sp, len: Math.max(1, Math.min(z - a, room)), dr: s.dr ?? 0.02 });
  });
  // inquadratura fotogramma per fotogramma durante la transizione, poi fino alla fine del pezzo
  for (const c of cuts) { const n = Math.min(c.len, Math.ceil(cutTime(c.s) / sec - 1e-6)), fs = [...Array(n + 1).keys()]; if (c.len > n) fs.push(c.len); c.keys = fs.map((f) => ({ f, ...camera(reel, c.s, f * sec) })); }
  // luci e colori sui tagli, e tinta di tutto il Reel
  const over = [], pics = {}, pic = async (k, make) => { if (!pics[k]) { pics[k] = own(k + ".png"); media.push({ name: pics[k], data: await png(make()) }); } return pics[k]; };
  const flat = (c) => () => { const v = document.createElement("canvas"); v.width = W; v.height = H; const g = v.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, W, H); return v; };
  for (const c of cuts) {
    const h = hit(reel, c.s); if (!h) continue; const n = Math.max(1, Math.min(c.z - c.a, Math.ceil(h.d / sec - 1e-6)));
    over.push({ name: await pic({ flash: "lampo", dip: "nero", wash: "onda di colore", glitch: "strisce" }[h.kind], () => hitImage(reel, h.kind)), kind: h.kind, a: c.a, z: c.a + n, blend: h.kind === "wash" || h.kind === "glitch" ? "screen" : null,
      keys: [...Array(n + 1).keys()].map((f) => { const p = Math.min(1, (f * sec) / h.d); return { f, o: h.o * (1 - p), y: h.kind === "wash" ? (0.5 - 1.2 * p) * H : h.kind === "glitch" ? (f % 2 ? 90 : -90) * (1 - p) : 0, x: 0 }; }) });
  }
  const tint = []; if (app !== "ae") for (const [i, [m, c, o]] of tints(reel).entries()) if (m !== "saturation") tint.push({ name: await pic(`colore ${i + 1}`, flat(c)), blend: m, o });
  const L = pieces(reel).map((t) => ({ ...t, a: Math.max(0, F(t.s)), z: Math.min(total, F(t.e)), txt: t.rows.map((R) => R.map((w) => w.text).join(" ")).join(" ") })).filter((t) => t.a < total), fonts = new Map();
  L.forEach((t, i) => {
    const nx = L.slice(i + 1).find((q) => q.lane === t.lane); t.z = Math.max(t.a + 1, nx ? Math.min(t.z, nx.a) : t.z);
    const d = enterTime(t), len = t.z - t.a, n = Math.min(len, Math.ceil(d / sec - 1e-6)), step = d > 1e8 ? 3 : 1; t.keys = []; if (n) for (let f = 0; f <= n; f += step) t.keys.push({ f, ...enter(t, f * sec) });
    if (n && n < len) t.keys[t.keys.length - 1] = { ...t.keys[t.keys.length - 1], ...(d > 1e8 ? {} : enter(t, 1e3)) }; // l'ultima chiave è il testo fermo
    t.rows.flat().forEach((w) => { if (!w.own) fonts.set(`${w.font}|${w.weight}|${w.italic}`, w); });
  });
  if (app === "fcp") for (const [i, t] of L.entries()) if (t.box) { const b = t.box, v = document.createElement("canvas"); v.width = W; v.height = H; const g = v.getContext("2d"); g.fillStyle = b.color; g.beginPath(); const R = [t.cx - b.w / 2, t.cy - b.h / 2, b.w, b.h]; if (g.roundRect) g.roundRect(...R, 14); else g.rect(...R); g.fill(); t.boxPic = own(`etichetta ${i + 1}.png`); media.push({ name: t.boxPic, data: await png(v) }); }
  return { over, tint, A: used.map((c) => A[c]), fd, sec, total, song, shade, cuts, L, fonts: [...fonts.values()], media, own };
}

const BLEND = { multiply: 4, screen: 10, overlay: 14, "soft-light": 15 }; // i numeri dei metodi di fusione di Final Cut
/** Codice del file per Final Cut: stesso file stesso codice, file diversi codici diversi. */
const uidOf = (P, name) => { const f = P.media.find((m) => m.name === name).data, s = `${name}|${f.size}|${f.lastModified || 0}`; let o = ""; for (let k = 0; k < 4; k++) { let h = 2166136261 ^ (k * 0x9e3779b1); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); o += ((h ^ (h >>> 13)) >>> 0).toString(16).padStart(8, "0"); } return o.toUpperCase(); };
/** Final Cut Pro: titoli veri, con entrate e transizioni come fotogrammi chiave. */
async function fcpxml(reel, P, name) {
  const { fd, total, L, media } = P; let res = `<format id="r1" frameDuration="${T(1, fd)}" width="${W}" height="${H}" colorSpace="1-1-1 (Rec. 709)"/>`, id = 1, ts = 0, song = null;
  for (const x of P.A) {
    const f = `r${++id}`; x.id = `r${++id}`;
    res += `<format id="${f}" frameDuration="${T(1, x.fd)}" width="${x.w}" height="${x.h}" colorSpace="${x.space}"/><asset id="${x.id}" name="${esc(x.name)}" uid="${uidOf(P, x.name)}" start="${T(0, x.fd, x.tc)}" duration="${T(x.n, x.fd)}" hasVideo="1" format="${f}" videoSources="1"${x.ch ? ` hasAudio="1" audioSources="1" audioChannels="${x.ch}" audioRate="${x.sr}"` : ""}><media-rep kind="original-media" src="./${encodeURIComponent(x.name)}"/></asset>`;
  }
  if (P.song) { song = `r${++id}`; res += `<asset id="${song}" name="canzone" uid="${uidOf(P, P.song.name)}" start="0s" duration="${P.song.len}/${P.song.sr}s" hasAudio="1" audioSources="1" audioChannels="2" audioRate="${P.song.sr}"><media-rep kind="original-media" src="./${encodeURIComponent(P.song.name)}"/></asset>`; }
  const img = {}, still = (n) => { if (!img[n]) { if (!img.f) { img.f = `r${++id}`; res += `<format id="${img.f}" name="FFVideoFormatRateUndefined" width="${W}" height="${H}" colorSpace="1-13-1"/>`; } img[n] = `r${++id}`; res += `<asset id="${img[n]}" name="${esc(n.replace(/\.png$/, ""))}" uid="${uidOf(P, n)}" start="0s" duration="0s" hasVideo="1" format="${img.f}" videoSources="1"><media-rep kind="original-media" src="./${encodeURIComponent(n)}"/></asset>`; } return img[n]; };
  // livelli dal basso: tinte, luci sui tagli, ombre e bande, testi (ognuno con la sua etichetta sotto)
  const nT = P.tint.length, onTop = [
    ...P.tint.map((t, i) => ({ ...t, lane: 1 + i, a: 0, z: total, keys: null })), ...P.over.map((o) => ({ ...o, lane: nT + 1 })),
    ...(P.shade ? [{ name: P.shade.name, lane: nT + 2, a: P.shade.a, z: total, keys: null }] : []),
    ...L.filter((t) => t.boxPic).map((t) => ({ name: t.boxPic, lane: nT + 3 + t.lane * 2, a: t.a, z: t.z, box: t }))];
  onTop.forEach((o) => still(o.name));
  const pos = (x, y) => `${((x / H) * 100).toFixed(3)} ${((-y / H) * 100).toFixed(3)}`, anim = (name, ks, v, t0) => `<param name="${name}"><keyframeAnimation>${ks.map((k) => `<keyframe time="${t0(k.f)}" value="${v(k)}" curve="linear"/>`).join("")}</keyframeAnimation></param>`;
  const pin = (o, at) => {
    const t0 = (f) => T(f, fd), ks = o.keys; let mv = "", bl = o.blend ? ` mode="${BLEND[o.blend]}"` : "";
    if (o.box) { const t = o.box, c = pos(t.cx - W / 2, t.cy - H / 2); mv = `<adjust-transform position="${c}" anchor="${c}" rotation="${((-t.rot * 180) / Math.PI).toFixed(3)}">${t.keys.length ? anim("scale", t.keys, (k) => `${(k.box ?? 1).toFixed(4)} 1`, t0) : ""}</adjust-transform>`; }
    else if (ks?.some((k) => k.x || k.y)) mv = `<adjust-transform>${anim("position", ks, (k) => pos(k.x, k.y), t0)}</adjust-transform>`;
    if (ks) bl = `<adjust-blend${bl}>${anim("amount", ks, (k) => k.o.toFixed(4), t0)}</adjust-blend>`; else if (bl || o.o != null) bl = `<adjust-blend amount="${o.o ?? 1}"${bl}/>`;
    return `<video ref="${img[o.name]}" lane="${o.lane}" name="${esc(o.name.replace(/\.png$/, ""))}" offset="${at}" start="0s" duration="${T(o.z - o.a, fd)}">${mv}${bl}</video>`;
  };
  const fx = `r${++id}`; res += `<effect id="${fx}" name="Basic Title" uid=".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"/>`;
  // l'entrata del testo, attorno al suo centro
  const move = (t) => {
    const ks = t.keys, t0 = (f) => { const [n, d] = T(f, fd).slice(0, -1).split("/"); return d ? `${+n + 3600 * d}/${d}s` : `${+n + 3600}s`; }, some = (f) => ks.some(f), c = pos(t.cx - W / 2, t.cy - H / 2); let o = "";
    if (some((k) => k.w < 1)) { const w = Math.max(...t.P.map((p) => p.tw)) / t.wide + 80, x0 = t.cx - w / 2; o += `<adjust-crop mode="trim"><trim-rect>${anim("right", ks, (k) => (((W - x0 - w * k.w) / H) * 100).toFixed(3), t0)}</trim-rect></adjust-crop>`; }
    const sc = some((k) => k.sx !== 1 || k.sy !== 1), mv = some((k) => k.x || k.y);
    if (sc || mv || t.rot || t.wide !== 1) o += `<adjust-transform position="${c}" scale="${t.wide} 1" anchor="${c}" rotation="${((-t.rot * 180) / Math.PI).toFixed(3)}">${mv ? anim("position", ks, (k) => pos(t.cx - W / 2 + k.x, t.cy - H / 2 + k.y), t0) : ""}${sc ? anim("scale", ks, (k) => `${(k.sx * t.wide).toFixed(4)} ${k.sy.toFixed(4)}`, t0) : ""}</adjust-transform>`;
    if (some((k) => k.o < 1)) o += `<adjust-blend>${anim("amount", ks, (k) => k.o.toFixed(4), t0)}</adjust-blend>`; else if (t.on === false) o += `<adjust-blend amount="0.8"/>`;
    return o;
  };
  const title = (t, off) => {
    // parole uguali = un blocco solo: in Final Cut la frase si cambia tutta insieme
    const defs = [], runs = [], sig = (w) => [w.font, w.weight, w.italic, w.color, w.stroke, w.hollow, w.glow, (w.size * PT).toFixed(1)].join("|");
    t.rows.forEach((R, ri) => R.forEach((w, q) => { const x = w.text + (q < R.length - 1 ? " " : ri < t.rows.length - 1 ? "\n" : ""), l = runs[runs.length - 1]; if (l && l.sig === sig(w)) l.x += x; else runs.push({ sig: sig(w), w, x }); }));
    const body = runs.map(({ w, x }) => {
      const st = `ts${++ts}`, k = w.size * PT;
      defs.push(`<text-style-def id="${st}"><text-style font="${esc(w.font)}" fontSize="${k.toFixed(1)}" fontFace="${FACE[w.weight] === "Regular" && w.italic ? "Italic" : FACE[w.weight] + (w.italic ? " Italic" : "")}" fontColor="${rgba(w.color, w.hollow ? 0 : 1)}"${w.stroke ? ` strokeColor="${w.hollow ? rgba(w.color) : "0 0 0 0.9"}" strokeWidth="${((w.hollow ? 1 : -1) * w.stroke * PT).toFixed(1)}"` : ""} ${w.glow ? `shadowColor="${rgba(w.glow)}" shadowOffset="0 315" shadowBlurRadius="${(24 * PT).toFixed(1)}"` : t.box ? "" : `shadowColor="0 0 0 0.85" shadowOffset="${(k * 0.08).toFixed(1)} 315" shadowBlurRadius="${(k * 0.1).toFixed(1)}"`} alignment="center"/></text-style-def>`);
      return `<text-style ref="${st}">${esc(x)}</text-style>`;
    }).join("");
    return `<title ref="${fx}" lane="${nT + 4 + t.lane * 2}" offset="${off}" name="${esc(t.txt)}" start="3600s" duration="${T(t.z - t.a, fd)}" role="titles.titles-1"><param name="Position" key="9999/999166631/999166633/1/100/101" value="${((t.cx - W / 2) * PT).toFixed(1)} ${((H / 2 - t.cy - t.drop) * PT).toFixed(1)}"/><param name="Flatten" key="9999/999166631/999166633/2/351" value="1"/><param name="Alignment" key="9999/999166631/999166633/2/354/999169573/401" value="1 (Center)"/><text>${body}</text>${defs.join("")}${move(t)}</title>`;
  };
  let spine = "";
  P.cuts.forEach(({ x, a, z, B, full, sp, len, keys }, i) => {
    // Final Cut adatta la clip allo schermo: la ingrandisco finché lo riempie. L'audio delle clip resta, ma muto: si sente la canzone
    const base = (k) => T(B + k, fd), fill = Math.max(W / x.w, H / x.h) / Math.min(W / x.w, H / x.h), last = i === P.cuts.length - 1, q = keys[0], still1 = keys.every((k) => k.k === q.k && k.x === q.x && !k.r), sc = (k) => `${(fill * k.k).toFixed(4)} ${(fill * k.k).toFixed(4)}`;
    spine += `<asset-clip ref="${x.id}" name="${esc(x.name)}" offset="${T(a, fd)}" start="${base(0)}" duration="${T(len, fd)}"${reel.whole ? ' audioRole="dialogue"' : ""} tcFormat="NDF">`
      + (sp !== 1 ? `<timeMap><timept time="${T(0, x.fd, x.tc)}" value="${T(0, x.fd, x.tc)}" interp="linear"/><timept time="${T(full, x.fd, x.tc)}" value="${T(x.n, x.fd, x.tc)}" interp="linear"/></timeMap>` : "")
      + (still1 ? (Math.abs(fill * q.k - 1) < 0.0005 && !q.x && !q.y ? "" : `<adjust-transform position="${pos(q.x, q.y)}" scale="${sc(q)}"/>`)
        : `<adjust-transform position="${pos(q.x, q.y)}" scale="${sc(q)}">${keys.some((k) => k.x !== q.x) ? anim("position", keys, (k) => pos(k.x, k.y), base) : ""}${keys.some((k) => k.r) ? anim("rotation", keys, (k) => (-k.r).toFixed(3), base) : ""}${anim("scale", keys, sc, base)}</adjust-transform>`)
      + (reel.whole ? "" : `<adjust-volume amount="-96dB"/>`)
      + (song && !i ? `<asset-clip ref="${song}" lane="-1" name="canzone" offset="${base(0)}" duration="${T(total, fd)}" audioRole="music"/>` : "")
      + onTop.filter((o) => o.a >= a && (o.a < z || last)).map((o) => pin(o, base(o.a - a))).join("")
      + L.filter((t) => t.a >= a && t.a < z).map((t) => title(t, base(t.a - a))).join("") + `</asset-clip>`;
    if (len < z - a && !last) spine += `<gap name="Gap" offset="${T(a + len, fd)}" start="3600s" duration="${T(z - a - len, fd)}"/>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.10"><resources>${res}</resources><library><event name="REEL MAKER"><project name="${esc(name)}"><sequence format="r1" duration="${T(total, fd)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k"><spine>${spine}</spine></sequence></project></event></library></fcpxml>\n`;
  return [{ name: name + ".fcpxml", data: new Blob([xml]) }];
}

const APPS = {
  fcp: { name: "Final Cut", make: fcpxml, steps: (n) => [`Fai doppio clic su «${n}.fcpxml»: si apre Final Cut Pro con il progetto pronto.`], text: "Ogni frase è un titolo: la sposti, la cambi e la allunghi come vuoi.", need: "Serve Final Cut Pro 10.6 o più nuovo.", font: true },
  premiere: { name: "Premiere", make: async (...a) => (await import("./adobe.js")).premiere(...a), steps: (n) => [`Apri Premiere Pro, crea un progetto, poi File › Importa e scegli «${n}.xml».`, "Se chiede dove sono i file, indicagli questa cartella: gli altri li trova da solo.", "Fai doppio clic sulla sequenza."], text: "Le frasi sono già sul video come immagini, uguali al Reel. Per riscriverle importa «testi da modificare.srt», trascinalo sulla sequenza e spegni la traccia V3.", need: "Va bene Premiere Pro su Mac e Windows.", font: false },
  ae: { name: "After Effects", make: async (...a) => (await import("./adobe.js")).afterEffects(...a), steps: (n) => [`Apri After Effects, poi File › Script › Esegui file di script e scegli «${n}.jsx».`, "La composizione si crea da sola, con video, canzone e testi."], text: "Ogni frase è un livello di testo da modificare.", need: "Va bene After Effects su Mac e Windows.", font: true },
};
/** app: "fcp", "premiere" o "ae". */
export async function openIn(app, reel, files, audio, name, onProgress = () => {}, signal) {
  const X = APPS[app]; name = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim().slice(0, 60).trim() || "REEL MAKER";
  const P = await layoutOf(reel, files, audio, app); if (signal?.aborted) throw new DOMException("Annullato", "AbortError");
  const own = await X.make(reel, P, name), want = X.font ? P.fonts : [], fonts = (await Promise.all(want.map(fontFile))).filter(Boolean), dir = `${name} - ${X.name}/`, list = want.map((f) => f.font).join(", ");
  const font = !want.length ? [] : fonts.length === want.length ? [`Installa il carattere ${list}: doppio clic sui file nella cartella «Carattere». Solo la prima volta.`] : [`Installa il carattere ${list} (gratis su fonts.google.com).`], steps = [...font, ...X.steps(name)];
  const read = `COME SI APRE CON ${X.name.toUpperCase()}\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\nTieni tutti i file in questa cartella: il progetto prende i video da qui.\n${P.L.length ? X.text + "\n" : ""}${X.need}\n`;
  const all = [...own, { name: "LEGGIMI.txt", data: new Blob([read]) }, ...fonts.map((f) => ({ name: "Carattere/" + f.name, data: f.data })), ...P.media].map((m) => ({ name: dir + m.name, data: m.data }));
  return { blob: await zip(all, onProgress, signal), name: `${name} - ${X.name}.zip`, titles: P.L.length, steps };
}
