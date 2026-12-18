// Etapa 8 · Interfața pentru investitori: oferta Creatorului, Oportunități, Salvate, Investitori, propuneri și „BuildIT în cifre”.
// Regulile (cine vede ce, cine poate trimite, limite, Match reciproc) sunt aplicate în baza de date; aici doar afișare și acțiuni.
// Un Match înseamnă intenția reciprocă de a începe o discuție. Nu este o investiție și nu creează obligații.
import React,{useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowUpRight,Bookmark,BookmarkCheck,Check,MapPin,RefreshCw,Send,Handshake} from 'lucide-react';
import {Button,Heading,Empty,Modal,Toggle} from '../ui';
import {Avatar} from '../ProfilePhoto';
import {industries} from '../model';
import {loadErrorInfo} from './validation.ts';
import {FilterPanel,RefreshButton} from './FilterPanel';
import {STAGES,investmentLabel,locationLabel,stageName,type PublicProject} from './projects.ts';
import {projectTitle} from './people.ts';
import {OFFER_DISCLAIMER,OFFER_LIMITS,OFFER_TYPES,investorsText,offerFromForm,offerLines,offerSummary,showsTermsNegotiable,type Offer,type OfferForm,type OfferType} from './offer.ts';
import {INVEST_MIGRATION_TEXT,defaultInvestorFilters,defaultOppFilters,investMissing,investorFilterCount,oppFilterCount,oppFiltersProblem,sameJson,setAmounts,toggleOfferType,
 type InvestApi,type InvestorCard,type InvestorCursor,type InvestorFilters,type OppCursor,type OppFilters,type OpportunityCard,type PlatformStats,type SavedProject} from './invest.ts';
import {MESSAGE_MAX,cleanMessage,collabErrorMessage,dateText,errorCode,interestedInvestors,messageProblem,pairState,type CollabApi,type CollabData,type PairState,type SendResult} from './collab.ts';

type ErrorInfo={code:string;hint:string};
type Status='loading'|'ready'|'error';
export type InvestNotice={project:string;other:string;domain:'investitie'};
export type InvestCtx={api:CollabApi;refresh:()=>Promise<void>;notify:(t:string)=>void;onMatch:(m:{project:string;other:string;domain?:'colaborare'|'investitie'})=>void};
/** Proiectele salvate, păstrate în aplicație (cardurile, pagina proiectului și fila Salvate folosesc aceeași listă). */
export type SavedState={list:SavedProject[]|null;toggle:(id:string,on:boolean)=>Promise<void>;refresh:()=>Promise<void>};
const dateRo=(s:string)=>s?new Date(s).toLocaleDateString('ro-RO'):'';
export const MATCH_MEANING='Un Match înseamnă că amândoi doriți să începeți o discuție. Nu reprezintă o investiție și nu creează obligații pentru niciunul dintre voi.';

export function savedErrorMessage(e:unknown){
 const c=errorCode(e);
 if(c==='PT429')return 'Poți salva cel mult 200 de proiecte. Elimină câteva din „Salvate”.';
 if(c==='42501')return 'Doar investitorii pot salva proiecte publicate ale altor persoane.';
 if(investMissing(e))return INVEST_MIGRATION_TEXT;
 return 'Acțiunea nu a reușit. Verifică conexiunea și încearcă din nou.';
}

/** Rezultatul unei trimiteri (interes sau propunere): cerere nouă, Match reciproc sau Match deja existent. */
export function investOutcome(r:SendResult,kind:'interes'|'propunere',other:string,project:string,ctx:Pick<InvestCtx,'notify'|'onMatch'>){
 if(r.request_status==='acceptata')ctx.onMatch({project,other,domain:'investitie'});
 else if(r.request_status==='match')ctx.notify(`Aveți deja un Match pentru «${project}».`);
 else ctx.notify(kind==='interes'?`Interesul tău pentru «${project}» a fost trimis.`:`Propunerea pentru «${project}» a fost trimisă lui ${other}.`);
}

// ---------------------------------------------------------------------------
// Asistentul proiectului, pasul 6: oferta (doar când proiectul caută Investiție)
// ---------------------------------------------------------------------------
function Num({label,value,onChange,suffix,hint,whole=false}:{label:string;value:string;onChange:(v:string)=>void;suffix:string;hint?:string;whole?:boolean}){
 return <label className="field offer-num"><span>{label}</span><span className="input-suffix"><input inputMode={whole?'numeric':'decimal'} value={value} placeholder={hint} onChange={e=>onChange(e.target.value)}/><i>{suffix}</i></span></label>;
}

export function OfferFields({form,onChange}:{form:OfferForm;onChange:(f:OfferForm)=>void}){
 const set=<K extends keyof OfferForm>(k:K,v:OfferForm[K])=>onChange({...form,[k]:v});
 const has=(t:OfferType)=>form.types.includes(t);
 const toggle=(t:OfferType)=>onChange({...form,types:OFFER_TYPES.map(([id])=>id).filter(id=>id===t?!has(t):has(id))});
 const preview=offerFromForm(form);
 return <section className="offer-fields" aria-labelledby="offer-title">
  <h3 id="offer-title">Ce oferi investitorilor?</h3>
  <p className="caption">Obligatoriu pentru publicare când proiectul caută investiție. Alege una sau mai multe variante; completezi doar câmpurile variantelor alese. Oferta este vizibilă tuturor utilizatorilor autentificați.</p>
  <div className="chips wrap" role="group" aria-label="Tipul ofertei">{OFFER_TYPES.map(([id,label])=><button type="button" key={id} aria-pressed={has(id)} className={has(id)?'active':''} onClick={()=>toggle(id)}>{label}</button>)}</div>
  {has('participatie')&&<Num label="Participație oferită" suffix="%" hint="ex. 10" value={form.equity_pct} onChange={v=>set('equity_pct',v)}/>}
  {has('profit')&&<div className="filters-grid"><Num label="Procent din profit" suffix="%" hint="ex. 15" value={form.profit_pct} onChange={v=>set('profit_pct',v)}/><Num label="Pe o perioadă de" suffix="luni" hint="ex. 24" whole value={form.profit_months} onChange={v=>set('profit_months',v)}/></div>}
  {has('rambursare')&&<div className="filters-grid"><Num label="Dobândă anuală" suffix="%" hint="ex. 8" value={form.interest_pct} onChange={v=>set('interest_pct',v)}/><Num label="Rambursare în" suffix="luni" hint="ex. 36" whole value={form.loan_months} onChange={v=>set('loan_months',v)}/></div>}
  {has('alta')&&<label className="field"><span>Descrie forma de colaborare</span><textarea value={form.other_text} maxLength={OFFER_LIMITS.other+50} placeholder="ex. acces la produs, mentorat în schimbul unei participații viitoare" onChange={e=>set('other_text',e.target.value)}/><small className="counter">{form.other_text.trim().length}/{OFFER_LIMITS.other}</small></label>}
  {has('negociabil')&&<p className="caption">„Negociabil”: condițiile se stabilesc în discuție, după Match.</p>}
  <label className="field"><span>Destinația investiției</span><textarea value={form.purpose} maxLength={OFFER_LIMITS.purpose+50} placeholder="La ce vor fi folosiți banii? ex. echipamente, marketing, primele angajări" onChange={e=>set('purpose',e.target.value)}/><small className="counter">{form.purpose.trim().length}/{OFFER_LIMITS.purpose}</small></label>
  <Toggle label="Accept mai mulți investitori" checked={form.multiple_investors} onChange={()=>set('multiple_investors',!form.multiple_investors)}/>
  {form.multiple_investors&&<><Num label="Contribuția minimă (opțional)" suffix="EUR" hint="ex. 5000" value={form.min_contribution} onChange={v=>set('min_contribution',v)}/><p className="caption">Cel mult egală cu investiția căutată (pasul 4), dacă ai estimat-o.</p></>}
  {showsTermsNegotiable(form.types)&&<Toggle label="Condițiile sunt negociabile" checked={form.terms_negotiable} onChange={()=>set('terms_negotiable',!form.terms_negotiable)}/>}
  {form.types.length>0&&<p className="caption">Pe card: <strong>{offerSummary(preview)}</strong></p>}
 </section>;
}

// ---------------------------------------------------------------------------
// Pagina proiectului: oferta detaliată
// ---------------------------------------------------------------------------
export function OfferDetails({offer,own,published,onEdit}:{offer:Offer|null|undefined;own:boolean;published:boolean;onEdit?:()=>void}){
 if(!offer||!offer.types.length){
  if(!own)return <section className="panel offer-details"><h3>Oferta pentru investitori</h3><p className="caption">Oferta nu este precizată încă. Detaliile se pot discuta după un Match.</p></section>;
  return <p className="notice offer-missing">Proiectul caută investiție, dar oferta pentru investitori nu este completată.{published?' La următoarea salvare a proiectului publicat, oferta devine obligatorie.':' Este obligatorie pentru publicare.'} {onEdit&&<button type="button" className="text-button" onClick={onEdit}>Completează oferta</button>}</p>;
 }
 return <section className="panel offer-details"><h3>Oferta pentru investitori</h3>
  <ul className="offer-lines">{offerLines(offer).map(l=><li key={l}>{l}</li>)}</ul>
  {offer.terms_negotiable&&<p className="caption">Condițiile sunt negociabile.</p>}
  <dl className="person-facts"><dt>Destinația investiției</dt><dd>{offer.purpose}</dd><dt>Investitori</dt><dd>{investorsText(offer)}</dd></dl>
  <p className="caption">{OFFER_DISCLAIMER}</p>
  {own&&onEdit&&<button type="button" className="text-button" onClick={onEdit}>Editează oferta</button>}
 </section>;
}

/** E7: proprietarul vede câți investitori sunt interesați (doar el) și ajunge la cererile individuale. */
export function OwnInvestInterest({project,data,nav}:{project:PublicProject;data:CollabData|null;nav:(r:string)=>void}){
 if(!data||!project.looking_for.includes('investitie'))return null;
 const n=interestedInvestors(data,project.id);
 const matches=data.matches.filter(m=>m.domain==='investitie'&&m.is_owner&&!m.ended_at&&m.project_id===project.id).length;
 if(!n&&!matches)return null;
 const parts=[n&&`${n} ${n===1?'investitor interesat':'investitori interesați'}`,matches&&`${matches} ${matches===1?'Match activ cu un investitor':'Match-uri active cu investitori'}`].filter(Boolean);
 return <p className="notice own-requests">{parts.join(' · ')} (vizibil doar ție). <button className="text-button" onClick={()=>nav('match/cereri')}>Vezi cererile</button></p>;
}

// ---------------------------------------------------------------------------
// Pagina proiectului (Investitor): Salvează + „Sunt interesat”
// ---------------------------------------------------------------------------
export function InvestProject({project,owner,data,saved,ctx,nav}:{project:PublicProject;owner:string;data:CollabData|null;saved:SavedState;ctx:InvestCtx;nav:(r:string)=>void}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const title=projectTitle(project);
 const seeks=project.status==='published'&&project.looking_for.includes('investitie');
 const s=pairState(data,project.id,project.owner_id,Date.now(),'investitie');
 const isSaved=!!saved.list?.some(x=>x.project_id===project.id);
 const toggleSave=async()=>{if(busy)return;setBusy(true);setError('');try{await saved.toggle(project.id,!isSaved);ctx.notify(isSaved?'Proiectul a fost eliminat din „Salvate”.':'Proiectul a fost salvat.')}catch(e){setError(savedErrorMessage(e))}finally{setBusy(false)}};
 const respond=async(accept:boolean)=>{if(busy||s.kind!=='received')return;setBusy(true);setError('');try{const r=await ctx.api.respond(s.request.id,accept,'investitie');await ctx.refresh();if(r.request_status==='acceptata')ctx.onMatch({project:title,other:owner,domain:'investitie'});else ctx.notify('Propunerea a fost refuzată.')}catch(e){setError(collabErrorMessage(e,'investitie'));await ctx.refresh()}finally{setBusy(false)}};
 let body:ReactNode=null;
 if(data?.investMissing)body=<p className="caption">{INVEST_MIGRATION_TEXT}</p>;
 else if(s.kind==='match')body=<p className="notice"><Check size={14}/> Aveți un Match pentru acest proiect. <button className="text-button" onClick={()=>nav('match/cereri')}>Vezi Match-urile</button></p>;
 else if(s.kind==='sent')body=<p className="notice">Ți-ai arătat interesul pe {dateText(s.request.created_at)}. Aștepți răspunsul lui {owner}. <button className="text-button" onClick={()=>nav('match/cereri')}>Vezi cererile trimise</button></p>;
 else if(s.kind==='received')body=<div className="notice"><p>{owner} îți propune acest proiect.</p>{s.request.message&&<blockquote className="request-message">{s.request.message}</blockquote>}<div className="actions"><Button onClick={()=>void respond(true)} disabled={busy}><Check size={16}/> Acceptă propunerea</Button><Button secondary onClick={()=>nav('match/cereri')}>Vezi în Cereri</Button></div></div>;
 else if(s.kind==='blocked')body=<p className="notice">{s.reason==='refuz'?'Interesul tău a fost refuzat.':'Conexiunea a fost încheiată de proprietar.'} Îl poți trimite din nou după {dateText(s.until)}.</p>;
 else if(seeks)body=<Button onClick={()=>{setError('');setOpen(true)}}><Handshake size={17}/> Sunt interesat</Button>;
 return <div className="invest-project">
  {body}
  {project.status==='published'&&<button type="button" className="text-button save-toggle" aria-pressed={isSaved} onClick={()=>void toggleSave()} disabled={busy||saved.list===null}>{isSaved?<><BookmarkCheck size={15}/> Salvat · elimină</>:<><Bookmark size={15}/> Salvează proiectul</>}</button>}
  {error&&<p className="error" role="alert">{error}</p>}
  {seeks&&s.kind==='none'&&<p className="caption">{MATCH_MEANING}</p>}
  {open&&<InterestDialog project={project} owner={owner} ctx={ctx} close={()=>setOpen(false)}/>}
 </div>;
}

function MessageField({value,onChange,placeholder}:{value:string;onChange:(v:string)=>void;placeholder:string}){
 const n=cleanMessage(value).length;
 return <label className="field"><span>Mesaj (opțional)</span><textarea value={value} maxLength={MESSAGE_MAX+50} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/><small className={'counter'+(n>MESSAGE_MAX?' over':'')} aria-live="polite">{n}/{MESSAGE_MAX}</small></label>;
}

function InterestDialog({project,owner,ctx,close}:{project:PublicProject|OpportunityCard;owner:string;ctx:InvestCtx;close:()=>void}){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const title=projectTitle(project),problem=messageProblem(message);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;if(problem){setError(problem);return}
  setBusy(true);setError('');
  try{const r=await ctx.api.sendInvest(project.id,null,message);await ctx.refresh();close();investOutcome(r,'interes',owner,title,ctx)}
  catch(err){setError(collabErrorMessage(err,'investitie'));setBusy(false)}};
 return <Modal title={`Ești interesat de «${title}»?`} onClose={close}><form onSubmit={submit} noValidate>
  <p>{owner} va vedea că ești interesat. Dacă acceptă, aveți un Match și puteți începe discuția.</p>
  <p className="caption">Interesul nu este o ofertă de investiție. Bugetul tău rămâne confidențial.</p>
  <MessageField value={message} onChange={setMessage} placeholder="Spune pe scurt ce te interesează la proiect sau ce întrebări ai."/>
  {error&&<p className="error" role="alert">{error}</p>}
  <Button type="submit" disabled={busy}><Send size={16}/> {busy?'Se trimite…':'Trimite interesul'}</Button><Button secondary onClick={close}>Anulează</Button>
 </form></Modal>;
}

// ---------------------------------------------------------------------------
// Match (Investitor) · Oportunități
// ---------------------------------------------------------------------------
export function Opportunities({api,selfId,open,visible=true,switcher,data,saved,ctx}:{api:InvestApi;selfId:string;open:(id:string)=>void;visible?:boolean;switcher?:ReactNode;data:CollabData|null;saved:SavedState;ctx:InvestCtx}){
 const defaults=defaultOppFilters();
 const [draft,setDraft]=useState<OppFilters>(defaults),[applied,setApplied]=useState<OppFilters>(defaults);
 const [items,setItems]=useState<OpportunityCard[]>([]),[next,setNext]=useState<OppCursor|null>(null);
 const [status,setStatus]=useState<Status>('loading'),[error,setError]=useState<ErrorInfo|null>(null),[missing,setMissing]=useState(false),[more,setMore]=useState<'idle'|'loading'|'error'>('idle');
 const seq=useRef(0),scroll=useRef(0);
 const problem=oppFiltersProblem(draft);
 useEffect(()=>{
  if(problem||sameJson(draft,applied))return;
  const typed=draft.search!==applied.search||draft.city!==applied.city||draft.minAmount!==applied.minAmount||draft.maxAmount!==applied.maxAmount;
  const id=setTimeout(()=>setApplied(draft),typed?400:0);
  return()=>clearTimeout(id);
 },[draft,applied,problem]);
 const load=async(f:OppFilters)=>{
  const n=++seq.current;setStatus('loading');setError(null);setMore('idle');
  try{const page=await api.opportunities(selfId,f,null);if(n!==seq.current)return;setItems(page.projects);setNext(page.next);setMissing(false);setStatus('ready')}
  catch(e){if(n!==seq.current)return;setMissing(investMissing(e));setError(loadErrorInfo(e));setStatus('error')}
 };
 useEffect(()=>{void load(applied)},[applied]);
 const loadMore=async()=>{
  if(!next||more==='loading')return;const n=seq.current;setMore('loading');
  try{const page=await api.opportunities(selfId,applied,next);if(n!==seq.current)return;setItems(p=>[...p,...page.projects.filter(x=>!p.some(y=>y.id===x.id))]);setNext(page.next);setMore('idle')}
  catch{if(n===seq.current)setMore('error')}
 };
 useEffect(()=>{if(!visible){scroll.current=window.scrollY;return}if(scroll.current){const y=scroll.current;requestAnimationFrame(()=>window.scrollTo(0,y))}},[visible]);
 const reset=()=>{setDraft(defaults);setApplied(defaults)};
 const atDefaults=sameJson(applied,defaults)&&sameJson(draft,defaults);
 return <OpportunitiesView filters={draft} onFilters={setDraft} onReset={reset} filterError={problem} atDefaults={atDefaults} status={status} error={error} missing={missing}
  items={items} hasMore={!!next} more={more} onMore={()=>void loadMore()} onRetry={()=>void load(applied)} onOpen={open} switcher={switcher} data={data} saved={saved} ctx={ctx}/>;
}

export function OpportunitiesView({filters,onFilters,onReset,filterError,atDefaults,status,error,missing=false,items,hasMore,more,onMore,onRetry,onOpen,switcher,data,saved,ctx}:{
 filters:OppFilters;onFilters:(f:OppFilters)=>void;onReset:()=>void;filterError:string|null;atDefaults:boolean;status:Status;error:ErrorInfo|null;missing?:boolean;
 items:OpportunityCard[];hasMore:boolean;more:'idle'|'loading'|'error';onMore:()=>void;onRetry:()=>void;onOpen:(id:string)=>void;switcher?:ReactNode;data:CollabData|null;saved:SavedState;ctx:InvestCtx}){
 const set=(patch:Partial<OppFilters>)=>onFilters({...filters,...patch});
 const amount=!!(filters.minAmount.trim()||filters.maxAmount.trim());
 let results:ReactNode;
 if(status==='loading')results=<Empty>Se caută oportunități…</Empty>;
 else if(status==='error')results=<Empty>{missing?INVEST_MIGRATION_TEXT:'Lista nu a putut fi încărcată.'}{!missing&&error&&<><br/><small>{error.hint}</small><br/><small>Cod tehnic: {error.code}</small></>}<Button onClick={onRetry}><RefreshCw size={16}/> Încearcă din nou</Button></Empty>;
 else if(!items.length)results=atDefaults
  ?<Empty>Niciun proiect publicat nu caută investiție momentan. Revino mai târziu.</Empty>
  :<Empty>Niciun proiect nu corespunde filtrelor.<br/><small>Încearcă un interval de sumă mai larg sau mai puține tipuri de ofertă.</small><Button secondary onClick={onReset}>Resetează filtrele</Button></Empty>;
 else results=<>
  <p className="filter-summary" role="status">{items.length}{hasMore?'+':''} {items.length===1?'oportunitate':'oportunități'}{atDefaults?'':' pentru filtrele alese'}</p>
  <div className="people-grid">{items.map(p=><OpportunityCardView key={p.id} p={p} onOpen={()=>onOpen(p.id)} state={pairState(data,p.id,p.owner_id,Date.now(),'investitie')} saved={saved} notify={ctx.notify}/>)}</div>
  {hasMore&&<div className="people-more"><Button secondary onClick={onMore} disabled={more==='loading'}>{more==='loading'?'Se încarcă…':'Arată mai multe'}</Button>{more==='error'&&<p className="error" role="alert">Nu am putut încărca restul listei. Încearcă din nou.</p>}</div>}
 </>;
 return <>
  <Heading eyebrow="MATCH · INVESTITOR" title={'Oportunități\nde investiție.'}/>
  <p className="intro">Proiecte publicate care caută investiție, cu oferta propusă de creatori. Salvează-le pentru mai târziu sau arată-ți interesul.</p>
  {switcher}
  <FilterPanel count={oppFilterCount(filters)} onReset={onReset}>
   <label className="field"><span>Caută în titlu și descriere</span><input value={filters.search} maxLength={80} placeholder="ex. atelier" onChange={e=>set({search:e.target.value})}/></label>
   <div className="filters-grid">
    <label className="field"><span>Industrie</span><select value={filters.industry} onChange={e=>set({industry:e.target.value})}><option value="">Oricare</option>{industries.map(i=><option key={i} value={i}>{i}</option>)}</select></label>
    <label className="field"><span>Stadiu</span><select value={filters.stage} onChange={e=>set({stage:e.target.value})}><option value="">Oricare</option>{STAGES.map(([id,l])=><option key={id} value={id}>{l}</option>)}</select></label>
    <label className="field"><span>Oraș</span><input value={filters.city} maxLength={80} placeholder="ex. Cluj" onChange={e=>onFilters({...filters,city:e.target.value,includeRemote:e.target.value.trim()?filters.includeRemote:true})}/></label>
   </div>
   {filters.city.trim()&&<Toggle label="Include și proiectele Remote / Online" checked={filters.includeRemote} onChange={()=>set({includeRemote:!filters.includeRemote})}/>}
   <fieldset className="looking-for"><legend>Investiția totală căutată de proiect (EUR)</legend>
    <div className="filters-grid amount-range">
     <label className="field"><span>De la</span><input inputMode="decimal" value={filters.minAmount} placeholder="ex. 10000" onChange={e=>onFilters(setAmounts(filters,{minAmount:e.target.value}))}/></label>
     <label className="field"><span>Până la</span><input inputMode="decimal" value={filters.maxAmount} placeholder="ex. 50000" onChange={e=>onFilters(setAmounts(filters,{maxAmount:e.target.value}))}/></label>
    </div>
    <p className="caption">Suma totală căutată de proiect, nu contribuția ta. Un proiect poate accepta mai mulți investitori.</p>
    {amount&&!filterError&&<Toggle label="Include și proiectele cu „Investiție de stabilit”" checked={filters.includeUnknown} onChange={()=>set({includeUnknown:!filters.includeUnknown})}/>}
   </fieldset>
   <fieldset className="looking-for"><legend>Tipul ofertei (oricare dintre cele alese)</legend>
    <div className="chips wrap">{OFFER_TYPES.map(([id,label])=><button type="button" key={id} aria-pressed={filters.offerTypes.includes(id)} className={filters.offerTypes.includes(id)?'active':''} onClick={()=>onFilters(toggleOfferType(filters,id))}>{label}</button>)}</div>
   </fieldset>
   {filterError&&<p className="error" role="alert">{filterError}</p>}
  </FilterPanel>
  {status==='ready'&&<RefreshButton onClick={onRetry}/>}
  {results}
  <p className="disclaimer">{OFFER_DISCLAIMER}</p>
 </>;
}

function stateTag(s:PairState){
 switch(s.kind){
  case 'match':return <span className="tag green">Match activ</span>;
  case 'sent':return <span className="tag intent">Interes trimis</span>;
  case 'received':return <span className="tag intent">Ți-a propus proiectul</span>;
  default:return null;
 }
}

function SaveButton({id,saved,notify}:{id:string;saved:SavedState;notify:(t:string)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const on=!!saved.list?.some(x=>x.project_id===id);
 const click=async()=>{if(busy)return;setBusy(true);setError('');try{await saved.toggle(id,!on);notify(on?'Proiectul a fost eliminat din „Salvate”.':'Proiectul a fost salvat.')}catch(e){setError(savedErrorMessage(e))}finally{setBusy(false)}};
 return <><button type="button" className="icon-button save-button" aria-pressed={on} aria-label={on?'Elimină din salvate':'Salvează proiectul'} title={on?'Elimină din salvate':'Salvează'} onClick={()=>void click()} disabled={busy||saved.list===null}>{on?<BookmarkCheck size={18}/>:<Bookmark size={18}/>}</button>
  {error&&<p className="error" role="alert">{error}</p>}</>;
}

function OpportunityCardView({p,onOpen,state,saved,notify}:{p:OpportunityCard;onOpen:()=>void;state:PairState;saved:SavedState;notify:(t:string)=>void}){
 const inv=investmentLabel(p),loc=locationLabel(p);
 return <article className="panel person-card project-discover-card opportunity-card">
  <div className="row"><strong className="project-card-title">{p.title||'Proiect fără titlu'}</strong><SaveButton id={p.id} saved={saved} notify={notify}/></div>
  <p className="project-card-summary">{p.summary}</p>
  <div className="tags">{p.stage&&<span className="tag">{stageName(p.stage)}</span>}{p.industry&&<span className="tag">{p.industry}</span>}{stateTag(state)}</div>
  {loc&&<div className="location"><MapPin size={13}/>{loc}</div>}
  {inv&&<p className="investment"><strong>{inv}</strong></p>}
  <p className="offer-summary">Oferta: {offerSummary(p.offer)}</p>
  <div className="creator-match-person project-card-owner"><span className="avatar"><Avatar profile={{name:p.owner_name||'?',photo:p.ownerAvatarUrl}}/></span><div><strong>{p.owner_name}</strong><p className="caption">Publicat la {dateRo(p.published_at)}</p></div></div>
  <Button secondary onClick={onOpen}>Vezi proiectul <ArrowUpRight size={16}/></Button>
 </article>;
}

// ---------------------------------------------------------------------------
// Match (Investitor) · Salvate
// ---------------------------------------------------------------------------
export function SavedProjects({saved,open,switcher,data,notify}:{saved:SavedState;open:(id:string)=>void;switcher?:ReactNode;data:CollabData|null;notify:(t:string)=>void}){
 const [error,setError]=useState('');
 const [status,setStatus]=useState<Status>(saved.list?'ready':'loading');
 useEffect(()=>{let on=true;setStatus(s=>saved.list?s:'loading');saved.refresh().then(()=>{if(on)setStatus('ready')},e=>{if(on){setError(savedErrorMessage(e));setStatus('error')}});return()=>{on=false}},[]);
 const remove=async(id:string)=>{setError('');try{await saved.toggle(id,false);notify('Proiectul a fost eliminat din „Salvate”.')}catch(e){setError(savedErrorMessage(e))}};
 const list=saved.list??[];
 let body:ReactNode;
 if(!saved.list&&status==='loading')body=<Empty>Se încarcă proiectele salvate…</Empty>;
 else if(!saved.list&&status==='error')body=<Empty>{error}<Button onClick={()=>{setStatus('loading');saved.refresh().then(()=>setStatus('ready'),e=>{setError(savedErrorMessage(e));setStatus('error')})}}>Încearcă din nou</Button></Empty>;
 else if(!list.length)body=<Empty>Nu ai proiecte salvate. Folosește semnul de salvare de pe o oportunitate sau din pagina proiectului ca să le găsești aici mai târziu.</Empty>;
 else body=<>
  <p className="filter-summary" role="status">{list.length} {list.length===1?'proiect salvat':'proiecte salvate'}</p>
  <div className="people-grid">{list.map(s=>s.card
   ?<OpportunityCardView key={s.project_id} p={s.card} onOpen={()=>open(s.project_id)} state={pairState(data,s.project_id,s.card.owner_id,Date.now(),'investitie')} saved={saved} notify={notify}/>
   :<article key={s.project_id} className="panel person-card unavailable-card"><strong>Proiect indisponibil</strong><p className="caption">Proiectul a fost retras din publicare sau șters. Salvat la {dateRo(s.saved_at)}.</p><button type="button" className="text-button" onClick={()=>void remove(s.project_id)}>Elimină din salvate</button></article>)}</div>
 </>;
 return <>
  <Heading eyebrow="MATCH · INVESTITOR" title={'Proiecte\nsalvate.'}/>
  <p className="intro">Lista ta privată. Creatorii nu văd cine le-a salvat proiectul.</p>
  {switcher}
  {error&&saved.list&&<p className="error" role="alert">{error}</p>}
  {body}
 </>;
}

// ---------------------------------------------------------------------------
// Match (Creator) · Investitori
// ---------------------------------------------------------------------------
export function DiscoverInvestors({api,selfId,open,visible=true,switcher}:{api:InvestApi;selfId:string;open:(id:string)=>void;visible?:boolean;switcher?:ReactNode}){
 const defaults=defaultInvestorFilters();
 const [draft,setDraft]=useState<InvestorFilters>(defaults),[applied,setApplied]=useState<InvestorFilters>(defaults);
 const [items,setItems]=useState<InvestorCard[]>([]),[next,setNext]=useState<InvestorCursor|null>(null);
 const [status,setStatus]=useState<Status>('loading'),[error,setError]=useState<ErrorInfo|null>(null),[missing,setMissing]=useState(false),[more,setMore]=useState<'idle'|'loading'|'error'>('idle');
 const seq=useRef(0),scroll=useRef(0);
 useEffect(()=>{
  if(sameJson(draft,applied))return;
  const typed=draft.search!==applied.search||draft.city!==applied.city;
  const id=setTimeout(()=>setApplied(draft),typed?400:0);
  return()=>clearTimeout(id);
 },[draft,applied]);
 const load=async(f:InvestorFilters)=>{
  const n=++seq.current;setStatus('loading');setError(null);setMore('idle');
  try{const page=await api.investors(selfId,f,null);if(n!==seq.current)return;setItems(page.people);setNext(page.next);setMissing(false);setStatus('ready')}
  catch(e){if(n!==seq.current)return;setMissing(investMissing(e));setError(loadErrorInfo(e));setStatus('error')}
 };
 useEffect(()=>{void load(applied)},[applied]);
 const loadMore=async()=>{
  if(!next||more==='loading')return;const n=seq.current;setMore('loading');
  try{const page=await api.investors(selfId,applied,next);if(n!==seq.current)return;setItems(p=>[...p,...page.people.filter(x=>!p.some(y=>y.id===x.id))]);setNext(page.next);setMore('idle')}
  catch{if(n===seq.current)setMore('error')}
 };
 useEffect(()=>{if(!visible){scroll.current=window.scrollY;return}if(scroll.current){const y=scroll.current;requestAnimationFrame(()=>window.scrollTo(0,y))}},[visible]);
 const reset=()=>{setDraft(defaults);setApplied(defaults)};
 const atDefaults=sameJson(applied,defaults)&&sameJson(draft,defaults);
 return <InvestorsView filters={draft} onFilters={setDraft} onReset={reset} atDefaults={atDefaults} status={status} error={error} missing={missing} items={items} hasMore={!!next} more={more}
  onMore={()=>void loadMore()} onRetry={()=>void load(applied)} onOpen={open} switcher={switcher}/>;
}

export function InvestorsView({filters,onFilters,onReset,atDefaults,status,error,missing=false,items,hasMore,more,onMore,onRetry,onOpen,switcher}:{
 filters:InvestorFilters;onFilters:(f:InvestorFilters)=>void;onReset:()=>void;atDefaults:boolean;status:Status;error:ErrorInfo|null;missing?:boolean;
 items:InvestorCard[];hasMore:boolean;more:'idle'|'loading'|'error';onMore:()=>void;onRetry:()=>void;onOpen:(id:string)=>void;switcher?:ReactNode}){
 const set=(patch:Partial<InvestorFilters>)=>onFilters({...filters,...patch});
 let results:ReactNode;
 if(status==='loading')results=<Empty>Se caută investitori…</Empty>;
 else if(status==='error')results=<Empty>{missing?INVEST_MIGRATION_TEXT:'Lista nu a putut fi încărcată.'}{!missing&&error&&<><br/><small>{error.hint}</small><br/><small>Cod tehnic: {error.code}</small></>}<Button onClick={onRetry}><RefreshCw size={16}/> Încearcă din nou</Button></Empty>;
 else if(!items.length)results=atDefaults
  ?<Empty>Niciun investitor nu acceptă propuneri directe momentan. Investitorii pot descoperi oricum proiectele care caută investiție și își pot arăta interesul.</Empty>
  :<Empty>Niciun investitor nu corespunde filtrelor.<Button secondary onClick={onReset}>Resetează filtrele</Button></Empty>;
 else results=<>
  <p className="filter-summary" role="status">{items.length}{hasMore?'+':''} {items.length===1?'investitor':'investitori'}{atDefaults?'':' pentru filtrele alese'}</p>
  <div className="people-grid">{items.map(p=><article key={p.id} className="panel person-card">
   <div className="creator-match-person"><span className="avatar"><Avatar profile={{name:p.display_name,photo:p.avatarUrl}}/></span><div><strong>{p.display_name}</strong>{(p.city||p.company)&&<p className="caption">{[p.company,p.city].filter(Boolean).join(' · ')}</p>}</div></div>
   {p.bio&&<p className="project-card-summary">{p.bio}</p>}
   <div className="tags">{p.industries&&<span className="tag">{p.industries}</span>}</div>
   {p.objectives&&<p className="caption">Interese: {p.objectives}</p>}
   <Button secondary onClick={()=>onOpen(p.id)}>Vezi profilul <ArrowUpRight size={16}/></Button>
  </article>)}</div>
  {hasMore&&<div className="people-more"><Button secondary onClick={onMore} disabled={more==='loading'}>{more==='loading'?'Se încarcă…':'Arată mai multe'}</Button>{more==='error'&&<p className="error" role="alert">Nu am putut încărca restul listei. Încearcă din nou.</p>}</div>}
 </>;
 return <>
  <Heading eyebrow="MATCH · INVESTITORI" title={'Prezintă-ți\nproiectul.'}/>
  <p className="intro">Investitori care au ales să primească propuneri de la creatori. Deschide un profil și propune un proiect publicat care caută investiție.</p>
  {switcher}
  <FilterPanel count={investorFilterCount(filters)} onReset={onReset}>
   <label className="field"><span>Caută după nume, companie sau interese</span><input value={filters.search} maxLength={80} placeholder="ex. agricultură" onChange={e=>set({search:e.target.value})}/></label>
   <div className="filters-grid">
    <label className="field"><span>Industrie de interes</span><select value={filters.industry} onChange={e=>set({industry:e.target.value})}><option value="">Oricare</option>{industries.map(i=><option key={i} value={i}>{i}</option>)}</select></label>
    <label className="field"><span>Oraș</span><input value={filters.city} maxLength={80} placeholder="ex. Iași" onChange={e=>set({city:e.target.value})}/></label>
   </div>
  </FilterPanel>
  {status==='ready'&&<RefreshButton onClick={onRetry}/>}
  {results}
  <p className="disclaimer">Bugetul și preferințele private ale investitorilor nu sunt afișate. Rolul Investitor nu înseamnă investitor verificat.</p>
 </>;
}

// ---------------------------------------------------------------------------
// Profilul unui investitor (Creator): „Propune proiectul”
// ---------------------------------------------------------------------------
export function ProposeProject({investor,open,data,ownProjects,ctx,nav}:{investor:{id:string;name:string};open:boolean|null;data:CollabData|null;ownProjects:PublicProject[]|null;ctx:InvestCtx;nav:(r:string)=>void}){
 const [dialog,setDialog]=useState(false);
 const eligible=(ownProjects??[]).filter(p=>p.status==='published'&&p.looking_for.includes('investitie'));
 const related=eligible.map(p=>({p,s:pairState(data,p.id,investor.id,Date.now(),'investitie')})).filter(x=>x.s.kind!=='none');
 // Un investitor care și-a arătat deja interesul poate primi propunerea chiar dacă nu acceptă propuneri directe (devine Match reciproc).
 const canPropose=open===true||related.some(x=>x.s.kind==='received');
 let action:ReactNode;
 if(data?.investMissing)action=<p className="caption">{INVEST_MIGRATION_TEXT}</p>;
 else if(ownProjects===null||open===null)action=<p className="caption">Se verifică proiectele tale…</p>;
 else if(!canPropose)action=<p className="notice">{investor.name} nu acceptă propuneri directe în acest moment. Poate descoperi însă proiectele care caută investiție și își poate arăta interesul.</p>;
 else if(!eligible.length)action=<p className="notice">Ca să propui un proiect, ai nevoie de un proiect publicat care caută Investiție, cu oferta completată. <button type="button" className="text-button" onClick={()=>nav('projects')}>Proiectele mele</button></p>;
 else action=<Button onClick={()=>setDialog(true)}><Send size={17}/> Propune proiectul</Button>;
 return <div className="person-collab">
  {related.length>0&&<ul className="pair-states">{related.map(({p,s})=><li key={p.id}><strong>«{projectTitle(p)}»</strong>: {investPairText(s)}</li>)}</ul>}
  {action}
  {related.some(x=>x.s.kind!=='blocked')&&<button className="text-button" onClick={()=>nav('match/cereri')}>Vezi cererile</button>}
  {dialog&&<ProposeDialog investor={investor} projects={eligible} data={data} ctx={ctx} close={()=>setDialog(false)}/>}
  <p className="caption">{MATCH_MEANING}</p>
 </div>;
}

function investPairText(s:PairState){
 switch(s.kind){
  case 'match':return 'aveți un Match activ';
  case 'sent':return 'propunere trimisă, în așteptare';
  case 'received':return 'și-a arătat interesul, în așteptare';
  case 'blocked':return s.reason==='refuz'?`propunerea a fost refuzată; o poți trimite din nou după ${dateText(s.until)}`:`conexiunea a fost încheiată de investitor; poți trimite din nou după ${dateText(s.until)}`;
  default:return '';
 }
}

function ProposeDialog({investor,projects,data,ctx,close}:{investor:{id:string;name:string};projects:PublicProject[];data:CollabData|null;ctx:InvestCtx;close:()=>void}){
 const [project,setProject]=useState(projects[0]?.id??''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const chosen=projects.find(p=>p.id===project);
 const state=chosen?pairState(data,chosen.id,investor.id,Date.now(),'investitie'):{kind:'none' as const};
 const problem=messageProblem(message);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy||!chosen)return;if(problem){setError(problem);return}
  setBusy(true);setError('');
  try{const r=await ctx.api.sendInvest(chosen.id,investor.id,message);await ctx.refresh();close();investOutcome(r,'propunere',investor.name,projectTitle(chosen),ctx)}
  catch(err){setError(collabErrorMessage(err,'investitie'));setBusy(false)}};
 return <Modal title={`Propune un proiect lui ${investor.name}`} onClose={close}><form onSubmit={submit} noValidate>
  <label className="field"><span>Proiect</span><select value={project} onChange={e=>{setProject(e.target.value);setError('')}}>{projects.map(p=><option key={p.id} value={p.id}>{projectTitle(p)}</option>)}</select></label>
  {chosen&&<p className="caption">{investmentLabel(chosen)}. Investitorul vede oferta din pagina proiectului.</p>}
  {state.kind!=='none'&&<p className="notice">{state.kind==='received'?`${investor.name} și-a arătat deja interesul pentru acest proiect. Propunerea va crea imediat un Match.`:`Pentru acest proiect: ${investPairText(state)}.`}</p>}
  <MessageField value={message} onChange={setMessage} placeholder="Spune pe scurt de ce crezi că proiectul s-ar potrivi intereselor investitorului."/>
  {error&&<p className="error" role="alert">{error}</p>}
  <Button type="submit" disabled={busy||!chosen||state.kind==='match'||state.kind==='sent'}><Send size={16}/> {busy?'Se trimite…':state.kind==='received'?'Propune și fă Match':'Trimite propunerea'}</Button>
  <Button secondary onClick={close}>Anulează</Button>
 </form></Modal>;
}

// ---------------------------------------------------------------------------
// Acasă · „BuildIT în cifre”
// ---------------------------------------------------------------------------
const intFmt=new Intl.NumberFormat('ro-RO');
export function PlatformStatsView({stats}:{stats:PlatformStats|null|'error'|'missing'}){
 if(stats==='missing'||stats==='error')return null; // fără migrare sau fără conexiune: secțiunea nu apare (fără cifre inventate)
 const v=(n:number|undefined)=>stats?intFmt.format(n??0):'…';
 return <section className="platform-stats" aria-label="BuildIT în cifre"><h2 className="stats-title">BuildIT în cifre</h2>
  <div className="stats stats-4">
   <div className="stat"><small>Utilizatori înregistrați</small><strong>{v(stats?.users)}</strong></div>
   <div className="stat"><small>Proiecte publicate</small><strong>{v(stats?.published_projects)}</strong></div>
   <div className="stat"><small>Match-uri între Creatori</small><strong>{v(stats?.creator_matches)}</strong></div>
   <div className="stat"><small>Conexiuni cu Investitori</small><strong>{v(stats?.investor_connections)}</strong></div>
  </div>
  <p className="caption">Totaluri reale, inclusiv conexiunile încheiate. Conexiunile cu investitorii nu sunt investiții efectuate.</p>
 </section>;
}

export function PlatformStatsLoader({api}:{api:InvestApi}){
 const [stats,setStats]=useState<PlatformStats|null|'error'|'missing'>(null);
 useEffect(()=>{let on=true;api.stats().then(s=>{if(on)setStats(s)},e=>{if(on)setStats(investMissing(e)?'missing':'error')});return()=>{on=false}},[]);
 return <PlatformStatsView stats={stats}/>;
}

// ---------------------------------------------------------------------------
// Setări (Investitor): „Accept propuneri de la Creatori”
// ---------------------------------------------------------------------------
export function ProposalsSetting({api,userId,pending,changed}:{api:InvestApi;userId:string;pending:number;changed:()=>void}){
 const [open,setOpen]=useState<boolean|null|'missing'>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState(false);
 useEffect(()=>{let on=true;api.openToProposals(userId).then(v=>{if(on)setOpen(v===null?'missing':v)},()=>{if(on)setOpen('missing')});return()=>{on=false}},[userId]);
 const save=async(v:boolean)=>{if(busy)return;setBusy(true);setError('');try{await api.setOpenToProposals(userId,v);setOpen(v);setConfirm(false);changed()}catch(e){setError(investMissing(e)?INVEST_MIGRATION_TEXT:'Setarea nu a putut fi salvată. Încearcă din nou.')}finally{setBusy(false)}};
 if(open===null)return <div className="panel proposals-setting"><p className="caption">Se încarcă setarea pentru propuneri…</p></div>;
 if(open==='missing')return <div className="panel proposals-setting"><h3>Propuneri de la Creatori</h3><p className="caption">{INVEST_MIGRATION_TEXT}</p></div>;
 return <div className="panel proposals-setting"><h3>Propuneri de la Creatori</h3>
  <Toggle label="Accept propuneri de la Creatori" checked={open} onChange={()=>{if(busy)return;if(open&&pending>0){setConfirm(true);return}void save(!open)}}/>
  <p className="caption">{open?'Apari în lista Investitorilor din Match, iar creatorii îți pot propune proiectele lor.':'Nu apari în lista Investitorilor. Poți descoperi oricum proiectele și îți poți arăta interesul.'} Bugetul și preferințele tale private nu sunt afișate niciodată. Se salvează imediat.</p>
  {error&&<p className="error" role="alert">{error}</p>}
  {confirm&&<Modal title="Nu mai accepți propuneri?" onClose={()=>setConfirm(false)}><p>Ai {pending===1?'o propunere':`${pending} propuneri`} în așteptare de la creatori. {pending===1?'Aceasta se închide':'Acestea se închid'} automat, iar profilul tău nu mai apare în lista Investitorilor. Interesul pe care l-ai trimis tu rămâne activ.</p>
   <Button onClick={()=>void save(false)} disabled={busy}>Nu mai accept propuneri</Button><Button secondary onClick={()=>setConfirm(false)}>Anulează</Button></Modal>}
 </div>;
}
