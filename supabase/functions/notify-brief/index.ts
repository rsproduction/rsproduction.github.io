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

  // rilegge la riga dal database: ignora chiamate con dati inventati
  let message: string;
  if (payload?.table === "applications") {
    const { data: a } = await sb.from("applications").select("id, first_name, last_name, city, roles").eq("id", id).single();
    if (!a) return new Response("not found", { status: 404 });
    message = JSON.stringify({
      title: `Nuova candidatura · ${(a.roles || []).slice(0, 2).join(", ")}`,
      body: `${a.first_name} ${a.last_name} — ${a.city}`,
      url: `./#c-${a.id}`,
    });
  } else {
    const { data: b } = await sb.from("briefs").select("id, type, who, contact_name, budget, answers").eq("id", id).single();
    if (!b) return new Response("not found", { status: 404 });
    const voice = (b.answers ?? []).some((r: unknown[]) => String(r?.[1] ?? "").includes("/vocali/"));
    message = JSON.stringify({
      title: `${voice ? "🎙 Nuovo brief con vocale" : "Nuovo brief"} · ${b.type}`,
      body: `${b.who} — ${b.contact_name}${b.budget ? ` · ${b.budget}` : ""}`,
      url: `./#${b.id}`,
    });
  }
  const { data: subs } = await sb.from("push_subs").select("*");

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
