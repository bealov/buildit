-- Etapa 9.1-A · Statistici extinse: acces doar pentru administrator, completarea inițială, jurnalul de evenimente,
-- activitatea, excluderea conturilor de test și a celor neconfirmate, valorile din perioade, ștergerea contului
-- și eliminarea datelor expirate. Datele inițiale: tests/db/admin-dashboard.before.sql.
-- Rulare: tests/db/run-local.sh (bază temporară).
\set ON_ERROR_STOP on
\pset footer off
\o /dev/null
\ir helpers.sql

create function t.expect_eq(p_name text, p_sql text, p_expected text) returns void
language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  perform t.record(p_name, v is not distinct from p_expected, format('valoare=%s, așteptat=%s', coalesce(v, 'null'), coalesce(p_expected, 'null')));
exception when others then
  perform t.record(p_name, false, sqlstate || ' ' || sqlerrm);
end $$;
grant execute on function t.expect_eq(text, text, text) to anon, authenticated;

\set O 'f1000000-0000-4000-8000-000000000001'
\set M 'f2000000-0000-4000-8000-000000000002'
\set V 'f3000000-0000-4000-8000-000000000003'
\set W 'f4000000-0000-4000-8000-000000000004'
\set K 'f5000000-0000-4000-8000-000000000005'
\set T 'f6000000-0000-4000-8000-000000000006'
\set U 'f7000000-0000-4000-8000-000000000007'

\set asO 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}'', false);'
\set asM 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f2000000-0000-4000-8000-000000000002","role":"authenticated"}'', false);'
\set asK 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"f5000000-0000-4000-8000-000000000005","role":"authenticated"}'', false);'
\set asA 'reset role; set role authenticated; select set_config(''request.jwt.claims'', ''{"sub":"faaaaaaa-0000-4000-8000-00000000000a","role":"authenticated"}'', false);'
\set asAnon 'reset role; set role anon; select set_config(''request.jwt.claims'', ''{"role":"anon"}'', false);'
-- Scrieri ca superutilizator, dar cu auth.uid() setat (cine a făcut acțiunea).
\set byO 'reset role; select set_config(''request.jwt.claims'', ''{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}'', false);'
\set byK 'reset role; select set_config(''request.jwt.claims'', ''{"sub":"f5000000-0000-4000-8000-000000000005","role":"authenticated"}'', false);'
\set byM 'reset role; select set_config(''request.jwt.claims'', ''{"sub":"f2000000-0000-4000-8000-000000000002","role":"authenticated"}'', false);'
\set byV 'reset role; select set_config(''request.jwt.claims'', ''{"sub":"f3000000-0000-4000-8000-000000000003","role":"authenticated"}'', false);'
\set asAdmin 'reset role; select set_config(''request.jwt.claims'', '''', false);'

-- ---------------------------------------------------------------------------
-- 1. Structură și acces
-- ---------------------------------------------------------------------------
:asAdmin
select t.expect_true('tabelele noi sunt în schema private, cu RLS activ și fără politici', $$select count(*) = 4 and bool_and(c.relrowsecurity and not exists (select 1 from pg_policy where polrelid = c.oid)) from pg_class c where c.oid in ('private.stats_meta'::regclass, 'private.stats_excluded'::regclass, 'private.user_activity_days'::regclass, 'private.stat_events'::regclass)$$);
select t.expect_true('anon și authenticated nu au niciun drept pe tabelele noi', $$select bool_and(not has_table_privilege(r, tb, op)) from unnest(array['anon', 'authenticated']) r, unnest(array['private.stats_meta', 'private.stats_excluded', 'private.user_activity_days', 'private.stat_events']) tb, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) op$$);
select t.expect_true('vizitatorii nu pot apela admin_dashboard sau note_activity', $$select count(*) = 2 and bool_and(not has_function_privilege('anon', oid, 'execute')) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('admin_dashboard', 'note_activity')$$);
select t.expect_true('funcțiile interne ale statisticilor nu pot fi apelate de utilizatori', $$select count(*) >= 19 and bool_and(not has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')) from pg_proc where pronamespace = 'private'::regnamespace and proname like 'stats_%'$$);
select t.expect_true('funcțiile SECURITY DEFINER noi au search_path gol', $$select count(*) >= 10 and bool_and(proconfig @> array['search_path=""']) from pg_proc where prosecdef and (proname in ('admin_dashboard', 'note_activity') or (pronamespace = 'private'::regnamespace and proname like 'stats_%'))$$);
select t.expect_true('funcția existentă admin_platform_stats are aceeași semnătură', $$select pg_get_function_result('public.admin_platform_stats()'::regprocedure) like 'TABLE(users_total bigint,%generated_at timestamp with time zone)'$$);

:asO
select t.expect_error('O (utilizator obișnuit): admin_dashboard refuzat (42501)', $$select public.admin_dashboard('7d')$$, array['42501']);
select t.expect_error('O: nu poate citi jurnalul de evenimente', $$select * from private.stat_events$$, array['42501']);
select t.expect_error('O: nu poate citi activitatea', $$select * from private.user_activity_days$$, array['42501']);
select t.expect_error('O: nu se poate scoate singur din statistici', $$insert into private.stats_excluded (user_id) values ('f1000000-0000-4000-8000-000000000001')$$, array['42501']);
select t.expect_error('O: nu poate rula eliminarea datelor', $$select private.stats_purge_expired(true)$$, array['42501']);
select t.expect_error('O: nu poate rula completarea inițială', $$select private.stats_backfill()$$, array['42501']);
select t.expect_error('O: nu poate apela funcțiile interne de calcul', $$select private.stats_request_cohort('colaborare', now() - interval '1 day', now())$$, array['42501']);
:asK
select t.expect_error('K (ambele roluri): admin_dashboard refuzat (42501)', $$select public.admin_dashboard('30d')$$, array['42501']);
:asAnon
select t.expect_error('vizitator: admin_dashboard refuzat', $$select public.admin_dashboard('7d')$$, array['42501']);
select t.expect_error('vizitator: note_activity refuzat', $$select public.note_activity()$$, array['42501']);
:asA
select t.expect_error('administrator: perioadă necunoscută (22023)', $$select public.admin_dashboard('1y')$$, array['22023']);
select t.expect_true('administrator: funcția veche admin_platform_stats funcționează în continuare', $$select count(*) = 1 from public.admin_platform_stats()$$);

-- ---------------------------------------------------------------------------
-- 2. Completarea inițială din datele existente (o singură dată, chiar dacă migrarea rulează de două ori)
-- ---------------------------------------------------------------------------
:asAdmin
select t.expect_eq('completare: 4 cereri existente, fiecare o singură dată', $$select count(*)::text from private.stat_events where backfilled and kind = 'cerere_trimisa'$$, '4');
select t.expect_eq('completare: stările curente (1 acceptată, 1 refuzată)', $$select string_agg(kind, ',' order by kind) from private.stat_events where backfilled and kind in ('cerere_acceptata', 'cerere_refuzata', 'cerere_retrasa', 'cerere_inchisa')$$, 'cerere_acceptata,cerere_refuzata');
select t.expect_eq('completare: conexiunea (prima dată) și încheierea ei', $$select string_agg(kind || '@' || ((occurred_at at time zone 'Europe/Bucharest')::date = (now() at time zone 'Europe/Bucharest')::date - case kind when 'conexiune_noua' then 39 else 30 end)::text, ',' order by kind) from private.stat_events where backfilled and kind like 'conexiune_%'$$, 'conexiune_incheiata@true,conexiune_noua@true');
select t.expect_eq('completare: 5 proiecte create', $$select count(*)::text from private.stat_events where backfilled and kind = 'proiect_creat'$$, '5');
select t.expect_true('completare: fără autor (nu contează ca interacțiune) și cu data reală a cererii', $$select bool_and(actor_id is null) and bool_and(occurred_at = (select q.created_at from public.collab_requests q where q.id = ref_id) or kind <> 'cerere_trimisa' or domain <> 'colaborare') from private.stat_events where backfilled$$);
select t.expect_true('completare: fără mesaje sau texte (doar coloanele jurnalului)', $$select array_agg(attname::text order by attnum) = array['id', 'occurred_at', 'domain', 'kind', 'subkind', 'detail', 'ref_id', 'project_id', 'actor_id', 'party_a', 'party_b', 'backfilled'] from pg_attribute where attrelid = 'private.stat_events'::regclass and attnum > 0 and not attisdropped$$);
select t.expect_true('metadate: un singur rând, colectarea activității nu a început', $$select count(*) = 1 and bool_and(activity_started_at is null) from private.stats_meta$$);

-- ---------------------------------------------------------------------------
-- 3. Lista de excludere (din SQL Editor, după email)
-- ---------------------------------------------------------------------------
select t.expect_error('excludere: contul trebuie să existe (PT404)', $$insert into private.stats_excluded (user_id) values ('00000000-0000-4000-8000-000000000000')$$, array['PT404']);
select t.expect_affected('excludere: contul de test automat T, după email', $$insert into private.stats_excluded (user_id, note) select id, 'test automat' from auth.users where email = 't@test.invalid' on conflict (user_id) do nothing$$, 1);
select t.expect_affected('excludere: a doua adăugare nu creează dubluri', $$insert into private.stats_excluded (user_id, note) select id, 'test automat' from auth.users where email = 't@test.invalid' on conflict (user_id) do nothing$$, 0);

-- ---------------------------------------------------------------------------
-- 4. Jurnalul se completează automat la acțiuni
-- ---------------------------------------------------------------------------
-- M cere din nou să se alăture lui P1 (acum o zi); O acceptă după 2 ore → Match-ul încheiat se reactivează.
:byM
insert into public.collab_requests (id, project_id, kind, owner_id, member_id, created_at) values
  ('c4000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000001', 'solicitare', :'O', :'M', fx.day(1));
:byO
update public.collab_requests set status = 'acceptata', responded_at = fx.day(1) + interval '2 hours' where id = 'c4000000-0000-4000-8000-000000000004';
update public.collab_matches set ended_at = null, ended_by = null, matched_at = fx.day(1) + interval '2 hours', request_id = 'c4000000-0000-4000-8000-000000000004'
 where id = 'd1000000-0000-4000-8000-000000000001';
-- O publică ciorna P2.
update public.projects set status = 'published', title = 'Ciornă O', summary = 'Gata.', industry = 'IT & Tech', stage = 'lansat', is_remote = true, looking_for = array['colegi']
 where id = 'a2000000-0000-4000-8000-000000000002';
-- K propune proiectul P3 lui V (acum o zi) și creează o ciornă P6.
:byK
insert into public.invest_requests (id, project_id, kind, owner_id, investor_id, created_at) values
  ('e2000000-0000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000003', 'propunere', :'K', :'V', fx.day(1));
insert into public.projects (id, owner_id, title, created_at) values ('a6000000-0000-4000-8000-000000000006', :'K', 'Ciornă K', fx.day(1));
-- V salvează P1.
:byV
insert into public.saved_projects (user_id, project_id, created_at) values (:'V', 'a1000000-0000-4000-8000-000000000001', fx.day(1));
:asAdmin
select t.expect_eq('jurnal: cererea nouă, cu expeditorul ca autor', $$select string_agg(kind || ':' || (actor_id = 'f2000000-0000-4000-8000-000000000002')::text, ',') from private.stat_events where ref_id = 'c4000000-0000-4000-8000-000000000004' and kind = 'cerere_trimisa'$$, 'cerere_trimisa:true');
select t.expect_eq('jurnal: acceptarea, cu destinatarul ca autor și ora răspunsului', $$select (actor_id = 'f1000000-0000-4000-8000-000000000001' and occurred_at = fx.day(1) + interval '2 hours')::text from private.stat_events where ref_id = 'c4000000-0000-4000-8000-000000000004' and kind = 'cerere_acceptata'$$, 'true');
select t.expect_eq('jurnal: reactivarea folosește aceeași conexiune (fără conexiune nouă)', $$select string_agg(kind, ',' order by occurred_at) from private.stat_events where ref_id = 'd1000000-0000-4000-8000-000000000001'$$, 'conexiune_noua,conexiune_incheiata,conexiune_reactivata');
select t.expect_eq('jurnal: publicarea ciornei', $$select count(*)::text from private.stat_events where kind = 'proiect_publicat' and ref_id = 'a2000000-0000-4000-8000-000000000002' and actor_id = 'f1000000-0000-4000-8000-000000000001'$$, '1');
select t.expect_eq('jurnal: propunerea (subtipul păstrat, fără mesaj)', $$select subkind from private.stat_events where ref_id = 'e2000000-0000-4000-8000-000000000002'$$, 'propunere');
select t.expect_eq('jurnal: proiectul creat și proiectul salvat', $$select string_agg(kind, ',' order by kind) from private.stat_events where not backfilled and kind in ('proiect_creat', 'proiect_salvat')$$, 'proiect_creat,proiect_salvat');

-- ---------------------------------------------------------------------------
-- 5. Activitatea zilnică
-- ---------------------------------------------------------------------------
:asA
select t.expect_eq('înainte de note_activity: colectarea activității nu a început', $$select (j #>> '{users,active,collecting}') || '|' || coalesce(j #>> '{users,active,current}', 'null') || '|' || coalesce(j #>> '{users,active,available_from}', 'null') || '|' || (j #>> '{users,retention,collecting}') from (select public.admin_dashboard('7d') j) q$$, 'false|null|null|false');
select public.note_activity();
:asO
select public.note_activity();
select public.note_activity();
:asM
select public.note_activity();
:asAdmin
select t.expect_eq('note_activity: un rând pe zi și utilizator; administratorul (fără profil) nu este înregistrat', $$select count(*)::text from private.user_activity_days$$, '2');
select t.expect_true('note_activity: ziua curentă (ora României), fără oră', $$select bool_and(day = (now() at time zone 'Europe/Bucharest')::date) from private.user_activity_days$$);
select t.expect_true('note_activity: marchează începutul colectării', $$select activity_started_at is not null from private.stats_meta$$);
:asA
select t.expect_eq('7 zile, colectare abia începută: activii nu au încă valoare și apare data de la care vor exista', $$select coalesce(j #>> '{users,active,current}', 'null') || '|' || (j #>> '{users,active,available_from}') from (select public.admin_dashboard('7d') j) q$$, 'null|' || ((now() at time zone 'Europe/Bucharest')::date + 7)::text);
select t.expect_eq('7 zile, jurnal abia pornit: „au interacționat” și reactivările fără valoare', $$select coalesce(j #>> '{users,interacted,current}', 'null') || '|' || (j #>> '{users,interacted,available_from}') || '|' || coalesce(j #>> '{requests,colaborare,connections,reactivated,current}', 'null') from (select public.admin_dashboard('7d') j) q$$, 'null|' || ((now() at time zone 'Europe/Bucharest')::date + 7)::text || '|null');
select t.expect_eq('tot timpul: activii de la începutul colectării (2), cu data', $$select (j #>> '{users,active,current}') || '|' || (j #>> '{users,active,since}') from (select public.admin_dashboard('all') j) q$$, '2|' || ((now() at time zone 'Europe/Bucharest')::date)::text);
select t.expect_eq('evoluția conexiunilor active: fără valori înainte de pornirea jurnalului', $$select coalesce(j #>> '{series,0,colaborare,connections_active}', 'null') || '|' || (j #>> '{series,6,colaborare,connections_active}') from (select public.admin_dashboard('7d') j) q$$, 'null|1');
select t.expect_eq('retenția: fără utilizatori eligibili încă', $$select (j #>> '{users,retention,d7,eligible}') || '|' || (j #>> '{users,retention,d30,eligible}') from (select public.admin_dashboard('7d') j) q$$, '0|0');

-- Pentru valorile de mai jos: colectarea începută acum 40 de zile (simulare) și activitate din trecut.
:asAdmin
update private.stats_meta set events_started_at = fx.day(40), activity_started_at = fx.day(40);
insert into private.user_activity_days (user_id, day) values
  (:'K', (now() at time zone 'Europe/Bucharest')::date - 3),
  (:'W', (now() at time zone 'Europe/Bucharest')::date - 10),
  (:'M', (now() at time zone 'Europe/Bucharest')::date - 25),
  (:'T', (now() at time zone 'Europe/Bucharest')::date - 1);

-- ---------------------------------------------------------------------------
-- 6. Valori: ultimele 7 zile
-- ---------------------------------------------------------------------------
:asA
create temp table d7 as select public.admin_dashboard('7d') as j;
select t.expect_eq('7z: perioada și cea anterioară', $$select (j #>> '{window,start}') || '..' || (j #>> '{window,end}') || '|' || (j #>> '{previous_window,start}') || '..' || (j #>> '{previous_window,end}') || '|' || (j ->> 'granularity') from d7$$,
  ((now() at time zone 'Europe/Bucharest')::date - 6)::text || '..' || ((now() at time zone 'Europe/Bucharest')::date)::text || '|' || ((now() at time zone 'Europe/Bucharest')::date - 13)::text || '..' || ((now() at time zone 'Europe/Bucharest')::date - 7)::text || '|day');
select t.expect_eq('utilizatori acum: 5 (O, M, V, W, K); fără T (exclus), U (neconfirmat) și administrator', $$select j #>> '{users,now,total}' from d7$$, '5');
select t.expect_eq('utilizatori acum: 3 Creatori, 3 Investitori, 1 cu ambele roluri', $$select concat_ws('|', j #>> '{users,now,creators}', j #>> '{users,now,investors}', j #>> '{users,now,both}') from d7$$, '3|3|1');
select t.expect_eq('neconfirmați afișați separat: 1', $$select j #>> '{users,now,unconfirmed}' from d7$$, '1');
select t.expect_eq('Investitori care acceptă propuneri: 1', $$select j #>> '{users,now,open_to_proposals}' from d7$$, '1');
select t.expect_eq('conturi excluse: 1', $$select j ->> 'excluded_accounts' from d7$$, '1');
select t.expect_eq('7z: utilizatori noi 1 (K), perioada anterioară 0', $$select concat_ws('|', j #>> '{users,new,current}', j #>> '{users,new,previous}') from d7$$, '1|0');
select t.expect_eq('7z: activi 3 (O, M azi; K acum 3 zile; T exclus), anterior 1 (W)', $$select concat_ws('|', j #>> '{users,active,current}', j #>> '{users,active,previous}') from d7$$, '3|1');
select t.expect_eq('7z: au interacționat 4 (M a trimis, O a acceptat și publicat, K a propus și creat, V a salvat), anterior 0', $$select concat_ws('|', j #>> '{users,interacted,current}', j #>> '{users,interacted,previous}') from d7$$, '4|0');
select t.expect_eq('activare Creatori: 2 din 3 („dezvolt un proiect”: O, M, K; au publicat: O, K)', $$select concat_ws('|', j #>> '{users,activation,creators,activated}', j #>> '{users,activation,creators,eligible}') from d7$$, '2|3');
select t.expect_eq('activare Investitori: 1 din 3 (V și-a arătat interesul)', $$select concat_ws('|', j #>> '{users,activation,investors,activated}', j #>> '{users,activation,investors,eligible}') from d7$$, '1|3');
select t.expect_eq('retenție 7 zile: W eligibil și revenit', $$select concat_ws('|', j #>> '{users,retention,d7,retained}', j #>> '{users,retention,d7,eligible}') from d7$$, '1|1');
select t.expect_eq('retenție 30 de zile: M revenit, V nu (2 eligibili)', $$select concat_ws('|', j #>> '{users,retention,d30,retained}', j #>> '{users,retention,d30,eligible}') from d7$$, '1|2');
select t.expect_eq('proiecte acum: 5 = 4 publicate + 1 ciornă (fără proiectul contului de test)', $$select concat_ws('|', j #>> '{projects,now,total}', j #>> '{projects,now,published}', j #>> '{projects,now,draft}') from d7$$, '5|4|1');
select t.expect_eq('proiecte publicate care caută investiție / colegi / parteneri (un proiect poate fi în mai multe)', $$select concat_ws('|', j #>> '{projects,now,seeking,investitie}', j #>> '{projects,now,seeking,colegi}', j #>> '{projects,now,seeking,parteneri}') from d7$$, '1|2|1');
select t.expect_eq('distribuția pe industrii (descrescător)', $$select string_agg((x ->> 'name') || '=' || (x ->> 'count'), ',') from d7, jsonb_array_elements(j #> '{projects,now,industries}') x$$, 'IT & Tech=2,Agricultură=1,Servicii=1');
select t.expect_eq('distribuția pe stadii', $$select concat_ws('|', j #>> '{projects,now,stages,idee}', j #>> '{projects,now,stages,in_dezvoltare}', j #>> '{projects,now,stages,lansat}') from d7$$, '1|1|2');
select t.expect_eq('proiecte publicate care au primit cel puțin o cerere: 2 (P1, P3)', $$select j #>> '{projects,now,with_incoming_request}' from d7$$, '2');
select t.expect_eq('proiecte care caută investiție, cu oferta completă: 1 din 1', $$select concat_ws('|', j #>> '{projects,now,investment_offer,complete}', j #>> '{projects,now,investment_offer,seeking}') from d7$$, '1|1');
select t.expect_eq('salvări: 1', $$select j #>> '{projects,now,saved}' from d7$$, '1');
select t.expect_eq('7z: proiecte create 3 (P2, P3, P6; inclusiv ciornele), anterior 0', $$select concat_ws('|', j #>> '{projects,created,current}', j #>> '{projects,created,previous}') from d7$$, '3|0');
select t.expect_eq('7z colaborări: 1 trimisă, 1 acceptată, 0 refuzate (cererea contului de test exclusă)', $$select concat_ws('|', j #>> '{requests,colaborare,period,sent}', j #>> '{requests,colaborare,period,accepted}', j #>> '{requests,colaborare,period,refused}', j #>> '{requests,colaborare,period,pending}') from d7$$, '1|1|0|0');
select t.expect_eq('7z colaborări: timp median de răspuns 2 ore', $$select j #>> '{requests,colaborare,period,median_response_hours}' from d7$$, '2.0');
select t.expect_eq('colaborări acum: 1 în așteptare, 1 de peste 14 zile', $$select concat_ws('|', j #>> '{requests,colaborare,now,pending}', j #>> '{requests,colaborare,now,pending_over_14_days}') from d7$$, '1|1');
select t.expect_eq('conexiuni între Creatori acum: 1 total, 1 activă (reactivată), 0 încheiate', $$select concat_ws('|', j #>> '{requests,colaborare,connections,now,total}', j #>> '{requests,colaborare,connections,now,active}', j #>> '{requests,colaborare,connections,now,ended}') from d7$$, '1|1|0');
select t.expect_eq('7z: 0 conexiuni noi, 1 reactivare (numărată separat)', $$select concat_ws('|', j #>> '{requests,colaborare,connections,new,current}', j #>> '{requests,colaborare,connections,reactivated,current}', j #>> '{requests,colaborare,connections,reactivated,previous}') from d7$$, '0|1|0');
select t.expect_eq('7z investiții: 2 trimise, 1 în așteptare, 1 refuzată, 0 acceptate', $$select concat_ws('|', j #>> '{requests,investitie,period,sent}', j #>> '{requests,investitie,period,pending}', j #>> '{requests,investitie,period,refused}', j #>> '{requests,investitie,period,accepted}', j #>> '{requests,investitie,period,responded}') from d7$$, '2|1|1|0|1');
select t.expect_eq('7z investiții: timp median de răspuns 24 de ore', $$select j #>> '{requests,investitie,period,median_response_hours}' from d7$$, '24.0');
select t.expect_eq('conexiuni cu Investitori: 0', $$select j #>> '{requests,investitie,connections,now,total}' from d7$$, '0');
select t.expect_eq('fără răspunsuri: timp median null (nu 0)', $$select coalesce(j #>> '{requests,colaborare,previous,median_response_hours}', 'null') || '|' || (j #>> '{requests,colaborare,previous,sent}') from d7$$, 'null|0');
select t.expect_eq('grafic 7z: 7 zile; 1 utilizator nou; 5 utilizatori la final; 2 activi azi', $$select concat_ws('|', jsonb_array_length(j -> 'series'), (select sum((x ->> 'users_new')::int) from jsonb_array_elements(j -> 'series') x), j #>> '{series,6,users_total}', j #>> '{series,6,users_active}') from d7$$, '7|1|5|2');
select t.expect_eq('grafic 7z: cereri de investiție trimise 2; conexiuni active la final 1', $$select concat_ws('|', (select sum((x #>> '{investitie,requests_sent}')::int) from jsonb_array_elements(j -> 'series') x), j #>> '{series,6,colaborare,connections_active}') from d7$$, '2|1');

-- ---------------------------------------------------------------------------
-- 7. Valori: 30 de zile, 90 de zile, tot timpul
-- ---------------------------------------------------------------------------
create temp table d30 as select public.admin_dashboard('30d') as j;
select t.expect_eq('30z: utilizatori noi 2 (W, K), anterior 1 (V)', $$select concat_ws('|', j #>> '{users,new,current}', j #>> '{users,new,previous}') from d30$$, '2|1');
select t.expect_eq('30z: activi 4 (O, M, K, W); perioada anterioară dinaintea colectării → null', $$select concat_ws('|', j #>> '{users,active,current}', coalesce(j #>> '{users,active,previous}', 'null')) from d30$$, '4|null');
select t.expect_eq('30z: au interacționat 4; anterior null (înainte de pornirea jurnalului)', $$select concat_ws('|', j #>> '{users,interacted,current}', coalesce(j #>> '{users,interacted,previous}', 'null')) from d30$$, '4|null');
select t.expect_eq('30z colaborări: 2 trimise (1 acceptată, 1 în așteptare); anterior 1 trimisă și acceptată', $$select concat_ws('|', j #>> '{requests,colaborare,period,sent}', j #>> '{requests,colaborare,period,accepted}', j #>> '{requests,colaborare,period,pending}', j #>> '{requests,colaborare,previous,sent}', j #>> '{requests,colaborare,previous,accepted}') from d30$$, '2|1|1|1|1');
select t.expect_eq('30z: conexiuni noi 0, anterior 1 (prima dată, acum 39 de zile)', $$select concat_ws('|', j #>> '{requests,colaborare,connections,new,current}', j #>> '{requests,colaborare,connections,new,previous}') from d30$$, '0|1');
select t.expect_eq('grafic 30z: 30 de zile, 2 utilizatori noi', $$select concat_ws('|', jsonb_array_length(j -> 'series'), (select sum((x ->> 'users_new')::int) from jsonb_array_elements(j -> 'series') x)) from d30$$, '30|2');
create temp table d90 as select public.admin_dashboard('90d') as j;
select t.expect_true('grafic 90z: pe săptămâni (13–14 puncte), de la prima la ultima zi a perioadei', $$select j ->> 'granularity' = 'week' and jsonb_array_length(j -> 'series') between 13 and 14
  and j #>> '{series,0,start}' = ((now() at time zone 'Europe/Bucharest')::date - 89)::text and j #>> '{series,-1,end}' = ((now() at time zone 'Europe/Bucharest')::date)::text from d90$$);
select t.expect_eq('grafic 90z: conexiunile active nu au valori înainte de pornirea jurnalului, dar au la final', $$select coalesce(j #>> '{series,0,colaborare,connections_active}', 'null') || '|' || (j #>> '{series,-1,colaborare,connections_active}') from d90$$, 'null|1');
select t.expect_eq('grafic 90z: totalul conexiunilor (distincte) crește de la 0 la 1', $$select (j #>> '{series,0,colaborare,connections_total}') || '|' || (j #>> '{series,-1,colaborare,connections_total}') from d90$$, '0|1');
create temp table dall as select public.admin_dashboard('all') as j;
select t.expect_eq('tot timpul: fără perioadă anterioară și fără comparații', $$select coalesce(j ->> 'previous_window', 'null') || '|' || coalesce(j #>> '{users,new,previous}', 'null') || '|' || coalesce(j #>> '{requests,colaborare,previous}', 'null') from dall$$, 'null|null|null');
select t.expect_eq('tot timpul: de la prima înregistrare (acum 100 de zile); 5 utilizatori noi; 5 proiecte create', $$select concat_ws('|', j #>> '{window,start}', j #>> '{users,new,current}', j #>> '{projects,created,current}') from dall$$, ((now() at time zone 'Europe/Bucharest')::date - 100)::text || '|5|5');
select t.expect_eq('tot timpul: 3 cereri de colaborare (fără cea a contului de test), 1 conexiune', $$select concat_ws('|', j #>> '{requests,colaborare,period,sent}', j #>> '{requests,colaborare,connections,new,current}') from dall$$, '3|1');

-- Confidențialitate: doar agregate.
select t.expect_true('rezultatul nu conține identificatori, emailuri, titluri, mesaje sau oferte', $$select bool_and(j::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-' and j::text not like '%@%' and j::text not like '%Studio%' and j::text not like '%Livada%' and j::text not like '%Utilaje%' and j::text not like '%Olga%') from (select j from d7 union all select j from d30 union all select j from d90 union all select j from dall) q$$);
select t.expect_eq('structura rezultatului: secțiunile fixe', $$select string_agg(k, ',' order by k) from d7, jsonb_object_keys(j) k$$, 'collection,excluded_accounts,generated_at,granularity,period,previous_window,projects,requests,series,timezone,users,version,window');

-- Excluderea este reversibilă: fără T în listă, contul și activitatea lui contează din nou.
:asAdmin
delete from private.stats_excluded where user_id = :'T';
:asA
select t.expect_eq('fără excludere: T numărat din nou (6 utilizatori, 4 activi în 7 zile, 2 cereri de colaborare)', $$select concat_ws('|', j #>> '{users,now,total}', j #>> '{users,active,current}', j #>> '{requests,colaborare,period,sent}') from (select public.admin_dashboard('7d') j) q$$, '6|4|2');
:asAdmin
insert into private.stats_excluded (user_id, note) values (:'T', 'test automat');

-- Un cont confirmat ulterior intră în statistici.
update auth.users set email_confirmed_at = now() where id = :'U';
:asA
select t.expect_eq('după confirmarea emailului: 6 utilizatori, 0 neconfirmați', $$select concat_ws('|', j #>> '{users,now,total}', j #>> '{users,now,unconfirmed}') from (select public.admin_dashboard('7d') j) q$$, '6|0');
:asAdmin
update auth.users set email_confirmed_at = null where id = :'U';

-- ---------------------------------------------------------------------------
-- 8. Ștergerea unui cont
-- ---------------------------------------------------------------------------
insert into private.user_activity_days (user_id, day) values (:'V', (now() at time zone 'Europe/Bucharest')::date - 2);
delete from auth.users where id = :'V';
select t.expect_eq('cont șters: niciun identificator al lui rămas în jurnal', $$select count(*)::text from private.stat_events where 'f3000000-0000-4000-8000-000000000003' in (actor_id, party_a, party_b)$$, '0');
select t.expect_eq('cont șters: activitatea lui este ștearsă', $$select count(*)::text from private.user_activity_days where user_id = 'f3000000-0000-4000-8000-000000000003'$$, '0');
select t.expect_eq('cont șters: propunerea în așteptare apare ca închisă (cont șters)', $$select kind || ':' || detail from private.stat_events where ref_id = 'e2000000-0000-4000-8000-000000000002' and kind <> 'cerere_trimisa'$$, 'cerere_inchisa:cont_sters');
:asA
select t.expect_eq('după ștergere: istoricul cererilor rămâne (2 trimise: 1 refuzată, 1 închisă automat — cont șters)', $$select concat_ws('|', j #>> '{requests,investitie,period,sent}', j #>> '{requests,investitie,period,refused}', j #>> '{requests,investitie,period,closed}', j #>> '{requests,investitie,period,closed_account_deleted}', j #>> '{requests,investitie,period,pending}') from (select public.admin_dashboard('7d') j) q$$, '2|1|1|1|0');
select t.expect_eq('după ștergere: 4 utilizatori, 0 salvări', $$select concat_ws('|', j #>> '{users,now,total}', j #>> '{projects,now,saved}') from (select public.admin_dashboard('7d') j) q$$, '4|0');
:asAdmin
delete from auth.users where id = :'T';
select t.expect_eq('cont de test șters: evenimentele lui sunt șterse, iar rândul din lista de excludere dispare', $$select (select count(*) from private.stat_events where 'f6000000-0000-4000-8000-000000000006' in (actor_id, party_a, party_b))::text || '|' || (select count(*) from private.stats_excluded)::text$$, '0|0');

-- ---------------------------------------------------------------------------
-- 9. Eliminarea datelor expirate (13 luni)
-- ---------------------------------------------------------------------------
insert into private.stats_excluded (user_id, note) values (:'W', 'test temporar');
insert into private.user_activity_days (user_id, day) values (:'O', (now() at time zone 'Europe/Bucharest')::date - 400);
insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a) values
  (fx.day(400), 'proiect', 'proiect_creat', gen_random_uuid(), gen_random_uuid(), :'O', :'O'),
  (fx.day(400), 'proiect', 'proiect_creat', gen_random_uuid(), gen_random_uuid(), :'W', :'W');
select private.stats_purge_expired(true);
select t.expect_eq('eliminare: activitatea mai veche de 13 luni este ștearsă; cea recentă rămâne', $$select (select count(*) from private.user_activity_days where day < (now() at time zone 'Europe/Bucharest')::date - 395)::text || '|' || (select count(*) > 0 from private.user_activity_days)::text$$, '0|true');
select t.expect_eq('eliminare: evenimentele vechi rămân doar ca număr (fără identificatori de persoană)', $$select count(*)::text || '|' || bool_and(actor_id is null and party_a is null and party_b is null)::text from private.stat_events where occurred_at < fx.day(395)$$, '1|true');
select t.expect_eq('eliminare: evenimentele vechi ale conturilor excluse sunt șterse', $$select count(*)::text from private.stat_events where 'f4000000-0000-4000-8000-000000000004' in (actor_id, party_a, party_b) and occurred_at < fx.day(395)$$, '0');
select t.expect_true('eliminare: evenimentele recente își păstrează identificatorii', $$select count(*) > 0 from private.stat_events where occurred_at > fx.day(30) and party_a is not null$$);
insert into private.user_activity_days (user_id, day) values (:'O', (now() at time zone 'Europe/Bucharest')::date - 401);
select private.stats_purge_expired();
select t.expect_eq('eliminarea automată rulează cel mult o dată pe zi', $$select count(*)::text from private.user_activity_days where day = (now() at time zone 'Europe/Bucharest')::date - 401$$, '1');
update private.stats_meta set last_purge_on = (now() at time zone 'Europe/Bucharest')::date - 1;
:asO
select public.note_activity();
:asAdmin
select t.expect_eq('a doua zi, note_activity pornește eliminarea automat', $$select count(*)::text from private.user_activity_days where day < (now() at time zone 'Europe/Bucharest')::date - 395$$, '0');
delete from private.stats_excluded where user_id = :'W';

-- ---------------------------------------------------------------------------
-- 10. Interogarea de verificare din docs/etapa-9-1-statistici.md
-- ---------------------------------------------------------------------------
select t.expect_true('interogarea de verificare dă 4 | true | 2 | true | 8 | 1', $$select row(q.*)::text = '(4,t,2,t,8,1)' from (
  select
    (select count(*) from pg_tables where schemaname = 'private'
       and tablename in ('stats_meta', 'stats_excluded', 'user_activity_days', 'stat_events') and rowsecurity) as tabele_rls,
    (select bool_and(not has_table_privilege(r, 'private.' || tb, op)) from unnest(array['anon', 'authenticated']) r,
       unnest(array['stats_meta', 'stats_excluded', 'user_activity_days', 'stat_events']) tb,
       unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) op) as fara_acces_direct,
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('admin_dashboard', 'note_activity')) as functii,
    (select bool_and(not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('admin_dashboard', 'note_activity')) as vizitatori_fara_acces,
    (select count(*) from pg_trigger where not tgisinternal and tgname in ('stats_excluded_check', 'stats_on_request', 'stats_on_match',
       'stats_on_project', 'stats_on_saved_project', 'stats_on_profile_delete')) as triggere,
    (select count(*) from private.stats_meta) as metadate
) q$$);

select t.expect_true('verificarea completării inițiale din ghid dă 0 | 0 | 0 | 0 | 0', $$select row(q.*)::text = '(0,0,0,0,0)' from (
  select
    (select count(*) from public.collab_requests q where not exists (select 1 from private.stat_events e where e.ref_id = q.id and e.kind = 'cerere_trimisa'))
    + (select count(*) from public.invest_requests q where not exists (select 1 from private.stat_events e where e.ref_id = q.id and e.kind = 'cerere_trimisa')) as cereri_fara_eveniment,
    (select count(*) from public.collab_matches m where not exists (select 1 from private.stat_events e where e.ref_id = m.id and e.kind = 'conexiune_noua'))
    + (select count(*) from public.invest_matches m where not exists (select 1 from private.stat_events e where e.ref_id = m.id and e.kind = 'conexiune_noua')) as conexiuni_fara_eveniment,
    (select count(*) from public.projects p where not exists (select 1 from private.stat_events e where e.ref_id = p.id and e.kind = 'proiect_creat')) as proiecte_fara_eveniment,
    (select count(*) from (select ref_id from private.stat_events where kind in ('cerere_trimisa', 'conexiune_noua', 'proiect_creat')
       group by ref_id, kind having count(*) > 1) d) as dubluri,
    (select count(*) from private.stat_events where backfilled and actor_id is not null) as autori_in_completare
) q$$);

\ir result.sql
