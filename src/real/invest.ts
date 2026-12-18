// Etapa 8 · Investitori: oportunități, proiecte salvate, lista Investitorilor și statisticile.
// Regulile (vizibilitate, roluri, limite) sunt aplicate în baza de date: supabase/migrations/20261229000000_investor_connections.sql.
import type {SupabaseClient} from '@supabase/supabase-js';
import {industries} from '../model.ts';
import {STAGES,parseAmount} from './projects.ts';
import {OFFER_TYPES,parseOffer,type Offer,type OfferType} from './offer.ts';

export const OPP_PAGE=12;
const AVATARS='avatars';
const str=(v:unknown)=>typeof v==='string'?v:'';
const ownPhoto=(id:string,path:unknown)=>path===`${id}/avatar.jpg`?path as string:null;

export type OpportunityCard={id:string;title:string;summary:string;industry:string;stage:string;city:string;is_remote:boolean;looking_for:string[];investment_public:number|null;
 published_at:string;owner_id:string;owner_name:string;owner_avatar_path:string|null;ownerAvatarUrl?:string;offer:Offer|null;saved:boolean};
export type SavedProject={project_id:string;saved_at:string;available:boolean;card:OpportunityCard|null};
export type OppFilters={search:string;industry:string;stage:string;city:string;includeRemote:boolean;minAmount:string;maxAmount:string;includeUnknown:boolean;offerTypes:OfferType[]};
export type OppCursor={publishedAt:string;id:string};
export type InvestorCard={id:string;display_name:string;avatar_path:string|null;bio:string;city:string;company:string;industries:string;objectives:string;created_at:string;avatarUrl?:string};
export type InvestorFilters={search:string;industry:string;city:string};
export type InvestorCursor={createdAt:string;id:string};
export type PlatformStats={users:number;published_projects:number;creator_matches:number;investor_connections:number};

export const defaultOppFilters=():OppFilters=>({search:'',industry:'',stage:'',city:'',includeRemote:true,minAmount:'',maxAmount:'',includeUnknown:false,offerTypes:[]});
export const defaultInvestorFilters=():InvestorFilters=>({search:'',industry:'',city:''});
export const sameJson=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

export function oppFilterCount(f:OppFilters){
 let n=0;
 if(f.search.trim())n++;if(f.industry)n++;if(f.stage)n++;
 if(f.city.trim()){n++;if(!f.includeRemote)n++}
 if(f.minAmount.trim()||f.maxAmount.trim()){n++;if(f.includeUnknown)n++}
 if(f.offerTypes.length)n++;
 return n;
}
export const investorFilterCount=(f:InvestorFilters)=>[f.search.trim(),f.industry,f.city.trim()].filter(Boolean).length;

/** Sumele (de la / până la): text gol = fără limită; „de la” nu poate depăși „până la”. */
export function oppFiltersProblem(f:OppFilters){
 const a=parseAmount(f.minAmount),b=parseAmount(f.maxAmount);
 if(a.problem)return `Suma căutată (de la): ${a.problem}.`;
 if(b.problem)return `Suma căutată (până la): ${b.problem}.`;
 if(a.value!=null&&b.value!=null&&Number(a.value)>Number(b.value))return 'Suma „de la” nu poate fi mai mare decât suma „până la”.';
 return null;
}
/** Golirea ambelor sume resetează opțiunea pentru proiectele fără sumă estimată (vizibilă doar cu o limită). */
export const setAmounts=(f:OppFilters,patch:Partial<Pick<OppFilters,'minAmount'|'maxAmount'>>):OppFilters=>{const n={...f,...patch};return {...n,includeUnknown:n.minAmount.trim()||n.maxAmount.trim()?n.includeUnknown:false}};
export const toggleOfferType=(f:OppFilters,t:OfferType):OppFilters=>({...f,offerTypes:f.offerTypes.includes(t)?f.offerTypes.filter(x=>x!==t):OFFER_TYPES.map(([id])=>id).filter(id=>id===t||f.offerTypes.includes(id))});

export function oppArgs(f:OppFilters,cursor:OppCursor|null|undefined,limit:number){
 const min=parseAmount(f.minAmount).value,max=parseAmount(f.maxAmount).value,city=f.city.replace(/\s+/g,' ').trim();
 return {
  p_search:f.search.replace(/\s+/g,' ').trim().slice(0,80)||null,
  p_industry:industries.includes(f.industry)?f.industry:null,
  p_stage:STAGES.some(([id])=>id===f.stage)?f.stage:null,
  p_city:city?city.slice(0,80):null,
  p_include_remote:city?f.includeRemote:true,
  p_min_amount:min,p_max_amount:max,
  p_include_unknown:(min!=null||max!=null)&&f.includeUnknown,
  p_offer_types:f.offerTypes.length?OFFER_TYPES.map(([id])=>id).filter(id=>f.offerTypes.includes(id)):null,
  p_after_published_at:cursor?.publishedAt??null,p_after_id:cursor?.id??null,p_limit:limit
 };
}
export function investorArgs(f:InvestorFilters,cursor:InvestorCursor|null|undefined,limit:number){
 const city=f.city.replace(/\s+/g,' ').trim();
 return {p_search:f.search.replace(/\s+/g,' ').trim().slice(0,80)||null,p_industry:industries.includes(f.industry)?f.industry:null,p_city:city?city.slice(0,80):null,
  p_after_created_at:cursor?.createdAt??null,p_after_id:cursor?.id??null,p_limit:limit};
}

function toCard(r:Record<string,unknown>):OpportunityCard{
 const owner=str(r.owner_id);
 return {id:str(r.id)||str(r.project_id),title:str(r.title),summary:str(r.summary),industry:str(r.industry),stage:str(r.stage),city:str(r.city),is_remote:!!r.is_remote,
  looking_for:Array.isArray(r.looking_for)?r.looking_for.filter((x):x is string=>typeof x==='string'):[],investment_public:r.investment_public==null?null:Number(r.investment_public),
  published_at:str(r.published_at),owner_id:owner,owner_name:str(r.owner_name),owner_avatar_path:ownPhoto(owner,r.owner_avatar_path),offer:parseOffer(r.offer),saved:!!r.saved};
}

export type InvestApi={
 opportunities(selfId:string,f:OppFilters,cursor?:OppCursor|null):Promise<{projects:OpportunityCard[];next:OppCursor|null}>;
 saved():Promise<SavedProject[]>;
 save(project:string):Promise<void>;
 unsave(project:string):Promise<void>;
 investors(selfId:string,f:InvestorFilters,cursor?:InvestorCursor|null):Promise<{people:InvestorCard[];next:InvestorCursor|null}>;
 stats():Promise<PlatformStats>;
 /** null: migrarea etapei 8 nu este aplicată (coloana lipsește). */
 openToProposals(userId:string):Promise<boolean|null>;
 /** „Accept propuneri de la Creatori” (coloană pe care utilizatorul o poate modifica oricum din Setări). */
 setOpenToProposals(userId:string,open:boolean):Promise<void>;
};

export function createInvestApi(client:SupabaseClient):InvestApi{
 const fail=(error:unknown)=>{if(error)throw error};
 const sign=async<T extends {avatarUrl?:string}>(items:T[],path:(x:T)=>string|null,set:(x:T,url:string|undefined)=>void)=>{
  const paths=[...new Set(items.map(path).filter((p):p is string=>!!p))];
  if(!paths.length)return;
  try{
   const signed=await client.storage.from(AVATARS).createSignedUrls(paths,3600);
   const urls=new Map((signed.data??[]).filter(s=>s.signedUrl&&!s.error).map(s=>[s.path,s.signedUrl]));
   for(const x of items){const p=path(x);if(p)set(x,urls.get(p)??undefined)}
  }catch{/* fără fotografii: rămân inițialele */}
 };
 const signCards=(cards:OpportunityCard[])=>sign(cards as (OpportunityCard&{avatarUrl?:string})[],c=>c.owner_avatar_path,(c,u)=>{c.ownerAvatarUrl=u});
 return {
  async opportunities(selfId,f,cursor){
   const {data,error}=await client.rpc('discover_opportunities',oppArgs(f,cursor,OPP_PAGE+1));fail(error);
   const rows=((data??[]) as Record<string,unknown>[]).filter(r=>r&&r.owner_id!==selfId);
   const page=rows.slice(0,OPP_PAGE).map(toCard);
   await signCards(page);
   const last=page.at(-1);
   return {projects:page,next:rows.length>OPP_PAGE&&last?{publishedAt:last.published_at,id:last.id}:null};
  },
  async saved(){
   const {data,error}=await client.rpc('my_saved_projects');fail(error);
   const list=((data??[]) as Record<string,unknown>[]).map(r=>({project_id:str(r.project_id),saved_at:str(r.saved_at),available:!!r.available,card:r.available?{...toCard(r),saved:true}:null}));
   await signCards(list.map(s=>s.card).filter((c):c is OpportunityCard=>!!c));
   return list;
  },
  async save(project){const {error}=await client.from('saved_projects').insert({project_id:project});if(error&&(error as {code?:string}).code!=='23505')throw error},
  async unsave(project){const {error}=await client.from('saved_projects').delete().eq('project_id',project);fail(error)},
  async investors(selfId,f,cursor){
   const {data,error}=await client.rpc('discover_investors',investorArgs(f,cursor,OPP_PAGE+1));fail(error);
   const rows=((data??[]) as Record<string,unknown>[]).filter(r=>r&&r.id!==selfId);
   const page:InvestorCard[]=rows.slice(0,OPP_PAGE).map(r=>({id:str(r.id),display_name:str(r.display_name),avatar_path:ownPhoto(str(r.id),r.avatar_path),bio:str(r.bio),city:str(r.city),company:str(r.company),
    industries:str(r.industries),objectives:str(r.objectives),created_at:str(r.created_at)}));
   await sign(page,p=>p.avatar_path,(p,u)=>{p.avatarUrl=u});
   const last=page.at(-1);
   return {people:page,next:rows.length>OPP_PAGE&&last?{createdAt:last.created_at,id:last.id}:null};
  },
  async stats(){
   const {data,error}=await client.rpc('platform_stats');fail(error);
   const r=((Array.isArray(data)?data[0]:data)??{}) as Record<string,unknown>;
   return {users:Number(r.users??0),published_projects:Number(r.published_projects??0),creator_matches:Number(r.creator_matches??0),investor_connections:Number(r.investor_connections??0)};
  },
  async openToProposals(userId){
   const {data,error}=await client.from('profiles').select('open_to_proposals').eq('id',userId).maybeSingle();
   if(error){if(investMissing(error))return null;throw error}
   return !!(data as {open_to_proposals?:boolean}|null)?.open_to_proposals;
  },
  async setOpenToProposals(userId,open){const {data,error}=await client.from('profiles').update({open_to_proposals:open}).eq('id',userId).select('id');fail(error);if(!data?.length)throw {code:'42501'}}
 };
}

const MISSING=['PGRST202','42883','PGRST205','42P01','42703','PGRST204'];
export const investMissing=(e:unknown)=>MISSING.includes((e as {code?:string}|null)?.code??'');
export const INVEST_MIGRATION_TEXT='Funcțiile pentru investitori nu sunt încă disponibile în baza de date. Aplică în Supabase migrarea 20261229000000_investor_connections.sql.';
