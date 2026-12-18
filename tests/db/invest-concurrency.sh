#!/usr/bin/env bash
# Etapa 8 · concurență pentru cererile de investiție: sesiuni psql paralele pe o bază temporară (apelat din run-local.sh).
# Folosește PGHOST/PGPORT/PGUSER. Argument: numele bazei (după invest.test.sql: O proprietar, V investitor care acceptă propuneri).
set -euo pipefail
DB="$1"
O=f1000000-0000-4000-8000-000000000001
V=f4000000-0000-4000-8000-000000000004
FAIL=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

q() { psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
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
new_project() { # proiect nou (al lui O sau al proprietarului $2), publicat, care caută investiție, cu ofertă (creat ca administrator)
  local id
  id=$(q "insert into public.projects (owner_id, status, title, summary, industry, stage, is_remote, looking_for) values ('${2:-$O}', 'published', 'Investiție $1', 'Test.', 'IT & Tech', 'idee', true, array['investitie']) returning id" | head -1)
  q "insert into public.project_offers (project_id, types, purpose) values ('$id', array['negociabil'], 'Test.')" >/dev/null
  echo "$id"
}

echo "-- Concurență: cereri de investiție --"
q "update public.profiles set open_to_proposals = true where id = '$V'" >/dev/null
q "update public.invest_requests set created_at = now() - interval '2 days' where sender_id in ('$O', '$V')" >/dev/null

# 1. Propunere și interes simultane (rafală): exact o conexiune per proiect, nicio cerere în așteptare, nicio eroare.
ERR=0
for i in 1 2 3 4 5 6; do
  P=$(new_project "r$i")
  as_user "$O" "select request_status from public.send_invest_request('$P', '$V');" > "$TMP/o$i" &
  as_user "$V" "select request_status from public.send_invest_request('$P');" > "$TMP/v$i" &
  wait
  grep -q ERROR "$TMP/o$i" "$TMP/v$i" && ERR=$((ERR + 1))
done
check "rafală (6 perechi): niciun apel eșuat" "$ERR" "0"
check "rafală (6 perechi): exact o conexiune per proiect" "$(q "select count(*) from public.invest_matches m join public.projects p on p.id = m.project_id where p.title like 'Investiție r%'")" "6"
check "rafală (6 perechi): nicio cerere rămasă în așteptare" "$(q "select count(*) from public.invest_requests r join public.projects p on p.id = r.project_id where p.title like 'Investiție r%' and r.status = 'in_asteptare'")" "0"

# 2. Același interes trimis simultan de pe patru dispozitive: o singură cerere.
P=$(new_project 2)
for d in 1 2 3 4; do as_user "$V" "select request_status from public.send_invest_request('$P');" > "$TMP/d$d" & done
wait
check "4 trimiteri simultane identice: niciun apel eșuat" "$(cat "$TMP"/d? | grep -c ERROR || true)" "0"
check "4 trimiteri simultane identice: o singură cerere" "$(q "select count(*) from public.invest_requests where project_id = '$P'")" "1"

# 3. Acceptare și retragere simultane: exact una reușește.
REQ=$(q "select id from public.invest_requests where project_id = '$P'")
as_user "$O" "select request_status from public.respond_invest_request('$REQ', true); select pg_sleep(1);" > "$TMP/acc" &
sleep 0.3
as_user "$V" "select public.withdraw_invest_request('$REQ');" > "$TMP/wd" &
wait
check "acceptare apoi retragere: retragerea primește PT409" "$(grep -c 'nu mai este în așteptare' "$TMP/wd" || true)" "1"
check "acceptare apoi retragere: cerere acceptată, o conexiune" "$(q "select status || '/' || (select count(*) from public.invest_matches where project_id = '$P') from public.invest_requests where id = '$REQ'")" "acceptata/1"

# 4. Limita zilnică sub trimiteri paralele: cel mult 20 de cereri noi în 24 de ore.
q "update public.invest_requests set created_at = now() - interval '2 days' where sender_id = '$V'" >/dev/null
# Proiectele aparțin a trei Creatori noi (limita de 20 de proiecte pe cont).
q "insert into auth.users (id, email, raw_user_meta_data) select ('e9000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'e' || i || '@test.invalid', '{\"display_name\":\"Proprietar\",\"initial_role\":\"creator\"}' from generate_series(1, 3) i" >/dev/null
IDS=()
for i in $(seq 1 25); do IDS+=("$(new_project "l$i" "e9000000-0000-4000-8000-$(printf %012d $(( i % 3 + 1 )))")"); done
for i in $(seq 0 24); do
  as_user "$V" "select request_status from public.send_invest_request('${IDS[$i]}');" > "$TMP/l$i" &
done
wait
check "25 cereri paralele: exact 20 create" "$(q "select count(*) from public.invest_requests r join public.projects p on p.id = r.project_id where p.title like 'Investiție l%'")" "20"
check "25 cereri paralele: 5 refuzate cu limita zilnică" "$(cat "$TMP"/l* | grep -c 'limita de 20' || true)" "5"

if [ "$FAIL" != 0 ]; then echo "Testele de concurență (investiții) au eșuat."; exit 1; fi
echo "Testele de concurență (investiții) au trecut."
