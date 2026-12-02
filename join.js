// ─────────────────────────────────────────────────────────────
//  "Lavora con noi": modulo candidature dei creativi
//  Va nella tabella applications (Supabase). La legge solo Riccardo, dall'app RS Inbox.
// ─────────────────────────────────────────────────────────────
(() => {
  const form = document.getElementById("joinForm");
  if (!form) return;
  const SITE = window.SITE;
  const $ = (s) => form.querySelector(s);

  const ROLES = ["Regista", "Aiuto regia", "Direttore della fotografia", "Operatore camera", "Assistente camera", "Steadicam / gimbal", "Drone", "Montatore", "Colorist", "VFX artist", "3D artist", "Motion designer", "Sceneggiatore", "Fotografo", "Fonico", "Gaffer / elettricista", "Scenografo", "Costumista / stylist", "Make-up artist", "Produzione / organizzazione", "Runner", "Attore / attrice", "Modello / modella", "Altro"];
  const EXP = ["Sto iniziando", "1–3 anni", "3–5 anni", "Oltre 5 anni"];
  const AVAIL = ["Milano", "Napoli", "Trasferte in Italia", "Estero"];

  const chips = (box, list, multi) => {
    box.innerHTML = list.map((t) => `<button type="button" class="chip" aria-pressed="false">${t}</button>`).join("");
    box.addEventListener("click", (e) => {
      const b = e.target.closest(".chip"); if (!b) return;
      if (!multi) box.querySelectorAll(".chip").forEach((x) => { if (x !== b) { x.classList.remove("is-on"); x.setAttribute("aria-pressed", "false"); } });
      b.classList.toggle("is-on"); b.setAttribute("aria-pressed", b.classList.contains("is-on"));
      box.closest(".jfield")?.classList.remove("is-err");
    });
  };
  const picked = (box) => [...box.querySelectorAll(".chip.is-on")].map((b) => b.textContent);
  chips($("#jRoles"), ROLES, true);
  chips($("#jExp"), EXP, false);
  chips($("#jAvail"), AVAIL, true);

  const err = $("#jErr");
  const fail = (msg, el) => { err.textContent = msg; err.hidden = false; if (el) { (el.closest(".jfield") || el).classList.add("is-err"); el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus?.({ preventScroll: true }); } return false; };
  form.addEventListener("input", (e) => { e.target.closest(".jfield")?.classList.remove("is-err"); err.hidden = true; });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (form._honey.value) return; // bot
    const v = (n) => form[n].value.trim();
    const roles = picked($("#jRoles"));
    if (!v("first_name")) return fail("Scrivi il tuo nome.", form.first_name);
    if (!v("last_name")) return fail("Scrivi il tuo cognome.", form.last_name);
    if (!roles.length) return fail("Scegli almeno un ruolo.", $("#jRoles"));
    if (!v("city")) return fail("Da quale città?", form.city);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) return fail("Controlla l'email.", form.email);
    let portfolio = v("portfolio");
    if (portfolio && !/^https?:\/\//i.test(portfolio)) portfolio = "https://" + portfolio;
    if (!form.consent.checked) return fail("Serve il consenso per poterti ricontattare.", form.consent);

    const btn = $("#jSend"); btn.disabled = true; btn.textContent = "Invio…";
    const row = {
      first_name: v("first_name").slice(0, 60), last_name: v("last_name").slice(0, 60),
      instagram: v("instagram").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "").replace(/^@?/, "@").slice(0, 60) || null,
      email: v("email").slice(0, 200), phone: v("phone").slice(0, 40) || null, city: v("city").slice(0, 80),
      roles, experience: picked($("#jExp"))[0] || null, availability: picked($("#jAvail")),
      portfolio: portfolio.slice(0, 300) || null, message: v("message").slice(0, 800) || null, consent: true,
    };
    if (row.instagram === "@") row.instagram = null;
    try {
      const cfg = SITE.supabase;
      const r = await fetch(`${cfg.url}/rest/v1/applications`, {
        method: "POST",
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify(row),
      });
      if (!r.ok) throw new Error(r.status);
      window.rsTrack?.("join", roles.join(", "));
      form.hidden = true;
      const ok = document.getElementById("joinOk");
      ok.querySelector("b").textContent = row.first_name;
      ok.hidden = false;
      ok.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch {
      btn.disabled = false; btn.textContent = "Invia candidatura";
      fail(`Invio non riuscito. Riprova tra poco oppure scrivi a ${SITE.email}.`);
    }
  });
})();
