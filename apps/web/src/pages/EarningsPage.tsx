import {useState} from 'react';
import type {Me} from '../lib/api.ts';
import {hours} from '../lib/dates.ts';
import {money, number, ops, percent, timeLabel, toSatang, useAction, useLoad} from '../lib/ops.ts';
import type {EarningsData} from '../lib/ops.ts';
import {BranchSelect, Export, Loading, Mom, Notice, Section, Track, color, gradient} from '../components/Parts.tsx';

type Row=EarningsData['rows'][number];
const STATUS:Record<Row['status'],readonly [string,string]>={ESTIMATED:['pending','ประมาณการ'],REVIEWED:['neutral','ตรวจแล้ว · รออนุมัติ'],APPROVED:['good','อนุมัติและล็อก']};
const Pill=({row}:{row:Row})=><span className={`shift-pill ${STATUS[row.status][0]}`}>{STATUS[row.status][1]}</span>;
const monthsBack=(m:string)=>{const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-11);return d.toISOString().slice(0,7);};
export const MonthInput=({value,today,onChange}:{value:string;today:string;onChange:(m:string)=>void})=><label>เดือน<input type="month" value={value} max={today.slice(0,7)} min={monthsBack(today.slice(0,7))} onChange={e=>{if(e.target.value) onChange(e.target.value);}}/></label>;

/** One person's estimate, as staff see their own and reviewers see anyone's. */
export function IncomePanel({d,row}:{d:EarningsData;row:Row}){
  const branch=(id:string)=>d.branches.find(b=>b.id===id)?.name??'—', tiers=(list:readonly {threshold:number;reward:number}[])=>list.map(t=>`${money(t.threshold)} → ${money(t.reward)}`).join(' · ');
  const goal=d.goals[0], next=goal&&d.rule.monthly.find(t=>t.threshold>goal.netSatang), top=d.rule.monthly.at(-1)!, inc=d.rule.incentive;
  const day=goal?.lastDay, nextDay=day&&d.rule.daily.find(t=>t.threshold>day.netSatang), topDay=d.rule.daily.at(-1)!;
  return <>
    <div className="personal-income"><div className="income-main"><small>รายได้เพิ่มเติมรวม</small><div className="big">{money(row.total,2)}</div><Mom value={row.mom}/><span>{d.through?`ข้อมูลถึง ${d.through}`:'ยังไม่มีข้อมูล'} · ไม่ใช่ยอดจ่ายจริง</span><Pill row={row}/></div>
      <div className="income-grid">{([['ค่าคอมรายวัน',money(row.daily,2)],['ค่าคอมรายเดือน',money(row.monthly,2)],['Incentive เงินสด',money(row.incentive,2)],['OT',hours(row.otMin)]] as const).map(([t,v])=><div className="income-value" key={t}><small>{t}</small><b>{v}</b>{t==='OT'&&<small>ยังไม่มีอัตราที่อนุมัติ</small>}</div>)}</div></div>
    {(row.adjustment!==0||row.pendingDays>0||row.reviewDays.length>0)&&<p>{[row.adjustment!==0&&`ปรับยอด ${money(row.adjustment,2)}`,row.pendingDays>0&&`ยังไม่รวม ${row.pendingDays} วันที่เวลาจริงรอยืนยัน`,row.reviewDays.length>0&&`ไม่รวมวันที่เกินชั่วโมงมาตรฐาน: ${row.reviewDays.join(', ')}`].filter(Boolean).join(' · ')}</p>}
    <Section title="รายละเอียดค่าคอมมิชชัน" open={false}><p>รายวัน: แบ่งกองกลางของสาขาตามชั่วโมงปกติที่ยืนยันแล้ว ไม่รวม OT · วันเต็ม = {hours(d.rule.standardMin)}</p>
      {row.lines.length?<div className="perf-tablewrap"><table className="perf-table"><thead><tr>{['วันที่','สาขา','ยอดสาขา','กองกลาง','ชั่วโมง','รวมทั้งสาขา','ส่วนแบ่ง'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{row.lines.map((l,i)=><tr key={i}><td>{l.date}</td><td data-label="สาขา">{branch(l.branchId)}</td><td data-label="ยอดสาขา">{money(l.netSatang)}</td><td data-label="กองกลาง">{money(l.poolSatang)}</td><td data-label="ชั่วโมง">{hours(l.minutes)}{l.partial?' *':''}</td><td data-label="รวมทั้งสาขา">{hours(l.totalMinutes)}</td><td data-label="ส่วนแบ่ง">{money(l.shareSatang,2)}</td></tr>)}</tbody></table></div>:<p className="muted">ยังไม่มีวันที่คิดค่าคอมได้ในเดือนนี้</p>}
      <p className="muted">* ทำงานไม่เต็มวันมาตรฐาน · เศษจากการปัดไม่ถูกแจกจ่าย · รายเดือนและ Incentive แบ่งตามชั่วโมงทั้งเดือนของสาขา</p></Section>
    {goal&&<><h2>เป้าหมายและรางวัล · {branch(goal.branchId)}</h2><div className="reward-grid">
      <div className="reward-card"><small>Daily target · อัตราตัวอย่าง</small><h3>ยอดขายสาขา {day?.date??''}</h3><b>{money(day?.netSatang)} / {money((nextDay??topDay).threshold)}</b><Track value={day?day.netSatang/(nextDay??topDay).threshold:0}/><p>{nextDay&&day?`เหลือ ${money(nextDay.threshold-day.netSatang)} ถึงขั้นถัดไป`:day?'ถึงขั้นสูงสุดแล้ว':'ยังไม่มีข้อมูล'}</p><small>{tiers(d.rule.daily)}</small></div>
      <div className="reward-card"><small>Monthly bundle · อัตราตัวอย่าง</small><h3>เป้าหมายรายเดือน</h3><b>{money(goal.netSatang)} / {money((next??top).threshold)}</b><Track value={goal.netSatang/(next??top).threshold}/><p>{next?`เหลือ ${money(next.threshold-goal.netSatang)} ถึงขั้นถัดไป`:'ถึงขั้นสูงสุดแล้ว'}</p><small>{tiers(d.rule.monthly)}</small></div>
      <div className="reward-card"><small>Collection incentive · อัตราตัวอย่าง</small><h3>{inc.collection}</h3><b>{number(goal.qty)} / {number(inc.goalQty)} ชิ้น</b><Track value={goal.qty/inc.goalQty}/><p>{goal.qty>=inc.goalQty?'ถึงเป้าแล้ว':`อีก ${number(inc.goalQty-goal.qty)} ชิ้น`} · {money(inc.cashSatang)}{inc.reward?` และ${inc.reward}`:''}</p><small>รางวัลสิ่งของแยกจากยอดเงินสด · รออนุมัติผู้ได้รับ</small></div></div></>}
  </>;
}
export function EarningsPage({me}:{me:Me}){
  const [month,setMonth]=useState(me.today.slice(0,7)), [branchId,setBranch]=useState(''), [employeeId,setEmployee]=useState('');
  const {data:d,error,loading,reload}=useLoad(()=>ops.earnings({month,branchId,employeeId}),`${month}|${branchId}|${employeeId}`), row=employeeId?d?.rows.find(r=>r.employeeId===employeeId):undefined;
  const q={month,branchId,employeeId};
  return <>
    <div className="panel earnings-toolbar"><div className="earnings-title"><h2>Earnings &amp; Rewards</h2></div><div className="earnings-filters filter-inline"><MonthInput value={month} today={me.today} onChange={setMonth}/><BranchSelect branches={d?.branches??[]} value={branchId} onChange={setBranch}/><label>พนักงาน<select value={employeeId} onChange={e=>setEmployee(e.target.value)}><option value="">พนักงานทั้งหมด</option>{d?.employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
      {d?.canExport&&<Export choices={[['รายได้และรางวัล',{...q,kind:'earnings'}],...(d.performance?[['Sales Performance',{...q,kind:'performance'}] as const]:[]),['Export History',{kind:'exports'}]]}/>}<button onClick={()=>window.print()}>PDF / Print</button></div></div>
    {error&&<Loading error={error} reload={reload} what=""/>}
    {!d?!error&&<Loading error="" reload={reload} what="รายได้"/>:<div className={loading||error?'stale':''}>
      <div className="notice">ยอดประมาณการจากข้อมูลจำลองและอัตราตัวอย่าง (กติกาฉบับที่ {d.rule.version}) · ใช้เฉพาะชั่วโมงที่ยืนยันแล้ว · ไม่มีการจ่ายเงิน</div>
      <div className="grid"><div className="panel earnings-total"><div className="muted">Total additional earnings</div><div className="big">{money(d.rows.reduce((n,r)=>n+r.total,0),2)}</div><small className="muted">{d.through?`ข้อมูลถึง ${d.through}`:'ยังไม่มีข้อมูล'}{d.comparedTo?` · MoM เทียบ ${d.comparedTo.from} ถึง ${d.comparedTo.to}`:''}</small></div><div className="panel"><div className="muted">Employees</div><div className="big">{d.rows.length}</div><div className="green">ตามตัวกรอง</div></div></div>
      {row?<Review key={`${employeeId}|${month}`} d={d} row={row} branchId={branchId} reload={reload}/>
      :<div className="panel"><h2>Compensation details</h2><table className="cards"><thead><tr>{['Employee','Daily','Monthly','Incentive','ปรับยอด','OT','Total',''].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{d.rows.map(r=><tr key={r.employeeId}><td>{r.name}{r.pendingDays>0&&<><br/><small className="short">รอยืนยัน {r.pendingDays} วัน</small></>}</td><td data-label="Daily">{money(r.daily,2)}</td><td data-label="Monthly">{money(r.monthly,2)}</td><td data-label="Incentive">{money(r.incentive,2)}</td><td data-label="ปรับยอด">{r.adjustment?money(r.adjustment,2):'—'}</td><td data-label="OT">{hours(r.otMin)}</td><td data-label="Total"><strong>{money(r.total,2)}</strong><br/><Mom value={r.mom}/> <Pill row={r}/></td><td><button onClick={()=>setEmployee(r.employeeId)}>ตรวจ</button></td></tr>)}</tbody></table><p className="muted">เลือกพนักงานเพื่อดูรายละเอียดและตรวจปิดยอด · OT แสดงเป็นเวลา เพราะยังไม่มีอัตราที่อนุมัติ</p></div>}
      {d.performance&&<Section title="🔒 Employee Sales Performance"><Performance d={d}/></Section>}
    </div>}
  </>;
}
function Review({d,row,branchId,reload}:{d:EarningsData;row:Row;branchId:string;reload:()=>Promise<unknown>}){
  const [amount,setAmount]=useState(''), [reason,setReason]=useState(''), {busy,message,run}=useAction(reload), who={employeeId:row.employeeId,month:d.month}, satang=toSatang(amount);
  const waiting=row.adjustments.some(a=>a.status==='PENDING'), blocks=[!d.ended&&'เดือนยังไม่จบหรือยอดขายยังมาไม่ครบ',row.pendingDays>0&&`เวลาจริงรอยืนยัน ${row.pendingDays} วัน`,row.reviewDays.length>0&&'มีวันที่เกินชั่วโมงมาตรฐาน',waiting&&'มีรายการปรับยอดรออนุมัติ'].filter(Boolean);
  return <div className="panel"><div className="review-head"><h2>My Workspace · {row.name}</h2><Pill row={row}/></div><IncomePanel d={d} row={row}/>
    <h2>ตรวจและปิดยอดเดือน {d.month}</h2><Notice message={message}/>
    {branchId?<p className="muted">กำลังดูเฉพาะสาขาเดียว เลือก "ทุกสาขา" เพื่อปิดยอดทั้งเดือน</p>:<>
      <p>{row.status==='ESTIMATED'?(blocks.length?`ยังปิดยอดไม่ได้: ${blocks.join(' · ')}`:'พร้อมให้ตรวจยอด'):row.status==='REVIEWED'?`ตรวจโดย ${row.reviewedBy} · รอ Administrator คนอื่นอนุมัติ`:`ตรวจโดย ${row.reviewedBy} · อนุมัติโดย ${row.approvedBy} · แก้ได้ด้วยรายการปรับยอดเท่านั้น`}</p>
      {d.canReview&&row.status==='ESTIMATED'&&<button className="primary" disabled={busy||blocks.length>0} onClick={()=>void run(()=>ops.review(who),'ยืนยันตรวจยอดแล้ว')}>ยืนยันว่าตรวจยอดแล้ว</button>}
      {d.isAdmin&&row.status==='REVIEWED'&&<button className="primary" disabled={busy} onClick={()=>{if(confirm(`อนุมัติและล็อกยอด ${money(row.total,2)} ของ ${row.name}? ล็อกแล้วแก้ได้ด้วยรายการปรับยอดเท่านั้น`)) void run(()=>ops.approve(who),'อนุมัติและล็อกแล้ว');}}>อนุมัติและล็อกยอด</button>}
      <h3>รายการปรับยอด</h3>{row.adjustments.map(a=><div className="task" key={a.id}><span><b>{money(a.satang,2)}</b> · {a.reason}<br/><small>{a.by} · {timeLabel(a.at)}{a.afterClose&&a.status==='APPROVED'?' · หลังปิดยอด':''}</small></span><span className={`status ${a.status==='APPROVED'?'good':a.status==='REJECTED'?'bad':''}`}>{a.status==='APPROVED'?'อนุมัติแล้ว':a.status==='REJECTED'?'ไม่อนุมัติ':'รออนุมัติ'}</span></div>)}
      {d.canReview&&<div className="rosterfilters"><label>จำนวนเงิน (บาท, ติดลบได้)<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>เหตุผล<input maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy||!satang||!reason.trim()} onClick={()=>void run(()=>ops.adjust({...who,satang:satang!,reason}),'ส่งรายการปรับยอดแล้ว รอผู้อื่นอนุมัติ').then(ok=>{if(ok){setAmount('');setReason('');}})}>ส่งขอปรับยอด</button></div>}</>}
  </div>;
}
function Performance({d}:{d:EarningsData}){
  const [metric,setMetric]=useState<'Net Sales'|'QTY'|'Bills'>('Net Sales'), people=d.performance!, value=(p:typeof people[number])=>metric==='QTY'?p.qty:metric==='Bills'?p.bills:p.netSatang, show=(n:number)=>metric==='Net Sales'?money(n):number(n), total=people.reduce((n,p)=>n+value(p),0);
  if(!total) return <p className="muted">ยังไม่มีข้อมูลในเดือนที่เลือก</p>;
  return <div className="panel perf-panel"><div className="perf-head"><div><h3>Sales contribution</h3><small>เห็นเฉพาะผู้ที่ได้รับสิทธิ์ · ไม่มีผลต่อสูตรค่าคอม</small></div><div className="perf-actions"><label>แสดงตาม <select value={metric} onChange={e=>setMetric(e.target.value as typeof metric)}><option>Net Sales</option><option>QTY</option><option>Bills</option></select></label></div></div>
    <div className="perf-overview"><div className="perf-donut"><div className="donut perf-ring" style={{background:gradient(people.map(p=>({name:p.name,value:value(p)})))}}><div className="donut-center"><strong>{show(total)}</strong><small>{metric}</small></div></div><small>ยอดรวมตามตัวกรอง</small></div>
      <div className="perf-legend"><div className="perf-legend-head"><span>พนักงาน</span><span>{metric}</span><span>สัดส่วน</span><span>MoM (Net Sales)</span></div>{people.map((p,i)=><div className="perf-legend-row" key={p.id??'none'}><span className="label-dot"><i style={{background:color(i)}}/>{p.name}</span><strong>{show(value(p))}</strong><span>{percent(value(p)/total)}</span><Mom value={p.mom}/></div>)}</div></div>
    <details className="section"><summary>รายละเอียดรายบุคคล</summary><div className="perf-tablewrap"><table className="perf-table"><thead><tr>{['Employee','Sales','QTY','Bills','ATV','ATP','UPT','Days','Hours','Sales/day','Sales/hour'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{people.map(p=><tr key={p.id??'none'}><td>{p.name}</td>{([['Sales',money(p.netSatang)],['QTY',number(p.qty)],['Bills',number(p.bills)],['ATV',money(p.bills?p.netSatang/p.bills:null)],['ATP',money(p.qty?p.netSatang/p.qty:null)],['UPT',number(p.bills?p.qty/p.bills:null,2)],['Days',number(p.days)],['Hours',number(p.minutes===null?null:p.minutes/60,1)],['Sales/day',money(p.days?p.netSatang/p.days:null)],['Sales/hour',money(p.minutes?p.netSatang/(p.minutes/60):null)]] as const).map(([h,v])=><td key={h} data-label={h}>{v}</td>)}</tr>)}</tbody></table></div></details>
    <p className="muted perf-note">Unassigned = ยอดที่ยังระบุผู้ขายไม่ได้ · วันและชั่วโมงนับเฉพาะที่ยืนยันแล้ว · ผู้ขายในข้อมูลนี้เป็นข้อมูลจำลอง</p></div>;
}
