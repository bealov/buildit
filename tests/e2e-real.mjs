// Test în browser (Chromium/Playwright) al conturilor reale, cu un server LOCAL care imită
// API-ul Supabase (Auth, PostgREST, Storage). Nu se conectează la Supabase găzduit.
// Serverul simulat aplică reguli de proprietar similare RLS doar pentru a putea rula fluxul;
// regulile reale sunt testate în baza de date cu tests/db/run-local.sh.
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {join,extname} from 'node:path';import {execFileSync} from 'node:child_process';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');

const PORT=Number(process.env.E2E_PORT||4391),ORIGIN=`http://127.0.0.1:${PORT}`;
const out=mkdtempSync(join(tmpdir(),'buildit-e2e-'));
const env={...process.env,VITE_ENABLE_REAL_ACCOUNTS:'true',VITE_SUPABASE_URL:ORIGIN,VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_e2e'};
execFileSync('npx',['vite','build','--outDir',out,'--emptyOutDir','--logLevel','error'],{env,stdio:'inherit'});
const demoOut=mkdtempSync(join(tmpdir(),'buildit-e2e-demo-'));
const demoEnv={...process.env};for(const k of ['VITE_ENABLE_REAL_ACCOUNTS','VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY'])delete demoEnv[k];
execFileSync('npx',['vite','build','--outDir',demoOut,'--emptyOutDir','--logLevel','error'],{env:demoEnv,stdio:'inherit'});

// ---------------------------------------------------------------------------
// Date simulate
const users={
 A:{id:'aaaaaaaa-0000-4000-8000-000000000001',email:'ana@test.invalid',password:'parola-ana-123'},
 B:{id:'bbbbbbbb-0000-4000-8000-000000000002',email:'bogdan@test.invalid',password:'parola-bogdan-123'},
 C:{id:'cccccccc-0000-4000-8000-000000000003',email:'cora@test.invalid',password:'parola-cora-12345'},
 // Z: cont dedicat de administrator (creat din Dashboard, fără profil); dreptul este acordat în baza de date.
 Z:{id:'abcdabcd-0000-4000-8000-00000000000f',email:'admin@test.invalid',password:'parola-admin-12345'}
};
const db={
 profiles:{[users.A.id]:{id:users.A.id,display_name:'Ana Pop',avatar_path:null,bio:'Fondatoare Atelier',city:'Cluj',company:'Atelier',industries:'',objectives:'',updated_at:'2026-11-02T10:00:00Z'}},
 profiles_private:{[users.A.id]:{id:users.A.id,link:'',show_email_after_match:false,show_link_after_match:false,investor_min_budget:null,investor_max_budget:null,investor_stage:''}},
 profile_roles:[{user_id:users.A.id,role:'creator',activated_at:'2026-11-02T10:00:00Z'}],
 objects:{}
};
// Match · Descoperă oameni: profiluri suplimentare (doar în serverul simulat)
const person=(id,name,extra={})=>({id,display_name:name,avatar_path:null,bio:'',city:'',company:'',industries:'',objectives:'',wants_to_develop:false,wants_to_join:true,skills:[],desired_roles:[],weekly_hours:null,updated_at:'2026-11-02T10:00:00Z',created_at:'2026-11-10T10:00:00Z',...extra});
const extraPeople=[
 person(users.C.id,'Cora Pop',{city:'Iași',wants_to_develop:true,skills:['Programare','Design'],desired_roles:['membru_echipa'],weekly_hours:20,avatar_path:`${users.C.id}/avatar.jpg`,created_at:'2026-11-20T10:00:00Z',bio:'Dezvoltatoare web.'}),
 person('dddddddd-0000-4000-8000-000000000004','Dan Nou',{created_at:'2026-11-19T10:00:00Z'}),
 person('eeeeeeee-0000-4000-8000-000000000005','Emil Investitor',{skills:['Finanțe'],weekly_hours:30}),
 person('ffffffff-0000-4000-8000-000000000006','Filip Solo',{wants_to_join:false,skills:['Marketing'],weekly_hours:40}),
 ...Array.from({length:12},(_,i)=>person(`99999999-0000-4000-8000-0000000000${String(i).padStart(2,'0')}`,`Membru ${i+1}`,{skills:['Vânzări'],weekly_hours:5,created_at:`2026-11-0${(i%9)+1}T1${i%10}:00:00Z`}))
];
const extraRoles=[{user_id:users.C.id,role:'creator'},{user_id:'dddddddd-0000-4000-8000-000000000004',role:'creator'},{user_id:'eeeeeeee-0000-4000-8000-000000000005',role:'investor'},{user_id:'ffffffff-0000-4000-8000-000000000006',role:'creator'},...extraPeople.slice(4).map(p=>({user_id:p.id,role:'creator'}))];
const sim={failDiscover:false,noAdminMigration:false,failInvestRequests:false,holdInvestRequests:null}; // hold: o promisiune care ține cererea în așteptare
const admins=new Set(['abcdabcd-0000-4000-8000-00000000000f']);
// Simulare a 20261216000000_discover_people_for_project.sql: p_project = proiect propriu, publicat, care caută Colegi/Parteneri (altfel PT404).
function discoverPeople(me,b){
 const fold=v=>String(v).toLocaleLowerCase('ro').replace(/[ăâ]/g,'a').replace(/î/g,'i').replace(/[șş]/g,'s').replace(/[țţ]/g,'t');
 let need=null;
 if(b.p_project!=null){
  sim.projectCalls=(sim.projectCalls||0)+1;
  const pr=db.projects?.[b.p_project];
  if(!pr||pr.owner_id!==me.id||pr.status!=='published'||!seeks(pr))return {error:{code:'PT404',message:'Proiectul nu există, nu îți aparține, nu este publicat sau nu caută colegi ori parteneri.'}};
  need={skills:(pr.sought_skills_public||[]).map(x=>fold(x.trim())),roles:pr.sought_roles_public||[]};
 }
 const skill=String(b.p_skill??'').trim(),role=String(b.p_role??'').trim(),lim=Math.min(Math.max(Number(b.p_limit??12)||12,1),50);
 let rows=Object.values(db.profiles).filter(p=>p.id!==me.id&&p.wants_to_join&&db.profile_roles.some(r=>r.user_id===p.id&&r.role==='creator'))
  .filter(p=>!skill||(p.skills||[]).some(s=>fold(s).includes(fold(skill))))
  .filter(p=>!role||(p.desired_roles||[]).includes(role))
  .filter(p=>!need||(p.skills||[]).some(x=>need.skills.includes(fold(x.trim())))||(p.desired_roles||[]).some(r=>need.roles.includes(r)))
  .filter(p=>b.p_min_hours==null||(p.weekly_hours!=null&&p.weekly_hours>=b.p_min_hours)||(p.weekly_hours==null&&b.p_include_unknown_hours))
  .sort((x,y)=>(y.created_at||'').localeCompare(x.created_at||'')||y.id.localeCompare(x.id));
 if(b.p_after_created_at&&b.p_after_id)rows=rows.filter(p=>(p.created_at||'')<b.p_after_created_at||((p.created_at||'')===b.p_after_created_at&&p.id<b.p_after_id));
 return rows.slice(0,lim).map(({id,display_name,avatar_path,bio,city,skills,desired_roles,weekly_hours,wants_to_develop,created_at})=>({id,display_name,avatar_path,bio,city,skills,desired_roles,weekly_hours,wants_to_develop,created_at}));
}
// ---- Proiecte (simulare a regulilor din 20261122000000_projects.sql)
const PROJECT_TEXT=['problem','solution','market','difference','business_model','marketing','growth_plan','objectives','team','traction'];
const FIN=['monthly_revenue','fixed_costs','variable_costs','initial_investment','investment_amount','monthly_growth_pct','unit_price','unit_cost'];
const LOOK=['colegi','parteneri','investitie'],STAGES=['','idee','in_dezvoltare','lansat'];
db.projects={};db.project_private={};let clock=0;
const stamp=()=>new Date(Date.parse('2026-11-22T10:00:00Z')+(++clock)*1000).toISOString().replace('Z','123+00:00');
const pgErr=(code,message)=>({error:{code,message}});
function projectInvestment(p){const v=db.project_private[p.id];return p.looking_for.includes('investitie')&&v&&!v.unknown_financials.includes('investment_amount')&&v.investment_amount!=null?Number(v.investment_amount):null}
const ROLES=['cofondator','membru_echipa','manager_proiect','team_leader'];
const foldS=v=>String(v??'').toLocaleLowerCase('ro').replace(/[ăâ]/g,'a').replace(/î/g,'i').replace(/[șş]/g,'s').replace(/[țţ]/g,'t');
const seeks=p=>p.looking_for.includes('colegi')||p.looking_for.includes('parteneri');
function soughtPublic(p,v){p.sought_skills_public=seeks(p)?[...(v?.sought_skills??[])]:[];p.sought_roles_public=seeks(p)?[...(v?.sought_roles??[])]:[]}
function validProject(p,v){
 const sk=v.sought_skills??[],ro=v.sought_roles??[];
 if(sk.length>10||sk.some(x=>typeof x!=='string'||x!==x.trim()||!x.length||x.length>40)||new Set(sk.map(x=>foldS(x.trim()))).size!==sk.length)return pgErr('23514','sought_skills');
 if(ro.some(x=>!ROLES.includes(x))||new Set(ro).size!==ro.length)return pgErr('23514','sought_roles');
 if(!STAGES.includes(p.stage))return pgErr('23514','stage');
 if(p.looking_for.some(x=>!LOOK.includes(x)))return pgErr('23514','looking_for');
 for(const k of FIN){const x=v[k];if(x!=null&&!/^\d+(\.\d{1,2})?$/.test(String(x)))return pgErr('23514',k)}
 if(v.plan_links.some(l=>!/^https?:\/\/\S+$/i.test(l)))return pgErr('23514','links');
 if(p.status==='published'&&!(p.title.trim()&&p.summary.trim()&&p.industry&&p.stage&&(p.is_remote||p.city.trim())&&p.looking_for.length))return pgErr('23514','projects_publish_required');
 return null;
}
function saveProject(me,b){
 const pub=b.p_public||{},priv=b.p_private||{};
 let p;
 if(!b.p_id){
  if(!db.profile_roles.some(r=>r.user_id===me.id&&r.role==='creator'))return pgErr('42501','new row violates row-level security policy');
  if(Object.values(db.projects).filter(x=>x.owner_id===me.id).length>=20)return pgErr('PT422','limit');
  p={id:'proj-'+Math.random().toString(36).slice(2,10),owner_id:me.id,created_at:stamp(),published_at:null};
 }else{
  const cur=db.projects[b.p_id];
  if(!cur||cur.owner_id!==me.id)return pgErr('42501','not owner');
  if(cur.updated_at!==b.p_expected_updated_at)return pgErr('PT409','conflict');
  p={...cur};
 }
 Object.assign(p,{status:b.p_status,title:pub.title??'',summary:pub.summary??'',industry:pub.industry??'',stage:pub.stage??'',city:pub.city??'',is_remote:!!pub.is_remote,looking_for:LOOK.filter(x=>(pub.looking_for||[]).includes(x))},Object.fromEntries(PROJECT_TEXT.map(k=>[k,pub[k]??''])));
 if((pub.looking_for||[]).some(x=>!LOOK.includes(x)))return pgErr('23514','looking_for');
 const old=db.project_private[p.id];
 // Cheile lipsă (versiune mai veche a aplicației) păstrează valorile existente, ca în save_project.
 const v={...Object.fromEntries(FIN.map(k=>[k,priv[k]??null])),unknown_financials:[...new Set(priv.unknown_financials||[])].sort(),plan_links:priv.plan_links||[],
  sought_skills:'sought_skills' in priv?priv.sought_skills||[]:old?.sought_skills??[],sought_roles:'sought_roles' in priv?ROLES.filter(x=>(priv.sought_roles||[]).includes(x)).concat((priv.sought_roles||[]).filter(x=>!ROLES.includes(x))):old?.sought_roles??[]};
 const err=validProject(p,v);if(err)return err;
 // Etapa 8: oferta (upsert doar când cheia „offer” este trimisă) și regula ofertei la publicare.
 const offer=pub.offer&&typeof pub.offer==='object'?normOffer(pub.offer):db.project_offers[p.id];
 if(p.status==='published'&&p.looking_for.includes('investitie')&&offerProblem(offer,v))return pgErr('PT428','Completează oferta pentru investitori: '+offerProblem(offer,v));
 if(pub.offer&&typeof pub.offer==='object')db.project_offers[p.id]=offer;
 const prev=db.projects[p.id];
 if(p.status==='published'&&prev?.status!=='published')p.published_at=stamp();
 p.updated_at=stamp();db.projects[p.id]=p;db.project_private[p.id]=v;p.investment_public=projectInvestment(p);soughtPublic(p,v);investProjectChanged(p);
 return {data:[{id:p.id,status:p.status,updated_at:p.updated_at}]};
}
function setProjectStatus(me,b){
 const cur=db.projects[b.p_id];
 if(!cur||cur.owner_id!==me.id)return pgErr('42501','not owner');
 if(cur.updated_at!==b.p_expected_updated_at)return pgErr('PT409','conflict');
 const next={...cur,status:b.p_status};const err=validProject(next,db.project_private[cur.id]);if(err)return err;
 if(next.status==='published'&&next.looking_for.includes('investitie')&&offerProblem(db.project_offers[cur.id],db.project_private[cur.id]))return pgErr('PT428','Completează oferta pentru investitori.');
 if(b.p_status==='published'&&cur.status!=='published')next.published_at=stamp();
 next.updated_at=stamp();db.projects[cur.id]=next;investProjectChanged(next);return {data:[{id:next.id,status:next.status,updated_at:next.updated_at}]};
}

// ---- Etapa 7 (simulare simplificată a 20261220000000_collab_requests.sql; regulile reale sunt testate în tests/db/collab.test.sql)
db.collab_requests=[];db.collab_matches=[];
const DAY=86400000,nowIso=()=>new Date().toISOString();
const canJoin=id=>!!db.profiles[id]?.wants_to_join&&db.profile_roles.some(r=>r.user_id===id&&r.role==='creator');
const isCreator=id=>db.profile_roles.some(r=>r.user_id===id&&r.role==='creator');
const sender=q=>q.kind==='invitatie'?q.owner_id:q.member_id,recipient=q=>q.kind==='invitatie'?q.member_id:q.owner_id;
function upsertMatch(pr,member,via,req){
 let m=db.collab_matches.find(x=>x.project_id===pr.id&&x.member_id===member);
 if(m)Object.assign(m,{ended_at:null,ended_by:null,matched_at:nowIso(),via,request_id:req});
 else{m={id:'match-'+(db.collab_matches.length+1),project_id:pr.id,project_title:pr.title,owner_id:pr.owner_id,member_id:member,via,request_id:req,first_matched_at:nowIso(),matched_at:nowIso(),ended_at:null,ended_by:null};db.collab_matches.push(m)}
 return m.id;
}
function collabRpc(me,fn,b){
 if(fn==='send_collab_request'){
  if(!isCreator(me.id))return pgErr('42501','Doar creatorii pot trimite cereri de colaborare.');
  const msg=String(b.p_message??'').trim();if(msg.length>500)return pgErr('22001','Mesajul poate avea cel mult 500 de caractere.');
  const pr=db.projects[b.p_project];if(!pr||pr.status!=='published'||!seeks(pr))return pgErr('PT404','Proiectul nu este disponibil pentru colaborare.');
  let kind,member;
  if(pr.owner_id===me.id){kind='invitatie';member=b.p_person;if(!member||member===me.id)return pgErr('22023','Alege persoana.');if(!canJoin(member))return pgErr('PT404','Persoana nu este disponibilă.')}
  else{kind='solicitare';member=me.id;if(b.p_person&&b.p_person!==pr.owner_id)return pgErr('22023','Solicitarea se trimite proprietarului.');if(!canJoin(me.id))return pgErr('PT412','Activează „Vreau să mă alătur unui proiect” în profil.')}
  const active=db.collab_matches.find(m=>m.project_id===pr.id&&m.member_id===member&&!m.ended_at);
  if(active)return {data:[{request_id:null,request_status:'match',match_id:active.id}]};
  const pend=db.collab_requests.find(q=>q.project_id===pr.id&&q.member_id===member&&q.status==='in_asteptare');
  if(pend){if(pend.kind===kind)return {data:[{request_id:pend.id,request_status:'in_asteptare',match_id:null}]};
   Object.assign(pend,{status:'acceptata',responded_at:nowIso()});return {data:[{request_id:pend.id,request_status:'acceptata',match_id:upsertMatch(pr,member,'reciproc',pend.id)}]}}
  const ref=db.collab_requests.filter(q=>q.project_id===pr.id&&q.member_id===member&&q.kind===kind&&q.status==='refuzata').map(q=>Date.parse(q.responded_at)+30*DAY).sort().pop();
  if(ref&&ref>Date.now())return pgErr('PT423','Cererea a fost refuzată. O poți trimite din nou după '+new Date(ref).toLocaleDateString('ro-RO')+'.');
  const ended=db.collab_matches.find(m=>m.project_id===pr.id&&m.member_id===member&&m.ended_at&&m.ended_by!==me.id);
  if(ended&&Date.parse(ended.ended_at)+30*DAY>Date.now())return pgErr('PT423','Conexiunea a fost încheiată de cealaltă persoană.');
  if(db.collab_requests.filter(q=>sender(q)===me.id&&Date.parse(q.created_at)>Date.now()-DAY).length>=20)return pgErr('PT429','Ai atins limita de 20 de cereri trimise în 24 de ore.');
  const q={id:'req-'+(db.collab_requests.length+1),project_id:pr.id,kind,owner_id:pr.owner_id,member_id:member,message:msg,status:'in_asteptare',close_reason:null,created_at:nowIso(),responded_at:null};
  db.collab_requests.push(q);return {data:[{request_id:q.id,request_status:'in_asteptare',match_id:null}]};
 }
 if(fn==='respond_collab_request'||fn==='withdraw_collab_request'){
  const q=db.collab_requests.find(x=>x.id===b.p_request&&[x.owner_id,x.member_id].includes(me.id));if(!q)return pgErr('PT404','Cererea nu există.');
  if(fn==='respond_collab_request'&&recipient(q)!==me.id||fn==='withdraw_collab_request'&&sender(q)!==me.id)return pgErr('42501','Nepermis.');
  if(q.status!=='in_asteptare')return pgErr('PT409','Cererea nu mai este în așteptare.');
  if(fn==='withdraw_collab_request'){Object.assign(q,{status:'retrasa',responded_at:nowIso()});return {data:null}}
  Object.assign(q,{status:b.p_accept?'acceptata':'refuzata',responded_at:nowIso()});
  return {data:[{request_status:q.status,match_id:b.p_accept?upsertMatch(db.projects[q.project_id],q.member_id,'acceptare',q.id):null}]};
 }
 if(fn==='end_collab_match'){
  const m=db.collab_matches.find(x=>x.id===b.p_match&&[x.owner_id,x.member_id].includes(me.id));if(!m)return pgErr('PT404','Conexiunea nu există.');
  if(m.ended_at)return pgErr('PT409','Conexiunea a fost deja încheiată.');Object.assign(m,{ended_at:nowIso(),ended_by:me.id});return {data:null};
 }
 const other=x=>x.owner_id===me.id?x.member_id:x.owner_id,avail=pr=>!!pr&&pr.status==='published'&&seeks(pr);
 if(fn==='my_collab_requests')return {data:db.collab_requests.filter(q=>sender(q)===me.id||(recipient(q)===me.id&&q.status!=='retrasa')).map(q=>({id:q.id,project_id:q.project_id,project_title:db.projects[q.project_id]?.title??'',project_available:avail(db.projects[q.project_id]),kind:q.kind,incoming:recipient(q)===me.id,
  other_id:other(q),other_name:db.profiles[other(q)]?.display_name??'',other_avatar_path:db.profiles[other(q)]?.avatar_path??null,message:q.message,status:q.status,close_reason:q.close_reason,created_at:q.created_at,responded_at:q.responded_at,
  retry_after:q.status==='refuzata'&&sender(q)===me.id?new Date(Date.parse(q.responded_at)+30*DAY).toISOString():null}))};
 if(fn==='my_collab_matches')return {data:db.collab_matches.filter(m=>[m.owner_id,m.member_id].includes(me.id)).map(m=>{const o=other(m),pp=db.profiles_private[o]||{};return {id:m.id,project_id:m.project_id,project_title:db.projects[m.project_id]?.title??m.project_title,project_available:avail(db.projects[m.project_id]),is_owner:m.owner_id===me.id,
  other_id:o,other_name:db.profiles[o]?.display_name??'',other_avatar_path:db.profiles[o]?.avatar_path??null,via:m.via,first_matched_at:m.first_matched_at,matched_at:m.matched_at,ended_at:m.ended_at,ended_by_me:m.ended_by?m.ended_by===me.id:null,
  retry_after:m.ended_at&&m.ended_by!==me.id?new Date(Date.parse(m.ended_at)+30*DAY).toISOString():null,
  other_email:!m.ended_at&&pp.show_email_after_match?Object.values(users).find(u=>u.id===o)?.email??null:null,other_link:!m.ended_at&&pp.show_link_after_match&&pp.link?pp.link:null}})};
 return null;
}
// ---- Etapa 8 (simulare simplificată a 20261229000000_investor_connections.sql; regulile reale sunt testate în tests/db/invest.test.sql)
db.project_offers={};db.invest_requests=[];db.invest_matches=[];db.saved_projects=[];
const OFFER_T=['participatie','profit','rambursare','negociabil','alta'];
const isInvestor=id=>db.profile_roles.some(r=>r.user_id===id&&r.role==='investor');
const seeksInv=p=>!!p&&p.status==='published'&&p.looking_for.includes('investitie');
function normOffer(o){const t=OFFER_T.filter(x=>(o.types||[]).includes(x)),has=x=>t.includes(x),n=v=>v==null||v===''?null:Number(v);
 const concrete=t.some(x=>x!=='negociabil');
 return {types:t,equity_pct:has('participatie')?n(o.equity_pct):null,profit_pct:has('profit')?n(o.profit_pct):null,profit_months:has('profit')?n(o.profit_months):null,interest_pct:has('rambursare')?n(o.interest_pct):null,loan_months:has('rambursare')?n(o.loan_months):null,
  other_text:has('alta')?String(o.other_text??'').trim():'',purpose:String(o.purpose??'').trim(),multiple_investors:!!o.multiple_investors,min_contribution:o.multiple_investors?n(o.min_contribution):null,terms_negotiable:!has('negociabil')&&concrete&&!!o.terms_negotiable}}
function offerProblem(o,v){
 if(!o||!o.types.length)return 'tipul ofertei';if(!o.purpose)return 'destinația';
 if(o.types.includes('participatie')&&o.equity_pct==null)return 'participația';if(o.types.includes('profit')&&(o.profit_pct==null||o.profit_months==null))return 'profitul';
 if(o.types.includes('rambursare')&&(o.interest_pct==null||o.loan_months==null))return 'rambursarea';if(o.types.includes('alta')&&!o.other_text)return 'descrierea';
 const amount=v&&!v.unknown_financials.includes('investment_amount')&&v.investment_amount!=null?Number(v.investment_amount):null;
 if(o.min_contribution!=null&&amount!=null&&o.min_contribution>amount)return 'contribuția minimă';return null}
const offerOut=id=>{const o=db.project_offers[id];return o?{...o}:null};
const isender=q=>q.kind==='propunere'?q.owner_id:q.investor_id,irecipient=q=>q.kind==='propunere'?q.investor_id:q.owner_id;
function investProjectChanged(p){
 for(const q of db.invest_requests)if(q.project_id===p.id&&q.status==='in_asteptare'&&!seeksInv(p))Object.assign(q,{status:'inchisa',close_reason:'proiect_indisponibil',responded_at:nowIso()});
 for(const m of db.invest_matches)if(m.project_id===p.id)m.project_title=p.title;
}
function iUpsertMatch(pr,investor,via,req){
 let m=db.invest_matches.find(x=>x.project_id===pr.id&&x.investor_id===investor);
 if(m)Object.assign(m,{ended_at:null,ended_by:null,matched_at:nowIso(),via,request_id:req});
 else{m={id:'imatch-'+(db.invest_matches.length+1),project_id:pr.id,project_title:pr.title,owner_id:pr.owner_id,investor_id:investor,via,request_id:req,first_matched_at:nowIso(),matched_at:nowIso(),ended_at:null,ended_by:null};db.invest_matches.push(m)}
 return m.id;
}
const fold8=v=>foldS(String(v??'').trim());
const oppRow=(p,me)=>({id:p.id,title:p.title,summary:p.summary,industry:p.industry,stage:p.stage,city:p.city,is_remote:p.is_remote,looking_for:p.looking_for,investment_public:p.investment_public,published_at:p.published_at,owner_id:p.owner_id,
 owner_name:db.profiles[p.owner_id]?.display_name??'',owner_avatar_path:db.profiles[p.owner_id]?.avatar_path??null,offer:offerOut(p.id),saved:db.saved_projects.some(s=>s.user_id===me.id&&s.project_id===p.id)});
function investRpc(me,fn,b){
 if(fn==='discover_opportunities'){
  const q=fold8(b.p_search),city=fold8(b.p_city),min=b.p_min_amount==null?null:Number(b.p_min_amount),max=b.p_max_amount==null?null:Number(b.p_max_amount),types=b.p_offer_types&&b.p_offer_types.length?b.p_offer_types:null;
  let rows=Object.values(db.projects).filter(p=>seeksInv(p)&&p.owner_id!==me.id)
   .filter(p=>!q||foldS(p.title).includes(q)||foldS(p.summary).includes(q)).filter(p=>!b.p_industry||p.industry===b.p_industry).filter(p=>!b.p_stage||p.stage===b.p_stage)
   .filter(p=>!city||foldS(p.city).includes(city)||(b.p_include_remote!==false&&p.is_remote))
   .filter(p=>(min==null&&max==null)||(p.investment_public!=null&&(min==null||p.investment_public>=min)&&(max==null||p.investment_public<=max))||(p.investment_public==null&&b.p_include_unknown))
   .filter(p=>!types||(db.project_offers[p.id]?.types||[]).some(t=>types.includes(t)))
   .sort((x,y)=>(y.published_at||'').localeCompare(x.published_at||'')||y.id.localeCompare(x.id));
  if(b.p_after_published_at&&b.p_after_id)rows=rows.filter(p=>p.published_at<b.p_after_published_at||(p.published_at===b.p_after_published_at&&p.id<b.p_after_id));
  return {data:rows.slice(0,Math.min(Math.max(Number(b.p_limit??12)||12,1),50)).map(p=>oppRow(p,me))};
 }
 if(fn==='my_saved_projects')return {data:db.saved_projects.filter(s=>s.user_id===me.id).sort((x,y)=>y.created_at.localeCompare(x.created_at)).map(s=>{const p=db.projects[s.project_id];const ok=!!p&&p.status==='published';
  return ok?{...oppRow(p,me),project_id:p.id,saved_at:s.created_at,available:true}:{project_id:s.project_id,saved_at:s.created_at,available:false}})};
 if(fn==='discover_investors'){
  const q=fold8(b.p_search),city=fold8(b.p_city);
  return {data:Object.values(db.profiles).filter(p=>p.id!==me.id&&p.open_to_proposals&&isInvestor(p.id)).filter(p=>!b.p_industry||p.industries===b.p_industry).filter(p=>!city||foldS(p.city).includes(city))
   .filter(p=>!q||[p.display_name,p.bio,p.company,p.objectives].some(x=>foldS(x).includes(q))).sort((x,y)=>(y.created_at||'').localeCompare(x.created_at||''))
   .map(({id,display_name,avatar_path,bio,city,company,industries,objectives,created_at})=>({id,display_name,avatar_path,bio,city,company,industries,objectives,created_at:created_at||'2026-11-01T00:00:00Z'}))};
 }
 if(fn==='send_invest_request'){
  const msg=String(b.p_message??'').trim();if(msg.length>500)return pgErr('22001','Mesajul poate avea cel mult 500 de caractere.');
  const pr=db.projects[b.p_project];if(!seeksInv(pr))return pgErr('PT404','Proiectul nu caută investiție în acest moment.');
  let kind,investor;
  if(pr.owner_id===me.id){kind='propunere';investor=b.p_investor;if(!investor||investor===me.id)return pgErr('22023','Alege investitorul.');if(!isInvestor(investor))return pgErr('PT404','Persoana nu este investitor.')}
  else{kind='interes';investor=me.id;if(!isInvestor(me.id))return pgErr('42501','Doar investitorii își pot arăta interesul.')}
  const active=db.invest_matches.find(m=>m.project_id===pr.id&&m.investor_id===investor&&!m.ended_at);if(active)return {data:[{request_id:null,request_status:'match',match_id:active.id}]};
  const pend=db.invest_requests.find(q=>q.project_id===pr.id&&q.investor_id===investor&&q.status==='in_asteptare');
  if(pend){if(pend.kind===kind)return {data:[{request_id:pend.id,request_status:'in_asteptare',match_id:null}]};
   Object.assign(pend,{status:'acceptata',responded_at:nowIso()});return {data:[{request_id:pend.id,request_status:'acceptata',match_id:iUpsertMatch(pr,investor,'reciproc',pend.id)}]}}
  if(kind==='propunere'&&!db.profiles[investor]?.open_to_proposals)return pgErr('PT404','Investitorul nu acceptă propuneri directe în acest moment.');
  const ref=db.invest_requests.filter(q=>q.project_id===pr.id&&q.investor_id===investor&&q.kind===kind&&q.status==='refuzata').map(q=>Date.parse(q.responded_at)+30*DAY).sort().pop();
  if(ref&&ref>Date.now())return pgErr('PT423','Cererea a fost refuzată. O poți trimite din nou după '+new Date(ref).toLocaleDateString('ro-RO')+'.');
  const ended=db.invest_matches.find(m=>m.project_id===pr.id&&m.investor_id===investor&&m.ended_at&&m.ended_by!==me.id);
  if(ended&&Date.parse(ended.ended_at)+30*DAY>Date.now())return pgErr('PT423','Conexiunea a fost încheiată de cealaltă persoană.');
  const q={id:'ireq-'+(db.invest_requests.length+1),project_id:pr.id,kind,owner_id:pr.owner_id,investor_id:investor,message:msg,status:'in_asteptare',close_reason:null,created_at:nowIso(),responded_at:null};
  db.invest_requests.push(q);return {data:[{request_id:q.id,request_status:'in_asteptare',match_id:null}]};
 }
 if(fn==='respond_invest_request'||fn==='withdraw_invest_request'){
  const q=db.invest_requests.find(x=>x.id===b.p_request&&[x.owner_id,x.investor_id].includes(me.id));if(!q)return pgErr('PT404','Cererea nu există.');
  if(fn==='respond_invest_request'&&irecipient(q)!==me.id||fn==='withdraw_invest_request'&&isender(q)!==me.id)return pgErr('42501','Nepermis.');
  if(q.status!=='in_asteptare')return pgErr('PT409','Cererea nu mai este în așteptare.');
  if(fn==='withdraw_invest_request'){Object.assign(q,{status:'retrasa',responded_at:nowIso()});return {data:null}}
  Object.assign(q,{status:b.p_accept?'acceptata':'refuzata',responded_at:nowIso()});
  return {data:[{request_status:q.status,match_id:b.p_accept?iUpsertMatch(db.projects[q.project_id],q.investor_id,'acceptare',q.id):null}]};
 }
 if(fn==='end_invest_match'){
  const m=db.invest_matches.find(x=>x.id===b.p_match&&[x.owner_id,x.investor_id].includes(me.id));if(!m)return pgErr('PT404','Conexiunea nu există.');
  if(m.ended_at)return pgErr('PT409','Conexiunea a fost deja încheiată.');Object.assign(m,{ended_at:nowIso(),ended_by:me.id});return {data:null};
 }
 const other=x=>x.owner_id===me.id?x.investor_id:x.owner_id;
 if(fn==='my_invest_requests')return {data:db.invest_requests.filter(q=>isender(q)===me.id||(irecipient(q)===me.id&&q.status!=='retrasa')).map(q=>({id:q.id,project_id:q.project_id,project_title:db.projects[q.project_id]?.title??'',project_available:seeksInv(db.projects[q.project_id]),kind:q.kind,incoming:irecipient(q)===me.id,is_owner:q.owner_id===me.id,
  other_id:other(q),other_name:db.profiles[other(q)]?.display_name??'',other_avatar_path:db.profiles[other(q)]?.avatar_path??null,message:q.message,status:q.status,close_reason:q.close_reason,created_at:q.created_at,responded_at:q.responded_at,
  retry_after:q.status==='refuzata'&&isender(q)===me.id?new Date(Date.parse(q.responded_at)+30*DAY).toISOString():null}))};
 if(fn==='my_invest_matches')return {data:db.invest_matches.filter(m=>[m.owner_id,m.investor_id].includes(me.id)).map(m=>{const o=other(m),pp=db.profiles_private[o]||{};return {id:m.id,project_id:m.project_id,project_title:db.projects[m.project_id]?.title??m.project_title,project_available:seeksInv(db.projects[m.project_id]),is_owner:m.owner_id===me.id,
  other_id:o,other_name:db.profiles[o]?.display_name??'',other_avatar_path:db.profiles[o]?.avatar_path??null,via:m.via,first_matched_at:m.first_matched_at,matched_at:m.matched_at,ended_at:m.ended_at,ended_by_me:m.ended_by?m.ended_by===me.id:null,
  retry_after:m.ended_at&&m.ended_by!==me.id?new Date(Date.parse(m.ended_at)+30*DAY).toISOString():null,
  other_email:!m.ended_at&&pp.show_email_after_match?Object.values(users).find(u=>u.id===o)?.email??null:null,other_link:!m.ended_at&&pp.show_link_after_match&&pp.link?pp.link:null}})};
 return null;
}
function adminStats(){
 const ids=Object.keys(db.profiles).filter(id=>!admins.has(id)),has=(id,r)=>db.profile_roles.some(x=>x.user_id===id&&x.role===r);
 const ps=Object.values(db.projects),cm=db.collab_matches,im=db.invest_matches;
 return {users_total:ids.length,users_creators:ids.filter(id=>has(id,'creator')).length,users_investors:ids.filter(id=>has(id,'investor')).length,users_both:ids.filter(id=>has(id,'creator')&&has(id,'investor')).length,
  projects_total:ps.length,projects_published:ps.filter(p=>p.status==='published').length,projects_draft:ps.filter(p=>p.status==='draft').length,
  creator_matches_total:cm.length,creator_matches_active:cm.filter(m=>!m.ended_at).length,creator_matches_ended:cm.filter(m=>m.ended_at).length,
  investor_connections_total:im.length,investor_connections_active:im.filter(m=>!m.ended_at).length,investor_connections_ended:im.filter(m=>m.ended_at).length,generated_at:nowIso()};
}
const tokens=new Map(),codes=new Map(),log=[];
const session=u=>{const t='tok-'+u.id+'-'+Math.random().toString(36).slice(2);tokens.set(t,u);return {access_token:t,token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'ref-'+t,user:authUser(u)}};
const authUser=u=>({id:u.id,aud:'authenticated',role:'authenticated',email:u.email,email_confirmed_at:'2026-11-02T10:00:00Z',app_metadata:{provider:'email'},user_metadata:{},identities:[],created_at:'2026-11-02T10:00:00Z',updated_at:'2026-11-02T10:00:00Z'});
const who=req=>tokens.get((req.headers.authorization||'').replace(/^Bearer /,''))||null;

const send=(res,status,body,headers={})=>{res.writeHead(status,{'content-type':'application/json','access-control-allow-origin':'*','access-control-expose-headers':'*','x-supabase-api-version':'2024-01-01',...headers});res.end(body===undefined?'':typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body))};
const readBody=req=>new Promise(r=>{const c=[];req.on('data',d=>c.push(d));req.on('end',()=>r(Buffer.concat(c)))});
const JPEG=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==','base64');

const serveStatic=async(root,path,res)=>{
 const file=join(root,path==='/'?'index.html':path);
 try{const data=await readFile(file);res.writeHead(200,{'content-type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[extname(file)]||'application/octet-stream'});res.end(data)}catch{send(res,404,{})}
};
const demoServer=createServer((req,res)=>serveStatic(demoOut,new URL(req.url,ORIGIN).pathname,res));
await new Promise(r=>demoServer.listen(PORT+1,'127.0.0.1',r));
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,ORIGIN),path=url.pathname,method=req.method;
 if(method==='OPTIONS')return send(res,204,undefined,{'access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE','access-control-allow-headers':'*'});
 const raw=await readBody(req),body=raw.length&&(req.headers['content-type']||'').includes('json')?JSON.parse(raw):{};
 if(!path.startsWith('/auth/')&&!path.startsWith('/rest/')&&!path.startsWith('/storage/')){
  return serveStatic(out,path,res);
 }
 log.push(`${method} ${path}${url.search}`);
 const me=who(req);
 // ---- Auth
 if(path==='/auth/v1/token'&&url.searchParams.get('grant_type')==='password'){
  const u=Object.values(users).find(u=>u.email===body.email&&u.password===body.password);
  return u?send(res,200,session(u)):send(res,400,{code:'invalid_credentials',error_code:'invalid_credentials',msg:'Invalid login credentials'});
 }
 if(path==='/auth/v1/token'&&url.searchParams.get('grant_type')==='pkce'){
  const u=codes.get(body.auth_code);if(!u||!body.code_verifier)return send(res,400,{code:'flow_state_not_found',msg:'invalid'});
  codes.delete(body.auth_code);return send(res,200,session(u));
 }
 if(path==='/auth/v1/token'&&url.searchParams.get('grant_type')==='refresh_token'){const t=String(body.refresh_token||'').replace(/^ref-/,'');const u=tokens.get(t);return u?send(res,200,session(u)):send(res,400,{code:'refresh_token_not_found'})}
 if(path==='/auth/v1/user'&&method==='GET')return me?send(res,200,authUser(me)):send(res,401,{code:'no_authorization'});
 if(path==='/auth/v1/user'&&method==='PUT'){if(!me)return send(res,401,{});if(body.password)me.password=body.password;return send(res,200,authUser(me))}
 if(path==='/auth/v1/logout'){tokens.delete((req.headers.authorization||'').replace(/^Bearer /,''));return send(res,204)}
 if(path==='/auth/v1/recover'){const u=Object.values(users).find(u=>u.email===body.email);if(u)codes.set('recovery-code-'+u.id.slice(0,8),u);return send(res,200,{})}
 // ---- Proiecte (RLS: ciorne doar pentru proprietar; date private doar pentru proprietar)
 if(path==='/rest/v1/rpc/save_project'||path==='/rest/v1/rpc/set_project_status'){
  if(!me)return send(res,401,{code:'42501'});
  const out=path.endsWith('save_project')?saveProject(me,body):setProjectStatus(me,body);
  return out.error?send(res,out.error.code==='PT409'?409:out.error.code==='PT422'?422:400,out.error):send(res,200,out.data);
 }
 if(path==='/rest/v1/rpc/discover_projects'){
  if(!me)return send(res,401,{code:'42501',message:'permission denied for function discover_projects'});
  const b=body,fold=v=>String(v??'').toLocaleLowerCase('ro').replace(/[ăâ]/g,'a').replace(/î/g,'i').replace(/[șş]/g,'s').replace(/[țţ]/g,'t');
  const q=fold((b.p_search??'').trim()),city=fold((b.p_city??'').trim()),look=b.p_looking_for&&b.p_looking_for.length?b.p_looking_for:null,cap=b.p_max_investment==null?null:Number(b.p_max_investment);
  let rows=Object.values(db.projects).filter(p=>p.status==='published'&&p.owner_id!==me.id)
   .filter(p=>!q||fold(p.title).includes(q)||fold(p.summary).includes(q))
   .filter(p=>!look||p.looking_for.some(x=>look.includes(x)))
   .filter(p=>!b.p_industry||p.industry===b.p_industry).filter(p=>!b.p_stage||p.stage===b.p_stage)
   .filter(p=>!city||fold(p.city).includes(city)||(b.p_include_remote!==false&&p.is_remote))
   .filter(p=>!b.p_sought_skill||(p.sought_skills_public||[]).some(x=>foldS(x).includes(foldS(String(b.p_sought_skill).trim()))))
   .filter(p=>!b.p_sought_role||(p.sought_roles_public||[]).includes(b.p_sought_role))
   .filter(p=>{if(!b.p_match_me)return true;const mine=db.profiles[me.id]||{};const ms=(mine.skills||[]).map(x=>foldS(x.trim()));
    return (p.sought_skills_public||[]).some(x=>ms.includes(foldS(x.trim())))||(p.sought_roles_public||[]).some(x=>(mine.desired_roles||[]).includes(x))})
   .filter(p=>cap==null||(p.looking_for.includes('investitie')&&((p.investment_public!=null&&p.investment_public<=cap)||(p.investment_public==null&&b.p_include_unknown_investment))))
   .sort((x,y)=>(y.published_at||'').localeCompare(x.published_at||'')||y.id.localeCompare(x.id));
  if(b.p_after_published_at&&b.p_after_id)rows=rows.filter(p=>p.published_at<b.p_after_published_at||(p.published_at===b.p_after_published_at&&p.id<b.p_after_id));
  const lim=Math.min(Math.max(Number(b.p_limit??12)||12,1),50);
  return send(res,200,rows.slice(0,lim).map(p=>({id:p.id,title:p.title,summary:p.summary,industry:p.industry,stage:p.stage,city:p.city,is_remote:p.is_remote,looking_for:p.looking_for,investment_public:p.investment_public,sought_skills:p.sought_skills_public||[],sought_roles:p.sought_roles_public||[],published_at:p.published_at,owner_id:p.owner_id,owner_name:db.profiles[p.owner_id]?.display_name??'',owner_avatar_path:db.profiles[p.owner_id]?.avatar_path??null})));
 }
 if(path==='/rest/v1/project_offers'){
  if(!me)return send(res,401,{code:'42501'});
  if(sim.noInvestMigration)return send(res,404,{code:'PGRST205',message:'Could not find the table'});
  const p=db.projects[(url.searchParams.get('project_id')||'').replace(/^eq\./,'')];
  const rows=p&&(p.owner_id===me.id||seeksInv(p))&&db.project_offers[p.id]?[db.project_offers[p.id]]:[];
  return (req.headers.accept||'').includes('vnd.pgrst.object')?(rows.length===1?send(res,200,rows[0]):send(res,406,{code:'PGRST116',message:'0 rows'})):send(res,200,rows);
 }
 if(path==='/rest/v1/saved_projects'){
  if(!me)return send(res,401,{code:'42501'});
  if(method==='POST'){const p=db.projects[body.project_id];
   if(!isInvestor(me.id)||!p||p.status!=='published'||p.owner_id===me.id)return send(res,403,{code:'42501',message:'new row violates row-level security policy'});
   if(db.saved_projects.some(s=>s.user_id===me.id&&s.project_id===p.id))return send(res,409,{code:'23505',message:'duplicate'});
   if(db.saved_projects.filter(s=>s.user_id===me.id).length>=200)return send(res,400,{code:'PT429',message:'limit'});
   db.saved_projects.push({user_id:me.id,project_id:p.id,created_at:nowIso()});return send(res,201,'');}
  if(method==='DELETE'){const pid=(url.searchParams.get('project_id')||'').replace(/^eq\./,'');db.saved_projects=db.saved_projects.filter(s=>!(s.user_id===me.id&&s.project_id===pid));return send(res,204)}
 }
 // ---- Etapa 9 (simulare a 20261230000000_admin_panel.sql; regulile reale sunt testate în tests/db/admin.test.sql)
 if(path==='/rest/v1/rpc/am_i_admin'||path==='/rest/v1/rpc/admin_platform_stats'){
  if(!me)return send(res,401,{code:'42501',message:'permission denied'});
  if(sim.noAdminMigration)return send(res,404,{code:'PGRST202',message:'Could not find the function'});
  if(path.endsWith('am_i_admin'))return send(res,200,admins.has(me.id));
  if(!admins.has(me.id))return send(res,403,{code:'42501',message:'Acces restricționat: doar administratorul poate vedea statisticile platformei.'});
  return send(res,200,[adminStats()]);
 }
 if(path.startsWith('/rest/v1/rpc/')&&/invest|opportunit|saved_projects/.test(path)){
  if(!me)return send(res,401,{code:'42501',message:'permission denied'});
  if(path.endsWith('/my_invest_requests')){if(sim.holdInvestRequests)await sim.holdInvestRequests;if(sim.failInvestRequests)return send(res,503,{code:'PGRST002',message:'Service unavailable'})}
  if(sim.noInvestMigration)return send(res,404,{code:'PGRST202',message:'Could not find the function'});
  const r=investRpc(me,path.slice('/rest/v1/rpc/'.length),body);
  if(!r)return send(res,404,{code:'PGRST202',message:'not found'});
  return r.error?send(res,{PT409:409,PT404:404,'42501':403,PT429:429,PT423:423}[r.error.code]||400,r.error):r.data===null?send(res,204):send(res,200,r.data);
 }
 if(path==='/rest/v1/projects'||path==='/rest/v1/project_private'){
  if(!me)return send(res,401,{code:'42501'});
  const q=k=>(url.searchParams.get(k)||'').replace(/^eq\./,'');
  const single=(req.headers.accept||'').includes('vnd.pgrst.object');
  const reply=rows=>single?(rows.length===1?send(res,200,rows[0]):send(res,406,{code:'PGRST116',message:'0 rows'})):send(res,200,rows);
  if(path==='/rest/v1/project_private'){
   const p=db.projects[q('project_id')];return reply(p&&p.owner_id===me.id?[db.project_private[p.id]]:[]);
  }
  const visible=Object.values(db.projects).filter(p=>p.owner_id===me.id||p.status==='published');
  if(method==='GET'){
   let rows=visible;if(q('id'))rows=rows.filter(p=>p.id===q('id'));if(q('owner_id'))rows=rows.filter(p=>p.owner_id===q('owner_id'));
   return reply(rows.sort((a,b)=>b.updated_at.localeCompare(a.updated_at)).slice(0,Number(url.searchParams.get('limit')||1000)));
  }
  if(method==='DELETE'){
   const p=db.projects[q('id')];
   if(p&&p.owner_id===me.id&&p.status==='draft'&&(!q('status')||q('status')==='draft')){delete db.projects[p.id];delete db.project_private[p.id];return send(res,200,[{id:p.id}])}
   return send(res,200,[]);
  }
 }
 // ---- PostgREST (proprietar = utilizatorul din token, ca RLS)
 const rest=path.match(/^\/rest\/v1\/(\w+)$/);
 if(rest){
  if(!me)return send(res,401,{code:'42501'});
  const table=rest[1],id=(url.searchParams.get('id')||url.searchParams.get('user_id')||'').replace(/^eq\./,'');
  const single=(req.headers.accept||'').includes('vnd.pgrst.object');
  const reply=rows=>single?(rows.length===1?send(res,200,rows[0]):send(res,406,{code:'PGRST116',message:'0 rows'})):send(res,200,rows);
  if(table==='profiles'&&method==='GET')return reply(id?[db.profiles[id]].filter(Boolean):Object.values(db.profiles));
  if(table==='profiles_private'&&method==='GET')return reply(id===me.id&&db.profiles_private[id]?[db.profiles_private[id]]:[]);
  if(table==='profile_roles'&&method==='GET')return reply(db.profile_roles.filter(r=>!id||r.user_id===id));
  if((table==='profiles'||table==='profiles_private')&&method==='PATCH'){
   if(id!==me.id||!db[table][id])return send(res,200,[]);
   // Etapa 8: oprirea „Accept propuneri de la Creatori” închide propunerile primite în așteptare.
   if(table==='profiles'&&db[table][id].open_to_proposals&&body.open_to_proposals===false)for(const q of db.invest_requests)if(q.investor_id===id&&q.kind==='propunere'&&q.status==='in_asteptare')Object.assign(q,{status:'inchisa',close_reason:'persoana_indisponibila',responded_at:nowIso()});
   Object.assign(db[table][id],body);return send(res,200,[{id}]);
  }
  if(table==='profile_roles'&&method==='POST'){
   if(body.user_id!==me.id||!['creator','investor'].includes(body.role))return send(res,403,{code:'42501'});
   if(db.profile_roles.some(r=>r.user_id===me.id&&r.role===body.role))return send(res,409,{code:'23505'});
   db.profile_roles.push({...body,activated_at:new Date().toISOString()});return send(res,201,'');
  }
 }
 if(path==='/rest/v1/rpc/complete_profile'){
  if(!me)return send(res,401,{});if(db.profiles[me.id])return send(res,409,{code:'23505'});
  db.profiles[me.id]={id:me.id,display_name:body.p_display_name,avatar_path:null,bio:'',city:'',company:'',industries:'',objectives:'',updated_at:new Date().toISOString()};
  db.profiles_private[me.id]={id:me.id,link:'',show_email_after_match:false,show_link_after_match:false,investor_min_budget:null,investor_max_budget:null,investor_stage:''};
  db.profile_roles.push({user_id:me.id,role:body.p_role,activated_at:new Date().toISOString()});return send(res,200,'');
 }
 if(path==='/rest/v1/rpc/discover_people'){
  if(!me)return send(res,401,{code:'42501',message:'permission denied for function discover_people'});
  if(sim.failDiscover)return send(res,503,{code:'PGRST002',message:'Service unavailable'});
  const r=discoverPeople(me,body);
  return r.error?send(res,400,r.error):send(res,200,r);
 }
 if(path.startsWith('/rest/v1/rpc/')&&/collab/.test(path)){
  if(!me)return send(res,401,{code:'42501',message:'permission denied'});
  const r=collabRpc(me,path.slice('/rest/v1/rpc/'.length),body);
  if(!r)return send(res,404,{code:'PGRST202',message:'not found'});
  return r.error?send(res,{PT409:409,PT404:404,'42501':403,PT429:429,PT423:423,PT412:412}[r.error.code]||400,r.error):r.data===null?send(res,204):send(res,200,r.data);
 }
 // ---- Storage
 if(path==='/storage/v1/object/sign/avatars'&&method==='POST'){
  if(!me)return send(res,400,{statusCode:'403',error:'Unauthorized'});
  return send(res,200,(body.paths||[]).map(p=>({path:p,error:null,signedURL:`/object/sign/avatars/${p}?token=batch-${Date.now()}`})));
 }
 const sign=path.match(/^\/storage\/v1\/object\/sign\/avatars\/(.+)$/);
 if(sign&&method==='POST'){if(!me)return send(res,400,{statusCode:'403',error:'Unauthorized'});return send(res,200,{signedURL:`/object/sign/avatars/${sign[1]}?token=signed-${Date.now()}`})}
 if(sign&&method==='GET')return send(res,200,JPEG,{'content-type':'image/jpeg'});
 const obj=path.match(/^\/storage\/v1\/object\/avatars\/(.+)$/);
 if(obj&&(method==='POST'||method==='PUT')){if(!me||obj[1]!==`${me.id}/avatar.jpg`)return send(res,403,{statusCode:'403',error:'Unauthorized',message:'new row violates row-level security policy'});db.objects[obj[1]]=raw.length;return send(res,200,{Key:'avatars/'+obj[1]})}
 return send(res,404,{message:'not mocked',path});
});
await new Promise(r=>server.listen(PORT,'127.0.0.1',r));

// ---------------------------------------------------------------------------
const browser=await chromium.launch();
const MOBILE=Number(process.env.E2E_WIDTH||390)<=600;
const context=await browser.newContext({viewport:{width:Number(process.env.E2E_WIDTH||390),height:844},hasTouch:MOBILE,isMobile:MOBILE});
const page=await context.newPage();
const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text())});
const shot=async n=>{if(process.env.E2E_SHOTS)await page.waitForTimeout(400),await page.screenshot({path:join(process.env.E2E_SHOTS,n+'.png'),fullPage:true})};
let steps=0;const step=async(name,fn)=>{try{await fn()}catch(e){if(process.env.E2E_DEBUG){await page.screenshot({path:process.env.E2E_DEBUG,fullPage:true});console.log('DEBUG',await page.evaluate(()=>JSON.stringify({dialogs:[...document.querySelectorAll('dialog')].map(d=>({open:d.open,text:d.innerText.slice(0,80)})),labels:[...document.querySelectorAll('label')].filter(l=>l.innerText.includes('Descriere')).map(l=>l.outerHTML.slice(0,300))})))}throw e}steps++;console.log('ok -',name)};
const text=()=>page.locator('body').innerText();
const ls=()=>page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])));
const openFilters=async()=>{const t=page.locator('.filters-toggle:visible');if(await t.count()&&await t.getAttribute('aria-expanded')==='false')await t.click()};
const chip=(group,name)=>page.getByRole('group',{name:'Sugestii: '+group}).filter({visible:true}).getByRole('button',{name,exact:true});
const press=async l=>{if(MOBILE)await l.tap();else await l.click()};
const toggleFilters=async()=>{if(MOBILE)await press(page.locator('.filters-toggle:visible'))};
const login=async u=>{await page.getByLabel('Email',{exact:true}).fill(u.email);await page.getByLabel('Parolă',{exact:true}).fill(u.password);await page.getByRole('button',{name:'Intră în cont'}).click()};

try{
 await step('demo pornește normal și oferă intrarea în contul real',async()=>{
  await page.goto(ORIGIN+'/');await page.getByRole('button',{name:'Demo'}).click();
  await page.getByRole('button',{name:/Cont real · mediu de test/}).click();
  await page.getByRole('heading',{name:/Bine ai/}).waitFor();await shot('1-login');
 });
 await step('parolă greșită: mesaj generic',async()=>{
  await login({...users.A,password:'gresita-123456'});await page.getByText('Email sau parolă incorectă.').waitFor();
 });
 await step('autentificare A → acasă și profil propriu',async()=>{
  await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor();
  await page.getByRole('button',{name:'Profil',exact:true}).last().click();
  await page.getByRole('heading',{name:'Ana Pop'}).waitFor();
  const t=await text();assert.ok(t.includes('Activează rolul Investitor'));assert.ok(!t.includes('Mod Investitor'));
 });
 await step('sesiunea rămâne după reîncărcare',async()=>{
  await page.reload();await page.getByRole('heading',{name:'Ana Pop'}).waitFor();await shot('2-profil');
 });
 await step('editarea profilului se salvează în baza de date simulată',async()=>{
  await page.getByRole('button',{name:'Editează profilul'}).click();
  await page.getByLabel('Descriere profesională').waitFor();
  await page.getByLabel('Descriere profesională').fill('Fondatoare și mentor');
  await page.getByLabel('Link adițional').fill('https://exemplu.ro/ana');
  await page.getByRole('button',{name:'Salvează modificările'}).click();
  await page.getByText('Profil și preferințe salvate.').waitFor();
  assert.equal(db.profiles[users.A.id].bio,'Fondatoare și mentor');assert.equal(db.profiles_private[users.A.id].link,'https://exemplu.ro/ana');
  assert.equal(db.profiles_private[users.A.id].show_email_after_match,false,'contact ascuns implicit');
 });
 await step('Creator fără proiect: „Vreau să mă alătur” cu competențe, rol și ore se salvează și rămâne după reîncărcare',async()=>{
  await page.getByRole('button',{name:'Editează profilul'}).click();
  const toggle=name=>page.locator('label.toggle',{hasText:name}).locator('input');
  assert.equal(await toggle('Vreau să mă alătur').isChecked(),false,'profil existent fără intenții');
  await toggle('Vreau să mă alătur').check();
  await page.getByRole('button',{name:'Marketing',exact:true}).click();
  await page.getByLabel('Altă competență').fill('Juridic');await page.getByRole('button',{name:'Adaugă',exact:true}).click();
  await page.getByRole('button',{name:'Cofondator'}).click();
  await page.getByLabel('Disponibilitate (ore pe săptămână)').fill('12');
  await page.getByRole('button',{name:'Salvează modificările'}).click();await page.getByText('Profil și preferințe salvate.').waitFor();
  const row=db.profiles[users.A.id];
  assert.deepEqual([row.wants_to_develop,row.wants_to_join,row.skills,row.desired_roles,row.weekly_hours],[false,true,['Marketing','Juridic'],['cofondator'],12]);
  assert.deepEqual(db.profile_roles.filter(r=>r.user_id===users.A.id).map(r=>r.role),['creator'],'intențiile nu schimbă rolurile de cont');
  await page.reload();
  assert.equal(await toggle('Vreau să mă alătur').isChecked(),true,'bifa rămâne după reîncărcare');
  assert.equal(await page.getByLabel('Disponibilitate (ore pe săptămână)').inputValue(),'12');
  await page.locator('.bottom-nav button',{hasText:'Profil'}).click();await page.getByText('Vrea să se alăture unui proiect').waitFor();
  assert.ok((await text()).includes('12 ore pe săptămână'));
  await page.getByText('Profil și preferințe salvate.').waitFor({state:'detached'}).catch(()=>{});
 });
 await step('fotografia se încarcă în folderul propriu și se afișează prin URL temporar',async()=>{
  await page.getByRole('button',{name:'Editează profilul'}).click();
  await page.locator('input[type=file]').setInputFiles({name:'poza.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')});
  // Fereastra de încadrare: „Salvează fotografia” încarcă direct rezultatul decupat.
  await page.locator('dialog.crop-dialog[open]').waitFor();
  // Pagina „Profil și preferințe” nu depășește lățimea ecranului, nici cu fereastra de încadrare deschisă (blocul „Adaugă o poză”).
  // Pe telefon (isMobile), Chromium lărgește fereastra după conținut, deci comparăm cu lățimea ecranului cerută, nu cu innerWidth.
  const wide=await page.evaluate(vw=>({doc:document.documentElement.scrollWidth,vw,els:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>vw+0.5).slice(0,6).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right))}),Number(process.env.E2E_WIDTH||390));
  assert.ok(wide.doc<=wide.vw,'pagina este mai lată decât ecranul: '+JSON.stringify(wide));
  await page.getByRole('button',{name:'Salvează fotografia'}).click();
  await page.getByText('Fotografia de profil a fost salvată.').waitFor();
  await page.locator('dialog.crop-dialog').waitFor({state:'detached'});
  assert.ok(db.objects[`${users.A.id}/avatar.jpg`]>0);assert.equal(db.profiles[users.A.id].avatar_path,`${users.A.id}/avatar.jpg`);
  // Previzualizarea din formular arată imediat poza încadrată; antetul se reîncarcă prin URL semnat.
  await page.waitForFunction(()=>document.querySelector('header .avatar img')?.getAttribute('src')?.includes('/object/sign/avatars/'));
  const src=await page.locator('header .avatar img').getAttribute('src');assert.ok(src.includes('/object/sign/avatars/')&&src.includes('token='),'URL semnat, nu public');
 });
 await step('activarea rolului Investitor și comutarea modului',async()=>{
  await page.getByRole('button',{name:'Activează rolul Investitor'}).click();
  await page.getByText('nu înseamnă statut de investitor verificat').waitFor();
  await page.getByRole('button',{name:'Activează rolul',exact:true}).click();
  await page.getByText('Rolul Investitor a fost activat.').waitFor();
  assert.equal(db.profile_roles.filter(r=>r.user_id===users.A.id).length,2);
  await page.getByRole('tab',{name:'Mod Investitor'}).first().waitFor();
  assert.equal(await page.getByRole('tab',{name:'Mod Investitor'}).first().getAttribute('aria-selected'),'true');
  await page.getByRole('button',{name:'Descoperă',exact:true}).waitFor();
  await page.getByRole('tab',{name:'Mod Creator'}).first().click();await page.getByRole('button',{name:'Proiecte',exact:true}).waitFor();
  await page.reload();await page.getByRole('button',{name:'Proiecte',exact:true}).waitFor();await shot('3-profil-ambele-roluri');
 });
 await step('modulele neimplementate trimit spre demo; selectorul demo nu schimbă contul real',async()=>{
  await page.getByRole('button',{name:'Marketplace'}).click();
  await page.getByText('fără un proiect publicat').waitFor();await shot('4-marketplace');
  await page.getByRole('button',{name:'Explorează în modul demo'}).click();
  await page.getByRole('button',{name:/^Demo/}).waitFor();
  assert.ok(!(await text()).includes('Ana Pop'),'datele reale nu apar în demo');
  await page.getByRole('button',{name:/^Demo/}).click();
  const select=page.getByLabel('Alege creatorul demo');await select.selectOption({index:1});
  await page.getByRole('button',{name:/^Demo/}).click();
  await page.getByRole('button',{name:/Cont real · mediu de test/}).click();
  await page.getByRole('button',{name:/Cont real · Ana/}).waitFor();
 });
 await step('deconectare: datele private dispar din interfață și din browser',async()=>{
  await page.getByRole('button',{name:/Cont real · Ana/}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();
  await page.getByText('Te-ai deconectat.').waitFor();
  const t=await text();for(const s of ['Ana Pop','Fondatoare și mentor','ana@test.invalid','exemplu.ro/ana'])assert.ok(!t.includes(s),s);
  const store=await ls();assert.ok(!('buildit-real-mode' in store));assert.ok(!Object.keys(store).some(k=>k==='buildit-auth'&&store[k].includes('access_token')),'sesiune eliminată');
 });
 await step('B (cont fără profil) completează profilul; nu vede nimic din contul A',async()=>{
  await login(users.B);await page.getByText('COMPLETEAZĂ PROFILUL').waitFor();
  const t=await text();for(const s of ['Ana Pop','Fondatoare','exemplu.ro/ana'])assert.ok(!t.includes(s),s);
  await page.getByRole('button',{name:'Creează profilul'}).click();await page.getByRole('alert').filter({hasText:'Completează numele'}).waitFor();
  await page.getByLabel('Nume').fill('Bogdan Ionescu');await page.getByRole('button',{name:'Creează profilul'}).click();
  await page.getByRole('alert').filter({hasText:'Alege rolul inițial'}).waitFor();
  await page.getByRole('radio',{name:'Investitor'}).click();await page.getByRole('button',{name:'Creează profilul'}).click();
  await page.getByRole('heading',{name:/Bună, Bogdan/}).waitFor();
  assert.equal(db.profile_roles.find(r=>r.user_id===users.B.id).role,'investor');
  await page.getByRole('button',{name:'Descoperă',exact:true}).waitFor();
 });
 await step('modul salvat de A nu se aplică lui B',async()=>{
  await page.getByRole('button',{name:'Profil',exact:true}).last().click();
  await page.getByRole('heading',{name:'Bogdan Ionescu'}).waitFor();
  const t=await text();assert.ok(t.includes('Activează rolul Creator'));assert.ok(!t.includes('Mod Creator'));
 });
 await step('resetarea parolei: link de recuperare (?code=…, fără alți parametri) → parolă nouă → URL curățat',async()=>{
  await page.getByRole('button',{name:'Ieși din cont'}).click();await page.getByText('Te-ai deconectat.').waitFor();
  await page.getByRole('button',{name:'Ai uitat parola?'}).click();
  await page.getByLabel('Email').fill(users.A.email);await page.getByRole('button',{name:'Trimite linkul de resetare'}).click();
  await page.getByText('Dacă există un cont pentru această adresă').waitFor();
  await page.goto(`${ORIGIN}/?code=recovery-code-${users.A.id.slice(0,8)}`);
  await page.getByRole('heading',{name:/parolă nouă/}).waitFor();
  assert.equal(new URL(page.url()).search,'','parametrii de autentificare au fost eliminați');
  await page.getByLabel('Parolă nouă (minimum 10 caractere)').fill('parola-noua-ana-1');await page.getByLabel('Confirmă parola nouă').fill('parola-noua-ana-1');
  await page.getByRole('button',{name:'Salvează parola'}).click();await page.getByText('Parola a fost schimbată.').waitFor();
  assert.equal(users.A.password,'parola-noua-ana-1');
 });
 // ---- Match · Descoperă oameni (server simulat; regulile reale sunt testate în test:db)
 const grid=()=>page.locator('.people-grid');
 const cards=()=>page.locator('.people-grid .person-card');
 const names=async()=>(await cards().locator('strong').allInnerTexts());
 const waitCards=async n=>{await page.waitForFunction(k=>document.querySelectorAll('.people-grid .person-card').length===k&&!document.body.innerText.includes('Se caută persoane'),n)};
 await step('Descoperă oameni (A, mod Creator): profilurile reale cu „Vreau să mă alătur”, fără propriul profil, fără Investitori sau Creatori care nu vor',async()=>{
  for(const p of extraPeople)db.profiles[p.id]=p;db.profile_roles.push(...extraRoles);
  for(const p of Object.values(db.profiles))p.created_at??='2026-11-02T10:00:00Z';
  db.profiles[users.A.id].wants_to_join=true;
  await page.getByRole('button',{name:'Match',exact:true}).click();
  await page.getByRole('heading',{name:'Descoperă oameni'}).waitFor();
  await waitCards(12);
  const first=await names();
  assert.ok(first.includes('Cora Pop')&&first.includes('Dan Nou'),'Creatori care vor să se alăture');
  for(const n of ['Ana Pop','Emil Investitor','Filip Solo'])assert.ok(!first.includes(n),'exclus: '+n);
  const t=await text();assert.ok(!t.includes('@test.invalid'),'fără emailuri');
  assert.ok(await page.getByText('Necompletată',{exact:true}).first().isVisible(),'profil incomplet: disponibilitatea nu devine 0');
  for(const b of ['Invită','Mesaj','Like'])assert.equal(await page.getByRole('button',{name:b}).count(),0,'fără buton '+b);
  const img=await cards().filter({hasText:'Cora Pop'}).locator('img').getAttribute('src');assert.ok(img.includes('/object/sign/avatars/')&&img.includes('token=batch-'),'fotografii semnate într-un singur apel');
  await shot('5-descopera-oameni');
 });
 await step('paginare: „Arată mai multe” aduce restul, fără dubluri',async()=>{
  await page.getByRole('button',{name:'Arată mai multe'}).click();await waitCards(14);
  const all=await names();assert.equal(new Set(all).size,14);
  assert.equal(await page.getByRole('button',{name:'Arată mai multe'}).count(),0);
 });
 await step('filtre: competență, rol, minimum ore (necompletat ≠ 0), resetare, valoare invalidă',async()=>{
  await openFilters();
  await page.getByRole('textbox',{name:'Competență',exact:true}).fill('PROGRAM');await waitCards(1);assert.deepEqual(await names(),['Cora Pop']);
  await page.getByRole('textbox',{name:'Competență',exact:true}).fill('zzz');await page.getByText('Nicio persoană nu corespunde filtrelor').waitFor();
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();await waitCards(12);
  await page.getByLabel('Rol dorit').selectOption('membru_echipa');await waitCards(1);assert.deepEqual(await names(),['Cora Pop']);
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();await waitCards(12);
  await page.getByLabel('Minimum ore/săptămână').fill('10');await waitCards(1);assert.deepEqual(await names(),['Cora Pop'],'Dan (necompletat) nu este tratat ca 0, membrii cu 5 ore sunt excluși');
  await page.getByLabel('Include și persoanele fără disponibilitate completată').check();await waitCards(2);
  assert.deepEqual((await names()).sort(),['Cora Pop','Dan Nou']);
  await page.getByLabel('Minimum ore/săptămână').fill('0');await page.getByText('între 1 și 168').waitFor();
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();await waitCards(12);
 });
 await step('sugestii de competență (Descoperă oameni): atingere, scriere manuală, închidere/redeschidere, resetare',async()=>{
  const box=page.getByRole('textbox',{name:'Competență',exact:true});
  await press(chip('Competență','Programare'));await waitCards(1);assert.deepEqual(await names(),['Cora Pop']);
  assert.equal(await box.inputValue(),'Programare');assert.equal(await chip('Competență','Programare').getAttribute('aria-pressed'),'true');
  await press(chip('Competență','Programare'));await waitCards(12);assert.equal(await box.inputValue(),'','a doua atingere elimină sugestia');
  await box.fill('  DESIGN ');await waitCards(1);assert.equal(await chip('Competență','Design').getAttribute('aria-pressed'),'true','scrierea manuală marchează sugestia echivalentă');
  await box.fill('Program');await waitCards(1);assert.equal(await page.getByRole('group',{name:'Sugestii: Competență'}).filter({visible:true}).locator('[aria-pressed="true"]').count(),0,'text propriu: nicio sugestie marcată');
  await box.fill('Juridic');await page.getByText('Nicio persoană nu corespunde filtrelor').waitFor();
  await box.fill('Program');await waitCards(1);
  if(MOBILE){await toggleFilters();assert.equal(await box.isVisible(),false);await page.getByText('Filtre (1 activ)').waitFor();await toggleFilters();assert.equal(await box.inputValue(),'Program','valoarea rămâne după redeschidere')}
  await press(page.getByRole('button',{name:'Resetează filtrele'}).filter({visible:true}).first());await waitCards(12);
  assert.equal(await box.inputValue(),'');assert.equal(await page.locator('.suggestion-chips:visible [aria-pressed="true"]').count(),0);
 });
 await step('„Vezi profilul”: detalii publice, fără contact; la revenire filtrele și lista rămân',async()=>{
  await page.getByLabel('Rol dorit').selectOption('membru_echipa');await waitCards(1);
  await cards().filter({hasText:'Cora Pop'}).getByRole('button',{name:'Vezi profilul'}).click();
  await page.getByRole('heading',{name:'Cora Pop',level:2}).waitFor();
  const t=await text();for(const s of ['Dezvoltatoare web.','Programare','Design','Membru al echipei','20 de ore','Iași','Contactul nu este afișat'])assert.ok(t.includes(s),s);
  assert.ok(!t.includes('@test.invalid'));
  assert.ok((await page.locator('.large-avatar img').getAttribute('src')).includes('/object/sign/avatars/'));
  await page.getByRole('button',{name:'Înapoi la Descoperă oameni'}).click();
  await waitCards(1);assert.equal(await page.getByLabel('Rol dorit').inputValue(),'membru_echipa');
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();await waitCards(12);
  await shot('6-profil-public');
 });
 await step('erori cu reîncercare și listă goală fără profiluri fictive',async()=>{
  sim.failDiscover=true;await page.getByLabel('Rol dorit').selectOption('cofondator');
  await page.getByText('Lista nu a putut fi încărcată').waitFor();await page.getByText('Cod tehnic: PGRST002').waitFor();
  sim.failDiscover=false;await page.getByRole('button',{name:'Încearcă din nou'}).click();
  await page.getByText('Nicio persoană nu corespunde filtrelor').waitFor();
  const saved=Object.values(db.profiles).filter(p=>p.wants_to_join&&p.id!==users.A.id);saved.forEach(p=>p.wants_to_join=false);
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();
  await page.getByText('Încă nu există alți creatori care vor să se alăture').waitFor();
  assert.equal(await cards().count(),0);
  saved.forEach(p=>p.wants_to_join=true);
 });
 await step('al doilea cont (C): vede profilul lui A, nu se vede pe sine',async()=>{
  await page.getByRole('button',{name:/Cont real · Ana/}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();
  await page.getByText('Te-ai deconectat.').waitFor();
  await login(users.C);await page.getByRole('heading',{name:/Bună, Cora/}).waitFor();
  await page.getByRole('button',{name:'Match',exact:true}).click();await waitCards(12);
  const n=await names();assert.ok(n.includes('Ana Pop'),'A este vizibil pentru C');assert.ok(!n.includes('Cora Pop'),'C nu se vede pe sine');
 });
 await step('Investitor (B): Match are filele Oportunități · Salvate · Cereri; fără proiecte, lista este goală, fără exemple fictive',async()=>{
  await page.getByRole('button',{name:/Cont real · Cora/}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();
  await page.getByText('Te-ai deconectat.').waitFor();
  await login(users.B);await page.getByRole('heading',{name:/Bună, Bogdan/}).waitFor();
  await page.getByRole('button',{name:'Match',exact:true}).click();
  for(const t of ['Oportunități','Salvate','Cereri'])await page.getByRole('tab',{name:new RegExp('^'+t)}).waitFor();
  await page.getByText('Niciun proiect publicat nu caută investiție momentan').waitFor();
  assert.ok(!(await text()).includes('în pregătire'),'fără text învechit');
  assert.equal(await grid().count(),0);
 });
 // ---- Proiecte reale (server simulat; regulile reale sunt testate în test:db)
 const input=label=>page.locator('label.field').filter({has:page.locator('span',{hasText:new RegExp('^'+label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')})}).locator('input,textarea');
 const goStep=async n=>{for(let i=0;i<12;i++){const label=await page.locator('.eyebrow').filter({hasText:/PASUL \d DIN 6/}).first().innerText();const cur=Number(label.match(/PASUL (\d)/)[1])-1;if(cur===n)return;await page.getByRole('button',{name:cur<n?'Continuă →':'Înapoi',exact:true}).click();await page.locator('.eyebrow').filter({hasText:`PASUL ${cur<n?cur+2:cur} DIN 6`}).waitFor()}throw new Error('pasul '+n+' nu a fost atins')};
 const projectId=()=>Object.keys(db.projects).find(id=>db.projects[id].owner_id===users.A.id);
 await step('proiecte: Creator salvează o ciornă incompletă, care rămâne după reîncărcare',async()=>{
  await page.getByRole('button',{name:/Cont real · Bogdan/}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();
  await page.getByText('Te-ai deconectat.').waitFor();
  await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor();
  await page.getByRole('button',{name:'Proiecte',exact:true}).click();
  await page.getByText('Nu ai încă proiecte').waitFor();
  await page.getByRole('button',{name:'Creează un proiect'}).click();
  await input('Titlul proiectului').fill('Atelier verde');
  await page.getByRole('button',{name:'Salvează ciorna'}).click();await page.getByText('Ciorna a fost salvată.').waitFor();
  const id=projectId();assert.ok(id);assert.equal(db.projects[id].status,'draft');assert.equal(db.projects[id].summary,'');
  assert.ok(page.url().endsWith('#project-edit/'+id));
  await page.reload();await page.getByText('PASUL 1 DIN 6').waitFor();
  assert.equal(await input('Titlul proiectului').inputValue(),'Atelier verde','persistă după reîncărcare');
 });
 await step('proiecte: publicarea incompletă este refuzată cu lista câmpurilor lipsă',async()=>{
  await goStep(5);await page.getByRole('button',{name:'Publică proiectul'}).click();
  await page.getByText(/Pentru publicare completează: descrierea scurtă, industria, stadiul, locația/).waitFor();
  assert.equal(db.projects[projectId()].status,'draft');
  await page.getByText('PASUL 1 DIN 6').waitFor();
 });
 await step('proiecte: 0, necunoscut și necompletat; maxim 2 zecimale; Remote; investiție; publicare',async()=>{
  await input('Descriere scurtă').fill('Mobilier din materiale reciclate.');
  await page.getByLabel('Industrie').selectOption('Producție');await page.getByLabel('Stadiu').selectOption('in_dezvoltare');
  await page.getByLabel('Remote / Online').check();
  await goStep(3);
  await input('Venit lunar estimat (€)').fill('0');
  await page.locator('.financial-field').filter({hasText:'Costuri fixe lunare'}).getByLabel('Nu am estimat încă').check();
  await input('Investiție căutată (€)').fill('25000,50');
  await input('Preț unitar (€), dacă se aplică').fill('1,234');
  await goStep(4);await page.getByLabel('Linkuri către planul de afaceri (câte unul pe rând)').fill('https://plan.example/secret');
  await goStep(5);
  assert.equal(await page.getByText('De cine are nevoie proiectul?').count(),0,'secțiunea apare doar cu Colegi/Parteneri');
  await page.getByRole('button',{name:'Colegi',exact:true}).click();await page.getByRole('button',{name:'Investiție',exact:true}).click();
  await page.getByText('De cine are nevoie proiectul?').waitFor();await page.getByText('Recomandare: adaugă cel puțin o competență sau un rol').waitFor();
  await page.getByRole('button',{name:'Design',exact:true}).click();
  await page.getByLabel('Altă competență (competențe căutate (cel mult 10))').fill('  Grădinărit ');await page.getByRole('button',{name:'Adaugă'}).click();
  await page.getByLabel('Altă competență (competențe căutate (cel mult 10))').fill('GRADINARIT');await page.getByRole('button',{name:'Adaugă'}).click();
  await page.getByText('Competența este deja în listă.').waitFor();await page.getByLabel('Altă competență (competențe căutate (cel mult 10))').fill('');
  await page.getByRole('button',{name:'Team leader',exact:true}).click();
  assert.equal(await page.getByText('Recomandare: adaugă').count(),0,'recomandarea dispare');
  await page.getByText('Competențe căutate: Design · Grădinărit').waitFor();await page.getByText('Roluri căutate: Team leader').waitFor();
  await page.getByText('Investiție căutată: 25000,50 EUR').first().waitFor();
  await page.getByRole('button',{name:'Publică proiectul'}).click();
  await page.getByText(/Verifică „Preț unitar.*cel mult două zecimale/).waitFor();
  await input('Preț unitar (€), dacă se aplică').fill('12,5');
  // Etapa 8: oferta este obligatorie când proiectul caută Investiție; câmpurile apar doar pentru variantele alese.
  await goStep(5);await page.getByRole('button',{name:'Publică proiectul'}).click();
  await page.getByText(/Pentru publicare completează: ce oferi investitorilor/).waitFor();
  assert.equal(await page.getByText('Participație oferită').count(),0,'fără variantă aleasă: fără câmpuri');
  await page.getByRole('button',{name:'Participație în companie',exact:true}).click();await input('Participație oferită').fill('10');
  await page.getByRole('button',{name:'Publică proiectul'}).click();await page.getByText(/Pentru publicare completează: destinația investiției/).waitFor();
  await input('Destinația investiției').fill('Utilaje pentru atelier.');
  await page.getByText('Pe card: Participație 10%').waitFor();
  await page.getByRole('button',{name:'Publică proiectul'}).click();
  await page.getByText('Proiectul a fost publicat.').waitFor();
  await page.getByText('Participație în companie: 10%').waitFor();await page.getByText('Utilaje pentru atelier.').waitFor();
  assert.deepEqual(db.project_offers[projectId()].types,['participatie']);
  await page.getByText('Investiție căutată: 25.000,5 EUR').waitFor();
  const id=projectId(),p=db.projects[id],v=db.project_private[id];
  assert.equal(p.status,'published');assert.ok(p.is_remote&&p.city==='');assert.deepEqual(p.looking_for,['colegi','investitie']);
  assert.equal(v.monthly_revenue,'0','zero');assert.equal(v.fixed_costs,null);assert.deepEqual(v.unknown_financials,['fixed_costs'],'neestimat');assert.equal(v.variable_costs,null,'necompletat');
  assert.equal(v.unit_price,'12.5');assert.deepEqual(v.plan_links,['https://plan.example/secret']);
  assert.deepEqual(v.sought_skills,['Design','Grădinărit']);assert.deepEqual(v.sought_roles,['team_leader']);assert.deepEqual(p.sought_skills_public,['Design','Grădinărit'],'publicate cu Colegi');
  await page.getByRole('heading',{name:'Echipa caută'}).waitFor();
  assert.ok(await page.locator('.bottom-nav button.active',{hasText:'Proiecte'}).count(),'proiectul propriu → „Proiecte” activ');
  const t=await text();for(const s of ['Date private (vizibile doar ție)','Nu am estimat încă','Necompletat','0 EUR','https://plan.example/secret','Remote / Online'])assert.ok(t.includes(s),s);
  await shot('7-proiect-proprietar');
 });
 const asC=async fn=>{const ctx=await browser.newContext({viewport:{width:Number(process.env.E2E_WIDTH||390),height:844}});const p2=await ctx.newPage();
  await p2.goto(ORIGIN+'/');await p2.getByRole('button',{name:'Demo'}).click();await p2.getByRole('button',{name:/Cont real · mediu de test/}).click();
  await p2.getByLabel('Email',{exact:true}).fill(users.C.email);await p2.getByLabel('Parolă',{exact:true}).fill(users.C.password);await p2.getByRole('button',{name:'Intră în cont'}).click();
  await p2.getByRole('heading',{name:/Bună, Cora/}).waitFor();try{return await fn(p2)}finally{await ctx.close()}};
 await step('proiecte: alt utilizator vede proiectul publicat, proprietarul și investiția, dar nu finanțele, linkurile sau acțiunile',async()=>{
  const id=projectId();
  await asC(async p2=>{await p2.goto(ORIGIN+'/#project/'+id);await p2.getByRole('heading',{name:'Atelier verde'}).waitFor();
   const t=await p2.locator('body').innerText();
   for(const s of ['Mobilier din materiale reciclate.','Investiție căutată: 25.000,5 EUR','Ana Pop','Vezi profilul','Caută: Colegi · Investiție','Echipa caută','Grădinărit','Team leader'])assert.ok(t.includes(s),s);
   for(const s of ['plan.example','Date private','Nu am estimat încă','Editează proiectul','Retrage din publicare','Șterge','@test.invalid'])assert.ok(!t.includes(s),'ascuns: '+s);
   await p2.getByRole('button',{name:/Vezi profilul/}).click();await p2.getByText('MATCH · PROFIL PUBLIC').waitFor();await p2.getByRole('heading',{name:'Ana Pop',level:2}).waitFor();
   if(process.env.E2E_SHOTS)await p2.goto(ORIGIN+'/#project/'+id),await p2.getByRole('heading',{name:'Atelier verde'}).waitFor(),await p2.screenshot({path:join(process.env.E2E_SHOTS,'8-proiect-alt-utilizator.png'),fullPage:true});});
 });
 await step('proiecte: editarea unui proiect publicat devine vizibilă doar după „Actualizează proiectul publicat”; suma investiției se păstrează',async()=>{
  const id=projectId();
  await page.getByRole('button',{name:'Editează proiectul'}).click();await page.getByText('Editează proiectul publicat').waitFor();
  await goStep(5);await page.getByRole('button',{name:'Investiție',exact:true}).click();await page.getByRole('button',{name:'Parteneri',exact:true}).click();
  await page.getByRole('button',{name:'Salvează modificările'}).click();
  await page.getByRole('heading',{name:'Actualizează proiectul publicat'}).waitFor();
  assert.deepEqual(db.projects[id].looking_for,['colegi','investitie'],'înainte de confirmare, versiunea publică nu se schimbă');
  await page.getByRole('button',{name:'Actualizează proiectul publicat'}).click();
  await page.getByText('Proiectul publicat a fost actualizat.').waitFor();
  assert.deepEqual(db.projects[id].looking_for,['colegi','parteneri']);assert.equal(db.projects[id].investment_public,null);
  assert.equal(Number(db.project_private[id].investment_amount),25000.5,'suma rămâne salvată privat');
  await asC(async p2=>{await p2.goto(ORIGIN+'/#project/'+id);await p2.getByRole('heading',{name:'Atelier verde'}).waitFor();assert.ok(!(await p2.locator('body').innerText()).includes('Investiție'),'fără investiție: nu apare public')});
 });
 await step('proiecte: debifarea „Colegi” și „Parteneri” ascunde competențele și rolurile căutate fără să le șteargă; rebifarea le afișează din nou',async()=>{
  const id=projectId();
  await page.getByRole('button',{name:'Editează proiectul'}).click();await page.getByText('Editează proiectul publicat').waitFor();
  await goStep(5);await page.getByRole('button',{name:'Colegi',exact:true}).click();await page.getByRole('button',{name:'Parteneri',exact:true}).click();await page.getByRole('button',{name:'Investiție',exact:true}).click();
  await page.getByText(/sunt păstrate, dar nu sunt afișate public/).waitFor();assert.equal(await page.getByText('De cine are nevoie proiectul?').count(),0);
  await page.getByRole('button',{name:'Salvează modificările'}).click();await page.getByRole('button',{name:'Actualizează proiectul publicat'}).click();
  await page.getByText('Proiectul publicat a fost actualizat.').waitFor();
  assert.deepEqual(db.project_private[id].sought_skills,['Design','Grădinărit'],'păstrate privat');assert.deepEqual(db.projects[id].sought_skills_public,[],'ascunse public');
  await page.getByText(/Păstrate doar pentru tine/).waitFor();
  await asC(async p2=>{await p2.goto(ORIGIN+'/#project/'+id);await p2.getByRole('heading',{name:'Atelier verde'}).waitFor();const t=await p2.locator('body').innerText();assert.ok(!t.includes('Echipa caută')&&!t.includes('Grădinărit'),'alt utilizator nu le vede')});
  await page.getByRole('button',{name:'Editează proiectul'}).click();await goStep(5);await page.getByRole('button',{name:'Parteneri',exact:true}).click();
  await page.getByRole('button',{name:'Grădinărit',exact:false}).first().waitFor();
  await page.getByRole('button',{name:'Salvează modificările'}).click();await page.getByRole('button',{name:'Actualizează proiectul publicat'}).click();
  await page.getByText('Proiectul publicat a fost actualizat.').waitFor();
  assert.deepEqual(db.projects[id].sought_skills_public,['Design','Grădinărit'],'reapar');assert.deepEqual(db.projects[id].sought_roles_public,['team_leader']);
 });
 await step('proiecte: „Renunță” păstrează versiunea anterioară',async()=>{
  const id=projectId();
  await page.getByRole('button',{name:'Editează proiectul'}).click();await input('Titlul proiectului').fill('Titlu abandonat');
  await page.getByRole('button',{name:'Renunță'}).click();await page.getByRole('button',{name:'Renunță la modificări'}).click();
  await page.getByRole('heading',{name:'Atelier verde'}).waitFor();assert.equal(db.projects[id].title,'Atelier verde');
 });
 await step('proiecte: conflict între două dispozitive — avertizare, modificările rămân în formular; reîncărcare sau salvare explicită',async()=>{
  const id=projectId();
  await page.getByRole('button',{name:'Editează proiectul'}).click();await page.getByText('PASUL 1 DIN 6').waitFor();
  await input('Descriere scurtă').fill('Descriere de pe laptop.');
  Object.assign(db.projects[id],{title:'Atelier verde (telefon)',updated_at:stamp()}); // salvare de pe alt dispozitiv
  await page.getByRole('button',{name:'Salvează modificările'}).click();await page.getByRole('button',{name:'Actualizează proiectul publicat'}).click();
  await page.getByText('Proiectul a fost modificat între timp, pe alt dispozitiv.').first().waitFor();
  assert.equal(await input('Descriere scurtă').inputValue(),'Descriere de pe laptop.','modificările rămân în formular');
  assert.equal(db.projects[id].summary,'Mobilier din materiale reciclate.','nimic suprascris');
  await page.getByRole('button',{name:'Încarcă versiunea salvată'}).click();
  await page.waitForFunction(()=>document.querySelector('input')&&[...document.querySelectorAll('input')].some(i=>i.value==='Atelier verde (telefon)'));
  await input('Descriere scurtă').fill('Descriere finală.');
  Object.assign(db.projects[id],{updated_at:stamp()});
  await page.getByRole('button',{name:'Salvează modificările'}).click();await page.getByRole('button',{name:'Actualizează proiectul publicat'}).click();
  await page.getByText('Proiectul a fost modificat între timp, pe alt dispozitiv.').first().waitFor();
  assert.equal(await input('Descriere scurtă').inputValue(),'Descriere finală.');
  await page.getByRole('button',{name:'Salvează modificările mele'}).click();
  await page.getByRole('heading',{name:'Atelier verde (telefon)'}).waitFor();
  assert.equal(db.projects[id].summary,'Descriere finală.');assert.equal(db.projects[id].title,'Atelier verde (telefon)');
 });
 await step('proiecte: retragerea → ciornă privată (fără pierderi); ștergerea doar a ciornei',async()=>{
  const id=projectId();
  await page.getByRole('button',{name:'Retrage din publicare'}).click();await page.getByRole('dialog').getByRole('button',{name:'Retrage din publicare'}).click();
  await page.getByText('Proiectul a fost retras din publicare').waitFor();
  assert.equal(db.projects[id].status,'draft');assert.equal(Number(db.project_private[id].investment_amount),25000.5);
  await asC(async p2=>{await p2.goto(ORIGIN+'/#project/'+id);await p2.getByText('nu există sau nu este publicat').waitFor()});
  await page.getByRole('button',{name:'Șterge ciorna'}).click();await page.getByRole('button',{name:'Șterge definitiv'}).click();
  await page.getByText('Ciorna a fost ștearsă definitiv.').waitFor();await page.getByText('Nu ai încă proiecte').waitFor();
  assert.equal(projectId(),undefined);assert.equal(db.project_private[id],undefined);
 });
 await step('proiecte: file „Publicate” / „Ciorne” — fila implicită și trecerea proiectului între categorii',async()=>{
  const full=(id,status,title)=>({id,owner_id:users.A.id,status,title,summary:'Rezumat.',industry:'Retail',stage:'idee',city:'Iași',is_remote:false,looking_for:['colegi'],investment_public:null,created_at:stamp(),updated_at:stamp(),published_at:status==='published'?stamp():null,...Object.fromEntries(PROJECT_TEXT.map(k=>[k,'']))});
  for(const [id,st,t] of [['tab-p1','published','Proiect publicat unu'],['tab-p2','draft','Ciornă completă doi']]){db.projects[id]=full(id,st,t);db.project_private[id]={...Object.fromEntries(FIN.map(k=>[k,null])),unknown_financials:[],plan_links:[]}}
  const tabs=()=>page.getByRole('tablist',{name:'Categorii de proiecte'});
  const selected=async()=>(await tabs().getByRole('tab',{selected:true}).innerText()).trim();
  const listed=async()=>page.locator('.project-row strong').allInnerTexts();
  const toList=async()=>{await page.getByRole('button',{name:'Proiecte',exact:true}).click();await tabs().waitFor();await page.waitForFunction(()=>!document.body.innerText.includes('Se încarcă proiectele'))};
  await page.reload();await tabs().waitFor();await page.waitForFunction(()=>!document.body.innerText.includes('Se încarcă proiectele'));
  assert.equal(await selected(),'Publicate (1)','implicit: Publicate, pentru că există proiecte publicate');
  assert.deepEqual(await listed(),['Proiect publicat unu']);
  await page.getByText('2 din 20 proiecte (publicate și ciorne)').waitFor();
  assert.ok((await page.locator('main').innerText()).indexOf('Creează un proiect')<(await page.locator('main').innerText()).indexOf('Publicate (1)'),'butonul de creare deasupra filelor');
  await tabs().getByRole('tab',{name:'Ciorne (1)'}).click();assert.deepEqual(await listed(),['Ciornă completă doi']);
  await shot('10-file-ciorne');
  // publicare → fila Publicate
  await page.getByRole('button',{name:/Ciornă completă doi/}).click();await page.getByRole('button',{name:'Publică',exact:true}).click();await page.getByText('Proiectul a fost publicat.').waitFor();
  await toList();assert.equal(await selected(),'Publicate (2)');assert.ok((await listed()).includes('Ciornă completă doi'),'proiectul publicat este în fila Publicate');
  await tabs().getByRole('tab',{name:'Ciorne (0)'}).click();await page.getByText('Nu ai ciorne. Proiectele noi și cele retrase').waitFor();
  await shot('11-file-ciorne-goala');
  // retragere → fila Ciorne
  await tabs().getByRole('tab',{name:'Publicate (2)'}).click();
  await page.getByRole('button',{name:/Proiect publicat unu/}).click();await page.getByRole('button',{name:'Retrage din publicare'}).click();await page.getByRole('dialog').getByRole('button',{name:'Retrage din publicare'}).click();
  await page.getByText('Proiectul a fost retras din publicare').waitFor();
  await toList();assert.equal(await selected(),'Ciorne (1)');assert.deepEqual(await listed(),['Proiect publicat unu']);
  // alegerea manuală se păstrează la revenire; salvarea unei ciorne selectează Ciorne
  await tabs().getByRole('tab',{name:'Publicate (1)'}).click();await page.getByRole('button',{name:/Ciornă completă doi/}).click();await page.getByRole('heading',{name:'Ciornă completă doi'}).waitFor();
  await toList();assert.equal(await selected(),'Publicate (1)','fila aleasă manual rămâne');
  await page.goto(ORIGIN+'/#project-edit/tab-p1');await page.getByText('PASUL 1 DIN 6').waitFor();
  await input('Titlul proiectului').fill('Proiect retras, editat');await page.getByRole('button',{name:'Salvează ciorna'}).click();await page.getByText('Ciorna a fost salvată.').waitFor();
  await toList();assert.equal(await selected(),'Ciorne (1)','după salvarea ciornei: Ciorne');assert.deepEqual(await listed(),['Proiect retras, editat']);
  for(const id of ['tab-p1','tab-p2']){delete db.projects[id];delete db.project_private[id]}
 });
 await step('proiecte: limita de 20 — butonul de creare se dezactivează',async()=>{
  for(let i=0;i<20;i++){const pid='seed-'+i;db.projects[pid]={id:pid,owner_id:users.A.id,status:'draft',title:'Ciornă '+i,summary:'',industry:'',stage:'',city:'',is_remote:false,looking_for:[],investment_public:null,created_at:stamp(),updated_at:stamp(),published_at:null,...Object.fromEntries(PROJECT_TEXT.map(k=>[k,'']))};db.project_private[pid]={...Object.fromEntries(FIN.map(k=>[k,null])),unknown_financials:[],plan_links:[]}}
  await page.reload();await page.getByText('20 din 20 proiecte').waitFor();
  assert.ok(await page.getByRole('button',{name:'Creează un proiect'}).isDisabled());await page.getByText('Ai atins limita').waitFor();
  await shot('9-proiectele-mele');
  for(let i=0;i<20;i++){delete db.projects['seed-'+i];delete db.project_private['seed-'+i]}
 });
 // ---- Descoperă proiecte (server simulat; regulile reale sunt testate în test:db)
 const DAN='dddddddd-0000-4000-8000-000000000004';
 const seedP=(id,owner,status,extra)=>{db.projects[id]={id,owner_id:owner,status,title:id,summary:'Rezumat.',industry:'Retail',stage:'idee',city:'',is_remote:false,looking_for:['colegi'],investment_public:null,created_at:stamp(),updated_at:stamp(),published_at:status==='published'?stamp():null,...Object.fromEntries(PROJECT_TEXT.map(k=>[k,''])),...extra};db.project_private[id]={...Object.fromEntries(FIN.map(k=>[k,null])),unknown_financials:[],plan_links:['https://secret.example/plan'],sought_skills:extra?.sought_skills??[],sought_roles:extra?.sought_roles??[]};delete db.projects[id].sought_skills;delete db.projects[id].sought_roles;soughtPublic(db.projects[id],db.project_private[id])};
 const dcards=()=>page.locator('.project-discover-card');
 const dnames=async()=>(await dcards().locator('.project-card-title').allInnerTexts());
 const waitD=async n=>{await page.waitForFunction(k=>document.querySelectorAll('.project-discover-card').length===k&&!document.body.innerText.includes('Se caută proiecte'),n)};
 await step('Descoperă proiecte (Creator, Match → Proiecte): proiectele publicate ale altora, fără proprii sau ciorne; investiția doar când e căutată',async()=>{
  seedP('dp-cafenea',users.C.id,'published',{title:'Cafenea de cartier',summary:'Cafenea cu specific local.',city:'Cluj-Napoca',published_at:'2026-11-22T12:00:00.000+00:00'});
  seedP('dp-platforma',users.C.id,'published',{title:'Platformă educațională',industry:'IT & Tech',stage:'in_dezvoltare',is_remote:true,looking_for:['colegi','investitie'],investment_public:50000,published_at:'2026-11-22T11:00:00.000+00:00'});
  seedP('dp-atelier',users.C.id,'published',{title:'Atelier de mobilier',industry:'Producție',stage:'lansat',city:'Iași',looking_for:['investitie'],investment_public:null,published_at:'2026-11-22T10:00:00.000+00:00'});
  seedP('dp-gradina',users.C.id,'published',{title:'Grădină urbană',industry:'Agricultură',city:'Brașov',looking_for:['investitie'],investment_public:0,published_at:'2026-11-22T09:00:00.000+00:00'});
  for(let i=0;i<9;i++)seedP('dp-filler-'+i,DAN,'published',{title:'Proiect Dan '+(i+1),published_at:`2026-11-0${i+1}T09:00:00.000+00:00`});
  seedP('dp-ana-public',users.A.id,'published',{title:'Proiectul publicat al Anei',published_at:'2026-11-22T13:00:00.000+00:00'});
  seedP('dp-ana-ciorna',users.A.id,'draft',{title:'Ciorna Anei'});
  seedP('dp-cora-ciorna',users.C.id,'draft',{title:'Ciorna Corei'});
  await page.getByRole('button',{name:'Match',exact:true}).click();
  await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Proiecte'}).click();
  await waitD(12);
  const first=await dnames();assert.equal(first[0],'Cafenea de cartier','cele mai recent publicate întâi');
  for(const n of ['Proiectul publicat al Anei','Ciorna Anei','Ciorna Corei'])assert.ok(!first.includes(n),'exclus: '+n);
  const t=await page.locator('main').innerText();
  for(const sx of ['Investiție căutată: 50.000 EUR','Investiție de stabilit','Investiție căutată: 0 EUR','Cora Pop','Vezi proiectul'])assert.ok(t.includes(sx),sx);
  for(const sx of ['secret.example','Investiție totală căutată','Sunt interesat','@test.invalid'])assert.ok(!t.includes(sx),'ascuns: '+sx);
  assert.equal(await dcards().filter({hasText:'Cafenea de cartier'}).getByText(/Investiție/).count(),0,'fără investiție la proiectul care caută doar colegi');
  await page.getByRole('button',{name:'Arată mai multe'}).click();await waitD(13);
  await shot('12-descopera-proiecte-creator');
 });
 await step('Descoperă proiecte (Creator): filtre, deschiderea proiectului și revenirea cu filtrele păstrate; comutatorul Oameni · Proiecte',async()=>{
  await openFilters();
  await page.getByLabel('Caută în titlu și descriere').fill('CAFENEA');await waitD(1);assert.deepEqual(await dnames(),['Cafenea de cartier']);
  await page.getByLabel('Caută în titlu și descriere').fill('');await waitD(12);
  await page.getByRole('button',{name:'Investiție',exact:true}).click();await waitD(3);
  assert.equal(await page.getByText('Investiție totală căutată').count(),0,'Creator: fără plafon');
  await page.getByRole('button',{name:'Resetează filtrele'}).click();await waitD(12);
  await page.getByLabel('Oraș').fill('iasi');await waitD(2);
  await page.getByLabel('Include și proiectele Remote / Online').uncheck();await waitD(1);assert.deepEqual(await dnames(),['Atelier de mobilier']);
  await dcards().first().getByRole('button',{name:/Vezi proiectul/}).click();
  await page.getByRole('heading',{name:'Atelier de mobilier'}).waitFor();
  const t=await page.locator('main').innerText();assert.ok(t.includes('Investiție de stabilit')&&!t.includes('secret.example')&&!t.includes('Editează proiectul'));
  await page.getByRole('button',{name:'Înapoi'}).click();await waitD(1);
  assert.equal(await page.getByLabel('Oraș').inputValue(),'iasi','filtrele rămân');
  await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Oameni'}).click();await page.getByRole('heading',{name:'Descoperă oameni'}).waitFor();
  await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Proiecte'}).last().click();await waitD(1);
  await page.getByRole('button',{name:'Resetează filtrele'}).click();await waitD(12);
 });
 await step('Potrivite cu profilul meu (Creator): dezactivat implicit; o competență sau un rol comun; se combină cu celelalte filtre; insigna „Comun cu profilul tău”',async()=>{
  assert.deepEqual([db.profiles[users.A.id].skills,db.profiles[users.A.id].desired_roles],[['Marketing','Juridic'],['cofondator']],'profilul Anei');
  seedP('dp-m-skill',users.C.id,'published',{title:'Agenție locală',looking_for:['colegi'],sought_skills:['MARKETING','Design'],published_at:'2026-11-23T12:00:00.000+00:00'});
  seedP('dp-m-role',users.C.id,'published',{title:'Aplicație de rezervări',industry:'IT & Tech',looking_for:['parteneri'],sought_roles:['cofondator'],published_at:'2026-11-23T11:00:00.000+00:00'});
  seedP('dp-m-hidden',users.C.id,'published',{title:'Doar investiție',looking_for:['investitie'],sought_skills:['Marketing'],sought_roles:['cofondator'],published_at:'2026-11-23T10:00:00.000+00:00'});
  await page.reload();await page.getByRole('button',{name:'Match',exact:true}).click();
  await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Proiecte'}).click();await waitD(12);
  await openFilters();
  const match=page.getByLabel('Potrivite cu profilul meu');
  assert.equal(await match.isChecked(),false,'dezactivat implicit');
  await page.getByText('Se aplică împreună cu celelalte filtre').waitFor();await page.getByText('Nu este o evaluare a compatibilității',{exact:false}).waitFor();
  assert.ok((await dcards().filter({hasText:'Agenție locală'}).innerText()).includes('Comun cu profilul tău: MARKETING'),'insigna: competență comună (fără diferențe de majuscule)');
  assert.ok((await dcards().filter({hasText:'Aplicație de rezervări'}).innerText()).includes('Comun cu profilul tău: Cofondator'),'insigna: rol comun');
  assert.ok(!(await dcards().filter({hasText:'Doar investiție'}).innerText()).includes('Comun cu profilul tău'),'valorile ascunse nu apar');
  await match.check();await waitD(2);
  assert.deepEqual(await dnames(),['Agenție locală','Aplicație de rezervări'],'competență SAU rol comun; proiectul doar cu investiție este exclus');
  await page.getByLabel('Industrie').selectOption('IT & Tech');await waitD(1);assert.deepEqual(await dnames(),['Aplicație de rezervări'],'potrivire ȘI industrie');
  await page.getByLabel('Industrie').selectOption('Agricultură');await page.getByText('Niciun proiect publicat nu caută o competență sau un rol din profilul tău și, în același timp').waitFor();
  await page.getByLabel('Industrie').selectOption('');await waitD(2);
  await page.getByRole('textbox',{name:'Competență căutată',exact:true}).fill('  design ');await waitD(1);assert.deepEqual(await dnames(),['Agenție locală'],'potrivire ȘI competență căutată');
  await page.getByLabel('Rol căutat').selectOption('cofondator');await page.getByText('Niciun proiect publicat nu caută').waitFor();
  await page.getByRole('textbox',{name:'Competență căutată',exact:true}).fill('');await waitD(1);assert.deepEqual(await dnames(),['Aplicație de rezervări'],'potrivire ȘI rol căutat');
  await page.getByText('Filtre (2 active)').waitFor();
  if(Number(process.env.E2E_WIDTH||390)<=600){
   await page.locator('.filters-toggle:visible').click();
   assert.equal(await page.getByLabel('Rol căutat').isVisible(),false,'panoul se restrânge');
   await page.getByText('Filtre (2 active)').waitFor();assert.ok(await page.getByRole('button',{name:'Resetează filtrele'}).first().isVisible(),'resetarea rămâne vizibilă');
   assert.deepEqual(await dnames(),['Aplicație de rezervări'],'rezultatele rămân');
   await shot('14-filtre-restranse');
   await page.locator('.filters-toggle:visible').click();
   assert.equal(await page.getByLabel('Rol căutat').inputValue(),'cofondator','selecțiile se păstrează');assert.equal(await match.isChecked(),true);
  }
  await dcards().first().getByRole('button',{name:/Vezi proiectul/}).click();await page.getByRole('heading',{name:'Aplicație de rezervări'}).waitFor();
  await page.locator('.bottom-nav button.active',{hasText:'Match'}).waitFor();assert.equal(await page.locator('.bottom-nav button.active',{hasText:'Proiecte'}).count(),0,'proiectul altcuiva → „Match” activ');
  const t=await page.locator('main').innerText();assert.ok(t.includes('Echipa caută')&&t.includes('Cofondator'));
  await page.getByRole('button',{name:'Înapoi'}).click();await waitD(1);
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();await waitD(12);assert.equal(await match.isChecked(),false,'resetarea dezactivează potrivirea');
  await shot('15-potrivite');
 });
 await step('sugestii de competență căutată (Descoperă proiecte): atingere, scriere manuală, combinare cu potrivirea, închidere/redeschidere, resetare',async()=>{
  const box=page.getByRole('textbox',{name:'Competență căutată',exact:true});
  await press(chip('Competență căutată','Design'));await waitD(1);assert.deepEqual(await dnames(),['Agenție locală']);assert.equal(await box.inputValue(),'Design');
  await press(chip('Competență căutată','Marketing'));await waitD(1);assert.equal(await box.inputValue(),'Marketing','altă sugestie o înlocuiește pe prima');
  assert.equal(await chip('Competență căutată','Design').getAttribute('aria-pressed'),'false');
  await page.getByLabel('Potrivite cu profilul meu').check();await waitD(1);assert.deepEqual(await dnames(),['Agenție locală'],'sugestie ȘI potrivire');
  await box.fill('desig');await waitD(1);
  if(MOBILE){await toggleFilters();await page.getByText('Filtre (2 active)').waitFor();await toggleFilters();assert.equal(await box.inputValue(),'desig');assert.equal(await page.getByLabel('Potrivite cu profilul meu').isChecked(),true)}
  await press(page.getByRole('button',{name:'Resetează filtrele'}).filter({visible:true}).first());await waitD(12);
  assert.equal(await box.inputValue(),'');assert.equal(await page.getByLabel('Potrivite cu profilul meu').isChecked(),false);
  await shot('16-sugestii-competente');
 });
 await step('Potrivite cu profilul meu: profil fără competențe și roluri → explicație și link spre profil, fără listă goală',async()=>{
  const prof=db.profiles[users.A.id],saved={skills:prof.skills,desired_roles:prof.desired_roles};prof.skills=[];prof.desired_roles=[];
  await page.reload();await page.getByRole('button',{name:'Match',exact:true}).click();
  await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Proiecte'}).click();await waitD(12);await openFilters();
  await page.getByText('adaugă în profil cel puțin o competență sau un rol dorit').waitFor();
  assert.equal(await page.getByLabel('Potrivite cu profilul meu').count(),0,'fără comutator nefuncțional');
  assert.equal(await page.getByText('Comun cu profilul tău').count(),0);
  await page.getByRole('button',{name:'Completează profilul'}).click();await page.getByRole('heading',{name:'Profil și preferințe'}).waitFor();
  Object.assign(prof,saved);await page.reload();
  for(const id of ['dp-m-skill','dp-m-role','dp-m-hidden']){delete db.projects[id];delete db.project_private[id]}
 });
 await step('Găsește colaboratori (etapa 6): din pagina proiectului → listă preselectată, motiv pe card, filtre combinate, resetare, profil și revenire, schimbarea proiectului, proiect devenit neeligibil, fără păstrare după reîncărcare',async()=>{
  const M3='99999999-0000-4000-8000-000000000002',savedRoles=db.profiles[M3].desired_roles;db.profiles[M3].desired_roles=['manager_proiect'];
  seedP('col-ok',users.A.id,'published',{title:'Studio aplicații',looking_for:['colegi'],sought_skills:[' programare '],sought_roles:['manager_proiect']});
  seedP('col-empty',users.A.id,'published',{title:'Cafenea de cartier',looking_for:['parteneri']});
  seedP('col-inv',users.A.id,'published',{title:'Doar fonduri',looking_for:['investitie'],sought_skills:['Programare']});
  seedP('col-draft',users.A.id,'draft',{title:'Ciornă colaboratori',looking_for:['colegi'],sought_skills:['Programare']});
  const picker=()=>page.getByLabel('Găsește oameni pentru');
  await page.reload();await page.evaluate(()=>{location.hash='project/col-ok'});
  await page.getByRole('heading',{name:'Studio aplicații'}).waitFor();
  const before=sim.projectCalls||0;
  await press(page.getByRole('button',{name:'Găsește colaboratori'}));
  await waitCards(2);assert.equal(await picker().inputValue(),'col-ok','proiectul este preselectat');
  assert.ok(await picker().isVisible(),'selectorul este vizibil fără a deschide filtrele');
  const own=Object.values(db.projects).filter(p=>p.owner_id===users.A.id&&p.status==='published'&&seeks(p)).map(p=>p.title);
  assert.ok(own.includes('Studio aplicații')&&own.includes('Cafenea de cartier')&&!own.includes('Doar fonduri')&&!own.includes('Ciornă colaboratori'));
  const opts=await page.locator('.project-picker option').allInnerTexts();
  assert.equal(opts[0],'Toți creatorii','prima opțiune');assert.deepEqual(opts.slice(1).sort(),own.sort(),'doar proiectele proprii publicate care caută oameni');
  assert.deepEqual(await names(),['Cora Pop','Membru 3'],'competență întreagă (fără majuscule/spații) SAU rol comun; ordinea: cele mai noi profiluri');
  assert.ok((await cards().filter({hasText:'Cora Pop'}).innerText()).includes('Comun cu proiectul «Studio aplicații»: Programare'));
  assert.ok((await cards().filter({hasText:'Membru 3'}).innerText()).includes('Comun cu proiectul «Studio aplicații»: Manager de proiect'));
  await page.getByText('Proiectul caută: Programare · Manager de proiect',{exact:false}).waitFor();
  assert.ok(sim.projectCalls>before,'căutarea trimite proiectul bazei de date');
  const t=await text();for(const w of ['Match realizat','scor','Trimite cerere','Invită'])assert.ok(!t.includes(w),w);
  await shot('14-colaboratori');
  await openFilters();await page.getByLabel('Minimum ore/săptămână').fill('10');await page.waitForTimeout(500);await waitCards(1);assert.deepEqual(await names(),['Cora Pop'],'proiect ȘI ore');
  await page.getByLabel('Minimum ore/săptămână').fill('100');await page.waitForTimeout(500);
  await page.getByText('Nicio persoană nu se potrivește cu proiectul «Studio aplicații» și, în același timp, cu filtrele alese.').waitFor();
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();await waitCards(2);
  assert.equal(await picker().inputValue(),'col-ok','resetarea filtrelor păstrează proiectul');
  await cards().filter({hasText:'Cora Pop'}).getByRole('button',{name:'Vezi profilul'}).click();
  await page.getByRole('heading',{name:'Cora Pop',level:2}).waitFor();
  await page.getByRole('button',{name:'Înapoi la Descoperă oameni'}).click();await waitCards(2);
  assert.equal(await picker().inputValue(),'col-ok','selecția rămâne la revenirea din profil');
  await page.getByRole('button',{name:'Acasă',exact:true}).click();
  await page.getByRole('button',{name:'Match',exact:true}).click();await waitCards(2);assert.equal(await picker().inputValue(),'col-ok','selecția rămâne la navigare');
  await picker().selectOption('col-empty');
  await page.getByText('Proiectul «Cafenea de cartier» nu are competențe sau roluri căutate.').waitFor();assert.equal(await cards().count(),0);
  await page.getByRole('button',{name:'Adaugă ce caută proiectul'}).click();await page.getByText('PASUL 6 DIN 6').waitFor();
  await page.getByRole('button',{name:'Renunță'}).click();await page.getByRole('heading',{name:'Cafenea de cartier'}).waitFor();
  await page.getByText('Adaugă competențe sau roluri căutate ca să poți găsi colaboratori.').waitFor();
  assert.equal(await page.getByRole('button',{name:'Găsește colaboratori'}).count(),0,'fără buton când căutarea nu poate da rezultate');
  await page.evaluate(()=>{location.hash='project/col-inv'});await page.getByRole('heading',{name:'Doar fonduri'}).waitFor();
  assert.ok(!(await text()).includes('colaboratori'),'proiect doar cu investiție: nimic nou');
  await page.evaluate(()=>{location.hash='project/col-draft'});await page.getByRole('heading',{name:'Ciornă colaboratori'}).waitFor();
  await page.getByText('Publică proiectul ca să poți găsi colaboratori.').waitFor();
  await page.getByRole('button',{name:'Match',exact:true}).click();await page.getByText('nu are competențe sau roluri căutate').waitFor();
  await picker().selectOption('');await waitCards(12);
  await picker().selectOption('col-ok');await waitCards(2);
  // Proiectul este retras pe alt dispozitiv: baza de date refuză căutarea (PT404) → revenire la toți creatorii, cu explicație.
  db.projects['col-ok'].status='draft';
  await page.getByRole('button',{name:'Actualizează lista'}).click();
  await page.getByText('Proiectul «Studio aplicații» nu mai este publicat sau nu mai caută colegi ori parteneri. Am revenit la toți creatorii.').waitFor();
  await waitCards(12);assert.equal(await picker().inputValue(),'','înapoi la toți creatorii');
  assert.ok(!(await page.locator('.project-picker option').allInnerTexts()).includes('Studio aplicații'),'lista proiectelor a fost reîmprospătată');
  db.projects['col-ok'].status='published';
  await page.evaluate(()=>{location.hash='project/col-ok'});await page.getByRole('heading',{name:'Studio aplicații'}).waitFor();
  await press(page.getByRole('button',{name:'Găsește colaboratori'}));await waitCards(2);
  await page.reload();await waitCards(12);assert.equal(await picker().inputValue(),'','după reîncărcare selecția nu se păstrează');
  // Doar proiecte neeligibile → notă în locul selectorului.
  const kept=Object.values(db.projects).filter(p=>p.owner_id===users.A.id).map(p=>[p,p.looking_for]);for(const [p] of kept)p.looking_for=['investitie'];
  await page.reload();await waitCards(12);
  await page.getByText('Pentru a găsi colaboratori, publică un proiect care caută Colegi sau Parteneri.').waitFor();assert.equal(await picker().count(),0);
  for(const [p,l] of kept)p.looking_for=l;
  for(const id of Object.keys(db.projects).filter(k=>k.startsWith('col-'))){delete db.projects[id];delete db.project_private[id]}
  db.profiles[M3].desired_roles=savedRoles;
  await page.reload();await waitCards(12);
 });
 await step('corecții mici: schimbarea modului în timpul editării păstrează formularul; „Actualizează lista” aduce profilurile noi',async()=>{
  await page.evaluate(()=>{location.hash='project-new'});await page.getByLabel('Titlul proiectului').fill('Idee nesalvată');
  await page.getByRole('button',{name:/Cont real · Ana/}).click();await page.getByRole('tab',{name:'Mod Investitor'}).click();
  await page.getByRole('button',{name:'Descoperă',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Titlul proiectului').inputValue(),'Idee nesalvată','formularul nu se pierde la schimbarea modului');
  await page.getByRole('button',{name:/Cont real · Ana/}).click();await page.getByRole('tab',{name:'Mod Creator'}).click();
  assert.equal(await page.getByLabel('Titlul proiectului').inputValue(),'Idee nesalvată');
  await page.getByRole('button',{name:'Renunță'}).click();await page.getByRole('button',{name:'Renunță la modificări'}).click();
  // Mod Investitor pe „Proiecte”: explicație corectă, fără „în pregătire”.
  await page.getByRole('button',{name:/Cont real · Ana/}).click();await page.getByRole('tab',{name:'Mod Investitor'}).click();
  await page.evaluate(()=>{location.hash='projects'});await page.getByText('„Proiectele mele” fac parte din modul Creator.').waitFor();
  await page.getByRole('button',{name:'Treci în modul Creator'}).click();await page.getByRole('heading',{name:/Ideile tale/}).waitFor();
  await page.getByRole('button',{name:'Match',exact:true}).click();await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Oameni'}).click();await waitCards(12);
  const NEW='abababab-0000-4000-8000-0000000000aa';db.profiles[NEW]=person(NEW,'Nora Nouă',{created_at:'2026-12-01T10:00:00Z',skills:['Design']});db.profile_roles.push({user_id:NEW,role:'creator'});
  assert.ok(!(await names()).includes('Nora Nouă'),'lista nu se schimbă singură');
  await page.getByRole('button',{name:'Actualizează lista'}).click();await page.waitForFunction(()=>document.body.innerText.includes('Nora Nouă'));
  assert.equal((await names())[0],'Nora Nouă','profilul nou apare primul');
  delete db.profiles[NEW];db.profile_roles=db.profile_roles.filter(r=>r.user_id!==NEW);
  await page.getByRole('button',{name:'Actualizează lista'}).click();await page.waitForFunction(()=>!document.body.innerText.includes('Nora Nouă'));
 });
 await step('Descoperă (Investitor): toate proiectele publicate, fără filtre de investiție dublate; nota trimite la Match → Oportunități',async()=>{
  await page.getByRole('button',{name:/Cont real · Ana/}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();await page.getByText('Te-ai deconectat.').waitFor();
  await login(users.B);await page.getByRole('heading',{name:/Bună, Bogdan/}).waitFor();
  await page.getByRole('button',{name:'Descoperă',exact:true}).click();await waitD(12);
  await openFilters();
  assert.equal(await page.getByRole('button',{name:'Investiție',exact:true}).getAttribute('aria-pressed'),'false','fără preselecție');
  assert.equal(await page.getByLabel(/Investiție totală căutată de proiect/).count(),0,'fără plafon în Descoperă');
  assert.ok(!(await text()).includes('Sunt interesat'),'interesul nu se trimite din Descoperă');
  await page.getByText('sunt în Match → Oportunități',{exact:false}).waitFor();
  await shot('13-descopera-investitor');
  await page.getByRole('button',{name:'Vezi oportunitățile'}).click();
  await page.getByRole('tab',{name:'Oportunități',selected:true}).waitFor();
 });
 const ocards=()=>page.locator('.opportunity-card');
 const onames=async()=>(await ocards().locator('.project-card-title').allInnerTexts()).sort();
 const waitO=async n=>{await page.waitForFunction(k=>document.querySelectorAll('.opportunity-card').length===k&&!document.body.innerText.includes('Se caută oportunități'),n)};
 const noOverflow8=async label=>{const w=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(w<=Number(process.env.E2E_WIDTH||390)+1,`${label}: lățime ${w}`)};
 const logout8=async()=>{await page.getByRole('button',{name:/Cont real · /}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();await page.getByText('Te-ai deconectat.').waitFor()};
 await step('Match → Oportunități (Investitor): oferta pe card, filtre după sumă și tipul ofertei, salvare și „Salvate”',async()=>{
  db.project_offers['dp-platforma']=normOffer({types:['participatie'],equity_pct:10,purpose:'Dezvoltarea aplicației mobile.',multiple_investors:true,min_contribution:5000});
  db.project_offers['dp-atelier']=normOffer({types:['profit'],profit_pct:15,profit_months:24,purpose:'Utilaje pentru atelier.'});
  db.project_offers['dp-gradina']=normOffer({types:['negociabil'],purpose:'Sere și sisteme de irigații.'});
  await page.getByRole('button',{name:'Actualizează lista'}).click();await waitO(3);
  assert.deepEqual(await onames(),['Atelier de mobilier','Grădină urbană','Platformă educațională'],'doar proiectele care caută investiție');
  const t=await page.locator('main').innerText();
  for(const sx of ['Oferta: ','10%','Investiție de stabilit'])assert.ok(t.includes(sx),sx);
  for(const sx of ['secret.example','@test.invalid'])assert.ok(!t.includes(sx),'ascuns: '+sx);
  await openFilters();
  await page.getByLabel('Până la').fill('50000');await waitO(2);
  assert.deepEqual(await onames(),['Grădină urbană','Platformă educațională'],'„de stabilit” exclus implicit; 0 rămâne inclus');
  await page.getByLabel('Include și proiectele cu „Investiție de stabilit”').check();await waitO(3);
  await page.getByLabel('De la').fill('1');await waitO(2);
  assert.deepEqual(await onames(),['Atelier de mobilier','Platformă educațională']);
  await page.getByLabel('De la').fill('60000');await page.getByText('mai mare',{exact:false}).first().waitFor();
  await page.getByLabel('De la').fill('');await page.getByLabel('Până la').fill('');await waitO(3);
  assert.equal(await page.getByLabel('Include și proiectele cu „Investiție de stabilit”').count(),0,'opțiunea apare doar cu o sumă');
  await page.getByRole('button',{name:'Participație în companie',exact:true}).click();await waitO(1);
  assert.deepEqual(await onames(),['Platformă educațională']);
  await page.getByRole('button',{name:'Negociabil',exact:true}).click();await waitO(2);
  assert.deepEqual(await onames(),['Grădină urbană','Platformă educațională'],'oricare dintre tipurile alese');
  await noOverflow8('oportunități cu filtre');await shot('18-oportunitati');
  await page.getByRole('button',{name:'Resetează filtrele'}).first().click();await waitO(3);
  // Salvare din card → Salvate
  await ocards().filter({hasText:'Grădină urbană'}).getByRole('button',{name:'Salvează proiectul'}).click();
  await page.getByText('Proiectul a fost salvat.').waitFor();
  assert.deepEqual(db.saved_projects.map(x=>[x.user_id,x.project_id]),[[users.B.id,'dp-gradina']]);
  await page.getByRole('tab',{name:'Salvate'}).click();await page.locator('.project-card-title:visible',{hasText:'Grădină urbană'}).waitFor();
  assert.equal(await page.locator('.project-card-title:visible').count(),1,'doar proiectul salvat');
  await noOverflow8('salvate');
  await page.locator('button:visible',{hasText:'Elimină din salvate'}).or(page.getByRole('button',{name:'Elimină din salvate'}).locator('visible=true')).first().click();await page.getByText('Proiectul a fost eliminat din „Salvate”.').waitFor();
  assert.equal(db.saved_projects.length,0);
  await page.getByRole('tab',{name:'Oportunități'}).click();await waitO(3);
 });
 await step('„Sunt interesat” (Investitor) → Creatorul vede numărul doar pe proiectul propriu (E7) și cererea → acceptare → Match',async()=>{
  const dlg=()=>page.locator('dialog[open]');
  await ocards().filter({hasText:'Platformă educațională'}).getByRole('button',{name:/Vezi proiectul/}).click();
  await page.getByRole('heading',{name:'Platformă educațională'}).waitFor();
  await page.getByText('Dezvoltarea aplicației mobile.').waitFor();
  await page.getByRole('button',{name:'Salvează proiectul'}).click();await page.getByText('Proiectul a fost salvat.').waitFor();
  await page.getByRole('button',{name:/Salvat · elimină/}).waitFor();
  await page.getByRole('button',{name:'Sunt interesat'}).click();
  await dlg().getByText('Bugetul tău rămâne confidențial.',{exact:false}).waitFor();
  await dlg().getByLabel('Mesaj (opțional)').fill('Mă interesează planul de extindere.');
  await noOverflow8('fereastra de interes');
  await dlg().getByRole('button',{name:/Trimite/}).click();
  await page.getByText('Ți-ai arătat interesul',{exact:false}).waitFor();
  assert.equal(db.invest_requests.length,1);assert.equal(db.invest_requests[0].kind,'interes');assert.equal(db.invest_requests[0].message,'Mă interesează planul de extindere.');
  // Alt utilizator autentificat (Ana) nu vede numărul investitorilor interesați
  await logout8();await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor();
  await page.evaluate(()=>{location.hash='project/dp-platforma'});await page.getByRole('heading',{name:'Platformă educațională'}).waitFor();
  await page.getByText('Dezvoltarea aplicației mobile.').waitFor();
  assert.ok(!(await text()).includes('investitor interesat'),'E7: doar proprietarul vede interesul');
  // Cora (proprietara): numărul, apoi cererea → Acceptă → Match
  await logout8();await login(users.C);await page.getByRole('heading',{name:/Bună, Cora/}).waitFor();
  assert.ok(!(await text()).includes('BuildIT în cifre'),'Acasă: fără statistici pentru utilizatori');
  await page.evaluate(()=>{location.hash='project/dp-platforma'});await page.getByText('1 investitor interesat',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Vezi cererile'}).click();
  await page.getByText('Mă interesează planul de extindere.').waitFor();
  await noOverflow8('cereri primite (investiție)');await shot('19-cerere-investitor');
  await page.locator('.request-card',{hasText:'Bogdan Ionescu'}).getByRole('button',{name:'Acceptă'}).click();
  await dlg().getByText('Match realizat!').waitFor();await dlg().getByText('nu reprezintă o investiție',{exact:false}).waitFor();
  await dlg().getByRole('button',{name:'Închide'}).first().click();
  assert.equal(db.invest_matches.length,1);assert.equal(db.invest_matches[0].investor_id,users.B.id);
 });
 await step('Propunere (Creator → Investitor): doar cu acordul din Setări; refuz → 30 de zile; retragerea acordului ascunde investitorul',async()=>{
  const dlg=()=>page.locator('dialog[open]');
  // Bogdan nu acceptă propuneri → nu apare în lista Investitorilor
  await page.getByRole('button',{name:'Match',exact:true}).click();await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Investitori'}).click();
  await page.getByText('Niciun investitor nu acceptă propuneri directe',{exact:false}).waitFor();
  assert.ok(!(await text()).includes('Bogdan Ionescu'),'fără acord explicit, investitorul nu apare');
  // Bogdan activează opțiunea din Setări (se salvează imediat)
  await logout8();await login(users.B);await page.getByRole('heading',{name:/Bună, Bogdan/}).waitFor();
  await page.evaluate(()=>{location.hash='settings'});await page.getByRole('heading',{name:'Propuneri de la Creatori'}).waitFor();
  await page.getByLabel('Accept propuneri de la Creatori').click();await page.waitForFunction(()=>document.querySelector('.proposals-setting input')?.checked===true);
  for(let i=0;i<50&&!db.profiles[users.B.id].open_to_proposals;i++)await page.waitForTimeout(100);
  assert.equal(db.profiles[users.B.id].open_to_proposals,true);
  await noOverflow8('setări investitor');
  // Cora: Investitori → profilul lui Bogdan → Propune «Atelier de mobilier»
  await logout8();await login(users.C);await page.getByRole('heading',{name:/Bună, Cora/}).waitFor();
  await page.getByRole('button',{name:'Match',exact:true}).click();await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Investitori'}).click();
  const bc=page.locator('.person-card',{hasText:'Bogdan Ionescu'});await bc.waitFor();
  assert.ok(!(await bc.innerText()).match(/buget|EUR/i),'bugetul investitorului rămâne confidențial');
  await bc.getByRole('button',{name:/Vezi profilul/}).click();await page.getByRole('heading',{name:'Bogdan Ionescu',level:2}).waitFor();
  await page.locator('.pair-states',{hasText:'«Platformă educațională»: aveți un Match activ'}).waitFor();
  await page.getByRole('button',{name:'Propune proiectul'}).click();
  await dlg().getByLabel('Proiect').selectOption({label:'Atelier de mobilier'});
  await noOverflow8('fereastra de propunere');await shot('20-propunere');
  await dlg().getByRole('button',{name:'Trimite propunerea'}).click();
  await page.getByText('propunere trimisă, în așteptare',{exact:false}).waitFor();
  const prop=db.invest_requests.find(q=>q.kind==='propunere');assert.ok(prop&&prop.project_id==='dp-atelier'&&prop.investor_id===users.B.id);
  // Bogdan refuză propunerea din Match → Cereri
  await logout8();await login(users.B);await page.getByRole('heading',{name:/Bună, Bogdan/}).waitFor();
  await page.locator('.bottom-nav .count-badge').getByText('1').waitFor();
  await press(page.locator('.bottom-nav button',{hasText:'Match'}));await page.getByRole('tab',{name:/^Cereri/}).click();
  await page.locator('.request-card',{hasText:'Atelier de mobilier'}).getByRole('button',{name:'Refuză'}).click();
  await dlg().getByText('timp de 30 de zile',{exact:false}).waitFor();await dlg().getByRole('button',{name:'Refuză cererea'}).click();
  await page.getByText('Propunerea a fost refuzată.').or(page.getByText('Cererea a fost refuzată.')).waitFor();
  assert.equal(prop.status,'refuzata');
  // Cora: aceeași propunere este blocată 30 de zile
  await logout8();await login(users.C);await page.getByRole('heading',{name:/Bună, Cora/}).waitFor();
  await page.evaluate(id=>{location.hash='people/'+id},users.B.id);await page.getByRole('heading',{name:'Bogdan Ionescu',level:2}).waitFor();
  await page.getByText('propunerea a fost refuzată; o poți trimite din nou după',{exact:false}).waitFor();
  // O propunere nouă (alt proiect) rămâne în așteptare
  await page.getByRole('button',{name:'Propune proiectul'}).click();
  await dlg().getByLabel('Proiect').selectOption({label:'Grădină urbană'});await dlg().getByRole('button',{name:'Trimite propunerea'}).click();
  await page.locator('.pair-states',{hasText:'«Grădină urbană»: propunere trimisă, în așteptare'}).waitFor();
  const pend=db.invest_requests.find(q=>q.kind==='propunere'&&q.project_id==='dp-gradina');assert.equal(pend.status,'in_asteptare');
  // Bogdan își retrage acordul din Setări: confirmare explicită, propunerea se închide automat, iar el nu mai apare în listă
  await logout8();await login(users.B);await page.getByRole('heading',{name:/Bună, Bogdan/}).waitFor();
  await page.locator('.bottom-nav .count-badge').getByText('1').waitFor();
  await page.evaluate(()=>{location.hash='settings'});await page.getByRole('heading',{name:'Propuneri de la Creatori'}).waitFor();
  // Cât timp cererile nu s-au încărcat, opțiunea nu poate fi dezactivată (altfel confirmarea ar fi sărită)
  const toggle=()=>page.getByLabel('Accept propuneri de la Creatori');
  let release;sim.holdInvestRequests=new Promise(r=>{release=r});
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.getByText('Se verifică propunerile în așteptare',{exact:false}).waitFor();
  assert.ok(await toggle().isDisabled(),'dezactivarea blocată în timpul încărcării');
  await toggle().click({force:true});assert.equal(await dlg().count(),0,'fără confirmare și fără salvare în timpul încărcării');
  assert.equal(db.profiles[users.B.id].open_to_proposals,true);
  // Încărcarea eșuează: mesaj clar, opțiunea rămâne blocată, apoi reîncercarea o deblochează
  sim.failInvestRequests=true;sim.holdInvestRequests=null;release();
  await page.getByText('Nu am putut verifica propunerile în așteptare',{exact:false}).waitFor();
  assert.ok(await toggle().isDisabled(),'dezactivarea blocată după eroare');
  await noOverflow8('eroare la verificarea propunerilor');
  sim.failInvestRequests=false;await page.locator('.proposals-setting').getByRole('button',{name:'Încearcă din nou'}).click();
  await page.waitForFunction(()=>document.querySelector('.proposals-setting input')?.disabled===false);
  assert.ok(!(await text()).includes('Nu am putut verifica propunerile'),'mesajul dispare după reîncercare');
  await toggle().click();
  await dlg().getByText('Ai o propunere în așteptare de la creatori',{exact:false}).waitFor();
  await noOverflow8('confirmarea retragerii acordului');
  assert.equal(db.profiles[users.B.id].open_to_proposals,true,'nimic nu se schimbă înainte de confirmare');
  await dlg().getByRole('button',{name:'Nu mai accept propuneri'}).click();
  await page.waitForFunction(()=>document.querySelector('.proposals-setting input')?.checked===false);
  assert.equal(db.profiles[users.B.id].open_to_proposals,false);
  assert.equal(pend.status,'inchisa');assert.equal(pend.close_reason,'persoana_indisponibila');
  await logout8();await login(users.C);await page.getByRole('heading',{name:/Bună, Cora/}).waitFor();
  await page.getByRole('button',{name:'Match',exact:true}).click();await page.getByRole('tablist',{name:'Ce descoperi'}).getByRole('tab',{name:'Investitori'}).click();
  await page.getByText('Niciun investitor nu acceptă propuneri directe',{exact:false}).waitFor();
  assert.ok(!(await text()).includes('Bogdan Ionescu'),'investitorul nu mai apare în listă');
  await logout8();await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor();
  for(const id of Object.keys(db.projects).filter(k=>k.startsWith('dp-'))){delete db.projects[id];delete db.project_private[id];delete db.project_offers[id]}
  db.invest_requests.length=0;db.invest_matches.length=0;db.saved_projects.length=0;
 });
 await step('Cereri de colaborare (etapa 7): invitație cu proiect preselectat, retragere, acceptare → Match, contact doar cu acord, încheiere; alăturare cu activarea opțiunii; refuz și 30 de zile; Match reciproc pe același rând; insigna',async()=>{
  const C=users.C.id,dlg=()=>page.locator('dialog[open]');
  const logout=async()=>{await page.getByRole('button',{name:/Cont real · /}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();await page.getByText('Te-ai deconectat.').waitFor()};
  const toCreator=async()=>{await page.getByRole('button',{name:/Cont real · /}).click();const t=page.getByRole('tab',{name:'Mod Creator'});if(await t.count())await t.click();else await dlg().getByRole('button',{name:'Închide'}).click()};
  const matchNav=()=>page.locator('.bottom-nav button',{hasText:'Match'});
  const noOverflow=async label=>{const w=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(w<=Number(process.env.E2E_WIDTH||390)+1,`${label}: lățime ${w}`)};
  db.profiles[C].wants_to_join=true;db.profiles_private[C]??={id:C,link:'',show_email_after_match:false,show_link_after_match:false,investor_min_budget:null,investor_max_budget:null,investor_stage:''};
  seedP('cr-1',users.A.id,'published',{title:'Atelier digital',looking_for:['colegi'],sought_skills:['Programare']});
  seedP('cr-2',users.A.id,'published',{title:'Grădina urbană',looking_for:['parteneri'],sought_skills:['Design']});
  await page.goto(ORIGIN+'/#home');await page.getByRole('heading',{name:/Bună, /}).waitFor();
  if(!(await text()).includes('Bună, Ana')){await logout();await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor()}
  await toCreator();
  // A: din „Găsește colaboratori” → profilul Corei → invitație cu proiectul preselectat
  await page.evaluate(()=>{location.hash='project/cr-1'});await page.getByRole('heading',{name:'Atelier digital'}).waitFor();
  await press(page.getByRole('button',{name:'Găsește colaboratori'}));
  await cards().filter({hasText:'Cora Pop'}).getByRole('button',{name:'Vezi profilul'}).click();
  await page.getByRole('heading',{name:'Cora Pop',level:2}).waitFor();
  assert.ok(!(await text()).includes('cora@test.invalid'),'fără contact înainte de Match');
  await page.getByRole('button',{name:'Invită în proiect'}).click();
  assert.equal(await dlg().getByLabel('Proiect').inputValue(),'cr-1','proiectul din „Găsește colaboratori” este preselectat');
  assert.deepEqual((await dlg().locator('option').allInnerTexts()).sort(),['Atelier digital','Grădina urbană'],'doar proiecte proprii publicate care caută oameni');
  await dlg().getByLabel('Mesaj (opțional)').fill('Ai vrea să lucrăm împreună?');await dlg().getByText('27/500').waitFor();
  await noOverflow('fereastra de invitație');await shot('15-invitatie');
  await dlg().getByRole('button',{name:'Trimite invitația'}).click();
  await page.getByText('Invitația pentru «Atelier digital» a fost trimisă.').waitFor();await page.getByText('cerere trimisă, în așteptare').waitFor();
  assert.equal(db.collab_requests.length,1);assert.equal(db.collab_requests[0].message,'Ai vrea să lucrăm împreună?');
  // Trimise → retragere (nu blochează retrimiterea)
  await page.getByRole('button',{name:'Vezi cererile'}).click();await page.getByRole('tab',{name:/^Trimise/}).click();
  await page.getByText('Ai vrea să lucrăm împreună?').waitFor();
  assert.ok((await page.locator('.request-card .avatar img').first().getAttribute('src')).includes('/object/sign/avatars/'),'fotografia Corei prin URL temporar');
  // Numele deschide profilul; „Înapoi la Cereri” revine pe fila Trimise, la aceeași poziție.
  await page.evaluate(()=>window.scrollTo(0,40));const y0=await page.evaluate(()=>window.scrollY);
  await page.getByRole('button',{name:'Vezi profilul lui Cora Pop'}).click();await page.getByRole('heading',{name:'Cora Pop',level:2}).waitFor();
  await page.getByRole('button',{name:'Înapoi la Cereri'}).click();
  await page.getByRole('tab',{name:/^Trimise/,selected:true}).waitFor();await page.getByText('Ai vrea să lucrăm împreună?').waitFor();
  await page.waitForFunction(y=>Math.abs(window.scrollY-y)<2,y0);
  await page.getByRole('button',{name:'Retrage cererea'}).click();
  await page.getByText('Cererea a fost retrasă.').waitFor();await page.getByText('Retrasă de tine').waitFor();
  await page.evaluate(id=>{location.hash='people/'+id},C);await page.getByRole('button',{name:'Invită în proiect'}).click();
  await dlg().getByRole('button',{name:'Trimite invitația'}).click();await page.getByText('Invitația pentru «Atelier digital» a fost trimisă.').waitFor();
  // C: insigna, Primite → Acceptă → Match
  await logout();await login(users.C);await page.getByRole('heading',{name:/Bună, Cora/}).waitFor();await toCreator();
  await page.locator('.bottom-nav .count-badge').getByText('1').waitFor();
  await press(matchNav());await page.getByRole('tab',{name:/^Cereri/}).click();
  await page.getByRole('tab',{name:'Primite (1)'}).waitFor();await page.getByText('Te invită în proiect').waitFor();assert.equal(await page.locator('.request-card').count(),1,'destinatarul nu vede cererea retrasă');
  assert.ok(!(await text()).includes('Ultimele 30 de zile'),'fără istoric gol');assert.ok(!(await text()).includes('Ai vrea să lucrăm împreună?'),'mesajul cererii retrase nu este vizibil destinatarului');
  await noOverflow('cereri primite');await shot('16-cereri-primite');
  await page.getByRole('button',{name:'Acceptă'}).click();
  await dlg().getByText('Match realizat!').waitFor();await shot('17-match');await dlg().getByRole('button',{name:'Vezi Match-urile'}).click();
  await page.getByText('Match activ',{exact:true}).waitFor();await page.getByText('Ana Pop nu a ales să își afișeze datele de contact după Match.').waitFor();
  assert.equal(await page.locator('.bottom-nav .count-badge').count(),0,'insigna dispare după răspuns');
  // Contact doar cu acordul celuilalt; încheierea conexiunii îl ascunde
  db.profiles_private[users.A.id].show_email_after_match=true;
  await page.getByRole('button',{name:'Actualizează lista'}).click();await page.getByText('ana@test.invalid').waitFor();
  await page.getByRole('button',{name:'Încheie conexiunea'}).click();await dlg().getByText('după 30 de zile').waitFor();
  await dlg().getByRole('button',{name:'Încheie conexiunea'}).click();await page.getByText('Conexiunea a fost încheiată.').waitFor();
  await page.getByText(/Încheiată de tine/).waitFor();assert.ok(!(await text()).includes('ana@test.invalid'),'contactul dispare după încheiere');
  db.profiles_private[users.A.id].show_email_after_match=false;
  // D2: fără „Vreau să mă alătur” → confirmare explicită, apoi solicitare
  db.profiles[C].wants_to_join=false;await page.reload();await page.getByRole('button',{name:/Cont real · Cora/}).waitFor();
  await page.evaluate(()=>{location.hash='project/cr-2'});await page.getByRole('heading',{name:'Grădina urbană'}).waitFor();
  await page.getByRole('button',{name:'Vreau să mă alătur'}).click();
  await dlg().getByText('profilul tău public va apărea în „Descoperă oameni”',{exact:false}).waitFor();
  await dlg().getByRole('button',{name:'Activează și continuă'}).click();
  await dlg().getByText('Te alături proiectului «Grădina urbană»?').waitFor();assert.equal(db.profiles[C].wants_to_join,true,'opțiunea a fost activată');
  await dlg().getByLabel('Mesaj (opțional)').fill('Mă pricep la design.');await dlg().getByRole('button',{name:'Trimite solicitarea'}).click();
  await page.getByText('Solicitarea pentru «Grădina urbană» a fost trimisă.').waitFor();await page.getByText('Ai trimis o solicitare').waitFor();
  // Cine a încheiat conexiunea poate cere din nou imediat
  await page.evaluate(()=>{location.hash='project/cr-1'});await page.getByRole('heading',{name:'Atelier digital'}).waitFor();
  await page.getByRole('button',{name:'Vreau să mă alătur'}).click();await dlg().getByRole('button',{name:'Trimite solicitarea'}).click();
  await page.getByText('Solicitarea pentru «Atelier digital» a fost trimisă.').waitFor();
  // A: insigna 2, sumarul pe proiectul propriu, refuz cu 30 de zile, invitație reciprocă → Match pe același rând
  await logout();await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor();await toCreator();
  await page.locator('.bottom-nav .count-badge').getByText('2').waitFor();
  await page.evaluate(()=>{location.hash='project/cr-2'});await page.getByText('1 cerere primită în așteptare').waitFor();
  await page.getByRole('button',{name:'Vezi cererile'}).click();await page.getByRole('tab',{name:'Primite (2)'}).waitFor();
  await page.locator('.request-card',{hasText:'Grădina urbană'}).getByRole('button',{name:'Refuză'}).click();
  await dlg().getByText('timp de 30 de zile').waitFor();await dlg().getByRole('button',{name:'Refuză cererea'}).click();
  await page.getByText('Cererea a fost refuzată.').waitFor();
  await page.evaluate(id=>{location.hash='people/'+id},C);await page.getByRole('button',{name:'Invită în proiect'}).click();
  await dlg().getByLabel('Proiect').selectOption('cr-1');await dlg().getByText('Invitația va crea imediat un Match.').waitFor();
  await dlg().getByRole('button',{name:'Invită și fă Match'}).click();await dlg().getByText('Match realizat!').waitFor();await dlg().getByRole('button',{name:'Închide'}).first().click();
  assert.equal(db.collab_matches.length,1,'reactivarea folosește același rând (statistici fără dubluri)');
  assert.equal(db.collab_matches[0].ended_at,null);assert.equal(db.collab_matches[0].via,'reciproc');
  // C: proiectul refuzat arată data de la care poate retrimite
  await logout();await login(users.C);await page.getByRole('heading',{name:/Bună, Cora/}).waitFor();
  await page.evaluate(()=>{location.hash='project/cr-2'});await page.getByText('Poți trimite o solicitare nouă după',{exact:false}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Vreau să mă alătur'}).count(),0);
  await logout();await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor();
  for(const id of ['cr-1','cr-2']){delete db.projects[id];delete db.project_private[id]}db.collab_requests.length=0;db.collab_matches.length=0;
 });
 await step('Administrare (etapa 9): contul dedicat vede doar statisticile agregate, grupate; utilizatorii obișnuiți primesc „Acces restricționat”',async()=>{
  const logout9=async()=>{await page.getByRole('button',{name:/Cont real · /}).click();await page.getByRole('button',{name:'Ieși din cont'}).click();await page.getByText('Te-ai deconectat.').waitFor()};
  const noOverflow9=async label=>{const w=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(w<=Number(process.env.E2E_WIDTH||390)+1,`${label}: lățime ${w}`)};
  // Date cu istoric: un Match între Creatori încheiat, unul activ; o conexiune cu un Investitor activă; ciorne și proiecte publicate.
  seedP('ad-pub',users.A.id,'published',{title:'Publicat admin'});seedP('ad-draft',users.A.id,'draft',{title:'Ciornă admin'});
  db.collab_matches.push({id:'cm-a',project_id:'ad-pub',project_title:'x',owner_id:users.A.id,member_id:users.C.id,via:'acceptare',ended_at:nowIso(),ended_by:users.A.id},{id:'cm-b',project_id:'ad-pub',project_title:'x',owner_id:users.A.id,member_id:'dddddddd-0000-4000-8000-000000000004',via:'reciproc',ended_at:null});
  db.invest_matches.push({id:'im-a',project_id:'ad-pub',project_title:'x',owner_id:users.A.id,investor_id:users.B.id,via:'acceptare',ended_at:null});
  // Utilizator obișnuit: #admin nu arată date, iar Acasă nu are statistici
  await page.evaluate(()=>{location.hash='admin'});await page.getByText('Acces restricționat. Această pagină este disponibilă doar contului de administrator.').waitFor();
  assert.ok(!(await text()).includes('Utilizatori înregistrați'),'fără statistici pentru utilizatorul obișnuit');
  assert.ok(!log.some(l=>l.includes('admin_platform_stats')),'aplicația nu cere statisticile pentru un cont obișnuit');
  // Administratorul: fără profil, fără navigarea utilizatorilor, doar panoul
  await logout9();await login(users.Z);await page.getByRole('heading',{name:/Statistici/}).waitFor();
  const st=adminStats(),fmt=n=>new Intl.NumberFormat('ro-RO').format(n);
  const groups=page.locator('.admin-group');assert.equal(await groups.count(),3,'trei categorii');
  const g=async name=>groups.filter({has:page.getByRole('heading',{name,exact:true})}).innerText();
  const u=await g('Utilizatori');for(const [l,v] of [['utilizatori înregistrați',st.users_total],['Creatori',st.users_creators],['Investitori',st.users_investors],['Ambele roluri',st.users_both]])assert.ok(new RegExp(fmt(v)+'[\\s\\S]{0,4}'+l+'|'+l+'\\s*'+fmt(v)).test(u),`utilizatori: ${l}=${v} în «${u}»`);
  assert.ok(u.includes('Contul de administrator nu este numărat'),'notă despre administrator');
  const pr=await g('Proiecte');for(const [l,v] of [['proiecte existente',st.projects_total],['Publicate',st.projects_published],['Ciorne',st.projects_draft]])assert.ok(new RegExp(fmt(v)+'[\\s\\S]{0,4}'+l+'|'+l+'\\s*'+fmt(v)).test(pr),`proiecte: ${l}=${v} în «${pr}»`);
  assert.equal(st.creator_matches_total,2);assert.equal(st.creator_matches_ended,1);assert.equal(st.investor_connections_total,1);
  const c=await g('Conexiuni');
  for(const sx of ['Match-uri între Creatori\n2','Conexiuni cu Investitori\n1','nu investiții efectuate'])assert.ok(c.includes(sx),`conexiuni: «${sx}» în «${c}»`);
  const t9=await text();for(const sx of ['Creează profilul','Oportunități','@test.invalid','Marketplace'])assert.ok(!t9.includes(sx),'ascuns pentru administrator: '+sx);
  assert.equal(await page.locator('.bottom-nav').count(),0,'fără navigarea utilizatorilor');
  await noOverflow9('panoul de administrare');await shot('21-administrare');
  // Actualizarea recitește datele (fără reîncărcarea paginii)
  db.projects['ad-draft2']={...db.projects['ad-draft'],id:'ad-draft2'};
  await page.getByRole('button',{name:'Actualizează'}).click();await page.waitForFunction(n=>document.querySelector('.admin-group:nth-child(2)')?.innerText.includes(n),fmt(st.projects_total+1));
  // Migrare lipsă: contul de administrator nu primește statistici inventate
  sim.noAdminMigration=true;await page.reload();await page.getByText('Contul tău nu are încă un profil',{exact:false}).waitFor();sim.noAdminMigration=false;
  await page.getByRole('button',{name:'Ieși din cont'}).first().click();await page.getByText('Te-ai deconectat.').waitFor();
  await login(users.A);await page.getByRole('heading',{name:/Bună, Ana/}).waitFor();
  for(const id of ['ad-pub','ad-draft','ad-draft2']){delete db.projects[id];delete db.project_private[id]}
  db.collab_matches.length=0;db.invest_matches.length=0;
 });
 await step('link expirat: mesaj clar, fără rută stricată',async()=>{
  await page.goto(`${ORIGIN}/?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid#home`);
  await page.getByText('Linkul a expirat sau a fost deja folosit').waitFor();assert.equal(new URL(page.url()).search,'');
 });
 await step('build fără configurare: doar demo, fără cereri spre Supabase',async()=>{
  const p2=await (await browser.newContext()).newPage();const before=log.length;
  await p2.goto(`http://127.0.0.1:${PORT+1}/`);await p2.getByRole('button',{name:'Demo'}).click();
  await p2.getByText('Intră în contul Creator selectat').waitFor();
  assert.ok(!(await p2.locator('body').innerText()).includes('Cont real'));
  assert.equal(log.length,before,'nicio cerere către API');
 });
 assert.deepEqual(errors,[],'erori în consola browserului');
 console.log(`${steps} pași E2E trecuți (Chromium, server Supabase simulat local).`);
}finally{
 await browser.close();server.close();demoServer.close();rmSync(out,{recursive:true,force:true});rmSync(demoOut,{recursive:true,force:true});
}
