import {useCallback, useEffect, useRef, useState} from 'react';
import {isNonWorking} from '../../../../packages/schedule/rules.ts';
import type {Kind} from '../../../../packages/schedule/rules.ts';
import {ActualHours} from '../components/ActualHours.tsx';
import {DayEditor} from '../components/DayEditor.tsx';
import {Fairness} from '../components/Fairness.tsx';
import {Staffing} from '../components/Staffing.tsx';
import type {ActualMode} from '../lib/actual.ts';
import {api} from '../lib/api.ts';
import type {Day, HistoryItem, Me, Schedule} from '../lib/api.ts';
import {dayLabel, daysIn, hours, move, rangeOf, weekday, weekdayNames} from '../lib/dates.ts';
import type {Mode} from '../lib/dates.ts';

type Tab='Calendar'|ActualMode|'Fairness';
const TABS:readonly Tab[]=['Calendar','Actual Hours','OT','Assignment'];
export type Selection=Readonly<{employeeId:string;date:string;kind:Kind;adding?:boolean}>;
export const statusText=(s:string)=>s==='LEAVE'?'ลา':s;

export function SchedulePage({me}:{me:Me}){
  const [tab,setTab]=useState<Tab>('Calendar'), [mode,setMode]=useState<Mode>('Week'), [date,setDate]=useState(me.today);
  const [branch,setBranch]=useState(''), [employee,setEmployee]=useState('');
  const [data,setData]=useState<Schedule|null>(null), [history,setHistory]=useState<HistoryItem[]>([]);
  const [error,setError]=useState(''), [toast,setToast]=useState(''), [open,setOpen]=useState<Selection|null>(null);
  const {from,to}=rangeOf(mode,date), request=useRef(0);

  const load=useCallback(async()=>{
    const id=++request.current;
    try{
      const [schedule,events]=await Promise.all([api.schedule(from,to),api.history()]);
      if(id===request.current){setData(schedule);setHistory(events);setError('');}
    }catch(e){if(id===request.current) setError((e as Error).message);}
  },[from,to]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{if(!toast) return;const t=setTimeout(()=>setToast(''),4000);return()=>clearTimeout(t);},[toast]);

  const ready=data?.from===from&&data.to===to?data:null;
  const change=(fn:()=>void)=>{setOpen(null);fn();};
  const done=(message:string)=>{setOpen(null);setToast(message);void load();};
  const visible=(d:Day)=>(!employee||d.employeeId===employee)&&(!branch||isNonWorking(d.status)||d.status==='LEAVE'||d.segments.some(s=>s.branchId===branch));

  return <>
    <div className="tabs" role="group" aria-label="มุมมองตารางงาน">
      {(me.role==='ADMINISTRATOR'?[...TABS,'Fairness' as const]:TABS).map(t=><button key={t} className={tab===t?'selected':''} aria-pressed={tab===t} onClick={()=>change(()=>setTab(t))}>{t}</button>)}
    </div>
    <div className="panel">
      <h2>ตารางงานพนักงาน</h2>
      <div className="rosterfilters filter-inline">
        <label>สาขา<select value={branch} onChange={e=>change(()=>setBranch(e.target.value))}><option value="">All Branches</option>{data?.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label>พนักงาน<select value={employee} onChange={e=>change(()=>setEmployee(e.target.value))}><option value="">All Employees</option>{data?.employees.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>รูปแบบ<select value={mode} onChange={e=>change(()=>setMode(e.target.value as Mode))}><option>Day</option><option>Week</option><option>Month</option></select></label>
        <label>เลือกวันที่<input type="date" value={date} onChange={e=>{const v=e.target.value;if(v) change(()=>setDate(v));}}/></label>
        {ready?.canWrite&&tab==='Calendar'&&<button className="primary" onClick={()=>setOpen({employeeId:employee||ready.employees[0]!.id,date,kind:'PLANNED',adding:true})}>+ เพิ่ม / แก้กะ</button>}
      </div>
      <div className="bar roster-range">
        <button aria-label="ช่วงก่อนหน้า" onClick={()=>change(()=>setDate(move(mode,date,-1)))}>‹</button>
        <b aria-live="polite">{dayLabel(from)}{from!==to&&` – ${dayLabel(to)}`} · {to.slice(0,4)}</b>
        <button aria-label="ช่วงถัดไป" onClick={()=>change(()=>setDate(move(mode,date,1)))}>›</button>
      </div>
      {error&&<div className="error" role="alert">{error} <button onClick={()=>void load()}>ลองใหม่</button></div>}
      {!ready?!error&&<p role="status">กำลังโหลดตาราง…</p>
        :tab==='Calendar'?<>
          <Calendar data={ready} mode={mode} branch={branch} detailed={!!employee} today={me.today} visible={visible} onOpen={setOpen}/>
          {open&&<DayEditor key={`${open.kind}${open.employeeId}${open.date}${open.adding}`} me={me} data={ready} selection={open} onSelect={setOpen} onClose={()=>setOpen(null)} onDone={done} onReload={load}/>}
          <Staffing data={ready} date={date} branch={branch} onSaved={done}/>
        </>:tab==='Fairness'?<Fairness from={from} to={to} branch={branch} employee={employee}/>:<>
          {open&&<DayEditor key={`${open.kind}${open.employeeId}${open.date}`} me={me} data={ready} selection={open} onSelect={setOpen} onClose={()=>setOpen(null)} onDone={done} onReload={load}/>}
          <ActualHours mode={tab} data={ready} today={me.today} date={date} branch={branch} employee={employee} onOpen={setOpen}/>
        </>}
    </div>
    <details className="section"><summary>ประวัติการเปลี่ยนแปลง</summary>
      {history.length?<ul className="history">{history.map(h=><li key={h.id}><b>{h.action} · {h.label}</b><small>{new Date(h.at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'})} · {h.actor}</small><small>เดิม: {h.before}</small><small>ใหม่: {h.after}</small>{h.reason&&<small>เหตุผล: {h.reason}</small>}</li>)}</ul>:<p className="muted">ยังไม่มีการเปลี่ยนแปลง</p>}
    </details>
    {toast&&<div className="toast" role="status">{toast}</div>}
  </>;
}

function Calendar({data,mode,branch,detailed,today,visible,onOpen}:{data:Schedule;mode:Mode;branch:string;detailed:boolean;today:string;visible:(d:Day)=>boolean;onOpen:(s:Selection)=>void}){
  const days=daysIn(data.from,data.to), branches=data.branches.filter(b=>!branch||b.id===branch);
  const name=(id:string)=>data.employees.find(e=>e.id===id)?.name??'—';
  const branchName=(id:string)=>data.branches.find(b=>b.id===id)?.name??'—';
  const person=(d:Day)=><button key={d.employeeId} className="roster-name" aria-label={`${name(d.employeeId)} ${dayLabel(d.date)}`} onClick={()=>onOpen({employeeId:d.employeeId,date:d.date,kind:'PLANNED'})}>{name(d.employeeId)}</button>;
  return <>
    <p className="muted">ตารางกะที่วางแผน · สัปดาห์เริ่มวันจันทร์ · กดชื่อเพื่อดูรายละเอียด</p>
    {mode==='Month'&&<div className="roster-weekday" aria-hidden="true">{weekdayNames.map(n=><span key={n}>{n}</span>)}</div>}
    <div className={`roster-week roster-calendar ${mode==='Month'?'month':''} ${mode==='Day'?'single':''} ${detailed?'':'team'}`}>
      {mode==='Month'&&Array.from({length:weekday(data.from)},(_,i)=><div key={i} className="roster-blank" aria-hidden="true"/>)}
      {days.map(day=>{
        const records=data.planned.filter(d=>d.date===day&&visible(d)), off=records.filter(d=>!d.segments.length);
        return <div key={day} className={`roster-day ${day===today?'current':''}`}>
          <div className="roster-date">{dayLabel(day)}{day===today&&<span> วันนี้</span>}</div>
          {detailed?records.map(d=><button key={d.employeeId} className={`roster-shift ${d.segments.length?'':'off'}`} onClick={()=>onOpen({employeeId:d.employeeId,date:day,kind:'PLANNED'})}>
              <b>{name(d.employeeId)}</b><span className="roster-status">{statusText(d.status)}</span>
              {d.segments.map((s,i)=><span key={i}>{branchName(s.branchId)}<br/><strong className="shift-time">{s.start}–{s.end}</strong><br/><small>พัก {s.breakMin} นาที · {s.assignment}</small></span>)}
              {d.segments.length>0&&<small>สุทธิ {hours(d.totals.net)}</small>}
            </button>)
          :<>{branches.map(b=>{
              const people=records.filter(d=>d.segments.some(s=>s.branchId===b.id)), short=data.staffing[day]?.rows.find(r=>r.branchId===b.id)?.shortBy;
              return <div key={b.id} className="roster-branch"><small>{b.name}</small><div className="roster-names">{people.length?people.map(person):<span className="muted">—</span>}</div>{!!short&&<span className="short">⚠ ขาด {short} คน</span>}</div>;
            })}
            {off.length>0&&<div className="roster-branch off-group"><small>ไม่เข้ากะ</small><div className="roster-names">{off.map(person)}</div></div>}</>}
          {detailed&&!records.length&&<small className="muted">ไม่มีกะ</small>}
        </div>;
      })}
    </div>
    <div className="roster-legend"><span>WD ทำงาน</span><span>HD ครึ่งวัน</span><span>OFF / Leave วันหยุด</span><span>Transfer สลับสาขา</span></div>
  </>;
}
