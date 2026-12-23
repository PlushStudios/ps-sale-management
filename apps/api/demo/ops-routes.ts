/** Routes of the menus beside the schedule. Shapes are checked here, business rules in packages/operations. */
import type {Actor} from '../../../packages/shared/core.ts';
import {toCsv, toXlsx} from '../../../packages/shared/export.ts';
import {ScheduleError} from '../../../packages/schedule/service.ts';
import type {Operations, PromotionInput, ReportInput} from '../../../packages/operations/service.ts';
import type {RuleSet, Tier} from '../../../packages/operations/earnings.ts';

type Body=Record<string,unknown>;
export class Download{readonly name:string;readonly type:string;readonly data:Buffer;constructor(name:string,type:string,data:Buffer){this.name=name;this.type=type;this.data=data;}}
const bad=()=>new ScheduleError(422,'INVALID_INPUT','ข้อมูลไม่ครบหรือไม่ถูกต้อง');
const text=(v:unknown):string=>{if(typeof v==='string') return v;throw bad();};
const flag=(v:unknown):boolean=>{if(typeof v==='boolean') return v;throw bad();};
const int=(v:unknown):number=>{if(typeof v==='number'&&Number.isSafeInteger(v)) return v;throw bad();};
const maybe=(v:unknown):number|null=>v===null?null:int(v);
const obj=(v:unknown):Body=>{if(v&&typeof v==='object'&&!Array.isArray(v)) return v as Body;throw bad();};
const list=(v:unknown,max:number):unknown[]=>{if(Array.isArray(v)&&v.length<=max) return v;throw bad();};
const oneOf=<T extends string>(v:unknown,values:readonly T[]):T=>{const hit=values.find(x=>x===v);if(hit===undefined) throw bad();return hit;};

function reportInput(b:Body):ReportInput{
  const a=obj(b.amounts), t=obj(b.traffic);
  return {branchId:text(b.branchId),date:text(b.date),note:text(b.note),expectedVersion:int(b.expectedVersion),tags:list(b.tags,60).map(text),
    docs:list(b.docs,6).map(x=>{const d=obj(x);return {status:oneOf(d.status,['MISSING','UPLOADED','NOT_APPLICABLE','PENDING']),files:int(d.files),reason:text(d.reason)};}),
    amounts:{Cash:maybe(a.Cash),Card:maybe(a.Card),QR:maybe(a.QR),Alipay:maybe(a.Alipay),WeChat:maybe(a.WeChat)},
    traffic:{passer:maybe(t.passer),visitor:maybe(t.visitor),buyer:maybe(t.buyer)},
    nations:list(b.nations,60).map(x=>{const n=obj(x);return {code:text(n.code),count:int(n.count)};})};
}
function promotionInput(b:Body):PromotionInput{
  return {...(b.id===undefined?{}:{id:text(b.id)}),name:text(b.name),type:text(b.type),detail:text(b.detail),branchIds:list(b.branchIds,50).map(text),from:text(b.from),to:text(b.to),expectedVersion:int(b.expectedVersion)};
}
function ruleInput(v:unknown):RuleSet{
  const d=obj(v), inc=obj(d.incentive), tiers=(x:unknown):Tier[]=>list(x,10).map(y=>{const t=obj(y);return {threshold:int(t.threshold),reward:int(t.reward)};});
  return {standardMin:int(d.standardMin),daily:tiers(d.daily),monthly:tiers(d.monthly),monthlyMode:oneOf(d.monthlyMode,['highest','cumulative']),
    incentive:{collection:text(inc.collection),goalQty:int(inc.goalQty),cashSatang:int(inc.cashSatang),reward:text(inc.reward)},targets:Object.fromEntries(Object.entries(obj(d.targets)).map(([k,n])=>[k,int(n)]))};
}
const TYPES={csv:'text/csv; charset=utf-8',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'} as const;

/** Returns undefined for a path that is not one of these routes. */
export async function opsRoute(ops:Operations,actor:Actor,method:string,url:URL,body:()=>Promise<Body>):Promise<unknown>{
  const q=(k:string)=>url.searchParams.get(k)??'', opt=(k:string)=>q(k)?{[k]:q(k)}:{};
  switch(`${method} ${url.pathname.replace(/^\/api\/ops\//,'')}`){
    case 'GET overview': return ops.overview(actor,{from:q('from'),to:q('to'),...opt('branchId'),...opt('channel')});
    case 'GET report': return ops.report(actor,q('branchId'),q('date'));
    case 'GET fairness': return ops.fairness(actor,{from:q('from'),to:q('to'),...opt('branchId')});
    case 'GET promotions': return ops.promotions(actor);
    case 'GET earnings': return ops.earnings(actor,{month:q('month'),...opt('branchId'),...opt('employeeId')});
    case 'GET actions': return ops.actions(actor);
    case 'GET settings': return ops.settings(actor);
    case 'GET export': {
      const format=oneOf(q('format'),['csv','xlsx']), kind=q('kind');
      const sheet=await ops.exportSheet(actor,{kind,format,from:q('from'),to:q('to'),month:q('month'),branchId:q('branchId'),employeeId:q('employeeId')});
      return new Download(`ps-${sheet.name}.${format}`,TYPES[format],format==='csv'?toCsv(sheet):toXlsx(sheet));
    }
  }
  if(method!=='POST') return undefined;
  const name=url.pathname.replace(/^\/api\/ops\//,''), run=Object.hasOwn(ACTIONS,name)?ACTIONS[name]:undefined;
  return run?run(ops,actor,await body()):undefined;
}
const ACTIONS:Readonly<Record<string,(ops:Operations,a:Actor,b:Body)=>Promise<unknown>>>={
  'report/save':(o,a,b)=>o.saveReport(a,reportInput(b)),
  'report/submit':(o,a,b)=>o.submitReport(a,reportInput(b)),
  'report/verify':(o,a,b)=>o.verifyReport(a,{branchId:text(b.branchId),date:text(b.date),reason:text(b.reason),expectedVersion:int(b.expectedVersion)}),
  'report/correct':(o,a,b)=>o.requestCorrection(a,{branchId:text(b.branchId),date:text(b.date),reason:text(b.reason),files:int(b.files)}),
  'promotions/save':(o,a,b)=>o.savePromotion(a,promotionInput(b)),
  'promotions/move':(o,a,b)=>o.movePromotion(a,{id:text(b.id),action:oneOf(b.action,['submit','archive']),expectedVersion:int(b.expectedVersion)}),
  'earnings/review':(o,a,b)=>o.reviewEarnings(a,{employeeId:text(b.employeeId),month:text(b.month)}),
  'earnings/approve':(o,a,b)=>o.approveEarnings(a,{employeeId:text(b.employeeId),month:text(b.month)}),
  'earnings/adjust':(o,a,b)=>o.adjustEarnings(a,{employeeId:text(b.employeeId),month:text(b.month),satang:int(b.satang),reason:text(b.reason)}),
  'requests/send':(o,a,b)=>o.sendRequest(a,{kind:text(b.kind),message:text(b.message)}),
  'requests/answer':(o,a,b)=>o.answerRequest(a,{id:text(b.id),done:flag(b.done),reply:text(b.reply)}),
  'decide':(o,a,b)=>o.decide(a,{type:text(b.type),id:text(b.id),approve:flag(b.approve),reason:text(b.reason)}),
  'settings/list':(o,a,b)=>o.setList(a,{list:text(b.list),name:text(b.name),active:flag(b.active)}),
  'settings/required':(o,a,b)=>o.setRequired(a,{index:int(b.index),required:flag(b.required)}),
  'settings/delegation':(o,a,b)=>o.setDelegation(a,{id:text(b.id),on:flag(b.on)}),
  'settings/mapping':(o,a,b)=>o.setMapping(a,{kind:text(b.kind),key:text(b.key),collectionId:text(b.collectionId),...(b.remove===undefined?{}:{remove:text(b.remove)})}),
  'settings/mapping-test':(o,a,b)=>o.testMapping(a,{sku:text(b.sku),name:text(b.name)}),
  'settings/rules':(o,a,b)=>o.proposeRules(a,{month:text(b.month),reason:text(b.reason),data:ruleInput(b.data)}),
  'feedback':(o,a,b)=>o.sendFeedback(a,{message:text(b.message)})
};
