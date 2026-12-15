# Etapa 7 · Cereri de colaborare și Match reciproc

Stare: **implementată pe ramura PR #2** (15 decembrie 2026). Migrarea **nu** este aplicată pe
buildit-dev; o aplici tu, din SQL Editor. Production nu este modificat.

Decizii aprobate: D1–D6 din [propunere-etapa-7-cereri-colaborare.md](propunere-etapa-7-cereri-colaborare.md).
În afara etapei: mesagerie, notificări push, colaborări între două proiecte, conexiuni cu investitorii,
statisticile propriu-zise. Etapa 8 este doar notată: [note-etapa-8-investitori.md](note-etapa-8-investitori.md).

---

## Ce se schimbă pentru utilizatori

**Match → Oameni · Proiecte · Cereri.** A treia filă, „Cereri”, are la rândul ei trei file:
- **Primite**: invitații în proiecte și solicitări de alăturare la proiectele tale, cu „Acceptă” și „Refuză”;
- **Trimise**: cererile tale în așteptare, cu „Retrage cererea”;
- **Match-uri**: conexiunile active și cele încheiate.

Sub fiecare listă apar cererile încheiate din ultimele 30 de zile (refuzate, retrase, închise automat).

Numărul cererilor primite în așteptare apare:
- pe pictograma **Match** din meniul de jos;
- pe fila „Cereri”;
- pe fila „Primite”.

Pe pagina de start există și accesul rapid „Cereri și Match-uri”.

**Profilul unei persoane → „Invită în proiect”.**
- Butonul apare doar dacă persoana are rolul Creator și a bifat „Vreau să mă alătur unui proiect”.
- Trebuie să ai cel puțin un proiect publicat care caută Colegi sau Parteneri.
- Proiectul ales în „Găsește colaboratori” este **preselectat**; îl poți schimba din listă.
- Mesajul este opțional, cu un contor de 500 de caractere.
- Dacă persoana a cerut deja să se alăture acelui proiect, fereastra anunță că invitația creează imediat
  un Match, iar butonul devine „Invită și fă Match”.
- Pe profil vezi, pentru fiecare proiect al tău, starea relației cu persoana: cerere trimisă, cerere
  primită, Match activ sau data de la care poți trimite din nou.

**Pagina proiectului altcuiva → „Vreau să mă alătur”** (doar în modul Creator, doar pentru proiectele
care caută Colegi sau Parteneri):
- dacă nu ai bifat „Vreau să mă alătur unui proiect”, o **confirmare explicită** îți explică faptul că
  profilul tău va apărea în „Descoperă oameni”. „Activează și continuă” bifează opțiunea și deschide
  fereastra de solicitare (decizia D2, varianta completă, nu doar un link spre profil);
- după trimitere, pagina arată „Ai trimis o solicitare…”. Dacă ai primit o invitație, poți accepta
  direct. Dacă aveți Match, apare „Aveți un Match”. După un refuz sau după o conexiune încheiată de
  proprietar apare data de la care poți trimite din nou.

**Proiectul tău** arată, când există, numărul cererilor primite, al invitațiilor trimise și al
Match-urilor, cu link spre „Cereri”.

**Fereastra „Match realizat!”** apare imediat după acceptare sau după un interes reciproc. „Vezi
Match-urile” deschide fila Match-uri.

**Setări:**
- dacă debifezi „Vreau să mă alătur unui proiect” și ai cereri în așteptare în care tu te-ai alătura,
  un avertisment arată câte se vor închide la salvare;
- textul de la „Vizibilitate după Match” explică acum regula reală: contactul apare doar într-un
  Match activ și doar dacă îți dai acordul. Acordul se poate retrage oricând.

**Etapa 6, îmbunătățire UX:** sub selectorul din Descoperă oameni scrie acum „Descoperă persoane care
au cel puțin o competență sau un rol în comun cu proiectul tău.”

---

## Reguli (aplicate în baza de date, nu doar în interfață)

| Regulă | Unde |
|---|---|
| Invitație: doar proprietarul unui proiect publicat care caută Colegi/Parteneri, către un Creator cu „Vreau să mă alătur” | `send_collab_request` (PT404 altfel) |
| Solicitare: doar un Creator cu „Vreau să mă alătur” (PT412 → aplicația oferă activarea); Investitorii nu pot trimite (42501) | `send_collab_request` |
| O singură cerere în așteptare pentru aceeași pereche proiect–persoană, indiferent de sens | index unic parțial `collab_requests_one_pending` + blocare pe pereche |
| Cerere în sens opus → Match imediat („reciproc”), inclusiv la trimiteri simultane | blocare tranzacțională pe pereche |
| Match-uri distincte pe proiecte diferite pentru aceleași două persoane | `unique (project_id, member_id)` |
| Refuz → aceeași cerere (același sens) se poate retrimite după 30 de zile (PT423, cu data în mesaj) | `send_collab_request` |
| Retragerea nu blochează retrimiterea | idem |
| Conexiune încheiată de oricare participant; celălalt poate trimite o cerere nouă pentru același proiect după 30 de zile | `end_collab_match`, `send_collab_request` |
| Reactivarea unui Match pentru aceeași pereche folosește **același rând**: statisticile cumulative nu cresc artificial; `ended_at` deosebește active de istorice; `first_matched_at` se păstrează | `private.collab_upsert_match` |
| Maximum 20 de cereri trimise în 24 de ore (inclusiv retrase), maximum 30 în așteptare (PT429) | `send_collab_request` |
| Mesaj opțional ≤ 500 de caractere (22001) | funcție + constrângere pe coloană |
| Închidere automată (fără blocare de 30 de zile) când proiectul e retras sau nu mai caută Colegi/Parteneri, ori persoana debifează „Vreau să mă alătur”. Match-urile rămân | triggere `projects_collab_after_update`, `profiles_collab_after_update` |
| Cererea retrasă rămâne vizibilă doar expeditorului (ajustare, migrarea `20261222000000`) | RLS + `my_collab_requests` |
| Doar destinatarul răspunde, doar expeditorul retrage; o cerere care nu mai e în așteptare → PT409 | `respond_collab_request`, `withdraw_collab_request` |
| Cererile, mesajele și Match-urile sunt vizibile doar celor doi participanți; fără scrieri directe în tabele | RLS + granturi doar `select` |
| Contactul (email, link) celuilalt apare doar într-un Match **activ** și doar dacă **acela** și-a dat acordul. Implicit ascuns; dispare la retragerea acordului sau la încheierea conexiunii | `my_collab_matches` |
| Datele financiare private și linkurile spre plan rămân doar ale proprietarului, și după Match | neschimbat (`project_private`) |
| Ștergerea unei ciorne șterge cererile ei; Match-urile rămân în istoric, cu titlul salvat | `on delete cascade` / `on delete set null` |

Coduri de eroare noi:
- PT412: activează „Vreau să mă alătur”;
- PT423: încă 30 de zile;
- PT429: limită atinsă.

Coduri existente folosite și aici: PT404, PT409, 22001, 22023, 42501.

---

## Date și acces (migrarea `20261220000000_collab_requests.sql`)

Link: [supabase/migrations/20261220000000_collab_requests.sql](https://github.com/bealov/buildit/blob/claude/epic-brahmagupta-5n4fs3/supabase/migrations/20261220000000_collab_requests.sql)

- Adaugă tabelele `collab_requests` și `collab_matches`. Ambele au RLS activ și sunt doar citibile de
  participanți (`grant select`, fără insert/update/delete pentru utilizatori).
- Funcțiile pentru utilizatori sunt `send_collab_request`, `respond_collab_request`,
  `withdraw_collab_request`, `end_collab_match`, `my_collab_requests` și `my_collab_matches`.
  - Sunt SECURITY DEFINER cu `search_path` gol.
  - Fiecare pas verifică `auth.uid()`.
  - Vizitatorii nu le pot apela.
- Funcțiile interne și cele două triggere stau în schema `private`.
- Nu modifică migrările anterioare și nu modifică datele existente (proiecte, profiluri, roluri).
- Poate fi rulată de mai multe ori.

### Aplicarea pe buildit-dev

1. Supabase → proiectul **buildit-dev** → SQL Editor → New query.
2. Copiază tot conținutul fișierului de mai sus și apasă Run. Rezultatul trebuie să fie „Success. No
   rows returned”.
3. Rulează interogarea de verificare (doar citire):

```sql
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('collab_requests', 'collab_matches') and rowsecurity) as tabele_cu_rls,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('send_collab_request', 'respond_collab_request', 'withdraw_collab_request', 'end_collab_match', 'my_collab_requests', 'my_collab_matches')) as functii,
  (select bool_and(not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like '%collab%') as vizitatori_fara_acces,
  (select bool_and(not has_table_privilege('authenticated', t, op)) from unnest(array['public.collab_requests', 'public.collab_matches']) t,
    unnest(array['INSERT', 'UPDATE', 'DELETE']) op) as fara_scrieri_directe,
  (select count(*) from pg_trigger where tgname in ('projects_collab_after_update', 'profiles_collab_after_update')) as triggere,
  (select count(*) from public.collab_requests) + (select count(*) from public.collab_matches) as randuri;
```

**Rezultat așteptat:** `2 | 6 | true | true | 2 | 0`:
- 2 tabele cu RLS activ;
- 6 funcții;
- vizitatorii nu le pot apela;
- utilizatorii nu pot scrie direct în tabele;
- 2 triggere;
- 0 rânduri, adică nicio cerere încă.

Aceeași interogare este verificată automat în `tests/db/collab.test.sql`.

Dacă aplicația afișează „Cererile de colaborare nu sunt încă disponibile în baza de date…”, migrarea
nu a fost aplicată.

---

## Testare

| Tip | Ce acoperă | Unde a rulat |
|---|---|---|
| Baza de date | 114 verificări: tranziții, permisiuni, dubluri, Match reciproc, 30 de zile, limite, închideri automate, confidențialitate, reactivare pe același rând, ștergere | **Local**: Postgres 16 temporar (`npm run test:db`), ambele moduri de expunere |
| Concurență | 17 verificări cu sesiuni `psql` paralele: invitație + solicitare simultane → exact un Match (determinist și în rafală, 8 perechi); 4 trimiteri identice → o cerere; acceptare vs. retragere în ambele ordini; încheiere simultană; 25 de invitații paralele → exact 20 | **Local**, `tests/db/concurrency.sh`. Testul pică dacă se elimină blocarea pe pereche (verificat) |
| Unitare și randare | API, stări derivate, mesaje, texte, ecrane | Local, `npm test` |
| Browser | flux complet cu două conturi, D2, refuz, Match reciproc, contact, încheiere, insigna, telefon | Local, Chromium, **server Supabase simulat**, 360 / 390 / 1366 px (`npm run test:e2e`) |
| buildit-dev | citiri, permisiuni, scrieri pe un proiect temporar | GitHub Actions „Permisiuni buildit-dev”, după aplicarea migrării |

### D6 · ce se verifică automat pe buildit-dev și de ce fără Match

Un Match nu poate fi șters de aplicație: rămâne în istoric pentru statistici, iar ștergerea ar cere
drepturi administrative. Prin urmare, testul automat **nu creează Match-uri pe buildit-dev**.

Ce face testul:
1. A publică un singur proiect temporar („Test automat — se șterge”, vizibil câteva secunde).
2. B trimite o solicitare. Testul verifică:
   - dublura;
   - vizibilitatea;
   - permisiunile;
   - mesajul de peste 500 de caractere;
   - retragerea și retrimiterea;
   - refuzul și blocarea de 30 de zile;
   - invitația în sens opus;
   - închiderea automată la retragerea proiectului.
3. Proiectul este retras și șters. Cererile lui se șterg în cascadă, deci **nu rămân date** și
   limitele anti-spam (numărate pe rândurile existente) nu sunt consumate.

Condiții:
- dacă B nu are deja rolul Creator și „Vreau să mă alătur”, scrierile apar ca „omis”;
- profilul lui B nu este modificat, pentru că debifarea ar închide cererile reale ale lui B.

Acceptarea, Match-ul, contactul și încheierea se verifică local și manual.

---

## Pași manuali în browser (Vercel Preview + buildit-dev)

Conturi folosite:
- **Proprietarul StudyMate**: contul tău principal;
- **Maria**: proprietara EcoBox;
- **Denisa**.

Toți sunt în modul Creator. Atenție: acești pași creează date reale pe buildit-dev (cereri și
Match-uri). Match-urile rămân în istoric și după încheiere.

0. **Verificare.** Aplică migrarea. Interogarea de verificare trebuie să dea `2 | 6 | true | true | 2 | 0`.
1. **Invitație cu proiect preselectat** (proprietarul StudyMate):
   1. StudyMate → „Găsește colaboratori” → cardul Denisei → „Vezi profilul”. Sub profil apare „Invită
      în proiect”, iar contactul Denisei nu apare.
   2. „Invită în proiect” → StudyMate este deja ales. Scrie un mesaj scurt (contorul arată n/500) →
      „Trimite invitația”.
   3. Așteptat: mesajul „Invitația pentru «StudyMate» a fost trimisă.” Pe profil apare „cerere
      trimisă, în așteptare”.
2. **Retragere** (același cont):
   1. Match → Cereri → Trimise → „Retrage cererea” → „Retrasă de tine”.
   2. Trimite din nou invitația de pe profilul Denisei. Este acceptată imediat (retragerea nu blochează).
3. **Acceptare → Match** (Denisa):
   1. Pictograma Match din meniul de jos arată **1**.
   2. Match → Cereri → Primite (1): „Te invită în proiect”, cu mesajul → „Acceptă”.
   3. Apare fereastra „Match realizat!”. „Vezi Match-urile” arată „Match activ”, iar insigna dispare.
   4. Fără acord, apare „… nu a ales să își afișeze datele de contact după Match.”
4. **Contact doar cu acord:**
   1. Denisa: Setări → „Arată emailul după confirmare” → Salvează.
   2. Proprietarul: Match → Cereri → Match-uri → „Actualizează lista”. Apare emailul Denisei.
   3. Denisa debifează opțiunea. După „Actualizează lista”, emailul dispare.
   4. Datele financiare și linkurile spre planul StudyMate nu sunt vizibile Denisei pe pagina proiectului.
5. **Încheiere** (proprietarul):
   1. Match-uri → „Încheie conexiunea”. Confirmarea menționează cele 30 de zile → „Încheie conexiunea”.
   2. Conexiunea apare la „Conexiuni încheiate”.
   3. Denisa vede „Încheiată de …”, cu data de la care poate trimite din nou. Pe pagina StudyMate apare
      aceeași dată, fără butonul „Vreau să mă alătur”.
6. **Solicitare cu activarea opțiunii (D2)** (Maria, dacă nu are bifat „Vreau să mă alătur”):
   1. Deschide StudyMate (Match → Proiecte) → „Vreau să mă alătur”.
   2. Confirmarea explică faptul că profilul va apărea în „Descoperă oameni” → „Activează și continuă”
      → mesaj → „Trimite solicitarea”.
   3. Așteptat: „Ai trimis o solicitare…”. În Setări, opțiunea este bifată.
7. **Refuz și 30 de zile** (proprietarul StudyMate):
   1. Pagina StudyMate arată „1 cerere primită în așteptare” → „Vezi cererile”.
   2. „Refuză”. Confirmarea menționează 30 de zile → „Refuză cererea”.
   3. Maria: pagina StudyMate arată „Solicitarea ta a fost refuzată. Poți trimite o solicitare nouă
      după …”.
8. **Match reciproc:**
   1. Denisa: deschide EcoBox → „Vreau să mă alătur” → „Trimite solicitarea”.
   2. Maria: profilul Denisei → „Invită în proiect” → EcoBox.
   3. Fereastra anunță „Invitația va crea imediat un Match.” → „Invită și fă Match” → „Match realizat!”.
9. **Închidere automată** (opțional):
   1. O persoană trimite o solicitare pentru un proiect.
   2. Proprietarul retrage proiectul din publicare.
   3. Expeditorul vede la Trimise „Închisă automat: proiectul nu mai este disponibil” și poate cere din
      nou după republicare.
10. **Telefon** (iPhone, Safari):
    - filele Oameni · Proiecte · Cereri și Primite · Trimise · Match-uri încap pe ecran;
    - insigna de pe Match este lizibilă;
    - ferestrele de invitație și de confirmare nu depășesc ecranul;
    - butoanele „Acceptă” și „Refuză” sunt ușor de atins.

Spune-mi ce trece și ce nu. În TEST-REPORT trec doar ce îmi confirmi.

---

## Ajustări după testarea manuală (15 decembrie 2026)

1. **Cererile retrase sunt vizibile doar expeditorului**, cu mențiunea „Retrasă de tine”. Destinatarul
   nu mai vede cererea, mesajul sau istoricul ei. Regula se aplică în baza de date, atât în lista din
   aplicație, cât și la citirea directă a tabelului (RLS). Rândul rămâne în tabel, deci limita de 20 de
   cereri trimise în 24 de ore (care include și cererile retrase) funcționează în continuare.
   Migrare nouă: [supabase/migrations/20261222000000_collab_withdrawn_sender_only.sql](https://github.com/bealov/buildit/blob/claude/epic-brahmagupta-5n4fs3/supabase/migrations/20261222000000_collab_withdrawn_sender_only.sql).
2. **„Ultimele 30 de zile” apare doar când există elemente vizibile.** Aplicația ascunde și ea cererile
   retrase primite, deci istoricul nu rămâne gol nici înainte de aplicarea migrării.
3. **Fotografiile de profil apar în Cereri și Match-uri.** Folosesc același mecanism ca „Descoperă
   oameni”: URL-uri temporare, un singur apel, bucket privat și doar fotografia din folderul persoanei.
   Fără fotografie (sau dacă încărcarea eșuează) rămân inițialele.
4. **Numele sau fotografia deschide profilul.** Butonul de jos devine „Înapoi la Cereri”. La revenire
   (prin acest buton sau prin „Înapoi”) se păstrează fila (Primite, Trimise sau Match-uri) și poziția
   în listă.

### Aplicarea ajustării pe buildit-dev

În SQL Editor, rulează fișierul `20261222000000_collab_withdrawn_sender_only.sql`, după migrarea etapei 7.
Apoi rulează verificarea (doar citire):

```sql
select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'collab_requests'
     and policyname = 'collab_requests_select_participant' and qual like '%retrasa%') as regula_rls,
  (select pg_get_functiondef('public.my_collab_requests()'::regprocedure) like '%<> ''retrasa''%') as lista_aplicatiei;
```

**Rezultat așteptat:** `1 | true`. Verificarea este testată automat în `tests/db/collab.test.sql`.

Pași manuali:
1. Maria trimite o solicitare cu un mesaj, apoi o retrage. La ea apare „Retrasă de tine”, cu mesajul.
2. Beatrice: la Primite nu apar nici cererea, nici mesajul. Fără alte elemente în istoric, secțiunea
   „Ultimele 30 de zile” nu apare.
3. În Cereri, persoanele cu fotografie o au afișată; celelalte au inițialele.
4. Derulează lista, apasă pe numele sau fotografia unei persoane, apoi pe „Înapoi la Cereri”. Revii
   pe aceeași filă, în același loc. Verifică și pe iPhone.
