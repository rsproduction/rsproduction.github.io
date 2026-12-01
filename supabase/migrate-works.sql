-- Migrazione dei 25 lavori di data.js nella tabella works (da ora si gestiscono dall'app)
alter table public.works add column if not exists cover text check (cover is null or cover ~* '^https://');
alter table public.works add column if not exists featured boolean not null default false;

insert into public.works (title, artist, role, url, youtube, date, credits, visible, featured)
select v.* from (values
('Yamal', 'Le One', 'Regia', 'https://www.youtube.com/watch?v=EnIyi_trnuc', 'EnIyi_trnuc', '2025-07-15'::date, 'Drone: @ricciardiediting_
Backstage: @elitevison.mp4', true, true),
('Miez a Via', 'Baby Gang feat. Geolier', 'Co-regia', 'https://www.youtube.com/watch?v=sHJ9Ov6MVjQ', 'sHJ9Ov6MVjQ', '2024-04-27'::date, 'Co-regia: Legacy Films', true, true),
('Diego', 'Le One, NiceKidd', 'Regia', 'https://www.youtube.com/watch?v=ia85JHozsP8', 'ia85JHozsP8', '2025-11-14'::date, 'Aiuto regia: @eliasilvestrii
Foto: @elitevison.mp4 · @alcaro_matteo', true, true),
('Napoletano RMX', 'Baby Gang feat. SLF', 'Regia', 'https://www.youtube.com/watch?v=Ui6Fvzbjbek', 'Ui6Fvzbjbek', '2023-08-04'::date, '', true, true),
('Raffaella Fico', 'Le One, Higashi', 'Regia', 'https://www.youtube.com/watch?v=ejGwacs9oRE', 'ejGwacs9oRE', '2026-07-07'::date, 'Produzione: RSPRODUCTION
Operatore di ripresa: @narcisio___
Foto: @im_rawetry_', true, true),
('Berlusconi', 'Le One, NiceKidd', 'Regia', 'https://www.youtube.com/watch?v=KKJ6U8KR_LU', 'KKJ6U8KR_LU', '2026-03-27'::date, 'Color grading: @narcisio___
Drone: @ricciardiediting_
Etichetta: Sony Music Italy / Epic', true, true),
('Agosto', 'Ntò feat. Guè', 'Regia', 'https://www.youtube.com/watch?v=cN3vDfgFXzY', 'cN3vDfgFXzY', '2026-08-05'::date, 'Produzione: RSPRODUCTION
Direttore della fotografia: @vittorio_cicciarello
Montaggio: @riky.b_333
VFX: @riky.b_333', true, false),
('Torre Eiffel', 'Malsho', 'Regia', 'https://www.youtube.com/watch?v=FLRKbkcqgAQ', 'FLRKbkcqgAQ', '2026-10-23'::date, 'Produzione: RSPRODUCTION
Direzione artistica: @la_dcoupe
Casting: @klnationgroup
Styling: @evolution_pvris', true, false),
('Silvio', 'Kiane', 'Regia', 'https://www.youtube.com/watch?v=QTJHE4pM_YI', 'QTJHE4pM_YI', '2026-11-27'::date, 'Produzione: RSPRODUCTION
VFX: @riky.b_333
Styling: @paolopicardi_ · @80022lab', true, false),
('Costiera Amalfitana', 'Philip', 'Regia', 'https://www.youtube.com/watch?v=MIuidAxjnrI', 'MIuidAxjnrI', '2026-07-27'::date, 'VFX: @defenvm', true, false),
('Descarada', 'Paris Boy & Ntò', 'Regia', 'https://www.youtube.com/watch?v=hUhN_5MyDrE', 'hUhN_5MyDrE', '2026-10-29'::date, 'Direttore della fotografia: @vittorio_cicciarello
Prodotto da: @manut4l · @alexkillermusic', true, false),
('Bari Milano', 'Yng Toto feat. Lil Yamme', 'Regia', 'https://www.youtube.com/watch?v=YoapfJ-IGo0', 'YoapfJ-IGo0', '2026-05-18'::date, '', true, false),
('Estevao', 'Kiane feat. Yung Snapp', 'Regia', 'https://www.youtube.com/watch?v=SQcXBhYtOGc', 'SQcXBhYtOGc', '2026-07-10'::date, '', true, false),
('Apeiron 0.2', 'Benii, NiceKidd, Re4l', 'Regia', 'https://www.youtube.com/watch?v=r-m87uy1LWw', 'r-m87uy1LWw', '2026-05-15'::date, '', true, false),
('Makai', 'MV Killa', 'Regia', 'https://www.youtube.com/watch?v=Hyum5PzXOtc', 'Hyum5PzXOtc', '2023-07-21'::date, '', true, false),
('L''Ultima Notte', 'Gelo', 'Regia', 'https://www.youtube.com/watch?v=i0zQSFwy7Rc', 'i0zQSFwy7Rc', '2022-12-15'::date, '', true, false),
('Ieri, Oggi e Domani', 'Neves17', 'Regia', 'https://www.youtube.com/watch?v=6Lf0nrUj_VE', '6Lf0nrUj_VE', '2023-11-10'::date, '', true, false),
('Cocaina', 'A-Nissa & Kilimoney', 'Regia', 'https://www.youtube.com/watch?v=6QouqvSUd9M', '6QouqvSUd9M', '2024-06-07'::date, '', true, false),
('BBA', 'Fishball, Armando Castillo, Exynos', 'Regia', 'https://www.youtube.com/watch?v=qQdqgv0TEc0', 'qQdqgv0TEc0', '2026-02-23'::date, '', true, false),
('Cugnom Psant', 'Rue Diego', 'Regia', 'https://www.youtube.com/watch?v=sxnnwNKpsL8', 'sxnnwNKpsL8', '2025-09-05'::date, '', true, false),
('Shooter', 'Badman', 'Regia', 'https://www.youtube.com/watch?v=uL6YEj8RL2g', 'uL6YEj8RL2g', '2023-12-08'::date, '', true, false),
('Giuro a me stesso', 'DDM', 'Regia', 'https://www.youtube.com/watch?v=8uM5JYsVvHg', '8uM5JYsVvHg', '2025-04-01'::date, '', true, false),
('Misère', 'Baby Gang', '2° assistente camera', 'https://www.youtube.com/watch?v=ozNResFeyvQ', 'ozNResFeyvQ', '2025-01-10'::date, 'Videoclip: Legacy Films', true, false),
('Indelebile', 'Gelo', 'Riprese', 'https://www.youtube.com/watch?v=p0yBMgehkUk', 'p0yBMgehkUk', '2023-09-08'::date, '', true, false),
('Mamma Mia Remix', 'Francesco Da Vinci', 'Riprese', 'https://www.youtube.com/watch?v=mNsV4RZtUvw', 'mNsV4RZtUvw', '2024-04-02'::date, '', true, false)
) as v(title, artist, role, url, youtube, date, credits, visible, featured)
where not exists (select 1 from public.works w where w.youtube = v.youtube);

select count(*) as lavori_totali from public.works;
