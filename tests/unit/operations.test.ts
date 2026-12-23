import test from 'node:test';
import assert from 'node:assert/strict';
import {createScheduleService} from '../../packages/schedule/service.ts';
import {createOperations} from '../../packages/operations/service.ts';
import type {ReportInput} from '../../packages/operations/service.ts';
import {estimateMonth, splitPool} from '../../packages/operations/earnings.ts';
import type {RuleSet} from '../../packages/operations/earnings.ts';
import {toCsv, toXlsx} from '../../packages/shared/export.ts';
import {demoStore, personas} from '../../apps/api/demo/fixtures.ts';
import {demoSales} from '../../apps/api/demo/sales.ts';

const admin=personas.administrator!.actor, manager=personas.manager!.actor, staff=personas.staff!.actor;
const admin2={...admin,userId:'user-admin-2',employeeId:'demo-admin-2'};
function setup(start='2026-12-23T03:00:00Z'){
  const clock={ms:Date.parse(start)}, now=()=>new Date(clock.ms), store=demoStore(now()), schedule=createScheduleService(store,now);
  const ops=createOperations({companyId:admin.companyId,names:{},sales:demoSales(),schedule:async(a,b)=>schedule.schedule(admin,a,b),now});
  return {ops,schedule,store,clock};
}
type Ops=ReturnType<typeof setup>['ops'];
const code=(c:string)=>(e:unknown)=>(e as {code?:string}).code===c;
const day='2026-12-22';
/** A complete report whose amounts equal the reference. */
async function fill(ops:Ops,branchId='ctw-5fl',date=day):Promise<ReportInput>{
  const v=(await ops.report(admin,branchId,date)).report!;
  const amounts=Object.fromEntries(v.verification.map(x=>[x.payment,x.reference])) as ReportInput['amounts'];
  return {branchId,date,docs:v.docs.map(()=>({status:'UPLOADED',files:1,reason:''})),amounts,traffic:{passer:100,visitor:50,buyer:10},nations:[{code:'TH',count:6}],tags:[],note:'',expectedVersion:v.version};
}

test('Overview adds up across every breakdown, and future days are unknown rather than zero',async()=>{
  const {ops}=setup(), o=await ops.overview(staff,{from:'2026-12-01',to:'2026-12-31'});
  assert.equal(o.through,'2026-12-22');
  const total=(rows:readonly {netSatang:number|null}[])=>rows.reduce((n,r)=>n+(r.netSatang??0),0);
  for(const rows of [o.branches,o.channels,o.payments,o.collections,o.products,o.trend]) assert.equal(total(rows),o.kpi.netSatang);
  assert.equal(o.quality.reasons.reduce((n,r)=>n+r.count,0),o.kpi.cancelled);
  assert.equal(o.quality.products.reduce((n,r)=>n+r.count,0)<=o.kpi.cancelled!,true);
  assert.equal(o.quality.byPlace.reduce((n,r)=>n+r.placed,0),o.kpi.placed);
  assert.equal(o.trend.find(t=>t.date==='2026-12-23')!.netSatang,null);
  assert.deepEqual(o.comparedTo,{from:'2026-11-01',to:'2026-11-22'});
  assert.equal(JSON.stringify(o).includes('sellerId'),false);
  const none=await ops.overview(admin,{from:'2027-01-01',to:'2027-01-05'});
  assert.equal(none.kpi.netSatang,null);assert.equal(none.growth,null);
  await assert.rejects(ops.overview(admin,{from:'2026-01-01',to:'2026-12-01'}),code('INVALID_RANGE'));
});
test('Before 09:00 yesterday is not shown as synced',async()=>{
  const {ops}=setup('2026-12-23T01:59:00Z');
  assert.equal((await ops.overview(admin,{from:'2026-12-20',to:'2026-12-23'})).through,'2026-12-21');
});
test('Staff see every branch status but open only the branch they are scheduled at',async()=>{
  const {ops}=setup(), own=await ops.report(staff,'ctw-5fl',day), other=await ops.report(staff,'siam',day);
  assert.equal(own.canWrite,true);assert.ok(own.report);
  assert.equal(other.report,null);assert.equal(other.statuses.length,4);assert.deepEqual(other.history,[]);
  await assert.rejects(ops.saveReport(staff,await fill(ops,'siam')),code('FORBIDDEN'));
  await assert.rejects(ops.report(staff,'ctw-5fl','2026-12-24'),code('FUTURE_REPORT'));
});
test('Submitting needs documents, traffic and plausible numbers; a needed document cannot be skipped',async()=>{
  const {ops}=setup(), good=await fill(ops), doc=(i:number,d:object)=>({...good,docs:good.docs.map((x,k)=>k===i?{...x,...d}:x)}) as ReportInput;
  const bad:ReportInput[]=[doc(0,{status:'MISSING',files:0}),doc(0,{status:'NOT_APPLICABLE',files:0,reason:'x'}),doc(1,{status:'NOT_APPLICABLE',files:0,reason:'ไม่มีรายการ'}),doc(5,{status:'NOT_APPLICABLE',files:0,reason:' '}),
    {...good,traffic:{passer:10,visitor:50,buyer:1}},{...good,traffic:{passer:100,visitor:null,buyer:10}},{...good,nations:[{code:'TH',count:11}]},{...good,nations:[{code:'TH',count:1},{code:'TH',count:1}]},{...good,amounts:{...good.amounts,Cash:-1}},{...good,tags:['ไม่มีจริง']}];
  for(const b of bad) await assert.rejects(ops.submitReport(staff,b),code('INVALID_REPORT'));
  const saved=await ops.saveReport(staff,doc(0,{status:'MISSING',files:0}));
  assert.equal(saved.status,'DRAFT');
  await assert.rejects(ops.submitReport(staff,good),code('VERSION_CONFLICT'));
  assert.equal((await ops.submitReport(staff,{...good,expectedVersion:1})).status,'SUBMITTED');
});
test('Verification: not by the sender, reason for a difference, and a fix reopens only after approval',async()=>{
  const {ops}=setup(), input=await fill(ops), off={...input,amounts:{...input.amounts,Cash:input.amounts.Cash!+100}};
  await ops.submitReport(manager,off);
  const q={branchId:input.branchId,date:day,reason:'',expectedVersion:1};
  await assert.rejects(ops.verifyReport(staff,q),code('FORBIDDEN'));
  await assert.rejects(ops.verifyReport(manager,q),code('SELF_APPROVAL'));
  await assert.rejects(ops.verifyReport(admin,q),code('REASON_REQUIRED'));
  const v=await ops.verifyReport(admin,{...q,reason:'ค่าธรรมเนียม'});
  assert.equal(v.status,'VERIFIED');assert.equal(v.verification[0]!.differenceSatang,100);
  await assert.rejects(ops.saveReport(staff,{...input,expectedVersion:2}),code('ALREADY_SUBMITTED'));
  await ops.requestCorrection(staff,{branchId:input.branchId,date:day,reason:'สลิปผิดใบ',files:1});
  const item=(await ops.actions(manager)).approvals.find(a=>a.type==='correction')!;
  await assert.rejects(ops.decide(staff,{type:item.type,id:item.id,approve:true,reason:''}),code('FORBIDDEN'));
  await ops.decide(manager,{type:item.type,id:item.id,approve:true,reason:''});
  assert.equal((await ops.report(staff,input.branchId,day)).canWrite,true);
  await assert.rejects(ops.decide(manager,{type:item.type,id:item.id,approve:true,reason:''}),code('NOT_PENDING'));
});
test('Promotions: staff see approved ones only, nobody approves their own, and a change is a new version',async()=>{
  const {ops}=setup(), draft={name:'ลดพิเศษ',type:'Percentage',detail:'Model Z',branchIds:['siam'],from:'2026-12-20',to:'2026-12-31',expectedVersion:0};
  await assert.rejects(ops.savePromotion(staff,draft),code('FORBIDDEN'));
  await assert.rejects(ops.savePromotion(manager,{...draft,to:'2026-12-01'}),code('INVALID_RANGE'));
  const p=await ops.savePromotion(manager,draft);
  await ops.movePromotion(manager,{id:p.id,action:'submit',expectedVersion:1});
  assert.equal((await ops.promotions(staff)).items.some(x=>x.id===p.id),false);
  await assert.rejects(ops.decide(manager,{type:'promotion',id:p.id,approve:true,reason:''}),code('SELF_APPROVAL'));
  await assert.rejects(ops.decide(admin,{type:'promotion',id:p.id,approve:false,reason:''}),code('REASON_REQUIRED'));
  await ops.decide(admin,{type:'promotion',id:p.id,approve:true,reason:''});
  const live=(await ops.promotions(staff)).items.find(x=>x.id===p.id)!;
  assert.equal(live.phase,'Active');assert.equal('by' in live,false);
  const next=await ops.savePromotion(admin,{...draft,id:p.id,detail:'Model Y',expectedVersion:live.version});
  assert.notEqual(next.id,p.id);
  await ops.movePromotion(admin,{id:next.id,action:'submit',expectedVersion:1});
  await assert.rejects(ops.decide(admin,{type:'promotion',id:next.id,approve:true,reason:''}),code('SELF_APPROVAL'));
  assert.equal((await ops.promotions(staff)).items.find(x=>x.id===p.id)!.detail,'Model Z');
  await ops.decide(admin2,{type:'promotion',id:next.id,approve:true,reason:''});
  assert.deepEqual((await ops.promotions(staff)).items.filter(x=>x.name==='ลดพิเศษ').map(x=>x.detail),['Model Y']);
});

const rules:RuleSet={standardMin:480,daily:[{threshold:100,reward:30000}],monthly:[{threshold:100,reward:1000}],monthlyMode:'highest',incentive:{collection:'X',goalQty:5,cashSatang:900,reward:''},targets:{}};
const work=(employeeId:string,start:string,end:string,otMin=0,verified=true,branchId='b')=>({employeeId,date:'2026-12-01',verified,segments:[{branchId,start,end,breakMin:0,otMin,assignment:'Store' as const}]});
test('Estimate follows the documented example: 8h, 4h and 4h share 300 as 150/75/75, OT excluded',()=>{
  const sales=[{branchId:'b',date:'2026-12-01',netSatang:100,collectionQty:5}];
  const rows=estimateMonth({employeeIds:['a','b','c'],rules,sales,days:[work('a','10:00','19:00',60),work('b','10:00','14:00'),work('c','14:00','18:00')]});
  assert.deepEqual(rows.map(r=>r.daily),[15000,7500,7500]);assert.equal(rows[0]!.otMin,60);
  assert.deepEqual(rows.map(r=>r.monthly),[500,250,250]);assert.deepEqual(rows.map(r=>r.incentive),[450,225,225]);
  const alone=estimateMonth({employeeIds:['b'],rules,sales,days:[work('b','10:00','14:00')]});
  assert.equal(alone[0]!.daily,15000); // half a day never takes the whole pool
});
test('Unverified and over-standard days are left out and reported, never guessed',()=>{
  const sales=[{branchId:'b',date:'2026-12-01',netSatang:100,collectionQty:0}];
  const [a,b]=estimateMonth({employeeIds:['a','b'],rules,sales,days:[work('a','10:00','18:00',0,false),work('b','08:00','20:00')]});
  assert.deepEqual([a!.daily,a!.pendingDays,b!.daily,b!.reviewDays.length],[0,1,0,1]);
  assert.equal([...splitPool(100,[{employeeId:'a',minutes:1},{employeeId:'b',minutes:2}]).values()].reduce((x,y)=>x+y,0),99);
});
test('Staff get only their own earnings, whatever they ask for',async()=>{
  const {ops}=setup(), e=await ops.earnings(staff,{month:'2026-12',employeeId:'demo-b'});
  assert.deepEqual(e.rows.map(r=>r.employeeId),['demo-a']);assert.deepEqual(e.employees,[]);assert.equal(e.performance,null);
  assert.equal(JSON.stringify(e).includes('Demo B'),false);
  assert.equal((await ops.earnings(manager,{month:'2026-12'})).performance,null);
  assert.ok((await ops.earnings(admin,{month:'2026-12'})).performance);
});
test('Closing: month must be over, reviewer is not approver, approved totals stay locked',async()=>{
  const {ops,schedule}=setup(), who={employeeId:'demo-a',month:'2026-11'}, row=async()=>(await ops.earnings(admin,who)).rows[0]!;
  await assert.rejects(ops.reviewEarnings(manager,{...who,month:'2026-12'}),code('MONTH_OPEN'));
  await assert.rejects(ops.reviewEarnings(staff,who),code('FORBIDDEN'));
  await assert.rejects(ops.approveEarnings(admin,who),code('NOT_REVIEWED'));
  await ops.reviewEarnings(admin,who);
  await assert.rejects(ops.approveEarnings(admin,who),code('SELF_APPROVAL'));
  await ops.reviewEarnings(manager,who);
  // Changing an actual day after the review takes the review back.
  const worked=schedule.schedule(admin,'2026-11-10','2026-11-10').actual.find(d=>d.employeeId==='demo-a')!;
  const change=(end:string,expectedVersion:number)=>schedule.save(manager,{employeeId:'demo-a',date:'2026-11-10',kind:'ACTUAL',status:'WD',segments:[{...worked.segments[0]!,end}],reason:'แก้เวลา',expectedVersion});
  change('18:00',worked.version);
  assert.equal((await row()).status,'ESTIMATED');
  await assert.rejects(ops.reviewEarnings(manager,who),code('HOURS_PENDING'));
  schedule.verify(admin,{employeeId:'demo-a',date:'2026-11-10',expectedVersion:worked.version+1});
  await ops.reviewEarnings(manager,who);await ops.approveEarnings(admin,who);
  const locked=await row();assert.equal(locked.status,'APPROVED');
  change('15:00',worked.version+2);
  assert.equal((await row()).total,locked.total);
  await ops.adjustEarnings(manager,{...who,satang:-5000,reason:'คำนวณเกิน'});
  assert.equal((await row()).total,locked.total);
  const adj=(await ops.actions(admin)).approvals.find(a=>a.type==='adjustment')!;
  await assert.rejects(ops.decide(manager,{type:adj.type,id:adj.id,approve:true,reason:''}),code('SELF_APPROVAL'));
  await ops.decide(admin,{type:adj.type,id:adj.id,approve:true,reason:''});
  const after=await row();assert.equal(after.total,locked.total-5000);assert.equal(after.adjustments[0]!.afterClose,true);
});
test('Private requests stay between the sender and the right reviewers',async()=>{
  const {ops}=setup();
  await ops.sendRequest(staff,{kind:'LEAVE',message:'ขอลา-ส่วนตัว'});await ops.sendRequest(staff,{kind:'CONFIDENTIAL',message:'ร้องเรียน-ลับ'});
  assert.equal((await ops.actions(admin)).requests.length,2);
  const seen=(await ops.actions(manager)).requests;assert.deepEqual(seen.map(r=>r.kind),['LEAVE']);
  const secret=(await ops.actions(admin)).requests.find(r=>r.kind==='CONFIDENTIAL')!;
  await assert.rejects(ops.answerRequest(manager,{id:secret.id,done:true,reply:'x'}),code('NOT_FOUND'));
  await assert.rejects(ops.answerRequest(staff,{id:secret.id,done:true,reply:'x'}),code('FORBIDDEN'));
  assert.equal(JSON.stringify((await ops.settings(admin)).history).includes('ส่วนตัว'),false);
  const colleague={...staff,userId:'user-demo-b',employeeId:'demo-b'};
  assert.deepEqual((await ops.actions(colleague)).requests,[]);
});
test('Settings: delegation is the Administrator’s, applies at once, and rules need a second person',async()=>{
  const {ops}=setup(), s=await ops.settings(admin), data=structuredClone(s.activeRule!.data) as any;
  await assert.rejects(ops.setList(manager,{list:'tags',name:'ใหม่',active:true}),code('FORBIDDEN'));
  await assert.rejects(ops.setDelegation(manager,{id:'export',on:true}),code('FORBIDDEN'));
  await ops.setDelegation(admin,{id:'master.write',on:true});
  await ops.setList(manager,{list:'tags',name:'ใหม่',active:true});
  assert.equal((await ops.report(staff,'ctw-5fl',day)).tags.includes('ใหม่'),true);
  await assert.rejects(ops.proposeRules(manager,{month:'2026-11',reason:'x',data}),code('INVALID_MONTH'));
  await assert.rejects(ops.proposeRules(manager,{month:'2026-12',reason:'x',data:{...data,daily:[...data.daily].reverse()}}),code('INVALID_RULE'));
  data.targets.siam=12345600;
  await ops.proposeRules(manager,{month:'2026-12',reason:'เป้าใหม่',data});
  const item=(await ops.actions(admin)).approvals.find(a=>a.type==='rule')!;
  await assert.rejects(ops.decide(manager,{type:'rule',id:item.id,approve:true,reason:''}),code('SELF_APPROVAL'));
  assert.equal((await ops.settings(admin)).activeRule!.version,1);
  await ops.decide(admin,{type:'rule',id:item.id,approve:true,reason:''});
  assert.equal((await ops.settings(admin)).activeRule!.version,2);
  assert.equal('lists' in (await ops.settings(staff)),false);
  assert.equal((await ops.testMapping(admin,{sku:'sho-s-demo-plain-blk-38',name:''})).status,'MATCHED');
});
test('Exports follow delegation, are logged, and cannot carry formulas',async()=>{
  const {ops}=setup(), q={kind:'earnings',format:'csv',from:'',to:'',month:'2026-12',branchId:'',employeeId:''};
  await assert.rejects(ops.exportSheet(staff,q),code('FORBIDDEN'));await assert.rejects(ops.exportSheet(manager,q),code('FORBIDDEN'));
  await ops.setDelegation(admin,{id:'earnings.export',on:true});
  assert.ok((await ops.exportSheet(manager,q)).rows.length>5);
  await assert.rejects(ops.exportSheet(manager,{...q,kind:'performance'}),code('FORBIDDEN'));
  assert.equal((await ops.settings(admin)).exports!.length,1);
  assert.equal(toCsv({name:'x',rows:[['=1+1','a"b',-5]]}).toString('utf8'),'\ufeff"\'=1+1","a""b",-5\r\n');
  const book=toXlsx({name:'x',rows:[['ไทย <&',1]]});
  assert.equal(book.subarray(0,2).toString(),'PK');assert.equal(book.includes('ไทย &lt;&amp;'),true);
});
test('Fairness is for the Administrator and counts verified days only',async()=>{
  const {ops}=setup(), q={from:'2026-12-14',to:'2026-12-23'};
  await assert.rejects(ops.fairness(manager,q),code('FORBIDDEN'));await assert.rejects(ops.fairness(staff,q),code('FORBIDDEN'));
  const a=(await ops.fairness(admin,q)).rows.find(r=>r.id==='demo-a')!;
  assert.deepEqual([a.days,a.weekend,a.otMin,a.pending],[6,1,60,2]);
  assert.equal(a.highDays<=a.days,true);
  assert.equal((await ops.fairness(admin,{...q,branchId:'siam'})).rows.find(r=>r.id==='demo-a')!.days,0);
});
test('A missing report becomes overdue at 13:00 the next day',async()=>{
  const late=async(start:string)=>{const {ops}=setup(start);return (await ops.actions(staff)).tasks.filter(t=>t.level==='bad').map(t=>t.date);};
  assert.deepEqual(await late('2026-12-23T05:59:00Z'),[]);
  assert.deepEqual(await late('2026-12-23T06:00:00Z'),['2026-12-22']);
});
