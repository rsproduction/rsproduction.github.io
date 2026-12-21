// REEL MAKER web — valori PUBBLICI (gli stessi di RS Inbox): possono stare online.
// La chiave "anon" serve solo a raggiungere la funzione "reelmaker"; i dati veri li protegge il codice d'accesso.
export const CONFIG = {
  supabaseUrl: "https://eqlikvabrlotcpqjdksx.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVxbGlrdmFicmxvdGNwcWpka3N4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzY3NDIsImV4cCI6MjExMTY1Mjc0Mn0.CIo3o3_6n4PMVbPoqnbPuF0myalJxsqBkUtrbdeLjok",
};
export const FN = `${CONFIG.supabaseUrl}/functions/v1/reelmaker/`;
export const FN_HEADERS = { apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}` };
