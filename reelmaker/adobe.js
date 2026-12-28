// REEL MAKER web — «Apri in Premiere» (Final Cut Pro 7 XML, che Premiere importa) e «Apri in After Effects» (uno script che crea la composizione).
import { W, H, pieceImage, tints } from "./render.js";
import { png, FACE } from "./fcp.js";

const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const srtT = (t) => { const m = Math.max(0, Math.round(t * 1000)), p = (v, n = 2) => String(v).padStart(n, "0"); return `${p(Math.floor(m / 3600000))}:${p(Math.floor(m / 60000) % 60)}:${p(Math.floor(m / 1000) % 60)},${p(m % 1000, 3)}`; };

export async function premiere(reel, P, name) {
  const { sec, total, L } = P, tag = (fd) => { const f = fd[1] / fd[0], n = fd[0] === 1001; return `<rate><timebase>${Math.round(f)}</timebase><ntsc>${n ? "TRUE" : "FALSE"}</ntsc></rate>`; }, R = tag(P.fd), out = [], seen = new Set(); let id = 0;
  const px = `<pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance>`;
  // ogni file si descrive una volta sola, poi basta il suo nome
  const file = (key, n, body) => { if (seen.has(key)) return `<file id="${key}"/>`; seen.add(key); return `<file id="${key}"><name>${esc(n)}</name><pathurl>${encodeURIComponent(n)}</pathurl>${body}</file>`; };
  const still = (n) => file("img-" + n, n, `${R}<duration>${total}</duration><media><video><samplecharacteristics>${R}<width>${W}</width><height>${H}</height>${px}</samplecharacteristics></video></media>`);
  const video = (x, i) => file("clip-" + i, x.name, `${tag(x.fd)}<duration>${x.n}</duration><timecode>${tag(x.fd)}<frame>${Math.round((x.at * x.fd[1]) / x.fd[0])}</frame><displayformat>NDF</displayformat></timecode><media><video><samplecharacteristics>${tag(x.fd)}<width>${x.w}</width><height>${x.h}</height>${px}</samplecharacteristics></video>${x.ch ? `<audio><samplecharacteristics><depth>16</depth><samplerate>${x.sr}</samplerate></samplecharacteristics><channelcount>${x.ch}</channelcount></audio>` : ""}</media>`);
  const item = (n, a, z, i, dur, f, more = "") => `<clipitem id="c${++id}"><name>${esc(n)}</name><enabled>TRUE</enabled><duration>${dur}</duration>${R}<start>${a}</start><end>${z}</end><in>${i}</in><out>${i + z - a}</out>${f}${more}</clipitem>`;
  const num = (i, n, v, lo, hi) => `<parameter authoringApp="PremierePro"><parameterid>${i}</parameterid><name>${n}</name><valuemin>${lo}</valuemin><valuemax>${hi}</valuemax><value>${v}</value></parameter>`;
  // Movimento e Opacità con i fotogrammi chiave: ks = [{ f, k %, x, y (frazioni), r, o }]
  const key = (i, n, ks, v, lo, hi) => { const V = ks.map(v), tag2 = (q) => (Array.isArray(q) ? `<value><horiz>${q[0].toFixed(5)}</horiz><vert>${q[1].toFixed(5)}</vert></value>` : `<value>${q.toFixed(3)}</value>`), same = V.every((q) => String(q) === String(V[0])); return `<parameter authoringApp="PremierePro"><parameterid>${i}</parameterid><name>${n}</name>${lo === undefined ? "" : `<valuemin>${lo}</valuemin><valuemax>${hi}</valuemax>`}${tag2(V[0])}${same ? "" : ks.map((k, q) => `<keyframe><when>${k.f}</when>${tag2(V[q])}</keyframe>`).join("")}</parameter>`; };
  const motion = (ks) => `<filter><effect><name>Basic Motion</name><effectid>basic</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>${key("scale", "Scale", ks, (k) => k.k, 0, 1000)}${key("rotation", "Rotation", ks, (k) => k.r || 0, -8640, 8640)}${key("center", "Center", ks, (k) => [k.x, k.y])}</effect></filter>`;
  const opacity = (ks) => (ks.every((k) => k.o === 1) ? "" : `<filter><effect><name>Opacity</name><effectid>opacity</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>${key("opacity", "opacity", ks, (k) => k.o * 100, 0, 100)}</effect></filter>`);
  const MODE = { multiply: "multiply", screen: "screen", overlay: "overlay", "soft-light": "softlight" }, blend = (b) => (b ? `<compositemode>${MODE[b]}</compositemode>` : "");
  const v1 = P.cuts.map((c) => {
    const { x, a, len, B, sp, full } = c, fit = Math.max(W / x.w, H / x.h) * 100, i0 = B - Math.ceil(x.at / sec - 1e-6);
    const move = motion(c.keys.map((k) => ({ f: i0 + k.f, k: fit * k.k, x: k.x / x.w, y: k.y / x.h, r: k.r })));
    const slow = sp === 1 ? "" : `<filter><effect><name>Time Remap</name><effectid>timeremap</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>${num("variablespeed", "variablespeed", 0, 0, 1)}${num("speed", "speed", sp * 100, -100000, 100000)}<parameter authoringApp="PremierePro"><parameterid>reverse</parameterid><name>reverse</name><value>FALSE</value></parameter><parameter authoringApp="PremierePro"><parameterid>frameblending</parameterid><name>frameblending</name><value>FALSE</value></parameter></effect></filter>`;
    return item(x.name, a, a + len, i0, Math.round((full * x.fd[0]) / x.fd[1] / sec), video(x, P.A.indexOf(x)), slow + move);
  }).join("");
  const pic = (o, a, z, more) => item(o.name.replace(/\.png$/, ""), a, z, 0, total, still(o.name), more);
  const vTint = P.tint.map((t) => pic(t, 0, total, blend(t.blend) + opacity([{ f: 0, o: t.o }])));
  const vHit = P.over.map((o) => pic(o, o.a, o.z, blend(o.blend) + opacity(o.keys) + (o.keys.some((k) => k.x || k.y) ? motion(o.keys.map((k) => ({ f: k.f, k: 100, x: k.x / W, y: k.y / H }))) : ""))).join("");
  const v2 = P.shade ? pic(P.shade, P.shade.a, total, "") : "";
  const vText = []; for (const [i, t] of L.entries()) {
    const n = P.own(`testo ${String(i + 1).padStart(3, "0")}.png`), cx = t.cx - W / 2, cy = t.cy - H / 2; out.push({ name: n, data: await png(pieceImage(reel, t)) });
    // l'immagine è a schermo intero: per ingrandire attorno alla parola la sposto quanto serve. Dove la parola si scopre da sinistra, qui sfuma
    const ks = t.keys.map((k) => { const z = k.box != null ? 1 : Math.max(k.sy, Math.sqrt(k.sx)); return { f: k.f, k: z * 100, x: (cx * (1 - z) + k.x) / W, y: (cy * (1 - z) + k.y) / H, o: Math.min(k.box ?? k.o, k.w) }; });
    vText[t.lane] = (vText[t.lane] || "") + item(t.txt, t.a, t.z, 0, total, still(n), ks.length ? opacity(ks) + (ks.some((k) => k.k !== 100 || k.x || k.y) ? motion(ks) : "") : "");
  }
  // audio: la canzone, o l'audio del video intero. Un canale per traccia
  const x = P.A[0], ch = P.song ? 2 : Math.min(2, x.ch), wavF = () => file("song", P.song.name, `${R}<duration>${total}</duration><media><audio><samplecharacteristics><depth>16</depth><samplerate>${P.song.sr}</samplerate></samplecharacteristics><channelcount>2</channelcount></audio></media>`);
  let au = ""; for (let c = 1; c <= ch; c++) au += `<track>${item(P.song ? "canzone" : x.name, 0, P.song ? total : P.cuts[0].len, P.song ? 0 : P.cuts[0].B - Math.ceil(x.at / sec - 1e-6), total, P.song ? wavF() : video(x, 0), `<sourcetrack><mediatype>audio</mediatype><trackindex>${c}</trackindex></sourcetrack>`)}<outputchannelindex>${c}</outputchannelindex></track>`;
  const tr = (t) => (t ? `<track>${t}<enabled>TRUE</enabled><locked>FALSE</locked></track>` : "<track/>");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><sequence id="reel"><name>${esc(name)}</name><duration>${total}</duration>${R}<timecode>${R}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode><media><video><format><samplecharacteristics>${R}<width>${W}</width><height>${H}</height>${px}</samplecharacteristics></format>${[v1, ...vTint, vHit, v2, ...Array.from(vText, (x) => x || "")].filter(Boolean).map(tr).join("")}</video><audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics></format>${au}</audio></media></sequence></xmeml>\n`;
  out.unshift({ name: name + ".xml", data: new Blob([xml]) });
  if (L.length) out.push({ name: "testi da modificare.srt", data: new Blob([L.filter((t) => t.on !== true).map((t, i) => `${i + 1}\r\n${srtT(t.a * sec)} --> ${srtT(t.z * sec)}\r\n${t.rows.map((r) => r.map((w) => w.text).join(" ")).join("\r\n")}\r\n`).join("\r\n")]) });
  return out;
}

const hex = (c) => { const h = c.replace("#", ""), v = h.length === 3 ? [...h].map((x) => x + x).join("") : h; return [0, 2, 4].map((i) => +(parseInt(v.slice(i, i + 2), 16) / 255).toFixed(4)); };
/** Nome del carattere come lo vuole After Effects: Kanit-Regular, Kanit-BlackItalic. */
const post = (w) => (w.own ? "HelveticaNeue-Bold" : `${w.font.split(/\s+/).map((x) => x[0].toUpperCase() + x.slice(1)).join("")}-${w.italic && w.weight === 400 ? "" : FACE[w.weight]}${w.italic ? "Italic" : ""}`);

export async function afterEffects(reel, P, name) {
  const { sec } = P, r = (v) => +v.toFixed(5), fxk = reel.intensity ?? 0.7;
  const data = {
    name, w: W, h: H, fps: r(1 / sec), dur: r(P.total * sec), files: P.A.map((x) => x.name), song: P.song?.name || null, shade: P.shade ? { file: P.shade.name, t: r(P.shade.a * sec) } : null,
    tints: tints(reel).map(([m, c, a]) => ({ m, c: hex(c), a: a * 100 })),
    clips: P.cuts.map(({ x, a, len, B, sp, keys }) => {
      const fit = Math.max(W / x.w, H / x.h) * 100, i0 = B * sec - x.at; // da dove parte nel suo video, già rallentato
      return { f: P.A.indexOf(x), t: r(a * sec), end: r((a + len) * sec), start: r(a * sec - i0), stretch: r(100 / sp), sound: !!reel.whole, keys: keys.map((k) => [r((a + k.f) * sec), r(fit * k.k), r(W / 2 + k.x), r(H / 2 + k.y), r(k.r)]) };
    }),
    hits: P.over.map((o) => ({ file: o.name, m: o.blend, t: r(o.a * sec), end: r(o.z * sec), keys: o.keys.map((k) => [r((o.a + k.f) * sec), r(k.o * 100), r(W / 2 + k.x), r(H / 2 + k.y)]) })),
    texts: P.L.map((t) => {
      const runs = []; let n = 0; t.rows.forEach((R, i) => R.forEach((w, q) => { const s = w.text + (q < R.length - 1 ? " " : i < t.rows.length - 1 ? "\r" : ""); runs.push({ a: n, b: n + s.length, font: post(w), size: r(w.size), c: hex(w.color) }); n += s.length; }));
      const w = t.rows[0][0], big = Math.max(...t.rows.flat().map((x) => x.size)); // interlinea come nel Reel
      return { s: t.rows.map((R) => R.map((x) => x.text).join(" ")).join("\r"), t: r(t.a * sec), end: r(t.z * sec), x: r(t.cx), y: r(t.cy), drop: r(t.drop), rot: r((t.rot * 180) / Math.PI), lead: r(big * 1.12), stroke: w.stroke || 0, hollow: !!w.hollow, glow: w.glow ? hex(w.glow) : null, dim: t.on === false, wide: t.wide * 100, runs,
        box: t.box ? { w: Math.round(t.box.w), h: Math.round(t.box.h), c: hex(t.box.color) } : null, show: t.keys.some((k) => k.w < 1), keys: t.keys.map((k) => [r((t.a + k.f) * sec), r(k.sx * 100 * t.wide), r(k.sy * 100), r(t.cx + k.x), r(t.cy + k.y), r(k.o * 100), r(k.w * 100), r((k.box ?? 1) * 100)]) };
    }),
  };
  // JSON in ASCII: After Effects legge lo script anche con accenti ed emoji
  const json = JSON.stringify(data).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return [{ name: name + ".jsx", data: new Blob([`// REEL MAKER - After Effects: File > Scripts > Run Script File\n(function () {\nvar D = ${json};\n${BUILD}\n})();\n`]) }];
}
/** La parte che gira dentro After Effects (JavaScript di una volta: niente const, frecce o modelli). */
const BUILD = String.raw`var here = new File($.fileName).parent, miss = [], i, k;
function get(n) {
  var f = new File(here.fsName + "/" + n);
  if (!f.exists) { miss.push(n); return null; }
  try { return app.project.importFile(new ImportOptions(f)); } catch (e) { miss.push(n); return null; }
}
/* mette i fotogrammi chiave solo se il valore cambia; K = [tempo, ...], q = quali colonne */
function move(l, name, K, q) {
  var p = l.property("Transform").property(name), i, k, v = [], same = true, ts = [];
  for (i = 0; i < K.length; i++) { var o = []; for (k = 0; k < q.length; k++) { o.push(K[i][q[k]]); if (K[i][q[k]] !== K[0][q[k]]) same = false; } v.push(q.length === 1 ? o[0] : o); ts.push(K[i][0]); }
  if (!K.length) return; if (same) { p.setValue(v[0]); return; }
  for (i = 0; i < v.length; i++) p.setValueAtTime(ts[i], v[i]);
}
app.beginUndoGroup("REEL MAKER");
try {
  if (!app.project) app.newProject();
  var comp = app.project.items.addComp(D.name, D.w, D.h, 1, D.dur, D.fps), src = [];
  for (i = 0; i < D.files.length; i++) src.push(get(D.files[i]));
  if (D.song) { var s = get(D.song); if (s) { var sl = comp.layers.add(s); sl.name = "canzone"; } }
  for (i = 0; i < D.clips.length; i++) {
    var c = D.clips[i]; if (!src[c.f]) continue;
    var l = comp.layers.add(src[c.f]); if (c.stretch !== 100) l.stretch = c.stretch;
    l.startTime = c.start; l.inPoint = c.t; l.outPoint = c.end; if (l.hasAudio) l.audioEnabled = c.sound;
    move(l, "Position", c.keys, [2, 3]); move(l, "Scale", c.keys, [1, 1]); move(l, "Rotation", c.keys, [4]); l.motionBlur = true;
  }
  var MODE = { "saturation": BlendingMode.SATURATION, "overlay": BlendingMode.OVERLAY, "soft-light": BlendingMode.SOFT_LIGHT, "multiply": BlendingMode.MULTIPLY, "screen": BlendingMode.SCREEN };
  for (i = 0; i < D.tints.length; i++) { var q = D.tints[i], o = comp.layers.addSolid(q.c, "colore " + (i + 1), D.w, D.h, 1, D.dur); o.blendingMode = MODE[q.m]; o.property("Transform").property("Opacity").setValue(q.a); }
  var pics = {};
  for (i = 0; i < D.hits.length; i++) {
    var h = D.hits[i]; if (pics[h.file] === undefined) pics[h.file] = get(h.file); if (!pics[h.file]) continue;
    var hl = comp.layers.add(pics[h.file]); hl.startTime = 0; hl.inPoint = h.t; hl.outPoint = h.end; if (h.m) hl.blendingMode = MODE[h.m];
    move(hl, "Opacity", h.keys, [1]); move(hl, "Position", h.keys, [2, 3]);
  }
  if (D.shade) { var g = get(D.shade.file); if (g) { var gl = comp.layers.add(g); gl.name = "ombre e bande"; gl.startTime = 0; gl.inPoint = D.shade.t; gl.outPoint = D.dur; } }
  for (i = 0; i < D.texts.length; i++) {
    var x = D.texts[i];
    if (x.box) { var bx = comp.layers.addSolid(x.box.c, "etichetta", x.box.w, x.box.h, 1, D.dur), bk = [], y; bx.startTime = 0; bx.inPoint = x.t; bx.outPoint = x.end; for (y = 0; y < x.keys.length; y++) bk.push([x.keys[y][0], x.keys[y][7], 100]); bx.property("Transform").property("Position").setValue([x.x, x.y]); move(bx, "Scale", bk, [1, 2]); bx.property("Transform").property("Rotation").setValue(x.rot); }
    var t = comp.layers.addText(x.s), p = t.property("Source Text"), d = p.value, a = x.runs[0];
    t.name = x.s.replace(/\r/g, " "); t.startTime = 0; t.inPoint = x.t; t.outPoint = x.end;
    d.resetCharStyle(); d.fontSize = a.size; d.applyFill = true; d.fillColor = a.c; d.applyStroke = false; d.justification = ParagraphJustification.CENTER_JUSTIFY;
    if (x.stroke) { d.applyStroke = true; d.strokeColor = x.hollow ? a.c : [0, 0, 0]; d.strokeWidth = x.hollow ? x.stroke : x.stroke * 2; if (x.hollow) d.applyFill = false; d.strokeOverFill = false; }
    try { d.font = a.font; } catch (e1) {}
    try { d.leading = x.lead; } catch (e2) {}
    p.setValue(d);
    // parole di colore o grandezza diversi: solo nelle versioni che lo sanno fare
    try { if (d.characterRange) { d = p.value; for (k = 0; k < x.runs.length; k++) { var u = d.characterRange(x.runs[k].a, x.runs[k].b); if (!x.hollow) u.fillColor = x.runs[k].c; u.fontSize = x.runs[k].size; } p.setValue(d); } } catch (e3) {}
    t.property("Transform").property("Anchor Point").setValue([0, -x.drop]); t.property("Transform").property("Position").setValue([x.x, x.y]); t.property("Transform").property("Rotation").setValue(x.rot);
    if (x.wide !== 100) t.property("Transform").property("Scale").setValue([x.wide, 100]);
    if (x.dim) t.property("Transform").property("Opacity").setValue(80);
    move(t, "Position", x.keys, [3, 4]); move(t, "Scale", x.keys, [1, 2]); if (!x.dim) move(t, "Opacity", x.keys, [5]);
    /* parola che si scopre da sinistra a destra */
    if (x.show) try { var an = t.property("Text").property("Animators").addProperty("ADBE Text Animator"); an.property("Properties").addProperty("ADBE Text Opacity").setValue(0); var se = an.property("Selectors").addProperty("ADBE Text Selector").property("ADBE Text Percent Start"); for (k = 0; k < x.keys.length; k++) se.setValueAtTime(x.keys[k][0], x.keys[k][6]); } catch (e5) {}
    if (x.glow) try { var gw = t.property("Effects").addProperty("ADBE Drop Shadow"); gw.property(1).setValue(x.glow.concat([1])); gw.property(2).setValue(255); gw.property(4).setValue(0); gw.property(5).setValue(60); } catch (e6) {}
    else if (!x.box) try { var sh = t.property("Effects").addProperty("ADBE Drop Shadow"); sh.property(2).setValue(217); sh.property(4).setValue(a.size * 0.07); sh.property(5).setValue(a.size * 0.25); } catch (e4) {}
  }
  comp.motionBlur = true; comp.openInViewer();
  if (miss.length) alert("Non trovo: " + miss.join(", ") + ". Tieni lo script nella stessa cartella dei video.");
} catch (err) { alert("REEL MAKER: " + err.toString()); }
app.endUndoGroup();`;
