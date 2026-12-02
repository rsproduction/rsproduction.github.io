-- ─────────────────────────────────────────────────────────────
--  "Lavora con noi": candidature dei creativi (Supabase → SQL Editor → Run)
--  Il sito può solo INVIARE; leggere, modificare e cancellare può solo Riccardo.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.applications (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  status        text not null default 'nuova' check (status in ('nuova', 'contattato', 'colloquio', 'team', 'scartata')),
  notes         text not null default '' check (char_length(notes) <= 4000),
  first_name    text not null check (char_length(first_name) between 1 and 60),
  last_name     text not null check (char_length(last_name) between 1 and 60),
  instagram     text check (char_length(instagram) <= 60),
  email         text not null check (char_length(email) <= 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone         text check (char_length(phone) <= 40),
  city          text not null check (char_length(city) between 1 and 80),
  roles         text[] not null check (cardinality(roles) between 1 and 12),
  experience    text check (char_length(experience) <= 30),
  availability  text[] not null default '{}' check (cardinality(availability) <= 6),
  portfolio     text check (portfolio is null or (char_length(portfolio) <= 300 and portfolio ~* '^https?://')),
  message       text check (char_length(message) <= 800),
  consent       boolean not null check (consent)
);
create index if not exists applications_created on public.applications (created_at desc);

alter table public.applications enable row level security;

drop policy if exists "il sito puo candidarsi" on public.applications;
create policy "il sito puo candidarsi" on public.applications
  for insert to anon, authenticated
  with check (status = 'nuova' and notes = '' and consent);

drop policy if exists "solo Riccardo legge le candidature" on public.applications;
create policy "solo Riccardo legge le candidature" on public.applications
  for select to authenticated using (public.is_owner());

drop policy if exists "solo Riccardo modifica le candidature" on public.applications;
create policy "solo Riccardo modifica le candidature" on public.applications
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "solo Riccardo elimina le candidature" on public.applications;
create policy "solo Riccardo elimina le candidature" on public.applications
  for delete to authenticated using (public.is_owner());

do $$ begin
  alter publication supabase_realtime add table public.applications;
exception when duplicate_object then null; end $$;

select 'candidature pronte' as ok;
