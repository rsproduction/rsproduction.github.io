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

  // ── Video YouTube muti che partono da soli (IFrame API: sappiamo quando parte davvero)
  const ytApi = () => window.__ytP || (window.__ytP = new Promise((res) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.onerror = () => res(null);
    document.head.appendChild(s);
    setTimeout(() => res(window.YT?.Player ? window.YT : null), 8000);
  }));
  const noCaptions = (p) => { try { p.unloadModule("captions"); p.unloadModule("cc"); } catch {} };
  const makeVideo = (host, id, { start = 30, loop = true, onPlay, onEnd } = {}) => {
    const v = { box: document.createElement("div"), p: null, dead: false };
    v.box.className = "vid"; const slot = document.createElement("div"); v.box.appendChild(slot); host.appendChild(v.box);
    ytApi().then((YT) => {
      if (!YT?.Player || v.dead) return;
      v.p = new YT.Player(slot, {
        host: "https://www.youtube-nocookie.com", videoId: id,
        playerVars: { autoplay: 1, mute: 1, controls: 0, start, playsinline: 1, rel: 0, iv_load_policy: 3, cc_load_policy: 0, cc_lang_pref: "zz", disablekb: 1, fs: 0, modestbranding: 1, ...(loop ? { loop: 1, playlist: id } : {}) },
        events: {
          onReady: (e) => { if (v.dead) return; noCaptions(e.target); e.target.mute(); e.target.playVideo(); },
          onStateChange: (e) => {
            clearTimeout(v.t);
            // si mostra solo dopo l'icona "play" di YouTube, e sparisce subito se va in pausa
            if (e.data === 1) { noCaptions(e.target); v.t = setTimeout(() => { if (!v.dead) v.box.classList.add("is-on"); }, v.shown ? 300 : 3000); v.shown = true; /* la prima volta YouTube mostra titolo e pulsanti per ~3s: resta la copertina */ onPlay?.(v); }
            if (e.data === 2 || e.data === 3) v.box.classList.remove("is-on"); // in pausa: torna la copertina (niente icona di YouTube)
            if (e.data === 0) onEnd?.(v);
          },
        },
      });
    });
    v.kill = () => { v.dead = true; try { v.p?.destroy(); } catch {} v.box.remove(); };
    return v;
  };
  const safe = (fn) => { try { fn(); } catch {} };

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
    if (/rsproduction\.it|#nosito/i.test(p.caption || "")) continue; // pubblicità del sito, o post con #nosito nella didascalia
    const line = (p.caption || "").split("\n")[0].replace(/[#@]\S+/g, "").trim();
    const [left, ...right] = line.split(/\s[-–—]\s/);
    WORKS.push({ ig: p.permalink, cover: p.image, date: p.date, year: new Date(p.date).getFullYear(),
      artist: right.length ? left.trim() : "Instagram", title: (right.length ? right.join(" — ") : line || "Nuovo post").slice(0, 48), credit: null, credits: [] });
  }
  WORKS.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const totalViews = WORKS.reduce((s, w) => s + (w.views || 0), 0); // tutti i video, anche quelli con un altro ruolo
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

  // ── Sfondo hero: TUTTI i video, in ordine casuale a ogni visita, tagli veloci da punti a caso
  // Due player: mentre uno è in onda l'altro carica il prossimo di nascosto, così il taglio è istantaneo
  const heroStage = $("#heroStage");
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const heroPool = shuffle(WORKS.filter((w) => w.youtube));
  const cover = fixThumb(new Image()); cover.alt = ""; heroStage.appendChild(cover);
  const heroNow = $("#heroNow");
  const heroCaption = (w) => { heroNow.innerHTML = `<i></i><span>Ora in onda</span> ${esc(w.title)} — ${esc(w.artist)}`; };
  const heroOn = (w) => { cover.src = thumb(w.youtube); cover.classList.add("is-on"); heroCaption(w); };
  let heroVisible = true, front = null, back = null, heroNext = 2;
  const CUT = 2800; // durata di ogni spezzone
  const randStart = () => 15 + Math.floor(Math.random() * 90);
  const heroPlayer = (w, show) => {
    const v = { box: document.createElement("div"), p: null, w, since: 0 };
    v.box.className = "vid"; const slot = document.createElement("div"); v.box.appendChild(slot); heroStage.appendChild(v.box);
    ytApi().then((YT) => {
      if (!YT?.Player) return;
      v.p = new YT.Player(slot, {
        host: "https://www.youtube-nocookie.com", videoId: w.youtube,
        playerVars: { autoplay: 1, mute: 1, controls: 0, start: randStart(), playsinline: 1, rel: 0, iv_load_policy: 3, cc_load_policy: 0, cc_lang_pref: "zz", disablekb: 1, fs: 0, modestbranding: 1 },
        events: {
          onReady: (e) => { noCaptions(e.target); e.target.mute(); if (heroVisible) e.target.playVideo(); },
          onStateChange: (e) => {
            if (e.data === 1) {
              noCaptions(e.target);
              if (!v.since) v.since = performance.now();
              // partenza oltre la fine (video corto): salta a un punto a caso dentro il video
              const d = e.target.getDuration();
              if (d && !v.fixed && e.target.getCurrentTime() > d - 6) { v.fixed = true; e.target.seekTo(d * (.1 + Math.random() * .7), true); }
              if (show) { show = false; setTimeout(() => v.box.classList.add("is-on"), 2500); } // il primo: aspetta che sparisca il titolo di YouTube
            }
            if (e.data === 0) e.target.seekTo(Math.max(0, e.target.getDuration() * .3), true);
          },
        },
      });
    });
    v.load = (w2) => { v.w = w2; v.since = 0; v.fixed = false; safe(() => v.p.loadVideoById({ videoId: w2.youtube, startSeconds: randStart() })); };
    v.ready = () => v.since && performance.now() - v.since > 2200; // in onda da abbastanza: il titolo di YouTube è sparito
    return v;
  };
  const heroVideo = { pause: () => safe(() => { front?.p?.pauseVideo(); back?.p?.pauseVideo(); }), play: () => safe(() => { front?.p?.playVideo(); back?.p?.playVideo(); }) };
  if (heroPool.length) heroOn(heroPool[0]);
  if (!reduced && heroPool.length) {
    front = heroPlayer(heroPool[0], true);
    if (heroPool.length > 1) {
      back = heroPlayer(heroPool[1], false);
      setInterval(() => {
        if (!heroVisible || $("#player").open || !back.ready()) return;
        back.box.classList.add("is-on"); front.box.classList.remove("is-on");
        heroOn(back.w);
        [front, back] = [back, front];
        if (heroNext >= heroPool.length) { heroNext = 0; shuffle(heroPool); if (heroPool[0] === front.w) heroNext = 1; }
        back.load(heroPool[heroNext++]);
      }, CUT);
    }
    new IntersectionObserver((en) => { heroVisible = en[0].isIntersecting; heroVisible ? heroVideo.play() : heroVideo.pause(); }, { threshold: .05 }).observe($(".hero"));
  }

  // ── Contatore visualizzazioni in tempo reale
  // All'apertura mostra subito il numero vero (chiesto a YouTube tramite la funzione "views"), senza contare da zero.
  // Poi sale di una visualizzazione alla volta al ritmo reale, e ogni minuto si riallinea al dato di YouTube.
  const statEl = $("#statViews");
  const sumViews = () => WORKS.reduce((s, w) => s + (w.views || 0), 0);
  // in milioni con 3 decimali (106,216M): cambia a ogni migliaio di views in più, con un breve lampo
  const paint = (n) => {
    const txt = (Math.floor(n / 1000) / 1000).toLocaleString("it-IT", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + "M";
    if (statEl.textContent === txt) return;
    const first = !statEl.classList.contains("is-on");
    statEl.textContent = txt;
    if (!first && !reduced) { statEl.classList.remove("is-bump"); void statEl.offsetWidth; statEl.classList.add("is-bump"); }
  };
  const feedAt = Date.parse(feed.updated || "") || 0;
  let shown = 0, actual = 0, rate = 0, lastN = 0, lastT = 0, tickT = 0, started = false;
  const fetchLive = async () => {
    const sbc = SITE.supabase;
    const ids = [...new Set(WORKS.filter((w) => w.youtube).map((w) => w.youtube))].join(",");
    const r = await fetch(`${sbc.url}/functions/v1/views?ids=${ids}`, { headers: { apikey: sbc.anonKey, Authorization: `Bearer ${sbc.anonKey}` } });
    if (!r.ok) throw new Error("views");
    const { views } = await r.json();
    for (const w of WORKS) if (w.youtube && views[w.youtube] > (w.views || 0)) w.views = views[w.youtube];
    return sumViews();
  };
  // nuovo dato da YouTube: aggiorna il ritmo (views al secondo) e riallinea senza mai tornare indietro
  const update = (n) => {
    const now = Date.now();
    if (lastT && n > lastN && now - lastT > 20_000) rate = rate ? rate * .5 + (n - lastN) / ((now - lastT) / 1000) * .5 : (n - lastN) / ((now - lastT) / 1000);
    if (!rate && feedAt && n > totalViews) rate = (n - totalViews) / ((now - feedAt) / 1000); // primo ritmo: media dall'ultimo aggiornamento di feed.json
    if (n > lastN) { lastN = n; lastT = now; }
    actual = Math.max(actual, n);
    if (actual > shown) { shown = actual; paint(shown); }
  };
  const tick = () => {
    // sale un po' più piano del ritmo stimato, così non supera il dato reale e non deve mai tornare indietro
    if (rate > 0 && !document.hidden) {
      const ahead = shown - actual, limit = Math.max(50, rate * 90);
      if (ahead < limit) { shown += 1; paint(shown); }
    }
    tickT = setTimeout(tick, rate > 0 ? Math.min(4000, Math.max(80, 1000 / (rate * .85))) : 1000);
  };
  const startLive = () => {
    if (started) return; started = true;
    statEl.classList.add("is-on");
    if (!reduced) tick();
    setInterval(() => { if (!document.hidden) fetchLive().then(update).catch(() => {}); }, 60_000);
  };
  // finché arriva il dato live il numero resta nascosto; se tarda più di 4 s usa quello di feed.json
  const fallback = setTimeout(() => { if (!shown) { update(totalViews); startLive(); } }, 4000);
  fetchLive().then((n) => { clearTimeout(fallback); update(n); startLive(); }).catch(() => { clearTimeout(fallback); update(totalViews); startLive(); });
  const countUp = () => {};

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
  // ── Marquee artisti: ogni nome è cliccabile e apre i suoi video nella galleria
  const splitArtists = (s) => String(s).split(/,|&|feat\.|\bx\b/i).map((a) => a.trim()).filter((a) => a && a !== "Instagram");
  const artists = [...new Set(WORKS.flatMap((w) => splitArtists(w.artist)))];
  const row = (copy) => artists.map((a) => `<button type="button" class="mq" data-a="${esc(a)}"${copy ? ' tabindex="-1" aria-hidden="true"' : ""} aria-label="Guarda i video di ${esc(a)}">${esc(a)}</button>`).join("");
  $("#marquee").innerHTML = row(false) + row(true);

  // ─────────────────────────────────────────────────────────────
  //  GALLERIA "BOBINA": uno schermo grande + pellicola di miniature
  // ─────────────────────────────────────────────────────────────
  const reel = $("#reel"), screen = $("#reelScreen"), strip = $("#reelStrip"), wipe = $("#reelWipe"), soundBtn = $("#reelSound");
  const SLIDE_MS = 10000, SLIDE_SOUND_MS = 32000;
  let list = WORKS.slice(), idx = 0, layer = null, autoTimer, pausedUntil = 0, inView = false, hovering = false, soundOn = false;

  const renderStrip = () => {
    strip.innerHTML = list.map((w, i) => `
      <button class="frame" data-i="${i}" aria-label="${esc(w.artist)} — ${esc(w.title)}">
        ${poster(w) ? `<img loading="lazy" src="${esc(poster(w))}" alt="" />` : `<span class="frame__ph">${esc(w.title)}</span>`}
        <span class="frame__n">${pad2(i + 1)}</span>
        <span class="frame__t">${esc(w.title)}</span>
      </button>`).join("");
    $$("img", strip).forEach(fixThumb);
  };

  // miniatura attiva "in movimento": sfoglia i fotogrammi che YouTube estrae dal video (25%, 50%, 75%)
  let flipTimer;
  const flip = (w) => {
    clearInterval(flipTimer);
    $$(".frame__flip", strip).forEach((e) => e.remove());
    const f = $(`.frame[data-i="${idx}"]`, strip);
    if (!f || !w.youtube || reduced) return;
    const box = document.createElement("span"); box.className = "frame__flip"; box.setAttribute("aria-hidden", "true");
    box.innerHTML = [1, 2, 3].map((n) => `<img src="https://i.ytimg.com/vi/${encodeURIComponent(w.youtube)}/hq${n}.jpg" alt="" />`).join("");
    f.insertBefore(box, $(".frame__n", f));
    const imgs = $$("img", box); let k = 0;
    const step = () => { imgs.forEach((im, j) => im.classList.toggle("is-on", j === k)); k = (k + 1) % imgs.length; };
    Promise.all(imgs.map((im) => im.decode ? im.decode().catch(() => {}) : null)).then(() => {
      if (!box.isConnected) return;
      if (imgs.some((im) => !im.naturalWidth || im.naturalWidth <= 120)) return box.remove(); // fotogrammi non disponibili: resta la copertina
      step(); box.classList.add("is-ready"); flipTimer = setInterval(step, 900);
    });
  };
  const credLabel = (w) => w.credit || (w.credits?.[0]?.[0] === "Co-regia" ? "Co-regia" : "Regia");
  const setSound = (on) => { soundOn = on; soundBtn.setAttribute("aria-pressed", on); reel.classList.toggle("has-sound", on); };
  // se il browser blocca l'audio, il video non si ferma: riparte muto e il pulsante torna su "off"
  const guard = (v) => setTimeout(() => safe(() => {
    if (!v || v.dead || !v.p?.getPlayerState || !inView || $("#player").open) return;
    const st = v.p.getPlayerState();
    if (st === 1 || st === 3) return;
    if (!v.p.isMuted()) setSound(false);
    v.p.mute(); v.p.playVideo();
  }), 900);
  const applySound = (v) => safe(() => { if (!v?.p?.mute) return; if (soundOn) { v.p.unMute(); v.p.setVolume(80); guard(v); } else v.p.mute(); });
  const resume = (v) => { safe(() => v.p?.playVideo()); guard(v); };
  const startVideo = (lay) => {
    const w = lay?._w;
    if (!w?.youtube || reduced || lay._v || !inView || $("#player").open) return;
    lay._v = makeVideo(lay, w.youtube, { start: 30, onPlay: (v) => { applySound(v); lay.classList.add("is-live"); } });
  };
  const chars = (t) => { let i = 0; return String(t).trim().split(/\s+/).map((wd) => `<span class="w">${[...wd].map((c) => `<span class="ch" style="--i:${i++}">${esc(c)}</span>`).join("")}</span>`).join(" "); };

  const show = (i, dir = 1) => {
    if (!list.length) return;
    idx = (i + list.length) % list.length;
    const w = list[idx];
    // nuovo fotogramma: entra a tendina, con una lama di luce arancione sul bordo
    const next = document.createElement("div");
    next.className = "reel__layer"; next._w = w;
    next.style.setProperty("--dir", dir);
    next.innerHTML = poster(w) ? `<img src="${esc(poster(w))}" alt="" />` : `<span class="reel__ph">${esc(w.title)}</span>`;
    const img = $("img", next); if (img) fixThumb(img);
    const first = !layer;
    if (layer) {
      const old = layer; old.style.zIndex = -1; old.classList.add("is-leave");
      setTimeout(() => { old._v?.kill(); old.remove(); }, 1000);
      next.classList.add(dir < 0 ? "is-enter-rev" : "is-enter");
      wipe.classList.remove("go", "rev"); void wipe.offsetWidth; wipe.classList.add("go"); if (dir < 0) wipe.classList.add("rev");
    }
    screen.prepend(next);
    layer = next;
    setTimeout(() => { if (layer === next) startVideo(next); }, first ? 0 : 250);
    // testi: il titolo sale lettera per lettera, il numero gigante cambia
    const info = $("#reelInfo");
    info.classList.remove("is-swap"); void info.offsetWidth; info.classList.add("is-swap");
    // crediti come nei titoli di un film: artista piccolo, TITOLO grande, "Regia Riccardo Santovito" in grigio
    const lab = credLabel(w), directed = lab === "Regia" || lab === "Co-regia";
    $("#reelMeta").innerHTML = `${esc(lab)}${directed ? " <b>Riccardo Santovito</b>" : ""} · ${esc(w.year)}${w.ig ? " · Instagram" : ""}`;
    $("#reelTitle").innerHTML = chars(w.title);
    $("#reelArtist").textContent = w.artist;
    $("#reelViews").textContent = w.views >= 1e5 ? `${fmt(w.views)} visualizzazioni` : "";
    $("#reelCount").innerHTML = `<b>${pad2(idx + 1)}</b> / ${pad2(list.length)}`;
    const num = $("#reelNum"); num.textContent = pad2(idx + 1); num.classList.remove("is-swap"); void num.offsetWidth; num.classList.add("is-swap");
    soundBtn.hidden = !w.youtube || reduced;
    // pellicola
    $$(".frame", strip).forEach((f, k) => f.classList.toggle("is-on", k === idx));
    flip(w);
    const f = $(`.frame[data-i="${idx}"]`, strip);
    if (f) strip.scrollTo({ left: f.offsetLeft - strip.clientWidth / 2 + f.clientWidth / 2, behavior: reduced ? "auto" : "smooth" });
    restartProgress();
  };

  // audio: un tocco e il video in onda si sente (restano accesi anche i successivi)
  soundBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setSound(!soundOn);
    if (soundOn) { startVideo(layer); window.rsTrack?.("audio", list[idx]?.title || ""); }
    applySound(layer?._v);
    restartProgress();
  });

  // avanzamento automatico con barra di progresso
  const bar = $("#reelProgress");
  const canAuto = () => !reduced && inView && !hovering && Date.now() > pausedUntil && !document.hidden && !$("#player").open;
  const restartProgress = () => {
    clearTimeout(autoTimer);
    bar.classList.remove("is-run"); void bar.offsetWidth;
    if (!canAuto()) { reel.classList.add("is-paused"); autoTimer = setTimeout(restartProgress, 1000); return; }
    reel.classList.remove("is-paused");
    const ms = soundOn ? SLIDE_SOUND_MS : SLIDE_MS;
    bar.style.setProperty("--dur", ms + "ms"); bar.classList.add("is-run");
    autoTimer = setTimeout(() => show(idx + 1, 1), ms);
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
  new IntersectionObserver((en) => {
    inView = en[0].isIntersecting;
    if (!layer) return;
    if (inView) { if (layer._v) resume(layer._v); else startVideo(layer); }
    else safe(() => layer._v?.p?.pauseVideo());
  }, { threshold: .25 }).observe(reel);

  // filtri
  const years = [...new Set(WORKS.map((w) => w.year))].sort((a, b) => b - a);
  const filters = [["Tutti", () => true], ["In evidenza", (w) => w.featured || w.views >= 5e6], ["Regia", (w) => !w.credit], ...years.slice(0, 2).map((y) => [String(y), (w) => w.year === y]), [`${years[years.length - 1]}–${years[2]}`, (w) => w.year <= years[2]]];
  $("#filters").innerHTML = filters.map(([l], i) => `<button aria-pressed="${i === 0}" data-f="${i}">${esc(l)}</button>`).join("");
  const applyList = (l) => { list = l; userMoved(); renderStrip(); strip.scrollTo({ left: 0 }); show(0, 1); };
  const dropArtistChip = () => { const old = $("#filters .is-artist"); if (old) old.remove(); };
  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("is-artist")) { dropArtistChip(); $$("#filters button").forEach((x, i) => x.setAttribute("aria-pressed", i === 0)); return applyList(WORKS.slice()); }
    dropArtistChip();
    $$("#filters button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    applyList(WORKS.filter(filters[+b.dataset.f][1]));
    window.rsTrack?.("filter", b.textContent.trim());
  });
  // clic su un artista nella fascia dei nomi → la galleria mostra solo i suoi video
  $("#marquee").addEventListener("click", (e) => {
    const b = e.target.closest(".mq"); if (!b) return;
    const name = b.dataset.a;
    window.rsTrack?.("artist", name);
    const mine = WORKS.filter((w) => splitArtists(w.artist).includes(name));
    if (!mine.length) return;
    dropArtistChip();
    $$("#filters button").forEach((x) => x.setAttribute("aria-pressed", "false"));
    const chip = document.createElement("button");
    chip.type = "button"; chip.className = "is-artist"; chip.setAttribute("aria-pressed", "true");
    chip.setAttribute("aria-label", `Stai vedendo i video di ${name}. Tocca per tornare a tutti`);
    chip.innerHTML = `${esc(name)} <span aria-hidden="true">✕</span>`;
    $("#filters").prepend(chip);
    applyList(mine);
    $("#work").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  });

  renderStrip();
  show(0, 1);

  // ── Telefono: pillola con il capitolo attuale + un'azione suggerita, menu a tutto schermo
  const dock = $("#dock"), sheet = $("#sheetMenu");
  const CHAPTERS = { top: ["00", "Home"], work: ["01", "Lavori"], about: ["02", "Chi siamo"], contact: ["03", "Progetto"], join: ["04", "Lavora con noi"] };
  const NEXT = { top: ["Guarda i lavori", "↓", "#work"], work: ["Vuoi un video così?", "→", "#contact"], about: ["Raccontaci il progetto", "→", "#contact"], contact: ["Lavora con noi", "→", "#join"], join: ["Torna su", "↑", "#top"] };
  let chapter = "top";
  const setChapter = (id) => {
    if (id === chapter || !CHAPTERS[id]) return;
    chapter = id;
    dock.classList.add("is-swap");
    setTimeout(() => {
      $("#dockNum").textContent = CHAPTERS[id][0]; $("#dockName").textContent = CHAPTERS[id][1];
      const [t, ico, href] = NEXT[id]; $("#dockCtaTxt").textContent = t; $("#dockCtaIco").textContent = ico; $("#dockCta").setAttribute("href", href);
      dock.classList.remove("is-swap");
    }, 180);
    $$(".sheetmenu__list a").forEach((a) => a.classList.toggle("is-on", a.dataset.s === id));
  };
  const secIo = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) setChapter(en.target.id || "top"); }), { rootMargin: "-45% 0px -45% 0px" });
  [$(".hero"), ...["work", "about", "contact", "join"].map((id) => document.getElementById(id))].forEach((el) => el && secIo.observe(el));
  // anello che si riempie mentre scorri
  const ring = $("#dockProg"), RING = 2 * Math.PI * 15;
  const ringUpdate = () => { const p = Math.min(1, Math.max(0, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))); ring.style.strokeDashoffset = RING * (1 - p); };
  addEventListener("scroll", ringUpdate, { passive: true }); ringUpdate();
  // menu
  const openSheet = () => {
    sheet.hidden = false; $("#dockOpen").setAttribute("aria-expanded", "true");
    document.documentElement.classList.add("is-sheet");
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add("is-open")));
    navigator.vibrate?.(8);
    setTimeout(() => $(".sheetmenu__list a.is-on, .sheetmenu__list a")?.focus({ preventScroll: true }), 300);
  };
  const closeSheet = () => {
    sheet.classList.remove("is-open"); $("#dockOpen").setAttribute("aria-expanded", "false");
    document.documentElement.classList.remove("is-sheet");
    setTimeout(() => { if (!sheet.classList.contains("is-open")) sheet.hidden = true; }, 450);
  };
  $("#dockOpen").addEventListener("click", openSheet);
  $("#sheetClose").addEventListener("click", closeSheet);
  sheet.addEventListener("click", (e) => { if (e.target.closest(".sheetmenu__list a")) closeSheet(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) closeSheet(); });
  $("#dockCta").addEventListener("click", () => navigator.vibrate?.(8));
  // dentro la chat e il modulo candidature la pillola sparisce (non copre i pulsanti delle risposte)
  const busy = new Set();
  const busyIo = new IntersectionObserver((entries) => {
    entries.forEach((en) => (en.intersectionRatio > .45 ? busy.add(en.target) : busy.delete(en.target)));
    dock.classList.toggle("is-busy", busy.size > 0);
  }, { threshold: [0, .45, .6] });
  ["#chat", ".join__card"].forEach((sel) => { const el = $(sel); if (el) busyIo.observe(el); });
  // quando scrivi in un campo la pillola si toglie di mezzo (la tastiera ha bisogno di spazio)
  document.addEventListener("focusin", (e) => { if (e.target.matches("input, textarea")) dock.classList.add("is-away"); });
  document.addEventListener("focusout", (e) => { if (e.target.matches("input, textarea")) dock.classList.remove("is-away"); });

  // ── Servizi, contatti
  $("#services").innerHTML = SERVICES.map(([t, d]) => `<li class="reveal"><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("");
  $("#year").textContent = new Date().getFullYear();

  // ── Player a tutto schermo
  const player = $("#player"), frame = $("#playerFrame"), pinfo = $("#playerInfo");
  const open = (html, infoHtml, vertical) => { frame.classList.toggle("is-vertical", !!vertical); frame.innerHTML = html; pinfo.innerHTML = infoHtml; player.showModal(); };
  const close = () => { frame.innerHTML = ""; player.close(); };
  player.addEventListener("close", () => {
    if (player.open) return;
    frame.innerHTML = "";
    if (heroVisible) heroVideo.play();
    if (inView && layer) { if (layer._v) resume(layer._v); else startVideo(layer); }
    restartProgress();
  });
  $("#playerClose").addEventListener("click", close);
  player.addEventListener("click", (e) => { if (e.target === player) close(); });
  function openWork(w) {
    if (!w) return;
    userMoved();
    window.rsTrack?.("play", `${w.title} — ${w.artist}`);
    safe(() => layer?._v?.p?.pauseVideo()); heroVideo.pause();
    if (w.ig) {
      const embed = w.ig.replace(/\/?(\?.*)?$/, "/") + "embed";
      return open(`<iframe src="${esc(embed)}" title="${esc(w.title)}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`,
        `<div><h3>${esc(w.title)}</h3><p>${esc(w.artist)} · ${new Date(w.date).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}</p>${(w.credits || []).length ? `<dl class="player__credits">${w.credits.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}</div><a class="muted" href="${esc(w.ig)}" target="_blank" rel="noopener">Apri su Instagram ↗</a>`, true);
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
      // sulla scritta RS PRODUCTION il cursore diventa una lente che inverte i colori (come sul logo)
      cur.classList.toggle("is-lens", !!e.target.closest("#heroTitle"));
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
    dock.classList.toggle("is-small", y > 300 && y > lastY);
    lastY = y;
  }, { passive: true });
  const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); } }), { threshold: .15 });
  $$(".reveal, .split").forEach((el, i) => { if (el.classList.contains("reveal")) el.style.transitionDelay = (i % 2) * 90 + "ms"; io.observe(el); });
})();
