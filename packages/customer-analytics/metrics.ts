import {count, ratio, satang, sum} from '../shared/core.ts';
export type OrderFact={id:string;branchId:string;channelId:string;netSatang:number|null;eligible:boolean|null;cancelled:boolean|null;qty:number|null};
export function summarise(orders:readonly OrderFact[]){
  const ids=new Set<string>();for(const o of orders){if(ids.has(o.id))throw new Error('DUPLICATE_ORDER');ids.add(o.id);}
  const eligible=orders.filter(o=>o.eligible===true);
  const complete=orders.every(o=>o.eligible!==null)&&eligible.every(o=>o.netSatang!==null&&o.qty!==null);
  const net=complete?sum(eligible.map(o=>satang(o.netSatang!))):null;
  const qty=complete?sum(eligible.map(o=>count(o.qty!))):null;
  const bills=orders.every(o=>o.eligible!==null)?eligible.length:null;
  const cancelled=orders.every(o=>o.cancelled!==null)?orders.filter(o=>o.cancelled).length:null;
  return {netSatang:net,qty,bills,atvSatang:ratio(net,bills),atpSatang:ratio(net,qty),upt:ratio(qty,bills),cancelled,placed:orders.length,cancelRate:ratio(cancelled,orders.length)};
}
export function growth(current:number|null,reference:number|null){const r=ratio(current,reference);return r===null?null:r-1;}
export function traffic(passer:number|null,visitor:number|null,buyer:number|null){
  [passer,visitor,buyer].forEach(x=>{if(x!==null)count(x)});
  if((passer!==null&&visitor!==null&&visitor>passer)||(visitor!==null&&buyer!==null&&buyer>visitor)||(passer!==null&&buyer!==null&&buyer>passer))throw new Error('INCONSISTENT_TRAFFIC');
  return {capture:ratio(visitor,passer),conversion:ratio(buyer,visitor),purchaseToPasser:ratio(buyer,passer)};
}
export function mix(items:readonly {id:string;value:number}[]){
  if(new Set(items.map(x=>x.id)).size!==items.length)throw new Error('DUPLICATE_GROUP');
  if(items.some(x=>!Number.isSafeInteger(x.value)))throw new Error('INVALID_VALUE');
  const total=sum(items.map(x=>x.value));const drawable=total>0&&items.every(x=>x.value>=0);
  return {total,drawable,items:items.map(x=>({...x,share:drawable?x.value/total:null}))};
}
