# Verificare BuildIT — actualizare 27 octombrie 2026

## Verificări automate

- 30 teste ale regulilor: trecute.
- 63 verificări de randare server (21 rute × Creator/Investitor/vizitator): trecute.
- Verificări suplimentare de randare: raportul nou, lipsa casetei de text și a rezultatelor financiare automate, profilul Ritmo în toate paginile relevante, interzicerea rutelor de editare/vânzare/promovare/analiză pentru proiectul lui Alex, separarea Sponsorizat/organic, Marketplace și Clasament în navigare, Link adițional, lipsa secvenței literale backslash-n.
- TypeScript strict și build Vite sunt executate ca poartă obligatorie la împachetare; arhiva nu este publicată dacă eșuează.

Teste de regresie importante: Ritmo nu poate reasigna, modifica, vinde sau promova proiectul lui Alex; încercarea de a indica un alt actor fără schimbarea contului este respinsă; Match confirmat acordă acces la documentul proiectului inclusiv pentru date vechi shareDoc=false; accesul nu deblochează Marketplace și nu transferă proprietatea; datele neestimate rămân distincte de zero după serializare; scorul organic rămâne neschimbat de estimări și Boost.

## Limite

În revizia precedentă nu a fost disponibil instrumentul de control al browserului. Verificările desktop din revizia finală sunt descrise mai jos; nu au fost executate teste pe dispozitive mobile reale. Randarea server nu testează selectarea fișierelor, IndexedDB, descărcarea, focusul ori persistența efectivă după refresh. Uploadul și raportul exemplificativ nu reprezintă analiză AI reală.

Pentru verificare manuală: încărcare PDF/DOCX → salvare → refresh → schimbare cont → Match/cumpărare → descărcare; respingerea fișierelor prea mari sau cu extensii invalide; cele șase butoane de navigare la 360 px; modificarea unei cifre și alternarea între 0/Neestimat; resetarea datelor și fișierelor.

## Ultima revizie — 27 octombrie 2026

TypeScript și build Vite verificate. Testele de reguli și randare includ rutele noi de publicare/administrare Marketplace, izolarea proprietarului, lipsa Smart Analysis din home Investitor, un singur card Creator și feedback pentru date necompletate.

Verificări manuale în browser desktop pe preview: alegere cont Creator, trecere la următorul creator, deschidere proiect și revenire la același card cu Înapoi, tab conexiuni investitori, formular nou cu opt bife debifate/câmpuri goale, salvarea unei sume cu virgulă și a unui zero, bifare explicită a unui cost neestimat, sortare descrescătoare, acces direct la alegerea proiectului pentru Marketplace și aspectul compact Sponsored.

Limite: nu s-a verificat gestul tactil pe dispozitiv mobil real; upload/download IndexedDB nu a fost repetat în această revizie. AI și plățile rămân demonstrative.

## Marketplace independent — 1 noiembrie 2026

Build TypeScript/Vite și 31 teste de reguli trecute. Test nou: Creator fără proiecte poate crea/retrage ofertă independentă; alt Creator nu o poate prelua; cumpărarea deblochează documentul după confirmare. Randare server verificată pentru catalog, detalii, publicare, editare, administrare și istoric de cumpărări/vânzări, fără proiect asociat. Uploadul și descărcarea în browser nu au fost retestate în această revizie.

## Conturi reale — etapa 1 · 2 noiembrie 2026

Mediu: Node 22.23.4, npm 10.9.9, Postgres 16 local, Chromium (Playwright). Nicio verificare nu a folosit proiectul Supabase găzduit.

### Executate și trecute

| Comandă | Rezultat |
|---|---|
| `npm run lint` | 0 erori |
| `npm run build` | TypeScript strict și Vite reușite; Supabase este într-un fișier separat, încărcat doar când conturile reale sunt configurate |
| `npm test` | 44/44 teste (31 existente + 13 noi), 63 verificări de randare demo, 299 verificări de randare pentru conturile reale |
| `npm run test:db` | 75/75 verificări ale migrării, rulate de două ori: cu expunerea automată a tabelelor dezactivată (ca în buildit-dev) și activată; migrarea poate fi aplicată de două ori fără erori |
| `npm run test:e2e` | 14/14 pași în Chromium, cu server Supabase **simulat** local |

**Baza de date (`test:db`)**, pe un Postgres local care imită schemele `auth` și `storage` din Supabase, cu cinci conturi: profilul se creează automat doar cu nume și rol valide (fără profil pentru metadate lipsă, rol `admin` sau nume gol); vizitatorii nu pot citi profiluri, date private, roluri sau fotografii; A nu poate modifica profilul, datele private, rolurile sau fotografia lui B (0 rânduri sau eroare); A nu poate schimba `id`, `created_at`, `activated_at`, nu poate crea sau șterge profiluri, nu poate activa `admin` sau „investitor verificat”; A nu poate încărca în folderul lui B, alt nume de fișier sau alt bucket; utilizatorii autentificați văd fotografiile celorlalți (aliniat cu vizibilitatea profilurilor); linkuri `javascript:` și bugete min > max respinse; completarea profilului funcționează o singură dată; ștergerea contului elimină profilul; datele lui B rămân neschimbate după încercările lui A.

**Unitare (`tests/real.test.ts`):** configurare (demo fără variabile, cheie secretă refuzată), linkuri din email (`?code`, `?token_hash`, erori, fragmente vechi `#access_token` care nu devin rute), validări, mesaje de eroare care nu dezvăluie existența unui cont, modul din browser nu acordă roluri și nu se transmite altui cont, cererile sunt limitate la contul curent, coloanele trimise coincid cu `GRANT UPDATE` din migrare.

**Browser (`test:e2e`):** demo neschimbat și intrare în contul real; parolă greșită; autentificare; sesiune păstrată după reîncărcare; editare profil; fotografie încărcată în folderul propriu și afișată prin URL semnat; activarea rolului Investitor și comutarea modului (păstrată după reîncărcare); modulele neimplementate trimit spre demo; selectorul demo nu schimbă contul real; deconectarea elimină datele private din interfață și din browser; contul B fără profil completează profilul și nu vede nimic din A; modul salvat de A nu se aplică lui B; resetarea parolei prin link `?code=…`; link expirat; build-ul fără configurare face zero cereri către API.

### Pregătite, dar încă nerulate

- `npm run test:remote` — două conturi reale pe buildit-dev (după aplicarea migrării și crearea conturilor; vezi `docs/etapa-1-conturi-reale.md`).
- Verificările de email din `docs/etapa-1-email.md` (după configurarea SMTP, a șabloanelor și a adreselor de redirecționare).
- Verificarea manuală pe Vercel Preview și pe telefon.

### Limite

- Serverul din `test:e2e` imită API-ul Supabase; regulile reale sunt testate doar în `test:db`, pe o simulare a schemelor Supabase, nu pe serviciul găzduit.
- Conturile create cu Auto Confirm nu dovedesc funcționarea emailurilor.
- Limitele de dimensiune și tip de fișier ale bucket-ului sunt aplicate de serviciul Storage găzduit; local s-au verificat doar regulile de acces.

## Verificare pe buildit-dev cu două conturi · 11 noiembrie 2026

Executată pe proiectul Supabase **găzduit** buildit-dev, prin GitHub Actions („Permisiuni buildit-dev”, [rularea 43034933535](https://github.com/bealov/buildit/actions/runs/43034933535), commit `628eeb1`), cu cheia publishable și două conturi de test (fără `service_role`, RLS activ).

**Rezultat: 55 trecute, 0 eșuate, 0 omise.**

- Vizitator neautentificat: nu poate citi profiluri, date private sau roluri, nu poate apela `complete_profile`, nu poate lista fotografiile și nu poate obține linkuri pentru ele; fotografiile nu sunt publice.
- În ambele direcții (A→B, B→A): profilul public este vizibil fără email, rolurile sunt vizibile, fotografia este vizibilă prin link temporar; datele private ale celuilalt nu sunt vizibile; profilul, datele private, rolurile și fotografia celuilalt nu pot fi modificate sau șterse; un cont nu își poate seta fotografia celuilalt.
- Roluri nepermise refuzate pentru ambele conturi: `admin`, `verified_investor`, `service_role`; al doilea profil prin `complete_profile` refuzat.
- Operațiile proprietarului: salvarea profilului și a datelor private, regula de adăugare a rolurilor proprii (verificată fără activare), încărcarea propriei fotografii; bucket-ul refuză alte tipuri de fișiere și fișiere peste 1 MB.
- Verificarea finală: profilul, datele private, rolurile și fotografia ambelor conturi au rămas neschimbate (singura urmă: `updated_at`).

Avertismentele din rulare (acțiuni pe Node.js 20, deprecările `punycode` și `url.parse()` din `actions/setup-node`) nu au afectat rezultatul. Workflow-ul a fost actualizat la `actions/checkout` v7.0.1 și `actions/setup-node` v7.1.0 (Node.js 24, fixate prin commit), fără cache npm.

Verificări manuale raportate pe buildit-dev (Vercel Preview, laptop și telefon): autentificare cu două conturi, profil păstrat după reîncărcare, încărcarea și păstrarea fotografiei, activarea ambelor roluri și comutarea modului, păstrarea fotografiei și rolurilor după deconectare și reconectare.

Neverificate încă: emailurile de confirmare și resetare (conturile de test au fost create cu Auto Confirm).

## De urmărit (notat 11 noiembrie 2026, nemodificat încă)

- Fotografia de profil a contului real apare cu câteva secunde după restul datelor la prima încărcare (laptop și telefon); la revenirea în profil fără reîncărcare apare imediat. Ipoteze de verificat: linkul temporar (semnat) este nou la fiecare încărcare, deci nu poate fi preluat din memoria browserului, iar imaginea se descarcă abia după ce profilul este afișat.

## Fotografia de profil — 15 noiembrie 2026

Încadrarea fotografiei (previzualizare circulară, mutare cu mouse-ul sau degetul, zoom, JPEG pătrat de 256 px), reîncadrarea din originalul păstrat doar în browser și afișarea mai rapidă a avatarului (adresa semnată cerută în paralel și refolosită cât timp este validă; inițiale cât timp se descarcă poza). Verificate automat în Chromium, pe desktop și pe iPhone 13 emulat, cu un serviciu simulat (66 de verificări), și manual, de proprietar, în Vercel Preview pe laptop și telefon. Încărcarea propriu-zisă în bucket nu a fost reverificată cu `rls-remote.mjs`; regulile Storage nu s-au schimbat. Întârzierea notată la 11 noiembrie a fost tratată în cod; efectul pe Supabase-ul găzduit nu a fost măsurat.

## Profil Creator: cum vrei să participi — 15 noiembrie 2026

Migrare nouă: `supabase/migrations/20261115000000_creator_participation.sql` (migrarea din 2 noiembrie nu a fost modificată).

### Executate și trecute

| Comandă | Rezultat |
|---|---|
| `npm run lint` | 0 erori |
| `npm run build` | TypeScript strict și Vite reușite |
| `npm test` | 51/51 teste (5 noi), 63 verificări de randare demo, 331 verificări de randare pentru conturile reale (32 noi) |
| `npm run test:db` | 97/97 verificări (22 noi), rulate în ambele moduri de expunere a tabelelor; ambele migrări aplicate de două ori fără erori |
| `npm run test:e2e` | 15/15 pași (1 nou) în Chromium, cu server Supabase **simulat** local; pasul pentru fotografie actualizat la fluxul cu fereastra de încadrare |
| Chromium (Playwright), desktop 1366 px și iPhone 13 emulat | 36 de verificări ale interfeței, cu rândul din baza de date simulat |

**Baza de date (Postgres local, schemele Supabase simulate):** profilurile existente nu primesc intenții; RLS rămâne activ; A salvează doar „alătur” cu competențe, roluri și ore, apoi doar „dezvolt” (fără proiect), apoi ambele; debifarea păstrează competențele, rolurile și orele; rolurile de cont rămân Creator/Investitor; A nu poate modifica participarea lui B și invers (0 rânduri); B vede participarea publică a lui A; vizitatorul anonim nu o vede; sunt refuzate rolul dorit `admin`, 0 sau 169 de ore, competențe goale, peste 40 de caractere, duplicate (indiferent de majuscule), peste 15 competențe și roluri dorite duplicate.

**Interfață (desktop și telefon):** profil existent fără intenții și cu detaliile ascunse; fiecare intenție separat și ambele împreună; salvare fără proiect; competențe sugerate și proprii (duplicat respins cu mesaj, spații normalizate, adăugare cu Enter); roluri dorite; ore invalide respinse cu mesaj clar fără salvare; valorile se recitesc după reîncărcare; debifarea ascunde fără a șterge, iar rebifarea le readuce; secțiunea apare pentru Creator și pentru ambele roluri, nu și doar pentru Investitor; salvarea ca Investitor nu șterge participarea; fără derulare orizontală. Demo: date vechi fără intenții; salvare și păstrare după refresh; ceilalți creatori demo nu moștenesc intențiile creatorului principal.

### De verificat după aplicarea migrării pe buildit-dev

- `tests/rls-remote.mjs` (GitHub Actions, eticheta `verifica-buildit-dev`): salvare, persistență după reconectare, vizibilitate pentru celălalt cont, imposibilitatea modificării datelor celuilalt cont, refuzul valorilor nepermise. **Nerulat încă**: migrarea nu era aplicată pe buildit-dev la data commit-ului.
- Manual, în Vercel Preview, pe laptop și telefon: salvarea și persistența pe alt dispozitiv.

### Limite

- Testele de interfață și E2E au folosit un serviciu simulat; regulile reale sunt verificate local în `test:db` și, după aplicarea migrării, în `rls-remote.mjs`.
- Datele de participare sunt publice pentru utilizatorii autentificați, ca restul profilului public. Matching-ul care le va folosi nu este implementat.


## Incident buildit-dev · 17 noiembrie 2026 — profilul nu se încărca

- Simptom: după autentificare, pe Vercel Preview apărea „Profilul nu a putut fi încărcat” pentru conturile de test.
- Cauză: codul de pe ramură (secțiunea „Cum vrei să participi”) cerea coloane noi din `profiles`, dar migrarea `20261115000000_creator_participation.sql` nu fusese aplicată pe buildit-dev (verificat în SQL Editor: 0 din 5 coloane). Reprodus local: cererea eșua cu `42703 column "wants_to_develop" does not exist`.
- Rezolvare: migrarea a fost aplicată pe buildit-dev; profilurile se încarcă din nou (confirmat manual). Datele, rolurile și fotografiile nu au fost afectate.
- Prevenire: ecranul de eroare afișează acum un cod tehnic și o explicație (pentru coloane lipsă: „aplică migrările noi, în ordine”). Regula de lucru: orice migrare nouă din `supabase/migrations` se aplică pe buildit-dev înainte de testarea Preview-ului care o folosește.

## Match · „Descoperă oameni” pentru conturile reale · 21 noiembrie 2026

Funcție nouă în modul Creator; migrare nouă `20261121000000_discover_people.sql` (doar o funcție de citire, `SECURITY INVOKER`, fără modificări de tabele sau RLS). Ghid: `docs/etapa-2a-descopera-oameni.md`.

### Executate și trecute (local, fără buildit-dev)

| Comandă | Rezultat |
|---|---|
| `npm run lint` | 0 erori |
| `npm run build` | reușit |
| `npm test` | 56/56 teste unitare; 63 verificări de randare demo; 427 verificări de randare pentru conturile reale |
| `npm run test:db` | 128/128, cu expunerea automată dezactivată și activată (Postgres 16 local, simulare a schemelor Supabase). Baza de test este creată acum în UTF-8, ca în Supabase (înainte era `SQL_ASCII`, care trata greșit diacriticele); toate verificările anterioare trec și în UTF-8 |
| `npm run test:e2e` | 22/22 pași în Chromium (telefon 390 px și laptop 1366 px), cu server Supabase **simulat** |

**Baza de date (`test:db`), 32 de verificări noi:** funcția rulează cu drepturile apelantului și este doar de citire; vizitatorii sunt refuzați; rezultatul nu conține câmpuri private; apar doar Creatorii cu „Vreau să mă alătur” (inclusiv cei care dezvoltă și un proiect și profilurile incomplete); sunt excluși propriul profil, Investitorii fără rol Creator și Creatorii care nu vor să se alăture; filtru de competență parțial, fără diferență de majuscule sau diacritice („analiza” găsește „Analiză”), cu `%` tratat ca text; filtru de rol (rol necunoscut → listă goală); minimum de ore cu orele necompletate tratate ca necunoscute, nu ca 0, și opțiunea de a le include; ordine stabilă, paginare fără dubluri, limită între 1 și 50; datele celorlalți rămân protejate la modificare.

**Browser (`test:e2e`), 8 pași noi:** listă cu profilurile corecte (fără propriul profil, Investitori sau Creatori care nu vor să se alăture), fără emailuri și fără butoane de like/invitație/mesaj; fotografii prin linkuri semnate obținute într-un singur apel; „Arată mai multe”; filtrele de competență, rol și ore (inclusiv necompletat ≠ 0) și „Resetează filtrele”; valoare invalidă; „Vezi profilul” cu date publice și revenire cu filtrele păstrate; eroare cu reîncercare (cod tehnic) și listă goală fără profiluri fictive; al doilea cont (C) îl vede pe A și nu se vede pe sine; contul doar Investitor vede Match neschimbat.

### Pe buildit-dev · 21 noiembrie 2026

**Migrare:** `20261121000000_discover_people.sql` aplicată pe buildit-dev. Interogarea de verificare din ghid a returnat valorile așteptate: `prosecdef = false` (rulează cu drepturile apelantului), doar citire `true`, acces vizitatori `false`, acces utilizatori autentificați `true` (raportat de utilizator).

**Automat (GitHub Actions):** „Permisiuni buildit-dev”, [rularea #4 (44892885662)](https://github.com/bealov/buildit/actions/runs/44892885662), commit testat `0c57295`, 21 noiembrie 2026 — **82 trecute, 0 eșuate, 0 omise.** Include, pe lângă verificările anterioare de permisiuni și păstrare a datelor: vizitatorul nu poate apela `discover_people`; pentru ambele conturi, funcția răspunde, propriul profil nu apare, rezultatele conțin doar câmpuri publice și doar Creatori care vor să se alăture, maximum 50 pe pagină, paginare fără dubluri; în ambele direcții, celălalt cont apare conform regulilor, iar filtrele de competență (fără diferență de majuscule), rol dorit și ore (necompletat ≠ 0) se comportă corect pe datele reale ale conturilor. Verificarea finală a confirmat că profilurile, datele private, rolurile și fotografiile au rămas neschimbate. Rularea nu a mai afișat avertismentele despre Node.js 20, `punycode` sau `url.parse()` (acțiuni `checkout` v7.0.1 și `setup-node` v7.1.0).

**Manual, pe Vercel Preview, cu două conturi reale (raportat de utilizator):**
- Din contul „Maria” apare profilul „Beatrice L”, după activarea opțiunii „Vreau să mă alătur unui proiect” pe acesta.
- „Vezi profilul” deschide profilul „Beatrice L”, fără email vizibil.
- Filtrul de competență exclude profilul când textul căutat nu corespunde competențelor sale.
- Filtrul de rol dorit funcționează.
- O valoare a filtrului „Minimum ore/săptămână” peste disponibilitatea declarată ascunde profilul.
- „Resetează filtrele” readuce profilul în rezultate.

**Neverificate manual** (acoperite doar de testele automate de mai sus): excluderea propriului profil în interfață, „Arată mai multe”, opțiunea de includere a profilurilor fără ore, valoarea invalidă la ore, revenirea din profil cu filtrele păstrate, mesajele de eroare și de listă goală, comportamentul în Mod Investitor, afișarea pe telefon.

### Limite

- Serverul din `test:e2e` imită API-ul; regulile reale ale funcției sunt testate în `test:db`, pe o simulare locală a schemelor Supabase.

## Proiecte reale (etapa 3) · 22 noiembrie 2026

Implementare pe PR #2 conform deciziilor finale din `docs/propunere-etapa-3-proiecte-reale.md`. Migrare nouă: `20261122000000_projects.sql`. Ghid: `docs/etapa-3-proiecte-reale.md`.

### Executate și trecute (local, fără buildit-dev)

| Comandă | Rezultat |
|---|---|
| `npm run lint` | 0 erori |
| `npm run build` | reușit |
| `npm test` | 62/62 teste unitare; 63 verificări de randare demo; 526 verificări de randare pentru conturile reale |
| `npm run test:db` | 179/179 (Postgres 16 local, UTF-8, simulare a schemelor Supabase), cu expunerea automată dezactivată și activată |
| `npm run test:e2e` | 31/31 pași în Chromium, la 390 px (telefon) și la 1366 px (laptop), cu server Supabase **simulat** |

**Baza de date — 51 de verificări noi pentru proiecte**, cu proprietarul A, alt Creator F, contul doar Investitor B și vizitatorul: RLS activ; vizitatorul nu poate citi sau salva; contul fără rol Creator nu poate crea; ciorna incompletă se salvează; 0, „Nu am estimat încă” și necompletat rămân distincte; publicarea incompletă este refuzată și proiectul rămâne ciornă; F nu vede ciorna, nu vede finanțele și linkurile private nici după publicare, nu poate salva, schimba starea, modifica sau șterge; Investitorul vede proiectul publicat; proprietarul nu poate fi schimbat, suma publică nu poate fi scrisă direct, nu se poate crea un proiect pentru altcineva, un proiect publicat nu poate fi șters; varianta „Remote / Online” fără oraș; publicarea fără „ce caută” sau fără oraș și fără Remote este refuzată; cu oraș este permisă; „ce caută” fără dubluri, iar valorile nepermise sunt respinse (nu eliminate în tăcere — problemă găsită de test și corectată); investiție cu sumă → sumă publică; investiție „de stabilit” sau fără sumă → publicare permisă, fără sumă publică; fără investiție → suma nu este publică, dar rămâne salvată privat; mai mult de 2 zecimale, sume negative, linkuri nepermise și stadii nepermise sunt respinse; salvarea respinsă nu modifică nimic (salvare atomică); salvarea cu o versiune veche este refuzată (`PT409`); retragerea → ciornă, fără pierderea datelor, invizibilă pentru ceilalți; ștergerea ciornei elimină și datele private; limita de 20 (al 21-lea refuzat, `PT422`, inclusiv într-o singură tranzacție).

**Browser — 9 pași noi** (server simulat): ciornă incompletă salvată și păstrată după reîncărcare; publicare incompletă refuzată cu lista câmpurilor; completare cu Remote, 0, „Nu am estimat încă”, câmp necompletat, validarea zecimalelor, link, Colegi + Investiție și publicare; alt cont vede proiectul, investiția și proprietarul („Vezi profilul”), fără finanțe, linkuri sau acțiuni; editarea proiectului publicat devine vizibilă doar după „Actualizează proiectul publicat”, iar debifarea investiției ascunde suma public, dar o păstrează privat; „Renunță” păstrează versiunea anterioară; conflict între două dispozitive: avertizare, modificările rămân în formular, „Încarcă versiunea salvată” și „Salvează modificările mele”; retragere (alt cont nu mai vede proiectul) și ștergerea ciornei; limita de 20 dezactivează crearea.

### Pregătite, încă nerulate pe buildit-dev

- Aplicarea migrării `20261122000000_projects.sql` și interogarea de verificare din ghid (așteptat: `true, 7, true, false, false, false, false`).
- `verifica-buildit-dev`: 20 de verificări noi pentru proiecte, cu **o singură ciornă temporară** pentru contul A, identificată prin ID și ștearsă la final; verificare finală a numărului de proiecte existente. Fără publicare pe proiectul real. Verificate pe un server simulat: ciorna temporară a fost ștearsă, iar starea finală a fost identică cu cea inițială.
- Verificarea manuală pe Vercel Preview (pașii din ghid), inclusiv conflictul real între laptop și telefon.

### Limite

- Serverul din `test:e2e` imită API-ul; regulile reale sunt testate în `test:db`, pe o simulare locală a schemelor Supabase.
- Limita de 20 și publicarea nu sunt testate automat pe buildit-dev (ar necesita date suplimentare); sunt acoperite local.

### Actualizare · „Proiectele mele” cu file (22 noiembrie 2026)

Doar organizarea interfeței; regulile de acces, migrarea și datele nu s-au schimbat. Filele **Publicate (n)** și **Ciorne (n)** apar sub butonul „Creează un proiect” și sub contorul total „X din 20 proiecte (publicate și ciorne)”; cardurile sunt neschimbate. Implicit: „Publicate” dacă există proiecte publicate, altfel „Ciorne”. După salvarea unei ciorne, publicare, retragere sau ștergere se selectează fila proiectului; alegerea manuală se păstrează la revenire (în memorie, per cont).

Executate local: `npm run lint` 0 erori; `npm run build` reușit; `npm test` 62/62 unitare, 63 + 543 verificări de randare (17 noi: etichetele cu numere, fila selectată, poziția butonului deasupra filelor, mesajele pentru filele goale, contorul total la 20, fila implicită și preferința după acțiuni, inclusiv neaplicarea preferinței altui cont); `npm run test:db` 179/179 (neschimbat); `npm run test:e2e` 32/32 pași la 390 px și la 1366 px, cu server **simulat** — pas nou: fila implicită „Publicate”, trecerea în „Publicate” după publicare, mesaj pentru „Ciorne (0)”, trecerea în „Ciorne” după retragere, păstrarea filei alese manual și selectarea „Ciorne” după salvarea unei ciorne. Capturile de ecran pe telefon și laptop au fost verificate vizual.

Neverificat încă pe buildit-dev sau manual pe Vercel Preview.

### Pe buildit-dev · 22 noiembrie 2026

**Migrare:** `20261122000000_projects.sql` aplicată pe buildit-dev; interogarea de verificare a returnat `true, 7, true, false, false, false, false` (RLS activ, 7 reguli de acces, funcții cu drepturile utilizatorului, fără acces pentru vizitatori, proprietar și sumă publică nemodificabile) — raportat de utilizator.

#### Automat (GitHub Actions)

„Permisiuni buildit-dev”, [rularea #5 (44921900303)](https://github.com/bealov/buildit/actions/runs/44921900303), **commit testat `917663a`** — **100 trecute, 0 eșuate, 1 omisă.** Rularea a fost făcută înainte de commit-ul `49003e1` (filele „Publicate” / „Ciorne”), care modifică doar interfața; scriptul de test este identic.

Verificări pentru proiecte trecute (18), cu o ciornă temporară a contului A creată, verificată și ștearsă după ID: vizitatorul nu poate citi sau salva proiecte; ciorna incompletă este salvată, iar 0, „Nu am estimat încă” și necompletat rămân distincte; B nu vede ciorna și nici datele private (finanțe, linkuri), nu poate salva peste proiect, schimba starea, modifica, șterge sau modifica datele private; A nu poate schimba proprietarul și nici scrie direct suma publică; publicarea ciornei incomplete este respinsă; salvarea cu o versiune veche este refuzată (editare simultană); valorile nepermise sunt respinse; resalvarea cu versiunea curentă reușește; ciorna temporară a fost ștearsă și numărul proiectelor existente ale lui A a rămas neschimbat. Verificările anterioare (profiluri, roluri, fotografii, „Descoperă oameni”) au trecut și ele, iar profilurile, rolurile și fotografiile au rămas neschimbate.

**Omisă:** „B: nu poate crea proiecte dacă nu are rolul Creator” — contul B are rolul Creator. Regula este verificată doar local (`test:db`); **verificarea pe buildit-dev cu un cont exclusiv Investitor rămâne de făcut.**

#### Manual pe Vercel Preview (raportat de utilizator)

- Ciorna rămâne salvată după F5.
- Publicarea funcționează.
- Filele „Publicate” / „Ciorne” și mutarea proiectului după publicare și retragere funcționează, inclusiv pe telefon.
- Contul „Maria” deschide prin link proiectul publicat de „Beatrice L”, fără butoane de editare, retragere sau ștergere.
- După retragere și reîncărcare, „Maria” nu mai vede conținutul proiectului.
- Veniturile, costurile și linkurile planului completate de „Beatrice L” nu sunt vizibile pentru „Maria”.
- Investiția căutată de 5.000 EUR este vizibilă pentru „Maria”.
- Editarea simultană laptop/telefon afișează conflictul și păstrează modificările nesalvate în formular; „Încarcă versiunea salvată” aduce corect titlul salvat pe laptop.

**Netestate manual la 22 noiembrie (prima sesiune):** vezi actualizarea de mai jos.

#### Manual pe Vercel Preview · actualizare 22 noiembrie 2026 (raportat de utilizator)

- Modificările nesalvate ale unui proiect publicat nu apar pentru „Maria”; după confirmarea „Actualizează proiectul publicat” apar.
- „Renunță” păstrează versiunea salvată.
- Debifarea „Investiție” la „Ce caută proiectul” ascunde suma pentru ceilalți; rebifarea readuce cei 5.000 EUR.
- „Nu am estimat încă” la investiția căutată afișează „Investiție de stabilit”.
- Ștergerea unei ciorne cere confirmare, iar ștergerea persistă după F5.
- Publicarea incompletă este blocată, cu lista câmpurilor lipsă; proiectul rămâne ciornă.
- După conflictul laptop/telefon, „Salvează modificările mele” suprascrie explicit versiunea salvată; noua versiune apare după reîncărcare pe celălalt dispozitiv.

**Încă netestate manual** (acoperite doar de testele locale sau simulate): varianta „Remote / Online” fără oraș; afișarea pentru proprietar a valorilor 0 / „Nu am estimat încă” / „Necompletat” la celelalte câmpuri financiare; „Vezi profilul” proprietarului din pagina proiectului; limita de 20 de proiecte; afișarea „Proiecte” în Mod Investitor (neschimbată) cu un cont exclusiv Investitor. Refuzul creării de proiecte pentru contul exclusiv Investitor a fost verificat automat pe buildit-dev (rularea #6, mai jos).

#### Cont C exclusiv Investitor · pregătit (rulat ulterior, vezi mai jos)

Verificări noi în `tests/rls-remote.mjs` (GitHub Actions), care rulează doar dacă există secretele `BUILDIT_TEST_C_EMAIL` și `BUILDIT_TEST_C_PASSWORD` (altfel apar ca „omis”):
- contul C este configurat, diferit de A și B, are profil și **doar** rolul Investitor (dacă are rolul Creator, verificarea eșuează cu explicație și testele de creare nu rulează);
- C **nu poate crea** un proiect prin `save_project` (refuz așteptat cu codul `42501`) și nici prin inserare directă în `projects`;
- numărul proiectelor lui C rămâne neschimbat; rolurile lui C rămân neschimbate;
- C nu vede ciorna temporară a lui A și nici datele ei private.

Dacă o creare reușește neașteptat, verificarea este raportată ca eșuată, iar scriptul șterge **doar** proiectul creat în acea rulare (după ID, ca proprietar C); dacă ștergerea nu reușește, ID-urile rămase sunt afișate. Conturile A/B și proiectele existente nu sunt modificate de aceste verificări.

Verificat doar pe un server **simulat** (nu pe buildit-dev): fără secretele C → 6 verificări „omis”; cu C exclusiv Investitor → toate verificările C trec; cu o regulă intenționat greșită care permite crearea → eșecurile sunt raportate, proiectele temporare sunt șterse, iar starea finală este identică cu cea inițială. Simularea a găsit și o eroare în script (o variabilă indisponibilă la curățenia finală), corectată înainte de livrare.

#### Automat pe buildit-dev · rularea #6 — cont exclusiv Investitor (FINALIZAT)

„Permisiuni buildit-dev”, [rularea #6 (45052244156)](https://github.com/bealov/buildit/actions/runs/45052244156), **commit testat `b30a68d`**, 22 noiembrie 2026 — **107 trecute, 0 eșuate, 1 omisă**, cu conturile A, B și contul C exclusiv Investitor (secretele `BUILDIT_TEST_C_*`).

Verificările contului C, toate trecute:
- contul de test exclusiv Investitor este configurat;
- C are profil și doar rolul Investitor;
- C **nu poate crea** un proiect prin `save_project`;
- C **nu poate crea** un proiect prin inserare directă;
- numărul proiectelor lui C a rămas neschimbat;
- C nu vede ciorna temporară a lui A și nici datele ei private;
- rolurile lui C au rămas neschimbate.

Restul verificărilor (profiluri, roluri, fotografii, „Descoperă oameni”, proiecte cu ciorna temporară a lui A creată și ștearsă după ID, numărul proiectelor existente ale lui A neschimbat, profilurile și fotografiile lui A și B neschimbate) au trecut. Nu au fost necesare restaurări, iar jurnalul nu conține avertismente.

**Omisă:** „B: nu poate crea proiecte dacă nu are rolul Creator” — contul B are rolul Creator. Restricția este acum verificată prin contul C.

**Verificarea contului exclusiv Investitor la nivel de API / bază de date (refuzul creării de proiecte): finalizată.** Afișarea interfeței în Mod Investitor pentru un cont exclusiv Investitor nu a fost raportată manual.

#### Manual pe Vercel Preview · cont C exclusiv Investitor (raportat de utilizator)

- În contul C (doar rolul Investitor), secțiunea „Proiecte” nu apare în meniul de jos.

Notă din cod (nu din verificarea manuală): în modul Investitor, poziția respectivă din meniu este „Explore”, care deocamdată afișează mesajul „Explorarea proiectelor reale este în pregătire”. Cu aceasta, verificarea contului exclusiv Investitor este completă atât la nivel de API / bază de date (rularea #6), cât și în interfață.

## Descoperă proiecte · 23 noiembrie 2026

Implementare pe PR #2 conform deciziilor aprobate (`docs/propunere-descopera-proiecte.md`). Migrare nouă: `20261123000000_discover_projects.sql` (doar o funcție de citire). Ghid: `docs/etapa-4-descopera-proiecte.md`.

### Executate și trecute — LOCAL (fără buildit-dev)

| Comandă | Rezultat |
|---|---|
| `npm run lint` | 0 erori |
| `npm run build` | reușit |
| `npm test` | 65/65 unitare (3 noi); 63 + 614 verificări de randare (71 noi) |
| `npm run test:db` | 217/217 (38 noi), Postgres 16 local UTF-8, cu expunerea automată dezactivată și activată |
| `npm run test:e2e` | 35/35 pași (3 noi) la 390 px și 1366 px, cu server Supabase **simulat** |

**Baza de date (38):** funcția rulează cu drepturile apelantului și doar citește; vizitatorul este refuzat; rezultatul nu conține câmpuri private; doar proiecte publicate (fără ciorne, inclusiv cele 20 ale unui alt cont); ordinea cele mai recente întâi; numele proprietarului; investiția publică doar la proiectele care caută investiție; text cu majuscule, fără diacritice, în descriere, `%` tratat ca text; „ce caută” (oricare dintre cele alese, listă goală = fără filtru); industrie; stadiu (necunoscut → fără rezultate, fără eroare); oraș cu și fără Remote (și fără diacritice); plafon: doar proiecte care caută investiție, sume ≤ plafon, „de stabilit” exclusă implicit și inclusă la cerere, 0 rămâne 0 și este inclus de plafonul 0, fără plafon „de stabilit” apare normal; paginare fără dubluri și limite 1–50; proprietarul își vede ciorna prin RLS, dar proiectele proprii (publicate și ciornă) nu apar; un Creator fără proiecte publicate poate explora.

**Unitare și randare:** valorile implicite pe rol; debifarea „Investiție” golește plafonul și opțiunea pentru sumele necunoscute; golirea orașului/plafonului resetează opțiunile ascunse; parametrii trimiși (plafon doar pentru Investitor cu „Investiție”, „de stabilit” doar cu plafon, 0 rămâne 0); propriile proiecte și câmpurile neașteptate eliminate în client; fotografiile proprietarilor semnate într-un singur apel; carduri (investiție doar când e căutată, 0 EUR, „de stabilit”), fără acțiuni nefuncționale sau date private; plafonul și explicația doar pentru Investitor cu „Investiție”; opțiunile Remote / „de stabilit” vizibile doar cu oraș / plafon; stările goale pe rol, eroare, paginare; comutatorul „Oameni · Proiecte”; „Descoperă” în meniul Investitorului.

**Browser (3 pași noi, server simulat):** Creator → Match → Proiecte: proiectele publicate ale altora, fără cele proprii sau ciorne, ordine, investiție doar când e căutată, „Arată mai multe”; filtre (text, Investiție, oraș fără Remote), „Vezi proiectul” și „Înapoi” cu filtrele păstrate, comutatorul Oameni · Proiecte; Investitor → Descoperă: „Investiție” preselectat, plafon 50.000 (fără „de stabilit”, 0 inclus), opțiunea de includere, plafon 49.999, debifarea „Investiție” golește plafonul și opțiunea, fără rezultate la text inexistent. Capturile pe telefon și laptop au fost verificate vizual.

### Pregătite, încă nerulate pe buildit-dev

- Aplicarea migrării și interogarea de verificare (așteptat: `discover_projects, false, true, false, true`).
- `verifica-buildit-dev`: 23 de verificări noi **doar de citire** (vizitator refuzat; pentru A, B și C: funcția răspunde, fără proiecte proprii, doar câmpuri publice, doar proiecte publicate, investiția doar când e căutată, limită și paginare, plafon și „de stabilit”; ciorna temporară a lui A nu apare în descoperire). Verificate doar pe un server simulat.
- Verificarea manuală pe Vercel Preview (pașii din ghid).

### Decizie rămasă

- Suma 0 EUR la proiectele care caută investiție: comportamentul existent se păstrează („Investiție căutată: 0 EUR”; 0 nu devine „Investiție de stabilit”); o eventuală validare la publicare rămâne de decis separat.

### Descoperă proiecte · verificări manuale pe Vercel Preview (raportat de utilizator)

- După publicarea unui proiect din contul „Beatrice L”, acesta apare în contul „Maria” → Match → Proiecte.
- Pe telefon: căutarea după titlu funcționează; „Vezi proiectul” deschide pagina corectă; textul și butoanele încap pe ecran; revenirea prin „Înapoi” păstrează textul căutat.

**Neverificate manual** (acoperite doar de testele locale sau simulate): restul filtrelor („ce caută”, industrie, stadiu, oraș / Remote), „Arată mai multe”, stările goale, comutatorul „Oameni · Proiecte”, fluxul Investitorului în „Descoperă” (preselecția „Investiție”, plafonul, „Investiție de stabilit”, golirea plafonului la debifare), excluderea proiectelor proprii în interfață. Afișarea pe telefon este confirmată doar pentru pașii de mai sus, nu pentru întreaga interfață mobilă.

### Descoperă proiecte · automat pe buildit-dev (verificat în GitHub)

„Permisiuni buildit-dev”, [rularea #7 (45056005873)](https://github.com/bealov/buildit/actions/runs/45056005873), **commit testat `168e391`**, 22 noiembrie 2026 — **128 trecute, 0 eșuate, 3 omise.** Funcția `discover_projects` răspunde pentru A, B și C, deci migrarea `20261123000000_discover_projects.sql` este aplicată (interogarea SQL de verificare nu a fost raportată separat).

Trecute pentru „Descoperă proiecte”: vizitatorul nu poate apela funcția; pentru A, B și C funcția răspunde, nu include proiectele proprii, conține doar câmpuri publice, arată investiția doar la proiectele care caută investiție, respectă regula plafonului și „Investiție de stabilit” doar la cerere; pentru B și C: doar proiecte publicate, maximum 50 pe pagină și paginare fără dubluri; ciorna temporară a lui A nu apare în descoperire nici pentru A, nici pentru B.

**Omise (3):**
- „B: nu poate crea proiecte dacă nu are rolul Creator” — B are rolul Creator; restricția este verificată prin contul C (rularea #6).
- „A: rezultatele sunt doar proiecte publicate” și „A: maximum 50 pe pagină și paginare fără dubluri” — la momentul rulării, lista lui A nu conținea proiecte ale altor utilizatori, deci nu existau rezultate de verificat. Aceleași verificări au trecut pentru B și C.

## Competențe și roluri căutate + „Potrivite cu profilul meu” · 10 decembrie 2026

### Executate și trecute — LOCAL (fără buildit-dev)

| Comandă | Rezultat |
|---|---|
| `npm run lint` | 0 erori |
| `npm run build` | TypeScript strict și Vite reușite |
| `npm test` | 71/71 teste unitare, 63 verificări de randare demo, 677 verificări de randare pentru conturile reale |
| `npm run test:db` | 251/251 verificări, în ambele moduri (expunere automată dezactivată, ca pe buildit-dev, și activată); migrările aplicate de două ori |
| `npm run test:e2e` | 38/38 pași la 390 px (telefon) și 38/38 la 1366 px (laptop), Chromium, server Supabase **simulat** |

**Baza de date (`test:db`, Postgres local care imită Supabase):** proiectele existente rămân cu liste goale; valorile se salvează privat și au copii publice doar cu „Colegi”/„Parteneri”; la rebifare reapar fără retrimitere; respinse: competență cu spații la capete, dubluri care diferă doar prin majuscule/diacritice, peste 10 competențe, rol necunoscut, scrierea directă a copiilor publice; salvările respinse nu modifică nimic; alt utilizator nu citește valorile private, dar vede copiile publice; „Potrivite cu profilul meu” — dezactivat: toate proiectele; activat: doar competență SAU rol comun; „gradinarit” = „Grădinărit”; combinațiile cu rol, industrie și text se aplică împreună (ȘI); după debifarea „Colegi”/„Parteneri”, proiectul nu mai apare la potrivire și nici la căutarea după competență; profilul fără competențe și roluri nu întoarce rezultate; vizitatorul nu poate apela `discover_projects`, iar rezultatul nu conține câmpuri private.

**Unitare și randare:** normalizarea (majuscule, diacritice, spații; fără sinonime); limitele 10/40 la proiect și 15 la profil; valorile se trimit și când sunt ascunse; ordinea fixă a rolurilor; insigna folosește aceeași regulă ca baza de date; filtrele noi se trimit doar pentru Creator; numărul filtrelor active; formularul (secțiune vizibilă doar cu Colegi/Parteneri, recomandare, nota despre valorile păstrate, previzualizare); pagina proiectului („Echipa caută” pentru ceilalți, nota pentru proprietar); explicația și linkul spre profil când profilul nu are competențe și roluri; fără formulări de tip „compatibil” sau „scor”.

**Browser (`test:e2e`, server simulat):** completarea la pasul 6 (sugestie, competență proprie, dublură respinsă, rol), publicarea și „Echipa caută” la alt cont; debifarea → valori păstrate privat, ascunse pentru alt cont; rebifarea → reapar; „Potrivite cu profilul meu” dezactivat implicit, insigna pentru competență comună și pentru rol comun, combinații cu industrie, „Competență căutată” și „Rol căutat”, mesajul fără rezultate; pe telefon: panoul restrâns cu „Filtre (2 active)”, „Resetează filtrele” vizibil, selecțiile păstrate la redeschidere; profil fără competențe și roluri → explicație și „Completează profilul” → „Profil și preferințe”; meniul: proiect propriu → „Proiecte”, proiectul altcuiva → „Match”.

### Pregătite, încă nerulate pe buildit-dev

- Aplicarea migrării `20261210000000_project_sought_skills.sql` și interogarea de verificare (pașii din `docs/etapa-5-competente-roluri.md`).
- Scriptul automat (eticheta `verifica-buildit-dev`), cu verificări noi:
  - pe ciorna temporară a lui A: valori private ascunse public fără Colegi/Parteneri; copii publice cu Colegi, fără retrimitere; valori nepermise respinse fără modificări; scrierea directă a copiilor publice refuzată; B și C nu citesc valorile private;
  - doar citire, pentru A, B și C: copiile publice apar doar la proiectele care caută colegi sau parteneri; `p_match_me` întoarce doar proiecte cu ceva comun (sau nimic pentru un profil necompletat); „Rol căutat” și combinarea cu potrivirea.
- Verificările manuale pe Vercel Preview (nicio verificare manuală nu este raportată încă pentru această etapă).

### Limite

- Serverul din `test:e2e` imită API-ul; regulile reale sunt verificate local doar în `test:db`.
- Verificările „doar citire” pe buildit-dev depind de datele existente. Dacă nu există proiecte publicate de alți utilizatori, cu competențe sau roluri căutate, unele verificări vor fi „omise”.
- Telefonul a fost simulat la 390 px în Chromium; nu este o verificare pe un dispozitiv real.

### Corecție · sugestii de competență pe telefon (10 decembrie 2026)

**Cauza (raportată de utilizator pe telefon):** „Competență căutată” (Descoperă proiecte) și „Competență” (Descoperă oameni) foloseau sugestii prin elementul HTML `<datalist>`. Chrome pe laptop îl afișează ca listă derulantă; Safari pe iPhone nu afișează lista ca pe laptop. „Oraș” nu a avut niciodată sugestii în aplicație. Pe laptop pot apărea doar valorile completate automat de browser din istoricul lui, care nu provin din aplicație. „Oraș” rămâne neschimbat.

**Corecția:** o componentă comună pentru ambele filtre: câmp de text liber (orice competență, inclusiv una proprie) și sugestiile ca butoane sub câmp, identice pe telefon și pe laptop. O atingere completează câmpul, a doua atingere pe aceeași sugestie o elimină, iar o altă sugestie o înlocuiește. Textul scris care corespunde unei sugestii (ignorând majusculele, diacriticele și spațiile) o marchează. Regulile de filtrare și de potrivire nu s-au schimbat.

**Local:** `npm test` (71/71 teste unitare, 692 verificări de randare: fără `datalist`, aceeași componentă în ambele filtre, marcarea sugestiei); `npm run test:e2e` 40/40 pași la 390 px **cu atingere simulată** (Chromium, `hasTouch`/`isMobile`) și 40/40 la 1366 px. Scenarii: atingerea unei sugestii, a doua atingere, scrierea manuală (cu și fără sugestie echivalentă), combinarea cu „Potrivite cu profilul meu”, închiderea și redeschiderea panoului cu valorile păstrate, resetarea.

**Neverificat:** comportamentul pe un iPhone real, care rămâne de confirmat manual pe Vercel Preview.

### Etapa 5 · automat pe buildit-dev (verificat în GitHub)

„Permisiuni buildit-dev”, [rularea #9 (49361471896)](https://github.com/bealov/buildit/actions/runs/49361471896), **commit testat `a36417f`** (ultimul de pe ramură; GitHub a rulat versiunea combinată cu `main`, `b8a594e`), 14 decembrie 2026 — **137 trecute, 0 eșuate, 8 omise.** Rularea anterioară, [#8 (48590914001)](https://github.com/bealov/buildit/actions/runs/48590914001), pe `e8b5c52`: 136 trecute, 0 eșuate, 9 omise.

Migrarea `20261210000000_project_sought_skills.sql` este aplicată pe buildit-dev: `save_project` acceptă competențele și rolurile căutate, iar `discover_projects` întoarce câmpurile noi pentru A, B și C. Interogarea SQL de verificare din `docs/etapa-5-competente-roluri.md` nu a fost raportată separat.

Trecute pentru etapa 5:
- pe ciorna temporară a lui A: valorile se păstrează privat și sunt ascunse public cu „Investiție” bifat; cu „Colegi” bifat, copiile publice reapar fără retrimitere; valorile nepermise sunt respinse, fără modificări; scrierea directă a copiilor publice este refuzată; B și C nu citesc valorile private;
- pentru A, B și C: competențele și rolurile căutate apar doar la proiectele care caută colegi sau parteneri;
- pentru B: „Potrivite cu profilul meu” întoarce doar proiecte cu o competență sau un rol comun.

**Omise (8) — motive**, verificate în codul scriptului (`tests/rls-remote.mjs`) și în jurnalul rulării. Verificarea este marcată „omis” când nu există date de verificat; nu înseamnă că regula a eșuat.

| Verificare omisă | Motiv |
|---|---|
| B: nu poate crea proiecte dacă nu are rolul Creator | B are rolul Creator. Restricția este verificată prin contul C (exclusiv Investitor), unde trece. |
| A: rezultatele sunt doar proiecte publicate | Lista „Descoperă proiecte” a lui A era goală: nu exista niciun proiect publicat al altui utilizator, vizibil lui A (deducție: proiectele publicate existente aparțin lui A). Aceeași verificare trece pentru B și C. |
| A: maximum 50 pe pagină și paginare fără dubluri | Același motiv: lista lui A era goală. Trece pentru B și C. |
| A: „Potrivite cu profilul meu” | Fără rezultate de verificat (lista lui A era goală). |
| A: filtrul „Rol căutat” + potrivire | Fără rezultate de verificat. |
| B: filtrul „Rol căutat” + potrivire | Niciun proiect publicat al altui utilizator nu caută rolul „Cofondator” (valoarea folosită de test). |
| C: „Potrivite cu profilul meu” | C este exclusiv Investitor: fără competențe și roluri de Creator în profil sau fără nimic în comun. În aplicație, filtrul este oricum afișat doar în modul Creator. |
| C: filtrul „Rol căutat” + potrivire | Ca la B: niciun proiect nu caută „Cofondator”. |

Diferența față de #8: verificarea „B: Potrivite cu profilul meu” a trecut de la „omis” la „trecut”, deci între rulări a apărut un proiect publicat cu o competență sau un rol comun cu profilul lui B. Pentru ca toate verificările să ruleze, ar trebui să existe, pe buildit-dev, un proiect publicat de alt utilizator decât A, care caută „Colegi” sau „Parteneri” și rolul „Cofondator”. Nu am creat astfel de date automat.

### Etapa 5 · verificări manuale (raportate de utilizator)

- **Telefon real (Vercel Preview, cont „Maria”, Match → Proiecte):** panoul de filtre se deschide; apar câmpurile „Competență căutată” și „Rol căutat”; proiectul „test” (Deja lansat, HoReCa, Remote / Online) apare cu „1 proiect”. **Problemă găsită:** sugestiile de competență nu apăreau pe telefon (pe laptop apăreau ca listă). Cauza și corecția sunt descrise mai sus (commit `a36417f`).
- **Laptop:** sugestiile apăreau ca listă derulantă (comportamentul vechi, înainte de corecție).

**Neconfirmate manual încă** (acoperite doar local sau automat): corecția sugestiilor pe telefon real; completarea competențelor și rolurilor la pasul 6; „Echipa caută”; insigna „Comun cu profilul tău”; „Potrivite cu profilul meu” și combinațiile cu alte filtre; ascunderea la debifarea „Colegi” / „Parteneri”; panoul de filtre restrâns; evidențierea meniului.

### Etapa 5 · rularea automată cea mai recentă (verificat din nou în GitHub, 15 decembrie 2026)

Am reverificat lista rulărilor din GitHub: cea mai recentă rulare „Permisiuni buildit-dev” rămâne [#9 (49361471896)](https://github.com/bealov/buildit/actions/runs/49361471896) — commit `a36417f`, **137 trecute, 0 eșuate, 8 omise**, încheiată cu succes. După ea nu a mai fost rulată alta: commitul `5e57fcf` schimbă doar documentația. **Cele 8 verificări omise nu sunt considerate trecute.** Motivele sunt în tabelul de mai sus; verificările manuale de mai jos nu le înlocuiesc.

### Etapa 5 · verificări manuale cu un utilizator distinct (raportate de utilizator, 15 decembrie 2026)

Testare pe **telefon real**, pe Vercel Preview, cu contul real „Denisa” din mediul de test buildit-dev. Denisa este un utilizator distinct de conturile de test automat A, B și C. Confirmate:

- Sunt vizibile cele trei proiecte demonstrative publicate pe buildit-dev (proiecte reale din mediul de test, nu modul Demo).
- „Potrivite cu profilul meu” funcționează corect pentru profilul Denisei.
- Filtrarea combinată cu o competență funcționează.
- „Resetează filtrele” funcționează.
- „Descoperă oameni” (descoperirea celorlalți utilizatori) funcționează.
- Salvarea unui proiect propriu ca ciornă funcționează.
- Sugestiile de competență funcționează pe telefon, atât în „Descoperă oameni”, cât și în „Descoperă proiecte”. Corecția din commitul `a36417f` este astfel confirmată pe un telefon real.

**Neconfirmate explicit în acest raport:** completarea competențelor și rolurilor la pasul 6 și publicarea lor; secțiunea „Echipa caută” pe pagina proiectului; insigna „Comun cu profilul tău”; ascunderea valorilor la debifarea „Colegi” / „Parteneri” și reapariția lor la rebifare; restrângerea și redeschiderea panoului de filtre; evidențierea meniului de jos; filtrul „Rol căutat”. Le-am lăsat ca neconfirmate până când sunt raportate.

### Etapa 5 · verificări manuale suplimentare (raportate de utilizator, 15 decembrie 2026)

Raportate de utilizator ca efectuate în etapa 5, pe Vercel Preview, cu buildit-dev:

- completarea competențelor și rolurilor căutate la pasul 6;
- afișarea secțiunii „Echipa caută” pe pagina proiectului;
- afișarea insignei „Comun cu profilul tău”;
- ascunderea competențelor și rolurilor la debifarea „Colegi” / „Parteneri” și reapariția lor la rebifare.

**Rămân neconfirmate explicit:** publicarea propriu-zisă a valorilor de la pasul 6 (raportul nu spune dacă proiectul a fost publicat); restrângerea și redeschiderea panoului de filtre pe telefon; evidențierea meniului de jos; filtrul „Rol căutat”.

### Observații din revizia de dinaintea prezentării (14 decembrie 2026, fără modificări de cod)

- La lățimea de 360–390 px (Chromium simulat), pagina „Profil și preferințe” este cu 5–30 px mai lată decât ecranul, din cauza blocului „Adaugă o poză”. La 360 px, testul automat nu poate apăsa „Salvează fotografia” în fereastra de încadrare. Restul paginilor parcurse de testele în browser nu depășesc lățimea de 390 px. Neverificat pe telefon real.
- Celelalte constatări (listele de descoperire care nu se reîmprospătează, schimbarea modului în timpul editării, texte „în pregătire” rămase în modul Investitor) sunt în răspunsul de revizie din conversație și nu au fost încă corectate.
- **Actualizare 15 decembrie 2026:** toate cele patru sunt corectate în etapa 6 (vezi mai jos). Lățimea paginii este verificată acum automat în browser simulat, nu pe telefon real.

## Etapa 6 · Găsește colaboratori pentru proiectul tău · 15 decembrie 2026

Ghid: [docs/etapa-6-colaboratori.md](docs/etapa-6-colaboratori.md). Migrarea
`20261216000000_discover_people_for_project.sql` **nu este aplicată** pe buildit-dev. Nu s-au modificat
date pe buildit-dev, iar Production nu este modificat.

### Executate și trecute — LOCAL (fără buildit-dev)

| Verificare | Unde rulează | Rezultat |
|---|---|---|
| `npm run lint`, `npm run build` | local | fără erori |
| `npm test`: teste unitare (`business` + `real`) | local, Node | 74 trecute, 0 eșuate (noi: `p_project` trimis doar cu proiect ales; proiecte eligibile; potrivirea competenței întregi și a rolului; motivul de pe card; mesajul PT404) |
| `npm test`: randare demo | local, SSR | 63 trecute |
| `npm test`: randare conturi reale | local, SSR, date simulate | 751 trecute (noi: selectorul și poziția lui; Creator fără proiecte neschimbat; notă pentru proiecte neeligibile; rezumat; motivul pe card; cele trei mesaje de listă goală; butonul și explicațiile de pe pagina proiectului; fără acțiuni de etapa 7; „Actualizează lista”; texte corectate în modul Investitor) |
| `npm run test:db`: Postgres 16 local, stub Supabase, ambele moduri de expunere, migrările aplicate de două ori | local | 277 trecute, 0 eșuate în ambele moduri. Noi: interogarea de verificare din ghid; vizitator refuzat; fără proiect = comportamentul vechi; doar rol comun; competența întreagă („Grădinărit urban” ≠ „Grădinărit”); fără majuscule și diacritice; ordinea; combinații cu rol, competență și ore (necompletat ≠ 0); paginare; PT404 pentru proiect doar cu investiție, al altcuiva, inexistent, ciornă sau devenit neeligibil; proiect fără valori → 0 rânduri; nicio scriere |
| `npm run test:e2e`: Chromium contra unui server Supabase **simulat** | local, 360, 390 (telefon simulat, atingere) și 1366 px | 42 de pași trecuți la fiecare lățime. Noi: butonul din pagina proiectului → listă preselectată; doar proiectele eligibile în selector; motivul pe card; proiect + ore; mesajul cu filtre; resetarea păstrează proiectul; profil → „Înapoi” și navigarea prin meniu păstrează selecția; proiect fără valori → pasul 6; ciornă și proiect doar cu investiție; proiect retras pe alt dispozitiv → PT404 → revenire cu explicație; reîncărcarea paginii → „Toți creatorii”; doar proiecte neeligibile → notă; schimbarea modului păstrează formularul; „Actualizează lista” aduce un profil nou; pagina de setări nu depășește 360 px cu fereastra de încadrare deschisă |

Un defect găsit de testele noi și corectat înainte de commit: dacă un proiect era republicat după ce
lista proiectelor proprii fusese încărcată, butonul „Găsește colaboratori” ducea la „Toți creatorii”.
Lista veche era considerată definitivă. Acum un proiect lipsă din listă este declarat indisponibil
doar după o reîncărcare proaspătă a listei.

### Pregătite, încă nerulate pe buildit-dev

`tests/rls-remote.mjs` are verificări noi pentru etapa 6, doar de citire. Singura scriere este ciorna
temporară a lui A, care exista deja în script și se șterge la final.

- vizitatorul nu poate căuta după proiect;
- A și B: un proiect inexistent este refuzat cu PT404 (dacă funcția lipsește, mesajul cere migrarea);
- un proiect propriu eligibil cu valori dă doar persoane cu ceva în comun, fără propriul profil și fără
  câmpuri nepublice (omis dacă nu există un asemenea proiect);
- un proiect propriu eligibil fără valori dă 0 rânduri (omis dacă nu există);
- un proiect propriu doar cu investiție este refuzat (omis dacă nu există);
- proiectul publicat al altcuiva este refuzat cu PT404 (omis dacă nu există);
- ciorna temporară a lui A este refuzată, iar B nu poate căuta pentru ea.

**Rezultatul nu este cunoscut** până la aplicarea migrării și repunerea etichetei `verifica-buildit-dev`.
Verificările „omis” nu vor fi considerate trecute.

### Migrarea pe buildit-dev (raportat de utilizator)

Utilizatorul a aplicat migrarea `20261216000000_discover_people_for_project.sql` pe buildit-dev.
Interogarea de verificare din ghid a dat rezultatul așteptat, `1 | 1 | true | true`.

### Etapa 6 · automat pe buildit-dev (verificat direct în GitHub, 15 decembrie 2026)

„Permisiuni buildit-dev”, [rularea #10 (49535842705)](https://github.com/bealov/buildit/actions/runs/49535842705),
commit `5496535`, pornită la 12:04:57 UTC. Verificările au rulat între 12:06:37 și 12:06:41 UTC
(14:06 ora României). Rezultat: **147 trecute, 0 eșuate, 11 omise**, încheiată cu succes.

Trecute pentru etapa 6:
- vizitatorul nu poate căuta după proiect;
- A și B: un proiect inexistent este refuzat cu PT404, deci migrarea este aplicată;
- A: căutarea după propriul proiect eligibil cu valori a întors persoane și fiecare are o competență
  sau un rol comun, fără propriul profil și fără câmpuri nepublice;
- A: propriul proiect care caută doar investiție este refuzat;
- B: proiectul publicat al altcuiva (al lui A) este refuzat cu PT404;
- ciorna temporară a lui A este refuzată (PT404), iar B nu poate căuta pentru ea.

Față de #9: verificările „Rol căutat” pentru B și C au trecut acum din „omis” în „trecut”, deci
există un proiect publicat care caută rolul „Cofondator”.

**Omise (11) — motive**, verificate în cod și în jurnal. „Omis” înseamnă că lipsesc datele pentru
acea verificare, nu că regula a trecut.

| Verificare omisă | Motiv |
|---|---|
| B: nu poate crea proiecte dacă nu are rolul Creator | B are rolul Creator. Regula este verificată prin C, unde trece. |
| A: rezultatele sunt doar proiecte publicate | Lista „Descoperă proiecte” a lui A era goală (vezi analiza de mai jos). |
| A: „Potrivite cu profilul meu” | Același motiv. |
| A: filtrul „Rol căutat” + potrivire | Același motiv. |
| A: maximum 50 pe pagină și paginare | Același motiv. |
| A: proiectul publicat al altcuiva este refuzat (PT404) | Același motiv: A nu vedea niciun proiect publicat al altcuiva. |
| A: proiect propriu eligibil fără competențe și roluri → 0 rezultate | A nu are un proiect publicat care caută Colegi sau Parteneri fără valori. Regula este acoperită local. |
| B: căutarea după un proiect propriu eligibil | B nu are proiecte publicate. |
| B: proiect propriu eligibil fără valori | B nu are proiecte publicate. |
| B: proiect propriu care caută doar investiție | B nu are proiecte publicate. |
| C: „Potrivite cu profilul meu” | C este exclusiv Investitor, fără competențe și roluri de Creator. Filtrul apare oricum doar în modul Creator. |

**Analiza discrepanței dintre proiectele publicate și omisiuni.** „Descoperă proiecte” arată toate
proiectele publicate ale **altor** utilizatori. Lista goală a lui A înseamnă că, la 12:06 UTC,
**toate proiectele publicate de pe buildit-dev aparțineau contului A**. Concluzia se sprijină pe trei
fapte din jurnal: B și C vedeau proiecte, inclusiv unul care caută „Cofondator”; A avea un proiect
propriu eligibil cu valori; A avea un proiect propriu care caută doar investiție.

Verificările manuale implică însă două proiecte publicate, cu proprietari diferiți:
- StudyMate, cu Denisa și Maria în rezultate, deci nu aparține nici Denisei, nici Mariei;
- EcoBox, al Mariei.

Cel puțin unul dintre ele aparține altcuiva decât A. Deci **cel puțin unul a fost publicat (sau
republicat) după 12:06 UTC**. Alternativ, rularea a avut loc înainte de verificările manuale.

Nu am acces direct la buildit-dev, deci nu pot confirma care dintre ele. Interogarea de mai jos o
confirmă: este doar de citire și se rulează în SQL Editor. Dacă vreun `published_at` este după
`2026-12-15 12:06:37+00`, discrepanța este explicată.

```sql
select p.title, pr.display_name as proprietar, p.status, p.published_at, p.looking_for
from public.projects p join public.profiles pr on pr.id = p.owner_id
where p.status = 'published' order by p.published_at;
```

O nouă rulare (scoate și repune eticheta `verifica-buildit-dev`) ar trebui să facă să treacă cele 5
verificări ale lui A care depind de lista goală. Pentru verificările lui B ar fi nevoie de un proiect
publicat al lui B. Nu am creat date.

### Etapa 6 · verificări manuale (raportate de utilizator, 15 decembrie 2026)

Pe Vercel Preview, cu buildit-dev. Confirmate:

- butonul „Găsește colaboratori” din proiectul StudyMate deschide Match → Oameni cu proiectul
  preselectat;
- Denisa și Maria apar cu motivele de potrivire corecte („Comun cu proiectul «StudyMate»: …”);
- filtrul „Minimum ore/săptămână” = 20 o exclude pe Denisa și o păstrează pe Maria;
- „Resetează filtrele” le readuce pe amândouă și păstrează proiectul selectat;
- pe telefon, selectorul de proiect rămâne vizibil cu filtrele restrânse;
- din contul Mariei, proiectul EcoBox o găsește pe Denisa prin competența „Vânzări”.

**Neconfirmate explicit:**
- explicațiile pentru proiectele fără valori, ciornă și doar investiție;
- proiectul retras între timp (revenire cu mesaj);
- reîncărcarea paginii (revenire la „Toți creatorii”);
- nota pentru proiectele neeligibile;
- celelalte corecții mici: „Actualizează lista”, lățimea paginii de setări pe telefon, textele din
  modul Investitor, schimbarea modului în timpul editării.

### Limite

- Testele în browser folosesc un server Supabase simulat, care reproduce regulile migrării. Nu
  înlocuiesc rularea pe buildit-dev.
- Telefonul este simulat în Chromium (atingere, 360 și 390 px). Nu s-a testat pe un telefon real.

### Etapa 6 · rularea #11 și discrepanța „Descoperă proiecte” (verificat direct în GitHub, 15 decembrie 2026)

[Rularea #11 (49544038043)](https://github.com/bealov/buildit/actions/runs/49544038043), commit `a22ee0d`,
pornită la 12:50:42 UTC: **147 trecute, 0 eșuate, 11 omise**, aceleași 11 verificări ca la #10.

Raportat de utilizator:
- EcoBox era publicat înainte de ambele rulări;
- „Găsește colaboratori” funcționează din contul Mariei.

**Ipoteza din analiza #10 („un proiect a fost publicat după rulare”) este infirmată.**

Ce arată jurnalul (doar numele verificărilor, fără date):
- lista „Descoperă proiecte” a lui A este goală;
- lista lui C nu este goală;
- A are proiecte proprii publicate, unul eligibil cu valori și unul doar cu investiție;
- B nu are proiecte publicate.

Am verificat scriptul și funcția:
- **Conturile.** Scriptul se autentifică doar cu secretele `BUILDIT_TEST_A_*`, `BUILDIT_TEST_B_*` și
  `BUILDIT_TEST_C_*`. Refuză rularea dacă A și B sunt același cont. C trebuie să fie diferit de A și B.
- **Criteriile.** Lista lui A vine din `discover_projects` cu parametrii impliciți (`p_limit:50`, fără
  filtre). Funcția exclude doar ciornele și proiectele proprii (`owner_id <> auth.uid()`); nu filtrează
  după rol, mod sau profil. Verificările „omis” depind corect de lista goală.
- **Testele locale ale funcției trec.** În browserul simulat, lista conține proiectele altor utilizatori.

Concluzie: pe buildit-dev, contul folosit ca **A** în GitHub Actions nu vedea, la momentul rulării,
niciun proiect publicat al altui cont. Datele confirmate manual arată totuși două proiecte publicate cu
proprietari diferiți: StudyMate (în ale cărui rezultate apare Maria) și EcoBox (al Mariei).

Asta se poate întâmpla doar dacă **secretul A nu corespunde contului presupus**:
- A ar putea fi chiar contul care deține ambele proiecte;
- sau secretele A/B indică alte conturi decât cele folosite manual.

Nu am acces la secrete sau la date, deci nu pot stabili care variantă e corectă. Nu am modificat date.

Pentru confirmare, fără a expune nimic în GitHub, scriptul are acum:
- un **diagnostic numeric** pentru A, B și C (numărul proiectelor publicate vizibile: proprii, ale altor
  conturi, iar pentru A și câte sunt ale lui B);
- o verificare nouă: **„Descoperă proiecte conține toate proiectele publicate ale altor utilizatori”**.
  Ea compară lista funcției cu proiectele publicate citite direct din tabel, cu aceleași drepturi
  (RLS). Dacă cele două nu coincid, verificarea eșuează: ar fi o eroare reală, nu doar date lipsă.

Interogarea de mai jos e doar de citire și se rulează în SQL Editor. Rezultatul îl vezi doar tu. Arată
proprietarul fiecărui proiect publicat. Compară emailul cu cel salvat în secretul
`BUILDIT_TEST_A_EMAIL`. Nu îl trimite în conversație.

```sql
select p.title, u.email as email_proprietar, p.status, p.published_at
from public.projects p join auth.users u on u.id = p.owner_id
where p.status = 'published' order by p.published_at;
```

## Etapa 7 · Cereri de colaborare și Match reciproc · 15 decembrie 2026

Ghid, reguli, interogare de verificare și pași manuali:
[docs/etapa-7-cereri-colaborare.md](docs/etapa-7-cereri-colaborare.md). Migrarea
`20261220000000_collab_requests.sql` **nu este aplicată** pe buildit-dev.

### Executate și trecute — LOCAL (fără buildit-dev)

- `npm run test:db`: Postgres 16 temporar, ambele moduri de expunere, toate migrările aplicate de
  două ori.
  - `rls.test.sql`: 277/0.
  - `collab.test.sql`: **114/0**. Acoperă:
    - cine poate trimite (Investitor 42501, fără „mă alătur” PT412, proiecte neeligibile PT404, mesaj
      peste 500 → 22001);
    - dubluri și interes reciproc;
    - Match-uri distincte pe proiecte;
    - confidențialitatea: terț, vizitator, fără scrieri directe, `project_private` și
      `profiles_private` inaccesibile și după Match, contact doar cu acord și doar în Match activ,
      retragerea acordului;
    - încheierea și reactivarea pe **același rând**, cu `first_matched_at` păstrat;
    - refuzul cu 30 de zile în același sens, retragerea fără blocare;
    - închiderile automate (proiect retras, nu mai caută oameni, persoana debifează);
    - limitele de 20/24 h (inclusiv retrase) și 30 în așteptare;
    - sincronizarea titlului și ștergerea proiectului (cererile dispar, Match-ul rămâne);
    - interogarea de verificare din ghid: `2 | 6 | true | true | 2 | 0`.
  - `concurrency.sh`: **17/17**, cu sesiuni `psql` paralele:
    - invitație și solicitare simultane → exact un Match (determinist și în rafală, pe 8 perechi);
    - 4 trimiteri identice → o cerere;
    - acceptare vs. retragere în ambele ordini → exact una reușește;
    - încheiere simultană → una reușește, cealaltă primește PT409;
    - 25 de invitații paralele → exact 20 create.

    Control: fără blocarea pe pereche, testul pică (6 eșecuri). Blocarea a fost repusă.
- `npm test`: 80 de teste unitare (6 noi pentru etapa 7), 63 de randări ale aplicației demo și 817
  verificări de randare pentru conturile reale.
- `npm run test:e2e` (Chromium, **server Supabase simulat**): 43 de pași la 360, 390 și 1366 px. Pasul
  nou parcurge cu două conturi:
  - invitația cu proiect preselectat, retragerea și retrimiterea;
  - insigna și acceptarea → „Match realizat!”;
  - contactul ascuns, apoi afișat cu acord;
  - încheierea;
  - D2 (confirmare → opțiune activată → solicitare);
  - refuzul cu 30 de zile;
  - invitația reciprocă → Match pe același rând;
  - fără depășirea lățimii pe telefon.
- `npm run lint`, `npm run build`: fără erori.

### Pregătite, încă nerulate pe buildit-dev

În `tests/rls-remote.mjs` (secțiunea 2f), după aplicarea migrării:
- citiri și permisiuni:
  - vizitatorul este refuzat;
  - A, B și C văd doar cererile și Match-urile proprii;
  - nu există contact într-o conexiune încheiată;
  - nu se poate scrie direct în tabele;
  - C (Investitor) nu poate trimite;
- scrieri pe **un proiect temporar publicat al lui A**, retras și șters la final. **Fără Match-uri**
  pe buildit-dev (decizia D6); cererile dispar în cascadă, deci nu rămân date și limitele anti-spam
  nu sunt consumate. Verificate:
  - dublură, vizibilitate, permisiuni;
  - mesaj peste 500 de caractere;
  - retragere și retrimitere;
  - refuz cu PT423;
  - invitația în sens opus;
  - închiderea automată la retragerea proiectului;
  - niciun Match;
  - curățenia.
- Scrierile apar ca „omis” dacă B nu are deja rolul Creator și „Vreau să mă alătur”. Profilul lui B
  nu este modificat de test.

### Limite

- Testele în browser folosesc un server simulat, care reproduce doar regulile principale. Regulile
  complete sunt testate în Postgres local.
- Acceptarea, Match-ul, contactul și încheierea nu se testează automat pe buildit-dev (D6). Rămân
  pentru verificarea manuală.
- Telefonul este simulat în Chromium; nu s-a testat pe un telefon real.

### Etapa 7 · automat pe buildit-dev (verificat direct în GitHub, 15 decembrie 2026)

Migrarea `20261220000000_collab_requests.sql` a fost aplicată de utilizator.

| Rulare | Commit | Rezultat |
|---|---|---|
| [#12 (49550176303)](https://github.com/bealov/buildit/actions/runs/49550176303) | `d3fdef0` | 168 trecute, 0 eșuate, 12 omise |
| [#13 (49560539015)](https://github.com/bealov/buildit/actions/runs/49560539015) | `d3fdef0` | **175 trecute, 0 eșuate, 5 omise** |

În #13, toate cele 19 verificări ale etapei 7 au trecut:
- vizitatorul este refuzat;
- A, B și C văd doar cererile proprii;
- nu se poate scrie direct în tabele;
- C (Investitor) nu poate trimite cereri;
- pe proiectul temporar: dublură, vizibilitate, permisiuni, mesaj peste 500 de caractere, retragere
  și retrimitere, refuz cu PT423, invitație în sens opus, închidere automată;
- **niciun Match creat**;
- proiectul temporar și cererile lui au fost șterse.

**Discrepanța din #10–#11 este lămurită.** Utilizatorul a confirmat:
- StudyMate, Brew & Work și EcoBox au fost create toate din contul Beatrice, adică contul A;
- PawConnect a fost publicat ulterior din contul Maria, adică contul B.

Diagnosticul numeric din #12 și #13 confirmă situația:

| Rulare | A: proprii | A: ale altora | B: proprii | B: ale altora | C: ale altora |
|---|---|---|---|---|---|
| #12 | 3 | 0 | 0 | 3 | 3 |
| #13 | 3 | 1 | 1 | 3 | 4 |

În #12, lista goală a lui A era corectă: nu exista niciun proiect publicat al altui cont. Verificarea
nouă „Descoperă proiecte conține toate proiectele publicate ale altor utilizatori” a trecut pentru A,
B și C în #13. Scriptul folosea conturile și criteriile corecte. Nu am modificat date.

**Omise în #13 (5) — motive**, din cod și jurnal. Toate țin de date lipsă, nu de reguli neverificate:

| Verificare omisă | Motiv | Acoperire |
|---|---|---|
| A: proiect propriu eligibil fără competențe și roluri → 0 rezultate | Toate proiectele publicate ale lui A care caută Colegi/Parteneri au valori căutate. | Local (`rls.test.sql`) |
| B: proiect propriu eligibil fără competențe și roluri → 0 rezultate | Singurul proiect publicat al lui B (PawConnect) are valori căutate. | Local |
| B: proiect propriu care caută doar investiție → PT404 | B nu are un proiect publicat care caută doar investiție. | Trece pentru A; local |
| B: nu poate crea proiecte fără rolul Creator | B are rolul Creator. | Trece prin C, exclusiv Investitor |
| C: „Potrivite cu profilul meu” | C este exclusiv Investitor, fără competențe sau roluri de Creator. Filtrul apare doar în modul Creator. | Local; trece pentru A și B |

Nu recomand crearea unor proiecte doar pentru a elimina aceste omisiuni. Regulile sunt acoperite.

### Etapa 7 · verificări manuale (raportate de utilizator, 15 decembrie 2026)

Pe laptop și pe iPhone, pe Vercel Preview cu buildit-dev, cu conturile Beatrice și Maria. Confirmate:
- trimiterea și acceptarea invitațiilor;
- trimiterea solicitărilor de alăturare;
- retragerea și retrimiterea imediată a solicitărilor;
- crearea automată a unui Match prin interes reciproc;
- două Match-uri între aceleași persoane, pentru proiecte diferite;
- afișarea datelor de contact conform preferințelor fiecăruia;
- ascunderea emailului după dezactivarea opțiunii, cu Match-ul rămas activ;
- încheierea unei conexiuni, cu cealaltă conexiune rămasă activă;
- ascunderea datelor de contact pentru conexiunea încheiată;
- refuzarea unei solicitări;
- restricția de 30 de zile după refuz și după încheierea conexiunii;
- indicatorul numeric al cererilor primite și actualizarea listelor.

**Neconfirmate explicit:**
- activarea opțiunii „Vreau să mă alătur” din confirmarea D2;
- închiderea automată la retragerea unui proiect;
- avertismentul din Setări la debifarea opțiunii.

### Etapa 7 · ajustări după testarea manuală (15 decembrie 2026)

Cerute de utilizator și implementate:
- cererile retrase sunt vizibile doar expeditorului, inclusiv în baza de date (migrarea
  `20261222000000_collab_withdrawn_sender_only.sql`, **neaplicată încă**);
- „Ultimele 30 de zile” se ascunde când istoricul este gol;
- fotografiile de profil apar în Cereri și Match-uri;
- numele sau fotografia deschide profilul; revenirea păstrează fila și poziția.

Ghid: [docs/etapa-7-cereri-colaborare.md](docs/etapa-7-cereri-colaborare.md#ajustări-după-testarea-manuală-15-decembrie-2026).

Executate și trecute — **local**:
- `npm run test:db`: `collab.test.sql` **119/0**, cu 5 verificări noi:
  - destinatarul nu vede cererea retrasă, nici în listă, nici prin citire directă;
  - expeditorul o vede în ambele;
  - interogarea de verificare dă `1 | true`.

  Tot aici trec: `rls.test.sql` 277/0 și concurența 17/17, în ambele moduri.
- `npm test`: 82 de teste unitare, inclusiv semnarea fotografiilor într-un singur apel, doar pentru
  folderul persoanei, cu inițiale la eroare. Plus 824 de verificări de randare.
- `npm run test:e2e` (server **simulat**), 43 de pași la 360, 390 și 1366 px. Verifică:
  - destinatarul nu vede cererea retrasă și mesajul ei;
  - nu apare un istoric gol;
  - fotografia apare prin URL temporar;
  - numele deschide profilul, iar „Înapoi la Cereri” revine pe fila Trimise, la aceeași poziție.
- lint și build: fără erori.

Pregătit pe buildit-dev: în `tests/rls-remote.mjs`, după retragere, A nu mai vede cererea (nici în
listă, nici direct), iar B o vede. Dacă migrarea nouă nu este aplicată, verificarea eșuează cu mesajul
„aplică migrarea 20261222000000…”.

## Etapa 8 · Conexiuni între Creatori și Investitori · 18 decembrie 2026

Ghid: [docs/etapa-8-investitori.md](docs/etapa-8-investitori.md). Migrarea
`20261229000000_investor_connections.sql` **nu este aplicată** pe buildit-dev.

### Executate și trecute — LOCAL (fără buildit-dev)

- `npm run test:db` (Postgres 16 temporar, ambele moduri de expunere):
  - `invest.test.sql` **130/0**: ofertă, PT428, cereri, Match reciproc, 30 de zile, limite, închideri automate,
    acord explicit, buget confidențial, E7, salvate, oportunități, investitori, statistici fără dubluri și
    interogarea de verificare (`4 | 10 | true | true | 1 | 3`);
  - `invest-concurrency.sh` **9/9**;
  - fără regresii: `rls.test.sql` 277/0, `collab.test.sql` 119/0, concurența etapei 7 17/17.
- `npm test`: 93 de teste unitare și 947 de verificări de randare.
- lint și build: fără erori.

### Executate și trecute — SIMULAT (browser real, server Supabase simulat local)

- `npm run test:e2e`: **46 de pași** la 360, 390 și 1366 px. Etapa 8 acoperă:
  - oferta obligatorie la publicare;
  - Descoperă pentru Investitor;
  - Oportunități, cu filtre de sumă și tip;
  - salvare și Salvate;
  - „Sunt interesat”;
  - E7: proprietarul vede numărul de investitori interesați, alt creator nu;
  - acceptarea și Match-ul;
  - statisticile;
  - propunerea doar cu acordul din Setări;
  - refuzul și cele 30 de zile;
  - retragerea acordului.

  Pe telefon, nicio pagină nu depășește lățimea ecranului.

### Pregătite, încă nerulate pe buildit-dev

- `tests/rls-remote.mjs`, secțiunea 2g. Verificările de citire și permisiuni rulează pentru A, B și C.
  Scrierile rulează pe un proiect temporar al lui A, cu C ca investitor:
  - PT428 fără ofertă;
  - interes, dublură, retragere, refuz și PT423;
  - salvare;
  - fără Match;
  - curățenie în cascadă.

  Profilul lui C nu este modificat. Rulare: după aplicarea migrării, cu eticheta `verifica-buildit-dev` pe
  PR #2.

### Manual (Vercel Preview)

Nicio verificare manuală raportată încă pentru etapa 8. Pașii sunt în ghid.

### Etapa 8 · corecție E6 (18 decembrie 2026, înainte de aplicarea migrării)

Statisticile platformei sunt doar pentru administrator (etapa 9):
- `platform_stats()` a fost scoasă din `20261229000000_investor_connections.sql`;
- „BuildIT în cifre” a fost eliminat de pe Acasă.

Executate și trecute — **local**:
- `npm run test:db`: `invest.test.sql` **124/0**, cu verificarea că funcția nu există și cu interogarea de
  verificare `4 | 9 | true | true | 1 | 3`. Concurența investițiilor 9/9; `rls.test.sql` 277/0,
  `collab.test.sql` 119/0, concurența etapei 7 17/17. Toate în ambele moduri.
- `npm test`: 93 de teste unitare și 941 de verificări de randare (Acasă fără statistici pentru ambele roluri).
- lint și build: fără erori.

Executate și trecute — **simulat**: `npm run test:e2e`, 46 de pași la 360, 390 și 1366 px; Acasă nu afișează
statistici.

Pregătit pe buildit-dev: `tests/rls-remote.mjs` verifică faptul că A, B și C nu pot apela `platform_stats`.

## Etapa 9 · Panou de administrare · 18 decembrie 2026

Ghid: [docs/etapa-9-administrare.md](docs/etapa-9-administrare.md). Migrarea `20261230000000_admin_panel.sql`
**nu este aplicată** pe buildit-dev.

### Executate și trecute — LOCAL (fără buildit-dev)

- `npm run test:db` (ambele moduri de expunere): `admin.test.sql` **39/0**, cu interogarea de verificare
  `1 | true | 2 | true | 2 | 0`. Fără regresii: `rls.test.sql` 277/0, `collab.test.sql` 119/0,
  `invest.test.sql` 124/0 și testele de concurență.
- `npm test`: 94 de teste unitare și 981 de verificări de randare.
- lint și build: fără erori.

### Executate și trecute — SIMULAT

- `npm run test:e2e`: **47 de pași** la 360, 390 și 1366 px. Pasul nou verifică:
  - panoul administratorului, cu valori corecte pe categorii;
  - lipsa navigării utilizatorilor și a datelor personale;
  - „Actualizează”;
  - comportamentul fără migrare;
  - „Acces restricționat” pentru un utilizator obișnuit, fără ca aplicația să ceară statisticile.

### Pregătite, încă nerulate pe buildit-dev

- `tests/rls-remote.mjs`, secțiunea 2h:
  - vizitatorul este refuzat;
  - A, B și C nu sunt administratori și primesc 42501;
  - `private.admins` nu este accesibil;
  - opțional (secretele `BUILDIT_TEST_ADMIN_*`), administratorul vede statistici coerente și nu are profil.

### Manual

Nicio verificare manuală raportată încă.

## Etapele 8 și 9 · automat pe buildit-dev · 18 decembrie 2026 (verificat în GitHub)

Utilizatorul a aplicat ambele migrări (`20261229000000_investor_connections.sql` și
`20261230000000_admin_panel.sql`) și a pornit verificarea cu eticheta `verifica-buildit-dev`. Rularea
GitHub Actions „Permisiuni buildit-dev” (#50381984453, commit `df285e5`) s-a încheiat cu **200 trecute,
0 eșuate, 6 omise**.

Confirmate pe Supabase găzduit:
- **etapa 8:**
  - vizitatorul nu are acces;
  - A, B și C văd doar cererile, Match-urile și salvările proprii; scrierile directe sunt refuzate;
  - lista Investitorilor nu conține bugete;
  - Oportunitățile pentru C conțin doar proiecte eligibile;
  - pe proiectul temporar: PT428 fără ofertă (confirmat și prin API-ul găzduit), B nu poate modifica oferta,
    propunerea fără acord este refuzată (PT404), interesul nu se dublează, permisiunile 42501, mesajul lung
    (22001), retragerea și PT409, refuzul și PT423, salvarea și eliminarea;
  - niciun Match creat; curățenie completă;
- **E6 modificată:** `platform_stats` nu este disponibilă pentru A, B sau C;
- **etapa 9:**
  - vizitatorul este refuzat;
  - A, B și C nu sunt administratori, primesc 42501 la statistici și nu pot citi `private.admins`.

Omise (6):
- 5 verificări care depind de date existente în conturi (proiecte proprii fără competențe, rolul Creator al lui
  B, „Potrivite cu profilul meu” pentru C);
- verificarea contului de administrator: secretele opționale `BUILDIT_TEST_ADMIN_*` nu sunt configurate.

Rularea a fost reverificată în GitHub pe 18 decembrie 2026: este cea mai recentă rulare pe ramură
(încercarea 1, încheiată cu succes); nu există o rulare ulterioară.

#### Manual pe buildit-dev și Vercel Preview (raportat de utilizator, 18 decembrie 2026)

Interogările de verificare din SQL Editor (rezultate raportate de utilizator):
- etapa 8: `4 | 9 | true | true | 1 | 3` (rezultatul așteptat);
- etapa 9: `1 | true | 2 | true | 2 | 1` (rezultatul așteptat după acordarea dreptului de administrator:
  un singur administrator).

Contul dedicat de administrator a fost creat și testat. Autentificarea funcționează, iar panoul afișează:

| Categorie | Valori raportate | Coerență |
|---|---|---|
| Utilizatori | 4 înregistrați · 3 Creatori · 4 Investitori · 3 cu ambele roluri | 3 + 4 − 3 = 4: fiecare utilizator numărat o singură dată; administratorul nu este inclus |
| Proiecte | 6 existente · 4 publicate · 2 ciorne | 4 + 2 = 6 |
| Match-uri între Creatori | 2 · 1 activ · 1 încheiat | istoricul este inclus |
| Conexiuni cu Investitori | 0 | coerent: testul automat nu creează Match-uri |

Neconfirmate la acea dată (actualizat mai jos, în „Verificări manuale · etapele 8 și 9”):
- verificarea automată a contului de administrator: **amânată intenționat**, deoarece secretele opționale
  `BUILDIT_TEST_ADMIN_*` nu se configurează momentan. Verificarea apare ca „omis”. Accesul administratorului
  este confirmat manual (mai sus), iar refuzul pentru A, B și C este confirmat automat;
- pașii manuali 1–12 ai etapei 8 (testare în curs);
- pașii manuali ai etapei 9:
  - 1: „Acces restricționat” pentru un cont obișnuit;
  - 4: istoricul după încheierea unei conexiuni;
  - 5: aspectul pe telefon.

### Verificări manuale · etapele 8 și 9 (raportate de utilizator, 18 decembrie 2026, buildit-dev + Vercel Preview)

#### Etapa 8 · raportate ca trecute

- **Ofertă pentru StudyMate:** participație 10%, condiții negociabile, investiție de 10.000 EUR, contribuție
  minimă de 2.500 EUR, mai mulți investitori acceptați. Completare și afișare corecte.
- **Oportunități:** proiectul apare în listă.
- **Salvate:** proiectul a fost salvat și rămâne salvat după reîncărcare.
- **Interes:** Investitorul a trimis interesul, cu mesaj personalizat.
- **Cererea:** Creatorul a primit-o și a acceptat-o; s-a creat Match-ul de investiție.
- **Match pe același proiect:** Match-ul de investiție a fost creat pentru un proiect pe care aceiași
  utilizatori aveau deja un Match de colaborare. Cele două domenii sunt separate, conform E1.
- **Contact:** preferințele de confidențialitate privind datele de contact sunt respectate.
- **Acord:** „Accept propuneri de la Creatori” a fost activat, iar investitorul apare în lista Investitorilor.
- **Propunere:** Creatorul a propus Brew & Work, iar Investitorul a acceptat.
- **Încheiere:** conexiunea de investiție pentru Brew & Work a fost încheiată; istoricul rămâne în statistici.

#### Etapa 9 · raportate ca trecute

- Ruta `#admin`, deschisă direct dintr-un cont obișnuit, afișează „Acces restricționat”.
- Statisticile se actualizează corect după crearea și încheierea conexiunilor.
- Pe iPhone, cardurile și graficele panoului se afișează corect.

Valorile finale în panou, toate coerente:

| Categorie | Valori | Coerență |
|---|---|---|
| Utilizatori | 4 · 3 Creatori · 4 Investitori · 3 cu ambele roluri | 3 + 4 − 3 = 4 |
| Proiecte | 6 · 4 publicate · 2 ciorne | 4 + 2 = 6 |
| Conexiuni | 4 în total | 2 + 2 = 4 |
| Match-uri între Creatori | 2 · 1 activ · 1 încheiat | 1 + 1 = 2 |
| Conexiuni cu Investitori | 2 · 1 activă · 1 încheiată | StudyMate activă, Brew & Work încheiată |

#### Comparație cu pașii din documentație

Etapa 8 ([docs/etapa-8-investitori.md](docs/etapa-8-investitori.md#pași-manuali-în-browser-vercel-preview--buildit-dev)):

| Pas | Stare | Ce lipsește |
|---|---|---|
| 1 · Fără migrare | **Nu se mai aplică** (migrarea a fost aplicată); acoperit în testul E2E simulat | — |
| 2 · Oferta | **Parțial** | Eroarea la publicare fără ofertă (PT428 confirmat automat prin API, mesajul din formular doar simulat); „Oferta: …” în previzualizare; avertismentul de sub ofertă |
| 3 · Oportunități | **Parțial** | Filtrele „De la” / „Până la” / „Include «Investiție de stabilit»” / tipul ofertei și „Resetează filtrele”; aspectul pe telefon |
| 4 · Salvate | **Parțial** | Eliminarea din Salvate |
| 5 · Interes | **Trecut** | — |
| 6 · E7 | **Parțial** | Un alt cont, care nu deține proiectul, NU vede numărul investitorilor interesați; proprietarul vede „1 investitor interesat (vizibil doar ție)”. La nivel de date, confirmat automat pe buildit-dev: B nu vede cererea |
| 7 · Match | **Trecut** | Nota „nu reprezintă o investiție” din fereastra Match-ului nu a fost menționată explicit |
| 8 · Acord | **Trecut** | Lipsa bugetului pe cardul investitorului nu a fost menționată explicit; confirmat automat pe buildit-dev |
| 9 · Propunere refuzată | **Parțial** | S-a testat acceptarea, nu refuzul. Lipsesc refuzul unei propuneri și data afișată Creatorului pentru retrimitere |
| 10 · Retragerea acordului | **Neverificat** | Confirmarea, închiderea automată a propunerii în așteptare, dispariția din lista Investitorilor |
| 11 · Descoperă (Investitor) | **Neverificat** | Toate proiectele publicate, fără filtre de sumă, cu nota și butonul „Vezi oportunitățile” |
| 12 · Contact și încheiere | **Trecut** | — |

Etapa 9 ([docs/etapa-9-administrare.md](docs/etapa-9-administrare.md#pași-manuali-vercel-preview--buildit-dev)):
pașii 1–5 au trecut. Pasul 6 („Ieși din cont” din panou) nu a fost menționat explicit. Dispunerea pe desktop
(două carduri alăturate) a fost verificată doar în testul E2E simulat, la 1366 px.

#### Verificări manuale rămase (etapa 8)

Necesare:
1. **Retragerea acordului (pasul 10).** Creatorul trimite o propunere; Investitorul debifează „Accept
   propuneri” → apare confirmarea → propunerea apare ca „Închisă automat”, iar investitorul dispare din
   lista Investitorilor. Închiderea automată este testată doar local, nu și pe buildit-dev.
2. **Refuzul unei propuneri (pasul 9).** Investitorul reactivează opțiunea, Creatorul trimite o propunere
   pentru un proiect fără conexiune activă, Investitorul o refuză. Creatorul vede pe profilul investitorului
   data de la care poate retrimite.
3. **Oferta incompletă (pasul 2).** Încearcă să salvezi sau să publici un proiect care caută investiție fără
   ofertă: apare mesajul din formular. Verifică și „Oferta: …” în previzualizare și avertismentul de pe
   pagina proiectului.
4. **E7 (pasul 6).** Dintr-un al treilea cont, care nu deține proiectul, deschide un proiect cu interes
   primit: numărul nu apare. Proprietarul îl vede.
5. **Filtrele din Oportunități (pasul 3)**, inclusiv „Resetează filtrele”.
6. **Descoperă pentru Investitor (pasul 11).**
7. **Telefon pentru etapa 8:** Oportunitățile, formularul ofertei și ferestrele „Sunt interesat” /
   „Propune proiectul”, fără derulare orizontală.

Opționale (rapide sau deja acoperite automat): eliminarea din Salvate (pasul 4); nota din fereastra
Match-ului (pasul 7); „Ieși din cont” din panoul de administrare.

Interfața nu a fost modificată. Observațiile de UX vor fi discutate separat, într-o etapă dedicată
redesignului.

### Verificări manuale suplimentare · etapa 8 (raportate de utilizator, 18 decembrie 2026)

1. **Retragerea acordului:**
   - propunerea pentru EcoBox s-a închis automat după dezactivarea opțiunii „Accept propuneri de la Creatori”,
     iar motivul apare în istoric;
   - investitorul a dispărut din lista Investitorilor;
   - Match-ul StudyMate a rămas activ, inclusiv cu datele de contact permise;
   - **neconfirmat explicit:** confirmarea afișată înainte de dezactivare.
2. **Refuzul unei propuneri:**
   - după reactivarea opțiunii, propunerea pentru EcoBox a putut fi retrimisă; investitorul a refuzat-o;
   - Creatorul a văzut restricția până la 17 ianuarie 2027 (30 de zile, corect);
   - retrimiterea efectivă a fost blocată.
3. **Oferta incompletă:**
   - butonul de salvare era dezactivat în formularul fără ofertă;
   - previzualizarea ofertei și avertismentul au fost verificate anterior;
   - **neconfirmat separat:** mesajul de eroare pentru oferta incompletă.
4. **Confidențialitatea interesului (E7):** proprietarul vede numărul investitorilor interesați; investitorul
   care vizualizează proiectul nu vede indicatorul.
5. **Filtrele din Oportunități:** sumele minimă și maximă, „Investiție de stabilit”, tipul ofertei și
   resetarea funcționează.
6. **Descoperă pentru Investitor:** apar proiectele publicate, iar „Vezi oportunitățile” duce la
   Match → Oportunități.
7. **iPhone:** Oportunitățile, filtrele, formularul ofertei și ferestrele „Sunt interesat” și „Propune
   proiectul” încap pe ecran, fără probleme de afișare.
8. Nota din fereastra Match-ului („nu reprezintă o investiție și nu creează obligații”) a fost verificată
   anterior.

Cu acestea, toți pașii manuali 2–12 ai etapei 8 sunt acoperiți. Pasul 1 nu se mai aplică. Rămân două
detalii neconfirmate explicit (punctele 1 și 3), analizate mai jos.

#### Analiza celor două puncte neconfirmate

- **Butonul de salvare dezactivat (punctul 3)** este comportamentul prevăzut, nu o eroare. Pentru un proiect
  publicat, „Salvează modificările” este activ doar după o modificare; fără modificări nu are ce salva. După
  orice modificare, salvarea fără ofertă afișează lista câmpurilor lipsă.
  - Regula este impusă în baza de date și a fost confirmată automat pe buildit-dev (PT428 prin API-ul găzduit).
  - Mesajul din formular este verificat în testul E2E simulat.
  - Verificarea manuală a mesajului este recomandată, dar nu indispensabilă.
- **Confirmarea dinaintea dezactivării (punctul 1)** nu era acoperită de niciun test automat. Am adăugat-o în
  testul E2E simulat. Testul verifică:
  - apare fereastra „Nu mai accepți propuneri?” cu „Ai o propunere în așteptare de la creatori…”;
  - nimic nu se schimbă înainte de confirmare;
  - după confirmare, propunerea se închide cu motivul „persoana_indisponibila”;
  - investitorul dispare din lista Investitorilor.

  Rulat **local, pe serverul simulat**: 47 de pași trecuți la 360, 390 și 1366 px. Interfața nu a fost
  modificată.
- **Observație (minoră, nu a fost reprodusă manual):** confirmarea folosește lista de cereri încărcată în
  aplicație. Dacă Setările sunt deschise imediat după autentificare sau după reîncărcarea paginii, înainte
  ca lista să se încarce (sub o secundă), o dezactivare foarte rapidă poate sări peste confirmare.
  - Efectul în baza de date rămâne corect (propunerile se închid, cu motivul vizibil în istoric).
  - Se pierde doar avertismentul.
  - **Corectată** după această analiză; vezi „Etapa 8 · corecție: confirmarea dezactivării” mai jos.

#### Concluzie pentru etapele 8 și 9

Nu există probleme funcționale importante deschise:
- **verificarea automată pe buildit-dev:** 200 trecute, 0 eșuate;
- **verificările SQL:** confirmate;
- **pașii manuali ai etapei 8:** 2–12 acoperiți;
- **pașii manuali ai etapei 9:** 1–5 acoperiți.

Rămân, fără caracter blocant:
- confirmarea manuală a mesajului pentru oferta incompletă (recomandată);
- confirmarea manuală a ferestrei dinaintea dezactivării (recomandată; acoperită acum de testul simulat);
- observația minoră de mai sus (corectată ulterior, vezi secțiunea următoare);
- verificarea automată a contului de administrator, amânată intenționat (fără secrete opționale).

### Etapa 8 · corecție: confirmarea dezactivării (18 decembrie 2026)

**Problema:** până la încărcarea cererilor, numărul propunerilor în așteptare era considerat 0. O dezactivare
foarte rapidă a opțiunii „Accept propuneri de la Creatori” putea sări peste fereastra de confirmare.

**Corecția** (doar în interfață; fără migrare nouă, baza de date nu se schimbă):
- cât timp cererile se încarcă, comutatorul este inactiv dacă opțiunea e pornită, cu textul
  „Se verifică propunerile în așteptare… Opțiunea poate fi dezactivată după verificare.”;
- dacă încărcarea eșuează, comutatorul rămâne inactiv, cu mesajul „Nu am putut verifica propunerile în
  așteptare, deci opțiunea nu poate fi dezactivată încă…” și butonul „Încearcă din nou”;
- după încărcare, comportamentul rămâne cel de dinainte: confirmare dacă există propuneri în așteptare,
  dezactivare directă dacă nu există;
- activarea opțiunii nu depinde de cereri și rămâne posibilă oricând;
- fereastra de confirmare afișează numărul din momentul deschiderii;
- celelalte elemente ale interfeței nu au fost modificate.

**Teste:**

| Test | Ce verifică | Unde a rulat |
|---|---|---|
| `npm test` | 94 de teste unitare trecute; 985 de verificări de randare, inclusiv regula nouă (încărcare și eroare: dezactivare blocată; 0 sau mai multe propuneri: permisă) | **Local** |
| `npm run test:e2e` | 47 de pași trecuți. Pasul retragerii acordului ține cererea `my_invest_requests` în așteptare: comutatorul este inactiv, un click nu deschide fereastra și nu salvează nimic. Apoi simulează eșecul: apare mesajul, comutatorul rămâne inactiv, fără depășirea ecranului. „Încearcă din nou” deblochează comutatorul și urmează confirmarea obișnuită | **Local**, Chromium, **server Supabase simulat**, la 360, 390 și 1366 px |
| Control | Același test E2E rulat pe codul de dinainte de corecție **eșuează** (nu apare starea de verificare), deci testul surprinde problema | **Local**, simulat, 390 px |
| `npm run lint`, `npm run build`, typecheck | fără erori | **Local** |

**Neverificat pe buildit-dev sau manual.** Corecția nu atinge baza de date, deci verificarea automată pe
buildit-dev nu se schimbă. O verificare manuală pe Vercel Preview este opțională: în Setări, cu o conexiune
lentă (de exemplu, limitarea rețelei din instrumentele browserului), comutatorul trebuie să fie inactiv până
apare starea finală.

**Starea etapelor 8 și 9:** încheiate, conform deciziei utilizatorului, după această corecție.

## Etapa 9.1-A · Statistici extinse (baza de date) · 19 decembrie 2026

Migrarea `supabase/migrations/20261231000000_admin_dashboard.sql` este **pregătită, dar neaplicată**. Pașii sunt în
[docs/etapa-9-1-statistici.md](docs/etapa-9-1-statistici.md).

### Executate și trecute — LOCAL (fără buildit-dev)

| Test | Rezultat | Unde |
|---|---|---|
| `npm run test:db` | `admin-dashboard.test.sql`: **105 trecute, 0 eșuate**, în ambele moduri (expunere automată oprită și pornită). Baza de test primește migrările anterioare, date existente și apoi migrarea nouă, de două ori (completarea inițială nu se dublează). Suitele existente trec neschimbate: 277, 119 (+ concurența), 124 (+ concurența), 39 | **Local**, Postgres temporar |
| `npm test` | 95 de teste unitare trecute (1 nou: conținutul migrației), 985 de verificări de randare | **Local** |
| `npm run lint`, typecheck | fără erori | **Local** |

Ce acoperă testele bazei de date:
- **accesul:** doar administratorul; tabelele și funcțiile interne sunt inaccesibile prin API;
- **completarea inițială și jurnalul automat:** inclusiv reactivarea, fără o conexiune nouă;
- **activitatea zilnică;**
- **valorile exacte pentru 7, 30 și 90 de zile și „Tot timpul”;**
- **`null` și data de disponibilitate** acolo unde datele nu acoperă perioada;
- **excluderea conturilor de test** (reversibilă) și a celor neconfirmate;
- **ștergerea unui cont:** istoricul rămâne fără identificatori; contul exclus este șters complet;
- **eliminarea datelor după 13 luni:** automată, cel mult o dată pe zi, și manuală;
- **rezultatul:** doar agregate, fără identificatori, emailuri, titluri sau mesaje.

### Neexecutate încă

- **buildit-dev:** migrarea nu este aplicată. Verificările SQL de după aplicare sunt în ghid, cu rezultatele așteptate
  `4 | true | 2 | true | 8 | 1` și `0 | 0 | 0 | 0 | 0`.
- **Interfața (9.1-B)** și verificarea pe buildit-dev (9.1-C) nu au început.
- **Conturile de test:** separarea a fost aprobată. Conturile actuale rămân pentru testarea manuală, iar trei conturi
  noi vor fi folosite doar de testul automat și excluse din statistici.
  - Ordinea și pașii sunt în ghid, secțiunea 5.
  - Testul automat **nu** trebuie rulat după migrare cu conturile vechi.
