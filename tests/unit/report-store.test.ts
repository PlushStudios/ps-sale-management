// Transaction behaviour with a structural fake. The SQL itself is checked by tests/integration/0006_report_db_test.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ScheduleError} from '../../packages/schedule/service.ts';
import {createNeonReports} from '../../packages/database/report-store.ts';
import {memoryReports} from '../../packages/operations/report-store.ts';
import type {Correction, Report} from '../../packages/operations/report-store.ts';
import {DEMO_IDS} from '../../apps/api/demo/neon.ts';
import type {Actor} from '../../packages/shared/core.ts';

const manager:Actor={companyId:DEMO_IDS.company,userId:'demo-manager',employeeId:DEMO_IDS.manager,role:'MANAGER',active:true,grants:[],assignedBranches:[]};
const branchId='d0000000-0000-4000-8000-000000000011', date='2026-12-22';
const report=(status:Report['status'],version:number):Report=>({branchId,date,docs:Array.from({length:6},()=>({status:'MISSING' as const,files:0,reason:''})),amounts:{Cash:100,Card:null,QR:null,Alipay:null,WeChat:null},traffic:{passer:3,visitor:2,buyer:1},nations:[],tags:[],note:'',status,version,submittedBy:null,submittedAt:null,verifiedBy:null});
const event={type:'report.draft.save' as const,before:'',after:'',reason:''};
const correction:Correction={id:'fix',branchId,date,reason:'x',files:0,by:{id:DEMO_IDS.staffA,name:'Demo A'},at:'',status:'PENDING'};
function fake(opts:{failOn?:string;code?:string;missing?:string}={}){
  const calls:string[]=[];
  const client={async query(sql:string){
    calls.push(sql);
    if(opts.failOn&&sql.startsWith(opts.failOn)) throw Object.assign(new Error('secret detail'),{code:opts.code});
    if(opts.missing&&sql.startsWith(opts.missing)) return {rows:[],rowCount:0};
    const rows=sql.includes('FROM pg_roles')?[{safe:true}]:sql.includes('ps.actor_context()')?[{company_id:manager.companyId,employee_id:manager.employeeId,app_role:'MANAGER'}]:sql.includes('RETURNING id')?[{id:'r1'}]:[];
    return {rows,rowCount:1};
  },release(){}};
  return {store:createNeonReports({connect:async()=>client} as never),calls,ran:(start:string)=>calls.findIndex(c=>c.startsWith(start))};
}
const status=(n:number)=>(e:unknown)=>e instanceof ScheduleError&&e.status===n&&!e.message.includes('secret');

test('Neon reports: a save writes status, contents and history in one transaction as the restricted role',async()=>{
  const f=fake();await f.store.put(manager,report('DRAFT',1),event);
  const order=['BEGIN','SET LOCAL ROLE ps_app_runtime','INSERT INTO ps.report(','INSERT INTO ps.report_revision(','INSERT INTO ps.audit_event(','COMMIT'].map(f.ran);
  assert.ok(order.every((n,i)=>n>=0&&(i===0||n>order[i-1]!)),String(order));
  const verified=fake();await verified.store.put(manager,report('VERIFIED',3),{...event,type:'report.verify'});
  assert.ok(verified.ran('UPDATE ps.report ')>0);assert.equal(verified.ran('INSERT INTO ps.report_revision'),-1);
});
test('Neon reports: a lost update, a decided request and a database refusal roll back with a safe message',async()=>{
  const lost=fake({missing:'UPDATE ps.report '});await assert.rejects(lost.store.put(manager,report('DRAFT',2),event),status(409));assert.equal(lost.calls.at(-1),'ROLLBACK');
  const decided=fake({missing:'UPDATE ps.report_correction'});await assert.rejects(decided.store.decide(manager,correction,report('DRAFT',3),{...event,type:'report.correction.approve'}),status(409));assert.equal(decided.ran('UPDATE ps.report '),-1);
  for(const [code,expected] of [['23505',409],['42501',403],['23514',422]] as const){
    const f=fake({failOn:'INSERT INTO ps.report(',code});await assert.rejects(f.store.put(manager,report('DRAFT',1),event),status(expected));assert.equal(f.calls.at(-1),'ROLLBACK');
  }
});
test('Memory reports follow the same version rule, and a failed approval leaves the request open',async()=>{
  const store=memoryReports(()=>'M',()=>new Date('2026-12-23T03:00:00Z'));
  await store.put(manager,report('SUBMITTED',1),event);
  await assert.rejects(store.put(manager,report('DRAFT',1),event),status(409));
  await store.request(manager,{branchId,date,reason:'x',files:0},{...event,type:'report.correction.request'});
  const [open]=(await store.load(manager,date,date)).corrections;
  await assert.rejects(store.decide(manager,open!,report('DRAFT',9),{...event,type:'report.correction.approve'}),status(409));
  assert.equal((await store.load(manager,date,date)).corrections[0]!.status,'PENDING');
  assert.equal((await store.history(manager,{branchId,date},50)).length,2);
});
