/** Where promotions, earnings rules and closing, private requests and settings live. The rules stay in service.ts;
 *  a store only loads, applies one change with its history entry, and refuses a change to something that moved on.
 *  People are identified by employee id. */
import type {Actor} from '../shared/core.ts';
import type {EarningsRow, RuleSet} from './earnings.ts';
import {ScheduleError} from '../schedule/service.ts';
import {reportConflict as conflict} from './report-store.ts';
import type {Decision, Who} from './report-store.ts';

export type PromotionFields=Readonly<{name:string;type:string;detail:string;branchIds:readonly string[];from:string;to:string}>;
export type Promotion=PromotionFields&Readonly<{id:string;status:'DRAFT'|Decision|'ARCHIVED';version:number;by:Who;decidedBy:Who|null;replaces:string|null}>;
export type RuleVersion=Readonly<{id:string;version:number;month:string;data:RuleSet;status:Decision;by:Who;at:string;reason:string;decidedBy:Who|null}>;
export type Adjustment=Readonly<{id:string;employeeId:string;month:string;satang:number;reason:string;by:Who;at:string;status:Decision;decidedBy:Who|null}>;
export type Statement=Readonly<{employeeId:string;month:string;status:'REVIEWED'|'APPROVED';reviewedBy:Who;approvedBy:Who|null;fingerprint:string;row:EarningsRow;adjustments:readonly string[]}>;
export const REQUEST_KINDS=['WORK','PAY','LEAVE','CONFIDENTIAL'] as const;
export type PrivateRequest=Readonly<{id:string;kind:typeof REQUEST_KINDS[number];message:string;employeeId:string;by:Who;at:string;status:'OPEN'|'DONE'|'REJECTED';reply:string;decidedBy:Who|null}>;
export type Mapping=Readonly<{id:string;kind:'exact'|'size2'|'nameColor';key:string;collectionId:string}>;
export const LISTS=['tags','promotionTypes'] as const;
export type ListKey=typeof LISTS[number];
export type ExportRow=Readonly<{at:string;by:Who;kind:string;format:string;scope:string;rows:number}>;
/** What this person may see, oldest first. */
export type OpsBook=Readonly<{promotions:readonly Promotion[];rules:readonly RuleVersion[];adjustments:readonly Adjustment[];statements:readonly Statement[];requests:readonly PrivateRequest[];
  feedback:readonly Readonly<{at:string;by:Who;message:string}>[];exports:readonly ExportRow[];mapping:readonly Mapping[];lists:Readonly<Record<ListKey,readonly Readonly<{name:string;active:boolean}>[]>>;required:readonly boolean[];delegated:readonly string[]}>;

/** Area and action as shown in the history. */
export const OPS_EVENTS={
  'promotion.create':['โปรโมชั่น','สร้าง Draft'],'promotion.revise':['โปรโมชั่น','สร้างฉบับแก้ไข'],'promotion.edit':['โปรโมชั่น','แก้ Draft'],'promotion.submit':['โปรโมชั่น','ส่งอนุมัติ'],'promotion.archive':['โปรโมชั่น','เก็บเข้าคลัง'],
  'earnings.review':['รายได้','ยืนยันตรวจยอด'],'earnings.approve':['รายได้','อนุมัติและล็อกยอด'],'earnings.adjust':['รายได้','ขอปรับยอด'],
  'approval.approve':['อนุมัติ','อนุมัติ'],'approval.reject':['อนุมัติ','ไม่อนุมัติ'],
  'settings.list.add':['ตั้งค่า','เพิ่มรายการ'],'settings.list.on':['ตั้งค่า','เปิดใช้'],'settings.list.off':['ตั้งค่า','เก็บเข้าคลัง'],'settings.document':['ตั้งค่า','เอกสารบังคับ'],
  'settings.mapping.add':['ตั้งค่า','เพิ่มการจับคู่สินค้า'],'settings.mapping.remove':['ตั้งค่า','ลบการจับคู่สินค้า'],'settings.rule.propose':['ตั้งค่า','เสนอกติกาใหม่'],
  'access.grant':['สิทธิ์','มอบสิทธิ์ Manager'],'access.revoke':['สิทธิ์','ถอนสิทธิ์ Manager']
} as const;
export type OpsEvent=Readonly<{type:keyof typeof OPS_EVENTS;label:string;before?:string;after?:string;reason?:string}>;
export type OpsLog=Required<OpsEvent>&Readonly<{at:string;actor:string}>;

/** `version` is the version the person was looking at. */
export type OpsChange=
  |Readonly<{op:'promotion.create';fields:PromotionFields;replaces:string|null}>
  |Readonly<{op:'promotion.edit';id:string;version:number;fields:PromotionFields}>
  |Readonly<{op:'promotion.move';id:string;version:number;status:Promotion['status'];archive?:Readonly<{id:string;version:number}>}>
  |Readonly<{op:'rule.create';month:string;reason:string;data:RuleSet}>
  |Readonly<{op:'rule.decide'|'adjustment.decide';id:string;status:'APPROVED'|'REJECTED'}>
  |Readonly<{op:'adjustment.create';employeeId:string;month:string;satang:number;reason:string}>
  |Readonly<{op:'statement.review';employeeId:string;month:string;fingerprint:string;row:EarningsRow;adjustments:readonly string[]}>
  |Readonly<{op:'statement.approve';employeeId:string;month:string;fingerprint:string}>
  |Readonly<{op:'request.create';kind:PrivateRequest['kind'];message:string}>
  |Readonly<{op:'request.answer';id:string;status:'DONE'|'REJECTED';reply:string}>
  |Readonly<{op:'feedback';message:string}>
  |Readonly<{op:'export';kind:string;format:string;scope:string;rows:number}>
  |Readonly<{op:'list';list:ListKey;name:string;active:boolean}>
  |Readonly<{op:'required';index:number;required:boolean}>
  |Readonly<{op:'delegation';id:string;on:boolean}>
  |Readonly<{op:'mapping.add';kind:Mapping['kind'];key:string;collectionId:string}>
  |Readonly<{op:'mapping.remove';id:string}>;
export type OpsStore=Readonly<{
  /** `branchIds` lets the memory demo place its examples; a database ignores it. */
  load(actor:Actor,branchIds:readonly string[]):Promise<OpsBook>;
  /** The change and its history entry, together or not at all. Private requests and feedback pass null: they never reach the shared history. Returns the id of a new promotion, else ''. */
  apply(actor:Actor,change:OpsChange,event:OpsEvent|null):Promise<string>;
  /** Newest first. */
  history(actor:Actor,limit:number):Promise<readonly OpsLog[]>;
}>;

type Mutable<T>={-readonly [K in keyof T]:T[K]};
export type MemorySeed=Readonly<{promotions:readonly PromotionFields[];rule:RuleSet;mapping:readonly Omit<Mapping,'id'>[]}>;
export function memoryOps(nameOf:(a:Actor)=>string,now:()=>Date,seed:(branchIds:readonly string[])=>MemorySeed):OpsStore{
  let seq=0, seeded=false;
  const nextId=(p:string)=>`${p}-${++seq}`, at=()=>now().toISOString();
  const promotions:Mutable<Promotion>[]=[], rules:Mutable<RuleVersion>[]=[], adjustments:Mutable<Adjustment>[]=[], requests:Mutable<PrivateRequest>[]=[], mapping:Mapping[]=[], log:OpsLog[]=[];
  const feedback:{at:string;by:Who;message:string}[]=[], exports:ExportRow[]=[], statements=new Map<string,Statement>();
  const lists:Record<ListKey,{name:string;active:boolean}[]>={tags:['ฝนตกหนัก','อากาศร้อน','กรุ๊ปทัวร์','งาน Event','ลูกค้าน้อย','ลูกค้าเยอะ','สินค้าขาดไซซ์','ลูกค้าสนใจโปรโมชั่น','ปัจจัยจากห้าง','อื่น ๆ'].map(name=>({name,active:true})),
    promotionTypes:['Percentage','Fixed price','Bundle','BOGO'].map(name=>({name,active:true}))};
  const required=[true,false,false,false,false,false], delegated=new Set<string>(['report.read','report.write','report.review','document.read','document.review','promotion.write']);
  function push<T>(list:T[],item:T){if(list.length>=1000) throw new ScheduleError(429,'FULL','มีรายการมากเกินไปสำหรับข้อมูลทดลอง');list.push(item);}
  const pick=<T extends {id:string}>(list:T[],id:string,ok:(x:T)=>boolean)=>{const x=list.find(y=>y.id===id);if(!x||!ok(x)) throw conflict();return x;};
  function run(a:Actor,c:OpsChange):string{
    const by:Who={id:a.employeeId,name:nameOf(a)};
    switch(c.op){
      case 'promotion.create':{const id=nextId('promo');push(promotions,{...c.fields,id,status:'DRAFT',version:1,by,decidedBy:null,replaces:c.replaces});return id;}
      case 'promotion.edit':{const p=pick(promotions,c.id,x=>x.version===c.version);Object.assign(p,c.fields,{status:'DRAFT',version:p.version+1,by,decidedBy:null});return '';}
      case 'promotion.move':{
        const p=pick(promotions,c.id,x=>x.version===c.version), old=c.archive?pick(promotions,c.archive.id,x=>x.version===c.archive!.version):null;
        Object.assign(p,{status:c.status,version:p.version+1,...(c.status==='APPROVED'||c.status==='REJECTED'?{decidedBy:by}:{})});
        if(old) Object.assign(old,{status:'ARCHIVED',version:old.version+1});return '';
      }
      case 'rule.create': push(rules,{id:nextId('rule'),version:rules.length+1,month:c.month,status:'PENDING',by,at:at(),reason:c.reason,decidedBy:null,data:c.data});return '';
      case 'rule.decide': Object.assign(pick(rules,c.id,x=>x.status==='PENDING'),{status:c.status,decidedBy:by});return '';
      case 'adjustment.create': push(adjustments,{id:nextId('adj'),employeeId:c.employeeId,month:c.month,satang:c.satang,reason:c.reason,by,at:at(),status:'PENDING',decidedBy:null});return '';
      case 'adjustment.decide': Object.assign(pick(adjustments,c.id,x=>x.status==='PENDING'),{status:c.status,decidedBy:by});return '';
      case 'statement.review':{
        const key=`${c.employeeId}|${c.month}`;if(statements.get(key)?.status==='APPROVED') throw conflict();
        statements.set(key,{employeeId:c.employeeId,month:c.month,status:'REVIEWED',reviewedBy:by,approvedBy:null,row:c.row,fingerprint:c.fingerprint,adjustments:c.adjustments});return '';
      }
      case 'statement.approve':{
        const key=`${c.employeeId}|${c.month}`, s=statements.get(key);if(s?.status!=='REVIEWED'||s.fingerprint!==c.fingerprint) throw conflict();
        statements.set(key,{...s,status:'APPROVED',approvedBy:by});return '';
      }
      case 'request.create': push(requests,{id:nextId('req'),kind:c.kind,message:c.message,employeeId:a.employeeId,by,at:at(),status:'OPEN',reply:'',decidedBy:null});return '';
      case 'request.answer': Object.assign(pick(requests,c.id,x=>x.status==='OPEN'),{status:c.status,reply:c.reply,decidedBy:by});return '';
      case 'feedback': push(feedback,{at:at(),by,message:c.message});return '';
      case 'export': push(exports,{at:at(),by,kind:c.kind,format:c.format,scope:c.scope,rows:c.rows});return '';
      case 'list':{const old=lists[c.list].find(x=>x.name===c.name);if(old) old.active=c.active;else push(lists[c.list],{name:c.name,active:c.active});return '';}
      case 'required': required[c.index]=c.required;return '';
      case 'delegation': if(c.on) delegated.add(c.id);else delegated.delete(c.id);return '';
      case 'mapping.add': push(mapping,{id:nextId('map'),kind:c.kind,key:c.key,collectionId:c.collectionId});return '';
      case 'mapping.remove':{const i=mapping.findIndex(m=>m.id===c.id);if(i<0) throw conflict();mapping.splice(i,1);return '';}
    }
  }
  return {
    async load(_a,branchIds){
      if(!seeded){
        seeded=true;const s=seed(branchIds), by:Who={id:'seed-manager',name:'ข้อมูลเริ่มต้น'}, decidedBy:Who={id:'seed-admin',name:'ข้อมูลเริ่มต้น'};
        rules.push({id:nextId('rule'),version:1,month:'2020-01',status:'APPROVED',by,decidedBy,at:at(),reason:'กติกาตัวอย่าง ไม่ใช่อัตราจริง',data:s.rule});
        for(const p of s.promotions) promotions.push({...p,id:nextId('promo'),status:'APPROVED',version:1,by,decidedBy,replaces:null});
        for(const m of s.mapping) mapping.push({...m,id:nextId('map')});
      }
      return structuredClone({promotions,rules,adjustments,statements:[...statements.values()],requests,feedback,exports,mapping,lists,required,delegated:[...delegated]});
    },
    async apply(a,change,event){
      const id=run(a,change);
      if(event) log.push(Object.freeze({type:event.type,label:event.label,before:event.before??'',after:event.after??'',reason:event.reason??'',at:at(),actor:nameOf(a)}));
      return id;
    },
    async history(_a,limit){return log.slice(-limit).reverse();}
  };
}
