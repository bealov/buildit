-- Etapa 7 · Cereri de colaborare și Match reciproc.
--
-- Se aplică pe buildit-dev DUPĂ toate migrările anterioare. Nu rescrie migrările aplicate și nu modifică
-- datele existente (proiecte, profiluri, roluri). Adaugă două tabele noi, funcții și triggere.
-- Poate fi rulată de mai multe ori.
--
-- Reguli (docs/propunere-etapa-7-cereri-colaborare.md, deciziile D1–D6 aprobate):
--   * Invitație: proprietarul unui proiect publicat care caută Colegi/Parteneri invită un Creator care a bifat
--     „Vreau să mă alătur unui proiect”. Solicitare: un astfel de Creator cere să se alăture (fără proiect propriu).
--   * O singură cerere activă per pereche (proiect, persoană), indiferent de sens. O cerere în sens opus devine
--     acceptare: Match imediat („reciproc”), inclusiv la trimiteri simultane (blocare pe pereche).
--   * Destinatarul acceptă (Match „acceptare”) sau refuză. Expeditorul poate retrage cât timp e în așteptare.
--   * După refuz: aceeași cerere (expeditor, proiect, sens) se poate retrimite după 30 de zile. Retragerea nu blochează.
--   * Match: unul per pereche (proiect, persoană), pentru totdeauna. Încheiat de oricare participant; reactivarea
--     folosește același rând (statisticile cumulative îl numără o singură dată; ended_at deosebește activ/istoric).
--     După încheiere, celălalt participant poate trimite o cerere nouă pentru același proiect după 30 de zile.
--   * Limite: 20 de cereri trimise pe 24 de ore (inclusiv cele retrase), 30 în așteptare, mesaj ≤ 500 de caractere.
--   * Închidere automată a cererilor în așteptare (fără blocare): proiect retras / nu mai caută colegi sau parteneri;
--     persoana nu mai vrea să se alăture. Match-urile rămân.
--   * Confidențialitate: cererile, mesajele și Match-urile sunt vizibile doar celor doi participanți. Fără scrieri
--     directe în tabele: doar prin funcțiile de mai jos, care verifică auth.uid(). Contactul celuilalt (email, link)
--     apare doar într-un Match ACTIV și doar dacă acesta l-a permis (comutatoarele existente, implicit oprite).
--     Datele financiare private și linkurile spre planul proiectului rămân accesibile doar proprietarului.

begin;

-- ---------------------------------------------------------------------------
-- Tabele
-- ---------------------------------------------------------------------------
create table if not exists public.collab_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  kind text not null check (kind in ('invitatie', 'solicitare')),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  sender_id uuid generated always as (case when kind = 'invitatie' then owner_id else member_id end) stored,
  recipient_id uuid generated always as (case when kind = 'invitatie' then member_id else owner_id end) stored,
  message text not null default '' check (char_length(message) <= 500),
  status text not null default 'in_asteptare' check (status in ('in_asteptare', 'acceptata', 'refuzata', 'retrasa', 'inchisa')),
  close_reason text check (close_reason in ('proiect_indisponibil', 'persoana_indisponibila')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (owner_id <> member_id)
);
comment on table public.collab_requests is 'Etapa 7: invitații și solicitări de alăturare. Scriere doar prin funcții; citire doar pentru participanți.';

create unique index if not exists collab_requests_one_pending on public.collab_requests (project_id, member_id) where status = 'in_asteptare';
create index if not exists collab_requests_sender_created on public.collab_requests (sender_id, created_at);
create index if not exists collab_requests_owner on public.collab_requests (owner_id);
create index if not exists collab_requests_member on public.collab_requests (member_id);

create table if not exists public.collab_matches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  project_title text not null default '',
  owner_id uuid not null references public.profiles (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  via text not null check (via in ('acceptare', 'reciproc')),
  request_id uuid,
  first_matched_at timestamptz not null default now(),
  matched_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid,
  unique (project_id, member_id),
  check (owner_id <> member_id)
);
comment on table public.collab_matches is 'Etapa 7: un rând per pereche (proiect, persoană). Activ = ended_at null. Statistici: count(*) = conexiuni distincte.';

create index if not exists collab_matches_owner on public.collab_matches (owner_id);
create index if not exists collab_matches_member on public.collab_matches (member_id);

-- ---------------------------------------------------------------------------
-- Acces: citire doar pentru participanți, fără scrieri directe
-- ---------------------------------------------------------------------------
revoke all on table public.collab_requests, public.collab_matches from public, anon, authenticated;
grant select on table public.collab_requests, public.collab_matches to authenticated;

alter table public.collab_requests enable row level security;
alter table public.collab_matches enable row level security;

drop policy if exists collab_requests_select_participant on public.collab_requests;
create policy collab_requests_select_participant on public.collab_requests
  for select to authenticated
  using ((select auth.uid()) in (owner_id, member_id));

drop policy if exists collab_matches_select_participant on public.collab_matches;
create policy collab_matches_select_participant on public.collab_matches
  for select to authenticated
  using ((select auth.uid()) in (owner_id, member_id));

-- ---------------------------------------------------------------------------
-- Funcții interne
-- ---------------------------------------------------------------------------
-- Poate fi invitat / poate cere să se alăture: rol Creator și „Vreau să mă alătur unui proiect”.
create or replace function private.collab_can_join(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_user and p.wants_to_join)
     and exists (select 1 from public.profile_roles r where r.user_id = p_user and r.role = 'creator')
$$;

-- Blocare tranzacțională pe pereche (proiect, persoană): serializează trimiterile, răspunsurile și încheierile.
create or replace function private.collab_lock_pair(p_project uuid, p_member uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtext('buildit-collab:' || p_project::text || ':' || p_member::text))
$$;

-- Creează Match-ul sau îl reactivează pe cel existent (același rând: o singură conexiune în statistici).
create or replace function private.collab_upsert_match(p_project uuid, p_title text, p_owner uuid, p_member uuid, p_via text, p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.collab_matches as m (project_id, project_title, owner_id, member_id, via, request_id)
  values (p_project, coalesce(p_title, ''), p_owner, p_member, p_via, p_request)
  on conflict (project_id, member_id) do update
    set ended_at = null, ended_by = null, matched_at = now(), via = excluded.via,
        request_id = excluded.request_id, project_title = excluded.project_title
  returning m.id into v_id;
  return v_id;
end;
$$;

-- Proiect retras sau care nu mai caută colegi/parteneri: cererile în așteptare se închid (fără blocare).
-- Titlul salvat în Match-uri urmează titlul proiectului (rămâne după ștergerea proiectului).
create or replace function private.collab_project_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'published' or not (new.looking_for && array['colegi', 'parteneri']) then
    update public.collab_requests q
       set status = 'inchisa', close_reason = 'proiect_indisponibil', responded_at = now()
     where q.project_id = new.id and q.status = 'in_asteptare';
  end if;
  if new.title is distinct from old.title then
    update public.collab_matches m set project_title = new.title where m.project_id = new.id;
  end if;
  return null;
end;
$$;

-- Persoana nu mai vrea să se alăture: cererile în așteptare în care ea s-ar alătura se închid (ambele sensuri).
create or replace function private.collab_profile_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.wants_to_join and not new.wants_to_join then
    update public.collab_requests q
       set status = 'inchisa', close_reason = 'persoana_indisponibila', responded_at = now()
     where q.member_id = new.id and q.status = 'in_asteptare';
  end if;
  return null;
end;
$$;

revoke all on function private.collab_can_join(uuid) from public, anon, authenticated;
revoke all on function private.collab_lock_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function private.collab_upsert_match(uuid, text, uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.collab_project_changed() from public, anon, authenticated;
revoke all on function private.collab_profile_changed() from public, anon, authenticated;

drop trigger if exists projects_collab_after_update on public.projects;
create trigger projects_collab_after_update
  after update of status, looking_for, title on public.projects
  for each row execute function private.collab_project_changed();

drop trigger if exists profiles_collab_after_update on public.profiles;
create trigger profiles_collab_after_update
  after update of wants_to_join on public.profiles
  for each row execute function private.collab_profile_changed();

-- ---------------------------------------------------------------------------
-- Funcții pentru utilizatori (SECURITY DEFINER: actualizează atomic și rândul celuilalt participant,
-- fără să acorde drepturi generale de scriere; fiecare pas verifică auth.uid()).
-- ---------------------------------------------------------------------------
-- Trimite o invitație (proprietarul, cu p_person) sau o solicitare (oricine altcineva, fără p_person).
-- Rezultat: request_status = 'in_asteptare' (cerere nouă sau deja existentă în același sens),
-- 'acceptata' (exista o cerere în sens opus → Match reciproc) sau 'match' (Match deja activ).
create or replace function public.send_collab_request(p_project uuid, p_person uuid default null, p_message text default null)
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
  v_member uuid;
  v_msg text := btrim(coalesce(p_message, ''));
  v_pending public.collab_requests%rowtype;
  v_until timestamptz;
  v_match uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profile_roles r where r.user_id = v_uid and r.role = 'creator') then
    raise exception 'Doar creatorii pot trimite cereri de colaborare.' using errcode = '42501';
  end if;
  if char_length(v_msg) > 500 then
    raise exception 'Mesajul poate avea cel mult 500 de caractere.' using errcode = '22001';
  end if;

  select pr.owner_id, pr.status, pr.looking_for, pr.title into v_owner, v_status, v_looking, v_title
    from public.projects pr where pr.id = p_project;
  if v_owner is null or v_status <> 'published' or not (v_looking && array['colegi', 'parteneri']) then
    raise exception 'Proiectul nu este disponibil pentru colaborare.' using errcode = 'PT404';
  end if;

  if v_uid = v_owner then
    v_kind := 'invitatie';
    v_member := p_person;
    if v_member is null or v_member = v_uid then
      raise exception 'Alege persoana pe care o inviți.' using errcode = '22023';
    end if;
    if not private.collab_can_join(v_member) then
      raise exception 'Persoana nu este disponibilă pentru proiecte.' using errcode = 'PT404';
    end if;
  else
    v_kind := 'solicitare';
    v_member := v_uid;
    if p_person is not null and p_person <> v_owner then
      raise exception 'Solicitarea se trimite proprietarului proiectului.' using errcode = '22023';
    end if;
    if not private.collab_can_join(v_uid) then
      raise exception 'Activează „Vreau să mă alătur unui proiect” în profil.' using errcode = 'PT412';
    end if;
  end if;

  -- Ordinea blocărilor: expeditor, apoi pereche (fără cicluri între două trimiteri simultane).
  perform pg_advisory_xact_lock(hashtext('buildit-collab-sender:' || v_uid::text));
  perform private.collab_lock_pair(p_project, v_member);

  select m.id into v_match from public.collab_matches m
   where m.project_id = p_project and m.member_id = v_member and m.ended_at is null;
  if v_match is not null then
    return query select null::uuid, 'match'::text, v_match;
    return;
  end if;

  select * into v_pending from public.collab_requests q
   where q.project_id = p_project and q.member_id = v_member and q.status = 'in_asteptare'
   for update;
  if found then
    if v_pending.kind = v_kind then
      return query select v_pending.id, 'in_asteptare'::text, null::uuid; -- aceeași cerere, deja trimisă
      return;
    end if;
    -- Interes reciproc: cererea în sens opus devine acceptată, fără confirmare suplimentară.
    update public.collab_requests q set status = 'acceptata', responded_at = now() where q.id = v_pending.id;
    v_match := private.collab_upsert_match(p_project, v_title, v_owner, v_member, 'reciproc', v_pending.id);
    return query select v_pending.id, 'acceptata'::text, v_match;
    return;
  end if;

  select max(q.responded_at) + interval '30 days' into v_until from public.collab_requests q
   where q.project_id = p_project and q.member_id = v_member and q.kind = v_kind and q.status = 'refuzata';
  if v_until is not null and v_until > now() then
    raise exception 'Cererea a fost refuzată. O poți trimite din nou după %.', to_char(v_until at time zone 'Europe/Bucharest', 'DD.MM.YYYY')
      using errcode = 'PT423', detail = v_until::text;
  end if;

  select m.ended_at + interval '30 days' into v_until from public.collab_matches m
   where m.project_id = p_project and m.member_id = v_member and m.ended_at is not null and m.ended_by is distinct from v_uid;
  if v_until is not null and v_until > now() then
    raise exception 'Conexiunea a fost încheiată de cealaltă persoană. Poți trimite o cerere nouă după %.', to_char(v_until at time zone 'Europe/Bucharest', 'DD.MM.YYYY')
      using errcode = 'PT423', detail = v_until::text;
  end if;

  if (select count(*) from public.collab_requests q where q.sender_id = v_uid and q.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Ai atins limita de 20 de cereri trimise în 24 de ore. Încearcă mai târziu.' using errcode = 'PT429';
  end if;
  if (select count(*) from public.collab_requests q where q.sender_id = v_uid and q.status = 'in_asteptare') >= 30 then
    raise exception 'Ai 30 de cereri trimise în așteptare. Retrage una sau așteaptă un răspuns.' using errcode = 'PT429';
  end if;

  insert into public.collab_requests (project_id, kind, owner_id, member_id, message)
  values (p_project, v_kind, v_owner, v_member, v_msg)
  returning id into v_id;
  return query select v_id, 'in_asteptare'::text, null::uuid;
end;
$$;

-- Destinatarul acceptă (Match) sau refuză (30 de zile pentru aceeași cerere).
create or replace function public.respond_collab_request(p_request uuid, p_accept boolean)
returns table (request_status text, match_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_member uuid;
  v_req public.collab_requests%rowtype;
  v_title text;
  v_match uuid;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  if p_accept is null then
    raise exception 'Alege: acceptă sau refuză.' using errcode = '22023';
  end if;
  select q.project_id, q.member_id into v_project, v_member from public.collab_requests q
   where q.id = p_request and v_uid in (q.owner_id, q.member_id);
  if v_project is null then
    raise exception 'Cererea nu există.' using errcode = 'PT404';
  end if;
  perform private.collab_lock_pair(v_project, v_member);
  select * into v_req from public.collab_requests q where q.id = p_request for update;
  if v_req.recipient_id <> v_uid then
    raise exception 'Doar destinatarul poate răspunde la cerere.' using errcode = '42501';
  end if;
  if v_req.status <> 'in_asteptare' then
    raise exception 'Cererea nu mai este în așteptare.' using errcode = 'PT409';
  end if;
  if p_accept then
    update public.collab_requests q set status = 'acceptata', responded_at = now() where q.id = p_request;
    select pr.title into v_title from public.projects pr where pr.id = v_req.project_id;
    v_match := private.collab_upsert_match(v_req.project_id, v_title, v_req.owner_id, v_req.member_id, 'acceptare', p_request);
    return query select 'acceptata'::text, v_match;
  else
    update public.collab_requests q set status = 'refuzata', responded_at = now() where q.id = p_request;
    return query select 'refuzata'::text, null::uuid;
  end if;
end;
$$;

-- Expeditorul retrage o cerere în așteptare (nu este refuz, nu blochează retrimiterea).
create or replace function public.withdraw_collab_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_member uuid;
  v_req public.collab_requests%rowtype;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  select q.project_id, q.member_id into v_project, v_member from public.collab_requests q
   where q.id = p_request and v_uid in (q.owner_id, q.member_id);
  if v_project is null then
    raise exception 'Cererea nu există.' using errcode = 'PT404';
  end if;
  perform private.collab_lock_pair(v_project, v_member);
  select * into v_req from public.collab_requests q where q.id = p_request for update;
  if v_req.sender_id <> v_uid then
    raise exception 'Doar expeditorul poate retrage cererea.' using errcode = '42501';
  end if;
  if v_req.status <> 'in_asteptare' then
    raise exception 'Cererea nu mai este în așteptare.' using errcode = 'PT409';
  end if;
  update public.collab_requests q set status = 'retrasa', responded_at = now() where q.id = p_request;
end;
$$;

-- Oricare participant încheie conexiunea. Rândul rămâne (istoric și statistici); contactul nu mai este afișat.
create or replace function public.end_collab_match(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_member uuid;
  v_ended timestamptz;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară.' using errcode = '42501';
  end if;
  select m.project_id, m.member_id into v_project, v_member from public.collab_matches m
   where m.id = p_match and v_uid in (m.owner_id, m.member_id);
  if v_member is null then
    raise exception 'Conexiunea nu există.' using errcode = 'PT404';
  end if;
  if v_project is not null then
    perform private.collab_lock_pair(v_project, v_member);
  end if;
  select m.ended_at into v_ended from public.collab_matches m where m.id = p_match for update;
  if v_ended is not null then
    raise exception 'Conexiunea a fost deja încheiată.' using errcode = 'PT409';
  end if;
  update public.collab_matches m set ended_at = now(), ended_by = v_uid where m.id = p_match;
end;
$$;

-- Cererile mele: toate cele în așteptare și cele încheiate în ultimele 30 de zile.
create or replace function public.my_collab_requests()
returns table (
  id uuid, project_id uuid, project_title text, project_available boolean, kind text, incoming boolean,
  other_id uuid, other_name text, other_avatar_path text, message text, status text, close_reason text,
  created_at timestamptz, responded_at timestamptz, retry_after timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.project_id, pr.title,
         pr.status = 'published' and pr.looking_for && array['colegi', 'parteneri'],
         q.kind, q.recipient_id = auth.uid(),
         o.id, o.display_name, o.avatar_path, q.message, q.status, q.close_reason, q.created_at, q.responded_at,
         case when q.status = 'refuzata' and q.sender_id = auth.uid() then q.responded_at + interval '30 days' end
    from public.collab_requests q
    join public.projects pr on pr.id = q.project_id
    join public.profiles o on o.id = case when q.owner_id = auth.uid() then q.member_id else q.owner_id end
   where auth.uid() in (q.owner_id, q.member_id)
     and (q.status = 'in_asteptare' or coalesce(q.responded_at, q.created_at) > now() - interval '30 days')
   order by (q.status = 'in_asteptare') desc, coalesce(q.responded_at, q.created_at) desc
   limit 300
$$;

-- Match-urile mele (active și istorice). Contactul celuilalt: doar în Match activ și doar cu acordul lui.
create or replace function public.my_collab_matches()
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
         coalesce(pr.status = 'published' and pr.looking_for && array['colegi', 'parteneri'], false),
         m.owner_id = auth.uid(),
         o.id, o.display_name, o.avatar_path, m.via, m.first_matched_at, m.matched_at, m.ended_at,
         m.ended_by = auth.uid(),
         case when m.ended_at is not null and m.ended_by is distinct from auth.uid() then m.ended_at + interval '30 days' end,
         case when m.ended_at is null and pp.show_email_after_match then u.email end,
         case when m.ended_at is null and pp.show_link_after_match and coalesce(pp.link, '') <> '' then pp.link end
    from public.collab_matches m
    left join public.projects pr on pr.id = m.project_id
    join public.profiles o on o.id = case when m.owner_id = auth.uid() then m.member_id else m.owner_id end
    left join public.profiles_private pp on pp.id = o.id
    left join auth.users u on u.id = o.id
   where auth.uid() in (m.owner_id, m.member_id)
   order by (m.ended_at is null) desc, m.matched_at desc
   limit 300
$$;

revoke all on function public.send_collab_request(uuid, uuid, text) from public, anon;
revoke all on function public.respond_collab_request(uuid, boolean) from public, anon;
revoke all on function public.withdraw_collab_request(uuid) from public, anon;
revoke all on function public.end_collab_match(uuid) from public, anon;
revoke all on function public.my_collab_requests() from public, anon;
revoke all on function public.my_collab_matches() from public, anon;
grant execute on function public.send_collab_request(uuid, uuid, text) to authenticated;
grant execute on function public.respond_collab_request(uuid, boolean) to authenticated;
grant execute on function public.withdraw_collab_request(uuid) to authenticated;
grant execute on function public.end_collab_match(uuid) to authenticated;
grant execute on function public.my_collab_requests() to authenticated;
grant execute on function public.my_collab_matches() to authenticated;

commit;
