-- Cancellazione automatica delle statistiche delle visite dopo 13 mesi (come scritto nella Privacy).
-- Gli eventi collegati si cancellano da soli (on delete cascade).
create extension if not exists pg_cron;
select cron.unschedule('pulizia-visite') where exists (select 1 from cron.job where jobname = 'pulizia-visite');
select cron.schedule('pulizia-visite', '0 4 * * *', $$delete from public.visits where first_seen < now() - interval '13 months'$$);
select jobname, schedule from cron.job where jobname = 'pulizia-visite';
