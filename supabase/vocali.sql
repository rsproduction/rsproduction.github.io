-- ─────────────────────────────────────────────────────────────
--  Vocali della chat del sito (Supabase → SQL Editor → incolla tutto → Run)
--  Bucket pubblico "vocali": ogni file si ascolta solo con il suo link
--  (nome casuale, non indovinabile). Nessuna policy di lettura su
--  storage.objects = nessuno può elencare i file.
-- ─────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vocali', 'vocali', true, 15728640,
        array['audio/mp4', 'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- il sito può solo caricare nuovi vocali (nome = uuid + estensione audio)
drop policy if exists "il sito carica vocali" on storage.objects;
create policy "il sito carica vocali" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'vocali' and name ~ '^[0-9a-f-]{36}\.(m4a|webm|ogg)$');

-- solo Riccardo può cancellarli
drop policy if exists "solo Riccardo cancella vocali" on storage.objects;
create policy "solo Riccardo cancella vocali" on storage.objects
  for delete to authenticated
  using (bucket_id = 'vocali' and public.is_owner());
