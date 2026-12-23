/** Company and branch sales figures over normalised orders (SAL-01 to SAL-06). Money is integer satang.
 *  Unknown is null, never zero. Cancelled orders are counted but never part of net sales. */
import {growth, summarise} from '../customer-analytics/metrics.ts';
import {ratio, sum} from '../shared/core.ts';

export type Payment='Cash'|'Card'|'QR'|'Alipay'|'WeChat';
export const PAYMENTS:readonly Payment[]=['Cash','Card','QR','Alipay','WeChat'];
export const CHANNELS=['Offline','Online','Pop-up','Wholesale'] as const;
export type Channel=typeof CHANNELS[number];
export type Order=Readonly<{id:string;branchId:string;channel:Channel;date:string;hour:number;items:readonly Readonly<{product:string;collection:string;qty:number;netSatang:number}>[];
  netSatang:number;qty:number;cancelled:boolean;reason:string|null;payment:Payment;sellerId:string|null}>;
/** Where orders come from. The demo source is synthetic; a ZORT cache can replace it. */
export type SalesSource=Readonly<{label:string;orders:(branchIds:readonly string[],employeeIds:readonly string[],branchId:string,date:string)=>readonly Order[]}>;

export const summary=(orders:readonly Order[])=>summarise(orders.map(o=>({id:o.id,branchId:o.branchId,channelId:o.channel,netSatang:o.netSatang,eligible:!o.cancelled,cancelled:o.cancelled,qty:o.qty})));
/** Store documents cover money taken at the shop; online and wholesale are paid to the company directly (REP-03). */
export function storeTakings(orders:readonly Order[]):Record<Payment,number>{
  const out={Cash:0,Card:0,QR:0,Alipay:0,WeChat:0};
  for(const o of orders) if(!o.cancelled&&(o.channel==='Offline'||o.channel==='Pop-up')) out[o.payment]+=o.netSatang;
  return out;
}
function group<T>(rows:readonly T[],key:(x:T)=>string,add:(x:T)=>{netSatang:number;qty:number;count:number}){
  const out=new Map<string,{id:string;netSatang:number;qty:number;count:number}>();
  for(const x of rows){
    const id=key(x), a=add(x), r=out.get(id)??{id,netSatang:0,qty:0,count:0};
    r.netSatang+=a.netSatang;r.qty+=a.qty;r.count+=a.count;out.set(id,r);
  }
  return [...out.values()];
}
export type TrafficTotals=Readonly<{passer:number;visitor:number;buyer:number;nations:readonly {code:string;count:number}[];reported:number;expected:number}>;
export function overview(input:Readonly<{dates:readonly string[];branches:readonly {id:string;name:string}[];orders:readonly Order[];previous:readonly Order[];targetSatang:(branchId:string)=>number|null;traffic:TrafficTotals}>){
  const {orders,branches,traffic}=input, eligible=orders.filter(o=>!o.cancelled), cancelled=orders.filter(o=>o.cancelled);
  const now=summary(orders), before=summary(input.previous), hasData=orders.length>0;
  const byOrder=(o:Order)=>({netSatang:o.netSatang,qty:o.qty,count:1});
  const items=eligible.flatMap(o=>o.items.map(i=>({...i})));
  const targets=branches.map(b=>input.targetSatang(b.id)), target=targets.some(t=>t===null)?null:sum(targets as number[]);
  const rate=(id:string,rows:readonly Order[])=>({id,cancelled:rows.filter(o=>o.cancelled).length,placed:rows.length});
  const desc=<T extends {netSatang:number;id:string}>(a:T,b:T)=>b.netSatang-a.netSatang||a.id.localeCompare(b.id);
  return {
    kpi:{...now,netSatang:hasData?now.netSatang:null,qty:hasData?now.qty:null,bills:hasData?now.bills:null,cancelled:hasData?now.cancelled:null,targetSatang:target,achievement:hasData?ratio(now.netSatang,target):null,
      conversion:ratio(traffic.buyer,traffic.visitor),cancelledSatang:sum(cancelled.map(o=>o.netSatang))},
    growth:input.previous.length&&hasData?{net:growth(now.netSatang,before.netSatang),qty:growth(now.qty,before.qty),bills:growth(now.bills,before.bills)}:null,
    trend:input.dates.map(date=>{const day=eligible.filter(o=>o.date===date);return {date,netSatang:day.length?sum(day.map(o=>o.netSatang)):null};}),
    branches:branches.map((b,i)=>({id:b.id,name:b.name,netSatang:sum(eligible.filter(o=>o.branchId===b.id).map(o=>o.netSatang)),targetSatang:targets[i]!})),
    channels:group(eligible,o=>o.channel,byOrder).sort(desc),
    payments:group(eligible,o=>o.payment,byOrder).sort(desc),
    collections:group(items,i=>i.collection,i=>({netSatang:i.netSatang,qty:i.qty,count:0})).sort(desc),
    products:group(items,i=>`${i.product}\u0000${i.collection}`,i=>({netSatang:i.netSatang,qty:i.qty,count:0})).sort(desc)
      .map(p=>({product:p.id.split('\u0000')[0]!,collection:p.id.split('\u0000')[1]!,netSatang:p.netSatang,qty:p.qty})),
    /** Paid orders per open hour and weekday (Monday first), from order times. */
    hours:Array.from({length:11},(_,h)=>({hour:10+h,days:Array.from({length:7},(_x,d)=>eligible.filter(o=>o.hour===10+h&&weekdayOf(o.date)===d).length)})),
    quality:{
      byPlace:[...branches.map(b=>({...rate(b.name,orders.filter(o=>o.branchId===b.id&&o.channel!=='Online'&&o.channel!=='Wholesale'))})),
        rate('Online',orders.filter(o=>o.channel==='Online')),rate('Wholesale',orders.filter(o=>o.channel==='Wholesale'))].filter(x=>x.placed),
      reasons:group(cancelled,o=>o.reason??'Unknown',byOrder).map(({id,count})=>({id,count})).sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id)),
      /** One main product per cancelled order (its largest line), so the counts add up to the orders. */
      products:group(cancelled,o=>[...o.items].sort((a,b)=>b.netSatang-a.netSatang)[0]!.product,byOrder).map(({id,count})=>({id,count})).sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id)).slice(0,8)
    },
    traffic
  };
}
const weekdayOf=(date:string)=>(new Date(date+'T00:00:00Z').getUTCDay()+6)%7;
export type Overview=ReturnType<typeof overview>;
