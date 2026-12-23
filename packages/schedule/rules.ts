/** Pure schedule rules shared by server and UI. The server result is authoritative. */
import {dateOnly} from '../shared/core.ts';

export const DAY_STATUSES = ['WD','HD','PT','OT','Transfer','OFF','Day off','BD Leave','Sick Leave','Vacation Leave'] as const;
export type DayStatus = typeof DAY_STATUSES[number];
export const ASSIGNMENTS = ['Store','Live','Substitute'] as const;
export type Assignment = typeof ASSIGNMENTS[number];
export type Kind = 'PLANNED'|'ACTUAL';
export type Segment = Readonly<{branchId:string; start:string; end:string; breakMin:number; otMin:number; assignment:Assignment}>;
export type Branch = Readonly<{id:string; name:string; activeTo?:string}>;
export type Issue = Readonly<{code:string; message:string; segment?:number}>;

const NON_WORKING:readonly DayStatus[] = ['OFF','Day off','BD Leave','Sick Leave','Vacation Leave'];
const LEAVE:readonly DayStatus[] = ['BD Leave','Sick Leave','Vacation Leave'];
export const isNonWorking = (s:string) => (NON_WORKING as readonly string[]).includes(s);
export const isLeave = (s:string) => (LEAVE as readonly string[]).includes(s);

export function minutes(value:string):number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? Number(m[1])*60+Number(m[2]) : Number.NaN;
}
/** BR-05. All values are integer minutes. */
export function segmentTotals(s:Segment){
  const net = minutes(s.end)-minutes(s.start)-s.breakMin;
  return {net, normal:net-s.otMin, ot:s.otMin};
}
export function totals(segments:readonly Segment[]){
  return segments.map(segmentTotals).reduce((a,b)=>({net:a.net+b.net,normal:a.normal+b.normal,ot:a.ot+b.ot}),{net:0,normal:0,ot:0});
}
/** BR-01/BR-02: touching boundaries are allowed, across all branches. */
export function findOverlap(segments:readonly Segment[]):readonly [number,number]|null {
  const order = segments.map((s,i)=>({i,a:minutes(s.start),b:minutes(s.end)})).sort((x,y)=>x.a-y.a);
  for(let k=1;k<order.length;k++) if(order[k]!.a<order[k-1]!.b) return [order[k-1]!.i,order[k]!.i];
  return null;
}
const wholeMinutes = (n:unknown) => Number.isSafeInteger(n) && (n as number)>=0;

export function validateDay(input:Readonly<{date:string; status:string; segments:readonly Segment[]}>, branches:readonly Branch[]):Issue[] {
  const issues:Issue[] = [];
  try { dateOnly(input.date); } catch { return [{code:'INVALID_DATE',message:'วันที่ไม่ถูกต้อง'}]; }
  if(!(DAY_STATUSES as readonly string[]).includes(input.status)) return [{code:'INVALID_STATUS',message:'สถานะไม่ถูกต้อง'}];
  if(isNonWorking(input.status)) return input.segments.length ? [{code:'SEGMENT_ON_DAY_OFF',message:'วันหยุดหรือวันลามีช่วงทำงานไม่ได้'}] : [];
  if(!input.segments.length) return [{code:'SEGMENT_REQUIRED',message:'ระบุช่วงเวลาทำงานอย่างน้อย 1 ช่วง'}];
  if(input.segments.length>6) return [{code:'TOO_MANY_SEGMENTS',message:'ระบุได้ไม่เกิน 6 ช่วงต่อวัน'}];
  input.segments.forEach((s,i)=>{
    const add = (code:string,message:string) => issues.push({code,message:`ช่วงที่ ${i+1}: ${message}`,segment:i});
    const branch = branches.find(b=>b.id===s.branchId);
    if(!branch) add('INVALID_BRANCH','ไม่พบสาขานี้');
    else if(branch.activeTo&&input.date>branch.activeTo) add('BRANCH_CLOSED',`${branch.name} ปิดแล้ว จัดกะไม่ได้`);
    if(!(ASSIGNMENTS as readonly string[]).includes(s.assignment)) add('INVALID_ASSIGNMENT','ประเภทงานไม่ถูกต้อง');
    const a=minutes(s.start), b=minutes(s.end);
    if(Number.isNaN(a)||Number.isNaN(b)) add('INVALID_TIME','ระบุเวลาเข้าและออก');
    else if(b<=a) add('END_BEFORE_START','เวลาออกต้องอยู่หลังเวลาเข้า และยังไม่รองรับกะข้ามเที่ยงคืน');
    else if(!wholeMinutes(s.breakMin)||!wholeMinutes(s.otMin)) add('INVALID_MINUTES','พักและ OT ต้องเป็นนาทีจำนวนเต็มตั้งแต่ 0');
    else if(s.breakMin+s.otMin>b-a) add('BREAK_OT_EXCEEDS','พักรวม OT มากกว่าเวลาทำงาน');
    else if(s.breakMin===b-a) add('NO_WORK_TIME','ไม่เหลือเวลาทำงานหลังหักพัก');
  });
  if(!issues.length){
    const hit = findOverlap(input.segments);
    if(hit){
      const text = (i:number) => {const s=input.segments[i]!;return `${s.start}–${s.end} ${branches.find(b=>b.id===s.branchId)!.name}`;};
      issues.push({code:'OVERLAP',message:`กะซ้อนกัน: ${text(hit[0])} กับ ${text(hit[1])}`,segment:hit[1]});
    }
  }
  return issues;
}

export type StaffingRow = Readonly<{branchId:string; planned:number; target:number|null; shortBy:number|null}>;
/** Counts people once per branch; unique people are counted separately (BR-07). */
export function staffing(days:readonly Readonly<{employeeId:string; segments:readonly Segment[]}>[], branches:readonly Branch[], target:(branchId:string)=>number|null){
  const rows:StaffingRow[] = branches.map(b=>{
    const planned = new Set(days.filter(d=>d.segments.some(s=>s.branchId===b.id)).map(d=>d.employeeId)).size;
    const goal = target(b.id);
    return {branchId:b.id,planned,target:goal,shortBy:goal===null?null:Math.max(0,goal-planned)};
  });
  return {rows, assignments:rows.reduce((n,r)=>n+r.planned,0), uniquePeople:new Set(days.filter(d=>d.segments.length).map(d=>d.employeeId)).size};
}
