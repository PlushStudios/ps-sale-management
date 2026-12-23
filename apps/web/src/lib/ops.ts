/** Client for the menus beside the schedule, plus the small helpers their pages share. */
import {useCallback, useEffect, useRef, useState} from 'react';
import type {Operations, PromotionInput, ReportInput} from '../../../../packages/operations/service.ts';
import type {RuleSet} from '../../../../packages/operations/earnings.ts';
import {ApiError, call} from './api.ts';

type Result<K extends keyof Operations>=Awaited<ReturnType<Operations[K]>>;
export type OverviewData=Result<'overview'>;
export type ReportData=Result<'report'>;
export type PromotionData=Result<'promotions'>;
export type EarningsData=Result<'earnings'>;
export type ActionData=Result<'actions'>;
export type SettingsData=Extract<Result<'settings'>,{lists:unknown}>;
export type Target=Readonly<{branchId?:string;date?:string}>;
export type Page='overview'|'report'|'schedule'|'promotion'|'earnings'|'actions'|'settings';
export type Go=(page:Page,target?:Target)=>void;

const query=(q:Record<string,string|undefined>)=>new URLSearchParams(Object.entries(q).filter((e):e is [string,string]=>!!e[1])).toString();
const post=<T=object>(path:string,body:unknown)=>call<T>('POST','/ops/'+path,body);
export type ExportQuery=Readonly<{kind:string;format:string;from?:string;to?:string;month?:string;branchId?:string;employeeId?:string}>;
export const ops={
  overview:(q:{from:string;to:string;branchId?:string;channel?:string})=>call<OverviewData>('GET','/ops/overview?'+query(q)),
  report:(branchId:string,date:string)=>call<ReportData>('GET','/ops/report?'+query({branchId,date})),
  saveReport:(input:ReportInput)=>post<{version:number}>('report/save',input),
  submitReport:(input:ReportInput)=>post<{version:number}>('report/submit',input),
  verifyReport:(b:{branchId:string;date:string;reason:string;expectedVersion:number})=>post<{version:number}>('report/verify',b),
  correctReport:(b:{branchId:string;date:string;reason:string;files:number})=>post('report/correct',b),
  fairness:(q:{from:string;to:string;branchId?:string})=>call<Result<'fairness'>>('GET','/ops/fairness?'+query(q)),
  promotions:()=>call<PromotionData>('GET','/ops/promotions'),
  savePromotion:(b:PromotionInput)=>post('promotions/save',b),
  movePromotion:(b:{id:string;action:'submit'|'archive';expectedVersion:number})=>post('promotions/move',b),
  earnings:(q:{month:string;branchId?:string;employeeId?:string})=>call<EarningsData>('GET','/ops/earnings?'+query(q)),
  review:(b:{employeeId:string;month:string})=>post('earnings/review',b),
  approve:(b:{employeeId:string;month:string})=>post('earnings/approve',b),
  adjust:(b:{employeeId:string;month:string;satang:number;reason:string})=>post('earnings/adjust',b),
  actions:()=>call<ActionData>('GET','/ops/actions'),
  sendRequest:(b:{kind:string;message:string})=>post('requests/send',b),
  answerRequest:(b:{id:string;done:boolean;reply:string})=>post('requests/answer',b),
  decide:(b:{type:string;id:string;approve:boolean;reason:string})=>post('decide',b),
  settings:()=>call<Result<'settings'>>('GET','/ops/settings'),
  setList:(b:{list:string;name:string;active:boolean})=>post('settings/list',b),
  setRequired:(b:{index:number;required:boolean})=>post('settings/required',b),
  setDelegation:(b:{id:string;on:boolean})=>post('settings/delegation',b),
  setMapping:(b:{kind:string;key:string;collectionId:string;remove?:string})=>post('settings/mapping',b),
  testMapping:(b:{sku:string;name:string})=>post<{status:string;collectionId:string|null}>('settings/mapping-test',b),
  proposeRules:(b:{month:string;reason:string;data:RuleSet})=>post('settings/rules',b),
  feedback:(message:string)=>post('feedback',{message})
};
export async function download(q:ExportQuery){
  const r=await fetch('/api/ops/export?'+query(q),{credentials:'same-origin'}).catch(()=>{throw new ApiError(0,'เชื่อมต่อไม่ได้ กรุณาลองใหม่');});
  if(!r.ok) throw new ApiError(r.status,((await r.json().catch(()=>null)) as {message?:string}|null)?.message??'ดาวน์โหลดไม่สำเร็จ');
  const url=URL.createObjectURL(await r.blob()), a=document.createElement('a');
  a.href=url;a.download=`ps-${q.kind}.${q.format}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** Loads on mount and whenever `key` changes; a slow older answer never replaces a newer one. */
export function useLoad<T>(load:()=>Promise<T>,key:string){
  const [state,setState]=useState<{data:T|null;error:string;loading:boolean}>({data:null,error:'',loading:true}), turn=useRef(0), latest=useRef(load);
  latest.current=load;
  const reload=useCallback(()=>{
    const mine=++turn.current;setState(s=>({...s,loading:true}));
    return latest.current().then(data=>{if(mine===turn.current) setState({data,error:'',loading:false});},(e:Error)=>{if(mine===turn.current) setState(s=>({...s,error:e.message,loading:false}));});
  },[]);
  useEffect(()=>{void reload();},[key,reload]);
  return {...state,reload};
}
/** Runs one write at a time and keeps its message on screen. */
export function useAction(after:()=>unknown){
  const [busy,setBusy]=useState(false), [message,setMessage]=useState<{ok:boolean;text:string}|null>(null);
  const run=async(work:()=>Promise<unknown>,done='บันทึกแล้ว')=>{
    setBusy(true);setMessage(null);
    try{await work();await after();setMessage({ok:true,text:done});return true;}
    catch(e){setMessage({ok:false,text:(e as Error).message});return false;}
    finally{setBusy(false);}
  };
  return {busy,message,run};
}
export const money=(satang:number|null|undefined,digits=0)=>satang===null||satang===undefined?'N/A':`${satang<0?'−':''}฿${(Math.abs(satang)/100).toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})}`;
export const number=(n:number|null|undefined,digits=0)=>n===null||n===undefined?'N/A':n.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits});
export const percent=(n:number|null|undefined,digits=1)=>n===null||n===undefined?'N/A':`${(n*100).toFixed(digits)}%`;
/** Baht text to satang; undefined when it is not an amount. */
export function toSatang(text:string):number|undefined{const t=text.replaceAll(',','').trim();return /^-?\d{1,10}(\.\d{1,2})?$/.test(t)?Math.round(Number(t)*100):undefined;}
const STATE:Record<string,string>={DRAFT:'Draft',PENDING:'รออนุมัติ',APPROVED:'อนุมัติแล้ว',REJECTED:'ไม่อนุมัติ',ARCHIVED:'เก็บเข้าคลัง'};
/** "before → after" of a history entry, in the words the screens use. */
export const changeLabel=(h:{before:string;after:string})=>h.after?`${h.before?`${STATE[h.before]??h.before} → `:''}${STATE[h.after]??h.after}`:'';
export const timeLabel=(at:string)=>new Date(at).toLocaleString('th-TH-u-ca-gregory',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'});

const names=(lang:string)=>new Intl.DisplayNames([lang],{type:'region',fallback:'none'});
const NOT_COUNTRIES=new Set(['AC','CP','CQ','DG','EA','EU','EZ','IC','QO','TA','UN','XA','XB','ZZ']);
export const COUNTRIES:readonly {code:string;label:string}[]=(()=>{
  const en=names('en'), th=names('th'), out:{code:string;label:string}[]=[], letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for(const a of letters) for(const b of letters){
    const code=a+b, name=en.of(code);
    if(name&&!NOT_COUNTRIES.has(code)&&Intl.getCanonicalLocales('und-'+code)[0]==='und-'+code) out.push({code,label:`${name} / ${th.of(code)??name}`});
  }
  return [...out.sort((x,y)=>x.label.localeCompare(y.label)),{code:'ZZ',label:'Unknown / ไม่ทราบ'}];
})();
export const countryName=(code:string)=>COUNTRIES.find(c=>c.code===code)?.label??code;
