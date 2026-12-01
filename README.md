# Sito RSPRODUCTION — Riccardo Santovito

Sito statico (HTML/CSS/JS, nessun framework) che si aggiorna da solo ogni giorno:

- **Latest**: gli ultimi 8 post Instagram (anteprima, data, didascalia, link al post)
- **Work**: i videoclip di `data.js` + ogni nuovo video aggiunto alla tua playlist YouTube, con le visualizzazioni aggiornate
- Il contatore "views on YouTube" nell'hero si ricalcola da solo

## File

| File | Cosa contiene |
|---|---|
| `data.js` | Lavori scelti a mano, crediti, servizi, email. **Si modifica qui.** |
| `data/feed.json` | Dati automatici (non toccarlo: lo riscrive lo script) |
| `scripts/sync.mjs` | Legge Instagram + YouTube e aggiorna `feed.json` |
| `.github/workflows/sync.yml` | Esegue lo script ogni giorno alle 7:00 e ripubblica il sito |

## Anteprima in locale

```bash
node serve.mjs
```
poi apri http://localhost:3200

## Attivazione (una volta sola, ~30 minuti)

### 1. GitHub
1. Crea un account su github.com (se non ce l'hai) e un repository, es. `rsproduction-site`.
2. Carica dentro il contenuto di questa cartella.
3. Settings → Pages → Source: **GitHub Actions**.

### 2. Playlist YouTube (per i nuovi videoclip)
1. Dal tuo account YouTube crea una playlist **pubblica**, es. "RSPRODUCTION — Works".
2. Ogni volta che esce un video diretto da te, aggiungilo alla playlist. Fine.
3. Copia l'ID della playlist (nell'URL dopo `list=`, inizia con `PL…`).
4. Su GitHub: Settings → Secrets and variables → Actions → **Variables** → `YT_PLAYLIST_ID` = l'ID.

Il titolo deve essere nel formato `Artista - Titolo` (quasi tutti i video ufficiali lo sono). I video aggiunti alla playlist compaiono in cima alla griglia con credito "Directed by Riccardo Santovito"; per crediti dettagliati spostali in `data.js`.

### 3. Instagram (API ufficiale Meta, gratuita)
Serve un account Instagram **professionale** (il tuo lo è).
1. Vai su developers.facebook.com → My Apps → **Create app** → tipo "Business".
2. Aggiungi il prodotto **Instagram** → "API setup with Instagram login".
3. In "Generate access tokens" aggiungi il tuo account `_rsproduction_` e genera il token (permesso `instagram_business_basic`).
4. Su GitHub: Settings → Secrets and variables → Actions → **Secrets** → `IG_TOKEN` = il token.

Il token dura 60 giorni; lo script lo rinnova da solo ogni giorno. Se nel log compare "ATTENZIONE, Meta ha restituito un token nuovo", aggiorna il secret.
**Non pubblicare mai il token** nel codice o in chat: va solo nei Secrets di GitHub.

### 4. Primo avvio
GitHub → Actions → "Sync e pubblicazione" → **Run workflow**. Dopo 1–2 minuti il sito è online su `https://<tuo-utente>.github.io/rsproduction-site/`. Da lì si aggiorna da solo ogni mattina.

### 5. Dominio (opzionale)
Per `riccardosantovito.com` o simili: compra il dominio (~10–15 €/anno), poi Settings → Pages → Custom domain.

## Chat "Raccontami il tuo progetto"

File: `chat.js`. Le domande sono nell'array `STEPS` in cima al file: puoi cambiare testi, opzioni e ordine.

- **Invio:** il brief arriva a `SITE.formEmail` (in `data.js`) tramite FormSubmit, gratis. Alla **prima richiesta** FormSubmit ti manda una mail "Activate Form": clicca il link, altrimenti le richieste non arrivano (nel frattempo il cliente vede il pulsante "Apri email" con il brief già compilato).
- **Rispondere al cliente:** nella mail ricevuta premi "Rispondi": l'indirizzo del cliente è già impostato.
- **Caricamento file (facoltativo, gratis):** crea un account su cloudinary.com → Settings → Upload → Add upload preset → Signing mode **Unsigned**. Poi in `data.js` imposta `upload: { cloudName: "il-tuo-cloud-name", preset: "nome-preset" }`. Senza questo, il cliente può comunque incollare un link (WeTransfer, Drive…).
