// ─────────────────────────────────────────────────────────────
//  Sync giornaliero: Instagram (API ufficiale Meta) + playlist YouTube
//  Uso:  IG_TOKEN=... YT_PLAYLIST_ID=... node scripts/sync.mjs
//  Scrive data/feed.json e salva le anteprime in assets/ig/.
//  Se una fonte non risponde, mantiene i dati del giorno prima.
// ─────────────────────────────────────────────────────────────
import { readFile, writeFile, mkdir, readdir, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const feedPath = join(root, "data", "feed.json");
const igDir = join(root, "assets", "ig");
const { IG_TOKEN, YT_PLAYLIST_ID } = process.env;
const IG_LIMIT = 8;

const prev = JSON.parse(await readFile(feedPath, "utf8").catch(() => "{}"));
const feed = { updated: prev.updated ?? null, instagram: prev.instagram || [], youtube: prev.youtube || [], views: prev.views || {} };

// ── Instagram ────────────────────────────────────────────────
async function syncInstagram() {
  if (!IG_TOKEN) { console.log("IG: IG_TOKEN mancante, salto."); return "skip"; }
  const fields = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp";
  // Token "Instagram Login" (IGAA…) → graph.instagram.com; token di sistema/Facebook (EAA…) → graph.facebook.com con l'ID dell'account
  const IG_USER_ID = process.env.IG_USER_ID || "17841405655538514"; // @_rsproduction_
  const urls = [
    `https://graph.instagram.com/me/media?fields=${fields}&limit=${IG_LIMIT}&access_token=${IG_TOKEN}`,
    `https://graph.facebook.com/v21.0/${IG_USER_ID}/media?fields=${fields}&limit=${IG_LIMIT}&access_token=${IG_TOKEN}`,
  ];
  let json = null, lastErr = "";
  for (const u of urls) {
    const res = await fetch(u);
    const j = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(j.data)) { json = j; break; }
    lastErr = j.error?.message || res.status;
  }
  if (!json) throw new Error("IG: " + lastErr);

  await mkdir(igDir, { recursive: true });
  const posts = [];
  for (const m of json.data) {
    const src = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url;
    let image = null;
    if (src) {
      const img = await fetch(src);
      if (img.ok) { image = `assets/ig/${m.id}.jpg`; await writeFile(join(root, image), Buffer.from(await img.arrayBuffer())); }
    }
    posts.push({
      id: m.id,
      type: m.media_product_type === "REELS" ? "REEL" : m.media_type,
      date: m.timestamp,
      caption: (m.caption || "").trim(),
      permalink: m.permalink,
      image,
    });
  }
  // elimina anteprime di post non più tra gli ultimi
  const keep = new Set(posts.map((p) => `${p.id}.jpg`));
  for (const f of await readdir(igDir)) if (f.endsWith(".jpg") && !keep.has(f)) await unlink(join(igDir, f));
  feed.instagram = posts;
  console.log(`IG: ${posts.length} post aggiornati.`);

  // scheda del token (solo tipo e scadenze, MAI il token): serve a capire se e come va rinnovato
  try {
    const dbg = await fetch(`https://graph.facebook.com/v21.0/debug_token?input_token=${IG_TOKEN}&access_token=${IG_TOKEN}`).then((x) => x.json());
    const d = dbg.data || {};
    const when = (s) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : "mai");
    const me = await fetch(`https://graph.facebook.com/v21.0/me?fields=id,category&access_token=${IG_TOKEN}`).then((x) => x.json()).catch(() => ({}));
    const perms = await fetch(`https://graph.facebook.com/v21.0/me/permissions?access_token=${IG_TOKEN}`).then((x) => x.json()).catch(() => ({}));
    feed.igToken = {
      kind: IG_TOKEN.slice(0, 4) === "IGAA" ? "instagram" : "facebook", type: d.type || null, valid: !!d.is_valid, expires: when(d.expires_at), dataAccessExpires: when(d.data_access_expires_at),
      debugError: dbg.error?.message?.slice(0, 120) || null, meIsPage: !!me.category, meError: me.error?.message?.slice(0, 120) || null,
      permsError: perms.error?.message?.slice(0, 120) || null, perms: (perms.data || []).filter((p) => p.status === "granted").map((p) => p.permission),
      checked: new Date().toISOString().slice(0, 10),
    };
    console.log("IG token:", JSON.stringify(feed.igToken));
  } catch (e) { console.log("IG token: scheda non disponibile"); }

  // allunga la validità del token (dura 60 giorni; il rinnovo è consentito una volta ogni 24 ore)
  const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${IG_TOKEN}`).then((x) => x.json()).catch(() => ({}));
  if (r.expires_in) feed.igTokenDaysLeft = Math.floor(r.expires_in / 86400);
  if (r.access_token && r.access_token !== IG_TOKEN) console.log("IG: ATTENZIONE, Meta ha restituito un token nuovo: aggiorna il secret IG_TOKEN su GitHub.");
}

// ── YouTube: playlist pubblica dei tuoi lavori (feed RSS, nessuna chiave API) ──
const clean = (t) => t.replace(/\s*[([](official|video|videoclip|ufficiale|prod\.?)[^)\]]*[)\]]/gi, "").trim();
const tag = (xml, name) => (xml.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`)) || [])[1] || "";
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

async function syncYouTube() {
  if (!YT_PLAYLIST_ID) { console.log("YT: YT_PLAYLIST_ID mancante, salto."); return "skip"; }
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${YT_PLAYLIST_ID}`);
  if (!res.ok) throw new Error("YT: " + res.status);
  const xml = await res.text();
  feed.youtube = xml.split("<entry>").slice(1).map((e) => {
    const full = clean(decode(tag(e, "title")));
    const [artist, ...rest] = full.split(/\s[-–—]\s/);
    const views = Number((e.match(/<media:statistics views="(\d+)"/) || [])[1] || 0);
    return { youtube: tag(e, "yt:videoId"), artist: rest.length ? artist.trim() : "", title: (rest.length ? rest.join(" - ") : full).trim(), year: new Date(tag(e, "published")).getFullYear(), views };
  });
  console.log(`YT: ${feed.youtube.length} video dalla playlist.`);
}

// ── Visualizzazioni aggiornate di tutti i video del sito (data.js) ──
// Legge il conteggio pubblico dalla pagina di ogni video. Se un video non risponde, tiene il valore di ieri.
async function syncViews() {
  const { runInNewContext } = await import("node:vm");
  const ctx = { window: {} };
  runInNewContext(await readFile(join(root, "data.js"), "utf8"), ctx);
  // + i video aggiunti dall'app RS Inbox (tabella works, lettura pubblica)
  let appIds = [];
  const sbc = ctx.window.SITE?.supabase;
  if (sbc?.url) {
    appIds = await fetch(`${sbc.url}/rest/v1/works?select=youtube&visible=eq.true`, { headers: { apikey: sbc.anonKey, Authorization: `Bearer ${sbc.anonKey}` } })
      .then((r) => (r.ok ? r.json() : [])).then((rows) => rows.map((r) => r.youtube)).catch(() => []);
  }
  const ids = [...new Set([...(ctx.window.WORKS || []).map((w) => w.youtube), ...feed.youtube.map((v) => v.youtube), ...appIds])].filter(Boolean);
  const views = { ...(prev.views || {}) };
  let ok = 0;
  for (const id of ids) {
    try {
      const html = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, { headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en" } }).then((r) => r.text());
      const n = Number((html.match(/"viewCount":"(\d+)"/) || [])[1]);
      if (n > 0) { views[id] = Math.max(n, views[id] || 0); ok++; }
    } catch {}
    await new Promise((r) => setTimeout(r, 400)); // gentile con YouTube
  }
  feed.views = views;
  console.log(`Views: aggiornati ${ok}/${ids.length} video.`);
  if (!ok) throw new Error("nessun video letto");
}

for (const [name, fn] of [["Instagram", syncInstagram], ["YouTube", syncYouTube], ["Views", syncViews]]) {
  try { if ((await fn()) !== "skip") feed.updated = new Date().toISOString(); } catch (e) { console.error(`${name}: errore, tengo i dati precedenti →`, e.message); }
}
await writeFile(feedPath, JSON.stringify(feed, null, 2) + "\n");
console.log("feed.json scritto.");
