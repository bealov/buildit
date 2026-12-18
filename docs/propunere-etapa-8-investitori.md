# Propunere · Etapa 8 · Conexiuni între Creatori și Investitori

**Stare:** aprobată și **implementată** (18 decembrie 2026). Implementarea, deciziile luate independent și
pașii de verificare se află în [etapa-8-investitori.md](etapa-8-investitori.md). Textul de mai jos este
propunerea inițială (15 decembrie 2026), păstrată pentru context. Unde diferă, are prioritate ghidul de
implementare. De exemplu, Descoperă nu mai are filtre de investiție pentru Investitor; acestea sunt în
Match → Oportunități. **E6 a fost modificată** (18 decembrie 2026): statisticile sunt doar pentru
administrator (etapa 9), nu pe Acasă.

## 1. Scop și limite

Etapa 8 aduce Investitorii în același flux ca etapa 7:
1. **descoperire**;
2. **interes sau invitație**;
3. **conexiune** (Match), prin acceptare sau prin interes reciproc;
4. **contact**, numai cu acordul fiecăruia.

Creatorul descrie pe scurt ce oferă în schimbul finanțării. Investitorul vede oferta înainte să-și
arate interesul.

Ce **nu** face platforma (menționat explicit în interfață, scurt):
- nu procesează plăți și nu păstrează bani;
- nu verifică investitorii sau proiectele;
- nu oferă consultanță juridică sau financiară;
- o conexiune **nu creează obligații contractuale**: oferta este un punct de plecare pentru discuție,
  iar negocierea și eventualul contract se fac în afara aplicației.

Text propus, sub oferta afișată:
> Oferta este orientativă și nu reprezintă o obligație contractuală. Platforma facilitează doar
> întâlnirea; nu procesează investiții, nu verifică părțile și nu oferă consultanță juridică sau
> financiară.

## 2. Fluxurile propuse

### 2.1 Investitorul descoperă oportunități

- Se folosește **Descoperă proiecte** existent, în modul Investitor. Se adaugă filtrul **„Caută
  investiție”**, bifat implicit în acest mod, și un rezumat al ofertei pe card, de exemplu
  „Participație 10% · Negociabil”.
- Pe pagina proiectului, Investitorul are butonul **„Sunt interesat”**, cu un mesaj opțional de cel
  mult 500 de caractere, ca în etapa 7. Butonul apare doar dacă proiectul caută Investiție și
  utilizatorul are rolul Investitor.
- Fără scor de potrivire și fără clasament inventat. Ordinea rămâne cea organică, iar sponsorizarea
  rămâne separată.

### 2.2 Creatorul găsește investitori

- Fila nouă **Match → Investitori**, vizibilă doar Creatorilor care au cel puțin un proiect publicat
  care caută Investiție. Lista folosește datele **publice** ale investitorilor: nume, fotografie,
  domenii, oraș, companie, descriere, obiective.
- Filtrele sunt aceleași ca la Descoperă oameni (domeniu, oraș, text), plus selectorul **„Investitori
  pentru”** (un proiect eligibil). Acesta arată întâi investitorii care au domeniul proiectului printre
  domeniile lor, ca potrivire exactă de text, nu prin interpretare.
- Pe profilul investitorului, butonul **„Propune proiectul”** trimite o invitație pentru un proiect
  propriu care caută Investiție.
- **Bugetul și stadiul preferat al investitorului rămân private** (azi stau în `profiles_private`).
  Nu se folosesc nici pentru filtrare, pentru că filtrarea după un câmp privat l-ar deduce indirect.
  Vezi decizia E2.

### 2.3 Conexiunea

Se aplică aceleași reguli ca în etapa 7, deja testate manual de tine:

| Regula | Etapa 7 (colaborare) | Etapa 8 (investiție), propus |
|---|---|---|
| Cereri active | una pentru o pereche proiect–persoană | una pentru o pereche proiect–investitor |
| Interes reciproc | Match automat | Match automat (Investitorul e interesat + Creatorul l-a invitat) |
| Retragere | vizibilă doar expeditorului, fără blocare | la fel |
| Refuz sau încheiere | 30 de zile până la o cerere nouă | la fel |
| Limite | 20 pe zi, 30 în așteptare, mesaj ≤ 500 | la fel, numărate separat (E1) |
| Contact | doar în Match activ, cu acordul fiecăruia | la fel (aceleași setări de email și link) |
| Închidere automată | proiectul nu mai e publicat sau nu mai caută Colegi/Parteneri | proiectul nu mai e publicat sau nu mai caută Investiție; persoana nu mai are rolul Investitor |

În interfață, conexiunile apar în **Match → Cereri**, în aceleași file (Primite, Trimise,
Match-uri), cu eticheta **„Investiție”** sau **„Colaborare”** pe fiecare card. Nu se adaugă o
secțiune nouă de navigare: același loc pentru toate cererile, cu un singur indicator numeric.

### 2.4 Mai mulți investitori pentru un proiect

- Un proiect poate avea **mai multe conexiuni de investiție active în paralel**, câte una pentru
  fiecare investitor. Nimic nu se închide automat când apare prima.
- Creatorul alege la ofertă dacă **acceptă mai mulți investitori**. Dacă da, poate preciza o
  **contribuție minimă** (opțional).
- Afișarea rămâne simplă și **nu se calculează nimic în locul Creatorului**. Exemplu:
  > Caută **50.000 €** · Participație **10%** pentru suma totală · Acceptă mai mulți investitori
  > (minimum 5.000 €)

  Aplicația **nu** afișează împărțiri proporționale, evaluări implicite ale companiei sau
  randamente. Ar fi calcule pe care Creatorul nu le-a făcut și care pot induce în eroare (regula
  „Smart Analysis nu inventează nimic”).
- Când finanțarea e completă, Creatorul debifează „Investiție” la proiect (opțiune existentă).
  Cererile de investiție în așteptare se închid automat, iar Match-urile active rămân, ca în
  etapa 7.

## 3. Oferta Creatorului

Secțiune nouă, opțională, în editorul proiectului, vizibilă doar când proiectul caută Investiție:
**„Ce oferi investitorilor”**. Creatorul poate bifa una sau mai multe variante:

| Variantă | Câmpuri | Validare (în baza de date) |
|---|---|---|
| Participație | procent din companie | 0 < x ≤ 100, maximum 2 zecimale |
| Procent din profit | procent; durată opțională (luni) | 0 < x ≤ 100; durata 1–240 |
| Rambursare cu dobândă | dobândă anuală (%); termen (luni) | 0 ≤ x ≤ 100; termen 1–240 |
| Negociabil | – | – |
| Altă formă de colaborare | text scurt | ≤ 300 de caractere |

Comun tuturor:
- „Accept mai mulți investitori” (da/nu) și „Contribuție minimă” (opțional, ≤ suma căutată);
- o notă opțională de ≤ 300 de caractere.

Dacă nu se bifează nimic, pe proiect apare „Oferta nu este precizată”. Nu se completează nimic
implicit.

Oferta se salvează și se publică odată cu proiectul. O editează doar proprietarul proiectului (RLS,
ca la `project_private`). Oferta apare la proiect, nu se copiază în cereri. Cererea arată însă
oferta **așa cum era la trimitere**, pentru ca ambele părți să discute despre aceeași variantă
(rezumat salvat în cerere, doar pentru citire).

## 4. Pregătire pentru statisticile cerute de profesor

Statisticile se obțin din date care există deja sau care se adaugă acum. Nu se construiește încă o
pagină publică (E6):
- **utilizatori**: număr de profiluri; câți au rolul Creator și câți rolul Investitor (un cont
  poate avea ambele);
- **proiecte**: publicate și ciorne; câte caută Colegi, Parteneri sau Investiție;
- **Match-uri**:
  - **conexiuni distincte** = un rând pentru fiecare pereche proiect–persoană, cu data primei
    potriviri (`first_matched_at`). O reactivare nu se numără din nou, ca în etapa 7;
  - **active acum**: rândurile cu status activ;
  - defalcare **Colaborare / Investiție**.
- **cereri**: trimise, acceptate, refuzate, retrase, eventual pe lună.

Propun o funcție SQL de **numai citire**, care întoarce **doar totaluri**: fără nume, emailuri sau
identificatori. O rulezi din SQL Editor pentru raport. Pentru a nu permite deducerea datelor unei
singure persoane, funcția nu se expune utilizatorilor autentificați până la o decizie separată.

## 5. Model de date propus (rezumat tehnic)

- `project_offers`: un rând pentru fiecare proiect; legat 1–1 de proiect; RLS: citire pentru
  autentificați doar dacă proiectul e publicat, scriere doar de proprietar.
- `invest_requests` și `invest_matches`: aceeași structură și aceleași funcții SECURITY DEFINER ca
  `collab_requests` și `collab_matches` (blocare pe pereche, index unic parțial, coduri PT409, PT423,
  PT429), cu tipurile `interes` (Investitor → proiect) și `invitatie` (Creator → Investitor).
- Opțiunea de profil **„Accept propuneri de la Creatori”** (E3), analogă cu „Vreau să mă alătur”.
- Reutilizare în cod: componentele etapei 7 (RequestCard, MatchCard, contactul, fotografiile,
  revenirea la Cereri) primesc tipul conexiunii ca parametru. Nu se duplică interfața.
- Teste:
  - SQL local, inclusiv concurență;
  - teste unitare și de randare;
  - e2e la 360, 390 și 1366;
  - secțiune nouă în „Permisiuni buildit-dev”, cu contul C (Investitor) pe un proiect temporar
    al lui A, șters la final, fără Match-uri reziduale.

## 6. Analiză critică și recomandări

1. **Fără mesagerie în aplicație.** Contactul după Match (email sau link, cu acord) este suficient
   pentru un prototip. Un chat ar aduce moderare, notificări și stocare de conversații private.
2. **Fără scor sau „potrivire %” între investitor și proiect.** Nu avem date suficiente și ar
   contrazice regula de a nu inventa nimic. Se folosesc doar potriviri exacte (domeniu, rol).
3. **Același loc pentru toate cererile** (Match → Cereri), cu etichetă de tip. Două căsuțe separate
   ar dubla navigarea, mai ales pe telefon.
4. **Oferta structurată, dar scurtă.** Câmpuri numerice simple și o singură notă text. Fără
   documente atașate, termeni contractuali sau simulări.
5. **Bugetul investitorului rămâne privat.** Este cea mai sensibilă informație din profil, iar
   căutarea după domeniu e suficientă pentru început.
6. **Statistici doar ca totaluri** și numai pentru raport (SQL Editor), până decidem cine le vede.

## 7. Decizii care cer acordul tău

| # | Decizie | Recomandarea mea | Alternativă |
|---|---|---|---|
| E1 | Cereri de investiție în tabele separate, cu limite proprii | **Da**: regulile de eligibilitate diferă (rol Investitor, proiect care caută Investiție), iar statisticile rămân clare | Același tabel ca etapa 7, cu un tip în plus (o singură limită de 20 pe zi pentru ambele) |
| E2 | Ce date ale investitorului sunt publice | **Doar cele publice existente** (domenii, oraș, companie, descriere, obiective); bugetul și stadiul rămân private | Investitorul alege să afișeze un interval orientativ de buget |
| E3 | Cine apare în Match → Investitori | **Doar investitorii care bifează „Accept propuneri de la Creatori”**, activată prin confirmare explicită, ca D2 | Toți utilizatorii cu rolul Investitor |
| E4 | Vizibilitatea ofertei | **Publică pentru utilizatorii autentificați**, pe proiect și pe card | Vizibilă doar după ce Investitorul își arată interesul |
| E5 | Variantele de ofertă | **Cele 5 din secțiunea 3, cu mai multe bifate simultan** | Una singură pe proiect |
| E6 | Statistici | **Funcție SQL cu totaluri, rulată din SQL Editor**; o pagină de statistici într-o etapă ulterioară | Pagină în aplicație, vizibilă tuturor sau doar unui cont de administrator |
| E7 | Ce vede Creatorul la investitorii interesați de proiectul lui | **Doar cereri individuale**, fără un contor public de tipul „3 investitori interesați” | Contor vizibil pe proiect (poate crea presiune sau impresii false) |

După aprobare: o singură migrare nouă (cele aplicate nu se modifică), apoi ghidul etapei 8, cu
interogarea de verificare și pașii de testare manuală, ca la etapa 7.
