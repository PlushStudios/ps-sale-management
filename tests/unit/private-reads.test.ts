import test from 'node:test';
import assert from 'node:assert/strict';
import type {SessionResult} from '../../packages/auth/session-boundary.ts';
import {createPrivateReads} from '../../packages/database/private-reads.ts';
const c='30000000-0000-0000-0000-000000000001',e='30000000-0000-0000-0000-000000000011',peer='30000000-0000-0000-0000-000000000012';
const s:Extract<SessionResult,{ok:true}>={ok:true,subject:'test-identity',recentReauthentication:false,actor:{companyId:c,userId:'test-identity',employeeId:e,role:'STAFF',active:true,grants:[],assignedBranches:[]}};
const range={from:'2026-01-01',to:'2026-01-31'};
function fake(opts:{safe?:boolean;badContext?:boolean;failRead?:boolean;failRollback?:boolean}={}){
 const calls:{sql:string;params?:unknown[]}[]=[];let released:boolean|undefined;
 const client={async query(sql:string,params?:unknown[]){
  calls.push({sql,params});
  if(sql.includes('FROM pg_roles'))return {rows:[{safe:opts.safe!==false}]};
  if(sql.includes('FROM ps.actor_context()'))return {rows:[{company_id:c,employee_id:e,app_role:opts.badContext?'MANAGER':'STAFF'}]};
  if(sql.startsWith('SELECT id,business_date')){if(opts.failRead)throw new Error('DB_READ_FAILED');return {rows:[{id:'task'}]};}
  if(sql.startsWith('SELECT DISTINCT ON'))return {rows:[{estimate_status:'ESTIMATE'}]};
  if(sql==='ROLLBACK'&&opts.failRollback)throw new Error('ROLLBACK_FAILED');
  return {rows:[]};
 },release(discard?:boolean){released=discard;}};
 // Structural fake for transaction tests only, not a production driver.
 const api=createPrivateReads({connect:async()=>client} as unknown as Parameters<typeof createPrivateReads>[0]);
 return {api,calls,get released(){return released;}};
}
test('workspace query refuses peer lookup before database connection',async()=>{const f=fake();await assert.rejects(f.api.workspace(s,peer,range),/FORBIDDEN/);assert.equal(f.calls.length,0);});
test('workspace returns minimum task and estimate data in one transaction, context parameterized and released',async()=>{const f=fake();assert.deepEqual(await f.api.workspace(s,e,range),{tasks:[{id:'task'}],estimates:[{estimate_status:'ESTIMATE'}]});assert.equal(f.calls[0].sql,'BEGIN READ ONLY');assert.ok(f.calls.some(x=>x.sql==='SET LOCAL ROLE ps_app_runtime'));assert.deepEqual(f.calls.find(x=>x.sql.includes('set_config'))?.params,[s.subject]);assert.equal(f.calls.at(-1)?.sql,'COMMIT');assert.equal(f.released,false);});
test('owner/elevated login denied before role switch and query',async()=>{const f=fake({safe:false});await assert.rejects(f.api.workspace(s,e,range),/UNSAFE_DATABASE_LOGIN/);assert.ok(!f.calls.some(x=>x.sql.includes('SET LOCAL ROLE')));assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');});
test('identity drift denied before retrieving private data',async()=>{const f=fake({badContext:true});await assert.rejects(f.api.workspace(s,e,range),/SESSION_CONTEXT_CHANGED/);assert.ok(!f.calls.some(x=>x.sql.includes('FROM ps.workspace_task')));});
test('transaction failures rollback; failed rollback destroys connection',async()=>{const f=fake({failRead:true,failRollback:true});await assert.rejects(f.api.workspace(s,e,range),/DB_READ_FAILED/);assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');assert.equal(f.released,true);});
test('invalid date range and SQL injection-like branch ID rejected before query',async()=>{const f=fake();await assert.rejects(f.api.teamSchedule(s,{from:'2026-01-01',to:'2026-05-01'}),/INVALID_RANGE/);await assert.rejects(f.api.teamSchedule(s,range,"' OR true --"),/INVALID_BRANCH/);assert.equal(f.calls.length,0);});
