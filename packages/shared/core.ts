/** Independent domain types; no credentials. All money is integer satang. */
export type Role = 'ADMINISTRATOR' | 'MANAGER' | 'STAFF';
export type Actor = Readonly<{companyId:string; userId:string; employeeId:string; role:Role; active:boolean; grants:readonly string[]; assignedBranches:readonly string[]}>;
export type DateRange = Readonly<{from:string;to:string}>;
export function dateOnly(value:string): Date {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('INVALID_DATE');
  const dt = new Date(value+'T00:00:00.000Z');
  if(!Number.isFinite(dt.getTime()) || dt.toISOString().slice(0,10)!==value) throw new Error('INVALID_DATE');
  return dt;
}
export function rangeDays(range:DateRange):number {
  const n = (dateOnly(range.to).getTime()-dateOnly(range.from).getTime())/86400000+1;
  if(n<1||n>90) throw new Error('INVALID_RANGE');
  return n;
}
export function bangkokParts(instant:Date){
  if(!Number.isFinite(instant.getTime())) throw new Error('INVALID_INSTANT');
  const shifted=new Date(instant.getTime()+7*3600000);
  return {date:shifted.toISOString().slice(0,10),year:shifted.getUTCFullYear(),month:shifted.getUTCMonth()+1,day:shifted.getUTCDate(),hour:shifted.getUTCHours(),minute:shifted.getUTCMinutes(),weekday:(shifted.getUTCDay()+6)%7};
}
export const satang = (n:number) => {if(!Number.isSafeInteger(n)) throw new Error('INVALID_MINOR_UNITS');return n;};
export function count(n:number) { if(!Number.isSafeInteger(n)||n<0) throw new Error('INVALID_COUNT');return n; }
export function sum(values:readonly number[]) {return values.reduce((a,b)=>satang(a+satang(b)),0);}
export function ratio(a:number|null,b:number|null):number|null {return a===null||b===null||!Number.isFinite(a)||!Number.isFinite(b)||b<=0?null:a/b;}
