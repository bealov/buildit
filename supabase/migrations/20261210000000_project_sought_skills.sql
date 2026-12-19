-- Competențe și roluri căutate de proiecte + potrivire cu profilul în „Descoperă proiecte”.
--
-- Se aplică pe buildit-dev, DUPĂ 20261122000000_projects.sql și 20261123000000_discover_projects.sql.
-- Nu rescrie migrările aplicate; recreează doar funcțiile care trebuie să cunoască noile câmpuri.
-- Proiectele existente rămân valabile: listele noi sunt goale implicit. Poate fi rulată de mai multe ori.
--
-- Reguli:
--   * Valorile introduse de proprietar (sought_skills, sought_roles) stau în project_private: doar
--     proprietarul le citește și le modifică.
--   * Public (proiect publicat, utilizatori autentificați) apar doar copiile sought_skills_public /
--     sought_roles_public, calculate de baza de date NUMAI când proiectul caută colegi sau parteneri.
--     Dacă ambele sunt debifate, copiile sunt goale (nu apar public și nu participă la căutare sau
--     potrivire); la rebifare reapar, pentru că valorile proprietarului se păstrează. Utilizatorii nu
--     pot scrie copiile publice.
--   * Competențe: maximum 10, fiecare 1–40 caractere, fără spații la capete, fără dubluri (ignorând
--     majusculele și diacriticele). Roluri: doar cele patru din profil. Valorile nepermise sunt respinse.
--   * „Potrivite cu profilul meu”: cel puțin o competență comună SAU un rol comun cu profilul
--     utilizatorului care caută; comparație fără diferențe de majuscule, diacritice și spații la capete.
--     Fără AI și fără sinonime. Se aplică împreună (ȘI) cu celelalte filtre.

begin;

-- ---------------------------------------------------------------------------
-- 1. Coloane noi
-- ---------------------------------------------------------------------------
alter table public.project_private
  add column if not exists sought_skills text[] not null default '{}',
  add column if not exists sought_roles text[] not null default '{}';

alter table public.project_private drop constraint if exists pp_sought_skills_count;
alter table public.project_private add constraint pp_sought_skills_count check (cardinality(sought_skills) <= 10);
alter table public.project_private drop constraint if exists pp_sought_roles_allowed;
alter table public.project_private add constraint pp_sought_roles_allowed
  check (sought_roles <@ array['cofondator', 'membru_echipa', 'manager_proiect', 'team_leader']::text[]);

alter table public.projects
  add column if not exists sought_skills_public text[] not null default '{}',
  add column if not exists sought_roles_public text[] not null default '{}';

comment on column public.project_private.sought_skills is 'Competențe căutate (valorile proprietarului; publice doar prin sought_skills_public).';
comment on column public.project_private.sought_roles is 'Roluri căutate (valorile proprietarului; publice doar prin sought_roles_public).';
comment on column public.projects.sought_skills_public is 'Competențe căutate, publice doar dacă proiectul caută colegi sau parteneri. Calculate automat.';
comment on column public.projects.sought_roles_public is 'Roluri căutate, publice doar dacă proiectul caută colegi sau parteneri. Calculate automat.';

-- ---------------------------------------------------------------------------
-- 2. Funcții interne: copiile publice și validarea
-- ---------------------------------------------------------------------------
create or replace function private.project_sought_public(p_project uuid, p_looking text[], p_kind text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_looking && array['colegi', 'parteneri']::text[] then
      coalesce(case p_kind when 'skills' then pp.sought_skills else pp.sought_roles end, '{}')
    else '{}'::text[]
  end
  from public.project_private pp
  where pp.project_id = p_project
$$;
revoke all on function private.project_sought_public(uuid, text[], text) from public, anon, authenticated;

-- Recreată (aceeași logică ca în 20261122000000_projects.sql) + copiile publice ale competențelor/rolurilor.
create or replace function private.projects_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('buildit-projects:' || new.owner_id::text));
    if (select count(*) from public.projects p where p.owner_id = new.owner_id) >= 20 then
      raise exception 'Ai atins limita de 20 de proiecte.' using errcode = 'PT422';
    end if;
    new.created_at := now();
  else
    if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id or new.created_at is distinct from old.created_at then
      raise exception 'Identificatorul, proprietarul și data creării nu pot fi modificate.' using errcode = '42501';
    end if;
  end if;
  if exists (select 1 from unnest(new.looking_for) as x where x is null or x not in ('colegi', 'parteneri', 'investitie')) then
    raise exception 'Valoare nepermisă la „ce caută proiectul”.' using errcode = '23514';
  end if;
  new.looking_for := array(select x from unnest(array['colegi', 'parteneri', 'investitie']) as x where x = any (new.looking_for));
  new.investment_public := private.project_investment(new.id, new.looking_for);
  new.sought_skills_public := coalesce(private.project_sought_public(new.id, new.looking_for, 'skills'), '{}');
  new.sought_roles_public := coalesce(private.project_sought_public(new.id, new.looking_for, 'roles'), '{}');
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    new.published_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Recreată (aceeași logică) + validarea competențelor și rolurilor căutate.
create or replace function private.project_private_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.project_id is distinct from old.project_id then
    raise exception 'Proiectul datelor private nu poate fi schimbat.' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(new.plan_links) as l
    where l is null or char_length(l) > 300 or l !~* '^https?://[^[:space:]]+$'
  ) then
    raise exception 'Linkurile trebuie să înceapă cu https:// sau http:// și să aibă cel mult 300 de caractere.' using errcode = '23514';
  end if;
  if exists (
    select 1 from unnest(new.sought_skills) as s
    where s is null or s <> btrim(s) or char_length(s) not between 1 and 40
  ) then
    raise exception 'Fiecare competență căutată trebuie să aibă între 1 și 40 de caractere, fără spații la capete.' using errcode = '23514';
  end if;
  if (select count(distinct translate(lower(s), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst')) from unnest(new.sought_skills) as s) <> cardinality(new.sought_skills) then
    raise exception 'Competențele căutate nu se pot repeta.' using errcode = '23514';
  end if;
  -- Valorile nepermise sunt respinse (nu eliminate în tăcere de normalizarea de mai jos).
  if exists (select 1 from unnest(new.sought_roles) as r where r is null or r not in ('cofondator', 'membru_echipa', 'manager_proiect', 'team_leader')) then
    raise exception 'Rol căutat nepermis.' using errcode = '23514';
  end if;
  if (select count(distinct r) from unnest(new.sought_roles) as r) <> cardinality(new.sought_roles) then
    raise exception 'Rolurile căutate nu se pot repeta.' using errcode = '23514';
  end if;
  new.sought_roles := array(select x from unnest(array['cofondator', 'membru_echipa', 'manager_proiect', 'team_leader']) as x where x = any (new.sought_roles));
  new.unknown_financials := array(select distinct x from unnest(new.unknown_financials) as x order by x);
  new.updated_at := now();
  return new;
end;
$$;

-- Recreată: după modificarea datelor private, recalculează toate copiile publice.
create or replace function private.project_private_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.projects p
     set investment_public = private.project_investment(p.id, p.looking_for)
   where p.id = new.project_id;   -- triggerul projects_before_write recalculează și competențele/rolurile publice
  return null;
end;
$$;

revoke all on function private.projects_before_write() from public, anon, authenticated;
revoke all on function private.project_private_before_write() from public, anon, authenticated;
revoke all on function private.project_private_after_write() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Permisiuni: proprietarul scrie doar valorile private noi; copiile publice nu pot fi scrise
-- ---------------------------------------------------------------------------
grant insert (sought_skills, sought_roles) on table public.project_private to authenticated;
grant update (sought_skills, sought_roles) on table public.project_private to authenticated;
alter table public.projects enable row level security;
alter table public.project_private enable row level security;

-- Proiectele existente nu sunt modificate: listele noi și copiile lor publice pornesc goale.

-- ---------------------------------------------------------------------------
-- 4. save_project recreată: aceeași semnătură; competențele/rolurile vin în p_private.
--    Dacă cheile lipsesc (de ex. o versiune mai veche a aplicației), valorile existente se păstrează.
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

  return query select p.id, p.status, p.updated_at from public.projects p where p.id = v_id;
end;
$$;

revoke all on function public.save_project(uuid, timestamptz, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_project(uuid, timestamptz, text, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. discover_projects recreată cu filtrele noi (semnătură nouă → vechea funcție se înlocuiește)
-- ---------------------------------------------------------------------------
drop function if exists public.discover_projects(text, text[], text, text, text, boolean, numeric, boolean, timestamptz, uuid, integer);

create or replace function public.discover_projects(
  p_search text default null,
  p_looking_for text[] default null,
  p_industry text default null,
  p_stage text default null,
  p_city text default null,
  p_include_remote boolean default true,
  p_max_investment numeric default null,
  p_include_unknown_investment boolean default false,
  p_sought_skill text default null,
  p_sought_role text default null,
  p_match_me boolean default false,
  p_after_published_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 12
)
returns table (
  id uuid,
  title text,
  summary text,
  industry text,
  stage text,
  city text,
  is_remote boolean,
  looking_for text[],
  investment_public numeric,
  sought_skills text[],
  sought_roles text[],
  published_at timestamptz,
  owner_id uuid,
  owner_name text,
  owner_avatar_path text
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
      nullif(replace(replace(replace(translate(lower(btrim(coalesce(p_sought_skill, ''))), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst'), '\', '\\'), '%', '\%'), '_', '\_'), '') as skill,
      nullif(btrim(coalesce(p_sought_role, '')), '') as role,
      nullif(btrim(coalesce(p_industry, '')), '') as industry,
      nullif(btrim(coalesce(p_stage, '')), '') as stage,
      nullif(coalesce(p_looking_for, '{}'::text[]), '{}'::text[]) as looking,
      least(greatest(coalesce(p_limit, 12), 1), 50) as lim
  ),
  me as (
    select
      coalesce(array(select translate(lower(btrim(s)), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') from unnest(pf.skills) as s), '{}') as skills,
      coalesce(pf.desired_roles, '{}') as roles
    from public.profiles pf
    where pf.id = (select auth.uid())
  )
  select pr.id, pr.title, pr.summary, pr.industry, pr.stage, pr.city, pr.is_remote, pr.looking_for,
         pr.investment_public, pr.sought_skills_public, pr.sought_roles_public,
         pr.published_at, pr.owner_id, o.display_name, o.avatar_path
  from public.projects pr
  cross join params
  left join public.profiles o on o.id = pr.owner_id
  where (select auth.uid()) is not null
    and pr.status = 'published'
    and pr.owner_id <> (select auth.uid())
    and (params.q is null
         or translate(lower(pr.title), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\'
         or translate(lower(pr.summary), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.q || '%' escape '\')
    and (params.looking is null or pr.looking_for && params.looking)
    and (params.industry is null or pr.industry = params.industry)
    and (params.stage is null or pr.stage = params.stage)
    and (params.city is null
         or translate(lower(pr.city), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.city || '%' escape '\'
         or (coalesce(p_include_remote, true) and pr.is_remote))
    and (p_max_investment is null or (
          'investitie' = any (pr.looking_for)
          and ((pr.investment_public is not null and pr.investment_public <= p_max_investment)
               or (pr.investment_public is null and coalesce(p_include_unknown_investment, false)))))
    and (params.skill is null or exists (
          select 1 from unnest(pr.sought_skills_public) as s
          where translate(lower(s), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') like '%' || params.skill || '%' escape '\'))
    and (params.role is null or params.role = any (pr.sought_roles_public))
    and (not coalesce(p_match_me, false) or exists (
          select 1 from me
          where exists (select 1 from unnest(pr.sought_skills_public) as s
                        where translate(lower(btrim(s)), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') = any (me.skills))
             or pr.sought_roles_public && me.roles))
    and (p_after_published_at is null or p_after_id is null
         or (pr.published_at, pr.id) < (p_after_published_at, p_after_id))
  order by pr.published_at desc, pr.id desc
  limit (select lim from params);
$$;

comment on function public.discover_projects(text, text[], text, text, text, boolean, numeric, boolean, text, text, boolean, timestamptz, uuid, integer) is
  'Descoperă proiecte: doar proiecte publicate ale altor utilizatori, doar coloane publice, max. 50 pe pagină. „Potrivite cu profilul meu”: o competență comună sau un rol comun. Rulează cu drepturile apelantului (RLS activ).';

revoke all on function public.discover_projects(text, text[], text, text, text, boolean, numeric, boolean, text, text, boolean, timestamptz, uuid, integer) from public, anon;
grant execute on function public.discover_projects(text, text[], text, text, text, boolean, numeric, boolean, text, text, boolean, timestamptz, uuid, integer) to authenticated;

commit;
