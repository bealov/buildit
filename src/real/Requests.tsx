// Etapa 7 · Interfața pentru cereri de colaborare și Match reciproc (conturi reale).
// Regulile sunt aplicate în baza de date; aici doar se afișează starea și se trimit acțiunile.
import React,{useState,type ReactNode} from 'react';
import {Check,Send,UserPlus,Link2,Mail,Heart} from 'lucide-react';
import {Button,Empty,Modal} from '../ui';
import {Avatar} from '../ProfilePhoto';
import {RefreshButton} from './FilterPanel';
import {canFindPeople,projectTitle} from './people.ts';
import type {PublicProject} from './projects.ts';
import {MESSAGE_MAX,activeMatches,cleanMessage,collabErrorMessage,contactText,dateText,endedText,errorCode,incomingPending,kindLabel,
 messageProblem,outgoingPending,pairState,pastMatches,statusText,type CollabApi,type CollabData,type CollabMatch,type CollabRequest,type SendResult} from './collab.ts';

export type CollabTab='received'|'sent'|'matches';
/** Starea cererilor păstrată în aplicație (încărcată o dată, reîmprospătată după fiecare acțiune). */
export type CollabState={data:CollabData|null;status:'idle'|'loading'|'ready'|'error';error?:string};
export type MatchNotice={project:string;other:string;domain?:'colaborare'|'investitie'};
type Ctx={api:CollabApi;refresh:()=>Promise<void>;notify:(t:string)=>void;onMatch:(m:MatchNotice)=>void};

/** Tratează rezultatul unei trimiteri: cerere nouă, Match reciproc sau Match deja existent. */
export function sendOutcome(r:SendResult,kind:'invitatie'|'solicitare',other:string,project:string,ctx:Pick<Ctx,'notify'|'onMatch'>){
 if(r.request_status==='acceptata')ctx.onMatch({project,other});
 else if(r.request_status==='match')ctx.notify(`Aveți deja un Match pentru «${project}».`);
 else ctx.notify(kind==='invitatie'?`Invitația pentru «${project}» a fost trimisă.`:`Solicitarea pentru «${project}» a fost trimisă.`);
}

// ---------------------------------------------------------------------------
// Fila „Cereri”: Primite · Trimise · Match-uri
// ---------------------------------------------------------------------------
/** mode: Creator vede colaborările și investițiile în proiectele proprii; Investitor vede doar investițiile (vezi viewFor). */
export function RequestsView({state,tab,setTab,ctx,nav,switcher,mode='creator'}:{state:CollabState;tab:CollabTab;setTab:(t:CollabTab)=>void;ctx:Ctx;nav:(r:string)=>void;switcher?:ReactNode;mode?:'creator'|'investor'}){
 const [busy,setBusy]=useState(''),[error,setError]=useState('');
 const [confirm,setConfirm]=useState<null|{kind:'refuse';r:CollabRequest}|{kind:'end';m:CollabMatch}>(null);
 const d=state.data;
 const incoming=incomingPending(d),outgoing=outgoingPending(d),active=activeMatches(d),past=pastMatches(d);
 const historyIn=(d?.requests??[]).filter(r=>r.incoming&&r.status!=='in_asteptare'&&r.status!=='retrasa'); // retrasele: doar expeditorul (și în baza de date)
 const historyOut=(d?.requests??[]).filter(r=>!r.incoming&&r.status!=='in_asteptare');
 const investor=mode==='investor',mixed=!investor&&(!!d?.requests.some(r=>r.domain==='investitie')||!!d?.matches.some(m=>m.domain==='investitie'));
 const run=async(id:string,domain:CollabRequest['domain'],fn:()=>Promise<void>)=>{if(busy)return;setBusy(id);setError('');try{await fn()}catch(e){setError(collabErrorMessage(e,domain));if(errorCode(e)==='PT409')await ctx.refresh()}finally{setBusy('');setConfirm(null)}};
 const accept=(r:CollabRequest)=>run(r.id,r.domain,async()=>{const res=await ctx.api.respond(r.id,true,r.domain);await ctx.refresh();if(res.request_status==='acceptata')ctx.onMatch({project:r.project_title,other:r.other_name,domain:r.domain})});
 const refuse=(r:CollabRequest)=>run(r.id,r.domain,async()=>{await ctx.api.respond(r.id,false,r.domain);await ctx.refresh();ctx.notify('Cererea a fost refuzată.')});
 const withdraw=(r:CollabRequest)=>run(r.id,r.domain,async()=>{await ctx.api.withdraw(r.id,r.domain);await ctx.refresh();ctx.notify('Cererea a fost retrasă.')});
 const end=(m:CollabMatch)=>run(m.id,m.domain,async()=>{await ctx.api.end(m.id,m.domain);await ctx.refresh();ctx.notify('Conexiunea a fost încheiată.')});
 const tabs:[CollabTab,string][]=[['received',`Primite${incoming.length?` (${incoming.length})`:''}`],['sent','Trimise'],['matches',`Match-uri${active.length?` (${active.length})`:''}`]];

 let body:ReactNode;
 if(state.status==='error'&&!d)body=<Empty>{state.error??'Cererile nu au putut fi încărcate.'}<Button onClick={()=>void ctx.refresh()}>Încearcă din nou</Button></Empty>;
 else if(!d)body=<Empty>Se încarcă cererile…</Empty>;
 else if(tab==='received')body=<>
  {incoming.length?incoming.map(r=><RequestCard key={r.id} r={r} nav={nav} showDomain={mixed}>
   <div className="actions"><Button onClick={()=>void accept(r)} disabled={!!busy}><Check size={16}/> Acceptă</Button><Button secondary onClick={()=>setConfirm({kind:'refuse',r})} disabled={!!busy}>Refuză</Button></div>
  </RequestCard>):<Empty>{investor?'Nu ai propuneri primite în așteptare. Propunerile creatorilor apar aici dacă activezi în Setări „Accept propuneri de la Creatori”.':'Nu ai cereri primite în așteptare. Invitațiile în proiecte, solicitările de alăturare și interesul investitorilor pentru proiectele tale apar aici.'}</Empty>}
  <History list={historyIn} nav={nav} showDomain={mixed}/>
 </>;
 else if(tab==='sent')body=<>
  {outgoing.length?outgoing.map(r=><RequestCard key={r.id} r={r} nav={nav} showDomain={mixed}>
   <div className="actions"><Button secondary onClick={()=>void withdraw(r)} disabled={!!busy}>Retrage cererea</Button></div>
  </RequestCard>):<Empty>{investor?'Nu ai cereri trimise în așteptare. Îți poți arăta interesul din Oportunități sau din pagina unui proiect.':'Nu ai cereri trimise în așteptare. Poți invita o persoană din profilul ei, poți cere să te alături din pagina unui proiect sau poți propune un proiect unui investitor.'}</Empty>}
  <History list={historyOut} nav={nav} showDomain={mixed}/>
 </>;
 else body=<>
  {active.length?active.map(m=><MatchCard key={m.id} m={m} nav={nav} showDomain={mixed}><button className="text-button danger" onClick={()=>setConfirm({kind:'end',m})} disabled={!!busy}>Încheie conexiunea</button></MatchCard>)
   :<Empty>Nu ai încă niciun Match. Un Match apare când o cerere este acceptată sau când amândoi v-ați arătat interesul pentru același proiect.</Empty>}
  {(investor||mixed)&&<p className="caption">Match-urile cu investitori înseamnă intenția reciprocă de a începe o discuție. Nu reprezintă investiții și nu creează obligații.</p>}
  <p className="caption">Datele tale de contact apar doar persoanelor cu care ai un Match activ și doar dacă le activezi în Setări → „Vizibilitate după Match”. Datele financiare private și linkurile spre plan rămân vizibile doar proprietarului proiectului.</p>
  {past.length>0&&<><h3 className="history-title">Conexiuni încheiate</h3>{past.map(m=><MatchCard key={m.id} m={m} nav={nav} showDomain={mixed}/>)}</>}
 </>;

 return <section className="requests" aria-label={investor?'Cereri de investiție':'Cereri'}>
  {switcher}
  <div className="segmented request-tabs" role="tablist" aria-label="Cereri">{tabs.map(([id,label])=><button key={id} role="tab" aria-selected={tab===id} className={tab===id?'active':''} onClick={()=>{setTab(id);setError('')}}>{label}</button>)}</div>
  <div className="list-refresh"><RefreshButton onClick={()=>void ctx.refresh()}/></div>
  {error&&<p className="error" role="alert">{error}</p>}
  {state.status==='error'&&d&&<p className="error" role="alert">{state.error}</p>}
  {investor&&d?.investMissing&&<p className="notice" role="note">{collabErrorMessage({code:'PGRST202'},'investitie')}</p>}
  {body}
  {confirm?.kind==='refuse'&&<Modal title="Refuzi cererea?" onClose={()=>setConfirm(null)}><p>{confirm.r.other_name} nu va mai putea trimite aceeași cerere pentru «{confirm.r.project_title}» timp de 30 de zile. Tu poți trimite oricând o cerere în celălalt sens.</p><Button onClick={()=>void refuse(confirm.r)} disabled={!!busy}>Refuză cererea</Button><Button secondary onClick={()=>setConfirm(null)}>Anulează</Button></Modal>}
  {confirm?.kind==='end'&&<Modal title="Închei conexiunea?" onClose={()=>setConfirm(null)}><p>Conexiunea cu {confirm.m.other_name} pentru «{confirm.m.project_title}» se încheie pentru amândoi. Datele de contact nu vor mai fi afișate niciunuia dintre voi.</p><p className="caption">{confirm.m.other_name} va putea trimite o cerere nouă pentru acest proiect după 30 de zile. Tu poți trimite oricând.</p><Button onClick={()=>void end(confirm.m)} disabled={!!busy}>Încheie conexiunea</Button><Button secondary onClick={()=>setConfirm(null)}>Anulează</Button></Modal>}
 </section>;
}

function Person({id,name,photo,nav}:{id:string;name:string;photo?:string;nav:(r:string)=>void}){
 return <button className="request-person" aria-label={`Vezi profilul lui ${name}`} onClick={()=>nav('people/'+id)}><span className="avatar"><Avatar profile={{name,photo}}/></span><strong>{name}</strong></button>;
}
function ProjectLink({id,title,available,nav}:{id:string|null;title:string;available:boolean;nav:(r:string)=>void}){
 return available&&id?<button className="text-button" onClick={()=>nav('project/'+id)}>«{title}»</button>:<span>«{title}»{!available&&<small> · indisponibil</small>}</span>;
}

const DomainTag=({show,domain}:{show?:boolean;domain:CollabRequest['domain']})=>show?<span className={'tag domain-tag'+(domain==='investitie'?' invest':'')}>{domain==='investitie'?'Investiție':'Colaborare'}</span>:null;

function RequestCard({r,nav,children,showDomain}:{r:CollabRequest;nav:(r:string)=>void;children?:ReactNode;showDomain?:boolean}){
 return <article className="panel request-card">
  <div className="request-head"><Person id={r.other_id} name={r.other_name} photo={r.other_avatar_url} nav={nav}/><span className="request-tags"><DomainTag show={showDomain} domain={r.domain}/><span className={'tag'+(r.status==='in_asteptare'?' intent':'')}>{kindLabel(r)}</span></span></div>
  <p className="caption">Proiect: <ProjectLink id={r.project_id} title={r.project_title} available={r.project_available} nav={nav}/> · {dateText(r.created_at)}</p>
  {r.message&&<blockquote className="request-message">{r.message}</blockquote>}
  {r.status!=='in_asteptare'&&<p className="caption">{statusText(r)}</p>}
  {children}
 </article>;
}

function History({list,nav,showDomain}:{list:CollabRequest[];nav:(r:string)=>void;showDomain?:boolean}){
 if(!list.length)return null;
 return <><h3 className="history-title">Ultimele 30 de zile</h3>{list.map(r=><RequestCard key={r.id} r={r} nav={nav} showDomain={showDomain}/>)}</>;
}

function MatchCard({m,nav,children,showDomain}:{m:CollabMatch;nav:(r:string)=>void;children?:ReactNode;showDomain?:boolean}){
 const note=contactText(m);
 return <article className={'panel request-card match-card'+(m.ended_at?' ended':'')}>
  <div className="request-head"><Person id={m.other_id} name={m.other_name} photo={m.other_avatar_url} nav={nav}/><span className="request-tags"><DomainTag show={showDomain} domain={m.domain}/><span className={'tag'+(m.ended_at?'':' green')}>{m.ended_at?'Încheiat':'Match activ'}</span></span></div>
  <p className="caption">Proiect: <ProjectLink id={m.project_id} title={m.project_title} available={m.project_available} nav={nav}/> · {m.domain==='investitie'?(m.is_owner?'proiectul tău · investitor':'tu ești investitorul'):(m.is_owner?'proiectul tău':'te alături')} · din {dateText(m.matched_at)}</p>
  {!m.ended_at&&(m.other_email||m.other_link)&&<ul className="contact-list">
   {m.other_email&&<li><Mail size={14}/> <a href={'mailto:'+m.other_email}>{m.other_email}</a></li>}
   {m.other_link&&<li><Link2 size={14}/> <a href={m.other_link} target="_blank" rel="noopener noreferrer">{m.other_link}</a></li>}
  </ul>}
  {note&&<p className="caption">{note}</p>}
  {m.ended_at&&<p className="caption">{endedText(m)}</p>}
  {children}
 </article>;
}

// ---------------------------------------------------------------------------
// Confirmarea vizuală a unui Match
// ---------------------------------------------------------------------------
export function MatchModal({notice,close,open}:{notice:MatchNotice;close:()=>void;open:()=>void}){
 const invest=notice.domain==='investitie';
 return <Modal title="Match realizat!" onClose={close}><div className="match-celebration"><Heart size={34}/><p>{invest?<>Tu și <strong>{notice.other}</strong> vreți să discutați despre o investiție în «{notice.project}».</>:<>Tu și <strong>{notice.other}</strong> vreți să colaborați la «{notice.project}».</>}</p></div>
  {invest&&<p className="notice">Match-ul nu reprezintă o investiție și nu creează obligații. Condițiile se discută direct între voi.</p>}
  <p className="caption">Datele de contact apar doar dacă fiecare dintre voi a ales să le afișeze după Match (Setări → „Vizibilitate după Match”).</p>
  <Button onClick={open}>Vezi Match-urile</Button><Button secondary onClick={close}>Închide</Button></Modal>;
}

// ---------------------------------------------------------------------------
// Profilul unei persoane: „Invită în proiect”
// ---------------------------------------------------------------------------
export type InviteTarget={id:string;name:string;canJoin:boolean};

export function PersonCollab({person,data,ownProjects,preselect,ctx,nav}:{person:InviteTarget;data:CollabData|null;ownProjects:PublicProject[]|null;preselect:string|null;ctx:Ctx;nav:(r:string)=>void}){
 const [open,setOpen]=useState(false);
 const eligible=(ownProjects??[]).filter(canFindPeople);
 const related=eligible.map(p=>({p,s:pairState(data,p.id,person.id)})).filter(x=>x.s.kind!=='none');
 let action:ReactNode;
 if(!person.canJoin)action=<p className="notice">{person.name} nu a ales „Vreau să mă alătur unui proiect”, așa că nu poate primi invitații.</p>;
 else if(ownProjects===null)action=<p className="caption">Se verifică proiectele tale…</p>;
 else if(!eligible.length)action=<p className="notice">Ca să inviți pe cineva, ai nevoie de un proiect publicat care caută Colegi sau Parteneri. <button type="button" className="text-button" onClick={()=>nav('projects')}>Proiectele mele</button></p>;
 else action=<Button onClick={()=>setOpen(true)}><UserPlus size={17}/> Invită în proiect</Button>;
 return <div className="person-collab">
  {related.length>0&&<ul className="pair-states">{related.map(({p,s})=><li key={p.id}><strong>«{projectTitle(p)}»</strong>: {pairText(s)}</li>)}</ul>}
  {action}
  {related.some(x=>x.s.kind==='received'||x.s.kind==='sent'||x.s.kind==='match')&&<button className="text-button" onClick={()=>nav('match/cereri')}>Vezi cererile</button>}
  {open&&<InviteDialog person={person} projects={eligible} data={data} preselect={preselect} ctx={ctx} close={()=>setOpen(false)}/>}
  <p className="caption">Contactul nu este afișat aici. După un Match, fiecare decide dacă își arată emailul sau linkul.</p>
 </div>;
}

function pairText(s:ReturnType<typeof pairState>){
 switch(s.kind){
  case 'match':return 'aveți un Match activ';
  case 'sent':return 'cerere trimisă, în așteptare';
  case 'received':return 'ți-a trimis o cerere, în așteptare';
  case 'blocked':return s.reason==='refuz'?`invitația a fost refuzată; o poți trimite din nou după ${dateText(s.until)}`:`conexiunea a fost încheiată de cealaltă persoană; poți trimite din nou după ${dateText(s.until)}`;
  default:return '';
 }
}

export function InviteDialog({person,projects,data,preselect,ctx,close}:{person:InviteTarget;projects:PublicProject[];data:CollabData|null;preselect:string|null;ctx:Ctx;close:()=>void}){
 const initial=projects.find(p=>p.id===preselect)?.id??projects[0]?.id??'';
 const [project,setProject]=useState(initial),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const chosen=projects.find(p=>p.id===project);
 const state=chosen?pairState(data,chosen.id,person.id):{kind:'none' as const};
 const problem=messageProblem(message);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy||!chosen)return;if(problem){setError(problem);return}
  setBusy(true);setError('');
  try{const r=await ctx.api.send(chosen.id,person.id,message);await ctx.refresh();close();sendOutcome(r,'invitatie',person.name,projectTitle(chosen),ctx)}
  catch(err){setError(collabErrorMessage(err));setBusy(false)}};
 return <Modal title={`Invită pe ${person.name}`} onClose={close}><form onSubmit={submit} noValidate>
  <label className="field"><span>Proiect</span><select value={project} onChange={e=>{setProject(e.target.value);setError('')}}>{projects.map(p=><option key={p.id} value={p.id}>{projectTitle(p)}</option>)}</select></label>
  {state.kind!=='none'&&<p className="notice">{state.kind==='received'?`${person.name} a cerut deja să se alăture acestui proiect. Invitația va crea imediat un Match.`:`Pentru acest proiect: ${pairText(state)}.`}</p>}
  <MessageField value={message} onChange={setMessage}/>
  {error&&<p className="error" role="alert">{error}</p>}
  <Button type="submit" disabled={busy||!chosen||state.kind==='match'||state.kind==='sent'}><Send size={16}/> {busy?'Se trimite…':state.kind==='received'?'Invită și fă Match':'Trimite invitația'}</Button>
  <Button secondary onClick={close}>Anulează</Button>
 </form></Modal>;
}

function MessageField({value,onChange}:{value:string;onChange:(v:string)=>void}){
 const n=cleanMessage(value).length;
 return <label className="field"><span>Mesaj (opțional)</span><textarea value={value} maxLength={MESSAGE_MAX+50} onChange={e=>onChange(e.target.value)} placeholder="Spune pe scurt de ce crezi că ați lucra bine împreună."/><small className={'counter'+(n>MESSAGE_MAX?' over':'')} aria-live="polite">{n}/{MESSAGE_MAX}</small></label>;
}

// ---------------------------------------------------------------------------
// Pagina unui proiect
// ---------------------------------------------------------------------------
/** Proiectul altcuiva: „Vreau să mă alătur” (cu activarea opțiunii, dacă lipsește) și starea cererii. */
export function JoinProject({project,owner,data,wantsToJoin,userId,ctx,nav,profileChanged}:{project:PublicProject;owner:string;data:CollabData|null;wantsToJoin:boolean;userId:string;ctx:Ctx;nav:(r:string)=>void;profileChanged:()=>Promise<void>}){
 const [step,setStep]=useState<null|'enable'|'message'>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 if(!canFindPeople(project))return null; // proiect care caută doar investiție
 const s=pairState(data,project.id,project.owner_id);
 const title=projectTitle(project);
 const start=()=>{setError('');setStep(wantsToJoin?'message':'enable')};
 const enable=async()=>{if(busy)return;setBusy(true);setError('');try{await ctx.api.enableJoin(userId);await profileChanged();setStep('message')}catch(e){setError(collabErrorMessage(e))}finally{setBusy(false)}};
 const respond=async(accept:boolean)=>{if(busy||s.kind!=='received')return;setBusy(true);setError('');try{const r=await ctx.api.respond(s.request.id,accept);await ctx.refresh();if(r.request_status==='acceptata')ctx.onMatch({project:title,other:owner});else ctx.notify('Invitația a fost refuzată.')}catch(e){setError(collabErrorMessage(e));await ctx.refresh()}finally{setBusy(false)}};
 let body:ReactNode;
 if(s.kind==='match')body=<p className="notice"><Check size={14}/> Aveți un Match pentru acest proiect. <button className="text-button" onClick={()=>nav('match/cereri')}>Vezi Match-urile</button></p>;
 else if(s.kind==='sent')body=<p className="notice">Ai trimis o solicitare de alăturare pe {dateText(s.request.created_at)}. Aștepți răspunsul lui {owner}. <button className="text-button" onClick={()=>nav('match/cereri')}>Vezi cererile trimise</button></p>;
 else if(s.kind==='received')body=<div className="notice"><p>{owner} te invită în acest proiect.</p>{s.request.message&&<blockquote className="request-message">{s.request.message}</blockquote>}<div className="actions"><Button onClick={()=>void respond(true)} disabled={busy}><Check size={16}/> Acceptă</Button><Button secondary onClick={()=>nav('match/cereri')}>Vezi în Cereri</Button></div></div>;
 else if(s.kind==='blocked')body=<p className="notice">{s.reason==='refuz'?'Solicitarea ta a fost refuzată.':'Conexiunea a fost încheiată de proprietar.'} Poți trimite o solicitare nouă după {dateText(s.until)}.</p>;
 else body=<Button onClick={start}><UserPlus size={17}/> Vreau să mă alătur</Button>;
 return <div className="join-project">
  {body}
  {error&&<p className="error" role="alert">{error}</p>}
  {step==='enable'&&<Modal title="Activezi „Vreau să mă alătur unui proiect”?" onClose={()=>setStep(null)}>
   <p>Ca să ceri alăturarea, opțiunea „Vreau să mă alătur unui proiect” trebuie să fie activă în profilul tău.</p>
   <p className="notice">După activare, profilul tău public va apărea în „Descoperă oameni” pentru ceilalți creatori, iar proprietarii de proiecte te vor putea invita. O poți dezactiva oricând din Setări; cererile în așteptare se închid atunci automat.</p>
   {error&&<p className="error" role="alert">{error}</p>}
   <Button onClick={()=>void enable()} disabled={busy}>{busy?'Se activează…':'Activează și continuă'}</Button><Button secondary onClick={()=>setStep(null)}>Renunță</Button>
  </Modal>}
  {step==='message'&&<JoinDialog project={project} owner={owner} ctx={ctx} close={()=>setStep(null)} needsEnable={()=>setStep('enable')}/>}
 </div>;
}

function JoinDialog({project,owner,ctx,close,needsEnable}:{project:PublicProject;owner:string;ctx:Ctx;close:()=>void;needsEnable:()=>void}){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const title=projectTitle(project),problem=messageProblem(message);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;if(problem){setError(problem);return}
  setBusy(true);setError('');
  try{const r=await ctx.api.send(project.id,null,message);await ctx.refresh();close();sendOutcome(r,'solicitare',owner,title,ctx)}
  catch(err){if(errorCode(err)==='PT412'){needsEnable();return}setError(collabErrorMessage(err));setBusy(false)}};
 return <Modal title={`Te alături proiectului «${title}»?`} onClose={close}><form onSubmit={submit} noValidate>
  <p>Solicitarea ajunge la {owner}. Dacă o acceptă, aveți un Match.</p>
  <MessageField value={message} onChange={setMessage}/>
  {error&&<p className="error" role="alert">{error}</p>}
  <Button type="submit" disabled={busy}><Send size={16}/> {busy?'Se trimite…':'Trimite solicitarea'}</Button><Button secondary onClick={close}>Anulează</Button>
 </form></Modal>;
}

/** Proiectul propriu: sumarul cererilor primite și al Match-urilor. */
export function OwnProjectRequests({project,data,nav}:{project:PublicProject;data:CollabData|null;nav:(r:string)=>void}){
 if(!data)return null;
 // Doar colaborările; interesul investitorilor are propriul sumar (OwnInvestInterest).
 const pending=incomingPending(data).filter(r=>r.domain==='colaborare'&&r.project_id===project.id).length;
 const sent=outgoingPending(data).filter(r=>r.domain==='colaborare'&&r.project_id===project.id).length;
 const matches=activeMatches(data).filter(m=>m.domain==='colaborare'&&m.project_id===project.id).length;
 if(!pending&&!sent&&!matches)return null;
 const parts=[pending&&`${pending} ${pending===1?'cerere primită':'cereri primite'} în așteptare`,sent&&`${sent} ${sent===1?'invitație trimisă':'invitații trimise'}`,matches&&`${matches} ${matches===1?'Match activ':'Match-uri active'}`].filter(Boolean);
 return <p className="notice own-requests">{parts.join(' · ')}. <button className="text-button" onClick={()=>nav('match/cereri')}>Vezi cererile</button></p>;
}
