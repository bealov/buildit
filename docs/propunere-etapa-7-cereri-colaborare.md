# Propunere · Etapa 7 — Cereri de colaborare și Match reciproc

Stare: **implementată** pe ramura PR #2 (15 decembrie 2026), cu deciziile D1–D6 aprobate. Ghidul
implementării: [etapa-7-cereri-colaborare.md](etapa-7-cereri-colaborare.md). Textul de mai jos este
propunerea inițială, păstrată pentru istoric. Pornește de la regulile din
[reguli-etapa-7-cereri-colaborare.md](reguli-etapa-7-cereri-colaborare.md) și de la cele 13 decizii
de produs deja stabilite. Doar deciziile din **secțiunea 9** au nevoie de acordul tău.

În afara etapei: mesagerie, notificări push, colaborări între două proiecte, conexiuni cu investitorii,
statisticile propriu-zise.

---

## 1. Pe scurt

- Două acțiuni noi, puse acolo unde utilizatorul ia deja decizia, fără butoane noi în meniu:
  - **„Invită în proiect”** pe profilul public al unei persoane (proprietarul unui proiect);
  - **„Vreau să mă alătur”** pe pagina unui proiect publicat al altcuiva.
- O singură pagină nouă, **Match → Cereri**, a treia filă lângă „Oameni” și „Proiecte”, cu trei
  secțiuni: **Primite**, **Trimise**, **Match-uri**. Cererile primite în așteptare apar ca un număr pe
  pictograma Match din meniul de jos (un contor în aplicație, nu o notificare push).
- Toate regulile sunt impuse în baza de date: stări, permisiuni, dubluri, 30 de zile după refuz,
  limite anti-spam și concurență. Interfața doar le explică.

## 2. Analiză critică și simplificări propuse

| Cerința | Problema | Propunerea |
|---|---|---|
| 7 · două cereri reciproce → Match automat | Cu două rânduri „în așteptare” pentru aceeași pereche, starea devine ambiguă. Două trimiteri simultane pot crea două cereri reciproce fără Match. | **O singură cerere activă per pereche (proiect, persoană), indiferent de sens.** Dacă există o cerere în sens opus, trimiterea ta devine acceptare: Match imediat, cu modul „reciproc”. Rezultatul cerut rămâne, cu mai puține stări și fără ferestre de concurență. |
| 9 · „aceeași solicitare” după refuz | Termenul este ambiguu. | Aceeași solicitare = **același expeditor, același proiect, același sens**. Dacă Maria refuză invitația la StudyMate, proprietarul nu o mai poate invita 30 de zile. Maria se poate răzgândi oricând și poate trimite ea „Vreau să mă alătur”. |
| 10 · retragerea nu este refuz | Expeditorul ar putea trimite, retrage și retrimite la nesfârșit. | Fără blocare după retragere, dar **limita zilnică de trimiteri numără orice trimitere**, inclusiv cele retrase. |
| 12 · Match fără acces la date private | Profilul are deja comutatoarele „Arată emailul / linkul după confirmare”, încă neaplicate. Fără niciun canal de contact (mesageria nu e în etapă), un Match nu poate fi folosit. | După Match, fiecare vede **doar contactul pe care celălalt l-a permis explicit** prin aceste comutatoare (implicit ascuns). Nimic automat. **Decizia D3.** |
| 13 · statistici | Dacă o conexiune încheiată se poate reface, apare riscul unei numărări duble. Și ștergerea unui proiect ar putea „șterge” Match-uri din istoric. | Un rând de Match **per pereche (proiect, persoană), pentru totdeauna**. Refacerea reactivează același rând. Ștergerea proiectului păstrează rândul, cu titlul salvat. Statistici = `count(*)`. |
| Expirarea cererilor | Expirarea automată cere un job programat sau logică în plus. | **Fără expirare în această etapă.** Expeditorul poate retrage oricând, iar limita de cereri active împiedică acumularea. |
| Etichete | Butonul „Vreau să mă alătur” seamănă cu bifa din profil „Vreau să mă alătur unui proiect”. | Le păstrez: pe proiect, butonul e clar în context. Explicația de sub buton face legătura cu bifa. |

## 3. Cine poate face ce

| Acțiune | Cine | Condiții verificate în baza de date |
|---|---|---|
| **Invită în proiect** | proprietarul proiectului (rol Creator) | proiect publicat, care caută Colegi sau Parteneri; persoana are rolul Creator, a bifat „Vreau să mă alătur unui proiect” și nu este proprietarul; nicio cerere activă și niciun Match activ pentru pereche; nu este în cele 30 de zile după un refuz al aceleiași invitații; în limitele anti-spam |
| **Vreau să mă alătur** | orice Creator cu „Vreau să mă alătur unui proiect” bifat, **fără să aibă proiect propriu** | aceleași condiții pentru proiect; expeditorul nu e proprietarul; aceleași reguli pentru dubluri, refuz și limite |
| **Acceptă / Refuză** | doar destinatarul | cererea este încă în așteptare |
| **Retrage** | doar expeditorul | cererea este încă în așteptare |
| **Încheie conexiunea** | oricare dintre cei doi participanți | Match-ul este activ (decizia D4) |

Investitorii (fără rol Creator) nu pot trimite și nu pot primi cereri: conexiunile cu investitorii
sunt în afara etapei. Mesajul personalizat este opțional, text simplu de maximum 500 de caractere,
vizibil doar celor doi participanți.

## 4. Stări și tranziții

**Cerere** (`collab_requests`):

```
                trimite
                   │
                   ▼
            ┌─ în așteptare ─┐
 destinatar │       │        │ expeditor
   acceptă  │       │ refuză │ retrage
            ▼       ▼        ▼
       acceptată  refuzată  retrasă

 (sistem) în așteptare → închisă    proiectul a fost retras, nu mai caută oameni,
                                    sau persoana nu mai vrea să se alăture
 (sistem) în așteptare → acceptată  cerere în sens opus → Match „reciproc”
```

- Stările finale nu se mai schimbă. O nouă cerere creează un rând nou, cu istoricul păstrat.
- `refuzată` blochează **aceeași cerere** (expeditor, proiect, sens) 30 de zile de la refuz.
  `retrasă` și `închisă` nu blochează nimic.

**Match** (`collab_matches`): `activ` → `încheiat`. Este reactivat de un nou acord (cerere acceptată
sau reciprocă), păstrând același rând. Modul de realizare se reține (`acceptare` / `reciproc`) doar
informativ; ambele se numără la fel.

## 5. Situațiile cerute

| Situația | Comportament propus |
|---|---|
| **Proiectul este retras din publicare** | Cererile în așteptare pentru proiect se **închid automat**, cu mesajul „Proiectul nu mai este disponibil”, fără blocarea de 30 de zile. Nu se pot trimite cereri noi. Match-urile existente rămân (acordul a avut loc), afișate cu „Proiect retras din publicare”. Persoana nu mai vede conținutul proiectului, doar titlul și data Match-ului. La republicare, cererile închise nu revin; se pot trimite altele. |
| **Proprietarul nu mai caută colaboratori** (debifează Colegi și Parteneri) | Ca mai sus: cererile în așteptare se închid, cele noi sunt refuzate, Match-urile rămân. Butonul „Găsește colaboratori” dispare deja (etapa 6). |
| **Persoana nu mai vrea să se alăture** (debifează în profil) | Cererile în așteptare în care este persoana „de alăturat” (primite și trimise) se închid automat. Înainte de salvare apare avertizarea: „Ai N cereri în așteptare. Vor fi închise.” Match-urile rămân. Nu mai poate fi invitată. |
| **Trimiteri simultane de pe două dispozitive** | Aceeași persoană, același sens: a doua trimitere întoarce cererea existentă, fără eroare și fără dublură. Sensuri opuse, în același timp: baza de date serializează perechea (blocare pe proiect și persoană), deci a doua trimitere vede cererea opusă și creează **un singur** Match. Un index unic rămâne plasă de siguranță. |
| **Retragere și acceptare simultane** | Fiecare tranziție blochează rândul și verifică „încă în așteptare”. Prima câștigă. Cealaltă primește PT409 („Cererea nu mai este în așteptare”), iar ecranul se reîncarcă cu starea reală. Dacă a câștigat acceptarea, expeditorul vede Match-ul și îl poate încheia (D4). |
| **Încheierea unei conexiuni** | Oricare participant: „Încheie conexiunea”, cu confirmare, fără notificare. Contactul permis nu mai e afișat. Match-ul rămâne numărat în statistici. |
| **Spam și cereri abuzive** | Limite în baza de date: maximum **20 de trimiteri pe 24 de ore** per utilizator (retragerile se numără) și maximum **30 de cereri trimise în așteptare** în același timp. Mesaj de maximum 500 de caractere. 30 de zile după refuz. Doar către persoane care au ales „Vreau să mă alătur” și doar pentru proiecte publicate care caută oameni. Fără cereri către sine sau pentru propriul proiect. **Decizia D5.** |
| **Confidențialitate** | Cererile și mesajele sunt vizibile doar expeditorului și destinatarului. Match-urile sunt vizibile doar celor doi. Nicio scriere directă în tabele: doar prin funcții care verifică utilizatorul. Un Match nu deschide datele private ale proiectului (finanțe, linkuri spre plan) și nici datele private ale profilului. Contactul se arată doar prin acordul explicit (D3). |

## 6. Interfață (telefon și laptop)

**Meniul principal rămâne neschimbat.** Match primește a treia filă:

```
 MATCH · ÎNTRE CREATORI
 [ Oameni ] [ Proiecte ] [ Cereri • 2 ]

 [ Primite (2) ] [ Trimise ] [ Match-uri ]

 ┌────────────────────────────────────────┐
 │ (DN) Denisa Nou                        │
 │ Vrea să se alăture proiectului         │
 │ «StudyMate» · acum 2 ore               │
 │ „Am lucrat la o aplicație similară…”   │
 │ [ Acceptă ]  [ Refuză ]  Vezi profilul │
 └────────────────────────────────────────┘
```

- **Primite:** cererile în așteptare, cu „Acceptă”, „Refuză” (confirmare care menționează cele 30 de
  zile pentru expeditor), „Vezi profilul” și „Vezi proiectul”. Sub listă, ultimele răspunsuri date.
- **Trimise:** în așteptare (cu „Retrage”) și istoricul recent: „Refuzată · poți trimite din nou după
  14 ianuarie”, „Închisă · proiectul nu mai este disponibil”, „Retrasă”.
- **Match-uri:** persoana, proiectul, data, contactul permis de celălalt (sau „Contactul nu este
  partajat”), „Încheie conexiunea”.
- Pe telefon: carduri una sub alta, cu butoane pe toată lățimea. Pe laptop: două coloane, ca în
  „Descoperă oameni”.
- Contorul „• 2” apare pe pictograma Match și pe fila „Cereri”. Este calculat la încărcare și la
  „Actualizează lista”. Fără push.

**Butoanele contextuale** (doar în modul Creator):

| Unde | Starea perechii | Ce apare |
|---|---|---|
| Profilul public al unei persoane | ai cel puțin un proiect eligibil | „Invită în proiect” → fereastră cu proiectul (preselectat dacă vii din „Găsește colaboratori” cu un proiect ales), mesaj opțional, „Trimite invitația” |
|  | invitație trimisă | „Invitație trimisă · Retrage” |
|  | persoana ți-a cerut să se alăture | „Vrea să se alăture «X»: Acceptă / Refuză” |
|  | Match | „Match realizat” + link spre Match-uri |
|  | în cele 30 de zile după refuz | „Poți invita din nou după DATA” (fără buton) |
| Pagina unui proiect publicat al altcuiva | ai „Vreau să mă alătur” bifat | „Vreau să mă alătur” → fereastră cu mesaj opțional |
|  | nu ai bifat | explicație + „Completează profilul” |
|  | ai fost invitat | „Te-a invitat: Acceptă / Refuză” |
|  | celelalte stări | ca mai sus |
| Pagina proiectului propriu | — | „2 cereri în așteptare · 1 Match” → Match → Cereri, filtrat pe proiect |

Fără butoane pentru acțiuni care nu funcționează: dacă o acțiune nu este permisă, apare explicația,
nu un buton dezactivat fără motiv.

## 7. Date și acces (o migrare nouă, după acord)

- **`collab_requests`:** `id`, `project_id` (șters odată cu proiectul), `kind`
  (`invitatie`/`solicitare`), `sender_id`, `recipient_id`, `member_id` (persoana care s-ar alătura),
  `message` (≤ 500), `status`, `close_reason`, `created_at`, `responded_at`.
  - Index unic parțial: o singură cerere `in_asteptare` per (`project_id`, `member_id`).
- **`collab_matches`:** `id`, `project_id` (devine null dacă proiectul este șters), `project_title`
  (salvat la Match), `owner_id`, `member_id`, `via` (`acceptare`/`reciproc`), `created_at`,
  `ended_at`, `ended_by`, `request_id`.
  - Unic pe (`project_id`, `member_id`). Statistici viitoare: `select count(*) from collab_matches`.
- **Acces:**
  - RLS activ, citire doar pentru participanți;
  - **fără granturi de scriere directă** pentru utilizatori; toate scrierile prin funcții:
    `send_collab_request`, `respond_collab_request`, `withdraw_collab_request`, `end_collab_match`,
    plus funcții de citire pentru liste, contor și starea perechii;
  - funcțiile care schimbă stări rulează în schema `private`, cu `search_path` gol, și verifică
    `auth.uid()` la fiecare pas. Excepție față de etapele anterioare (funcții cu drepturile
    utilizatorului): aici trebuie actualizat atomic rândul celuilalt participant, fără să i se dea
    acces general de scriere.
- **Concurență:** blocare tranzacțională per pereche (`pg_advisory_xact_lock`), `select … for update`
  și condiția „încă în așteptare” pentru fiecare tranziție.
- **Coduri de eroare:**
  - PT404: proiect sau persoană indisponibilă;
  - PT409: starea s-a schimbat între timp;
  - PT423: în cele 30 de zile după refuz, cu data;
  - PT429: limită anti-spam.
- **Triggere** (în `private`): la retragerea proiectului sau la debifarea Colegi/Parteneri și la
  debifarea „Vreau să mă alătur”, închid cererile în așteptare. Nu ating Match-urile.
- **Contact după Match (D3):** o funcție întoarce emailul sau linkul celuilalt participant doar dacă
  Match-ul este activ **și** celălalt a activat comutatorul respectiv.
- Nicio modificare la proiectele, profilurile sau datele existente. Nu se rescriu migrările aplicate.

## 8. Teste planificate

- **Local, Postgres (`npm run test:db`):**
  - fiecare tranziție permisă și fiecare tranziție interzisă (inclusiv din stări finale);
  - permisiuni pentru vizitator, a treia persoană, Investitor (C), proprietar față de propriul
    proiect, invitarea propriei persoane, persoană fără „Vreau să mă alătur”, ciornă, proiect doar
    cu investiție;
  - dubluri (aceeași trimitere de două ori), reciprocitate (un singur Match), 30 de zile (simulate
    prin mutarea datei refuzului în test), limitele de 24 de ore și de cereri active;
  - închiderile automate la retragere, la oprirea căutării și la debifarea „Vreau să mă alătur”;
  - confidențialitatea: a treia persoană nu vede cereri, mesaje sau Match-uri; un Match nu deschide
    `project_private`; contactul apare doar cu acord;
  - statisticile: o conexiune reactivată se numără o singură dată.
- **Concurență, local:** un script nou pornește două sesiuni Postgres în paralel pentru trimiteri
  reciproce simultane (exact un Match) și pentru acceptare față de retragere (exact un rezultat).
- **Unitare, de randare și în browser simulat** (360, 390, 1366 px): butoanele contextuale în toate
  stările, cele trei secțiuni, contorul, confirmările, mesajele de eroare, fără butoane nefuncționale.
- **buildit-dev:** vezi decizia D6.

## 9. Decizii care necesită acordul tău

| # | Decizie | Recomandare |
|---|---|---|
| **D1** | O singură cerere activă per (proiect, persoană), indiferent de sens. O trimitere în sens opus devine acceptare și creează imediat un Match. | Da. Îndeplinește regula 7 și elimină cazurile de concurență. |
| **D2** | „Vreau să mă alătur” și invitațiile doar pentru Creatori cu „Vreau să mă alătur unui proiect” bifat. Investitorii sunt excluși în această etapă. | Da: aceeași regulă ca în „Descoperă oameni”. |
| **D3** | După Match, contactul celuilalt (email sau link) se afișează doar dacă acesta l-a permis prin comutatoarele existente din profil (implicit ascuns). | Da. Fără un canal de contact, Match-ul nu poate fi folosit, iar acordul rămâne explicit. |
| **D4** | Oricare participant poate încheia conexiunea, fără notificare. Cel care a încheiat poate trimite o cerere nouă oricând; celălalt abia după 30 de zile, ca după un refuz. Conexiunea rămâne numărată o singură dată. | Da |
| **D5** | Limite anti-spam: 20 de trimiteri pe 24 de ore (retragerile se numără), 30 de cereri trimise în așteptare, mesaj de maximum 500 de caractere. | Da. Valorile se pot ajusta. |
| **D6** | Testul automat pe buildit-dev scrie date temporare. A publică pentru scurt timp un proiect de test, A și B schimbă cereri, se creează un Match, apoi este încheiat; proiectul este retras și șters. Rămâne un rând de Match încheiat, marcat „Test automat”. Proiectul poate fi văzut câteva secunde de ceilalți utilizatori de pe buildit-dev. Statisticile viitoare vor exclude conturile de test. Alternativa: doar verificări de citire și refuzuri, fără tranziții pe buildit-dev. | Da, prima variantă: altfel tranzițiile și concurența ar fi verificate doar local. |

Restul (aspectul ecranelor, textele, codurile de eroare, structura tabelelor) urmează propunerea de mai
sus. Pot ajusta detalii mici în timpul implementării, cu explicație.

## 10. Estimare

O migrare nouă, cu 2 tabele, 4 funcții de scriere, 3 de citire și 2 triggere. O filă nouă în Match și
butoane contextuale pe două pagini existente. Testele de bază de date cresc cu aproximativ 80–100 de
verificări, plus un script de concurență și 6–8 pași în browser. Nu atinge Production și nici
migrările aplicate.
