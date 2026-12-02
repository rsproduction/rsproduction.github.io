// SEO: aggiorna i dati strutturati per Google (index.html), la sitemap e robots.txt.
// Usa i lavori veri del database (gli stessi del sito). Gira ogni giorno con la sincronizzazione.
// Uso: node scripts/seo.mjs
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const URL_SITE = "https://rsproduction.it/";
const ctx = { window: {} };
vm.runInNewContext(readFileSync("data.js", "utf8"), ctx);
const SITE = ctx.window.SITE;
let feed = { views: {} };
try { feed = JSON.parse(readFileSync("data/feed.json", "utf8")); } catch {}

let works = [];
try {
  const r = await fetch(`${SITE.supabase.url}/rest/v1/works?select=title,artist,role,youtube,url,date&visible=eq.true&order=date.desc`, { headers: { apikey: SITE.supabase.anonKey, Authorization: `Bearer ${SITE.supabase.anonKey}` } });
  if (r.ok) works = await r.json();
} catch {}
if (!works.length) works = (ctx.window.WORKS || []).map((w) => ({ title: w.title, artist: w.artist, role: w.credit || "Regia", youtube: w.youtube, date: w.date || `${w.year}-01-01` }));

const roleText = (role, artist) => ({
  "Regia": `Videoclip di ${artist} diretto da Riccardo Santovito, prodotto da RSPRODUCTION.`,
  "Co-regia": `Videoclip di ${artist} co-diretto da Riccardo Santovito (RSPRODUCTION).`,
  "Riprese": `Videoclip di ${artist}: riprese di Riccardo Santovito (RSPRODUCTION).`,
  "Montaggio": `Videoclip di ${artist}: montaggio di Riccardo Santovito (RSPRODUCTION).`,
  "Color": `Videoclip di ${artist}: color di Riccardo Santovito (RSPRODUCTION).`,
  "VFX": `Videoclip di ${artist}: VFX di RSPRODUCTION.`,
}[role] || `Videoclip di ${artist}: Riccardo Santovito (RSPRODUCTION) come ${String(role).toLowerCase()}.`);

const org = {
  "@type": "Organization", "@id": URL_SITE + "#rsproduction",
  name: "RSPRODUCTION", alternateName: "RS Production", url: URL_SITE,
  logo: URL_SITE + "assets/logo-white.png", image: URL_SITE + "assets/og.jpg",
  description: "Casa di produzione audiovisiva tra Milano e Napoli: videoclip, fashion film e pubblicità con la regia di Riccardo Santovito.",
  email: SITE.email,
  areaServed: [{ "@type": "City", name: "Milano" }, { "@type": "City", name: "Napoli" }, { "@type": "Country", name: "Italia" }],
  knowsAbout: ["Videoclip", "Regia", "Fashion film", "Pubblicità", "Post-produzione", "Color grading", "VFX"],
  founder: { "@type": "Person", "@id": URL_SITE + "#riccardo", name: "Riccardo Santovito", jobTitle: "Regista", worksFor: { "@id": URL_SITE + "#rsproduction" } },
  sameAs: [SITE.instagram].filter(Boolean),
};
const videos = works.filter((w) => w.youtube).map((w, i) => {
  const v = feed.views?.[w.youtube];
  return {
    "@type": "ListItem", position: i + 1,
    item: {
      "@type": "VideoObject",
      name: `${w.title} — ${w.artist}`,
      description: roleText(w.role, w.artist),
      thumbnailUrl: [`https://i.ytimg.com/vi/${w.youtube}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${w.youtube}/hqdefault.jpg`],
      uploadDate: `${String(w.date).slice(0, 10)}T12:00:00+01:00`,
      contentUrl: `https://www.youtube.com/watch?v=${w.youtube}`,
      embedUrl: `https://www.youtube.com/embed/${w.youtube}`,
      ...(w.role === "Regia" || w.role === "Co-regia" ? { director: { "@id": URL_SITE + "#riccardo" } } : {}),
      productionCompany: { "@id": URL_SITE + "#rsproduction" },
      ...(v ? { interactionStatistic: { "@type": "InteractionCounter", interactionType: { "@type": "WatchAction" }, userInteractionCount: v } } : {}),
    },
  };
});
const ld = {
  "@context": "https://schema.org",
  "@graph": [
    org,
    { "@type": "WebSite", "@id": URL_SITE + "#site", url: URL_SITE, name: "RSPRODUCTION", inLanguage: "it-IT", publisher: { "@id": URL_SITE + "#rsproduction" } },
    { "@type": "ItemList", name: "Lavori di RSPRODUCTION", itemListElement: videos },
  ],
};

// index.html: blocco tra i marcatori
let html = readFileSync("index.html", "utf8");
const block = `<!-- SEO:START (generato da scripts/seo.mjs) -->\n  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n  <!-- SEO:END -->`;
html = /<!-- SEO:START[\s\S]*?<!-- SEO:END -->/.test(html) ? html.replace(/<!-- SEO:START[\s\S]*?<!-- SEO:END -->/, block) : html.replace("</head>", `  ${block}\n</head>`);
writeFileSync("index.html", html);

const today = new Date().toISOString().slice(0, 10);
writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
  <url>
    <loc>${URL_SITE}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
${works.filter((w) => w.youtube).slice(0, 50).map((w) => `    <video:video>
      <video:thumbnail_loc>https://i.ytimg.com/vi/${w.youtube}/hqdefault.jpg</video:thumbnail_loc>
      <video:title>${(w.title + " — " + w.artist).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</video:title>
      <video:description>${roleText(w.role, w.artist).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${w.youtube}</video:player_loc>
      <video:publication_date>${String(w.date).slice(0, 10)}T12:00:00+01:00</video:publication_date>
    </video:video>`).join("\n")}
  </url>
</urlset>
`);
writeFileSync("robots.txt", `User-agent: *
Allow: /
Disallow: /inbox/
Disallow: /supabase/
Disallow: /scripts/

Sitemap: ${URL_SITE}sitemap.xml
`);
console.log(`SEO aggiornata: ${videos.length} video, sitemap e robots.txt`);
