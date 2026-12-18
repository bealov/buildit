// Randare server a ecranelor pentru conturi reale, cu date simulate (fără Supabase).
import {build} from 'esbuild';import {renderToString} from 'react-dom/server';import React from 'react';import assert from 'node:assert/strict';
await build({entryPoints:['src/real/RealApp.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'tests/.render-real.mjs'});
const {AuthScreens,AccountView}=await import('./.render-real.mjs');
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
globalThis.window={localStorage:globalThis.localStorage};globalThis.location={hash:'#home',search:'',pathname:'/'};
const html=el=>renderToString(el).replaceAll('<!-- -->','');
const noop=()=>{},auth={},api={};
const DEMO_NAMES=['Alex Marin','Mara Ionescu','Ritmo','Verde Atelier','Cont demo','Demo ·'];
let checks=0;const has=(h,t,label)=>{assert.ok(h.includes(t),`${label}: lipsește „${t}”`);checks++};const lacks=(h,t,label)=>{assert.ok(!h.includes(t),`${label}: nu trebuia „${t}”`);checks++};

for(const [view,terms] of Object.entries({login:['Bine ai','Intră în cont','Ai uitat parola?','Creează unul','Înapoi la modul demo'],signup:['Creează-ți','Rol inițial','Creator','Investitor','nu înseamnă investitor verificat','nu sunt importate','new-password'],forgot:['Trimite linkul de resetare'],sent:['Verifică-ți','Retrimite emailul de confirmare']})){
 const h=html(React.createElement(AuthScreens,{auth,banner:null,openDemo:noop,initial:view}));
 for(const t of terms)has(h,t,view);for(const t of DEMO_NAMES)lacks(h,t,view);
 if(view==='signup')lacks(h,'aria-checked="true"','niciun rol preselectat');
}

const user={id:'A',email:'ana@test.invalid'};
const profile={id:'A',display_name:'Ana Pop',avatar_path:null,bio:'Fondatoare',city:'Cluj',company:'Atelier',industries:'',objectives:'',updated_at:''};
const priv={link:'',show_email_after_match:false,show_link_after_match:false,investor_min_budget:null,investor_max_budget:null,investor_stage:''};
const view=(route,roles,extra={})=>{location.hash='#'+route;return html(React.createElement(AccountView,{user,deps:{auth,account:api,people:{},projects:{}},route,nav:noop,openDemo:noop,recovery:false,endRecovery:noop,banner:null,clearBanner:noop,signOut:noop,account:{profile,priv,roles},status:'ready',reload:async()=>{},...extra}))};

for(const roles of [['creator'],['investor'],['creator','investor']]){
 const label=roles.join('+');
 for(const route of ['home','profile','settings','projects','explore','match','market','ranking','necunoscut']){
  const h=view(route,roles);assert.ok(h.length>500,route);lacks(h,'NaN',route);for(const t of DEMO_NAMES)lacks(h,t,`${label}/${route}`);has(h,'Cont real',`${label}/${route}`);
 }
 const p=view('profile',roles);
 if(roles.length===2){has(p,'Mod Creator',label);has(p,'Mod Investitor',label);has(p,'identitatea ta și proprietatea asupra datelor rămân aceleași',label);lacks(p,'Activează rolul',label)}
 else{lacks(p,'Mod Creator',label);lacks(p,'Mod Investitor',label);has(p,`Activează rolul ${roles[0]==='creator'?'Investitor':'Creator'}`,label)}
 has(p,'Rolul Investitor nu înseamnă investitor verificat',label);
 const s=view('settings',roles);has(s,'Date private',label);has(s,'ana@test.invalid',label);has(s,'readOnly',label);
 (roles.includes('investor')?has:lacks)(s,'Buget minim',label);
 const nav=view('home',roles);has(nav,roles[0]==='investor'&&roles.length===1?'<span>Descoperă</span>':'<span>Proiecte</span>',`${label} navigare`);if(roles[0]==='investor'&&roles.length===1)lacks(nav,'<span>Explore</span>',`${label} navigare`);
}
const market=view('market',['creator']);has(market,'independent de Match',  'market');has(market,'fără un proiect publicat','market');has(market,'Explorează în modul demo','market');
{const match=view('match',['investor']);for(const t of ['Oportunități','Salvate','Cereri','MATCH · INVESTITOR','Se caută oportunități'])has(match,t,'match investitor');lacks(match,'în pregătire','match investitor');lacks(match,'Descoperă oameni','match investitor');}
const ranking=view('ranking',['creator']);has(ranking,'separat de promovarea sponsorizată','ranking');
// Setări: contactul este ascuns implicit (comutatoare nebifate)
const settings=view('settings',['creator']);assert.equal((settings.match(/type="checkbox" checked=""/g)||[]).length,0,'contact ascuns implicit');checks++;
// Cont fără profil: flux de completare, fără nume sau rol inventat
const incomplete=view('home',['creator'],{account:{profile:null,priv:null,roles:[]}});has(incomplete,'COMPLETEAZĂ PROFILUL','fără profil');has(incomplete,'Creează profilul','fără profil');lacks(incomplete,'aria-checked="true"','fără profil');lacks(incomplete,'bottom-nav','fără profil');
// Încărcare și eroare
has(view('home',['creator'],{status:'loading',account:null}),'Se încarcă profilul','încărcare');
has(view('home',['creator'],{status:'error',account:null}),'Profilul nu a putut fi încărcat','eroare');
{const h=view('home',['creator'],{status:'error',account:null,loadError:{code:'rețea',hint:'Serverul nu răspunde.'}});has(h,'Cod tehnic: rețea','eroare cu cod');has(h,'Serverul nu răspunde.','eroare cu cod')}
// Resetarea parolei are prioritate
has(view('home',['creator'],{recovery:true}),'Alege o','recuperare');
// Preferința de mod a altui cont nu este folosită
store.set('buildit-real-mode',JSON.stringify({userId:'B',role:'investor'}));has(view('profile',['creator','investor']),'aria-selected="true" class="active">Mod Creator','preferința altui cont ignorată');
store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'investor'}));has(view('profile',['creator','investor']),'aria-selected="true" class="active">Mod Investitor','preferința proprie aplicată');

// Profil Creator: cum vrea utilizatorul să participe
for(const roles of [['creator'],['investor'],['creator','investor']]){
 const label='participare '+roles.join('+'),st=view('settings',roles),pr=view('profile',roles);
 (roles.includes('creator')?has:lacks)(st,'Cum vrei să participi?',label);
 if(roles.includes('creator')){has(st,'Dezvoltă un proiect sau contribuie la unul.',label);has(st,'Dezvolt un proiect',label);has(st,'Vreau să mă alătur unui proiect',label);lacks(st,'Rol dorit',label+' (alăturare nebifată: detalii ascunse)')}
 lacks(pr,'Vrea să se alăture',label+' (profil existent fără intenții)');
}
const joined={...profile,wants_to_join:true,wants_to_develop:true,skills:['Marketing','Analiză de date'],desired_roles:['cofondator'],weekly_hours:20};
const js=view('settings',['creator'],{account:{profile:joined,priv,roles:['creator']}});
for(const t of ['Competențe','Rol dorit','Disponibilitate (ore pe săptămână)','Analiză de date','value="20"','nu oferă automat un statut sau drepturi speciale','aria-pressed="true" class="active">Marketing','aria-pressed="false" class="">Design'])has(js,t,'alăturare bifată');
assert.equal((js.match(/type="checkbox" checked=""/g)||[]).length,2,'ambele intenții bifate');checks++;
const jp=view('profile',['creator'],{account:{profile:joined,priv,roles:['creator']}});
for(const t of ['Dezvoltă un proiect','Vrea să se alăture unui proiect','Marketing · Analiză de date','Cofondator','20 de ore pe săptămână'])has(jp,t,'profil cu participare');
const hidden=view('profile',['creator'],{account:{profile:{...joined,wants_to_join:false},priv,roles:['creator']}});has(hidden,'Dezvoltă un proiect','alăturare debifată');lacks(hidden,'Analiză de date','alăturare debifată: detaliile păstrate, dar ascunse');
lacks(view('profile',['investor'],{account:{profile:joined,priv,roles:['investor']}}),'Cum vrei','investitor');
has(view('home',['creator'],{account:{profile:null,priv:null,roles:[]}}),'Creator: dezvoltă un proiect sau contribuie la unul.','alegerea rolului');


// ---------------------------------------------------------------------------
// Match · Descoperă oameni (date simulate)
await build({entryPoints:['src/real/DiscoverPeople.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'tests/.render-people.mjs'});
const {PeopleView,PersonProfileView}=await import('./.render-people.mjs');
const emptyF={skill:'',role:'',minHours:'',includeUnknown:false};
const pv=(extra={})=>html(React.createElement(PeopleView,{filters:emptyF,onFilters:noop,onReset:noop,filterError:null,active:false,status:'ready',error:null,people:[],hasMore:false,more:'idle',onMore:noop,onRetry:noop,onOpen:noop,...extra}));
const NO_ACTIONS=['Invită','Trimite','Mesaj','Like','Apreciază','Trimite cerere','swipe-actions','match-action','@','Email cont','Link adițional'];
const completeP={id:'b',display_name:'Bogdan Pop',avatar_path:'b/avatar.jpg',avatarUrl:'https://signed/b',bio:'',city:'Iași',skills:['Programare','Design','Marketing','Vânzări','Finanțe','Analiză','UX','Extra'],desired_roles:['cofondator','team_leader'],weekly_hours:20,wants_to_develop:true,created_at:'x'};
const incompleteP={id:'c',display_name:'Cora Nou',avatar_path:null,bio:'',city:'',skills:[],desired_roles:[],weekly_hours:null,wants_to_develop:false,created_at:'x'};
{const h=pv({people:[completeP,incompleteP]});
 for(const t of ['Descoperă oameni','MATCH · ÎNTRE CREATORI','Nu ai nevoie de un proiect propriu','Competență','Rol dorit','Minimum ore/săptămână','Câmpul gol înseamnă fără limită','nu este considerată 0','Bogdan Pop','Programare','+2','Cofondator · Team leader','20 de ore / săptămână','Dezvoltă și un proiect','Iași','https://signed/b','Cora Nou','Necompletate','Necompletat','Necompletată','Vrea să se alăture unui proiect','Vezi profilul','2 persoane','Emailul și datele private nu sunt afișate'])has(h,t,'listă');
 for(const t of NO_ACTIONS)lacks(h,t,'listă: fără acțiuni nefuncționale sau date private');
 assert.equal((h.match(/Vezi profilul/g)||[]).length,2,'un buton „Vezi profilul” pe card');checks++;
 assert.ok(!h.includes('0 ore'),'orele necompletate nu apar ca 0');checks++;
 lacks(h,'Resetează filtrele','fără filtre active nu apare resetarea');
 lacks(h,'Include și persoanele fără disponibilitate','bifa apare doar cu un minim de ore');}
has(pv({status:'loading'}),'Se caută persoane','încărcare');
{const h=pv({status:'error',error:{code:'rețea',hint:'Serverul nu răspunde.'}});has(h,'Lista nu a putut fi încărcată','eroare');has(h,'Cod tehnic: rețea','eroare');has(h,'Încearcă din nou','eroare');}
{const h=pv();has(h,'Încă nu există alți creatori care vor să se alăture','gol');has(h,'Vreau să mă alătur unui proiect','gol');lacks(h,'Resetează filtrele','gol fără filtre');lacks(h,'Bogdan','gol: fără profiluri fictive');}
{const f={...emptyF,skill:'xyz',minHours:'10'};const h=pv({filters:f,active:true});has(h,'Nicio persoană nu corespunde filtrelor','fără rezultate');has(h,'Resetează filtrele','fără rezultate');has(h,'Include și persoanele fără disponibilitate completată','bifă cu minim de ore');}
has(pv({filters:{...emptyF,minHours:'0'},filterError:'Minimum ore/săptămână: scrie un număr întreg între 1 și 168 sau lasă câmpul gol.'}),'între 1 și 168','filtru invalid');
{const h=pv({people:[completeP],hasMore:true});has(h,'Arată mai multe','paginare');has(h,'1+ persoană','paginare');}
has(pv({people:[completeP],hasMore:true,more:'error'}),'Nu am putut încărca restul listei','paginare eroare');
// Profil public
{const person={...completeP,company:'Atelier',industries:'IT & Tech',objectives:'Echipă mică',wants_to_join:true,roles:['creator','investor']};
 const h=html(React.createElement(PersonProfileView,{state:{status:'ready',person},onRetry:noop,back:noop}));
 for(const t of ['Bogdan Pop','Creator','Investitor','Dezvoltă un proiect','Vrea să se alăture unui proiect','Programare','Extra','Cofondator','20 de ore','Atelier','IT &amp; Tech','Echipă mică','Contactul nu este afișat','Înapoi la Descoperă oameni'])has(h,t,'profil public');
 for(const t of NO_ACTIONS)lacks(h,t,'profil public: fără acțiuni nefuncționale sau date private');
 const inc=html(React.createElement(PersonProfileView,{state:{status:'ready',person:{...incompleteP,company:'',industries:'',objectives:'',wants_to_join:true,roles:['creator']}},onRetry:noop,back:noop}));
 has(inc,'nu a adăugat încă o descriere','profil incomplet');has(inc,'Necompletată','profil incomplet');lacks(inc,'0 ore','profil incomplet');
 has(html(React.createElement(PersonProfileView,{state:{status:'missing'},onRetry:noop,back:noop})),'nu mai este disponibil','profil inexistent');
 has(html(React.createElement(PersonProfileView,{state:{status:'error',error:{code:'42501',hint:'Accesul a fost refuzat'}},onRetry:noop,back:noop})),'Cod tehnic: 42501','profil eroare');}
// Integrare în cont: Creator vs Investitor
store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'creator'}));
{const h=view('match',['creator']);has(h,'Descoperă oameni','Creator → Match');has(h,'Se caută persoane','Creator → Match (încărcare)');lacks(h,'Match-ul pentru investitori (interesul față de un proiect) este în pregătire','Creator → Match');}
{const h=view('match',['creator','investor']);has(h,'Descoperă oameni','ambele roluri, mod Creator');}
store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'investor'}));
{const h=view('match',['creator','investor']);has(h,'Oportunități','mod Investitor: Match pentru investitori');lacks(h,'Descoperă oameni','mod Investitor');lacks(h,'în pregătire','mod Investitor');}
{const h=view('match',['investor']);has(h,'Oportunități','doar Investitor');lacks(h,'Descoperă oameni','doar Investitor');}
store.delete('buildit-real-mode');
has(view('home',['creator']),'Descoperă oameni','acasă: acces rapid în modul Creator');
has(view('people/b',['creator']),'Se încarcă profilul','profil public în cont');

// ---------------------------------------------------------------------------
// Proiecte reale (date simulate)
await build({entryPoints:['src/real/ProjectPages.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'tests/.render-projects.mjs'});
const PP=await import('./.render-projects.mjs');
const textCols=Object.fromEntries(['problem','solution','market','difference','business_model','marketing','growth_plan','objectives','team','traction'].map(k=>[k,'']));
const proj=(extra={})=>({id:'p1',owner_id:'A',status:'draft',title:'Atelier verde',summary:'Mobilier reciclat.',industry:'Producție',stage:'in_dezvoltare',city:'',is_remote:true,looking_for:['colegi','investitie'],investment_public:25000.5,created_at:'2026-11-20T10:00:00Z',updated_at:'2026-11-21T10:00:00Z',published_at:null,...textCols,problem:'Deșeuri',...extra});
const privP={unknown_financials:['fixed_costs'],plan_links:['https://plan.example/secret'],monthly_revenue:'0',fixed_costs:null,variable_costs:null,initial_investment:'1000',investment_amount:'25000.5',monthly_growth_pct:null,unit_price:null,unit_cost:null};
const ownerCard={id:'A',display_name:'Ana Pop',avatarUrl:'https://signed/a'};
const page=(bundle,userId,extra={})=>html(React.createElement(PP.ProjectPageView,{state:{status:'ready',bundle},userId,nav:noop,message:'',busy:false,modal:null,setModal:noop,onRetry:noop,onPublish:noop,onUnpublish:noop,onDelete:noop,...extra}));
// Lista
const mp=(items,tab,extra={})=>html(React.createElement(PP.MyProjectsView,{state:{status:'ready',items},tab,onTab:noop,onRetry:noop,nav:noop,...extra}));
const twoP=[proj(),proj({id:'p2',status:'published',title:'',stage:'',industry:'',is_remote:false})];
{const h=mp(twoP,'published');
 for(const t of ['PROIECTELE MELE','Creează un proiect','Publicate (1)','Ciorne (1)','2 din 20 proiecte (publicate și ciorne)','Proiect fără titlu','Publicat','Nu ai nevoie de un proiect'])has(h,t,'fila Publicate');
 lacks(h,'Atelier verde','fila Publicate nu arată ciornele');lacks(h,'25.000','lista nu afișează sume');
 assert.ok(h.indexOf('Creează un proiect')<h.indexOf('Publicate (1)'),'butonul de creare este deasupra filelor');checks++;
 assert.ok(/aria-selected="true"[^>]*>Publicate \(1\)/.test(h),'fila Publicate este selectată');checks++;}
{const h=mp(twoP,'draft');has(h,'Atelier verde','fila Ciorne');has(h,'În dezvoltare','fila Ciorne');has(h,'Remote / Online','fila Ciorne');lacks(h,'Proiect fără titlu','fila Ciorne nu arată publicatele');
 assert.ok(/aria-selected="true"[^>]*>Ciorne \(1\)/.test(h),'fila Ciorne este selectată');checks++;}
has(mp([proj()],'published'),'Nu ai proiecte publicate. Ai o ciornă în fila „Ciorne”','Publicate goală, cu ciorne');
has(mp([proj(),proj({id:'p3'})],'published'),'Ai 2 ciorne','Publicate goală, 2 ciorne');
has(mp([proj({status:'published'})],'draft'),'Nu ai ciorne. Proiectele noi și cele retrase','Ciorne goală');
{const h=mp([],'draft');has(h,'Nu ai încă proiecte','fără proiecte');has(h,'Publicate (0)','fără proiecte');has(h,'Ciorne (0)','fără proiecte');}
{const items=[...Array.from({length:15},(_,i)=>proj({id:'d'+i})),...Array.from({length:5},(_,i)=>proj({id:'q'+i,status:'published'}))];const h=mp(items,'published');has(h,'20 din 20 proiecte','limita include ambele categorii');has(h,'Ai atins limita','limită 20');assert.ok(/<button[^>]*disabled=""[^>]*>.*Creează un proiect/.test(h),'butonul de creare este dezactivat la 20');checks++;}
has(html(React.createElement(PP.MyProjectsView,{state:{status:'error',items:[],error:{code:'PGRST205',hint:'Aplică migrarea'}},tab:'draft',onTab:noop,onRetry:noop,nav:noop})),'Cod tehnic: PGRST205','eroare listă');
// Fila implicită și preferința după acțiuni
assert.equal(PP.initialProjectsTab(twoP,'X'),'published','implicit: Publicate dacă există');checks++;
assert.equal(PP.initialProjectsTab([proj()],'X'),'draft','implicit: Ciorne dacă nu există publicate');checks++;
assert.equal(PP.initialProjectsTab([],'X'),'draft');checks++;
PP.preferProjectsTab('X','draft');assert.equal(PP.initialProjectsTab(twoP,'X'),'draft','după salvarea unei ciorne / retragere: Ciorne');checks++;
assert.equal(PP.initialProjectsTab(twoP,'Y'),'published','preferința altui cont nu se aplică');checks++;
PP.preferProjectsTab('X','published');assert.equal(PP.initialProjectsTab([proj()],'X'),'published','după publicare: Publicate');checks++;
// Pagina proiectului: proprietar (ciornă)
{const h=page({project:proj(),priv:privP,owner:ownerCard},'A');
 for(const t of ['Secțiuni necompletate (9)','CIORNĂ, VIZIBILĂ DOAR ȚIE','Editează proiectul','Publică','Șterge ciorna','Date private (vizibile doar ție)','Nu am estimat încă','Necompletat','0 EUR','https://plan.example/secret','Proprietar (tu)','Investiție căutată: 25.000,5 EUR','Caută: Colegi · Investiție','Remote / Online'])has(h,t,'proprietar ciornă');
 lacks(h,'Retrage din publicare','ciorna nu are retragere');}
// Proprietar (publicat)
{const h=page({project:proj({status:'published',published_at:'2026-11-21T10:00:00Z'}),priv:privP,owner:ownerCard},'A');has(h,'Retrage din publicare','proprietar publicat');lacks(h,'Șterge ciorna','publicatul nu se șterge direct');has(h,'PROIECTUL TĂU · PUBLICAT','proprietar publicat');}
// Alt utilizator (publicat): fără date private, fără acțiuni
{const h=page({project:proj({status:'published'}),priv:null,owner:ownerCard},'B');
 for(const t of ['Atelier verde','Investiție căutată: 25.000,5 EUR','Ana Pop','Vezi profilul','https://signed/a','Deșeuri'])has(h,t,'alt utilizator');
 for(const t of ['Date private','plan.example','Editează proiectul','Publică','Șterge','Retrage','Nu am estimat încă','Investiție inițială','Venit lunar','@','Ciornă','Secțiuni necompletate'])lacks(h,t,'alt utilizator');}
{const h=page({project:proj({status:'published',looking_for:['colegi','parteneri'],investment_public:null}),priv:null,owner:ownerCard},'B');lacks(h,'Investiție','fără căutare de investiție: nu apare');has(h,'Caută: Colegi · Parteneri','fără investiție');}
{const h=page({project:proj({status:'published',looking_for:['investitie'],investment_public:null}),priv:null,owner:ownerCard},'B');has(h,'Investiție de stabilit','investiție fără sumă');}
// „Echipa caută”
{const h=page({project:proj({status:'published',sought_skills_public:['Design','Grădinărit'],sought_roles_public:['cofondator']}),priv:null,owner:ownerCard},'B');for(const t of ['Echipa caută','Design','Grădinărit','Cofondator'])has(h,t,'alt utilizator: echipa caută');lacks(h,'Păstrate doar pentru tine','alt utilizator');}
lacks(page({project:proj({status:'published',looking_for:['investitie'],sought_skills_public:[],sought_roles_public:[]}),priv:null,owner:ownerCard},'B'),'Echipa caută','fără copii publice: secțiunea lipsește');
{const h=page({project:proj({status:'published',looking_for:['investitie'],sought_skills_public:[],sought_roles_public:[]}),priv:{...privP,sought_skills:['Design'],sought_roles:['team_leader']},owner:ownerCard},'A');has(h,'Echipa caută','proprietar: valori păstrate');has(h,'Team leader','proprietar');has(h,'Păstrate doar pentru tine','proprietar: ascunse public');}
{const h=page({project:proj({sought_skills_public:[],sought_roles_public:[]}),priv:{...privP,sought_skills:['Design'],sought_roles:[]},owner:ownerCard},'A');has(h,'Devin vizibile celorlalți după publicare','ciornă cu valori');}
has(page({project:proj({status:'published'}),priv:{...privP,sought_skills:[],sought_roles:[]},owner:ownerCard},'A'),'Nu ai adăugat competențe sau roluri căutate','proprietar fără valori');
has(page(null,'B',{state:{status:'missing'}}),'nu există sau nu este publicat','ciornă străină / inexistentă');
{const h=page({project:proj(),priv:privP,owner:ownerCard},'A',{modal:'delete'});has(h,'Ștergi definitiv ciorna','confirmare ștergere');}
{const h=page({project:proj({status:'published'}),priv:privP,owner:ownerCard},'A',{modal:'unpublish'});has(h,'devine o ciornă privată','confirmare retragere');has(h,'Informațiile se păstrează','confirmare retragere');}
// Formular
const wiz=(initial,step=0)=>html(React.createElement(PP.ProjectWizard,{api:{},userId:'A',initial,nav:noop,notify:noop,startStep:step}));
const emptyForm={title:'',summary:'',industry:'',stage:'',city:'',is_remote:false,looking_for:[],...textCols,fin:{monthly_revenue:'',fixed_costs:'',variable_costs:'',initial_investment:'',investment_amount:'',monthly_growth_pct:'',unit_price:'',unit_cost:''},unknown:[],links:'',sought_skills:[],sought_roles:[],offer:{types:[],equity_pct:'',profit_pct:'',profit_months:'',interest_pct:'',loan_months:'',other_text:'',purpose:'',multiple_investors:false,min_contribution:'',terms_negotiable:false}};
{const init={id:null,updated_at:null,status:'draft',form:emptyForm};
 const s0=wiz(init,0);for(const t of ['PASUL 1 DIN 6','Dă formă ideii tale','Titlul proiectului','Descriere scurtă','Alege industria','Alege stadiul','Idee','În dezvoltare','Deja lansat','Oraș','Remote / Online','Salvează ciorna','Renunță','Continuă'])has(s0,t,'pas 1');
 lacks(s0,'Publică proiectul','publicarea doar la pasul 6');
 const s3=wiz(init,3);has(s3,'Datele financiare sunt private','pas 4');has(s3,'Investiție căutată (€)','pas 4');assert.equal((s3.match(/<span>Nu am estimat încă<\/span>/g)||[]).length,8,'8 bife');checks++;assert.equal((s3.match(/type="checkbox" checked=""/g)||[]).length,0,'„Nu am estimat încă” nebifat implicit');checks++;
 const s4=wiz(init,4);has(s4,'Linkuri către planul de afaceri','pas 5');has(s4,'vizibile doar ție, chiar și după publicare','pas 5');lacks(s4,'type="file"','fără încărcare de documente');
 const s5=wiz(init,5);for(const t of ['Ce caută proiectul?','Colegi','Parteneri','Investiție','Previzualizare','Publică proiectul','rămân private'])has(s5,t,'pas 6');
 for(const t of ['Marketplace','Vreau să vând'])lacks(s5,t,'fără bifa Marketplace');
 const inv=wiz({...init,form:{...emptyForm,looking_for:['investitie']}},5);has(inv,'Investiție de stabilit','pas 6 investiție fără sumă');
 const inv2=wiz({...init,form:{...emptyForm,looking_for:['investitie'],fin:{...emptyForm.fin,investment_amount:'5000'}}},5);has(inv2,'Investiție căutată: 5000 EUR','pas 6 investiție cu sumă');}
// Pasul 6: competențe și roluri căutate
{const init={id:null,updated_at:null,status:'draft'};
 const col=wiz({...init,form:{...emptyForm,looking_for:['colegi']}},5);
 for(const t of ['De cine are nevoie proiectul?','Opțional.','Competențe căutate (cel mult 10)','Roluri căutate','Cofondator','Membru al echipei','Manager de proiect','Team leader','Altă competență','Recomandare: adaugă cel puțin o competență sau un rol','Poți publica și fără ele'])has(col,t,'pas 6 cu Colegi');
 const inv=wiz({...init,form:{...emptyForm,looking_for:['investitie']}},5);lacks(inv,'De cine are nevoie proiectul?','fără Colegi/Parteneri: secțiunea ascunsă');lacks(inv,'Recomandare: adaugă','fără Colegi/Parteneri: fără recomandare');
 const kept=wiz({...init,form:{...emptyForm,looking_for:['investitie'],sought_skills:['Design'],sought_roles:['cofondator']}},5);has(kept,'sunt păstrate, dar nu sunt afișate public','valori păstrate, ascunse');has(kept,'Reapar dacă bifezi','valori păstrate, ascunse');lacks(kept,'Competențe căutate: Design','previzualizarea nu le arată');
 const full=wiz({...init,form:{...emptyForm,looking_for:['parteneri'],sought_skills:['Design','Grădinărit'],sought_roles:['manager_proiect']}},5);has(full,'Competențe căutate: Design · Grădinărit','previzualizare');has(full,'Roluri căutate: Manager de proiect','previzualizare');lacks(full,'Recomandare: adaugă','cu valori: fără recomandare');}
{const pub={id:'p1',updated_at:'t',status:'published',form:{...emptyForm,title:'T'}};const h=wiz(pub,0);has(h,'Editează proiectul publicat','editare publicat');has(h,'doar după ce confirmi actualizarea','editare publicat');has(h,'Salvează modificările','editare publicat');lacks(h,'Salvează ciorna','editare publicat');}
// Integrare: Creator vs Investitor
store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'creator'}));
has(view('projects',['creator']),'Se încarcă proiectele','Creator → Proiectele mele');
has(view('home',['creator']),'Proiectele mele','acasă: acces rapid');
store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'investor'}));
{const h=view('projects',['creator','investor']);has(h,'„Proiectele mele” fac parte din modul Creator','mod Investitor: explicație corectă');has(h,'Treci în modul Creator','mod Investitor: comutare');lacks(h,'în pregătire','mod Investitor: fără text învechit');}
{const h=view('projects',['investor']);has(h,'activează rolul Creator pe același cont','doar Investitor: explicație');has(h,'Activează rolul Creator','doar Investitor: activare');lacks(h,'în pregătire','doar Investitor: fără text învechit');}
store.delete('buildit-real-mode');

// ---------------------------------------------------------------------------
{const h=html(React.createElement(PeopleView,{filters:{skill:'',role:'',minHours:'',includeUnknown:false},onFilters:noop,onReset:noop,filterError:null,active:false,status:'ready',error:null,people:[],hasMore:false,more:'idle',onMore:noop,onRetry:noop,onOpen:noop}));
 lacks(h,'<datalist','oameni: fără datalist');has(h,'aria-label="Sugestii: Competență"','oameni: aceeași componentă');has(h,'>Coordonare de echipă<','oameni: sugestii');}
// Descoperă proiecte (date simulate)
await build({entryPoints:['src/real/DiscoverProjects.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'tests/.render-discover-projects.mjs'});
const DP=await import('./.render-discover-projects.mjs');
const dflt=()=>({search:'',looking:[],industry:'',stage:'',city:'',includeRemote:true,matchMe:false,soughtSkill:'',soughtRole:''});
const card=(extra={})=>({id:'x1',title:'Cafenea de cartier',summary:'Cafenea cu specific local.',industry:'Retail',stage:'idee',city:'Cluj',is_remote:false,looking_for:['colegi'],investment_public:null,published_at:'2026-11-20T10:00:00Z',owner_id:'o1',owner_name:'Flavia Dev',owner_avatar_path:'o1/avatar.jpg',ownerAvatarUrl:'https://signed/o1',sought_skills:[],sought_roles:[],...extra});
const dv=(role,extra={})=>html(React.createElement(DP.ProjectsDiscoverView,{role,filters:dflt(role),onFilters:noop,onReset:noop,atDefaults:true,status:'ready',error:null,items:[],hasMore:false,more:'idle',onMore:noop,onRetry:noop,onOpen:noop,nav:noop,onShowAll:noop,...extra}));
const NO_ACT=['Sunt interesat','Invită','Mesaj','Like','Trimite','swipe-actions','plan_links','secret','Venit','Costuri','@'];
{const h=dv('creator',{items:[card(),card({id:'x2',title:'Platformă',looking_for:['investitie','colegi'],investment_public:50000,is_remote:true,city:''}),card({id:'x3',title:'Atelier',looking_for:['investitie'],investment_public:null}),card({id:'x4',title:'Grădină',looking_for:['investitie'],investment_public:0})]});
 for(const t of ['MATCH · ÎNTRE CREATORI','Descoperă proiecte','Nu ai nevoie de un proiect propriu','Caută în titlu și descriere','Ce caută proiectul','Industrie','Stadiu','Oraș','Cafenea de cartier','Cafenea cu specific local.','Idee','Retail','Cluj','Caută: Colegi','Investiție căutată: 50.000 EUR','Investiție de stabilit','Investiție căutată: 0 EUR','Remote / Online','Flavia Dev','https://signed/o1','Publicat la','Vezi proiectul','4 proiecte','Ciornele și datele financiare private nu sunt afișate'])has(h,t,'creator: listă');
 for(const t of NO_ACT)lacks(h,t,'creator: fără acțiuni nefuncționale / date private');
 lacks(h,'Investiție totală căutată','creator: fără plafon');
 assert.equal((h.match(/Investiție căutată|Investiție de stabilit/g)||[]).length,3,'investiția apare doar la proiectele care caută investiție');checks++;}
{const h=dv('investor',{items:[card({looking_for:['investitie'],investment_public:9000})]});
 for(const t of ['PROIECTE PUBLICATE','Descoperă','Toate proiectele publicate','Match → Oportunități','Vezi oportunitățile','Investiție căutată: 9000'.replace('9000','9.000')])has(h,t,'investitor');
 // Etapa 8: filtrele pentru investiție sunt doar în Oportunități (fără dublare).
 for(const t of ['Investiție totală căutată','Include și proiectele cu','aria-pressed="true" class="active">Investiție'])lacks(h,t,'investitor: fără filtre de investiție în Descoperă');
 lacks(h,'MATCH · ÎNTRE CREATORI','investitor');}
has(dv('creator',{filters:{...dflt('creator'),city:'Cluj'},atDefaults:false,items:[card()]}),'Include și proiectele Remote / Online','Remote doar cu oraș');
lacks(dv('creator',{items:[card()]}),'Include și proiectele Remote','Remote ascuns fără oraș');
has(dv('creator',{status:'loading'}),'Se caută proiecte','încărcare');
{const h=dv('creator',{status:'error',error:{code:'PGRST202',hint:'Aplică migrarea'}});has(h,'Cod tehnic: PGRST202','eroare');has(h,'Încearcă din nou','eroare');}
{const h=dv('creator');has(h,'Încă nu există proiecte publicate de alți utilizatori','creator gol');has(h,'Mergi la Proiecte','creator gol');lacks(h,'Cafenea','fără proiecte fictive');}
{const h=dv('investor');has(h,'Încă nu există proiecte publicate de alți utilizatori','investitor gol (implicit)');lacks(h,'Mergi la Proiecte','investitor gol');}
{const h=dv('creator',{filters:{...dflt('creator'),search:'zzz'},atDefaults:false});has(h,'Niciun proiect nu corespunde filtrelor','fără rezultate');has(h,'Resetează filtrele','fără rezultate');}
has(dv('creator',{items:[card()],hasMore:true}),'Arată mai multe','paginare');
// Competențe și roluri căutate + „Potrivite cu profilul meu”
const prof={skills:['marketing',' GRADINARIT '],roles:['cofondator']};
{const h=dv('creator',{profile:prof,items:[card({sought_skills:['Marketing','Grădinărit','Design','Vânzări','Finanțe'],sought_roles:['cofondator','team_leader']}),card({id:'x2',title:'Fără comun',sought_skills:['Design'],sought_roles:['membru_echipa']})]});
 for(const t of ['Potrivite cu profilul meu','cel puțin o competență sau un rol din profilul tău','marketing,  GRADINARIT , Cofondator','Majusculele, diacriticele și spațiile de la capete nu contează','Se aplică împreună cu celelalte filtre','Nu este o evaluare a compatibilității','Competență căutată','Rol căutat','Competențe căutate:','+2','Roluri căutate: Cofondator · Team leader','Comun cu profilul tău: Marketing · Grădinărit · Cofondator'])has(h,t,'creator cu profil');
 assert.equal((h.match(/Comun cu profilul tău/g)||[]).length,1,'insigna doar unde există ceva comun');checks++;
 for(const t of ['Se potrivește cu tine','scor','compatibil cu'])lacks(h,t,'fără formulări de evaluare');
 lacks(h,'>Filtre (','fără filtre active: fără număr');lacks(h,'Resetează filtrele','fără filtre active: fără resetare');}
{const h=dv('creator',{profile:{skills:[],roles:[]},items:[card()]});has(h,'adaugă în profil cel puțin o competență sau un rol dorit','profil gol: explicație');has(h,'Completează profilul','profil gol: link');lacks(h,'type="checkbox"','profil gol: fără comutator nefuncțional');}
{const h=dv('creator',{profile:prof,filters:{...dflt('creator'),matchMe:true},atDefaults:false});has(h,'Niciun proiect publicat nu caută o competență sau un rol din profilul tău.','potrivire fără rezultate');has(h,'Dezactivează „Potrivite cu profilul meu”','potrivire fără rezultate');has(h,'Editează profilul','potrivire fără rezultate');has(h,'Filtre (1 activ)','număr filtre');has(h,'Resetează filtrele','resetare vizibilă');}
{const h=dv('creator',{profile:prof,filters:{...dflt('creator'),matchMe:true,industry:'Retail',soughtRole:'cofondator'},atDefaults:false});has(h,'și, în același timp, nu corespunde celorlalte filtre alese','potrivire + alte filtre');has(h,'Filtre (3 active)','număr filtre');}
{const h=dv('investor',{profile:prof,items:[card({looking_for:['investitie','colegi'],sought_skills:['Marketing'],sought_roles:['cofondator']})]});lacks(h,'Potrivite cu profilul meu','investitor: fără potrivire');lacks(h,'Competență căutată','investitor: fără filtru');lacks(h,'Rol căutat','investitor: fără filtru');lacks(h,'Comun cu profilul tău','investitor: fără insignă');has(h,'Competențe căutate:','investitor vede ce caută proiectul');}
// Sugestii de competență: butoane (nu <datalist>, invizibil pe iPhone), câmp liber păstrat
{const h=dv('creator',{profile:prof,filters:{...dflt('creator'),soughtSkill:' design '},atDefaults:false,items:[card()]});
 lacks(h,'<datalist','fără datalist');has(h,'aria-label="Sugestii: Competență căutată"','grup de sugestii');
 for(const t of ['>Marketing<','>Vânzări<','>Design<','>Programare<','>Finanțe<','>Coordonare de echipă<','Atinge o sugestie sau scrie altă competență'])has(h,t,'sugestii proiecte');
 assert.ok(/aria-pressed="true" class="active">Design</.test(h),'sugestia echivalentă textului scris este marcată');checks++;
 assert.ok(/value=" design "/.test(h),'textul scris rămâne neschimbat');checks++;}
{const h=dv('creator',{profile:prof,filters:{...dflt('creator'),soughtSkill:'Juridic'},atDefaults:false,items:[card()]});assert.ok(!/aria-pressed="true" class="active">(Marketing|Design|Vânzări|Programare|Finanțe|Coordonare)/.test(h),'competență proprie: nicio sugestie marcată');checks++;}
// Integrare: comutatorul din Match (Creator) și „Descoperă” (Investitor)
store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'creator'}));
{const h=view('match',['creator']);has(h,'aria-label="Ce descoperi"','comutator Oameni · Proiecte');has(h,'>Oameni<','comutator');has(h,'>Proiecte<','comutator');has(h,'Descoperă oameni','implicit: Oameni');}
{const h=view('explore',['creator']);has(h,'se descoperă din Match → Proiecte','Creator pe ruta explore');}
store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'investor'}));
{const h=view('explore',['investor']);has(h,'Se caută proiecte','Investitor → Descoperă');lacks(h,'Explorarea proiectelor reale este în pregătire','Investitor → Descoperă');}
{const h=view('home',['investor']);has(h,'Descoperă proiecte','acasă investitor');}
store.delete('buildit-real-mode');

// Etapa 6 · Găsește colaboratori pentru proiectul tău
{
 const needs={id:'p1',title:'Atelier verde',skills:['Marketing digital','Design'],roles:['cofondator']};
 const choice=(extra={})=>({state:'ready',options:[needs,{id:'p2',title:'Cafenea',skills:[],roles:[]}],value:null,onChange:noop,onRetry:noop,onMyProjects:noop,...extra});
 const person={id:'f',display_name:'Filip Pop',avatar_path:null,bio:'',city:'Iași',skills:['DESIGN','Programare'],desired_roles:['membru_echipa'],weekly_hours:null,wants_to_develop:false,created_at:'x'};
 let h=pv({people:[person]});lacks(h,'Găsește oameni pentru','fără proiecte: selector ascuns');lacks(h,'Comun cu proiectul','fără proiect: fără motiv');
 h=pv({choice:choice({state:'none'})});lacks(h,'Găsește oameni pentru','Creator fără proiecte: neschimbat');lacks(h,'publică un proiect','Creator fără proiecte: fără notă');
 h=pv({choice:choice({state:'ineligible'})});has(h,'Pentru a găsi colaboratori, publică un proiect care caută Colegi sau Parteneri.','proiecte neeligibile: notă');has(h,'Mergi la Proiectele mele','proiecte neeligibile: link');lacks(h,'<select><option value="">Toți creatorii','proiecte neeligibile: fără selector');
 h=pv({choice:choice()});has(h,'Găsește oameni pentru','selector');has(h,'Toți creatorii','selector: prima opțiune');has(h,'>Atelier verde</option>','selector: proiect');has(h,'Alege un proiect publicat','selector: explicație');
 assert.ok(h.indexOf('Găsește oameni pentru')<h.indexOf('people-filters'),'selectorul este deasupra filtrelor');checks++;
 h=pv({choice:choice({value:'p1'}),project:needs,people:[person]});
 has(h,'Proiectul caută:','rezumat');has(h,'Marketing digital, Design · Cofondator','rezumat: valori');has(h,'Descoperă persoane care au cel puțin o competență sau un rol în comun cu proiectul tău.','explicație (text nou)');lacks(h,'majusculele, diacriticele','explicație: fără detalii tehnice');
 has(h,'Comun cu proiectul «Atelier verde»: DESIGN','motiv pe card');has(h,'pentru proiectul «Atelier verde»','rezumat rezultate');lacks(h,'scor','fără scor');lacks(h,'Match realizat','fără „match realizat”');
 for(const w of NO_ACTIONS)lacks(h,w,'colaboratori: fără acțiuni de etapa 7');
 h=pv({choice:choice({value:'p1'}),project:needs,active:true,filters:{...emptyF,role:'cofondator'}});has(h,'Nicio persoană nu se potrivește cu proiectul «Atelier verde» și, în același timp, cu filtrele alese.','gol + filtre');has(h,'Resetează filtrele','gol + filtre: resetare');
 h=pv({choice:choice({value:'p1'}),project:needs});has(h,'Nicio persoană nu are încă o competență sau un rol dorit căutat de proiectul «Atelier verde».','gol fără filtre');has(h,'Vezi toți creatorii','gol fără filtre: toți creatorii');
 h=pv({choice:choice({value:'p2'}),project:{id:'p2',title:'Cafenea',skills:[],roles:[]},onEditProject:noop});has(h,'Proiectul «Cafenea» nu are competențe sau roluri căutate.','proiect fără valori');has(h,'Adaugă ce caută proiectul','proiect fără valori: link');lacks(h,'Proiectul caută:','proiect fără valori: fără rezumat gol');
 h=pv({choice:choice(),notice:'Proiectul «Atelier verde» nu mai este publicat sau nu mai caută colegi ori parteneri. Am revenit la toți creatorii.'});has(h,'Am revenit la toți creatorii','proiect devenit neeligibil: explicație');
 h=pv({choice:choice({state:'error'})});has(h,'Proiectele tale nu au putut fi încărcate','proiecte: eroare');
 h=pv({people:[person]});has(h,'Actualizează lista','listă: reîmprospătare');h=pv({status:'loading'});lacks(h,'Actualizează lista','în încărcare: fără reîmprospătare');
 h=dv('creator');has(h,'Actualizează lista','proiecte: reîmprospătare');
 // Pagina proiectului: butonul apare doar când căutarea poate da rezultate.
 const pub=extra=>({project:proj({status:'published',looking_for:['colegi'],sought_skills_public:['Design'],sought_roles_public:[],...extra}),priv:privP,owner:ownerCard});
 h=page(pub(),'A',{onFind:noop});has(h,'Găsește colaboratori','proiect eligibil: buton');has(h,'Le poți invita din profilul lor.','proiect eligibil: explicație');
 h=page(pub(),'A');lacks(h,'Găsește colaboratori','mod Investitor: fără buton');
 h=page(pub(),'B',{onFind:noop});lacks(h,'Găsește colaboratori','proiectul altcuiva: fără buton');lacks(h,'ca să poți găsi colaboratori','proiectul altcuiva: fără explicații');
 h=page(pub({sought_skills_public:[],sought_roles_public:[]}),'A',{onFind:noop});has(h,'Adaugă competențe sau roluri căutate ca să poți găsi colaboratori.','fără valori: explicație');lacks(h,'>Găsește colaboratori','fără valori: fără buton');
 lacks(h,'Nu ai adăugat competențe sau roluri căutate','fără valori: fără mesaj dublat');
 h=page(pub({status:'draft'}),'A',{onFind:noop});has(h,'Publică proiectul ca să poți găsi colaboratori.','ciornă: explicație');lacks(h,'>Găsește colaboratori','ciornă: fără buton');
 h=page(pub({looking_for:['investitie'],sought_skills_public:[]}),'A',{onFind:noop});lacks(h,'colaboratori','doar investiție: nimic nou');
}

// Etapa 7 · Cereri de colaborare și Match (date simulate)
await build({entryPoints:['src/real/Requests.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'tests/.render-collab.mjs'});
{
 const C=await import('./.render-collab.mjs');
 const ctx={api:{},refresh:async()=>{},notify:noop,onMatch:noop};
 const req=(x={})=>({id:'r1',domain:'colaborare',is_owner:true,project_id:'p1',project_title:'Atelier verde',project_available:true,kind:'solicitare',incoming:true,other_id:'m',other_name:'Maria Pop',other_avatar_path:null,message:'Aș vrea să ajut la marketing.',status:'in_asteptare',close_reason:null,created_at:'2026-12-10T10:00:00Z',responded_at:null,retry_after:null,...x});
 const mt=(x={})=>({id:'m1',domain:'colaborare',project_id:'p1',project_title:'Atelier verde',project_available:true,is_owner:true,other_id:'m',other_name:'Maria Pop',other_avatar_path:null,via:'acceptare',first_matched_at:'2026-12-11T10:00:00Z',matched_at:'2026-12-11T10:00:00Z',ended_at:null,ended_by_me:null,retry_after:null,other_email:null,other_link:null,...x});
 const rv=(data,tab,extra={})=>html(React.createElement(C.RequestsView,{state:{data,status:'ready'},tab,setTab:noop,ctx,nav:noop,...extra}));
 let h=rv({requests:[req()],matches:[]},'received');
 has(h,'Primite (1)','număr cereri primite');has(h,'Vrea să se alăture','tip cerere');has(h,'Aș vrea să ajut la marketing.','mesaj');has(h,'Acceptă','acceptare');has(h,'Refuză','refuz');has(h,'«Atelier verde»','proiect');lacks(h,'@','fără email în cereri');
 h=rv({requests:[req({kind:'invitatie'})],matches:[]},'received');has(h,'Te invită în proiect','invitație primită');
 h=rv({requests:[req({other_avatar_url:'https://signed/m'})],matches:[mt({other_avatar_url:'https://signed/m'})]},'received');has(h,'src="https://signed/m"','fotografie în Cereri');has(h,'aria-label="Vezi profilul lui Maria Pop"','numele deschide profilul');
 h=rv({requests:[req()],matches:[]},'received');lacks(h,'<img','fără fotografie: inițiale');has(h,'MP','inițiale');
 h=rv({requests:[req({status:'retrasa'})],matches:[]},'received');lacks(h,'Ultimele 30 de zile','retrasă primită: ascunsă, fără istoric gol');lacks(h,'Aș vrea să ajut','retrasă primită: fără mesaj');
 h=rv({requests:[],matches:[]},'received');has(h,'Nu ai cereri primite în așteptare','primite: gol');lacks(h,'Ultimele 30 de zile','fără istoric gol');lacks(h,'Primite (','primite: fără număr la zero');
 h=rv({requests:[req({incoming:false,kind:'solicitare'})],matches:[]},'sent');has(h,'Retrage cererea','trimise: retragere');has(h,'Solicitare de alăturare','trimise: tip');lacks(h,'Acceptă','trimise: fără acceptare');
 h=rv({requests:[req({incoming:false,status:'refuzata',responded_at:'2026-12-12T10:00:00Z',retry_after:'2027-01-11T10:00:00Z'})],matches:[]},'sent');has(h,'Ultimele 30 de zile','istoric');has(h,'o poți trimite din nou după 11 ianuarie 2027','refuz: data retrimiterii');lacks(h,'Retrage cererea','refuzată: fără retragere');
 h=rv({requests:[req({incoming:false,status:'inchisa',close_reason:'proiect_indisponibil',project_available:false})],matches:[]},'sent');has(h,'Închisă automat: proiectul nu mai este disponibil','închidere automată');has(h,'indisponibil','proiect indisponibil');
 h=rv({requests:[],matches:[mt()]},'matches');has(h,'Match-uri (1)','număr Match-uri');has(h,'Match activ','Match activ');has(h,'Maria Pop nu a ales să își afișeze datele de contact după Match.','contact ascuns');has(h,'Încheie conexiunea','încheiere');lacks(h,'mailto:','fără email');
 h=rv({requests:[],matches:[mt({other_email:'maria@test.invalid',other_link:'https://maria.example'})]},'matches');has(h,'mailto:maria@test.invalid','email cu acord');has(h,'https://maria.example','link cu acord');lacks(h,'nu a ales să își afișeze','fără notă când contactul există');
 h=rv({requests:[],matches:[mt({ended_at:'2026-12-12T10:00:00Z',ended_by_me:false,retry_after:'2027-01-11T10:00:00Z'})]},'matches');has(h,'Conexiuni încheiate','istoric Match');has(h,'Încheiată de Maria Pop','încheiat de celălalt');has(h,'după 11 ianuarie 2027','30 de zile după încheiere');lacks(h,'>Încheie conexiunea<','încheiat: fără buton');has(h,'Nu ai încă niciun Match','fără Match activ');
 has(rv(null,'received',{state:{data:null,status:'loading'}}),'Se încarcă cererile','încărcare');
 has(rv(null,'received',{state:{data:null,status:'error',error:'Aplică în Supabase migrarea 20261220000000_collab_requests.sql.'}}),'20261220000000_collab_requests.sql','migrare lipsă');
 h=html(React.createElement(C.MatchModal,{notice:{project:'Atelier verde',other:'Maria Pop'},close:noop,open:noop}));has(h,'Match realizat!','confirmare Match');has(h,'Maria Pop','confirmare Match');has(h,'Vizibilitate după Match','confirmare: contact');
 // Profilul unei persoane: „Invită în proiect”
 const own=[proj({id:'p1',status:'published',looking_for:['colegi']}),proj({id:'p2',title:'Cafenea',status:'published',looking_for:['colegi']}),proj({id:'p3',title:'Ciornă',status:'draft'})];
 const pc=(x={})=>html(React.createElement(C.PersonCollab,{person:{id:'m',name:'Maria Pop',canJoin:true},data:{requests:[],matches:[]},ownProjects:own,preselect:null,ctx,nav:noop,...x}));
 h=pc();has(h,'Invită în proiect','invitație disponibilă');
 h=pc({person:{id:'m',name:'Maria Pop',canJoin:false}});has(h,'nu poate primi invitații','persoană fără „mă alătur”');lacks(h,'>Invită în proiect','fără buton');
 h=pc({ownProjects:[own[2]]});has(h,'ai nevoie de un proiect publicat care caută Colegi sau Parteneri','fără proiect eligibil');
 h=pc({data:{requests:[req({kind:'invitatie',incoming:false})],matches:[]}});has(h,'cerere trimisă, în așteptare','stare: trimisă');
 h=pc({data:{requests:[],matches:[mt()]}});has(h,'aveți un Match activ','stare: Match');
 h=html(React.createElement(C.InviteDialog,{person:{id:'m',name:'Maria Pop',canJoin:true},projects:own.slice(0,2),data:{requests:[],matches:[]},preselect:'p2',ctx,close:noop}));
 assert.ok(/<option value="p2" selected="">Cafenea<\/option>/.test(h),'proiectul din „Găsește colaboratori” este preselectat');checks++;has(h,'0/500','contor mesaj');has(h,'Trimite invitația','buton');
 h=html(React.createElement(C.InviteDialog,{person:{id:'m',name:'Maria Pop',canJoin:true},projects:own.slice(0,2),data:{requests:[req()],matches:[]},preselect:null,ctx,close:noop}));has(h,'Invitația va crea imediat un Match','interes reciproc anunțat');has(h,'Invită și fă Match','buton reciproc');
 // Pagina proiectului altcuiva
 const other=proj({owner_id:'O',status:'published',looking_for:['colegi']});
 const jp=(data,x={})=>html(React.createElement(C.JoinProject,{project:other,owner:'Olga',data,wantsToJoin:true,userId:'A',ctx,nav:noop,profileChanged:async()=>{},...x}));
 const r=x=>req({other_id:'O',other_name:'Olga',...x});
 has(jp({requests:[],matches:[]}),'Vreau să mă alătur','fără cerere');
 has(jp({requests:[],matches:[]},{wantsToJoin:false}),'Vreau să mă alătur','fără opțiune: butonul rămâne (cu confirmare)');
 h=jp({requests:[r({incoming:false})],matches:[]});has(h,'Ai trimis o solicitare','solicitare trimisă');lacks(h,'>Vreau să mă alătur','fără dublură');
 h=jp({requests:[r({kind:'invitatie',incoming:true})],matches:[]});has(h,'Olga te invită în acest proiect','invitație primită');has(h,'Acceptă','acceptare din pagină');
 h=jp({requests:[],matches:[{...mt(),other_id:'O',is_owner:false}]});has(h,'Aveți un Match pentru acest proiect','Match');
 h=jp({requests:[r({incoming:false,status:'refuzata',retry_after:'2999-01-01T00:00:00Z'})],matches:[]});has(h,'Poți trimite o solicitare nouă după','refuz: 30 de zile');lacks(h,'>Vreau să mă alătur','refuz: fără buton');
 assert.equal(html(React.createElement(C.JoinProject,{project:proj({owner_id:'O',status:'published',looking_for:['investitie']}),owner:'Olga',data:null,wantsToJoin:true,userId:'A',ctx,nav:noop,profileChanged:async()=>{}})),'','doar investiție: fără alăturare');checks++;
 h=html(React.createElement(C.OwnProjectRequests,{project:proj({id:'p1'}),data:{requests:[req()],matches:[mt()]},nav:noop}));has(h,'1 cerere primită în așteptare','proiect propriu: cereri');has(h,'1 Match activ','proiect propriu: Match');
 // Profil public cu acțiuni (Creator) și fără (Investitor)
 const person={id:'m',display_name:'Maria Pop',avatar_path:null,bio:'',city:'',company:'',industries:'',objectives:'',wants_to_develop:false,wants_to_join:true,skills:[],desired_roles:[],weekly_hours:null,roles:['creator']};
 h=html(React.createElement(PersonProfileView,{state:{status:'ready',person},onRetry:noop,back:noop,actions:()=>React.createElement('p',null,'ACȚIUNI')}));has(h,'ACȚIUNI','profil: acțiuni');lacks(h,'etapă ulterioară','profil: fără nota veche');
 // Integrare: fila „Cereri” în Match (Creator)
 store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'creator'}));
 h=view('match',['creator']);has(h,'>Cereri<','fila Cereri');has(h,'>Oameni<','fila Oameni');
 h=view('settings',['creator']);has(h,'apar doar persoanelor cu care ai un Match activ','setări: contact după Match');lacks(h,'vor fi aplicate când Match-ul','setări: text vechi');
 h=view('home',['creator']);has(h,'Cereri și Match-uri','acasă: acces rapid');
 store.delete('buildit-real-mode');
}
// Etapa 8 · Investitori (date simulate)
await build({entryPoints:['src/real/Invest.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'tests/.render-invest.mjs'});
{
 const I=await import('./.render-invest.mjs');
 const C=await import('./.render-collab.mjs');
 const emptyOffer={types:[],equity_pct:'',profit_pct:'',profit_months:'',interest_pct:'',loan_months:'',other_text:'',purpose:'',multiple_investors:false,min_contribution:'',terms_negotiable:false};
 const offer={types:['participatie','rambursare'],equity_pct:10,profit_pct:null,profit_months:null,interest_pct:8,loan_months:36,other_text:'',purpose:'Utilaje pentru atelier.',multiple_investors:true,min_contribution:5000,terms_negotiable:true};
 const ctx={api:{},refresh:async()=>{},notify:noop,onMatch:noop};
 const saved={list:[],toggle:async()=>{},refresh:async()=>{}};
 // Pasul 6: câmpurile ofertei sunt contextuale
 {const h=html(React.createElement(I.OfferFields,{form:emptyOffer,onChange:noop}));
  for(const t of ['Ce oferi investitorilor?','Participație în companie','Procent din profit','Rambursare cu dobândă','Negociabil','Altă formă de colaborare','Destinația investiției','Accept mai mulți investitori'])has(h,t,'ofertă goală');
  for(const t of ['Participație oferită','Dobândă anuală','Contribuția minimă','Condițiile sunt negociabile','Pe card:'])lacks(h,t,'ofertă goală: câmpuri doar pentru variantele alese');}
 {const h=html(React.createElement(I.OfferFields,{form:{...emptyOffer,types:['participatie','rambursare'],equity_pct:'10',interest_pct:'8',loan_months:'36',multiple_investors:true},onChange:noop}));
  for(const t of ['Participație oferită','Dobândă anuală','Rambursare în','Contribuția minimă (opțional)','Condițiile sunt negociabile','Pe card:','Participație 10% · Rambursare 8%'])has(h,t,'ofertă completată');lacks(h,'Procent din profit</span><span class="input-suffix"','profit nebifat');}
 lacks(html(React.createElement(I.OfferFields,{form:{...emptyOffer,types:['negociabil']},onChange:noop})),'Condițiile sunt negociabile','„Negociabil” ales: fără bifa separată');
 {const wizI=html(React.createElement(PP.ProjectWizard,{api:{},userId:'A',initial:{id:null,updated_at:null,status:'draft',form:{...emptyForm,looking_for:['investitie']}},nav:noop,notify:noop,startStep:5}));has(wizI,'Ce oferi investitorilor?','pas 6: ofertă cu Investiție');has(wizI,'Oferta: Oferta nu este precizată încă','previzualizare ofertă');
  lacks(html(React.createElement(PP.ProjectWizard,{api:{},userId:'A',initial:{id:null,updated_at:null,status:'draft',form:{...emptyForm,looking_for:['colegi']}},nav:noop,notify:noop,startStep:5})),'Ce oferi investitorilor?','pas 6: fără Investiție, fără ofertă');}
 // Pagina proiectului: oferta detaliată, vizibilă tuturor; îndemn pentru proprietar fără ofertă
 {const h=page({project:proj({status:'published'}),priv:null,owner:ownerCard,offer},'B');for(const t of ['Oferta pentru investitori','Participație în companie: 10%','Rambursare cu dobândă: 8% pe an, în 36 luni','Condițiile sunt negociabile.','Utilaje pentru atelier.','Acceptă mai mulți investitori · contribuție minimă 5.000 EUR','nu reprezintă o obligație contractuală'])has(h,t,'ofertă publică');lacks(h,'Editează oferta','alt utilizator: fără editare');}
 has(page({project:proj({status:'published'}),priv:null,owner:ownerCard,offer:null},'B'),'Oferta nu este precizată încă','proiect vechi fără ofertă');
 {const h=page({project:proj({status:'published'}),priv:privP,owner:ownerCard,offer:null},'A');has(h,'oferta pentru investitori nu este completată','proprietar fără ofertă');has(h,'Completează oferta','proprietar: îndemn');}
 lacks(page({project:proj({status:'published',looking_for:['colegi']}),priv:null,owner:ownerCard,offer},'B'),'Oferta pentru investitori','fără Investiție: oferta nu apare');
 // Oportunități
 const opp=(x={})=>({id:'o1',title:'Livada nouă',summary:'Pomi fructiferi.',industry:'Agricultură',stage:'idee',city:'Iași',is_remote:false,looking_for:['investitie'],investment_public:40000,published_at:'2026-12-10T10:00:00Z',owner_id:'c1',owner_name:'Corina',owner_avatar_path:null,offer,saved:false,...x});
 const dOpp={search:'',industry:'',stage:'',city:'',includeRemote:true,minAmount:'',maxAmount:'',includeUnknown:false,offerTypes:[]};
 const ov=(extra={})=>html(React.createElement(I.OpportunitiesView,{filters:dOpp,onFilters:noop,onReset:noop,filterError:null,atDefaults:true,status:'ready',error:null,items:[],hasMore:false,more:'idle',onMore:noop,onRetry:noop,onOpen:noop,data:null,saved,ctx,...extra}));
 {const h=ov({items:[opp(),opp({id:'o2',title:'Fără ofertă',offer:null,investment_public:null})]});
  for(const t of ['Oportunități','MATCH · INVESTITOR','Investiția totală căutată de proiect (EUR)','De la','Până la','Tipul ofertei','Livada nouă','Investiție căutată: 40.000 EUR','Oferta: Participație 10% · Rambursare 8% · condiții negociabile','Oferta: Oferta nu este precizată încă','Investiție de stabilit','aria-label="Salvează proiectul"','2 oportunități','nu reprezintă o obligație contractuală'])has(h,t,'oportunități');
  for(const t of ['Buget','buget minim','@','Investitori interesați'])lacks(h,t,'oportunități: fără date private sau contoare publice');}
 has(ov(),'Niciun proiect publicat nu caută investiție momentan','oportunități goale');
 has(ov({filters:{...dOpp,minAmount:'100'},atDefaults:false}),'Include și proiectele cu „Investiție de stabilit”','opțiunea apare doar cu sumă');lacks(ov(),'Include și proiectele cu','fără sumă: opțiune ascunsă');
 has(ov({status:'error',missing:true}),'20261229000000_investor_connections.sql','migrare lipsă');
 has(ov({items:[opp()],data:{requests:[{id:'i',domain:'investitie',is_owner:false,project_id:'o1',other_id:'c1',kind:'interes',incoming:false,status:'in_asteptare'}],matches:[]}}),'Interes trimis','starea pe card');
 // Salvate
 {const h=html(React.createElement(I.SavedProjects,{saved:{...saved,list:[{project_id:'o1',saved_at:'2026-12-11T00:00:00Z',available:true,card:opp({saved:true})},{project_id:'gone',saved_at:'2026-12-11T00:00:00Z',available:false,card:null}]},open:noop,data:null,notify:noop}));
  for(const t of ['MATCH · INVESTITOR','Lista ta privată','Livada nouă','Proiect indisponibil','Elimină din salvate','aria-pressed="true"','2 proiecte salvate'])has(h,t,'salvate');}
 has(html(React.createElement(I.SavedProjects,{saved,open:noop,data:null,notify:noop})),'Nu ai proiecte salvate','salvate goale');
 // Pagina proiectului (Investitor)
 {const pp=proj({status:'published',owner_id:'C'});
  const iv=(data,extra={})=>html(React.createElement(I.InvestProject,{project:pp,owner:'Corina',data,saved,ctx,nav:noop,...extra}));
  {const h=iv({requests:[],matches:[]});has(h,'Sunt interesat','investitor: interes');has(h,'Salvează proiectul','investitor: salvare');has(h,'Nu reprezintă o investiție','sensul Match-ului');}
  has(iv({requests:[{id:'i',domain:'investitie',project_id:'p1',other_id:'C',kind:'interes',incoming:false,status:'in_asteptare',created_at:'2026-12-12T00:00:00Z'}],matches:[]}),'Aștepți răspunsul lui Corina','interes trimis');
  has(iv({requests:[{id:'i',domain:'investitie',project_id:'p1',other_id:'C',kind:'propunere',incoming:true,status:'in_asteptare',message:'Salut!',created_at:'2026-12-12T00:00:00Z'}],matches:[]}),'Acceptă propunerea','propunere primită');
  has(iv({requests:[],matches:[],investMissing:true}),'20261229000000_investor_connections.sql','migrare lipsă');
  lacks(html(React.createElement(I.InvestProject,{project:proj({status:'published',owner_id:'C',looking_for:['colegi']}),owner:'Corina',data:{requests:[],matches:[]},saved,ctx,nav:noop})),'Sunt interesat','fără Investiție: fără interes');}
 // E7: doar proprietarul vede numărul investitorilor interesați
 {const d={requests:[{id:'i1',domain:'investitie',is_owner:true,project_id:'p1',kind:'interes',incoming:true,status:'in_asteptare'},{id:'i2',domain:'investitie',is_owner:true,project_id:'p1',kind:'interes',incoming:true,status:'in_asteptare'}],matches:[]};
  has(html(React.createElement(I.OwnInvestInterest,{project:proj({status:'published'}),data:d,nav:noop})),'2 investitori interesați (vizibil doar ție)','E7');
  has(html(React.createElement(C.OwnProjectRequests,{project:proj({status:'published'}),data:{...d,requests:[...d.requests,{id:'c',domain:'colaborare',project_id:'p1',incoming:true,status:'in_asteptare'}]},nav:noop})),'1 cerere primită','colaborările numărate separat');}
 // Investitori (Creator) și „Propune proiectul”
 {const iv=(extra={})=>html(React.createElement(I.InvestorsView,{filters:{search:'',industry:'',city:''},onFilters:noop,onReset:noop,atDefaults:true,status:'ready',error:null,items:[],hasMore:false,more:'idle',onMore:noop,onRetry:noop,onOpen:noop,...extra}));
  const h=iv({items:[{id:'v1',display_name:'Vlad Investitor',avatar_path:null,bio:'Agricultură.',city:'Iași',company:'Fond',industries:'Agricultură',objectives:'Proiecte locale',created_at:''}]});
  for(const t of ['Prezintă-ți','Vlad Investitor','Fond · Iași','Interese: Proiecte locale','Vezi profilul','Bugetul și preferințele private'])has(h,t,'investitori');lacks(h,'Buget minim','investitori: bugetul rămâne privat');
  has(iv(),'Niciun investitor nu acceptă propuneri directe','investitori gol');}
 {const pv=(open,own,data={requests:[],matches:[]})=>html(React.createElement(I.ProposeProject,{investor:{id:'v1',name:'Vlad'},open,data,ownProjects:own,ctx,nav:noop}));
  const mine=[proj({status:'published',looking_for:['investitie']})];
  has(pv(true,mine),'Propune proiectul','propunere posibilă');
  has(pv(false,mine),'Vlad nu acceptă propuneri directe','fără acord: fără buton');lacks(pv(false,mine),'Propune proiectul</button>','fără acord');
  has(pv(false,mine,{requests:[{id:'i',domain:'investitie',project_id:'p1',other_id:'v1',kind:'interes',incoming:true,status:'in_asteptare'}],matches:[]}),'și-a arătat interesul, în așteptare','interes primit: propunerea face Match');
  has(pv(true,[proj({status:'published',looking_for:['colegi']})]),'ai nevoie de un proiect publicat care caută Investiție','fără proiect eligibil');}
 // Cereri (Investitor) și Match cu investitor
 {const rq={id:'i1',domain:'investitie',is_owner:false,project_id:'p1',project_title:'Atelier verde',project_available:true,kind:'propunere',incoming:true,other_id:'A',other_name:'Ana Pop',other_avatar_path:null,message:'',status:'in_asteptare',close_reason:null,created_at:'2026-12-10T10:00:00Z',responded_at:null,retry_after:null};
  const h=html(React.createElement(C.RequestsView,{mode:'investor',state:{data:{requests:[rq],matches:[]},status:'ready'},tab:'received',setTab:noop,ctx,nav:noop}));
  has(h,'Îți propune proiectul','investitor: propunere');has(h,'Acceptă','investitor: acceptare');lacks(h,'domain-tag','investitor: un singur domeniu, fără etichete');
  has(html(React.createElement(C.RequestsView,{mode:'investor',state:{data:{requests:[],matches:[]},status:'ready'},tab:'received',setTab:noop,ctx,nav:noop})),'Accept propuneri de la Creatori','investitor: cereri goale');
  const mixed=html(React.createElement(C.RequestsView,{state:{data:{requests:[{...rq,kind:'interes',is_owner:true}],matches:[]},status:'ready'},tab:'received',setTab:noop,ctx,nav:noop}));has(mixed,'Investitor interesat','creator: interes primit');has(mixed,'>Investiție<','creator: eticheta domeniului');
  const m=html(React.createElement(C.MatchModal,{notice:{project:'Atelier verde',other:'Vlad',domain:'investitie'},close:noop,open:noop}));has(m,'să discutați despre o investiție','Match investitor');has(m,'nu reprezintă o investiție','Match investitor: fără obligații');}
 // Dezactivarea acordului cere numărul propunerilor în așteptare (altfel confirmarea ar putea fi sărită)
 assert.equal(I.canTurnOff('loading'),false,'în timpul încărcării nu se poate dezactiva');assert.equal(I.canTurnOff('error'),false,'după o eroare nu se poate dezactiva');
 assert.equal(I.canTurnOff(0),true,'fără propuneri: dezactivare directă');assert.equal(I.canTurnOff(2),true,'cu propuneri: dezactivare după confirmare');checks+=4;
 // E6 modificată: statisticile platformei nu apar utilizatorilor (doar administratorului, etapa 9)
 assert.equal(I.PlatformStatsView,undefined,'fără componenta de statistici pentru utilizatori');checks++;
 // Integrare: Acasă și Setări
 for(const roles of [['creator'],['investor']]){store.set('buildit-real-mode',JSON.stringify({userId:'A',role:roles[0]}));{const h=view('home',roles);lacks(h,'BuildIT în cifre',`acasă ${roles[0]}: fără statistici`);lacks(h,'Utilizatori înregistrați',`acasă ${roles[0]}: fără statistici`)}}
 store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'investor'}));
 {const h=view('home',['investor']);has(h,'Oportunități','acasă investitor');has(h,'Proiecte salvate','acasă investitor');lacks(h,'Interesul investitorilor','acasă: fără text învechit');}
 has(view('settings',['investor']),'Se încarcă setarea pentru propuneri','setări investitor');lacks(view('settings',['creator']),'propuneri','setări creator: fără setarea investitorului');
 store.set('buildit-real-mode',JSON.stringify({userId:'A',role:'creator'}));
 {const h=view('match',['creator']);for(const t of ['>Oameni<','>Proiecte<','>Investitori<','>Cereri<'])has(h,t,'Match creator: 4 file');}
 store.delete('buildit-real-mode');
}
// ---- Etapa 9 · Administrare
await build({entryPoints:['src/real/Admin.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'tests/.render-admin.mjs'});
{
 const Ad=await import('./.render-admin.mjs');
 const st={users:{total:1234,creators:900,investors:400,both:66},projects:{total:50,published:30,drafts:20},creatorMatches:{total:12,active:9,ended:3},investorConnections:{total:0,active:0,ended:0},generatedAt:'2026-12-18T10:00:00Z'};
 const h=html(React.createElement(Ad.AdminStatsView,{stats:st}));
 for(const t of ['Utilizatori','1.234','utilizatori înregistrați','Creatori','900','Investitori','400','Ambele roluri','66','Contul de administrator nu este numărat','Proiecte','proiecte existente','Publicate','Ciorne','60%','40%',
  'Conexiuni','Match-uri între Creatori','Conexiuni cu Investitori','Active','Încheiate','75%','25%','nu investiții efectuate','inclusiv istoricul'])has(h,t,'administrare');
 has(h,'Publicate: 30 (60%), Ciorne: 20 (40%)','bara are și descriere textuală');
 has(h,'seg-empty','total 0: bară goală, fără împărțire la zero');lacks(h,'NaN','administrare');
 for(const t of ['@','Șterge','Editează','Blochează'])lacks(h,t,'doar vizualizare, fără date personale');
 const r=html(React.createElement(Ad.AdminRestricted,{home:noop}));has(r,'Acces restricționat','rută restricționată');lacks(r,'Utilizatori înregistrați','rută restricționată');
 const loading=html(React.createElement(Ad.AdminPanel,{api:{stats:()=>new Promise(()=>{})}}));has(loading,'Se încarcă statisticile','administrare: încărcare');has(loading,'DOAR VIZUALIZARE','administrare: titlu');
 for(const roles of [['creator'],['investor']]){const v=view('admin',roles);has(v,'Acces restricționat',`#admin pentru ${roles[0]}`);lacks(v,'utilizatori înregistrați',`#admin pentru ${roles[0]}`)}
}
console.log(`${checks} verificări de randare pentru conturile reale (date simulate, fără Supabase).`);
