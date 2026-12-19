-- Etapa 7 · Cereri de colaborare și Match reciproc: tranziții, permisiuni, limite, închideri automate,
-- confidențialitate și statistici. Rulare: tests/db/run-local.sh (bază temporară, separată de rls.test.sql).
-- Concurența (două sesiuni în paralel) este verificată separat, în tests/db/concurrency.sh.
\set ON_ERROR_STOP on
\pset footer off
\o /dev/null
\ir helpers.sql

-- Persoane
-- O, Q: proprietari de proiecte · M, X, Y: Creatori care vor să se alăture · N: Creator care NU vrea
-- V: doar Investitor (cu „vreau să mă alătur” bifat, dar fără rolul Creator)
\set O 'c1000000-0000-4000-8000-000000000001'
\set M 'c2000000-0000-4000-8000-000000000002'
\set N 'c3000000-0000-4000-8000-000000000003'
\set V 'c4000000-0000-4000-8000-000000000004'
\set X 'c5000000-0000-4000-8000-000000000005'
\set Q 'c6000000-0000-4000-8000-000000000006'
\set Y 'c7000000-0000-4000-8000-000000000007'
\set P1 'd1000000-0000-4000-8000-000000000001'
\set P2 'd2000000-0000-4000-8000-000000000002'
\set P3 'd3000000-0000-4000-8000-000000000003'
\set P4 'd4000000-0000-4000-8000-000000000004'
\set P5 'd5000000-0000-4000-8000-000000000005'

\set asO 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}'', false);'
\set asM 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated"}'', false);'
\set asN 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}'', false);'
\set asV 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"c4000000-0000-4000-8000-000000000004","role":"authenticated"}'', false);'
\set asX 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"c5000000-0000-4000-8000-000000000005","role":"authenticated"}'', false);'
\set asQ 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"c6000000-0000-4000-8000-000000000006","role":"authenticated"}'', false);'
\set asY 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"c7000000-0000-4000-8000-000000000007","role":"authenticated"}'', false);'
\set asAnon 'reset role; set role anon; select set_config(''request.jwt.claims'', ''{"role":"anon"}'', false);'
\set asAdmin 'reset role;'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'O', 'o@test.invalid', '{"display_name":"Olga Proprietar","initial_role":"creator"}'),
  (:'M', 'm@test.invalid', '{"display_name":"Mara Membru","initial_role":"creator"}'),
  (:'N', 'n@test.invalid', '{"display_name":"Nae Solo","initial_role":"creator"}'),
  (:'V', 'v@test.invalid', '{"display_name":"Victor Investitor","initial_role":"investor"}'),
  (:'X', 'x@test.invalid', '{"display_name":"Xenia Terț","initial_role":"creator"}'),
  (:'Q', 'q@test.invalid', '{"display_name":"Quentin Proprietar","initial_role":"creator"}'),
  (:'Y', 'y@test.invalid', '{"display_name":"Yasmin Nouă","initial_role":"creator"}');
update public.profiles set wants_to_join = true where id in (:'M', :'X', :'V', :'Y');
update public.profiles set wants_to_join = false where id in (:'O', :'N', :'Q');

insert into public.projects (id, owner_id, status, title, summary, industry, stage, is_remote, looking_for) values
  (:'P1', :'O', 'published', 'Studio', 'Aplicație de studiu.', 'IT & Tech', 'idee', true, array['colegi']),
  (:'P2', :'O', 'draft', 'Ciornă', '', 'IT & Tech', 'idee', true, array['colegi']),
  (:'P3', :'O', 'published', 'Doar fonduri', 'Caută investiție.', 'IT & Tech', 'idee', true, array['investitie']),
  (:'P4', :'O', 'published', 'Al doilea', 'Caută parteneri.', 'IT & Tech', 'idee', true, array['parteneri']),
  (:'P5', :'Q', 'published', 'Proiectul lui Q', 'Caută colegi.', 'IT & Tech', 'idee', true, array['colegi']);
insert into public.project_private (project_id, plan_links) values (:'P1', array['https://plan.example/secret']);
-- Etapa 8: oferta pentru investitori (necesară când un proiect publicat ajunge să caute investiție).
insert into public.project_offers (project_id, types, purpose) values (:'P3', array['negociabil'], 'Test.'), (:'P4', array['negociabil'], 'Test.');

-- ---------------------------------------------------------------------------
-- 1. Structură și acces
-- ---------------------------------------------------------------------------
select t.expect_true('tabelele au RLS activ', $$select bool_and(relrowsecurity) from pg_class where relname in ('collab_requests', 'collab_matches')$$);
select t.expect_true('utilizatorii NU pot scrie direct în tabele (fără INSERT/UPDATE/DELETE)', $$select bool_and(not has_table_privilege('authenticated', c, p) and not has_table_privilege('anon', c, p)) from unnest(array['public.collab_requests', 'public.collab_matches']) c, unnest(array['INSERT', 'UPDATE', 'DELETE']) p$$);
select t.expect_true('vizitatorii NU pot citi tabelele', $$select not has_table_privilege('anon', 'public.collab_requests', 'SELECT') and not has_table_privilege('anon', 'public.collab_matches', 'SELECT')$$);
select t.expect_true('vizitatorii NU pot apela funcțiile', $$select count(*) = 6 and bool_and(not has_function_privilege('anon', oid, 'execute')) from pg_proc where proname in ('send_collab_request', 'respond_collab_request', 'withdraw_collab_request', 'end_collab_match', 'my_collab_requests', 'my_collab_matches')$$);
select t.expect_true('funcțiile au search_path gol', $$select bool_and(proconfig @> array['search_path=""']) from pg_proc where proname in ('send_collab_request', 'respond_collab_request', 'withdraw_collab_request', 'end_collab_match', 'my_collab_requests', 'my_collab_matches', 'collab_upsert_match', 'collab_can_join')$$);
select t.expect_true('funcțiile interne nu pot fi apelate de utilizatori', $$select bool_and(not has_function_privilege('authenticated', oid, 'execute')) from pg_proc where proname in ('collab_upsert_match', 'collab_can_join', 'collab_lock_pair', 'collab_project_changed', 'collab_profile_changed')$$);
select t.expect_true('o singură cerere în așteptare per (proiect, persoană): index unic parțial', $$select indisunique and pg_get_expr(indpred, indrelid) like '%in_asteptare%' from pg_index where indexrelid = 'public.collab_requests_one_pending'::regclass$$);

select t.expect_true('verificarea ajustării (cereri retrase doar pentru expeditor) dă 1 | true', $$select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'collab_requests' and policyname = 'collab_requests_select_participant' and qual like '%retrasa%') = 1 and (select pg_get_functiondef('public.my_collab_requests()'::regprocedure) like '%<> ''retrasa''%')$$);
select t.expect_true('interogarea de verificare din docs/etapa-7-cereri-colaborare.md dă 2 | 6 | true | true | 2 | 0', $$select row(q.*)::text = '(2,6,t,t,2,0)' from (select   (select count(*) from pg_tables where schemaname = 'public' and tablename in ('collab_requests', 'collab_matches') and rowsecurity) as tabele_cu_rls,   (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace     where n.nspname = 'public' and p.proname in ('send_collab_request', 'respond_collab_request', 'withdraw_collab_request', 'end_collab_match', 'my_collab_requests', 'my_collab_matches')) as functii,   (select bool_and(not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace     where n.nspname = 'public' and p.proname like '%collab%') as vizitatori_fara_acces,   (select bool_and(not has_table_privilege('authenticated', t, op)) from unnest(array['public.collab_requests', 'public.collab_matches']) t,     unnest(array['INSERT', 'UPDATE', 'DELETE']) op) as fara_scrieri_directe,   (select count(*) from pg_trigger where tgname in ('projects_collab_after_update', 'profiles_collab_after_update')) as triggere,   (select count(*) from public.collab_requests) + (select count(*) from public.collab_matches) as randuri) q$$);
:asAnon
select t.expect_error('vizitator: nu poate trimite cereri', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$, array['42501']);
select t.expect_error('vizitator: nu poate citi lista', $$select * from public.my_collab_requests()$$, array['42501']);
:asAdmin

-- ---------------------------------------------------------------------------
-- 2. Cine poate trimite
-- ---------------------------------------------------------------------------
:asV
select t.expect_error('Investitor (fără rol Creator): nu poate cere să se alăture', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$, array['42501']);
:asN
select t.expect_error('Creator fără „Vreau să mă alătur”: cerere refuzată cu PT412 (aplicația oferă activarea)', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$, array['PT412']);
:asO
select t.expect_error('O: nu poate invita un Creator care nu vrea să se alăture', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000003')$$, array['PT404']);
select t.expect_error('O: nu poate invita un Investitor', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c4000000-0000-4000-8000-000000000004')$$, array['PT404']);
select t.expect_error('O: nu se poate invita pe sine', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001')$$, array['22023']);
select t.expect_error('O: invitația cere o persoană', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$, array['22023']);
select t.expect_error('O: nu poate invita într-o ciornă', $$select * from public.send_collab_request('d2000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000002')$$, array['PT404']);
select t.expect_error('O: nu poate invita într-un proiect care caută doar investiție', $$select * from public.send_collab_request('d3000000-0000-4000-8000-000000000003', 'c2000000-0000-4000-8000-000000000002')$$, array['PT404']);
:asQ
select t.expect_error('Q: nu poate invita în proiectul lui O (ar fi o solicitare, iar Q nu vrea să se alăture)', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002')$$, array['PT412', '22023']);
:asM
select t.expect_error('M: ciorna altcuiva → PT404 (nu dezvăluie existența)', $$select * from public.send_collab_request('d2000000-0000-4000-8000-000000000002')$$, array['PT404']);
select t.expect_error('M: proiect doar cu investiție → PT404', $$select * from public.send_collab_request('d3000000-0000-4000-8000-000000000003')$$, array['PT404']);
select t.expect_error('M: proiect inexistent → PT404', $$select * from public.send_collab_request('d9000000-0000-4000-8000-000000000009')$$, array['PT404']);
select t.expect_error('M: solicitarea nu poate fi adresată altcuiva decât proprietarului', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000005')$$, array['22023']);
select t.expect_error('M: mesaj peste 500 de caractere → respins', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', null, repeat('a', 501))$$, array['22001']);
select t.expect_rows('M: nicio cerere creată de încercările respinse', 'select 1 from public.collab_requests', 0);

-- ---------------------------------------------------------------------------
-- 3. Solicitare, dublură, interes reciproc → Match
-- ---------------------------------------------------------------------------
select t.expect_true('M → P1: solicitare în așteptare (mesaj de 500 de caractere permis)', $$select request_status = 'in_asteptare' and request_id is not null from public.send_collab_request('d1000000-0000-4000-8000-000000000001', null, '  Salut, aș vrea să ajut.  ')$$);
select t.expect_rows('M: mesajul este salvat fără spațiile de la capete; expeditor M, destinatar O', $$select 1 from public.collab_requests where message = 'Salut, aș vrea să ajut.' and kind = 'solicitare' and sender_id = 'c2000000-0000-4000-8000-000000000002' and recipient_id = 'c1000000-0000-4000-8000-000000000001'$$, 1);
select t.expect_true('M → P1 din nou: aceeași cerere (fără dublură)', $$select request_status = 'in_asteptare' and request_id = (select id from public.collab_requests) from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$);
select t.expect_rows('M: o singură cerere', 'select 1 from public.collab_requests', 1);
select t.expect_rows('M: lista proprie conține cererea, ca trimisă', $$select 1 from public.my_collab_requests() where not incoming and status = 'in_asteptare' and other_name = 'Olga Proprietar' and project_title = 'Studio' and project_available$$, 1);
:asO
select t.expect_rows('O: vede cererea primită, cu mesajul', $$select 1 from public.my_collab_requests() where incoming and kind = 'solicitare' and other_name = 'Mara Membru' and message = 'Salut, aș vrea să ajut.'$$, 1);
select t.expect_true('O invită M la P1 → interes reciproc: Match imediat, fără confirmare', $$select request_status = 'acceptata' and match_id is not null from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002')$$);
select t.expect_rows('Match reciproc: un rând, activ, via „reciproc”', $$select 1 from public.collab_matches where project_id = 'd1000000-0000-4000-8000-000000000001' and member_id = 'c2000000-0000-4000-8000-000000000002' and owner_id = 'c1000000-0000-4000-8000-000000000001' and via = 'reciproc' and ended_at is null$$, 1);
select t.expect_rows('cererea inițială este acceptată; nicio cerere nouă', $$select 1 from public.collab_requests where status = 'acceptata'$$, 1);
select t.expect_true('O invită din nou M → „match” (fără dublură)', $$select request_status = 'match' from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002')$$);
:asM
select t.expect_true('M cere din nou P1 → „match” (fără dublură)', $$select request_status = 'match' from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$);
select t.expect_rows('tot o cerere și un Match', 'select 1 from public.collab_requests union all select 1 from public.collab_matches', 2);
select id as m1 from public.collab_matches where project_id = :'P1' \gset

-- ---------------------------------------------------------------------------
-- 4. Confidențialitate
-- ---------------------------------------------------------------------------
:asX
select t.expect_rows('X (terț): nu vede cererile altora', 'select 1 from public.collab_requests', 0);
select t.expect_rows('X (terț): nu vede Match-urile altora', 'select 1 from public.collab_matches', 0);
select t.expect_rows('X: listele proprii sunt goale', 'select 1 from public.my_collab_requests() union all select 1 from public.my_collab_matches()', 0);
select t.expect_error('X: nu poate încheia Match-ul altora', $$select public.end_collab_match('$$ || :'m1' || $$')$$, array['PT404']);
:asM
select t.expect_error('M: NU poate insera direct o cerere', $$insert into public.collab_requests (project_id, kind, owner_id, member_id) values ('d1000000-0000-4000-8000-000000000001', 'solicitare', 'c1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002')$$, array['42501']);
select t.expect_error('M: NU poate modifica direct un Match', $$update public.collab_matches set ended_at = now()$$, array['42501']);
select t.expect_error('M: NU poate șterge direct cereri', $$delete from public.collab_requests$$, array['42501']);
select t.expect_rows('M (cu Match): NU vede datele private ale proiectului (finanțe, linkuri spre plan)', $$select 1 from public.project_private where project_id = 'd1000000-0000-4000-8000-000000000001'$$, 0);
select t.expect_rows('M (cu Match): NU vede datele private ale profilului lui O', $$select 1 from public.profiles_private where id = 'c1000000-0000-4000-8000-000000000001'$$, 0);
select t.expect_rows('M: contactul lui O este ascuns implicit', $$select 1 from public.my_collab_matches() where other_email is null and other_link is null and other_name = 'Olga Proprietar' and not is_owner$$, 1);
:asAdmin
update public.profiles_private set show_email_after_match = true, show_link_after_match = true, link = 'https://olga.example' where id = :'O';
:asM
select t.expect_rows('M: după acordul lui O, vede emailul și linkul lui O', $$select 1 from public.my_collab_matches() where other_email = 'o@test.invalid' and other_link = 'https://olga.example'$$, 1);
:asO
select t.expect_rows('O: contactul lui M rămâne ascuns (M nu și-a dat acordul)', $$select 1 from public.my_collab_matches() where other_email is null and other_link is null and is_owner$$, 1);
:asAdmin
update public.profiles_private set show_email_after_match = false where id = :'O';
:asM
select t.expect_rows('M: O își retrage acordul pentru email → ascuns imediat; linkul rămâne', $$select 1 from public.my_collab_matches() where other_email is null and other_link = 'https://olga.example'$$, 1);

-- ---------------------------------------------------------------------------
-- 5. Încheierea conexiunii și reactivarea (o singură conexiune în statistici)
-- ---------------------------------------------------------------------------
select first_matched_at as m1_first from public.collab_matches where id = :'m1' \gset
select t.expect_true('M încheie conexiunea', $$select true from public.end_collab_match('$$ || :'m1' || $$')$$);
select t.expect_error('a doua încheiere → PT409', $$select public.end_collab_match('$$ || :'m1' || $$')$$, array['PT409']);
select t.expect_rows('după încheiere: rândul rămâne (istoric), contactul nu mai este afișat', $$select 1 from public.my_collab_matches() where ended_at is not null and ended_by_me and other_email is null and other_link is null and retry_after is null$$, 1);
:asO
select t.expect_rows('O: vede conexiunea încheiată de celălalt și data de la care poate trimite din nou', $$select 1 from public.my_collab_matches() where ended_at is not null and not ended_by_me and retry_after > now() + interval '29 days'$$, 1);
select t.expect_error('O (celălalt participant): nu poate invita din nou timp de 30 de zile', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002')$$, array['PT423']);
:asM
select t.expect_true('M (care a încheiat): poate cere din nou oricând', $$select request_status = 'in_asteptare' from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$);
select id as r2 from public.collab_requests where status = 'in_asteptare' \gset
select t.expect_error('M (expeditor): nu poate accepta propria cerere', $$select * from public.respond_collab_request('$$ || :'r2' || $$', true)$$, array['42501']);
:asO
select t.expect_error('O (destinatar): nu poate retrage cererea lui M', $$select public.withdraw_collab_request('$$ || :'r2' || $$')$$, array['42501']);
select t.expect_true('O acceptă → Match reactivat', $$select request_status = 'acceptata' and match_id = '$$ || :'m1' || $$' from public.respond_collab_request('$$ || :'r2' || $$', true)$$);
select t.expect_error('răspuns la o cerere care nu mai este în așteptare → PT409', $$select * from public.respond_collab_request('$$ || :'r2' || $$', false)$$, array['PT409']);
:asAdmin
select t.expect_rows('reactivare: același rând, activ, via „acceptare”, prima dată păstrată', $$select 1 from public.collab_matches where id = '$$ || :'m1' || $$' and ended_at is null and ended_by is null and via = 'acceptare' and first_matched_at = '$$ || :'m1_first' || $$' and matched_at > first_matched_at$$, 1);
select t.expect_rows('statistici: perechea (P1, M) este numărată o singură dată', $$select 1 from public.collab_matches where project_id = 'd1000000-0000-4000-8000-000000000001'$$, 1);

-- ---------------------------------------------------------------------------
-- 6. Refuz, 30 de zile, retragere
-- ---------------------------------------------------------------------------
:asX
select t.expect_true('X → P1: solicitare', $$select request_status = 'in_asteptare' from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$);
select id as rx from public.collab_requests where member_id = :'X' and status = 'in_asteptare' \gset
:asO
select t.expect_true('O refuză solicitarea lui X', $$select request_status = 'refuzata' from public.respond_collab_request('$$ || :'rx' || $$', false)$$);
:asX
select t.expect_error('X: aceeași solicitare în 30 de zile → PT423', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$, array['PT423']);
select t.expect_rows('X: lista arată refuzul și data de la care poate retrimite', $$select 1 from public.my_collab_requests() where status = 'refuzata' and not incoming and retry_after::date = (now() + interval '30 days')::date$$, 1);
:asO
select t.expect_rows('O: nu vede o dată de blocare pentru cererea refuzată de el', $$select 1 from public.my_collab_requests() where status = 'refuzata' and retry_after is null$$, 1);
select t.expect_true('O poate totuși invita X (alt sens, nu este aceeași cerere)', $$select request_status = 'in_asteptare' from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000005')$$);
select id as ri from public.collab_requests where member_id = :'X' and status = 'in_asteptare' \gset
:asX
select t.expect_true('X refuză invitația', $$select request_status = 'refuzata' from public.respond_collab_request('$$ || :'ri' || $$', false)$$);
:asO
select t.expect_error('O: aceeași invitație în 30 de zile → PT423', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000005')$$, array['PT423']);
:asAdmin
update public.collab_requests set responded_at = now() - interval '31 days' where id = :'rx';
:asX
select t.expect_true('X: după 30 de zile, solicitarea poate fi trimisă din nou', $$select request_status = 'in_asteptare' from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$);
select id as rx2 from public.collab_requests where member_id = :'X' and status = 'in_asteptare' \gset
select t.expect_true('X retrage solicitarea', $$select true from public.withdraw_collab_request('$$ || :'rx2' || $$')$$);
select t.expect_error('a doua retragere → PT409', $$select public.withdraw_collab_request('$$ || :'rx2' || $$')$$, array['PT409']);
:asO
select t.expect_error('O: nu poate accepta o cerere retrasă → PT409', $$select * from public.respond_collab_request('$$ || :'rx2' || $$', true)$$, array['PT409']);
select t.expect_rows('O (destinatar): cererea retrasă NU apare în lista lui (nici mesajul, nici istoricul)', $$select 1 from public.my_collab_requests() where id = '$$ || :'rx2' || $$'$$, 0);
select t.expect_rows('O (destinatar): cererea retrasă NU este vizibilă nici prin citire directă (RLS)', $$select 1 from public.collab_requests where id = '$$ || :'rx2' || $$'$$, 0);
:asX
select t.expect_rows('X (expeditor): vede cererea retrasă, cu mesajul, ca „retrasă”', $$select 1 from public.my_collab_requests() where id = '$$ || :'rx2' || $$' and status = 'retrasa' and not incoming$$, 1);
select t.expect_rows('X (expeditor): o vede și prin citire directă', $$select 1 from public.collab_requests where id = '$$ || :'rx2' || $$'$$, 1);
:asO
:asX
select t.expect_true('X: după retragere poate trimite imediat (retragerea nu este refuz)', $$select request_status = 'in_asteptare' from public.send_collab_request('d1000000-0000-4000-8000-000000000001')$$);
select id as rx3 from public.collab_requests where member_id = :'X' and status = 'in_asteptare' \gset
select public.withdraw_collab_request(:'rx3');

-- ---------------------------------------------------------------------------
-- 7. Aceleași persoane, proiecte diferite: Match-uri distincte
-- ---------------------------------------------------------------------------
:asO
select t.expect_true('O invită M și la P4', $$select request_status = 'in_asteptare' from public.send_collab_request('d4000000-0000-4000-8000-000000000004', 'c2000000-0000-4000-8000-000000000002', 'Și aici?')$$);
:asM
select id as r4 from public.collab_requests where project_id = :'P4' and status = 'in_asteptare' \gset
select t.expect_true('M acceptă invitația la P4', $$select request_status = 'acceptata' from public.respond_collab_request('$$ || :'r4' || $$', true)$$);
select t.expect_true('M → P5 (al lui Q)', $$select request_status = 'in_asteptare' from public.send_collab_request('d5000000-0000-4000-8000-000000000005')$$);
:asQ
select t.expect_true('Q invită X la P5', $$select request_status = 'in_asteptare' from public.send_collab_request('d5000000-0000-4000-8000-000000000005', 'c5000000-0000-4000-8000-000000000005')$$);
select id as r5 from public.collab_requests where project_id = :'P5' and member_id = :'M' and status = 'in_asteptare' \gset
select t.expect_true('Q acceptă solicitarea lui M', $$select request_status = 'acceptata' from public.respond_collab_request('$$ || :'r5' || $$', true)$$);
:asX
select t.expect_true('X cere P5 în timp ce are invitația lui Q → Match reciproc', $$select request_status = 'acceptata' and match_id is not null from public.send_collab_request('d5000000-0000-4000-8000-000000000005')$$);
:asM
select t.expect_rows('M: trei Match-uri active (P1 și P4 cu O, P5 cu Q)', $$select 1 from public.my_collab_matches() where ended_at is null$$, 3);
:asQ
select t.expect_rows('Q: vede doar Match-urile proiectului său (M, X)', 'select 1 from public.my_collab_matches()', 2);

-- ---------------------------------------------------------------------------
-- 8. Închideri automate (fără blocare de 30 de zile); Match-urile rămân
-- ---------------------------------------------------------------------------
:asY
select t.expect_true('Y → P4', $$select request_status = 'in_asteptare' from public.send_collab_request('d4000000-0000-4000-8000-000000000004')$$);
:asO
select t.expect_affected('O retrage P4 din publicare', $$update public.projects set status = 'draft' where id = 'd4000000-0000-4000-8000-000000000004'$$, 1);
:asAdmin
select t.expect_rows('cererea lui Y pentru P4 este închisă: proiect indisponibil', $$select 1 from public.collab_requests where project_id = 'd4000000-0000-4000-8000-000000000004' and member_id = 'c7000000-0000-4000-8000-000000000007' and status = 'inchisa' and close_reason = 'proiect_indisponibil' and responded_at is not null$$, 1);
select t.expect_rows('Match-ul O–M pentru P4 rămâne activ', $$select 1 from public.collab_matches where project_id = 'd4000000-0000-4000-8000-000000000004' and ended_at is null$$, 1);
:asY
select t.expect_error('Y: nu poate cere un proiect retras', $$select * from public.send_collab_request('d4000000-0000-4000-8000-000000000004')$$, array['PT404']);
select t.expect_rows('Y: vede cererea închisă și proiectul ca indisponibil', $$select 1 from public.my_collab_requests() where status = 'inchisa' and not project_available$$, 1);
:asM
select t.expect_rows('M: Match-ul pentru proiectul retras este marcat indisponibil', $$select 1 from public.my_collab_matches() where project_id = 'd4000000-0000-4000-8000-000000000004' and not project_available and project_title = 'Al doilea'$$, 1);
:asO
update public.projects set status = 'published' where id = :'P4';
:asAdmin
select t.expect_rows('republicarea nu redeschide cererea închisă', $$select 1 from public.collab_requests where member_id = 'c7000000-0000-4000-8000-000000000007' and status = 'inchisa'$$, 1);
:asY
select t.expect_true('Y poate cere din nou imediat (închiderea nu este refuz)', $$select request_status = 'in_asteptare' from public.send_collab_request('d4000000-0000-4000-8000-000000000004')$$);
:asO
select t.expect_affected('O nu mai caută parteneri la P4 (doar investiție)', $$update public.projects set looking_for = array['investitie'] where id = 'd4000000-0000-4000-8000-000000000004'$$, 1);
:asAdmin
select t.expect_rows('cererea lui Y este închisă: proiectul nu mai caută colegi sau parteneri', $$select 1 from public.collab_requests where member_id = 'c7000000-0000-4000-8000-000000000007' and status = 'inchisa'$$, 2);
:asO
update public.projects set looking_for = array['parteneri'] where id = :'P4';
select t.expect_true('O invită Y la P1', $$select request_status = 'in_asteptare' from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000007')$$);
:asY
select t.expect_true('Y → P5', $$select request_status = 'in_asteptare' from public.send_collab_request('d5000000-0000-4000-8000-000000000005')$$);
select t.expect_affected('Y debifează „Vreau să mă alătur unui proiect”', $$update public.profiles set wants_to_join = false where id = 'c7000000-0000-4000-8000-000000000007'$$, 1);
:asAdmin
select t.expect_rows('ambele cereri în așteptare ale lui Y (primită și trimisă) sunt închise: persoană indisponibilă', $$select 1 from public.collab_requests where member_id = 'c7000000-0000-4000-8000-000000000007' and status = 'inchisa' and close_reason = 'persoana_indisponibila'$$, 2);
select t.expect_rows('nicio cerere în așteptare pentru Y', $$select 1 from public.collab_requests where member_id = 'c7000000-0000-4000-8000-000000000007' and status = 'in_asteptare'$$, 0);
:asO
select t.expect_error('O: nu mai poate invita Y', $$select * from public.send_collab_request('d1000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000007')$$, array['PT404']);
:asY
select t.expect_error('Y: nu mai poate cere (PT412 → aplicația oferă reactivarea)', $$select * from public.send_collab_request('d5000000-0000-4000-8000-000000000005')$$, array['PT412']);
select t.expect_affected('Y reactivează „Vreau să mă alătur” (ca din fereastra de confirmare)', $$update public.profiles set wants_to_join = true where id = 'c7000000-0000-4000-8000-000000000007'$$, 1);
select t.expect_true('Y poate cere din nou', $$select request_status = 'in_asteptare' from public.send_collab_request('d5000000-0000-4000-8000-000000000005')$$);

-- ---------------------------------------------------------------------------
-- 9. Limite anti-spam
-- ---------------------------------------------------------------------------
:asAdmin
-- 19 cereri retrase astăzi de O (+ cele 4 trimise mai sus ≥ 20): retragerile se numără.
insert into public.collab_requests (project_id, kind, owner_id, member_id, status, responded_at)
select :'P1', 'invitatie', :'O', :'N', 'retrasa', now() from generate_series(1, 19);
:asO
select t.expect_error('O: peste 20 de cereri trimise în 24 de ore (inclusiv retrase) → PT429', $$select * from public.send_collab_request('d4000000-0000-4000-8000-000000000004', 'c5000000-0000-4000-8000-000000000005')$$, array['PT429']);
:asAdmin
update public.collab_requests set created_at = now() - interval '2 days' where owner_id = :'O' and kind = 'invitatie';
:asO
select t.expect_true('O: după 24 de ore, limita zilnică nu mai blochează', $$select request_status = 'in_asteptare' from public.send_collab_request('d4000000-0000-4000-8000-000000000004', 'c5000000-0000-4000-8000-000000000005')$$);
:asAdmin
-- 30 de cereri în așteptare ale lui Q (persoane diferite), create acum 2 zile.
insert into auth.users (id, email, raw_user_meta_data)
select ('e0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'z' || i || '@test.invalid', '{"display_name":"Persoană","initial_role":"creator"}'
  from generate_series(1, 31) i;
update public.profiles set wants_to_join = true where id::text like 'e0000000-%';
insert into public.collab_requests (project_id, kind, owner_id, member_id, created_at)
select :'P5', 'invitatie', :'Q', ('e0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, now() - interval '2 days' from generate_series(1, 30) i;
:asQ
select t.expect_error('Q: 30 de cereri în așteptare → a 31-a refuzată (PT429)', $$select * from public.send_collab_request('d5000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000031')$$, array['PT429']);
:asAdmin
delete from public.collab_requests where member_id::text like 'e0000000-%';
:asQ
select t.expect_true('Q: după eliberarea locurilor, invitația trece', $$select request_status = 'in_asteptare' from public.send_collab_request('d5000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000031')$$);

-- ---------------------------------------------------------------------------
-- 10. Titlu, ștergerea proiectului, statistici
-- ---------------------------------------------------------------------------
:asO
update public.projects set title = 'Studio nou' where id = :'P1';
:asAdmin
select t.expect_rows('titlul salvat în Match urmează titlul proiectului', $$select 1 from public.collab_matches where project_id = 'd1000000-0000-4000-8000-000000000001' and project_title = 'Studio nou'$$, 1);
:asO
update public.projects set status = 'draft' where id = :'P4';
select t.expect_affected('O șterge ciorna P4 (care avea un Match)', $$delete from public.projects where id = 'd4000000-0000-4000-8000-000000000004'$$, 1);
:asAdmin
select t.expect_rows('cererile proiectului șters sunt șterse', $$select 1 from public.collab_requests where project_id = 'd4000000-0000-4000-8000-000000000004'$$, 0);
select t.expect_rows('Match-ul rămâne pentru istoric și statistici (fără legătură la proiect, cu titlul salvat)', $$select 1 from public.collab_matches where project_id is null and project_title = 'Al doilea' and member_id = 'c2000000-0000-4000-8000-000000000002'$$, 1);
:asM
select t.expect_rows('M: vede Match-ul proiectului șters, ca indisponibil', $$select 1 from public.my_collab_matches() where project_id is null and project_title = 'Al doilea' and not project_available$$, 1);
:asAdmin
select t.expect_rows('statistici: 4 conexiuni distincte (P1 O–M, P4 O–M, P5 Q–M, P5 Q–X)', 'select 1 from public.collab_matches', 4);
select t.expect_rows('statistici: active vs istorice se deosebesc prin ended_at', 'select 1 from public.collab_matches where ended_at is null', 4);

\ir result.sql
