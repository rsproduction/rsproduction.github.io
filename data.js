// ─────────────────────────────────────────────────────────────
//  RSPRODUCTION — contenuti del sito
//  Modifica solo questo file per aggiungere/togliere lavori.
//  youtube: ID del video (la parte dopo "watch?v=")
//  views: visualizzazioni YouTube al 1 dicembre 2026 (aggiornale ogni tanto)
// ─────────────────────────────────────────────────────────────

window.SITE = {
  name: "Riccardo Santovito",
  role: "Regista",
  email: "info.rsproduction.gfv@gmail.com",
  instagram: "https://www.instagram.com/_rsproduction_/",
  totalViewsLabel: "100M+",
  // I post Instagram pubblicati da questa data in poi entrano da soli nella griglia Lavori
  autoSince: "2026-12-01",
  cities: "Milano — Napoli",

  // Chat "Raccontami il tuo progetto"
  // Le richieste arrivano a questa email tramite FormSubmit (gratis, nessun server).
  // La prima volta FormSubmit manda una mail di attivazione: clicca "Activate".
  formEmail: "info.rsproduction.gfv@gmail.com",
  // Caricamento file (opzionale, gratis con un account Cloudinary).
  // Lascia null per mostrare solo il campo link.
  upload: null, // es. { cloudName: "tuo-cloud", preset: "rs_brief" }

  // App RS Inbox: i brief vengono salvati qui (Supabase → Project Settings → API).
  // Sono valori pubblici: la chiave "anon" può solo INVIARE brief, non leggerli.
  supabase: { url: "https://eqlikvabrlotcpqjdksx.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVxbGlrdmFicmxvdGNwcWpka3N4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzY3NDIsImV4cCI6MjExMTY1Mjc0Mn0.CIo3o3_6n4PMVbPoqnbPuF0myalJxsqBkUtrbdeLjok" },
};

window.WORKS = [
  {
    artist: "Le One", title: "Yamal", year: 2025, youtube: "EnIyi_trnuc", views: 28683554,
    role: "Regia · Riprese · Foto copertina",
    credits: [["Regia", "Riccardo Santovito"], ["Drone", "@ricciardiediting_"], ["Backstage", "@elitevison.mp4"]],
  },
  {
    artist: "Baby Gang feat. Geolier", title: "Miez a Via", year: 2024, youtube: "sHJ9Ov6MVjQ", views: 22945498,
    role: "Co-regia",
    credits: [["Regia", "Riccardo Santovito & Legacy Films"]],
  },
  {
    artist: "Le One, NiceKidd", title: "Diego", year: 2025, youtube: "ia85JHozsP8", views: 9088290,
    role: "Regia · Montaggio · VFX",
    credits: [["Regia", "Riccardo Santovito"], ["Aiuto regia", "@eliasilvestrii"], ["Montaggio / VFX", "Riccardo Santovito"], ["Foto", "@elitevison.mp4 · @alcaro_matteo"]],
  },
  {
    artist: "Baby Gang feat. SLF", title: "Napoletano RMX", year: 2023, youtube: "Ui6Fvzbjbek", views: 8186520,
    role: "Regista",
    credits: [["Regia", "Riccardo Santovito"]],
  },
  {
    artist: "Le One, Higashi", title: "Raffaella Fico", year: 2026, youtube: "ejGwacs9oRE", views: 5678377,
    role: "Regia · Produzione · Montaggio",
    credits: [["Regia", "Riccardo Santovito"], ["Produzione", "RSPRODUCTION"], ["Operatore di ripresa", "@narcisio___"], ["Foto", "@im_rawetry_"]],
  },
  {
    artist: "Le One, NiceKidd", title: "Berlusconi", year: 2026, youtube: "KKJ6U8KR_LU", views: 5252114,
    role: "Regia · Produzione",
    credits: [["Regia e produzione", "Riccardo Santovito"], ["Color grading", "@narcisio___"], ["Drone", "@ricciardiediting_"], ["Etichetta", "Sony Music Italy / Epic"]],
  },
  {
    artist: "Ntò feat. Guè", title: "Agosto", year: 2026, youtube: "cN3vDfgFXzY", views: 168605,
    role: "Regia · Produzione · Riprese · Montaggio",
    credits: [["Regia", "Riccardo Santovito"], ["Produzione", "RSPRODUCTION"], ["Direttore della fotografia", "@vittorio_cicciarello"], ["Montaggio", "Riccardo Santovito & @riky.b_333"], ["VFX", "@riky.b_333"]],
  },
  {
    artist: "Malsho", title: "Torre Eiffel", year: 2026, youtube: "FLRKbkcqgAQ", views: 241405,
    role: "Regia · Produzione",
    credits: [["Regia", "Riccardo Santovito"], ["Produzione", "RSPRODUCTION"], ["Direzione artistica", "@la_dcoupe"], ["Casting", "@klnationgroup"], ["Styling", "@evolution_pvris"]],
  },
  {
    artist: "Kiane", title: "Silvio", year: 2026, youtube: "QTJHE4pM_YI", views: 9756,
    role: "Regia · Produzione",
    credits: [["Regia", "Riccardo Santovito"], ["Produzione", "RSPRODUCTION"], ["VFX", "@riky.b_333"], ["Styling", "@paolopicardi_ · @80022lab"]],
  },
  {
    artist: "Philip", title: "Costiera Amalfitana", year: 2026, youtube: "MIuidAxjnrI", views: 120683,
    role: "Regista",
    credits: [["Regia", "Riccardo Santovito"], ["VFX", "@defenvm"]],
  },
  {
    artist: "Paris Boy & Ntò", title: "Descarada", year: 2026, youtube: "hUhN_5MyDrE", views: 5273,
    role: "Regista",
    credits: [["Regia", "Riccardo Santovito"], ["Direttore della fotografia", "@vittorio_cicciarello"], ["Prodotto da", "@manut4l · @alexkillermusic"]],
  },
  {
    artist: "Yng Toto feat. Lil Yamme", title: "Bari Milano", year: 2026, youtube: "YoapfJ-IGo0", views: 42455,
    role: "Regista",
    credits: [["Regia", "Riccardo Santovito"]],
  },
  {
    artist: "Kiane feat. Yung Snapp", title: "Estevao", year: 2026, youtube: "SQcXBhYtOGc", views: 2720,
    role: "Regista",
    credits: [["Regia", "Riccardo Santovito"]],
  },
  {
    artist: "Benii, NiceKidd, Re4l", title: "Apeiron 0.2", year: 2026, youtube: "r-m87uy1LWw", views: 5467,
    role: "Regista",
    credits: [["Regia", "Riccardo Santovito"]],
  },

  // ── Archivio 2022–2025 (regia)
  {
    artist: "MV Killa", title: "Makai", year: 2023, youtube: "Hyum5PzXOtc", views: 3133544,
    credits: [["Regia, riprese, montaggio e color", "Riccardo Santovito"]],
  },
  {
    artist: "Gelo", title: "L'Ultima Notte", year: 2022, youtube: "i0zQSFwy7Rc", views: 323414,
    credits: [["Regia (visual video)", "Riccardo Santovito"]],
  },
  {
    artist: "Neves17", title: "Ieri, Oggi e Domani", year: 2023, youtube: "6Lf0nrUj_VE", views: 192067,
    credits: [["Regia (visual video)", "Riccardo Santovito"]],
  },
  {
    artist: "A-Nissa & Kilimoney", title: "Cocaina", year: 2024, youtube: "6QouqvSUd9M", views: 201740,
    credits: [["Regia", "Riccardo Santovito"]],
  },
  {
    artist: "Fishball, Armando Castillo, Exynos", title: "BBA", year: 2026, youtube: "qQdqgv0TEc0", views: 87574,
    credits: [["Regia", "Riccardo Santovito"]],
  },
  {
    artist: "Rue Diego", title: "Cugnom Psant", year: 2025, youtube: "sxnnwNKpsL8", views: 62763,
    credits: [["Regia", "Riccardo Santovito"]],
  },
  {
    artist: "Badman", title: "Shooter", year: 2023, youtube: "uL6YEj8RL2g", views: 31716,
    credits: [["Regia e foto", "Riccardo Santovito"]],
  },
  {
    artist: "DDM", title: "Giuro a me stesso", year: 2025, youtube: "8uM5JYsVvHg", views: 25658,
    credits: [["Regia", "Riccardo Santovito"]],
  },

  // ── Altri ruoli (non contano nel totale "visualizzazioni" in alto)
  {
    artist: "Baby Gang", title: "Misère", year: 2025, youtube: "ozNResFeyvQ", views: 19945529, credit: "2° assistente camera",
    credits: [["Videoclip", "Legacy Films"], ["2° assistente camera", "Riccardo Santovito"]],
  },
  {
    artist: "Gelo", title: "Indelebile", year: 2023, youtube: "p0yBMgehkUk", views: 245699, credit: "Riprese",
    credits: [["Riprese", "Riccardo Santovito"]],
  },
  {
    artist: "Francesco Da Vinci", title: "Mamma Mia Remix", year: 2024, youtube: "mNsV4RZtUvw", views: 92264, credit: "Riprese",
    credits: [["Riprese", "Riccardo Santovito"]],
  },
];

window.SERVICES = [
  ["Videoclip", "Concept, treatment, regia e produzione"],
  ["Fashion film e brand", "Campagne e contenuti per moda e brand"],
  ["Post-produzione", "Montaggio, color e VFX"],
];
