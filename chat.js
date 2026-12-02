// ─────────────────────────────────────────────────────────────
//  Chat guidata "Raccontami il tuo progetto"
//  Le domande sono nell'array STEPS: puoi cambiarle, toglierle o aggiungerne.
//  Tipi: chips (una scelta) · multi (più scelte) · text · track (link o file) · contact
//  when(a) = mostra la domanda solo se la condizione è vera (a = risposte date finora)
// ─────────────────────────────────────────────────────────────
(() => {
  const SITE = window.SITE;
  const log = document.getElementById("chatLog");
  const controls = document.getElementById("chatControls");
  const restartBtn = document.getElementById("chatRestart");
  if (!log) return;

  const isMusic = (a) => ["Videoclip", "Visual / lyric video"].includes(a.type);

  const STEPS = [
    { id: "type", label: "Progetto", type: "chips",
      ask: () => "Ciao! Sono l'assistente di RSPRODUCTION. Ti faccio qualche domanda per capire il progetto, come in pre-produzione. Ci vogliono un paio di minuti.\n\nChe cosa vuoi realizzare?",
      options: ["Videoclip", "Visual / lyric video", "Fashion film", "Spot / campagna", "Contenuti social", "Shooting foto", "Altro"] },
    { id: "who", label: "Artista / brand", type: "text", placeholder: "Es. nome d'arte, band, brand…",
      ask: (a) => isMusic(a) ? "Grande. Per quale artista?" : "Perfetto. Per quale brand o progetto?" },
    { id: "story", label: "Di cosa parla", type: "text", long: true, placeholder: "Il tema, l'emozione, cosa racconta…",
      ask: (a) => isMusic(a) ? "Di cosa parla il pezzo? Raccontami il tema e l'atmosfera, anche in due righe." : "Raccontami il brand e cosa deve comunicare questo progetto." },
    { id: "track", label: "Brano", type: "track", when: isMusic,
      ask: () => "Mandami il brano: incolla un link (WeTransfer, Drive, SoundCloud, YouTube privato…)" + (SITE.upload ? " oppure caricalo qui." : ".") },
    { id: "idea", label: "Idea", type: "chips",
      ask: () => "Hai già un'idea per il video o vuoi che sia il nostro regista, Riccardo Santovito, a proporti un concept?",
      options: ["Ho un'idea precisa", "Ho qualche spunto", "Proponete voi"] },
    { id: "ideaText", label: "Dettagli idea", type: "text", long: true, placeholder: "Scene, mood, location, personaggi…",
      when: (a) => a.idea !== "Proponete voi",
      ask: (a) => a.idea === "Ho un'idea precisa" ? "Raccontamela: più dettagli mi dai, meglio è." : "Dimmi gli spunti che hai, anche sparsi." },
    { id: "refs", label: "Reference", type: "chips",
      ask: (a) => a.idea === "Proponete voi" ? "Ok, ti prepariamo noi un concept. Hai comunque delle reference (video, foto, mood) o le cerchiamo noi?" : "Hai delle reference (video, foto, mood) o preferisci che le troviamo noi?",
      options: ["Sì, te le mando", "Le cercate voi"] },
    { id: "refLinks", label: "Link reference", type: "text", long: true, placeholder: "Incolla i link, uno per riga",
      when: (a) => a.refs === "Sì, te le mando", ask: () => "Incollale qui (link YouTube, Instagram, Pinterest…)." },
    { id: "role", label: "Cosa serve", type: "multi",
      ask: () => "Cosa ti serve da noi? Puoi sceglierne più di uno.",
      options: ["Regia", "Riprese", "Montaggio", "Color", "VFX / IA", "Produzione completa (troupe, location, casting)", "Foto"] },
    { id: "date", label: "Uscita", type: "chips",
      ask: () => "Quando dovrebbe uscire?",
      options: ["Entro 1 mese", "1–3 mesi", "Più avanti", "Non ancora definito"] },
    { id: "city", label: "Dove", type: "chips",
      ask: () => "Dove vorresti girare?",
      options: ["Milano", "Napoli", "Altra città", "Da definire"] },
    { id: "cityText", label: "Città", type: "text", placeholder: "Quale città?",
      when: (a) => a.city === "Altra città", ask: () => "Quale città?" },
    { id: "budget", label: "Budget", type: "chips",
      ask: () => "Che budget hai in mente? Serve solo a proporti la soluzione giusta.",
      options: ["Fino a 750 €", "750 – 1.500 €", "1.500 – 3.000 €", "Oltre 3.000 €", "Da definire insieme"] },
    { id: "extra", label: "Altro", type: "text", long: true, optional: true, placeholder: "Scrivi qui, oppure salta",
      ask: () => "C'è altro che dovremmo sapere? Vincoli, idee, persone coinvolte…" },
    { id: "contact", label: "Contatti", type: "contact",
      ask: () => "Ultima cosa: come ti ricontattiamo?" },
  ];

  let answers = {}, history = [];

  // ── UI helpers
  const scroll = () => log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
  const bubble = (text, who = "bot") => {
    const b = document.createElement("div");
    b.className = `msg msg--${who}`;
    b.textContent = text;
    log.appendChild(b); scroll();
    return b;
  };
  const typing = (ms = 650) => new Promise((res) => {
    const t = document.createElement("div");
    t.className = "msg msg--bot msg--typing"; t.innerHTML = "<i></i><i></i><i></i>";
    log.appendChild(t); scroll();
    setTimeout(() => { t.remove(); res(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms);
  });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const clear = () => { controls.innerHTML = ""; };

  const answer = (step, value, shown) => {
    answers[step.id] = value;
    history.push(step.id);
    if (step.id === "type") window.rsTrack?.("chat_start", value);
    if (step.id === "contact") window.rsTrack?.("chat_contact", answers.type || "");
    bubble(shown ?? (Array.isArray(value) ? value.join(", ") : value || "—"), "me");
    clear();
    next();
  };

  // ── Controls per tipo di domanda
  const renderChips = (step, multi) => {
    const wrap = el("div", "chips");
    const picked = new Set();
    step.options.forEach((o) => {
      const c = el("button", "chip", o); c.type = "button";
      c.onclick = () => {
        if (!multi) return answer(step, o);
        picked.has(o) ? picked.delete(o) : picked.add(o);
        c.classList.toggle("is-on"); ok.disabled = !picked.size;
      };
      wrap.appendChild(c);
    });
    controls.appendChild(wrap);
    let ok;
    if (multi) {
      ok = el("button", "chat__send", "Conferma"); ok.type = "button"; ok.disabled = true;
      ok.onclick = () => answer(step, [...picked]);
      controls.appendChild(ok);
    }
  };

  const renderText = (step) => {
    const f = el("form", "chat__form");
    const input = el(step.long ? "textarea" : "input", "chat__input");
    input.placeholder = step.placeholder || "Scrivi qui…";
    if (step.long) input.rows = 2;
    const send = el("button", "chat__send", "Invia"); send.type = "submit";
    f.append(input, send);
    f.onsubmit = (e) => { e.preventDefault(); const v = input.value.trim(); if (!v && !step.optional) return input.focus(); answer(step, v, v || "Niente da aggiungere"); };
    if (step.long) input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
    controls.appendChild(f);
    if (step.optional) { const skip = el("button", "chip chip--ghost", "Salta"); skip.type = "button"; skip.onclick = () => answer(step, "", "Niente da aggiungere"); controls.appendChild(skip); }
    input.focus({ preventScroll: true });
  };

  const renderTrack = (step) => {
    const f = el("form", "chat__form");
    const input = el("input", "chat__input"); input.type = "url"; input.placeholder = "https://…";
    const send = el("button", "chat__send", "Invia"); send.type = "submit";
    f.append(input, send);
    f.onsubmit = (e) => { e.preventDefault(); const v = input.value.trim(); if (!/^https?:\/\/\S+$/i.test(v)) { input.setCustomValidity("Incolla un link che inizia con https://"); input.reportValidity(); return; } answer(step, v); };
    input.oninput = () => input.setCustomValidity("");
    controls.appendChild(f);
    const row = el("div", "chips");
    if (SITE.upload) {
      const fileIn = el("input"); fileIn.type = "file"; fileIn.accept = "audio/*,video/*"; fileIn.hidden = true;
      const up = el("button", "chip", "⬆ Carica file"); up.type = "button";
      up.onclick = () => fileIn.click();
      fileIn.onchange = () => fileIn.files[0] && uploadFile(step, fileIn.files[0]);
      row.append(up, fileIn);
    }
    const later = el("button", "chip chip--ghost", "Non è ancora pronto / lo mando dopo"); later.type = "button";
    later.onclick = () => answer(step, "Lo manda dopo", "Lo mando dopo");
    row.appendChild(later);
    controls.appendChild(row);
  };

  // Caricamento su Cloudinary (unsigned preset) con barra di avanzamento
  const uploadFile = (step, file) => {
    clear();
    const box = el("div", "upload");
    const name = el("span", "upload__name", file.name);
    const bar = el("div", "upload__bar"); const fill = el("i"); bar.appendChild(fill);
    box.append(name, bar); controls.appendChild(box);
    const fd = new FormData(); fd.append("file", file); fd.append("upload_preset", SITE.upload.preset);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${SITE.upload.cloudName}/auto/upload`);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) fill.style.width = (e.loaded / e.total) * 100 + "%"; };
    xhr.onload = () => {
      let r = {}; try { r = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status < 300 && r.secure_url) answer(step, r.secure_url, `📎 ${file.name}`);
      else { clear(); bubble("Il caricamento non è riuscito (forse il file è troppo pesante). Incolla un link WeTransfer o Drive, va benissimo lo stesso."); renderTrack(step); }
    };
    xhr.onerror = xhr.onload;
    xhr.send(fd);
  };

  const renderContact = (step) => {
    const f = el("form", "chat__contact");
    const fields = [["name", "Nome e cognome", "text", true], ["email", "Email", "email", true], ["phone", "WhatsApp / telefono (facoltativo)", "tel", false], ["ig", "Instagram (facoltativo)", "text", false]];
    const inputs = {};
    fields.forEach(([k, ph, type, req]) => { const i = el("input", "chat__input"); i.name = k; i.type = type; i.placeholder = ph; i.required = req; i.autocomplete = { name: "name", email: "email", phone: "tel" }[k] || "off"; inputs[k] = i; f.appendChild(i); });
    const hp = el("input"); hp.name = "_honey"; hp.tabIndex = -1; hp.autocomplete = "off"; hp.className = "hp"; f.appendChild(hp); // anti-spam
    const send = el("button", "chat__send", "Continua"); send.type = "submit"; f.appendChild(send);
    const note = el("p", "chat__note", "Userò questi dati solo per risponderti su questo progetto. ");
    const pl = el("a", "", "Privacy"); pl.href = "/privacy"; pl.target = "_blank"; note.appendChild(pl);
    f.appendChild(note);
    f.onsubmit = (e) => {
      e.preventDefault();
      if (!f.reportValidity()) return;
      if (hp.value) return; // bot
      const v = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]));
      answer(step, v, `${v.name} · ${v.email}${v.phone ? " · " + v.phone : ""}`);
    };
    controls.appendChild(f);
    inputs.name.focus({ preventScroll: true });
  };

  // ── Riepilogo + invio
  const rows = () => STEPS.filter((s) => answers[s.id] !== undefined && s.type !== "contact").map((s) => [s.label, Array.isArray(answers[s.id]) ? answers[s.id].join(", ") : answers[s.id] || "—"]);

  const summary = async () => {
    await typing();
    bubble("Perfetto, ecco il riepilogo. Controlla e invialo.");
    const card = el("div", "summary");
    rows().forEach(([k, v]) => { const r = el("div", "summary__row"); r.append(el("span", "", k), el("b", "", v)); card.appendChild(r); });
    log.appendChild(card); scroll();
    const send = el("button", "chat__send chat__send--big", "Invia a RSPRODUCTION"); send.type = "button";
    const edit = el("button", "chip chip--ghost", "Ricomincia"); edit.type = "button"; edit.onclick = start;
    controls.append(send, edit);
    send.onclick = () => submit(send);
  };

  const submit = async (btn) => {
    btn.disabled = true; btn.textContent = "Invio in corso…";
    const c = answers.contact;
    const payload = {
      _subject: `Nuovo progetto: ${answers.type} — ${answers.who}`,
      _template: "table",
      _captcha: "false",
      _replyto: c.email,
      Nome: c.name, Email: c.email, Telefono: c.phone || "—", Instagram: c.ig || "—",
      ...Object.fromEntries(rows()),
      Inviato: new Date().toLocaleString("it-IT"),
    };
    // 1) database RS Inbox (app + notifica)  2) email di riserva. Basta che uno dei due riesca.
    const toInbox = async () => {
      const cfg = SITE.supabase;
      if (!cfg?.url || !cfg?.anonKey) throw new Error("inbox non configurata");
      const r = await fetch(`${cfg.url}/rest/v1/briefs`, {
        method: "POST",
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          type: answers.type, who: answers.who, contact_name: c.name, email: c.email,
          phone: c.phone || null, instagram: c.ig || null, budget: answers.budget || null, answers: rows(),
        }),
      });
      if (!r.ok) throw new Error("inbox " + r.status);
    };
    const toEmail = async () => {
      const r = await fetch(`https://formsubmit.co/ajax/${SITE.formEmail}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || String(j.success) === "false") throw new Error(j.message || r.status);
    };
    try {
      const res = await Promise.allSettled([toInbox(), toEmail()]);
      if (!res.some((x) => x.status === "fulfilled")) throw new Error("nessun canale");
      clear();
      window.rsTrack?.("brief", answers.type || "");
      await typing();
      bubble(`Fatto, ${c.name.split(" ")[0]}! Il brief è arrivato a RSPRODUCTION. Ti ricontattiamo al più presto su ${c.email}${c.phone ? " o su WhatsApp" : ""}.`);
      restartBtn.hidden = false;
    } catch {
      clear();
      bubble("L'invio automatico non è riuscito. Nessun problema: apri la mail già compilata e premi invia.");
      const body = Object.entries(payload).filter(([k]) => !k.startsWith("_")).map(([k, v]) => `${k}: ${v}`).join("\n");
      const a = el("a", "chat__send chat__send--big", "Apri email"); a.href = `mailto:${SITE.email}?subject=${encodeURIComponent(payload._subject)}&body=${encodeURIComponent(body)}`;
      controls.appendChild(a);
    }
  };

  // ── Motore
  const next = async () => {
    const step = STEPS.find((s) => !(s.id in answers) && (!s.when || s.when(answers)));
    if (!step) return summary();
    await typing(step === STEPS[0] ? 400 : 650);
    bubble(step.ask(answers));
    ({ chips: () => renderChips(step, false), multi: () => renderChips(step, true), text: () => renderText(step), track: () => renderTrack(step), contact: () => renderContact(step) })[step.type]();
    restartBtn.hidden = history.length === 0;
  };

  function start() { answers = {}; history = []; log.innerHTML = ""; clear(); restartBtn.hidden = true; next(); }
  restartBtn.onclick = start;

  // parte quando la sezione entra nello schermo (così l'animazione si vede)
  const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) { io.disconnect(); start(); } }, { threshold: .3 });
  io.observe(document.getElementById("chat"));
})();
