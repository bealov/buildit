// Câmp de filtrare după competență, comun pentru „Descoperă oameni” și „Descoperă proiecte”.
// Text liber (orice competență) + sugestii ca butoane, ușor de atins pe telefon.
// Nu folosim <datalist>: pe iPhone (Safari) lista nu apare ca pe laptop.
import {useId} from 'react';
import {SKILL_SUGGESTIONS,foldSkill} from '../participation';

export function SkillFilterInput({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 const id=useId(),hint=id+'-hint';
 const current=foldSkill(value);
 return <div className="field skill-filter">
  <label htmlFor={id}><span>{label}</span></label>
  <input id={id} value={value} maxLength={40} placeholder="Scrie sau alege mai jos" autoComplete="off" aria-describedby={hint} onChange={e=>onChange(e.target.value)}/>
  <div className="chips wrap suggestion-chips" role="group" aria-label={`Sugestii: ${label}`}>
   {SKILL_SUGGESTIONS.map(s=>{const on=!!current&&foldSkill(s)===current;
    return <button type="button" key={s} aria-pressed={on} className={on?'active':''} onClick={()=>onChange(on?'':s)}>{s}</button>})}
  </div>
  <p className="caption" id={hint}>Atinge o sugestie sau scrie altă competență. Atinge din nou sugestia aleasă ca să o elimini.</p>
 </div>;
}
