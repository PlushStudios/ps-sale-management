// Transaction behaviour with a structural fake. The SQL itself is checked by tests/integration/0007_operations_db_test.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ScheduleError} from '../../packages/schedule/service.ts';
import {createNeonOps} from '../../packages/database/ops-store.ts';
import {DEMO_IDS} from '../../apps/api/demo/neon.ts';
import type {Actor} from '../../packages/shared/core.ts';

const manager:Actor={companyId:DEMO_IDS.company,userId:'demo-manager',employeeId:DEMO_IDS.manager,role:'MANAGER',active:true,grants:[],assignedBranches:[]};
function fake(opts:{failOn?:string;code?:string;missing?:string}={}){
  const calls:string[]=[], values:unknown[]=[];
  const client={async query(sql:string,params:readonly unknown[]=[]){
    calls.push(sql);values.push(...params);
    if(opts.failOn&&sql.startsWith(opts.failOn)) throw Object.assign(new Error('secret detail'),{code:opts.code});
    if(opts.missing&&sql.startsWith(opts.missing)) return {rows:[],rowCount:0};
    const rows=sql.includes('FROM pg_roles')?[{safe:true}]:sql.includes('ps.actor_context()')?[{company_id:manager.companyId,employee_id:manager.employeeId,app_role:'MANAGER'}]:sql.includes('RETURNING id')?[{id:'p1'}]:[];
    return {rows,rowCount:1};
  },release(){}};
  return {store:createNeonOps({connect:async()=>client} as never),calls,values,ran:(start:string)=>calls.findIndex(c=>c.startsWith(start))};
}
const status=(n:number)=>(e:unknown)=>e instanceof ScheduleError&&e.status===n&&!e.message.includes('secret');
const move={op:'promotion.move',id:'p2',version:2,status:'APPROVED',archive:{id:'p1',version:3}} as const, approve={type:'approval.approve',label:'x'} as const;

test('Neon operations: a change and its history entry share one transaction as the restricted role',async()=>{
  const f=fake(), id=await f.store.apply(manager,{op:'promotion.create',fields:{name:"x'; --",type:'BOGO',detail:'d',branchIds:['b'],from:'2026-12-01',to:'2026-12-02'},replaces:null},{type:'promotion.create',label:'x'});
  assert.equal(id,'p1');
  const order=['BEGIN','SET LOCAL ROLE ps_app_runtime','INSERT INTO ps.promotion(','INSERT INTO ps.audit_event(','COMMIT'].map(f.ran);
  assert.ok(order.every((n,i)=>n>=0&&(i===0||n>order[i-1]!)),String(order));
  assert.ok(f.values.includes("x'; --")&&!f.calls.some(c=>c.includes("x';")));
});
test('Neon operations: a private request never reaches the shared history',async()=>{
  const f=fake();await f.store.apply(manager,{op:'request.create',kind:'CONFIDENTIAL',message:'x'},null);
  assert.ok(f.ran('INSERT INTO ps.private_request')>0);assert.equal(f.ran('INSERT INTO ps.audit_event'),-1);
});
test('Neon operations: a lost update and a database refusal roll back with a safe message',async()=>{
  const lost=fake({missing:'UPDATE ps.promotion'});await assert.rejects(lost.store.apply(manager,move,approve),status(409));
  assert.equal(lost.calls.at(-1),'ROLLBACK');assert.equal(lost.ran('INSERT INTO ps.audit_event'),-1);
  for(const [code,expected] of [['23505',409],['42501',403],['23514',422]] as const){
    const f=fake({failOn:'UPDATE ps.promotion',code});await assert.rejects(f.store.apply(manager,move,approve),status(expected));assert.equal(f.calls.at(-1),'ROLLBACK');
  }
});
