-- Etapa 7 · ajustare: o cerere RETRASĂ rămâne vizibilă doar expeditorului („Retrasă de tine”).
-- Destinatarul nu mai vede cererea, mesajul sau istoricul ei — nici în aplicație, nici prin API.
--
-- Se aplică DUPĂ 20261220000000_collab_requests.sql. Nu modifică date și nu schimbă celelalte reguli:
-- rândul retras rămâne în tabel, deci limita de 20 de cereri trimise în 24 de ore (care numără și
-- cererile retrase) funcționează în continuare. Poate fi rulată de mai multe ori.

begin;

-- Citirea directă a tabelului (RLS): expeditorul vede toate cererile lui; destinatarul nu le vede pe cele retrase.
drop policy if exists collab_requests_select_participant on public.collab_requests;
create policy collab_requests_select_participant on public.collab_requests
  for select to authenticated
  using (
    (select auth.uid()) = sender_id
    or ((select auth.uid()) = recipient_id and status <> 'retrasa')
  );

-- Lista din aplicație: aceeași regulă.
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
   where (q.sender_id = auth.uid() or (q.recipient_id = auth.uid() and q.status <> 'retrasa'))
     and (q.status = 'in_asteptare' or coalesce(q.responded_at, q.created_at) > now() - interval '30 days')
   order by (q.status = 'in_asteptare') desc, coalesce(q.responded_at, q.created_at) desc
   limit 300
$$;

revoke all on function public.my_collab_requests() from public, anon;
grant execute on function public.my_collab_requests() to authenticated;

commit;
