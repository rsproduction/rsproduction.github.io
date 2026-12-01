(async () => {
  const { SITE, SERVICES } = window;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const thumb = (id, q = "maxresdefault") => `https://i.ytimg.com/vi/${id}/${q}.jpg`;
  const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " mln" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n);
  const pad2 = (n) => String(n).padStart(2, "0");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(pointer: fine)").matches;

  // Copertine YouTube: se manca quella in alta risoluzione (YouTube restituisce un'immagine grigia 120×90) usa quella standard
  const fixThumb = (img) => {
    const fallback = () => { if (img.src.includes("maxresdefault")) img.src = img.src.replace("maxresdefault", "hqdefault"); };
    img.addEventListener("error", fallback);
    img.addEventListener("load", () => { if (img.naturalWidth && img.naturalWidth <= 120) fallback(); });
    return img;
  };

  // ── Dati automatici (scritti ogni giorno da scripts/sync.mjs)
  let feed = { instagram: [], youtube: [], views: {}, updated: null };
  try { feed = { ...feed, ...(await fetch("data/feed.json", { cache: "no-store" }).then((r) => r.json())) }; } catch {}

  // ── Lavori: arrivano dal database (gestiti dall'app RS Inbox). Se il database non risponde, si usa data.js.
  const parseCredits = (txt) => String(txt || "").split("\n").map((l) => l.split(/:\s*/)).filter((p) => p.length > 1 && p[0].trim()).map(([k, ...v]) => [k.trim(), v.join(": ").trim()]);
  const igImage = (url) => (feed.instagram || []).find((p) => url && p.permalink && p.permalink.replace(/\/$/, "") === url.replace(/\/$/, ""))?.image || null;
  let WORKS = [];
  try {
    const sbc = SITE.supabase;
    const rows = await fetch(`${sbc.url}/rest/v1/works?select=*&visible=eq.true&order=date.desc`, { headers: { apikey: sbc.anonKey, Authorization: `Bearer ${sbc.anonKey}` } }).then((r) => (r.ok ? r.json() : []));
    WORKS = rows.map((r) => ({
      title: r.title, artist: r.artist, date: r.date, year: new Date(r.date).getFullYear(),
      youtube: r.youtube || null, ig: r.youtube ? null : r.url, featured: !!r.featured,
      cover: r.cover || (r.youtube ? null : igImage(r.url)),
      views: feed.views?.[r.youtube] || 0,
      credit: ["Regia", "Co-regia"].includes(r.role) ? null : r.role,
      credits: [[r.role, SITE.name], ...parseCredits(r.credits)],
    }));
  } catch {}
  if (!WORKS.length) WORKS = (window.WORKS || []).map((w) => ({ ...w, views: Math.max(w.views || 0, feed.views?.[w.youtube] || 0) }));

  // Video nuovi della playlist YouTube non ancora presenti
  for (const v of feed.youtube || []) {
    if (v.youtube && !WORKS.some((w) => w.youtube === v.youtube)) WORKS.push({ ...v, date: `${v.year}-12-31`, credits: [["Regia", SITE.name]] });
  }
  // Nuovi post Instagram (da SITE.autoSince) entrano da soli, tranne quelli già presenti o che parlano di un video già in elenco
  const known = (p) => WORKS.some((w) => (w.ig && p.permalink && w.ig.replace(/\/$/, "") === p.permalink.replace(/\/$/, "")) || String(p.caption).toUpperCase().includes(String(w.title).toUpperCase()));
  for (const p of feed.instagram || []) {
    if (!p.image || p.date < (SITE.autoSince || "9999") || known(p)) continue;
    const line = (p.caption || "").split("\n")[0].replace(/[#@]\S+/g, "").trim();
    const [left, ...right] = line.split(/\s[-–—]\s/);
    WORKS.push({ ig: p.permalink, cover: p.image, date: p.date, year: new Date(p.date).getFullYear(),
      artist: right.length ? left.trim() : "Instagram", title: (right.length ? right.join(" — ") : line || "Nuovo post").slice(0, 48), credit: null, credits: [] });
  }
  WORKS.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const totalViews = WORKS.filter((w) => !w.credit).reduce((s, w) => s + (w.views || 0), 0); // solo regia
  const poster = (w) => w.cover || (w.youtube ? thumb(w.youtube) : null);

  // ── Testi animati: spezza in parole/lettere
  const splitChars = (el) => {
    let i = 0;
    el.innerHTML = el.innerHTML.split(/<br\s*\/?>/i).map((line) =>
      line.trim().split(/\s+/).map((word) => `<span class="w">${[...word].map((c) => `<span class="ch" style="--i:${i++}">${c}</span>`).join("")}</span>`).join(" ")
    ).join("<br>");
  };
  splitChars($("#heroTitle"));
  $$(".split").forEach((el) => {
    el.innerHTML = el.textContent.trim().split(/\s+/).map((w, i) => `<span class="w"><span style="--i:${i}">${esc(w)}</span></span>`).join(" ");
  });

  // ── Hero slideshow (i video più visti) + parallax
  const heroStage = $("#heroStage");
  const heroWorks = WORKS.filter((w) => !w.credit && w.youtube).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 6);
  const slides = heroWorks.map((w) => { const img = fixThumb(new Image()); img.alt = ""; img.src = thumb(w.youtube); heroStage.appendChild(img); return img; });
  let heroCur = 0;
  const heroShow = (i) => slides.forEach((s, k) => s.classList.toggle("is-on", k === i));
  heroShow(0);
  if (!reduced && slides.length > 1) setInterval(() => heroShow((heroCur = (heroCur + 1) % slides.length)), 5000);

  // ── Contatore 0 → 84M+
  const countUp = () => {
    const el = $("#statViews"), target = Math.floor(totalViews / 1e6);
    if (reduced) { el.textContent = target + "M+"; return; }
    const t0 = performance.now(), dur = 1800;
    const tick = (t) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4); el.textContent = Math.round(target * e) + "M+"; if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };

  // ── Intro film leader (una volta per sessione)
  const intro = $("#intro");
  const ready = () => { document.body.classList.remove("is-loading"); document.body.classList.add("is-ready"); countUp(); };
  if (reduced || sessionStorage.getItem("rs_intro")) { intro.remove(); ready(); }
  else {
    document.body.classList.add("is-loading");
    let n = 3, done = false;
    const finish = () => { if (done) return; done = true; sessionStorage.setItem("rs_intro", "1"); intro.classList.add("is-out"); setTimeout(ready, 250); setTimeout(() => intro.remove(), 1000); };
    const step = setInterval(() => { n--; if (n <= 0) { clearInterval(step); finish(); } else $("#introNum").textContent = n; }, 600);
    intro.addEventListener("click", () => { clearInterval(step); finish(); });
    addEventListener("keydown", () => { clearInterval(step); finish(); }, { once: true });
  }

  // ── Marquee artisti
  const artists = [...new Set(WORKS.flatMap((w) => String(w.artist).split(/,|&|feat\.|\bx\b/i).map((a) => a.trim()).filter((a) => a && a !== "Instagram")))];
  const row = artists.map((a) => `<span>${esc(a)}</span>`).join("");
  $("#marquee").innerHTML = row + row;

  // ─────────────────────────────────────────────────────────────
  //  GALLERIA "BOBINA": uno schermo grande + pellicola di miniature
  // ─────────────────────────────────────────────────────────────
  const reel = $("#reel"), screen = $("#reelScreen"), strip = $("#reelStrip");
  const AUTOPLAY_MS = 7000;
  let list = WORKS.slice(), idx = 0, layer = null, previewTimer, autoTimer, pausedUntil = 0, inView = false, hovering = false;

  const renderStrip = () => {
    strip.innerHTML = list.map((w, i) => `
      <button class="frame" data-i="${i}" aria-label="${esc(w.artist)} — ${esc(w.title)}">
        ${poster(w) ? `<img loading="lazy" src="${esc(poster(w))}" alt="" />` : `<span class="frame__ph">${esc(w.title)}</span>`}
        <span class="frame__n">${pad2(i + 1)}</span>
        <span class="frame__t">${esc(w.title)}</span>
      </button>`).join("");
    $$("img", strip).forEach(fixThumb);
  };

  const credLabel = (w) => w.credit || (w.credits?.[0]?.[0] === "Co-regia" ? "Co-regia" : "Regia");
  const show = (i, dir = 1) => {
    if (!list.length) return;
    idx = (i + list.length) % list.length;
    const w = list[idx];
    // nuovo fotogramma con dissolvenza + leggero movimento
    const next = document.createElement("div");
    next.className = "reel__layer";
    next.style.setProperty("--dir", dir);
    next.innerHTML = poster(w) ? `<img src="${esc(poster(w))}" alt="" />` : `<span class="reel__ph">${esc(w.title)}</span>`;
    const img = $("img", next); if (img) fixThumb(img);
    screen.prepend(next);
    requestAnimationFrame(() => requestAnimationFrame(() => next.classList.add("is-in")));
    if (layer) { const old = layer; old.classList.add("is-out"); old.style.setProperty("--dir", dir); setTimeout(() => old.remove(), 1100); }
    layer = next;
    // testi
    const info = $("#reelInfo");
    info.classList.remove("is-swap"); void info.offsetWidth; info.classList.add("is-swap");
    $("#reelMeta").textContent = `${credLabel(w)} · ${w.year}${w.ig ? " · Instagram" : ""}`;
    $("#reelTitle").textContent = w.title;
    $("#reelArtist").textContent = w.artist;
    $("#reelViews").textContent = w.views >= 1e5 ? `${fmt(w.views)} visualizzazioni` : "";
    $("#reelCount").innerHTML = `<b>${pad2(idx + 1)}</b> / ${pad2(list.length)}`;
    // pellicola
    $$(".frame", strip).forEach((f, k) => f.classList.toggle("is-on", k === idx));
    const f = $(`.frame[data-i="${idx}"]`, strip);
    if (f) strip.scrollTo({ left: f.offsetLeft - strip.clientWidth / 2 + f.clientWidth / 2, behavior: reduced ? "auto" : "smooth" });
    // anteprima video muta (computer)
    clearTimeout(previewTimer);
    if (w.youtube && finePointer && !reduced) {
      previewTimer = setTimeout(() => {
        if (layer !== next) return;
        const fr = document.createElement("iframe");
        fr.className = "reel__video"; fr.tabIndex = -1; fr.title = ""; fr.allow = "autoplay; encrypted-media";
        fr.src = `https://www.youtube-nocookie.com/embed/${w.youtube}?autoplay=1&mute=1&controls=0&start=30&playsinline=1&loop=1&playlist=${w.youtube}&modestbranding=1&iv_load_policy=3&disablekb=1`;
        fr.onload = () => setTimeout(() => fr.classList.add("is-on"), 900);
        next.appendChild(fr);
      }, 1100);
    }
    restartProgress();
  };

  // avanzamento automatico con barra di progresso
  const bar = $("#reelProgress");
  const canAuto = () => !reduced && inView && !hovering && Date.now() > pausedUntil && !document.hidden;
  const restartProgress = () => {
    clearTimeout(autoTimer);
    bar.classList.remove("is-run"); void bar.offsetWidth;
    if (!canAuto()) { reel.classList.add("is-paused"); autoTimer = setTimeout(restartProgress, 1000); return; }
    reel.classList.remove("is-paused");
    bar.style.setProperty("--dur", AUTOPLAY_MS + "ms"); bar.classList.add("is-run");
    autoTimer = setTimeout(() => show(idx + 1, 1), AUTOPLAY_MS);
  };
  const userMoved = () => { pausedUntil = Date.now() + 12000; };

  // controlli
  $("#reelPrev").addEventListener("click", (e) => { e.stopPropagation(); userMoved(); show(idx - 1, -1); });
  $("#reelNext").addEventListener("click", (e) => { e.stopPropagation(); userMoved(); show(idx + 1, 1); });
  strip.addEventListener("click", (e) => { const f = e.target.closest(".frame"); if (!f) return; userMoved(); const n = +f.dataset.i; show(n, n >= idx ? 1 : -1); });
  screen.addEventListener("click", () => openWork(list[idx]));
  screen.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openWork(list[idx]); } });
  addEventListener("keydown", (e) => {
    if (!inView || $("#player").open || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === "ArrowRight") { userMoved(); show(idx + 1, 1); }
    if (e.key === "ArrowLeft") { userMoved(); show(idx - 1, -1); }
  });
  // swipe sullo schermo (telefono)
  let sx = null, sy = null;
  screen.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  screen.addEventListener("touchend", (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); userMoved(); show(idx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); }
  });
  screen.addEventListener("mouseenter", () => { hovering = true; });
  screen.addEventListener("mouseleave", () => { hovering = false; });
  new IntersectionObserver((en) => { inView = en[0].isIntersecting; }, { threshold: .35 }).observe(reel);

  // filtri
  const years = [...new Set(WORKS.map((w) => w.year))].sort((a, b) => b - a);
  const filters = [["Tutti", () => true], ["In evidenza", (w) => w.featured || w.views >= 5e6], ["Regia", (w) => !w.credit], ...years.slice(0, 2).map((y) => [String(y), (w) => w.year === y]), [`${years[years.length - 1]}–${years[2]}`, (w) => w.year <= years[2]]];
  $("#filters").innerHTML = filters.map(([l], i) => `<button aria-pressed="${i === 0}" data-f="${i}">${esc(l)}</button>`).join("");
  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    $$("#filters button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    list = WORKS.filter(filters[+b.dataset.f][1]);
    userMoved(); renderStrip(); strip.scrollTo({ left: 0 }); show(0, 1);
  });

  renderStrip();
  show(0, 1);

  // ── Telefono: barra in basso con la sezione attiva
  const tabs = $$("#tabbar a");
  const secIo = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) tabs.forEach((t) => t.classList.toggle("is-on", t.dataset.s === en.target.id));
  }), { rootMargin: "-45% 0px -45% 0px" });
  ["work", "about", "contact"].forEach((id) => secIo.observe(document.getElementById(id)));

  // ── Servizi, contatti
  $("#services").innerHTML = SERVICES.map(([t, d]) => `<li class="reveal"><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("");
  $("#year").textContent = new Date().getFullYear();

  // ── Player a tutto schermo
  const player = $("#player"), frame = $("#playerFrame"), pinfo = $("#playerInfo");
  const open = (html, infoHtml, vertical) => { frame.classList.toggle("is-vertical", !!vertical); frame.innerHTML = html; pinfo.innerHTML = infoHtml; player.showModal(); };
  const close = () => { frame.innerHTML = ""; player.close(); };
  player.addEventListener("close", () => { if (!player.open) frame.innerHTML = ""; });
  $("#playerClose").addEventListener("click", close);
  player.addEventListener("click", (e) => { if (e.target === player) close(); });
  function openWork(w) {
    if (!w) return;
    userMoved();
    $$(".reel__video", screen).forEach((v) => v.remove());
    if (w.ig) {
      const embed = w.ig.replace(/\/?(\?.*)?$/, "/") + "embed";
      return open(`<iframe src="${esc(embed)}" title="${esc(w.title)}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`,
        `<div><h3>${esc(w.title)}</h3><p>${esc(w.artist)} · ${new Date(w.date).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}</p></div><a class="muted" href="${esc(w.ig)}" target="_blank" rel="noopener">Apri su Instagram ↗</a>`, true);
    }
    open(`<iframe src="https://www.youtube-nocookie.com/embed/${w.youtube}?autoplay=1&rel=0&modestbranding=1" title="${esc(w.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`,
      `<div><h3>${esc(w.title)}</h3><p>${esc(w.artist)} · ${w.year}${w.views >= 1e5 ? " · " + fmt(w.views) + " visualizzazioni" : ""}</p></div>
       <dl class="player__credits">${(w.credits || []).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`);
  }

  // ── Cursore personalizzato + pulsanti magnetici
  if (finePointer && !reduced) {
    const cur = $("#cursor"), label = $("#cursorLabel");
    document.body.classList.add("has-cursor");
    let x = innerWidth / 2, y = innerHeight / 2, cx = x, cy = y;
    addEventListener("mousemove", (e) => { x = e.clientX; y = e.clientY; cur.classList.add("is-on"); }, { passive: true });
    const loop = () => { cx += (x - cx) * .22; cy += (y - cy) * .22; cur.style.transform = `translate(${cx}px, ${cy}px)`; requestAnimationFrame(loop); };
    loop();
    document.addEventListener("mouseover", (e) => {
      const big = e.target.closest(".reel__screen"), link = e.target.closest("a, button");
      const nav = e.target.closest(".reel__nav");
      cur.classList.toggle("is-big", !!big && !nav);
      cur.classList.toggle("is-link", (!big || nav) && !!link);
      label.textContent = big && !nav ? "Guarda" : "";
    });
    $$(".magnetic").forEach((m) => {
      m.addEventListener("mousemove", (e) => { const r = m.getBoundingClientRect(); m.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .3}px, ${(e.clientY - r.top - r.height / 2) * .4}px)`; });
      m.addEventListener("mouseleave", () => { m.style.transform = ""; });
    });
    addEventListener("mousemove", (e) => { if (scrollY < innerHeight) heroStage.style.transform = `translate(${(e.clientX / innerWidth - .5) * -24}px, ${(e.clientY / innerHeight - .5) * -16}px)`; }, { passive: true });
  }

  // ── Nav che si nasconde scendendo + reveal allo scroll
  const nav = $("#nav"); let lastY = 0;
  addEventListener("scroll", () => {
    const y = scrollY;
    nav.classList.toggle("is-scrolled", y > 40);
    nav.classList.toggle("is-hidden", y > 300 && y > lastY);
    lastY = y;
  }, { passive: true });
  const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); } }), { threshold: .15 });
  $$(".reveal, .split").forEach((el, i) => { if (el.classList.contains("reveal")) el.style.transitionDelay = (i % 2) * 90 + "ms"; io.observe(el); });
})();
