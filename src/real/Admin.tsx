// Etapa 9 · Panoul de administrare: doar vizualizarea statisticilor agregate (fără acțiuni asupra datelor).
import {useEffect,useState,type ReactNode} from 'react';
import {Users,FolderKanban,Handshake,RefreshCw,ShieldCheck} from 'lucide-react';
import {Button,Heading,Empty} from '../ui';
import {adminErrorMessage,share,type AdminApi,type AdminStats} from './admin.ts';

const fmt=new Intl.NumberFormat('ro-RO');
const timeFmt=new Intl.DateTimeFormat('ro-RO',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});

/** Bară „parte din întreg” cu două segmente; valorile sunt și în text, deci culoarea nu este singurul indiciu. */
function Split({a,b,labelA,labelB}:{a:number;b:number;labelA:string;labelB:string}){
 const total=a+b;
 return <div className="admin-split">
  <div className="admin-bar" role="img" aria-label={`${labelA}: ${fmt.format(a)} (${share(a,total)}%), ${labelB}: ${fmt.format(b)} (${share(b,total)}%)`}>
   {total>0?<>{a>0&&<i className="seg-a" style={{flexGrow:a}}/>}{b>0&&<i className="seg-b" style={{flexGrow:b}}/>}</>:<i className="seg-empty"/>}
  </div>
  <dl className="admin-legend">
   <div><dt><span className="key key-a" aria-hidden/>{labelA}</dt><dd>{fmt.format(a)}<small>{share(a,total)}%</small></dd></div>
   <div><dt><span className="key key-b" aria-hidden/>{labelB}</dt><dd>{fmt.format(b)}<small>{share(b,total)}%</small></dd></div>
  </dl>
 </div>;
}

function Group({icon,title,total,totalLabel,children,note}:{icon:ReactNode;title:string;total:number;totalLabel:string;children:ReactNode;note?:string}){
 return <section className="panel admin-group" aria-label={title}>
  <header className="admin-group-head"><span className="admin-icon">{icon}</span><h2>{title}</h2></header>
  <p className="admin-hero"><strong>{fmt.format(total)}</strong><span>{totalLabel}</span></p>
  {children}
  {note&&<p className="caption">{note}</p>}
 </section>;
}

function Metric({label,value,hint}:{label:string;value:number;hint?:string}){
 return <div className="admin-metric"><small>{label}</small><strong>{fmt.format(value)}</strong>{hint&&<span>{hint}</span>}</div>;
}

function Connections({title,s}:{title:string;s:{total:number;active:number;ended:number}}){
 return <div className="admin-sub"><h3>{title}<b>{fmt.format(s.total)}</b></h3><Split a={s.active} b={s.ended} labelA="Active" labelB="Încheiate"/></div>;
}

export function AdminStatsView({stats}:{stats:AdminStats}){
 const u=stats.users,p=stats.projects;
 return <div className="admin-grid">
  <Group icon={<Users size={18}/>} title="Utilizatori" total={u.total} totalLabel="utilizatori înregistrați"
   note="Fiecare utilizator este numărat o singură dată în total. Creatorii și Investitorii includ și utilizatorii cu ambele roluri. Contul de administrator nu este numărat.">
   <div className="admin-metrics"><Metric label="Creatori" value={u.creators}/><Metric label="Investitori" value={u.investors}/><Metric label="Ambele roluri" value={u.both}/></div>
  </Group>
  <Group icon={<FolderKanban size={18}/>} title="Proiecte" total={p.total} totalLabel="proiecte existente">
   <Split a={p.published} b={p.drafts} labelA="Publicate" labelB="Ciorne"/>
  </Group>
  <Group icon={<Handshake size={18}/>} title="Conexiuni" total={stats.creatorMatches.total+stats.investorConnections.total} totalLabel="conexiuni în total, inclusiv istoricul"
   note="O pereche reactivată este numărată o singură dată. Conexiunile cu Investitori înseamnă intenția reciprocă de a discuta, nu investiții efectuate.">
   <Connections title="Match-uri între Creatori" s={stats.creatorMatches}/>
   <Connections title="Conexiuni cu Investitori" s={stats.investorConnections}/>
  </Group>
 </div>;
}

export function AdminPanel({api}:{api:AdminApi}){
 const [state,setState]=useState<{kind:'loading'}|{kind:'ready';stats:AdminStats}|{kind:'error';message:string}>({kind:'loading'});
 const [busy,setBusy]=useState(false);
 const load=async()=>{setBusy(true);try{setState({kind:'ready',stats:await api.stats()})}catch(e){setState({kind:'error',message:adminErrorMessage(e)})}finally{setBusy(false)}};
 useEffect(()=>{void load()},[]);
 return <>
  <Heading eyebrow="ADMINISTRARE · DOAR VIZUALIZARE" title={'Statistici\nplatformă.'}/>
  <p className="intro">Totaluri agregate, calculate direct în baza de date. Nu conțin date personale și nu permit modificări.</p>
  <div className="admin-toolbar">
   <span className="admin-badge"><ShieldCheck size={14}/> Cont de administrator</span>
   {state.kind==='ready'&&<small>Actualizat la {state.stats.generatedAt?timeFmt.format(new Date(state.stats.generatedAt)):'—'}</small>}
   <button type="button" className="text-button" onClick={()=>void load()} disabled={busy}><RefreshCw size={14}/> {busy?'Se actualizează…':'Actualizează'}</button>
  </div>
  {state.kind==='loading'&&<Empty>Se încarcă statisticile…</Empty>}
  {state.kind==='error'&&<Empty>{state.message}<Button onClick={()=>void load()}>Încearcă din nou</Button></Empty>}
  {state.kind==='ready'&&<AdminStatsView stats={state.stats}/>}
 </>;
}

/** Ruta #admin pentru un cont obișnuit: fără date; baza de date refuză oricum statisticile. */
export function AdminRestricted({home}:{home:()=>void}){
 return <Empty>Acces restricționat. Această pagină este disponibilă doar contului de administrator.<Button onClick={home}>Înapoi la Acasă</Button></Empty>;
}
