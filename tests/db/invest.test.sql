-- Etapa 8 · Creatori și Investitori: oferta, cererile de investiție, proiectele salvate, descoperirea și statisticile.
-- Rulare: tests/db/run-local.sh (bază temporară proaspătă). Concurența: tests/db/invest-concurrency.sh.
\set ON_ERROR_STOP on
\pset footer off
\o /dev/null
\ir helpers.sql

-- O, Q: Creatori proprietari · V: Investitor care acceptă propuneri · W: Investitor care NU acceptă propuneri
-- C: doar Creator · K: Creator și Investitor
\set O 'f1000000-0000-4000-8000-000000000001'
\set Q 'f6000000-0000-4000-8000-000000000006'
\set V 'f4000000-0000-4000-8000-000000000004'
\set W 'f8000000-0000-4000-8000-000000000008'
\set C 'f3000000-0000-4000-8000-000000000003'
\set K 'f9000000-0000-4000-8000-000000000009'
\set P2 'a2000000-0000-4000-8000-000000000002'
\set P3 'a3000000-0000-4000-8000-000000000003'
\set P4 'a4000000-0000-4000-8000-000000000004'
\set P5 'a5000000-0000-4000-8000-000000000005'

\set asO 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}'', false);'
\set asQ 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f6000000-0000-4000-8000-000000000006","role":"authenticated"}'', false);'
\set asV 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f4000000-0000-4000-8000-000000000004","role":"authenticated"}'', false);'
\set asW 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f8000000-0000-4000-8000-000000000008","role":"authenticated"}'', false);'
\set asC 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f3000000-0000-4000-8000-000000000003","role":"authenticated"}'', false);'
\set asK 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f9000000-0000-4000-8000-000000000009","role":"authenticated"}'', false);'
\set asAnon 'reset role; set role anon; select set_config(''request.jwt.claims'', ''{"role":"anon"}'', false);'
\set asAdmin 'reset role;'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'O', 'o@test.invalid', '{"display_name":"Olga Fondatoare","initial_role":"creator"}'),
  (:'Q', 'q@test.invalid', '{"display_name":"Quentin Creator","initial_role":"creator"}'),
  (:'V', 'v@test.invalid', '{"display_name":"Victor Investitor","initial_role":"investor"}'),
  (:'W', 'w@test.invalid', '{"display_name":"Wanda Discretă","initial_role":"investor"}'),
  (:'C', 'c@test.invalid', '{"display_name":"Cezar Creator","initial_role":"creator"}'),
  (:'K', 'k@test.invalid', '{"display_name":"Karina Dublă","initial_role":"creator"}');
insert into public.profile_roles (user_id, role) values (:'K', 'investor');
update public.profiles set industries = 'IT & Tech', city = 'Cluj-Napoca', company = 'Fond Verde' where id = :'V';
update public.profiles set industries = 'IT & Tech' where id = :'W';
update public.profiles_private set investor_min_budget = 1000, investor_max_budget = 90000, investor_stage = 'Idee' where id = :'V';

-- Proiecte create de administrator (date existente, fără ofertă: simulează proiectele publicate înainte de etapa 8).
insert into public.projects (id, owner_id, status, title, summary, industry, stage, is_remote, looking_for) values
  (:'P2', :'O', 'published', 'Doar colegi', 'Caută colegi.', 'IT & Tech', 'idee', true, array['colegi']),
  (:'P4', :'Q', 'published', 'Ferma lui Q', 'Caută investiție.', 'Agricultură', 'idee', true, array['investitie']),
  (:'P5', :'Q', 'published', 'Proiect vechi', 'Publicat înainte de etapa 8.', 'Retail', 'lansat', true, array['investitie']);
insert into public.project_private (project_id, investment_amount) values (:'P2', null), (:'P4', 40000), (:'P5', 5000);
insert into public.project_offers (project_id, types, equity_pct, purpose, multiple_investors) values (:'P4', array['participatie'], 15, 'Tractor și sere.', true);

-- ---------------------------------------------------------------------------
-- 1. Structură și acces
-- ---------------------------------------------------------------------------
select t.expect_true('tabelele noi au RLS activ', $$select count(*) = 4 and bool_and(relrowsecurity) from pg_class where relname in ('project_offers', 'invest_requests', 'invest_matches', 'saved_projects') and relnamespace = 'public'::regnamespace$$);
select t.expect_true('cereri și conexiuni: fără scrieri directe', $$select bool_and(not has_table_privilege('authenticated', c, p) and not has_table_privilege('anon', c, p)) from unnest(array['public.invest_requests', 'public.invest_matches']) c, unnest(array['INSERT', 'UPDATE', 'DELETE']) p$$);
select t.expect_true('vizitatorii nu au acces la tabelele noi', $$select bool_and(not has_table_privilege('anon', c, 'SELECT')) from unnest(array['public.project_offers', 'public.invest_requests', 'public.invest_matches', 'public.saved_projects']) c$$);
select t.expect_true('vizitatorii nu pot apela funcțiile noi (10)', $$select count(*) = 10 and bool_and(not has_function_privilege('anon', oid, 'execute')) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('send_invest_request', 'respond_invest_request', 'withdraw_invest_request', 'end_invest_match', 'my_invest_requests', 'my_invest_matches', 'discover_opportunities', 'my_saved_projects', 'discover_investors', 'platform_stats')$$);
select t.expect_true('funcțiile interne nu pot fi apelate de utilizatori', $$select count(*) = 8 and bool_and(not has_function_privilege('authenticated', oid, 'execute')) from pg_proc where pronamespace = 'private'::regnamespace and proname in ('project_offer_before_write', 'offer_problem', 'offer_required', 'invest_lock_pair', 'invest_upsert_match', 'invest_project_changed', 'invest_profile_changed', 'saved_projects_limit')$$);
select t.expect_true('funcțiile SECURITY DEFINER noi au search_path gol', $$select bool_and(proconfig @> array['search_path=""']) from pg_proc where proname in ('send_invest_request', 'respond_invest_request', 'withdraw_invest_request', 'end_invest_match', 'my_invest_requests', 'my_invest_matches', 'platform_stats', 'offer_problem', 'offer_required', 'invest_upsert_match')$$);
select t.expect_true('„Accept propuneri” este oprit implicit pentru toate profilurile existente', $$select bool_and(not open_to_proposals) from public.profiles$$);
select t.expect_true('proiectele existente nu primesc oferte completate automat', $$select not exists (select 1 from public.project_offers where project_id = 'a5000000-0000-4000-8000-000000000005')$$);
:asAnon
select t.expect_error('vizitator: nu poate citi statisticile', $$select * from public.platform_stats()$$, array['42501']);
select t.expect_error('vizitator: nu își poate arăta interesul', $$select * from public.send_invest_request('a4000000-0000-4000-8000-000000000004')$$, array['42501']);
:asAdmin

-- ---------------------------------------------------------------------------
-- 2. Oferta Creatorului (obligatorie la publicarea unui proiect care caută investiție)
-- ---------------------------------------------------------------------------
:asO
begin;
set constraints all immediate;
select t.expect_error('O: publicare cu Investiție fără ofertă → PT428', $$select * from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"Producție","stage":"idee","is_remote":true,"looking_for":["investitie"]}', '{"investment_amount":"20000"}')$$, array['PT428']);
select t.expect_error('O: participație fără procent → PT428', $$select * from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"Producție","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["participatie"],"purpose":"Utilaje."}}', '{}')$$, array['PT428']);
select t.expect_error('O: profit fără perioadă → PT428', $$select * from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"Producție","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["profit"],"profit_pct":"5","purpose":"Utilaje."}}', '{}')$$, array['PT428']);
select t.expect_error('O: rambursare fără dobândă → PT428', $$select * from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"Producție","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["rambursare"],"loan_months":"12","purpose":"Utilaje."}}', '{}')$$, array['PT428']);
select t.expect_error('O: „altă formă” fără descriere → PT428', $$select * from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"Producție","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["alta"],"purpose":"Utilaje."}}', '{}')$$, array['PT428']);
select t.expect_error('O: fără destinația investiției → PT428', $$select * from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"Producție","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["negociabil"],"purpose":"   "}}', '{}')$$, array['PT428']);
select t.expect_error('O: contribuția minimă peste suma căutată → PT428', $$select * from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"Producție","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["negociabil"],"purpose":"Utilaje.","multiple_investors":true,"min_contribution":"30000"}}', '{"investment_amount":"20000"}')$$, array['PT428']);
select t.expect_error('O: procent peste 100 → respins', $$select * from public.save_project(null, null, 'draft', '{"title":"x","offer":{"types":["participatie"],"equity_pct":"150"}}', '{}')$$, array['23514']);
select t.expect_error('O: procent cu 3 zecimale → respins', $$select * from public.save_project(null, null, 'draft', '{"title":"x","offer":{"types":["participatie"],"equity_pct":"1.234"}}', '{}')$$, array['23514']);
select t.expect_error('O: formă de ofertă nepermisă → respinsă', $$select * from public.save_project(null, null, 'draft', '{"title":"x","offer":{"types":["actiuni"]}}', '{}')$$, array['23514']);
select t.expect_error('O: perioadă de 0 luni → respinsă', $$select * from public.save_project(null, null, 'draft', '{"title":"x","offer":{"types":["profit"],"profit_pct":"5","profit_months":"0"}}', '{}')$$, array['23514']);
select t.expect_error('O: destinație peste 500 de caractere → respinsă', $$select * from public.save_project(null, null, 'draft', '{"title":"x","offer":{"types":["negociabil"],"purpose":"$$ || repeat('a', 501) || $$"}}', '{}')$$, array['23514']);
commit;
:asAdmin
select t.expect_rows('încercările respinse nu au creat proiecte', $$select 1 from public.projects where owner_id = 'f1000000-0000-4000-8000-000000000001' and title in ('Atelier', 'x')$$, 0);
:asO
select t.expect_rows('O: ciorna cu Investiție se salvează și fără ofertă', $$select 1 from public.save_project(null, null, 'draft', '{"title":"Ciornă cu investiție","looking_for":["investitie"]}', '{}')$$, 1);
select id as p3draft from public.projects where title = 'Ciornă cu investiție' \gset
select id as p1, updated_at as p1_ts from public.save_project(null, null, 'published', '{"title":"Atelier","summary":"Mobilier.","industry":"IT & Tech","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["rambursare","participatie","negociabil"],"equity_pct":"10","profit_pct":"7","interest_pct":"8.5","loan_months":"24","purpose":"  Utilaje și marketing.  ","multiple_investors":true,"min_contribution":"2000","terms_negotiable":true,"other_text":"ascuns"}}', '{"investment_amount":"20000"}') \gset
:asAdmin
select t.expect_rows('ofertă completă: proiectul este publicat', $$select 1 from public.projects where id = '$$ || :'p1' || $$' and status = 'published'$$, 1);
select t.expect_rows('normalizare: ordine fixă; variantele nealese golite; destinația fără spații; „Condiții negociabile” oprit lângă „Negociabil”', $$select 1 from public.project_offers where project_id = '$$ || :'p1' || $$' and types = array['participatie', 'rambursare', 'negociabil'] and equity_pct = 10 and profit_pct is null and interest_pct = 8.5 and loan_months = 24 and other_text = '' and purpose = 'Utilaje și marketing.' and min_contribution = 2000 and not terms_negotiable$$, 1);
:asO
select t.expect_rows('salvare fără cheia „offer” (versiune veche a aplicației): oferta se păstrează', $$select 1 from public.save_project('$$ || :'p1' || $$', '$$ || :'p1_ts' || $$', 'published', '{"title":"Atelier","summary":"Mobilier din lemn.","industry":"IT & Tech","stage":"idee","is_remote":true,"looking_for":["investitie"]}', '{"investment_amount":"20000"}')$$, 1);
select updated_at as p1_ts from public.projects where id = :'p1' \gset
:asAdmin
select t.expect_rows('oferta este neschimbată', $$select 1 from public.project_offers where project_id = '$$ || :'p1' || $$' and equity_pct = 10 and loan_months = 24$$, 1);
:asO
select t.expect_rows('un singur investitor: contribuția minimă se golește; „Condiții negociabile” păstrat lângă o ofertă concretă', $$select 1 from public.save_project('$$ || :'p1' || $$', '$$ || :'p1_ts' || $$', 'published', '{"title":"Atelier","summary":"Mobilier din lemn.","industry":"IT & Tech","stage":"idee","is_remote":true,"looking_for":["investitie"],"offer":{"types":["participatie"],"equity_pct":"10","purpose":"Utilaje.","multiple_investors":false,"min_contribution":"2000","terms_negotiable":true}}', '{"investment_amount":"20000"}')$$, 1);
select updated_at as p1_ts from public.projects where id = :'p1' \gset
:asAdmin
select t.expect_rows('contribuția minimă golită, condiții negociabile păstrate', $$select 1 from public.project_offers where project_id = '$$ || :'p1' || $$' and not multiple_investors and min_contribution is null and terms_negotiable$$, 1);
-- Proiect publicat înainte de etapa 8 (P5, fără ofertă): rămâne vizibil; prima editare cere oferta.
:asQ
select updated_at as p5_ts from public.projects where id = :'P5' \gset
begin;
set constraints all immediate;
select t.expect_error('Q: editarea proiectului vechi fără ofertă → PT428 (oferta devine obligatorie)', $$select * from public.save_project('a5000000-0000-4000-8000-000000000005', '$$ || :'p5_ts' || $$', 'published', '{"title":"Proiect vechi","summary":"Publicat înainte de etapa 8.","industry":"Retail","stage":"lansat","is_remote":true,"looking_for":["investitie"]}', '{}')$$, array['PT428']);
commit;
select t.expect_rows('Q: retragerea din publicare a proiectului vechi nu cere oferta', $$select 1 from public.set_project_status('a5000000-0000-4000-8000-000000000005', '$$ || :'p5_ts' || $$', 'draft')$$, 1);
select updated_at as p5_ts from public.projects where id = :'P5' \gset
begin;
set constraints all immediate;
select t.expect_error('Q: republicarea fără ofertă (set_project_status) → PT428', $$select * from public.set_project_status('a5000000-0000-4000-8000-000000000005', '$$ || :'p5_ts' || $$', 'published')$$, array['PT428']);
select t.expect_error('Q: publicarea directă în tabel fără ofertă → PT428', $$update public.projects set status = 'published' where id = 'a5000000-0000-4000-8000-000000000005'$$, array['PT428']);
commit;
:asV
select t.expect_error('V: nu poate scrie oferta proiectului altcuiva', $$insert into public.project_offers (project_id, types, purpose) values ('a5000000-0000-4000-8000-000000000005', array['negociabil'], 'x')$$, array['42501']);
select t.expect_affected('V: nu poate modifica oferta altcuiva (0 rânduri)', $$update public.project_offers set equity_pct = 99 where project_id = 'a4000000-0000-4000-8000-000000000004'$$, 0);
select t.expect_rows('V: vede oferta unui proiect publicat care caută investiție', $$select 1 from public.project_offers where project_id = 'a4000000-0000-4000-8000-000000000004' and equity_pct = 15$$, 1);
select t.expect_rows('V: nu vede oferta unei ciorne', $$select 1 from public.project_offers where project_id = '$$ || :'p3draft' || $$'$$, 0);
select t.expect_rows('V: nu vede bugetul altui investitor (date private)', $$select 1 from public.profiles_private where id <> auth.uid()$$, 0);
:asQ
update public.projects set looking_for = array['colegi'] where id = :'P4';
:asV
select t.expect_rows('V: oferta nu mai este vizibilă când proiectul nu mai caută investiție', $$select 1 from public.project_offers where project_id = 'a4000000-0000-4000-8000-000000000004'$$, 0);
:asQ
update public.projects set looking_for = array['investitie'] where id = :'P4';
:asV
select t.expect_rows('V: oferta reapare la rebifarea „Investiție” (valorile se păstrează)', $$select 1 from public.project_offers where project_id = 'a4000000-0000-4000-8000-000000000004' and equity_pct = 15$$, 1);

-- ---------------------------------------------------------------------------
-- 3. Cine poate trimite cereri de investiție
-- ---------------------------------------------------------------------------
:asC
select t.expect_error('C (doar Creator): nu își poate arăta interesul', $$select * from public.send_invest_request('a4000000-0000-4000-8000-000000000004')$$, array['42501']);
:asV
select t.expect_error('V: proiect care nu caută investiție → PT404', $$select * from public.send_invest_request('a2000000-0000-4000-8000-000000000002')$$, array['PT404']);
select t.expect_error('V: ciornă → PT404', $$select * from public.send_invest_request('$$ || :'p3draft' || $$')$$, array['PT404']);
select t.expect_error('V: proiect inexistent → PT404', $$select * from public.send_invest_request('a9000000-0000-4000-8000-000000000009')$$, array['PT404']);
select t.expect_error('V: interesul nu poate fi trimis în numele altcuiva', $$select * from public.send_invest_request('a4000000-0000-4000-8000-000000000004', 'f8000000-0000-4000-8000-000000000008')$$, array['22023']);
select t.expect_error('V: mesaj peste 500 de caractere → respins', $$select * from public.send_invest_request('a4000000-0000-4000-8000-000000000004', null, repeat('a', 501))$$, array['22001']);
select t.expect_error('V: nu poate scrie direct în tabel', $$insert into public.invest_requests (project_id, kind, owner_id, investor_id) values ('a4000000-0000-4000-8000-000000000004', 'interes', 'f6000000-0000-4000-8000-000000000006', 'f4000000-0000-4000-8000-000000000004')$$, array['42501']);
:asO
select t.expect_error('O: nu poate propune unui investitor care nu acceptă propuneri (W)', $$select * from public.send_invest_request('$$ || :'p1' || $$', 'f8000000-0000-4000-8000-000000000008')$$, array['PT404']);
select t.expect_error('O: nu poate propune unui Creator fără rolul Investitor', $$select * from public.send_invest_request('$$ || :'p1' || $$', 'f3000000-0000-4000-8000-000000000003')$$, array['PT404']);
select t.expect_error('O: nu își poate propune proiectul sieși', $$select * from public.send_invest_request('$$ || :'p1' || $$', 'f1000000-0000-4000-8000-000000000001')$$, array['22023']);
:asAdmin
select t.expect_rows('nicio cerere creată de încercările respinse', 'select 1 from public.invest_requests', 0);

-- ---------------------------------------------------------------------------
-- 4. Interes, propunere, interes reciproc
-- ---------------------------------------------------------------------------
:asV
update public.profiles set open_to_proposals = true where id = auth.uid();
select t.expect_true('V → P1: interes în așteptare', $$select request_status = 'in_asteptare' from public.send_invest_request('$$ || :'p1' || $$', null, '  Mă interesează.  ')$$);
select t.expect_true('V → P1 din nou: aceeași cerere (fără dublură)', $$select request_status = 'in_asteptare' and request_id = (select id from public.invest_requests) from public.send_invest_request('$$ || :'p1' || $$')$$);
select t.expect_rows('V: lista proprie, ca trimisă (investitor)', $$select 1 from public.my_invest_requests() where not incoming and not is_owner and kind = 'interes' and other_name = 'Olga Fondatoare' and project_available and message = 'Mă interesează.'$$, 1);
:asO
select t.expect_rows('O: vede interesul primit (proprietar), cu mesajul', $$select 1 from public.my_invest_requests() where incoming and is_owner and kind = 'interes' and other_name = 'Victor Investitor'$$, 1);
select id as r1 from public.invest_requests where kind = 'interes' \gset
:asQ
select t.expect_rows('Q (terț): nu vede cererea', 'select 1 from public.invest_requests', 0);
select t.expect_error('Q: nu poate răspunde la cererea altcuiva', $$select * from public.respond_invest_request('$$ || :'r1' || $$', true)$$, array['PT404']);
:asV
select t.expect_error('V (expeditor): nu poate accepta propria cerere', $$select * from public.respond_invest_request('$$ || :'r1' || $$', true)$$, array['42501']);
:asO
select t.expect_true('O acceptă → conexiune (Match) prin acceptare', $$select request_status = 'acceptata' and match_id is not null from public.respond_invest_request('$$ || :'r1' || $$', true)$$);
select t.expect_true('O propune din nou proiectul lui V → „match” (fără dublură)', $$select request_status = 'match' from public.send_invest_request('$$ || :'p1' || $$', 'f4000000-0000-4000-8000-000000000004')$$);
:asAdmin
select t.expect_rows('o conexiune activă, via „acceptare”', $$select 1 from public.invest_matches where investor_id = 'f4000000-0000-4000-8000-000000000004' and via = 'acceptare' and ended_at is null$$, 1);
select id as m1 from public.invest_matches \gset
-- W își arată interesul; O răspunde cu o propunere → interes reciproc, chiar dacă W nu acceptă propuneri directe.
:asW
select t.expect_true('W → P1: interes în așteptare', $$select request_status = 'in_asteptare' from public.send_invest_request('$$ || :'p1' || $$')$$);
:asO
select t.expect_true('O propune lui W proiectul → interes reciproc: Match imediat', $$select request_status = 'acceptata' from public.send_invest_request('$$ || :'p1' || $$', 'f8000000-0000-4000-8000-000000000008')$$);
:asAdmin
select t.expect_rows('Match reciproc O–W', $$select 1 from public.invest_matches where investor_id = 'f8000000-0000-4000-8000-000000000008' and via = 'reciproc'$$, 1);
select t.expect_rows('un proiect poate avea mai mulți investitori conectați', $$select 1 from public.invest_matches where project_id = '$$ || :'p1' || $$' and ended_at is null$$, 2);

-- ---------------------------------------------------------------------------
-- 5. Contact după Match (doar cu acord, doar activ)
-- ---------------------------------------------------------------------------
:asV
update public.profiles_private set show_email_after_match = true where id = auth.uid();
select t.expect_rows('V: nu vede emailul lui O (O nu și-a dat acordul)', $$select 1 from public.my_invest_matches() where other_email is null and other_link is null and not is_owner$$, 1);
:asO
select t.expect_rows('O: vede emailul lui V (V și-a dat acordul)', $$select 1 from public.my_invest_matches() where other_name = 'Victor Investitor' and other_email = 'v@test.invalid' and is_owner$$, 1);
select t.expect_rows('O: nu vede emailul lui W (fără acord)', $$select 1 from public.my_invest_matches() where other_name = 'Wanda Discretă' and other_email is null$$, 1);
select t.expect_true('my_invest_matches nu întoarce bugetul sau alte date private', $$select pg_get_function_result('public.my_invest_matches()'::regprocedure) !~* '(budget|stage|investment_amount|plan_links)'$$);

-- ---------------------------------------------------------------------------
-- 6. Retragere (doar expeditorul o vede), refuz și 30 de zile
-- ---------------------------------------------------------------------------
:asK
select t.expect_true('K → P1: interes în așteptare', $$select request_status = 'in_asteptare' from public.send_invest_request('$$ || :'p1' || $$', null, 'Mesaj care va fi retras.')$$);
select id as rk from public.invest_requests where investor_id = 'f9000000-0000-4000-8000-000000000009' \gset
select t.expect_affected('K retrage cererea', $$select public.withdraw_invest_request('$$ || :'rk' || $$')$$, 1);
select t.expect_rows('K: vede cererea retrasă', $$select 1 from public.my_invest_requests() where status = 'retrasa'$$, 1);
:asO
select t.expect_rows('O (destinatar): nu vede cererea retrasă în listă', $$select 1 from public.my_invest_requests() where other_name = 'Karina Dublă'$$, 0);
select t.expect_rows('O (destinatar): nu vede cererea retrasă nici direct', $$select 1 from public.invest_requests where id = '$$ || :'rk' || $$'$$, 0);
select t.expect_error('O: nu poate accepta o cerere retrasă', $$select * from public.respond_invest_request('$$ || :'rk' || $$', true)$$, array['PT404', 'PT409']);
:asK
select t.expect_true('K: poate trimite din nou imediat (retragerea nu blochează)', $$select request_status = 'in_asteptare' from public.send_invest_request('$$ || :'p1' || $$')$$);
select id as rk2 from public.invest_requests where investor_id = 'f9000000-0000-4000-8000-000000000009' and status = 'in_asteptare' \gset
:asO
select t.expect_true('O refuză interesul lui K', $$select request_status = 'refuzata' from public.respond_invest_request('$$ || :'rk2' || $$', false)$$);
:asK
select t.expect_error('K: după refuz, același interes → PT423 (30 de zile)', $$select * from public.send_invest_request('$$ || :'p1' || $$')$$, array['PT423']);
select t.expect_rows('K: data de la care poate retrimite apare în listă', $$select 1 from public.my_invest_requests() where status = 'refuzata' and retry_after > now() + interval '29 days'$$, 1);
:asO
update public.profiles set open_to_proposals = false where id = :'K';
-- K nu acceptă propuneri; O nu îi poate propune. (Sensul opus nu este blocat de refuz, dar cere acordul lui K.)
select t.expect_error('O: propunerea către K (fără „Accept propuneri”) → PT404', $$select * from public.send_invest_request('$$ || :'p1' || $$', 'f9000000-0000-4000-8000-000000000009')$$, array['PT404']);

-- ---------------------------------------------------------------------------
-- 7. Încheiere, 30 de zile, reactivare fără dublarea statisticilor
-- ---------------------------------------------------------------------------
:asV
select t.expect_affected('V încheie conexiunea', $$select public.end_invest_match('$$ || :'m1' || $$')$$, 1);
select t.expect_error('V: nu poate încheia de două ori', $$select public.end_invest_match('$$ || :'m1' || $$')$$, array['PT409']);
:asO
select t.expect_rows('O: conexiunea încheiată nu mai arată contactul', $$select 1 from public.my_invest_matches() where id = '$$ || :'m1' || $$' and ended_at is not null and other_email is null and retry_after > now()$$, 1);
select t.expect_error('O: propunerea către V după încheiere → PT423 (30 de zile)', $$select * from public.send_invest_request('$$ || :'p1' || $$', 'f4000000-0000-4000-8000-000000000004')$$, array['PT423']);
:asV
select t.expect_true('V (cel care a încheiat): poate trimite din nou interesul', $$select request_status = 'in_asteptare' from public.send_invest_request('$$ || :'p1' || $$')$$);
select id as rv2 from public.invest_requests where investor_id = 'f4000000-0000-4000-8000-000000000004' and status = 'in_asteptare' \gset
:asO
select t.expect_true('O acceptă → aceeași conexiune este reactivată', $$select request_status = 'acceptata' and match_id = '$$ || :'m1' || $$' from public.respond_invest_request('$$ || :'rv2' || $$', true)$$);
:asAdmin
select t.expect_rows('reactivarea folosește același rând (fără dublură în statistici)', $$select 1 from public.invest_matches where investor_id = 'f4000000-0000-4000-8000-000000000004'$$, 1);

-- ---------------------------------------------------------------------------
-- 8. Închideri automate
-- ---------------------------------------------------------------------------
:asQ
select t.expect_true('Q propune P4 lui V (acceptă propuneri)', $$select request_status = 'in_asteptare' from public.send_invest_request('a4000000-0000-4000-8000-000000000004', 'f4000000-0000-4000-8000-000000000004')$$);
:asK
update public.profiles set open_to_proposals = true where id = auth.uid();
:asQ
select t.expect_true('Q propune P4 lui K', $$select request_status = 'in_asteptare' from public.send_invest_request('a4000000-0000-4000-8000-000000000004', 'f9000000-0000-4000-8000-000000000009')$$);
:asV
update public.profiles set open_to_proposals = false where id = auth.uid();
:asAdmin
select t.expect_rows('V oprește „Accept propuneri” → propunerea primită se închide automat', $$select 1 from public.invest_requests where investor_id = 'f4000000-0000-4000-8000-000000000004' and project_id = 'a4000000-0000-4000-8000-000000000004' and status = 'inchisa' and close_reason = 'persoana_indisponibila'$$, 1);
:asV
select t.expect_true('V: își poate arăta interesul și fără „Accept propuneri”', $$select request_status = 'in_asteptare' from public.send_invest_request('a4000000-0000-4000-8000-000000000004')$$);
:asQ
update public.projects set looking_for = array['colegi'] where id = :'P4';
:asAdmin
select t.expect_rows('proiectul nu mai caută investiție → cererile în așteptare se închid (2)', $$select 1 from public.invest_requests where project_id = 'a4000000-0000-4000-8000-000000000004' and status = 'inchisa' and close_reason = 'proiect_indisponibil'$$, 2);
:asO
update public.projects set title = 'Atelier nou' where id = :'p1';
:asAdmin
select t.expect_rows('titlul salvat în conexiuni urmează titlul proiectului', $$select 1 from public.invest_matches where project_id = '$$ || :'p1' || $$' and project_title = 'Atelier nou'$$, 2);

-- ---------------------------------------------------------------------------
-- 9. Limite (20 pe 24 de ore, separat de cererile de colaborare)
-- ---------------------------------------------------------------------------
insert into public.projects (id, owner_id, status, title, summary, industry, stage, is_remote, looking_for)
select ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, :'C', 'published', 'Limită ' || i, 'Test.', 'Retail', 'idee', true, array['investitie'] from generate_series(1, 20) i;
insert into public.project_offers (project_id, types, purpose) select id, array['negociabil'], 'Test.' from public.projects where title like 'Limită %';
:asW
select t.expect_true('W: 18 cereri trimise (are deja 1 interes în ultimele 24 de ore + Match-ul reciproc)', $$select count(*) = 18 from (select public.send_invest_request(('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid) from generate_series(1, 18) i) q$$);
select t.expect_true('W: a 20-a cerere în 24 de ore trece', $$select request_status = 'in_asteptare' from public.send_invest_request('b0000000-0000-4000-8000-000000000019')$$);
select t.expect_error('W: a 21-a cerere în 24 de ore → PT429', $$select * from public.send_invest_request('b0000000-0000-4000-8000-000000000020')$$, array['PT429']);
:asAdmin
delete from public.invest_requests where project_id in (select id from public.projects where title like 'Limită %');
delete from public.projects where title like 'Limită %';

-- ---------------------------------------------------------------------------
-- 10. Proiecte salvate
-- ---------------------------------------------------------------------------
:asQ
update public.projects set looking_for = array['investitie'] where id = :'P4';
:asV
select t.expect_affected('V salvează P1', $$insert into public.saved_projects (project_id) values ('$$ || :'p1' || $$')$$, 1);
select t.expect_affected('V salvează P2 (orice proiect publicat al altcuiva)', $$insert into public.saved_projects (project_id) values ('a2000000-0000-4000-8000-000000000002')$$, 1);
select t.expect_error('V: același proiect de două ori → respins', $$insert into public.saved_projects (project_id) values ('$$ || :'p1' || $$')$$, array['23505']);
select t.expect_error('V: nu poate salva o ciornă', $$insert into public.saved_projects (project_id) values ('$$ || :'p3draft' || $$')$$, array['42501']);
select t.expect_error('V: nu poate salva în numele altcuiva', $$insert into public.saved_projects (user_id, project_id) values ('f8000000-0000-4000-8000-000000000008', 'a4000000-0000-4000-8000-000000000004')$$, array['42501']);
select t.expect_rows('V: lista salvatelor, cu oferta publică', $$select 1 from public.my_saved_projects() where project_id = '$$ || :'p1' || $$' and available and (offer ->> 'equity_pct')::numeric = 10$$, 1);
:asC
select t.expect_error('C (fără rolul Investitor): nu poate salva proiecte', $$insert into public.saved_projects (project_id) values ('$$ || :'p1' || $$')$$, array['42501']);
:asK
select t.expect_rows('K: nu vede proiectele salvate de V', 'select 1 from public.saved_projects', 0);
:asAdmin
insert into public.projects (id, owner_id, status, title, summary, industry, stage, is_remote, looking_for) values ('a6000000-0000-4000-8000-000000000006', :'K', 'published', 'Proiectul lui K', 'Caută colegi.', 'Retail', 'idee', true, array['colegi']);
:asK
select t.expect_error('K: nu își poate salva propriul proiect', $$insert into public.saved_projects (project_id) values ('a6000000-0000-4000-8000-000000000006')$$, array['42501']);
:asO
update public.projects set status = 'draft' where id = :'P2';
:asV
select t.expect_rows('V: proiectul retras din publicare apare ca indisponibil, fără detalii', $$select 1 from public.my_saved_projects() where project_id = 'a2000000-0000-4000-8000-000000000002' and not available and title is null and summary is null$$, 1);
select t.expect_affected('V elimină proiectul indisponibil din salvate', $$delete from public.saved_projects where project_id = 'a2000000-0000-4000-8000-000000000002'$$, 1);
:asO
update public.projects set status = 'published' where id = :'P2';

-- ---------------------------------------------------------------------------
-- 11. Descoperire: oportunități și investitori
-- ---------------------------------------------------------------------------
:asV
select t.expect_rows('oportunități: doar proiecte publicate ale altora care caută investiție (P1, P4, fără P5 retras)', 'select 1 from public.discover_opportunities()', 2);
select t.expect_rows('oportunități: oferta și marcajul „salvat” sunt incluse', $$select 1 from public.discover_opportunities() where id = '$$ || :'p1' || $$' and saved and offer -> 'types' = '["participatie"]'::jsonb$$, 1);
select t.expect_rows('filtru tip ofertă: participație → 2', $$select 1 from public.discover_opportunities(p_offer_types => array['participatie'])$$, 2);
select t.expect_rows('filtru tip ofertă: rambursare → 0', $$select 1 from public.discover_opportunities(p_offer_types => array['rambursare'])$$, 0);
select t.expect_rows('filtru sumă: 30.000–50.000 → doar P4', $$select 1 from public.discover_opportunities(p_min_amount => 30000, p_max_amount => 50000) where id = 'a4000000-0000-4000-8000-000000000004'$$, 1);
select t.expect_rows('filtru sumă: maximum 10.000 → 0', $$select 1 from public.discover_opportunities(p_max_amount => 10000)$$, 0);
select t.expect_rows('filtru domeniu: Agricultură → P4', $$select 1 from public.discover_opportunities(p_industry => 'Agricultură')$$, 1);
select t.expect_true('oportunități: rezultatul nu conține date private', $$select pg_get_function_result('public.discover_opportunities(text, text, text, text, boolean, numeric, numeric, boolean, text[], timestamptz, uuid, integer)'::regprocedure) !~* '(investment_amount|plan_links|monthly_revenue|unknown_financials|budget)'$$);
:asO
select t.expect_rows('O: oportunitățile nu includ propriile proiecte', $$select 1 from public.discover_opportunities() where owner_id = auth.uid()$$, 0);
select t.expect_rows('investitori: doar cei cu „Accept propuneri” activ (K)', 'select 1 from public.discover_investors()', 1);
:asV
update public.profiles set open_to_proposals = true where id = auth.uid();
:asO
select t.expect_rows('investitori: V apare după activare; W nu', $$select 1 from public.discover_investors() where display_name in ('Victor Investitor', 'Wanda Discretă')$$, 1);
select t.expect_rows('filtru domeniu și oraș', $$select 1 from public.discover_investors(p_industry => 'IT & Tech', p_city => 'cluj')$$, 1);
select t.expect_rows('căutare text (companie, fără diacritice)', $$select 1 from public.discover_investors(p_search => 'fond verde')$$, 1);
select t.expect_true('investitori: rezultatul nu conține bugetul sau stadiul', $$select pg_get_function_result('public.discover_investors(text, text, text, timestamptz, uuid, integer)'::regprocedure) !~* '(budget|stage|email|link)'$$);
:asV
select t.expect_rows('V: nu se vede pe sine în lista investitorilor', $$select 1 from public.discover_investors() where id = auth.uid()$$, 0);

-- ---------------------------------------------------------------------------
-- 12. Statistici (doar totaluri)
-- ---------------------------------------------------------------------------
:asAdmin
insert into public.collab_matches (project_id, project_title, owner_id, member_id, via) values (:'P2', 'Doar colegi', :'O', :'C', 'acceptare');
update public.collab_matches set ended_at = now(), ended_by = :'O';
:asK
select t.expect_true('statistici: utilizatori = profiluri (K, cu ambele roluri, o singură dată) = 6', $$select users = 6 from public.platform_stats()$$);
select t.expect_true('statistici: proiecte publicate = 4 (P1, P2, P4 și niciuna dintre ciorne)', $$select published_projects = (select count(*) from public.projects where status = 'published') from public.platform_stats()$$);
select t.expect_true('statistici: Match-uri între Creatori include istoricul (1 încheiat)', $$select creator_matches = 1 from public.platform_stats()$$);
select t.expect_true('statistici: conexiuni cu Investitori = 2 (O–V reactivat o dată, O–W)', $$select investor_connections = 2 from public.platform_stats()$$);
select t.expect_true('statistici: un singur rând cu 4 totaluri, fără identificatori', $$select count(*) = 1 from public.platform_stats()$$);
select t.expect_true('statistici: rezultatul are doar coloanele agregate', $$select pg_get_function_result('public.platform_stats()'::regprocedure) = 'TABLE(users bigint, published_projects bigint, creator_matches bigint, investor_connections bigint)'$$);
:asAdmin

select t.expect_true('interogarea de verificare din docs/etapa-8-investitori.md dă 4 | 10 | true | true | 1 | 3', $$select row(q.*)::text = '(4,10,t,t,1,3)' from (
  select
    (select count(*) from pg_tables where schemaname = 'public' and tablename in ('project_offers', 'invest_requests', 'invest_matches', 'saved_projects') and rowsecurity) as tabele_cu_rls,
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('send_invest_request', 'respond_invest_request', 'withdraw_invest_request', 'end_invest_match',
        'my_invest_requests', 'my_invest_matches', 'discover_opportunities', 'my_saved_projects', 'discover_investors', 'platform_stats')) as functii,
    (select bool_and(not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('send_invest_request', 'respond_invest_request', 'withdraw_invest_request', 'end_invest_match',
        'my_invest_requests', 'my_invest_matches', 'discover_opportunities', 'my_saved_projects', 'discover_investors', 'platform_stats')) as vizitatori_fara_acces,
    (select bool_and(not has_table_privilege('authenticated', t, op)) from unnest(array['public.invest_requests', 'public.invest_matches']) t,
      unnest(array['INSERT', 'UPDATE', 'DELETE']) op) as fara_scrieri_directe,
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'open_to_proposals') as coloana_profil,
    (select count(*) from pg_trigger where tgname in ('projects_offer_required', 'project_offers_required', 'projects_invest_after_update')) as triggere
) q$$);

\ir result.sql
