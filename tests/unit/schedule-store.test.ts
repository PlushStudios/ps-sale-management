// Transaction behaviour with a structural fake. The SQL itself needs a real Postgres with migrations 0001-0005 and the demo seed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ScheduleError} from '../../packages/schedule/service.ts';
import {DEMO_IDS, neonBackend, neonPool} from '../../apps/api/demo/neon.ts';

const branch='d0000000-0000-4000-8000-000000000011', date='2026-12-24';
const segment={branchId:branch,start:'10:00',end:'19:00',breakMin:60,otMin:0,assignment:'Store' as const};
function fake(opts:{safe?:boolean;role?:string;failOn?:string;code?:string;rowCount?:number;version?:number}={}){
  const calls:{sql:string;params?:unknown[]}[]=[];
  const client={async query(sql:string,params?:unknown[]){
    calls.push({sql,params});
    if(opts.failOn&&sql.startsWith(opts.failOn)) throw Object.assign(new Error('secret detail'),{code:opts.code});
    const rows=sql.includes('FROM pg_roles')?[{safe:opts.safe!==false}]
      :sql.includes('ps.actor_context()')?[{company_id:DEMO_IDS.company,employee_id:DEMO_IDS.manager,app_role:opts.role??'MANAGER'}]
      :sql.includes('FROM ps.employee')?[{id:DEMO_IDS.staffA,display_name:'Demo A',active:true},{id:DEMO_IDS.manager,display_name:'Demo Manager',active:true}]
      :sql.includes('FROM ps.branch')?[{id:branch,name:'Central World 5FL',active_to:null}]
      :sql.includes('FROM ps.schedule_day d')&&opts.version?[{employee_id:DEMO_IDS.staffA,date,kind:'PLANNED',status:'Day off',review:null,version:opts.version,recorded_by:DEMO_IDS.manager,verified_by:null,leave_type:null,private_reason:null}]:[];
    return {rows,rowCount:opts.rowCount??1};
  },release(){}};
  const {service,personas}=neonBackend({connect:async()=>client} as never,()=>new Date('2026-12-23T03:00:00Z'));
  return {service,actor:personas.manager!.actor,calls,ran:(start:string)=>calls.findIndex(c=>c.sql.startsWith(start))};
}
const input={employeeId:DEMO_IDS.staffA,date,kind:'PLANNED' as const,status:'WD' as const,segments:[segment],reason:'x',expectedVersion:0};
const status=(n:number)=>(e:unknown)=>e instanceof ScheduleError&&e.status===n&&!e.message.includes('secret');

test('Neon: a save runs as the restricted role and the server-side person, day before shifts before history',async()=>{
  const f=fake();await f.service.save(f.actor,input);
  const order=['BEGIN','SET LOCAL ROLE ps_app_runtime',"SELECT set_config('ps.auth_subject'",'INSERT INTO ps.schedule_day','INSERT INTO ps.schedule_segment','INSERT INTO ps.audit_event','COMMIT'].map(f.ran);
  assert.ok(order.every((n,i)=>n>=0&&(i===0||n>order[i-1]!)),String(order));
  assert.deepEqual(f.calls[order[2]!]!.params,['demo-manager']);
});
test('Neon: a stale write, a lost update and a database refusal roll back with a safe message',async()=>{
  const stale=fake({version:2});await assert.rejects(stale.service.save(stale.actor,input),status(409));assert.equal(stale.ran('UPDATE'),-1);
  const lost=fake({version:2,rowCount:0});await assert.rejects(lost.service.save(lost.actor,{...input,expectedVersion:2}),status(409));assert.equal(lost.calls.at(-1)!.sql,'ROLLBACK');
  for(const [code,expected] of [['23505',409],['40001',409],['42501',403],['23P01',422]] as const){
    const f=fake({failOn:'INSERT INTO ps.schedule_day',code});await assert.rejects(f.service.save(f.actor,input),status(expected));assert.equal(f.calls.at(-1)!.sql,'ROLLBACK');
  }
});
test('Neon: owner login, changed identity and anonymous requests read nothing',async()=>{
  const owner=fake({safe:false});await assert.rejects(owner.service.schedule(owner.actor,date,date),/UNSAFE_DATABASE_LOGIN/);
  const changed=fake({role:'STAFF'});await assert.rejects(changed.service.schedule(changed.actor,date,date),/SESSION_CONTEXT_CHANGED/);
  const anonymous=fake();await assert.rejects(anonymous.service.schedule(null,date,date),status(401));
  assert.equal(anonymous.calls.length,0);for(const f of [owner,changed]) assert.ok(!f.calls.some(c=>c.sql.includes('FROM ps.employee')));
});
test('Neon: managers are named in history but not listed as rostered staff; incomplete settings give no pool',async()=>{
  const f=fake();assert.deepEqual((await f.service.schedule(f.actor,date,date)).employees.map(e=>e.name),['Demo A']);
  assert.equal(neonPool({PGHOST:'example.invalid',PGDATABASE:'x',PGUSER:'x'}),null);
});
