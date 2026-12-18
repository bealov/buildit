// Etapa 8 · Oferta Creatorului pentru investitori: tipuri, formular, validare și texte de afișare.
// Aceleași reguli ca în supabase/migrations/20261229000000_investor_connections.sql (baza de date le impune oricum).
// Oferta este orientativă: aplicația afișează doar ce a scris Creatorul, fără calcule (evaluări, randamente, împărțiri).
import {parseFinancialInput} from '../financialInput.ts';

export const OFFER_TYPES=[['participatie','Participație în companie'],['profit','Procent din profit'],['rambursare','Rambursare cu dobândă'],['negociabil','Negociabil'],['alta','Altă formă de colaborare']] as const;
export type OfferType=typeof OFFER_TYPES[number][0];
export const OFFER_LIMITS={purpose:500,other:300,months:240};
export const offerTypeName=(t:string)=>OFFER_TYPES.find(([id])=>id===t)?.[1]??t;
const isOfferType=(t:unknown):t is OfferType=>OFFER_TYPES.some(([id])=>id===t);
const CONCRETE:OfferType[]=['participatie','profit','rambursare','alta'];

/** Oferta salvată (tabelul project_offers sau câmpul „offer” din listele de descoperire). */
export type Offer={types:OfferType[];equity_pct:number|null;profit_pct:number|null;profit_months:number|null;interest_pct:number|null;loan_months:number|null;
 other_text:string;purpose:string;multiple_investors:boolean;min_contribution:number|null;terms_negotiable:boolean};
/** Formularul (text editabil). */
export type OfferForm={types:OfferType[];equity_pct:string;profit_pct:string;profit_months:string;interest_pct:string;loan_months:string;other_text:string;purpose:string;
 multiple_investors:boolean;min_contribution:string;terms_negotiable:boolean};

export const emptyOfferForm=():OfferForm=>({types:[],equity_pct:'',profit_pct:'',profit_months:'',interest_pct:'',loan_months:'',other_text:'',purpose:'',multiple_investors:false,min_contribution:'',terms_negotiable:false});

const num=(v:unknown)=>v==null||v===''?null:Number.isFinite(Number(v))?Number(v):null;
const text=(v:unknown)=>v==null||v===''?'':String(v).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'').replace('.',',');

/** Citește oferta dintr-un rând sau dintr-un obiect JSON; null dacă lipsește. Doar câmpurile cunoscute. */
export function parseOffer(raw:unknown):Offer|null{
 if(!raw||typeof raw!=='object')return null;
 const r=raw as Record<string,unknown>;
 const types=Array.isArray(r.types)?OFFER_TYPES.map(([id])=>id).filter(id=>(r.types as unknown[]).includes(id)):[];
 return {types,equity_pct:num(r.equity_pct),profit_pct:num(r.profit_pct),profit_months:num(r.profit_months),interest_pct:num(r.interest_pct),loan_months:num(r.loan_months),
  other_text:typeof r.other_text==='string'?r.other_text:'',purpose:typeof r.purpose==='string'?r.purpose:'',multiple_investors:!!r.multiple_investors,
  min_contribution:num(r.min_contribution),terms_negotiable:!!r.terms_negotiable};
}

export function formFromOffer(o:Offer|null):OfferForm{
 if(!o)return emptyOfferForm();
 return {types:o.types.filter(isOfferType),equity_pct:text(o.equity_pct),profit_pct:text(o.profit_pct),profit_months:o.profit_months==null?'':String(o.profit_months),
  interest_pct:text(o.interest_pct),loan_months:o.loan_months==null?'':String(o.loan_months),other_text:o.other_text,purpose:o.purpose,
  multiple_investors:o.multiple_investors,min_contribution:text(o.min_contribution),terms_negotiable:o.terms_negotiable};
}

export const showsTermsNegotiable=(types:readonly OfferType[])=>!types.includes('negociabil')&&types.some(t=>CONCRETE.includes(t));

// ---------------------------------------------------------------------------
// Validare
// ---------------------------------------------------------------------------
function pct(t:string,label:string,allowZero:boolean){
 const v=t.trim();if(!v)return {value:null,problem:null};
 const n=parseFinancialInput(v);
 if(n===null||/[.,]\d{3,}$/.test(v))return {value:null,problem:`${label}: introdu un procent cu cel mult două zecimale (ex. 12,5).`};
 if(n>100||(!allowZero&&n<=0))return {value:null,problem:`${label}: ${allowZero?'între 0 și 100':'mai mare decât 0 și cel mult 100'}.`};
 return {value:v.replace(',','.'),problem:null};
}
function months(t:string,label:string){
 const v=t.trim();if(!v)return {value:null,problem:null};
 if(!/^\d+$/.test(v)||Number(v)<1||Number(v)>OFFER_LIMITS.months)return {value:null,problem:`${label}: un număr întreg de luni, între 1 și ${OFFER_LIMITS.months}.`};
 return {value:String(Number(v)),problem:null};
}
function amount(t:string,label:string){
 const v=t.trim();if(!v)return {value:null,problem:null};
 const n=parseFinancialInput(v);
 if(n===null||/[.,]\d{3,}$/.test(v)||n<=0||n>=1e12)return {value:null,problem:`${label}: introdu o sumă mai mare decât 0, cu cel mult două zecimale, fără separatori de mii.`};
 return {value:v.replace(',','.'),problem:null};
}

/** Erori de format (blochează orice salvare). Doar pentru variantele alese: celelalte nu se trimit. */
export function offerFormatProblems(f:OfferForm):string[]{
 const out:string[]=[];
 const has=(t:OfferType)=>f.types.includes(t);
 if(has('participatie'))out.push(pct(f.equity_pct,'Participație oferită',false).problem??'');
 if(has('profit')){out.push(pct(f.profit_pct,'Procent din profit',false).problem??'');out.push(months(f.profit_months,'Perioada pentru profit').problem??'')}
 if(has('rambursare')){out.push(pct(f.interest_pct,'Dobânda anuală',true).problem??'');out.push(months(f.loan_months,'Perioada de rambursare').problem??'')}
 if(has('alta')&&f.other_text.trim().length>OFFER_LIMITS.other)out.push(`Descrierea altei forme de colaborare poate avea cel mult ${OFFER_LIMITS.other} de caractere.`);
 if(f.purpose.trim().length>OFFER_LIMITS.purpose)out.push(`Destinația investiției poate avea cel mult ${OFFER_LIMITS.purpose} de caractere.`);
 if(f.multiple_investors)out.push(amount(f.min_contribution,'Contribuția minimă').problem??'');
 return out.filter(Boolean);
}

/** Ce lipsește pentru publicare (aceleași reguli ca private.offer_problem). investment = suma căutată, dacă este estimată. */
export function offerMissing(f:OfferForm,investment:number|null):string[]{
 const out:string[]=[];
 const has=(t:OfferType)=>f.types.includes(t);
 if(!f.types.length)return ['ce oferi investitorilor (cel puțin o variantă)'];
 if(!f.purpose.trim())out.push('destinația investiției');
 if(has('participatie')&&!f.equity_pct.trim())out.push('procentul de participație');
 if(has('profit')&&(!f.profit_pct.trim()||!f.profit_months.trim()))out.push('procentul din profit și perioada');
 if(has('rambursare')&&(!f.interest_pct.trim()||!f.loan_months.trim()))out.push('dobânda și perioada de rambursare');
 if(has('alta')&&!f.other_text.trim())out.push('descrierea celeilalte forme de colaborare');
 const min=f.multiple_investors?amount(f.min_contribution,'').value:null;
 if(min!=null&&investment!=null&&Number(min)>investment)out.push('o contribuție minimă cel mult egală cu investiția căutată');
 return out;
}

/** Datele trimise la salvare (p_public.offer). Câmpurile variantelor nealese se trimit goale (baza de date le golește oricum). */
export function offerPayload(f:OfferForm){
 const has=(t:OfferType)=>f.types.includes(t);
 return {
  types:OFFER_TYPES.map(([id])=>id).filter(has),
  equity_pct:has('participatie')?pct(f.equity_pct,'',false).value:null,
  profit_pct:has('profit')?pct(f.profit_pct,'',false).value:null,
  profit_months:has('profit')?months(f.profit_months,'').value:null,
  interest_pct:has('rambursare')?pct(f.interest_pct,'',true).value:null,
  loan_months:has('rambursare')?months(f.loan_months,'').value:null,
  other_text:has('alta')?f.other_text.trim():'',
  purpose:f.purpose.trim(),
  multiple_investors:f.multiple_investors,
  min_contribution:f.multiple_investors?amount(f.min_contribution,'').value:null,
  terms_negotiable:showsTermsNegotiable(f.types)&&f.terms_negotiable
 };
}

/** Formularul → oferta (pentru previzualizare), cu aceleași reguli ca la salvare. */
export function offerFromForm(f:OfferForm):Offer{
 const p=offerPayload(f);
 return {...p,types:p.types as OfferType[],equity_pct:num(p.equity_pct),profit_pct:num(p.profit_pct),profit_months:num(p.profit_months),interest_pct:num(p.interest_pct),loan_months:num(p.loan_months),min_contribution:num(p.min_contribution)};
}

// ---------------------------------------------------------------------------
// Afișare (fără calcule: doar ce a scris Creatorul)
// ---------------------------------------------------------------------------
const nf=new Intl.NumberFormat('ro-RO',{minimumFractionDigits:0,maximumFractionDigits:2});
const pctText=(v:number|null)=>v==null?'':`${nf.format(v)}%`;
const monthsText=(m:number|null)=>m==null?'':m===1?'1 lună':`${m} luni`;
export const eurText=(v:number)=>`${nf.format(v)} EUR`;

/** O linie pentru fiecare variantă aleasă: „Participație în companie: 10%”. */
export function offerLines(o:Offer):string[]{
 return o.types.map(t=>{
  switch(t){
   case 'participatie':return `Participație în companie: ${pctText(o.equity_pct)}`;
   case 'profit':return `Procent din profit: ${pctText(o.profit_pct)}${o.profit_months?`, timp de ${monthsText(o.profit_months)}`:''}`;
   case 'rambursare':return `Rambursare cu dobândă: ${pctText(o.interest_pct)} pe an${o.loan_months?`, în ${monthsText(o.loan_months)}`:''}`;
   case 'negociabil':return 'Condiții negociabile';
   case 'alta':return `Altă formă de colaborare: ${o.other_text}`;
  }
 });
}

/** Rezumatul de pe card: „Participație 10% · Rambursare 8% · Negociabil”. */
export function offerSummary(o:Offer|null):string{
 if(!o||!o.types.length)return 'Oferta nu este precizată încă';
 const parts=o.types.map(t=>t==='participatie'?`Participație ${pctText(o.equity_pct)}`:t==='profit'?`Profit ${pctText(o.profit_pct)}`:t==='rambursare'?`Rambursare ${pctText(o.interest_pct)}`:t==='negociabil'?'Negociabil':'Altă formă');
 if(o.terms_negotiable)parts.push('condiții negociabile');
 return parts.join(' · ');
}

/** „Acceptă mai mulți investitori (minimum 5.000 EUR)” sau „Un singur investitor”. */
export function investorsText(o:Offer){
 return o.multiple_investors?`Acceptă mai mulți investitori${o.min_contribution!=null?` · contribuție minimă ${eurText(o.min_contribution)}`:''}`:'Caută un singur investitor';
}

export const OFFER_DISCLAIMER='Oferta este orientativă și nu reprezintă o obligație contractuală. Platforma facilitează doar întâlnirea; nu procesează investiții, nu verifică părțile și nu oferă consultanță juridică sau financiară.';
