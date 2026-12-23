/** Use cases behind the menus other than the schedule: overview, daily report, promotions, earnings, action center, settings.
 *  Daily reports live in a ReportStore (memory or Neon); everything else is in memory. Actor must come from a verified server session, never from client input. */
import {bangkokParts, count, dateOnly, rangeDays, satang, sum} from '../shared/core.ts';
import type {Actor} from '../shared/core.ts';
import type {Cell, Sheet} from '../shared/export.ts';
import {permits} from '../permissions/policy.ts';
import {ScheduleError} from '../schedule/service.ts';
import type {ScheduleService} from '../schedule/service.ts';
import {documentTypes, reconcile} from '../validation/documents.ts';
import {traffic as trafficRates} from '../customer-analytics/metrics.ts';
import {matchCollection} from '../master-data/matching.ts';
import {CHANNELS, PAYMENTS, overview, storeTakings, summary} from './analytics.ts';
import type {Order, Payment, SalesSource} from './analytics.ts';
import {estimateMonth, rowTotal} from './earnings.ts';
import type {EarningsRow, RuleSet, Tier} from './earnings.ts';
import {REPORT_EVENTS, memoryReports, reportConflict as conflict, reportKey} from './report-store.ts';
import type {Decision, DocState, Report, ReportBook, ReportInput, ReportLog, ReportStore, Who} from './report-store.ts';
export type {DocState, ReportInput, Traffic} from './report-store.ts';

type Roster=ReturnType<ScheduleService['schedule']>;
export const REPORT_DOCS=documentTypes.slice(0,6);
export const DELEGATIONS=['report.read','report.write','report.review','document.read','document.review','promotion.write','master.write','audit.read','export','earnings.export','performance.read'] as const;
export type PromotionInput=Readonly<{id?:string;name:string;type:string;detail:string;branchIds:readonly string[];from:string;to:string;expectedVersion:number}>;
type Promotion=Omit<PromotionInput,'expectedVersion'|'id'>&{id:string;status:'DRAFT'|Decision|'ARCHIVED';version:number;by:Who;decidedBy:Who|null;replaces:string|null};
type RuleVersion={id:string;version:number;month:string;data:RuleSet;status:Decision;by:Who;at:string;reason:string;decidedBy:Who|null};
type Adjustment={id:string;employeeId:string;month:string;satang:number;reason:string;by:Who;at:string;status:Decision;decidedBy:Who|null};
type Statement={status:'REVIEWED'|'APPROVED';reviewedBy:Who;approvedBy:Who|null;fingerprint:string;row:EarningsRow;adjustments:string[]};
export const REQUEST_KINDS=['WORK','PAY','LEAVE','CONFIDENTIAL'] as const;
type PrivateRequest={id:string;kind:typeof REQUEST_KINDS[number];message:string;employeeId:string;by:Who;at:string;status:'OPEN'|'DONE'|'REJECTED';reply:string;decidedBy:Who|null};
type LogEntry=Readonly<{id:number;at:string;actor:string;area:string;action:string;label:string;before:string;after:string;reason:string}>;
type ListItem={name:string;active:boolean};
export const LISTS=['tags','promotionTypes'] as const;
type ListKey=typeof LISTS[number];

const fail=(status:number,code:string,message:string)=>new ScheduleError(status,code,message);
const iso=(ms:number)=>new Date(ms).toISOString().slice(0,10);
export const plusDays=(d:string,n:number)=>iso(Date.parse(d+'T00:00:00Z')+n*86400000);
const datesIn=(from:string,to:string)=>{const out:string[]=[];for(let d=from;d<=to;d=plusDays(d,1)) out.push(d);return out;};
const monthEnd=(m:string)=>iso(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5)),0));
const monthBefore=(m:string)=>iso(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5))-2,1)).slice(0,7);
const isMonth=(m:string)=>/^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const earlier=(a:string,b:string)=>a<b?a:b;
const baht=(n:number)=>n/100;
const emptyDoc:DocState=Object.freeze({status:'MISSING',files:0,reason:''});
const emptyAmounts=():Record<Payment,number|null>=>({Cash:null,Card:null,QR:null,Alipay:null,WeChat:null});
/** Which payments each document proves; a document cannot be "not applicable" when the reference shows money. */
const PROVES:Readonly<Record<number,readonly Payment[]>>={1:['Card'],2:['QR'],3:['Alipay','WeChat']};

export type OperationsOptions=Readonly<{companyId:string;names:Readonly<Record<string,string>>;sales:SalesSource;schedule:(from:string,to:string)=>Promise<Roster>;reports?:ReportStore;now?:()=>Date}>;
export function createOperations(options:OperationsOptions){
  const {companyId,sales}=options, now=options.now??(()=>new Date()), resource={companyId};
  const statements=new Map<string,Statement>();
  const adjustments:Adjustment[]=[], requests:PrivateRequest[]=[], feedback:{at:string;by:Who;message:string}[]=[], exports:{at:string;by:Who;kind:string;format:string;scope:string;rows:number}[]=[];
  const promotions:Promotion[]=[], rules:RuleVersion[]=[], log:LogEntry[]=[], mapping:{id:string;kind:'exact'|'size2'|'nameColor';key:string;collectionId:string}[]=[];
  const lists:Record<ListKey,ListItem[]>={tags:['ฝนตกหนัก','อากาศร้อน','กรุ๊ปทัวร์','งาน Event','ลูกค้าน้อย','ลูกค้าเยอะ','สินค้าขาดไซซ์','ลูกค้าสนใจโปรโมชั่น','ปัจจัยจากห้าง','อื่น ๆ'].map(name=>({name,active:true})),
    promotionTypes:['Percentage','Fixed price','Bundle','BOGO'].map(name=>({name,active:true}))};
  const required=[true,false,false,false,false,false];
  const delegated=new Set<string>(['report.read','report.write','report.review','document.read','document.review','promotion.write']);
  let seq=0, seeded=false;
  const nextId=(p:string)=>`${p}-${++seq}`;
  const at=()=>now().toISOString(), clock=()=>bangkokParts(now());
  const who=(a:Actor):Who=>({id:a.userId,name:options.names[a.userId]??'—'});
  /** Reports identify people by employee id, the same id the database checks. */
  const person=(a:Actor):Who=>({id:a.employeeId,name:options.names[a.userId]??'—'});
  const store=options.reports??memoryReports(a=>person(a).name,now);
  /** Yesterday's orders arrive with the 09:00 sync; nothing newer is shown as if it were complete. */
  const through=()=>plusDays(clock().date,clock().hour<9?-2:-1);
  const record=(a:Actor,area:string,action:string,label:string,before='',after='',reason='')=>{log.push(Object.freeze({id:log.length+1,at:at(),actor:who(a).name,area,action,label,before,after,reason}));};
  const room=(list:readonly unknown[])=>{if(list.length>=1000) throw fail(429,'FULL','มีรายการมากเกินไปสำหรับข้อมูลทดลอง');};
  function text(v:string,max:number,message:string){const t=v.trim();if(!t||t.length>max) throw fail(422,'INVALID_TEXT',message);return t;}

  async function context(actor:Actor|null,from=clock().date,to=from){
    if(!actor?.active||actor.companyId!==companyId) throw fail(401,'UNAUTHENTICATED','กรุณาเข้าสู่ระบบ');
    const roster=await options.schedule(from,to);
    if(!seeded){seed(roster);seeded=true;}
    const grants=actor.role==='MANAGER'?[...delegated]:[];
    const me:Actor={...actor,grants,assignedBranches:actor.role==='STAFF'?[]:roster.branches.map(b=>b.id)};
    return {me,roster};
  }
  const can=(a:Actor,action:Parameters<typeof permits>[1],extra:object={})=>permits(a,action,{...resource,...extra});
  function need(a:Actor,action:Parameters<typeof permits>[1],extra:object={}){if(!can(a,action,extra)) throw fail(403,'FORBIDDEN','ไม่มีสิทธิ์ทำรายการนี้');}
  /** Staff may work on a report only for a branch they are scheduled at on that date. */
  function scoped(a:Actor,roster:Roster,date:string):Actor{
    if(a.role!=='STAFF') return a;
    const mine=[...roster.planned,...roster.actual].filter(d=>d.employeeId===a.employeeId&&d.date===date).flatMap(d=>d.segments.map(s=>s.branchId));
    return {...a,assignedBranches:[...new Set(mine)]};
  }
  const ordersOf=(r:Roster,branchId:string,date:string):readonly Order[]=>date>through()?[]:sales.orders(r.branches.map(b=>b.id),r.employees.map(e=>e.id),branchId,date);
  const branchOf=(r:Roster,id:string)=>{const b=r.branches.find(x=>x.id===id);if(!b) throw fail(404,'BRANCH_NOT_FOUND','ไม่พบสาขา');return b;};

  function seed(r:Roster){
    const manager:Who={id:'seed-manager',name:'ข้อมูลเริ่มต้น'}, admin:Who={id:'seed-admin',name:'ข้อมูลเริ่มต้น'}, today=clock().date, ids=r.branches.map(b=>b.id);
    const thb=(n:number)=>n*100;
    rules.push({id:nextId('rule'),version:1,month:'2020-01',status:'APPROVED',by:manager,decidedBy:admin,at:at(),reason:'กติกาตัวอย่าง ไม่ใช่อัตราจริง',data:{standardMin:480,
      daily:[{threshold:thb(30000),reward:thb(200)},{threshold:thb(45000),reward:thb(300)},{threshold:thb(60000),reward:thb(500)}],
      monthly:[{threshold:thb(800000),reward:thb(2000)},{threshold:thb(1200000),reward:thb(4000)}],monthlyMode:'highest',
      incentive:{collection:'FW26',goalQty:100,cashSatang:thb(1500),reward:'รองเท้า 1 คู่'},
      targets:Object.fromEntries(ids.map((id,i)=>[id,thb([1800000,1400000,1300000,800000][i]??800000)]))}});
    const month=today.slice(0,7), next=plusDays(monthEnd(month),1);
    const promo=(name:string,type:string,detail:string,branchIds:string[],from:string,to:string)=>promotions.push({id:nextId('promo'),name,type,detail,branchIds,from,to,status:'APPROVED',version:1,by:manager,decidedBy:admin,replaces:null});
    promo('40%','Percentage','Collection A / Model X',ids.slice(0,1),month+'-01',monthEnd(month));
    promo('Bundle Set','Bundle','Collection B',ids.slice(1,2),month+'-01',monthEnd(month));
    promo('BOGO','BOGO','Model Y',ids.slice(2,3),next,plusDays(next,13));
    mapping.push({id:nextId('map'),kind:'size2',key:'SHO-S-DEMO-PLAIN-BLK-**',collectionId:'UT'},{id:nextId('map'),kind:'exact',key:'ACC-DEMO-01',collectionId:'ACC'});
  }

  /* ---------- Daily report ---------- */
  function takings(r:Roster,branchId:string,date:string){return date>through()?null:storeTakings(ordersOf(r,branchId,date));}
  /** Older demo days start as finished reports built from the same synthetic orders. */
  function reportFor(book:ReportBook,r:Roster,branchId:string,date:string):Report{
    const saved=book.reports.get(reportKey(branchId,date));if(saved) return saved;
    const base={branchId,date,tags:[],note:''}, today=clock().date;
    if(date>=plusDays(today,-1)) return {...base,docs:REPORT_DOCS.map(()=>emptyDoc),amounts:emptyAmounts(),traffic:{passer:null,visitor:null,buyer:null},nations:[],status:'DRAFT',version:0,submittedBy:null,submittedAt:null,verifiedBy:null};
    const orders=ordersOf(r,branchId,date), refs=storeTakings(orders), buyer=orders.filter(o=>!o.cancelled&&(o.channel==='Offline'||o.channel==='Pop-up')).length;
    const visitor=Math.round(buyer*(2.3+(Number(date.slice(8))%5)*0.12)), shares=[['TH',.42],['CN',.23],['SG',.12],['TW',.08],['PH',.07]] as const;
    const nations:{code:string;count:number}[]=shares.map(([code,p])=>({code,count:Math.floor(buyer*p)}));nations.push({code:'ZZ',count:buyer-sum(nations.map(n=>n.count))});
    const system:Who={id:'seed-staff',name:'ข้อมูลเริ่มต้น'};
    return {...base,docs:REPORT_DOCS.map((_,i)=>i!==4&&(PROVES[i]??[]).every(p=>refs[p]===0)&&PROVES[i]?{status:'NOT_APPLICABLE',files:0,reason:'ไม่มีรายการ'}:{status:'UPLOADED',files:1,reason:''}),
      amounts:refs,traffic:{passer:visitor*5,visitor,buyer},nations:nations.filter(n=>n.count),status:'VERIFIED',version:0,submittedBy:system,submittedAt:date+'T14:00:00.000Z',verifiedBy:system};
  }
  const missingDocs=(rep:Report)=>rep.docs.filter((d,i)=>d.status==='MISSING'||d.status==='PENDING'||required[i]&&d.status!=='UPLOADED').length;
  const overdue=(date:string)=>{const c=clock(), due=plusDays(date,1);return c.date>due||c.date===due&&c.hour>=13;};
  const statusRow=(book:ReportBook,r:Roster,date:string)=>r.branches.filter(b=>!b.activeTo||date<=b.activeTo).map(b=>{const rep=reportFor(book,r,b.id,date);return {branchId:b.id,name:b.name,status:rep.status,missing:missingDocs(rep),overdue:rep.status==='DRAFT'&&overdue(date)};});
  function reportDate(date:string){
    try{dateOnly(date);}catch{throw fail(422,'INVALID_DATE','วันที่ไม่ถูกต้อง');}
    if(date>clock().date) throw fail(422,'FUTURE_REPORT','ยังส่งรายงานล่วงหน้าไม่ได้');
    if(date<plusDays(clock().date,-89)) throw fail(422,'INVALID_RANGE','ดูรายงานย้อนหลังได้ไม่เกิน 90 วัน');
  }
  function checkReport(input:ReportInput,submit:boolean,refs:Record<Payment,number>|null,known:readonly string[]){
    const bad=(message:string)=>fail(422,'INVALID_REPORT',message);
    if(input.docs.length!==REPORT_DOCS.length) throw bad('รายการเอกสารไม่ครบ');
    input.docs.forEach((d,i)=>{
      const name=REPORT_DOCS[i]!;
      if(!['MISSING','UPLOADED','NOT_APPLICABLE','PENDING'].includes(d.status)||d.reason.length>200||!Number.isSafeInteger(d.files)||d.files<0||d.files>20) throw bad(`${name}: ข้อมูลไม่ถูกต้อง`);
      if((d.status==='UPLOADED')!==(d.files>0)) throw bad(`${name}: ต้องมีภาพอย่างน้อย 1 ภาพ`);
      if(d.status==='NOT_APPLICABLE'){
        if(required[i]) throw bad(`${name}: เป็นเอกสารบังคับ ข้ามไม่ได้`);
        if(!d.reason.trim()) throw bad(`${name}: ระบุเหตุผลที่ข้าม`);
        if(refs&&(PROVES[i]??[]).some(p=>refs[p]>0)) throw bad(`${name}: ยอดอ้างอิงมีรายการ จึงข้ามไม่ได้`);
      }
      if(submit&&(d.status==='MISSING'||d.status==='PENDING')) throw bad(`${name}: ยังไม่มีเอกสารหรือเหตุผลที่ข้าม`);
    });
    for(const p of PAYMENTS){const v=input.amounts[p];if(v!==null&&(!Number.isSafeInteger(v)||v<0||v>1e11)) throw bad(`ยอด ${p} ไม่ถูกต้อง`);}
    const t=input.traffic;
    try{trafficRates(t.passer,t.visitor,t.buyer);}catch{throw bad('จำนวนลูกค้าไม่ถูกต้อง: ซื้อจริงต้องไม่เกินเข้าร้าน และเข้าร้านต้องไม่เกินเดินผ่าน');}
    if(submit&&(t.passer===null||t.visitor===null||t.buyer===null)) throw bad('กรอกจำนวนลูกค้าให้ครบ ถ้าไม่มีให้ใส่ 0');
    if(input.nations.length>60||new Set(input.nations.map(n=>n.code)).size!==input.nations.length) throw bad('มีประเทศซ้ำ');
    for(const n of input.nations){if(!/^[A-Z]{2}$/.test(n.code)) throw bad('รหัสประเทศไม่ถูกต้อง');try{count(n.count);}catch{throw bad('จำนวนตามประเทศต้องเป็นจำนวนเต็มตั้งแต่ 0');}}
    const nations=sum(input.nations.map(n=>n.count));
    if(t.buyer!==null&&nations>t.buyer) throw bad(`รวมตามประเทศ ${nations} คน มากกว่าลูกค้าซื้อจริง ${t.buyer} คน`);
    if(input.note.length>1000) throw bad('หมายเหตุยาวเกิน 1,000 ตัวอักษร');
    if(input.tags.some(tag=>!known.includes(tag)&&!lists.tags.some(x=>x.name===tag))) throw bad('ไม่พบป้ายหมายเหตุนี้');
  }
  const reportView=(r:Roster,rep:Report)=>{
    const refs=takings(r,rep.branchId,rep.date);
    return {...rep,submittedBy:rep.submittedBy?.name??null,verifiedBy:rep.verifiedBy?.name??null,missing:missingDocs(rep),
      verification:PAYMENTS.map(p=>({payment:p,reference:refs?refs[p]:null,document:rep.amounts[p],...reconcile(refs?refs[p]:null,rep.amounts[p])}))};
  };
  const logView=(r:Roster,rows:readonly ReportLog[]):LogEntry[]=>rows.map((l,i)=>({id:rows.length-i,at:l.at,actor:l.actor,area:'รายงานประจำวัน',action:REPORT_EVENTS[l.type],label:`${r.branches.find(b=>b.id===l.branchId)?.name??'—'} · ${l.date}`,before:l.before,after:l.after,reason:l.reason}));
  async function saveReport(actor:Actor|null,input:ReportInput,submit:boolean){
    reportDate(input.date);
    const c=await context(actor,input.date), branch=branchOf(c.roster,input.branchId), me=scoped(c.me,c.roster,input.date);
    need(me,'report.write',{branchId:branch.id});
    const old=reportFor(await store.load(me,input.date,input.date),c.roster,branch.id,input.date);
    if(old.version!==input.expectedVersion) throw conflict();
    if(old.status!=='DRAFT') throw fail(409,'ALREADY_SUBMITTED','ส่งรายงานแล้ว ใช้ "เอกสารเพิ่มเติม / แก้ไขย้อนหลัง" เพื่อขอแก้');
    checkReport(input,submit,takings(c.roster,branch.id,input.date),old.tags);
    const {expectedVersion:_v,...fields}=input;
    const next:Report={...fields,docs:input.docs.map(d=>({status:d.status,files:d.files,reason:d.reason.trim()})),nations:input.nations.map(n=>({code:n.code,count:n.count})),tags:[...new Set(input.tags)],note:input.note.trim(),
      status:submit?'SUBMITTED':'DRAFT',version:old.version+1,submittedBy:submit?person(me):null,submittedAt:submit?at():null,verifiedBy:null};
    await store.put(me,next,{type:submit?'report.submit':'report.draft.save',before:`ขาด ${missingDocs(old)} รายการ`,after:`ขาด ${missingDocs(next)} รายการ`,reason:''});
    return reportView(c.roster,next);
  }

  /* ---------- Earnings ---------- */
  const activeRule=(month:string)=>rules.filter(r=>r.status==='APPROVED'&&r.month<=month).sort((a,b)=>b.month.localeCompare(a.month)||b.version-a.version)[0]!;
  async function computeMonth(month:string,branchId?:string,lastDay?:string){
    const from=month+'-01', to=earlier(lastDay??monthEnd(month),through());
    if(to<from) return {from,to:null,rows:[] as EarningsRow[],rule:activeRule(month),orders:[] as Order[],roster:null};
    const roster=await options.schedule(from,to), rule=activeRule(month), orders:Order[]=[];
    const salesDays=datesIn(from,to).flatMap(date=>roster.branches.map(b=>{
      const day=ordersOf(roster,b.id,date);orders.push(...day);const paid=day.filter(o=>!o.cancelled);
      return {branchId:b.id,date,netSatang:sum(paid.map(o=>o.netSatang)),collectionQty:sum(paid.flatMap(o=>o.items.filter(i=>i.collection===rule.data.incentive.collection).map(i=>i.qty)))};
    }));
    const rows=estimateMonth({employeeIds:roster.employees.map(e=>e.id),rules:rule.data,sales:salesDays,...(branchId?{branchId}:{}),
      days:roster.actual.map(d=>({employeeId:d.employeeId,date:d.date,segments:d.segments,verified:d.review==='VERIFIED'}))});
    return {from,to,rows,rule,orders,roster,salesDays};
  }
  const approvedFor=(employeeId:string,month:string)=>adjustments.filter(a=>a.employeeId===employeeId&&a.month===month&&a.status==='APPROVED');
  const printOf=(row:EarningsRow,ruleId:string,adj:readonly Adjustment[])=>JSON.stringify([ruleId,row.daily,row.monthly,row.incentive,row.otMin,row.normalMin,row.pendingDays,adj.map(a=>a.id)]);
  function statementOf(live:EarningsRow,month:string,ruleId:string){
    const key=`${live.employeeId}|${month}`, adj=approvedFor(live.employeeId,month);let s=statements.get(key);
    // A reviewed total is only valid for the data that was reviewed.
    if(s?.status==='REVIEWED'&&s.fingerprint!==printOf(live,ruleId,adj)){statements.delete(key);s=undefined;}
    const row=s?.status==='APPROVED'?s.row:live, change=sum(adj.map(a=>a.satang));
    return {...row,status:s?.status??'ESTIMATED' as const,reviewedBy:s?.reviewedBy.name??null,approvedBy:s?.approvedBy?.name??null,adjustment:change,total:rowTotal(row)+change,
      adjustments:adjustments.filter(a=>a.employeeId===live.employeeId&&a.month===month).map(a=>({id:a.id,satang:a.satang,reason:a.reason,by:a.by.name,at:a.at,status:a.status,afterClose:s?.status==='APPROVED'&&!s.adjustments.includes(a.id)}))};
  }
  async function monthStatements(month:string,branchId?:string){
    const now_=await computeMonth(month,branchId);
    const before=monthBefore(month), prev=now_.to?await computeMonth(before,branchId,earlier(monthEnd(before),before+now_.to.slice(7))):null;
    return {...now_,prev,list:now_.rows.map(row=>{
      const s=branchId?{...row,status:'ESTIMATED' as const,reviewedBy:null,approvedBy:null,adjustment:0,total:rowTotal(row),adjustments:[]}:statementOf(row,month,now_.rule.id);
      const old=prev?.rows.find(p=>p.employeeId===row.employeeId), base=old&&old.days?rowTotal(old):0;
      return {...s,mom:base>0?rowTotal(row)/base-1:null};
    })};
  }
  function checkMonth(month:string){
    if(!isMonth(month)) throw fail(422,'INVALID_MONTH','เดือนไม่ถูกต้อง');
    if(month>clock().date.slice(0,7)) throw fail(422,'FUTURE_MONTH','ยังไม่มีข้อมูลของเดือนนี้');
    if(month<plusDays(clock().date,-370).slice(0,7)) throw fail(422,'INVALID_RANGE','ดูย้อนหลังได้ไม่เกิน 12 เดือน');
  }
  async function closable(me:Actor,employeeId:string,month:string){
    checkMonth(month);
    const m=await computeMonth(month), row=m.rows.find(r=>r.employeeId===employeeId);
    if(!row) throw fail(404,'EMPLOYEE_NOT_FOUND','ไม่พบพนักงาน');
    need(me,'workspace.review',{employeeId});
    return {m,row,key:`${employeeId}|${month}`,name:m.roster!.employees.find(e=>e.id===employeeId)!.name};
  }

  function checkRules(d:RuleSet,r:Roster){
    const bad=(m:string)=>fail(422,'INVALID_RULE',m), int=(n:unknown,max:number)=>Number.isSafeInteger(n)&&(n as number)>=0&&(n as number)<=max;
    if(!int(d.standardMin,1440)||d.standardMin<60) throw bad('ชั่วโมงมาตรฐานต้องอยู่ระหว่าง 1–24 ชั่วโมง');
    for(const [name,tiers] of [['รายวัน',d.daily],['รายเดือน',d.monthly]] as const){
      if(!tiers.length||tiers.length>10||tiers.some((t:Tier)=>!int(t.threshold,1e12)||!int(t.reward,1e10))) throw bad(`ขั้น${name}ไม่ถูกต้อง`);
      if(tiers.some((t,i)=>i>0&&(t.threshold<=tiers[i-1]!.threshold||t.reward<tiers[i-1]!.reward))) throw bad(`ขั้น${name}ต้องเรียงจากน้อยไปมาก`);
    }
    if(d.monthlyMode!=='highest'&&d.monthlyMode!=='cumulative') throw bad('วิธีคิดรายเดือนไม่ถูกต้อง');
    const inc=d.incentive;if(!inc.collection.trim()||inc.collection.length>80||inc.reward.length>120||!int(inc.goalQty,1e6)||inc.goalQty<1||!int(inc.cashSatang,1e10)) throw bad('Incentive ไม่ถูกต้อง');
    if(r.branches.some(b=>!int(d.targets[b.id],1e13))||Object.keys(d.targets).length!==r.branches.length) throw bad('เป้าหมายรายสาขาไม่ถูกต้อง');
  }
  const promoPhase=(p:Promotion)=>{const t=clock().date;return p.status!=='APPROVED'?null:t<p.from?'Upcoming':t>p.to?'Ended':'Active';};
  const promoView=(a:Actor,p:Promotion)=>({id:p.id,name:p.name,type:p.type,detail:p.detail,branchIds:p.branchIds,from:p.from,to:p.to,phase:promoPhase(p),version:p.version,
    ...(a.role==='STAFF'?{status:p.status}:{status:p.status,by:p.by.name,mine:p.by.id===a.userId,decidedBy:p.decidedBy?.name??null})});
  const seesRequest=(a:Actor,q:PrivateRequest)=>q.employeeId===a.employeeId||a.role==='ADMINISTRATOR'||a.role==='MANAGER'&&q.kind!=='CONFIDENTIAL';
  const canPerformance=(a:Actor)=>can(a,'performance.read');

  async function approvals(me:Actor,r:Roster,book:ReportBook){
    const name=(id:string)=>r.employees.find(e=>e.id===id)?.name??'—', branch=(id:string)=>r.branches.find(b=>b.id===id)?.name??'—';
    const out:{type:string;id:string;title:string;detail:string;by:string;allowed:boolean}[]=[];
    if(me.role==='STAFF') return out;
    for(const x of book.corrections) if(x.status==='PENDING') out.push({type:'correction',id:x.id,title:`ขอแก้รายงาน · ${branch(x.branchId)} · ${x.date}`,detail:x.reason,by:x.by.name,allowed:x.by.id!==me.employeeId&&can(me,'report.review',{branchId:x.branchId})});
    const approve=(w:Who)=>can(me,'rule.approve',{createdBy:w.id});
    for(const p of promotions) if(p.status==='PENDING') out.push({type:'promotion',id:p.id,title:`โปรโมชั่น · ${p.name}`,detail:`${p.detail} · ${p.from} ถึง ${p.to}`,by:p.by.name,allowed:approve(p.by)});
    for(const x of rules) if(x.status==='PENDING') out.push({type:'rule',id:x.id,title:`กติกาค่าคอมและเป้าหมาย · เริ่ม ${x.month}`,detail:x.reason,by:x.by.name,allowed:approve(x.by)});
    for(const x of adjustments) if(x.status==='PENDING') out.push({type:'adjustment',id:x.id,title:`ปรับยอด · ${name(x.employeeId)} · ${x.month}`,detail:`${x.satang>0?'+':'−'}฿${Math.abs(baht(x.satang)).toLocaleString('en-US')} · ${x.reason}`,by:x.by.name,allowed:approve(x.by)});
    return out;
  }

  return {
    async overview(actor:Actor|null,q:Readonly<{from:string;to:string;branchId?:string;channel?:string}>){
      let days:number;try{days=rangeDays(q);}catch{throw fail(422,'INVALID_RANGE','เลือกช่วงวันที่ 1–90 วัน');}
      const {me,roster}=await context(actor);need(me,'overview.read');
      if(q.branchId) branchOf(roster,q.branchId);
      if(q.channel&&!(CHANNELS as readonly string[]).includes(q.channel)) throw fail(422,'INVALID_CHANNEL','ไม่พบช่องทางนี้');
      const branches=roster.branches.filter(b=>!q.branchId||b.id===q.branchId), last=earlier(q.to,through()), dates=datesIn(q.from,q.to), known=datesIn(q.from,last);
      const collect=(list:readonly string[])=>list.flatMap(d=>branches.flatMap(b=>ordersOf(roster,b.id,d))).filter(o=>!q.channel||o.channel===q.channel);
      const start=earlier(monthBefore(q.from.slice(0,7))+q.from.slice(7),monthEnd(monthBefore(q.from.slice(0,7)))), before=known.map((_,i)=>plusDays(start,i));
      const book=known.length?await store.load(me,known[0]!,last):{reports:new Map<string,Report>(),corrections:[]};
      const done=known.flatMap(d=>d<plusDays(clock().date,-89)?[]:branches.map(b=>reportFor(book,roster,b.id,d))).filter(r=>r.status!=='DRAFT');
      const nations=new Map<string,number>();for(const r of done) for(const n of r.nations) nations.set(n.code,(nations.get(n.code)??0)+n.count);
      const target=(id:string)=>q.channel?null:sum([...new Set(known.map(d=>d.slice(0,7)))].map(m=>Math.round((activeRule(m).data.targets[id]??0)*known.filter(d=>d.startsWith(m)).length/Number(monthEnd(m).slice(8)))));
      const result=overview({dates,branches,orders:collect(known),previous:collect(before),targetSatang:target,
        traffic:{passer:sum(done.map(r=>r.traffic.passer??0)),visitor:sum(done.map(r=>r.traffic.visitor??0)),buyer:sum(done.map(r=>r.traffic.buyer??0)),nations:[...nations].map(([code,n])=>({code,count:n})).sort((a,b)=>b.count-a.count||a.code.localeCompare(b.code)),reported:done.length,expected:known.length*branches.length}});
      const notes=known.flatMap(d=>branches.map(b=>book.reports.get(reportKey(b.id,d)))).filter(r=>!!r&&(r.note||r.tags.length)).map(r=>({date:r!.date,branch:roster.branches.find(b=>b.id===r!.branchId)!.name,tags:r!.tags,note:me.role==='STAFF'?'':r!.note}));
      return {...result,from:q.from,to:q.to,days,through:known.length?last:null,comparedTo:known.length?{from:before[0]!,to:before.at(-1)!}:null,source:sales.label,allBranches:roster.branches.map(({id,name})=>({id,name})),notes,canExport:can(me,'export')};
    },

    /** Verified days only, as counts to review; never a score. Administrator only (P13). */
    async fairness(actor:Actor|null,q:Readonly<{from:string;to:string;branchId?:string}>){
      try{rangeDays(q);}catch{throw fail(422,'INVALID_RANGE','เลือกช่วงวันที่ 1–90 วัน');}
      const {me,roster}=await context(actor,q.from,q.to);need(me,'fairness.read');
      if(q.branchId) branchOf(roster,q.branchId);
      const net=(b:string,d:string)=>sum(ordersOf(roster,b,d).filter(o=>!o.cancelled).map(o=>o.netSatang)), seen=new Map<string,boolean|null>();
      // High sales day: at least 120% of the branch's average over the 28 days before it.
      const high=(b:string,d:string)=>{
        const key=`${b}|${d}`;if(!seen.has(key)) seen.set(key,d>through()?null:net(b,d)*28>=1.2*sum(datesIn(plusDays(d,-28),plusDays(d,-1)).map(x=>net(b,x)))&&net(b,d)>0);
        return seen.get(key)===true;
      };
      return {from:q.from,to:q.to,rows:roster.employees.map(e=>{
        const all=roster.actual.filter(d=>d.employeeId===e.id).map(d=>({...d,segments:d.segments.filter(s=>!q.branchId||s.branchId===q.branchId)})).filter(d=>d.segments.length), done=all.filter(d=>d.review==='VERIFIED');
        const job=(a:string)=>done.filter(d=>d.segments.some(s=>s.assignment===a)).length;
        return {id:e.id,name:e.name,days:done.length,weekend:done.filter(d=>[0,6].includes(new Date(d.date+'T00:00:00Z').getUTCDay())).length,otMin:sum(done.flatMap(d=>d.segments.map(s=>s.otMin))),highDays:done.filter(d=>d.segments.some(s=>high(s.branchId,d.date))).length,live:job('Live'),substitute:job('Substitute'),pending:all.length-done.length};
      })};
    },

    async report(actor:Actor|null,branchId:string,date:string){
      reportDate(date);
      const c=await context(actor,date), branch=branchOf(c.roster,branchId||c.roster.branches[0]!.id), me=scoped(c.me,c.roster,date);
      const scope={branchId:branch.id}, allowed=can(me,'report.read',scope);
      const [book,history]=await Promise.all([store.load(me,date,date),allowed?store.history(me,{branchId:branch.id,date},50):[]]), rep=reportFor(book,c.roster,branch.id,date);
      return {date,branchId:branch.id,branches:c.roster.branches.map(({id,name})=>({id,name})),myBranches:me.assignedBranches,statuses:statusRow(book,c.roster,date),overdue:overdue(date),docNames:REPORT_DOCS,required:[...required],
        tags:lists.tags.filter(t=>t.active).map(t=>t.name),syncedThrough:through(),
        report:allowed?reportView(c.roster,rep):null,canWrite:can(me,'report.write',scope)&&rep.status==='DRAFT',
        canVerify:can(me,'report.review',scope)&&rep.status==='SUBMITTED'&&rep.submittedBy?.id!==me.employeeId,
        corrections:allowed?book.corrections.filter(x=>x.branchId===branch.id&&x.date===date).map(x=>({id:x.id,reason:x.reason,files:x.files,by:x.by.name,at:x.at,status:x.status})):[],
        history:logView(c.roster,history)};
    },
    saveReport:(actor:Actor|null,input:ReportInput)=>saveReport(actor,input,false),
    submitReport:(actor:Actor|null,input:ReportInput)=>saveReport(actor,input,true),
    async verifyReport(actor:Actor|null,q:Readonly<{branchId:string;date:string;reason:string;expectedVersion:number}>){
      reportDate(q.date);
      const {me,roster}=await context(actor,q.date), branch=branchOf(roster,q.branchId);
      need(me,'report.review',{branchId:branch.id});
      const old=reportFor(await store.load(me,q.date,q.date),roster,branch.id,q.date);
      if(old.version!==q.expectedVersion) throw conflict();
      if(old.status!=='SUBMITTED') throw fail(409,'NOT_SUBMITTED','ตรวจได้เฉพาะรายงานที่ส่งแล้ว');
      if(old.submittedBy?.id===me.employeeId) throw fail(403,'SELF_APPROVAL','ตรวจรายงานที่ตนเองส่งไม่ได้');
      const v=reportView(roster,old).verification;
      if(v.some(x=>x.reference===null)) throw fail(422,'NO_REFERENCE','ยังไม่มียอดอ้างอิงของวันนี้ ตรวจได้หลังซิงก์ 09:00 น. ของวันถัดไป');
      if(v.some(x=>x.status==='PENDING_VERIFICATION')) throw fail(422,'AMOUNT_MISSING','กรอกยอดจากเอกสารไม่ครบ ให้ขอแก้รายงานก่อน');
      const reason=q.reason.trim();
      if(v.some(x=>x.status==='DISCREPANCY')&&!reason) throw fail(422,'REASON_REQUIRED','ยอดไม่ตรง กรุณาระบุเหตุผลก่อนยืนยัน');
      if(reason.length>500) throw fail(422,'REASON_TOO_LONG','เหตุผลยาวเกิน 500 ตัวอักษร');
      const next:Report={...old,status:'VERIFIED',version:old.version+1,verifiedBy:person(me)};
      await store.put(me,next,{type:'report.verify',before:'ส่งแล้ว',after:'ตรวจแล้ว',reason});
      return reportView(roster,next);
    },
    async requestCorrection(actor:Actor|null,q:Readonly<{branchId:string;date:string;reason:string;files:number}>){
      reportDate(q.date);
      const c=await context(actor,q.date), branch=branchOf(c.roster,q.branchId), me=scoped(c.me,c.roster,q.date);
      need(me,'report.write',{branchId:branch.id});
      const book=await store.load(me,q.date,q.date);
      if(reportFor(book,c.roster,branch.id,q.date).status==='DRAFT') throw fail(409,'STILL_DRAFT','รายงานยังไม่ส่ง แก้ไขในรายงานได้เลย');
      if(book.corrections.some(x=>x.branchId===branch.id&&x.date===q.date&&x.status==='PENDING')) throw fail(409,'ALREADY_PENDING','มีคำขอแก้ที่รออนุมัติอยู่แล้ว');
      if(!Number.isSafeInteger(q.files)||q.files<0||q.files>20) throw fail(422,'INVALID_INPUT','จำนวนไฟล์ไม่ถูกต้อง');
      const reason=text(q.reason,500,'ระบุเหตุผลไม่เกิน 500 ตัวอักษร');
      await store.request(me,{branchId:branch.id,date:q.date,reason,files:q.files},{type:'report.correction.request',before:'',after:'รออนุมัติ',reason});
      return {};
    },

    async promotions(actor:Actor|null){
      const {me,roster}=await context(actor);
      return {items:promotions.filter(p=>can(me,'promotion.read',{published:p.status==='APPROVED'})).sort((a,b)=>b.from.localeCompare(a.from)||a.id.localeCompare(b.id)).map(p=>promoView(me,p)),
        branches:roster.branches.map(({id,name})=>({id,name})),types:lists.promotionTypes.filter(t=>t.active).map(t=>t.name),canWrite:can(me,'promotion.write'),canExport:can(me,'export')};
    },
    /** An approved promotion is never edited in place: the change is a new draft that replaces it once approved. */
    async savePromotion(actor:Actor|null,q:PromotionInput){
      const {me,roster}=await context(actor);need(me,'promotion.write');
      const name=text(q.name,80,'ระบุชื่อโปรโมชั่นไม่เกิน 80 ตัวอักษร'), detail=text(q.detail,200,'ระบุสินค้าหรือเงื่อนไขไม่เกิน 200 ตัวอักษร');
      if(!lists.promotionTypes.some(t=>t.active&&t.name===q.type)) throw fail(422,'INVALID_TYPE','ไม่พบประเภทโปรโมชั่น');
      if(!q.branchIds.length||new Set(q.branchIds).size!==q.branchIds.length) throw fail(422,'BRANCH_REQUIRED','เลือกอย่างน้อย 1 สาขา');
      q.branchIds.forEach(id=>branchOf(roster,id));
      try{dateOnly(q.from);dateOnly(q.to);}catch{throw fail(422,'INVALID_DATE','ระบุวันเริ่มและวันจบ');}
      if(q.to<q.from) throw fail(422,'INVALID_RANGE','วันจบต้องไม่ก่อนวันเริ่ม');
      const fields={name,type:q.type,detail,branchIds:[...q.branchIds],from:q.from,to:q.to}, old=q.id?promotions.find(p=>p.id===q.id):undefined;
      if(q.id&&!old) throw fail(404,'NOT_FOUND','ไม่พบโปรโมชั่น');
      if(old&&old.version!==q.expectedVersion) throw conflict();
      if(old&&(old.status==='DRAFT'||old.status==='REJECTED')){
        Object.assign(old,fields,{status:'DRAFT',version:old.version+1,by:who(me),decidedBy:null});
        record(me,'โปรโมชั่น','แก้ Draft',name);return promoView(me,old);
      }
      if(old&&old.status!=='APPROVED') throw fail(409,'LOCKED','รายการนี้แก้ไม่ได้ในสถานะปัจจุบัน');
      room(promotions);
      const made:Promotion={...fields,id:nextId('promo'),status:'DRAFT',version:1,by:who(me),decidedBy:null,replaces:old?.id??null};
      promotions.push(made);record(me,'โปรโมชั่น',old?'สร้างฉบับแก้ไข':'สร้าง Draft',name);
      return promoView(me,made);
    },
    async movePromotion(actor:Actor|null,q:Readonly<{id:string;action:'submit'|'archive';expectedVersion:number}>){
      const {me}=await context(actor);need(me,'promotion.write');
      const p=promotions.find(x=>x.id===q.id);if(!p) throw fail(404,'NOT_FOUND','ไม่พบโปรโมชั่น');
      if(p.version!==q.expectedVersion) throw conflict();
      const before=p.status;
      if(q.action==='submit'){if(p.status!=='DRAFT') throw fail(409,'LOCKED','ส่งอนุมัติได้เฉพาะ Draft');p.status='PENDING';}
      else if(q.action==='archive'){
        // Ending a live promotion is an approval decision, not an edit.
        if(p.status==='APPROVED'&&me.role!=='ADMINISTRATOR') throw fail(403,'FORBIDDEN','เฉพาะ Administrator ปิดโปรโมชั่นที่อนุมัติแล้วได้');
        if(p.status==='ARCHIVED') throw fail(409,'LOCKED','เก็บเข้าคลังแล้ว');p.status='ARCHIVED';
      }else throw fail(422,'INVALID_ACTION','คำสั่งไม่ถูกต้อง');
      p.version++;record(me,'โปรโมชั่น',q.action==='submit'?'ส่งอนุมัติ':'เก็บเข้าคลัง',p.name,before,p.status);
      return promoView(me,p);
    },

    async earnings(actor:Actor|null,q:Readonly<{month:string;branchId?:string;employeeId?:string}>){
      checkMonth(q.month);
      const {me,roster}=await context(actor);if(q.branchId) branchOf(roster,q.branchId);
      const all=me.role!=='STAFF', employeeId=all?q.employeeId:me.employeeId;
      need(me,'earnings.read',employeeId?{employeeId}:{});
      const m=await monthStatements(q.month,all?q.branchId:undefined), rule=m.rule.data, show=m.list.filter(r=>!employeeId||r.employeeId===employeeId);
      if(all&&q.employeeId&&!roster.employees.some(e=>e.id===q.employeeId)) throw fail(404,'EMPLOYEE_NOT_FOUND','ไม่พบพนักงาน');
      const showLines=!!employeeId, netOf=(id:string)=>sum((m.salesDays??[]).filter(s=>s.branchId===id).map(s=>s.netSatang)), qtyOf=(id:string)=>sum((m.salesDays??[]).filter(s=>s.branchId===id).map(s=>s.collectionQty));
      const goalBranches=(showLines?show[0]?.branches??[]:roster.branches.filter(b=>!q.branchId||b.id===q.branchId).map(b=>b.id));
      return {month:q.month,through:m.to,comparedTo:m.prev?.to?{from:m.prev.from,to:m.prev.to}:null,ended:m.to===monthEnd(q.month),
        employees:all?roster.employees.map(({id,name})=>({id,name})):[],branches:roster.branches.map(({id,name})=>({id,name})),
        rows:show.map(({reviewDays,...r})=>({...r,name:roster.employees.find(e=>e.id===r.employeeId)?.name??'—',reviewDays,lines:showLines?r.lines:[]})),
        // Staff see their own progress, not the full ladder of other rules (P18).
        rule:{version:m.rule.version,standardMin:rule.standardMin,daily:rule.daily,monthly:rule.monthly,monthlyMode:rule.monthlyMode,incentive:rule.incentive},
        goals:goalBranches.map(id=>({branchId:id,netSatang:netOf(id),qty:qtyOf(id),lastDay:m.to?{date:m.to,netSatang:m.salesDays!.find(s=>s.branchId===id&&s.date===m.to)?.netSatang??0}:null})),
        performance:all&&canPerformance(me)&&m.roster?performanceOf(m,q.branchId,employeeId):null,
        canReview:all&&can(me,'workspace.review'),isAdmin:me.role==='ADMINISTRATOR',canExport:can(me,'earnings.export')};
    },
    async reviewEarnings(actor:Actor|null,q:Readonly<{employeeId:string;month:string}>){
      const {me}=await context(actor);if(me.role==='STAFF') throw fail(403,'FORBIDDEN','ไม่มีสิทธิ์ตรวจยอด');
      const {m,row,key,name}=await closable(me,q.employeeId,q.month);
      if(m.to!==monthEnd(q.month)) throw fail(422,'MONTH_OPEN','เดือนนี้ยังไม่จบหรือยอดขายยังมาไม่ครบ ปิดยอดไม่ได้');
      if(row.pendingDays) throw fail(422,'HOURS_PENDING',`ยังมีเวลาจริงรอยืนยัน ${row.pendingDays} วัน`);
      if(row.reviewDays.length) throw fail(422,'HOURS_REVIEW',`มีวันที่เกินชั่วโมงมาตรฐานต้องแก้ก่อน: ${row.reviewDays.join(', ')}`);
      if(adjustments.some(a=>a.employeeId===q.employeeId&&a.month===q.month&&a.status==='PENDING')) throw fail(409,'ADJUSTMENT_PENDING','มีรายการปรับยอดรออนุมัติ');
      const adj=approvedFor(q.employeeId,q.month);
      if(statements.get(key)?.status==='APPROVED') throw fail(409,'LOCKED','ยอดนี้อนุมัติและล็อกแล้ว');
      statements.set(key,{status:'REVIEWED',reviewedBy:who(me),approvedBy:null,row,fingerprint:printOf(row,m.rule.id,adj),adjustments:adj.map(a=>a.id)});
      record(me,'รายได้','ยืนยันตรวจยอด',`${name} · ${q.month}`,'Estimated','Reviewed');return {};
    },
    async approveEarnings(actor:Actor|null,q:Readonly<{employeeId:string;month:string}>){
      const {me}=await context(actor);if(me.role!=='ADMINISTRATOR') throw fail(403,'FORBIDDEN','เฉพาะ Administrator อนุมัติยอดสุดท้ายได้');
      const {m,row,key,name}=await closable(me,q.employeeId,q.month), s=statementOf(row,q.month,m.rule.id), saved=statements.get(key);
      if(s.status==='APPROVED') throw fail(409,'LOCKED','ยอดนี้อนุมัติแล้ว');
      if(!saved||s.status!=='REVIEWED') throw fail(409,'NOT_REVIEWED','ต้องมีผู้ตรวจยอดก่อน หรือข้อมูลเปลี่ยนหลังตรวจแล้ว');
      if(!can(me,'earnings.finalize',{createdBy:saved.reviewedBy.id})) throw fail(403,'SELF_APPROVAL','อนุมัติยอดที่ตนเองตรวจไม่ได้');
      statements.set(key,{...saved,status:'APPROVED',approvedBy:who(me)});
      record(me,'รายได้','อนุมัติและล็อกยอด',`${name} · ${q.month}`,'Reviewed','Approved');return {};
    },
    async adjustEarnings(actor:Actor|null,q:Readonly<{employeeId:string;month:string;satang:number;reason:string}>){
      const {me}=await context(actor);if(me.role==='STAFF') throw fail(403,'FORBIDDEN','ส่งเป็นคำขอส่วนตัวแทน');
      const {name}=await closable(me,q.employeeId,q.month);
      try{satang(q.satang);}catch{throw fail(422,'INVALID_AMOUNT','จำนวนเงินไม่ถูกต้อง');}
      if(!q.satang||Math.abs(q.satang)>1e9) throw fail(422,'INVALID_AMOUNT','จำนวนเงินไม่ถูกต้อง');
      const reason=text(q.reason,500,'ระบุเหตุผลไม่เกิน 500 ตัวอักษร');room(adjustments);
      adjustments.push({id:nextId('adj'),employeeId:q.employeeId,month:q.month,satang:q.satang,reason,by:who(me),at:at(),status:'PENDING',decidedBy:null});
      record(me,'รายได้','ขอปรับยอด',`${name} · ${q.month}`,'',`฿${baht(q.satang)}`,reason);return {};
    },

    async actions(actor:Actor|null){
      const c=clock(), today=c.date, month=today.slice(0,7), {me,roster}=await context(actor,plusDays(today,-7),today), tasks:{id:string;group:string;title:string;detail:string;level:'bad'|'pending'|'good';page:'report'|'schedule'|'earnings'|'promotion'|'actions';branchId?:string;date?:string}[]=[];
      const book=await store.load(me,plusDays(today,-7),today);
      for(const date of datesIn(plusDays(today,-7),today).reverse()){
        const mine=scoped(me,roster,date);
        for(const s of statusRow(book,roster,date)){
          const report={branchId:s.branchId,date,page:'report' as const,group:'รายงานประจำวัน'};
          if(s.status==='DRAFT'&&can(mine,'report.write',{branchId:s.branchId})) tasks.push({...report,id:`r-${s.branchId}-${date}`,title:`รายงานประจำวัน · ${s.name}`,detail:`${date} · เอกสารขาด ${s.missing} รายการ · ${s.overdue?'เลยกำหนด 13:00 แล้ว':'กำหนดส่ง 13:00 วันถัดไป'}`,level:s.overdue?'bad':'pending'});
          if(s.status==='SUBMITTED'&&can(mine,'report.review',{branchId:s.branchId})) tasks.push({...report,id:`v-${s.branchId}-${date}`,title:`ตรวจเอกสาร · ${s.name}`,detail:`${date} · รอตรวจยอด`,level:'pending'});
        }
      }
      const pending=roster.actual.filter(d=>d.review==='PENDING_REVIEW'&&(me.role!=='STAFF'||d.employeeId===me.employeeId));
      if(pending.length) tasks.push({id:'hours',group:'เวลาทำงานจริง',title:me.role==='STAFF'?'เวลาทำงานจริงของฉัน':'เวลาทำงานจริงรอยืนยัน',detail:`${pending.length} รายการใน 7 วันล่าสุด`,level:'pending',page:'schedule'});
      const queue=await approvals(me,roster,book);let closing=null;
      if(me.role!=='STAFF'){
        const last=monthBefore(month), m=await monthStatements(last), rows=m.list.filter(r=>r.days||r.pendingDays);
        closing={month:last,people:rows.length,estimated:rows.filter(r=>r.status==='ESTIMATED').length,reviewed:rows.filter(r=>r.status==='REVIEWED').length,approved:rows.filter(r=>r.status==='APPROVED').length,pendingHours:sum(rows.map(r=>r.pendingDays))};
        if(closing.estimated) tasks.push({id:'close',group:'ปิดยอดรายเดือน',title:`ตรวจยอดเดือน ${last}`,detail:`เหลือ ${closing.estimated} จาก ${closing.people} คน`,level:'pending',page:'earnings'});
        if(closing.reviewed&&me.role==='ADMINISTRATOR') tasks.push({id:'final',group:'ปิดยอดรายเดือน',title:`อนุมัติยอดเดือน ${last}`,detail:`${closing.reviewed} คนรออนุมัติ`,level:'pending',page:'earnings'});
      }
      const date=plusDays(today,-1);
      return {today,tasks,approvals:queue,closing,statuses:{date,rows:statusRow(book,roster,date)},requests:requests.filter(q=>seesRequest(me,q)).slice(-100).reverse().map(q=>({id:q.id,kind:q.kind,message:q.message,by:q.by.name,at:q.at,status:q.status,reply:q.reply,decidedBy:q.decidedBy?.name??null,mine:q.by.id===me.userId})),canExport:can(me,'export')};
    },
    async sendRequest(actor:Actor|null,q:Readonly<{kind:string;message:string}>){
      const {me}=await context(actor), kind=REQUEST_KINDS.find(k=>k===q.kind);if(!kind) throw fail(422,'INVALID_KIND','เลือกประเภทคำขอ');
      const message=text(q.message,1000,'ระบุรายละเอียดไม่เกิน 1,000 ตัวอักษร');room(requests);
      requests.push({id:nextId('req'),kind,message,employeeId:me.employeeId,by:who(me),at:at(),status:'OPEN',reply:'',decidedBy:null});
      return {}; // private: the content never goes to the shared history
    },
    async answerRequest(actor:Actor|null,q:Readonly<{id:string;done:boolean;reply:string}>){
      const {me}=await context(actor), r=requests.find(x=>x.id===q.id);
      if(!r||!seesRequest(me,r)) throw fail(404,'NOT_FOUND','ไม่พบคำขอ');
      if(me.role==='STAFF'||r.by.id===me.userId) throw fail(403,'FORBIDDEN','ตอบคำขอของตนเองไม่ได้');
      if(r.status!=='OPEN') throw fail(409,'LOCKED','คำขอนี้ตอบแล้ว');
      const reply=text(q.reply,500,'ระบุคำตอบไม่เกิน 500 ตัวอักษร');
      Object.assign(r,{status:q.done?'DONE':'REJECTED',reply,decidedBy:who(me)});return {};
    },
    async decide(actor:Actor|null,q:Readonly<{type:string;id:string;approve:boolean;reason:string}>){
      const {me,roster}=await context(actor), book=await store.load(me,clock().date,clock().date), item=(await approvals(me,roster,book)).find(a=>a.type===q.type&&a.id===q.id);
      if(me.role==='STAFF') throw fail(403,'FORBIDDEN','ไม่มีสิทธิ์อนุมัติ');
      if(!item) throw fail(409,'NOT_PENDING','รายการนี้ถูกตัดสินแล้วหรือไม่มีอยู่');
      if(!item.allowed) throw fail(403,'SELF_APPROVAL','ไม่มีสิทธิ์อนุมัติ หรือเป็นรายการที่ตนเองส่ง');
      const reason=q.reason.trim();if(reason.length>500) throw fail(422,'REASON_TOO_LONG','เหตุผลยาวเกิน 500 ตัวอักษร');
      if(!q.approve&&!reason) throw fail(422,'REASON_REQUIRED','ระบุเหตุผลที่ไม่อนุมัติ');
      const status:Decision=q.approve?'APPROVED':'REJECTED', by=who(me);
      if(q.type==='rule'){
        const x=rules.find(r=>r.id===q.id)!;
        if(q.approve&&[...statements].some(([k,s])=>s.status==='APPROVED'&&k.slice(-7)>=x.month)) throw fail(409,'PERIOD_LOCKED','มียอดที่ล็อกแล้วในช่วงที่กติกานี้จะเริ่มใช้');
        Object.assign(x,{status,decidedBy:by});
      }else if(q.type==='promotion'){
        const p=promotions.find(x=>x.id===q.id)!;Object.assign(p,{status,decidedBy:by,version:p.version+1});
        const old=q.approve&&p.replaces?promotions.find(x=>x.id===p.replaces):undefined;if(old){old.status='ARCHIVED';old.version++;}
      }else if(q.type==='adjustment') Object.assign(adjustments.find(x=>x.id===q.id)!,{status,decidedBy:by});
      else{
        const x=book.corrections.find(y=>y.id===q.id)!;let reopened:Report|null=null;
        if(q.approve){
          const [then,day]=await Promise.all([store.load(me,x.date,x.date),options.schedule(x.date,x.date)]), old=reportFor(then,day,x.branchId,x.date);
          reopened={...old,status:'DRAFT',version:old.version+1,submittedBy:null,submittedAt:null,verifiedBy:null};
        }
        await store.decide(me,x,reopened,{type:q.approve?'report.correction.approve':'report.correction.reject',before:'รออนุมัติ',after:status,reason});
        return {};
      }
      record(me,'อนุมัติ',q.approve?'อนุมัติ':'ไม่อนุมัติ',item.title,'PENDING',status,reason);
      return {};
    },

    async settings(actor:Actor|null){
      const {me,roster}=await context(actor), admin=me.role==='ADMINISTRATOR';
      if(me.role==='STAFF') return {role:me.role,manage:false,admin:false};
      const month=clock().date.slice(0,7), audit=can(me,'audit.read');
      const [book,reportLog]=await Promise.all([store.load(me,plusDays(clock().date,-89),clock().date),audit?store.history(me,null,200):[]]);
      const history=[...log,...logView(roster,reportLog)].sort((a,b)=>b.at.localeCompare(a.at)||b.id-a.id).slice(0,200).map((l,i,all)=>({...l,id:all.length-i}));
      return {role:me.role,manage:can(me,'master.write'),admin,month,lists:structuredClone(lists),docNames:REPORT_DOCS,required:[...required],
        delegations:DELEGATIONS.map(d=>({id:d,on:delegated.has(d)})),branches:roster.branches,employees:roster.employees,
        activeRule:activeRule(month),rules:rules.map(r=>({id:r.id,version:r.version,month:r.month,status:r.status,by:r.by.name,reason:r.reason,decidedBy:r.decidedBy?.name??null})).reverse(),
        mapping:mapping.map(m=>({...m})),exports:can(me,'export')?exports.slice(-100).reverse().map(e=>({...e,by:e.by.name})):[],
        history:audit?history:null,feedback:admin?feedback.slice(-100).reverse().map(f=>({at:f.at,by:f.by.name,message:f.message})):[],
        health:{sales:sales.label,through:through(),reports:book.reports.size}};
    },
    async setList(actor:Actor|null,q:Readonly<{list:string;name:string;active:boolean}>){
      const {me}=await context(actor);need(me,'master.write');
      const key=LISTS.find(l=>l===q.list);if(!key) throw fail(422,'INVALID_LIST','ไม่พบหมวดนี้');
      const name=text(q.name,60,'ระบุชื่อไม่เกิน 60 ตัวอักษร'), old=lists[key].find(x=>x.name===name);
      if(old&&old.active===q.active) throw fail(409,'DUPLICATE','มีรายการนี้แล้ว');
      if(!old&&!q.active) throw fail(404,'NOT_FOUND','ไม่พบรายการ');
      if(old) old.active=q.active;else{room(lists[key]);lists[key].push({name,active:true});}
      record(me,'ตั้งค่า',old?(q.active?'เปิดใช้':'เก็บเข้าคลัง'):'เพิ่มรายการ',`${key} · ${name}`);return {};
    },
    async setRequired(actor:Actor|null,q:Readonly<{index:number;required:boolean}>){
      const {me}=await context(actor);need(me,'master.write');
      if(!Number.isSafeInteger(q.index)||!REPORT_DOCS[q.index]) throw fail(422,'INVALID_INPUT','ไม่พบเอกสาร');
      if(q.index===0) throw fail(422,'ALWAYS_REQUIRED','Daily Sale เป็นเอกสารบังคับเสมอ');
      required[q.index]=q.required;record(me,'ตั้งค่า','เอกสารบังคับ',REPORT_DOCS[q.index]!,'',q.required?'บังคับ':'ตามเงื่อนไข');return {};
    },
    async setDelegation(actor:Actor|null,q:Readonly<{id:string;on:boolean}>){
      const {me}=await context(actor);if(me.role!=='ADMINISTRATOR') throw fail(403,'FORBIDDEN','เฉพาะ Administrator มอบสิทธิ์ได้');
      if(!(DELEGATIONS as readonly string[]).includes(q.id)) throw fail(422,'INVALID_PERMISSION','ไม่พบสิทธิ์นี้');
      if(q.on) delegated.add(q.id);else delegated.delete(q.id);
      record(me,'สิทธิ์',q.on?'มอบสิทธิ์ Manager':'ถอนสิทธิ์ Manager',q.id);return {};
    },
    async setMapping(actor:Actor|null,q:Readonly<{kind:string;key:string;collectionId:string;remove?:string}>){
      const {me}=await context(actor);need(me,'master.write');
      if(q.remove){const i=mapping.findIndex(m=>m.id===q.remove);if(i<0) throw fail(404,'NOT_FOUND','ไม่พบกติกา');const [gone]=mapping.splice(i,1);record(me,'ตั้งค่า','ลบการจับคู่สินค้า',gone!.key,gone!.collectionId,'');return {};}
      const kind=(['exact','size2','nameColor'] as const).find(k=>k===q.kind), key=text(q.key,100,'ระบุ SKU หรือชื่อสินค้า').toUpperCase(), collectionId=text(q.collectionId,60,'ระบุ Collection');
      if(!kind) throw fail(422,'INVALID_KIND','เลือกวิธีจับคู่');
      if(kind==='size2'&&(!key.endsWith('**')||key.slice(0,-2).includes('*'))) throw fail(422,'INVALID_WILDCARD','แบบไซซ์ต้องลงท้ายด้วย ** เท่านั้น');
      if(mapping.some(m=>m.kind===kind&&m.key===key)) throw fail(409,'DUPLICATE','มีกติกานี้แล้ว');
      room(mapping);mapping.push({id:nextId('map'),kind,key,collectionId});record(me,'ตั้งค่า','เพิ่มการจับคู่สินค้า',key,'',collectionId);return {};
    },
    async testMapping(actor:Actor|null,q:Readonly<{sku:string;name:string}>){
      const {me}=await context(actor);if(me.role==='STAFF') throw fail(403,'FORBIDDEN','ไม่มีสิทธิ์');
      if(q.sku.length>100||q.name.length>200) throw fail(422,'INVALID_TEXT','ข้อความยาวเกินไป');
      return matchCollection(mapping,q.sku,q.name);
    },
    async proposeRules(actor:Actor|null,q:Readonly<{month:string;reason:string;data:RuleSet}>){
      const {me,roster}=await context(actor);need(me,'master.write');
      if(!isMonth(q.month)||q.month<clock().date.slice(0,7)) throw fail(422,'INVALID_MONTH','เริ่มใช้ย้อนหลังเดือนที่ผ่านมาไม่ได้');
      if(rules.some(r=>r.status==='PENDING')) throw fail(409,'ALREADY_PENDING','มีกติการออนุมัติอยู่แล้ว');
      checkRules(q.data,roster);const reason=text(q.reason,500,'ระบุเหตุผลไม่เกิน 500 ตัวอักษร');room(rules);
      const d=q.data;
      rules.push({id:nextId('rule'),version:rules.length+1,month:q.month,status:'PENDING',by:who(me),at:at(),reason,decidedBy:null,data:{standardMin:d.standardMin,daily:d.daily.map(({threshold,reward})=>({threshold,reward})),monthly:d.monthly.map(({threshold,reward})=>({threshold,reward})),monthlyMode:d.monthlyMode,
        incentive:{collection:d.incentive.collection.trim(),goalQty:d.incentive.goalQty,cashSatang:d.incentive.cashSatang,reward:d.incentive.reward.trim()},targets:Object.fromEntries(roster.branches.map(b=>[b.id,d.targets[b.id]!]))}});
      record(me,'ตั้งค่า','เสนอกติกาใหม่',`เริ่ม ${q.month}`,'','PENDING',reason);return {};
    },
    async sendFeedback(actor:Actor|null,q:Readonly<{message:string}>){
      const {me}=await context(actor);room(feedback);feedback.push({at:at(),by:who(me),message:text(q.message,1000,'ระบุข้อความไม่เกิน 1,000 ตัวอักษร')});return {};
    },

    async exportSheet(actor:Actor|null,q:Readonly<{kind:string;format:string;from:string;to:string;month:string;branchId:string;employeeId:string}>):Promise<Sheet>{
      const {me}=await context(actor), pay=q.kind==='earnings'||q.kind==='performance';need(me,pay?'earnings.export':'export');
      if(!['csv','xlsx'].includes(q.format)) throw fail(422,'INVALID_FORMAT','เลือก Excel หรือ CSV');
      let rows:Cell[][], scope:string;const branchName=(list:readonly {id:string;name:string}[],id:string)=>list.find(b=>b.id===id)?.name??'—';
      const note=['ข้อมูลจำลอง ไม่ใช่ข้อมูลจริง'];
      if(q.kind==='overview'){
        const o=await this.overview(actor,{from:q.from,to:q.to,...(q.branchId?{branchId:q.branchId}:{})});scope=`${q.from} ถึง ${q.to}`;
        rows=[['สาขา','Net Sales (THB)','Target (THB)'],...o.branches.map(b=>[b.name,o.through?baht(b.netSatang):null,b.targetSatang===null?null:baht(b.targetSatang)]),[],['วันที่','Net Sales (THB)'],...o.trend.map(t=>[t.date,t.netSatang===null?null:baht(t.netSatang)]),[],['สินค้า','Collection','QTY','Net Sales (THB)'],...o.products.map(p=>[p.product,p.collection,p.qty,baht(p.netSatang)])];
      }else if(q.kind==='promotions'){
        const p=await this.promotions(actor);scope='ทั้งหมด';rows=[['ชื่อ','ประเภท','รายละเอียด','สาขา','เริ่ม','จบ','สถานะ'],...p.items.map(x=>[x.name,x.type,x.detail,x.branchIds.map(id=>branchName(p.branches,id)).join(', '),x.from,x.to,x.phase??x.status])];
      }else if(pay){
        const e=await this.earnings(actor,{month:q.month,...(q.branchId?{branchId:q.branchId}:{}),...(q.employeeId?{employeeId:q.employeeId}:{})});scope=q.month;
        if(q.kind==='performance'){
          if(!e.performance) throw fail(403,'FORBIDDEN','ไม่มีสิทธิ์ดูผลงานรายบุคคล');
          rows=[['พนักงาน','Net Sales (THB)','QTY','Bills'],...e.performance.map(p=>[p.name,baht(p.netSatang),p.qty,p.bills])];
        }else rows=[['พนักงาน','รายวัน (THB)','รายเดือน (THB)','Incentive (THB)','ปรับยอด (THB)','รวม (THB)','OT (นาที)','วันรอยืนยัน','สถานะ'],...e.rows.map(r=>[r.name,baht(r.daily),baht(r.monthly),baht(r.incentive),baht(r.adjustment),baht(r.total),r.otMin,r.pendingDays,r.status])];
      }else if(q.kind==='exports'){scope='ทั้งหมด';rows=[['เวลา','ผู้ส่งออก','ข้อมูล','ชนิด','ขอบเขต','แถว'],...exports.map(x=>[x.at,x.by.name,x.kind,x.format,x.scope,x.rows])];}
      else throw fail(422,'INVALID_EXPORT','ไม่พบข้อมูลที่จะส่งออก');
      room(exports);exports.push({at:at(),by:who(me),kind:q.kind,format:q.format,scope,rows:rows.length-1});
      return {name:q.kind,rows:[note,[`ขอบเขต: ${scope}`],[`ส่งออกเมื่อ: ${at()}`],[],...rows]};
    }
  };

  function performanceOf(m:Awaited<ReturnType<typeof monthStatements>>,branchId:string|undefined,employeeId:string|undefined){
    const roster=m.roster!, pick=(list:readonly Order[])=>list.filter(o=>!branchId||o.branchId===branchId), before=pick(m.prev?.orders??[]);
    const figures=(list:readonly Order[],id:string|null)=>{const own=list.filter(o=>o.sellerId===id);return own.length?summary(own):null;};
    return [...roster.employees.filter(e=>!employeeId||e.id===employeeId).map(e=>({id:e.id as string|null,name:e.name})),...(employeeId?[]:[{id:null,name:'Unassigned'}])].map(p=>{
      const f=figures(pick(m.orders),p.id), old=figures(before,p.id), row=m.rows.find(r=>r.employeeId===p.id);
      return {id:p.id,name:p.name,netSatang:f?.netSatang??0,qty:f?.qty??0,bills:f?.bills??0,days:row?.days??null,minutes:row?.normalMin??null,mom:f&&old?.netSatang?f.netSatang!/old.netSatang-1:null};
    }).sort((a,b)=>Number(a.id===null)-Number(b.id===null)||b.netSatang-a.netSatang);
  }
}
export type Operations=ReturnType<typeof createOperations>;
