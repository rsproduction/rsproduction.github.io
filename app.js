(async () => {
  const { SITE, SERVICES } = window;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const thumb = (id, q = "maxresdefault") => `https://i.ytimg.com/vi/${id}/${q}.jpg`;
  const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " mln" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(pointer: fine)").matches;
  const onThumbError = (img) => img.addEventListener("error", () => { if (img.src.includes("maxresdefault")) img.src = img.src.replace("maxresdefault", "hqdefault"); }, { once: true });

  // ── Dati automatici (scritti ogni giorno da scripts/sync.mjs). Se mancano, il sito usa solo data.js.
  let feed = { instagram: [], youtube: [], updated: null };
  try { feed = { ...feed, ...(await fetch("data/feed.json", { cache: "no-store" }).then((r) => r.json())) }; } catch {}

  // Lavori = data.js + video nuovi dalla playlist YouTube non ancora presenti
  const WORKS = [...window.WORKS];

  // Lavori aggiunti dall'app RS Inbox (tabella "works" su Supabase): compaiono subito, senza ripubblicare
  try {
    const sbc = SITE.supabase;
    const rows = await fetch(`${sbc.url}/rest/v1/works?select=*&visible=eq.true&order=date.desc`, { headers: { apikey: sbc.anonKey, Authorization: `Bearer ${sbc.anonKey}` } }).then((r) => (r.ok ? r.json() : []));
    const recent = Date.now() - 90 * 864e5;
    const fresh = [], older = [];
    for (const r of rows) {
      if (r.youtube && WORKS.some((w) => w.youtube === r.youtube)) continue; // già presente
      const credits = String(r.credits || "").split("\n").map((l) => l.split(/:\s*/)).filter((p) => p.length > 1 && p[0].trim()).map(([k, ...v]) => [k.trim(), v.join(": ").trim()]);
      const w = {
        title: r.title, artist: r.artist, year: new Date(r.date).getFullYear(), date: r.date,
        youtube: r.youtube || null, ig: r.youtube ? null : r.url, views: 0,
        credit: ["Regia", "Co-regia"].includes(r.role) ? null : r.role,
        credits: [[r.role === "Co-regia" ? "Co-regia" : r.role, SITE.name], ...credits],
      };
      (new Date(r.date) >= recent ? fresh : older).push(w);
    }
    WORKS.unshift(...fresh); // i lavori recenti in cima
    WORKS.push(...older);    // quelli di archivio in fondo
  } catch {}
  for (const v of feed.youtube || []) {
    if (!WORKS.some((w) => w.youtube === v.youtube)) WORKS.unshift({ ...v, credits: v.credits || [["Regia", SITE.name]] });
  }
  for (const v of feed.youtube || []) { const w = WORKS.find((x) => x.youtube === v.youtube); if (w && v.views) w.views = v.views; }
  // Nuovi post Instagram (da SITE.autoSince in poi) entrano nei Lavori in automatico,
  // tranne quelli che parlano di un video già in griglia (es. il carosello di un videoclip su YouTube).
  const known = (cap) => WORKS.some((w) => String(cap).toUpperCase().includes(String(w.title).toUpperCase()));
  const igWorks = (feed.instagram || [])
    .filter((p) => p.image && p.date >= (SITE.autoSince || "9999") && !known(p.caption))
    .map((p) => {
      const line = (p.caption || "").split("\n")[0].replace(/[#@]\S+/g, "").trim();
      const [left, ...right] = line.split(/\s[-–—]\s/);
      return { ig: p.permalink, image: p.image, year: new Date(p.date).getFullYear(), date: p.date, video: p.type === "REEL" || p.type === "VIDEO",
        artist: right.length ? left.trim() : "Instagram", title: (right.length ? right.join(" — ") : line || "Nuovo post").slice(0, 48), credit: null };
    });
  WORKS.unshift(...igWorks);
  // visualizzazioni aggiornate ogni giorno da scripts/sync.mjs: il contatore sale da solo
  for (const w of WORKS) { const n = feed.views?.[w.youtube]; if (n > (w.views || 0)) w.views = n; }
  const totalViews = WORKS.filter((w) => !w.credit).reduce((s, w) => s + (w.views || 0), 0); // solo regia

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
  const stage = $("#heroStage");
  const heroWorks = WORKS.filter((w) => !w.credit).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 6);
  const slides = heroWorks.map((w) => { const img = new Image(); img.alt = ""; img.src = thumb(w.youtube); onThumbError(img); stage.appendChild(img); return img; });
  let cur = 0;
  const show = (i) => slides.forEach((s, k) => s.classList.toggle("is-on", k === i));
  show(0);
  if (!reduced) setInterval(() => show((cur = (cur + 1) % slides.length)), 5000);

  // ── Contatore 0 → 80M+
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
  const artists = [...new Set(WORKS.flatMap((w) => String(w.artist).split(/,|&|feat\.|\bx\b/i).map((a) => a.trim()).filter(Boolean)))];
  const row = artists.map((a) => `<span>${esc(a)}</span>`).join("");
  $("#marquee").innerHTML = row + row;

  // ── Griglia lavori
  const grid = $("#workGrid");
  grid.innerHTML = WORKS.map((w, i) => `
    <button class="card reveal" data-i="${i}" aria-label="Guarda ${esc(w.artist)} — ${esc(w.title)}">
      <div class="card__media">
        ${w.image || w.youtube ? `<img loading="lazy" src="${w.image ? esc(w.image) : thumb(w.youtube)}" alt="" />` : `<span class="card__ph">${esc(w.title)}</span>`}
        ${w.ig ? `<span class="card__credit">Instagram</span>` : ""}
        ${w.views >= 1e6 ? `<span class="card__views">${fmt(w.views)} visualizzazioni</span>` : ""}
        ${w.credit ? `<span class="card__credit">${esc(w.credit)}</span>` : ""}
      </div>
      <div class="card__meta">
        <div class="card__title">${esc(w.title)}</div>
        <div class="card__artist">${esc(w.artist)} · ${w.year}</div>
      </div>
    </button>`).join("");
  $$("img", grid).forEach(onThumbError);

  // ── Filtri con animazione FLIP
  const years = [...new Set(WORKS.map((w) => w.year))].sort((a, b) => b - a);
  const filters = [["Tutti", () => true], ["Regia", (w) => !w.credit], ["Oltre 1 mln", (w) => w.views >= 1e6], ...years.slice(0, 2).map((y) => [String(y), (w) => w.year === y]), [`${years[years.length - 1]}–${years[2]}`, (w) => w.year <= years[2]]];
  $("#filters").innerHTML = filters.map(([l], i) => `<button aria-pressed="${i === 0}" data-f="${i}">${esc(l)}</button>`).join("");
  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    $$("#filters button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    const test = filters[+b.dataset.f][1], cards = $$(".card", grid);
    const before = new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
    cards.forEach((c) => { c.hidden = !test(WORKS[+c.dataset.i]); });
    if (reduced) return;
    cards.filter((c) => !c.hidden).forEach((c) => {
      const a = before.get(c), z = c.getBoundingClientRect();
      if (a.width) c.animate([{ transform: `translate(${a.left - z.left}px, ${a.top - z.top}px)` }, { transform: "none" }], { duration: 600, easing: "cubic-bezier(.2,.7,.2,1)" });
      else c.animate([{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }], { duration: 500, easing: "ease-out" });
    });
  });

  // ── Telefono: carosello orizzontale con card attiva, contatore e barra
  const mobile = matchMedia("(max-width: 640px)");
  const visibleCards = () => $$(".card", grid).filter((c) => !c.hidden);
  const pad2 = (n) => String(n).padStart(2, "0");
  const updateSwipe = () => {
    if (!mobile.matches) return;
    const cards = visibleCards(); if (!cards.length) return;
    const mid = grid.getBoundingClientRect().left + grid.clientWidth / 2;
    let best = 0, dist = Infinity;
    cards.forEach((c, i) => { const r = c.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mid); if (d < dist) { dist = d; best = i; } });
    cards.forEach((c, i) => c.classList.toggle("is-active", i === best));
    $("#swipeCount").textContent = pad2(best + 1) + " / " + pad2(cards.length);
    $("#swipeBar").style.width = ((best + 1) / cards.length) * 100 + "%";
    $(".swipe__hint").style.visibility = best === 0 ? "visible" : "hidden";
  };
  let swipeRaf;
  grid.addEventListener("scroll", () => { cancelAnimationFrame(swipeRaf); swipeRaf = requestAnimationFrame(updateSwipe); }, { passive: true });
  $("#filters").addEventListener("click", () => setTimeout(() => { grid.scrollTo({ left: 0, behavior: "smooth" }); updateSwipe(); }, 20));
  mobile.addEventListener("change", updateSwipe);
  updateSwipe();

  // ── Telefono: barra in basso con la sezione attiva
  const tabs = $$("#tabbar a");
  const secIo = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) tabs.forEach((t) => t.classList.toggle("is-on", t.dataset.s === en.target.id));
  }), { rootMargin: "-45% 0px -45% 0px" });
  ["work", "about", "contact"].forEach((id) => secIo.observe(document.getElementById(id)));

  // ── Anteprima video al passaggio del mouse (solo desktop)
  if (finePointer && !reduced) {
    let timer;
    grid.addEventListener("mouseover", (e) => {
      const c = e.target.closest(".card"); if (!c || c.contains(e.relatedTarget)) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const id = WORKS[+c.dataset.i].youtube, media = $(".card__media", c);
        if (!id || $(".card__preview", media)) return;
        const f = document.createElement("iframe");
        f.className = "card__preview"; f.tabIndex = -1; f.title = "";
        f.allow = "autoplay; encrypted-media";
        f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&controls=0&start=25&playsinline=1&loop=1&playlist=${id}&modestbranding=1&iv_load_policy=3&disablekb=1`;
        f.onload = () => setTimeout(() => f.classList.add("is-on"), 700);
        media.appendChild(f);
      }, 450);
    });
    grid.addEventListener("mouseout", (e) => {
      const c = e.target.closest(".card"); if (!c || c.contains(e.relatedTarget)) return;
      clearTimeout(timer); $(".card__preview", c)?.remove();
    });
  }

  // ── Servizi, contatti
  $("#services").innerHTML = SERVICES.map(([t, d]) => `<li class="reveal"><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("");
  $("#year").textContent = new Date().getFullYear();

  // ── Player
  const player = $("#player"), frame = $("#playerFrame"), info = $("#playerInfo");
  const open = (html, infoHtml, vertical) => { frame.classList.toggle("is-vertical", !!vertical); frame.innerHTML = html; info.innerHTML = infoHtml; player.showModal(); };
  const close = () => { frame.innerHTML = ""; player.close(); };
  player.addEventListener("close", () => { if (!player.open) frame.innerHTML = ""; });
  $("#playerClose").addEventListener("click", close);
  player.addEventListener("click", (e) => { if (e.target === player) close(); });
  grid.addEventListener("click", (e) => {
    const c = e.target.closest(".card"); if (!c) return;
    const w = WORKS[+c.dataset.i];
    $(".card__preview", c)?.remove();
    if (w.ig) {
      const embed = w.ig.replace(/\/?(\?.*)?$/, "/") + "embed";
      return open(`<iframe src="${esc(embed)}" title="${esc(w.title)}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`,
        `<div><h3>${esc(w.title)}</h3><p>${esc(w.artist)} · ${new Date(w.date).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}</p></div><a class="muted" href="${esc(w.ig)}" target="_blank" rel="noopener">Apri su Instagram ↗</a>`, true);
    }
    open(`<iframe src="https://www.youtube-nocookie.com/embed/${w.youtube}?autoplay=1&rel=0&modestbranding=1" title="${esc(w.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`,
      `<div><h3>${esc(w.title)}</h3><p>${esc(w.artist)} · ${w.year}${w.views >= 1e5 ? " · " + fmt(w.views) + " visualizzazioni" : ""}</p></div>
       <dl class="player__credits">${(w.credits || []).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`);
  });

  // ── Cursore personalizzato + pulsanti magnetici
  if (finePointer && !reduced) {
    const cur = $("#cursor"), label = $("#cursorLabel");
    document.body.classList.add("has-cursor");
    let x = innerWidth / 2, y = innerHeight / 2, cx = x, cy = y;
    addEventListener("mousemove", (e) => { x = e.clientX; y = e.clientY; cur.classList.add("is-on"); }, { passive: true });
    const loop = () => { cx += (x - cx) * .22; cy += (y - cy) * .22; cur.style.transform = `translate(${cx}px, ${cy}px)`; requestAnimationFrame(loop); };
    loop();
    document.addEventListener("mouseover", (e) => {
      const big = e.target.closest(".card, .post"), link = e.target.closest("a, button");
      cur.classList.toggle("is-big", !!big);
      cur.classList.toggle("is-link", !big && !!link);
      label.textContent = big ? (big.dataset.cursor || "Guarda") : "";
    });
    $$(".magnetic").forEach((m) => {
      m.addEventListener("mousemove", (e) => { const r = m.getBoundingClientRect(); m.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .3}px, ${(e.clientY - r.top - r.height / 2) * .4}px)`; });
      m.addEventListener("mouseleave", () => { m.style.transform = ""; });
    });
    // parallax hero
    addEventListener("mousemove", (e) => { if (scrollY < innerHeight) stage.style.transform = `translate(${(e.clientX / innerWidth - .5) * -24}px, ${(e.clientY / innerHeight - .5) * -16}px)`; }, { passive: true });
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
