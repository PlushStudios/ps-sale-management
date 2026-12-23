/** Estimated extra earnings from cached sales and VERIFIED hours (PAY-02, PAY-03). An estimate, never a payment.
 *  OT is reported as time only: no OT rate has been approved (O07). */
import {estimateDaily, monthlyTier} from '../commission-engine/estimate.ts';
import {totals} from '../schedule/rules.ts';
import type {Segment} from '../schedule/rules.ts';
import {sum} from '../shared/core.ts';

export type Tier=Readonly<{threshold:number;reward:number}>;
export type RuleSet=Readonly<{standardMin:number;daily:readonly Tier[];monthly:readonly Tier[];monthlyMode:'highest'|'cumulative';
  incentive:Readonly<{collection:string;goalQty:number;cashSatang:number;reward:string}>;targets:Readonly<Record<string,number>>}>;
export type WorkedDay=Readonly<{employeeId:string;date:string;segments:readonly Segment[];verified:boolean}>;
export type BranchDay=Readonly<{branchId:string;date:string;netSatang:number;collectionQty:number}>;
export type DailyLine=Readonly<{date:string;branchId:string;netSatang:number;poolSatang:number;minutes:number;totalMinutes:number;shareSatang:number;partial:boolean}>;
export type EarningsRow={employeeId:string;daily:number;monthly:number;incentive:number;otMin:number;normalMin:number;days:number;pendingDays:number;reviewDays:string[];lines:DailyLine[];branches:string[]};

/** Splits a pool by minutes. The rounding remainder stays unallocated and is never given away silently. */
export function splitPool(pool:number,rows:readonly {employeeId:string;minutes:number}[]):Map<string,number>{
  const all=sum(rows.map(r=>r.minutes));
  return new Map(rows.map(r=>[r.employeeId,all?Number(BigInt(pool)*BigInt(r.minutes)/BigInt(all)):0]));
}
export function estimateMonth(input:Readonly<{employeeIds:readonly string[];days:readonly WorkedDay[];sales:readonly BranchDay[];rules:RuleSet;branchId?:string}>):EarningsRow[]{
  const {rules}=input, inScope=(id:string)=>!input.branchId||id===input.branchId;
  const rows=new Map(input.employeeIds.map(id=>[id,{employeeId:id,daily:0,monthly:0,incentive:0,otMin:0,normalMin:0,days:0,pendingDays:0,reviewDays:[],lines:[],branches:[]} as EarningsRow]));
  const minutes=new Map<string,Map<string,number>>(), month=new Map<string,Map<string,number>>();
  const add=(into:Map<string,Map<string,number>>,key:string,id:string,n:number)=>{const m=into.get(key)??new Map<string,number>();m.set(id,(m.get(id)??0)+n);into.set(key,m);};
  for(const day of input.days){
    const row=rows.get(day.employeeId), work=day.segments.filter(s=>inScope(s.branchId));
    if(!row||!work.length) continue;
    if(!day.verified){row.pendingDays++;continue;}
    const t=totals(work);row.days++;row.otMin+=t.ot;row.normalMin+=t.normal;
    row.branches=[...new Set([...row.branches,...work.map(s=>s.branchId)])];
    // More normal time than one standard day needs a person to decide, so it is left out and shown.
    if(totals(day.segments).normal>rules.standardMin){row.reviewDays.push(day.date);continue;}
    for(const s of work){const n=totals([s]).normal;add(minutes,`${s.branchId}|${day.date}`,day.employeeId,n);add(month,s.branchId,day.employeeId,n);}
  }
  for(const b of input.sales){
    const people=[...minutes.get(`${b.branchId}|${b.date}`)??[]].map(([employeeId,eligible])=>({employeeId,eligible}));
    if(!inScope(b.branchId)||!people.length) continue;
    const pool=monthlyTier(b.netSatang,rules.daily,'highest'), all=sum(people.map(p=>p.eligible));
    for(const s of estimateDaily(pool,people,rules.standardMin).shares){
      const row=rows.get(s.employeeId)!, mine=people.find(p=>p.employeeId===s.employeeId)!.eligible;
      row.daily+=s.satang;
      row.lines.push({date:b.date,branchId:b.branchId,netSatang:b.netSatang,poolSatang:pool,minutes:mine,totalMinutes:all,shareSatang:s.satang,partial:s.partial});
    }
  }
  for(const [branchId,people] of month){
    const list=[...people].map(([employeeId,n])=>({employeeId,minutes:n})), own=input.sales.filter(s=>s.branchId===branchId);
    const bundle=monthlyTier(sum(own.map(s=>s.netSatang)),rules.monthly,rules.monthlyMode);
    const cash=sum(own.map(s=>s.collectionQty))>=rules.incentive.goalQty?rules.incentive.cashSatang:0;
    for(const [id,n] of splitPool(bundle,list)) rows.get(id)!.monthly+=n;
    for(const [id,n] of splitPool(cash,list)) rows.get(id)!.incentive+=n;
  }
  return [...rows.values()];
}
export const rowTotal=(r:Pick<EarningsRow,'daily'|'monthly'|'incentive'>)=>r.daily+r.monthly+r.incentive;
