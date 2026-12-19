-- Etapa 6 · „Găsește colaboratori pentru proiectul tău” în Match → Oameni.
--
-- Se aplică pe buildit-dev, DUPĂ 20261121000000_discover_people.sql și
-- 20261210000000_project_sought_skills.sql. Nu rescrie migrările aplicate.
-- NU modifică tabele, coloane, date, permisiuni pe tabele sau reguli RLS: înlocuiește doar funcția
-- public.discover_people cu o versiune care are un parametru opțional în plus (p_project).
-- Poate fi rulată de mai multe ori.
--
-- Reguli:
--   * p_project = null → comportamentul existent, neschimbat (apelurile vechi, fără p_project,
--     funcționează identic, deci și o versiune mai veche a aplicației).
--   * p_project cu valoare → proiectul trebuie să fie al utilizatorului care caută, publicat și să caute
--     colegi sau parteneri. Altfel funcția refuză cu codul PT404, fără să spună motivul (nu dezvăluie
--     nimic despre proiectele altora). Verificarea se face cu drepturile utilizatorului (RLS activ).
--   * Potrivire: cel puțin o competență a persoanei identică (după normalizare: fără majuscule,
--     diacritice și spații la capete; competența întreagă, fără sinonime) cu o competență căutată de
--     proiect, SAU un rol dorit egal cu un rol căutat. Se folosesc doar copiile publice
--     (sought_skills_public / sought_roles_public), aceleași pe care le vede oricine.
--   * Un proiect eligibil fără competențe și roluri căutate nu întoarce rezultate (aplicația nu caută
--     în acest caz și explică cum se completează).
--   * Celelalte filtre (competență, rol, ore) se aplică împreună (ȘI). Ordinea rămâne cele mai noi
--     profiluri, fără scor. Propriul profil și persoanele fără „Vreau să mă alătur” rămân excluse.
--   * Căutările nu se înregistrează. Nu se creează nimic numit „match”.

begin;

drop function if exists public.discover_people(text, text, integer, boolean, timestamptz, uuid, integer);

create or replace function public.discover_people(
  p_skill text default null,
  p_role text default null,
  p_min_hours integer default null,
  p_include_unknown_hours boolean default false,
  p_project uuid default null,
  p_after_created_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 12
)
returns table (
  id uuid,
  display_name text,
  avatar_path text,
  bio text,
  city text,
  skills text[],
  desired_roles text[],
  weekly_hours smallint,
  wants_to_develop boolean,
  created_at timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_skills text[] := null;
  v_roles text[] := null;
begin
  if (select auth.uid()) is null then
    return;
  end if;

  if p_project is not null then
    select array(select translate(lower(btrim(s)), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') from unnest(pr.sought_skills_public) as s),
           pr.sought_roles_public
      into v_skills, v_roles
      from public.projects pr
     where pr.id = p_project
       and pr.owner_id = (select auth.uid())
       and pr.status = 'published'
       and pr.looking_for && array['colegi', 'parteneri']::text[];
    if not found then
      raise exception 'Proiectul nu este disponibil pentru căutarea de colaboratori.' using errcode = 'PT404';
    end if;
    v_skills := coalesce(v_skills, '{}');
    v_roles := coalesce(v_roles, '{}');
  end if;

  return query
  with params as (
    select
      nullif(btrim(coalesce(p_skill, '')), '') as skill,
      nullif(btrim(coalesce(p_role, '')), '') as role,
      least(greatest(coalesce(p_limit, 12), 1), 50) as lim
  )
  select p.id, p.display_name, p.avatar_path, p.bio, p.city, p.skills, p.desired_roles,
         p.weekly_hours, p.wants_to_develop, p.created_at
  from public.profiles p, params
  where p.id <> (select auth.uid())
    and p.wants_to_join
    and exists (select 1 from public.profile_roles r where r.user_id = p.id and r.role = 'creator')
    and (params.skill is null or exists (
          select 1 from unnest(p.skills) as s
          where translate(lower(s), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst')
                like '%' || replace(replace(replace(translate(lower(params.skill), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst'), '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
        ))
    and (params.role is null or params.role = any (p.desired_roles))
    and (p_min_hours is null
         or (p.weekly_hours is not null and p.weekly_hours >= p_min_hours)
         or (p.weekly_hours is null and coalesce(p_include_unknown_hours, false)))
    and (p_project is null
         or exists (select 1 from unnest(p.skills) as s
                    where translate(lower(btrim(s)), 'ăâîșțşţĂÂÎȘȚŞŢ', 'aaiststaaistst') = any (v_skills))
         or p.desired_roles && v_roles)
    and (p_after_created_at is null or p_after_id is null
         or (p.created_at, p.id) < (p_after_created_at, p_after_id))
  order by p.created_at desc, p.id desc
  limit (select lim from params);
end;
$$;

comment on function public.discover_people(text, text, integer, boolean, uuid, timestamptz, uuid, integer) is
  'Match · Descoperă oameni: Creatori care vor să se alăture unui proiect; opțional, doar cei potriviți cu un proiect propriu publicat (competență SAU rol comun). Doar câmpuri publice, fără propriul profil, max. 50 pe pagină. Rulează cu drepturile apelantului (RLS activ).';

revoke all on function public.discover_people(text, text, integer, boolean, uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function public.discover_people(text, text, integer, boolean, uuid, timestamptz, uuid, integer) to authenticated;

commit;
