// REEL MAKER web — trascrizione nel telefono con Whisper (transformers.js). Gira a parte per non bloccare l'app.
// Il modello si scarica una volta (circa 80-150 MB) e resta nella cache del browser.
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";

env.allowLocalModels = false;
// Livelli: 0 = whisper small (capisce bene il rap italiano, ~250 MB la prima volta), 1 = base, 2 = tiny.
// Se un telefono si chiude per la memoria, la volta dopo l'app scende di un livello e lo ricorda.
const MODELS = ["onnx-community/whisper-small_timestamped", "onnx-community/whisper-base_timestamped", "onnx-community/whisper-tiny_timestamped"];
let MODEL = MODELS[0];
let asr = null, device = null, DT = null;

async function load(want, phone, level) {
  MODEL = MODELS[Math.max(0, Math.min(2, level | 0))];
  if (phone) { env.backends.onnx.wasm.numThreads = 1; want = "wasm"; }
  const opts = (d) => ({
    device: d,
    // small: compresso (q8) va ancora bene. base e tiny: l'orecchio (encoder) pieno, se no sbagliano quasi tutto.
    dtype: DT || (d === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : MODEL === MODELS[0] ? { encoder_model: "q8", decoder_model_merged: "q8" } : { encoder_model: "fp32", decoder_model_merged: "q8" }),
    progress_callback: (p) => { if (p.status === "progress" && p.total) postMessage({ type: "load", file: p.file, loaded: p.loaded, total: p.total }); },
  });
  if (want === "webgpu") {
    try { asr = await pipeline("automatic-speech-recognition", MODEL, opts("webgpu")); device = "webgpu"; return; }
    catch (e) { postMessage({ type: "info", message: "WebGPU non disponibile, uso il processore: " + (e?.message || e) }); }
  }
  asr = await pipeline("automatic-speech-recognition", MODEL, opts("wasm")); device = "wasm";
}

self.onmessage = async ({ data }) => {
  try {
    if (data.dtype) DT = data.dtype; // solo per le prove
    if (!asr) await load(data.webgpu ? "webgpu" : "wasm", data.phone, data.level);
    postMessage({ type: "ready", device });
    const out = await asr(data.audio, {
      return_timestamps: "word", chunk_length_s: 30, stride_length_s: 5, task: "transcribe",
      ...(data.language ? { language: data.language } : {}),
    });
    postMessage({ type: "done", chunks: out.chunks || [], text: out.text || "" });
  } catch (e) {
    postMessage({ type: "error", message: String(e?.message || e) });
  }
};
