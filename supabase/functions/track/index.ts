// Supabase Edge Function "track" — conta le visite del sito (rsproduction.it).
// La città si ricava dall'IP solo qui sul server; l'IP non viene salvato.
// Riceve: apertura (first), battito ogni 30 s (page), eventi (ev: video, artista, chat…).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ORIGINS = ["https://rsproduction.it", "https://www.rsproduction.it", "http://localhost:3200"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|monitor/i;
const EVENTS = ["play", "artist", "filter", "audio", "chat_start", "chat_contact", "brief", "section"];
const PAGES = ["home", "work", "about", "contact"];
const cut = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);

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

async function addSection(sid: string, page: string | null) {
  if (!page || !PAGES.includes(page)) return;
  const { data } = await sb.from("visits").select("sections").eq("sid", sid).maybeSingle();
  if (data && !(data.sections || []).includes(page)) await sb.from("visits").update({ sections: [...(data.sections || []), page] }).eq("sid", sid);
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
  const page = PAGES.includes(b.page) ? b.page : "home";

  // evento (video aperto, artista cliccato, chat…)
  if (b.ev && EVENTS.includes(b.ev.type)) {
    const { count } = await sb.from("visit_events").select("id", { count: "exact", head: true }).eq("sid", b.sid);
    if ((count ?? 0) < 200) await sb.from("visit_events").insert({ sid: b.sid, type: b.ev.type, label: cut(b.ev.label, 80) });
    await sb.from("visits").update({ last_seen: now }).eq("sid", b.sid);
    return new Response("ok", { headers: head });
  }

  if (b.first) {
    const { data: old } = await sb.from("visits").select("sid, views").eq("sid", b.sid).maybeSingle();
    if (old) {
      await sb.from("visits").update({ last_seen: now, views: old.views + 1, page }).eq("sid", b.sid);
    } else {
      const g = await geo(req);
      const n = Math.max(1, Math.min(9999, Number(b.visitNo) || 1));
      await sb.from("visits").insert({
        sid: b.sid, first_seen: now, last_seen: now, page, sections: [page],
        referrer: cut(b.ref, 120), utm: cut(b.utm, 80), device: b.device === "mobile" ? "mobile" : "desktop",
        os: cut(b.os, 30), browser: cut(b.browser, 30), lang: cut(b.lang, 10), screen: cut(b.screen, 20),
        is_return: n > 1, visit_no: n,
        city: cut(g.city, 80), region: cut(g.region, 80), country: cut(g.country, 80), cc: cut(g.cc, 2), lat: g.lat ?? null, lon: g.lon ?? null,
      });
    }
  } else {
    await sb.from("visits").update({ last_seen: now, page }).eq("sid", b.sid);
    await addSection(b.sid, page);
  }
  return new Response("ok", { headers: head });
});
