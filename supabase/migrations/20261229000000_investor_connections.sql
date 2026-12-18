-- Etapa 8 · Conexiuni între Creatori și Investitori.
--
-- Se aplică pe buildit-dev DUPĂ toate migrările anterioare (inclusiv 20261222000000_collab_withdrawn_sender_only.sql).
-- Nu rescrie migrările aplicate și nu modifică datele existente: proiectele publicate rămân neschimbate,
-- fără oferte completate automat. Poate fi rulată de mai multe ori.
--
-- Decizii aprobate (docs/propunere-etapa-8-investitori.md, E1–E7, cu completările utilizatorului):
--   * Oferta Creatorului (project_offers): vizibilă utilizatorilor autentificați cât timp proiectul este publicat și
--     caută Investiție. Obligatorie (completă) la fiecare salvare a unui proiect publicat care caută Investiție, făcută
--     de un utilizator. Proiectele publicate înainte rămân vizibile și funcționale până la prima lor editare.
--   * Cereri de investiție (tabele separate, limite proprii): „interes” (Investitor → proiect) și „propunere”
--     (Creator → Investitor care acceptă propuneri). Aceleași reguli ca în etapa 7: o cerere activă per pereche,
--     interes reciproc → Match imediat, retragerea vizibilă doar expeditorului, 30 de zile după refuz sau încheiere,
--     20 de cereri pe 24 de ore, 30 în așteptare, mesaj ≤ 500 de caractere, contact doar în Match activ și cu acord.
--   * Un Match de investiție înseamnă doar intenția reciprocă de a discuta. Nu este o investiție și nu creează
--     obligații contractuale. Platforma nu procesează plăți.
--   * „Accept propuneri de la Creatori” (profiles.open_to_proposals): implicit oprit. Doar investitorii care îl activează
--     apar în lista Investitorilor și pot primi propuneri. Investitorul descoperă proiecte și fără această opțiune.
--   * Bugetul și stadiul preferat al investitorului rămân private (profiles_private) și nu sunt folosite nicăieri.
--   * Proiecte salvate (saved_projects): doar pentru Investitori, vizibile doar celui care le-a salvat.
--   * Statistici (platform_stats): doar totaluri agregate, pentru utilizatorii autentificați.

begin;

-- ---------------------------------------------------------------------------
-- 1. Profil: „Accept propuneri de la Creatori”
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists open_to_proposals boolean not null default false;
comment on column public.profiles.open_to_proposals is 'Investitor: acceptă propuneri directe de la Creatori și apare în lista Investitorilor. Implicit oprit.';
grant update (open_to_proposals) on table public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Oferta pentru investitori
-- ---------------------------------------------------------------------------
create table if not exists public.project_offers (
  project_id uuid primary key references public.projects (id) on delete cascade,
  types text[] not null default '{}'
    constraint po_types_allowed check (types <@ array['participatie', 'profit', 'rambursare', 'negociabil', 'alta']::text[]),
  equity_pct numeric constraint po_equity_valid check (equity_pct is null or (equity_pct > 0 and equity_pct <= 100 and scale(equity_pct) <= 2)),
  profit_pct numeric constraint po_profit_valid check (profit_pct is null or (profit_pct > 0 and profit_pct <= 100 and scale(profit_pct) <= 2)),
  profit_months smallint constraint po_profit_months_valid check (profit_months is null or profit_months between 1 and 240),
  interest_pct numeric constraint po_interest_valid check (interest_pct is null or (interest_pct >= 0 and interest_pct <= 100 and scale(interest_pct) <= 2)),
  loan_months smallint constraint po_loan_months_valid check (loan_months is null or loan_months between 1 and 240),
  other_text text not null default '' constraint po_other_length check (char_length(other_text) <= 300),
  purpose text not null default '' constraint po_purpose_length check (char_length(purpose) <= 500),
  multiple_investors boolean not null default false,
  min_contribution numeric constraint po_min_valid check (min_contribution is null or (min_contribution > 0 and min_contribution < 1e12 and scale(min_contribution) <= 2)),
  terms_negotiable boolean not null default false,
  updated_at timestamptz not null default now()
);
comment on table public.project_offers is
  'Etapa 8: ce oferă Creatorul investitorilor. Public (autentificați) doar cât timp proiectul e publicat și caută Investiție. Orientativ, fără obligații contractuale.';

-- Normalizare: ordine fixă, fără dubluri; câmpurile variantelor nealese se golesc (nu rămân date ascunse, dar publice).
create or replace function private.project_offer_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.project_id is distinct from old.project_id then
    raise exception 'Proiectul ofertei nu poate fi schimbat.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(new.types) as x where x is null or x not in ('participatie', 'profit', 'rambursare', 'negociabil', 'alta')) then
    raise exception 'Formă de ofertă nepermisă.' using errcode = '23514';
  end if;
  new.types := array(select x from unnest(array['participatie', 'profit', 'rambursare', 'negociabil', 'alta']) as x where x = any (new.types));
  if not ('participatie' = any (new.types)) then new.equity_pct := null; end if;
  if not ('profit' = any (new.types)) then new.profit_pct := null; new.profit_months := null; end if;
  if not ('rambursare' = any (new.types)) then new.interest_pct := null; new.loan_months := null; end if;
  new.other_text := case when 'alta' = any (new.types) then btrim(new.other_text) else '' end;
  new.purpose := btrim(new.purpose);
  if not new.multiple_investors then new.min_contribution := null; end if;
  -- „Condiții negociabile” are sens doar lângă o ofertă concretă și fără „Negociabil”.
  if 'negociabil' = any (new.types) or not (new.types && array['participatie', 'profit', 'rambursare', 'alta']) then
    new.terms_negotiable := false;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Ce lipsește din ofertă pentru publicare (null = completă). Mesajele sunt afișate utilizatorului.
create or replace function private.offer_problem(p_project uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  o public.project_offers%rowtype;
  v_amount numeric;
  v_unknown text[];
begin
  select * into o from public.project_offers where project_id = p_project;
  if not found or cardinality(o.types) = 0 then
    return 'Alege cel puțin o formă de ofertă pentru investitori.';
  end if;
  if o.purpose = '' then return 'Completează destinația investiției.'; end if;
  if 'participatie' = any (o.types) and o.equity_pct is null then return 'Completează procentul de participație oferit.'; end if;
  if 'profit' = any (o.types) and (o.profit_pct is null or o.profit_months is null) then return 'Completează procentul din profit și perioada.'; end if;
  if 'rambursare' = any (o.types) and (o.interest_pct is null or o.loan_months is null) then return 'Completează dobânda și perioada de rambursare.'; end if;
  if 'alta' = any (o.types) and o.other_text = '' then return 'Descrie pe scurt cealaltă formă de colaborare.'; end if;
  if o.min_contribution is not null then
    select pp.investment_amount, pp.unknown_financials into v_amount, v_unknown from public.project_private pp where pp.project_id = p_project;
    if v_amount is not null and not ('investment_amount' = any (coalesce(v_unknown, '{}'))) and o.min_contribution > v_amount then
      return 'Contribuția minimă nu poate depăși investiția căutată.';
    end if;
  end if;
  return null;
end;
$$;

-- Regula de publicare, verificată la sfârșitul tranzacției (după ce save_project a scris proiectul și oferta).
-- Se aplică scrierilor făcute de utilizatori (rolul authenticated); scrierile administrative nu sunt afectate.
create or replace function private.offer_required()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_status text;
  v_looking text[];
  v_problem text;
begin
  -- Doar scrierile utilizatorilor (rolul authenticated); cele administrative (SQL Editor, migrări) nu sunt afectate.
  if coalesce(current_setting('role', true), 'none') <> 'authenticated' then
    return null;
  end if;
  -- Instrucțiuni separate: fiecare tabel are alt nume pentru identificatorul proiectului.
  if tg_table_name = 'projects' then
    v_project := new.id;
  else
    v_project := new.project_id;
  end if;
  select p.status, p.looking_for into v_status, v_looking from public.projects p where p.id = v_project;
  if v_status = 'published' and 'investitie' = any (v_looking) then
    v_problem := private.offer_problem(v_project);
    if v_problem is not null then
      raise exception '%', v_problem using errcode = 'PT428', hint = 'offer';
    end if;
  end if;
  return null;
end;
$$;

revoke all on function private.project_offer_before_write() from public, anon, authenticated;
revoke all on function private.offer_problem(uuid) from public, anon, authenticated;
revoke all on function private.offer_required() from public, anon, authenticated;

drop trigger if exists project_offer_before_write on public.project_offers;
create trigger project_offer_before_write
  before insert or update on public.project_offers
  for each row execute function private.project_offer_before_write();

drop trigger if exists projects_offer_required on public.projects;
create constraint trigger projects_offer_required
  after insert or update of status, looking_for on public.projects
  deferrable initially deferred
  for each row execute function private.offer_required();

drop trigger if exists project_offers_required on public.project_offers;
create constraint trigger project_offers_required
  after insert or update on public.project_offers
  deferrable initially deferred
  for each row execute function private.offer_required();

revoke all on table public.project_offers from public, anon, authenticated;
grant select on table public.project_offers to authenticated;
grant insert (project_id, types, equity_pct, profit_pct, profit_months, interest_pct, loan_months, other_text, purpose,
              multiple_investors, min_contribution, terms_negotiable) on table public.project_offers to authenticated;
grant update (types, equity_pct, profit_pct, profit_months, interest_pct, loan_months, other_text, purpose,
              multiple_investors, min_contribution, terms_negotiable) on table public.project_offers to authenticated;

alter table public.project_offers enable row level security;

drop policy if exists project_offers_select on public.project_offers;
create policy project_offers_select on public.project_offers
  for select to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id
                 and (p.owner_id = (select auth.uid()) or (p.status = 'published' and 'investitie' = any (p.looking_for)))));

drop policy if exists project_offers_insert_own on public.project_offers;
create policy project_offers_insert_own on public.project_offers
  for insert to authenticated
  with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

drop policy if exists project_offers_update_own on public.project_offers;
create policy project_offers_update_own on public.project_offers
  for update to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- 3. save_project recreată: aceeași semnătură; oferta vine în p_public -> 'offer'.
--    Fără cheia 'offer' (de exemplu, o versiune mai veche a aplicației), oferta existentă se păstrează.
-- ---------------------------------------------------------------------------
create or replace function public.save_project(
  p_id uuid,
  p_expected_updated_at timestamptz,
  p_status text,
  p_public jsonb,
  p_private jsonb
)
returns table (id uuid, status text, updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_pub jsonb := coalesce(p_public, '{}'::jsonb);
  v_priv jsonb := coalesce(p_private, '{}'::jsonb);
  v_off jsonb;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('draft', 'published') then
    raise exception 'Stare invalidă.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.projects as p (status, title, summary, industry, stage, city, is_remote, looking_for, problem, solution,
                                      market, difference, business_model, marketing, growth_plan, objectives, team, traction)
    values (p_status, coalesce(v_pub ->> 'title', ''), coalesce(v_pub ->> 'summary', ''), coalesce(v_pub ->> 'industry', ''),
            coalesce(v_pub ->> 'stage', ''), coalesce(v_pub ->> 'city', ''), coalesce((v_pub ->> 'is_remote')::boolean, false),
            coalesce(array(select jsonb_array_elements_text(v_pub -> 'looking_for')), '{}'),
            coalesce(v_pub ->> 'problem', ''), coalesce(v_pub ->> 'solution', ''), coalesce(v_pub ->> 'market', ''),
            coalesce(v_pub ->> 'difference', ''), coalesce(v_pub ->> 'business_model', ''), coalesce(v_pub ->> 'marketing', ''),
            coalesce(v_pub ->> 'growth_plan', ''), coalesce(v_pub ->> 'objectives', ''), coalesce(v_pub ->> 'team', ''),
            coalesce(v_pub ->> 'traction', ''))
    returning p.id into v_id;
    insert into public.project_private (project_id) values (v_id);
  else
    update public.projects as p
       set status = p_status,
           title = coalesce(v_pub ->> 'title', ''), summary = coalesce(v_pub ->> 'summary', ''),
           industry = coalesce(v_pub ->> 'industry', ''), stage = coalesce(v_pub ->> 'stage', ''),
           city = coalesce(v_pub ->> 'city', ''), is_remote = coalesce((v_pub ->> 'is_remote')::boolean, false),
           looking_for = coalesce(array(select jsonb_array_elements_text(v_pub -> 'looking_for')), '{}'),
           problem = coalesce(v_pub ->> 'problem', ''), solution = coalesce(v_pub ->> 'solution', ''),
           market = coalesce(v_pub ->> 'market', ''), difference = coalesce(v_pub ->> 'difference', ''),
           business_model = coalesce(v_pub ->> 'business_model', ''), marketing = coalesce(v_pub ->> 'marketing', ''),
           growth_plan = coalesce(v_pub ->> 'growth_plan', ''), objectives = coalesce(v_pub ->> 'objectives', ''),
           team = coalesce(v_pub ->> 'team', ''), traction = coalesce(v_pub ->> 'traction', '')
     where p.id = p_id and p.updated_at = p_expected_updated_at
    returning p.id into v_id;
    if v_id is null then
      if exists (select 1 from public.projects p where p.id = p_id and p.owner_id = v_uid) then
        raise exception 'Proiectul a fost modificat între timp, pe alt dispozitiv.' using errcode = 'PT409';
      end if;
      raise exception 'Proiectul nu există sau nu îți aparține.' using errcode = '42501';
    end if;
  end if;

  update public.project_private as pp
     set monthly_revenue = (v_priv ->> 'monthly_revenue')::numeric,
         fixed_costs = (v_priv ->> 'fixed_costs')::numeric,
         variable_costs = (v_priv ->> 'variable_costs')::numeric,
         initial_investment = (v_priv ->> 'initial_investment')::numeric,
         investment_amount = (v_priv ->> 'investment_amount')::numeric,
         monthly_growth_pct = (v_priv ->> 'monthly_growth_pct')::numeric,
         unit_price = (v_priv ->> 'unit_price')::numeric,
         unit_cost = (v_priv ->> 'unit_cost')::numeric,
         unknown_financials = coalesce(array(select jsonb_array_elements_text(v_priv -> 'unknown_financials')), '{}'),
         plan_links = coalesce(array(select jsonb_array_elements_text(v_priv -> 'plan_links')), '{}'),
         sought_skills = case when v_priv ? 'sought_skills' then coalesce(array(select jsonb_array_elements_text(v_priv -> 'sought_skills')), '{}') else pp.sought_skills end,
         sought_roles = case when v_priv ? 'sought_roles' then coalesce(array(select jsonb_array_elements_text(v_priv -> 'sought_roles')), '{}') else pp.sought_roles end
   where pp.project_id = v_id;
  if not found then
    raise exception 'Datele private ale proiectului lipsesc.' using errcode = '42501';
  end if;

  if jsonb_typeof(v_pub -> 'offer') = 'object' then
    v_off := v_pub -> 'offer';
    insert into public.project_offers as o (project_id, types, equity_pct, profit_pct, profit_months, interest_pct, loan_months,
                                            other_text, purpose, multiple_investors, min_contribution, terms_negotiable)
    values (v_id, coalesce(array(select jsonb_array_elements_text(v_off -> 'types')), '{}'),
            (v_off ->> 'equity_pct')::numeric, (v_off ->> 'profit_pct')::numeric, (v_off ->> 'profit_months')::smallint,
            (v_off ->> 'interest_pct')::numeric, (v_off ->> 'loan_months')::smallint,
            coalesce(v_off ->> 'other_text', ''), coalesce(v_off ->> 'purpose', ''),
            coalesce((v_off ->> 'multiple_investors')::boolean, false), (v_off ->> 'min_contribution')::numeric,
            coalesce((v_off ->> 'terms_negotiable')::boolean, false))
    on conflict (project_id) do update
      set types = excluded.types, equity_pct = excluded.equity_pct, profit_pct = excluded.profit_pct,
          profit_months = excluded.profit_months, interest_pct = excluded.interest_pct, loan_months = excluded.loan_months,
          other_text = excluded.other_text, purpose = excluded.purpose, multiple_investors = excluded.multiple_investors,
          min_contribution = excluded.min_contribution, terms_negotiable = excluded.terms_negotiable;
  end if;

  return query select p.id, p.status, p.updated_at from public.projects p where p.id = v_id;
end;
$$;

revoke all on function public.save_project(uuid, timestamptz, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_project(uuid, timestamptz, text, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Cereri de investiție și conexiuni
-- ---------------------------------------------------------------------------
create table if not exists public.invest_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  kind text not null check (kind in ('interes', 'propunere')),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  investor_id uuid not null references public.profiles (id) on delete cascade,
  sender_id uuid generated always as (case when kind = 'propunere' then owner_id else investor_id end) stored,
  recipient_id uuid generated always as (case when kind = 'propunere' then investor_id else owner_id end) stored,
  message text not null default '' check (char_length(message) <= 500),
  status text not null default 'in_asteptare' check (status in ('in_asteptare', 'acceptata', 'refuzata', 'retrasa', 'inchisa')),
  close_reason text check (close_reason in ('proiect_indisponibil', 'persoana_indisponibila')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (owner_id <> investor_id)
);
comment on table public.invest_requests is 'Etapa 8: interes (Investitor → proiect) și propuneri (Creator → Investitor). Scriere doar prin funcții.';

create unique index if not exists invest_requests_one_pending on public.invest_requests (project_id, investor_id) where status = 'in_asteptare';
create index if not exists invest_requests_sender_created on public.invest_requests (sender_id, created_at);
create index if not exists invest_requests_owner on public.invest_requests (owner_id);
create index if not exists invest_requests_investor on public.invest_requests (investor_id);

create table if not exists public.invest_matches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  project_title text not null default '',
  owner_id uuid not null references public.profiles (id) on delete cascade,
  investor_id uuid not null references public.profiles (id) on delete cascade,
  via text not null check (via in ('acceptare', 'reciproc')),
  request_id uuid,
  first_matched_at timestamptz not null default now(),
  matched_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid,
  unique (project_id, investor_id),
  check (owner_id <> investor_id)
);
comment on table public.invest_matches is 'Etapa 8: o conexiune per pereche (proiect, investitor). Intenția de a discuta, NU o investiție. Statistici: count(*).';

create index if not exists invest_matches_owner on public.invest_matches (owner_id);
create index if not exists invest_matches_investor on public.invest_matches (investor_id);

revoke all on table public.invest_requests, public.invest_matches from public, anon, authenticated;
grant select on table public.invest_requests, public.invest_matches to authenticated;
alter table public.invest_requests enable row level security;
alter table public.invest_matches enable row level security;

-- Cererea retrasă rămâne vizibilă doar expeditorului (ca în etapa 7, după ajustare).
drop policy if exists invest_requests_select_participant on public.invest_requests;
create policy invest_requests_select_participant on public.invest_requests
  for select to authenticated
  using ((select auth.uid()) = sender_id or ((select auth.uid()) = recipient_id and status <> 'retrasa'));

drop policy if exists invest_matches_select_participant on public.invest_matches;
create policy invest_matches_select_participant on public.invest_matches
  for select to authenticated
  using ((select auth.uid()) in (owner_id, investor_id));

create or replace function private.invest_lock_pair(p_project uuid, p_investor uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtext('buildit-invest:' || p_project::text || ':' || p_investor::text))
$$;

create or replace function private.invest_upsert_match(p_project uuid, p_title text, p_owner uuid, p_investor uuid, p_via text, p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.invest_matches as m (project_id, project_title, owner_id, investor_id, via, request_id)
  values (p_project, coalesce(p_title, ''), p_owner, p_investor, p_via, p_request)
  on conflict (project_id, investor_id) do update
    set ended_at = null, ended_by = null, matched_at = now(), via = excluded.via,
        request_id = excluded.request_id, project_title = excluded.project_title
  returning m.id into v_id;
  return v_id;
end;
$$;

-- Proiect retras sau care nu mai caută investiție: cererile în așteptare se închid. Conexiunile rămân.
create or replace function private.invest_project_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'published' or not ('investitie' = any (new.looking_for)) then
    update public.invest_requests q
       set status = 'inchisa', close_reason = 'proiect_indisponibil', responded_at = now()
     where q.project_id = new.id and q.status = 'in_asteptare';
  end if;
  if new.title is distinct from old.title then
    update public.invest_matches m set project_title = new.title where m.project_id = new.id;
  end if;
  return null;
end;
$$;

-- Investitorul nu mai acceptă propuneri: propunerile în așteptare către el se închid (interesul trimis de el rămâne).
create or replace function private.invest_profile_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.open_to_proposals and not new.open_to_proposals then
    update public.invest_requests q
       set status = 'inchisa', close_reason = 'persoana_indisponibila', responded_at = now()
     where q.investor_id = new.id and q.kind = 'propunere' and q.status = 'in_asteptare';
  end if;
  return null;
end;
$$;

revoke all on function private.invest_lock_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function private.invest_upsert_match(uuid, text, uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.invest_project_changed() from public, anon, authenticated;
revoke all on function private.invest_profile_changed() from public, anon, authenticated;

drop trigger if exists projects_invest_after_update on public.projects;
create trigger projects_invest_after_update
  after update of status, looking_for, title on public.projects
  for each row execute function private.invest_project_changed();

drop trigger if exists profiles_invest_after_update on public.profiles;
create trigger profiles_invest_after_update
  after update of open_to_proposals on public.profiles
  for each row execute function private.invest_profile_changed();

-- Investitorul (fără p_investor) își arată interesul; proprietarul (cu p_investor) propune proiectul.
-- Rezultat: 'in_asteptare' (cerere nouă sau deja trimisă), 'acceptata' (interes reciproc → Match) sau 'match'.
create or replace function public.send_invest_request(p_project uuid, p_investor uuid default null, p_message text default null)
returns table (request_id uuid, request_status text, match_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_status text;
  v_looking text[];
  v_title text;
  v_kind text;
  v_investor uuid;
  v_msg text := btrim(coalesce(p_message, ''));
  v_pending public.invest_requests%rowtype;
  v_until timestamptz;
  v_match uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  if char_length(v_msg) > 500 then
    raise exception 'Mesajul poate avea cel mult 500 de caractere.' using errcode = '22001';
  end if;

  select pr.owner_id, pr.status, pr.looking_for, pr.title into v_owner, v_status, v_looking, v_title
    from public.projects pr where pr.id = p_project;
  if v_owner is null or v_status <> 'published' or not ('investitie' = any (v_looking)) then
    raise exception 'Proiectul nu caută investiție în acest moment.' using errcode = 'PT404';
  end if;

  if v_uid = v_owner then
    v_kind := 'propunere';
    v_investor := p_investor;
    if v_investor is null or v_investor = v_uid then
      raise exception 'Alege investitorul căruia îi propui proiectul.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.profile_roles r where r.user_id = v_investor and r.role = 'investor') then
      raise exception 'Persoana nu este investitor.' using errcode = 'PT404';
    end if;
  else
    v_kind := 'interes';
    v_investor := v_uid;
    if p_investor is not null and p_investor <> v_uid then
      raise exception 'Interesul se trimite în numele tău.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.profile_roles r where r.user_id = v_uid and r.role = 'investor') then
      raise exception 'Doar investitorii își pot arăta interesul.' using errcode = '42501';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('buildit-invest-sender:' || v_uid::text));
  perform private.invest_lock_pair(p_project, v_investor);

  select m.id into v_match from public.invest_matches m
   where m.project_id = p_project and m.investor_id = v_investor and m.ended_at is null;
  if v_match is not null then
    return query select null::uuid, 'match'::text, v_match;
    return;
  end if;

  select * into v_pending from public.invest_requests q
   where q.project_id = p_project and q.investor_id = v_investor and q.status = 'in_asteptare'
   for update;
  if found then
    if v_pending.kind = v_kind then
      return query select v_pending.id, 'in_asteptare'::text, null::uuid;
      return;
    end if;
    update public.invest_requests q set status = 'acceptata', responded_at = now() where q.id = v_pending.id;
    v_match := private.invest_upsert_match(p_project, v_title, v_owner, v_investor, 'reciproc', v_pending.id);
    return query select v_pending.id, 'acceptata'::text, v_match;
    return;
  end if;

  if v_kind = 'propunere' and not exists (select 1 from public.profiles p where p.id = v_investor and p.open_to_proposals) then
    raise exception 'Investitorul nu acceptă propuneri directe în acest moment.' using errcode = 'PT404';
  end if;

  select max(q.responded_at) + interval '30 days' into v_until from public.invest_requests q
   where q.project_id = p_project and q.investor_id = v_investor and q.kind = v_kind and q.status = 'refuzata';
  if v_until is not null and v_until > now() then
    raise exception 'Cererea a fost refuzată. O poți trimite din nou după %.', to_char(v_until at time zone 'Europe/Bucharest', 'DD.MM.YYYY')
      using errcode = 'PT423', detail = v_until::text;
  end if;

  select m.ended_at + interval '30 days' into v_until from public.invest_matches m
   where m.project_id = p_project and m.investor_id = v_investor and m.ended_at is not null and m.ended_by is distinct from v_uid;
  if v_until is not null and v_until > now() then
    raise exception 'Conexiunea a fost încheiată de cealaltă persoană. Poți trimite o cerere nouă după %.', to_char(v_until at time zone 'Europe/Bucharest', 'DD.MM.YYYY')
      using errcode = 'PT423', detail = v_until::text;
  end if;

  if (select count(*) from public.invest_requests q where q.sender_id = v_uid and q.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Ai atins limita de 20 de cereri de investiție trimise în 24 de ore. Încearcă mai târziu.' using errcode = 'PT429';
  end if;
  if (select count(*) from public.invest_requests q where q.sender_id = v_uid and q.status = 'in_asteptare') >= 30 then
    raise exception 'Ai 30 de cereri de investiție în așteptare. Retrage una sau așteaptă un răspuns.' using errcode = 'PT429';
  end if;

  insert into public.invest_requests (project_id, kind, owner_id, investor_id, message)
  values (p_project, v_kind, v_owner, v_investor, v_msg)
  returning id into v_id;
  return query select v_id, 'in_asteptare'::text, null::uuid;
end;
$$;

create or replace function public.respond_invest_request(p_request uuid, p_accept boolean)
returns table (request_status text, match_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_investor uuid;
  v_req public.invest_requests%rowtype;
  v_title text;
  v_match uuid;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  if p_accept is null then
    raise exception 'Alege: acceptă sau refuză.' using errcode = '22023';
  end if;
  select q.project_id, q.investor_id into v_project, v_investor from public.invest_requests q
   where q.id = p_request and v_uid in (q.owner_id, q.investor_id);
  if v_project is null then
    raise exception 'Cererea nu există.' using errcode = 'PT404';
  end if;
  perform private.invest_lock_pair(v_project, v_investor);
  select * into v_req from public.invest_requests q where q.id = p_request for update;
  if v_req.recipient_id <> v_uid then
    raise exception 'Doar destinatarul poate răspunde la cerere.' using errcode = '42501';
  end if;
  if v_req.status <> 'in_asteptare' then
    raise exception 'Cererea nu mai este în așteptare.' using errcode = 'PT409';
  end if;
  if p_accept then
    update public.invest_requests q set status = 'acceptata', responded_at = now() where q.id = p_request;
    select pr.title into v_title from public.projects pr where pr.id = v_req.project_id;
    v_match := private.invest_upsert_match(v_req.project_id, v_title, v_req.owner_id, v_req.investor_id, 'acceptare', p_request);
    return query select 'acceptata'::text, v_match;
  else
    update public.invest_requests q set status = 'refuzata', responded_at = now() where q.id = p_request;
    return query select 'refuzata'::text, null::uuid;
  end if;
end;
$$;

create or replace function public.withdraw_invest_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_investor uuid;
  v_req public.invest_requests%rowtype;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  select q.project_id, q.investor_id into v_project, v_investor from public.invest_requests q
   where q.id = p_request and (q.sender_id = v_uid or (q.recipient_id = v_uid and q.status <> 'retrasa'));
  if v_project is null then
    raise exception 'Cererea nu există.' using errcode = 'PT404';
  end if;
  perform private.invest_lock_pair(v_project, v_investor);
  select * into v_req from public.invest_requests q where q.id = p_request for update;
  if v_req.sender_id <> v_uid then
    raise exception 'Doar expeditorul poate retrage cererea.' using errcode = '42501';
  end if;
  if v_req.status <> 'in_asteptare' then
    raise exception 'Cererea nu mai este în așteptare.' using errcode = 'PT409';
  end if;
  update public.invest_requests q set status = 'retrasa', responded_at = now() where q.id = p_request;
end;
$$;

create or replace function public.end_invest_match(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_investor uuid;
  v_ended timestamptz;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  select m.project_id, m.investor_id into v_project, v_investor from public.invest_matches m
   where m.id = p_match and v_uid in (m.owner_id, m.investor_id);
  if v_investor is null then
    raise exception 'Conexiunea nu există.' using errcode = 'PT404';
  end if;
  if v_project is not null then
    perform private.invest_lock_pair(v_project, v_investor);
  end if;
  select m.ended_at into v_ended from public.invest_matches m where m.id = p_match for update;
  if v_ended is not null then
    raise exception 'Conexiunea a fost deja încheiată.' using errcode = 'PT409';
  end if;
  update public.invest_matches m set ended_at = now(), ended_by = v_uid where m.id = p_match;
end;
$$;

-- Cererile mele de investiție: în așteptare + încheiate în ultimele 30 de zile. Retrasele: doar expeditorul.
create or replace function public.my_invest_requests()
returns table (
  id uuid, project_id uuid, project_title text, project_available boolean, kind text, incoming boolean, is_owner boolean,
  other_id uuid, other_name text, other_avatar_path text, message text, status text, close_reason text,
  created_at timestamptz, responded_at timestamptz, retry_after timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.project_id, pr.title,
         pr.status = 'published' and 'investitie' = any (pr.looking_for),
         q.kind, q.recipient_id = auth.uid(), q.owner_id = auth.uid(),
         o.id, o.display_name, o.avatar_path, q.message, q.status, q.close_reason, q.created_at, q.responded_at,
         case when q.status = 'refuzata' and q.sender_id = auth.uid() then q.responded_at + interval '30 days' end
    from public.invest_requests q
    join public.projects pr on pr.id = q.project_id
    join public.profiles o on o.id = case when q.owner_id = auth.uid() then q.investor_id else q.owner_id end
   where (q.sender_id = auth.uid() or (q.recipient_id = auth.uid() and q.status <> 'retrasa'))
     and (q.status = 'in_asteptare' or coalesce(q.responded_at, q.created_at) > now() - interval '30 days')
   order by (q.status = 'in_asteptare') desc, coalesce(q.responded_at, q.created_at) desc
   limit 300
$$;

create or replace function public.my_invest_matches()
returns table (
  id uuid, project_id uuid, project_title text, project_available boolean, is_owner boolean,
  other_id uuid, other_name text, other_avatar_path text, via text, first_matched_at timestamptz,
  matched_at timestamptz, ended_at timestamptz, ended_by_me boolean, retry_after timestamptz,
  other_email text, other_link text
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.project_id, coalesce(pr.title, m.project_title),
         coalesce(pr.status = 'published' and 'investitie' = any (pr.looking_for), false),
         m.owner_id = auth.uid(),
         o.id, o.display_name, o.avatar_path, m.via, m.first_matched_at, m.matched_at, m.ended_at,
         m.ended_by = auth.uid(),
         case when m.ended_at is not null and m.ended_by is distinct from auth.uid() then m.ended_at + interval '30 days' end,
         case when m.ended_at is null and pp.show_email_after_match then u.email end,
         case when m.ended_at is null and pp.show_link_after_match and coalesce(pp.link, '') <> '' then pp.link end
    from public.invest_matches m
    left join public.projects pr on pr.id = m.project_id
    join public.profiles o on o.id = case when m.owner_id = auth.uid() then m.investor_id else m.owner_id end
    left join public.profiles_private pp on pp.id = o.id
    left join auth.users u on u.id = o.id
   where auth.uid() in (m.owner_id, m.investor_id)
   order by (m.ended_at is null) desc, m.matched_at desc
   limit 300
$$;

-- ---------------------------------------------------------------------------
-- 5. Proiecte salvate (Investitor)
-- ---------------------------------------------------------------------------
create table if not exists public.saved_projects (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);
comment on table public.saved_projects is 'Etapa 8: proiecte salvate de un Investitor pentru analiză ulterioară. Vizibile doar lui.';
create index if not exists saved_projects_project on public.saved_projects (project_id);

create or replace function private.saved_projects_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('buildit-saved:' || new.user_id::text));
  if (select count(*) from public.saved_projects s where s.user_id = new.user_id) >= 200 then
    raise exception 'Poți salva cel mult 200 de proiecte.' using errcode = 'PT429';
  end if;
  new.created_at := now();
  return new;
end;
$$;
revoke all on function private.saved_projects_limit() from public, anon, authenticated;
drop trigger if exists saved_projects_limit on public.saved_projects;
create trigger saved_projects_limit before insert on public.saved_projects
  for each row execute function private.saved_projects_limit();

revoke all on table public.saved_projects from public, anon, authenticated;
grant select, delete on table public.saved_projects to authenticated;
grant insert (project_id) on table public.saved_projects to authenticated;
alter table public.saved_projects enable row level security;

drop policy if exists saved_projects_select_own on public.saved_projects;
create policy saved_projects_select_own on public.saved_projects
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists saved_projects_insert_own on public.saved_projects;
create policy saved_projects_insert_own on public.saved_projects
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.profile_roles r where r.user_id = (select auth.uid()) and r.role = 'investor')
    and exists (select 1 from public.projects p where p.id = project_id and p.status = 'published' and p.owner_id <> (select auth.uid()))
  );

drop policy if exists saved_projects_delete_own on public.saved_projects;
create policy saved_projects_delete_own on public.saved_projects
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. Descoperire (SECURITY INVOKER: RLS se aplică exact ca la citirea directă)
-- ---------------------------------------------------------------------------
-- Oportunități: proiecte publicate ale altora care caută Investiție, cu oferta publică (dacă există).
create or replace function public.discover_opportunities(
  p_search text default null,
  p_industry text default null,
  p_stage text default null,
  p_city text default null,
  p_include_remote boolean default true,
  p_min_amount numeric default null,
  p_max_amount numeric default null,
  p_include_unknown boolean default false,
  p_offer_types text[] default null,
  p_after_published_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 12
)
returns table (
  id uuid, title text, summary text, industry text, stage text, city text, is_remote boolean, looking_for text[],
  investment_public numeric, published_at timestamptz, owner_id uuid, owner_name text, owner_avatar_path text,
  offer jsonb, saved boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select
      nullif(replace(replace(replace(translate(lower(btrim(coalesce(p_search, ''))), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst'), '\', '\\'), '%', '\%'), '_', '\_'), '') as q,
      nullif(replace(replace(replace(translate(lower(btrim(coalesce(p_city, ''))), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst'), '\', '\\'), '%', '\%'), '_', '\_'), '') as city,
      nullif(btrim(coalesce(p_industry, '')), '') as industry,
      nullif(btrim(coalesce(p_stage, '')), '') as stage,
      nullif(coalesce(p_offer_types, '{}'::text[]), '{}'::text[]) as types,
      least(greatest(coalesce(p_limit, 12), 1), 50) as lim
  )
  select pr.id, pr.title, pr.summary, pr.industry, pr.stage, pr.city, pr.is_remote, pr.looking_for,
         pr.investment_public, pr.published_at, pr.owner_id, o.display_name, o.avatar_path,
         case when po.project_id is null then null else jsonb_build_object(
           'types', po.types, 'equity_pct', po.equity_pct, 'profit_pct', po.profit_pct, 'profit_months', po.profit_months,
           'interest_pct', po.interest_pct, 'loan_months', po.loan_months, 'other_text', po.other_text, 'purpose', po.purpose,
           'multiple_investors', po.multiple_investors, 'min_contribution', po.min_contribution, 'terms_negotiable', po.terms_negotiable) end,
         exists (select 1 from public.saved_projects s where s.project_id = pr.id and s.user_id = (select auth.uid()))
  from public.projects pr
  cross join params
  left join public.profiles o on o.id = pr.owner_id
  left join public.project_offers po on po.project_id = pr.id
  where (select auth.uid()) is not null
    and pr.status = 'published'
    and pr.owner_id <> (select auth.uid())
    and 'investitie' = any (pr.looking_for)
    and (params.q is null
         or translate(lower(pr.title), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\'
         or translate(lower(pr.summary), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\')
    and (params.industry is null or pr.industry = params.industry)
    and (params.stage is null or pr.stage = params.stage)
    and (params.city is null
         or translate(lower(pr.city), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.city || '%' escape '\'
         or (coalesce(p_include_remote, true) and pr.is_remote))
    and ((p_min_amount is null and p_max_amount is null)
         or (pr.investment_public is not null
             and (p_min_amount is null or pr.investment_public >= p_min_amount)
             and (p_max_amount is null or pr.investment_public <= p_max_amount))
         or (pr.investment_public is null and coalesce(p_include_unknown, false)))
    and (params.types is null or po.types && params.types)
    and (p_after_published_at is null or p_after_id is null
         or (pr.published_at, pr.id) < (p_after_published_at, p_after_id))
  order by pr.published_at desc, pr.id desc
  limit (select lim from params);
$$;

-- Proiectele salvate de mine. Un proiect care nu mai este publicat apare ca indisponibil (fără detalii), ca să poată fi eliminat.
create or replace function public.my_saved_projects()
returns table (
  project_id uuid, saved_at timestamptz, available boolean, title text, summary text, industry text, stage text, city text,
  is_remote boolean, looking_for text[], investment_public numeric, published_at timestamptz, owner_id uuid, owner_name text,
  owner_avatar_path text, offer jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.project_id, s.created_at, pr.id is not null and pr.status = 'published',
         pr.title, pr.summary, pr.industry, pr.stage, pr.city, pr.is_remote, pr.looking_for, pr.investment_public,
         pr.published_at, pr.owner_id, o.display_name, o.avatar_path,
         case when po.project_id is null then null else jsonb_build_object(
           'types', po.types, 'equity_pct', po.equity_pct, 'profit_pct', po.profit_pct, 'profit_months', po.profit_months,
           'interest_pct', po.interest_pct, 'loan_months', po.loan_months, 'other_text', po.other_text, 'purpose', po.purpose,
           'multiple_investors', po.multiple_investors, 'min_contribution', po.min_contribution, 'terms_negotiable', po.terms_negotiable) end
    from public.saved_projects s
    left join public.projects pr on pr.id = s.project_id and pr.status = 'published'
    left join public.profiles o on o.id = pr.owner_id
    left join public.project_offers po on po.project_id = pr.id
   where s.user_id = (select auth.uid())
   order by s.created_at desc
   limit 200
$$;

-- Investitori care acceptă propuneri de la Creatori. Doar câmpuri publice ale profilului (bugetul și stadiul rămân private).
create or replace function public.discover_investors(
  p_search text default null,
  p_industry text default null,
  p_city text default null,
  p_after_created_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 12
)
returns table (
  id uuid, display_name text, avatar_path text, bio text, city text, company text, industries text, objectives text, created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select
      nullif(replace(replace(replace(translate(lower(btrim(coalesce(p_search, ''))), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst'), '\', '\\'), '%', '\%'), '_', '\_'), '') as q,
      nullif(replace(replace(replace(translate(lower(btrim(coalesce(p_city, ''))), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst'), '\', '\\'), '%', '\%'), '_', '\_'), '') as city,
      nullif(btrim(coalesce(p_industry, '')), '') as industry,
      least(greatest(coalesce(p_limit, 12), 1), 50) as lim
  )
  select p.id, p.display_name, p.avatar_path, p.bio, p.city, p.company, p.industries, p.objectives, p.created_at
  from public.profiles p, params
  where (select auth.uid()) is not null
    and p.id <> (select auth.uid())
    and p.open_to_proposals
    and exists (select 1 from public.profile_roles r where r.user_id = p.id and r.role = 'investor')
    and (params.industry is null or p.industries = params.industry)
    and (params.city is null or translate(lower(p.city), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.city || '%' escape '\')
    and (params.q is null
         or translate(lower(p.display_name), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\'
         or translate(lower(p.bio), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\'
         or translate(lower(p.company), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\'
         or translate(lower(p.objectives), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\')
    and (p_after_created_at is null or p_after_id is null
         or (p.created_at, p.id) < (p_after_created_at, p_after_id))
  order by p.created_at desc, p.id desc
  limit (select lim from params);
$$;

-- ---------------------------------------------------------------------------
-- 7. Statistici: doar totaluri agregate
-- ---------------------------------------------------------------------------
-- Utilizatori: un profil per cont (cei cu ambele roluri nu se dublează). Match-uri și conexiuni: un rând per pereche
-- (proiect, persoană); reactivarea folosește același rând, deci nu se numără de două ori. Se numără și istoricul
-- (conexiunile încheiate). Conexiunile cu Investitori NU sunt investiții efectuate.
create or replace function public.platform_stats()
returns table (users bigint, published_projects bigint, creator_matches bigint, investor_connections bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from public.profiles),
         (select count(*) from public.projects where status = 'published'),
         (select count(*) from public.collab_matches),
         (select count(*) from public.invest_matches)
  where auth.uid() is not null
$$;

-- ---------------------------------------------------------------------------
-- 8. Permisiuni pe funcții
-- ---------------------------------------------------------------------------
revoke all on function public.send_invest_request(uuid, uuid, text) from public, anon;
revoke all on function public.respond_invest_request(uuid, boolean) from public, anon;
revoke all on function public.withdraw_invest_request(uuid) from public, anon;
revoke all on function public.end_invest_match(uuid) from public, anon;
revoke all on function public.my_invest_requests() from public, anon;
revoke all on function public.my_invest_matches() from public, anon;
revoke all on function public.discover_opportunities(text, text, text, text, boolean, numeric, numeric, boolean, text[], timestamptz, uuid, integer) from public, anon;
revoke all on function public.my_saved_projects() from public, anon;
revoke all on function public.discover_investors(text, text, text, timestamptz, uuid, integer) from public, anon;
revoke all on function public.platform_stats() from public, anon;
grant execute on function public.send_invest_request(uuid, uuid, text) to authenticated;
grant execute on function public.respond_invest_request(uuid, boolean) to authenticated;
grant execute on function public.withdraw_invest_request(uuid) to authenticated;
grant execute on function public.end_invest_match(uuid) to authenticated;
grant execute on function public.my_invest_requests() to authenticated;
grant execute on function public.my_invest_matches() to authenticated;
grant execute on function public.discover_opportunities(text, text, text, text, boolean, numeric, numeric, boolean, text[], timestamptz, uuid, integer) to authenticated;
grant execute on function public.my_saved_projects() to authenticated;
grant execute on function public.discover_investors(text, text, text, timestamptz, uuid, integer) to authenticated;
grant execute on function public.platform_stats() to authenticated;

commit;
