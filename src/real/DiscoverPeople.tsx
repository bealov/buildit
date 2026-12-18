// Match · „Descoperă oameni” (conturi reale, modul Creator) și profilul public al unei persoane.
// Doar acțiunea „Vezi profilul”: fără like, invitații sau mesaje, care nu au încă funcționalitate reală.
// Etapa 6: opțional, lista se poate restrânge la persoanele cu o competență sau un rol comun cu un proiect propriu.
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowUpRight,RefreshCw} from 'lucide-react';
import {Button,Heading,Section,Empty,Toggle} from '../ui';
import {Avatar} from '../ProfilePhoto';
import {DESIRED_ROLES,hoursLabel,participationFromStored,participationToStored,roleName} from '../participation';
import {FilterPanel,RefreshButton} from './FilterPanel';
import {SkillFilterInput} from './SkillFilterInput';
import {loadErrorInfo} from './validation.ts';
import {roleLabel} from './roles.ts';
import {canFindPeople,emptyFilters,filtersActive,filtersProblem,hasNeeds,isProjectUnavailable,needsText,projectNeeds,projectTitle,reasonText,unavailableNotice,
 type Cursor,type PeopleApi,type PeopleFilters,type PersonCard,type ProjectNeeds,type PublicPerson} from './people.ts';
import type {PublicProject} from './projects.ts';

type ErrorInfo={code:string;hint:string};
type Status='loading'|'ready'|'error';
const MAX_CHIPS=6;

/** Proiectele proprii pentru selector: „none” = niciun proiect (selectorul nu apare), „ineligible” = are proiecte, dar niciunul nu poate fi folosit. */
export type ProjectChoice={state:'loading'|'error'|'none'|'ineligible'|'ready';options:ProjectNeeds[];value:string|null;onChange:(id:string|null)=>void;onRetry:()=>void;onMyProjects:()=>void};

/** Container: filtre, încărcare, paginare. Rămâne montat la deschiderea unui profil, ca filtrele și lista să se păstreze.
 *  Proiectul ales este păstrat de RealApp (în memorie, nu după reîncărcarea paginii). */
export function DiscoverPeople({api,selfId,open,visible=true,switcher,ownProjects,project=null,onProject,onEditProject,onMyProjects}:{api:PeopleApi;selfId:string;open:(id:string)=>void;visible?:boolean;switcher?:ReactNode;
 ownProjects?:()=>Promise<PublicProject[]>;project?:string|null;onProject?:(id:string|null)=>void;onEditProject?:(id:string)=>void;onMyProjects?:()=>void}){
 const [draft,setDraft]=useState<PeopleFilters>(emptyFilters);
 const [applied,setApplied]=useState<PeopleFilters>(emptyFilters);
 const [people,setPeople]=useState<PersonCard[]>([]),[next,setNext]=useState<Cursor|null>(null);
 const [status,setStatus]=useState<Status>('loading'),[error,setError]=useState<ErrorInfo|null>(null);
 const [more,setMore]=useState<'idle'|'loading'|'error'>('idle');
 const [own,setOwn]=useState<{status:Status;items:PublicProject[]}>({status:ownProjects?'loading':'ready',items:[]});
 const [notice,setNotice]=useState('');
 const seq=useRef(0),scroll=useRef(0);
 const problem=filtersProblem(draft);

 // Proiectele proprii: încărcate la afișarea listei, ca modificările făcute între timp să fie luate în calcul.
 const loadOwn=async()=>{if(!ownProjects)return;try{const items=await ownProjects();setOwn({status:'ready',items})}catch{setOwn(o=>({status:'error',items:o.items}))}};
 useEffect(()=>{if(visible)void loadOwn()},[visible]);
 const eligible=own.items.filter(canFindPeople).map(projectNeeds);
 const chosen=project?eligible.find(p=>p.id===project)??null:null;
 // Proiect ales care nu apare în lista proiectelor eligibile. Lista poate fi veche (de ex. proiectul tocmai a fost republicat),
 // așa că o reîncărcăm o dată; doar dacă proiectul lipsește și din lista proaspătă revenim la toți creatorii, cu explicație.
 const missing=!!project&&!chosen&&own.status!=='loading';
 const checked=useRef<{id:string|null;pending:boolean}>({id:null,pending:false});
 const [stale,setStale]=useState(false);
 useEffect(()=>{
  if(!missing){setStale(false);return}
  if(checked.current.pending)return;
  if(checked.current.id!==project){checked.current={id:project,pending:true};void loadOwn().finally(()=>{checked.current.pending=false});return}
  setStale(true);
  if(own.status==='ready'){const old=own.items.find(p=>p.id===project);setNotice(unavailableNotice(old?projectTitle(old):null))}
  checked.current={id:null,pending:false};onProject?.(null);
 },[missing,project,own]);
 const choose=(id:string|null)=>{setNotice('');onProject?.(id)};

 // Aplică filtrele: imediat pentru rol și bifă, după o scurtă pauză pentru textul scris.
 useEffect(()=>{
  if(problem||JSON.stringify(draft)===JSON.stringify(applied))return;
  const typed=draft.skill!==applied.skill||draft.minHours!==applied.minHours;
  const id=setTimeout(()=>setApplied(draft),typed?400:0);
  return()=>clearTimeout(id);
 },[draft,applied,problem]);

 // Căutăm după proiect doar când îl știm eligibil; dacă proiectele proprii nu au putut fi încărcate, arătăm toți creatorii (cu explicație).
 const query=chosen?.id??null;
 const waiting=!!project&&!chosen&&!stale; // proiect încă neconfirmat: așteptăm lista proaspătă a proiectelor proprii
 const noNeeds=!!chosen&&!hasNeeds(chosen);
 const load=async(filters:PeopleFilters)=>{
  const n=++seq.current;setStatus('loading');setError(null);setMore('idle');
  if(noNeeds){setPeople([]);setNext(null);setStatus('ready');return} // fără competențe și roluri căutate nu are rost o căutare
  try{const page=await api.discover(selfId,filters,null,query);if(n!==seq.current)return;setPeople(page.people);setNext(page.next);setStatus('ready')}
  catch(e){if(n!==seq.current)return;if(query&&isProjectUnavailable(e)){setNotice(unavailableNotice(chosen?.title));onProject?.(null);void loadOwn();return}setError(loadErrorInfo(e));setStatus('error')}
 };
 useEffect(()=>{if(waiting)return;void load(applied)},[applied,query,waiting,noNeeds]);

 const loadMore=async()=>{
  if(!next||more==='loading')return;const n=seq.current;setMore('loading');
  try{const page=await api.discover(selfId,applied,next,query);if(n!==seq.current)return;setPeople(p=>[...p,...page.people.filter(x=>!p.some(y=>y.id===x.id))]);setNext(page.next);setMore('idle')}
  catch{if(n===seq.current)setMore('error')}
 };

 // Revenirea din profilul unei persoane păstrează poziția în listă.
 useEffect(()=>{if(!visible){scroll.current=window.scrollY;return}if(scroll.current){const y=scroll.current;requestAnimationFrame(()=>window.scrollTo(0,y))}},[visible]);

 // „Resetează filtrele” nu schimbă proiectul ales.
 const reset=()=>{const empty=emptyFilters();setDraft(empty);setApplied(empty)};
 const choice:ProjectChoice|undefined=ownProjects&&onProject?{
  state:own.status==='ready'?(!own.items.length?'none':!eligible.length?'ineligible':'ready'):own.status,
  options:eligible,value:chosen?.id??null,onChange:choose,onRetry:()=>void loadOwn(),onMyProjects:onMyProjects??(()=>{})}:undefined;
 return <PeopleView switcher={switcher} filters={draft} onFilters={setDraft} onReset={reset} filterError={problem} active={filtersActive(applied)}
  status={waiting?'loading':status} error={error} people={people} hasMore={!!next} more={more} onMore={()=>void loadMore()} onRetry={()=>void load(applied)} onOpen={open}
  choice={choice} project={chosen} notice={notice} onEditProject={onEditProject}/>;
}

/** Selectorul „Găsește oameni pentru”, deasupra filtrelor (vizibil și când panoul de filtre este restrâns). */
function ProjectPicker({choice,project}:{choice:ProjectChoice;project:ProjectNeeds|null}){
 if(choice.state==='none'||choice.state==='loading')return null;
 if(choice.state==='error')return <p className="caption project-picker">Proiectele tale nu au putut fi încărcate, așa că lista nu poate fi restrânsă la un proiect. <button type="button" className="text-button" onClick={choice.onRetry}>Încearcă din nou</button></p>;
 if(choice.state==='ineligible')return <p className="notice project-picker" role="note">Pentru a găsi colaboratori, publică un proiect care caută Colegi sau Parteneri. <button type="button" className="text-button" onClick={choice.onMyProjects}>Mergi la Proiectele mele</button></p>;
 return <div className="panel project-picker">
  <label className="field"><span>Găsește oameni pentru</span><select value={choice.value??''} onChange={e=>choice.onChange(e.target.value||null)}>
   <option value="">Toți creatorii</option>{choice.options.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
  {project?<>{hasNeeds(project)&&<p className="project-needs"><strong>Proiectul caută:</strong> {needsText(project)}</p>}
   <p className="caption">Descoperă persoane care au cel puțin o competență sau un rol în comun cu proiectul tău.</p></>
   :<p className="caption">Alege un proiect publicat care caută Colegi sau Parteneri ca să vezi doar persoanele cu o competență sau un rol comun cu el.</p>}
 </div>;
}

/** Afișarea (fără încărcare), testabilă separat. */
export function PeopleView({switcher,filters,onFilters,onReset,filterError,active,status,error,people,hasMore,more,onMore,onRetry,onOpen,choice,project=null,notice='',onEditProject}:{
 filters:PeopleFilters;onFilters:(f:PeopleFilters)=>void;onReset:()=>void;filterError:string|null;active:boolean;
 status:Status;error:ErrorInfo|null;people:PersonCard[];hasMore:boolean;more:'idle'|'loading'|'error';onMore:()=>void;onRetry:()=>void;onOpen:(id:string)=>void;switcher?:ReactNode;
 choice?:ProjectChoice;project?:ProjectNeeds|null;notice?:string;onEditProject?:(id:string)=>void}){
 const set=(patch:Partial<PeopleFilters>)=>onFilters({...filters,...patch});
 const count=[filters.skill.trim(),filters.role,filters.minHours.trim()].filter(Boolean).length+(filters.minHours.trim()&&filters.includeUnknown?1:0);
 let results;
 if(status==='loading')results=<Empty>Se caută persoane…</Empty>;
 else if(status==='error')results=<Empty>Lista nu a putut fi încărcată.{error&&<><br/><small>{error.hint}</small><br/><small>Cod tehnic: {error.code}</small></>}<Button onClick={onRetry}><RefreshCw size={16}/> Încearcă din nou</Button></Empty>;
 else if(project&&!hasNeeds(project))results=<Empty>Proiectul «{project.title}» nu are competențe sau roluri căutate.<br/><small>Adaugă-le la pasul 6 din „Editează proiectul” ca să poți găsi colaboratori.</small>{onEditProject&&<Button secondary onClick={()=>onEditProject(project.id)}>Adaugă ce caută proiectul</Button>}</Empty>;
 else if(!people.length&&project)results=active
  ?<Empty>Nicio persoană nu se potrivește cu proiectul «{project.title}» și, în același timp, cu filtrele alese.<Button secondary onClick={onReset}>Resetează filtrele</Button></Empty>
  :<Empty>Nicio persoană nu are încă o competență sau un rol dorit căutat de proiectul «{project.title}».<br/><small>Apar doar creatorii care au bifat „Vreau să mă alătur unui proiect”.</small>{choice&&<Button secondary onClick={()=>choice.onChange(null)}>Vezi toți creatorii</Button>}</Empty>;
 else if(!people.length)results=active
  ?<Empty>Nicio persoană nu corespunde filtrelor alese.<br/><small>Încearcă o competență mai generală, alt rol sau mai puține ore minime.</small><Button secondary onClick={onReset}>Resetează filtrele</Button></Empty>
  :<Empty>Încă nu există alți creatori care vor să se alăture unui proiect.<br/><small>Aici apar persoanele cu rol Creator care au bifat „Vreau să mă alătur unui proiect” în profil. Revino mai târziu.</small></Empty>;
 else results=<>
  <p className="filter-summary" role="status">{people.length}{hasMore?'+':''} {people.length===1?'persoană':'persoane'}{project?` pentru proiectul «${project.title}»`:''}{active?(project?' și filtrele alese':' pentru filtrele alese'):''}</p>
  <div className="people-grid">{people.map(p=><PersonCardView key={p.id} person={p} reason={project?reasonText(p,project):null} onOpen={()=>onOpen(p.id)}/>)}</div>
  {hasMore&&<div className="people-more"><Button secondary onClick={onMore} disabled={more==='loading'}>{more==='loading'?'Se încarcă…':'Arată mai multe'}</Button>{more==='error'&&<p className="error" role="alert">Nu am putut încărca restul listei. Încearcă din nou.</p>}</div>}
 </>;
 return <>
  <Heading eyebrow="MATCH · ÎNTRE CREATORI" title={'Împreună, ideile\npot merge mai departe.'}/>
  <p className="intro">Descoperă creatori care vor să se alăture unui proiect. Nu ai nevoie de un proiect propriu.</p>
  {switcher}
  <Section title="Descoperă oameni"/>
  {choice&&<ProjectPicker choice={choice} project={project}/>}
  {notice&&<p className="notice" role="status">{notice}</p>}
  <FilterPanel count={count} onReset={onReset}>
   <div className="filters-grid">
    <SkillFilterInput label="Competență" value={filters.skill} onChange={v=>set({skill:v})}/>
    <label className="field"><span>Rol dorit</span><select value={filters.role} onChange={e=>set({role:e.target.value})}><option value="">Oricare</option>{DESIRED_ROLES.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label className="field"><span>Minimum ore/săptămână</span><input inputMode="numeric" value={filters.minHours} placeholder="ex. 10" aria-describedby="hours-help" onChange={e=>set({minHours:e.target.value})}/></label>
   </div>
   <p className="caption" id="hours-help">Arată persoanele care au declarat cel puțin atâtea ore pe săptămână. Câmpul gol înseamnă fără limită. Disponibilitatea necompletată nu este considerată 0.</p>
   {filters.minHours.trim()&&!filterError&&<Toggle label="Include și persoanele fără disponibilitate completată" checked={filters.includeUnknown} onChange={()=>set({includeUnknown:!filters.includeUnknown})}/>}
   {filterError&&<p className="error" role="alert">{filterError}</p>}
  </FilterPanel>
  {status==='ready'&&<RefreshButton onClick={onRetry}/>}
  {results}
  <p className="disclaimer">Vezi doar informațiile publice ale profilurilor. Emailul și datele private nu sunt afișate.</p>
 </>;
}

function Facts({skills,roles,hours,all=false}:{skills:string[];roles:string[];hours:number|null;all?:boolean}){
 const shown=all?skills:skills.slice(0,MAX_CHIPS),extra=skills.length-shown.length;
 return <dl className="person-facts">
  <dt>Competențe</dt><dd>{skills.length?<span className="tags">{shown.map(s=><span className="tag" key={s}>{s}</span>)}{extra>0&&<span className="tag">+{extra}</span>}</span>:<span className="muted">Necompletate</span>}</dd>
  <dt>Rol dorit</dt><dd>{roles.length?roles.map(roleName).join(' · '):<span className="muted">Necompletat</span>}</dd>
  <dt>Disponibilitate</dt><dd>{hours!=null?`${hoursLabel(hours)} / săptămână`:<span className="muted">Necompletată</span>}</dd>
 </dl>;
}

function PersonCardView({person,reason,onOpen}:{person:PersonCard;reason?:string|null;onOpen:()=>void}){
 return <article className="panel person-card">
  <div className="creator-match-person"><span className="avatar"><Avatar profile={{name:person.display_name,photo:person.avatarUrl}}/></span><div><strong>{person.display_name}</strong><p className="caption">{[person.city,person.wants_to_develop?'Dezvoltă și un proiect':'Vrea să se alăture unui proiect'].filter(Boolean).join(' · ')}</p></div></div>
  {reason&&<p className="common-badge">{reason}</p>}
  <Facts skills={person.skills} roles={person.desired_roles} hours={person.weekly_hours}/>
  <Button secondary onClick={onOpen}>Vezi profilul <ArrowUpRight size={16}/></Button>
 </article>;
}

/** Profilul public al altei persoane (doar câmpuri publice). */
export function PersonProfile({api,id,back,backLabel,actions}:{api:PeopleApi;id:string;back:()=>void;backLabel?:string;actions?:(p:PublicPerson)=>ReactNode}){
 const [state,setState]=useState<{status:Status|'missing';person?:PublicPerson;error?:ErrorInfo}>({status:'loading'});
 const load=async()=>{setState({status:'loading'});try{const person=await api.person(id);setState(person?{status:'ready',person}:{status:'missing'})}catch(e){setState({status:'error',error:loadErrorInfo(e)})}};
 useEffect(()=>{void load()},[id]);
 return <PersonProfileView state={state} onRetry={()=>void load()} back={back} backLabel={backLabel} actions={actions}/>;
}

export function PersonProfileView({state,onRetry,back,backLabel='Înapoi la Descoperă oameni',actions}:{state:{status:Status|'missing';person?:PublicPerson;error?:ErrorInfo};onRetry:()=>void;back:()=>void;backLabel?:string;actions?:(p:PublicPerson)=>ReactNode}){
 if(state.status==='loading')return <Empty>Se încarcă profilul…</Empty>;
 if(state.status==='error')return <Empty>Profilul nu a putut fi încărcat.{state.error&&<><br/><small>{state.error.hint}</small><br/><small>Cod tehnic: {state.error.code}</small></>}<Button onClick={onRetry}>Încearcă din nou</Button></Empty>;
 const p=state.person;
 if(state.status==='missing'||!p)return <Empty>Profilul nu există sau nu mai este disponibil.<Button secondary onClick={back}>{backLabel}</Button></Empty>;
 const participation=participationToStored(participationFromStored({develop:p.wants_to_develop,join:p.wants_to_join,skills:p.skills,roles:p.desired_roles,hours:p.weekly_hours}));
 return <>
  <Heading eyebrow="MATCH · PROFIL PUBLIC" title={p.display_name}/>
  <div className="profile-card panel"><div className="large-avatar"><Avatar profile={{name:p.display_name,photo:p.avatarUrl}}/></div><h2>{p.display_name}</h2>{p.roles.map(r=><span className="tag" key={r}>{roleLabel[r]}</span>)}
   <p>{p.bio||'Această persoană nu a adăugat încă o descriere.'}</p>
   {(p.city||p.company)&&<small>{[p.city,p.company].filter(Boolean).join(' · ')}</small>}
   {/* Etapa 8: un investitor fără rolul Creator nu are competențe sau disponibilitate de afișat. */}
   {p.roles.includes('creator')&&<><div className="participation-summary"><div className="tags">{p.wants_to_develop&&<span className="tag intent">Dezvoltă un proiect</span>}{p.wants_to_join&&<span className="tag intent">Vrea să se alăture unui proiect</span>}</div></div>
   <Facts skills={participation.skills} roles={participation.roles} hours={participation.hours} all/></>}
   {(p.industries||p.objectives)&&<dl className="person-facts">{p.industries&&<><dt>Industrie de interes</dt><dd>{p.industries}</dd></>}{p.objectives&&<><dt>Obiective</dt><dd>{p.objectives}</dd></>}</dl>}
  </div>
  {actions?actions(p):<p className="notice">Contactul nu este afișat. Cererile de colaborare și propunerile către investitori sunt disponibile în modul Creator.</p>}
  <Button secondary onClick={back}>{backLabel}</Button>
 </>;
}
