// Supabase Edge Function "reelmaker" — porta di REEL MAKER web (rsproduction.it/reelmaker).
//  POST /reelmaker/entra     {code}                  → {name}   controlla il codice dell'amico
//  POST /reelmaker/conta     {code, kind, n, detail} → {ok}     conta Reel generati / salvati / pubblicati
//  POST /reelmaker/trascrivi (header x-reel-code, x-lang, x-prompt; corpo = audio WAV) → {words:[{w,s,e}]}
//       Whisper large-v3 su Groq: capisce il rap e il napoletano molto meglio del modello nel telefono.
//       La chiave è il segreto GROQ_API_KEY di Supabase; l'audio passa e basta, non viene salvato.
//  *    /reelmaker/marimar/… (header x-reel-code, x-marimar-token) → inoltra a https://marimar.dazehub.app/api/v1/…
// Serve perché l'API di Marimar non manda gli header CORS e il browser non la può chiamare da solo.
// Il token Marimar dell'amico passa e basta: non viene salvato né scritto nei log.
// Niente supabase-js: all'avvio pesa troppo per il piano gratuito (WORKER_RESOURCE_LIMIT). Si parla col database via REST.
const DB = Deno.env.get("SUPABASE_URL")! + "/rest/v1/", KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const dbHeaders = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Prefer: "return=minimal" };
const db = (path: string, init: RequestInit = {}) => fetch(DB + path, { ...init, headers: { ...dbHeaders, ...(init.headers || {}) } });
const seen = (code: string) => db(`reel_friends?code=eq.${encodeURIComponent(code)}`, { method: "PATCH", body: JSON.stringify({ last_seen: new Date().toISOString() }) });
const ORIGINS = ["https://rsproduction.it", "https://www.rsproduction.it", "http://localhost:3200"];
const MARIMAR = "https://marimar.dazehub.app/api/v1/";
// Solo le strade di Marimar che servono all'app
const ALLOWED = [/^brands$/, /^brands\/\d+\/media$/, /^brands\/\d+\/posts$/, /^brands\/\d+\/best-times$/];
const KINDS = ["generati", "salvati", "pubblicati"];

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-reel-code, x-marimar-token, idempotency-key, x-lang, x-prompt",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

async function friend(code: unknown) {
  if (typeof code !== "string" || code.length < 6 || code.length > 40) return null;
  if (!/^[A-Z0-9]+$/i.test(code)) return null;
  const r = await db(`reel_friends?select=code,name,active&code=eq.${encodeURIComponent(code)}`);
  if (!r.ok) { console.error("reel_friends", r.status); return null; }
  const [data] = await r.json();
  return data && data.active ? data : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?\/reelmaker\/?/, "");

  try {
    if (path === "entra" && req.method === "POST") {
      const { code } = await req.json().catch(() => ({}));
      const f = await friend(code);
      if (!f) return json(req, { error: "Codice non valido o disattivato." }, 401);
      await seen(f.code);
      return json(req, { name: f.name });
    }

    if (path === "conta" && req.method === "POST") {
      const { code, kind, n, detail } = await req.json().catch(() => ({}));
      const f = await friend(code);
      if (!f) return json(req, { error: "Codice non valido." }, 401);
      if (!KINDS.includes(kind)) return json(req, { error: "kind" }, 400);
      const num = Math.max(1, Math.min(500, Math.round(Number(n) || 1)));
      // solo pochi campi brevi: modo (video/montaggio), quando (bozze/programma/…), profili, reti
      const s = (v: unknown, k: number) => (typeof v === "string" ? v.slice(0, k) : undefined);
      const d = { modo: s(detail?.modo, 20), quando: s(detail?.quando, 20), stile: s(detail?.stile, 30),
        profili: Array.isArray(detail?.profili) ? detail.profili.slice(0, 10).map((p: unknown) => s(p, 60)) : undefined,
        reti: Array.isArray(detail?.reti) ? detail.reti.slice(0, 6).map((p: unknown) => s(p, 20)) : undefined };
      await db("reel_events", { method: "POST", body: JSON.stringify({ code: f.code, kind, n: num, detail: d }) });
      await seen(f.code);
      return json(req, { ok: true });
    }

    if (path === "trascrivi" && req.method === "POST") {
      if (!(await friend(req.headers.get("x-reel-code")))) return json(req, { error: "Codice REEL MAKER non valido." }, 401);
      const key = Deno.env.get("GROQ_API_KEY");
      if (!key) return json(req, { error: "no_key" }, 503);
      const audio = await req.arrayBuffer();
      if (audio.byteLength < 1000) return json(req, { error: "Audio vuoto." }, 400);
      if (audio.byteLength > 24 * 1024 * 1024) return json(req, { error: "too_large" }, 413);
      const f = new FormData();
      f.append("file", new Blob([audio], { type: "audio/wav" }), "audio.wav");
      f.append("model", "whisper-large-v3");
      f.append("response_format", "verbose_json");
      f.append("timestamp_granularities[]", "word");
      f.append("timestamp_granularities[]", "segment");
      f.append("temperature", "0");
      const lang = (req.headers.get("x-lang") || "").slice(0, 5);
      if (/^[a-z]{2}$/.test(lang)) f.append("language", lang);
      // nomi e parole già corretti (es. Kiane Machiavelli): Whisper li scrive giusti
      const prompt = decodeURIComponent(req.headers.get("x-prompt") || "").slice(0, 800);
      if (prompt) f.append("prompt", prompt);
      const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: f });
      if (!r.ok) { console.error("groq", r.status, (await r.text()).slice(0, 300)); return json(req, { error: r.status === 429 ? "busy" : "groq" }, 502); }
      const out = await r.json();
      const words = (out.words || []).map((w: { word: string; start: number; end: number }) => ({ w: String(w.word).trim(), s: w.start, e: w.end })).filter((w: { w: string }) => w.w);
      const segs = (out.segments || []).map((g: { start: number }) => g.start);
      return json(req, { words, segs, language: out.language || null });
    }

    if (path.startsWith("marimar/")) {
      const sub = path.slice("marimar/".length);
      if (!ALLOWED.some((r) => r.test(sub))) return json(req, { error: { code: "not_allowed", message: "Strada non permessa." } }, 404);
      if (!(await friend(req.headers.get("x-reel-code")))) return json(req, { error: { code: "reel_code", message: "Codice REEL MAKER non valido." } }, 401);
      const token = req.headers.get("x-marimar-token") || "";
      if (!token.startsWith("mrm_")) return json(req, { error: { code: "no_token", message: "Manca il token di Marimar." } }, 401);
      const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: "application/json" };
      for (const h of ["content-type", "idempotency-key"]) { const v = req.headers.get(h); if (v) headers[h] = v; }
      let body: ArrayBuffer | undefined;
      if (req.method === "POST") {
        body = await req.arrayBuffer();
        if (body.byteLength > 200 * 1024 * 1024) return json(req, { error: { code: "too_large", message: "Video troppo pesante." } }, 413);
      }
      const r = await fetch(MARIMAR + sub + url.search, { method: req.method, headers, body });
      return new Response(r.body, { status: r.status, headers: { ...cors(req), "Content-Type": r.headers.get("content-type") || "application/json" } });
    }

    return json(req, { error: "Strada sconosciuta." }, 404);
  } catch (e) {
    console.error("reelmaker", (e as Error).message);
    return json(req, { error: { code: "proxy", message: "La porta di REEL MAKER non riesce a raggiungere Marimar. Riprova." } }, 502);
  }
});
