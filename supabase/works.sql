-- ─────────────────────────────────────────────────────────────
--  RS Inbox — lavori aggiunti dall'app (compaiono subito sul sito)
--  Chiunque può LEGGERE (il sito li mostra); solo Riccardo può aggiungere/modificare/eliminare.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.works (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  title       text not null check (char_length(title) between 1 and 80),
  artist      text not null check (char_length(artist) between 1 and 120),
  role        text not null default 'Regia' check (char_length(role) <= 60),
  url         text not null check (url ~* '^https://(www\.)?(youtube\.com|youtu\.be|instagram\.com)/'),
  youtube     text check (youtube ~ '^[A-Za-z0-9_-]{11}$'),
  date        date not null default current_date,
  credits     text not null default '' check (char_length(credits) <= 600),
  visible     boolean not null default true
);

alter table public.works enable row level security;

drop policy if exists "il sito legge i lavori visibili" on public.works;
create policy "il sito legge i lavori visibili" on public.works
  for select to anon, authenticated using (visible or public.is_owner());

drop policy if exists "solo Riccardo gestisce i lavori" on public.works;
create policy "solo Riccardo gestisce i lavori" on public.works
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

grant select on public.works to anon;
grant select, insert, update, delete on public.works to authenticated;
