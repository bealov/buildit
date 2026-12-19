# Etapa 8 · Conexiuni între Creatori și Investitori

**Stare:** implementată pe ramura `claude/epic-brahmagupta-5n4fs3` (PR #2, fără merge), 18 decembrie 2026.
Migrarea **nu este aplicată** pe buildit-dev. Production nu este modificat.

Deciziile aprobate sunt E1–E7 din [propunere-etapa-8-investitori.md](propunere-etapa-8-investitori.md),
împreună cu completările din mesajul de aprobare. **E6 a fost modificată** pe 18 decembrie 2026, înainte de
aplicarea migrării (vezi mai jos).

Un **Match** înseamnă doar că ambele părți vor să înceapă o discuție. Nu reprezintă o investiție și nu
creează obligații contractuale. Platforma nu procesează plăți și nu verifică părțile.

---

## Ce se schimbă pentru utilizatori

### Investitor

- **Match** are trei file: **Oportunități · Salvate · Cereri**.
  - **Oportunități:** proiecte publicate ale altor persoane care caută investiție. Cardul arată un rezumat al
    ofertei, de exemplu „Oferta: Participație 10%”.
    - Filtre: căutare, industrie, stadiu, oraș (opțional cu Remote), **suma totală căutată** (de la / până la;
      „Investiție de stabilit” se poate include separat) și **tipul ofertei** (oricare dintre cele alese).
    - Pe fiecare card, iconița de semn de carte salvează proiectul.
  - **Salvate:** proiectele salvate, cele mai recente primele. Un proiect retras apare ca „Proiect
    indisponibil” și poate fi eliminat. Limită: 200.
  - **Cereri:** Primite (propuneri de la Creatori) · Trimise (interesul tău) · Match-uri.
- **Pagina proiectului** (proiect care caută investiție):
  - oferta completă: variantele, destinația, dacă acceptă mai mulți investitori, contribuția minimă și
    dacă sunt negociabile;
  - butoanele „Salvează proiectul” și **„Sunt interesat”**, cu un mesaj opțional de cel mult 500 de caractere;
  - starea curentă: interes trimis, propunere primită (cu „Acceptă propunerea”), Match sau blocat 30 de zile.
- **Setări → „Accept propuneri de la Creatori”** este implicit oprit și se salvează imediat.
  - Doar cu opțiunea activă, investitorul apare în lista Investitorilor și poate primi propuneri.
  - Dacă o dezactivezi, propunerile în așteptare se închid automat (cu confirmare).
  - Dezactivarea devine posibilă doar după ce cererile s-au încărcat, ca fereastra de confirmare să nu fie
    sărită. Până atunci apare „Se verifică propunerile în așteptare…”. Dacă încărcarea eșuează, opțiunea
    rămâne activă și blocată, cu un mesaj și butonul „Încearcă din nou”. Activarea nu depinde de cereri.
  - Interesul trimis de tine rămâne activ.
- **Descoperă** arată toate proiectele publicate, ca răsfoire generală. O notă trimite la Match → Oportunități
  pentru filtrele de investiție, ca acestea să nu fie dublate.
- Nu există contraoferte.

### Creator

- Match are patru file: **Oameni · Proiecte · Investitori · Cereri**.
- **Investitori:** doar investitorii care acceptă propuneri, cu căutare, industrie de interes și oraș.
  Bugetul și preferințele private nu apar niciodată.
- **Profilul unui investitor → „Propune proiectul”:** alegi unul dintre proiectele tale publicate care caută
  investiție.
  - Dacă investitorul și-a arătat deja interesul pentru acel proiect, propunerea creează imediat un Match.
  - Dacă investitorul nu acceptă propuneri, apare o explicație în loc de buton. Excepția este investitorul
    care și-a arătat deja interesul.
- **Pe propriul proiect (E7):** „N investitori interesați · M Match-uri active (vizibil doar ție)”, cu
  „Vezi cererile”. Nimeni altcineva nu vede numărul.
- **Cereri:** cererile de colaborare și cele de investiție apar împreună. Când lista conține ambele tipuri,
  fiecare cerere are eticheta „Colaborare” sau „Investiție”.
- Se aplică regulile etapei 7: acceptare, refuz cu 30 de zile, retragere vizibilă doar expeditorului, contact
  doar în Match activ și cu acord, încheierea conexiunii.

### Oferta proiectului (E4, E5)

În pasul 6 al formularului de proiect, când este bifat „Investiție”, apare „Ce oferi investitorilor?”.

| Câmp | Regulă |
|---|---|
| Variante (selecție multiplă) | Participație (%), Procent din profit (% + perioadă în luni), Rambursare cu dobândă (dobândă anuală + perioadă), Negociabil, Altă formă (text ≤ 300) |
| Destinația investiției | obligatorie, ≤ 500 de caractere |
| Accept mai mulți investitori | da / nu; dacă da, **Contribuția minimă** (opțională, ≤ suma căutată, dacă suma este cunoscută) |
| Condiții negociabile | apare doar dacă există o variantă concretă și „Negociabil” nu este ales |

- Procentele sunt între 0 și 100, cu cel mult două zecimale. Dobânda poate fi 0. Perioadele sunt între 1 și
  240 de luni.
- Câmpurile variantelor nealese se golesc automat.
- **Obligatorie** la publicare și la orice salvare a unui proiect publicat care caută investiție. Altfel
  apare eroarea PT428, cu mesaj clar în formular.
- Ciornele pot rămâne incomplete.
- Proiectele publicate înainte de migrare **nu sunt completate automat**. Rămân vizibile, cu textul „Oferta
  nu este precizată încă”, până la prima editare. La editare, oferta devine obligatorie. Doar proprietarul
  vede „Completează oferta”.
- Oferta este vizibilă tuturor utilizatorilor autentificați. Cardul arată rezumatul, iar pagina proiectului
  arată detaliile. Sub ofertă apare avertismentul: oferta este orientativă, nu reprezintă o obligație
  contractuală, iar platforma nu oferă consultanță juridică sau financiară.

### E6 modificată · fără statistici pentru utilizatori

Statisticile generale ale platformei sunt accesibile **exclusiv unui cont de administrator**, conform
cerinței clarificate a profesorului.
- „BuildIT în cifre” a fost eliminat de pe Acasă.
- Funcția `platform_stats()` a fost scoasă din migrarea etapei 8. Migrarea nu fusese aplicată, deci nu a fost
  rescrisă o migrare aplicată.
- Utilizatorii obișnuiți nu au acces la statistici nici prin interfață, nici prin API.
- Panoul de administrare, cu acces restricționat și în baza de date, se face în **etapa 9**, cu migrare
  separată. Regulile de numărare (fără dubluri, istoricul inclus, conexiunile nu sunt investiții) se păstrează
  acolo.

---

## Reguli aplicate în baza de date

- **Tabele separate (E1):** `invest_requests` și `invest_matches`, cu limite proprii:
  - 20 de cereri trimise în 24 de ore;
  - 30 de cereri în așteptare;
  - mesaj ≤ 500 de caractere;
  - o singură cerere activă per pereche proiect–investitor;
  - 30 de zile după refuz sau după încheierea conexiunii de către cealaltă persoană.
- Interesul reciproc (interes + propunere pe aceeași pereche) creează imediat un Match. Un Match reactivat
  folosește același rând.
- **Buget confidențial (E2):** bugetul și stadiul preferat (`profiles_private`) nu sunt citite de nicio
  funcție nouă. Testele verifică explicit că nu apar în rezultate.
- **Acord explicit (E3):** `profiles.open_to_proposals` este implicit `false`. Fără acord, investitorul nu apare
  în listă, iar propunerea către el este refuzată (PT404).
- **E7:** cererile sunt citibile doar de cei doi participanți (RLS). Numărul investitorilor interesați se
  calculează din cererile proprietarului.
- **Închideri automate:**
  - dacă proiectul nu mai este publicat sau nu mai caută investiție, cererile în așteptare se închid;
  - dacă investitorul dezactivează „Accept propuneri”, propunerile în așteptare se închid.
- **Proiecte salvate:** doar Investitorii, doar proiecte publicate ale altora; fiecare își vede doar salvările
  proprii.
- Utilizatorii nu pot scrie direct în tabelele de cereri și Match-uri; totul trece prin funcții care verifică
  `auth.uid()`.

---

## Migrarea `20261229000000_investor_connections.sql`

Link: [supabase/migrations/20261229000000_investor_connections.sql](https://github.com/bealov/buildit/blob/claude/epic-brahmagupta-5n4fs3/supabase/migrations/20261229000000_investor_connections.sql)

- Adaugă:
  - coloana `profiles.open_to_proposals`;
  - tabelele `project_offers`, `invest_requests`, `invest_matches` și `saved_projects`, toate cu RLS;
  - nouă funcții pentru utilizatori: `send_invest_request`, `respond_invest_request`, `withdraw_invest_request`,
    `end_invest_match`, `my_invest_requests`, `my_invest_matches`, `discover_opportunities`,
    `my_saved_projects`, `discover_investors`;
  - triggerele pentru oferta obligatorie și închiderile automate.
- Recreează `save_project` (aceeași semnătură), ca să salveze și oferta.
- Funcțiile cu efecte sunt SECURITY DEFINER, cu `search_path` gol; funcțiile de citire sunt SECURITY INVOKER.
  Vizitatorii nu le pot apela.
- Nu modifică migrările anterioare și nu modifică datele existente. Poate fi rulată de mai multe ori.
- Necesită toate migrările anterioare, inclusiv `20261222000000_collab_withdrawn_sender_only.sql` (aplicată).

### Aplicarea pe buildit-dev

1. Supabase → proiectul **buildit-dev** → SQL Editor → New query.
2. Copiază tot conținutul fișierului de mai sus și apasă Run. Rezultatul trebuie să fie „Success. No rows
   returned”.
3. Rulează interogarea de verificare (doar citire):

```sql
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('project_offers', 'invest_requests', 'invest_matches', 'saved_projects') and rowsecurity) as tabele_cu_rls,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('send_invest_request', 'respond_invest_request', 'withdraw_invest_request', 'end_invest_match',
      'my_invest_requests', 'my_invest_matches', 'discover_opportunities', 'my_saved_projects', 'discover_investors')) as functii,
  (select bool_and(not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('send_invest_request', 'respond_invest_request', 'withdraw_invest_request', 'end_invest_match',
      'my_invest_requests', 'my_invest_matches', 'discover_opportunities', 'my_saved_projects', 'discover_investors')) as vizitatori_fara_acces,
  (select bool_and(not has_table_privilege('authenticated', t, op)) from unnest(array['public.invest_requests', 'public.invest_matches']) t,
    unnest(array['INSERT', 'UPDATE', 'DELETE']) op) as fara_scrieri_directe,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'open_to_proposals') as coloana_profil,
  (select count(*) from pg_trigger where tgname in ('projects_offer_required', 'project_offers_required', 'projects_invest_after_update')) as triggere;
```

**Rezultat așteptat:** `4 | 9 | true | true | 1 | 3`:
- 4 tabele noi cu RLS activ;
- 9 funcții;
- vizitatorii nu le pot apela;
- utilizatorii nu pot scrie direct în cereri și Match-uri;
- coloana `open_to_proposals` există;
- 3 triggere.

Aceeași interogare este verificată automat în `tests/db/invest.test.sql`.

**Înainte de aplicare**, aplicația funcționează ca până acum:
- Oportunitățile, Investitorii, Salvatele și Cererile de investiție afișează „Funcțiile pentru investitori nu
  sunt încă disponibile în baza de date…”;
- cererile de colaborare din etapa 7 funcționează normal.

---

## Testare

| Tip | Ce acoperă | Unde a rulat |
|---|---|---|
| Baza de date | `invest.test.sql` **124/0**: oferta (validări, PT428, ciorne, proiecte vechi), cereri, Match reciproc, 30 de zile, limite, închideri automate, acord explicit, E2, E7, salvate, oportunități, investitori, lipsa statisticilor pentru utilizatori, interogarea de verificare. Tot aici: `rls.test.sql` 277/0 și `collab.test.sql` 119/0 | **Local**: Postgres 16 temporar (`npm run test:db`), ambele moduri de expunere |
| Concurență | `invest-concurrency.sh` 9/9: rafală interes + propunere → exact o conexiune; 4 trimiteri identice → o cerere; acceptare vs. retragere; 25 de cereri paralele → exact 20. Plus concurența etapei 7 (17/17) | **Local** |
| Unitare și randare | `npm test`: 93 de teste unitare și 941 de verificări de randare (ofertă, filtre, API, stări, E7, Cereri mixte, Acasă fără statistici, Setări) | **Local** |
| Browser | `npm run test:e2e`: 46 de pași. Etapa 8 acoperă publicarea cu ofertă obligatorie, Descoperă pentru Investitor, Oportunități cu filtre de sumă și tip, salvare și Salvate, „Sunt interesat”, E7 (proprietarul vede numărul, alt creator nu), acceptarea și Match-ul, Acasă fără statistici, propunerea doar cu acordul din Setări, refuzul și cele 30 de zile, retragerea acordului. Pe telefon: fără depășirea lățimii ecranului | **Local**, Chromium, **server Supabase simulat**, la 360, 390 și 1366 px |
| buildit-dev | `tests/rls-remote.mjs`, secțiunea 2g (detalii mai jos) | **Nerulat**: necesită aplicarea migrării și eticheta `verifica-buildit-dev` pe PR #2 |

### Ce verifică automat pe buildit-dev (după aplicarea migrării)

- **Vizitatorul** nu poate apela funcțiile noi și nu poate citi tabelele noi.
- Pentru A, B și C:
  - `platform_stats` nu poate fi apelată (statisticile nu sunt disponibile utilizatorilor);
  - cererile, Match-urile și salvările vizibile sunt doar proprii;
  - scrierile directe sunt refuzate;
  - lista Investitorilor nu conține bugete.
- **C (Investitor):** Oportunitățile conțin doar proiecte eligibile ale altora, fără date private.
- **Scrieri**, pe un proiect TEMPORAR al lui A („Test automat investiții — se șterge”):
  - publicarea fără ofertă este refuzată cu PT428; cu ofertă, proiectul se publică, iar oferta este vizibilă
    pentru C;
  - B nu poate modifica oferta;
  - propunerea lui A către C: dacă C nu acceptă propuneri, este refuzată cu PT404; dacă acceptă, rămâne în
    așteptare și este retrasă;
  - C își arată interesul. Testul verifică dublura, vizibilitatea pentru A și invizibilitatea pentru B,
    permisiunile, mesajul peste 500 de caractere, retragerea și retrimiterea, refuzul, PT423 și data afișată;
  - C salvează proiectul, apoi îl elimină. A nu își poate salva propriul proiect;
  - nu se creează niciun Match;
  - proiectul este retras și șters. Cererile, oferta și salvările lui dispar în cascadă.
- **Profilul lui C nu este modificat**: opțiunea „Accept propuneri” rămâne cum era.
- Fără contul C (exclusiv Investitor), scrierile apar ca „omis”, cu explicația în diagnostic.
- Acceptarea, Match-ul, contactul și încheierea se verifică local și manual, ca în etapa 7.

---

## Pași manuali în browser (Vercel Preview + buildit-dev)

Folosește trei conturi: **A** (Creator), **C** (Investitor) și, opțional, **B** (alt Creator).
Verifică pe telefon cel puțin pașii 2, 3, 5 și 7.

1. **Fără migrare** (opțional, înainte de aplicare): ca Investitor, Match → Oportunități afișează mesajul
   despre funcțiile lipsă. Cererile de colaborare merg normal.
2. **Oferta (A):** editează un proiect publicat care caută Investiție.
   - Fără ofertă, „Publică” sau „Salvează” afișează eroarea pentru ofertă.
   - Alege Participație 10%, apoi completează destinația.
   - Bifează „Accept mai mulți investitori” și o contribuție minimă.
   - Previzualizarea arată „Oferta: …”.
   - După publicare, pagina proiectului arată oferta completă și avertismentul.
3. **Oportunități (C):** Match → Oportunități.
   - Proiectul lui A apare cu rezumatul ofertei.
   - Filtrează după „Până la”, „De la”, „Include «Investiție de stabilit»” și tipul ofertei.
   - „Resetează filtrele” revine la toată lista.
   - Pe telefon nu apare derulare orizontală.
4. **Salvate (C):** salvează proiectul din card, verifică fila Salvate, apoi elimină-l.
5. **Interes (C → A):** deschide proiectul → „Sunt interesat” → mesaj → trimite.
   - Apare „Ți-ai arătat interesul…”.
   - Fila Cereri → Trimise conține cererea.
6. **E7:**
   - B (sau alt cont) deschide proiectul lui A și nu vede numărul investitorilor interesați.
   - A vede pe proiectul propriu „1 investitor interesat (vizibil doar ție)”.
   - A vede insigna și cererea în Match → Cereri → Primite.
7. **Match (A):** Acceptă → „Match realizat!”, cu nota că nu reprezintă o investiție. Acasă nu există
   statistici pentru niciun utilizator (nici A, nici C).
8. **Acord (C):** Setări → „Accept propuneri de la Creatori”. Opțiunea se salvează imediat. Apoi A vede C în
   Match → Investitori, fără buget.
9. **Propunere (A → C):** profilul lui C → „Propune proiectul” → alege un alt proiect cu ofertă → trimite.
   C vede propunerea în Cereri → Primite și o refuză. A vede pe profilul lui C data de la care poate trimite
   din nou.
10. **Retragerea acordului (C):** cu o propunere în așteptare, debifează opțiunea.
    - Confirmarea anunță închiderea propunerilor.
    - După confirmare, C nu mai apare în lista Investitorilor.
11. **Descoperă (C):** arată toate proiectele publicate, fără filtre de sumă, cu nota și butonul „Vezi
    oportunitățile”.
12. **Contact și încheiere:** în Match-ul de la pasul 7, contactul apare doar dacă persoana a ales să-l
    afișeze. „Încheie conexiunea” îl ascunde.

**Curățenie după test:** proiectele de test pot fi retrase și șterse din „Proiectele mele”. Match-urile rămân
în istoric și în statistici, ca în etapa 7.

---

## Decizii luate independent și probleme semnalate

1. **Descoperă pentru Investitor = răsfoire generală.** Înainte, „Investiție” era preselectat și exista un
   plafon. Acum filtrele de investiție există doar în Oportunități, ca să nu fie dublate, conform cererii.
2. **Oferta obligatorie la orice salvare a unui proiect publicat care caută investiție.**
   - Un proiect vechi rămâne vizibil, fără ofertă completată automat, până la prima editare.
   - Consecință: o corectură minoră (de exemplu, a titlului) pe un astfel de proiect cere și completarea
     ofertei.
   - Regula se aplică doar salvărilor făcute de utilizatori, nu migrărilor sau operațiunilor administrative.
3. **Destinația investiției este obligatorie.** Aceasta este singura informație comună tuturor variantelor.
4. **„Condiții negociabile”** apare doar fără „Negociabil” și cu o variantă concretă, ca să nu se repete.
5. **Statistici:** mutate în panoul de administrare (etapa 9); vezi „E6 modificată”.
6. **Propunerea către un investitor fără acord** este permisă doar dacă acesta și-a arătat deja interesul
   pentru acel proiect. Atunci devine Match reciproc, fără a fi o propunere nesolicitată.
7. **Setarea „Accept propuneri”** se salvează imediat, separat de formularul de profil. Astfel, închiderea
   propunerilor în așteptare este confirmată explicit. Comutatorul nu poate fi dezactivat cât timp numărul
   propunerilor în așteptare nu este cunoscut (încărcare în curs sau eșuată); fereastra afișează numărul
   din momentul în care a fost deschisă.
8. **Salvate:** un investitor poate salva orice proiect publicat al altcuiva, inclusiv unul care nu caută
   investiție. Dacă proiectul este retras, rămâne în listă ca „Proiect indisponibil”.
9. **Codul PT428 la publicare** este produs de un trigger amânat la finalul tranzacției. Este testat local
   direct în Postgres; prin API-ul găzduit va fi confirmat de testul automat pe buildit-dev (prima verificare
   din secțiunea „investiții”).

---

## Recomandare separată · selectorul de monedă (neimplementat)

Toate sumele sunt acum în EUR. Un câmp `currency` pe proiect (implicit EUR, de exemplu EUR / RON / USD) ar
afecta:
- cele opt câmpuri financiare ale proiectului, suma publică căutată și contribuția minimă;
- afișarea (cardurile, pagina proiectului, previzualizarea, oferta);
- filtrul de sumă din Oportunități. Fără conversie valutară, filtrul ar trebui să compare doar proiecte în
  aceeași monedă, deci ar avea nevoie de un selector de monedă propriu.

Recomandare:
- o migrare separată, cu `currency` implicit `'EUR'` pentru proiectele existente (fără schimbarea valorilor);
- selectorul în pasul financiar al formularului;
- filtrul din Oportunități limitat la moneda aleasă, fără conversii automate;
- aceasta este o decizie de produs, de discutat înainte de implementare.
