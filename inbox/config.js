// RS Inbox — configurazione (valori PUBBLICI: possono stare online)
// url e anonKey: Supabase → Project Settings → API
export const CONFIG = {
  supabaseUrl: "https://eqlikvabrlotcpqjdksx.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVxbGlrdmFicmxvdGNwcWpka3N4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzY3NDIsImV4cCI6MjExMTY1Mjc0Mn0.CIo3o3_6n4PMVbPoqnbPuF0myalJxsqBkUtrbdeLjok", // chiave "anon public": può solo inviare brief
  vapidPublicKey: "BF8qF565GevTm02fBtliVl30fPcxFfF-6yT6cyj8PtDC5X0QCRrszS7VClyYa8PEjN5Wub2NKQmCviLCxnBkgnQ", // chiave pubblica per le notifiche push
  ownerEmail: "info.rsproduction.gfv@gmail.com",
};
