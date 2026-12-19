-- Etapa 9.1-A · Statistici extinse pentru panoul de administrare (doar baza de date).
--
-- Se aplică pe buildit-dev DUPĂ 20261230000000_admin_panel.sql. Nu rescrie migrările aplicate, nu modifică
-- datele existente ale utilizatorilor și nu schimbă funcțiile existente (admin_platform_stats rămâne neschimbată).
-- Poate fi rulată de mai multe ori.
--
-- Decizii aprobate (19 decembrie 2026):
--   * Totul rămâne EXCLUSIV pentru administrator: tabelele noi stau în schema private (neexpusă prin API, RLS activ,
--     fără politici, fără drepturi pentru anon/authenticated); singura funcție de citire, admin_dashboard, refuză
--     (42501) orice cont care nu este în private.admins. Rezultatul conține doar agregate: fără identificatori,
--     nume, emailuri, mesaje, documente, sume sau date financiare private.
--   * Utilizator activ = a folosit aplicația autentificat în cel puțin o zi din perioadă (private.user_activity_days:
--     doar utilizatorul și ziua, fără oră, IP sau dispozitiv; scris de note_activity, apelată de aplicație).
--     Indicator secundar: „au interacționat” = au făcut cel puțin o acțiune concretă (jurnalul de evenimente).
--   * Conturile folosite exclusiv de testele automate se exclud printr-o listă configurabilă din SQL Editor
--     (private.stats_excluded), inclusiv activitatea și evenimentele lor. Excluderea se aplică la citire, deci este
--     reversibilă. Administratorii nu au profil și nu sunt numărați.
--   * Conturile cu email neconfirmat sunt excluse din statisticile principale și numărate separat.
--   * Activitatea zilnică se păstrează 13 luni. Evenimentele mai vechi de 13 luni își pierd identificatorii
--     (rămân doar ca număr). Eliminarea rulează automat cel mult o dată pe zi (la note_activity și admin_dashboard)
--     și poate fi pornită manual: select private.stats_purge_expired();
--   * Jurnalul de evenimente (private.stat_events) păstrează istoricul cererilor și al conexiunilor după ștergerea
--     proiectelor sau a conturilor. La pornire este completat din datele existente (stările curente, marcate
--     backfilled = true). Ce nu poate fi reconstituit (activitatea, reactivările și evoluția conexiunilor active
--     dinainte de această migrare) NU este estimat: admin_dashboard întoarce null și data de la care valoarea există.

begin;

-- ---------------------------------------------------------------------------
-- 1. Metadate: momentul de la care există datele noi
-- ---------------------------------------------------------------------------
create table if not exists private.stats_meta (
  id boolean primary key default true constraint stats_meta_single check (id),
  events_started_at timestamptz not null default now(),   -- jurnalul de evenimente (aplicarea migrării)
  activity_started_at timestamptz,                        -- primul apel note_activity (aplicația nouă)
  last_purge_on date
);
comment on table private.stats_meta is 'Etapa 9.1: un singur rând. De când există jurnalul de evenimente și activitatea zilnică.';

-- ---------------------------------------------------------------------------
-- 2. Conturi excluse din statistici (doar din SQL Editor)
-- ---------------------------------------------------------------------------
-- Fără cheie străină: rândul se șterge odată cu profilul (private.stats_on_profile_delete), după ce evenimentele
-- contului au fost șterse. Existența contului este verificată la adăugare.
create table if not exists private.stats_excluded (
  user_id uuid primary key,
  added_at timestamptz not null default now(),
  note text not null default '' constraint stats_excluded_note_length check (char_length(note) <= 200)
);
comment on table private.stats_excluded is 'Conturi folosite exclusiv de testele automate. Excluse din toate statisticile (inclusiv activitate și evenimente).';

create or replace function private.stats_excluded_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from auth.users u where u.id = new.user_id) then
    raise exception 'Contul nu există.' using errcode = 'PT404';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Activitate zilnică (utilizator activ)
-- ---------------------------------------------------------------------------
create table if not exists private.user_activity_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
comment on table private.user_activity_days is 'O zi în care utilizatorul a folosit aplicația autentificat. Fără oră, IP sau dispozitiv. Păstrare: 13 luni.';
create index if not exists user_activity_days_day on private.user_activity_days (day);

-- ---------------------------------------------------------------------------
-- 4. Jurnal de evenimente (fără conținut)
-- ---------------------------------------------------------------------------
-- Identificatori păstrați și de ce:
--   ref_id     — cererea / conexiunea / proiectul: leagă stările aceleiași cereri sau conexiuni (fără dubluri);
--   project_id — proiectul cererii: „proiecte care au primit cel puțin o cerere”;
--   party_a    — proprietarul proiectului; party_b — membrul sau investitorul: excluderea conturilor de test
--                și rata de activare a Investitorilor;
--   actor_id   — cine a făcut acțiunea (null pentru închideri automate): „au interacționat”.
-- Nu se păstrează mesaje, titluri, sume sau texte. Fără chei străine, ca istoricul să rămână după ștergeri.
-- La ștergerea unui cont: identificatorii lui devin null (evenimentele rămân ca număr); pentru un cont exclus,
-- evenimentele lui se șterg. După 13 luni, toți identificatorii de persoană devin null.
create table if not exists private.stat_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  domain text not null constraint stat_events_domain check (domain in ('colaborare', 'investitie', 'proiect')),
  kind text not null constraint stat_events_kind check (kind in (
    'cerere_trimisa', 'cerere_acceptata', 'cerere_refuzata', 'cerere_retrasa', 'cerere_inchisa',
    'conexiune_noua', 'conexiune_reactivata', 'conexiune_incheiata',
    'proiect_creat', 'proiect_publicat', 'proiect_retras', 'proiect_salvat')),
  subkind text constraint stat_events_subkind check (subkind is null or subkind in ('invitatie', 'solicitare', 'interes', 'propunere')),
  detail text constraint stat_events_detail check (detail is null or detail in ('proiect_indisponibil', 'persoana_indisponibila', 'cont_sters')),
  ref_id uuid,
  project_id uuid,
  actor_id uuid,
  party_a uuid,
  party_b uuid,
  backfilled boolean not null default false
);
comment on table private.stat_events is 'Etapa 9.1: evenimente pentru statistici agregate. Fără conținut. backfilled = reconstituit din datele existente la pornire.';
create index if not exists stat_events_occurred on private.stat_events (occurred_at);
create index if not exists stat_events_ref on private.stat_events (ref_id, occurred_at desc);
create index if not exists stat_events_kind on private.stat_events (domain, kind, occurred_at);

-- ---------------------------------------------------------------------------
-- 5. Acces: niciun drept prin API
-- ---------------------------------------------------------------------------
alter table private.stats_meta enable row level security;
alter table private.stats_excluded enable row level security;
alter table private.user_activity_days enable row level security;
alter table private.stat_events enable row level security;
revoke all on table private.stats_meta, private.stats_excluded, private.user_activity_days, private.stat_events
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Funcții interne
-- ---------------------------------------------------------------------------
create or replace function private.stats_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Europe/Bucharest')::date
$$;

-- Începutul unei zile calendaristice (ora României) ca moment exact.
create or replace function private.stats_day_start(p_day date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select p_day::timestamp at time zone 'Europe/Bucharest'
$$;

-- Cont exclus din statistici: listă de excludere sau administrator.
create or replace function private.stats_is_excluded(p_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_user is not null and (
    exists (select 1 from private.stats_excluded e where e.user_id = p_user)
    or exists (select 1 from private.admins a where a.user_id = p_user))
$$;

-- Evenimentele care intră în statistici (fără cele ale conturilor excluse).
create or replace function private.stats_events()
returns setof private.stat_events
language sql
stable
set search_path = ''
as $$
  select e.* from private.stat_events e
   where not private.stats_is_excluded(e.actor_id)
     and not private.stats_is_excluded(e.party_a)
     and not private.stats_is_excluded(e.party_b)
$$;

-- Utilizatorii numărați: au profil, email confirmat, nu sunt excluși (administratorii nu au profil).
create or replace function private.stats_users()
returns table (id uuid, created_at timestamptz, is_creator boolean, is_investor boolean, wants_to_develop boolean, open_to_proposals boolean)
language sql
stable
set search_path = ''
as $$
  select p.id, p.created_at,
         exists (select 1 from public.profile_roles r where r.user_id = p.id and r.role = 'creator'),
         exists (select 1 from public.profile_roles r where r.user_id = p.id and r.role = 'investor'),
         p.wants_to_develop, p.open_to_proposals
    from public.profiles p
    join auth.users u on u.id = p.id
   where u.email_confirmed_at is not null
     and not private.stats_is_excluded(p.id)
$$;

-- Eliminarea datelor expirate (13 luni), cel mult o dată pe zi. Poate fi rulată și manual din SQL Editor.
create or replace function private.stats_purge_expired(p_force boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.stats_today();
  v_limit date := (private.stats_today() - interval '13 months')::date;
begin
  update private.stats_meta m set last_purge_on = v_today
   where m.id and (p_force or m.last_purge_on is null or m.last_purge_on < v_today);
  if not found then
    return;
  end if;
  delete from private.user_activity_days a where a.day < v_limit;
  -- Evenimentele vechi ale conturilor excluse se șterg (altfel, fără identificatori, n-ar mai putea fi excluse).
  delete from private.stat_events e
   where e.occurred_at < private.stats_day_start(v_limit)
     and (private.stats_is_excluded(e.actor_id) or private.stats_is_excluded(e.party_a) or private.stats_is_excluded(e.party_b));
  update private.stat_events e set actor_id = null, party_a = null, party_b = null
   where e.occurred_at < private.stats_day_start(v_limit)
     and (e.actor_id is not null or e.party_a is not null or e.party_b is not null);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Triggere care completează jurnalul
-- ---------------------------------------------------------------------------
-- Cereri (ambele tabele; câmpurile diferite sunt citite prin jsonb).
create or replace function private.stats_on_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_domain text := case when tg_table_name = 'collab_requests' then 'colaborare' else 'investitie' end;
  v_party_b uuid := coalesce(v_row ->> 'member_id', v_row ->> 'investor_id')::uuid;
begin
  if tg_op = 'INSERT' then
    insert into private.stat_events (occurred_at, domain, kind, subkind, ref_id, project_id, actor_id, party_a, party_b)
    values (new.created_at, v_domain, 'cerere_trimisa', new.kind, new.id, new.project_id, new.sender_id, new.owner_id, v_party_b);
  end if;
  if new.status <> 'in_asteptare' and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    insert into private.stat_events (occurred_at, domain, kind, subkind, detail, ref_id, project_id, actor_id, party_a, party_b)
    values (coalesce(new.responded_at, now()), v_domain, 'cerere_' || new.status, new.kind,
            case when new.status = 'inchisa' then new.close_reason end, new.id, new.project_id,
            case when new.status = 'inchisa' then null else auth.uid() end, new.owner_id, v_party_b);
  end if;
  return null;
end;
$$;

-- Conexiuni (Match-uri): nouă, încheiată, reactivată (același rând).
create or replace function private.stats_on_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_domain text := case when tg_table_name = 'collab_matches' then 'colaborare' else 'investitie' end;
  v_party_b uuid := coalesce(v_row ->> 'member_id', v_row ->> 'investor_id')::uuid;
begin
  if tg_op = 'INSERT' then
    insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a, party_b)
    values (new.first_matched_at, v_domain, 'conexiune_noua', new.id, new.project_id, auth.uid(), new.owner_id, v_party_b);
    if new.ended_at is not null then
      insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a, party_b)
      values (new.ended_at, v_domain, 'conexiune_incheiata', new.id, new.project_id, new.ended_by, new.owner_id, v_party_b);
    end if;
  elsif old.ended_at is null and new.ended_at is not null then
    insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a, party_b)
    values (new.ended_at, v_domain, 'conexiune_incheiata', new.id, new.project_id, new.ended_by, new.owner_id, v_party_b);
  elsif old.ended_at is not null and new.ended_at is null then
    insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a, party_b)
    values (new.matched_at, v_domain, 'conexiune_reactivata', new.id, new.project_id, auth.uid(), new.owner_id, v_party_b);
  end if;
  return null;
end;
$$;

-- Proiecte: creat, publicat, retras.
create or replace function private.stats_on_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a)
    values (new.created_at, 'proiect', 'proiect_creat', new.id, new.id, auth.uid(), new.owner_id);
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a)
    values (coalesce(new.published_at, now()), 'proiect', 'proiect_publicat', new.id, new.id, auth.uid(), new.owner_id);
  elsif tg_op = 'UPDATE' and new.status = 'draft' and old.status = 'published' then
    insert into private.stat_events (domain, kind, ref_id, project_id, actor_id, party_a)
    values ('proiect', 'proiect_retras', new.id, new.id, auth.uid(), new.owner_id);
  end if;
  return null;
end;
$$;

-- Proiect salvat de un Investitor (acțiune concretă).
create or replace function private.stats_on_saved_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, actor_id, party_a, party_b)
  select new.created_at, 'proiect', 'proiect_salvat', new.project_id, new.project_id, new.user_id, p.owner_id, new.user_id
    from public.projects p where p.id = new.project_id;
  return null;
end;
$$;

-- Ștergerea unui cont: cererile în așteptare și conexiunile active dispar odată cu el, deci le închidem în jurnal;
-- apoi identificatorii contului devin null (sau, pentru un cont exclus, evenimentele lui se șterg).
create or replace function private.stats_on_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from private.stats_excluded e where e.user_id = old.id) then
    delete from private.stat_events e where old.id in (e.actor_id, e.party_a, e.party_b);
    delete from private.stats_excluded e where e.user_id = old.id;
    return old;
  end if;
  insert into private.stat_events (domain, kind, subkind, detail, ref_id, project_id, party_a, party_b)
  select 'colaborare', 'cerere_inchisa', q.kind, 'cont_sters', q.id, q.project_id, q.owner_id, q.member_id
    from public.collab_requests q where q.status = 'in_asteptare' and old.id in (q.owner_id, q.member_id)
  union all
  select 'investitie', 'cerere_inchisa', q.kind, 'cont_sters', q.id, q.project_id, q.owner_id, q.investor_id
    from public.invest_requests q where q.status = 'in_asteptare' and old.id in (q.owner_id, q.investor_id);
  insert into private.stat_events (domain, kind, detail, ref_id, project_id, party_a, party_b)
  select 'colaborare', 'conexiune_incheiata', 'cont_sters', m.id, m.project_id, m.owner_id, m.member_id
    from public.collab_matches m where m.ended_at is null and old.id in (m.owner_id, m.member_id)
  union all
  select 'investitie', 'conexiune_incheiata', 'cont_sters', m.id, m.project_id, m.owner_id, m.investor_id
    from public.invest_matches m where m.ended_at is null and old.id in (m.owner_id, m.investor_id);
  update private.stat_events e
     set actor_id = nullif(e.actor_id, old.id), party_a = nullif(e.party_a, old.id), party_b = nullif(e.party_b, old.id)
   where old.id in (e.actor_id, e.party_a, e.party_b);
  return old;
end;
$$;

-- Completarea inițială din datele existente (o singură dată, la prima aplicare). Doar stări cunoscute:
-- cererea și starea ei curentă, conexiunea (prima dată) și încheierea ei, crearea proiectului.
create or replace function private.stats_backfill()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.stat_events (occurred_at, domain, kind, subkind, ref_id, project_id, party_a, party_b, backfilled)
  select q.created_at, 'colaborare', 'cerere_trimisa', q.kind, q.id, q.project_id, q.owner_id, q.member_id, true from public.collab_requests q
  union all
  select q.created_at, 'investitie', 'cerere_trimisa', q.kind, q.id, q.project_id, q.owner_id, q.investor_id, true from public.invest_requests q;

  insert into private.stat_events (occurred_at, domain, kind, subkind, detail, ref_id, project_id, party_a, party_b, backfilled)
  select coalesce(q.responded_at, q.created_at), 'colaborare', 'cerere_' || q.status, q.kind,
         case when q.status = 'inchisa' then q.close_reason end, q.id, q.project_id, q.owner_id, q.member_id, true
    from public.collab_requests q where q.status <> 'in_asteptare'
  union all
  select coalesce(q.responded_at, q.created_at), 'investitie', 'cerere_' || q.status, q.kind,
         case when q.status = 'inchisa' then q.close_reason end, q.id, q.project_id, q.owner_id, q.investor_id, true
    from public.invest_requests q where q.status <> 'in_asteptare';

  insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, party_a, party_b, backfilled)
  select m.first_matched_at, 'colaborare', 'conexiune_noua', m.id, m.project_id, m.owner_id, m.member_id, true from public.collab_matches m
  union all
  select m.first_matched_at, 'investitie', 'conexiune_noua', m.id, m.project_id, m.owner_id, m.investor_id, true from public.invest_matches m;

  insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, party_a, party_b, backfilled)
  select m.ended_at, 'colaborare', 'conexiune_incheiata', m.id, m.project_id, m.owner_id, m.member_id, true from public.collab_matches m where m.ended_at is not null
  union all
  select m.ended_at, 'investitie', 'conexiune_incheiata', m.id, m.project_id, m.owner_id, m.investor_id, true from public.invest_matches m where m.ended_at is not null;

  insert into private.stat_events (occurred_at, domain, kind, ref_id, project_id, party_a, backfilled)
  select p.created_at, 'proiect', 'proiect_creat', p.id, p.id, p.owner_id, true from public.projects p;
$$;

-- Prima aplicare: rândul de metadate și completarea inițială, înainte ca triggerele să existe.
do $$
begin
  if not exists (select 1 from private.stats_meta) then
    insert into private.stats_meta (id) values (true);
    perform private.stats_backfill();
  end if;
end;
$$;

drop trigger if exists stats_excluded_check on private.stats_excluded;
create trigger stats_excluded_check before insert or update of user_id on private.stats_excluded
  for each row execute function private.stats_excluded_check();

drop trigger if exists stats_on_request on public.collab_requests;
create trigger stats_on_request after insert or update of status on public.collab_requests
  for each row execute function private.stats_on_request();
drop trigger if exists stats_on_request on public.invest_requests;
create trigger stats_on_request after insert or update of status on public.invest_requests
  for each row execute function private.stats_on_request();

drop trigger if exists stats_on_match on public.collab_matches;
create trigger stats_on_match after insert or update of ended_at on public.collab_matches
  for each row execute function private.stats_on_match();
drop trigger if exists stats_on_match on public.invest_matches;
create trigger stats_on_match after insert or update of ended_at on public.invest_matches
  for each row execute function private.stats_on_match();

drop trigger if exists stats_on_project on public.projects;
create trigger stats_on_project after insert or update of status on public.projects
  for each row execute function private.stats_on_project();

drop trigger if exists stats_on_saved_project on public.saved_projects;
create trigger stats_on_saved_project after insert on public.saved_projects
  for each row execute function private.stats_on_saved_project();

drop trigger if exists stats_on_profile_delete on public.profiles;
create trigger stats_on_profile_delete before delete on public.profiles
  for each row execute function private.stats_on_profile_delete();

-- ---------------------------------------------------------------------------
-- 8. Calcule pe intervale [p_from, p_to) (folosite de admin_dashboard)
-- ---------------------------------------------------------------------------
create or replace function private.stats_active_users(p_from date, p_to date)
returns bigint
language sql
stable
set search_path = ''
as $$
  select count(distinct a.user_id) from private.user_activity_days a
   where a.day >= p_from and a.day < p_to and a.user_id in (select u.id from private.stats_users() u)
$$;

-- Acțiuni concrete (nu consecințele lor): trimitere, răspuns, retragere, încheiere, proiect creat/publicat/retras/salvat.
create or replace function private.stats_interacted(p_from timestamptz, p_to timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select count(distinct e.actor_id) from private.stats_events() e
   where not e.backfilled and e.occurred_at >= p_from and e.occurred_at < p_to
     and e.kind in ('cerere_trimisa', 'cerere_acceptata', 'cerere_refuzata', 'cerere_retrasa', 'conexiune_incheiata',
                    'proiect_creat', 'proiect_publicat', 'proiect_retras', 'proiect_salvat')
     and e.actor_id in (select u.id from private.stats_users() u)
$$;

-- Cererile unui domeniu, cu starea curentă (ultimul eveniment de stare).
create or replace function private.stats_requests(p_domain text)
returns table (ref_id uuid, project_id uuid, subkind text, created_at timestamptz, status text, close_reason text, changed_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select s.ref_id, s.project_id, s.subkind, s.occurred_at, coalesce(l.status, 'in_asteptare'), l.detail, l.occurred_at
    from private.stats_events() s
    left join lateral (
      select replace(x.kind, 'cerere_', '') as status, x.detail, x.occurred_at from private.stat_events x
       where x.ref_id = s.ref_id and x.kind in ('cerere_acceptata', 'cerere_refuzata', 'cerere_retrasa', 'cerere_inchisa')
       order by x.occurred_at desc, x.id desc limit 1) l on true
   where s.domain = p_domain and s.kind = 'cerere_trimisa'
$$;

-- Cererile TRIMISE în interval și starea lor curentă (același grup pentru toate valorile, inclusiv rata).
create or replace function private.stats_request_cohort(p_domain text, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'sent', count(*),
    'pending', count(*) filter (where r.status = 'in_asteptare'),
    'accepted', count(*) filter (where r.status = 'acceptata'),
    'refused', count(*) filter (where r.status = 'refuzata'),
    'withdrawn', count(*) filter (where r.status = 'retrasa'),
    'closed', count(*) filter (where r.status = 'inchisa'),
    'closed_project_unavailable', count(*) filter (where r.status = 'inchisa' and r.close_reason = 'proiect_indisponibil'),
    'closed_person_unavailable', count(*) filter (where r.status = 'inchisa' and r.close_reason = 'persoana_indisponibila'),
    'closed_account_deleted', count(*) filter (where r.status = 'inchisa' and r.close_reason = 'cont_sters'),
    'responded', count(*) filter (where r.status in ('acceptata', 'refuzata')),
    'median_response_hours', round((percentile_cont(0.5) within group (order by extract(epoch from r.changed_at - r.created_at) / 3600.0)
                               filter (where r.status in ('acceptata', 'refuzata')))::numeric, 1))
    from private.stats_requests(p_domain) r
   where r.created_at >= p_from and r.created_at < p_to
$$;

-- Starea conexiunilor la un moment dat (ultimul eveniment de până atunci).
create or replace function private.stats_connections_at(p_domain text, p_at timestamptz)
returns table (total bigint, active bigint)
language sql
stable
set search_path = ''
as $$
  select count(*), count(*) filter (where l.kind <> 'conexiune_incheiata')
    from (select distinct e.ref_id from private.stats_events() e
           where e.domain = p_domain and e.kind = 'conexiune_noua' and e.occurred_at < p_at) c
    cross join lateral (
      select x.kind from private.stat_events x
       where x.ref_id = c.ref_id and x.kind in ('conexiune_noua', 'conexiune_reactivata', 'conexiune_incheiata') and x.occurred_at < p_at
       order by x.occurred_at desc, x.id desc limit 1) l
$$;

create or replace function private.stats_count_events(p_domain text, p_kind text, p_from timestamptz, p_to timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select count(*) from private.stats_events() e
   where e.domain = p_domain and e.kind = p_kind and e.occurred_at >= p_from and e.occurred_at < p_to
$$;

-- ---------------------------------------------------------------------------
-- 9. Funcția pentru panou (doar administrator)
-- ---------------------------------------------------------------------------
-- p_period: '7d', '30d', '90d' sau 'all'. Zilele sunt calendaristice, ora României; perioada include ziua curentă.
-- „now” = totaluri curente (nu depind de perioadă); „current”/„previous” = activitatea din perioadă și din perioada
-- anterioară de aceeași lungime. null = nu există date suficiente (niciodată o valoare estimată).
create or replace function public.admin_dashboard(p_period text default '30d')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.stats_today();
  v_days int;
  v_from date;            -- prima zi a perioadei
  v_to date;              -- ziua de după ultima zi (exclusiv)
  v_prev_from date;
  v_meta private.stats_meta%rowtype;
  v_events_full date;     -- prima zi completă cu jurnal de evenimente
  v_activity_full date;   -- prima zi completă cu activitate (null = colectarea nu a început)
  v_activity_since date;  -- ziua primului apel note_activity
  v_gran text;
  v_users jsonb;
  v_projects jsonb;
  v_requests jsonb := '{}'::jsonb;
  v_domain text;
  v_series jsonb;
  v_ev_ok boolean;
  v_ev_prev_ok boolean;
  v_act_ok boolean;
  v_act_prev_ok boolean;
begin
  if not private.is_admin(auth.uid()) then
    raise exception 'Acces restricționat: doar administratorul poate vedea statisticile platformei.' using errcode = '42501';
  end if;
  if p_period is null or p_period not in ('7d', '30d', '90d', 'all') then
    raise exception 'Perioadă necunoscută. Valori permise: 7d, 30d, 90d, all.' using errcode = '22023';
  end if;

  perform private.stats_purge_expired();
  select * into v_meta from private.stats_meta where id;
  v_events_full := (v_meta.events_started_at at time zone 'Europe/Bucharest')::date + 1;
  v_activity_since := (v_meta.activity_started_at at time zone 'Europe/Bucharest')::date;
  v_activity_full := v_activity_since + 1;

  v_to := v_today + 1;
  if p_period = 'all' then
    v_from := least(v_today,
      (select min((p.created_at at time zone 'Europe/Bucharest')::date) from public.profiles p),
      (select min((e.occurred_at at time zone 'Europe/Bucharest')::date) from private.stat_events e));
    v_days := v_to - v_from;
    v_gran := case when v_days <= 31 then 'day' when v_days <= 182 then 'week' else 'month' end;
  else
    v_days := replace(p_period, 'd', '')::int;
    v_from := v_today - v_days + 1;
    v_prev_from := v_from - v_days;
    v_gran := case when v_days <= 30 then 'day' else 'week' end;
  end if;

  -- Valorile care depind de datele noi există doar pentru perioade acoperite complet.
  v_ev_ok := p_period = 'all' or v_from >= v_events_full;
  v_ev_prev_ok := p_period <> 'all' and v_prev_from >= v_events_full;
  v_act_ok := v_activity_since is not null and (p_period = 'all' or v_from >= v_activity_full);
  v_act_prev_ok := v_activity_since is not null and p_period <> 'all' and v_prev_from >= v_activity_full;

  -- Intervalele graficelor (cel mult ~31 de puncte).
  with b as (
    select g::date as s from generate_series(
      case v_gran when 'day' then v_from when 'week' then date_trunc('week', v_from)::date else date_trunc('month', v_from)::date end,
      v_today, case v_gran when 'day' then interval '1 day' when 'week' then interval '1 week' else interval '1 month' end) g
  ), r as (
    select greatest(b.s, v_from) as s,
           least(case v_gran when 'day' then b.s + 1 when 'week' then b.s + 7 else (b.s + interval '1 month')::date end, v_to) as e
      from b
  )
  select jsonb_agg(jsonb_build_object(
      'start', r.s, 'end', r.e - 1,
      'users_new', (select count(*) from private.stats_users() u where u.created_at >= private.stats_day_start(r.s) and u.created_at < private.stats_day_start(r.e)),
      'users_total', (select count(*) from private.stats_users() u where u.created_at < private.stats_day_start(r.e)),
      'users_active', case when v_activity_full is not null and r.s >= v_activity_full then private.stats_active_users(r.s, r.e) end,
      'projects_created', (select count(*) from private.stats_events() e where e.kind = 'proiect_creat' and e.occurred_at >= private.stats_day_start(r.s) and e.occurred_at < private.stats_day_start(r.e)),
      'colaborare', jsonb_build_object(
        'requests_sent', private.stats_count_events('colaborare', 'cerere_trimisa', private.stats_day_start(r.s), private.stats_day_start(r.e)),
        'connections_new', private.stats_count_events('colaborare', 'conexiune_noua', private.stats_day_start(r.s), private.stats_day_start(r.e)),
        'connections_total', (select c.total from private.stats_connections_at('colaborare', private.stats_day_start(r.e)) c),
        'connections_active', case when private.stats_day_start(r.e) > v_meta.events_started_at then (select c.active from private.stats_connections_at('colaborare', least(private.stats_day_start(r.e), now())) c) end),
      'investitie', jsonb_build_object(
        'requests_sent', private.stats_count_events('investitie', 'cerere_trimisa', private.stats_day_start(r.s), private.stats_day_start(r.e)),
        'connections_new', private.stats_count_events('investitie', 'conexiune_noua', private.stats_day_start(r.s), private.stats_day_start(r.e)),
        'connections_total', (select c.total from private.stats_connections_at('investitie', private.stats_day_start(r.e)) c),
        'connections_active', case when private.stats_day_start(r.e) > v_meta.events_started_at then (select c.active from private.stats_connections_at('investitie', least(private.stats_day_start(r.e), now())) c) end)
    ) order by r.s)
    into v_series from r;

  -- Utilizatori
  select jsonb_build_object(
    'now', jsonb_build_object(
      'total', count(*),
      'creators', count(*) filter (where u.is_creator),
      'investors', count(*) filter (where u.is_investor),
      'both', count(*) filter (where u.is_creator and u.is_investor),
      'open_to_proposals', count(*) filter (where u.is_investor and u.open_to_proposals),
      'unconfirmed', (select count(*) from public.profiles p join auth.users au on au.id = p.id
                       where au.email_confirmed_at is null and not private.stats_is_excluded(p.id))),
    'new', jsonb_build_object(
      'current', count(*) filter (where u.created_at >= private.stats_day_start(v_from) and u.created_at < private.stats_day_start(v_to)),
      'previous', case when p_period <> 'all' then count(*) filter (where u.created_at >= private.stats_day_start(v_prev_from) and u.created_at < private.stats_day_start(v_from)) end),
    'active', jsonb_build_object(
      'current', case when v_act_ok then private.stats_active_users(greatest(v_from, v_activity_since), v_to) end,
      'previous', case when v_act_prev_ok then private.stats_active_users(v_prev_from, v_from) end,
      'since', case when p_period = 'all' then v_activity_since end,
      'available_from', case when v_activity_since is null then null when not v_act_ok then v_activity_full + v_days - 1 end,
      'collecting', v_activity_since is not null),
    'interacted', jsonb_build_object(
      'current', case when v_ev_ok then private.stats_interacted(greatest(private.stats_day_start(v_from), v_meta.events_started_at), private.stats_day_start(v_to)) end,
      'previous', case when v_ev_prev_ok then private.stats_interacted(private.stats_day_start(v_prev_from), private.stats_day_start(v_from)) end,
      'since', case when p_period = 'all' then (v_meta.events_started_at at time zone 'Europe/Bucharest')::date end,
      'available_from', case when not v_ev_ok then v_events_full + v_days - 1 end),
    'activation', jsonb_build_object(
      'creators', jsonb_build_object(
        'eligible', count(*) filter (where u.is_creator and u.wants_to_develop),
        'activated', count(*) filter (where u.is_creator and u.wants_to_develop and (
          exists (select 1 from public.projects p where p.owner_id = u.id and p.published_at is not null)
          or exists (select 1 from private.stat_events e where e.kind = 'proiect_publicat' and e.party_a = u.id)))),
      'investors', jsonb_build_object(
        'eligible', count(*) filter (where u.is_investor),
        'activated', count(*) filter (where u.is_investor and (
          exists (select 1 from public.invest_requests q where q.investor_id = u.id
                   and (q.kind = 'interes' or (q.kind = 'propunere' and q.status in ('acceptata', 'refuzata'))))
          or exists (select 1 from private.stat_events e where e.domain = 'investitie' and e.party_b = u.id
                   and ((e.kind = 'cerere_trimisa' and e.subkind = 'interes')
                        or (e.kind in ('cerere_acceptata', 'cerere_refuzata') and e.subkind = 'propunere'))))))),
    -- Retenție: înregistrați la ziua r; reveniți în cel puțin o zi din [r+7, r+13] / [r+30, r+36].
    -- Eligibili doar cei cu fereastra încheiată și acoperită integral de colectarea activității. Nu depinde de perioadă.
    'retention', jsonb_build_object(
      'collecting', v_activity_since is not null,
      'available_from', v_activity_full + 7,
      'd7', jsonb_build_object(
        'eligible', count(*) filter (where v_activity_since is not null and (u.created_at at time zone 'Europe/Bucharest')::date + 7 >= v_activity_full
                                       and (u.created_at at time zone 'Europe/Bucharest')::date + 13 < v_today),
        'retained', count(*) filter (where v_activity_since is not null and (u.created_at at time zone 'Europe/Bucharest')::date + 7 >= v_activity_full
                                       and (u.created_at at time zone 'Europe/Bucharest')::date + 13 < v_today
                                       and exists (select 1 from private.user_activity_days a where a.user_id = u.id
                                                    and a.day between (u.created_at at time zone 'Europe/Bucharest')::date + 7 and (u.created_at at time zone 'Europe/Bucharest')::date + 13))),
      'd30', jsonb_build_object(
        'eligible', count(*) filter (where v_activity_since is not null and (u.created_at at time zone 'Europe/Bucharest')::date + 30 >= v_activity_full
                                       and (u.created_at at time zone 'Europe/Bucharest')::date + 36 < v_today),
        'retained', count(*) filter (where v_activity_since is not null and (u.created_at at time zone 'Europe/Bucharest')::date + 30 >= v_activity_full
                                       and (u.created_at at time zone 'Europe/Bucharest')::date + 36 < v_today
                                       and exists (select 1 from private.user_activity_days a where a.user_id = u.id
                                                    and a.day between (u.created_at at time zone 'Europe/Bucharest')::date + 30 and (u.created_at at time zone 'Europe/Bucharest')::date + 36))))
  ) into v_users
  from private.stats_users() u;

  -- Proiecte (doar ale utilizatorilor numărați; distribuțiile: proiectele publicate acum)
  with pr as (
    select p.* from public.projects p where p.owner_id in (select u.id from private.stats_users() u)
  ), pub as (select * from pr where pr.status = 'published')
  select jsonb_build_object(
    'now', jsonb_build_object(
      'total', (select count(*) from pr),
      'published', (select count(*) from pub),
      'draft', (select count(*) from pr where pr.status = 'draft'),
      'seeking', jsonb_build_object(
        'investitie', (select count(*) from pub where 'investitie' = any (pub.looking_for)),
        'colegi', (select count(*) from pub where 'colegi' = any (pub.looking_for)),
        'parteneri', (select count(*) from pub where 'parteneri' = any (pub.looking_for))),
      'industries', coalesce((select jsonb_agg(jsonb_build_object('name', x.industry, 'count', x.n) order by x.n desc, x.industry)
                                from (select pub.industry, count(*) as n from pub group by pub.industry) x), '[]'::jsonb),
      'stages', jsonb_build_object(
        'idee', (select count(*) from pub where pub.stage = 'idee'),
        'in_dezvoltare', (select count(*) from pub where pub.stage = 'in_dezvoltare'),
        'lansat', (select count(*) from pub where pub.stage = 'lansat')),
      'with_incoming_request', (select count(*) from pub where exists (
        select 1 from private.stats_events() e where e.kind = 'cerere_trimisa' and e.subkind in ('solicitare', 'interes') and e.project_id = pub.id)),
      'investment_offer', jsonb_build_object(
        'seeking', (select count(*) from pub where 'investitie' = any (pub.looking_for)),
        'complete', (select count(*) from pub where 'investitie' = any (pub.looking_for) and private.offer_problem(pub.id) is null)),
      'saved', (select count(*) from public.saved_projects s
                 where s.project_id in (select pr.id from pr) and s.user_id in (select u.id from private.stats_users() u))),
    'created', jsonb_build_object(
      'current', (select count(*) from private.stats_events() e where e.kind = 'proiect_creat'
                   and e.occurred_at >= private.stats_day_start(v_from) and e.occurred_at < private.stats_day_start(v_to)),
      'previous', case when p_period <> 'all' then (select count(*) from private.stats_events() e where e.kind = 'proiect_creat'
                   and e.occurred_at >= private.stats_day_start(v_prev_from) and e.occurred_at < private.stats_day_start(v_from)) end)
  ) into v_projects;

  -- Cereri și conexiuni, separat pe domenii
  foreach v_domain in array array['colaborare', 'investitie'] loop
    v_requests := v_requests || jsonb_build_object(v_domain, jsonb_build_object(
      'period', private.stats_request_cohort(v_domain, private.stats_day_start(v_from), private.stats_day_start(v_to)),
      'previous', case when p_period <> 'all' then private.stats_request_cohort(v_domain, private.stats_day_start(v_prev_from), private.stats_day_start(v_from)) end,
      'now', (select jsonb_build_object(
                'pending', count(*) filter (where r.status = 'in_asteptare'),
                'pending_over_14_days', count(*) filter (where r.status = 'in_asteptare' and r.created_at < now() - interval '14 days'))
                from private.stats_requests(v_domain) r),
      'connections', jsonb_build_object(
        'now', (select jsonb_build_object('total', c.total, 'active', c.active, 'ended', c.total - c.active)
                  from private.stats_connections_at(v_domain, 'infinity') c),
        'new', jsonb_build_object(
          'current', private.stats_count_events(v_domain, 'conexiune_noua', private.stats_day_start(v_from), private.stats_day_start(v_to)),
          'previous', case when p_period <> 'all' then private.stats_count_events(v_domain, 'conexiune_noua', private.stats_day_start(v_prev_from), private.stats_day_start(v_from)) end),
        'reactivated', jsonb_build_object(
          'current', case when v_ev_ok then private.stats_count_events(v_domain, 'conexiune_reactivata', private.stats_day_start(v_from), private.stats_day_start(v_to)) end,
          'previous', case when v_ev_prev_ok then private.stats_count_events(v_domain, 'conexiune_reactivata', private.stats_day_start(v_prev_from), private.stats_day_start(v_from)) end,
          'since', case when p_period = 'all' then (v_meta.events_started_at at time zone 'Europe/Bucharest')::date end,
          'available_from', case when not v_ev_ok then v_events_full + v_days - 1 end))));
  end loop;

  return jsonb_build_object(
    'version', 1,
    'generated_at', now(),
    'timezone', 'Europe/Bucharest',
    'period', p_period,
    'window', jsonb_build_object('start', v_from, 'end', v_today),
    'previous_window', case when p_period <> 'all' then jsonb_build_object('start', v_prev_from, 'end', v_from - 1) end,
    'granularity', v_gran,
    'collection', jsonb_build_object(
      'events_started_on', (v_meta.events_started_at at time zone 'Europe/Bucharest')::date,
      'activity_started_on', v_activity_since),
    'excluded_accounts', (select count(*) from private.stats_excluded),
    'users', v_users,
    'projects', v_projects,
    'requests', v_requests,
    'series', coalesce(v_series, '[]'::jsonb));
end;
$$;

-- Înregistrează ziua curentă pentru contul autentificat (cel mult un rând pe zi). Conturile fără profil
-- (de exemplu administratorul) nu sunt înregistrate.
create or replace function public.note_activity()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then
    return;
  end if;
  insert into private.user_activity_days (user_id, day) values (v_uid, private.stats_today()) on conflict do nothing;
  update private.stats_meta m set activity_started_at = now() where m.id and m.activity_started_at is null;
  perform private.stats_purge_expired();
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Permisiuni pe funcții
-- ---------------------------------------------------------------------------
revoke all on function private.stats_excluded_check() from public, anon, authenticated;
revoke all on function private.stats_today() from public, anon, authenticated;
revoke all on function private.stats_day_start(date) from public, anon, authenticated;
revoke all on function private.stats_is_excluded(uuid) from public, anon, authenticated;
revoke all on function private.stats_events() from public, anon, authenticated;
revoke all on function private.stats_users() from public, anon, authenticated;
revoke all on function private.stats_purge_expired(boolean) from public, anon, authenticated;
revoke all on function private.stats_on_request() from public, anon, authenticated;
revoke all on function private.stats_on_match() from public, anon, authenticated;
revoke all on function private.stats_on_project() from public, anon, authenticated;
revoke all on function private.stats_on_saved_project() from public, anon, authenticated;
revoke all on function private.stats_on_profile_delete() from public, anon, authenticated;
revoke all on function private.stats_backfill() from public, anon, authenticated;
revoke all on function private.stats_active_users(date, date) from public, anon, authenticated;
revoke all on function private.stats_interacted(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.stats_requests(text) from public, anon, authenticated;
revoke all on function private.stats_request_cohort(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.stats_connections_at(text, timestamptz) from public, anon, authenticated;
revoke all on function private.stats_count_events(text, text, timestamptz, timestamptz) from public, anon, authenticated;

revoke all on function public.admin_dashboard(text) from public, anon;
revoke all on function public.note_activity() from public, anon;
grant execute on function public.admin_dashboard(text) to authenticated;
grant execute on function public.note_activity() to authenticated;

commit;
