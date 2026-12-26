// REEL MAKER web — Pubblica su Marimar (https://marimar.dazehub.app, API v1) passando dalla funzione Supabase "reelmaker".
// Stessa logica dell'app iPhone (ReelApp/Marimar.swift). Il token mrm_… resta solo in questo browser.
import { FN, FN_HEADERS } from "./config.js";

const LS = {
  get: (k, d) => { try { const v = localStorage.getItem("rm_" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => localStorage.setItem("rm_" + k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem("rm_" + k),
};
export const ORDER = ["instagram", "tiktok", "youtube", "facebook"];
export const NET_NAME = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube Shorts", facebook: "Facebook" };
export const QUANDO = {
  bozze: ["Bozze", "Finiscono nel planner di Marimar come bozze: non esce nulla finché non le programmi tu."],
  programma: ["Programma", "Il primo esce all'ora scelta, gli altri uno dopo l'altro con l'intervallo che decidi."],
  migliori: ["Orari migliori", "Marimar li mette negli orari in cui i tuoi post vanno meglio, uno per fascia, a partire da domani."],
  subito: ["Subito", "Escono tutti entro un minuto sulle reti scelte. Non si torna indietro."],
};

export const M = {
  token: LS.get("marimar", null),
  brands: [],
  chosen: new Set(LS.get("profili", [])),
  toAll: LS.get("aTutti", false),
  networks: new Set(LS.get("reti", [])),
  caption: LS.get("didascalia", ""),
  quando: LS.get("quando", "bozze"),
  everyHours: LS.get("ogni", 24),
  start: null,
  sent: new Set(LS.get("inviati", [])),
  save() {
    LS.set("profili", [...this.chosen]); LS.set("aTutti", this.toAll); LS.set("reti", [...this.networks]);
    LS.set("didascalia", this.caption); LS.set("quando", this.quando); LS.set("ogni", this.everyHours); LS.set("inviati", [...this.sent].slice(-20000));
  },
  get picked() { return this.brands.filter((b) => this.chosen.has(b.id)); },
  nets(b) { const c = b.connections || []; return ORDER.filter((n) => c.some((x) => x.network === n)); },
  get available() { const all = new Set(this.picked.flatMap((b) => this.nets(b))); return ORDER.filter((n) => all.has(n)); },
  fixNetworks() { this.networks = new Set([...this.networks].filter((n) => this.available.includes(n))); if (!this.networks.size) this.networks = new Set(this.available.filter((n) => n !== "facebook")); },
  key: (r, b) => `${b}-${r.id}`,
  /** Quale Reel va su quale profilo: a turno (uno ciascuno) o tutti su tutti. Salta quelli già mandati. */
  plan(reels) {
    const P = this.picked.filter((b) => this.nets(b).some((n) => this.networks.has(n))); if (!P.length) return [];
    if (this.toAll) return reels.flatMap((r) => P.map((b) => ({ reel: r, brand: b }))).filter((j) => !this.sent.has(this.key(j.reel, j.brand.id)));
    return reels.map((r, k) => (P.some((b) => this.sent.has(this.key(r, b.id))) ? null : { reel: r, brand: P[k % P.length] })).filter(Boolean);
  },
};

let code = null;
export const setCode = (c) => { code = c; };

class Fail extends Error {}
async function call(path, { method = "GET", json, form, idem } = {}) {
  if (!M.token) throw new Fail("Collega prima Marimar.");
  const headers = { ...FN_HEADERS, "x-reel-code": code || "", "x-marimar-token": M.token };
  if (json) headers["Content-Type"] = "application/json";
  if (idem) headers["Idempotency-Key"] = idem;
  let r;
  try { r = await fetch(FN + "marimar/" + path, { method, headers, body: json ? JSON.stringify(json) : form }); }
  catch { throw new Fail("Connessione persa. Riprova con una rete migliore."); }
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d.data;
  const c = d?.error?.code;
  if (c === "reel_code") throw new Fail("Il tuo codice REEL MAKER non è più attivo. Chiedi a Riccardo.");
  if (r.status === 401) throw new Fail("Marimar non riconosce il token: forse è stato revocato. Creane uno nuovo.");
  if (r.status === 403 && c === "read_only_token") throw new Fail("Il token è «Solo lettura»: creane uno «Lettura e scrittura».");
  if (r.status === 403 && c === "network_not_connected") throw new Fail("Una delle reti scelte non ha un account collegato in Marimar.");
  if (r.status === 413) throw new Fail("Il video è troppo pesante per Marimar.");
  if (r.status === 429) throw new Fail("Troppe richieste a Marimar: riprova tra un minuto.");
  throw new Fail(d?.error?.message || `Marimar ha risposto con l'errore ${r.status}.`);
}

/** Tanti post di fila: se Marimar chiede di rallentare aspetto e riprovo, senza perdere quelli già mandati. */
async function patient(progress, path, opt) {
  for (let k = 0; ; k++) try { return await call(path, opt); } catch (e) { if (k >= 5 || !/Troppe richieste/.test(e.message)) throw e; progress("Marimar chiede di rallentare: aspetto un minuto"); await new Promise((ok) => setTimeout(ok, 60000)); }
}

export async function connect(t) {
  // copiando può arrivare altro testo attorno («Bearer», virgolette, parole dopo): il token finisce al primo spazio, virgoletta o parentesi
  t = (t || "").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").match(/mrm_[^\s"'`,;()<>[\]{}\u0080-\uFFFF]+/)?.[0] || "";
  if (!t.startsWith("mrm_")) throw new Fail("Non sembra un token di Marimar: deve iniziare con mrm_.");
  M.token = t;
  try { await refresh(); } catch (e) { M.token = null; throw e; }
  LS.set("marimar", t);
}
export function forget() { M.token = null; M.brands = []; LS.del("marimar"); }

export async function refresh() {
  const b = await call("brands"); M.brands = b || [];
  if (!M.brands.length) throw new Fail("Questo token non vede nessun brand.");
  M.chosen = new Set([...M.chosen].filter((id) => M.brands.some((x) => x.id === id)));
  if (!M.chosen.size) M.chosen.add(M.brands[0].id);
  M.fixNetworks(); M.save();
}
export const label = (b) => b.title || b.name || `Brand ${b.id}`;

/** Orari: a intervalli fissi o nelle fasce migliori secondo Marimar (da domani). */
async function slots(n, brand) {
  const start = M.start || new Date(Date.now() + 3600e3);
  if (M.quando === "programma") return Array.from({ length: n }, (_, k) => new Date(start.getTime() + k * M.everyHours * 3600e3));
  if (M.quando !== "migliori") return [];
  const mine = M.nets(brand).filter((x) => M.networks.has(x)), net = mine.includes("instagram") ? "instagram" : mine.sort()[0] || "instagram";
  const bt = await call(`brands/${brand.id}/best-times?network=${net}&top=10`);
  const cells = bt?.best?.length ? bt.best : [{ dayOfWeek: 0, hour: 18 }, { dayOfWeek: 0, hour: 13 }];
  // ore nel fuso del profilo: approssimo con il fuso del telefono (di solito coincide: Europe/Rome)
  const out = []; const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + 1);
  for (let guard = 0; out.length < n && guard < Math.max(120, n * 7); guard++) {
    const wd = ((day.getDay() + 6) % 7) + 1; // 1 = lunedì
    for (const c of cells.filter((c) => c.dayOfWeek === 0 || c.dayOfWeek === wd).sort((a, b) => a.hour - b.hour)) if (out.length < n) { const d = new Date(day); d.setHours(c.hour); out.push(d); }
    day.setDate(day.getDate() + 1);
  }
  while (out.length < n) out.push(new Date((out[out.length - 1] || start).getTime() + 86400e3));
  return out;
}

/**
 * Esporta ogni Reel una volta (exportFn), lo carica su ogni profilo a cui tocca e crea il post.
 * progress(frazione, testo). Restituisce quanti post sono stati creati.
 */
export async function send(reels, exportFn, progress) {
  if (!M.picked.length) throw new Fail("Scegli almeno un profilo.");
  if (!M.networks.size) throw new Fail("Scegli almeno una rete.");
  M.lastSent = 0;
  const jobs = M.plan(reels); if (!jobs.length) return 0;
  const when = {}, used = {};
  for (const b of new Set(jobs.map((j) => j.brand))) when[b.id] = await slots(jobs.filter((j) => j.brand.id === b.id).length, b);
  const list = reels.filter((r) => jobs.some((j) => j.reel.id === r.id)), total = jobs.length; let n = 0;
  for (const [k, r] of list.entries()) {
    const mine = jobs.filter((j) => j.reel.id === r.id).map((j) => j.brand), base = n;
    const blob = await exportFn(r, (v) => progress((base + v * 0.5) / total, `Preparo il Reel ${k + 1} di ${list.length}`));
    for (const b of mine) {
      const nw = M.nets(b).filter((x) => M.networks.has(x)).sort();
      progress((n + 0.6) / total, `Carico su ${label(b)}`);
      const fd = new FormData(); fd.append("file", new File([blob], `REEL MAKER ${r.n}.mp4`, { type: "video/mp4" }));
      let media;
      for (let tries = 0; ; tries++) {
        try { media = await patient((x) => progress((n + 0.6) / total, x), `brands/${b.id}/media`, { method: "POST", form: fd }); break; }
        catch (e) { if (tries >= 2 || !/Connessione/.test(e.message)) throw e; await new Promise((ok) => setTimeout(ok, 3000)); }
      }
      if (media?.conversionError) throw new Fail("Marimar non riesce a convertire il video: " + media.conversionError);
      const text = M.caption.trim(), title = (text || r.title || "").slice(0, 90) || `Reel ${r.n}`;
      const body = { networks: nw, text, media: [media.url], note: `Da REEL MAKER web · Reel ${r.n}`, tags: ["REEL MAKER"] };
      if (nw.includes("instagram")) body.instagram = { type: "REEL", showReelOnFeed: true };
      if (nw.includes("facebook")) body.facebook = { type: "REEL" };
      if (nw.includes("youtube")) body.youtube = { type: "SHORT", title };
      if (nw.includes("tiktok")) body.tiktok = { title };
      if (M.quando === "bozze") body.status = "draft";
      else if (M.quando === "subito") body.publishNow = true;
      else { const i = used[b.id] || 0; used[b.id] = i + 1; const d = when[b.id]?.[i] || M.start || new Date(); body.status = "scheduled"; body.publishAt = new Date(Math.max(d.getTime(), Date.now() + 180e3)).toISOString(); }
      await patient((x) => progress((n + 0.9) / total, x), `brands/${b.id}/posts`, { method: "POST", json: body, idem: `reelmaker-${M.key(r, b.id)}` });
      M.sent.add(M.key(r, b.id)); M.save(); n++; M.lastSent = n;
      progress(n / total, `Inviato ${n} di ${total}`);
    }
  }
  return n;
}
