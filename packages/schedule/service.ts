/** Schedule use cases over an in-memory store. A database repository can replace ScheduleStore later.
 *  Actor must come from a verified server session, never from client input. */
import {rangeDays} from '../shared/core.ts';
import type {Actor} from '../shared/core.ts';
import {permits} from '../permissions/policy.ts';
import {isLeave, staffing, totals, validateDay} from './rules.ts';
import type {Branch, DayStatus, Issue, Kind, Segment} from './rules.ts';

export type Employee = Readonly<{id:string; name:string; active:boolean}>;
export type Review = 'PENDING_REVIEW'|'VERIFIED';
export type DayRecord = Readonly<{employeeId:string; date:string; kind:Kind; status:DayStatus; segments:readonly Segment[]; privateReason:string; review:Review|null; version:number; updatedBy:string; verifiedBy:string|null}>;
export type AuditEvent = Readonly<{id:number; at:string; actorId:string; action:string; employeeId:string|null; label:string; before:string; after:string; reason:string}>;
export type Target = Readonly<{branchId:string; date:string; count:number; version:number}>;
export type ScheduleStore = {companyId:string; employees:Employee[]; branches:Branch[]; people:Map<string,string>; days:Map<string,DayRecord>; targets:Map<string,Target>; audit:AuditEvent[]};
export type SaveDay = Readonly<{employeeId:string; date:string; kind:Kind; status:DayStatus; segments:readonly Segment[]; privateReason?:string; reason?:string; expectedVersion:number}>;

export class ScheduleError extends Error {
  readonly status:number; readonly code:string; readonly issues:readonly Issue[];
  constructor(status:number,code:string,message:string,issues:readonly Issue[]=[]){super(message);this.status=status;this.code=code;this.issues=issues;}
}
export const emptyStore = (companyId:string):ScheduleStore => ({companyId,employees:[],branches:[],people:new Map(),days:new Map(),targets:new Map(),audit:[]});
export const dayKey = (kind:Kind,employeeId:string,date:string) => `${kind}|${employeeId}|${date}`;
const targetKey = (branchId:string,date:string) => `${branchId}|${date}`;

export function createScheduleService(store:ScheduleStore, now:()=>Date=()=>new Date()){
  const resource = {companyId:store.companyId};
  const branchName = (id:string) => store.branches.find(b=>b.id===id)?.name??id;
  const personName = (id:string) => store.people.get(id)??store.employees.find(e=>e.id===id)?.name??'—';
  const describe = (r:DayRecord|undefined) => !r?'ไม่มีรายการ':[r.status,...r.segments.map(s=>`${s.start}–${s.end} ${branchName(s.branchId)} พัก ${s.breakMin} OT ${s.otMin} ${s.assignment}`)].join(' · ');
  const conflict = () => new ScheduleError(409,'VERSION_CONFLICT','ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนแก้ไข');

  function requireRead(actor:Actor|null):asserts actor is Actor {
    if(!actor?.active) throw new ScheduleError(401,'UNAUTHENTICATED','กรุณาเข้าสู่ระบบ');
    if(!permits(actor,'schedule.read',resource)) throw new ScheduleError(403,'FORBIDDEN','ไม่มีสิทธิ์ดูข้อมูลนี้');
  }
  function requireWrite(actor:Actor|null):asserts actor is Actor {
    requireRead(actor);
    if(!permits(actor,'schedule.write',resource)) throw new ScheduleError(403,'FORBIDDEN','ไม่มีสิทธิ์แก้ไขตาราง');
  }
  function audit(actor:Actor,event:Omit<AuditEvent,'id'|'at'|'actorId'>){
    store.audit.push(Object.freeze({...event,id:store.audit.length+1,at:now().toISOString(),actorId:actor.employeeId}));
  }
  /** Staff never receive another person's leave type or reason, nor internal reviewer ids. */
  function view(actor:Actor,r:DayRecord){
    const manager=actor.role!=='STAFF', own=r.employeeId===actor.employeeId, full=manager||own;
    return {employeeId:r.employeeId,date:r.date,kind:r.kind,status:!full&&isLeave(r.status)?'LEAVE':r.status,segments:r.segments,
      review:r.review,version:r.version,totals:totals(r.segments),
      ...(full?{privateReason:r.privateReason}:{}),
      ...(manager?{updatedBy:personName(r.updatedBy),updatedByMe:r.updatedBy===actor.employeeId}:{})};
  }
  function checkSave(actor:Actor,input:SaveDay){
    const employee=store.employees.find(e=>e.id===input.employeeId);
    if(!employee) throw new ScheduleError(404,'EMPLOYEE_NOT_FOUND','ไม่พบพนักงาน');
    if(input.kind!=='PLANNED'&&input.kind!=='ACTUAL') throw new ScheduleError(422,'INVALID_KIND','ชนิดรายการไม่ถูกต้อง');
    const issues=validateDay(input,store.branches);
    if(issues.length) throw new ScheduleError(422,issues[0]!.code,issues[0]!.message,issues);
    const today=new Date(now().getTime()+7*3600000).toISOString().slice(0,10);
    if(input.kind==='ACTUAL'&&input.date>today) throw new ScheduleError(422,'FUTURE_ACTUAL','บันทึกเวลาจริงล่วงหน้าไม่ได้');
    if(!employee.active&&input.kind==='PLANNED'&&input.segments.length) throw new ScheduleError(422,'EMPLOYEE_INACTIVE','พนักงานนี้ปิดการใช้งานแล้ว');
    const old=store.days.get(dayKey(input.kind,input.employeeId,input.date));
    const reason=(input.reason??'').trim(), privateReason=isLeave(input.status)?(input.privateReason??'').trim():'';
    if(reason.length>500||privateReason.length>500) throw new ScheduleError(422,'REASON_TOO_LONG','เหตุผลยาวเกิน 500 ตัวอักษร');
    const same=!!old&&old.status===input.status&&JSON.stringify(old.segments)===JSON.stringify(input.segments)&&old.privateReason===privateReason;
    if((old?.version??0)!==input.expectedVersion){
      if(same&&old!.updatedBy===actor.employeeId) return {old,reason,privateReason,unchanged:true}; // safe retry
      throw conflict();
    }
    if(same) return {old,reason,privateReason,unchanged:true};
    if(old&&!reason) throw new ScheduleError(422,'REASON_REQUIRED','กรุณาระบุเหตุผลในการแก้ไข');
    return {old,reason,privateReason,unchanged:false};
  }
  function commit(actor:Actor,input:SaveDay,checked:ReturnType<typeof checkSave>):DayRecord {
    if(checked.unchanged) return checked.old!;
    const segments=Object.freeze(input.segments.map(s=>Object.freeze({branchId:s.branchId,start:s.start,end:s.end,breakMin:s.breakMin,otMin:s.otMin,assignment:s.assignment})));
    const next:DayRecord=Object.freeze({employeeId:input.employeeId,date:input.date,kind:input.kind,status:input.status,segments,privateReason:checked.privateReason,
      review:input.kind==='ACTUAL'?'PENDING_REVIEW':null,version:(checked.old?.version??0)+1,updatedBy:actor.employeeId,verifiedBy:null});
    store.days.set(dayKey(input.kind,input.employeeId,input.date),next);
    audit(actor,{action:input.kind==='ACTUAL'?'บันทึกเวลาจริง':checked.old?'แก้ตาราง':'เพิ่มกะ',employeeId:input.employeeId,label:`${personName(input.employeeId)} · ${input.date}`,before:describe(checked.old),after:describe(next),reason:checked.reason});
    return next;
  }
  const inRange = (kind:Kind,from:string,to:string) => [...store.days.values()].filter(d=>d.kind===kind&&d.date>=from&&d.date<=to);
  function staffingFor(date:string){
    return staffing(inRange('PLANNED',date,date),store.branches.filter(b=>!b.activeTo||date<=b.activeTo),id=>store.targets.get(targetKey(id,date))?.count??null);
  }

  return {
    schedule(actor:Actor|null,from:string,to:string){
      requireRead(actor);
      let days:number;
      try{days=rangeDays({from,to});}catch{throw new ScheduleError(422,'INVALID_RANGE','เลือกช่วงวันที่ 1–90 วัน');}
      const dates=Array.from({length:days},(_,i)=>new Date(Date.parse(from+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
      return {
        from,to,employees:store.employees.map(({id,name,active})=>({id,name,active})),branches:store.branches,
        planned:inRange('PLANNED',from,to).map(r=>view(actor,r)),actual:inRange('ACTUAL',from,to).map(r=>view(actor,r)),
        staffing:Object.fromEntries(dates.map(d=>[d,staffingFor(d)])),
        targetVersions:Object.fromEntries([...store.targets.values()].filter(t=>t.date>=from&&t.date<=to).map(t=>[targetKey(t.branchId,t.date),t.version])),
        canWrite:permits(actor,'schedule.write',resource),canVerify:actor.role==='ADMINISTRATOR'
      };
    },
    save(actor:Actor|null,input:SaveDay){requireWrite(actor);return view(actor,commit(actor,input,checkSave(actor,input)));},
    /** Exchanges two planned days as one unit: both are checked before either is written. */
    swap(actor:Actor|null,input:Readonly<{date:string;a:string;b:string;versionA:number;versionB:number;reason:string}>){
      requireWrite(actor);
      if(input.a===input.b) throw new ScheduleError(422,'SAME_EMPLOYEE','เลือกพนักงานคนละคนเพื่อสลับกะ');
      const a=store.days.get(dayKey('PLANNED',input.a,input.date)), b=store.days.get(dayKey('PLANNED',input.b,input.date));
      if(!a||!b) throw new ScheduleError(422,'SWAP_NEEDS_BOTH','ทั้งสองคนต้องมีรายการในวันนั้น');
      if(isLeave(a.status)||isLeave(b.status)) throw new ScheduleError(422,'SWAP_LEAVE','สลับกะกับคนที่ลาไม่ได้');
      if(!input.reason.trim()) throw new ScheduleError(422,'REASON_REQUIRED','กรุณาระบุเหตุผลในการสลับกะ');
      const make=(to:DayRecord,from:DayRecord,version:number):SaveDay=>({employeeId:to.employeeId,date:input.date,kind:'PLANNED',status:from.status,segments:from.segments,reason:input.reason,expectedVersion:version});
      const first=make(a,b,input.versionA), second=make(b,a,input.versionB);
      if(a.version!==input.versionA||b.version!==input.versionB) throw conflict();
      const c1=checkSave(actor,first), c2=checkSave(actor,second);
      return [view(actor,commit(actor,first,c1)),view(actor,commit(actor,second,c2))];
    },
    verify(actor:Actor|null,input:Readonly<{employeeId:string;date:string;expectedVersion:number}>){
      requireWrite(actor);
      if(actor.role!=='ADMINISTRATOR') throw new ScheduleError(403,'FORBIDDEN','เฉพาะ Administrator ยืนยันได้');
      const key=dayKey('ACTUAL',input.employeeId,input.date), old=store.days.get(key);
      if(!old) throw new ScheduleError(404,'NOT_FOUND','ยังไม่มีเวลาจริง');
      if(old.version!==input.expectedVersion) throw conflict();
      if(old.updatedBy===actor.employeeId) throw new ScheduleError(403,'SELF_APPROVAL','ยืนยันรายการที่ตนเองบันทึกไม่ได้');
      if(old.review==='VERIFIED') return view(actor,old);
      const next:DayRecord=Object.freeze({...old,review:'VERIFIED',version:old.version+1,verifiedBy:actor.employeeId});
      store.days.set(key,next);
      audit(actor,{action:'ยืนยันเวลาจริง',employeeId:old.employeeId,label:`${personName(old.employeeId)} · ${old.date}`,before:'รอยืนยัน',after:'ยืนยันแล้ว',reason:''});
      return view(actor,next);
    },
    setTarget(actor:Actor|null,input:Readonly<{branchId:string;date:string;count:number;expectedVersion:number}>){
      requireWrite(actor);
      const branch=store.branches.find(b=>b.id===input.branchId);
      if(!branch) throw new ScheduleError(404,'BRANCH_NOT_FOUND','ไม่พบสาขา');
      try{rangeDays({from:input.date,to:input.date});}catch{throw new ScheduleError(422,'INVALID_DATE','วันที่ไม่ถูกต้อง');}
      if(branch.activeTo&&input.date>branch.activeTo) throw new ScheduleError(422,'BRANCH_CLOSED',`${branch.name} ปิดแล้ว`);
      if(!Number.isSafeInteger(input.count)||input.count<0||input.count>99) throw new ScheduleError(422,'INVALID_TARGET','จำนวนคนต้องเป็นจำนวนเต็ม 0–99');
      const key=targetKey(input.branchId,input.date), old=store.targets.get(key);
      if((old?.version??0)!==input.expectedVersion) throw conflict();
      const next=Object.freeze({branchId:input.branchId,date:input.date,count:input.count,version:(old?.version??0)+1});
      store.targets.set(key,next);
      audit(actor,{action:'ตั้งจำนวนคน',employeeId:null,label:`${branch.name} · ${input.date}`,before:old?`${old.count} คน`:'ยังไม่ตั้งเป้า',after:`${input.count} คน`,reason:''});
      return next;
    },
    history(actor:Actor|null){
      requireRead(actor);
      const mine=actor.role==='STAFF';
      return store.audit.filter(e=>!mine||e.employeeId===actor.employeeId).slice(-100).reverse()
        .map(({actorId,employeeId:_employee,...e})=>({...e,actor:personName(actorId)}));
    }
  };
}
export type ScheduleService = ReturnType<typeof createScheduleService>;
