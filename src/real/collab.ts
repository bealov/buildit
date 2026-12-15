// Etapa 7 · Cereri de colaborare și Match reciproc (conturi reale).
// Toate regulile (cine poate trimite, dubluri, 30 de zile, limite, Match reciproc, contact) sunt aplicate în baza de date
// de funcțiile din supabase/migrations/20261220000000_collab_requests.sql. Aici: apelurile, textele și stările de afișare.
import type {SupabaseClient} from '@supabase/supabase-js';

export const MESSAGE_MAX=500;
export const DAILY_LIMIT=20;
export const PENDING_LIMIT=30;
export const RETRY_DAYS=30;

export type RequestKind='invitatie'|'solicitare';
export type RequestStatus='in_asteptare'|'acceptata'|'refuzata'|'retrasa'|'inchisa';
export type CollabRequest={id:string;project_id:string;project_title:string;project_available:boolean;kind:RequestKind;incoming:boolean;
 other_id:string;other_name:string;other_avatar_path:string|null;other_avatar_url?:string;message:string;status:RequestStatus;close_reason:'proiect_indisponibil'|'persoana_indisponibila'|null;
 created_at:string;responded_at:string|null;retry_after:string|null};
export type CollabMatch={id:string;project_id:string|null;project_title:string;project_available:boolean;is_owner:boolean;
 other_id:string;other_name:string;other_avatar_path:string|null;other_avatar_url?:string;via:'acceptare'|'reciproc';first_matched_at:string;matched_at:string;
 ended_at:string|null;ended_by_me:boolean|null;retry_after:string|null;other_email:string|null;other_link:string|null};
export type SendResult={request_id:string|null;request_status:'in_asteptare'|'acceptata'|'match';match_id:string|null};
export type RespondResult={request_status:'acceptata'|'refuzata';match_id:string|null};
export type CollabData={requests:CollabRequest[];matches:CollabMatch[]};

export type CollabApi={
 /** Proprietarul: invitație (person obligatoriu). Altcineva: solicitare către proprietar (person omis). */
 send(project:string,person?:string|null,message?:string):Promise<SendResult>;
 respond(request:string,accept:boolean):Promise<RespondResult>;
 withdraw(request:string):Promise<void>;
 end(match:string):Promise<void>;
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
  async respond(request,accept){return first<RespondResult>(await rpc('respond_collab_request',{p_request:request,p_accept:accept}))},
  async withdraw(request){await rpc('withdraw_collab_request',{p_request:request})},
  async end(match){await rpc('end_collab_match',{p_match:match})},
  async load(){
   const [requests,matches]=await Promise.all([rpc<CollabRequest[]>('my_collab_requests'),rpc<CollabMatch[]>('my_collab_matches')]);
   const data={requests:requests??[],matches:matches??[]};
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

/** Mesaje pentru erorile întoarse de baza de date. PT423 păstrează mesajul serverului (conține data de la care se poate retrimite). */
export function collabErrorMessage(e:unknown){
 const code=errorCode(e),server=(e as ErrLike)?.message??'';
 switch(code){
  case 'PT423':return server||`Poți trimite din nou după ${RETRY_DAYS} de zile.`;
  case 'PT429':return server||'Ai atins limita de cereri. Încearcă mai târziu.';
  case 'PT412':return 'Activează „Vreau să mă alătur unui proiect” ca să poți cere alăturarea.';
  case 'PT404':return 'Proiectul sau persoana nu mai este disponibilă pentru colaborare.';
  case 'PT409':return 'Cererea a fost modificată între timp (de exemplu, pe alt dispozitiv). Lista a fost actualizată.';
  case '22001':return `Mesajul poate avea cel mult ${MESSAGE_MAX} de caractere.`;
  case '42501':return 'Acțiunea nu este permisă pentru contul tău.';
  case 'PGRST202':case '42883':case 'PGRST205':case '42P01':return 'Cererile de colaborare nu sunt încă disponibile în baza de date. Aplică în Supabase migrarea 20261220000000_collab_requests.sql.';
  default:return 'Acțiunea nu a reușit. Verifică conexiunea și încearcă din nou.';
 }
}
export const isMissingMigration=(e:unknown)=>['PGRST202','42883','PGRST205','42P01'].includes(errorCode(e));

// ---------------------------------------------------------------------------
// Stări derivate (afișare)
// ---------------------------------------------------------------------------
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
export function pairState(d:CollabData|null,project:string,other:string,now=Date.now()):PairState{
 if(!d)return {kind:'none'};
 const match=d.matches.find(m=>m.project_id===project&&m.other_id===other);
 if(match&&!match.ended_at)return {kind:'match',match};
 const pending=d.requests.find(r=>r.project_id===project&&r.other_id===other&&r.status==='in_asteptare');
 if(pending)return pending.incoming?{kind:'received',request:pending}:{kind:'sent',request:pending};
 const refused=d.requests.filter(r=>r.project_id===project&&r.other_id===other&&r.status==='refuzata'&&!r.incoming&&r.retry_after&&Date.parse(r.retry_after)>now)
  .sort((a,b)=>Date.parse(b.retry_after!)-Date.parse(a.retry_after!))[0];
 if(refused)return {kind:'blocked',until:refused.retry_after!,reason:'refuz'};
 if(match?.retry_after&&Date.parse(match.retry_after)>now)return {kind:'blocked',until:match.retry_after,reason:'incheiere'};
 return {kind:'none'};
}

/** Pentru Setări: câte cereri în așteptare se vor închide dacă persoana debifează „Vreau să mă alătur unui proiect”.
 *  (Cele în care ea ar fi membrul echipei: invitații primite și solicitări trimise.) */
export const pendingAsMember=(d:CollabData|null)=>(d?.requests??[]).filter(r=>r.status==='in_asteptare'&&(r.kind==='invitatie'?r.incoming:!r.incoming)).length;

const dateFmt=new Intl.DateTimeFormat('ro-RO',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Bucharest'});
export const dateText=(iso:string|null|undefined)=>iso?dateFmt.format(new Date(iso)):'';

export const kindLabel=(r:Pick<CollabRequest,'kind'|'incoming'>)=>r.kind==='invitatie'?(r.incoming?'Te invită în proiect':'Invitație trimisă'):(r.incoming?'Vrea să se alăture':'Solicitare de alăturare');

export function statusText(r:CollabRequest){
 switch(r.status){
  case 'in_asteptare':return 'În așteptare';
  case 'acceptata':return 'Acceptată · Match';
  case 'refuzata':return r.incoming?'Refuzată de tine':r.retry_after?`Refuzată · o poți trimite din nou după ${dateText(r.retry_after)}`:'Refuzată';
  case 'retrasa':return 'Retrasă de tine'; // destinatarul nu mai vede cererile retrase
  case 'inchisa':return r.close_reason==='persoana_indisponibila'?'Închisă automat: persoana nu mai caută un proiect':'Închisă automat: proiectul nu mai este disponibil';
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
