# BuildIT

Prototip interactiv pentru creatori și investitori, în română. React 19, TypeScript și Vite. Interfață mobilă cu șase destinații: Acasă, Proiecte/Explorează, Match, Marketplace, Clasament, Profil.

## Rulare și publicare independentă

Necesită Node.js 22.6+ (recomandat 24) pentru testele TypeScript (`--experimental-strip-types`).

```sh
npm ci
npx vite --host 0.0.0.0
npm test          # reguli, randare demo și conturi reale (fără rețea)
npm run lint
npm run build
npm run test:db   # migrarea și RLS pe un Postgres local temporar (necesită Postgres 15+)
npm run test:e2e  # browser (Playwright/Chromium) cu un server Supabase simulat local
npm run test:remote  # două conturi pe buildit-dev; doar după configurare (vezi docs/)
```

Build: `dist`. Pentru Vercel: importați sursa, preset Vite, build `npm run build`, output `dist`. Configurația este în `vercel.json` (și `netlify.toml` pentru Netlify). Rutele folosesc hash și funcționează pe hosting static, fără rescrieri de rute.

## Conturi demo și permisiuni

Butonul Demo din antet permite alegerea contului Creator sau a investitorului. Schimbarea creatorului din Match se aplică acum în întreaga aplicație: profil, proiecte, documente, oferte, statistici și promovare. Identitatea activă este păstrată în browser. Profilurile creatorilor au poze și preferințe separate.

Doar proprietarul poate edita/publica un proiect, publica o ofertă Marketplace sau activa un Boost. Verificările există atât pe pagini, cât și în funcțiile de mutație. Un Match confirmat permite consultarea planului proiectului, fără drept de editare sau vânzare. Nu există o bifă suplimentară de partajare. Creatorii sunt informați despre accesul reciproc înainte de trimitere/confirmare. Regula veche `shareDoc` este ignorată pentru compatibilitatea datelor existente.

Acestea sunt reguli ale prototipului în browser, nu autorizare reală pe server. Datele demo și fișierele din același browser pot fi inspectate de persoana care folosește browserul.

## Documente

În pasul Echipă și materiale al proiectului se poate încărca un PDF sau Word (.docx) de maximum 10 MB. Fișierul este salvat efectiv în IndexedDB și poate fi descărcat după Match confirmat sau de proprietar. Smart Analysis permite atașarea/înlocuirea aceluiași plan al proiectului.

Documentul comercializat în Marketplace se încarcă separat în formularul ofertei. Oferta include titlu, descriere publică, preț fix și fișier; pentru publicarea unei oferte noi sau actualizate este necesar un atașament. Cumpărătorul vede descrierea înainte de achiziție, iar fișierul se deblochează numai după confirmarea plății demonstrative. Match nu deblochează documentul comercializat. Ofertele sunt neexclusive și nu folosesc licitații. Datele seed fără fișier rămân exemple fictive, marcate explicit.

Validarea uploadului verifică extensia, dimensiunea și semnătura de început a fișierului; nu validează întregul conținut DOCX/PDF. Nu există OCR, scanare antivirus sau procesare AI. Fișierele rămân în browser și nu sunt sincronizate între utilizatori/dispozitive. Schimbarea contului demonstrează fluxul pe același dispozitiv. Resetarea șterge și fișierele locale. Eliminarea unui atașament detașează referința; resetarea curăță întregul storage.

## Smart Analysis

Titlu: „Verifică planul de afaceri”. Nu mai există casetă de text, exemplu derivat din rezumatul proiectului sau bife prin care creatorul confirmă calitatea planului. Nu mai este folosită verificarea prin cuvinte-cheie.

Fără API AI conectat, documentele proprii sunt marcate explicit drept neevaluate. Raportul demonstrativ este redactat exclusiv pentru documentul fictiv „Verde Atelier”, afișat integral în interfață. Are trimiteri la secțiuni, acoperire, lipsuri, ambiguități, recomandări și trei pași. Pregătirea pentru finanțare descrie documentarea, fără scor sau predicție de eligibilitate. Nu sunt generate automat SWOT, ROI, rezultat operațional sau proiecții financiare. Vechile funcții de analiză și tipuri rămân în cod pentru compatibilitate, fără utilizare în noul raport.

## Date financiare

Fiecare câmp are opțiunea „Nu am estimat încă”. La proiectele noi aceasta este debifată, iar câmpurile sunt goale și editabile. Valoarea neestimată este stocată distinct prin `unknownFinancials`; valorile numerice anterioare sunt păstrate pentru revenire, dar mascate în afișări și excluse din filtrarea după capital. Zero rămâne o valoare explicită. Estimările lipsă generează îndrumări demonstrative separate de analiza documentului, adaptate pentru câteva categorii de activitate și cu exemple prezentate ca posibilități, nu costuri confirmate.

Editarea păstrează textul brut până la continuare/salvare. Sunt acceptate punctul și virgula zecimală, fără separatori de mii. Câmpurile estimate nu acceptă gol, negative sau valori nefinite. Focusul selectează valoarea pentru înlocuire.

## Clasament și promovare

Scorul organic rămâne: vizualizări + 5 × salvări + 20 × Match-uri confirmate cu investitori, incluzând activitatea fictivă inițială. Analiza planului, estimările și plățile de promovare nu schimbă formula. Clasamentul reflectă interesul comunității, nu calitatea planului. Perioada și valorile inițiale sunt demonstrative.

Cardul Sponsorizat apare deasupra listei organice, fără poziție. Selecția folosește campaniile active și proiectele publicate, cu prioritate Spotlight. În absența campaniilor, apare un exemplu de amplasare etichetat explicit. Sponsorizarea nu adaugă puncte. Boost rămâne o plată simulată.

## Alte funcții și limite

Poza de profil acceptă JPG/PNG/WebP de maximum 5 MB, cu miniatură locală de 256 × 256 px. „Link adițional” are explicația LinkedIn/portofoliu/site web. Titlurile normalizează secvențele literale `\n`.

Starea demo este păstrată în localStorage (`buildit-demo-v1`), iar documentele în IndexedDB (`buildit-files`). Datele vechi sunt păstrate, fără resetare la actualizare. În modul demo nu există autentificare, plăți, investiții, AI real sau mesagerie. Conturile reale (etapa 1, mai jos) acoperă deocamdată doar autentificarea, profilurile, fotografiile și rolurile.

## Traseu de demonstrație

1. Creator → proiect → Date financiare: marchează un cost neestimat și salvează.
2. Smart Analysis: consultă explicația costului lipsă, atașează un fișier și deschide separat exemplul Verde Atelier.
3. Proiect → Vinde planul în Marketplace: completează oferta și atașează documentul comercializat.
4. Intră ca Investitor: cumpără demonstrativ oferta și descarcă fișierul din Achiziții, în același browser.
5. Intră ca Alex, trimite un parteneriat către Ritmo și schimbă global contul la destinatar. Acceptă după citirea informării. Planul poate fi consultat, dar nu editat sau vândut de celălalt creator.
6. Deschide Clasament și verifică separarea Sponsorizat/organic. Activează un Boost pentru proiectul propriu pentru a înlocui exemplul de amplasare.

Consultați TEST-REPORT.md pentru verificările executate și limitele lor.

## Ultima revizie a prototipului

Match Creator afișează un singur card, cu glisare și butoane, iar cele trei taburi includ conexiunile cu investitorii. Descoperirea își păstrează cardul și tabul la revenirea din proiect. Navigarea Înapoi folosește istoricul sesiunii și restaurează poziția de derulare; filtrele rămân în memorie la revenire.

Marketplace are acces direct la „Publică un plan” și „Planurile mele de vânzare”, formular independent, cu opțiunea de a porni de la un proiect propriu, document separat, previzualizare și confirmarea publicării. Sortarea include preț descrescător. Promovarea din Clasament folosește un rând compact, separat de scorul organic. Smart Analysis nu apare pe pagina principală a Investitorului.

Proiectele noi pornesc cu câmpuri financiare goale și bife debifate. `unfilledFinancials` păstrează câmpurile necompletate separat de `unknownFinancials` (alegerea explicită „Nu am estimat încă”) și de zero. Editarea păstrează alegerile salvate anterior; zecimalele sunt păstrate și la afișarea sumelor.

## Marketplace independent — 1 noiembrie 2026

Un Creator poate vinde planuri fără niciun proiect pentru Match. Ofertele au proprietar și categorie proprii; asocierea cu un proiect este opțională. Publicarea nu creează proiecte și nu înscrie planul în Match sau în clasamentul proiectelor. Ofertele vechi își păstrează proprietarul și categoria din proiectul asociat. Documentele cumpărate sunt accesate după ID-ul ofertei, separat de documentele Match. Administrarea și istoricul vânzărilor includ ofertele independente.

## Conturi reale — etapa 1 (2 noiembrie 2026)

Autentificare și profiluri reale cu Supabase, **doar pentru mediul de test** (proiectul `buildit-dev`, local și Vercel Preview). Producția rămâne demo: fără variabilele de mai jos, aplicația funcționează exact ca prototipul, iar biblioteca Supabase nu este descărcată.

- **Activare:** `VITE_ENABLE_REAL_ACCOUNTS=true`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (vezi `.env.example`). Variabila de activare controlează doar interfața; protecția datelor vine din permisiunile și regulile RLS din baza de date. O cheie secretă configurată din greșeală este refuzată.
- **Intrare:** în fereastra **Demo**, opțiunea **Cont real · mediu de test**. Contul real și modul demo sunt separate: nu se importă date demo, iar selectorul de conturi demo nu schimbă identitatea reală.
- **Cont:** înregistrare cu email și parolă (minimum 10 caractere), confirmarea emailului, autentificare, deconectare, resetarea parolei, sesiune păstrată după reîncărcare. Linkurile din email se întorc cu `?code=…` sau `?token_hash=…`, compatibil cu rutele `#hash`.
- **Roluri:** la înregistrare se alege rolul inițial (Creator sau Investitor); al doilea rol se activează din Profil/Setări. Comutatorul „Mod Creator / Mod Investitor” apare doar cu ambele roluri active și schimbă doar interfața. Activarea rolului Investitor nu înseamnă investitor verificat. Rolurile sunt verificate în baza de date; nu există roluri administrative.
- **Profil:** public pentru utilizatorii autentificați (nume, fotografie, descriere, oraș, companie, industrie, obiective). Privat: emailul contului, linkul adițional, preferințele de afișare a contactului (implicit ascunse) și preferințele de investitor. Fotografia este într-un bucket privat și se afișează prin linkuri temporare.
- **Conturi fără profil** (de exemplu create din Dashboard): flux „Completează profilul”, fără nume sau rol inventat.
- **Module neimplementate** pentru conturile reale (Proiecte, Explore, Match, Marketplace, Clasament): explicație scurtă și acces la demo. La deconectare sau schimbarea contului, datele contului precedent sunt eliminate din interfață.

Fișiere: `supabase/migrations/20261102000000_profiles_and_roles.sql`, `src/real/*`, `src/entry.tsx`. Ghiduri: [docs/etapa-1-conturi-reale.md](docs/etapa-1-conturi-reale.md) (migrare, conturi de test, Vercel Preview, verificarea cu două conturi) și [docs/etapa-1-email.md](docs/etapa-1-email.md) (SMTP, șabloane, adrese de redirecționare).

Dependențe pentru etapele următoare: proiectele, ofertele Marketplace, achizițiile și Match-ul vor folosi `profiles.id` ca proprietar și `profile_roles` pentru drepturi; afișarea contactului după Match va citi preferințele din `profiles_private` printr-o funcție care verifică Match-ul confirmat. Match-ul cu propriile proiecte și cumpărarea propriilor planuri vor fi interzise în baza de date.

## Profil Creator: cum vrei să participi — 15 noiembrie 2026

Rolurile rămân **Creator** și **Investitor** (unul sau ambele). În profilul Creator, secțiunea „Cum vrei să participi?” explică: „Dezvoltă un proiect sau contribuie la unul.” și oferă două intenții independente, care pot fi bifate împreună: „Dezvolt un proiect” și „Vreau să mă alătur unui proiect”. Intențiile nu sunt roluri de autentificare și nu cer un proiect sau un plan de afaceri.

- Cu „Vreau să mă alătur unui proiect”: **Competențe** (Marketing, Vânzări, Design, Programare, Finanțe, Coordonare de echipă și competențe proprii; maximum 15, fiecare de cel mult 40 de caractere, fără duplicate), **Rol dorit** (Cofondator, Membru al echipei, Manager de proiect, Team leader) și **Disponibilitate** în ore pe săptămână (1–168). „Cofondator” este doar un rol căutat; nu acordă statut sau drepturi.
- Debifarea unei intenții ascunde câmpurile, dar nu le șterge. Profilurile existente nu primesc intenții automat. Pagina de profil arată intențiile și, dacă „alătur” este activă, competențele, rolul dorit și orele.
- Conturi reale: coloane noi în `profiles` (vizibile utilizatorilor autentificați, modificabile doar de proprietar), adăugate de migrarea `supabase/migrations/20261115000000_creator_participation.sql`; pașii de aplicare sunt în [docs/etapa-1b-participare.md](docs/etapa-1b-participare.md). Demo: câmpul opțional `participation` din profil, în localStorage.
- Matching-ul „Descoperă proiecte” / „Descoperă oameni” nu este inclus încă.

## Match · „Descoperă oameni” — conturi reale (21 noiembrie 2026)

În **modul Creator**, Match arată creatorii care au bifat „Vreau să mă alătur unui proiect” (inclusiv cei care dezvoltă și un proiect), fără propriul profil și fără a fi nevoie de un proiect propriu. Carduri cu fotografie sau inițiale, competențe, rol dorit și disponibilitate; filtre după competență, rol dorit și „Minimum ore/săptămână” (orele necompletate nu sunt tratate ca 0), „Resetează filtrele”, rezultate câte 12 cu „Arată mai multe”. Singura acțiune este „Vezi profilul” (date publice, fără contact). Modul Investitor și demo-ul nu se schimbă; „Descoperă proiecte”, conexiunile cu investitorii și cererile de colaborare urmează.

Datele vin din funcția `public.discover_people` (migrarea `supabase/migrations/20261121000000_discover_people.sql`), care rulează cu drepturile utilizatorului (RLS activ), doar pentru utilizatorii autentificați, întoarce doar câmpuri publice și maximum 50 de rezultate pe apel. Fotografiile rămân în bucket-ul privat și se afișează prin linkuri temporare. Aplicare și verificare: [docs/etapa-2a-descopera-oameni.md](docs/etapa-2a-descopera-oameni.md).

## Proiecte reale — conturi reale (22 noiembrie 2026)

În **modul Creator**, „Proiecte” deschide **Proiectele mele**: ciorne private și proiecte publicate (vizibile utilizatorilor autentificați), maximum 20 pe cont. Formularul în 6 pași păstrează structura din demo; ciorna se salvează incompletă, iar publicarea cere titlu, descriere scurtă, industrie, stadiu (Idee / În dezvoltare / Deja lansat), locație (oraș sau „Remote / Online”) și ce caută proiectul (colegi, parteneri, investiție). Datele financiare (EUR, max. 2 zecimale; 0 ≠ necompletat ≠ „Nu am estimat încă”) și linkurile către plan sunt private; public apare doar investiția căutată („… EUR” sau „Investiție de stabilit”), dacă proiectul caută investiție. Editarea unui proiect publicat devine vizibilă doar după „Actualizează proiectul publicat”; conflictele între dispozitive sunt semnalate fără pierderea modificărilor; retragerea transformă proiectul în ciornă; doar ciornele se pot șterge.

Regulile sunt impuse în baza de date (migrarea `supabase/migrations/20261122000000_projects.sql`, RLS activ, salvare atomică prin `save_project`). Ghid: [docs/etapa-3-proiecte-reale.md](docs/etapa-3-proiecte-reale.md). Descoperă proiecte, colaborările și interesul investitorilor urmează.

## Descoperă proiecte — conturi reale (23 noiembrie 2026)

Investitorul găsește proiectele publicate din meniul „Descoperă”; Creatorul, din Match → **Proiecte** (comutator „Oameni · Proiecte”), fără să aibă un proiect propriu. Apar doar proiectele publicate ale altor utilizatori (fără ciorne și fără proiecte proprii), cu filtre după text, ce caută proiectul, industrie, stadiu și oraș (+ Remote); Investitorul pornește cu „Investiție” bifat și poate seta un plafon pentru investiția totală căutată de proiect („Investiție de stabilit” exclusă implicit, cu opțiune de includere). Singura acțiune este „Vezi proiectul”. Funcția `discover_projects` (migrarea `supabase/migrations/20261123000000_discover_projects.sql`) rulează cu drepturile utilizatorului și întoarce doar date publice. Ghid: [docs/etapa-4-descopera-proiecte.md](docs/etapa-4-descopera-proiecte.md).

## Competențe și roluri căutate de proiecte — conturi reale (10 decembrie 2026)

Proprietarul poate spune, la pasul 6, ce competențe (maximum 10) și roluri caută proiectul, opțional și doar când caută colegi sau parteneri. Dacă debifează ambele opțiuni, valorile se păstrează privat, dar nu mai apar public și nu participă la căutare. În Match → Proiecte, Creatorul vede ce caută fiecare proiect, insigna „Comun cu profilul tău: …” și poate activa „Potrivite cu profilul meu” (cel puțin o competență sau un rol comun, aplicat împreună cu celelalte filtre; fără scor, fără AI). Pe telefon, filtrele se restrâng („Filtre (n active)”). Migrarea: `supabase/migrations/20261210000000_project_sought_skills.sql`. Ghid: [docs/etapa-5-competente-roluri.md](docs/etapa-5-competente-roluri.md).

## Găsește colaboratori pentru proiectul tău — conturi reale (15 decembrie 2026)

Pe pagina unui proiect propriu, publicat, care caută Colegi sau Parteneri și are competențe sau roluri căutate, butonul „Găsește colaboratori” deschide Match → Oameni cu proiectul ales. Selectorul „Găsește oameni pentru” („Toți creatorii” sau un proiect eligibil) restrânge lista la persoanele cu cel puțin o competență întreagă sau un rol dorit comun. Cardurile arată „Comun cu proiectul «Titlu»: …”. Filtrele existente se aplică împreună cu proiectul, iar resetarea filtrelor păstrează proiectul. Fără scor, fără cereri; căutările nu se înregistrează. Tot acum: butonul „Actualizează lista” în ambele liste de descoperire, pagina de setări nu mai depășește ecranul pe telefon, schimbarea modului nu mai pierde un proiect nesalvat și textele învechite din modul Investitor sunt corectate. Migrarea (neaplicată încă pe buildit-dev): `supabase/migrations/20261216000000_discover_people_for_project.sql`. Ghid: [docs/etapa-6-colaboratori.md](docs/etapa-6-colaboratori.md). Reguli stabilite pentru etapa 7 (doar documentate): [docs/reguli-etapa-7-cereri-colaborare.md](docs/reguli-etapa-7-cereri-colaborare.md).

## Cereri de colaborare și Match reciproc — conturi reale (15 decembrie 2026)

Match are acum trei file: Oameni · Proiecte · **Cereri** (Primite · Trimise · Match-uri). Pe profilul unei persoane, „Invită în proiect” trimite o invitație pentru unul dintre proiectele tale publicate care caută Colegi sau Parteneri; proiectul ales în „Găsește colaboratori” este preselectat. Pe pagina proiectului altcuiva, „Vreau să mă alătur” trimite o solicitare; dacă opțiunea „Vreau să mă alătur unui proiect” nu este bifată, o confirmare explicită o activează. Destinatarul acceptă sau refuză, iar expeditorul poate retrage cererea. Interesul reciproc creează imediat un Match, confirmat vizual. Contactul apare doar într-un Match activ și doar cu acordul fiecăruia. Oricare participant poate încheia conexiunea. Regulile (o cerere activă per pereche proiect–persoană, 30 de zile după refuz sau încheiere, 20 de cereri pe zi, 30 în așteptare, mesaj ≤ 500 de caractere, închideri automate, Match-uri fără dubluri în statistici) sunt aplicate în baza de date. Migrarea `supabase/migrations/20261220000000_collab_requests.sql` este aplicată pe buildit-dev. Ajustări după testarea manuală:
- cererea retrasă rămâne vizibilă doar expeditorului, ca „Retrasă de tine”, regulă aplicată și în baza de date (migrarea `supabase/migrations/20261222000000_collab_withdrawn_sender_only.sql`, neaplicată încă);
- fotografii de profil în Cereri și Match-uri;
- numele deschide profilul, iar revenirea păstrează fila și poziția;
- „Ultimele 30 de zile” apare doar când are elemente.

Ghid: [docs/etapa-7-cereri-colaborare.md](docs/etapa-7-cereri-colaborare.md).

## Conexiuni între Creatori și Investitori — conturi reale (18 decembrie 2026)

Pentru Investitor, Match are trei file: **Oportunități · Salvate · Cereri**.
- **Oportunități:** proiecte publicate care caută investiție, cu rezumatul ofertei. Se pot filtra după suma totală căutată și tipul ofertei.
- **Salvate:** proiectele păstrate pentru mai târziu.
- Pe pagina proiectului: oferta completă, „Salvează proiectul” și „Sunt interesat”, cu mesaj opțional.
- În Setări, opțiunea „Accept propuneri de la Creatori” este implicit oprită. Doar cu ea activă, investitorul apare în lista Investitorilor și poate primi propuneri. Dezactivarea devine posibilă doar după încărcarea cererilor, ca să nu fie sărită confirmarea pentru propunerile în așteptare; dacă încărcarea eșuează, apare un mesaj cu „Încearcă din nou”.
- Bugetul rămâne confidențial.

Pentru Creator, Match are fila **Investitori**, iar pe profilul unui investitor apare „Propune proiectul”. Doar proprietarul vede câți investitori sunt interesați de proiectul său.

Oferta („Ce oferi investitorilor?”) este obligatorie la publicarea unui proiect care caută investiție. Variante: participație, procent din profit, rambursare cu dobândă, negociabil sau altă formă. Proiectele publicate înainte rămân funcționale, fără completări fictive.

Statisticile generale ale platformei nu sunt afișate utilizatorilor; sunt disponibile doar administratorului (etapa 9).

Un Match înseamnă doar intenția reciprocă de a discuta; nu este o investiție. Regulile etapei 7 (o cerere activă per pereche, 30 de zile, limite, contact cu acord) se aplică în tabele separate.

Migrarea `supabase/migrations/20261229000000_investor_connections.sql` nu este încă aplicată. Ghid, pași manuali și interogarea de verificare: [docs/etapa-8-investitori.md](docs/etapa-8-investitori.md). Propunerea aprobată: [docs/propunere-etapa-8-investitori.md](docs/propunere-etapa-8-investitori.md).

## Panou de administrare — statistici agregate (18 decembrie 2026)

Un cont **dedicat** de administrator, fără profil de utilizator, vede doar panoul „Statistici platformă”, grupat în trei categorii:
- **Utilizatori:** total, Creatori, Investitori, ambele roluri. Fiecare utilizator e numărat o singură dată, iar administratorul este exclus.
- **Proiecte:** total, publicate, ciorne.
- **Conexiuni:** Match-uri între Creatori și conexiuni cu Investitori, cu active și încheiate. Istoricul este inclus, fără dubluri.

Panoul este doar de vizualizare.

Accesul e verificat în baza de date. Dreptul de administrator stă în `private.admins`, neexpus prin API. Nu este un rol de profil, nu poate fi ales la înregistrare și se acordă doar din Supabase SQL Editor.

Migrarea `supabase/migrations/20261230000000_admin_panel.sql` este aplicată pe buildit-dev. Ghid, crearea contului și interogarea de verificare: [docs/etapa-9-administrare.md](docs/etapa-9-administrare.md).

**Etapa 9.1-A (pregătită, neaplicată):** statistici extinse doar pentru administrator: utilizatori activi și care au interacționat, retenție, activare, proiecte pe categorii, industrii și stadii, cereri pe stări, rate de acceptare, evoluția conexiunilor, comparații cu perioada anterioară. Datele noi (activitatea zilnică, jurnalul de evenimente fără conținut, lista de excludere a conturilor de test) stau în schema `private`, accesibilă doar funcției administratorului; activitatea se păstrează 13 luni. Interfața urmează în 9.1-B. Migrarea: `supabase/migrations/20261231000000_admin_dashboard.sql`; ghid și verificări: [docs/etapa-9-1-statistici.md](docs/etapa-9-1-statistici.md).
