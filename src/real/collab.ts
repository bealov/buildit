// Etapa 7 · Cereri de colaborare și Match reciproc (conturi reale). Etapa 8 · aceleași reguli pentru investitori.
// Toate regulile (cine poate trimite, dubluri, 30 de zile, limite, Match reciproc, contact) sunt aplicate în baza de date
// de funcțiile din supabase/migrations/20261220000000_collab_requests.sql și 20261229000000_investor_connections.sql.
// Aici: apelurile, textele și stările de afișare. Cele două domenii au tabele și limite separate.
import type {SupabaseClient} from '@supabase/supabase-js';

export const MESSAGE_MAX=500;
export const DAILY_LIMIT=20;
export const PENDING_LIMIT=30;
export const RETRY_DAYS=30;

/** colaborare: invitație (proprietar → membru) / solicitare (membru → proprietar).
 *  investitie: propunere (Creator → Investitor) / interes (Investitor → Creator). */
export type Domain='colaborare'|'investitie';
export type RequestKind='invitatie'|'solicitare'|'propunere'|'interes';
export type RequestStatus='in_asteptare'|'acceptata'|'refuzata'|'retrasa'|'inchisa';
export type CollabRequest={id:string;domain:Domain;project_id:string;project_title:string;project_available:boolean;kind:RequestKind;incoming:boolean;
 /** Utilizatorul curent este proprietarul proiectului. */
 is_owner:boolean;
 other_id:string;other_name:string;other_avatar_path:string|null;other_avatar_url?:string;message:string;status:RequestStatus;close_reason:'proiect_indisponibil'|'persoana_indisponibila'|null;
 created_at:string;responded_at:string|null;retry_after:string|null};
export type CollabMatch={id:string;domain:Domain;project_id:string|null;project_title:string;project_available:boolean;is_owner:boolean;
 other_id:string;other_name:string;other_avatar_path:string|null;other_avatar_url?:string;via:'acceptare'|'reciproc';first_matched_at:string;matched_at:string;
 ended_at:string|null;ended_by_me:boolean|null;retry_after:string|null;other_email:string|null;other_link:string|null};
export type SendResult={request_id:string|null;request_status:'in_asteptare'|'acceptata'|'match';match_id:string|null};
export type RespondResult={request_status:'acceptata'|'refuzata';match_id:string|null};
/** investMissing: migrarea etapei 8 nu este aplicată (cererile de colaborare funcționează în continuare). */
export type CollabData={requests:CollabRequest[];matches:CollabMatch[];investMissing?:boolean};

export type CollabApi={
 /** Proprietarul: invitație (person obligatoriu). Altcineva: solicitare către proprietar (person omis). */
 send(project:string,person?:string|null,message?:string):Promise<SendResult>;
 /** Etapa 8 · Proprietarul: propunere către investitor (investor obligatoriu). Investitorul: „Sunt interesat” (investor omis). */
 sendInvest(project:string,investor?:string|null,message?:string):Promise<SendResult>;
 respond(request:string,accept:boolean,domain?:Domain):Promise<RespondResult>;
 withdraw(request:string,domain?:Domain):Promise<void>;
 end(match:string,domain?:Domain):Promise<void>;
 load():Promise<CollabData>;
 /** Activează „Vreau să mă alătur unui proiect” (coloană pe care utilizatorul o poate modifica oricum din Setări). */
 enableJoin(userId:string):Promise<void>;
};

const AVATARS='avatars';
/** Doar fotografia proprie a persoanei (folderul ei), ca în „Descoperă oameni”. */
export const photoPath=(id:string,path:string|null)=>path===`${id}/avatar.jpg`?path:null;
const first=<T>(data:unknown):T=>(Array.isArray(data)?data[0]:data) as T;

export function createCollabApi(client:SupabaseClient):CollabApi{
 const rpc=async<T>(fn:string,args?:Record<string,unknown>)=>{const {data,error}=await client.rpc(fn,args);if(error)throw error;return data as T};
 return {
  async send(project,person,message){return first<SendResult>(await rpc('send_collab_request',{p_project:project,p_person:person??null,p_message:cleanMessage(message??'')||null}))},
  async sendInvest(project,investor,message){return first<SendResult>(await rpc('send_invest_request',{p_project:project,p_investor:investor??null,p_message:cleanMessage(message??'')||null}))},
  async respond(request,accept,domain='colaborare'){return first<RespondResult>(await rpc(domain==='investitie'?'respond_invest_request':'respond_collab_request',{p_request:request,p_accept:accept}))},
  async withdraw(request,domain='colaborare'){await rpc(domain==='investitie'?'withdraw_invest_request':'withdraw_collab_request',{p_request:request})},
  async end(match,domain='colaborare'){await rpc(domain==='investitie'?'end_invest_match':'end_collab_match',{p_match:match})},
  async load(){
   // Cererile de investiție sunt opționale: fără migrarea etapei 8, cererile de colaborare se afișează în continuare.
   const invest=Promise.all([rpc<CollabRequest[]>('my_invest_requests'),rpc<CollabMatch[]>('my_invest_matches')]).then(([r,m])=>({r:r??[],m:m??[],missing:false}),
    (e:unknown)=>{if(isMissingMigration(e))return {r:[] as CollabRequest[],m:[] as CollabMatch[],missing:true};throw e});
   const [requests,matches,inv]=await Promise.all([rpc<CollabRequest[]>('my_collab_requests'),rpc<CollabMatch[]>('my_collab_matches'),invest]);
   const data:CollabData={
    requests:[...(requests??[]).map(r=>({...r,domain:'colaborare' as const,is_owner:r.kind==='invitatie'?!r.incoming:r.incoming})),...inv.r.map(r=>({...r,domain:'investitie' as const}))],
    matches:[...(matches??[]).map(m=>({...m,domain:'colaborare' as const})),...inv.m.map(m=>({...m,domain:'investitie' as const}))],
    ...(inv.missing?{investMissing:true}:{})};
   const at=(x:{responded_at?:string|null;created_at?:string})=>Date.parse(x.responded_at??x.created_at??'')||0;
   data.requests.sort((a,b)=>Number(b.status==='in_asteptare')-Number(a.status==='in_asteptare')||at(b)-at(a));
   data.matches.sort((a,b)=>Number(!b.ended_at)-Number(!a.ended_at)||Date.parse(b.matched_at)-Date.parse(a.matched_at));
   // Fotografiile: același mecanism ca în „Descoperă oameni” — URL-uri temporare, bucket privat, un singur apel.
   const rows=[...data.requests,...data.matches];
   const paths=[...new Set(rows.map(r=>photoPath(r.other_id,r.other_avatar_path)).filter((p):p is string=>!!p))];
   if(paths.length){
    try{
     const signed=await client.storage.from(AVATARS).createSignedUrls(paths,3600);
     const urls=new Map((signed.data??[]).filter(s=>s.signedUrl&&!s.error).map(s=>[s.path,s.signedUrl]));
     for(const r of rows){const p=photoPath(r.other_id,r.other_avatar_path);if(p)r.other_avatar_url=urls.get(p)??undefined}
    }catch{/* fără fotografii: rămân inițialele */}
   }
   return data;
  },
  async enableJoin(userId){const {error}=await client.from('profiles').update({wants_to_join:true}).eq('id',userId);if(error)throw error}
 };
}

/** Spațiile de la capete nu contează; restul mesajului rămâne cum l-a scris utilizatorul. */
export const cleanMessage=(m:string)=>m.trim();
export const messageProblem=(m:string)=>cleanMessage(m).length>MESSAGE_MAX?`Mesajul poate avea cel mult ${MESSAGE_MAX} de caractere.`:null;

type ErrLike={code?:string;message?:string}|null|undefined;
export const errorCode=(e:unknown)=>(e as ErrLike)?.code??'';

/** Mesaje pentru erorile întoarse de baza de date. PT423 și PT429 păstrează mesajul serverului (conțin data sau limita). */
export function collabErrorMessage(e:unknown,domain:Domain='colaborare'){
 const code=errorCode(e),server=(e as ErrLike)?.message??'';
 const invest=domain==='investitie';
 switch(code){
  case 'PT423':return server||`Poți trimite din nou după ${RETRY_DAYS} de zile.`;
  case 'PT429':return server||'Ai atins limita de cereri. Încearcă mai târziu.';
  case 'PT412':return 'Activează „Vreau să mă alătur unui proiect” ca să poți cere alăturarea.';
  case 'PT404':return invest?'Proiectul nu mai caută investiție sau investitorul nu mai acceptă propuneri.':'Proiectul sau persoana nu mai este disponibilă pentru colaborare.';
  case 'PT409':return 'Cererea a fost modificată între timp (de exemplu, pe alt dispozitiv). Lista a fost actualizată.';
  case '22001':return `Mesajul poate avea cel mult ${MESSAGE_MAX} de caractere.`;
  case '42501':return invest?'Doar investitorii își pot arăta interesul, iar doar proprietarul își poate propune proiectul.':'Acțiunea nu este permisă pentru contul tău.';
  case 'PGRST202':case '42883':case 'PGRST205':case '42P01':return invest?INVEST_MIGRATION:'Cererile de colaborare nu sunt încă disponibile în baza de date. Aplică în Supabase migrarea 20261220000000_collab_requests.sql.';
  default:return 'Acțiunea nu a reușit. Verifică conexiunea și încearcă din nou.';
 }
}
export const INVEST_MIGRATION='Conexiunile cu investitorii nu sunt încă disponibile în baza de date. Aplică în Supabase migrarea 20261229000000_investor_connections.sql.';
export function isMissingMigration(e:unknown){return ['PGRST202','42883','PGRST205','42P01'].includes(errorCode(e))}

// ---------------------------------------------------------------------------
// Stări derivate (afișare)
// ---------------------------------------------------------------------------
/** Ce vede fiecare mod: Creator = colaborările + investițiile în proiectele proprii; Investitor = investițiile în care este investitorul.
 *  (Un cont cu ambele roluri nu își amestecă cererile între moduri.) */
export function viewFor(d:CollabData|null,mode:'creator'|'investor'):CollabData|null{
 if(!d)return d;
 const keep=(x:{domain:Domain;is_owner:boolean})=>mode==='investor'?x.domain==='investitie'&&!x.is_owner:x.domain==='colaborare'||x.is_owner;
 return {...d,requests:d.requests.filter(keep),matches:d.matches.filter(keep)};
}
export const incomingPending=(d:CollabData|null)=>(d?.requests??[]).filter(r=>r.incoming&&r.status==='in_asteptare');
export const outgoingPending=(d:CollabData|null)=>(d?.requests??[]).filter(r=>!r.incoming&&r.status==='in_asteptare');
export const activeMatches=(d:CollabData|null)=>(d?.matches??[]).filter(m=>!m.ended_at);
export const pastMatches=(d:CollabData|null)=>(d?.matches??[]).filter(m=>!!m.ended_at);

export type PairState=
 |{kind:'none'}
 |{kind:'match';match:CollabMatch}
 |{kind:'sent';request:CollabRequest}
 |{kind:'received';request:CollabRequest}
 |{kind:'blocked';until:string;reason:'refuz'|'incheiere'};

/** Starea relației cu o persoană pentru un proiect (în ambele sensuri), din perspectiva utilizatorului curent.
 *  „blocked” doar pentru același sens în care ar trimite el (după un refuz) sau după o conexiune încheiată de celălalt. */
export function pairState(d:CollabData|null,project:string,other:string,now=Date.now(),domain:Domain='colaborare'):PairState{
 if(!d)return {kind:'none'};
 const match=d.matches.find(m=>m.domain===domain&&m.project_id===project&&m.other_id===other);
 if(match&&!match.ended_at)return {kind:'match',match};
 const pending=d.requests.find(r=>r.domain===domain&&r.project_id===project&&r.other_id===other&&r.status==='in_asteptare');
 if(pending)return pending.incoming?{kind:'received',request:pending}:{kind:'sent',request:pending};
 const refused=d.requests.filter(r=>r.domain===domain&&r.project_id===project&&r.other_id===other&&r.status==='refuzata'&&!r.incoming&&r.retry_after&&Date.parse(r.retry_after)>now)
  .sort((a,b)=>Date.parse(b.retry_after!)-Date.parse(a.retry_after!))[0];
 if(refused)return {kind:'blocked',until:refused.retry_after!,reason:'refuz'};
 if(match?.retry_after&&Date.parse(match.retry_after)>now)return {kind:'blocked',until:match.retry_after,reason:'incheiere'};
 return {kind:'none'};
}

/** Pentru Setări: câte cereri în așteptare se vor închide dacă persoana debifează „Vreau să mă alătur unui proiect”.
 *  (Cele în care ea ar fi membrul echipei: invitații primite și solicitări trimise.) */
export const pendingAsMember=(d:CollabData|null)=>(d?.requests??[]).filter(r=>r.domain==='colaborare'&&r.status==='in_asteptare'&&(r.kind==='invitatie'?r.incoming:!r.incoming)).length;
/** Pentru Setări (Investitor): propunerile primite în așteptare se închid dacă oprește „Accept propuneri de la Creatori”. */
export const pendingProposals=(d:CollabData|null)=>(d?.requests??[]).filter(r=>r.domain==='investitie'&&r.kind==='propunere'&&r.incoming&&r.status==='in_asteptare').length;
/** E7: câți investitori și-au arătat interesul pentru un proiect propriu (în așteptare). Vizibil doar proprietarului. */
export const interestedInvestors=(d:CollabData|null,project:string)=>(d?.requests??[]).filter(r=>r.domain==='investitie'&&r.is_owner&&r.kind==='interes'&&r.status==='in_asteptare'&&r.project_id===project).length;

const dateFmt=new Intl.DateTimeFormat('ro-RO',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Bucharest'});
export const dateText=(iso:string|null|undefined)=>iso?dateFmt.format(new Date(iso)):'';

export function kindLabel(r:Pick<CollabRequest,'kind'|'incoming'>){
 switch(r.kind){
  case 'invitatie':return r.incoming?'Te invită în proiect':'Invitație trimisă';
  case 'solicitare':return r.incoming?'Vrea să se alăture':'Solicitare de alăturare';
  case 'propunere':return r.incoming?'Îți propune proiectul':'Propunere trimisă';
  case 'interes':return r.incoming?'Investitor interesat':'Interes trimis';
 }
}

export function statusText(r:CollabRequest){
 switch(r.status){
  case 'in_asteptare':return 'În așteptare';
  case 'acceptata':return 'Acceptată · Match';
  case 'refuzata':return r.incoming?'Refuzată de tine':r.retry_after?`Refuzată · o poți trimite din nou după ${dateText(r.retry_after)}`:'Refuzată';
  case 'retrasa':return 'Retrasă de tine'; // destinatarul nu mai vede cererile retrase
  case 'inchisa':return r.domain==='investitie'
   ?r.close_reason==='persoana_indisponibila'?'Închisă automat: investitorul nu mai acceptă propuneri':'Închisă automat: proiectul nu mai caută investiție'
   :r.close_reason==='persoana_indisponibila'?'Închisă automat: persoana nu mai caută un proiect':'Închisă automat: proiectul nu mai este disponibil';
 }
}

/** Ce vede utilizatorul despre contactul celuilalt într-un Match activ (fără a ghici de ce lipsește). */
export function contactText(m:CollabMatch){
 if(m.ended_at)return 'Conexiunea este încheiată. Datele de contact nu mai sunt afișate.';
 if(!m.other_email&&!m.other_link)return `${m.other_name} nu a ales să își afișeze datele de contact după Match.`;
 return '';
}

export function endedText(m:CollabMatch){
 if(!m.ended_at)return '';
 const who=m.ended_by_me?'de tine':`de ${m.other_name}`;
 return `Încheiată ${who} la ${dateText(m.ended_at)}.`+(m.retry_after?` Poți trimite o cerere nouă pentru acest proiect după ${dateText(m.retry_after)}.`:'');
}
