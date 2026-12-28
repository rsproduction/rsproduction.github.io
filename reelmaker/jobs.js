// REEL MAKER web — «I miei lavori»: ogni lavoro (video, clip, canzone, testi, tagli, Reel già esportati) resta nella memoria di questo browser.
// Niente va online. Tre archivi: elenco (leggero), dati (testi e tagli), file (i video veri). L'elenco si scrive per ultimo: se la pagina si chiude a metà non restano lavori rotti.
let db = null;
const open = () => (db ||= new Promise((ok, no) => {
  const q = indexedDB.open("reelmaker", 1);
  q.onupgradeneeded = () => { for (const s of ["elenco", "dati", "file"]) q.result.createObjectStore(s); };
  q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); db = null; }; q.result.onclose = () => (db = null); ok(q.result); };
  q.onerror = () => no(q.error);
}).catch((e) => { db = null; throw e; }));

/** Una transazione: f riceve gli archivi e restituisce la richiesta di cui si vuole il risultato. */
async function tx(stores, mode, f) {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction(stores, mode); let r;
    t.oncomplete = () => ok(r?.result); t.onabort = () => no(t.error || new Error("Salvataggio interrotto")); t.onerror = () => {};
    r = f(...stores.map((s) => t.objectStore(s)));
  });
}
const range = (id) => IDBKeyRange.bound(id + "/", id + "/\uffff");
const full = (e) => e?.name === "QuotaExceededError";

/** Salva un file. Se il telefono non riesce a copiarlo direttamente (succede su iPhone) ne salvo il contenuto, se non è troppo pesante. */
async function putFile(key, f) {
  try { return await tx(["file"], "readwrite", (s) => s.put(f, key)); }
  catch (e) {
    if (full(e) || f.size > 150e6) throw e;
    const data = await f.arrayBuffer();
    await tx(["file"], "readwrite", (s) => s.put({ data, name: f.name || "", type: f.type }, key));
  }
}
const asFile = (x) => (x instanceof Blob ? x : x?.data ? new File([x.data], x.name || "file", { type: x.type }) : null);

export const newJob = () => ({ id: `L${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, created: Date.now(), ready: false, failed: false, vids: new Set(), size: 0, thumb: null });
export const isFull = full;

/** Prima copia: i file scelti. Si fa una volta sola per lavoro. */
export async function putSources(job, files) {
  navigator.storage?.persist?.().catch(() => {}); // chiedo al browser di non cancellarli da solo
  for (const [k, f] of files.entries()) await putFile(`${job.id}/s${String(k).padStart(3, "0")}`, f);
  job.size = files.reduce((n, f) => n + f.size, 0);
}
/** Testi, tagli e Reel esportati. */
export async function putState(job, data, row, blobs) {
  if (!job.ready) blobs = new Map(); // video non copiati: tengo solo testi, tagli e nome
  try { for (const [id, b] of blobs) if (!job.vids.has(id)) { await putFile(`${job.id}/v${id}`, b); job.vids.add(id); } }
  catch (e) { if (!full(e)) throw e; } // spazio finito: il Reel esportato si può rifare, il lavoro no
  const old = [...job.vids].filter((id) => !blobs.has(id));
  data.vids = [...job.vids].filter((id) => blobs.has(id));
  await tx(["file", "dati", "elenco"], "readwrite", (f, d, l) => {
    for (const id of old) f.delete(`${job.id}/v${id}`);
    d.put(data, job.id);
    return l.put({ id: job.id, created: job.created, when: Date.now(), size: job.size, thumb: job.thumb, artist: job.artist || "", lite: !job.ready, ...row }, job.id);
  });
  for (const id of old) job.vids.delete(id);
}
export async function list() { return (await tx(["elenco"], "readonly", (s) => s.getAll())).sort((a, b) => b.when - a.when); }
export async function load(id) {
  const row = await tx(["elenco"], "readonly", (s) => s.get(id)), data = await tx(["dati"], "readonly", (s) => s.get(id));
  if (!row || !data) throw new Error("Questo lavoro non c'è più.");
  const keys = await tx(["file"], "readonly", (s) => s.getAllKeys(range(id))), vals = await tx(["file"], "readonly", (s) => s.getAll(range(id)));
  const files = [], blobs = new Map();
  keys.forEach((k, i) => { const n = k.slice(id.length + 1), f = asFile(vals[i]); if (!f) return; if (n[0] === "s") files.push(f); else if (data.vids.includes(n.slice(1))) blobs.set(n.slice(1), f); });
  return { data, files, blobs, job: { id, created: row.created, ready: true, saved: true, failed: false, vids: new Set(blobs.keys()), size: row.size, thumb: row.thumb, artist: row.artist || "" } };
}
/** Toglie solo i video copiati: il lavoro resta nell'elenco. */
export const dropFiles = (id) => tx(["file"], "readwrite", (f) => f.delete(range(id)));
/** Assegna l'artista a uno o più lavori (senza cambiarne la data). */
export async function setArtist(ids, artist) {
  for (const id of ids) { const row = await tx(["elenco"], "readonly", (s) => s.get(id)); if (row) await tx(["elenco"], "readwrite", (s) => s.put({ ...row, artist }, id)); }
}
export const remove = (id) => tx(["file", "dati", "elenco"], "readwrite", (f, d, l) => { f.delete(range(id)); d.delete(id); l.delete(id); });
/** Resti di salvataggi interrotti (pagina chiusa a metà): mai apparsi nell'elenco, più vecchi di un giorno. */
export async function sweep() {
  const ok = new Set(await tx(["elenco"], "readonly", (s) => s.getAllKeys()));
  const ids = new Set((await tx(["file"], "readonly", (s) => s.getAllKeys())).map((k) => k.split("/")[0]));
  for (const id of ids) if (!ok.has(id) && Date.now() - +id.slice(1).split("-")[0] > 864e5) await remove(id);
}
