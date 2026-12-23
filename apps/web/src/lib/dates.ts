/** Calendar dates are plain YYYY-MM-DD strings; weeks start on Monday. */
export type Mode='Day'|'Week'|'Month';
const at=(d:string)=>new Date(d+'T00:00:00Z');
const iso=(d:Date)=>d.toISOString().slice(0,10);
export const plusDays=(d:string,n:number)=>iso(new Date(at(d).getTime()+n*86400000));
export const weekday=(d:string)=>(at(d).getUTCDay()+6)%7;
export const monday=(d:string)=>plusDays(d,-weekday(d));
const monthStart=(d:string)=>d.slice(0,8)+'01';
function plusMonths(d:string,n:number){const x=at(monthStart(d));x.setUTCMonth(x.getUTCMonth()+n);return iso(x);}
export function rangeOf(mode:Mode,d:string):{from:string;to:string}{
  if(mode==='Day') return {from:d,to:d};
  if(mode==='Week') return {from:monday(d),to:plusDays(monday(d),6)};
  return {from:monthStart(d),to:plusDays(plusMonths(d,1),-1)};
}
export const move=(mode:Mode,d:string,n:number)=>mode==='Month'?plusMonths(d,n):plusDays(d,mode==='Week'?7*n:n);
export function daysIn(from:string,to:string){const out:string[]=[];for(let d=from;d<=to;d=plusDays(d,1)) out.push(d);return out;}
export const weekdayNames=['จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์','อาทิตย์'];
const MONTHS=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
export const dayLabel=(d:string)=>`${weekdayNames[weekday(d)]} ${Number(d.slice(8))} ${MONTHS[Number(d.slice(5,7))-1]}`;
export const hours=(min:number)=>`${Number((min/60).toFixed(2))} ชม.`;
