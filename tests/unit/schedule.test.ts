import test from 'node:test';
import assert from 'node:assert/strict';
import type {Actor} from '../../packages/shared/core.ts';
import {isNonWorking, staffing, totals, validateDay} from '../../packages/schedule/rules.ts';
import type {Segment} from '../../packages/schedule/rules.ts';
import {ScheduleError, createScheduleService, emptyStore} from '../../packages/schedule/service.ts';
import type {SaveDay} from '../../packages/schedule/service.ts';

const D='2026-12-05';
const seg=(start:string,end:string,over:Partial<Segment>={}):Segment=>({branchId:'b1',start,end,breakMin:0,otMin:0,assignment:'Store',...over});
const branches=[{id:'b1',name:'Branch One'},{id:'b2',name:'Branch Two'},{id:'old',name:'Closed',activeTo:'2026-12-04'}];
const actor=(role:Actor['role'],id:string,over:Partial<Actor>={}):Actor=>({companyId:'c',userId:'u-'+id,employeeId:id,role,active:true,grants:[],assignedBranches:[],...over});
const admin=actor('ADMINISTRATOR','admin'), manager=actor('MANAGER','mgr'), staffA=actor('STAFF','a'), staffB=actor('STAFF','b');
function setup(){
  const store=emptyStore('c');
  store.branches.push(...branches);
  store.employees.push({id:'a',name:'A',active:true},{id:'b',name:'B',active:true},{id:'x',name:'X',active:false});
  store.people.set('admin','Admin').set('mgr','Manager');
  return {store,service:createScheduleService(store,()=>new Date('2026-12-20T03:00:00Z'))};
}
const day=(over:Partial<SaveDay>={}):SaveDay=>({employeeId:'a',date:D,kind:'PLANNED',status:'WD',segments:[seg('10:00','19:00',{breakMin:60})],expectedVersion:0,...over});
const fails=(fn:()=>unknown,status:number,code:string)=>assert.throws(fn,(e:unknown)=>e instanceof ScheduleError&&e.status===status&&e.code===code);

test('BR-05: net, normal and OT minutes',()=>{
  assert.deepEqual(totals([seg('10:00','19:00',{breakMin:60})]),{net:480,normal:480,ot:0});
  assert.deepEqual(totals([seg('10:00','20:00',{breakMin:60,otMin:60})]),{net:540,normal:480,ot:60});
});
test('BR-01: overlap is rejected across branches and names both shifts',()=>{
  const {service,store}=setup();
  service.save(manager,day());
  const input=day({segments:[seg('10:00','19:00',{breakMin:60}),seg('18:00','21:00',{branchId:'b2'})],reason:'add',expectedVersion:1});
  assert.throws(()=>service.save(manager,input),(e:unknown)=>e instanceof ScheduleError&&e.code==='OVERLAP'&&/10:00–19:00 Branch One/.test(e.message)&&/18:00–21:00 Branch Two/.test(e.message));
  assert.equal(store.days.get('PLANNED|a|'+D)!.version,1);
  // Order of entry must not matter; a contained shift also overlaps.
  assert.equal(validateDay({date:D,status:'WD',segments:[seg('18:00','21:00'),seg('10:00','19:00')]},branches)[0]!.code,'OVERLAP');
  assert.equal(validateDay({date:D,status:'WD',segments:[seg('10:00','19:00'),seg('12:00','13:00')]},branches)[0]!.code,'OVERLAP');
});
test('BR-02/BR-07: touching shifts are allowed; one person counts in each branch but once overall',()=>{
  const segments=[seg('10:00','14:00'),seg('14:00','18:00',{branchId:'b2'})];
  assert.deepEqual(validateDay({date:D,status:'WD',segments},branches),[]);
  const s=staffing([{employeeId:'a',segments}],branches.slice(0,2),()=>null);
  assert.equal(s.assignments,2);assert.equal(s.uniquePeople,1);
});
test('BR-03/BR-04: impossible times, break and OT are rejected with the segment index',()=>{
  const code=(s:Segment)=>validateDay({date:D,status:'WD',segments:[s]},branches)[0]?.code;
  assert.equal(code(seg('19:00','10:00')),'END_BEFORE_START');
  assert.equal(code(seg('22:00','02:00')),'END_BEFORE_START');
  assert.equal(code(seg('10:00','10:00')),'END_BEFORE_START');
  assert.equal(code(seg('10:00','12:00',{breakMin:60,otMin:61})),'BREAK_OT_EXCEEDS');
  assert.equal(code(seg('10:00','12:00',{breakMin:60,otMin:60})),undefined);
  assert.equal(code(seg('10:00','12:00',{breakMin:-1})),'INVALID_MINUTES');
  assert.equal(code(seg('10:00','12:00',{breakMin:0.5})),'INVALID_MINUTES');
  assert.equal(code(seg('25:00','26:00')),'INVALID_TIME');
  assert.equal(code(seg('10:00','12:00',{branchId:'nope'})),'INVALID_BRANCH');
  assert.equal(validateDay({date:D,status:'WD',segments:[seg('10:00','12:00'),seg('13:00','12:30')]},branches)[0]!.segment,1);
  assert.equal(validateDay({date:'2026-02-30',status:'WD',segments:[seg('10:00','12:00')]},branches)[0]!.code,'INVALID_DATE');
});
test('BR-06: shortage warns but does not block; no target is not "complete"',()=>{
  const {service}=setup();
  service.setTarget(manager,{branchId:'b1',date:D,count:3,expectedVersion:0});
  service.save(manager,day());service.save(manager,day({employeeId:'b'}));
  const rows=service.schedule(manager,D,D).staffing[D]!.rows;
  assert.deepEqual(rows.find(r=>r.branchId==='b1'),{branchId:'b1',planned:2,target:3,shortBy:1});
  assert.deepEqual(rows.find(r=>r.branchId==='b2'),{branchId:'b2',planned:0,target:null,shortBy:null});
  fails(()=>service.setTarget(manager,{branchId:'b1',date:D,count:-1,expectedVersion:1}),422,'INVALID_TARGET');
  fails(()=>service.setTarget(manager,{branchId:'b1',date:D,count:2,expectedVersion:0}),409,'VERSION_CONFLICT');
});
test('BR-08: leave has no working segments and removes the person from staffing',()=>{
  const {service}=setup();
  fails(()=>service.save(manager,day({status:'Sick Leave'})),422,'SEGMENT_ON_DAY_OFF');
  service.save(manager,day());
  service.save(manager,day({status:'Sick Leave',segments:[],reason:'emergency',expectedVersion:1}));
  assert.equal(service.schedule(manager,D,D).staffing[D]!.uniquePeople,0);
  assert.equal(isNonWorking('HD'),false);
});
test('BR-09: edits need a reason and keep old value, new value, actor and time',()=>{
  const {service}=setup();
  service.save(manager,day());
  const edit=day({segments:[seg('11:00','19:00')],expectedVersion:1});
  fails(()=>service.save(manager,edit),422,'REASON_REQUIRED');
  fails(()=>service.save(manager,{...edit,reason:'   '}),422,'REASON_REQUIRED');
  service.save(manager,{...edit,reason:'swap'});
  const [last]=service.history(admin);
  assert.match(last!.before,/10:00–19:00/);assert.match(last!.after,/11:00–19:00/);
  assert.equal(last!.actor,'Manager');assert.equal(last!.reason,'swap');assert.equal(last!.at,'2026-12-20T03:00:00.000Z');
});
test('BR-10/BR-11/BR-12: only another Administrator verifies; an edit returns to pending',()=>{
  const {service,store}=setup();
  const actual=day({kind:'ACTUAL'});
  assert.equal(service.save(manager,actual).review,'PENDING_REVIEW');
  const v={employeeId:'a',date:D,expectedVersion:1};
  fails(()=>service.verify(manager,v),403,'FORBIDDEN');
  fails(()=>service.verify(staffA,v),403,'FORBIDDEN');
  assert.equal(service.verify(admin,v).review,'VERIFIED');
  service.save(admin,{...actual,segments:[seg('10:00','18:00')],reason:'fix',expectedVersion:2});
  assert.equal(store.days.get('ACTUAL|a|'+D)!.review,'PENDING_REVIEW');
  fails(()=>service.verify(admin,{...v,expectedVersion:3}),403,'SELF_APPROVAL');
  assert.equal(service.verify(actor('ADMINISTRATOR','admin2'),{...v,expectedVersion:3}).review,'VERIFIED');
  assert.equal(service.history(admin).length,4);
});
test('BR-13: stale edits are rejected, identical retry is safe',()=>{
  const {service,store}=setup();
  service.save(manager,day());
  service.save(manager,day());
  assert.equal(store.audit.length,1);
  fails(()=>service.save(admin,day({segments:[seg('12:00','20:00')],reason:'x'})),409,'VERSION_CONFLICT');
  fails(()=>service.save(admin,day({segments:[seg('12:00','20:00')],reason:'x',expectedVersion:9})),409,'VERSION_CONFLICT');
  assert.equal(store.days.get('PLANNED|a|'+D)!.segments[0]!.start,'10:00');
});
test('BR-14: Staff cannot write anything, even for themselves',()=>{
  const {service,store}=setup();
  service.save(manager,day());
  fails(()=>service.save(staffA,day({reason:'x',expectedVersion:1,segments:[seg('12:00','20:00')]})),403,'FORBIDDEN');
  fails(()=>service.setTarget(staffA,{branchId:'b1',date:D,count:1,expectedVersion:0}),403,'FORBIDDEN');
  fails(()=>service.swap(staffA,{date:D,a:'a',b:'b',versionA:1,versionB:1,reason:'x'}),403,'FORBIDDEN');
  assert.equal(store.audit.length,1);assert.equal(store.targets.size,0);
});
test('BR-14: a peer leave type and reason never reach Staff',()=>{
  const {service}=setup();
  service.save(manager,day({status:'Sick Leave',segments:[],privateReason:'SECRET-REASON',reason:'AUDIT-SECRET'}));
  const peer=JSON.stringify([service.schedule(staffB,D,D),service.history(staffB)]);
  assert.doesNotMatch(peer,/Sick|SECRET|updatedBy/);assert.match(peer,/"LEAVE"/);
  assert.match(JSON.stringify(service.schedule(staffA,D,D)),/Sick Leave.*SECRET-REASON/);
  assert.match(JSON.stringify(service.schedule(manager,D,D)),/Sick Leave/);
});
test('BR-15: planned time is never presented as actual time',()=>{
  const {service}=setup();
  service.save(manager,day());
  assert.equal(service.schedule(manager,D,D).actual.length,0);
  fails(()=>service.save(manager,day({kind:'ACTUAL',date:'2026-12-21'})),422,'FUTURE_ACTUAL');
});
test('BR-16: responses contain no money fields',()=>{
  const {service}=setup();
  service.save(manager,day({kind:'ACTUAL',segments:[seg('10:00','20:00',{otMin:60})]}));
  assert.doesNotMatch(JSON.stringify(service.schedule(admin,D,D)),/satang|pay|wage|amount|baht|฿/i);
});
test('US-07: anonymous, disabled and other-company actors get nothing',()=>{
  const {service}=setup();
  fails(()=>service.schedule(null,D,D),401,'UNAUTHENTICATED');
  fails(()=>service.history(null),401,'UNAUTHENTICATED');
  fails(()=>service.schedule({...manager,active:false},D,D),401,'UNAUTHENTICATED');
  fails(()=>service.schedule({...admin,companyId:'other'},D,D),403,'FORBIDDEN');
});
test('Swap is all-or-nothing',()=>{
  const {service,store}=setup();
  service.save(manager,day());
  service.save(manager,day({employeeId:'b',segments:[seg('12:00','20:00',{branchId:'b2'})]}));
  fails(()=>service.swap(manager,{date:D,a:'a',b:'b',versionA:1,versionB:7,reason:'x'}),409,'VERSION_CONFLICT');
  fails(()=>service.swap(manager,{date:D,a:'a',b:'b',versionA:1,versionB:1,reason:''}),422,'REASON_REQUIRED');
  assert.equal(store.days.get('PLANNED|a|'+D)!.segments[0]!.start,'10:00');
  service.swap(manager,{date:D,a:'a',b:'b',versionA:1,versionB:1,reason:'swap'});
  assert.equal(store.days.get('PLANNED|a|'+D)!.segments[0]!.start,'12:00');
  assert.equal(store.days.get('PLANNED|b|'+D)!.segments[0]!.start,'10:00');
});
test('Closed branches and inactive staff take no new shifts; range is limited to 90 days',()=>{
  const {service}=setup();
  fails(()=>service.save(manager,day({segments:[seg('10:00','12:00',{branchId:'old'})]})),422,'BRANCH_CLOSED');
  fails(()=>service.save(manager,day({employeeId:'x'})),422,'EMPLOYEE_INACTIVE');
  fails(()=>service.save(manager,day({employeeId:'nope'})),404,'EMPLOYEE_NOT_FOUND');
  assert.equal(Object.keys(service.schedule(manager,'2026-12-01','2027-02-28').staffing).length,90);
  fails(()=>service.schedule(manager,'2026-12-01','2027-03-01'),422,'INVALID_RANGE');
});
