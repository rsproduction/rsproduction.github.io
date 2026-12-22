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

// ── ASCOLTO: doppio ascolto + correttore ────────────────────────────────────────────────
const GROQ = "https://api.groq.com/openai/v1/";
type Word = { w: string; s: number; e: number };
type Seg = { start: number; end: number; text: string; avg_logprob?: number; no_speech_prob?: number; compression_ratio?: number };
// Whisper imita il suggerimento: frasi vere nello stile giusto aiutano, un nome da solo a volte lo manda in tilt.
const STILE = {
  nap: "Rap napoletano. Guagliò, stongo 'mmiez' 'a via cu 'e frate mie, nun me scordo 'e chi m'ha vuluto bene. Tengo 'e sorde dint' 'a sacca, chella me chiamma e i' nun risponno. Frà, comme te pozzo dicere, ce sta 'o sistema, 'o core, 'a famiglia, pe' te faccio tutto cose.",
  it: "Testo di una canzone rap italiana, con slang di strada. Fra', sto in giro con i miei, non mi fido di nessuno, conto i soldi e penso a mia madre. Devi stare attento a chi ti sembra tuo fratello.",
};
// frasi che Whisper si inventa quando c'è solo musica
const INVENTATE = /grazie a tutti( per (aver|la))?|grazie per (aver|la)|sottotitoli|iscriviti|amara\.org|qtss|thanks for watching|al prossimo (video|episodio)|^\W*(musica|applausi)\W*$/i;
const norma = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const pezzi = (t: string) => t.split(/\s+/).filter((w) => norma(w));

async function whisper(audio: ArrayBuffer, key: string, model: string, lang: string, prompt: string) {
  for (let k = 0; ; k++) {
    const f = new FormData();
    f.append("file", new Blob([audio], { type: "audio/wav" }), "audio.wav");
    f.append("model", model); f.append("response_format", "verbose_json"); f.append("temperature", "0");
    f.append("timestamp_granularities[]", "word"); f.append("timestamp_granularities[]", "segment");
    if (/^[a-z]{2}$/.test(lang)) f.append("language", lang);
    if (prompt) f.append("prompt", prompt);
    const r = await fetch(GROQ + "audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: f });
    if (r.ok) return await r.json();
    const why = (await r.text()).slice(0, 300); console.error("groq", model, r.status, why);
    const wait = +(r.headers.get("retry-after") || 0);
    if (r.status === 429 && k === 0 && wait > 0 && wait <= 12) { await new Promise((ok) => setTimeout(ok, wait * 1000 + 200)); continue; }
    return { error: r.status === 429 ? "busy" : "groq" };
  }
}
/** Quanto si somigliano due frasi, 0..1 (lettere in comune, in ordine). */
function simile(a: string, b: string) {
  a = norma(a); b = norma(b); if (!a || !b) return 0;
  let p = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) { const q = new Uint16Array(b.length + 1); for (let j = 1; j <= b.length; j++) q[j] = a[i - 1] === b[j - 1] ? p[j - 1] + 1 : Math.max(p[j], q[j - 1]); p = q; }
  return (2 * p[b.length]) / (a.length + b.length);
}
/** Parole corrette al posto delle sentite: quelle uguali tengono il loro tempo, le altre si dividono il buco. */
function rimetti(old: Word[], text: string): Word[] {
  const nw = pezzi(text), n = old.length, m = nw.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = norma(old[i].w) === norma(nw[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Word[] = []; let i = 0, j = 0;
  const buco = (i0: number, i1: number, j0: number, j1: number) => {
    if (j1 <= j0) return;
    if (i1 - i0 === j1 - j0) { for (let k = 0; k < j1 - j0; k++) out.push({ w: nw[j0 + k], s: old[i0 + k].s, e: old[i0 + k].e }); return; }
    let a = i1 > i0 ? old[i0].s : i0 > 0 ? old[i0 - 1].e : old[0].s, b = i1 > i0 ? old[i1 - 1].e : i0 < n ? old[i0].s : old[n - 1].e;
    if (b - a < 0.06 * (j1 - j0)) b = a + 0.06 * (j1 - j0);
    const W = nw.slice(j0, j1).map((w) => norma(w).length + 1), T = W.reduce((x, y) => x + y, 0);
    W.forEach((x, k) => { const e = a + ((b - a) * x) / T; out.push({ w: nw[j0 + k], s: a, e }); a = e; });
  };
  let i0 = 0, j0 = 0;
  while (i < n && j < m) {
    if (norma(old[i].w) === norma(nw[j])) { buco(i0, i, j0, j); out.push({ w: nw[j], s: old[i].s, e: old[i].e }); i++; j++; i0 = i; j0 = j; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  buco(i0, n, j0, m);
  return out;
}
let CORRETTORE: string | null = null; // il modello di testo che risponde, scelto alla prima chiamata
async function correggi(righe: string[], altro: string, nap: boolean, hint: string, key: string): Promise<string[] | null> {
  const sys = `Correggi la trascrizione automatica di una canzone rap ${nap ? "in napoletano (con parti in italiano)" : "italiana (può avere parti in napoletano)"}. Hai due ascolti della stessa voce: A diviso in righe numerate, B tutto di seguito. Entrambi hanno parole capite male.
Regole:
- Cambia una parola solo se è chiaramente capita male (non esiste o non ha senso lì) e la giusta SUONA quasi uguale. Usa B e il senso della frase per scegliere.
- Non abbellire, non censurare, non tradurre dal dialetto all'italiano né il contrario, non aggiungere frasi. Se non sei sicuro lascia com'è.
- ${nap ? "Scrivi il napoletano in modo leggibile e corretto (nun, 'o, 'a, 'e, dint', cchiù, stongo, tengo)." : "Tieni slang e nomi propri."}
- Stesse righe, stesso ordine. Una riga vuota "" solo se è chiaramente inventata dal programma (saluti da video, sottotitoli).${hint ? `\n- Nomi giusti, solo dove si sentono: ${hint}` : ""}
Rispondi solo con JSON: {"righe":["...", ...]} con esattamente ${righe.length} elementi.`;
  const user = `A:\n${righe.map((r, k) => `${k + 1}. ${r}`).join("\n")}\n\nB:\n${altro}`;
  for (const model of CORRETTORE ? [CORRETTORE] : ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"]) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(GROQ + "chat/completions", { method: "POST", signal: ctl.signal, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, temperature: 0, response_format: { type: "json_object" }, messages: [{ role: "system", content: sys }, { role: "user", content: user }], ...(model.includes("gpt-oss") ? { reasoning_effort: "medium" } : {}) }) });
      if (!r.ok) { console.error("groq", model, r.status, (await r.text()).slice(0, 300)); continue; }
      const out = JSON.parse((await r.json()).choices[0].message.content).righe;
      if (Array.isArray(out) && out.length === righe.length) { CORRETTORE = model; return out.map(String); }
    } catch (e) { console.error("correttore", (e as Error).message); } finally { clearTimeout(tm); }
  }
  return null;
}
async function ascolta(audio: ArrayBuffer, key: string, lang: string, hint: string) {
  const nap = /napoletan/i.test(hint), nomi = hint.replace(/^.*?Nomi e parole:\s*/s, "").replace(/Rap in napoletano\.?\s*/i, "").replace(/\.$/, "").trim();
  const it = lang === "it" || !lang, stile = it ? (nap ? STILE.nap : STILE.it) : "";
  // due ascolti insieme: il modello grande e il turbo (limiti separati). Se il secondo non risponde si va avanti col primo.
  const [A, B] = await Promise.all([
    whisper(audio, key, "whisper-large-v3", lang, stile + (nomi ? ` ${nomi}.` : "")),
    it ? whisper(audio, key, "whisper-large-v3-turbo", lang, nap ? STILE.nap : "").catch(() => null) : null,
  ]);
  if (A.error) return { error: A.error as string };
  const parole: Word[] = (A.words || []).map((w: { word: string; start: number; end: number }) => ({ w: String(w.word).trim(), s: w.start, e: w.end })).filter((w: Word) => norma(w.w));
  const segs: Seg[] = A.segments || [];
  const buoni = segs.filter((g) => pezzi(g.text).length && !(INVENTATE.test(g.text) && pezzi(g.text).length <= 12) && !((g.no_speech_prob ?? 0) > 0.6 && (g.avg_logprob ?? 0) < -0.7) && (g.compression_ratio ?? 1) < 2.6);
  const gruppi = buoni.map((g) => ({ g, ws: parole.filter((w) => (w.s + w.e) / 2 >= g.start && (w.s + w.e) / 2 < g.end) })).filter((x) => x.ws.length);
  // righe corte (max 10 parole), così il correttore non mescola e i tempi restano vicini
  const righe: Word[][] = []; for (const { ws } of gruppi) { let r: Word[] = []; ws.forEach((w, k) => { if (r.length && (r.length >= 10 || w.s - ws[k - 1].e > 0.6 || (/[.!?,;:]$/.test(ws[k - 1].w) && r.length >= 4))) { righe.push(r); r = []; } r.push(w); }); if (r.length) righe.push(r); }
  const prima = righe.map((r) => r.map((w) => w.w).join(" "));
  const dopo = it && righe.length ? await correggi(prima, B?.text || "", nap, nomi, key) : null;
  const words: Word[] = [], starts: number[] = [], cambi: string[][] = [];
  righe.forEach((r, k) => {
    let ws = r; const t = dopo?.[k];
    if (t != null && t !== prima[k]) {
      const n = pezzi(t).length;
      if (!n) { if (INVENTATE.test(prima[k])) return; } // tolgo una riga solo se è davvero una di quelle inventate
      else if (simile(prima[k], t) >= 0.6 && Math.abs(n - r.length) <= Math.max(2, r.length * 0.4)) { ws = rimetti(r, t); cambi.push([prima[k], t]); }
    }
    if (ws.length) { starts.push(ws[0].s); words.push(...ws); }
  });
  return { words, segs: starts, language: A.language || null, ...(DEBUG ? { cambi, b: B?.text ?? B?.error, tolti: segs.filter((g) => !buoni.includes(g)).map((g) => g.text), modello: CORRETTORE } : {}) };
}
const DEBUG = true;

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
      const lang = (req.headers.get("x-lang") || "").slice(0, 5), hint = decodeURIComponent(req.headers.get("x-prompt") || "").slice(0, 800);
      if (url.searchParams.get("v") === "2") {
        const out = await ascolta(audio, key, lang, hint);
        return "error" in out ? json(req, { error: out.error }, 502) : json(req, out);
      }
      const f = new FormData();
      f.append("file", new Blob([audio], { type: "audio/wav" }), "audio.wav");
      f.append("model", "whisper-large-v3");
      f.append("response_format", "verbose_json");
      f.append("timestamp_granularities[]", "word");
      f.append("timestamp_granularities[]", "segment");
      f.append("temperature", "0");
      if (/^[a-z]{2}$/.test(lang)) f.append("language", lang);
      // nomi e parole già corretti (es. Kiane Machiavelli): Whisper li scrive giusti
      const prompt = hint;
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
