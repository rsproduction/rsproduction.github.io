// REEL MAKER web — esporta un Reel in MP4 1080x1920 30 fps con audio, tutto nel telefono (WebCodecs + Mediabunny).
import { Input, BlobSource, ALL_FORMATS, CanvasSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio, canEncodeVideo } from "mediabunny";
import { W, H, drawFrame } from "./render.js";
import { at } from "./director.js";
import { slice } from "./media.js";

const FPS30 = 30;
/** Video intero: più qualità dell'originale, perché si comprime una seconda volta. Con un tetto al peso totale, o il telefono finisce la memoria. */
const best = (size, dur) => Math.round(Math.max(8e6, Math.min(24e6, Math.max(12e6, ((size * 8) / dur) * 1.5), (320e6 * 8) / dur)));
let aacReady = null;

/** Controlla una volta cosa sa fare il browser. */
export async function support() {
  if (!("VideoEncoder" in window)) return { ok: false, why: "Questo browser non sa creare video. Aggiorna iOS / Chrome e riprova." };
  const codec = (await canEncodeVideo("avc", { width: W, height: H })) ? "avc" : (await canEncodeVideo("hevc", { width: W, height: H })) ? "hevc" : null;
  if (!codec) return { ok: false, why: "Il telefono non riesce a creare video H.264 a 1080x1920." };
  if (!(await canEncodeAudio("aac"))) {
    // niente AAC nel browser: encoder AAC gratuito incluso nell'app
    aacReady ||= import("./vendor/mediabunny-aac-encoder.min.mjs").then((m) => m.registerAacEncoder());
    await aacReady;
  }
  return { ok: true, codec };
}

const sinks = new Map();
async function sinkFor(file) {
  if (sinks.has(file)) return sinks.get(file);
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("Nel file non c'è video.");
  if (!(await track.canDecode())) throw new Error("Il browser non riesce a leggere questo video (formato non supportato). Prova a esportarlo in H.264 / «Più compatibile».");
  // già a misura del Reel: il disegno poi fa solo zoom e spostamenti
  const s = new CanvasSink(track, { width: W, height: H, fit: "cover", poolSize: 2 });
  sinks.set(file, s); return s;
}
export function forget() { sinks.clear(); tracks.clear(); }

// fotogrammi per l'anteprima (più piccoli). Un lettore per ogni pezzo: due pezzi della stessa clip non si pestano i piedi
const tracks = new Map();
async function small(file) {
  if (!tracks.has(file)) tracks.set(file, new Input({ source: new BlobSource(file), formats: ALL_FORMATS }).getPrimaryVideoTrack());
  const track = await tracks.get(file);
  if (!track || !(await track.canDecode())) throw new Error("video non leggibile");
  return new CanvasSink(track, { width: 540, height: 960, fit: "cover", poolSize: 4 });
}
export async function* frames(file, a, b) { yield* (await small(file)).canvases(a, b); }
export async function frameAt(file, t) { return (await (await small(file)).getCanvas(Math.max(0, t)))?.canvas || null; }

/**
 * reel: dal regista. files: i file sorgente (uno per il video, le clip per i montaggi). audio: AudioBuffer del master.
 * Restituisce un Blob MP4.
 */
export async function exportReel(reel, files, audio, onProgress = () => {}, signal) {
  const sup = await support(); if (!sup.ok) throw new Error(sup.why);
  const FPS = reel.fps || FPS30; // video intero: gli stessi fotogrammi al secondo dell'originale
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d", { alpha: false });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: sup.codec, bitrate: reel.whole ? best(files[0].size, reel.dur) : 7_000_000, keyFrameInterval: 2, latencyMode: "quality" });
  const sound = new AudioBufferSource({ codec: "aac", bitrate: reel.whole ? 256_000 : 192_000 });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(sound);
  await output.start();
  const audioDone = sound.add(reel.audio || slice(audio, reel.a, reel.b));

  // fotogrammi raggruppati in "corse" sulla stessa clip con tempi crescenti: ogni corsa si decodifica in sequenza
  const total = Math.round(reel.dur * FPS), frames = [];
  for (let f = 0; f < total; f++) { const t = f / FPS, p = at(reel, t); frames.push({ t, clip: p.clip, src: Math.max(0, p.src) }); }
  const runs = [];
  for (const fr of frames) { const r = runs[runs.length - 1]; if (r && r.clip === fr.clip && fr.src >= r.last - 1e-4 && fr.src - r.last < 1.5) { r.items.push(fr); r.last = fr.src; } else runs.push({ clip: fr.clip, last: fr.src, items: [fr] }); }

  let done = 0;
  try {
    for (const run of runs) {
      const sink = await sinkFor(files[run.clip]);
      let k = 0;
      for await (const wc of sink.canvasesAtTimestamps(run.items.map((x) => x.src))) {
        if (signal?.aborted) throw new DOMException("Annullato", "AbortError");
        const fr = run.items[k++];
        drawFrame(ctx, reel, fr.t, wc?.canvas, W, H);
        await video.add(fr.t, 1 / FPS);
        if (++done % 6 === 0) onProgress(done / total);
      }
    }
    await audioDone;
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => {}); throw e; }
  finally { canvas.width = canvas.height = 0; } // con tanti Reel di fila la memoria va liberata subito
  onProgress(1);
  return new Blob([output.target.buffer], { type: "video/mp4" });
}
