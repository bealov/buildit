# Etapa 9.1 · Statistici extinse pentru administrator

Etapa 9.1 extinde panoul de administrare cu statistici despre evoluția platformei. Implementarea are trei părți:

| Parte | Conținut | Stare |
|---|---|---|
| **9.1-A** | Baza de date: date noi, jurnal de evenimente, funcția `admin_dashboard`, teste | **Pregătită** (migrarea nu este aplicată) |
| 9.1-B | Interfața: secțiunile panoului, perioada, graficele | Neîncepută |
| 9.1-C | Verificarea pe buildit-dev (test automat + verificare manuală) | Neîncepută |

Migrare: `supabase/migrations/20261231000000_admin_dashboard.sql`. Se aplică **după**
`20261230000000_admin_panel.sql` și poate fi rulată de mai multe ori. Nu rescrie migrările aplicate. Nu modifică
datele utilizatorilor. Nu schimbă funcțiile existente: `admin_platform_stats` și panoul actual rămân la fel până la 9.1-B.

## 1. Decizii aprobate (19 decembrie 2026)

- **Acces:** exclusiv administratorul, verificat în baza de date (42501 pentru oricine altcineva, inclusiv prin API).
  - Tabelele noi stau în schema `private`. Schema nu este expusă prin API, are RLS activ, fără politici și fără drepturi.
  - Rezultatul conține doar agregate.
- **Utilizator activ:** a folosit aplicația autentificat în cel puțin o zi din perioadă.
- **Indicator secundar, „Au interacționat”:** a făcut cel puțin o acțiune concretă în perioadă. Se numără:
  - trimiterea unei cereri, acceptarea, refuzul sau retragerea ei;
  - încheierea unei conexiuni;
  - crearea, publicarea sau retragerea unui proiect;
  - salvarea unui proiect.

  Consecințele automate (un Match creat, o cerere închisă automat) nu se numără.
- **Conturile de test automat** se exclud printr-o listă configurabilă din SQL, `private.stats_excluded`.
  - Excluderea acoperă profilul, proiectele, cererile, conexiunile, activitatea și evenimentele.
  - Se aplică la citire, deci este reversibilă.
- **Conturile cu email neconfirmat** sunt excluse din statisticile principale și numărate separat, în Utilizatori.
- **Păstrarea datelor:** activitatea zilnică se păstrează 13 luni, cu eliminare automată (secțiunea 4).
- **Statistici suplimentare:** toate cele cinci, plus ratele de activare, retenția la 7 și 30 de zile și comparația
  cu perioada anterioară.
- **Panoul (9.1-B)** va avea secțiunile Prezentare generală · Utilizatori · Proiecte · Cereri și conexiuni.
  - Rezultatul funcției este grupat pe aceleași secțiuni.
  - Va putea fi extins cu Marketplace, Smart Analysis, promovare și moderare.

## 2. Ce date se folosesc

| Date | Unde | Ce conține | Cine le scrie |
|---|---|---|---|
| Activitate zilnică | `private.user_activity_days` | utilizatorul și **ziua** (fără oră, IP sau dispozitiv) | `note_activity()`, apelată de aplicație (9.1-B), cel mult un rând pe zi |
| Jurnal de evenimente | `private.stat_events` | tipul evenimentului, data, identificatorii de mai jos; **fără** mesaje, titluri, sume sau texte | triggere pe cereri, conexiuni, proiecte și salvări |
| Conturi excluse | `private.stats_excluded` | contul, data, o notă scurtă | doar tu, din SQL Editor |
| Metadate | `private.stats_meta` | de când există jurnalul și de când se colectează activitatea | migrarea și primul apel `note_activity` |

Restul statisticilor vin din tabelele existente:
- profilurile (data înregistrării, rolurile, opțiunile);
- proiectele (stare, industrie, stadiu, ce caută);
- ofertele (doar „completă / incompletă”);
- salvările (doar număr).

Nu se citesc bugetele investitorilor, datele financiare ale proiectelor, linkurile private sau mesajele.

### Identificatorii din jurnal

| Coloană | De ce este necesară |
|---|---|
| `ref_id` | leagă stările aceleiași cereri sau conexiuni (de exemplu, o reactivare nu devine o conexiune nouă) |
| `project_id` | „proiecte publicate care au primit cel puțin o cerere” |
| `party_a`, `party_b` | proprietarul proiectului și membrul / investitorul: excluderea conturilor de test și rata de activare a Investitorilor |
| `actor_id` | cine a făcut acțiunea: „Au interacționat” (null pentru închideri automate) |

**Cum sunt protejați:**
- tabelul nu are niciun drept pentru `anon` sau `authenticated` și are RLS fără politici;
- doar funcțiile bazei de date îl citesc;
- `admin_dashboard` întoarce numai numere, fără niciun identificator (verificat în teste).

**Ce se păstrează după ștergerea unui cont:**
- cererile în așteptare și conexiunile active ale contului apar ca închise, cu motivul „cont șters”;
- identificatorii contului din jurnal devin `null`, iar evenimentele rămân doar ca număr, ca istoricul platformei să nu scadă retroactiv;
- activitatea zilnică a contului se șterge;
- pentru un cont **exclus** (de test), evenimentele lui se șterg complet, iar rândul din lista de excludere dispare.

## 3. Definiții

**Perioada:** 7 / 30 / 90 de zile sau „Tot timpul”.
- Zilele sunt calendaristice, după ora României, iar perioada include ziua curentă.
- Perioada anterioară are aceeași lungime, imediat înainte.

**Separarea valorilor** (rezultatul le separă explicit):
- **Acum** (`now`): totaluri curente, care nu depind de perioadă. De exemplu: utilizatori, roluri, proiecte publicate,
  distribuții, cereri în așteptare, conexiuni active.
- **În perioadă** (`current`, `previous`): activitate. De exemplu: utilizatori noi, activi, proiecte create, cereri
  trimise, conexiuni noi.

| Indicator | Definiție | De când este corect |
|---|---|---|
| Utilizatori (total, pe roluri) | profil + email confirmat; fără administratori și conturi excluse | imediat |
| Neconfirmați | profiluri cu email neconfirmat (separat) | imediat |
| Utilizatori noi | înregistrați în perioadă | imediat (din data înregistrării) |
| Evoluția utilizatorilor | total cumulat la finalul fiecărui interval | imediat (doar conturile existente; cele șterse din Dashboard nu au istoric) |
| Investitori care acceptă propuneri | opțiunea activă acum | imediat (doar valoarea curentă) |
| **Activi** | cel puțin o zi de utilizare autentificată în perioadă | după ce 9.1-B apelează `note_activity`; o perioadă de N zile are valoare după N zile complete de colectare |
| **Au interacționat** | cel puțin o acțiune concretă în perioadă | după aplicarea migrării; o perioadă de N zile are valoare după N zile complete |
| Proiecte create | evenimentele „proiect creat” din perioadă (inclusiv ciornele șterse ulterior, după aplicarea migrării) | imediat |
| Caută investiție / colegi / parteneri | proiecte publicate acum; un proiect poate fi în mai multe categorii | imediat |
| Industrii, stadii | proiecte publicate acum | imediat |
| Cereri (pe domenii) | cererile **trimise** în perioadă și starea lor **curentă**: în așteptare, acceptate, refuzate, retrase, închise automat (pe motive) | imediat (cererile proiectelor șterse **înainte** de migrare nu mai există) |
| Rata de acceptare | acceptate / (acceptate + refuzate), pentru același grup de cereri | imediat; fără răspunsuri, nu există rată (nu 0%) |
| Timp median de răspuns | pentru cererile acceptate sau refuzate din perioadă | imediat; fără răspunsuri, nu există valoare |
| În așteptare de peste 14 zile | acum | imediat |
| Conexiuni noi | prima dată când perechea (proiect, persoană) a avut Match; o pereche se numără o singură dată | imediat |
| Reactivări | conexiuni încheiate și reluate, numărate separat | după aplicarea migrării |
| Evoluția conexiunilor active | starea la finalul fiecărui interval | după aplicarea migrării (înainte, istoricul nu există) |
| Proiecte cu cel puțin o cerere primită | proiecte publicate cu o solicitare de alăturare sau un interes de investiție | imediat |
| Ofertă completă | proiecte publicate care caută investiție, cu oferta completă | imediat |
| Salvări | numărul total | imediat |
| Activare Creatori | Creatori cu „Dezvolt un proiect” bifat, care au publicat cel puțin un proiect | imediat |
| Activare Investitori | Investitori care și-au arătat interesul pentru un proiect sau au răspuns unei propuneri | imediat |
| **Retenție 7 zile** | dintre utilizatorii înregistrați în ziua *r*, cei care au folosit aplicația în cel puțin o zi din *r+7 … r+13* | eligibili doar cei cu fereastra încheiată și acoperită integral de colectare; prima valoare posibilă: la 8 zile după începerea colectării activității |
| **Retenție 30 de zile** | la fel, cu fereastra *r+30 … r+36* | aceeași regulă |
| Comparația cu perioada anterioară | `previous` pentru fiecare valoare de activitate | doar dacă perioada anterioară este acoperită integral de date; altfel `null`. „Tot timpul” nu are comparație |

**Regula pentru date lipsă:** când nu există date suficiente, funcția întoarce `null` și, unde se poate, data de la
care valoarea va exista (`available_from`). Nu estimează valori și nu completează cu zero.

**Retenția** nu depinde de perioada selectată: folosește toți utilizatorii eligibili.

**Graficele** au cel mult ~31 de puncte:
- pe zile pentru 7 și 30 de zile;
- pe săptămâni pentru 90 de zile;
- pentru „Tot timpul”, pe zile, săptămâni sau luni, după durată.

## 4. Eliminarea datelor expirate (13 luni)

Funcția `private.stats_purge_expired()`:
- șterge activitatea zilnică mai veche de 13 luni;
- șterge evenimentele mai vechi de 13 luni ale conturilor excluse;
- elimină identificatorii de persoană (`actor_id`, `party_a`, `party_b`) din evenimentele mai vechi de 13 luni, care rămân doar ca număr.

**Când rulează:**
- **automat**, cel mult o dată pe zi: la primul `note_activity` al zilei și la deschiderea panoului de către administrator;
- **manual**, oricând, din SQL Editor: `select private.stats_purge_expired(true);`

Nu este nevoie de extensii suplimentare (de exemplu, pg_cron).

## 5. Conturile de test: suprapunerea cu testarea manuală

**Ce am verificat** (din documentație și din rezultatele raportate):
- testul automat folosește conturile din secretele `BUILDIT_TEST_A/B/C`;
- ghidurile etapelor 1–8 folosesc **aceleași** conturi A, B și C pentru pașii manuali;
- cifrele raportate pe buildit-dev (4 utilizatori: 3 Creatori, 4 Investitori, 3 cu ambele roluri) se potrivesc cu
  A, B, C și încă un cont. C trebuie să aibă doar rolul Investitor pentru testul automat.

Nu am acces la emailurile conturilor, deci nu pot confirma direct. **Concluzia probabilă:** conturile automate și
cele manuale sunt aceleași. Dacă le excludem acum, statisticile ar număra un singur utilizator.

**Recomandare (nu necesită cod nou):**
1. Păstrează conturile actuale A, B, C pentru testarea **manuală**. Ele conțin istoricul verificărilor (StudyMate,
   Brew & Work, EcoBox).
2. Creează trei conturi **noi**, folosite doar de testul automat, din aplicație (Vercel Preview):
   - înregistrare și confirmarea emailului;
   - A₂: profil completat, Creator;
   - B₂: profil completat, Creator;
   - C₂: doar Investitor.
3. În GitHub → Settings → Secrets, înlocuiește valorile `BUILDIT_TEST_A/B/C_*` cu noile conturi. Nu trimite
   emailurile sau parolele în conversație.
4. Adaugă cele trei conturi noi în lista de excludere (comanda de mai jos).

Datele generate până acum de testul automat sunt aproape în întregime eliminate. Proiectele temporare au fost
șterse la final, iar cererile lor au dispărut odată cu ele.

```sql
-- Adaugă un cont de test automat (înlocuiește adresa direct în SQL Editor)
insert into private.stats_excluded (user_id, note)
select id, 'test automat' from auth.users where email = 'ADRESA_CONTULUI_DE_TEST'
on conflict (user_id) do nothing;

-- Scoate un cont din listă
delete from private.stats_excluded
where user_id = (select id from auth.users where email = 'ADRESA_CONTULUI_DE_TEST');

-- Câte conturi sunt excluse (fără a afișa emailuri)
select count(*) as conturi_excluse from private.stats_excluded;
```

Excluderea se aplică și evenimentelor generate **înainte** de adăugarea în listă, cât timp nu au trecut 13 luni.

## 6. Pași în Supabase (buildit-dev)

1. Deschide fișierul `supabase/migrations/20261231000000_admin_dashboard.sql` din ramura
   `claude/epic-brahmagupta-5n4fs3` (GitHub → fișier → „Raw”) și copiază tot conținutul.
2. Supabase → proiectul **buildit-dev** → **SQL Editor** → New query → lipește → **Run**.
   Rezultat așteptat: „Success. No rows returned”.
3. Rulează **verificarea structurii**:

   ```sql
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
     (select count(*) from private.stats_meta) as metadate;
   ```

   Rezultat așteptat: **`4 | true | 2 | true | 8 | 1`**.

4. Rulează **verificarea completării inițiale**. Verifică faptul că fiecare cerere, conexiune și proiect existent are
   evenimentul corespunzător și că nu există dubluri:

   ```sql
   select
     (select count(*) from public.collab_requests q where not exists (select 1 from private.stat_events e where e.ref_id = q.id and e.kind = 'cerere_trimisa'))
     + (select count(*) from public.invest_requests q where not exists (select 1 from private.stat_events e where e.ref_id = q.id and e.kind = 'cerere_trimisa')) as cereri_fara_eveniment,
     (select count(*) from public.collab_matches m where not exists (select 1 from private.stat_events e where e.ref_id = m.id and e.kind = 'conexiune_noua'))
     + (select count(*) from public.invest_matches m where not exists (select 1 from private.stat_events e where e.ref_id = m.id and e.kind = 'conexiune_noua')) as conexiuni_fara_eveniment,
     (select count(*) from public.projects p where not exists (select 1 from private.stat_events e where e.ref_id = p.id and e.kind = 'proiect_creat')) as proiecte_fara_eveniment,
     (select count(*) from (select ref_id from private.stat_events where kind in ('cerere_trimisa', 'conexiune_noua', 'proiect_creat')
        group by ref_id, kind having count(*) > 1) d) as dubluri,
     (select count(*) from private.stat_events where backfilled and actor_id is not null) as autori_in_completare;
   ```

   Rezultat așteptat: **`0 | 0 | 0 | 0 | 0`**.

5. Rulează **verificarea conturilor** (doar numere, fără emailuri):

   ```sql
   select
     (select count(*) from public.profiles p join auth.users u on u.id = p.id where u.email_confirmed_at is null) as profiluri_neconfirmate,
     (select count(*) from private.stats_excluded) as conturi_excluse,
     (select activity_started_at is null from private.stats_meta) as activitate_neinceputa;
   ```

   Rezultat așteptat: `? | 0 | true`. Primul număr depinde de conturile tale: probabil 0, dacă toate conturile au
   emailul confirmat. Notează-l, ca să-l comparăm cu panoul din 9.1-B.

6. **Nu adăuga încă nicio excludere.** Mai întâi stabilim conturile pentru testul automat (secțiunea 5).

7. Opțional: pe PR #2, scoate și pune la loc eticheta `verifica-buildit-dev`. Verificările existente trebuie să treacă
   în continuare; triggerele noi nu schimbă comportamentul aplicației. Testul automat generează evenimente pentru
   conturile lui; după ce acestea sunt adăugate în lista de excludere, evenimentele nu mai sunt numărate.

**De ce nu apelăm `admin_dashboard` din SQL Editor:** SQL Editor nu rulează ca un cont autentificat, deci funcția
răspunde corect cu „Acces restricționat” (42501). Valorile vor fi vizibile în panou, după 9.1-B, cu contul de
administrator. Panoul actual (etapa 9) rămâne neschimbat până atunci. El folosește în continuare
`admin_platform_stats`, care numără și conturile neconfirmate sau de test.

## 7. Teste (local)

| Test | Ce verifică | Unde |
|---|---|---|
| `npm run test:db` → `tests/db/admin-dashboard.test.sql` | 105 verificări, în ambele moduri de expunere (vezi lista de mai jos) | **Local**, Postgres temporar |
| `npm test` | conținutul migrației: RLS, revocări, verificarea administratorului, 13 luni; fără `service_role`, politici noi, mesaje sau date financiare private; `admin_platform_stats` nemodificată | **Local** |

Verificările din `admin-dashboard.test.sql`:
- **acces:** doar administratorul (42501 pentru utilizatori obișnuiți, utilizatori cu ambele roluri și vizitatori);
  tabelele sunt inaccesibile prin API; funcțiile interne nu pot fi apelate;
- **completarea inițială:** o singură dată, chiar dacă migrarea rulează de două ori;
- **jurnalul:** trimitere, acceptare, reactivare (aceeași conexiune), publicare, propunere, creare, salvare;
- **`note_activity`:** un rând pe zi, administratorul nu este înregistrat;
- **valori `null` și date de disponibilitate** cât timp datele nu acoperă perioada;
- **valorile exacte pentru 7, 30 și 90 de zile și „Tot timpul”:**
  - utilizatori, neconfirmați, excluși;
  - activi, au interacționat;
  - activare, retenție;
  - proiecte, industrii, stadii;
  - cereri pe stări, timp median, conexiuni noi, active și reactivate;
  - grafice;
- **comparații:** `null` acolo unde perioada anterioară nu este acoperită;
- **confidențialitate:** fără identificatori, emailuri, titluri, mesaje sau oferte în rezultat;
- **excluderea** este reversibilă; confirmarea emailului;
- **ștergerea unui cont:** istoricul rămâne fără identificatori; contul exclus este șters complet;
- **eliminarea la 13 luni:** automată, cel mult o dată pe zi, și manuală.

Testele bazei de date existente (277 + 119 + 124 + 39 și concurența) trec neschimbate, cu triggerele noi active.

Neverificat pe buildit-dev: migrarea nu este aplicată. Verificarea automată a funcției pe buildit-dev face parte
din 9.1-C.

## 8. Limite cunoscute

- **Istoricul dinainte de migrare** se reconstituie doar din ce există acum:
  - nu se pot reconstitui cererile proiectelor deja șterse;
  - nici reactivările sau încheierile intermediare;
  - nici activitatea.

  Valorile care ar depinde de acestea sunt `null`.
- **La numere mici**, un agregat poate indica indirect o persoană (de exemplu, „1 Investitor acceptă propuneri”).
  Panoul nu are liste și nici detalieri.
- **Activitatea zilnică este o dată personală nouă.** Când platforma va avea utilizatori reali, informarea privind
  datele personale trebuie să menționeze înregistrarea zilelor de utilizare și păstrarea lor timp de 13 luni.
- **Un cont șters din Authentication → Users** dispare din totalul utilizatorilor și din evoluția lor; cererile și
  conexiunile lui rămân doar ca număr.
