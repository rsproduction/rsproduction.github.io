-- ─────────────────────────────────────────────────────────────
--  REEL MAKER web — amici con codice + conteggio dei Reel
--  Supabase → SQL Editor → incolla tutto → Run (si può rieseguire)
--  Solo Riccardo (is_owner, vedi schema.sql) vede e gestisce amici e numeri.
--  L'app degli amici non tocca mai queste tabelle: passa dalla funzione "reelmaker".
-- ─────────────────────────────────────────────────────────────

-- Chi può usare rsproduction.it/reelmaker: un codice per persona
create table if not exists public.reel_friends (
  code        text primary key check (char_length(code) between 6 and 40),
  name        text not null check (char_length(name) between 1 and 60),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  last_seen   timestamptz
);

-- Cosa fa ognuno: Reel generati, salvati sul telefono, mandati a Marimar
create table if not exists public.reel_events (
  id          bigint generated always as identity primary key,
  code        text not null references public.reel_friends(code) on delete cascade,
  kind        text not null check (kind in ('generati', 'salvati', 'pubblicati')),
  n           int not null default 1 check (n between 1 and 500),
  detail      jsonb not null default '{}'::jsonb check (pg_column_size(detail) < 4000),
  at          timestamptz not null default now()
);
create index if not exists reel_events_code_at on public.reel_events (code, at desc);

alter table public.reel_friends enable row level security;
alter table public.reel_events enable row level security;

drop policy if exists "solo Riccardo gestisce gli amici" on public.reel_friends;
create policy "solo Riccardo gestisce gli amici" on public.reel_friends
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "solo Riccardo legge i numeri" on public.reel_events;
create policy "solo Riccardo legge i numeri" on public.reel_events
  for select to authenticated using (public.is_owner());

grant select, insert, update, delete on public.reel_friends to authenticated;
grant select on public.reel_events to authenticated;

-- Aggiornamento in tempo reale nel pannello di RS Inbox
do $$ begin
  alter publication supabase_realtime add table public.reel_events;
exception when duplicate_object then null; end $$;
