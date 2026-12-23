import test from 'node:test';
import assert from 'node:assert/strict';
import {actualRows, summarize} from '../../apps/web/src/lib/actual.ts';
import type {ActualMode} from '../../apps/web/src/lib/actual.ts';
import {createScheduleService, emptyStore} from '../../packages/schedule/service.ts';
import type {SaveDay} from '../../packages/schedule/service.ts';
import type {Actor} from '../../packages/shared/core.ts';

const actor=(role:Actor['role'],id:string):Actor=>({companyId:'c',userId:'u-'+id,employeeId:id,role,active:true,grants:[],assignedBranches:[]});
const manager=actor('MANAGER','m'), admin=actor('ADMINISTRATOR','x');
const seg=(branchId:string,start:string,end:string,breakMin:number,otMin:number)=>({branchId,start,end,breakMin,otMin,assignment:'Store' as const});
function setup(){
  const store=emptyStore('c');
  store.branches.push({id:'one',name:'One'},{id:'two',name:'Two'});
  store.employees.push({id:'a',name:'A',active:true},{id:'b',name:'B',active:true});
  const service=createScheduleService(store,()=>new Date('2026-12-23T03:00:00Z'));
  const save=(employeeId:string,date:string,kind:SaveDay['kind'],segments:SaveDay['segments'])=>service.save(manager,{employeeId,date,kind,status:'WD',segments,expectedVersion:0});
  save('a','2026-12-21','PLANNED',[seg('one','10:00','19:00',60,0)]);
  save('a','2026-12-21','ACTUAL',[seg('one','10:00','14:00',0,0),seg('two','14:00','21:00',60,90)]);
  save('b','2026-12-21','ACTUAL',[seg('one','10:00','19:00',60,0)]);
  save('b','2026-12-22','ACTUAL',[seg('one','10:00','20:00',60,60)]);
  save('b','2026-12-24','PLANNED',[seg('one','10:00','20:00',60,60)]);
  save('a','2026-12-22','PLANNED',[seg('one','10:00','20:00',60,60)]);
  const rows=(mode:ActualMode,branch='',employee='')=>actualRows(service.schedule(admin,'2026-12-21','2026-12-27'),{mode,today:'2026-12-23',branch,employee});
  return {service,rows};
}
test('OT lists only recorded shifts with OT; planned OT is never counted',()=>{
  const {rows}=setup(), ot=rows('OT');
  assert.deepEqual(ot.map(r=>[r.date,r.person.id,r.totals.ot]),[['2026-12-21','a',90],['2026-12-22','b',60]]);
  assert.deepEqual(ot[0]!.worked.map(s=>s.branchId),['two']);
  const s=summarize(ot);
  assert.deepEqual([s.ot,s.people,s.pending],[150,2,2]);
});
test('OT total always equals the OT total on Actual Hours for the same filters',()=>{
  const {rows}=setup();
  for(const branch of ['','one','two']) for(const employee of ['','a','b'])
    assert.equal(summarize(rows('OT',branch,employee)).ot,summarize(rows('Actual Hours',branch,employee)).ot,`${branch}/${employee}`);
});
test('A branch filter counts only hours worked in that branch on split days',()=>{
  const {rows}=setup();
  const a=(branch:string)=>rows('Actual Hours',branch,'a').find(r=>r.date==='2026-12-21')!.totals;
  assert.deepEqual([a('one').normal,a('two').normal,a('').normal],[240,270,510]);
  assert.deepEqual([a('one').ot,a('two').ot],[0,90]);
  assert.equal(rows('OT','one').some(r=>r.person.id==='a'),false);
});
test('Assignment uses actual time once recorded, else the plan, including future days',()=>{
  const {rows}=setup(), all=rows('Assignment');
  assert.deepEqual(all.map(r=>[r.date,r.person.id,!!r.actual,(r.actual?r.worked:r.planned).map(s=>s.branchId).join()]),[
    ['2026-12-21','a',true,'one,two'],['2026-12-21','b',true,'one'],['2026-12-22','a',false,'one'],['2026-12-22','b',true,'one'],['2026-12-24','b',false,'one']]);
  assert.deepEqual([all.length,summarize(all).recorded,summarize(all).pending],[5,3,3]);
  // Worked in "two" although planned in "one": only the worked branch counts.
  assert.deepEqual(rows('Assignment','two').map(r=>[r.person.id,r.worked.map(s=>s.branchId).join()]),[['a','two']]);
});
test('Assignment shows a planned day off without a branch, hides it under a branch filter, and never exposes a peer leave type',()=>{
  const {service}=setup();
  service.save(manager,{employeeId:'a',date:'2026-12-25',kind:'PLANNED',status:'Sick Leave',segments:[],privateReason:'secret',expectedVersion:0});
  const data=service.schedule(actor('STAFF','b'),'2026-12-25','2026-12-25');
  const list=(branch:string)=>actualRows(data,{mode:'Assignment',today:'2026-12-23',branch,employee:''});
  assert.equal(list('').length,1);
  assert.equal(list('')[0]!.plan!.status,'LEAVE');
  assert.equal(JSON.stringify(list('')).includes('secret'),false);
  assert.equal(list('one').length,0);
});
test('Verifying a record removes it from pending on the OT tab',()=>{
  const {service,rows}=setup();
  service.verify(admin,{employeeId:'b',date:'2026-12-22',expectedVersion:1});
  const s=summarize(rows('OT'));
  assert.deepEqual([s.pending,s.verified],[1,1]);
});
