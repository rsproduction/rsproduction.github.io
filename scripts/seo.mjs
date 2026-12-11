// SEO: dati strutturati per Google, pagine statiche dei lavori, sitemap e robots.txt.
// Usa i lavori veri del database (gli stessi del sito). Gira a ogni pubblicazione e ogni giorno.
// Uso: node scripts/seo.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from "node:fs";
import vm from "node:vm";

const U = "https://rsproduction.it/";
const ctx = { window: {} };
vm.runInNewContext(readFileSync("data.js", "utf8"), ctx);
const SITE = ctx.window.SITE;
let feed = { views: {} };
try { feed = JSON.parse(readFileSync("data/feed.json", "utf8")); } catch {}

// Se il database non risponde ci si ferma: restano online le pagine di ieri.
const res = await fetch(`${SITE.supabase.url}/rest/v1/works?select=title,artist,role,youtube,date,credits&visible=eq.true&order=date.desc`, { headers: { apikey: SITE.supabase.anonKey, Authorization: `Bearer ${SITE.supabase.anonKey}` } });
if (!res.ok) throw new Error("database: " + res.status);
const rows = await res.json();
if (!rows.length) throw new Error("nessun lavoro nel database");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slugify = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " e ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const seen = new Set();
const works = rows.filter((w) => /^[\w-]{11}$/.test(w.youtube || "")).map((w) => {
  let slug = slugify(`${w.artist} ${w.title}`).slice(0, 80);
  if (!slug || seen.has(slug)) slug += "-" + slugify(w.youtube);
  seen.add(slug);
  const credits = String(w.credits || "").split("\n").map((l) => l.split(/:\s*/)).filter((p) => p.length > 1 && p[0].trim()).map(([k, ...v]) => [k.trim(), v.join(": ").trim()]);
  return { ...w, slug, url: `${U}lavori/${slug}/`, day: String(w.date).slice(0, 10), year: String(w.date).slice(0, 4), credits, views: feed.views?.[w.youtube] || 0,
    directed: ["Regia", "Co-regia"].includes(w.role),
    produced: credits.some(([k, v]) => /^produzione$/i.test(k) && /rsproduction/i.test(v)) };
});

const ROLE = { "Regia": "diretto da Riccardo Santovito", "Co-regia": "co-diretto da Riccardo Santovito", "Riprese": "con le riprese di Riccardo Santovito", "Montaggio": "con il montaggio di Riccardo Santovito", "Color": "con il color di Riccardo Santovito", "VFX": "con i VFX di Riccardo Santovito" };
const roleText = (w) => `${w.title} di ${w.artist} (${w.year}): videoclip ${ROLE[w.role] || `con Riccardo Santovito come ${String(w.role).toLowerCase()}`}${w.produced ? ", produzione RSPRODUCTION" : ""}.`;
const mln = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " milioni di" : n.toLocaleString("it-IT"));
const dateIt = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
const totalM = Math.floor(works.reduce((s, w) => s + w.views, 0) / 1e6); // tutti i video, anche con un altro ruolo

// miniatura più grande realmente disponibile
await Promise.all(works.map(async (w) => {
  const max = `https://i.ytimg.com/vi/${w.youtube}/maxresdefault.jpg`;
  w.hasMax = await fetch(max, { method: "HEAD" }).then((r) => r.ok).catch(() => false);
  w.hq = `https://i.ytimg.com/vi/${w.youtube}/hqdefault.jpg`;
  w.thumb = w.hasMax ? max : w.hq;
}));

// ── dati strutturati
const org = {
  "@type": "Organization", "@id": U + "#rsproduction", name: "RSPRODUCTION", alternateName: ["RS Production", "RSPRODUCTION Riccardo Santovito"], url: U,
  logo: U + "assets/logo-white.png", image: U + "assets/og.jpg",
  description: "Casa di produzione di videoclip tra Milano e Napoli, fondata dal regista Riccardo Santovito.",
  email: SITE.email,
  areaServed: [{ "@type": "City", name: "Milano" }, { "@type": "City", name: "Napoli" }, { "@type": "Country", name: "Italia" }],
  knowsAbout: ["Videoclip", "Regia", "Fashion film", "Pubblicità", "Post-produzione", "Color grading", "VFX"],
  founder: { "@id": U + "#riccardo" }, sameAs: [SITE.instagram].filter(Boolean),
};
const person = { "@type": "Person", "@id": U + "#riccardo", name: "Riccardo Santovito", jobTitle: "Regista", url: U + "riccardo-santovito/", worksFor: { "@id": U + "#rsproduction" } };
const site = { "@type": "WebSite", "@id": U + "#site", url: U, name: "RSPRODUCTION", alternateName: "rsproduction.it", inLanguage: "it-IT", publisher: { "@id": U + "#rsproduction" } };
const list = (ws, name) => ({ "@type": "ItemList", name, itemListElement: ws.map((w, i) => ({ "@type": "ListItem", position: i + 1, name: `${w.title} — ${w.artist}`, url: w.url })) });
const crumbs = (...c) => ({ "@type": "BreadcrumbList", itemListElement: [["RSPRODUCTION", U], ...c].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) });
const video = (w) => ({
  "@type": "VideoObject", name: `${w.title} — ${w.artist}`, description: roleText(w), thumbnailUrl: w.hasMax ? [w.thumb, w.hq] : [w.hq],
  uploadDate: `${w.day}T12:00:00+01:00`, embedUrl: `https://www.youtube.com/embed/${w.youtube}`, url: w.url,
  ...(w.directed ? { director: { "@id": U + "#riccardo" } } : {}),
  ...(w.produced ? { productionCompany: { "@id": U + "#rsproduction" } } : {}),
  ...(w.views ? { interactionStatistic: { "@type": "InteractionCounter", interactionType: { "@type": "WatchAction" }, userInteractionCount: w.views } } : {}),
});
const ldTag = (...g) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": g }).replace(/</g, "\\u003c")}</script>`;

// ── pagine statiche
const index = readFileSync("index.html", "utf8");
const VER = (index.match(/styles\.css\?v=(\d+)/) || [])[1] || "1";
const page = ({ path, title, desc, image = U + "assets/og.jpg", type = "website", ld, body }) => {
  const url = U + path;
  mkdirSync(path, { recursive: true });
  writeFileSync(path + "index.html", `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}" />
  <link rel="canonical" href="${url}" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-video-preview:-1" />
  <meta name="theme-color" content="#08080a" />
  <meta property="og:type" content="${type}" />
  <meta property="og:site_name" content="RSPRODUCTION" />
  <meta property="og:locale" content="it_IT" />
  <meta property="og:url" content="${url}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(desc)}" />
  <meta property="og:image" content="${image}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" href="/assets/favicon.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/styles.css?v=${VER}" />
  <link rel="stylesheet" href="/pages.css?v=${VER}" />
  ${ldTag(...ld)}
</head>
<body class="pg">
  <header class="pg__top">
    <a href="/" aria-label="RSPRODUCTION — home"><img src="/assets/logo-white.png" alt="RSPRODUCTION" width="64" /></a>
    <nav><a href="/lavori/">Lavori</a><a href="/produzione-videoclip/">Videoclip</a><a href="/riccardo-santovito/">Il regista</a><a class="pg__cta" href="/#contact">Contattaci</a></nav>
  </header>
  <main class="pg__main">
${body}
  </main>
  <footer class="footer">
    <img src="/assets/logo-white.png" alt="RSPRODUCTION" />
    <p class="muted"><a class="link" href="/lavori/">Tutti i lavori</a> · <a class="link" href="/produzione-videoclip/">Produzione videoclip</a> · <a class="link" href="/riccardo-santovito/">Riccardo Santovito</a> · <a class="link" href="/privacy">Privacy</a> · <a class="link" href="${esc(SITE.instagram)}" target="_blank" rel="noopener">Instagram ↗</a></p>
  </footer>
  <script src="/data.js?v=${VER}"></script>
  <script src="/track.js?v=${VER}" defer></script>
</body>
</html>
`);
};
const card = (w) => `<a class="pg__card" href="/lavori/${w.slug}/"><img loading="lazy" src="${w.thumb}" alt="${esc(`${w.title} di ${w.artist}, videoclip`)}" width="480" height="270" /><b>${esc(w.title)}</b><span>${esc(w.artist)} · ${esc(w.role)} · ${w.year}</span></a>`;
const grid = (ws) => `<div class="pg__grid">${ws.map(card).join("")}</div>`;
const cta = `<aside class="pg__box"><h2>Hai un progetto?</h2><p>Raccontacelo in pochi minuti: rispondi alle domande in chat e ti ricontattiamo noi.</p><a class="chat__send chat__send--big" href="/#contact">Raccontaci il tuo progetto</a></aside>`;
const top = [...works].filter((w) => w.directed).sort((a, b) => b.views - a.views);
const names = (w) => w.artist.split(/,|&|feat\./i).map((x) => x.trim()).filter(Boolean);
const artistsDir = [...new Set(top.flatMap(names))];

// pulizia di pagine di lavori tolti dall'app
try { for (const d of readdirSync("lavori")) if (d !== "index.html" && !seen.has(d)) rmSync(`lavori/${d}`, { recursive: true, force: true }); } catch {}

for (const w of works) {
  const mine = new Set(names(w));
  const rel = [...works.filter((x) => x !== w && names(x).some((n) => mine.has(n))), ...top.filter((x) => x !== w && !names(x).some((n) => mine.has(n)))].slice(0, 6);
  page({
    path: `lavori/${w.slug}/`, type: "video.other", image: w.thumb,
    title: `${w.title} — ${w.artist} | ${w.role} Riccardo Santovito`.length <= 48 ? `${w.title} — ${w.artist} | ${w.role} Riccardo Santovito · RSPRODUCTION` : `${w.title} — ${w.artist} | ${w.directed ? w.role + " Riccardo Santovito" : "RSPRODUCTION"}`,
    desc: `${roleText(w)} Guarda il video${w.credits.length ? " e i crediti" : ""}.`,
    ld: [org, person, video(w), crumbs(["Lavori", U + "lavori/"], [w.title, w.url])],
    body: `    <p class="pg__crumb"><a href="/">RSPRODUCTION</a> / <a href="/lavori/">Lavori</a></p>
    <h1>${esc(w.title)}</h1>
    <p class="pg__sub">${esc(w.artist)}</p>
    <div class="pg__video"><iframe src="https://www.youtube-nocookie.com/embed/${w.youtube}?rel=0" title="${esc(`${w.title} — ${w.artist}`)}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
    <p class="lead">${esc(roleText(w))}</p>
    <dl class="pg__dl"><div><dt>Artista</dt><dd>${esc(w.artist)}</dd></div><div><dt>${esc(w.role)}</dt><dd><a href="/riccardo-santovito/">Riccardo Santovito</a></dd></div><div><dt>Uscita</dt><dd>${dateIt(w.day)}</dd></div>${w.views >= 1e5 ? `<div><dt>YouTube</dt><dd>${mln(w.views)} visualizzazioni</dd></div>` : ""}${w.credits.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    <h2>Altri lavori</h2>
    ${grid(rel)}
    ${cta}`,
  });
}

page({
  path: "lavori/", title: "Lavori: videoclip e regia | RSPRODUCTION Milano e Napoli",
  desc: `Tutti i lavori di RSPRODUCTION e del regista Riccardo Santovito: ${works.length} videoclip con ${artistsDir.slice(0, 6).join(", ")} e altri.`,
  ld: [org, person, list(works, "Lavori di RSPRODUCTION"), crumbs(["Lavori", U + "lavori/"])],
  body: `    <p class="pg__crumb"><a href="/">RSPRODUCTION</a></p>
    <h1>Lavori</h1>
    <p class="lead">Videoclip a cui ha lavorato Riccardo Santovito, regista e fondatore di RSPRODUCTION. Su ogni scheda trovi il suo ruolo e i crediti.</p>
    ${grid(works)}
    ${cta}`,
});

page({
  path: "produzione-videoclip/", title: "Produzione videoclip Milano e Napoli | RSPRODUCTION",
  desc: "Casa di produzione di videoclip tra Milano e Napoli: concept, regia, riprese, montaggio, color e VFX. Guarda i lavori e richiedi un preventivo in chat.",
  ld: [org, person, { "@type": "Service", name: "Produzione videoclip", serviceType: "Produzione videoclip musicali", provider: { "@id": U + "#rsproduction" }, areaServed: ["Milano", "Napoli", "Italia"], url: U + "produzione-videoclip/" }, list(top.slice(0, 9), "Videoclip di RSPRODUCTION"), crumbs(["Produzione videoclip", U + "produzione-videoclip/"])],
  body: `    <p class="pg__crumb"><a href="/">RSPRODUCTION</a></p>
    <h1>Produzione videoclip a Milano e Napoli</h1>
    <p class="lead">RSPRODUCTION è una casa di produzione di videoclip tra Milano e Napoli. Seguiamo il video dall'idea alla consegna, con la regia di Riccardo Santovito.</p>
    <h2>Cosa facciamo</h2>
    <ul class="pg__list"><li><b>Idea e treatment.</b> Arrivi con un concept preciso o con due spunti: se non ce l'hai, te lo proponiamo noi.</li><li><b>Regia e riprese.</b> A Milano, a Napoli o in un'altra città.</li><li><b>Produzione.</b> Troupe, location e casting, quando servono.</li><li><b>Post-produzione.</b> Montaggio, color e VFX.</li></ul>
    <h2>Videoclip diretti da Riccardo Santovito</h2>
    <p>Tra gli artisti: ${esc(artistsDir.slice(0, 12).join(", "))}. Oltre ${totalM} milioni di visualizzazioni su YouTube.</p>
    ${grid(top.slice(0, 9))}
    <p><a class="pg__more" href="/lavori/">Vedi tutti i lavori →</a></p>
    <h2>Domande frequenti</h2>
    <h3>Come chiedo un preventivo per un videoclip?</h3><p>Apri la chat sul sito e rispondi alle domande: artista, brano, idea, data di uscita, città e budget. Poi ti ricontattiamo via email o WhatsApp.</p>
    <h3>Quanto costa un videoclip?</h3><p>Dipende da idea, troupe, location e post-produzione. Nella chat indichi la fascia di budget che hai in mente e ti proponiamo la soluzione adatta.</p>
    <h3>Serve avere già un'idea?</h3><p>No. Puoi scegliere "Proponete voi" e il concept lo prepariamo noi.</p>
    <h3>Dove girate?</h3><p>Tra Milano e Napoli. Se vuoi girare in un'altra città, scrivilo nella chat.</p>
    ${cta}`,
});

page({
  path: "riccardo-santovito/", type: "profile", title: "Riccardo Santovito, regista di videoclip | RSPRODUCTION",
  desc: `Riccardo Santovito è regista e fondatore di RSPRODUCTION, tra Milano e Napoli. Videoclip per ${artistsDir.slice(0, 5).join(", ")} e altri artisti.`,
  ld: [org, { "@type": "ProfilePage", mainEntity: { "@id": U + "#riccardo" } }, person, list(top, "Videoclip diretti da Riccardo Santovito"), crumbs(["Riccardo Santovito", U + "riccardo-santovito/"])],
  body: `    <p class="pg__crumb"><a href="/">RSPRODUCTION</a></p>
    <h1>Riccardo Santovito</h1>
    <p class="pg__sub">Regista di videoclip, fondatore di RSPRODUCTION</p>
    <p class="lead">Lavora tra Milano e Napoli. Ha diretto o co-diretto ${top.length} dei videoclip presenti su questo sito, con ${esc(artistsDir.slice(0, 8).join(", "))} e altri artisti. I video a cui ha lavorato superano i ${totalM} milioni di visualizzazioni su YouTube.</p>
    <h2>Regia e co-regia</h2>
    ${grid([...top].sort((a, b) => b.day.localeCompare(a.day)))}
    ${works.some((w) => !w.directed) ? `<h2>Altri ruoli</h2>\n    ${grid(works.filter((w) => !w.directed))}` : ""}
    ${cta}`,
});

// ── home: dati strutturati
const block = `<!-- SEO:START (generato da scripts/seo.mjs) -->\n  ${ldTag(org, person, site, list(works, "Lavori di RSPRODUCTION"))}\n  <!-- SEO:END -->`;
writeFileSync("index.html", index.replace(/<!-- SEO:START[\s\S]*?<!-- SEO:END -->/, () => block));

// ── sitemap
const newest = works.map((w) => w.day).sort().pop();
const url = (path, mod, extra = "") => `  <url>\n    <loc>${U}${path}</loc>\n    <lastmod>${mod}</lastmod>${extra}\n  </url>`;
writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${[url("", newest), url("lavori/", newest), url("produzione-videoclip/", newest), url("riccardo-santovito/", newest), ...works.map((w) => url(`lavori/${w.slug}/`, w.day, `
    <video:video>
      <video:thumbnail_loc>${w.hq}</video:thumbnail_loc>
      <video:title>${esc(`${w.title} — ${w.artist}`)}</video:title>
      <video:description>${esc(roleText(w))}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${w.youtube}</video:player_loc>
      <video:publication_date>${w.day}T12:00:00+01:00</video:publication_date>
    </video:video>`))].join("\n")}
</urlset>
`);
writeFileSync("robots.txt", `User-agent: *\nAllow: /\nDisallow: /inbox/\nDisallow: /supabase/\nDisallow: /scripts/\n\nSitemap: ${U}sitemap.xml\n`);
console.log(`SEO aggiornata: ${works.length} pagine lavoro + 3 pagine, sitemap e robots.txt`);
