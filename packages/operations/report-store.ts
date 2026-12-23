/** Where daily reports live. The rules stay in service.ts; a store only loads, saves and keeps history.
 *  People are identified by employee id. Version 0 means nothing is stored for that branch and date yet. */
import type {Actor} from '../shared/core.ts';
import {ScheduleError} from '../schedule/service.ts';
import type {Payment} from './analytics.ts';

export type Who=Readonly<{id:string;name:string}>;
export type Decision='PENDING'|'APPROVED'|'REJECTED';
export type DocState=Readonly<{status:'MISSING'|'UPLOADED'|'NOT_APPLICABLE'|'PENDING';files:number;reason:string}>;
export type Traffic=Readonly<{passer:number|null;visitor:number|null;buyer:number|null}>;
export type ReportInput=Readonly<{branchId:string;date:string;docs:readonly DocState[];amounts:Readonly<Record<Payment,number|null>>;traffic:Traffic;nations:readonly {code:string;count:number}[];tags:readonly string[];note:string;expectedVersion:number}>;
export type Report=Omit<ReportInput,'expectedVersion'>&Readonly<{status:'DRAFT'|'SUBMITTED'|'VERIFIED';version:number;submittedBy:Who|null;submittedAt:string|null;verifiedBy:Who|null}>;
export type Correction=Readonly<{id:string;branchId:string;date:string;reason:string;files:number;by:Who;at:string;status:Decision}>;
export const REPORT_EVENTS={'report.draft.save':'บันทึก Draft','report.submit':'ส่งรายงาน','report.verify':'ยืนยันการตรวจ','report.correction.request':'ขอแก้รายงาน','report.correction.approve':'อนุมัติให้แก้','report.correction.reject':'ไม่อนุมัติให้แก้'} as const;
export type ReportEvent=Readonly<{type:keyof typeof REPORT_EVENTS;before:string;after:string;reason:string}>;
export type ReportLog=ReportEvent&Readonly<{at:string;actor:string;branchId:string;date:string}>;
/** Reports in the range, plus corrections in the range or still pending. A person without access to a branch gets its status and customer counts only. */
export type ReportBook=Readonly<{reports:ReadonlyMap<string,Report>;corrections:readonly Correction[]}>;
export type ReportStore=Readonly<{
  load(actor:Actor,from:string,to:string):Promise<ReportBook>;
  /** `next.version` is one above the stored version; anything else is a conflict. */
  put(actor:Actor,next:Report,event:ReportEvent):Promise<void>;
  request(actor:Actor,input:Readonly<{branchId:string;date:string;reason:string;files:number}>,event:ReportEvent):Promise<void>;
  /** Approving also stores the reopened report, together or not at all. */
  decide(actor:Actor,correction:Correction,reopened:Report|null,event:ReportEvent):Promise<void>;
  /** Newest first. */
  history(actor:Actor,scope:Readonly<{branchId:string;date:string}>|null,limit:number):Promise<readonly ReportLog[]>;
}>;
export const reportKey=(branchId:string,date:string)=>`${branchId}|${date}`;
export const reportConflict=()=>new ScheduleError(409,'VERSION_CONFLICT','ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนแก้ไข');

export function memoryReports(nameOf:(a:Actor)=>string,now:()=>Date):ReportStore{
  const reports=new Map<string,Report>(), corrections:Correction[]=[], log:ReportLog[]=[];
  const record=(a:Actor,x:Readonly<{branchId:string;date:string}>,event:ReportEvent)=>{log.push(Object.freeze({...event,branchId:x.branchId,date:x.date,at:now().toISOString(),actor:nameOf(a)}));};
  const store=(next:Report)=>{const key=reportKey(next.branchId,next.date);if((reports.get(key)?.version??0)!==next.version-1) throw reportConflict();reports.set(key,next);};
  return {
    async load(_a,from,to){return {reports:new Map([...reports].filter(([,r])=>r.date>=from&&r.date<=to)),corrections:corrections.filter(c=>c.status==='PENDING'||c.date>=from&&c.date<=to)};},
    async put(a,next,event){store(next);record(a,next,event);},
    async request(a,q,event){
      if(corrections.length>=1000) throw new ScheduleError(429,'FULL','มีรายการมากเกินไปสำหรับข้อมูลทดลอง');
      if(corrections.some(c=>c.status==='PENDING'&&c.branchId===q.branchId&&c.date===q.date)) throw reportConflict();
      corrections.push(Object.freeze({...q,id:`fix-${corrections.length+1}`,by:{id:a.employeeId,name:nameOf(a)},at:now().toISOString(),status:'PENDING'}));record(a,q,event);
    },
    async decide(a,c,reopened,event){
      const i=corrections.findIndex(x=>x.id===c.id&&x.status==='PENDING');if(i<0) throw reportConflict();
      if(reopened) store(reopened);
      corrections[i]=Object.freeze({...corrections[i]!,status:reopened?'APPROVED':'REJECTED'});record(a,c,event);
    },
    async history(_a,scope,limit){return log.filter(l=>!scope||l.branchId===scope.branchId&&l.date===scope.date).slice(-limit).reverse();}
  };
}
