// ─────────────────────────────────────────────────────────────
//  Supabase Edge Function "track" — conta le visite del sito.
//  Il sito manda { sid, first, page, ref, device } all'apertura e ogni 30 s.
//  La città si ricava dall'IP SOLO qui sul server e l'IP non viene salvato.
//  Scrive con la chiave di servizio (automatica nelle Edge Functions).
// ─────────────────────────────────────────────────────────────
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ORIGINS = ["https://rsproduction.it", "https://www.rsproduction.it", "http://localhost:3200"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|monitor/i;
const cut = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : null);

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

async function geo(req: Request): Promise<Record<string, any>> {
  // se la piattaforma passa già la posizione nelle intestazioni, usa quella
  const h = (k: string) => req.headers.get(k);
  if (h("cf-ipcity")) return { city: h("cf-ipcity"), region: h("cf-region"), country: h("cf-ipcountry"), cc: h("cf-ipcountry"), lat: Number(h("cf-iplatitude")) || null, lon: Number(h("cf-iplongitude")) || null };
  const ip = (h("x-forwarded-for") || "").split(",")[0].trim() || h("x-real-ip") || "";
  if (!ip) return {};
  try {
    const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?lang=it&fields=success,city,region,country,country_code,latitude,longitude`, { signal: AbortSignal.timeout(2500) });
    const j = await r.json();
    if (!j.success) return {};
    return { city: j.city, region: j.region, country: j.country, cc: j.country_code, lat: j.latitude, lon: j.longitude };
  } catch { return {}; }
}

Deno.serve(async (req) => {
  const head = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: head });
  if (req.method !== "POST") return new Response("no", { status: 405, headers: head });
  const origin = req.headers.get("origin") || "";
  if (!ORIGINS.includes(origin) || BOT.test(req.headers.get("user-agent") || "")) return new Response("ok", { headers: head });

  const b = await req.json().catch(() => null);
  if (!b || !UUID.test(String(b.sid))) return new Response("bad", { status: 400, headers: head });
  const now = new Date().toISOString();

  if (b.first) {
    const { data: old } = await sb.from("visits").select("sid, views").eq("sid", b.sid).maybeSingle();
    if (old) {
      await sb.from("visits").update({ last_seen: now, views: old.views + 1, page: cut(b.page, 120) }).eq("sid", b.sid);
    } else {
      const g = await geo(req);
      await sb.from("visits").insert({
        sid: b.sid, first_seen: now, last_seen: now, page: cut(b.page, 120),
        referrer: cut(b.ref, 120) || null, device: b.device === "mobile" ? "mobile" : "desktop",
        city: cut(g.city, 80), region: cut(g.region, 80), country: cut(g.country, 80), cc: cut(g.cc, 2), lat: g.lat ?? null, lon: g.lon ?? null,
      });
    }
  } else {
    await sb.from("visits").update({ last_seen: now, page: cut(b.page, 120) }).eq("sid", b.sid);
  }
  return new Response("ok", { headers: head });
});
