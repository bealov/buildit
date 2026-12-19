# Etapa 7 · Reguli stabilite pentru cereri de colaborare și Match (doar documentate)

Stare: **neimplementată**. Regulile au fost stabilite pe 15 decembrie 2026, ca etapa 6 să rămână
compatibilă cu ele. În etapa 6 nu există cereri, acceptări, mesaje, notificări și nici ceva numit
„match realizat”.

Propunerea tehnică și funcțională (15 decembrie 2026): [propunere-etapa-7-cereri-colaborare.md](propunere-etapa-7-cereri-colaborare.md).

## Reguli

1. **Invitație:** Creatorul (proprietarul) poate invita o persoană într-un proiect.
2. **Solicitare:** o persoană poate solicita să se alăture unui proiect.
3. **Match prin solicitări reciproce:** dacă, pentru același proiect, proprietarul a invitat persoana și
   persoana a solicitat alăturarea, se creează automat un Match.
4. **Match prin acceptare:** acceptarea explicită a unei invitații sau a unei solicitări creează un Match.
5. **Retragere:** expeditorul poate retrage o cerere aflată în așteptare.
6. **După refuz:** expeditorul nu poate retrimite aceeași cerere (aceeași persoană, același proiect,
   același sens) timp de **30 de zile** de la refuz.
7. **Fără dubluri:** nu sunt permise cereri duplicate și nici Match-uri duplicate pentru aceeași pereche
   persoană–proiect.
8. **Ce înseamnă un Match:** intenția reciprocă de colaborare. Un Match **nu** dă automat acces la
   informațiile private ale proiectului sau ale persoanei și **nu** face persoana membru al echipei.
   (Afișarea contactului după Match rămâne guvernată de preferințele „Arată emailul / linkul după
   confirmare” din profil.)
9. **Statistici:** ambele moduri de a ajunge la un Match (reciprocitate și acceptare) se numără în
   statisticile viitoare **o singură dată per conexiune**.

## Consecințe pentru modelul de date (propunere pentru etapa 7, de confirmat atunci)

- Un tabel de cereri: `project_id`, `from_user`, `to_user`, sensul (`invitatie` / `solicitare`), starea
  (`in_asteptare`, `acceptata`, `refuzata`, `retrasa`), momentele `created_at`, `responded_at` și
  `withdrawn_at`. O cerere activă unică per (proiect, persoană, sens) și o regulă care blochează
  retrimiterea timp de 30 de zile după `refuzata`.
- Un tabel de Match-uri cu unicitate pe (proiect, persoana care nu este proprietarul), `created_at` și
  modul de realizare (`reciproc` / `acceptare`), doar informativ. Statisticile numără rândurile din
  acest tabel, deci fiecare conexiune o singură dată.
- Toate scrierile prin funcții din baza de date (RLS activ, fără `service_role`). Proprietarul nu își
  poate trimite cereri sie însuși. Proiectul trebuie să fie publicat și să caute Colegi sau Parteneri,
  aceeași regulă ca în etapa 6.

## Compatibilitatea etapei 6

- Etapa 6 doar citește (funcția `discover_people` este STABLE). Nu creează cereri, Match-uri sau
  înregistrări ale căutărilor, deci nu poate denatura statisticile viitoare.
- „Găsește colaboratori” folosește aceeași regulă de eligibilitate a proiectului (propriu, publicat,
  caută Colegi sau Parteneri) pe care o vor folosi și invitațiile.
- Textele din interfață evită „match” pentru rezultatele căutării: cardurile spun doar „Comun cu
  proiectul «Titlu»: …”. Pe profilul public rămâne nota „Cererile de colaborare vor fi disponibile
  într-o etapă ulterioară”, fără butoane nefuncționale.

## Statistici ale platformei (cerință a profesorului, pentru o etapă ulterioară)

Notate, neimplementate: numărul de proiecte (din `projects`), de utilizatori (din `profiles` și
`profile_roles`) și de Match-uri (din viitorul tabel de Match-uri, o dată per conexiune). Se vor expune
doar totaluri, printr-o funcție dedicată, fără liste sau date pe persoane. Detaliile sunt în
[propunere-etapa-6-colaboratori.md](propunere-etapa-6-colaboratori.md), secțiunea 7.

Implementare (15 decembrie 2026): [etapa-7-cereri-colaborare.md](etapa-7-cereri-colaborare.md).
