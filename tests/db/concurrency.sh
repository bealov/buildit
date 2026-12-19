#!/usr/bin/env bash
# Etapa 7 · concurență: sesiuni psql paralele pe o bază temporară (apelat din run-local.sh).
# Folosește PGHOST/PGPORT/PGUSER. Argument: numele bazei (după collab.test.sql, care lasă utilizatorii O, M, X, Q).
set -euo pipefail
DB="$1"
O=c1000000-0000-4000-8000-000000000001
M=c2000000-0000-4000-8000-000000000002
X=c5000000-0000-4000-8000-000000000005
FAIL=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

q() { psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
# Rulează SQL ca utilizatorul $1 (rol authenticated), într-o singură tranzacție; erorile sunt scrise, nu opresc scriptul.
as_user() {
  local uid="$1" sql="$2"
  psql -X -q -t -A -d "$DB" 2>&1 <<SQL || true
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"$uid","role":"authenticated"}', true);
$sql
commit;
SQL
}
check() {
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "EȘEC $1 (obținut: $2, așteptat: $3)"; FAIL=1; fi
}
new_project() { # proiect nou, publicat, al lui O
  q "insert into public.projects (owner_id, status, title, summary, industry, stage, is_remote, looking_for) values ('$O', 'published', 'Concurență $1', 'Test.', 'IT & Tech', 'idee', true, array['colegi']) returning id" | head -1
}

echo "-- Concurență (sesiuni paralele) --"

# 1. Invitație și solicitare simultane: exact un Match, nicio cerere în așteptare, nicio eroare.
#    Varianta determinantă: prima tranzacție ține blocarea 1 s; a doua așteaptă, apoi vede cererea și face Match.
P=$(new_project 1)
as_user "$O" "select request_status from public.send_collab_request('$P', '$M'); select pg_sleep(1);" > "$TMP/a" &
sleep 0.3
as_user "$M" "select request_status from public.send_collab_request('$P');" > "$TMP/b" &
wait
check "invitație + solicitare simultane: prima rămâne în așteptare" "$(grep -v '^$' "$TMP/a" | grep -v set_config | tail -1)" "in_asteptare"
check "invitație + solicitare simultane: a doua produce Match reciproc" "$(tail -1 "$TMP/b")" "acceptata"
check "invitație + solicitare simultane: un singur Match" "$(q "select count(*) from public.collab_matches where project_id = '$P'")" "1"
check "invitație + solicitare simultane: nicio cerere în așteptare" "$(q "select count(*) from public.collab_requests where project_id = '$P' and status = 'in_asteptare'")" "0"

#    Varianta în rafală: 8 proiecte, ambele trimiteri pornite în același moment.
ERR=0
for i in 1 2 3 4 5 6 7 8; do
  P=$(new_project "r$i")
  as_user "$O" "select request_status from public.send_collab_request('$P', '$X');" > "$TMP/o$i" &
  as_user "$X" "select request_status from public.send_collab_request('$P');" > "$TMP/x$i" &
  wait
  grep -q ERROR "$TMP/o$i" "$TMP/x$i" && ERR=$((ERR + 1))
done
check "rafală (8 perechi): niciun apel eșuat" "$ERR" "0"
check "rafală (8 perechi): exact un Match per proiect" "$(q "select count(*) from public.collab_matches m join public.projects p on p.id = m.project_id where p.title like 'Concurență r%' and m.member_id = '$X'")" "8"
check "rafală (8 perechi): nicio cerere rămasă în așteptare" "$(q "select count(*) from public.collab_requests q join public.projects p on p.id = q.project_id where p.title like 'Concurență r%' and q.status = 'in_asteptare'")" "0"

# 2. Aceeași cerere trimisă simultan de pe două dispozitive: o singură cerere.
P=$(new_project 2)
for d in 1 2 3 4; do as_user "$M" "select request_status from public.send_collab_request('$P');" > "$TMP/d$d" & done
wait
check "4 trimiteri simultane identice: niciun apel eșuat" "$(cat "$TMP"/d? | grep -c ERROR || true)" "0"
check "4 trimiteri simultane identice: o singură cerere" "$(q "select count(*) from public.collab_requests where project_id = '$P'")" "1"

# 3. Acceptare și retragere simultane: exact unul reușește.
REQ=$(q "select id from public.collab_requests where project_id = '$P'")
as_user "$O" "select request_status from public.respond_collab_request('$REQ', true); select pg_sleep(1);" > "$TMP/acc" &
sleep 0.3
as_user "$M" "select public.withdraw_collab_request('$REQ');" > "$TMP/wd" &
wait
check "acceptare apoi retragere: retragerea primește PT409" "$(grep -c 'nu mai este în așteptare' "$TMP/wd" || true)" "1"
check "acceptare apoi retragere: cererea este acceptată, cu Match" "$(q "select status || '/' || (select count(*) from public.collab_matches where project_id = '$P') from public.collab_requests where id = '$REQ'")" "acceptata/1"

P=$(new_project 3)
REQ=$(as_user "$M" "select request_id from public.send_collab_request('$P');" | grep -E '^[0-9a-f-]{36}$')
as_user "$M" "select public.withdraw_collab_request('$REQ'); select pg_sleep(1);" > "$TMP/wd2" &
sleep 0.3
as_user "$O" "select request_status from public.respond_collab_request('$REQ', true);" > "$TMP/acc2" &
wait
check "retragere apoi acceptare: acceptarea primește PT409" "$(grep -c 'nu mai este în așteptare' "$TMP/acc2" || true)" "1"
check "retragere apoi acceptare: cererea este retrasă, fără Match" "$(q "select status || '/' || (select count(*) from public.collab_matches where project_id = '$P') from public.collab_requests where id = '$REQ'")" "retrasa/0"

# 4. Încheiere simultană de către ambii participanți: o singură încheiere.
MID=$(q "select m.id from public.collab_matches m join public.projects p on p.id = m.project_id where p.title = 'Concurență 2'")
as_user "$O" "select public.end_collab_match('$MID'); select pg_sleep(1);" > "$TMP/e1" &
sleep 0.3
as_user "$M" "select public.end_collab_match('$MID');" > "$TMP/e2" &
wait
check "încheiere simultană: al doilea primește PT409" "$(grep -c 'deja încheiată' "$TMP/e2" || true)" "1"
check "încheiere simultană: încheiat de primul (O)" "$(q "select ended_by from public.collab_matches where id = '$MID'")" "$O"

# 5. Limita zilnică sub trimiteri paralele: nu se depășesc 20 de cereri noi în 24 de ore.
q "update public.collab_requests set created_at = now() - interval '2 days' where sender_id = '$O'" >/dev/null
q "insert into auth.users (id, email, raw_user_meta_data) select ('f0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'f' || i || '@test.invalid', '{\"display_name\":\"Persoană\",\"initial_role\":\"creator\"}' from generate_series(1, 25) i" >/dev/null
q "update public.profiles set wants_to_join = true where id::text like 'f0000000-%'" >/dev/null
P=$(new_project 5)
for i in $(seq 1 25); do
  as_user "$O" "select request_status from public.send_collab_request('$P', 'f0000000-0000-4000-8000-$(printf %012d "$i")');" > "$TMP/l$i" &
done
wait
[ -n "${DEBUG_CONC:-}" ] && cat "$TMP"/l1
check "25 invitații paralele: exact 20 create" "$(q "select count(*) from public.collab_requests where project_id = '$P'")" "20"
check "25 invitații paralele: 5 refuzate cu limita zilnică" "$(cat "$TMP"/l* | grep -c 'limita de 20' || true)" "5"

if [ "$FAIL" != 0 ]; then echo "Testele de concurență au eșuat."; exit 1; fi
echo "Testele de concurență au trecut."
