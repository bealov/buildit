// Panoul de filtre comun pentru „Descoperă oameni” și „Descoperă proiecte”.
// Pe telefon (≤600px) se poate restrânge; selecțiile se păstrează (conținutul rămâne montat, doar ascuns).
import {useEffect,useId,useState,type ReactNode} from 'react';
import {ChevronDown,RefreshCw,SlidersHorizontal} from 'lucide-react';

const NARROW='(max-width: 600px)';
function useNarrow(){
 const get=()=>typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia(NARROW).matches;
 const [narrow,setNarrow]=useState(get);
 useEffect(()=>{
  if(typeof window.matchMedia!=='function')return;
  const m=window.matchMedia(NARROW),on=()=>setNarrow(m.matches);on();
  m.addEventListener('change',on);return()=>m.removeEventListener('change',on);
 },[]);
 return narrow;
}

export const activeLabel=(n:number)=>n?` (${n} ${n===1?'activ':'active'})`:'';

export function FilterPanel({count,onReset,children}:{count:number;onReset:()=>void;children:ReactNode}){
 const narrow=useNarrow(),[open,setOpen]=useState(false),id=useId();
 const shown=!narrow||open;
 return <form className={'panel people-filters'+(narrow?' collapsible':'')+(shown?'':' collapsed')} onSubmit={e=>e.preventDefault()} aria-label="Filtre">
  <div className="filters-head">
   {narrow
    ?<button type="button" className="filters-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}><SlidersHorizontal size={16}/><strong>Filtre{activeLabel(count)}</strong><ChevronDown size={16} className={open?'flip':''} aria-hidden="true"/></button>
    :<><SlidersHorizontal size={16}/><strong>Filtre{activeLabel(count)}</strong></>}
   {count>0&&<button type="button" className="text-button" onClick={onReset}>Resetează filtrele</button>}
  </div>
  <div id={id} className="filters-body" hidden={!shown}>{children}</div>
 </form>;
}

/** Reîncarcă lista cu aceleași filtre (elemente noi sau modificate între timp). Paginile deja încărcate se reiau de la început. */
export function RefreshButton({onClick}:{onClick:()=>void}){
 return <div className="list-refresh"><button type="button" className="text-button" onClick={onClick}><RefreshCw size={13}/> Actualizează lista</button></div>;
}
