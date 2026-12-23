import type {Pool,PoolClient} from 'pg';
import type {SessionResult} from '../auth/session-boundary.ts';
import {rangeDays} from '../shared/core.ts';
type Authed=Extract<SessionResult,{ok:true}>;
type Range={from:string;to:string};
export type QueryConnection=Pick<PoolClient,'query'|'release'>;
export type QueryPool={connect():Promise<QueryConnection>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validate(s:Authed,range:Range){
 if(!s.ok||!s.actor.active||s.subject!==s.actor.userId||!uuid.test(s.actor.companyId)||!uuid.test(s.actor.employeeId))throw new Error('UNAUTHENTICATED');
 rangeDays(range);
}
/** One transaction as the signed-in person, under the restricted role. Read-only unless a fixed server-side `begin` says otherwise. */
export async function scoped<T>(pool:QueryPool,s:Authed,fn:(client:QueryConnection)=>Promise<T>,begin='BEGIN READ ONLY'){
 const c=await pool.connect();let destructiveRelease=false;
 try{
  await c.query(begin);
  // Dedicated server login is not provisioned. Refuse owner/elevated/login class before switching.
  const login=await c.query<{safe:boolean}>("SELECT NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb) AND rolcanlogin AND NOT EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspname='ps' AND n.nspowner=pg_roles.oid) AS safe FROM pg_roles WHERE rolname=session_user");
  if(login.rows.length!==1||login.rows[0].safe!==true)throw new Error('UNSAFE_DATABASE_LOGIN');
  await c.query('SET LOCAL ROLE ps_app_runtime');
  await c.query("SELECT set_config('ps.auth_subject',$1,true)",[s.subject]);
  const ctx=await c.query<{company_id:string;employee_id:string;app_role:string}>('SELECT company_id,employee_id,app_role FROM ps.actor_context()');
  const a=ctx.rows[0];
  if(ctx.rows.length!==1||a.company_id!==s.actor.companyId||a.employee_id!==s.actor.employeeId||a.app_role!==s.actor.role)throw new Error('SESSION_CONTEXT_CHANGED');
  const result=await fn(c);
  await c.query('COMMIT');
  return result;
 }catch(e){
  try{await c.query('ROLLBACK');}catch{destructiveRelease=true;}
  throw e;
 }finally{c.release(destructiveRelease);}
}
/** Fixed server-side queries. No raw SQL, owner pool, browser DB credentials or user-supplied session claims. */
export function createPrivateReads(pool:Pick<Pool,'connect'>|QueryPool){
 return {
  async teamSchedule(s:Authed,range:Range,branchId?:string){
   validate(s,range);if(branchId!==undefined&&!uuid.test(branchId))throw new Error('INVALID_BRANCH');
   return scoped(pool,s,async c=>{const rows=(await c.query(
    `SELECT x.id,x.employee_id,e.display_name,x.branch_id,x.business_date::text,x.starts_at,x.ends_at,
      x.break_min,x.ot_min,x.kind,x.verified,x.assignment
      FROM ps.schedule_segment x JOIN ps.employee e ON (x.company_id,x.employee_id)=(e.company_id,e.id)
      WHERE x.company_id=$1 AND x.business_date BETWEEN $2::date AND $3::date
      AND ($4::uuid IS NULL OR x.branch_id=$4::uuid)
      ORDER BY x.business_date,x.branch_id,x.starts_at,x.id LIMIT 2001`,
      [s.actor.companyId,range.from,range.to,branchId??null])).rows; if(rows.length>2000)throw new Error('NARROW_DATE_RANGE');return rows;});
  },
  async workspace(s:Authed,employeeId:string,range:Range){
   validate(s,range);if(!uuid.test(employeeId))throw new Error('INVALID_EMPLOYEE');
   if(s.actor.role==='STAFF'&&employeeId!==s.actor.employeeId)throw new Error('FORBIDDEN');
   return scoped(pool,s,async c=>{
    const tasks=(await c.query(`SELECT id,business_date::text,title,status,updated_at FROM ps.workspace_task
     WHERE company_id=$1 AND employee_id=$2 AND business_date BETWEEN $3::date AND $4::date
     ORDER BY business_date,id LIMIT 501`,[s.actor.companyId,employeeId,range.from,range.to])).rows;
    const estimates=(await c.query(`SELECT DISTINCT ON (month_start) month_start::text,revision,
     daily_commission_satang::text,monthly_commission_satang::text,incentive_satang::text,estimate_status
     FROM ps.earnings_estimate WHERE company_id=$1 AND employee_id=$2
     AND month_start BETWEEN date_trunc('month',$3::date)::date AND date_trunc('month',$4::date)::date
     ORDER BY month_start,revision DESC`,[s.actor.companyId,employeeId,range.from,range.to])).rows;
    if(tasks.length>500)throw new Error('NARROW_DATE_RANGE');
    return {tasks,estimates};
   });
  }
 };
}
