-- Etapa 9 · Panou de administrare: statistici agregate, doar pentru administrator.
--
-- Se aplică pe buildit-dev DUPĂ 20261229000000_investor_connections.sql.
-- Nu rescrie migrările aplicate și nu modifică datele existente. Poate fi rulată de mai multe ori.
--
-- Decizii aprobate (18 decembrie 2026, E6 modificată; A1–A4):
--   * Statisticile generale sunt accesibile EXCLUSIV unui cont de administrator, verificat în baza de date.
--   * Dreptul de administrator stă în private.admins (schemă neexpusă prin API, fără drepturi pentru anon sau
--     authenticated). NU este un rol din profile_roles: nu poate fi ales la înregistrare, nu poate fi activat din
--     profil și nu este vizibil altor utilizatori. Se acordă și se retrage doar din Supabase SQL Editor.
--   * Contul de administrator este dedicat (A1): fără profil public, deci nu apare în liste și nu este numărat.
--     Baza de date impune separarea în ambele sensuri (triggerele de mai jos).
--   * Statistici: utilizatori (fiecare o singură dată; administratorii excluși), pe roluri; proiecte (total,
--     publicate, ciorne); Match-uri între Creatori și conexiuni cu Investitori (total, active, încheiate).
--     Un rând per pereche (reactivarea folosește același rând), deci fără dubluri; istoricul se numără.
--     Conexiunile cu Investitori NU sunt investiții efectuate. Doar totaluri, fără identificatori.

begin;

-- ---------------------------------------------------------------------------
-- 1. Administratori (doar din SQL Editor)
-- ---------------------------------------------------------------------------
create table if not exists private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  note text not null default '' constraint admins_note_length check (char_length(note) <= 200)
);
comment on table private.admins is 'Conturi de administrator (dedicate, fără profil public). Se modifică doar din SQL Editor.';

alter table private.admins enable row level security; -- fără politici: niciun acces prin API, chiar și cu drepturi acordate greșit
revoke all on table private.admins from public, anon, authenticated;

create or replace function private.is_admin(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and exists (select 1 from private.admins a where a.user_id = p_user)
$$;

-- Un cont cu profil de utilizator nu poate deveni administrator (cont dedicat, A1).
create or replace function private.admins_require_no_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.user_id) then
    raise exception 'Contul are deja un profil de utilizator. Folosește un cont dedicat de administrator, creat din Authentication → Users.'
      using errcode = 'PT409';
  end if;
  return new;
end;
$$;

-- Un administrator nu își poate crea profil (nu devine utilizator obișnuit și nu apare în liste).
create or replace function private.profiles_block_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_admin(new.id) then
    raise exception 'Contul de administrator nu are profil de utilizator.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.is_admin(uuid) from public, anon, authenticated;
revoke all on function private.admins_require_no_profile() from public, anon, authenticated;
revoke all on function private.profiles_block_admin() from public, anon, authenticated;

drop trigger if exists admins_require_no_profile on private.admins;
create trigger admins_require_no_profile
  before insert or update of user_id on private.admins
  for each row execute function private.admins_require_no_profile();

drop trigger if exists profiles_block_admin on public.profiles;
create trigger profiles_block_admin
  before insert on public.profiles
  for each row execute function private.profiles_block_admin();

-- ---------------------------------------------------------------------------
-- 2. Funcții pentru aplicație
-- ---------------------------------------------------------------------------
-- Spune doar dacă CONTUL CURENT este administrator (pentru a alege ecranul). Nu dezvăluie alți administratori.
create or replace function public.am_i_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin(auth.uid())
$$;

-- Statistici agregate. Refuză (42501) orice apelant care nu este administrator, inclusiv apelurile directe prin API.
create or replace function public.admin_platform_stats()
returns table (
  users_total bigint, users_creators bigint, users_investors bigint, users_both bigint,
  projects_total bigint, projects_published bigint, projects_draft bigint,
  creator_matches_total bigint, creator_matches_active bigint, creator_matches_ended bigint,
  investor_connections_total bigint, investor_connections_active bigint, investor_connections_ended bigint,
  generated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin(auth.uid()) then
    raise exception 'Acces restricționat: doar administratorul poate vedea statisticile platformei.' using errcode = '42501';
  end if;
  return query
  with u as (
    select p.id,
           exists (select 1 from public.profile_roles r where r.user_id = p.id and r.role = 'creator') as is_creator,
           exists (select 1 from public.profile_roles r where r.user_id = p.id and r.role = 'investor') as is_investor
      from public.profiles p
     where not exists (select 1 from private.admins a where a.user_id = p.id)
  )
  select (select count(*) from u),
         (select count(*) from u where u.is_creator),
         (select count(*) from u where u.is_investor),
         (select count(*) from u where u.is_creator and u.is_investor),
         (select count(*) from public.projects),
         (select count(*) from public.projects pr where pr.status = 'published'),
         (select count(*) from public.projects pr where pr.status = 'draft'),
         (select count(*) from public.collab_matches),
         (select count(*) from public.collab_matches m where m.ended_at is null),
         (select count(*) from public.collab_matches m where m.ended_at is not null),
         (select count(*) from public.invest_matches),
         (select count(*) from public.invest_matches m where m.ended_at is null),
         (select count(*) from public.invest_matches m where m.ended_at is not null),
         now();
end;
$$;

revoke all on function public.am_i_admin() from public, anon;
revoke all on function public.admin_platform_stats() from public, anon;
grant execute on function public.am_i_admin() to authenticated;
grant execute on function public.admin_platform_stats() to authenticated;

commit;
