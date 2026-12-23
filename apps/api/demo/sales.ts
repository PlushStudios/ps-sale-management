/** SYNTHETIC ORDERS ONLY. Invented, repeatable numbers that stand in for ZORT until the real sync is approved.
 *  The same branch and date always give the same orders, so every screen adds up to the same totals. */
import type {Order, Payment, SalesSource} from '../../../packages/operations/analytics.ts';

const CATALOG:readonly (readonly [string,string,number,number])[]=[ // product, collection, price in THB, weight
  ['Model A','UT',990,20],['Model A · 02','UT',1090,13],['Model B','GC',890,14],['Model B · 02','GC',1190,9],['Model C','Clearance',590,8],['Model D','FW26',1690,7],
  ['Model E','Core',1290,6],['Model F','FW25',990,5],['Model G','FW26',1990,3],['Model H','Core',1190,3],['Model I','UT',1090,3],['Model J','GC',990,2],
  ['Model K','ACC',390,2],['Model L','FW25',790,2],['Model M','Other / Unspecified',690,2],['Model N','Clearance',490,1]];
const REASONS=['Changed mind','Out of stock / size','Payment failed','Incorrect order','Duplicate','Unknown'];
const PAYMENTS:readonly (readonly [Payment,number])[]=[['Card',50],['Cash',20],['QR',17],['Alipay',7],['WeChat',6]];
const HOURS:readonly (readonly [number,number])[]=[[10,4],[11,6],[12,9],[13,11],[14,10],[15,11],[16,9],[17,11],[18,13],[19,10],[20,6]];
const BILLS=[42,32,30,17];

function random(seed:string){
  let h=2166136261;for(let i=0;i<seed.length;i++) h=Math.imul(h^seed.charCodeAt(i),16777619);
  return ()=>{h=h+0x6D2B79F5|0;let t=Math.imul(h^h>>>15,1|h);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
}
function pick<T>(next:()=>number,list:readonly T[],weight:(x:T)=>number):T{
  let n=next()*list.reduce((a,x)=>a+weight(x),0);
  for(const x of list){n-=weight(x);if(n<0) return x;}
  return list[list.length-1]!;
}

export function demoSales():SalesSource{
  const cache=new Map<string,readonly Order[]>();
  return {
    label:'ข้อมูลจำลอง · ZORT ยังไม่เชื่อมต่อ',
    orders(branchIds,employeeIds,branchId,date){
      const b=branchIds.indexOf(branchId), key=`${b}|${employeeIds.length}|${branchId}|${date}`, hit=cache.get(key);
      if(hit) return hit;
      const next=random(`${b}|${date}`), weekday=(new Date(date+'T00:00:00Z').getUTCDay()+6)%7;
      const sellers=employeeIds.filter((_,i)=>i%3===b), popup=b===3;
      const bills=Math.round((BILLS[b]??12)*(weekday>4?1.35:weekday===4?1.1:0.9)*(0.85+next()*0.3));
      const orders=Array.from({length:bills},(_,i):Order=>{
        const channel=popup?'Pop-up':pick(next,[['Offline',80],['Online',17],['Wholesale',3]] as const,x=>x[1])[0];
        const lines=1+(next()<0.24?1:0)+(channel==='Wholesale'?3:0);
        const items=Array.from({length:lines},()=>{
          const [product,collection,price]=pick(next,CATALOG,x=>x[3]), qty=next()<0.06?2:1, discount=next()<0.2?0.8:1;
          return {product,collection,qty,netSatang:Math.round(price*discount)*100*qty};
        });
        const cancelled=next()<(channel==='Online'?0.035:0.008);
        return Object.freeze({id:`${key}|${i}`,branchId,channel,date,hour:pick(next,HOURS,x=>x[1])[0],items,
          netSatang:items.reduce((n,x)=>n+x.netSatang,0),qty:items.reduce((n,x)=>n+x.qty,0),
          cancelled,reason:cancelled?pick(next,REASONS,()=>1):null,payment:pick(next,PAYMENTS,x=>x[1])[0],
          sellerId:sellers.length&&next()<0.8?sellers[Math.floor(next()*sellers.length)]!:null});
      });
      if(cache.size>2000) cache.clear();
      cache.set(key,orders);
      return orders;
    }
  };
}
