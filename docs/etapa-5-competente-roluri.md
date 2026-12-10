# Etapa 5 · Competențe și roluri căutate de proiecte

Stare: **implementată pe ramura PR #2** (10 decembrie 2026). Production rămâne demo; nimic nu se
aplică automat pe buildit-dev.

## Ce se schimbă pentru utilizatori

- **Pasul 6 din formularul proiectului** — secțiunea „De cine are nevoie proiectul?” apare doar când
  este bifat „Colegi” sau „Parteneri”. Competențele (maximum 10, aceleași sugestii ca în profil, plus
  competențe proprii) și rolurile (aceleași patru roluri ca în profil) sunt **opționale**. Dacă lipsesc,
  apare o recomandare, dar publicarea nu este blocată. Proiectele existente rămân valabile fără ele.
- **Debifarea „Colegi” și „Parteneri”** — valorile se păstrează pentru proprietar, dar nu se afișează
  public și nu participă la căutare sau potrivire. La rebifare reapar, fără să fie introduse din nou.
  Formularul și pagina proiectului explică acest lucru proprietarului.
- **Pagina proiectului** — secțiunea „Echipa caută”. Ceilalți văd doar copiile publice; proprietarul vede
  valorile salvate și dacă sunt afișate.
- **Descoperă proiecte (Creator, Match → Proiecte)**:
  - cardul arată până la 3 competențe căutate (+N) și rolurile căutate;
  - insigna **„Comun cu profilul tău: …”** apare când există cel puțin o competență sau un rol comun;
  - filtrul **„Potrivite cu profilul meu”**, dezactivat implicit: arată proiectele care caută cel puțin o
    competență **sau** un rol din profil. Se aplică **împreună (ȘI)** cu celelalte filtre: un proiect
    apare doar dacă îndeplinește toate filtrele alese;
  - dacă profilul nu are competențe și nici roluri dorite, în locul comutatorului apare o explicație și
    butonul „Completează profilul” (deschide „Profil și preferințe”), nu o listă goală;
  - filtrele noi „Competență căutată” (text, caută în competențele căutate) și „Rol căutat”, doar pentru
    Creator;
  - ordinea rămâne „cele mai recent publicate”, fără scor.
- **Filtrele pe telefon (≤600 px)**, la „Descoperă oameni” și „Descoperă proiecte”: panoul pornește
  restrâns și se deschide cu „Filtre (n active)”. Închiderea păstrează selecțiile. „Resetează filtrele”
  rămâne în antet, vizibil și cu panoul restrâns. Pe ecrane mai mari, panoul rămâne deschis.
- **Meniul de jos** — pe pagina unui proiect propriu este evidențiat „Proiecte”; pe pagina proiectului
  altcuiva: „Match” pentru Creator, „Descoperă” pentru Investitor.

### Regula de potrivire

Comparația ignoră majusculele, diacriticele și spațiile de la început și sfârșit („ gradinarit ” =
„Grădinărit”). Fără AI și fără sinonime („Programare” ≠ „Dezvoltare software”). Potrivirea se face pe
competența întreagă; doar filtrul text „Competență căutată” caută și o parte din cuvânt.

### Ajustări mici față de propunere (explicate)

1. Insigna este „**Comun cu profilul tău: …**” în loc de „Se potrivește cu tine: …”. Spune doar ce aveți
   în comun și nu sugerează o evaluare a compatibilității.
2. Explicația filtrului enumeră valorile din profil folosite la potrivire, ca regula să fie verificabilă.
3. Când potrivirea nu întoarce nimic, mesajul spune dacă vina e a potrivirii sau a combinației cu alte
   filtre și oferă „Dezactivează «Potrivite cu profilul meu»” și „Editează profilul”.
4. Formularul refuză dublurile care diferă doar prin majuscule sau diacritice, la fel ca baza de date.

## Date și acces (migrarea `20261210000000_project_sought_skills.sql`)

- Valorile proprietarului: `project_private.sought_skills`, `project_private.sought_roles`. Doar
  proprietarul le citește și le scrie (RLS-ul existent pentru `project_private`).
- Copiile publice: `projects.sought_skills_public`, `projects.sought_roles_public`. Le calculează baza de
  date (trigger) **doar** când proiectul caută colegi sau parteneri. Altfel sunt goale. Utilizatorii nu
  le pot scrie. Ciornele rămân vizibile doar proprietarului (regula existentă).
- Validare în baza de date: maximum 10 competențe, 1–40 de caractere, fără spații la capete, fără
  dubluri (ignorând majusculele și diacriticele); roluri doar din cele patru. Valorile nepermise sunt
  **respinse**, nu filtrate în tăcere.
- `save_project` are aceeași semnătură. Dacă aplicația nu trimite cheile noi (o versiune mai veche),
  valorile existente se păstrează.
- `discover_projects` primește `p_sought_skill`, `p_sought_role`, `p_match_me` și întoarce în plus
  `sought_skills`, `sought_roles` (copiile publice). Potrivirea folosește profilul utilizatorului care
  apelează funcția, citit în baza de date. Nu se poate cere potrivirea pentru profilul altcuiva. Funcția
  rulează cu drepturile utilizatorului (SECURITY INVOKER); vizitatorii nu o pot apela.
- Proiectele existente nu sunt modificate de migrare (nici `updated_at`).

## Pași în browser

1. **Aplicarea migrării pe buildit-dev**
   - Deschide în GitHub fișierul `supabase/migrations/20261210000000_project_sought_skills.sql` de pe
     ramura `claude/epic-brahmagupta-5n4fs3` → butonul **Raw** → selectează tot textul și copiază-l.
   - În Supabase, proiectul **buildit-dev** → **SQL Editor** → **New query** → lipește → **Run**.
     Mesajul așteptat: „Success. No rows returned”.
   - Verificare (în aceeași fereastră, query nou):

     ```sql
     select
       (select count(*) from information_schema.columns where table_schema='public' and table_name='project_private' and column_name in ('sought_skills','sought_roles')) as coloane_private,
       (select count(*) from information_schema.columns where table_schema='public' and table_name='projects' and column_name in ('sought_skills_public','sought_roles_public')) as coloane_publice,
       (select count(*) from pg_proc where proname='discover_projects' and pronargs=14) as discover_nou,
       (select count(*) from pg_proc where proname='discover_projects') as discover_total,
       (select bool_and(not has_function_privilege('anon', oid, 'execute')) from pg_proc where proname='discover_projects') as vizitator_fara_acces;
     ```

     Rezultat așteptat: `2 | 2 | 1 | 1 | true`.
2. **Testul automat pe buildit-dev** — în PR #2, eticheta `verifica-buildit-dev`: dacă există deja,
   scoate-o și adaug-o din nou; workflow-ul „Permisiuni buildit-dev” rulează scriptul (doar citire, plus
   ciorna temporară a contului A, ștearsă la final).
3. **Verificări manuale pe Vercel Preview** (lista din răspunsul de predare și din `TEST-REPORT.md`).
