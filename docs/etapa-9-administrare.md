# Etapa 9 · Panou de administrare (statistici agregate)

**Stare:** implementată pe ramura `claude/epic-brahmagupta-5n4fs3` (PR #2, fără merge), 18 decembrie 2026.
Migrarea **nu este aplicată** pe buildit-dev. Production nu este modificat.

**De ce:** conform cerinței clarificate a profesorului, statisticile generale ale platformei sunt accesibile
**exclusiv unui cont de administrator**, separat de utilizatorii obișnuiți. Decizia E6 din etapa 8 a fost
modificată: „BuildIT în cifre” nu mai apare pe Acasă, iar `platform_stats()` a fost scoasă din migrarea
etapei 8 înainte de aplicare.

Decizii aprobate:
- **A1:** cont de administrator **dedicat**, fără profil de Creator sau Investitor.
- **A2:** statisticile de mai jos, grupate pe categorii.
- **A3:** administratorul nu este numărat.
- **A4:** etapa 8 corectată întâi, apoi etapa 9.

---

## Ce vede administratorul

După autentificare, contul de administrator vede **doar** panoul „Statistici platformă”. Nu are profil,
navigarea utilizatorilor, Match, Marketplace sau date personale. Panoul permite **doar vizualizarea**.

| Categorie | Statistici |
|---|---|
| **Utilizatori** | Utilizatori înregistrați (total), Creatori, Investitori, Ambele roluri |
| **Proiecte** | Proiecte existente (total), Publicate, Ciorne, cu bară și procente |
| **Conexiuni** | Match-uri între Creatori și Conexiuni cu Investitori, fiecare cu total, active și încheiate (bară și procente) |

Reguli de numărare:
- **Fiecare utilizator este numărat o singură dată** în total. „Creatori” și „Investitori” includ și
  utilizatorii cu ambele roluri, care apar separat la „Ambele roluri”. Astfel: Creatori + Investitori −
  Ambele = utilizatorii cu cel puțin un rol.
- **Administratorul este exclus.** Contul dedicat nu are profil, iar funcția îl exclude explicit.
- **Fără dubluri:** o pereche (proiect, persoană) este un singur rând, iar reactivarea folosește același rând.
- **Istoricul se numără:** conexiunile încheiate rămân în total și apar la „Încheiate”.
- Conexiunile cu Investitori înseamnă intenția reciprocă de a discuta, **nu investiții efectuate**.
- Conturile șterse și datele lor nu se mai numără.
- „Actualizează” recitește valorile. Este afișată ora la care au fost calculate.

Un utilizator obișnuit care deschide manual `#admin` vede „Acces restricționat”. Aplicația nici nu cere
statisticile pentru el, iar baza de date le refuză oricum.

---

## Securitate (aplicată în baza de date)

- Dreptul de administrator stă în **`private.admins`**:
  - schema `private` nu este expusă prin API;
  - tabelul nu are niciun drept pentru `anon` sau `authenticated`;
  - RLS este activ, fără politici.
  
  Nimeni nu îl poate citi sau modifica din aplicație.
- **Nu este un rol din `profile_roles`:**
  - nu poate fi ales la înregistrare, pentru că constrângerea existentă permite doar `creator` și `investor`;
  - nu poate fi activat din profil;
  - nu este vizibil altor utilizatori.
- Se acordă și se retrage **doar din Supabase SQL Editor**, de proprietarul proiectului.
- **Separarea contului este impusă în ambele sensuri:**
  - un cont care are deja profil de utilizator nu poate deveni administrator (eroare PT409);
  - un administrator nu își poate crea profil (42501), nici prin aplicație, nici prin triggerul de
    înregistrare.
- **`admin_platform_stats()`** (SECURITY DEFINER, `search_path` gol):
  - verifică `auth.uid()` în `private.admins`; altfel răspunde cu **42501**, inclusiv la apelul direct prin API;
  - vizitatorii nu o pot apela.
- **`am_i_admin()`** spune doar dacă **contul curent** este administrator. Nu dezvăluie alți administratori.
- **Retragerea dreptului** are efect imediat.

---

## Migrarea `20261230000000_admin_panel.sql`

Link: [supabase/migrations/20261230000000_admin_panel.sql](https://github.com/bealov/buildit/blob/claude/epic-brahmagupta-5n4fs3/supabase/migrations/20261230000000_admin_panel.sql)

- Se aplică **după** migrarea etapei 8 (`20261229000000_investor_connections.sql`), pentru că numără și
  conexiunile cu Investitori.
- Nu modifică migrările anterioare și nu modifică datele existente. Poate fi rulată de mai multe ori.

### Pașii pe buildit-dev (doar din browser)

**1. Aplică migrarea.** Supabase → **buildit-dev** → SQL Editor → New query → copiază tot fișierul → Run.
Rezultatul trebuie să fie „Success. No rows returned”.

**2. Verifică** (doar citire):

```sql
select
  (select count(*) from pg_tables where schemaname = 'private' and tablename = 'admins' and rowsecurity) as tabel_admin_rls,
  (select bool_and(not has_table_privilege(r, 'private.admins', op)) from unnest(array['anon', 'authenticated']) r,
    unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) op) as fara_acces_direct,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('am_i_admin', 'admin_platform_stats')) as functii,
  (select bool_and(not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('am_i_admin', 'admin_platform_stats')) as vizitatori_fara_acces,
  (select count(*) from pg_trigger where tgname in ('admins_require_no_profile', 'profiles_block_admin')) as triggere,
  (select count(*) from private.admins) as administratori;
```

**Rezultat așteptat:** `1 | true | 2 | true | 2 | 0`:
- tabelul administratorilor are RLS;
- nu există acces direct;
- există 2 funcții;
- vizitatorii nu le pot apela;
- există 2 triggere;
- există 0 administratori.

Aceeași interogare este verificată automat în `tests/db/admin.test.sql`.

**3. Creează contul dedicat de administrator.** Supabase → Authentication → Users → **Add user** →
**Create new user**:
- adresă de email și parolă noi;
- bifează **Auto Confirm User**.

Contul creat astfel **nu primește profil** (nu are nume sau rol la înregistrare). Nu crea acest cont din
formularul de înregistrare al aplicației, pentru că acela creează un profil de utilizator.

**4. Acordă dreptul de administrator** în SQL Editor. Înlocuiește adresa direct în editor; nu o trimite în
conversație și nu o pune în cod:

```sql
insert into private.admins (user_id, note)
select id, 'Cont dedicat de administrator' from auth.users where email = 'ADRESA_CONTULUI_DE_ADMINISTRATOR'
returning true as acordat;
```

Rezultat așteptat: un rând, `true`.
- Niciun rând înseamnă că adresa nu a fost găsită.
- Eroarea „Contul are deja un profil de utilizator…” înseamnă că ai ales un cont obișnuit. Folosește un cont
  dedicat (pasul 3).

După acordare, interogarea de la pasul 2 dă `1 | true | 2 | true | 2 | 1`.

**Retragerea dreptului**, dacă va fi nevoie:

```sql
delete from private.admins where user_id = (select id from auth.users where email = 'ADRESA_CONTULUI_DE_ADMINISTRATOR');
```

**5. (Opțional) Verificarea automată a contului de administrator.** În GitHub → repository → Settings → Secrets
and variables → Actions, adaugă `BUILDIT_TEST_ADMIN_EMAIL` și `BUILDIT_TEST_ADMIN_PASSWORD`. Fără ele,
verificările administratorului apar ca „omis”. Verificările pentru A, B și C rulează oricum.

---

## Testare

| Tip | Ce acoperă | Unde a rulat |
|---|---|---|
| Baza de date | `admin.test.sql` **39/0**: acces (RLS, drepturi, funcții interne, vizitatori), acordarea după email, PT409 pentru un cont cu profil, administratorul fără profil (create_profile și insert direct → 42501), rolul „admin” refuzat în `profile_roles`, 42501 pentru Creator, Investitor, ambele roluri și cont nepromovat, valorile tuturor statisticilor (fără dubluri, istoric, administrator exclus), retragerea dreptului, interogarea de verificare | **Local**: Postgres temporar (`npm run test:db`), ambele moduri de expunere |
| Unitare și randare | API, conversie, erori, procente fără împărțire la zero; panoul cu cele trei categorii, descrierea textuală a barelor, `#admin` restricționat pentru Creator și Investitor | **Local**, `npm test` |
| Browser | administratorul vede doar panoul, cu valorile corecte, fără navigarea utilizatorilor și fără date personale; „Actualizează”; migrare lipsă (fără cifre inventate); un utilizator obișnuit primește „Acces restricționat”, fără ca aplicația să ceară statisticile; fără depășirea lățimii ecranului | **Local**, Chromium, **server Supabase simulat**, la 360, 390 și 1366 px |
| buildit-dev | `tests/rls-remote.mjs`, secțiunea 2h: vizitatorul refuzat; A, B și C nu sunt administratori, primesc 42501 și nu pot citi `private.admins`; opțional, administratorul vede statistici coerente (totalurile se adună) și nu are profil | **Nerulat**: necesită migrările etapelor 8 și 9 |

---

## Pași manuali (Vercel Preview + buildit-dev)

1. **Utilizator obișnuit** (A sau C):
   - Acasă nu are statistici;
   - deschide manual `…/#admin`: apare „Acces restricționat”, fără cifre.
2. **Administrator:**
   - autentifică-te cu contul dedicat;
   - apare direct „Statistici platformă”, cu insigna „Cont de administrator”, fără formularul „Creează
     profilul” și fără bara de navigare de jos.
3. **Verifică valorile:**
   - Utilizatori, Creatori, Investitori și Ambele roluri corespund conturilor de test;
   - Proiecte = Publicate + Ciorne;
   - Match-uri și conexiuni = Active + Încheiate.
4. **Istoric:**
   - încheie o conexiune din contul unui utilizator, apoi apasă „Actualizează” în panou;
   - totalul rămâne același, dar o conexiune trece de la „Active” la „Încheiate”.
5. **Telefon:** categoriile apar una sub alta, fără derulare orizontală. Pe desktop, Utilizatori și Proiecte
   apar alăturat, iar Conexiuni pe toată lățimea.
6. **Ieși din cont** din colțul din dreapta sus.

---

## Probleme semnalate și recomandări

1. **Contul de administrator trebuie creat din Dashboard** (pasul 3), nu din aplicație. Dacă a fost creat din
   aplicație, are profil, iar acordarea este refuzată intenționat (PT409). Soluția este un cont nou, dedicat.
2. **Resetarea parolei pentru administrator:** linkul din email deschide formularul obișnuit de parolă nouă,
   apoi panoul.
3. **„Creatori” și „Investitori” includ utilizatorii cu ambele roluri.** Dacă preferi categorii exclusive
   („doar Creator”, „doar Investitor”), modificarea este mică și nu atinge securitatea.
4. **Un singur nivel de administrator, fără jurnal de acces.** Pentru o lucrare de curs este suficient. Pentru
   producție aș recomanda ulterior un jurnal al accesărilor panoului și autentificare în doi pași (MFA) pentru
   contul de administrator, din setările Supabase.
5. **Fără acțiuni administrative** (blocare, ștergere, moderare), conform cerinței. Fiecare ar avea nevoie de
   propriile reguli și de propriile teste.
