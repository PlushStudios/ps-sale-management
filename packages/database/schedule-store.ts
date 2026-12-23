/** Schedule use cases on Neon. The rules stay in packages/schedule: each request loads what it needs as the signed-in
 *  person, runs the same service, then writes only what changed in the same transaction. The database (migration 0005)
 *  checks role, author, version, overlap and approval again. Needs migrations 0001-0005. */
import {rangeDays} from '../shared/core.ts';
import type {Actor} from '../shared/core.ts';
import {ScheduleError, createScheduleService, dayKey, emptyStore} from '../schedule/service.ts';
import type {AuditEvent, DayRecord, SaveDay, ScheduleService, Target} from '../schedule/service.ts';
import {isLeave} from '../schedule/rules.ts';
import type {Assignment, DayStatus, Kind, Segment} from '../schedule/rules.ts';
import {scoped} from './private-reads.ts';
import type {QueryConnection, QueryPool} from './private-reads.ts';

type Range=Readonly<{from:string;to:string}>;
type DayRow={employee_id:string;date:string;kind:Kind;status:string;review:DayRecord['review'];version:number;recorded_by:string;verified_by:string|null;leave_type:DayStatus|null;private_reason:string|null};
type SegmentRow={employee_id:string;date:string;kind:Kind;branch_id:string;start:string;end:string;break_min:number;ot_min:number;assignment:Assignment};
type AuditRow={at:string;actor_employee_id:string;event_type:string;reason:string|null;subject_employee_id:string|null;branch_id:string|null;date:string;before_value:string|null;after_value:string|null};
export type AsyncScheduleService={[K in keyof ScheduleService]:(...args:Parameters<ScheduleService[K]>)=>Promise<ReturnType<ScheduleService[K]>>};

const BEGIN_READ='BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', BEGIN_WRITE='BEGIN ISOLATION LEVEL REPEATABLE READ';
const NO_ENTRY='ไม่มีรายการ';
const EVENT:Readonly<Record<string,string>>={'เพิ่มกะ':'schedule.plan.save','แก้ตาราง':'schedule.plan.save','บันทึกเวลาจริง':'schedule.actual.save','ยืนยันเวลาจริง':'schedule.actual.verify','ตั้งจำนวนคน':'schedule.target.set'};
const actionOf=(r:AuditRow)=>r.event_type==='schedule.plan.save'?(r.before_value===NO_ENTRY?'เพิ่มกะ':'แก้ตาราง'):Object.keys(EVENT).find(k=>EVENT[k]===r.event_type)??r.event_type;
const conflict=()=>new ScheduleError(409,'VERSION_CONFLICT','ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนแก้ไข');

/** Database refusals become the same kind of answer the rules give. Nothing internal reaches the browser. */
function translate(e:unknown):unknown{
  if(e instanceof ScheduleError) return e;
  const code=(e as {code?:unknown}|null)?.code;
  if(code==='23505'||code==='40001'||code==='40P01') return conflict();
  if(code==='42501') return new ScheduleError(403,'FORBIDDEN','ไม่มีสิทธิ์แก้ไขตาราง');
  if(code==='23514'||code==='23P01') return new ScheduleError(422,'DATABASE_RULE','ฐานข้อมูลไม่รับรายการนี้ กรุณาตรวจเวลาและสาขา');
  return e;
}
/** An unusable range loads no days, so the service gives its usual validation message. */
const usable=(range:Range|null)=>{try{if(range){rangeDays(range);return range;}}catch{/* reported by the service */}return null;};

export function createNeonSchedule(pool:QueryPool,options:Readonly<{now?:()=>Date;offRoster?:readonly string[]}>={}):AsyncScheduleService{
  const now=options.now??(()=>new Date()), offRoster=new Set(options.offRoster??[]);

  async function load(c:QueryConnection,companyId:string,wanted:Range|null){
    const store=emptyStore(companyId), range=usable(wanted);
    for(const r of (await c.query('SELECT id,display_name,active FROM ps.employee WHERE company_id=$1 ORDER BY display_name,id',[companyId])).rows){
      store.people.set(r.id,r.display_name);
      if(!offRoster.has(r.id)) store.employees.push({id:r.id,name:r.display_name,active:r.active});
    }
    for(const r of (await c.query('SELECT id,name,active_to::text FROM ps.branch WHERE company_id=$1 AND active ORDER BY code',[companyId])).rows) store.branches.push({id:r.id,name:r.name,...(r.active_to?{activeTo:r.active_to}:{})});
    if(!range) return store;
    const params=[companyId,range.from,range.to], segments=new Map<string,Segment[]>();
    const days=(await c.query<DayRow>(`SELECT d.employee_id,d.business_date::text AS date,d.kind,d.status,d.review,d.version,d.recorded_by,d.verified_by,l.leave_type,l.private_reason
      FROM ps.schedule_day d LEFT JOIN ps.schedule_leave l ON (l.company_id,l.employee_id,l.business_date,l.kind)=(d.company_id,d.employee_id,d.business_date,d.kind)
      WHERE d.company_id=$1 AND d.business_date BETWEEN $2::date AND $3::date ORDER BY d.business_date,d.employee_id,d.kind`,params)).rows;
    for(const s of (await c.query<SegmentRow>(`SELECT employee_id,business_date::text AS date,kind,branch_id,to_char(starts_at AT TIME ZONE 'Asia/Bangkok','HH24:MI') AS start,
      to_char(ends_at AT TIME ZONE 'Asia/Bangkok','HH24:MI') AS "end",break_min,ot_min,assignment
      FROM ps.schedule_segment WHERE company_id=$1 AND business_date BETWEEN $2::date AND $3::date ORDER BY starts_at`,params)).rows){
      const key=dayKey(s.kind,s.employee_id,s.date), list=segments.get(key)??[];
      list.push({branchId:s.branch_id,start:s.start,end:s.end,breakMin:s.break_min,otMin:s.ot_min,assignment:s.assignment});segments.set(key,list);
    }
    for(const d of days){
      const key=dayKey(d.kind,d.employee_id,d.date);
      // Staff cannot read a colleague's leave type. Any leave value works here: the service shows it to them as LEAVE only.
      const status=(d.status==='LEAVE'?d.leave_type??'BD Leave':d.status) as DayStatus;
      store.days.set(key,Object.freeze({employeeId:d.employee_id,date:d.date,kind:d.kind,status,segments:segments.get(key)??[],privateReason:d.private_reason??'',review:d.review,version:d.version,updatedBy:d.recorded_by,verifiedBy:d.verified_by}));
    }
    for(const t of (await c.query('SELECT branch_id,business_date::text AS date,target_count,version FROM ps.staffing_target WHERE company_id=$1 AND business_date BETWEEN $2::date AND $3::date',params)).rows)
      store.targets.set(`${t.branch_id}|${t.date}`,Object.freeze({branchId:t.branch_id,date:t.date,count:t.target_count,version:t.version}));
    return store;
  }

  /** Day first, then shifts and leave: an edit must reopen an approved day before its shifts can change. */
  async function putDay(c:QueryConnection,companyId:string,old:DayRecord|undefined,next:DayRecord){
    const key=[companyId,next.employeeId,next.date,next.kind], where='company_id=$1 AND employee_id=$2 AND business_date=$3::date AND kind=$4';
    const update=async(set:string,value:string)=>{if((await c.query(`UPDATE ps.schedule_day SET ${set}=$5 WHERE ${where} AND version=$6`,[...key,value,old!.version])).rowCount!==1) throw conflict();};
    if(next.review==='VERIFIED') return update('review','VERIFIED');
    const status=isLeave(next.status)?'LEAVE':next.status;
    if(old){
      await update('status',status);
      await c.query(`DELETE FROM ps.schedule_segment WHERE ${where}`,key);
      await c.query(`DELETE FROM ps.schedule_leave WHERE ${where}`,key);
    }else await c.query('INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES($1,$2,$3::date,$4,$5)',[...key,status]);
    for(const s of next.segments) await c.query(`INSERT INTO ps.schedule_segment(company_id,employee_id,business_date,kind,branch_id,starts_at,ends_at,break_min,ot_min,assignment)
      VALUES($1,$2,$3::date,$4,$5,($3::date+$6::time) AT TIME ZONE 'Asia/Bangkok',($3::date+$7::time) AT TIME ZONE 'Asia/Bangkok',$8,$9,$10)`,[...key,s.branchId,s.start,s.end,s.breakMin,s.otMin,s.assignment]);
    if(isLeave(next.status)) await c.query('INSERT INTO ps.schedule_leave(company_id,employee_id,business_date,kind,leave_type,private_reason) VALUES($1,$2,$3::date,$4,$5,$6)',[...key,next.status,next.privateReason]);
  }
  async function putTarget(c:QueryConnection,companyId:string,old:Target|undefined,next:Target){
    const key=[companyId,next.branchId,next.date,next.count];
    if(!old) await c.query('INSERT INTO ps.staffing_target(company_id,branch_id,business_date,target_count) VALUES($1,$2,$3::date,$4)',key);
    else if((await c.query('UPDATE ps.staffing_target SET target_count=$4 WHERE company_id=$1 AND branch_id=$2 AND business_date=$3::date AND version=$5',[...key,old.version])).rowCount!==1) throw conflict();
  }
  const putAudit=(c:QueryConnection,companyId:string,e:AuditEvent,date:string,branchId:string|null)=>c.query(
    `INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,reason,subject_employee_id,branch_id,business_date,before_value,after_value) VALUES($1,$2,$3,$4,$5,$6,$7::date,$8,$9)`,
    [companyId,e.actorId,EVENT[e.action],e.reason||null,e.employeeId,branchId,date,e.before,e.after]);

  async function run<T>(actor:Actor|null,begin:string,fn:(c:QueryConnection,actor:Actor)=>Promise<T>):Promise<T>{
    if(!actor?.active) throw new ScheduleError(401,'UNAUTHENTICATED','กรุณาเข้าสู่ระบบ');
    try{return await scoped(pool,{ok:true,subject:actor.userId,recentReauthentication:false,actor},c=>fn(c,actor),begin);}
    catch(e){throw translate(e);}
  }
  const write=<T>(actor:Actor|null,date:string,branchId:string|null,use:(service:ScheduleService)=>T)=>run(actor,BEGIN_WRITE,async(c,{companyId})=>{
    const store=await load(c,companyId,{from:date,to:date}), days=new Map(store.days), targets=new Map(store.targets);
    const result=use(createScheduleService(store,now));
    for(const [key,next] of store.days) if(days.get(key)!==next) await putDay(c,companyId,days.get(key),next);
    for(const [key,next] of store.targets) if(targets.get(key)!==next) await putTarget(c,companyId,targets.get(key),next);
    for(const event of store.audit) await putAudit(c,companyId,event,date,branchId);
    return result;
  });

  return {
    schedule:(actor,from,to)=>run(actor,BEGIN_READ,async(c,a)=>createScheduleService(await load(c,a.companyId,{from,to}),now).schedule(a,from,to)),
    save:(actor,input:SaveDay)=>write(actor,input.date,null,s=>s.save(actor,input)),
    swap:(actor,input)=>write(actor,input.date,null,s=>s.swap(actor,input)),
    verify:(actor,input)=>write(actor,input.date,null,s=>s.verify(actor,input)),
    setTarget:(actor,input)=>write(actor,input.date,input.branchId,s=>s.setTarget(actor,input)),
    history:actor=>run(actor,BEGIN_READ,async(c,a)=>{
      const store=await load(c,a.companyId,null);
      const rows=(await c.query<AuditRow>(`SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,actor_employee_id,event_type,reason,subject_employee_id,branch_id,business_date::text AS date,before_value,after_value
        FROM ps.audit_event WHERE company_id=$1 AND starts_with(event_type,'schedule.') ORDER BY created_at DESC,id LIMIT 100`,[a.companyId])).rows.reverse();
      rows.forEach((r,i)=>{
        const subject=r.subject_employee_id?store.people.get(r.subject_employee_id):store.branches.find(b=>b.id===r.branch_id)?.name;
        store.audit.push({id:i+1,at:r.at,actorId:r.actor_employee_id,action:actionOf(r),employeeId:r.subject_employee_id,label:`${subject??'—'} · ${r.date}`,before:r.before_value??'',after:r.after_value??'',reason:r.reason??''});
      });
      return createScheduleService(store,now).history(a);
    })
  };
}
