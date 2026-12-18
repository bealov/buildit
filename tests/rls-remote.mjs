// Verificarea permisiunilor efective între DOUĂ conturi reale, pe proiectul de dezvoltare
// buildit-dev. Folosește doar cheia publishable (aceleași drepturi ca aplicația din browser);
// nu folosește service_role și nu modifică setările proiectului.
//
// Păstrarea datelor:
//  * Încercările de modificare a datelor celuilalt cont folosesc valori identice cu cele
//    existente (sau filtre care nu pot schimba nimic): dacă o regulă ar fi greșită, testul
//    detectează că operațiunea a fost permisă, fără ca datele să se schimbe.
//  * Înainte de teste se salvează în memorie profilul, datele private, rolurile și fotografia
//    fiecărui cont; la final (și la orice eroare) se compară și, dacă e nevoie, se restaurează.
//  * Singura urmă normală: câmpul updated_at al profilurilor se actualizează la testul
//    „proprietarul își poate modifica profilul” (salvare fără schimbarea valorilor).
//  * Nu activează roluri și nu creează conturi.
//
// Rezultatele nu conțin emailuri, identificatori, parole sau date din profil.
// Necesită ambele migrări aplicate (inclusiv 20261115000000_creator_participation.sql).
// Rulare: GitHub Actions (vezi .github/workflows/buildit-dev-permissions.yml) sau local:
//   npm run test:remote   (citește .env.local)
import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const env=process.env;
const need=['VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY','BUILDIT_TEST_A_EMAIL','BUILDIT_TEST_A_PASSWORD','BUILDIT_TEST_B_EMAIL','BUILDIT_TEST_B_PASSWORD'];
const missing=need.filter(k=>!env[k]);
if(missing.length){console.error('Lipsesc variabilele: '+missing.join(', '));process.exit(2)}
if(env.BUILDIT_TEST_TARGET!=='buildit-dev'){console.error('Setează BUILDIT_TEST_TARGET=buildit-dev pentru a confirma că rulezi pe proiectul de dezvoltare.');process.exit(2)}
const key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
if(!key.startsWith('sb_publishable_')){console.error('Folosește cheia publishable (sb_publishable_…). Cheile secrete nu sunt acceptate.');process.exit(2)}

const BUCKET='avatars';
const PARTICIPATION_COLS=['wants_to_develop','wants_to_join','skills','desired_roles','weekly_hours'];
const PROFILE_COLS=['display_name','avatar_path','bio','city','company','industries','objectives',...PARTICIPATION_COLS];
const PRIVATE_COLS=['link','show_email_after_match','show_link_after_match','investor_min_budget','investor_max_budget','investor_stage'];
const TINY_JPEG=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==','base64');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const client=()=>createClient(env.VITE_SUPABASE_URL,key,opts);
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const photoPath=id=>`${id}/avatar.jpg`;

// ---------------------------------------------------------------------------
// Raportare fără date personale
const results=[];
class Fail extends Error{}
const fail=why=>{throw new Fail(why)};
async function check(name,fn){
 try{const note=await fn();results.push({status:note==='omis'?'omis':'ok',name})}
 catch(e){results.push({status:'FAIL',name,why:e instanceof Fail?e.message:'eroare neașteptată ('+(e?.code||e?.name||'necunoscută')+')'})}
}
const codeOf=e=>String(e?.code??e?.statusCode??e?.status??'');
/** Operațiunea trebuie refuzată: eroare sau 0 rânduri afectate. */
function mustBeDenied(r){if(r.error)return;if(Array.isArray(r.data)&&r.data.length===0)return;fail('operațiunea a fost PERMISĂ')}
function mustSucceed(r,rows){if(r.error)fail('refuzată (cod '+codeOf(r.error)+')');if(rows!==undefined&&(r.data?.length??0)!==rows)fail(`rânduri afectate: ${r.data?.length??0}, așteptat ${rows}`)}

// ---------------------------------------------------------------------------
// Autentificare
async function signIn(label){
 const c=client();
 const {data,error}=await c.auth.signInWithPassword({email:env[`BUILDIT_TEST_${label}_EMAIL`],password:env[`BUILDIT_TEST_${label}_PASSWORD`]});
 if(error){console.error(`Autentificarea contului ${label} a eșuat (cod ${error.code||error.status}). Verifică datele de acces și dacă proiectul nu este pus pe pauză.`);process.exit(2)}
 return {label,c,id:data.user.id};
}
const A=await signIn('A'),B=await signIn('B'),anon=client();
// Contul C (opțional): EXCLUSIV Investitor, folosit pentru refuzul creării de proiecte și (etapa 8) ca investitor.
// Fără secretele BUILDIT_TEST_C_*, verificările lui C apar ca „omis”. Contul C nu este modificat.
const hasC=!!(env.BUILDIT_TEST_C_EMAIL&&env.BUILDIT_TEST_C_PASSWORD);
let C=null,cProblem=null;
if(hasC){
 const c=client();
 const {data,error}=await c.auth.signInWithPassword({email:env.BUILDIT_TEST_C_EMAIL,password:env.BUILDIT_TEST_C_PASSWORD});
 if(error)cProblem=`autentificarea contului C a eșuat (cod ${error.code||error.status})`;
 else if(data.user.id===A.id||data.user.id===B.id)cProblem='contul C trebuie să fie diferit de conturile A și B';
 else C={label:'C',c,id:data.user.id};
}
// Contul de administrator (opțional, etapa 9): doar citiri. Fără secretele BUILDIT_TEST_ADMIN_*, verificările lui sunt „omis”.
let Z=null;
if(env.BUILDIT_TEST_ADMIN_EMAIL&&env.BUILDIT_TEST_ADMIN_PASSWORD){
 const c=client();const {data,error}=await c.auth.signInWithPassword({email:env.BUILDIT_TEST_ADMIN_EMAIL,password:env.BUILDIT_TEST_ADMIN_PASSWORD});
 if(error)console.log(`Atenție: autentificarea contului de administrator a eșuat (cod ${error.code||error.status}); verificările lui sunt omise.`);
 else if([A.id,B.id,C?.id].includes(data.user.id))console.log('Atenție: contul de administrator trebuie să fie diferit de A, B și C; verificările lui sunt omise.');
 else Z={label:'Admin',c,id:data.user.id};
}
const cTemp=new Set(); // proiecte create NEAȘTEPTAT de C în această rulare (doar acestea se șterg)
async function cleanupC(ids){
 const left=[];
 for(const id of ids){const r=await C.c.from('projects').delete().eq('id',id).eq('owner_id',C.id).select('id');if(r.error||r.data?.length!==1)left.push(id);else cTemp.delete(id)}
 return left.length?`curățarea NU a reușit pentru ${left.length} proiect(e) temporar(e); șterge-le manual (ID-urile sunt afișate mai jos)`:'proiectul temporar a fost șters';
}
if(A.id===B.id){console.error('A și B trebuie să fie conturi diferite.');process.exit(2)}
{const probe=await A.c.from('profiles').select(PARTICIPATION_COLS.join(',')).limit(1);if(probe.error){console.error(`Coloanele de participare lipsesc (cod ${codeOf(probe.error)}). Aplică întâi migrarea 20261115000000_creator_participation.sql pe buildit-dev. Nu am rulat niciun test.`);process.exit(2)}}

// ---------------------------------------------------------------------------
// Copie de siguranță (în memorie), citită de fiecare proprietar
async function readPhoto(u,path){
 const {data,error}=await u.c.storage.from(BUCKET).download(path);
 if(error)return null;
 const buf=Buffer.from(await data.arrayBuffer());
 return buf.length?{buf,type:data.type||'image/jpeg',hash:sha(buf)}:null;
}
async function snapshot(u){
 const p=await u.c.from('profiles').select(PROFILE_COLS.join(',')).eq('id',u.id).maybeSingle();
 const v=await u.c.from('profiles_private').select(PRIVATE_COLS.join(',')).eq('id',u.id).maybeSingle();
 const r=await u.c.from('profile_roles').select('role').eq('user_id',u.id);
 if(p.error||v.error||r.error||!p.data||!v.data)return null;
 return {profile:p.data,priv:v.data,roles:r.data.map(x=>x.role).sort(),photo:await readPhoto(u,photoPath(u.id))};
}
const initial={A:await snapshot(A),B:await snapshot(B)};
for(const u of [A,B])if(!initial[u.label]){console.error(`Nu am putut citi profilul contului ${u.label}. Intră o dată în aplicație cu acest cont și completează profilul. Nu am rulat niciun test.`);process.exit(2)}
const other=u=>u===A?B:A;

async function restore(u){
 const init=initial[u.label],now=await snapshot(u),actions=[];
 if(!now)return ['profilul nu a putut fi recitit'];
 const diff=(a,b,cols)=>Object.fromEntries(cols.filter(k=>!same(a[k],b[k])).map(k=>[k,a[k]]));
 const p=diff(init.profile,now.profile,PROFILE_COLS);
 if(Object.keys(p).length){await u.c.from('profiles').update(p).eq('id',u.id);actions.push('profil')}
 const v=diff(init.priv,now.priv,PRIVATE_COLS);
 if(Object.keys(v).length){await u.c.from('profiles_private').update(v).eq('id',u.id);actions.push('date private')}
 for(const role of init.roles.filter(r=>!now.roles.includes(r))){await u.c.from('profile_roles').insert({user_id:u.id,role});actions.push('rol')}
 if(init.photo&&now.photo?.hash!==init.photo.hash){await u.c.storage.from(BUCKET).upload(photoPath(u.id),init.photo.buf,{contentType:init.photo.type,upsert:true});actions.push('fotografie')}
 if(!init.photo&&now.photo){await u.c.storage.from(BUCKET).remove([photoPath(u.id)]);actions.push('fotografie temporară')}
 return actions;
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function unchanged(u){
 const init=initial[u.label],now=await snapshot(u);
 return !!now&&same(init.profile,now.profile)&&same(init.priv,now.priv)&&same(init.roles,now.roles)&&(init.photo?.hash??null)===(now.photo?.hash??null);
}

// ---------------------------------------------------------------------------
async function run(){
 // 1. Vizitator neautentificat
 await check('vizitator: nu poate citi profiluri',async()=>mustBeDenied(await anon.from('profiles').select('id')));
 await check('vizitator: nu poate citi date private',async()=>mustBeDenied(await anon.from('profiles_private').select('id')));
 await check('vizitator: nu poate citi roluri',async()=>mustBeDenied(await anon.from('profile_roles').select('role')));
 await check('vizitator: nu poate apela complete_profile',async()=>{if(!(await anon.rpc('complete_profile',{p_display_name:'Test',p_role:'creator'})).error)fail('operațiunea a fost PERMISĂ')});
 await check('vizitator: nu poate lista fotografiile',async()=>mustBeDenied(await anon.storage.from(BUCKET).list('')));
 for(const u of [A,B]){
  await check(`vizitator: nu poate obține link pentru fotografia lui ${u.label}`,async()=>{if(!initial[u.label].photo)return 'omis';if(!(await anon.storage.from(BUCKET).createSignedUrl(photoPath(u.id),60)).error)fail('operațiunea a fost PERMISĂ')});
  await check(`vizitator: fotografia lui ${u.label} nu este publică`,async()=>{if(!initial[u.label].photo)return 'omis';const {data}=anon.storage.from(BUCKET).getPublicUrl(photoPath(u.id));if((await fetch(data.publicUrl)).status===200)fail('fotografia este accesibilă public')});
 }

 // 2. Fiecare cont față de celălalt
 for(const me of [A,B]){
  const you=other(me),tag=`${me.label}→${you.label}`,yourInit=initial[you.label];
  await check(`${tag}: vede profilul public, fără email`,async()=>{const r=await me.c.from('profiles').select('*').eq('id',you.id);mustSucceed(r,1);if(Object.keys(r.data[0]).some(k=>k.includes('email')))fail('profilul conține un câmp email')});
  await check(`${tag}: vede rolurile publice`,async()=>{const r=await me.c.from('profile_roles').select('role').eq('user_id',you.id);mustSucceed(r);if(!same(r.data.map(x=>x.role).sort(),yourInit.roles))fail('rolurile vizibile diferă')});
  await check(`${tag}: NU vede datele private`,async()=>{const r=await me.c.from('profiles_private').select('link').eq('id',you.id);if(r.error)return;if(r.data.length)fail('datele private sunt vizibile')});
  await check(`${tag}: vede fotografia prin link temporar`,async()=>{if(!yourInit.photo)return 'omis';const s=await me.c.storage.from(BUCKET).createSignedUrl(photoPath(you.id),60);if(s.error)fail('link refuzat (cod '+codeOf(s.error)+')');if((await fetch(s.data.signedUrl)).status!==200)fail('fotografia nu poate fi descărcată')});
  // Încercări de modificare, fără efect chiar dacă ar fi permise (aceleași valori)
  await check(`${tag}: NU poate modifica profilul`,async()=>mustBeDenied(await me.c.from('profiles').update({bio:yourInit.profile.bio}).eq('id',you.id).select('id')));
  await check(`${tag}: NU poate modifica datele private`,async()=>{
   for(const val of [true,false])mustBeDenied(await me.c.from('profiles_private').update({show_email_after_match:val}).eq('id',you.id).eq('show_email_after_match',val).select('id'));
  });
  await check(`${tag}: NU poate adăuga roluri celuilalt cont`,async()=>{
   const r=await me.c.from('profile_roles').insert({user_id:you.id,role:yourInit.roles[0]});
   if(!r.error)fail('operațiunea a fost PERMISĂ');
   if(codeOf(r.error)==='23505')fail('regula de acces nu a oprit cererea (a ajuns la verificarea de duplicat)');
  });
  await check(`${tag}: NU poate șterge rolurile`,async()=>mustBeDenied(await me.c.from('profile_roles').delete().eq('user_id',you.id).select('role')));
  await check(`${tag}: NU poate scrie în folderul de fotografii`,async()=>{
   const body=yourInit.photo?yourInit.photo.buf:TINY_JPEG;
   const r=await me.c.storage.from(BUCKET).upload(photoPath(you.id),body,{contentType:'image/jpeg',upsert:!!yourInit.photo});
   if(!r.error)fail('operațiunea a fost PERMISĂ');
  });
  await check(`${tag}: NU poate șterge fotografia`,async()=>{if(!yourInit.photo)return 'omis';const r=await me.c.storage.from(BUCKET).remove([photoPath(you.id)]);if(!r.error&&r.data?.length)fail('fotografia a fost ștearsă (va fi restaurată)')});
  await check(`${tag}: NU poate modifica intențiile și competențele`,async()=>{const v=yourInit.profile;mustBeDenied(await me.c.from('profiles').update({wants_to_develop:v.wants_to_develop,wants_to_join:v.wants_to_join,skills:v.skills,desired_roles:v.desired_roles,weekly_hours:v.weekly_hours}).eq('id',you.id).select('id'))});
  await check(`${me.label}: NU își poate seta fotografia celuilalt cont`,async()=>{if(!(await me.c.from('profiles').update({avatar_path:photoPath(you.id)}).eq('id',me.id)).error)fail('operațiunea a fost PERMISĂ')});
 }

 // 2b. Match · Descoperă oameni — DOAR CITIRE (nu modifică profiluri, roluri sau fotografii)
 const PUBLIC_KEYS=['id','display_name','avatar_path','bio','city','skills','desired_roles','weekly_hours','wants_to_develop','created_at'];
 const discoverable=u=>!!initial[u.label].profile.wants_to_join&&initial[u.label].roles.includes('creator');
 const ids=r=>(r.data??[]).map(x=>x.id);
 await check('vizitator: nu poate apela discover_people',async()=>{if(!(await anon.rpc('discover_people',{})).error)fail('operațiunea a fost PERMISĂ')});
 for(const me of [A,B]){
  const you=other(me),yi=initial[you.label].profile,tag=`${me.label}→${you.label}`;let rows=null;
  const call=args=>me.c.rpc('discover_people',{p_limit:50,...args});
  await check(`${me.label}: discover_people răspunde (migrarea 20261121000000 este aplicată)`,async()=>{const r=await call({});if(r.error)fail(codeOf(r.error)==='PGRST202'?'funcția lipsește: aplică migrarea 20261121000000_discover_people.sql':'eroare (cod '+codeOf(r.error)+')');rows=r.data??[]});
  await check(`${me.label}: Descoperă oameni nu include propriul profil`,async()=>{if(!rows)fail('lista nu a fost încărcată');if(rows.some(r=>r.id===me.id))fail('propriul profil apare în listă')});
  await check(`${me.label}: rezultatele conțin doar câmpuri publice`,async()=>{if(!rows)fail('lista nu a fost încărcată');if(rows.some(r=>Object.keys(r).some(k=>!PUBLIC_KEYS.includes(k))))fail('un rezultat conține un câmp neașteptat')});
  await check(`${me.label}: rezultatele sunt doar Creatori care vor să se alăture`,async()=>{
   if(!rows)fail('lista nu a fost încărcată');if(!rows.length)return 'omis';
   const list=rows.map(r=>r.id);
   const p=await me.c.from('profiles').select('id,wants_to_join').in('id',list);const ro=await me.c.from('profile_roles').select('user_id').in('user_id',list).eq('role','creator');
   if(p.error||ro.error)fail('verificarea nu a putut citi profilurile');
   if(p.data.some(x=>!x.wants_to_join))fail('apare cineva care nu vrea să se alăture');
   if(list.some(id=>!ro.data.some(x=>x.user_id===id)))fail('apare cineva fără rolul Creator');
  });
  await check(`${me.label}: maximum 50 de rezultate pe pagină`,async()=>{const r=await me.c.rpc('discover_people',{p_limit:1000});if(r.error)fail('cod '+codeOf(r.error));if(r.data.length>50)fail('peste 50')});
  await check(`${me.label}: paginarea nu repetă persoane`,async()=>{
   const a=await call({p_limit:1});if(a.error)fail('cod '+codeOf(a.error));if(!a.data.length)return 'omis';
   const b=await call({p_limit:50,p_after_created_at:a.data[0].created_at,p_after_id:a.data[0].id});if(b.error)fail('cod '+codeOf(b.error));
   if(ids(b).includes(a.data[0].id))fail('aceeași persoană apare pe două pagini');
  });
  await check(`${tag}: ${you.label} apare doar dacă are rolul Creator și „Vreau să mă alătur”`,async()=>{if(!rows)fail('lista nu a fost încărcată');const seen=rows.some(r=>r.id===you.id);if(!seen&&rows.length>=50)return 'omis';if(seen!==discoverable(you))fail(seen?'apare deși nu ar trebui':'nu apare deși ar trebui')});
  await check(`${tag}: filtrul de competență găsește ${you.label} (fără diferență de majuscule)`,async()=>{if(!discoverable(you)||!yi.skills?.length)return 'omis';const r=await call({p_skill:yi.skills[0].toLocaleUpperCase('ro')});if(r.error||!ids(r).includes(you.id))fail('nu a fost găsit')});
  await check(`${tag}: filtrul de rol dorit`,async()=>{
   if(!discoverable(you)||!yi.desired_roles?.length)return 'omis';
   const yes=await call({p_role:yi.desired_roles[0]});if(yes.error||!ids(yes).includes(you.id))fail('nu a fost găsit cu rolul propriu');
   const otherRole=['cofondator','membru_echipa','manager_proiect','team_leader'].find(x=>!yi.desired_roles.includes(x));
   if(otherRole){const no=await call({p_role:otherRole});if(no.error||ids(no).includes(you.id))fail('apare la un rol pe care nu l-a ales')}
  });
  await check(`${tag}: filtrul de ore (necompletat ≠ 0)`,async()=>{
   if(!discoverable(you))return 'omis';const h=yi.weekly_hours;
   if(h==null){
    const no=await call({p_min_hours:1});if(no.error||ids(no).includes(you.id))fail('profilul fără ore apare la un minim de ore');
    const yes=await call({p_min_hours:1,p_include_unknown_hours:true});if(yes.error||!ids(yes).includes(you.id))fail('nu apare deși s-au inclus orele necompletate');
   }else{
    const yes=await call({p_min_hours:h});if(yes.error||!ids(yes).includes(you.id))fail('nu apare la minimul egal cu orele sale');
    if(h<168){const no=await call({p_min_hours:h+1});if(no.error||ids(no).includes(you.id))fail('apare peste orele declarate')}
   }
  });
 }

 // 2d. Etapa 6 · Găsește colaboratori pentru proiectul tău (discover_people cu p_project) — DOAR CITIRE
 const fold6=v=>String(v).trim().toLocaleLowerCase('ro').replace(/[ăâ]/g,'a').replace(/î/g,'i').replace(/[șş]/g,'s').replace(/[țţ]/g,'t');
 const MISSING6='funcția nouă lipsește: aplică migrarea 20261216000000_discover_people_for_project.sql';
 await check('vizitator: nu poate căuta colaboratori pentru un proiect',async()=>{if(!(await anon.rpc('discover_people',{p_project:'00000000-0000-4000-8000-000000000000'})).error)fail('operațiunea a fost PERMISĂ')});
 for(const me of [A,B]){
  await check(`${me.label}: un proiect inexistent este refuzat cu PT404 (migrarea 20261216000000 este aplicată)`,async()=>{
   const r=await me.c.rpc('discover_people',{p_project:'00000000-0000-4000-8000-000000000000',p_limit:5});
   if(!r.error)fail('a răspuns fără eroare');if(codeOf(r.error)==='PGRST202')fail(MISSING6);if(codeOf(r.error)!=='PT404')fail('cod '+codeOf(r.error));
  });
  const own=await me.c.from('projects').select('id,title,looking_for,sought_skills_public,sought_roles_public').eq('owner_id',me.id).eq('status','published');
  const eligible=(own.data??[]).filter(p=>p.looking_for.includes('colegi')||p.looking_for.includes('parteneri'));
  const withNeeds=eligible.find(p=>p.sought_skills_public.length||p.sought_roles_public.length);
  await check(`${me.label}: căutarea după un proiect propriu eligibil întoarce doar persoane cu o competență sau un rol comun`,async()=>{
   if(own.error)fail('cod '+codeOf(own.error));if(!withNeeds)return 'omis';
   const r=await me.c.rpc('discover_people',{p_project:withNeeds.id,p_limit:50});if(r.error)fail(codeOf(r.error)==='PGRST202'?MISSING6:'cod '+codeOf(r.error));
   const sk=withNeeds.sought_skills_public.map(fold6),ro=withNeeds.sought_roles_public;
   if(r.data.some(x=>x.id===me.id))fail('propriul profil apare');
   if(r.data.some(x=>Object.keys(x).some(k=>!PUBLIC_KEYS.includes(k))))fail('un rezultat conține câmpuri nepublice');
   if(r.data.some(x=>!(x.skills??[]).some(v=>sk.includes(fold6(v)))&&!(x.desired_roles??[]).some(v=>ro.includes(v))))fail('rezultat fără nimic în comun cu proiectul');
   const all=await me.c.rpc('discover_people',{p_limit:50});if(all.error)fail('cod '+codeOf(all.error));
   const allIds=ids(all);if(all.data.length<50&&r.data.some(x=>!allIds.includes(x.id)))fail('apare cineva care nu este în lista obișnuită');
   if(!r.data.length)return 'omis';
  });
  await check(`${me.label}: un proiect propriu eligibil fără competențe și roluri căutate întoarce 0 rezultate, fără eroare`,async()=>{
   const empty=eligible.find(p=>!p.sought_skills_public.length&&!p.sought_roles_public.length);if(!empty)return 'omis';
   const r=await me.c.rpc('discover_people',{p_project:empty.id});if(r.error)fail('cod '+codeOf(r.error));if(r.data.length)fail('rezultate fără criterii');
  });
  await check(`${me.label}: un proiect propriu care caută doar investiție este refuzat (PT404)`,async()=>{
   const inv=(own.data??[]).find(p=>!eligible.includes(p));if(!inv)return 'omis';
   const r=await me.c.rpc('discover_people',{p_project:inv.id});if(codeOf(r.error)!=='PT404')fail(r.error?'cod '+codeOf(r.error):'a răspuns fără eroare');
  });
  await check(`${me.label}: proiectul publicat al altcuiva este refuzat cu același cod (PT404)`,async()=>{
   const others=await me.c.rpc('discover_projects',{p_limit:50});if(others.error)fail('cod '+codeOf(others.error));
   const pr=others.data.find(x=>x.looking_for.includes('colegi')||x.looking_for.includes('parteneri'));if(!pr)return 'omis';
   const r=await me.c.rpc('discover_people',{p_project:pr.id});if(codeOf(r.error)!=='PT404')fail(r.error?'cod '+codeOf(r.error):'căutarea a fost PERMISĂ');
  });
 }

 // 2c. Proiecte reale — o singură ciornă TEMPORARĂ pentru contul A, identificată prin ID-ul creat
 //     în această rulare și ștearsă la final. Proiectele existente nu sunt modificate. Fără publicare.
 await check('vizitator: nu poate citi proiecte',async()=>mustBeDenied(await anon.from('projects').select('id')));
 await check('vizitator: nu poate salva proiecte',async()=>{if(!(await anon.rpc('save_project',{p_id:null,p_expected_updated_at:null,p_status:'draft',p_public:{title:'x'},p_private:{}})).error)fail('operațiunea a fost PERMISĂ')});
 await check('B: nu poate crea proiecte dacă nu are rolul Creator',async()=>{
  if(initial.B.roles.includes('creator'))return 'omis'; // B are rolul Creator: nu creăm proiecte pentru B
  const r=await B.c.rpc('save_project',{p_id:null,p_expected_updated_at:null,p_status:'draft',p_public:{title:'Test B'},p_private:{}});
  if(!r.error){const id=r.data?.[0]?.id;if(id)await B.c.from('projects').delete().eq('id',id);fail('operațiunea a fost PERMISĂ (ciorna a fost ștearsă)')}
 });
 // 2d. Contul C — exclusiv Investitor: crearea de proiecte trebuie refuzată de API / baza de date.
 cRoles=null;let cCountBefore=null,cOk=false;
 await check('C: contul de test exclusiv Investitor este configurat',async()=>{if(!hasC)return 'omis';if(cProblem)fail(cProblem)});
 await check('C: are profil și doar rolul Investitor',async()=>{
  if(!C)return 'omis';
  const prof=await C.c.from('profiles').select('id').eq('id',C.id).maybeSingle();
  if(prof.error||!prof.data)fail('contul C nu are profil; intră o dată în aplicație cu el și completează profilul, alegând rolul Investitor');
  const ro=await C.c.from('profile_roles').select('role').eq('user_id',C.id);if(ro.error)fail('rolurile nu au putut fi citite');
  cRoles=ro.data.map(x=>x.role).sort();
  if(cRoles.includes('creator'))fail('contul C are rolul Creator; pentru această verificare este nevoie de un cont exclusiv Investitor');
  if(!cRoles.includes('investor'))fail('contul C nu are rolul Investitor');
  const n=await C.c.from('projects').select('id',{count:'exact',head:true}).eq('owner_id',C.id);if(n.error)fail('cod '+codeOf(n.error));
  cCountBefore=n.count;cOk=true;
 });
 await check('C (Investitor): NU poate crea un proiect prin save_project',async()=>{
  if(!cOk)return 'omis';
  const r=await C.c.rpc('save_project',{p_id:null,p_expected_updated_at:null,p_status:'draft',p_public:{title:'Test automat C — se șterge'},p_private:{}});
  if(!r.error){const id=r.data?.[0]?.id;if(id){cTemp.add(id);fail('crearea a fost PERMISĂ; '+await cleanupC([id]))}fail('crearea a fost PERMISĂ (fără ID returnat)')}
  if(codeOf(r.error)!=='42501')fail('refuzată, dar cu alt cod decât cel așteptat (cod '+codeOf(r.error)+')');
 });
 await check('C (Investitor): NU poate crea un proiect prin inserare directă',async()=>{
  if(!cOk)return 'omis';
  const r=await C.c.from('projects').insert({title:'Test automat C — se șterge'}).select('id');
  if(!r.error){const ids=(r.data??[]).map(x=>x.id);ids.forEach(id=>cTemp.add(id));fail('crearea a fost PERMISĂ; '+(ids.length?await cleanupC(ids):'fără ID returnat'))}
 });
 await check('C (Investitor): numărul proiectelor lui C a rămas neschimbat',async()=>{
  if(!cOk)return 'omis';
  const n=await C.c.from('projects').select('id',{count:'exact',head:true}).eq('owner_id',C.id);if(n.error)fail('cod '+codeOf(n.error));
  if(n.count!==cCountBefore)fail(`numărul s-a schimbat (${cCountBefore} → ${n.count})`);
 });

 const before=await A.c.from('projects').select('id',{count:'exact',head:true}).eq('owner_id',A.id);
 projectCountBefore=before.count;
 const canCreate=initial.A.roles.includes('creator')&&!before.error&&(before.count??0)<20;
 let pid=null,pts=null;
 const P=(name,fn)=>check(`proiecte: ${name}`,async()=>{if(!canCreate||(!pid&&!name.startsWith('A creează')))return 'omis';return fn()});
 await P('A creează o ciornă temporară incompletă (cu 0, „Nu am estimat încă” și necompletat)',async()=>{
  const r=await A.c.rpc('save_project',{p_id:null,p_expected_updated_at:null,p_status:'draft',p_public:{title:'Test automat — se șterge'},p_private:{monthly_revenue:'0',unknown_financials:['fixed_costs'],plan_links:['https://exemplu.invalid/plan']}});
  if(r.error)fail('cod '+codeOf(r.error));pid=r.data?.[0]?.id;pts=r.data?.[0]?.updated_at;tempProject.id=pid;if(!pid)fail('fără ID');
 });
 await P('A își citește ciorna și datele private; valorile rămân distincte',async()=>{
  const v=await A.c.from('project_private').select('monthly_revenue,fixed_costs,variable_costs,unknown_financials,plan_links').eq('project_id',pid).single();
  if(v.error)fail('cod '+codeOf(v.error));
  if(Number(v.data.monthly_revenue)!==0||v.data.fixed_costs!==null||!v.data.unknown_financials.includes('fixed_costs')||v.data.variable_costs!==null||v.data.plan_links.length!==1)fail('valorile diferă');
 });
 await P('A salvează competențe și roluri căutate cu „Investiție” bifat: păstrate privat, ascunse public',async()=>{
  const r=await A.c.rpc('save_project',{p_id:pid,p_expected_updated_at:pts,p_status:'draft',p_public:{title:'Test automat — se șterge',looking_for:['investitie']},p_private:{monthly_revenue:'0',unknown_financials:['fixed_costs'],plan_links:['https://exemplu.invalid/plan'],sought_skills:['Test automat','Marketing'],sought_roles:['team_leader','cofondator']}});
  if(r.error)fail(codeOf(r.error)==='42703'||codeOf(r.error)==='PGRST204'?'coloanele lipsesc: aplică migrarea 20261210000000_project_sought_skills.sql':'cod '+codeOf(r.error));pts=r.data[0].updated_at;
  const v=await A.c.from('project_private').select('sought_skills,sought_roles').eq('project_id',pid).single();if(v.error)fail('cod '+codeOf(v.error));
  if(JSON.stringify(v.data.sought_skills)!=='["Test automat","Marketing"]'||JSON.stringify(v.data.sought_roles)!=='["cofondator","team_leader"]')fail('valorile private diferă');
  const pub=await A.c.from('projects').select('sought_skills_public,sought_roles_public').eq('id',pid).single();if(pub.error)fail('cod '+codeOf(pub.error));
  if(pub.data.sought_skills_public.length||pub.data.sought_roles_public.length)fail('valorile apar public fără „Colegi”/„Parteneri”');
 });
 await P('cu „Colegi” bifat, copiile publice reapar fără retrimiterea valorilor; o versiune veche a aplicației nu le șterge',async()=>{
  const r=await A.c.rpc('save_project',{p_id:pid,p_expected_updated_at:pts,p_status:'draft',p_public:{title:'Test automat — se șterge',looking_for:['colegi']},p_private:{monthly_revenue:'0',unknown_financials:['fixed_costs'],plan_links:['https://exemplu.invalid/plan']}});
  if(r.error)fail('cod '+codeOf(r.error));pts=r.data[0].updated_at;
  const pub=await A.c.from('projects').select('sought_skills_public,sought_roles_public').eq('id',pid).single();if(pub.error)fail('cod '+codeOf(pub.error));
  if(JSON.stringify(pub.data.sought_skills_public)!=='["Test automat","Marketing"]'||JSON.stringify(pub.data.sought_roles_public)!=='["cofondator","team_leader"]')fail('copiile publice diferă');
 });
 await P('etapa 6: ciorna temporară a lui A (cu „Colegi”) NU poate fi folosită pentru a căuta colaboratori (PT404)',async()=>{
  const r=await A.c.rpc('discover_people',{p_project:pid});if(codeOf(r.error)==='PGRST202')fail(MISSING6);if(codeOf(r.error)!=='PT404')fail(r.error?'cod '+codeOf(r.error):'căutarea a fost PERMISĂ');
 });
 await P('etapa 6: B NU poate căuta colaboratori pentru ciorna lui A (PT404)',async()=>{
  const r=await B.c.rpc('discover_people',{p_project:pid});if(codeOf(r.error)!=='PT404')fail(r.error?'cod '+codeOf(r.error):'căutarea a fost PERMISĂ');
 });
 await P('competențe sau roluri căutate nepermise sunt respinse (peste 10, spații la capete, dubluri, rol necunoscut)',async()=>{
  for(const priv of [{sought_skills:Array.from({length:11},(_,i)=>'S'+i)},{sought_skills:[' Marketing']},{sought_skills:['Grădinărit','GRADINARIT']},{sought_roles:['admin']}]){
   const r=await A.c.rpc('save_project',{p_id:pid,p_expected_updated_at:pts,p_status:'draft',p_public:{title:'Test automat — se șterge',looking_for:['colegi']},p_private:priv});if(!r.error)fail('o valoare nepermisă a fost acceptată: '+JSON.stringify(priv))}
  const s=await A.c.from('projects').select('updated_at').eq('id',pid).single();if(s.data?.updated_at!==pts)fail('salvarea respinsă a modificat proiectul');
 });
 await P('A NU poate scrie direct copiile publice ale competențelor și rolurilor căutate',async()=>{
  if(!(await A.c.from('projects').update({sought_skills_public:['Fals']}).eq('id',pid)).error)fail('competențe: operațiunea a fost PERMISĂ');
  if(!(await A.c.from('projects').update({sought_roles_public:['cofondator']}).eq('id',pid)).error)fail('roluri: operațiunea a fost PERMISĂ');
 });
 await P('B și C NU văd competențele și rolurile căutate private ale lui A',async()=>{
  for(const u of [B,...(C?[C]:[])]){const r=await u.c.from('project_private').select('sought_skills,sought_roles').eq('project_id',pid);if(!r.error&&r.data.length)fail(`vizibile pentru ${u.label}`)}
 });
 await P('B NU vede ciorna lui A',async()=>{const r=await B.c.from('projects').select('id').eq('id',pid);if(r.error)return;if(r.data.length)fail('ciorna este vizibilă')});
 await P('B NU vede datele private (finanțe, linkuri)',async()=>{const r=await B.c.from('project_private').select('project_id').eq('project_id',pid);if(r.error)return;if(r.data.length)fail('datele private sunt vizibile')});
 await P('C (Investitor) NU vede ciorna și datele private ale lui A',async()=>{
  if(!C)return 'omis';
  const a=await C.c.from('projects').select('id').eq('id',pid);if(!a.error&&a.data.length)fail('ciorna este vizibilă');
  const b=await C.c.from('project_private').select('project_id').eq('project_id',pid);if(!b.error&&b.data.length)fail('datele private sunt vizibile');
 });
 await P('ciorna temporară NU apare în Descoperă proiecte (nici pentru A, nici pentru B)',async()=>{
  for(const u of [A,B]){const r=await u.c.rpc('discover_projects',{p_limit:50});if(r.error)fail('discover_projects: cod '+codeOf(r.error));if(r.data.some(x=>x.id===pid))fail(`ciorna apare pentru ${u.label}`)}
 });
 await P('B NU poate salva peste proiectul lui A',async()=>{if(!(await B.c.rpc('save_project',{p_id:pid,p_expected_updated_at:pts,p_status:'draft',p_public:{title:'furat'},p_private:{}})).error)fail('operațiunea a fost PERMISĂ')});
 await P('B NU poate schimba starea proiectului lui A',async()=>{if(!(await B.c.rpc('set_project_status',{p_id:pid,p_expected_updated_at:pts,p_status:'published'})).error)fail('operațiunea a fost PERMISĂ')});
 await P('B NU poate modifica sau șterge proiectul lui A',async()=>{mustBeDenied(await B.c.from('projects').update({title:'furat'}).eq('id',pid).select('id'));mustBeDenied(await B.c.from('projects').delete().eq('id',pid).select('id'))});
 await P('B NU poate modifica datele private ale lui A',async()=>mustBeDenied(await B.c.from('project_private').update({plan_links:[]}).eq('project_id',pid).select('project_id')));
 await P('A NU poate schimba proprietarul',async()=>{if(!(await A.c.from('projects').update({owner_id:B.id}).eq('id',pid)).error)fail('operațiunea a fost PERMISĂ')});
 await P('A NU poate scrie direct suma publică a investiției',async()=>{if(!(await A.c.from('projects').update({investment_public:1}).eq('id',pid)).error)fail('operațiunea a fost PERMISĂ')});
 await P('publicarea ciornei incomplete este respinsă (rămâne ciornă)',async()=>{
  const r=await A.c.rpc('set_project_status',{p_id:pid,p_expected_updated_at:pts,p_status:'published'});if(!r.error)fail('proiectul incomplet a fost publicat');
  const s=await A.c.from('projects').select('status').eq('id',pid).single();if(s.data?.status!=='draft')fail('starea s-a schimbat');
 });
 await P('salvarea cu o versiune veche este refuzată (editare simultană)',async()=>{const r=await A.c.rpc('save_project',{p_id:pid,p_expected_updated_at:'2000-01-01T00:00:00Z',p_status:'draft',p_public:{title:'veche'},p_private:{}});if(codeOf(r.error)!=='PT409')fail('cod '+codeOf(r.error))});
 await P('valori nepermise respinse (3 zecimale, link, stadiu, „ce caută”)',async()=>{
  for(const [pub,priv] of [[{title:'t'},{unit_price:'1.234'}],[{title:'t'},{plan_links:['javascript:alert(1)']}],[{title:'t',stage:'MVP'},{}],[{title:'t',looking_for:['admin']},{}]]){
   const r=await A.c.rpc('save_project',{p_id:pid,p_expected_updated_at:pts,p_status:'draft',p_public:pub,p_private:priv});if(!r.error)fail('o valoare nepermisă a fost acceptată')}
  const s=await A.c.from('projects').select('title,updated_at').eq('id',pid).single();if(s.data?.title!=='Test automat — se șterge'||s.data?.updated_at!==pts)fail('salvarea respinsă a modificat proiectul');
 });
 await P('A salvează din nou ciorna cu versiunea curentă',async()=>{const r=await A.c.rpc('save_project',{p_id:pid,p_expected_updated_at:pts,p_status:'draft',p_public:{title:'Test automat — se șterge',city:'Test'},p_private:{monthly_revenue:'0'}});if(r.error)fail('cod '+codeOf(r.error));pts=r.data[0].updated_at});
 await P('A șterge ciorna temporară (doar ID-ul creat acum)',async()=>{const r=await A.c.from('projects').delete().eq('id',pid).eq('status','draft').select('id');if(r.error||r.data.length!==1)fail('ștergerea nu a reușit');tempProject.id=null;
  const left=await A.c.from('project_private').select('project_id').eq('project_id',pid);if(left.data?.length)fail('datele private au rămas')});

 // 2e. Descoperă proiecte — DOAR CITIRE, pe proiectele existente.
 const DP_KEYS=['id','title','summary','industry','stage','city','is_remote','looking_for','investment_public','sought_skills','sought_roles','published_at','owner_id','owner_name','owner_avatar_path'];
 const foldS=v=>String(v).trim().toLocaleLowerCase('ro').replace(/[ăâ]/g,'a').replace(/î/g,'i').replace(/[șş]/g,'s').replace(/[țţ]/g,'t');
 await check('vizitator: nu poate apela discover_projects',async()=>{if(!(await anon.rpc('discover_projects',{})).error)fail('operațiunea a fost PERMISĂ')});
 for(const u of [A,B,...(C?[C]:[])]){
  let rows=null;
  // Diagnostic fără date personale (doar numere): explică verificările „omis” când lista este goală.
  const vis=await u.c.from('projects').select('id,owner_id').eq('status','published').limit(1000);
  const othersPub=vis.error?null:vis.data.filter(x=>x.owner_id!==u.id);
  if(!vis.error)diagnostics.push(`${u.label}: proiecte publicate vizibile ${vis.data.length} — proprii ${vis.data.length-othersPub.length}, ale altor utilizatori ${othersPub.length}${u===A?` (dintre acestea, ale lui B: ${othersPub.filter(x=>x.owner_id===B.id).length})`:''}`);
  await check(`${u.label}: Descoperă proiecte conține toate proiectele publicate ale altor utilizatori (fără proprii)`,async()=>{
   if(vis.error)fail('cod '+codeOf(vis.error));if(othersPub.length>=50)return 'omis';
   const r=await u.c.rpc('discover_projects',{p_limit:50});if(r.error)fail('cod '+codeOf(r.error));
   const got=new Set(r.data.map(x=>x.id));if(got.size!==othersPub.length||othersPub.some(x=>!got.has(x.id)))fail(`lista are ${got.size} proiecte, așteptat ${othersPub.length}`);
   if(!othersPub.length)return 'omis';
  });
  await check(`${u.label}: discover_projects răspunde (migrarea 20261123000000 este aplicată)`,async()=>{const r=await u.c.rpc('discover_projects',{p_limit:50});if(r.error)fail(codeOf(r.error)==='PGRST202'?'funcția lipsește: aplică migrarea 20261123000000_discover_projects.sql':'cod '+codeOf(r.error));rows=r.data??[]});
  await check(`${u.label}: Descoperă proiecte nu include proiectele proprii`,async()=>{if(!rows)fail('lista nu a fost încărcată');if(rows.some(x=>x.owner_id===u.id))fail('apare un proiect propriu')});
  await check(`${u.label}: rezultatele conțin doar câmpuri publice`,async()=>{if(!rows)fail('lista nu a fost încărcată');if(rows.some(x=>Object.keys(x).some(k=>!DP_KEYS.includes(k))))fail('câmp neașteptat')});
  await check(`${u.label}: rezultatele sunt doar proiecte publicate`,async()=>{
   if(!rows)fail('lista nu a fost încărcată');if(!rows.length)return 'omis';
   const st=await u.c.from('projects').select('id,status').in('id',rows.map(x=>x.id));if(st.error)fail('cod '+codeOf(st.error));
   if(st.data.length!==rows.length||st.data.some(x=>x.status!=='published'))fail('apare un proiect nepublicat');
  });
  await check(`${u.label}: investiția apare doar la proiectele care caută investiție`,async()=>{if(!rows)fail('lista nu a fost încărcată');if(rows.some(x=>x.investment_public!=null&&!x.looking_for.includes('investitie')))fail('sumă publică la un proiect care nu caută investiție')});
  await check(`${u.label}: competențele și rolurile căutate apar doar la proiectele care caută colegi sau parteneri (migrarea 20261210000000)`,async()=>{
   if(!rows)fail('lista nu a fost încărcată');
   if(rows.some(x=>!Array.isArray(x.sought_skills)||!Array.isArray(x.sought_roles)))fail('câmpurile lipsesc: aplică migrarea 20261210000000_project_sought_skills.sql');
   if(rows.some(x=>(x.sought_skills.length||x.sought_roles.length)&&!x.looking_for.some(l=>l==='colegi'||l==='parteneri')))fail('valori publice la un proiect care nu caută colegi sau parteneri');
  });
  await check(`${u.label}: „Potrivite cu profilul meu” — fiecare rezultat are o competență sau un rol comun cu profilul`,async()=>{
   const pr=await u.c.from('profiles').select('skills,desired_roles').eq('id',u.id).single();if(pr.error)fail('cod '+codeOf(pr.error));
   const r=await u.c.rpc('discover_projects',{p_limit:50,p_match_me:true});if(r.error)fail(codeOf(r.error)==='PGRST202'?'funcția nouă lipsește: aplică migrarea 20261210000000_project_sought_skills.sql':'cod '+codeOf(r.error));
   const ms=(pr.data.skills??[]).map(foldS),mr=pr.data.desired_roles??[];
   if(!ms.length&&!mr.length){if(r.data.length)fail('profil fără competențe și roluri, dar cu rezultate');return 'omis'}
   if(r.data.some(x=>!x.sought_skills.some(s=>ms.includes(foldS(s)))&&!x.sought_roles.some(o=>mr.includes(o))))fail('rezultat fără nimic în comun');
   const off=await u.c.rpc('discover_projects',{p_limit:50,p_match_me:false});if(off.error)fail('cod '+codeOf(off.error));
   if(!r.data.every(x=>off.data.some(y=>y.id===x.id))&&off.data.length<50)fail('potrivirea a adus proiecte care lipsesc fără filtru');
   if(!r.data.length)return 'omis';
  });
  await check(`${u.label}: filtrul „Rol căutat” și combinarea cu „Potrivite cu profilul meu”`,async()=>{
   const r=await u.c.rpc('discover_projects',{p_limit:50,p_sought_role:'cofondator'});if(r.error)fail('cod '+codeOf(r.error));
   if(r.data.some(x=>!x.sought_roles.includes('cofondator')))fail('rezultat fără rolul căutat');
   const both=await u.c.rpc('discover_projects',{p_limit:50,p_sought_role:'cofondator',p_match_me:true});if(both.error)fail('cod '+codeOf(both.error));
   if(!both.data.every(x=>r.data.some(y=>y.id===x.id)))fail('combinarea nu respectă ambele filtre');
   if(!r.data.length)return 'omis';
  });
  await check(`${u.label}: maximum 50 pe pagină și paginare fără dubluri`,async()=>{
   const big=await u.c.rpc('discover_projects',{p_limit:1000});if(big.error)fail('cod '+codeOf(big.error));if(big.data.length>50)fail('peste 50');
   const a=await u.c.rpc('discover_projects',{p_limit:1});if(a.error)fail('cod '+codeOf(a.error));if(!a.data.length)return 'omis';
   const b=await u.c.rpc('discover_projects',{p_limit:50,p_after_published_at:a.data[0].published_at,p_after_id:a.data[0].id});if(b.error)fail('cod '+codeOf(b.error));
   if(b.data.some(x=>x.id===a.data[0].id))fail('același proiect pe două pagini');
  });
  await check(`${u.label}: plafonul de investiție — doar proiecte care caută investiție; „de stabilit” doar la cerere`,async()=>{
   const cap=await u.c.rpc('discover_projects',{p_limit:50,p_max_investment:999999999999});if(cap.error)fail('cod '+codeOf(cap.error));
   if(cap.data.some(x=>!x.looking_for.includes('investitie')||x.investment_public==null))fail('plafonul include proiecte fără sumă sau care nu caută investiție');
   const inc=await u.c.rpc('discover_projects',{p_limit:50,p_max_investment:999999999999,p_include_unknown_investment:true});if(inc.error)fail('cod '+codeOf(inc.error));
   if(inc.data.some(x=>!x.looking_for.includes('investitie')))fail('apare un proiect care nu caută investiție');
   if(!cap.data.every(x=>inc.data.some(y=>y.id===x.id)))fail('includerea sumelor necunoscute a eliminat rezultate');
  });
 }

 // 3. Roluri nepermise și operațiile proprietarului
 for(const me of [A,B]){
  const init=initial[me.label];
  for(const role of ['admin','verified_investor','service_role'])
   await check(`${me.label}: NU își poate atribui rolul „${role}”`,async()=>{if(!(await me.c.from('profile_roles').insert({user_id:me.id,role})).error)fail('operațiunea a fost PERMISĂ')});
  await check(`${me.label}: NU poate crea un al doilea profil`,async()=>{if(!(await me.c.rpc('complete_profile',{p_display_name:'Al doilea profil',p_role:'creator'})).error)fail('operațiunea a fost PERMISĂ')});
  await check(`${me.label}: vede doar propriile date private`,async()=>{const r=await me.c.from('profiles_private').select('link');mustSucceed(r,1)});
  await check(`${me.label}: își poate salva profilul`,async()=>mustSucceed(await me.c.from('profiles').update({bio:init.profile.bio}).eq('id',me.id).select('id'),1));
  await check(`${me.label}: salvează intențiile, competențele, rolul dorit și orele; persistă și sunt vizibile celuilalt cont`,async()=>{
   const temp={wants_to_develop:!init.profile.wants_to_develop,wants_to_join:true,skills:['Test participare','Marketing'],desired_roles:['cofondator','team_leader'],weekly_hours:7};
   try{
    mustSucceed(await me.c.from('profiles').update(temp).eq('id',me.id).select('id'),1);
    const fresh=client();const {error:e}=await fresh.auth.signInWithPassword({email:env[`BUILDIT_TEST_${me.label}_EMAIL`],password:env[`BUILDIT_TEST_${me.label}_PASSWORD`]});if(e)fail('reconectarea a eșuat');
    const own=await fresh.from('profiles').select(PARTICIPATION_COLS.join(',')).eq('id',me.id).single();await fresh.auth.signOut({scope:'local'});
    if(own.error||!same(own.data,temp))fail('valorile citite după reconectare diferă');
    const seen=await other(me).c.from('profiles').select(PARTICIPATION_COLS.join(',')).eq('id',me.id).single();
    if(seen.error||!same(seen.data,temp))fail('celălalt cont nu vede aceleași valori');
    const roles=await me.c.from('profile_roles').select('role').eq('user_id',me.id);if(!same(roles.data.map(x=>x.role).sort(),init.roles))fail('rolurile de cont s-au schimbat');
   }finally{const v=init.profile;await me.c.from('profiles').update({wants_to_develop:v.wants_to_develop,wants_to_join:v.wants_to_join,skills:v.skills,desired_roles:v.desired_roles,weekly_hours:v.weekly_hours}).eq('id',me.id)}
  });
  await check(`${me.label}: valori nepermise de participare sunt refuzate`,async()=>{
   for(const bad of [{desired_roles:['admin']},{weekly_hours:0},{weekly_hours:169},{skills:['Design','design']},{skills:['x'.repeat(41)]}])
    if(!(await me.c.from('profiles').update(bad).eq('id',me.id)).error)fail('o valoare nepermisă a fost acceptată ('+Object.keys(bad)[0]+')');
  });
  await check(`${me.label}: își poate salva datele private`,async()=>mustSucceed(await me.c.from('profiles_private').update({link:init.priv.link}).eq('id',me.id).select('id'),1));
  await check(`${me.label}: regula permite adăugarea rolurilor proprii (verificat fără activare)`,async()=>{
   const r=await me.c.from('profile_roles').insert({user_id:me.id,role:init.roles[0]});
   if(!r.error)fail('rolul a fost adăugat de două ori');
   if(codeOf(r.error)!=='23505')fail('cererea a fost oprită de regula de acces (cod '+codeOf(r.error)+')');
  });
  await check(`${me.label}: își poate încărca propria fotografie`,async()=>{
   const body=init.photo?init.photo.buf:TINY_JPEG,type=init.photo?init.photo.type:'image/jpeg';
   mustSucceed(await me.c.storage.from(BUCKET).upload(photoPath(me.id),body,{contentType:type,upsert:true}));
   const after=await readPhoto(me,photoPath(me.id));
   if(after?.hash!==sha(body))fail('fotografia încărcată nu corespunde');
   if(!init.photo)await me.c.storage.from(BUCKET).remove([photoPath(me.id)]);
  });
  await check(`${me.label}: bucket-ul refuză alte tipuri de fișiere`,async()=>{if(!(await me.c.storage.from(BUCKET).upload(photoPath(me.id),Buffer.from('test'),{contentType:'text/html',upsert:true})).error)fail('fișierul a fost acceptat (va fi restaurat)')});
  await check(`${me.label}: bucket-ul refuză fișiere peste 1 MB`,async()=>{if(!(await me.c.storage.from(BUCKET).upload(photoPath(me.id),Buffer.concat([TINY_JPEG,Buffer.alloc(1100*1024)]),{contentType:'image/jpeg',upsert:true})).error)fail('fișierul a fost acceptat (va fi restaurat)')});
 }
 // 2f. Etapa 7 · Cereri de colaborare. Fără Match-uri pe buildit-dev: un Match rămâne în istoric (statistici)
 //     și nu poate fi șters fără drepturi administrative. Se folosește UN proiect temporar publicat al lui A
 //     („Test automat — se șterge”); la final este retras și șters, iar cererile lui dispar odată cu el
 //     (ștergere în cascadă), deci nu rămân date și limitele anti-spam nu sunt consumate.
 const MISSING7='funcțiile lipsesc: aplică migrarea 20261220000000_collab_requests.sql';
 const rpc7=async(u,fn,args)=>{const r=await u.c.rpc(fn,args);if(codeOf(r.error)==='PGRST202')fail(MISSING7);return r};
 await check('vizitator: nu poate citi sau trimite cereri de colaborare',async()=>{
  for(const [fn,args] of [['my_collab_requests',{}],['my_collab_matches',{}],['send_collab_request',{p_project:'00000000-0000-4000-8000-000000000000'}]])if(!(await anon.rpc(fn,args)).error)fail(fn+': operațiunea a fost PERMISĂ');
  mustBeDenied(await anon.from('collab_requests').select('id'));mustBeDenied(await anon.from('collab_matches').select('id'));
 });
 for(const u of [A,B,...(C?[C]:[])]){
  await check(`${u.label}: listele de cereri și Match-uri răspund și conțin doar cereri proprii (migrarea 20261220000000 este aplicată)`,async()=>{
   const r=await rpc7(u,'my_collab_requests',{});if(r.error)fail('cod '+codeOf(r.error));
   const t=await u.c.from('collab_requests').select('owner_id,member_id').limit(1000);if(t.error)fail('cod '+codeOf(t.error));
   if(t.data.some(x=>x.owner_id!==u.id&&x.member_id!==u.id))fail('sunt vizibile cereri ale altor persoane');
   const m=await u.c.from('collab_matches').select('owner_id,member_id').limit(1000);if(m.error)fail('cod '+codeOf(m.error));
   if(m.data.some(x=>x.owner_id!==u.id&&x.member_id!==u.id))fail('sunt vizibile Match-uri ale altor persoane');
   const mm=await rpc7(u,'my_collab_matches',{});if(mm.error)fail('cod '+codeOf(mm.error));
   if(mm.data.some(x=>x.ended_at&&(x.other_email||x.other_link)))fail('contact afișat într-o conexiune încheiată');
  });
  await check(`${u.label}: NU poate scrie direct în tabelele de cereri și Match-uri`,async()=>{
   if(!(await u.c.from('collab_requests').insert({project_id:'00000000-0000-4000-8000-000000000000',kind:'solicitare',owner_id:u.id,member_id:u.id})).error)fail('inserare PERMISĂ');
   mustBeDenied(await u.c.from('collab_requests').update({status:'acceptata'}).eq('member_id',u.id).select('id'));
   mustBeDenied(await u.c.from('collab_matches').update({ended_at:null}).eq('member_id',u.id).select('id'));
   mustBeDenied(await u.c.from('collab_matches').delete().eq('member_id',u.id).select('id'));
  });
 }
 await check('C (exclusiv Investitor): NU poate trimite cereri de colaborare (42501)',async()=>{
  if(!cOk)return 'omis';const pr=(await C.c.rpc('discover_projects',{p_limit:50,p_looking_for:['colegi','parteneri']})).data?.[0];if(!pr)return 'omis';
  const r=await rpc7(C,'send_collab_request',{p_project:pr.id});if(codeOf(r.error)!=='42501')fail(r.error?'cod '+codeOf(r.error):'cererea a fost PERMISĂ');
 });
 const bJoins=!!initial.B.profile?.wants_to_join&&initial.B.roles.includes('creator');
 const canCollab=initial.A.roles.includes('creator')&&bJoins&&(projectCountBefore??20)<20;
 let cp=null,cts=null,breq=null;
 const Q=(name,fn)=>check(`cereri: ${name}`,async()=>{if(!canCollab||(!cp&&!name.startsWith('A publică')))return 'omis';return fn()});
 await Q('A publică un proiect TEMPORAR care caută colegi (se șterge la final)',async()=>{
  const r=await A.c.rpc('save_project',{p_id:null,p_expected_updated_at:null,p_status:'published',p_public:{title:'Test automat — se șterge',summary:'Proiect temporar creat de testul automat.',industry:'IT & Tech',stage:'idee',is_remote:true,looking_for:['colegi']},p_private:{}});
  if(r.error)fail('cod '+codeOf(r.error));cp=r.data?.[0]?.id;cts=r.data?.[0]?.updated_at;tempCollab.id=cp;if(!cp)fail('fără ID');
 });
 await Q('B trimite o solicitare; a doua trimitere întoarce aceeași cerere (fără dublură)',async()=>{
  const r=await rpc7(B,'send_collab_request',{p_project:cp,p_message:'Test automat'});if(codeOf(r.error)==='PT429')return 'omis';if(r.error)fail('cod '+codeOf(r.error));
  breq=r.data[0].request_id;if(r.data[0].request_status!=='in_asteptare')fail('stare '+r.data[0].request_status);
  const again=await B.c.rpc('send_collab_request',{p_project:cp});if(again.error||again.data[0].request_id!==breq)fail('a fost creată o a doua cerere');
 });
 await Q('A vede solicitarea primită, cu mesajul; B o vede ca trimisă',async()=>{
  if(!breq)return 'omis';
  const a=(await A.c.rpc('my_collab_requests')).data?.find(x=>x.id===breq);if(!a||!a.incoming||a.message!=='Test automat'||a.status!=='in_asteptare')fail('A nu vede cererea corect');
  const b=(await B.c.rpc('my_collab_requests')).data?.find(x=>x.id===breq);if(!b||b.incoming)fail('B nu vede cererea corect');
 });
 await Q('C și vizitatorul NU văd cererea dintre A și B',async()=>{
  if(!breq)return 'omis';mustBeDenied(await anon.from('collab_requests').select('id').eq('id',breq));
  if(C){const r=await C.c.from('collab_requests').select('id').eq('id',breq);if(!r.error&&r.data.length)fail('vizibilă pentru C')}
 });
 await Q('B NU își poate accepta propria cerere; A NU o poate retrage (42501)',async()=>{
  if(!breq)return 'omis';
  if(codeOf((await B.c.rpc('respond_collab_request',{p_request:breq,p_accept:true})).error)!=='42501')fail('B a putut răspunde');
  if(codeOf((await A.c.rpc('withdraw_collab_request',{p_request:breq})).error)!=='42501')fail('A a putut retrage');
 });
 await Q('mesaj peste 500 de caractere respins (22001)',async()=>{const r=await B.c.rpc('send_collab_request',{p_project:cp,p_message:'a'.repeat(501)});if(codeOf(r.error)!=='22001')fail(r.error?'cod '+codeOf(r.error):'acceptat')});
 await Q('B retrage solicitarea; a doua retragere → PT409; A nu mai vede cererea retrasă, B da; B poate trimite din nou imediat',async()=>{
  if(!breq)return 'omis';
  const w=await B.c.rpc('withdraw_collab_request',{p_request:breq});if(w.error)fail('cod '+codeOf(w.error));
  if(codeOf((await B.c.rpc('withdraw_collab_request',{p_request:breq})).error)!=='PT409')fail('a doua retragere nu a fost refuzată');
  // Ajustarea 20261222000000: cererea retrasă rămâne doar a expeditorului.
  const MISSING7B='destinatarul vede cererea retrasă: aplică migrarea 20261222000000_collab_withdrawn_sender_only.sql';
  if((await A.c.rpc('my_collab_requests')).data?.some(x=>x.id===breq))fail(MISSING7B);
  const direct=await A.c.from('collab_requests').select('id').eq('id',breq);if(direct.data?.length)fail(MISSING7B);
  if(!(await B.c.rpc('my_collab_requests')).data?.some(x=>x.id===breq&&x.status==='retrasa'))fail('expeditorul nu mai vede cererea retrasă');
  const r=await B.c.rpc('send_collab_request',{p_project:cp});if(r.error)fail('retrimiterea a fost refuzată (cod '+codeOf(r.error)+')');breq=r.data[0].request_id;
 });
 await Q('A refuză; B NU poate retrimite aceeași solicitare 30 de zile (PT423)',async()=>{
  if(!breq)return 'omis';
  const r=await A.c.rpc('respond_collab_request',{p_request:breq,p_accept:false});if(r.error||r.data[0].request_status!=='refuzata')fail('refuzul nu a reușit');
  if(codeOf((await B.c.rpc('send_collab_request',{p_project:cp})).error)!=='PT423')fail('retrimiterea nu a fost blocată');
  const b=(await B.c.rpc('my_collab_requests')).data?.find(x=>x.id===breq);if(!b?.retry_after)fail('B nu vede data de la care poate retrimite');
 });
 await Q('A poate invita B (celălalt sens nu este blocat); retragerea proiectului închide automat invitația',async()=>{
  if(!breq)return 'omis';
  const r=await A.c.rpc('send_collab_request',{p_project:cp,p_person:B.id});if(r.error||r.data[0].request_status!=='in_asteptare')fail(r.error?'cod '+codeOf(r.error):'stare '+r.data[0].request_status);
  const inv=r.data[0].request_id;
  const s=await A.c.rpc('set_project_status',{p_id:cp,p_expected_updated_at:cts,p_status:'draft'});if(s.error)fail('retragerea proiectului: cod '+codeOf(s.error));cts=s.data?.[0]?.updated_at;
  const b=(await B.c.rpc('my_collab_requests')).data?.find(x=>x.id===inv);if(b?.status!=='inchisa'||b.close_reason!=='proiect_indisponibil')fail('invitația nu a fost închisă automat');
  if(codeOf((await B.c.rpc('send_collab_request',{p_project:cp})).error)!=='PT404')fail('proiectul retras acceptă cereri');
 });
 await Q('niciun Match creat de test',async()=>{const m=await A.c.from('collab_matches').select('id').eq('project_id',cp);if(m.error)fail('cod '+codeOf(m.error));if(m.data.length)fail('există un Match pentru proiectul temporar')});
 await Q('A șterge proiectul temporar; cererile lui dispar (fără date reziduale)',async()=>{
  if(!(await cleanupCollab()))fail('ștergerea nu a reușit; ID-ul este afișat mai jos');
  for(const u of [A,B]){const r=await u.c.from('collab_requests').select('id').eq('project_id',cp);if(r.data?.length)fail(`au rămas cereri vizibile pentru ${u.label}`)}
 });
 if(!canCollab)diagnostics.push(`cereri (scrieri): omise — ${!initial.A.roles.includes('creator')?'A nu are rolul Creator':!bJoins?'B nu are rolul Creator și „Vreau să mă alătur” (profilul lui B nu este modificat de test)':'A are deja 20 de proiecte'}`);

 // 2g. Etapa 8 · Investitori. C (exclusiv Investitor) este investitorul; A este creatorul.
 //     Fără Match-uri (rămân în istoric pentru statistici). Un proiect TEMPORAR publicat al lui A, cu ofertă,
 //     este retras și șters la final; cererile, oferta și salvările lui dispar odată cu el (ștergere în cascadă).
 //     Profilul lui C NU este modificat (opțiunea „Accept propuneri” rămâne cum era).
 const MISSING8='funcțiile lipsesc: aplică migrarea 20261229000000_investor_connections.sql';
 const miss8=e=>['PGRST202','42883','PGRST205','42P01','42703','PGRST204'].includes(codeOf(e));
 const rpc8=async(u,fn,args)=>{const r=await u.c.rpc(fn,args);if(miss8(r.error))fail(MISSING8);return r};
 await check('vizitator: nu poate citi oportunități, investitori, oferte, cereri sau salvări de investiții',async()=>{
  for(const [fn,args] of [['discover_opportunities',{}],['discover_investors',{}],['my_invest_requests',{}],['my_invest_matches',{}],['my_saved_projects',{}],['send_invest_request',{p_project:'00000000-0000-4000-8000-000000000000'}]])if(!(await anon.rpc(fn,args)).error)fail(fn+': operațiunea a fost PERMISĂ');
  for(const t of ['project_offers','invest_requests','invest_matches','saved_projects'])mustBeDenied(await anon.from(t).select('*').limit(1));
 });
 for(const u of [A,B,...(C?[C]:[])]){
  await check(`${u.label}: statisticile platformei NU sunt disponibile utilizatorilor (E6 modificată; doar administratorul, etapa 9)`,async()=>{
   const r=await u.c.rpc('platform_stats');if(!r.error)fail('statisticile au fost returnate');
  });
  await check(`${u.label}: cererile, Match-urile și salvările de investiții vizibile sunt doar proprii; scrierea directă este refuzată`,async()=>{
   const q=await u.c.from('invest_requests').select('owner_id,investor_id').limit(1000);if(miss8(q.error))fail(MISSING8);if(q.error)fail('cod '+codeOf(q.error));
   if(q.data.some(x=>x.owner_id!==u.id&&x.investor_id!==u.id))fail('sunt vizibile cereri ale altor persoane');
   const m=await u.c.from('invest_matches').select('owner_id,investor_id').limit(1000);if(m.error)fail('cod '+codeOf(m.error));
   if(m.data.some(x=>x.owner_id!==u.id&&x.investor_id!==u.id))fail('sunt vizibile Match-uri ale altor persoane');
   const sv=await u.c.from('saved_projects').select('user_id').limit(1000);if(sv.error)fail('cod '+codeOf(sv.error));
   if(sv.data.some(x=>x.user_id!==u.id))fail('sunt vizibile salvările altor persoane');
   if(!(await u.c.from('invest_requests').insert({project_id:'00000000-0000-4000-8000-000000000000',kind:'interes',owner_id:u.id,investor_id:u.id})).error)fail('inserare PERMISĂ în invest_requests');
   if(!(await u.c.from('invest_matches').insert({project_id:'00000000-0000-4000-8000-000000000000',owner_id:u.id,investor_id:u.id})).error)fail('inserare PERMISĂ în invest_matches');
   mustBeDenied(await u.c.from('invest_requests').update({status:'acceptata'}).eq('investor_id',u.id).select('id'));
   mustBeDenied(await u.c.from('invest_matches').delete().eq('investor_id',u.id).select('id'));
  });
  await check(`${u.label}: lista Investitorilor nu conține bugete sau date private`,async()=>{
   const r=await rpc8(u,'discover_investors',{p_limit:50});if(r.error)fail('cod '+codeOf(r.error));
   const allowed=['avatar_path','bio','city','company','created_at','display_name','id','industries','objectives'];
   if(r.data.some(x=>Object.keys(x).some(k=>!allowed.includes(k))))fail('câmpuri neașteptate în listă');
   if(r.data.some(x=>x.id===u.id))fail('propriul profil apare în listă');
  });
 }
 const cOpen=C?(await C.c.from('profiles').select('open_to_proposals').eq('id',C.id).maybeSingle()).data?.open_to_proposals:null;
 await check('C (Investitor): Oportunitățile conțin doar proiecte publicate ale altora care caută investiție, cu oferta',async()=>{
  if(!C)return 'omis';const r=await rpc8(C,'discover_opportunities',{p_limit:50});if(r.error)fail('cod '+codeOf(r.error));
  if(r.data.some(x=>x.owner_id===C.id||!x.looking_for?.includes('investitie')))fail('proiecte neeligibile în listă');
  if(r.data.some(x=>!('offer' in x)||!('saved' in x)))fail('lipsesc câmpurile offer/saved');
  if(r.data.some(x=>Object.keys(x).some(k=>/budget|financial|plan_links|revenue|costs/.test(k))))fail('date private în listă');
 });
 const canInvest=!!C&&cOk&&initial.A.roles.includes('creator')&&(projectCountBefore??20)<19;
 let ip=null,ireq=null;
 const I=(name,fn)=>check(`investiții: ${name}`,async()=>{if(!canInvest||(!ip&&!name.startsWith('A publică')))return 'omis';return fn()});
 const OFFER={types:['participatie'],equity_pct:10,purpose:'Test automat — destinația investiției.',multiple_investors:false};
 const pubInv={title:'Test automat investiții — se șterge',summary:'Proiect temporar creat de testul automat.',industry:'IT & Tech',stage:'idee',is_remote:true,looking_for:['investitie']};
 await I('A publică un proiect TEMPORAR care caută investiție: fără ofertă → PT428 (nimic salvat); cu ofertă → publicat',async()=>{
  const bad=await A.c.rpc('save_project',{p_id:null,p_expected_updated_at:null,p_status:'published',p_public:pubInv,p_private:{}});
  if(!bad.error){tempInvest.id=bad.data?.[0]?.id;fail('proiectul fără ofertă a fost PUBLICAT (va fi șters)')}
  if(codeOf(bad.error)!=='PT428')fail(miss8(bad.error)?MISSING8:'cod '+codeOf(bad.error)+' (așteptat PT428; aplică migrarea 20261229000000_investor_connections.sql)');
  const r=await A.c.rpc('save_project',{p_id:null,p_expected_updated_at:null,p_status:'published',p_public:{...pubInv,offer:OFFER},p_private:{}});
  if(r.error)fail('cod '+codeOf(r.error));ip=r.data?.[0]?.id;tempInvest.id=ip;if(!ip)fail('fără ID');
  const o=await C.c.from('project_offers').select('types,equity_pct,purpose').eq('project_id',ip).maybeSingle();
  if(o.error||!o.data||!same(o.data.types,['participatie'])||Number(o.data.equity_pct)!==10)fail('oferta nu este vizibilă corect pentru un utilizator autentificat');
 });
 await I('B NU poate modifica oferta proiectului lui A',async()=>{mustBeDenied(await B.c.from('project_offers').update({purpose:OFFER.purpose}).eq('project_id',ip).select('project_id'))});
 await I(`A propune proiectul lui C: ${cOpen?'C acceptă propuneri → cerere în așteptare, apoi retrasă de A':'C nu acceptă propuneri → refuzat (PT404)'}`,async()=>{
  const r=await rpc8(A,'send_invest_request',{p_project:ip,p_investor:C.id,p_message:'Test automat'});if(codeOf(r.error)==='PT429')return 'omis';
  if(!cOpen){if(codeOf(r.error)!=='PT404')fail(r.error?'cod '+codeOf(r.error):'propunerea a fost PERMISĂ fără acordul investitorului');return}
  if(r.error||r.data[0].request_status!=='in_asteptare')fail(r.error?'cod '+codeOf(r.error):'stare '+r.data[0].request_status);
  const w=await A.c.rpc('withdraw_invest_request',{p_request:r.data[0].request_id});if(w.error)fail('retragerea: cod '+codeOf(w.error));
 });
 await I('C își arată interesul; a doua trimitere întoarce aceeași cerere; A o vede ca primită pe proiectul propriu; B NU o vede',async()=>{
  const r=await rpc8(C,'send_invest_request',{p_project:ip,p_message:'Test automat'});if(codeOf(r.error)==='PT429')return 'omis';if(r.error)fail('cod '+codeOf(r.error));
  ireq=r.data[0].request_id;if(r.data[0].request_status!=='in_asteptare')fail('stare '+r.data[0].request_status);
  const again=await C.c.rpc('send_invest_request',{p_project:ip});if(again.error||again.data[0].request_id!==ireq)fail('a fost creată o a doua cerere');
  const a=(await A.c.rpc('my_invest_requests')).data?.find(x=>x.id===ireq);if(!a||!a.incoming||!a.is_owner||a.message!=='Test automat')fail('A nu vede cererea corect');
  const b=await B.c.from('invest_requests').select('id').eq('id',ireq);if(!b.error&&b.data.length)fail('cererea este vizibilă pentru B');
  if(((await B.c.rpc('my_invest_requests')).data??[]).some(x=>x.id===ireq))fail('cererea apare în lista lui B');
 });
 await I('C NU își poate accepta propriul interes; A NU îl poate retrage (42501); mesaj peste 500 de caractere → 22001',async()=>{
  if(!ireq)return 'omis';
  if(codeOf((await C.c.rpc('respond_invest_request',{p_request:ireq,p_accept:true})).error)!=='42501')fail('C a putut răspunde');
  if(codeOf((await A.c.rpc('withdraw_invest_request',{p_request:ireq})).error)!=='42501')fail('A a putut retrage');
  if(codeOf((await C.c.rpc('send_invest_request',{p_project:ip,p_message:'a'.repeat(501)})).error)!=='22001')fail('mesajul lung a fost acceptat');
 });
 await I('C retrage interesul; a doua retragere → PT409; A nu mai vede cererea; C poate trimite din nou',async()=>{
  if(!ireq)return 'omis';
  const w=await C.c.rpc('withdraw_invest_request',{p_request:ireq});if(w.error)fail('cod '+codeOf(w.error));
  if(codeOf((await C.c.rpc('withdraw_invest_request',{p_request:ireq})).error)!=='PT409')fail('a doua retragere nu a fost refuzată');
  if((await A.c.rpc('my_invest_requests')).data?.some(x=>x.id===ireq))fail('destinatarul vede cererea retrasă');
  const r=await C.c.rpc('send_invest_request',{p_project:ip});if(r.error)fail('retrimiterea a fost refuzată (cod '+codeOf(r.error)+')');ireq=r.data[0].request_id;
 });
 await I('A refuză; C NU poate retrimite 30 de zile (PT423) și vede data',async()=>{
  if(!ireq)return 'omis';
  const r=await A.c.rpc('respond_invest_request',{p_request:ireq,p_accept:false});if(r.error||r.data[0].request_status!=='refuzata')fail('refuzul nu a reușit');
  if(codeOf((await C.c.rpc('send_invest_request',{p_project:ip})).error)!=='PT423')fail('retrimiterea nu a fost blocată');
  if(!(await C.c.rpc('my_invest_requests')).data?.find(x=>x.id===ireq)?.retry_after)fail('C nu vede data de la care poate retrimite');
 });
 await I('C salvează proiectul și îl elimină; A NU își poate salva propriul proiect',async()=>{
  const s1=await C.c.from('saved_projects').insert({project_id:ip});if(s1.error)fail('salvarea: cod '+codeOf(s1.error));
  if(!(await C.c.rpc('my_saved_projects')).data?.some(x=>x.project_id===ip))fail('proiectul nu apare în „Salvate”');
  if(!(await A.c.from('saved_projects').insert({project_id:ip})).error){await A.c.from('saved_projects').delete().eq('project_id',ip);fail('A a putut salva propriul proiect')}
  const d=await C.c.from('saved_projects').delete().eq('project_id',ip).select('project_id');if(d.error||d.data?.length!==1)fail('eliminarea nu a reușit');
 });
 await I('niciun Match creat de test',async()=>{const m=await A.c.from('invest_matches').select('id').eq('project_id',ip);if(m.error)fail('cod '+codeOf(m.error));if(m.data.length)fail('există un Match pentru proiectul temporar')});
 await I('A retrage și șterge proiectul temporar; cererile, oferta și salvările lui dispar',async()=>{
  if(!(await cleanupInvest()))fail('ștergerea nu a reușit; ID-ul este afișat mai jos');
  for(const u of [A,C]){const r=await u.c.from('invest_requests').select('id').eq('project_id',ip);if(r.data?.length)fail(`au rămas cereri vizibile pentru ${u.label}`)}
  const o=await A.c.from('project_offers').select('project_id').eq('project_id',ip);if(o.data?.length)fail('oferta a rămas');
 });
 if(!canInvest)diagnostics.push(`investiții (scrieri): omise — ${!C?'lipsește contul C (Investitor)':!cOk?'contul C nu este exclusiv Investitor':!initial.A.roles.includes('creator')?'A nu are rolul Creator':'A are prea multe proiecte'}`);

 // 2h. Etapa 9 · Administrare. Utilizatorii obișnuiți NU au acces la statistici; contul dedicat de administrator
 //     (opțional, secretele BUILDIT_TEST_ADMIN_*) le vede. Doar citiri: nu se modifică nimic.
 const MISSING9='funcțiile lipsesc: aplică migrarea 20261230000000_admin_panel.sql';
 const miss9=e=>['PGRST202','42883'].includes(codeOf(e));
 await check('vizitator: nu poate apela funcțiile de administrare',async()=>{
  for(const fn of ['am_i_admin','admin_platform_stats'])if(!(await anon.rpc(fn)).error)fail(fn+': operațiunea a fost PERMISĂ');
 });
 for(const u of [A,B,...(C?[C]:[])]){
  await check(`${u.label}: NU este administrator și NU poate citi statisticile platformei (42501; migrarea 20261230000000 este aplicată)`,async()=>{
   const me=await u.c.rpc('am_i_admin');if(miss9(me.error))fail(MISSING9);if(me.error)fail('cod '+codeOf(me.error));if(me.data!==false)fail('contul apare ca administrator');
   const r=await u.c.rpc('admin_platform_stats');if(!r.error)fail('statisticile au fost returnate unui utilizator obișnuit');if(codeOf(r.error)!=='42501')fail('cod '+codeOf(r.error)+' (așteptat 42501)');
   if(!(await u.c.schema('private').from('admins').select('user_id').limit(1)).error)fail('lista administratorilor este accesibilă');
  });
 }
 await check('administrator: contul dedicat vede statisticile agregate, coerente, fără identificatori',async()=>{
  if(!Z)return 'omis';
  const me=await Z.c.rpc('am_i_admin');if(miss9(me.error))fail(MISSING9);if(me.data!==true)fail('contul nu este administrator: rulează comanda de acordare din docs/etapa-9-administrare.md');
  const r=await Z.c.rpc('admin_platform_stats');if(r.error)fail('cod '+codeOf(r.error));const s=r.data?.[0];if(!s)fail('fără rezultat');
  const keys=['users_total','users_creators','users_investors','users_both','projects_total','projects_published','projects_draft','creator_matches_total','creator_matches_active','creator_matches_ended','investor_connections_total','investor_connections_active','investor_connections_ended','generated_at'];
  if(!same(Object.keys(s).sort(),[...keys].sort()))fail('câmpuri neașteptate');
  const n=k=>Number(s[k]);
  if(n('projects_total')!==n('projects_published')+n('projects_draft'))fail('proiectele nu se adună');
  if(n('creator_matches_total')!==n('creator_matches_active')+n('creator_matches_ended'))fail('Match-urile nu se adună');
  if(n('investor_connections_total')!==n('investor_connections_active')+n('investor_connections_ended'))fail('conexiunile nu se adună');
  if(n('users_both')>Math.min(n('users_creators'),n('users_investors'))||n('users_creators')+n('users_investors')-n('users_both')>n('users_total'))fail('rolurile nu sunt coerente cu totalul');
  if(n('users_total')<2)fail('prea puțini utilizatori (A și B trebuie numărați)');
  const own=await Z.c.from('profiles').select('id').eq('id',Z.id);if(own.data?.length)fail('contul de administrator are profil public (trebuie să fie dedicat)');
 });
 if(!Z)diagnostics.push('administrare: verificările contului de administrator omise — lipsesc secretele BUILDIT_TEST_ADMIN_* (opțional)');

}

let restored={A:[],B:[]};
var tempProject={id:null},tempCollab={id:null},tempInvest={id:null},projectCountBefore=null,cRoles=null;
const diagnostics=[];
// Etapa 7: retrage și șterge proiectul temporar (doar ID-ul creat în această rulare); cererile se șterg în cascadă.
async function cleanupCollab(){
 if(!tempCollab.id)return true;
 const cur=await A.c.from('projects').select('status,updated_at').eq('id',tempCollab.id).maybeSingle();
 if(cur.data?.status==='published')await A.c.rpc('set_project_status',{p_id:tempCollab.id,p_expected_updated_at:cur.data.updated_at,p_status:'draft'});
 const r=await A.c.from('projects').delete().eq('id',tempCollab.id).eq('owner_id',A.id).eq('status','draft').select('id');
 if(r.error||r.data?.length!==1)return false;
 tempCollab.id=null;return true;
}
// Etapa 8: același tip de curățenie pentru proiectul temporar cu ofertă.
async function cleanupInvest(){
 if(!tempInvest.id)return true;
 const cur=await A.c.from('projects').select('status,updated_at').eq('id',tempInvest.id).maybeSingle();
 if(cur.data?.status==='published')await A.c.rpc('set_project_status',{p_id:tempInvest.id,p_expected_updated_at:cur.data.updated_at,p_status:'draft'});
 const r=await A.c.from('projects').delete().eq('id',tempInvest.id).eq('owner_id',A.id).eq('status','draft').select('id');
 if(r.error||r.data?.length!==1)return false;
 tempInvest.id=null;return true;
}
try{await run()}
finally{
 // Curățenie: doar ciorna temporară creată în această rulare (după ID).
 if(tempProject.id){await A.c.from('projects').delete().eq('id',tempProject.id).eq('status','draft');tempProject.id=null}
 if(tempCollab.id&&!(await cleanupCollab().catch(()=>false)))console.log(`Atenție: proiectul temporar al testului de cereri nu a putut fi șters; șterge-l manual din contul A (ID ${tempCollab.id}).`);
 if(tempInvest.id&&!(await cleanupInvest().catch(()=>false)))console.log(`Atenție: proiectul temporar al testului de investiții nu a putut fi șters; șterge-l manual din contul A (ID ${tempInvest.id}).`);
 if(projectCountBefore!=null)await check('A: numărul de proiecte existente a rămas neschimbat',async()=>{const r=await A.c.from('projects').select('id',{count:'exact',head:true}).eq('owner_id',A.id);if(r.count!==projectCountBefore)fail('numărul de proiecte diferă')});
 for(const u of [A,B])restored[u.label]=await restore(u).catch(()=>['restaurarea a eșuat']);
 for(const u of [A,B])await check(`${u.label}: profilul, datele private, rolurile și fotografia au rămas neschimbate`,async()=>{if(!(await unchanged(u)))fail('starea finală diferă de cea inițială')});
 // scope local: închide doar sesiunile acestui script, nu și pe cele din browser sau telefon
 if(C){
  // Curățenie de siguranță: doar proiectele create neașteptat de C în această rulare.
  if(cTemp.size){const ids=[...cTemp];const msg=await cleanupC(ids);console.log(`Atenție: contul C a putut crea ${ids.length} proiect(e) temporar(e); ${msg}.${cTemp.size?' ID-uri rămase: '+[...cTemp].join(', '):''}`)}
  if(cRoles)await check('C: rolurile contului C au rămas neschimbate',async()=>{const ro=await C.c.from('profile_roles').select('role').eq('user_id',C.id);if(!same(ro.data?.map(x=>x.role).sort(),cRoles))fail('rolurile diferă')});
 }
 await Promise.all([A.c.auth.signOut({scope:'local'}),B.c.auth.signOut({scope:'local'}),C?.c.auth.signOut({scope:'local'}),Z?.c.auth.signOut({scope:'local'})]);
}

if(diagnostics.length){console.log('Diagnostic (doar numere, fără date personale):');for(const d of diagnostics)console.log('  '+d)}
for(const r of results)console.log(`${r.status.padEnd(4)} ${r.name}${r.why?' — '+r.why:''}`);
for(const u of ['A','B'])if(restored[u].length)console.log(`Atenție: pentru contul ${u} a fost necesară restaurarea (${restored[u].join(', ')}).`);
const failed=results.filter(r=>r.status==='FAIL').length,skipped=results.filter(r=>r.status==='omis').length;
console.log(`\nRezultat pe buildit-dev: ${results.length-failed-skipped} trecute, ${failed} eșuate, ${skipped} omise (date insuficiente pentru acea verificare, de ex. cont fără fotografie sau fără competențe).`);
process.exit(failed?1:0);
