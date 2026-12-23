import {useEffect, useRef, useState} from 'react';
import {ASSIGNMENTS, DAY_STATUSES, isLeave, isNonWorking, staffing, totals, validateDay} from '../../../../packages/schedule/rules.ts';
import type {Assignment, DayStatus, Segment} from '../../../../packages/schedule/rules.ts';
import {ApiError, api} from '../lib/api.ts';
import type {Me, Schedule} from '../lib/api.ts';
import {dayLabel, hours} from '../lib/dates.ts';
import {statusText} from '../pages/SchedulePage.tsx';
import type {Selection} from '../pages/SchedulePage.tsx';

type Props={me:Me;data:Schedule;selection:Selection;onSelect:(s:Selection)=>void;onClose:()=>void;onDone:(message:string)=>void;onReload:()=>Promise<void>};

export function DayEditor({me,data,selection,onSelect,onClose,onDone,onReload}:Props){
  const {employeeId,date,kind}=selection, actual=kind==='ACTUAL';
  const plan=data.planned.find(d=>d.employeeId===employeeId&&d.date===date), saved=actual?data.actual.find(d=>d.employeeId===employeeId&&d.date===date):plan;
  const initial=saved??(actual?plan:undefined); // actual starts from the plan, clearly labelled below
  const firstBranch=data.branches[0]!.id;
  const blank=():Segment=>({branchId:firstBranch,start:'10:00',end:'19:00',breakMin:60,otMin:0,assignment:'Store'});
  const [status,setStatus]=useState<string>(initial?.status??'WD');
  const [segments,setSegments]=useState<readonly Segment[]>(initial?.segments??[blank()]);
  const [privateReason,setPrivateReason]=useState(initial?.privateReason??''), [reason,setReason]=useState('');
  const [swapWith,setSwapWith]=useState(''), [errors,setErrors]=useState<string[]>([]), [stale,setStale]=useState(false);
  const [confirming,setConfirming]=useState<'save'|'swap'|'verify'|null>(null), [busy,setBusy]=useState(false);
  const [version]=useState(saved?.version??0); // the version this form was opened with
  const panel=useRef<HTMLDivElement>(null);
  useEffect(()=>{panel.current?.scrollIntoView({block:'nearest'});panel.current?.focus({preventScroll:true});},[]);

  const name=(id:string)=>data.employees.find(e=>e.id===id)?.name??'—', branchName=(id:string)=>data.branches.find(b=>b.id===id)?.name??'—';
  const editable=data.canWrite&&(!actual||date<=me.today), sum=totals(segments);
  const edit=(i:number,patch:Partial<Segment>)=>{setConfirming(null);setSegments(segments.map((s,n)=>n===i?{...s,...patch}:s));};
  const number=(v:string)=>v===''?Number.NaN:Number(v);
  const changeStatus=(next:string)=>{setConfirming(null);setStatus(next);if(isNonWorking(next)) setSegments([]);else if(!segments.length) setSegments([blank()]);};

  function review(){
    const found=validateDay({date,status,segments},data.branches).map(i=>i.message);
    if(saved&&!reason.trim()) found.push('กรุณาระบุเหตุผลในการแก้ไข');
    setErrors(found);setConfirming(found.length?null:'save');
  }
  function reviewSwap(){
    const found=[!swapWith&&'เลือกคนที่จะสลับกะ',!reason.trim()&&'กรุณาระบุเหตุผลในการสลับกะ'].filter((x):x is string=>!!x);
    setErrors(found);setConfirming(found.length?null:'swap');
  }
  async function run(action:()=>Promise<unknown>,message:string){
    setBusy(true);setErrors([]);
    try{await action();onDone(message);}
    catch(e){setConfirming(null);setStale(e instanceof ApiError&&e.status===409);setErrors(e instanceof ApiError&&e.issues.length?e.issues.map(i=>i.message):[(e as Error).message]);setBusy(false);}
  }
  const save=()=>run(()=>api.save({employeeId,date,kind,status:status as DayStatus,segments,privateReason,reason,expectedVersion:version}),actual?'บันทึกเวลาจริงแล้ว รอยืนยัน':'บันทึกตารางแล้ว');
  const other=data.planned.find(d=>d.employeeId===swapWith&&d.date===date);
  const swap=()=>run(()=>api.swap({date,a:employeeId,b:swapWith,versionA:version,versionB:other?.version??0,reason}),'สลับกะแล้ว');
  const verify=()=>run(()=>api.verify({employeeId,date,expectedVersion:version}),'ยืนยันเวลาจริงแล้ว');

  /** Staffing after this change, shown before the user confirms. */
  function shortages(){
    if(actual) return [];
    const rest=data.planned.filter(d=>d.date===date&&d.employeeId!==employeeId);
    const after=staffing([...rest,{employeeId,segments}],data.branches,id=>data.staffing[date]?.rows.find(r=>r.branchId===id)?.target??null);
    // Only shortages this change causes or worsens; existing ones already show on the calendar.
    return after.rows.filter(r=>(r.shortBy??0)>(data.staffing[date]?.rows.find(x=>x.branchId===r.branchId)?.shortBy??0));
  }

  const canVerify=actual&&data.canVerify&&saved?.review==='PENDING_REVIEW';
  return <div className="panel" ref={panel} tabIndex={-1} role="region" aria-label="รายละเอียดกะงาน">
    <div className="bar"><h2>{actual?'บันทึกเวลาทำงานจริง':'รายละเอียดกะงาน'}</h2><button onClick={onClose}>ปิด</button></div>
    {selection.adding&&editable?<div className="rosterfilters filter-inline">
        <label>พนักงาน<select value={employeeId} onChange={e=>onSelect({...selection,employeeId:e.target.value})}>{data.employees.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>วันที่<input type="date" min={data.from} max={data.to} value={date} onChange={e=>{const v=e.target.value;if(v>=data.from&&v<=data.to) onSelect({...selection,date:v});}}/></label>
      </div>
      :<p><b>{name(employeeId)}</b> · {dayLabel(date)}</p>}
    {selection.adding&&saved&&<p className="notice">วันนี้มีรายการอยู่แล้ว การบันทึกจะเป็นการแก้ไข</p>}
    {actual&&<p className="muted">แผน: {plan?.segments.length?plan.segments.map(s=>`${s.start}–${s.end} ${branchName(s.branchId)}`).join(', '):plan?statusText(plan.status):'ไม่มีแผน'}{!saved&&editable&&' · ค่าในฟอร์มมาจากแผน กรุณาแก้เป็นเวลาจริงก่อนบันทึก'}</p>}
    {actual&&saved&&<p>สถานะ: <span className={`shift-pill ${saved.review==='VERIFIED'?'good':'pending'}`}>{saved.review==='VERIFIED'?'ยืนยันแล้ว':'รอยืนยัน'}</span>{saved.updatedBy&&` · บันทึกโดย ${saved.updatedBy}`}</p>}

    {!editable?<ReadOnly status={initial?.status} segments={actual&&!saved?[]:initial?.segments??[]} empty={actual&&!saved} privateReason={saved?.privateReason} branchName={branchName} sum={sum}/>:<>
      <label>สถานะ<select value={status} onChange={e=>changeStatus(e.target.value)}>{DAY_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label>
      {segments.map((s,i)=><div key={i} className="shift-form">
        <div className="bar"><b>ช่วงทำงาน {i+1}</b>{segments.length>1&&<button aria-label={`ลบช่วงทำงาน ${i+1}`} onClick={()=>{setConfirming(null);setSegments(segments.filter((_,n)=>n!==i));}}>ลบช่วงนี้</button>}</div>
        <div className="rosterfilters">
          <label>สาขา<select value={s.branchId} onChange={e=>edit(i,{branchId:e.target.value})}>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label>เข้า<input type="time" value={s.start} onChange={e=>edit(i,{start:e.target.value})}/></label>
          <label>ออก<input type="time" value={s.end} onChange={e=>edit(i,{end:e.target.value})}/></label>
          <label>พัก (นาที)<input type="number" min={0} step={1} value={Number.isNaN(s.breakMin)?'':s.breakMin} onChange={e=>edit(i,{breakMin:number(e.target.value)})}/></label>
          <label>OT (นาที)<input type="number" min={0} step={1} value={Number.isNaN(s.otMin)?'':s.otMin} onChange={e=>edit(i,{otMin:number(e.target.value)})}/></label>
          <label>งาน<select value={s.assignment} onChange={e=>edit(i,{assignment:e.target.value as Assignment})}>{ASSIGNMENTS.map(a=><option key={a}>{a}</option>)}</select></label>
        </div></div>)}
      {!isNonWorking(status)&&segments.length<6&&<button onClick={()=>{setConfirming(null);setSegments([...segments,{...blank(),branchId:segments.at(-1)?.branchId??firstBranch,start:segments.at(-1)?.end??'10:00',end:'',breakMin:0}]);}}>+ เพิ่มช่วงทำงาน / สลับสาขา</button>}
      {segments.length>0&&<p className="notice">{Number.isFinite(sum.net)?`สุทธิ ${hours(sum.net)} · ปกติ ${hours(sum.normal)} · OT ${hours(sum.ot)}`:'กรอกเวลาให้ครบเพื่อดูชั่วโมงรวม'}</p>}
      {isLeave(status)&&<label className="full-label">หมายเหตุการลา (เห็นเฉพาะเจ้าตัวและผู้จัดการ ไม่ต้องใส่รายละเอียดสุขภาพ)<textarea maxLength={500} value={privateReason} onChange={e=>{setConfirming(null);setPrivateReason(e.target.value);}}/></label>}
      <label className="full-label">{saved?'เหตุผลในการแก้ไข (จำเป็น)':'หมายเหตุ (ไม่บังคับ)'}<textarea maxLength={500} placeholder="เช่น เข้ากะแทน / OT / Live" value={reason} onChange={e=>{setConfirming(null);setReason(e.target.value);}}/></label>
      {!actual&&saved&&!isLeave(saved.status)&&<div className="shift-form"><b>สลับกะกับคนอื่นในวันเดียวกัน</b><div className="rosterfilters">
        <label>สลับกับ<select value={swapWith} onChange={e=>{setConfirming(null);setSwapWith(e.target.value);}}><option value="">เลือกพนักงาน</option>{data.planned.filter(d=>d.date===date&&d.employeeId!==employeeId&&!isLeave(d.status)).map(d=><option key={d.employeeId} value={d.employeeId}>{name(d.employeeId)} · {d.segments.length?d.segments.map(s=>`${branchName(s.branchId)} ${s.start}–${s.end}`).join(', '):d.status}</option>)}</select></label>
        <button disabled={busy} onClick={reviewSwap}>สลับกะ</button></div></div>}
    </>}
    {errors.length>0&&<div className="error" role="alert">{errors.map(e=><div key={e}>{e}</div>)}{stale&&<button onClick={()=>{onClose();void onReload();}}>โหลดข้อมูลล่าสุด</button>}</div>}
    {confirming?<div className="confirm" role="alertdialog" aria-label="ยืนยัน">
        <p><b>{confirming==='verify'?'ยืนยันว่าเวลาจริงถูกต้อง?':confirming==='swap'?`สลับกะ ${name(employeeId)} กับ ${name(swapWith)}?`:`บันทึก${actual?'เวลาจริง':'ตาราง'}ของ ${name(employeeId)}?`}</b> · {dayLabel(date)}</p>
        {confirming==='save'&&shortages().map(r=><p key={r.branchId}>⚠ {branchName(r.branchId)} จะขาด {r.shortBy} คน (มี {r.planned} จาก {r.target})</p>)}
        <button className="primary" disabled={busy} autoFocus onClick={confirming==='save'?save:confirming==='swap'?swap:verify}>{busy?'กำลังบันทึก…':'ยืนยัน'}</button> <button disabled={busy} onClick={()=>setConfirming(null)}>กลับไปแก้</button>
      </div>
      :<div>{editable&&<button className="primary" onClick={review}>ตรวจและบันทึก</button>} {canVerify&&(saved.updatedByMe?<span className="muted">คุณเป็นผู้บันทึก จึงต้องให้ Administrator คนอื่นยืนยัน</span>:<button onClick={()=>{setErrors([]);setConfirming('verify');}}>✓ ยืนยันเวลาที่บันทึกไว้</button>)}</div>}
  </div>;
}

function ReadOnly({status,segments,empty,privateReason,branchName,sum}:{status:string|undefined;segments:readonly Segment[];empty:boolean;privateReason:string|undefined;branchName:(id:string)=>string;sum:{net:number;normal:number;ot:number}}){
  if(empty||!status) return <p>ยังไม่บันทึก</p>;
  return <>
    <p><b>{statusText(status)}</b></p>
    {segments.map((s,i)=><div key={i} className="shift-form"><b>{s.start}–{s.end}</b> · {branchName(s.branchId)}<br/><small>พัก {s.breakMin} นาที · {s.assignment}</small></div>)}
    {segments.length>0&&<p className="notice">สุทธิ {hours(sum.net)} · ปกติ {hours(sum.normal)} · OT {hours(sum.ot)}</p>}
    {privateReason&&<p>หมายเหตุการลา: {privateReason}</p>}
  </>;
}
