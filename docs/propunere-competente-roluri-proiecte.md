# Propunere · Competențe și roluri căutate de proiecte

Stare: **aprobată și implementată pe ramura PR #2** (10 decembrie 2026), inclusiv filtrele restrânse pe
telefon și corecția evidențierii meniului (secțiunea 8). Detaliile implementării, ajustările față de
propunere și pașii din browser: [etapa-5-competente-roluri.md](etapa-5-competente-roluri.md).
Singura schimbare de formulare: insigna este „Comun cu profilul tău: …” (nu „Se potrivește cu tine: …”).

Scop: un Creator — inclusiv unul fără proiect propriu — găsește proiectele la care poate contribui,
pe baza a ceea ce știe și a rolului pe care îl vrea. Proprietarul spune clar de cine are nevoie.

## 1. Ce există deja și se refolosește

- **Profil Creator** („Cum vrei să participi?”): competențe (6 sugestii — Marketing, Vânzări, Design,
  Programare, Finanțe, Coordonare de echipă — plus competențe proprii, maximum 15), **rol dorit**
  (Cofondator, Membru al echipei, Manager de proiect, Team leader) și ore pe săptămână.
- **Proiect** (pasul 6): „Ce caută proiectul” — Colegi / Parteneri / Investiție.
- **Descoperă proiecte** (Match → Proiecte): filtre, carduri, „Vezi proiectul”.

Propunerea folosește **exact aceleași liste** ca profilul: aceleași sugestii de competențe și aceleași
patru roluri. Așa potrivirea dintre om și proiect este directă, fără traduceri între vocabulare.

## 2. Unde se completează

În formularul proiectului, **pasul 6**, sub „Ce caută proiectul”, apare secțiunea **„De cine are
nevoie proiectul?”** doar când este bifat **Colegi** sau **Parteneri**:

- **Competențe căutate** — aceleași bule ca în profil (sugestii + „Altă competență”), maximum 10;
- **Roluri căutate** — aceleași patru roluri, selecție multiplă.

Reguli:
- **Opționale**: nu blochează publicarea. Dacă proiectul caută colegi sau parteneri și nu are nicio
  competență sau rol, formularul afișează doar o recomandare („Adaugă cel puțin o competență sau un
  rol, ca proiectul să apară în «Potrivite cu profilul meu»”).
- Debifarea Colegi și Parteneri **nu șterge** competențele și rolurile salvate; doar le ascunde și le
  scoate din potrivire (aceeași regulă ca la suma investiției).
- Se salvează în aceeași tranzacție ca restul proiectului (`save_project`), cu protecția la editare
  simultană existentă.

## 3. Cum apar în proiect

- **Pagina proiectului** (publică pentru autentificați, ca restul proiectului publicat): secțiune
  „Echipa caută” — competențele ca etichete și rolurile („Cofondator · Membru al echipei”).
- **Cardul din Descoperă proiecte**: primele 3 competențe ca etichete (+N) și rolurile pe un rând.
- Dacă proiectul nu caută colegi sau parteneri, nimic din acestea nu apare.

## 4. Cum ajută Creatorii să găsească proiecte potrivite

În Match → Proiecte (doar pentru Creator):

1. **„Potrivite cu profilul meu”** — un comutator deasupra filtrelor. Arată proiectele care caută
   colegi sau parteneri și au **cel puțin o competență** comună cu profilul tău **sau** un **rol** pe
   care îl vrei. Comparația ignoră majusculele și diacriticele („marketing” = „Marketing”).
   - Calculul se face în baza de date, pe baza profilului tău (fără să trimită lista din browser).
   - Dacă profilul tău nu are competențe sau rol dorit, comutatorul este dezactivat, cu explicația
     „Completează competențele sau rolul dorit în Setări → Cum vrei să participi?” și un buton spre Setări.
2. **Pe card, „Se potrivește cu tine: Marketing · Cofondator”** — doar elementele comune, ca să fie
   clar de ce apare proiectul.
3. **Două filtre noi**, separate de potrivire: „Competență căutată” (text) și „Rol căutat” (listă).
   Investitorul nu le vede (nu sunt relevante pentru investiție).

Ordinea rămâne „cele mai recent publicate întâi”. Fără scor de potrivire: e mai ușor de înțeles și de
întreținut; un scor poate veni mai târziu, dacă listele cresc.

## 5. Date și reguli (pentru implementare, după acord)

- **Migrare nouă** (nu rescrie migrările aplicate):
  - coloane noi în `projects`: `sought_skills text[]` (maximum 10, fiecare 1–40 caractere, fără
    dubluri indiferent de majuscule) și `sought_roles text[]` (doar cele patru roluri), cu valori
    implicite goale; validare ca la profil (valorile nepermise sunt respinse, nu eliminate în tăcere);
  - permisiuni de scriere doar pe coloanele noi, pentru proprietar (RLS existent neschimbat);
  - `save_project` recreată cu cele două câmpuri (aceeași semnătură publică + câmpuri în `p_public`);
  - `discover_projects` recreată cu `p_skill`, `p_role` și `p_match_me`; potrivirea citește profilul
    utilizatorului curent; întoarce în plus `sought_skills`, `sought_roles` și elementele potrivite.
- Datele sunt **publice** odată cu proiectul publicat (descriu proiectul, nu persoana) și private
  cât timp proiectul e ciornă — exact regulile actuale.
- Proiectele existente primesc liste goale; nimic nu se completează automat.

## 6. Sugestii proprii pentru simplificare

1. **Un singur vocabular**: aceleași competențe și roluri în profil și în proiect (inclus mai sus).
   Evită situația în care un proiect caută „Developer” și un om știe „Programare”.
2. **Fără ore minime în proiect, deocamdată.** Profilul are ore pe săptămână, dar un al treilea
   criteriu de potrivire complică interfața fără valoare clară la puțini utilizatori. Se poate adăuga
   ulterior („Disponibilitate minimă dorită”).
3. **Filtrele pe telefon, restrânse implicit**: panoul de filtre din „Descoperă oameni” și „Descoperă
   proiecte” ocupă un ecran întreg pe telefon. Propun un buton „Filtre (2 active)” care deschide
   panoul; pe laptop rămâne deschis. Schimbare doar de interfață.
4. **„Colegi” vs „Parteneri”**: cu rolurile căutate, distincția devine redundantă (un „Cofondator”
   este partener, un „Membru al echipei” este coleg). Nu propun schimbarea acum — sunt date publicate
   care o folosesc —, dar după această etapă merită să vedem dacă utilizatorii le confundă.
5. **Simetria, pasul următor firesc**: proprietarul unui proiect ar putea vedea în „Descoperă oameni”
   persoanele care se potrivesc cu competențele căutate de proiectul lui. Aceleași date, aceeași
   regulă de potrivire — o etapă separată, după aceasta.

## 7. Decizii care necesită acordul tău

| # | Decizie | Recomandare |
|---|---|---|
| 1 | Câmpuri: competențe căutate + roluri căutate | Da; fără ore minime deocamdată |
| 2 | Locul: pasul 6, doar când este bifat Colegi sau Parteneri | Da |
| 3 | Obligatorii la publicare? | Nu; recomandare vizibilă dacă lipsesc |
| 4 | Liste comune cu profilul (sugestii + roluri), maximum 10 competențe pe proiect | Da |
| 5 | Vizibilitate: publice odată cu proiectul publicat; ascunse cât timp e ciornă | Da (regulile actuale) |
| 6 | „Potrivite cu profilul meu”: o competență comună **sau** un rol comun, calculat în baza de date | Da |
| 7 | „Se potrivește cu tine: …” pe card | Da |
| 8 | Filtre „Competență căutată” și „Rol căutat”, doar pentru Creator | Da |
| 9 | Ordinea rămâne „cele mai recent publicate” (fără scor) | Da |
| 10 | Filtre restrânse pe telefon („Filtre (n active)”) în aceeași etapă | Da, doar interfață |

## 8. Corecție rămasă, separată: evidențierea meniului

Când un Creator deschide din Match un proiect al altcuiva, meniul de jos evidențiază „Proiecte”
(regula actuală: orice pagină de proiect ține de „Proiecte”). Propun regula după proprietar, fără stare
suplimentară:
- proiect propriu → „Proiecte”;
- proiectul altcuiva → „Match” pentru Creator, „Descoperă” pentru Investitor.

Este o corecție mică de interfață; o pot face împreună cu etapa de mai sus sau separat, înainte.
