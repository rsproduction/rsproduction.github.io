// ─────────────────────────────────────────────────────────────
//  Supabase Edge Function "notify-brief"
//  Chiamata dal Database Webhook quando arriva un nuovo brief:
//  manda la notifica push a tutti i tuoi dispositivi iscritti.
//  Secrets richiesti: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// ─────────────────────────────────────────────────────────────
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT")!,
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

Deno.serve(async (req) => {
  const payload = await req.json().catch(() => null);
  const id = payload?.record?.id;
  if (payload?.type !== "INSERT" || !id) return new Response("ignored");

  // rilegge il brief dal database: ignora chiamate con dati inventati
  const { data: b } = await sb.from("briefs").select("id, type, who, contact_name, budget").eq("id", id).single();
  if (!b) return new Response("not found", { status: 404 });

  const { data: subs } = await sb.from("push_subs").select("*");
  const message = JSON.stringify({
    title: `Nuovo brief · ${b.type}`,
    body: `${b.who} — ${b.contact_name}${b.budget ? ` · ${b.budget}` : ""}`,
    url: `./#${b.id}`,
  });

  let sent = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message);
      sent++;
    } catch (e) {
      // dispositivo non più valido: lo rimuove
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("push_subs").delete().eq("endpoint", s.endpoint);
    }
  }));
  return new Response(JSON.stringify({ sent }), { headers: { "Content-Type": "application/json" } });
});
