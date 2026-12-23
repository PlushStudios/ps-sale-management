/** Rows and totals for the Actual Hours, OT and Assignment tabs. Durations only, never money (BR-16). */
import {totals} from '../../../../packages/schedule/rules.ts';
import type {Segment} from '../../../../packages/schedule/rules.ts';
import type {Day, Schedule} from './api.ts';
import {daysIn} from './dates.ts';

export type ActualMode='Actual Hours'|'OT'|'Assignment';
export type ActualFilter=Readonly<{mode:ActualMode;today:string;branch:string;employee:string}>;

export function actualRows(data:Pick<Schedule,'from'|'to'|'employees'|'planned'|'actual'>,{mode,today,branch,employee}:ActualFilter){
  const find=(list:readonly Day[],id:string,date:string)=>list.find(d=>d.employeeId===id&&d.date===date);
  const inBranch=(segments:readonly Segment[]|undefined)=>(segments??[]).filter(s=>!branch||s.branchId===branch);
  return daysIn(data.from,data.to).filter(d=>mode==='Assignment'||d<=today).flatMap(date=>data.employees.filter(e=>!employee||e.id===employee).flatMap(person=>{
    const plan=find(data.planned,person.id,date), actual=find(data.actual,person.id,date);
    const worked=inBranch(actual?.segments), planned=inBranch(plan?.segments);
    // Assignment also lists planned days, including days off, which carry no branch (as in the prototype).
    if(mode==='Assignment') return actual?worked.length?[{date,person,plan,actual,planned,worked,totals:totals(worked)}]:[]
      :plan&&(planned.length||!branch)?[{date,person,plan,actual,planned,worked,totals:totals([])}]:[];
    // What was worked decides the branch; the plan only stands in until actual time is recorded.
    if(!actual&&!planned.length||branch&&actual&&!worked.length) return [];
    if(mode==='Actual Hours') return [{date,person,plan,actual,planned,worked,totals:totals(worked)}];
    const overtime=worked.filter(s=>s.otMin>0);
    return overtime.length?[{date,person,plan,actual,planned,worked:overtime,totals:totals(overtime)}]:[];
  }));
}
export type ActualRow=ReturnType<typeof actualRows>[number];

export function summarize(rows:readonly ActualRow[]){
  const recorded=rows.filter(r=>r.actual), pending=recorded.filter(r=>r.actual!.review==='PENDING_REVIEW').length;
  return {normal:recorded.reduce((n,r)=>n+r.totals.normal,0),ot:recorded.reduce((n,r)=>n+r.totals.ot,0),
    recorded:recorded.length,pending,verified:recorded.length-pending,people:new Set(rows.map(r=>r.person.id)).size};
}
