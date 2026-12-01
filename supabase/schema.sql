-- ─────────────────────────────────────────────────────────────
--  RS Inbox — database (Supabase → SQL Editor → incolla tutto → Run)
--  L'email qui sotto è l'UNICO account che può leggere e gestire i brief.
-- ─────────────────────────────────────────────────────────────

create or replace function public.is_owner() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'info.rsproduction.gfv@gmail.com'
$$;

-- Brief inviati dalla chat del sito
create table if not exists public.briefs (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  status        text not null default 'nuovo'
                check (status in ('nuovo', 'trattativa', 'preventivo', 'confermato', 'chiuso')),
  notes         text not null default '',
  type          text not null check (char_length(type) between 1 and 60),
  who           text not null check (char_length(who) between 1 and 200),
  contact_name  text not null check (char_length(contact_name) between 1 and 120),
  email         text not null check (char_length(email) <= 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone         text check (char_length(phone) <= 40),
  instagram     text check (char_length(instagram) <= 80),
  budget        text check (char_length(budget) <= 60),
  answers       jsonb not null default '[]'::jsonb check (pg_column_size(answers) < 20000)
);

alter table public.briefs enable row level security;

drop policy if exists "il sito puo inviare" on public.briefs;
create policy "il sito puo inviare" on public.briefs
  for insert to anon, authenticated
  with check (status = 'nuovo' and notes = '');

drop policy if exists "solo Riccardo legge" on public.briefs;
create policy "solo Riccardo legge" on public.briefs
  for select to authenticated using (public.is_owner());

drop policy if exists "solo Riccardo modifica" on public.briefs;
create policy "solo Riccardo modifica" on public.briefs
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "solo Riccardo elimina" on public.briefs;
create policy "solo Riccardo elimina" on public.briefs
  for delete to authenticated using (public.is_owner());

-- Iscrizioni alle notifiche push (i tuoi dispositivi)
create table if not exists public.push_subs (
  endpoint    text primary key,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);

alter table public.push_subs enable row level security;

drop policy if exists "solo Riccardo gestisce le notifiche" on public.push_subs;
create policy "solo Riccardo gestisce le notifiche" on public.push_subs
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Aggiornamento in tempo reale nell'app
do $$ begin
  alter publication supabase_realtime add table public.briefs;
exception when duplicate_object then null; end $$;

-- Permessi API espliciti (servono se "Grant API access to new tables" è disattivato)
grant usage on schema public to anon, authenticated;
grant insert on public.briefs to anon;
grant select, insert, update, delete on public.briefs to authenticated;
grant select, insert, update, delete on public.push_subs to authenticated;
grant execute on function public.is_owner() to anon, authenticated;
