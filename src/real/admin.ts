// Etapa 9 · Administrare: doar statistici agregate, doar pentru contul de administrator.
// Accesul este verificat în baza de date (supabase/migrations/20261230000000_admin_panel.sql): interfața doar alege ecranul.
import type {SupabaseClient} from '@supabase/supabase-js';

export type AdminStats={
 users:{total:number;creators:number;investors:number;both:number};
 projects:{total:number;published:number;drafts:number};
 creatorMatches:{total:number;active:number;ended:number};
 investorConnections:{total:number;active:number;ended:number};
 generatedAt:string;
};
export type AdminApi={
 /** true doar pentru contul curent de administrator; false pentru ceilalți sau dacă migrarea lipsește. */
 amIAdmin():Promise<boolean>;
 stats():Promise<AdminStats>;
};

const MISSING=['PGRST202','42883','PGRST205','42P01'];
export const adminMissing=(e:unknown)=>MISSING.includes((e as {code?:string}|null)?.code??'');
export const adminDenied=(e:unknown)=>(e as {code?:string}|null)?.code==='42501';
const num=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)&&n>=0?Math.floor(n):0};

export function statsFromRow(r:Record<string,unknown>):AdminStats{
 return {
  users:{total:num(r.users_total),creators:num(r.users_creators),investors:num(r.users_investors),both:num(r.users_both)},
  projects:{total:num(r.projects_total),published:num(r.projects_published),drafts:num(r.projects_draft)},
  creatorMatches:{total:num(r.creator_matches_total),active:num(r.creator_matches_active),ended:num(r.creator_matches_ended)},
  investorConnections:{total:num(r.investor_connections_total),active:num(r.investor_connections_active),ended:num(r.investor_connections_ended)},
  generatedAt:typeof r.generated_at==='string'?r.generated_at:'',
 };
}

export function createAdminApi(client:SupabaseClient):AdminApi{
 return {
  async amIAdmin(){
   const {data,error}=await client.rpc('am_i_admin');
   if(error){if(adminMissing(error))return false;throw error}
   return data===true;
  },
  async stats(){
   const {data,error}=await client.rpc('admin_platform_stats');if(error)throw error;
   const row=(Array.isArray(data)?data[0]:data) as Record<string,unknown>|undefined;
   if(!row)throw new Error('Statisticile lipsesc.');
   return statsFromRow(row);
  },
 };
}

export const ADMIN_MIGRATION_TEXT='Panoul de administrare nu este încă disponibil în baza de date. Aplică în Supabase migrarea 20261230000000_admin_panel.sql.';
export function adminErrorMessage(e:unknown){
 if(adminDenied(e))return 'Acces restricționat. Doar contul de administrator poate vedea statisticile platformei.';
 if(adminMissing(e))return ADMIN_MIGRATION_TEXT;
 return 'Statisticile nu au putut fi încărcate. Verifică conexiunea și încearcă din nou.';
}
/** Procent rotunjit, sigur la total 0 (fără împărțire la zero). */
export const share=(part:number,total:number)=>total>0?Math.round(part*100/total):0;
