-- ─────────────────────────────────────────────────────────────
--  Visite del sito (Supabase → SQL Editor → incolla tutto → Run)
--  Una riga per visita (scheda del browser). Niente IP, niente cookie:
--  solo città/paese approssimativi, dispositivo, pagina e da dove arriva.
--  Scrive SOLO la funzione "track" (chiave di servizio); legge SOLO Riccardo.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.visits (
  sid         uuid primary key,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  views       int not null default 1,
  page        text check (char_length(page) <= 120),
  referrer    text check (char_length(referrer) <= 120),
  device      text check (device in ('mobile', 'desktop')),
  city        text check (char_length(city) <= 80),
  region      text check (char_length(region) <= 80),
  country     text check (char_length(country) <= 80),
  cc          text check (char_length(cc) <= 2),
  lat         double precision,
  lon         double precision
);
create index if not exists visits_last_seen on public.visits (last_seen desc);
create index if not exists visits_first_seen on public.visits (first_seen desc);

alter table public.visits enable row level security;
drop policy if exists "solo Riccardo vede le visite" on public.visits;
create policy "solo Riccardo vede le visite" on public.visits
  for select to authenticated using (public.is_owner());
-- nessuna policy di insert/update: il sito non può scrivere direttamente, passa dalla funzione "track"

-- aggiornamenti in diretta nell'app
do $$ begin
  alter publication supabase_realtime add table public.visits;
exception when duplicate_object then null; end $$;

-- pulizia automatica: le visite più vecchie di 13 mesi si cancellano da sole (se pg_cron è attivo)
-- select cron.schedule('pulizia-visite', '0 4 * * *', $$delete from public.visits where first_seen < now() - interval '13 months'$$);

select 'visite pronte' as ok;
