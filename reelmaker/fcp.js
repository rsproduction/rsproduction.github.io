// REEL MAKER web — «Apri in Final Cut»: uno zip con il progetto (.fcpxml), i video originali e il carattere. I testi sono titoli veri, uno per frase.
import { Input, BlobSource, ALL_FORMATS } from "mediabunny";
import { W, H, titles } from "./render.js";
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
const FACE = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };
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

/** Il progetto: { xml, media: [{name, data}], fonts }. */
export async function project(reel, files, audio, name) {
  const used = [...new Set(reel.segs.map((s) => s.clip))], A = {}; for (const c of used) A[c] = await facts(files[c], reel.whole ? reel.fps : 0);
  // fotogrammi al secondo: quelli delle clip se sono tutte uguali (i 50 e 60 li dimezzo), se no 30
  let f0 = reel.fps || 30; if (!reel.whole) { const R = used.map((c) => A[c].fd[1] / A[c].fd[0]); f0 = R.every((x) => Math.abs(x - R[0]) < 0.01) ? R[0] : 30; if (f0 > 31) f0 /= 2; }
  const fd = rate(f0), F = (t) => Math.round((t * fd[1]) / fd[0]), media = [], names = new Set();
  const unique = (n) => { n = n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/^\.+/, "") || "video.mov"; const [, a, e] = n.match(/^(.*?)(\.[^.]*)?$/); let k = 1, x = n; while (names.has(x.toLowerCase())) x = `${a} ${++k}${e || ""}`; names.add(x.toLowerCase()); return x; };
  let res = `<format id="r1" frameDuration="${T(1, fd)}" width="${W}" height="${H}" colorSpace="1-1-1 (Rec. 709)"/>`, id = 1;
  for (const c of used) {
    const x = A[c], n = unique(files[c].name || `clip ${c + 1}.mov`), f = `r${++id}`; x.id = `r${++id}`; x.n = Math.floor((x.dur * x.fd[1]) / x.fd[0] + 0.01); x.name = n; media.push({ name: n, data: files[c] });
    res += `<format id="${f}" frameDuration="${T(1, x.fd)}" width="${x.w}" height="${x.h}" colorSpace="${x.space}"/><asset id="${x.id}" name="${esc(n)}" start="${T(0, x.fd, x.tc)}" duration="${T(x.n, x.fd)}" hasVideo="1" format="${f}" videoSources="1"${x.ch ? ` hasAudio="1" audioSources="1" audioChannels="${x.ch}" audioRate="${x.sr}"` : ""}><media-rep kind="original-media" src="./${encodeURIComponent(n)}"/></asset>`;
  }
  let total = F(reel.dur); if (reel.whole) { const x = A[reel.segs[0].clip]; total = Math.min(total, Math.floor((x.n * x.fd[0] * fd[1]) / (x.fd[1] * fd[0]) + 1e-6)); }
  let song = null; if (!reel.whole) {
    const b = reel.audio || slice(audio, reel.a, reel.b), n = unique("canzone.wav"); song = `r${++id}`; media.push({ name: n, data: wav(b) });
    res += `<asset id="${song}" name="canzone" start="0s" duration="${b.length}/${b.sampleRate}s" hasAudio="1" audioSources="1" audioChannels="2" audioRate="${b.sampleRate}"><media-rep kind="original-media" src="./${n}"/></asset>`;
  }
  const fx = `r${++id}`; res += `<effect id="${fx}" name="Basic Title" uid=".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"/>`;
  // titoli: attaccati al pezzo di video in cui cominciano
  const L = titles(reel).map((t) => ({ ...t, a: Math.max(0, F(t.s)), z: Math.min(total, F(t.e)) })).filter((t) => t.a < total), fonts = new Map(); let ts = 0;
  L.forEach((t, i) => { t.z = Math.max(t.a + 1, L[i + 1] ? Math.min(t.z, L[i + 1].a) : t.z); });
  const title = (t, off) => {
    // parole uguali = un blocco solo: in Final Cut la frase si cambia tutta insieme
    const defs = [], runs = [], sig = (w) => [w.font, w.weight, w.italic, w.color, w.stroke, (w.size * PT).toFixed(1)].join("|");
    t.rows.forEach((R, ri) => R.forEach((w, q) => { const x = w.text + (q < R.length - 1 ? " " : ri < t.rows.length - 1 ? "\n" : ""), l = runs[runs.length - 1]; if (l && l.sig === sig(w)) l.x += x; else runs.push({ sig: sig(w), w, x }); }));
    const body = runs.map(({ w, x }) => {
      const st = `ts${++ts}`, k = w.size * PT; fonts.set(`${w.font}|${w.weight}|${w.italic}`, w);
      defs.push(`<text-style-def id="${st}"><text-style font="${esc(w.font)}" fontSize="${k.toFixed(1)}" fontFace="${FACE[w.weight] === "Regular" && w.italic ? "Italic" : FACE[w.weight] + (w.italic ? " Italic" : "")}" fontColor="${rgba(w.color)}"${w.stroke ? ` strokeColor="0 0 0 0.9" strokeWidth="${(-w.stroke * PT).toFixed(1)}"` : ""} shadowColor="0 0 0 0.85" shadowOffset="${(k * 0.08).toFixed(1)} 315" shadowBlurRadius="${(k * 0.1).toFixed(1)}" alignment="center"/></text-style-def>`);
      return `<text-style ref="${st}">${esc(x)}</text-style>`;
    }).join("");
    const txt = t.rows.map((R) => R.map((w) => w.text).join(" ")).join(" ");
    return `<title ref="${fx}" lane="1" offset="${off}" name="${esc(txt)}" start="3600s" duration="${T(t.z - t.a, fd)}" role="titles.titles-1"><param name="Position" key="9999/999166631/999166633/1/100/101" value="${((t.cx - W / 2) * PT).toFixed(1)} ${((H / 2 - t.cy - t.drop) * PT).toFixed(1)}"/><param name="Flatten" key="9999/999166631/999166633/2/351" value="1"/><param name="Alignment" key="9999/999166631/999166633/2/354/999169573/401" value="1 (Center)"/><text>${body}</text>${defs.join("")}</title>`;
  };
  let spine = "", hasSong = false;
  reel.segs.forEach((s, i) => {
    const a = F(s.t0), z = i === reel.segs.length - 1 ? total : F(s.t1); if (z <= a || a >= total) return; const x = A[s.clip], sp = s.speed || 1;
    // l'inizio del pezzo sta sui fotogrammi del progetto: se no Final Cut avvisa che i titoli sono fuori griglia
    const tc = x.tc[0] / x.tc[1], sec = fd[0] / fd[1], B0 = Math.ceil(tc / sec - 1e-6), B = Math.max(B0, Math.round((tc + Math.max(0, s.src) / sp) / sec)), base = (k) => T(B + k, fd);
    const dr = s.dr ?? 0.02, cover = Math.max(W / x.w, H / x.h) / Math.min(W / x.w, H / x.h), k = cover * s.zoom * (1 + Math.abs(dr) / 2), /* Final Cut adatta la clip allo schermo: la ingrandisco finché lo riempie. L'audio delle clip resta, ma muto: si sente la canzone */ mine = L.filter((t) => t.a >= a && t.a < z), full = Math.round(x.n / sp);
    // un pezzo non può essere più lungo del suo video: il fotogramma che avanza lo lascio vuoto
    const room = Math.floor((tc + (full * x.fd[0]) / x.fd[1]) / sec - B + 1e-6), len = Math.max(1, Math.min(z - a, room));
    spine += `<asset-clip ref="${x.id}" name="${esc(x.name)}" offset="${T(a, fd)}" start="${base(0)}" duration="${T(len, fd)}"${reel.whole ? ' audioRole="dialogue"' : ""} tcFormat="NDF">`
      + (sp !== 1 ? `<timeMap><timept time="${T(0, x.fd, x.tc)}" value="${T(0, x.fd, x.tc)}" interp="linear"/><timept time="${T(full, x.fd, x.tc)}" value="${T(x.n, x.fd, x.tc)}" interp="linear"/></timeMap>` : "")
      + (Math.abs(k - 1) < 0.0005 && !s.dx && !s.dy ? "" : `<adjust-transform position="${((s.dx * W) / H * 100).toFixed(3)} ${(-s.dy * 100).toFixed(3)}" scale="${k.toFixed(4)} ${k.toFixed(4)}"/>`)
      + (reel.whole ? "" : `<adjust-volume amount="-96dB"/>`)
      + (song && !hasSong ? `<asset-clip ref="${song}" lane="-1" name="canzone" offset="${base(0)}" duration="${T(total, fd)}" audioRole="music"/>` : "") + mine.map((t) => title(t, base(t.a - a))).join("") + `</asset-clip>`;
    hasSong = true; if (len < z - a && i < reel.segs.length - 1) spine += `<gap name="Gap" offset="${T(a + len, fd)}" start="3600s" duration="${T(z - a - len, fd)}"/>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.10"><resources>${res}</resources><library><event name="REEL MAKER"><project name="${esc(name)}"><sequence format="r1" duration="${T(total, fd)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k"><spine>${spine}</spine></sequence></project></event></library></fcpxml>\n`;
  return { xml, media, fonts: [...fonts.values()], n: L.length };
}

export async function finalCut(reel, files, audio, name, onProgress = () => {}, signal) {
  name = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim().slice(0, 60) || "REEL MAKER"; const p = await project(reel, files, audio, name);
  const fonts = (await Promise.all(p.fonts.map(fontFile))).filter(Boolean), dir = `${name} - Final Cut/`, miss = p.fonts.length - fonts.length;
  const read = `COME SI APRE\n\n1. ${fonts.length ? "Apri la cartella «Carattere» e fai doppio clic su ogni file, poi «Installa». Serve solo la prima volta." : "Installa il carattere: " + p.fonts.map((f) => f.font).join(", ") + " (gratis su fonts.google.com)."}\n2. Fai doppio clic su «${name}.fcpxml»: si apre Final Cut Pro con il progetto pronto.\n\nTieni tutti i file in questa cartella: il progetto prende il video da qui.\nOgni frase è un titolo: la sposti, la cambi e la allunghi come vuoi.\nServe Final Cut Pro 10.6 o più nuovo.\n`;
  const list = [{ name: dir + name + ".fcpxml", data: new Blob([p.xml]) }, { name: dir + "LEGGIMI.txt", data: new Blob([read]) }, ...fonts.map((f) => ({ name: dir + "Carattere/" + f.name, data: f.data })), ...p.media.map((m) => ({ name: dir + m.name, data: m.data }))];
  return { blob: await zip(list, onProgress, signal), name: `${name} - Final Cut.zip`, titles: p.n, fonts: p.fonts.map((f) => f.font), miss };
}
