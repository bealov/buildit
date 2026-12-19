# Propunere · Etapa 6 — Găsește colaboratori pentru proiectul tău

Stare: **aprobată și implementată** pe ramura PR #2 (15 decembrie 2026): toate cele 10 decizii din
secțiunea 8 și cele patru corecții din secțiunea 9. Ce s-a implementat efectiv, inclusiv ajustările
mici, este în [etapa-6-colaboratori.md](etapa-6-colaboratori.md). Regulile pentru etapa 7 sunt în
[reguli-etapa-7-cereri-colaborare.md](reguli-etapa-7-cereri-colaborare.md). Migrarea nu este aplicată pe
buildit-dev.

Scop: un Creator care are un proiect publicat găsește persoanele ale căror competențe sau roluri dorite
corespund cu ce caută proiectul. Este oglinda etapei 5: acolo profilul caută proiecte, aici proiectul
caută oameni.

În afara etapei: cereri de colaborare, mesaje, notificări, acceptări reciproce și statistici.

## 1. Ce există deja și se refolosește

| Element existent | Folosit în etapa 6 |
|---|---|
| `discover_people` (SECURITY INVOKER; doar Creatori cu „Vreau să mă alătur”; fără propriul profil; filtre după competență, rol, ore; maximum 50 pe pagină) | Se extinde cu un parametru opțional pentru proiect. Regulile 6 și 7 din propunerea ta sunt deja impuse aici. |
| `projects.sought_skills_public` / `sought_roles_public` (goale dacă proiectul nu caută colegi sau parteneri) | Sursa nevoilor proiectului. Respectă automat regulile 2 și 3. |
| Normalizarea din etapa 5 (majuscule, diacritice, spații la capete; competență întreagă; fără sinonime) | Aceeași funcție de comparare, în baza de date și în aplicație (`foldSkill`). |
| Panoul de filtre restrâns pe telefon, sugestiile de competență, cardul persoanei | Neschimbate; se adaugă doar selectorul de proiect și motivul potrivirii. |

## 2. Analiza propunerii, punct cu punct

| # | Propunerea ta | Evaluare |
|---|---|---|
| 1 | Selector „Găsește oameni pentru proiectul meu” în Match → Oameni | **Da**, deasupra panoului de filtre, nu în interiorul lui. Este „modul” listei, nu un filtru oarecare, și trebuie să rămână vizibil când panoul e restrâns pe telefon. Prima opțiune: „Toți creatorii” (comportamentul de azi). |
| 2 | Doar proiecte proprii publicate, care caută Colegi sau Parteneri | **Da, recomand să rămână așa.** Ciornele sunt private. Iar în etapa următoare, cererea de colaborare va trimite persoana la proiect, care trebuie să fie vizibil. Căutarea pentru o ciornă ar duce la un drum fără ieșire. |
| 3 | Excluse proiectele doar cu investiție | **Da.** Rezultă automat: copiile publice sunt goale pentru ele. |
| 4 | O competență comună SAU un rol comun, normalizare ca în etapa 5 | **Da**, calculat în baza de date. Competența trebuie să fie identică după normalizare, nu doar o parte din cuvânt. Exemplu: proiectul caută „Marketing”, persoana are „Marketing digital” → **nu** se potrivesc. Este aceeași regulă ca în etapa 5, deliberat strictă și previzibilă. |
| 5 | Motivul potrivirii pe card | **Da**: „Comun cu proiectul «Titlu»: Marketing · Cofondator”. Aceeași formulare neutră ca în etapa 5, fără „compatibil” sau scor. |
| 6 | Proprietarul exclus | Deja impus de `discover_people` (propriul profil nu apare). |
| 7 | Doar persoane care vor să se alăture | Deja impus. |
| 8 | Combinare cu filtrele existente | **Da**, toate filtrele se aplică împreună (ȘI). Explicat sub selector, ca în etapa 5. |
| 9 | Buton „Găsește colaboratori” pe pagina proiectului propriu | **Da**, cu o nuanță: butonul apare doar când căutarea poate da rezultate (publicat + Colegi/Parteneri + cel puțin o competență sau un rol). În celelalte cazuri, în locul butonului apare explicația și acțiunea care rezolvă situația (vezi secțiunea 4). Altfel butonul ar duce la un mesaj de eroare. |
| 10 | Descoperirea obișnuită rămâne pentru Creatorii fără proiecte | **Da.** Selectorul nu apare deloc dacă nu ai niciun proiect propriu; Match → Oameni arată exact ca azi. |
| 11 | Mesaje clare: proiect fără competențe/roluri, fără rezultate | **Da**; textele sunt propuse în secțiunea 4. |
| 12 | Telefon și laptop | **Da**: selector nativ (listă de sistem pe telefon), rezumatul nevoilor proiectului sub selector, motivul pe card pe un singur rând care se poate împărți. |

### Probleme de logică și de experiență semnalate

1. **„Match” poate induce în eroare.** În Match → Oameni nu se creează niciun „match”: vezi doar persoane potrivite. Profesorul cere statistici cu „match-uri realizate”. Un match trebuie definit ca acord reciproc (cerere acceptată), deci în etapa cererilor. Propun ca nimic din etapa 6 să nu fie numit „match realizat” și să nu se înregistreze căutările.
2. **Proiect publicat, dar fără competențe sau roluri.** Nu se caută „toți oamenii” în locul lui, pentru că ar părea o potrivire care nu există. Apare explicația și butonul „Adaugă ce caută proiectul”, care deschide editarea la pasul 6.
3. **Proiectul se schimbă în timp ce e selectat** (retras din publicare, debifat „Colegi”/„Parteneri”, șters pe alt dispozitiv). Baza de date refuză căutarea cu un cod clar. Aplicația spune „Proiectul nu mai este eligibil…”, revine la „Toți creatorii” și reîncarcă lista proiectelor proprii.
4. **Profilul tău nu contează aici.** Spre deosebire de etapa 5, potrivirea folosește doar nevoile proiectului; competențele tale nu au niciun rol. Textul de sub selector spune explicit „după ce caută proiectul”.
5. **Ordinea rămâne „cele mai noi profiluri”.** Fără scor și fără sortare după numărul de potriviri, ca în etapa 5. Sortarea după numărul de elemente comune poate fi discutată mai târziu, separat.

### Alternative analizate și respinse

- **„Potrivite cu oricare proiect al meu”** (un singur comutator, fără selector): mai simplu, dar motivul de pe card ar trebui să spună pentru care proiect, iar rezultatele ar fi greu de înțeles cu 3+ proiecte. Respins.
- **O pagină separată „Colaboratori pentru proiect”**: ar dubla lista, filtrele și paginarea din Match → Oameni. Respins în favoarea selectorului.
- **Funcție nouă separată în baza de date**: ar dubla regulile de vizibilitate. Prefer extinderea `discover_people` (secțiunea 5).

## 3. Cum arată

**Match → Oameni**, Creator cu cel puțin un proiect propriu:

```
Găsește oameni pentru
[ Toți creatorii                       ▾ ]   ← listă nativă
  Toți creatorii
  Atelier verde
  Aplicație de rezervări

(după alegerea unui proiect)
Proiectul caută: Marketing · Design · Cofondator
Apar persoanele care au cel puțin o competență sau un rol dorit din această listă.
Filtrele de mai jos se aplică în plus. Nu este o evaluare a compatibilității.

[Filtre (n active) ▾]   Resetează filtrele
```

- Doar proiectele eligibile apar în listă. Dacă ai proiecte, dar niciunul nu e eligibil, selectorul e înlocuit de o notă scurtă: „Pentru a găsi colaboratori, publică un proiect care caută Colegi sau Parteneri.” cu „Mergi la Proiectele mele”.
- „Resetează filtrele” nu schimbă proiectul ales. Proiectul se schimbă doar din selector. Altfel resetarea ar anula intenția principală.

**Cardul persoanei** (neschimbat, plus un rând):

```
Comun cu proiectul „Atelier verde”: Marketing · Cofondator
```

**Pagina proiectului propriu**, secțiunea „Echipa caută”:
- eligibil → buton **„Găsește colaboratori”** → Match → Oameni, cu proiectul preselectat;
- publicat, caută Colegi/Parteneri, fără competențe și roluri → „Adaugă competențe sau roluri căutate ca să poți găsi colaboratori.” + „Editează proiectul”;
- ciornă → „Publică proiectul ca să poți găsi colaboratori.”;
- caută doar investiție → nimic nou.

## 4. Mesaje

| Situație | Mesaj |
|---|---|
| Proiect selectat, nicio persoană potrivită, fără alte filtre | „Nicio persoană nu are încă o competență sau un rol dorit căutat de proiectul «X».” + „Vezi toți creatorii” |
| Proiect selectat + alte filtre, fără rezultate | „Nicio persoană nu se potrivește cu proiectul «X» și, în același timp, cu filtrele alese.” + „Resetează filtrele” |
| Proiect eligibil fără competențe/roluri (deschis prin link vechi) | „Proiectul «X» nu are competențe sau roluri căutate.” + „Adaugă ce caută proiectul” |
| Proiectul a devenit neeligibil | „Proiectul «X» nu mai este publicat sau nu mai caută colegi ori parteneri. Am revenit la toți creatorii.” |
| Lista proiectelor proprii nu s-a încărcat | Selectorul nu apare; Match → Oameni funcționează normal, cu „Încearcă din nou” lângă locul selectorului. |

## 5. Date și acces (o migrare nouă, după acord)

`supabase/migrations/2026121x000000_discover_people_for_project.sql` (numele exact la implementare):

- **Nu se schimbă tabele, coloane, date sau reguli RLS.** Doar funcția `discover_people`.
- `discover_people` primește un parametru nou, opțional: `p_project uuid default null`.
  - `null` → comportamentul de azi, neschimbat.
  - cu valoare → funcția verifică, cu drepturile utilizatorului, că proiectul **îi aparține**, este **publicat** și caută **colegi sau parteneri**. Altfel întoarce o eroare cu cod dedicat (de ex. `PT404`), fără să spună de ce, ca să nu dezvăluie nimic despre proiectele altora. Apoi păstrează doar persoanele cu o competență din `sought_skills_public` (comparație normalizată, competență întreagă) **sau** un rol din `sought_roles_public`.
- Rămâne SECURITY INVOKER, doar pentru `authenticated`, cu aceleași coloane publice întoarse. Nu se întoarce nimic din `project_private` și niciun email.
- **Compatibilitate:** apelurile existente, fără `p_project`, funcționează identic, deci și o versiune mai veche a aplicației. Semnătura veche se înlocuiește în aceeași migrare, ca în etapa 5.
- Motivul de pe card se calculează în aplicație, din datele publice deja primite (competențele persoanei și nevoile proiectului), cu aceeași funcție de normalizare. Nu sunt necesare coloane noi.
- Nu se înregistrează căutările (confidențialitate și simplitate).

## 6. Teste planificate

- `test:db`: `p_project` null = rezultate identice cu azi; proiect propriu eligibil → doar competență SAU rol comun (inclusiv majuscule, diacritice, spații); proiect al altcuiva, ciornă, doar investiție, șters → refuz cu același cod; combinații cu competență, rol, ore și paginare; proprietarul și persoanele fără „Vreau să mă alătur” excluse; vizitatorul nu poate apela funcția; nicio coloană privată în rezultat; Investitorul fără rol Creator nu are proiecte eligibile.
- Unitare și randare: parametrii trimiși, motivul pe card, mesajele din secțiunea 4, butonul și variantele lui pe pagina proiectului.
- Browser (simulat, 390 și 1366 px): de la buton la lista preselectată; schimbarea proiectului; combinarea cu filtrele; resetarea care păstrează proiectul; proiectul devenit neeligibil; Creator fără proiecte (nicio schimbare); deschiderea unui profil și revenirea cu selecția păstrată.
- buildit-dev (scriptul automat): în principal citire. A folosește un proiect propriu eligibil, dacă există. B încearcă proiectul lui A → refuz. Ciorna temporară a lui A → refuz. Nu se creează sau modifică proiecte publicate.

## 7. Notă pentru o etapă ulterioară: statistici ale platformei (cerință a profesorului)

**Neimplementat acum.** Deciziile din etapa 6 sunt compatibile cu statisticile:

- **Proiecte:** se pot număra din `projects` (`status`, `published_at`, `created_at` există deja).
- **Utilizatori:** din `profiles` / `profile_roles` (`created_at`, `activated_at` există).
- **Match-uri realizate:** se pot număra doar după ce definim match-ul ca acord reciproc, în etapa cererilor de colaborare. Recomand de pe acum un tabel cu stare și momentele trimiterii și acceptării, din care un „match realizat” = cerere acceptată. Etapa 6 nu creează nimic numit „match”.
- **Confidențialitate:** statisticile se expun printr-o funcție care întoarce doar totaluri, niciodată liste sau date pe persoane. Se poate pune un prag minim pentru valori foarte mici. Ce intră în statistici (de ex. doar proiecte publicate, fără conturile de test) rămâne de decis atunci.

## 8. Decizii care necesită acordul tău

| # | Decizie | Recomandare |
|---|---|---|
| 1 | Doar proiecte proprii **publicate** care caută Colegi/Parteneri (fără ciorne) | Da |
| 2 | Selectorul deasupra filtrelor, cu „Toți creatorii” ca primă opțiune; ascuns pentru Creatorii fără proiecte | Da |
| 3 | Competența se potrivește întreagă, după normalizare (ca în etapa 5), nu parțial | Da |
| 4 | Text pe card: „Comun cu proiectul «Titlu»: …” | Da |
| 5 | Ordinea: cele mai noi profiluri, fără scor | Da |
| 6 | Proiect fără competențe/roluri: fără căutare, cu explicație și link la pasul 6 | Da |
| 7 | „Resetează filtrele” păstrează proiectul ales | Da |
| 8 | Butonul „Găsește colaboratori” doar când căutarea poate da rezultate; altfel explicația potrivită | Da |
| 9 | Proiectul ales se păstrează la deschiderea unui profil și la „Înapoi”, dar nu după reîncărcarea paginii (revine la „Toți creatorii”) | Da, simplu și fără risc. Alternativa: proiectul în adresa paginii. |
| 10 | Nimic numit „match realizat” în etapa 6; căutările nu se înregistrează | Da |

## 9. Corecții mici rămase din revizia de dinaintea prezentării (pot intra în aceeași etapă, cu acordul tău)

- Blocul „Adaugă o poză” face pagina „Profil și preferințe” mai lată decât ecranul la 360–390 px.
- Textele „în pregătire” rămase în modul Investitor („Proiectele pentru conturile reale sunt în pregătire”; „Nu vei putea face Match cu propriile proiecte”).
- Schimbarea modului în timpul editării pierde modificările nesalvate, fără avertizare.
- Listele din „Descoperă” nu se reîmprospătează la revenire. Propunere: un buton „Actualizează lista” sau reîncărcare automată la revenirea după câteva minute.
