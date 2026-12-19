# Etapa 6 · Găsește colaboratori pentru proiectul tău

Stare: **implementată pe ramura PR #2** (15 decembrie 2026). Migrarea **nu** este aplicată pe
buildit-dev. Production nu este modificat. Propunerea aprobată (cele 10 decizii):
[propunere-etapa-6-colaboratori.md](propunere-etapa-6-colaboratori.md).

Scop: un Creator cu un proiect publicat găsește persoanele care au cel puțin o competență sau un rol
dorit comun cu ce caută proiectul. Este oglinda etapei 5: acolo profilul caută proiecte, aici proiectul
caută oameni. Nu se trimit cereri, nu se creează Match-uri și căutările nu se înregistrează.

## Ce se schimbă pentru utilizatori

**Pagina proiectului propriu** (doar pentru proprietar, în modul Creator):

| Situația proiectului | Ce apare |
|---|---|
| Publicat, caută Colegi sau Parteneri, are competențe sau roluri căutate | Butonul **„Găsește colaboratori”** |
| Publicat, caută Colegi sau Parteneri, fără competențe și roluri | „Adaugă competențe sau roluri căutate ca să poți găsi colaboratori.” + „Editează proiectul” (deschide direct pasul 6) |
| Ciornă care caută Colegi sau Parteneri | „Publică proiectul ca să poți găsi colaboratori.” |
| Caută doar investiție | Nimic nou |

Ceilalți utilizatori nu văd nimic nou pe proiectele altora.

**Match → Oameni** (modul Creator):

- Deasupra filtrelor apare selectorul **„Găsește oameni pentru”**: prima opțiune este „Toți creatorii”,
  urmată de proiectele proprii publicate care caută Colegi sau Parteneri. Selectorul rămâne vizibil și
  când panoul de filtre e restrâns pe telefon.
  - Creator fără proiecte: nimic nou (selectorul nu apare).
  - Creator cu proiecte, dar niciunul eligibil: „Pentru a găsi colaboratori, publică un proiect care
    caută Colegi sau Parteneri.” + „Mergi la Proiectele mele”.
- Cu un proiect ales:
  - sub selector: „Proiectul caută: …” și explicația regulii (fără scor, fără cereri);
  - pe fiecare card: **„Comun cu proiectul «Titlu»: …”** (competențele și rolurile comune);
  - ordinea: cele mai noi profiluri;
  - filtrele existente (competență, rol, ore) se aplică **împreună** cu proiectul;
  - „Resetează filtrele” golește filtrele, dar **păstrează proiectul**;
  - proiectul ales rămâne la deschiderea unui profil, la „Înapoi” și la navigarea prin meniu, dar
    **nu după reîncărcarea paginii** (revine la „Toți creatorii”).
- Mesaje:
  - niciun rezultat, fără filtre: „Nicio persoană nu are încă o competență sau un rol dorit căutat de
    proiectul «X».” + „Vezi toți creatorii”;
  - niciun rezultat, cu filtre: „Nicio persoană nu se potrivește cu proiectul «X» și, în același timp,
    cu filtrele alese.” + „Resetează filtrele”;
  - proiect ales fără competențe și roluri: „Proiectul «X» nu are competențe sau roluri căutate.” +
    „Adaugă ce caută proiectul” (pasul 6); nu se face nicio căutare;
  - proiect retras sau care nu mai caută oameni între timp: „Proiectul «X» nu mai este publicat sau nu
    mai caută colegi ori parteneri. Am revenit la toți creatorii.”

### Regula de potrivire

O persoană apare dacă are **cel puțin o competență întreagă** comună cu competențele căutate de proiect
(majusculele, diacriticele și spațiile de la capete nu contează; „Marketing” nu se potrivește cu
„Marketing digital”) **sau cel puțin un rol dorit** comun. Se folosesc doar copiile publice ale
proiectului (aceleași pe care le văd ceilalți). Fără AI, fără sinonime, fără scor.

Sunt excluse, ca până acum: propriul profil, persoanele fără rolul Creator și cele care nu au bifat
„Vreau să mă alătur unui proiect”.

## Date și acces (migrarea `20261216000000_discover_people_for_project.sql`)

- **Nicio tabelă nouă, nicio coloană nouă, nicio modificare de date.** Migrarea înlocuiește doar funcția
  `discover_people`: versiunea veche, cu 7 parametri, este ștearsă, iar cea nouă are în plus
  `p_project uuid default null`.
- Apelurile fără `p_project` se comportă exact ca înainte. Aplicația trimite `p_project` doar când e
  ales un proiect.
- Cu `p_project`, baza de date verifică ea însăși că proiectul **aparține utilizatorului care apelează
  funcția**, este **publicat** și caută **Colegi sau Parteneri**. Altfel funcția refuză cu codul
  `PT404`, același pentru „nu există”, „nu este al tău”, „ciornă” și „doar investiție”, ca să nu dezvăluie
  nimic despre proiectele altora.
- Funcția rulează cu drepturile utilizatorului (SECURITY INVOKER, `search_path` gol), este STABLE (nu
  poate scrie nimic) și întoarce aceleași 10 câmpuri publice ca înainte. Vizitatorii nu o pot apela.
  RLS rămâne activ, fără `service_role`.
- Căutările nu se înregistrează nicăieri.

## Corecții mici incluse (secțiunea 9 din propunere)

1. **„Profil și preferințe” mai lată decât ecranul.** Cauza exactă: când se deschide fereastra de
   încadrare a fotografiei, `<dialog>` devine ultimul element din blocul foto, iar regula CSS
   `div:last-child` nu se mai aplica textului și zonei „Adaugă o poză”. Regula vizează acum direct
   coloana de text. Testul în browser măsoară lățimea cu fereastra deschisă. Cu regula veche, testul
   detectează 390 px pe un ecran de 360 px; cu regula nouă, trece.
2. **Texte „în pregătire” în modul Investitor.**
   - „Proiecte” în modul Investitor explică acum că „Proiectele mele” fac parte din modul Creator, cu
     butonul „Treci în modul Creator”. Pentru un cont doar Investitor apare „Activează rolul Creator”.
   - Textul Match-ului pentru Investitor spune ce lipsește (interesul față de un proiect) și că
     proiectele se pot descoperi deja din „Descoperă”.
   - Textele din fereastra „Activează rolul” nu mai prezintă descoperirea proiectelor ca fiind în
     pregătire.
3. **Schimbarea modului în timpul editării.** Formularul de proiect rămâne deschis și își păstrează
   modificările dacă se schimbă modul. Modul este doar o preferință de interfață; dreptul de a edita
   este verificat în baza de date (rolul Creator și proprietatea asupra proiectului).
4. **Listele din „Descoperă” nu se reîmprospătau.** Am adăugat butonul **„Actualizează lista”** în
   „Descoperă oameni” și „Descoperă proiecte”. Butonul reîncarcă lista cu aceleași filtre. Am evitat
   reîncărcarea automată, pentru că ar fi pierdut poziția și paginile deja încărcate la revenirea
   dintr-un profil. Proiectele proprii din selector se reîncarcă automat la fiecare intrare în Match →
   Oameni.

## Pași în browser

1. **Aplicarea migrării pe buildit-dev** (după ce decizi; nu este aplicată):
   - deschide în GitHub fișierul
     [`supabase/migrations/20261216000000_discover_people_for_project.sql`](https://github.com/bealov/buildit/blob/claude/epic-brahmagupta-5n4fs3/supabase/migrations/20261216000000_discover_people_for_project.sql)
     → butonul **Raw** → selectează tot textul și copiază-l;
   - în Supabase, proiectul **buildit-dev** → **SQL Editor** → **New query** → lipește → **Run**.
     Mesajul așteptat: „Success. No rows returned”.
   - Verificare (query nou):

     ```sql
     select
       (select count(*) from pg_proc where proname = 'discover_people') as versiuni,
       (select count(*) from pg_proc where proname = 'discover_people'
          and pg_get_function_identity_arguments(oid) like '%p_project uuid%') as cu_proiect,
       (select bool_and(not has_function_privilege('anon', oid, 'execute')) from pg_proc where proname = 'discover_people') as vizitator_fara_acces,
       (select bool_and(not prosecdef and provolatile = 's') from pg_proc where proname = 'discover_people') as invoker_doar_citire;
     ```

     Rezultat așteptat: `1 | 1 | true | true`.
2. **Testul automat pe buildit-dev**: în PR #2, eticheta `verifica-buildit-dev`. Dacă există deja,
   scoate-o și adaug-o din nou. Verificările noi sunt doar de citire. Singura scriere este ciorna
   temporară a contului A, care exista deja în script și se șterge la final.
3. **Verificările manuale pe Vercel Preview**: vezi `TEST-REPORT.md`, secțiunea etapei 6.
