-- Etapa 9.1-A · Date existente ÎNAINTE de migrarea 20261231000000_admin_dashboard.sql (verifică completarea inițială).
-- Rulare: tests/db/run-local.sh (bază temporară: migrările anterioare, acest fișier, apoi migrarea nouă).
\set ON_ERROR_STOP on
\o /dev/null

-- Zilele sunt relative la „azi” (ora României), la prânz, ca testele să nu depindă de data rulării.
create schema fx;
create function fx.day(k int) returns timestamptz language sql stable as $$
  select (((now() at time zone 'Europe/Bucharest')::date - k) + time '12:00') at time zone 'Europe/Bucharest'
$$;
grant usage on schema fx to anon, authenticated;
grant execute on function fx.day(int) to anon, authenticated;

-- O: Creator (dezvoltă proiecte) · M: Creator (vrea să se alăture; bifează și „dezvolt” mai jos) · V: Investitor
-- W: Investitor · K: Creator și Investitor · T: cont de test automat (va fi exclus) · U: email neconfirmat
-- A: administrator (cont dedicat, fără profil)
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('f1000000-0000-4000-8000-000000000001', 'o@test.invalid', '{"display_name":"Olga Creator","initial_role":"creator"}', now()),
  ('f2000000-0000-4000-8000-000000000002', 'm@test.invalid', '{"display_name":"Mara Membru","initial_role":"creator"}', now()),
  ('f3000000-0000-4000-8000-000000000003', 'v@test.invalid', '{"display_name":"Victor Investitor","initial_role":"investor"}', now()),
  ('f4000000-0000-4000-8000-000000000004', 'w@test.invalid', '{"display_name":"Wanda Investitor","initial_role":"investor"}', now()),
  ('f5000000-0000-4000-8000-000000000005', 'k@test.invalid', '{"display_name":"Karina Dublă","initial_role":"creator"}', now()),
  ('f6000000-0000-4000-8000-000000000006', 't@test.invalid', '{"display_name":"Test Automat","initial_role":"creator"}', now()),
  ('f7000000-0000-4000-8000-000000000007', 'u@test.invalid', '{"display_name":"Ursu Neconfirmat","initial_role":"creator"}', null),
  ('faaaaaaa-0000-4000-8000-00000000000a', 'admin@test.invalid', '{}', now());
insert into public.profile_roles (user_id, role) values ('f5000000-0000-4000-8000-000000000005', 'investor');
insert into private.admins (user_id) values ('faaaaaaa-0000-4000-8000-00000000000a');

-- Data înregistrării (zile în urmă): O 100, M 60, V 50, W 20, K 3, T 2, U 1.
update public.profiles p set created_at = fx.day(x.k) from (values
  ('f1000000-0000-4000-8000-000000000001'::uuid, 100), ('f2000000-0000-4000-8000-000000000002'::uuid, 60),
  ('f3000000-0000-4000-8000-000000000003'::uuid, 50), ('f4000000-0000-4000-8000-000000000004'::uuid, 20),
  ('f5000000-0000-4000-8000-000000000005'::uuid, 3), ('f6000000-0000-4000-8000-000000000006'::uuid, 2),
  ('f7000000-0000-4000-8000-000000000007'::uuid, 1)) as x(id, k) where p.id = x.id;
update public.profiles set wants_to_develop = true where id in ('f1000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000005');
update public.profiles set wants_to_join = true where id in ('f2000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000006');
update public.profiles set open_to_proposals = true where id = 'f3000000-0000-4000-8000-000000000003';

-- Proiecte: P1 (O, publicat, colegi), P5 (O, publicat, parteneri), P2 (O, ciornă, creată acum 5 zile),
-- P3 (K, publicat, investiție, ofertă completă), P4 (T, publicat: contul de test)
-- Triggerul proiectelor impune created_at = now(); pentru date din trecut îl oprim doar aici (bază temporară).
set session_replication_role = replica;
insert into public.projects (id, owner_id, status, title, summary, industry, stage, is_remote, looking_for, created_at) values
  ('a1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'published', 'Studio', 'Aplicație de studiu.', 'IT & Tech', 'idee', true, array['colegi'], fx.day(90)),
  ('a5000000-0000-4000-8000-000000000005', 'f1000000-0000-4000-8000-000000000001', 'published', 'Servicii verzi', 'Caută parteneri.', 'Servicii', 'in_dezvoltare', true, array['parteneri'], fx.day(80)),
  ('a2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001', 'draft', 'Ciornă O', '', '', '', false, array[]::text[], fx.day(5)),
  ('a3000000-0000-4000-8000-000000000003', 'f5000000-0000-4000-8000-000000000005', 'published', 'Livada', 'Caută investiție.', 'Agricultură', 'lansat', true, array['investitie'], fx.day(3)),
  ('a4000000-0000-4000-8000-000000000004', 'f6000000-0000-4000-8000-000000000006', 'published', 'Test automat', 'Se șterge.', 'HoReCa', 'idee', true, array['colegi', 'parteneri'], fx.day(2));
insert into public.project_offers (project_id, types, equity_pct, purpose) values
  ('a3000000-0000-4000-8000-000000000003', array['participatie'], 10, 'Utilaje.');
update public.projects set published_at = created_at where status = 'published';
set session_replication_role = origin;

-- Cereri existente:
--   M → P1 (solicitare) acum 40 de zile, acceptată acum 39 → Match; încheiat acum 30 de zile.
--   O → M pentru P5 (invitație) acum 20 de zile, în așteptare (peste 14 zile).
--   V → P3 (interes) acum 2 zile, refuzat acum o zi.
--   T → P1 (solicitare) acum 2 zile, în așteptare (contul de test).
insert into public.collab_requests (id, project_id, kind, owner_id, member_id, status, created_at, responded_at) values
  ('c1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'solicitare', 'f1000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000002', 'acceptata', fx.day(40), fx.day(39)),
  ('c2000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000005', 'invitatie', 'f1000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000002', 'in_asteptare', fx.day(20), null),
  ('c3000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000001', 'solicitare', 'f1000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000006', 'in_asteptare', fx.day(2), null);
insert into public.collab_matches (id, project_id, project_title, owner_id, member_id, via, request_id, first_matched_at, matched_at, ended_at, ended_by) values
  ('d1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'Studio', 'f1000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000002',
   'acceptare', 'c1000000-0000-4000-8000-000000000001', fx.day(39), fx.day(39), fx.day(30), 'f1000000-0000-4000-8000-000000000001');
insert into public.invest_requests (id, project_id, kind, owner_id, investor_id, status, created_at, responded_at) values
  ('e1000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000003', 'interes', 'f5000000-0000-4000-8000-000000000005', 'f3000000-0000-4000-8000-000000000003', 'refuzata', fx.day(2), fx.day(1));
