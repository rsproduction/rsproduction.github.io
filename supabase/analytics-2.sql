-- ─────────────────────────────────────────────────────────────
--  Visite v2: più dettagli + eventi + statistiche per periodo (oggi / 7 / 30 giorni / 12 mesi)
--  Supabase → SQL Editor → incolla tutto → Run
--  Sempre anonimo: niente IP, niente nomi, niente contenuti della chat.
-- ─────────────────────────────────────────────────────────────
alter table public.visits add column if not exists os text check (char_length(os) <= 30);
alter table public.visits add column if not exists browser text check (char_length(browser) <= 30);
alter table public.visits add column if not exists lang text check (char_length(lang) <= 10);
alter table public.visits add column if not exists screen text check (char_length(screen) <= 20);
alter table public.visits add column if not exists is_return boolean not null default false;
alter table public.visits add column if not exists visit_no int not null default 1;
alter table public.visits add column if not exists utm text check (char_length(utm) <= 80);
alter table public.visits add column if not exists sections text[] not null default '{}';

-- cosa fanno sul sito (un evento = un'azione)
create table if not exists public.visit_events (
  id     bigint generated always as identity primary key,
  sid    uuid not null references public.visits(sid) on delete cascade,
  at     timestamptz not null default now(),
  type   text not null check (type in ('play', 'artist', 'filter', 'audio', 'chat_start', 'chat_contact', 'brief', 'section')),
  label  text check (char_length(label) <= 80)
);
create index if not exists visit_events_at on public.visit_events (at desc);
create index if not exists visit_events_sid on public.visit_events (sid);
alter table public.visit_events enable row level security;
drop policy if exists "solo Riccardo vede gli eventi" on public.visit_events;
create policy "solo Riccardo vede gli eventi" on public.visit_events
  for select to authenticated using (public.is_owner());
do $$ begin
  alter publication supabase_realtime add table public.visit_events;
exception when duplicate_object then null; end $$;

-- statistiche già calcolate per un periodo (le legge solo Riccardo)
create or replace function public.visit_stats(p_from timestamptz, p_bucket text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
  tz text := 'Europe/Rome';
begin
  if not public.is_owner() then raise exception 'non autorizzato'; end if;
  if p_bucket not in ('hour', 'day', 'month') then raise exception 'bucket non valido'; end if;
  with v as (select * from visits where first_seen >= p_from),
       e as (select * from visit_events where at >= p_from)
  select jsonb_build_object(
    'visits',     (select count(*) from v),
    'returning',  (select count(*) from v where is_return),
    'mobile',     (select count(*) from v where device = 'mobile'),
    'avg_sec',    (select coalesce(round(avg(extract(epoch from (last_seen - first_seen)))), 0) from v),
    'engaged',    (select count(*) from v where last_seen - first_seen > interval '30 seconds'),
    'series',     (select coalesce(jsonb_agg(jsonb_build_object('t', b, 'n', n) order by b), '[]') from (
                    select date_trunc(p_bucket, first_seen at time zone tz) b, count(*) n from v group by 1) s),
    'places',     (select coalesce(jsonb_agg(jsonb_build_object('city', city, 'country', country, 'cc', cc, 'n', n) order by n desc), '[]') from (
                    select city, country, cc, count(*) n from v group by 1, 2, 3 order by 4 desc limit 15) s),
    'sources',    (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) order by n desc), '[]') from (
                    select coalesce(nullif(utm, ''), nullif(referrer, ''), '') k, count(*) n from v group by 1 order by 2 desc limit 12) s),
    'os',         (select coalesce(jsonb_agg(jsonb_build_object('k', os, 'n', n) order by n desc), '[]') from (
                    select coalesce(os, '?') os, count(*) n from v group by 1 order by 2 desc limit 8) s),
    'browsers',   (select coalesce(jsonb_agg(jsonb_build_object('k', browser, 'n', n) order by n desc), '[]') from (
                    select coalesce(browser, '?') browser, count(*) n from v group by 1 order by 2 desc limit 8) s),
    'langs',      (select coalesce(jsonb_agg(jsonb_build_object('k', lang, 'n', n) order by n desc), '[]') from (
                    select coalesce(lang, '?') lang, count(*) n from v group by 1 order by 2 desc limit 8) s),
    'videos',     (select coalesce(jsonb_agg(jsonb_build_object('k', label, 'n', n) order by n desc), '[]') from (
                    select label, count(*) n from e where type = 'play' group by 1 order by 2 desc limit 12) s),
    'artists',    (select coalesce(jsonb_agg(jsonb_build_object('k', label, 'n', n) order by n desc), '[]') from (
                    select label, count(*) n from e where type = 'artist' group by 1 order by 2 desc limit 12) s),
    'funnel',     jsonb_build_object(
                    'visits',  (select count(*) from v),
                    'works',   (select count(*) from v where 'work' = any(sections)),
                    'played',  (select count(distinct sid) from e where type = 'play'),
                    'chat',    (select count(distinct sid) from e where type = 'chat_start'),
                    'contact', (select count(distinct sid) from e where type = 'chat_contact'),
                    'brief',   (select count(distinct sid) from e where type = 'brief'))
  ) into r;
  return r;
end $$;
revoke all on function public.visit_stats(timestamptz, text) from public, anon;
grant execute on function public.visit_stats(timestamptz, text) to authenticated;

select 'visite v2 pronte' as ok;
