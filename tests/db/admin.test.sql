-- Etapa 9 · Panou de administrare: acces doar pentru administrator, separarea contului și statisticile agregate.
-- Rulare: tests/db/run-local.sh (bază temporară proaspătă).
\set ON_ERROR_STOP on
\pset footer off
\o /dev/null
\ir helpers.sql

-- O: Creator · V: Investitor · K: Creator și Investitor · C: Creator (fără proiecte)
-- A: administrator (cont dedicat, creat din Dashboard, fără profil) · X: cont fără profil, nepromovat
\set O 'e1000000-0000-4000-8000-000000000001'
\set V 'e4000000-0000-4000-8000-000000000004'
\set K 'e9000000-0000-4000-8000-000000000009'
\set C 'e3000000-0000-4000-8000-000000000003'
\set A 'eaaaaaaa-0000-4000-8000-00000000000a'
\set X 'eccccccc-0000-4000-8000-00000000000c'
\set P1 'b1000000-0000-4000-8000-000000000001'
\set P2 'b2000000-0000-4000-8000-000000000002'
\set P3 'b3000000-0000-4000-8000-000000000003'
\set P4 'b4000000-0000-4000-8000-000000000004'

\set asO 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}'', false);'
\set asK 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"e9000000-0000-4000-8000-000000000009","role":"authenticated"}'', false);'
\set asA 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"eaaaaaaa-0000-4000-8000-00000000000a","role":"authenticated"}'', false);'
\set asX 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"eccccccc-0000-4000-8000-00000000000c","role":"authenticated"}'', false);'
\set asAnon 'reset role; set role anon; select set_config(''request.jwt.claims'', ''{"role":"anon"}'', false);'
\set asAdmin 'reset role;'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'O', 'o@test.invalid', '{"display_name":"Olga Creator","initial_role":"creator"}'),
  (:'V', 'v@test.invalid', '{"display_name":"Victor Investitor","initial_role":"investor"}'),
  (:'K', 'k@test.invalid', '{"display_name":"Karina Dublă","initial_role":"creator"}'),
  (:'C', 'c@test.invalid', '{"display_name":"Cezar Creator","initial_role":"creator"}'),
  (:'A', 'admin@test.invalid', '{}'),
  (:'X', 'x@test.invalid', '{}');
insert into public.profile_roles (user_id, role) values (:'K', 'investor');

-- ---------------------------------------------------------------------------
-- 1. Structură și acces
-- ---------------------------------------------------------------------------
select t.expect_true('private.admins are RLS activ, fără politici', $$select relrowsecurity and not exists (select 1 from pg_policy where polrelid = c.oid) from pg_class c where oid = 'private.admins'::regclass$$);
select t.expect_true('anon și authenticated nu au niciun drept pe private.admins', $$select bool_and(not has_table_privilege(r, 'private.admins', op)) from unnest(array['anon', 'authenticated']) r, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) op$$);
select t.expect_true('vizitatorii nu pot apela funcțiile de administrare', $$select count(*) = 2 and bool_and(not has_function_privilege('anon', oid, 'execute')) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('am_i_admin', 'admin_platform_stats')$$);
select t.expect_true('funcțiile interne nu pot fi apelate de utilizatori', $$select count(*) = 3 and bool_and(not has_function_privilege('authenticated', oid, 'execute')) from pg_proc where pronamespace = 'private'::regnamespace and proname in ('is_admin', 'admins_require_no_profile', 'profiles_block_admin')$$);
select t.expect_true('funcțiile SECURITY DEFINER au search_path gol', $$select bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc where proname in ('am_i_admin', 'admin_platform_stats', 'is_admin', 'admins_require_no_profile', 'profiles_block_admin')$$);
select t.expect_true('rolul „admin” nu este permis în profile_roles (constrângerea existentă)', $$select pg_get_constraintdef(oid) like '%creator%investor%' and pg_get_constraintdef(oid) not like '%admin%' from pg_constraint where conname = 'profile_roles_allowed'$$);
select t.expect_true('contul creat fără date de profil nu primește profil automat', $$select not exists (select 1 from public.profiles where id in ('eaaaaaaa-0000-4000-8000-00000000000a', 'eccccccc-0000-4000-8000-00000000000c'))$$);

-- ---------------------------------------------------------------------------
-- 2. Acordarea dreptului (doar din SQL Editor) și separarea contului
-- ---------------------------------------------------------------------------
select t.expect_error('un cont cu profil de utilizator nu poate deveni administrator (PT409)', $$insert into private.admins (user_id) values ('e1000000-0000-4000-8000-000000000001')$$, array['PT409']);
select t.expect_affected('contul dedicat devine administrator (comanda din ghid, după email)', $$insert into private.admins (user_id) select id from auth.users where email = 'admin@test.invalid'$$, 1);
select t.expect_affected('a doua acordare nu creează dubluri', $$insert into private.admins (user_id) select id from auth.users where email = 'admin@test.invalid' on conflict (user_id) do nothing$$, 0);

:asO
select t.expect_error('O: nu poate citi lista administratorilor', $$select * from private.admins$$, array['42501']);
select t.expect_error('O: nu se poate face singur administrator', $$insert into private.admins (user_id) values ('e1000000-0000-4000-8000-000000000001')$$, array['42501']);
select t.expect_error('O: nu își poate activa rolul „admin” din profil', $$insert into public.profile_roles (user_id, role) values ('e1000000-0000-4000-8000-000000000001', 'admin')$$, array['23514', '42501']);
select t.expect_error('O: nu poate apela funcția internă is_admin', $$select private.is_admin('eaaaaaaa-0000-4000-8000-00000000000a')$$, array['42501']);
select t.expect_true('O: am_i_admin = false', $$select not public.am_i_admin()$$);
select t.expect_error('O: statisticile sunt refuzate (42501)', $$select * from public.admin_platform_stats()$$, array['42501']);
select t.expect_error('O: funcția veche platform_stats nu există', $$select * from public.platform_stats()$$, array['42883']);
:asK
select t.expect_error('K (ambele roluri): statisticile sunt refuzate (42501)', $$select * from public.admin_platform_stats()$$, array['42501']);
:asX
select t.expect_true('X (fără profil, nepromovat): am_i_admin = false', $$select not public.am_i_admin()$$);
select t.expect_error('X: statisticile sunt refuzate (42501)', $$select * from public.admin_platform_stats()$$, array['42501']);
:asAnon
select t.expect_error('vizitator: am_i_admin refuzat', $$select public.am_i_admin()$$, array['42501']);
select t.expect_error('vizitator: statisticile refuzate', $$select * from public.admin_platform_stats()$$, array['42501']);
:asA
select t.expect_true('A: am_i_admin = true', $$select public.am_i_admin()$$);
select t.expect_error('A: nu poate citi direct lista administratorilor', $$select * from private.admins$$, array['42501']);
:asAdmin
select t.expect_error('administratorul nu primește profil nici prin create_profile (ex. trigger la înregistrare)', $$select private.create_profile('eaaaaaaa-0000-4000-8000-00000000000a', 'Admin', 'creator')$$, array['42501']);
select t.expect_error('nici completarea profilului din aplicație nu creează profil administratorului', $$insert into public.profiles (id, display_name) values ('eaaaaaaa-0000-4000-8000-00000000000a', 'Admin')$$, array['42501']);
select t.expect_true('administratorul a rămas fără profil', $$select not exists (select 1 from public.profiles where id = 'eaaaaaaa-0000-4000-8000-00000000000a')$$);

-- ---------------------------------------------------------------------------
-- 3. Statistici: valori, fără dubluri, istoric inclus, administratorul exclus
-- ---------------------------------------------------------------------------
insert into public.projects (id, owner_id, status, title, summary, industry, stage, is_remote, looking_for) values
  (:'P1', :'O', 'published', 'Colegi', 'Caută colegi.', 'IT & Tech', 'idee', true, array['colegi']),
  (:'P2', :'K', 'published', 'Investiție', 'Caută investiție.', 'Agricultură', 'idee', true, array['investitie']),
  (:'P3', :'O', 'draft', 'Ciornă O', '', '', '', false, array[]::text[]),
  (:'P4', :'K', 'draft', 'Ciornă K', '', '', '', false, array[]::text[]);
insert into public.collab_matches (project_id, project_title, owner_id, member_id, via) values
  (:'P1', 'Colegi', :'O', :'C', 'acceptare'),
  (:'P1', 'Colegi', :'O', :'K', 'reciproc');
update public.collab_matches set ended_at = now(), ended_by = :'O' where member_id = :'C';
insert into public.invest_matches (project_id, project_title, owner_id, investor_id, via) values
  (:'P2', 'Investiție', :'K', :'V', 'acceptare');
-- Reactivarea folosește același rând (fără dublură): încheiat, apoi activ din nou.
update public.invest_matches set ended_at = now(), ended_by = :'V' where investor_id = :'V';
update public.invest_matches set ended_at = null, ended_by = null, matched_at = now() where investor_id = :'V';

:asA
select t.expect_true('statistici: un singur rând', $$select count(*) = 1 from public.admin_platform_stats()$$);
select t.expect_true('utilizatori: 4 (O, V, K, C), fiecare o singură dată; administratorul și X exclus', $$select users_total = 4 from public.admin_platform_stats()$$);
select t.expect_true('Creatori: 3 (O, K, C; inclusiv cei cu ambele roluri)', $$select users_creators = 3 from public.admin_platform_stats()$$);
select t.expect_true('Investitori: 2 (V, K; inclusiv cei cu ambele roluri)', $$select users_investors = 2 from public.admin_platform_stats()$$);
select t.expect_true('ambele roluri: 1 (K)', $$select users_both = 1 from public.admin_platform_stats()$$);
select t.expect_true('proiecte: 4 = 2 publicate + 2 ciorne', $$select projects_total = 4 and projects_published = 2 and projects_draft = 2 from public.admin_platform_stats()$$);
select t.expect_true('Match-uri între Creatori: 2 = 1 activ + 1 încheiat (istoric inclus)', $$select creator_matches_total = 2 and creator_matches_active = 1 and creator_matches_ended = 1 from public.admin_platform_stats()$$);
select t.expect_true('conexiuni cu Investitori: 1 (reactivarea nu dublează) = 1 activă + 0 încheiate', $$select investor_connections_total = 1 and investor_connections_active = 1 and investor_connections_ended = 0 from public.admin_platform_stats()$$);
select t.expect_true('rezultatul are doar totaluri și data calculului', $$select pg_get_function_result('public.admin_platform_stats()'::regprocedure) = 'TABLE(users_total bigint, users_creators bigint, users_investors bigint, users_both bigint, projects_total bigint, projects_published bigint, projects_draft bigint, creator_matches_total bigint, creator_matches_active bigint, creator_matches_ended bigint, investor_connections_total bigint, investor_connections_active bigint, investor_connections_ended bigint, generated_at timestamp with time zone)'$$);

-- Retragerea dreptului: accesul dispare imediat.
:asAdmin
delete from private.admins where user_id = (select id from auth.users where email = 'admin@test.invalid');
:asA
select t.expect_true('după retragere: am_i_admin = false', $$select not public.am_i_admin()$$);
select t.expect_error('după retragere: statisticile sunt refuzate', $$select * from public.admin_platform_stats()$$, array['42501']);
:asAdmin

select t.expect_true('interogarea de verificare din docs/etapa-9-administrare.md dă 1 | true | 2 | true | 2 | 0', $$select row(q.*)::text = '(1,t,2,t,2,0)' from (
  select
    (select count(*) from pg_tables where schemaname = 'private' and tablename = 'admins' and rowsecurity) as tabel_admin_rls,
    (select bool_and(not has_table_privilege(r, 'private.admins', op)) from unnest(array['anon', 'authenticated']) r,
      unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) op) as fara_acces_direct,
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('am_i_admin', 'admin_platform_stats')) as functii,
    (select bool_and(not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('am_i_admin', 'admin_platform_stats')) as vizitatori_fara_acces,
    (select count(*) from pg_trigger where tgname in ('admins_require_no_profile', 'profiles_block_admin')) as triggere,
    (select count(*) from private.admins) as administratori
) q$$);

\ir result.sql
