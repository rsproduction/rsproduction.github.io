-- ─────────────────────────────────────────────────────────────
--  RS Inbox — preventivi (solo Riccardo li vede e li modifica)
--  quotes: un preventivo per riga, le voci stanno in "data" (jsonb)
--  quote_settings: una sola riga con i dati aziendali e le condizioni predefinite
-- ─────────────────────────────────────────────────────────────
create table if not exists public.quotes (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  code        text not null,
  status      text not null default 'bozza' check (status in ('bozza', 'inviato', 'accettato', 'rifiutato')),
  brief_id    uuid references public.briefs(id) on delete set null,
  client_name text not null default '',
  title       text not null default '',
  total       numeric not null default 0,
  data        jsonb not null default '{}'::jsonb
);

alter table public.quotes enable row level security;
drop policy if exists "solo Riccardo gestisce i preventivi" on public.quotes;
create policy "solo Riccardo gestisce i preventivi" on public.quotes
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.quotes to authenticated;

create table if not exists public.quote_settings (
  id    int primary key default 1 check (id = 1),
  data  jsonb not null default '{}'::jsonb
);

alter table public.quote_settings enable row level security;
drop policy if exists "solo Riccardo gestisce le impostazioni" on public.quote_settings;
create policy "solo Riccardo gestisce le impostazioni" on public.quote_settings
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.quote_settings to authenticated;
