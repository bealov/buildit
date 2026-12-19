// Teste pentru conturile reale (etapa 1), fără conexiune la Supabase.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {readRealConfig,isSecretKey,configProblemMessage} from '../src/real/config.ts';
import {parseAuthCallback,cleanedUrl,redirectUrl,isAuthHash} from '../src/real/authCallback.ts';
import {loadErrorInfo,passwordProblem,nameProblem,linkProblem,parseBudget,profileFormProblem,authErrorMessage,validEmail} from '../src/real/validation.ts';
import {resolveMode,readStoredMode,writeStoredMode,clearStoredMode,readAppMode,MODE_KEY} from '../src/real/roles.ts';
import {createAccountApi,profileUpdate,privateUpdate,formFromAccount,emptyForm,avatarPath} from '../src/real/account.ts';
import {createAuthApi} from '../src/real/auth.ts';
import {createAdminApi,statsFromRow,adminErrorMessage,adminMissing,share} from '../src/real/admin.ts';
import {createPeopleApi,rpcArgs,filtersProblem,filtersActive,emptyFilters,PAGE_SIZE,canFindPeople,projectNeeds,hasNeeds,needsText,commonWithProject,reasonText,isProjectUnavailable,unavailableNotice} from '../src/real/people.ts';
import {DESIRED_ROLES,emptyParticipation,hoursLabel,parseHours,participationFromStored,participationToStored,skillProblem,type DesiredRole} from '../src/participation.ts';

const migration=readFileSync(new URL('../supabase/migrations/20261102000000_profiles_and_roles.sql',import.meta.url),'utf8');
const b64=(o:object)=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(payload:object)=>`eyJhbGciOiJIUzI1NiJ9.${b64(payload)}.signature`;
const env=(extra:Record<string,string>)=>({VITE_ENABLE_REAL_ACCOUNTS:'true',VITE_SUPABASE_URL:'https://abc.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',...extra});

// ---------------------------------------------------------------------------
test('config: demo-only when the flag or configuration is missing',()=>{
 assert.equal(readRealConfig({}).problem,'disabled');
 assert.equal(readRealConfig({VITE_ENABLE_REAL_ACCOUNTS:'false',VITE_SUPABASE_URL:'https://a.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_x'}).problem,'disabled');
 assert.equal(readRealConfig(env({VITE_SUPABASE_URL:''})).problem,'missing-url');
 assert.equal(readRealConfig(env({VITE_SUPABASE_PUBLISHABLE_KEY:''})).problem,'missing-key');
 assert.equal(readRealConfig(env({VITE_SUPABASE_URL:'http://abc.supabase.co'})).problem,'invalid-url');
 assert.equal(readRealConfig(env({VITE_SUPABASE_URL:'http://127.0.0.1:54321'})).config?.url,'http://127.0.0.1:54321');
 assert.deepEqual(readRealConfig(env({VITE_SUPABASE_URL:'https://abc.supabase.co/'})).config,{url:'https://abc.supabase.co',publishableKey:'sb_publishable_test'});
});

test('config: secret keys are refused and never echoed',()=>{
 assert.equal(readRealConfig(env({VITE_SUPABASE_PUBLISHABLE_KEY:'sb_secret_abc123'})).problem,'secret-key');
 assert.equal(readRealConfig(env({VITE_SUPABASE_PUBLISHABLE_KEY:jwt({role:'service_role'})})).problem,'secret-key');
 assert.equal(isSecretKey(jwt({role:'anon'})),false);
 assert.equal(isSecretKey('sb_publishable_abc'),false);
 assert.ok(!configProblemMessage['secret-key'].includes('sb_secret_abc123'));
});

// ---------------------------------------------------------------------------
test('auth callback: PKCE code, token hash and intents',()=>{
 assert.deepEqual(parseAuthCallback('?auth=recovery&code=abc','#home'),{kind:'code',code:'abc',intent:'recovery'});
 assert.deepEqual(parseAuthCallback('?auth=confirm&code=xyz',''),{kind:'code',code:'xyz',intent:'confirm'});
 assert.deepEqual(parseAuthCallback('?token_hash=h1&type=email',''),{kind:'otp',tokenHash:'h1',type:'email',intent:'confirm'});
 assert.deepEqual(parseAuthCallback('?token_hash=h2&type=recovery',''),{kind:'otp',tokenHash:'h2',type:'recovery',intent:'recovery'});
 assert.equal(parseAuthCallback('?token_hash=h3&type=magiclink_admin','')?.kind,'error');
 assert.equal(parseAuthCallback('','#profile'),null);
 assert.equal(parseAuthCallback('?utm=1','#home'),null);
});

test('auth callback: errors and legacy hash fragments do not become routes',()=>{
 const expired=parseAuthCallback('?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid','');
 assert.equal(expired?.kind,'error');
 assert.ok(expired&&'message' in expired&&expired.message.includes('expirat'));
 assert.ok(expired&&'message' in expired&&!expired.message.includes('Email link'),'mesajul nu copiază text din URL');
 assert.equal(parseAuthCallback('','#error=access_denied&error_code=otp_expired')?.kind,'error');
 assert.equal(parseAuthCallback('','#access_token=t&refresh_token=r&type=signup')?.kind,'implicit');
 assert.ok(isAuthHash('#access_token=x'));assert.ok(!isAuthHash('#settings'));
});

test('auth callback: URL is cleaned and the hash route preserved',()=>{
 assert.equal(cleanedUrl('/','?auth=recovery&code=abc','','password'),'/#password');
 assert.equal(cleanedUrl('/app','?utm=x&token_hash=h&type=email','#profile'),'/app?utm=x#profile');
 assert.equal(cleanedUrl('/','','#access_token=t&refresh_token=r'),'/#home');
 assert.equal(redirectUrl('https://preview.example','/'),'https://preview.example/');
 assert.equal(redirectUrl('http://localhost:5173','/'),'http://localhost:5173/');
});

// ---------------------------------------------------------------------------
test('validation: passwords, names, links and budgets',()=>{
 assert.ok(passwordProblem('short'));
 assert.equal(passwordProblem('0123456789'),null);
 assert.equal(passwordProblem('0123456789','0123456780'),'Parolele nu coincid.');
 assert.ok(passwordProblem('ș'.repeat(40)),'peste 72 de octeți');
 assert.ok(nameProblem(' a '));assert.equal(nameProblem('Ana Pop'),null);
 assert.ok(linkProblem('javascript:alert(1)'));assert.ok(linkProblem('www.exemplu.ro'));assert.equal(linkProblem('https://exemplu.ro/ana'),null);assert.equal(linkProblem(''),null);
 assert.deepEqual(parseBudget(''),{value:null,problem:null});
 assert.deepEqual(parseBudget('25 000'),{value:25000,problem:null});
 assert.ok(parseBudget('-5').problem);assert.ok(parseBudget('1,5').problem);
 assert.ok(validEmail('ana@exemplu.ro'));assert.ok(!validEmail('ana@'));
 const form={...emptyForm(),display_name:'Ana Pop',investor_min_budget:'5000',investor_max_budget:'100'};
 assert.equal(profileFormProblem(form,true),'Bugetul minim nu poate depăși bugetul maxim.');
 assert.equal(profileFormProblem(form,false),null,'bugetele contează doar cu rolul Investitor');
 assert.ok(profileFormProblem({...form,industries:'Altceva'},false));
});

test('validation: auth errors do not reveal whether an email has an account',()=>{
 assert.equal(authErrorMessage('invalid_credentials',400),'Email sau parolă incorectă.');
 for(const code of ['user_not_found','user_already_exists','email_exists'])assert.equal(authErrorMessage(code,400),'Operațiunea nu a reușit. Încearcă din nou.');
 assert.ok(authErrorMessage(undefined,429).includes('Prea multe'));
});

test('validation: profile load errors give a short code and a hint, without personal data',()=>{
 assert.equal(loadErrorInfo({name:'TypeError',message:'Failed to fetch'}).code,'rețea');
 assert.equal(loadErrorInfo({message:'TypeError: Failed to fetch',code:''}).code,'rețea');
 assert.match(loadErrorInfo({code:'PGRST301',message:'JWT expired'}).hint,/autentifică-te din nou/);
 assert.match(loadErrorInfo({code:'PGRST002'}).hint,/pauză/);
 assert.match(loadErrorInfo({status:503}).hint,/indisponibil/);
 assert.match(loadErrorInfo({code:'PGRST205'}).hint,/Data API/);
 assert.equal(loadErrorInfo({code:'42501'}).code,'42501');
 assert.match(loadErrorInfo({code:'42703',message:'column profiles.wants_to_develop does not exist'}).hint,/migrările noi/);
 assert.equal(loadErrorInfo(null).code,'necunoscut');
 assert.ok(!loadErrorInfo({code:'X',message:'ana@test.invalid'}).hint.includes('ana@'));
});

// ---------------------------------------------------------------------------
const memory=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>void m.set(k,v),removeItem:(k:string)=>void m.delete(k),m}};

test('roles: browser mode is only a preference and never grants a role',()=>{
 assert.equal(resolveMode([],null,'u1'),null);
 assert.equal(resolveMode(['investor'],null,'u1'),'investor');
 assert.equal(resolveMode(['investor'],{userId:'u1',role:'creator'},'u1'),'investor','modul salvat nu activează un rol inexistent');
 assert.equal(resolveMode(['creator','investor'],{userId:'u1',role:'investor'},'u1'),'investor');
 assert.equal(resolveMode(['creator','investor'],{userId:'u2',role:'investor'},'u1'),'creator','preferința altui cont este ignorată');
 assert.equal(resolveMode(['creator','investor'],{userId:'u1',role:'admin'},'u1'),'creator');
 const s=memory();writeStoredMode(s,'u1','investor');assert.deepEqual(readStoredMode(s),{userId:'u1',role:'investor'});
 clearStoredMode(s);assert.equal(readStoredMode(s),null);
 s.setItem(MODE_KEY,'{broken');assert.equal(readStoredMode(s),null);
 const throwing={getItem:()=>{throw new Error('blocked')},setItem:()=>{throw new Error('blocked')},removeItem:()=>{throw new Error('blocked')}};
 assert.equal(readStoredMode(throwing),null);assert.equal(readAppMode(throwing),'demo');
 assert.doesNotThrow(()=>writeStoredMode(throwing,'u1','creator'));
});

// ---------------------------------------------------------------------------
// Toate migrările, în ordine: permisiunile se pot adăuga în migrări noi.
const allMigrations=readdirSync(new URL('../supabase/migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort().map(f=>readFileSync(new URL('../supabase/migrations/'+f,import.meta.url),'utf8')).join('\n');
const granted=(table:string)=>{
 const all=[...allMigrations.matchAll(new RegExp(`grant update \\(([^)]*)\\)\\s*on table public\\.${table} to authenticated`,'gs'))];
 assert.ok(all.length,`GRANT UPDATE pentru ${table}`);
 return all.flatMap(m=>m[1].split(',').map(c=>c.trim()).filter(Boolean));
};

test('account: updates only send the columns granted in the migration',()=>{
 const form={...emptyForm(),display_name:' Ana ',investor_min_budget:'10',investor_max_budget:'20',investor_stage:'MVP'};
 const profileCols=granted('profiles'),privateCols=granted('profiles_private');
 for(const key of Object.keys(profileUpdate(form)))assert.ok(profileCols.includes(key),key);
 for(const key of Object.keys(privateUpdate(form,true)))assert.ok(privateCols.includes(key),key);
 assert.ok(!('id' in profileUpdate(form))&&!('created_at' in profileUpdate(form)));
 assert.deepEqual(Object.keys(privateUpdate(form,false)).sort(),['link','show_email_after_match','show_link_after_match']);
 assert.equal(profileUpdate(form).display_name,'Ana');
 assert.deepEqual(formFromAccount({profile:null,priv:null,roles:[]}),emptyForm());
});

test('migration: no email column, private bucket, contact hidden by default, explicit RLS',()=>{
 assert.ok(!/^\s+email\b/m.test(migration),'fără coloană email');
 assert.match(migration,/values \('avatars', 'avatars', false/);
 assert.match(migration,/show_email_after_match boolean not null default false/);
 assert.match(migration,/show_link_after_match boolean not null default false/);
 for(const t of ['profiles','profiles_private','profile_roles'])assert.match(migration,new RegExp(`alter table public\\.${t} enable row level security`));
 assert.match(migration,/check \(role in \('creator', 'investor'\)\)/);
 assert.ok(!/to anon/.test(migration.replace(/from public, anon[^;]*;/g,'')),'nicio permisiune acordată vizitatorilor');
});

// Client Supabase simulat: înregistrează cererile pentru a verifica limitarea la contul curent.
function fakeClient(opts:{updateRows?:number}={}){
 const calls:string[]=[];
 const query=(table:string)=>{
  const q={
   select(cols:string){calls.push(`${table}.select(${cols.split(',')[0]})`);return q},
   eq(col:string,v:string){calls.push(`${table}.eq(${col}=${v})`);return q},
   order(){return q},
   update(v:object){calls.push(`${table}.update(${Object.keys(v).sort().join(',')})`);return q},
   insert(v:{user_id:string;role:string}){calls.push(`${table}.insert(${v.user_id}:${v.role})`);return Promise.resolve({error:null})},
   maybeSingle(){return Promise.resolve({data:table==='profiles'?{id:'A',display_name:'Ana',avatar_path:'A/avatar.jpg'}:{link:''},error:null})},
   then(resolve:(v:unknown)=>void){resolve({data:table==='profile_roles'?[{role:'creator'},{role:'admin'}]:Array(opts.updateRows??1).fill({id:'A'}),error:null})}
  };
  return q;
 };
 const storage={from(bucket:string){return {
  upload(path:string){calls.push(`storage.${bucket}.upload(${path})`);return Promise.resolve({error:null})},
  remove(paths:string[]){calls.push(`storage.${bucket}.remove(${paths.join()})`);return Promise.resolve({error:null})},
  createSignedUrl(path:string,ttl:number){calls.push(`storage.${bucket}.sign(${path},${ttl})`);return Promise.resolve({data:{signedUrl:'https://signed/'+path},error:null})}
 }}};
 return {calls,client:{from:query,storage,rpc:(fn:string,args:object)=>{calls.push(`rpc.${fn}(${Object.values(args).join(',')})`);return Promise.resolve({error:null})}}};
}

test('account api: every request is scoped to the signed-in user; photo goes to own folder',async()=>{
 const {calls,client}=fakeClient();
 // @ts-expect-error client simulat parțial
 const api=createAccountApi(client);
 globalThis.fetch=(async()=>({blob:async()=>new Blob(['x'],{type:'image/jpeg'})})) as unknown as typeof fetch;
 const account=await api.load('A');
 assert.deepEqual(account.roles,['creator'],'roluri necunoscute ignorate');
 assert.equal(account.avatarUrl,'https://signed/A/avatar.jpg');
 assert.ok(calls.includes('storage.avatars.sign(A/avatar.jpg,3600)'),'URL temporar, nu public');
 await api.save('A',{...emptyForm(),display_name:'Ana'},false,{kind:'set',dataUrl:'data:image/jpeg;base64,eA=='});
 assert.ok(calls.includes(`storage.avatars.upload(${avatarPath('A')})`));
 assert.ok(calls.includes('profiles.update(avatar_path,bio,city,company,desired_roles,display_name,industries,objectives,skills,wants_to_develop,wants_to_join,weekly_hours)'));
 assert.ok(calls.filter(c=>c.includes('.eq(')).every(c=>c.endsWith('=A)')),'toate filtrele folosesc contul curent');
 await api.activateRole('A','investor');assert.ok(calls.includes('profile_roles.insert(A:investor)'));
 await api.completeProfile(' Ana ','creator');assert.ok(calls.includes('rpc.complete_profile(Ana,creator)'));
});

test('account api: savePhoto uploads only the framed photo to the own folder and sets avatar_path',async()=>{
 const {calls,client}=fakeClient();
 // @ts-expect-error client simulat parțial
 const api=createAccountApi(client);
 globalThis.fetch=(async()=>({blob:async()=>new Blob(['x'],{type:'image/jpeg'})})) as unknown as typeof fetch;
 await api.savePhoto('A','data:image/jpeg;base64,eA==');
 assert.deepEqual(calls.filter(c=>c.startsWith('storage.')),[`storage.avatars.upload(${avatarPath('A')})`],'o singură încărcare, în folderul propriu');
 assert.ok(calls.includes('profiles.update(avatar_path)'),'doar avatar_path, fără alte câmpuri');
 assert.ok(!calls.some(c=>c.startsWith('profiles_private')),'datele private nu sunt atinse');
 assert.ok(calls.filter(c=>c.includes('.eq(')).every(c=>c.endsWith('=A)')));
});

test('account api: the signed avatar URL is reused while valid, so the browser can cache the photo',async()=>{
 const store=new Map<string,string>();const prev=globalThis.localStorage;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)}});
 try{
  const {calls,client}=fakeClient();
  // @ts-expect-error client simulat parțial
  const api=createAccountApi(client);
  const first=await api.load('A'),second=await api.load('A');
  assert.equal(second.avatarUrl,first.avatarUrl,'aceeași adresă la a doua deschidere');
  assert.equal(calls.filter(c=>c.startsWith('storage.avatars.sign')).length,1,'o singură semnare');
  store.clear();await api.load('A');
  assert.equal(calls.filter(c=>c.startsWith('storage.avatars.sign')).length,2,'fără cache se semnează din nou');
 }finally{Object.defineProperty(globalThis,'localStorage',{configurable:true,value:prev})}
});

test('account api: an update blocked by RLS (0 rows) is reported as an error',async()=>{
 const {client}=fakeClient({updateRows:0});
 // @ts-expect-error client simulat parțial
 const api=createAccountApi(client);
 await assert.rejects(api.save('A',{...emptyForm(),display_name:'Ana'},false,{kind:'keep'}),(e:{code:string})=>e.code==='42501');
});

test('auth api: signup metadata, redirect URLs, local sign-out and callbacks',async()=>{
 const calls:Record<string,unknown>[]=[];
 const rec=(name:string,result:object={error:null})=>(...args:unknown[])=>{calls.push({name,args});return Promise.resolve(result)};
 const client={auth:{
  signUp:rec('signUp',{data:{session:null},error:null}),exchangeCodeForSession:rec('exchange',{data:{redirectType:'recovery'},error:null}),signInWithPassword:rec('signIn',{error:{code:'invalid_credentials',status:400,message:'Invalid login credentials'}}),
  signOut:rec('signOut'),resetPasswordForEmail:rec('reset'),resend:rec('resend'),verifyOtp:rec('verify'),updateUser:rec('updateUser'),
  getSession:()=>Promise.resolve({data:{session:{user:{id:'A',email:'a@x.ro'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
 }};
 (globalThis as unknown as {window:object}).window={location:{origin:'https://preview.example',pathname:'/'}};
 // @ts-expect-error client simulat parțial
 const auth=createAuthApi(client);
 assert.deepEqual(await auth.currentUser(),{id:'A',email:'a@x.ro'});
 assert.deepEqual(await auth.signUp(' ana@x.ro ','0123456789',' Ana ','investor'),{needsConfirmation:true});
 assert.deepEqual(calls[0].args,[{email:'ana@x.ro',password:'0123456789',options:{data:{display_name:'Ana',initial_role:'investor'},emailRedirectTo:'https://preview.example/'}}]);
 await assert.rejects(auth.signIn('a@x.ro','wrong'),(e:object)=>JSON.stringify(e)==='{"code":"invalid_credentials","status":400}');
 await auth.requestPasswordReset('a@x.ro');
 assert.deepEqual(calls.at(-1)?.args,['a@x.ro',{redirectTo:'https://preview.example/'}]);
 await auth.signOut();assert.deepEqual(calls.at(-1)?.args,[{scope:'local'}]);
 assert.deepEqual(await auth.handleCallback({kind:'code',code:'c1',intent:'unknown'}),{recovery:true},'resetarea detectată din codul PKCE');assert.deepEqual(calls.at(-1),{name:'exchange',args:['c1']});
 assert.deepEqual(await auth.handleCallback({kind:'otp',tokenHash:'h',type:'recovery',intent:'recovery'}),{recovery:true});
 assert.deepEqual(await auth.handleCallback({kind:'otp',tokenHash:'h',type:'email',intent:'confirm'}),{recovery:false});assert.deepEqual(calls.at(-1),{name:'verify',args:[{token_hash:'h',type:'email'}]});
});

// ---------------------------------------------------------------------------
// Profil Creator: cum vrea utilizatorul să participe
// ---------------------------------------------------------------------------
test('participation: each intent alone, both together, saved without a project',()=>{
 const base={...emptyForm(),display_name:'Ana'};
 for(const [develop,join] of [[true,false],[false,true],[true,true],[false,false]]){
  const form={...base,participation:{...emptyParticipation(),develop,join}};
  assert.equal(profileFormProblem(form,false),null,`${develop}/${join}: se salvează fără proiect`);
  const u=profileUpdate(form);assert.equal(u.wants_to_develop,develop);assert.equal(u.wants_to_join,join);
 }
});

test('participation: join details are normalized, unchecking join keeps them',()=>{
 const part={develop:false,join:true,skills:['  Analiză   de date ','Marketing','marketing'],roles:['team_leader','cofondator'] as DesiredRole[],hours:' 12 '};
 const stored=participationToStored(part);
 assert.deepEqual(stored,{develop:false,join:true,skills:['Analiză de date','Marketing'],roles:['cofondator','team_leader'],hours:12});
 const unchecked=participationToStored({...part,join:false});
 assert.deepEqual([unchecked.skills,unchecked.roles,unchecked.hours],[stored.skills,stored.roles,stored.hours],'debifarea nu șterge');
 const back=formFromAccount({profile:{id:'A',display_name:'Ana',avatar_path:null,bio:'',city:'',company:'',industries:'',objectives:'',updated_at:'',wants_to_develop:false,wants_to_join:false,skills:stored.skills,desired_roles:stored.roles,weekly_hours:12},priv:null,roles:['creator']});
 assert.deepEqual(back.participation,{develop:false,join:false,skills:['Analiză de date','Marketing'],roles:['cofondator','team_leader'],hours:'12'});
});

test('participation: existing profiles and old demo data get no intents',()=>{
 const old=formFromAccount({profile:{id:'A',display_name:'Ana',avatar_path:null,bio:'',city:'',company:'',industries:'',objectives:'',updated_at:''},priv:null,roles:['creator','investor']});
 assert.deepEqual(old.participation,emptyParticipation());
 assert.deepEqual(participationFromStored(undefined),emptyParticipation());
 assert.deepEqual(participationFromStored({skills:'x',roles:['admin','cofondator']}).roles,['cofondator'],'roluri necunoscute ignorate');
});

test('participation: limits match the migration',()=>{
 assert.equal(parseHours('').value,null);assert.equal(parseHours('40').value,40);
 for(const bad of ['0','169','2.5','-3','zece'])assert.ok(parseHours(bad).problem,bad);
 assert.ok(skillProblem([],'  '));assert.ok(skillProblem([],'x'.repeat(41)));assert.ok(skillProblem(['Design'],'design'));
 assert.ok(skillProblem(Array.from({length:15},(_,i)=>'c'+i),'nou'));assert.equal(skillProblem([],'Juridic'),null);
 const m=readFileSync(new URL('../supabase/migrations/20261115000000_creator_participation.sql',import.meta.url),'utf8');
 assert.match(m,/cardinality\(skills\) <= 15/);assert.match(m,/char_length\(s\) not between 1 and 40/);assert.match(m,/weekly_hours between 1 and 168/);
 for(const [id] of DESIRED_ROLES)assert.ok(m.includes(`'${id}'`),id);
 assert.ok(!/profile_roles/.test(m.replace(/--.*$/gm,'')),'intențiile nu ating rolurile de cont');
 assert.equal(hoursLabel(1),'1 oră');assert.equal(hoursLabel(10),'10 ore');assert.equal(hoursLabel(20),'20 de ore');
});

// ---------------------------------------------------------------------------
// Match · Descoperă oameni
test('people: filters are sent without turning empty availability into zero',()=>{
 const none=rpcArgs(emptyFilters(),null,13);
 assert.deepEqual(none,{p_skill:null,p_role:null,p_min_hours:null,p_include_unknown_hours:false,p_after_created_at:null,p_after_id:null,p_limit:13});
 assert.equal(rpcArgs({...emptyFilters(),minHours:'   '},null,13).p_min_hours,null,'gol = fără filtru, nu 0');
 assert.equal(rpcArgs({...emptyFilters(),minHours:'10'},null,13).p_min_hours,10);
 assert.equal(rpcArgs({...emptyFilters(),includeUnknown:true},null,13).p_include_unknown_hours,false,'bifa contează doar cu un minim de ore');
 assert.equal(rpcArgs({...emptyFilters(),minHours:'5',includeUnknown:true},null,13).p_include_unknown_hours,true);
 assert.equal(rpcArgs({...emptyFilters(),role:'admin'},null,13).p_role,null,'rol necunoscut ignorat');
 assert.equal(rpcArgs({...emptyFilters(),role:'cofondator'},null,13).p_role,'cofondator');
 assert.equal(rpcArgs({...emptyFilters(),skill:'  Analiză   de date '},null,13).p_skill,'Analiză de date');
 assert.equal(rpcArgs({...emptyFilters(),skill:'x'.repeat(80)},null,13).p_skill?.length,40);
 assert.deepEqual(rpcArgs(emptyFilters(),{createdAt:'2026-11-20T10:00:00Z',id:'u9'},13).p_after_id,'u9');
 assert.equal(filtersProblem({...emptyFilters(),minHours:'0'})!==null,true);
 assert.equal(filtersProblem({...emptyFilters(),minHours:'abc'})!==null,true);
 assert.equal(filtersProblem({...emptyFilters(),minHours:'200'})!==null,true);
 assert.equal(filtersProblem({...emptyFilters(),minHours:''}),null);
 assert.equal(filtersActive(emptyFilters()),false);
 assert.equal(filtersActive({...emptyFilters(),includeUnknown:true}),false);
 assert.equal(filtersActive({...emptyFilters(),role:'cofondator'}),true);
 assert.match(loadErrorInfo({code:'PGRST202'}).hint,/20261121000000_discover_people/);
});

test('collaborators: p_project is sent only when a project is chosen (old calls stay identical)',()=>{
 assert.equal('p_project' in rpcArgs(emptyFilters(),null,13),false,'fără proiect: aceiași parametri ca înainte de etapa 6');
 assert.equal('p_project' in rpcArgs(emptyFilters(),null,13,null),false);
 const a=rpcArgs({...emptyFilters(),role:'cofondator',minHours:'5'},{createdAt:'t',id:'u'},13,'p1');
 assert.equal(a.p_project,'p1');assert.equal(a.p_role,'cofondator');assert.equal(a.p_min_hours,5);assert.equal(a.p_after_id,'u');
 assert.match(loadErrorInfo({code:'PGRST202'}).hint,/20261216000000_discover_people_for_project/);
});

test('collaborators: eligible projects, needs, common skills/roles and notices',()=>{
 const base={id:'p1',title:'  Atelier verde ',status:'published',looking_for:['colegi'],sought_skills_public:['Marketing digital','Design'],sought_roles_public:['cofondator','admin']};
 assert.equal(canFindPeople(base),true);
 assert.equal(canFindPeople({...base,looking_for:['parteneri']}),true);
 assert.equal(canFindPeople({...base,status:'draft'}),false,'ciornă');
 assert.equal(canFindPeople({...base,looking_for:['investitie']}),false,'doar investiție');
 const n=projectNeeds(base);
 assert.deepEqual(n,{id:'p1',title:'Atelier verde',skills:['Marketing digital','Design'],roles:['cofondator']},'roluri necunoscute eliminate, titlu fără spații');
 assert.equal(projectNeeds({...base,title:' '}).title,'Proiect fără titlu');
 assert.equal(hasNeeds(n),true);assert.equal(hasNeeds(projectNeeds({...base,sought_skills_public:null,sought_roles_public:[]})),false);
 assert.equal(needsText(n),'Marketing digital, Design · Cofondator');
 // Competența se potrivește întreagă: majusculele, diacriticele și spațiile de la capete nu contează; nu și părțile de cuvânt.
 const c=commonWithProject({skills:[' MARKETING DIGITAL','Marketing','design','Desígn'],desired_roles:['cofondator','team_leader']},n);
 assert.deepEqual(c,{skills:[' MARKETING DIGITAL','design'],roles:['cofondator']});
 assert.equal(reasonText({skills:['DESIGN'],desired_roles:['cofondator']},n),'Comun cu proiectul «Atelier verde»: DESIGN · Cofondator');
 assert.equal(reasonText({skills:['Marketing'],desired_roles:['membru_echipa']},n),null,'nimic comun → fără motiv inventat');
 assert.equal(isProjectUnavailable({code:'PT404'}),true);assert.equal(isProjectUnavailable({code:'42501'}),false);assert.equal(isProjectUnavailable(null),false);
 assert.match(unavailableNotice('Atelier'),/Proiectul «Atelier» nu mai este publicat sau nu mai caută colegi ori parteneri\. Am revenit la toți creatorii\./);
 assert.match(unavailableNotice(null),/Am revenit la toți creatorii/);
});

test('people api: the chosen project is passed to the database',async()=>{
 const {calls,client}=peopleClient([]);
 await createPeopleApi(client as never).discover('me',emptyFilters(),null,'p9');
 assert.equal((calls[0].args as {p_project?:string}).p_project,'p9');
 await createPeopleApi(client as never).discover('me',emptyFilters(),null);
 assert.equal('p_project' in (calls[1].args as object),false);
});

function peopleClient(rows:object[],opts:{profile?:object|null}={}){
 const calls:{name:string;args:unknown}[]=[];
 const client={
  rpc:(name:string,args:unknown)=>{calls.push({name,args});return Promise.resolve({data:rows,error:null})},
  storage:{from:(bucket:string)=>({
   createSignedUrls:(paths:string[],ttl:number)=>{calls.push({name:'signMany',args:{bucket,paths,ttl}});return Promise.resolve({data:paths.map(p=>({path:p,signedUrl:'https://signed/'+p,error:null})),error:null})},
   createSignedUrl:(path:string,ttl:number)=>{calls.push({name:'sign',args:{bucket,path,ttl}});return Promise.resolve({data:{signedUrl:'https://signed/'+path},error:null})}
  })},
  from:(table:string)=>{const q={select(cols:string){calls.push({name:'select',args:{table,cols}});return q},eq(){return q},
   maybeSingle(){return Promise.resolve({data:opts.profile===undefined?null:opts.profile,error:null})},
   then(res:(v:unknown)=>void){res({data:[{role:'creator'},{role:'admin'}],error:null})}};return q}
 };
 return {calls,client};
}
const row=(id:string,extra:object={})=>({id,display_name:'P '+id,avatar_path:null,bio:'',city:'',skills:['Design'],desired_roles:[],weekly_hours:null,wants_to_develop:false,created_at:'2026-11-'+String(10+id.length).padStart(2,'0')+'T00:00:00Z',...extra});

test('people api: one page, own profile excluded, private bucket signed in one call, cursor for next page',async()=>{
 const rows=[row('me'),...Array.from({length:PAGE_SIZE+1},(_,i)=>row('u'+i,{avatar_path:i<2?`u${i}/avatar.jpg`:null}))];
 const {calls,client}=peopleClient(rows);
 // @ts-expect-error client simulat parțial
 const page=await createPeopleApi(client).discover('me',{...emptyFilters(),minHours:''},null);
 assert.equal((calls[0].args as {p_limit:number}).p_limit,PAGE_SIZE+1,'se cere un rezultat în plus pentru „Arată mai multe”');
 assert.ok(!page.people.some(p=>p.id==='me'),'propriul profil este exclus');
 assert.equal(page.people.length,PAGE_SIZE);
 assert.deepEqual(page.next,{createdAt:page.people.at(-1)!.created_at,id:page.people.at(-1)!.id});
 const sign=calls.filter(c=>c.name==='signMany');assert.equal(sign.length,1,'un singur apel pentru fotografii');
 assert.deepEqual((sign[0].args as {paths:string[]}).paths,['u0/avatar.jpg','u1/avatar.jpg']);
 assert.equal(page.people[0].avatarUrl,'https://signed/u0/avatar.jpg');
 assert.ok(!calls.some(c=>c.name==='select'),'lista nu citește direct tabelele');
});

test('people api: last page has no cursor; foreign photo paths are ignored; card has no private fields',async()=>{
 const {client}=peopleClient([row('a',{avatar_path:'b/avatar.jpg',email:'x@y.ro'})]);
 // @ts-expect-error client simulat parțial
 const page=await createPeopleApi(client).discover('me',emptyFilters(),null);
 assert.equal(page.next,null);
 assert.equal(page.people[0].avatar_path,null,'doar fotografia din folderul propriu al persoanei');
 assert.ok(!('email' in page.people[0]),'câmpurile neașteptate nu ajung în card');
});

test('people api: public profile detail reads only public columns and known roles',async()=>{
 const {calls,client}=peopleClient([],{profile:{id:'a',display_name:'Ana',avatar_path:'a/avatar.jpg',bio:'',city:'',company:'',industries:'',objectives:'',wants_to_develop:true,wants_to_join:true,skills:['X',7],desired_roles:['cofondator'],weekly_hours:null}});
 // @ts-expect-error client simulat parțial
 const p=await createPeopleApi(client).person('a');
 const cols=(calls.find(c=>c.name==='select'&&(c.args as {table:string}).table==='profiles')!.args as {cols:string}).cols;
 assert.ok(!/email|link|show_|budget|investor_/.test(cols),'fără coloane private');
 assert.ok(!cols.includes('*'));
 assert.deepEqual(p?.roles,['creator']);assert.deepEqual(p?.skills,['X']);
 assert.equal(p?.avatarUrl,'https://signed/a/avatar.jpg');
 const {client:empty}=peopleClient([],{profile:null});
 // @ts-expect-error client simulat parțial
 assert.equal(await createPeopleApi(empty).person('nimeni'),null);
});

// ---------------------------------------------------------------------------
// Proiecte reale
import {parseAmount,formatProblems,publishMissing,savePayload,emptyProjectForm,formFromProject,investmentLabel,finDisplay,locationLabel,projectErrorMessage,createProjectsApi,FIN_FIELDS,TEXT_FIELDS,MAX_PROJECTS} from '../src/real/projects.ts';

const pform=(extra:object={})=>({...emptyProjectForm(),...extra});
test('projects: amounts keep 0, empty and „not estimated” distinct; max two decimals',()=>{
 assert.deepEqual(parseAmount(''),{value:null,problem:null});
 assert.deepEqual(parseAmount('0'),{value:'0',problem:null});
 assert.deepEqual(parseAmount('1250,50'),{value:'1250.50',problem:null});
 assert.deepEqual(parseAmount('007'),{value:'7',problem:null});
 for(const bad of ['1,234','-5','1.000,50','12 000','abc','1e5'])assert.ok(parseAmount(bad).problem,bad);
 const f=pform({fin:{...emptyProjectForm().fin,monthly_revenue:'0',fixed_costs:'',variable_costs:'99'},unknown:['variable_costs']});
 const {priv}=savePayload(f);
 assert.equal(priv.monthly_revenue,'0','zero rămâne zero');
 assert.equal(priv.fixed_costs,null,'necompletat = null');
 assert.deepEqual(priv.unknown_financials,['variable_costs'],'neestimat marcat separat');
 assert.equal(priv.variable_costs,'99','valoarea anterioară se păstrează sub „Nu am estimat încă”');
 assert.deepEqual(formatProblems(pform({fin:{...emptyProjectForm().fin,unit_cost:'1,234'}})).map(p=>p.step),[3]);
 assert.deepEqual(formatProblems(pform({fin:{...emptyProjectForm().fin,unit_cost:'1,234'},unknown:['unit_cost']})),[],'câmp marcat neestimat nu este validat');
 assert.equal(emptyProjectForm().unknown.length,0,'„Nu am estimat încă” nu este bifat implicit');
});

test('projects: draft may be incomplete; publishing needs the required fields; Remote needs no city',()=>{
 assert.equal(formatProblems(pform({title:'Doar titlu'})).length,0,'ciorna incompletă poate fi salvată');
 const missing=publishMissing(pform()).map(m=>m.text);
 for(const t of ['titlul','descrierea scurtă','industria','stadiul','locația (un oraș sau „Remote / Online”)','ce caută proiectul (colegi, parteneri și/sau investiție)'])assert.ok(missing.includes(t),t);
 const ok={title:'T',summary:'S',industry:'Retail',stage:'idee',city:'',is_remote:true,looking_for:['colegi']};
 assert.deepEqual(publishMissing(pform(ok)),[]);
 assert.equal(publishMissing(pform({...ok,is_remote:false})).length,1,'fără Remote, orașul este obligatoriu');
 assert.deepEqual(publishMissing(pform({...ok,is_remote:false,city:'Cluj'})),[]);
 // Etapa 8: oferta este obligatorie când proiectul caută Investiție; suma poate rămâne „de stabilit”.
 assert.deepEqual(publishMissing(pform({...ok,looking_for:['investitie']})).map(m=>m.text),['ce oferi investitorilor (cel puțin o variantă)'],'fără ofertă: nu se publică');
 assert.deepEqual(publishMissing(pform({...ok,looking_for:['investitie'],offer:{...emptyOfferForm(),types:['negociabil'],purpose:'Utilaje'}})),[],'investiția fără sumă poate fi publicată, cu oferta completă');
 assert.deepEqual(publishMissing(pform({...ok,looking_for:['colegi']})),[],'fără Investiție, oferta nu este cerută');
 assert.ok(formatProblems(pform({links:'javascript:alert(1)'})).length);
 assert.ok(formatProblems(pform({links:Array.from({length:6},(_,i)=>'https://x.ro/'+i).join('\n')})).length);
});

test('projects: save payload separates public data from private finances and links',()=>{
 const f=pform({title:' T ',looking_for:['investitie','colegi'],fin:{...emptyProjectForm().fin,investment_amount:'25000,5',monthly_revenue:'10'},links:'https://plan.ro/a\n\n https://plan.ro/b '});
 const {pub,priv}=savePayload(f);
 for(const [k] of FIN_FIELDS)assert.ok(!(k in pub),'public fără '+k);
 assert.ok(!('plan_links' in pub)&&!('unknown_financials' in pub));
 assert.deepEqual(pub.looking_for,['colegi','investitie']);assert.equal(pub.title,'T');
 assert.deepEqual(priv.plan_links,['https://plan.ro/a','https://plan.ro/b']);
 assert.equal(priv.investment_amount,'25000.5');
 const noInvest=savePayload({...f,looking_for:['colegi']}).priv;
 assert.equal(noInvest.investment_amount,'25000.5','debifarea investiției nu șterge suma');
 for(const [k] of TEXT_FIELDS)assert.ok(k in pub);
});

test('projects: public investment text and private financial display',()=>{
 assert.equal(investmentLabel({looking_for:['colegi'],investment_public:null}),null,'fără investiție: nu se afișează');
 assert.equal(investmentLabel({looking_for:['parteneri'],investment_public:5000}),null);
 assert.equal(investmentLabel({looking_for:['investitie'],investment_public:null}),'Investiție de stabilit');
 assert.match(investmentLabel({looking_for:['investitie'],investment_public:25000.5})!,/^Investiție căutată: 25\.000,5 EUR$/);
 const priv={unknown_financials:['fixed_costs'],plan_links:[],monthly_revenue:'0',fixed_costs:'10',variable_costs:null,initial_investment:null,investment_amount:null,monthly_growth_pct:'2.5',unit_price:null,unit_cost:null};
 assert.equal(finDisplay(priv,'monthly_revenue'),'0 EUR');
 assert.equal(finDisplay(priv,'fixed_costs'),'Nu am estimat încă');
 assert.equal(finDisplay(priv,'variable_costs'),'Necompletat');
 assert.equal(finDisplay(priv,'monthly_growth_pct'),'2,5%');
 assert.equal(locationLabel({city:'',is_remote:true}),'Remote / Online');
 assert.equal(locationLabel({city:'Cluj',is_remote:false}),'Cluj');
 assert.match(projectErrorMessage('PT409'),/alt dispozitiv/);
 assert.match(projectErrorMessage('PT422'),new RegExp(String(MAX_PROJECTS)));
 assert.match(projectErrorMessage('PGRST202'),/20261122000000_projects/);
});

test('projects: form round-trip from stored values',()=>{
 const p={id:'p1',owner_id:'A',status:'draft' as const,title:'T',summary:'S',industry:'Necunoscută',stage:'MVP',city:'Iași',is_remote:false,looking_for:['colegi','admin'],investment_public:null,created_at:'',updated_at:'',published_at:null,...Object.fromEntries(TEXT_FIELDS.map(([k])=>[k,k]))};
 const f=formFromProject(p as never,{unknown_financials:['unit_cost','x'],plan_links:['https://a.ro'],monthly_revenue:'1250.50',fixed_costs:'0',variable_costs:null,initial_investment:'10.00',investment_amount:null,monthly_growth_pct:null,unit_price:null,unit_cost:null} as never);
 assert.equal(f.industry,'','industrie necunoscută ignorată');assert.equal(f.stage,'','stadiu vechi ignorat');
 assert.deepEqual(f.looking_for,['colegi']);assert.deepEqual(f.unknown,['unit_cost']);
 assert.equal(f.fin.monthly_revenue,'1250,5');assert.equal(f.fin.fixed_costs,'0');assert.equal(f.fin.variable_costs,'');assert.equal(f.fin.initial_investment,'10');
 assert.equal(f.links,'https://a.ro');
});

function projectsClient(project:object|null){
 const calls:{name:string;args:unknown}[]=[];
 const query=(table:string)=>{const q={select(cols:string){calls.push({name:'select',args:{table,cols}});return q},eq(c:string,v:string){calls.push({name:'eq',args:{table,c,v}});return q},order(){return q},limit(){return q},delete(){calls.push({name:'delete',args:{table}});return q},
  maybeSingle(){return Promise.resolve({data:table==='projects'?project:table==='profiles'?{id:'A',display_name:'Ana',avatar_path:null}:{unknown_financials:[],plan_links:['https://p.ro']},error:null})},
  then(res:(v:unknown)=>void){res({data:table==='projects'?[{id:'x'}]:[],error:null})}};return q};
 return {calls,client:{from:query,rpc:(name:string,args:unknown)=>{calls.push({name:'rpc:'+name,args});return Promise.resolve({data:[{id:'p1',status:'draft',updated_at:'t2'}],error:null})},storage:{from:()=>({createSignedUrl:()=>Promise.resolve({data:{signedUrl:'u'}})})}}};
}
test('projects api: private data is requested only for own projects; save is one atomic call',async()=>{
 const pub={id:'p1',owner_id:'A',status:'published',title:'T',summary:'S',industry:'Retail',stage:'idee',city:'',is_remote:true,looking_for:['colegi'],investment_public:null,created_at:'',updated_at:'t1',published_at:'',...Object.fromEntries(TEXT_FIELDS.map(([k])=>[k,'']))};
 {const {calls,client}=projectsClient(pub);
  // @ts-expect-error client simulat parțial
  const b=await createProjectsApi(client).get('p1','B');
  assert.ok(!calls.some(c=>c.name==='select'&&(c.args as {table:string}).table==='project_private'),'fără cerere de date private pentru alt utilizator');
  assert.equal(b?.priv,null);assert.equal(b?.owner?.display_name,'Ana');
  const cols=(calls.find(c=>c.name==='select'&&(c.args as {table:string}).table==='projects')!.args as {cols:string}).cols;
  for(const [k] of FIN_FIELDS)assert.ok(!cols.split(',').includes(k),'coloana publică nu include '+k);}
 {const {calls,client}=projectsClient(pub);
  // @ts-expect-error client simulat parțial
  const b=await createProjectsApi(client).get('p1','A');
  assert.ok(calls.some(c=>c.name==='select'&&(c.args as {table:string}).table==='project_private'));assert.deepEqual(b?.priv?.plan_links,['https://p.ro']);}
 {const {calls,client}=projectsClient(pub);
  // @ts-expect-error client simulat parțial
  const r=await createProjectsApi(client).save('p1','t1','published',pform({title:'T'}));
  const rpc=calls.filter(c=>c.name.startsWith('rpc:'));assert.equal(rpc.length,1,'o singură cerere (tranzacție)');
  assert.equal(rpc[0].name,'rpc:save_project');assert.equal((rpc[0].args as {p_expected_updated_at:string}).p_expected_updated_at,'t1','versiunea așteptată este trimisă');
  assert.deepEqual(r,{id:'p1',status:'draft',updated_at:'t2'});}
 {const {calls,client}=projectsClient(pub);
  // @ts-expect-error client simulat parțial
  await createProjectsApi(client).remove('p1');
  assert.ok(calls.some(c=>c.name==='eq'&&(c.args as {c:string;v:string}).c==='status'&&(c.args as {v:string}).v==='draft'),'ștergerea vizează doar ciorne');}
});

// ---------------------------------------------------------------------------
// Descoperă proiecte
import {defaultDiscoverFilters,toggleLooking,setCity,discoverArgs,createDiscoverProjectsApi,DISCOVER_PAGE} from '../src/real/projects.ts';

test('discover projects: same defaults for both roles (etapa 8: investment filters live in Match → Oportunități)',()=>{
 assert.deepEqual(defaultDiscoverFilters('investor').looking,[],'Investitor: toate proiectele publicate');
 assert.deepEqual(defaultDiscoverFilters('creator').looking,[],'Creator: fără preselecție');
 assert.ok(!('maxInvestment' in defaultDiscoverFilters('investor')),'fără plafon în Descoperă');
 const f=toggleLooking(defaultDiscoverFilters('investor'),'investitie');assert.deepEqual(f.looking,['investitie']);assert.deepEqual(toggleLooking(f,'investitie').looking,[]);
 const c=setCity({...defaultDiscoverFilters('creator'),includeRemote:false},'');assert.equal(c.includeRemote,true,'golirea orașului resetează Remote');
});

test('discover projects: arguments — no cap is sent from Descoperă; looking order fixed',()=>{
 const inv=defaultDiscoverFilters('investor');
 assert.deepEqual(discoverArgs('investor',inv,null,13),{p_search:null,p_looking_for:null,p_industry:null,p_stage:null,p_city:null,p_include_remote:true,p_max_investment:null,p_include_unknown_investment:false,p_sought_skill:null,p_sought_role:null,p_match_me:false,p_after_published_at:null,p_after_id:null,p_limit:13});
 assert.equal(discoverArgs('investor',{...inv,looking:['investitie']},null,13).p_max_investment,null,'plafonul nu se mai trimite');
 assert.equal(discoverArgs('creator',{...defaultDiscoverFilters('creator'),industry:'Inexistentă',stage:'MVP'},null,13).p_industry,null);
 assert.equal(discoverArgs('creator',{...defaultDiscoverFilters('creator'),stage:'MVP'},null,13).p_stage,null);
 assert.deepEqual(discoverArgs('creator',{...defaultDiscoverFilters('creator'),looking:['investitie','colegi']},null,13).p_looking_for,['colegi','investitie']);
 const city=discoverArgs('creator',{...defaultDiscoverFilters('creator'),city:'  Cluj  ',includeRemote:false},{publishedAt:'t',id:'x'},13);
 assert.equal(city.p_city,'Cluj');assert.equal(city.p_include_remote,false);assert.equal(city.p_after_id,'x');
 assert.equal(discoverArgs('creator',{...defaultDiscoverFilters('creator'),includeRemote:false},null,13).p_include_remote,true,'fără oraș, Remote nu filtrează');
});

test('discover projects api: own projects dropped, public fields only, one signing call, cursor',async()=>{
 const row=(i:number,extra:object={})=>({id:'p'+i,title:'T'+i,summary:'S',industry:'Retail',stage:'idee',city:'',is_remote:true,looking_for:['colegi'],investment_public:null,published_at:`2026-11-${String(10+i).padStart(2,'0')}T00:00:00Z`,owner_id:'o'+i,owner_name:'O'+i,owner_avatar_path:null,...extra});
 const rows=[row(0,{owner_id:'me'}),...Array.from({length:DISCOVER_PAGE+1},(_,i)=>row(i+1,{owner_avatar_path:i<2?`o${i+1}/avatar.jpg`:null,plan_links:['https://secret'],investment_amount:5}))];
 const calls:{name:string;args:unknown}[]=[];
 const client={rpc:(name:string,args:unknown)=>{calls.push({name,args});return Promise.resolve({data:rows,error:null})},storage:{from:()=>({createSignedUrls:(paths:string[])=>{calls.push({name:'sign',args:paths});return Promise.resolve({data:paths.map(p=>({path:p,signedUrl:'u/'+p,error:null})),error:null})}})}};
 // @ts-expect-error client simulat parțial
 const r=await createDiscoverProjectsApi(client).discover('me','investor',defaultDiscoverFilters('investor'),null);
 assert.equal(calls[0].name,'discover_projects');assert.equal((calls[0].args as {p_limit:number}).p_limit,DISCOVER_PAGE+1);
 assert.ok(!r.projects.some(p=>p.owner_id==='me'),'propriile proiecte excluse');
 assert.equal(r.projects.length,DISCOVER_PAGE);assert.ok(r.next);
 assert.ok(r.projects.every(p=>!('plan_links' in p)&&!('investment_amount' in p)),'câmpurile neașteptate nu ajung în card');
 assert.equal(calls.filter(c=>c.name==='sign').length,1);assert.equal(r.projects[0].ownerAvatarUrl,'u/o1/avatar.jpg');
});

// ---------------------------------------------------------------------------
// Competențe și roluri căutate + „Potrivite cu profilul meu”
import {activeFilterCount,commonWithProfile,dedupeSkills,seeksPeople,SOUGHT_SKILLS_MAX} from '../src/real/projects.ts';
import {foldSkill,hasSkillFolded} from '../src/participation.ts';

test('sought skills: folding ignores case, diacritics and outer spaces; no synonyms',()=>{
 assert.equal(foldSkill('  Grădinărit '),'gradinarit');
 assert.equal(foldSkill('ȘȚĂÎÂ şţ'),'staia st');
 assert.notEqual(foldSkill('Programare'),foldSkill('Dezvoltare software'),'fără sinonime');
 assert.deepEqual(dedupeSkills([' Marketing ','marketing','Vânzări','vanzari','']),['Marketing','Vânzări']);
 assert.ok(hasSkillFolded(['Vânzări'],'VANZARI'));
 assert.equal(skillProblem(Array.from({length:10},(_,i)=>'S'+i),'Nouă',SOUGHT_SKILLS_MAX),'Poți adăuga cel mult 10 competențe.');
 assert.equal(skillProblem(Array.from({length:10},(_,i)=>'S'+i),'Nouă'),null,'profilul păstrează limita de 15');
});

test('sought skills: payload keeps values when Colegi/Parteneri are unticked; roles in fixed order; limits',()=>{
 const f={...emptyProjectForm(),looking_for:['investitie' as const],sought_skills:[' Design ','design','Programare'],sought_roles:['team_leader' as const,'cofondator' as const]};
 const {priv}=savePayload(f);
 assert.deepEqual(priv.sought_skills,['Design','Programare'],'valorile se păstrează privat');
 assert.deepEqual(priv.sought_roles,['cofondator','team_leader']);
 assert.equal(seeksPeople(['investitie']),false);assert.equal(seeksPeople(['parteneri']),true);
 assert.ok(formatProblems({...f,sought_skills:Array.from({length:11},(_,i)=>'S'+i)}).some(p=>p.step===5));
 assert.ok(formatProblems({...f,sought_skills:['x'.repeat(41)]}).some(p=>p.step===5));
 assert.equal(formatProblems(f).length,0,'opționale: listele goale sau completate nu blochează');
 assert.equal(formatProblems({...f,sought_skills:[],sought_roles:[]}).length,0);
});

test('sought skills: form loads private values (owner), drops unknown roles; older rows without the fields stay valid',()=>{
 const p={id:'p',owner_id:'o',status:'draft',title:'',summary:'',industry:'',stage:'',city:'',is_remote:false,looking_for:['colegi'],investment_public:null,created_at:'',updated_at:'',published_at:null,
  problem:'',solution:'',market:'',difference:'',business_model:'',revenue:'',costs:'',risks:'',team:'',traction:''} as never;
 const f=formFromProject(p,{unknown_financials:[],plan_links:[],sought_skills:['Design'],sought_roles:['admin','manager_proiect','cofondator']} as never);
 assert.deepEqual(f.sought_skills,['Design']);assert.deepEqual(f.sought_roles,['cofondator','manager_proiect']);
 const old=formFromProject(p,{unknown_financials:[],plan_links:[]} as never);
 assert.deepEqual(old.sought_skills,[]);assert.deepEqual(old.sought_roles,[]);
});

test('match with profile: one common skill OR one common role; badge uses the same rule',()=>{
 const card={sought_skills:['Grădinărit','Design'],sought_roles:['membru_echipa' as const]};
 assert.deepEqual(commonWithProfile(card,{skills:[' gradinarit '],roles:[]}),{skills:['Grădinărit'],roles:[]});
 assert.deepEqual(commonWithProfile(card,{skills:[],roles:['membru_echipa']}),{skills:[],roles:['membru_echipa']});
 assert.deepEqual(commonWithProfile(card,{skills:['Gradina'],roles:['cofondator']}),{skills:[],roles:[]},'potrivire exactă după normalizare, nu parțială');
});

test('discover projects: creator-only sought filters and match; active filter count',()=>{
 const c=defaultDiscoverFilters('creator');
 assert.equal(c.matchMe,false,'„Potrivite cu profilul meu” dezactivat implicit');
 const a=discoverArgs('creator',{...c,matchMe:true,soughtSkill:'  Grădinărit ',soughtRole:'cofondator',industry:'Retail'},null,13);
 assert.equal(a.p_match_me,true);assert.equal(a.p_sought_skill,'Grădinărit');assert.equal(a.p_sought_role,'cofondator');assert.equal(a.p_industry,'Retail','filtrele se trimit împreună');
 const i=discoverArgs('investor',{...defaultDiscoverFilters('investor'),matchMe:true,soughtSkill:'x',soughtRole:'cofondator'},null,13);
 assert.equal(i.p_match_me,false);assert.equal(i.p_sought_skill,null);assert.equal(i.p_sought_role,null);
 assert.equal(discoverArgs('creator',{...c,soughtRole:'admin' as never},null,13).p_sought_role,null);
 assert.equal(activeFilterCount('creator',c),0);
 assert.equal(activeFilterCount('investor',defaultDiscoverFilters('investor')),0);
 assert.equal(activeFilterCount('investor',{...defaultDiscoverFilters('investor'),looking:['investitie']}),1);
 assert.equal(activeFilterCount('creator',{...c,matchMe:true,soughtSkill:'x',soughtRole:'cofondator',city:'Cluj',includeRemote:false}),5);
});

test('discover projects api: sought arrays mapped from the public copies only',async()=>{
 const rows=[{id:'p1',title:'T',summary:'',industry:'',stage:'',city:'',is_remote:true,looking_for:['colegi'],investment_public:null,sought_skills:['Design',3],sought_roles:['admin','cofondator'],published_at:'2026-12-01T00:00:00Z',owner_id:'o',owner_name:'O',owner_avatar_path:null}];
 const client={rpc:()=>Promise.resolve({data:rows,error:null}),storage:{from:()=>({createSignedUrls:()=>Promise.resolve({data:[],error:null})})}};
 // @ts-expect-error client simulat parțial
 const r=await createDiscoverProjectsApi(client).discover('me','creator',defaultDiscoverFilters('creator'),null);
 assert.deepEqual(r.projects[0].sought_skills,['Design']);assert.deepEqual(r.projects[0].sought_roles,['cofondator']);
});

// ---------------------------------------------------------------------------
// Etapa 7 · Cereri de colaborare și Match
// ---------------------------------------------------------------------------
import {photoPath,createCollabApi,pairState,pendingAsMember,incomingPending,collabErrorMessage,messageProblem,statusText,contactText,endedText,MESSAGE_MAX,type CollabRequest,type CollabMatch} from '../src/real/collab.ts';

const creq=(x:Partial<CollabRequest>={}):CollabRequest=>({id:'r',domain:'colaborare',is_owner:false,project_id:'p1',project_title:'Atelier',project_available:true,kind:'solicitare',incoming:false,other_id:'o',other_name:'Olga',other_avatar_path:null,message:'',status:'in_asteptare',close_reason:null,created_at:'2026-12-10T10:00:00Z',responded_at:null,retry_after:null,...x});
const cmatch=(x:Partial<CollabMatch>={}):CollabMatch=>({id:'m',domain:'colaborare',project_id:'p1',project_title:'Atelier',project_available:true,is_owner:false,other_id:'o',other_name:'Olga',other_avatar_path:null,via:'acceptare',first_matched_at:'2026-12-10T10:00:00Z',matched_at:'2026-12-10T10:00:00Z',ended_at:null,ended_by_me:null,retry_after:null,other_email:null,other_link:null,...x});
const NOW=Date.parse('2026-12-15T12:00:00Z');

test('collab api: calls the database functions with the expected arguments',async()=>{
 const calls:{fn:string;args?:unknown}[]=[];const updates:unknown[]=[];
 const client={
  rpc:async(fn:string,args?:unknown)=>{calls.push({fn,args});return {data:fn==='send_collab_request'?[{request_id:'r1',request_status:'in_asteptare',match_id:null}]:fn==='respond_collab_request'?[{request_status:'acceptata',match_id:'m1'}]:[],error:null}},
  from:(t:string)=>({update:(v:unknown)=>({eq:async(c:string,id:string)=>{updates.push({t,v,c,id});return {error:null}}})})
 };
 const api=createCollabApi(client as never);
 assert.deepEqual(await api.send('p1',null,'  salut  '),{request_id:'r1',request_status:'in_asteptare',match_id:null});
 assert.deepEqual(calls[0],{fn:'send_collab_request',args:{p_project:'p1',p_person:null,p_message:'salut'}});
 await api.send('p1','u2','   ');assert.deepEqual(calls[1].args,{p_project:'p1',p_person:'u2',p_message:null});
 assert.equal((await api.respond('r1',true)).match_id,'m1');assert.deepEqual(calls[2],{fn:'respond_collab_request',args:{p_request:'r1',p_accept:true}});
 await api.withdraw('r1');assert.deepEqual(calls[3],{fn:'withdraw_collab_request',args:{p_request:'r1'}});
 await api.end('m1');assert.deepEqual(calls[4],{fn:'end_collab_match',args:{p_match:'m1'}});
 assert.deepEqual(await api.load(),{requests:[],matches:[]});
 await api.enableJoin('me');assert.deepEqual(updates[0],{t:'profiles',v:{wants_to_join:true},c:'id',id:'me'});
});

test('collab api: database errors are thrown, not swallowed',async()=>{
 const client={rpc:async()=>({data:null,error:{code:'PT423',message:'Cererea a fost refuzată. O poți trimite din nou după 14.01.2027.'}})};
 await assert.rejects(createCollabApi(client as never).send('p1'),(e:{code:string})=>e.code==='PT423');
});

test('collab: pair state covers match, pending (both directions), refusal and ended connection',()=>{
 assert.equal(pairState(null,'p1','o').kind,'none');
 assert.equal(pairState({requests:[],matches:[cmatch()]},'p1','o').kind,'match');
 assert.equal(pairState({requests:[],matches:[cmatch()]},'p2','o').kind,'none','alt proiect: Match distinct');
 assert.equal(pairState({requests:[creq()],matches:[]},'p1','o').kind,'sent');
 assert.equal(pairState({requests:[creq({incoming:true})],matches:[]},'p1','o').kind,'received');
 const refused=pairState({requests:[creq({status:'refuzata',retry_after:'2027-01-10T00:00:00Z'})],matches:[]},'p1','o',NOW);
 assert.deepEqual(refused,{kind:'blocked',until:'2027-01-10T00:00:00Z',reason:'refuz'});
 assert.equal(pairState({requests:[creq({status:'refuzata',retry_after:'2026-12-01T00:00:00Z'})],matches:[]},'p1','o',NOW).kind,'none','după 30 de zile');
 assert.equal(pairState({requests:[creq({status:'refuzata',incoming:true})],matches:[]},'p1','o',NOW).kind,'none','refuzul dat de mine nu mă blochează');
 assert.equal(pairState({requests:[creq({status:'retrasa'})],matches:[]},'p1','o',NOW).kind,'none','retragerea nu blochează');
 assert.equal(pairState({requests:[],matches:[cmatch({ended_at:'2026-12-14T00:00:00Z',ended_by_me:false,retry_after:'2027-01-13T00:00:00Z'})]},'p1','o',NOW).kind,'blocked');
 assert.equal(pairState({requests:[],matches:[cmatch({ended_at:'2026-12-14T00:00:00Z',ended_by_me:true})]},'p1','o',NOW).kind,'none','cine a încheiat poate trimite');
});

test('collab: counts for the badge and for the settings warning',()=>{
 const d={requests:[creq({incoming:true}),creq({id:'2',incoming:true,status:'refuzata'}),creq({id:'3',kind:'invitatie',incoming:true}),creq({id:'4',kind:'solicitare'}),creq({id:'5',kind:'invitatie'})],matches:[]};
 assert.equal(incomingPending(d).length,2);
 // Se închid la debifarea „Vreau să mă alătur”: invitația primită (3) și solicitarea trimisă (4), nu cererile pentru proiectele proprii.
 assert.equal(pendingAsMember(d),2);
 assert.equal(pendingAsMember(null),0);
});

test('collab: only the person\'s own photo folder is signed',()=>{
 assert.equal(photoPath('u1','u1/avatar.jpg'),'u1/avatar.jpg');
 assert.equal(photoPath('u1','u2/avatar.jpg'),null);
 assert.equal(photoPath('u1',null),null);
});

test('collab: messages and texts',()=>{
 assert.equal(messageProblem('a'.repeat(MESSAGE_MAX)),null);
 assert.equal(messageProblem('  '+'a'.repeat(MESSAGE_MAX)+'  '),null,'spațiile de la capete nu se numără');
 assert.ok(messageProblem('a'.repeat(MESSAGE_MAX+1)));
 assert.match(collabErrorMessage({code:'PT423',message:'Poți trimite din nou după 14.01.2027.'}),/14\.01\.2027/);
 assert.match(collabErrorMessage({code:'PT429'}),/limita/);
 assert.match(collabErrorMessage({code:'PT412'}),/Vreau să mă alătur/);
 assert.match(collabErrorMessage({code:'PGRST202'}),/20261220000000_collab_requests\.sql/);
 assert.match(statusText(creq({status:'inchisa',close_reason:'persoana_indisponibila'})),/persoana nu mai caută/);
 assert.equal(statusText(creq({status:'retrasa'})),'Retrasă de tine');
 assert.match(contactText(cmatch()),/nu a ales să își afișeze/);
 assert.equal(contactText(cmatch({other_email:'o@x.invalid'})),'');
 assert.match(contactText(cmatch({ended_at:'2026-12-14T00:00:00Z',other_email:'o@x.invalid'})),/nu mai sunt afișate/);
 assert.match(endedText(cmatch({ended_at:'2026-12-14T00:00:00Z',ended_by_me:true})),/de tine/);
});

test('collab migration: rules are enforced in the database, not only in the app',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261220000000_collab_requests.sql',import.meta.url),'utf8');
 for(const t of ['enable row level security','collab_requests_one_pending','pg_advisory_xact_lock',"interval '30 days'",'>= 20','>= 30','char_length(v_msg) > 500','show_email_after_match','m.ended_at is null'])assert.ok(sql.includes(t),t);
 assert.ok(!/grant\s+(insert|update|delete)[^;]*collab_/i.test(sql),'fără scrieri directe în tabele');
 assert.ok(!/service_role/.test(sql),'fără service_role');
 assert.ok(/revoke all on function public\.send_collab_request[^;]*anon/.test(sql),'vizitatorii nu pot trimite');
});

test('collab api: photos are signed in one call, only for the person\'s own folder; failures keep initials',async()=>{
 const asked:string[][]=[];
 const mk=(fail=false)=>({
  rpc:async(fn:string)=>({data:fn.startsWith('my_invest')?[]:fn==='my_collab_requests'?[creq({other_id:'u1',other_avatar_path:'u1/avatar.jpg'}),creq({id:'r2',other_id:'u2',other_avatar_path:'u1/avatar.jpg'})]:[cmatch({other_id:'u1',other_avatar_path:'u1/avatar.jpg'})],error:null}),
  storage:{from:()=>({createSignedUrls:async(paths:string[])=>{asked.push(paths);if(fail)throw new Error('x');return {data:paths.map(p=>({path:p,signedUrl:'https://signed/'+p,error:null}))}}})}
 });
 const d=await createCollabApi(mk() as never).load();
 assert.deepEqual(asked[0],['u1/avatar.jpg'],'un singur apel, fără dubluri');
 assert.equal(d.requests[0].other_avatar_url,'https://signed/u1/avatar.jpg');
 assert.equal(d.requests[1].other_avatar_url,undefined,'fotografia din folderul altcuiva nu este folosită');
 assert.equal(d.matches[0].other_avatar_url,'https://signed/u1/avatar.jpg');
 const f=await createCollabApi(mk(true) as never).load();assert.equal(f.requests[0].other_avatar_url,undefined);
});

// ---------------------------------------------------------------------------
// Etapa 8 · Oferta pentru investitori
// ---------------------------------------------------------------------------
import {emptyOfferForm,parseOffer,formFromOffer,offerFormatProblems,offerMissing,offerPayload,offerLines,offerSummary,investorsText,showsTermsNegotiable,OFFER_TYPES} from '../src/real/offer.ts';

test('offer: types in fixed order; only the chosen variants are sent; texts trimmed',()=>{
 assert.deepEqual(OFFER_TYPES.map(([id])=>id),['participatie','profit','rambursare','negociabil','alta']);
 const f={...emptyOfferForm(),types:['rambursare','participatie'] as never,equity_pct:'12,5',profit_pct:'30',profit_months:'12',interest_pct:'0',loan_months:'36',other_text:'nu se trimite',purpose:'  Utilaje  ',multiple_investors:false,min_contribution:'500',terms_negotiable:true};
 assert.deepEqual(offerPayload(f),{types:['participatie','rambursare'],equity_pct:'12.5',profit_pct:null,profit_months:null,interest_pct:'0',loan_months:'36',other_text:'',purpose:'Utilaje',multiple_investors:false,min_contribution:null,terms_negotiable:true});
 assert.equal(offerPayload({...f,types:['participatie','negociabil'] as never}).terms_negotiable,false,'cu „Negociabil” ales, bifa separată nu se trimite');
 assert.equal(showsTermsNegotiable(['negociabil']),false);assert.equal(showsTermsNegotiable(['alta']),true);assert.equal(showsTermsNegotiable([]),false);
});

test('offer: required fields for publishing match the database rule',()=>{
 assert.deepEqual(offerMissing(emptyOfferForm(),null),['ce oferi investitorilor (cel puțin o variantă)']);
 const base={...emptyOfferForm(),purpose:'Utilaje'};
 assert.deepEqual(offerMissing({...base,types:['negociabil']},null),[]);
 assert.deepEqual(offerMissing({...base,types:['negociabil'],purpose:'  '},null),['destinația investiției']);
 assert.deepEqual(offerMissing({...base,types:['participatie']},null),['procentul de participație']);
 assert.deepEqual(offerMissing({...base,types:['profit'],profit_pct:'10'},null),['procentul din profit și perioada']);
 assert.deepEqual(offerMissing({...base,types:['rambursare'],interest_pct:'0',loan_months:'12'},null),[],'dobânda 0 este o valoare');
 assert.deepEqual(offerMissing({...base,types:['alta']},null),['descrierea celeilalte forme de colaborare']);
 assert.deepEqual(offerMissing({...base,types:['negociabil'],multiple_investors:true,min_contribution:'6000'},5000),['o contribuție minimă cel mult egală cu investiția căutată']);
 assert.deepEqual(offerMissing({...base,types:['negociabil'],multiple_investors:true,min_contribution:'6000'},null),[],'fără sumă estimată nu se compară');
});

test('offer: format problems (percent, months, amount, lengths)',()=>{
 const base={...emptyOfferForm(),purpose:'x'};
 assert.equal(offerFormatProblems({...base,types:['participatie'],equity_pct:'0'}).length,1,'participația > 0');
 assert.equal(offerFormatProblems({...base,types:['participatie'],equity_pct:'100,5'}).length,1,'≤ 100');
 assert.equal(offerFormatProblems({...base,types:['participatie'],equity_pct:'1,234'}).length,1,'două zecimale');
 assert.equal(offerFormatProblems({...base,types:['rambursare'],interest_pct:'0',loan_months:'241'}).length,1,'perioada ≤ 240');
 assert.equal(offerFormatProblems({...base,types:['profit'],profit_pct:'5',profit_months:'1,5'}).length,1,'luni întregi');
 assert.equal(offerFormatProblems({...base,types:['participatie'],equity_pct:'abc'}).length,1);
 assert.equal(offerFormatProblems({...base,types:[],equity_pct:'abc'}).length,0,'variantele nealese nu se verifică');
 assert.equal(offerFormatProblems({...base,multiple_investors:true,min_contribution:'0'}).length,1,'contribuția minimă > 0');
 assert.equal(offerFormatProblems({...base,purpose:'x'.repeat(501)}).length,1);
 assert.equal(offerFormatProblems({...base,types:['alta'],other_text:'x'.repeat(301)}).length,1);
});

test('offer: parsing ignores unknown fields; display shows only what the creator wrote',()=>{
 const o=parseOffer({types:['alta','participatie','hack'],equity_pct:'10.50',profit_pct:null,profit_months:null,interest_pct:null,loan_months:null,other_text:'Mentorat',purpose:'Utilaje',multiple_investors:true,min_contribution:'5000',terms_negotiable:true,budget:9})!;
 assert.deepEqual(o.types,['participatie','alta']);assert.ok(!('budget' in o));
 assert.deepEqual(offerLines(o),['Participație în companie: 10,5%','Altă formă de colaborare: Mentorat']);
 assert.equal(offerSummary(o),'Participație 10,5% · Altă formă · condiții negociabile');
 assert.equal(offerSummary(null),'Oferta nu este precizată încă');
 assert.match(investorsText(o),/Acceptă mai mulți investitori · contribuție minimă 5.000 EUR/);
 assert.equal(investorsText({...o,multiple_investors:false}),'Caută un singur investitor');
 assert.equal(formFromOffer(o).equity_pct,'10,5');assert.equal(formFromOffer(null).types.length,0);
 const r=parseOffer({types:['profit','rambursare'],profit_pct:15,profit_months:1,interest_pct:8,loan_months:36,purpose:'x'})!;
 assert.deepEqual(offerLines(r),['Procent din profit: 15%, timp de 1 lună','Rambursare cu dobândă: 8% pe an, în 36 luni']);
 assert.equal(parseOffer(null),null);assert.equal(parseOffer('x'),null);
});

test('projects: offer is part of the form, sent only when the project seeks investment',()=>{
 const offer={...emptyOfferForm(),types:['negociabil'] as never,purpose:'Utilaje'};
 const f=pform({title:'T',looking_for:['investitie'],offer});
 assert.deepEqual(savePayload(f).pub.offer,offerPayload(offer));
 assert.ok(!('offer' in savePayload(pform({looking_for:['colegi'],offer})).pub),'fără Investiție, oferta salvată se păstrează (nu se trimite)');
 assert.ok(formatProblems(pform({looking_for:['investitie'],offer:{...offer,types:['participatie'],equity_pct:'200'}})).some(p=>p.step===5));
 assert.equal(formatProblems(pform({looking_for:['colegi'],offer:{...offer,types:['participatie'],equity_pct:'200'}})).length,0,'oferta nu se verifică fără Investiție');
 assert.equal(projectErrorMessage('PT428'),'Completează oferta pentru investitori (pasul 6): proiectul caută investiție.');
});

test('offer migration: rules enforced in the database (publish rule, RLS, private budget)',()=>{
 const m=readFileSync(new URL('../supabase/migrations/20261229000000_investor_connections.sql',import.meta.url),'utf8');
 for(const t of ['create table if not exists public.project_offers','alter table public.project_offers enable row level security','constraint trigger projects_offer_required','deferrable initially deferred',"errcode = 'PT428'",
  'open_to_proposals boolean not null default false','create table if not exists public.invest_requests','create table if not exists public.invest_matches','invest_requests_one_pending','create table if not exists public.saved_projects',
  'revoke all on function public.send_invest_request','security invoker'])assert.ok(m.includes(t),t);
 assert.ok(!m.includes('platform_stats'),'E6 modificată: statisticile nu sunt expuse utilizatorilor');
 assert.ok(!/investor_min_budget|investor_max_budget/.test(m.slice(m.indexOf('function public.discover_investors'),m.indexOf('-- 7. Permisiuni pe funcții'))),'bugetul nu apare în lista Investitorilor');
});

// ---------------------------------------------------------------------------
// Etapa 8 · API investitori și cereri pe domenii
// ---------------------------------------------------------------------------
import {createInvestApi,defaultOppFilters,oppArgs,oppFilterCount,oppFiltersProblem,setAmounts,toggleOfferType,investorArgs,investMissing,OPP_PAGE} from '../src/real/invest.ts';
import {viewFor,pendingProposals,interestedInvestors,kindLabel} from '../src/real/collab.ts';

test('opportunities: filters, arguments and counts',()=>{
 const d=defaultOppFilters();
 assert.deepEqual(oppArgs(d,null,13),{p_search:null,p_industry:null,p_stage:null,p_city:null,p_include_remote:true,p_min_amount:null,p_max_amount:null,p_include_unknown:false,p_offer_types:null,p_after_published_at:null,p_after_id:null,p_limit:13});
 assert.equal(oppFilterCount(d),0);
 const f={...d,minAmount:'10000',maxAmount:'50000,5',includeUnknown:true,offerTypes:toggleOfferType(toggleOfferType(d,'negociabil'),'participatie').offerTypes};
 const a=oppArgs(f,{publishedAt:'t',id:'x'},13);
 assert.equal(a.p_min_amount,'10000');assert.equal(a.p_max_amount,'50000.5');assert.equal(a.p_include_unknown,true);assert.deepEqual(a.p_offer_types,['participatie','negociabil'],'ordine fixă');assert.equal(a.p_after_id,'x');
 assert.equal(oppFilterCount(f),3);
 assert.equal(oppArgs({...d,includeUnknown:true},null,13).p_include_unknown,false,'fără sumă, opțiunea nu se trimite');
 assert.equal(setAmounts({...f},{minAmount:'',maxAmount:''}).includeUnknown,false,'golirea sumelor resetează opțiunea');
 assert.match(oppFiltersProblem({...d,minAmount:'60000',maxAmount:'50000'})!,/nu poate fi mai mare/);
 assert.ok(oppFiltersProblem({...d,maxAmount:'1,234'}));assert.equal(oppFiltersProblem(d),null);
 assert.equal(oppArgs({...d,industry:'Inexistentă',stage:'MVP'},null,13).p_industry,null);
 assert.deepEqual(investorArgs({search:'  ana ',industry:'',city:' Iași '},null,13),{p_search:'ana',p_industry:null,p_city:'Iași',p_after_created_at:null,p_after_id:null,p_limit:13});
});

test('invest api: own projects dropped, offer parsed, one signing call; saved, stats, settings',async()=>{
 const row=(i:number,extra:object={})=>({id:'p'+i,title:'T'+i,summary:'S',industry:'Retail',stage:'idee',city:'',is_remote:true,looking_for:['investitie'],investment_public:1000,published_at:`2026-12-${String(10+i).padStart(2,'0')}T00:00:00Z`,owner_id:'o'+i,owner_name:'O'+i,owner_avatar_path:i<2?`o${i}/avatar.jpg`:'altcineva/avatar.jpg',offer:{types:['negociabil'],purpose:'x'},saved:i===1,investment_amount:5,...extra});
 const rows=[row(0,{owner_id:'me'}),...Array.from({length:OPP_PAGE+1},(_,i)=>row(i+1))];
 const calls:{name:string;args?:unknown}[]=[];
 const client={
  rpc:(name:string,args?:unknown)=>{calls.push({name,args});
   if(name==='discover_opportunities')return Promise.resolve({data:rows,error:null});
   if(name==='my_saved_projects')return Promise.resolve({data:[{project_id:'p1',saved_at:'t',available:true,...row(1)},{project_id:'gone',saved_at:'t',available:false}],error:null});
   return Promise.resolve({data:[],error:null})},
  storage:{from:()=>({createSignedUrls:(paths:string[])=>{calls.push({name:'sign',args:paths});return Promise.resolve({data:paths.map(p=>({path:p,signedUrl:'u/'+p,error:null})),error:null})}})},
  from:(t:string)=>({
   insert:(v:unknown)=>{calls.push({name:'insert:'+t,args:v});return Promise.resolve({error:null})},
   delete:()=>({eq:(c:string,v:string)=>{calls.push({name:'delete:'+t,args:{c,v}});return Promise.resolve({error:null})}}),
   select:(cols:string)=>({eq:(_c:string,_v:string)=>({maybeSingle:()=>Promise.resolve({data:{[cols]:true},error:null})})}),
   update:(v:unknown)=>({eq:(c:string,id:string)=>({select:()=>{calls.push({name:'update:'+t,args:{v,c,id}});return Promise.resolve({data:[{id}],error:null})}})})
  })
 };
 const api=createInvestApi(client as never);
 const r=await api.opportunities('me',defaultOppFilters(),null);
 assert.equal((calls[0].args as {p_limit:number}).p_limit,OPP_PAGE+1);
 assert.ok(!r.projects.some(p=>p.owner_id==='me'));assert.equal(r.projects.length,OPP_PAGE);assert.ok(r.next);
 assert.ok(r.projects.every(p=>!('investment_amount' in p)),'câmpurile neașteptate nu ajung în card');
 assert.deepEqual(r.projects[0].offer?.types,['negociabil']);assert.equal(r.projects[0].saved,true);
 assert.equal(calls.filter(c=>c.name==='sign').length,1);assert.deepEqual(calls.find(c=>c.name==='sign')!.args,['o1/avatar.jpg'],'doar fotografia proprie');
 const s=await api.saved();assert.equal(s.length,2);assert.equal(s[1].available,false);assert.equal(s[1].card,null,'indisponibil: fără detalii');assert.equal(s[0].card?.title,'T1');
 await api.save('p9');assert.deepEqual(calls.find(c=>c.name==='insert:saved_projects')!.args,{project_id:'p9'},'user_id implicit în baza de date');
 await api.unsave('p9');assert.deepEqual(calls.find(c=>c.name==='delete:saved_projects')!.args,{c:'project_id',v:'p9'});
 assert.equal('stats' in api,false,'fără statistici pentru utilizatori');
 assert.equal(await api.openToProposals('me'),true);
 await api.setOpenToProposals('me',false);assert.deepEqual(calls.find(c=>c.name==='update:profiles')!.args,{v:{open_to_proposals:false},c:'id',id:'me'});
});

test('invest api: missing migration is recognised; settings read tolerates it',async()=>{
 assert.ok(investMissing({code:'PGRST202'}));assert.ok(investMissing({code:'42703'}));assert.ok(!investMissing({code:'PT429'}));
 const client={from:()=>({select:()=>({eq:()=>({maybeSingle:()=>Promise.resolve({data:null,error:{code:'42703'}})})})})};
 assert.equal(await createInvestApi(client as never).openToProposals('me'),null);
});

test('collab api: investment requests loaded with the collaboration ones; tolerant to the missing migration',async()=>{
 const calls:{fn:string;args?:unknown}[]=[];
 const inv={id:'i1',project_id:'p1',project_title:'Atelier',project_available:true,kind:'interes',incoming:true,is_owner:true,other_id:'v',other_name:'Vlad',other_avatar_path:null,message:'',status:'in_asteptare',close_reason:null,created_at:'2026-12-12T00:00:00Z',responded_at:null,retry_after:null};
 const mk=(missing=false)=>({rpc:async(fn:string,args?:unknown)=>{calls.push({fn,args});
  if(fn.startsWith('my_invest'))return missing?{data:null,error:{code:'PGRST202'}}:{data:fn==='my_invest_requests'?[inv]:[],error:null};
  if(fn==='send_invest_request')return {data:[{request_id:'i2',request_status:'acceptata',match_id:'m9'}],error:null};
  return {data:fn==='my_collab_requests'?[creq({status:'refuzata',responded_at:'2026-12-13T00:00:00Z'})]:[],error:null}},storage:{from:()=>({createSignedUrls:async()=>({data:[],error:null})})}});
 const d=await createCollabApi(mk() as never).load();
 assert.deepEqual(d.requests.map(r=>[r.id,r.domain]),[['i1','investitie'],['r','colaborare']],'în așteptare primele');
 assert.equal(d.investMissing,undefined);
 const m=await createCollabApi(mk(true) as never).load();assert.equal(m.investMissing,true);assert.equal(m.requests.length,1,'colaborările rămân');
 const api=createCollabApi(mk() as never);
 assert.equal((await api.sendInvest('p1',null,'  hei ')).request_status,'acceptata');
 assert.deepEqual(calls.at(-1),{fn:'send_invest_request',args:{p_project:'p1',p_investor:null,p_message:'hei'}});
 await api.respond('i1',false,'investitie');assert.equal(calls.at(-1)!.fn,'respond_invest_request');
 await api.withdraw('i1','investitie');assert.equal(calls.at(-1)!.fn,'withdraw_invest_request');
 await api.end('m9','investitie');assert.equal(calls.at(-1)!.fn,'end_invest_match');
 await api.end('m9');assert.equal(calls.at(-1)!.fn,'end_collab_match','implicit: colaborare');
});

test('collab: each mode sees its own requests; counts for E7 and the settings warning',()=>{
 const ir=(x:Partial<CollabRequest>)=>creq({domain:'investitie',kind:'interes',...x});
 const d={requests:[
  creq({id:'c1',incoming:true}),                                    // colaborare: proprietar
  ir({id:'i1',incoming:true,is_owner:true}),                         // interes primit pentru proiectul meu
  ir({id:'i2',kind:'propunere',incoming:true,is_owner:false}),       // propunere primită ca investitor
  ir({id:'i3',incoming:false,is_owner:false,project_id:'p2'})        // interes trimis ca investitor
 ],matches:[cmatch({id:'m1',domain:'investitie',is_owner:false})]};
 assert.deepEqual(viewFor(d,'creator')!.requests.map(r=>r.id),['c1','i1']);
 assert.deepEqual(viewFor(d,'investor')!.requests.map(r=>r.id),['i2','i3']);
 assert.deepEqual(viewFor(d,'investor')!.matches.map(m=>m.id),['m1']);assert.equal(viewFor(d,'creator')!.matches.length,0);
 assert.equal(incomingPending(viewFor(d,'investor')).length,1,'insigna Investitorului: doar propunerile primite');
 assert.equal(pendingProposals(d),1);assert.equal(pendingAsMember(d),0,'investițiile nu se numără la „Vreau să mă alătur”');
 assert.equal(interestedInvestors(d,'p1'),1);assert.equal(interestedInvestors(d,'p2'),0,'interesul trimis de mine nu se numără');
 assert.equal(pairState(d,'p1','o',NOW,'investitie').kind,'match','Match-ul de investiție are prioritate');
 assert.equal(pairState(d,'p2','o',NOW,'investitie').kind,'sent');
 assert.equal(pairState({requests:[ir({incoming:true,is_owner:true})],matches:[]},'p1','o',NOW).kind,'none','domeniul colaborare nu vede investițiile');
 assert.equal(kindLabel({kind:'interes',incoming:true}),'Investitor interesat');assert.equal(kindLabel({kind:'propunere',incoming:false}),'Propunere trimisă');
 assert.equal(statusText(ir({status:'inchisa',close_reason:'persoana_indisponibila'})),'Închisă automat: investitorul nu mai acceptă propuneri');
 assert.equal(statusText(ir({status:'inchisa',close_reason:'proiect_indisponibil'})),'Închisă automat: proiectul nu mai caută investiție');
 assert.match(collabErrorMessage({code:'PGRST202'},'investitie'),/20261229000000_investor_connections/);
 assert.match(collabErrorMessage({code:'PT404'},'investitie'),/nu mai caută investiție/);
});

test('admin (etapa 9): API, conversie, erori; accesul este decis de baza de date',async()=>{
 const calls:string[]=[];
 const mk=(res:Record<string,{data:unknown;error:unknown}>)=>({rpc:(name:string)=>{calls.push(name);return Promise.resolve(res[name])}}) as never;
 const row={users_total:'5',users_creators:4,users_investors:2,users_both:1,projects_total:3,projects_published:2,projects_draft:1,creator_matches_total:2,creator_matches_active:1,creator_matches_ended:1,investor_connections_total:1,investor_connections_active:1,investor_connections_ended:0,generated_at:'2026-12-18T10:00:00Z'};
 const api=createAdminApi(mk({am_i_admin:{data:true,error:null},admin_platform_stats:{data:[row],error:null}}));
 assert.equal(await api.amIAdmin(),true);
 assert.deepEqual(await api.stats(),{users:{total:5,creators:4,investors:2,both:1},projects:{total:3,published:2,drafts:1},creatorMatches:{total:2,active:1,ended:1},investorConnections:{total:1,active:1,ended:0},generatedAt:'2026-12-18T10:00:00Z'});
 assert.deepEqual(calls,['am_i_admin','admin_platform_stats']);
 assert.equal(await createAdminApi(mk({am_i_admin:{data:false,error:null}})).amIAdmin(),false);
 assert.equal(await createAdminApi(mk({am_i_admin:{data:null,error:{code:'PGRST202'}}})).amIAdmin(),false,'migrare lipsă → cont obișnuit');
 await assert.rejects(createAdminApi(mk({am_i_admin:{data:null,error:{code:'500'}}})).amIAdmin());
 await assert.rejects(createAdminApi(mk({admin_platform_stats:{data:null,error:{code:'42501'}}})).stats());
 assert.equal(statsFromRow({users_total:-3,projects_total:'x'}).users.total,0,'valori invalide → 0, fără NaN');
 assert.match(adminErrorMessage({code:'42501'}),/Acces restricționat/);
 assert.match(adminErrorMessage({code:'PGRST202'}),/20261230000000_admin_panel/);
 assert.ok(adminMissing({code:'42883'})&&!adminMissing({code:'42501'}));
 assert.equal(share(1,3),33);assert.equal(share(0,0),0);
 const m=readFileSync(new URL('../supabase/migrations/20261230000000_admin_panel.sql',import.meta.url),'utf8');
 for(const t of ['create table if not exists private.admins','alter table private.admins enable row level security','revoke all on table private.admins from public, anon, authenticated',
  "errcode = '42501'",'create trigger profiles_block_admin','create trigger admins_require_no_profile','revoke all on function public.admin_platform_stats() from public, anon'])assert.ok(m.includes(t),t);
 assert.ok(!/profile_roles_allowed|insert into public\.profile_roles/.test(m),'rolul de administrator nu este un rol de profil');
 const signup=readFileSync(new URL('../src/real/RealApp.tsx',import.meta.url),'utf8');assert.ok(!/role.{0,20}['"]admin['"]/.test(signup),'„admin” nu poate fi ales în interfață');
});

test('admin (etapa 9.1-A): migrarea statisticilor extinse păstrează regulile de acces și confidențialitate',()=>{
 const m=readFileSync(new URL('../supabase/migrations/20261231000000_admin_dashboard.sql',import.meta.url),'utf8');
 for(const t of ['create table if not exists private.stats_meta','create table if not exists private.stats_excluded','create table if not exists private.user_activity_days','create table if not exists private.stat_events',
  'alter table private.stat_events enable row level security','alter table private.user_activity_days enable row level security',
  'revoke all on table private.stats_meta, private.stats_excluded, private.user_activity_days, private.stat_events',
  "if not private.is_admin(auth.uid()) then","errcode = '42501'","revoke all on function public.admin_dashboard(text) from public, anon",
  "interval '13 months'",'email_confirmed_at is not null','private.stats_is_excluded'])assert.ok(m.includes(t),t);
 assert.ok(!/service_role|disable row level security|create policy/i.test(m),'fără service_role, fără RLS dezactivat, fără politici noi');
 assert.ok(!/message|display_name|email\b(?!_confirmed)|investment_amount|monthly_revenue|investor_min_budget/.test(m.replace(/--.*$/gm,'')),'jurnalul și rezultatul nu folosesc mesaje, nume, emailuri sau date financiare private');
 assert.ok(!/create or replace function public\.admin_platform_stats/.test(m),'funcția existentă admin_platform_stats nu este modificată');
});
