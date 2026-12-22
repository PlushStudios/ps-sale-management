import {count,satang} from '../shared/core.ts';
export type Segment={employeeId:string;branchId:string;businessDate:string;startMinute:number;endMinute:number;breakMinute:number;otMinute:number;verified:boolean};
export function eligibleMinutes(segments:readonly Segment[]){
 const byPersonDay=new Map<string,Segment[]>();
 for(const s of segments){
  [s.startMinute,s.endMinute,s.breakMinute,s.otMinute].forEach(count);
  if(s.endMinute<=s.startMinute||s.endMinute>1440||s.breakMinute+s.otMinute>s.endMinute-s.startMinute)throw new Error('INVALID_SEGMENT');
  if(!s.verified)throw new Error('UNVERIFIED_HOURS');
  const k=JSON.stringify([s.employeeId,s.businessDate]);const list=byPersonDay.get(k)||[];list.push(s);byPersonDay.set(k,list);
 }
 for(const list of byPersonDay.values()){list.sort((a,b)=>a.startMinute-b.startMinute);for(let i=1;i<list.length;i++)if(list[i]!.startMinute<list[i-1]!.endMinute)throw new Error('OVERLAP');}
 return segments.map(s=>({...s,normalMinute:s.endMinute-s.startMinute-s.breakMinute-s.otMinute}));
}
/** Proposed integer floor rounding, residual explicitly unallocated. Estimate only; no payroll authorization. */
export function estimateDaily(poolSatang:number,minutes:readonly {employeeId:string;eligible:number}[],standardMinutes:number){
 satang(poolSatang);count(standardMinutes);
 if(poolSatang<0||!standardMinutes)throw new Error('INVALID_RULE');
 if(new Set(minutes.map(x=>x.employeeId)).size!==minutes.length)throw new Error('DUPLICATE_EMPLOYEE');
 for(const row of minutes){count(row.eligible);if(row.eligible>standardMinutes)throw new Error('CAP_EXCEEDED');}
 const denominator=Math.max(standardMinutes,minutes.reduce((a,b)=>a+b.eligible,0));
 count(denominator);
 const shares=minutes.map(x=>({employeeId:x.employeeId,satang:Number(BigInt(poolSatang)*BigInt(x.eligible)/BigInt(denominator)),weight:x.eligible/standardMinutes,partial:x.eligible<standardMinutes}));
 const allocated=shares.reduce((a,b)=>a+b.satang,0);
 return {status:'ESTIMATE_ONLY' as const,shares,allocated,unallocated:poolSatang-allocated};
}
export function monthlyTier(netSatang:number,tiers:readonly {threshold:number;reward:number}[],mode:'highest'|'cumulative'){
 satang(netSatang);
 if(!['highest','cumulative'].includes(mode))throw new Error('INVALID_RULE');
 if(new Set(tiers.map(x=>x.threshold)).size!==tiers.length)throw new Error('AMBIGUOUS_TIER');
 tiers.forEach(x=>{count(x.threshold);count(x.reward)});
 const hit=tiers.filter(x=>netSatang>=x.threshold).sort((a,b)=>b.threshold-a.threshold);
 return mode==='highest'?(hit[0]?.reward??0):satang(hit.reduce((a,b)=>a+b.reward,0));
}
/** Split-shift weights capped per employee/day, before branch pools. Excess requires review. */
export function aggregateBranchMinutes(segments:readonly Segment[],standardMinutes:number){
 count(standardMinutes);if(!standardMinutes)throw new Error('INVALID_RULE');
 const rows=eligibleMinutes(segments);
 const dayTotals=new Map<string,number>();
 const grouped=new Map<string,{employeeId:string;branchId:string;businessDate:string;eligible:number}>();
 for(const r of rows){
  const day=JSON.stringify([r.employeeId,r.businessDate]);
  const total=(dayTotals.get(day)??0)+r.normalMinute;
  if(total>standardMinutes)throw new Error('CROSS_BRANCH_CAP_REVIEW');
  dayTotals.set(day,total);
  const k=JSON.stringify([r.employeeId,r.branchId,r.businessDate]);
  const row=grouped.get(k)??{employeeId:r.employeeId,branchId:r.branchId,businessDate:r.businessDate,eligible:0};
  row.eligible+=r.normalMinute;grouped.set(k,row);
 }
 return [...grouped.values()];
}
