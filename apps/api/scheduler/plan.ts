import {bangkokParts,dateOnly} from '../../../packages/shared/core.ts';
const dateAdd=(day:string,n:number)=>new Date(dateOnly(day).getTime()+n*86400000).toISOString().slice(0,10);
export function scheduledJobs(instant:Date){
 const b=bangkokParts(instant),jobs:string[]=[];
 if(b.hour===9&&b.minute===0)jobs.push('zort-daily:'+b.date);
 if(b.hour===23&&b.minute===59&&dateAdd(b.date,1).slice(0,7)!==b.date.slice(0,7))jobs.push('zort-month-end:'+b.date.slice(0,7));
 if(b.minute%15===0)jobs.push('document-check:'+b.date+':'+String(b.hour).padStart(2,'0')+':'+String(b.minute).padStart(2,'0'));
 // 00:15 recheck is only proposed, intentionally not enabled.
 return jobs;
}
export function reminderKey(instant:Date,branchId:string,businessDate:string,missing:number){
 const b=bangkokParts(instant),due=dateAdd(businessDate,1);
 if(!branchId||missing<=0||b.date<due||(b.date===due&&b.hour<13))return null;
 const minute=Math.floor(b.minute/15)*15;
 return JSON.stringify(['document-overdue',branchId,businessDate,b.date,b.hour,minute]);
}
