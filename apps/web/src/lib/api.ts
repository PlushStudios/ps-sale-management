/** The only place that talks to the server. Types come from the shared service. */
import type {SaveDay, ScheduleService} from '../../../../packages/schedule/service.ts';
import type {Issue} from '../../../../packages/schedule/rules.ts';

/** Fired when the server no longer recognises the session (expired or restarted). */
export const SIGNED_OUT='ps-signed-out';
export type View='administrator'|'manager'|'staff';
export type Me=Readonly<{view:View;name:string;role:'ADMINISTRATOR'|'MANAGER'|'STAFF';employeeId:string;today:string;storage:'memory'|'neon'}>;
export type Schedule=ReturnType<ScheduleService['schedule']>;
export type Day=Schedule['planned'][number];
export type HistoryItem=ReturnType<ScheduleService['history']>[number];
export class ApiError extends Error {
  readonly status:number;readonly issues:readonly Issue[];
  constructor(status:number,message:string,issues:readonly Issue[]=[]){super(message);this.status=status;this.issues=issues;}
}
const OFFLINE='เชื่อมต่อไม่ได้ ยังไม่ยืนยันว่าบันทึกแล้ว กรุณาลองใหม่';
export async function call<T>(method:string,path:string,body?:unknown):Promise<T>{
  let response:Response;
  try{response=await fetch('/api'+path,{method,credentials:'same-origin',headers:{'x-ps-request':'1',...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});}
  catch{throw new ApiError(0,OFFLINE);}
  const data=await response.json().catch(()=>null) as {message?:string;issues?:Issue[]}|null;
  if(response.status===401&&path!=='/me'&&path!=='/demo/login') window.dispatchEvent(new Event(SIGNED_OUT));
  if(!response.ok||data===null) throw new ApiError(response.status,data?.message??OFFLINE,data?.issues);
  return data as T;
}
export const api={
  me:()=>call<Me>('GET','/me'),
  signIn:(username:string,password:string)=>call<Me>('POST','/demo/login',{username,password}),
  switchView:(view:View)=>call<Me>('POST','/demo/view',{view}),
  signOut:()=>call<object>('DELETE','/demo/session'),
  schedule:(from:string,to:string)=>call<Schedule>('GET',`/schedule?from=${from}&to=${to}`),
  history:()=>call<HistoryItem[]>('GET','/history'),
  save:(input:SaveDay)=>call<Day>('POST','/schedule/day',input),
  swap:(input:{date:string;a:string;b:string;versionA:number;versionB:number;reason:string})=>call<Day[]>('POST','/schedule/swap',input),
  verify:(input:{employeeId:string;date:string;expectedVersion:number})=>call<Day>('POST','/schedule/verify',input),
  target:(input:{branchId:string;date:string;count:number;expectedVersion:number})=>call<object>('POST','/schedule/target',input)
};
