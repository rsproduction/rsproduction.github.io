// Supabase Edge Function "views" — visualizzazioni YouTube in tempo reale per il contatore del sito.
// GET ?ids=ID1,ID2,…  →  { views: { ID: numero }, at: timestamp }
// Fonti: YouTube; se da Supabase viene bloccato, Return YouTube Dislike; infine la pagina del video.
// Ogni video viene richiesto a YouTube al massimo una volta al minuto (cache in memoria).
const ORIGINS = ["https://rsproduction.it", "https://www.rsproduction.it", "http://localhost:3200"];
const ID = /^[A-Za-z0-9_-]{11}$/;
const TTL = 60_000;
const cache = new Map<string, { n: number; t: number }>();

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    Vary: "Origin",
  };
}

async function fromPlayer(id: string): Promise<number> {
  const r = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ videoId: id, context: { client: { clientName: "WEB", clientVersion: "2.20241201.00.00", hl: "it" } } }),
    signal: AbortSignal.timeout(3000),
  });
  const j = await r.json();
  return Number(j?.videoDetails?.viewCount) || 0;
}

async function fromPage(id: string): Promise<number> {
  const html = await fetch(`https://www.youtube.com/watch?v=${id}&hl=it`, {
    headers: { "accept-language": "it", cookie: "CONSENT=YES+1" },
    signal: AbortSignal.timeout(6000),
  }).then((r) => r.text());
  return Number((html.match(/"viewCount":"(\d+)"/) || [])[1]) || 0;
}

// Riserva: Return YouTube Dislike (stesso numero pubblico di YouTube, cache di 3 minuti)
async function fromRyd(id: string): Promise<number> {
  const j = await fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${id}`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json());
  return Number(j?.viewCount) || 0;
}

async function count(id: string): Promise<number> {
  const c = cache.get(id);
  if (c && Date.now() - c.t < TTL) return c.n;
  let n = 0;
  try { n = await fromPlayer(id); } catch {}
  if (!n) try { n = await fromRyd(id); } catch {}
  if (!n) try { n = await fromPage(id); } catch {}
  if (n) cache.set(id, { n: Math.max(n, c?.n || 0), t: Date.now() });
  return n || c?.n || 0;
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") || "").split(",").filter((s) => ID.test(s)))].slice(0, 80);
  const out: Record<string, number> = {};
  await Promise.all(ids.map(async (id) => { const n = await count(id); if (n) out[id] = n; }));
  return new Response(JSON.stringify({ views: out, at: Date.now() }), {
    headers: { ...h, "content-type": "application/json", "cache-control": "public, max-age=30" },
  });
});
