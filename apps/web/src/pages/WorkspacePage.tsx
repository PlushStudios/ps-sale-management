import {useCallback, useEffect, useState} from 'react';
import {api} from '../lib/api.ts';
import type {Me, Schedule} from '../lib/api.ts';
import {ops, useLoad} from '../lib/ops.ts';
import type {Go} from '../lib/ops.ts';
import {Loading} from '../components/Parts.tsx';
import {TaskList} from './ActionsPage.tsx';
import type {Feed} from './ActionsPage.tsx';
import {IncomePanel, MonthInput} from './EarningsPage.tsx';
import {dayLabel, daysIn, monday, plusDays} from '../lib/dates.ts';

export function WorkspacePage({me,feed,go}:{me:Me;feed:Feed;go:Go}){
  const openSchedule=()=>go('schedule'), [month,setMonth]=useState(me.today.slice(0,7));
  const income=useLoad(()=>ops.earnings({month}),month), own=income.data?.rows[0];
  const [data,setData]=useState<Schedule|null>(null), [error,setError]=useState('');
  const from=monday(me.today);
  const load=useCallback(()=>{api.schedule(from,plusDays(from,20)).then(d=>{setData(d);setError('');},(e:Error)=>setError(e.message));},[from]);
  useEffect(load,[load]);
  if(error) return <div className="error" role="alert">{error} <button onClick={load}>ลองใหม่</button></div>;
  if(!data) return <p role="status">กำลังโหลดตารางของคุณ…</p>;
  const branchName=(id:string)=>data.branches.find(b=>b.id===id)?.name??'—';
  const mine=data.planned.filter(d=>d.employeeId===me.employeeId).sort((a,b)=>a.date.localeCompare(b.date));
  const next=mine.find(d=>d.date>=me.today&&d.segments.length);
  return <>
    <div className="hero"><small>MY WORKSPACE · {me.today}</small><h2>สวัสดี {me.name}</h2></div>
    <div className="staff-top">
      <div className="panel"><h2>📅 ตารางงานของฉัน</h2>
        <div className="today-shift">{next?<><span>{next.date===me.today?'กะวันนี้':`กะถัดไป · ${dayLabel(next.date)}`}</span>{next.segments.map((s,i)=><span key={i}><b>{s.start}–{s.end}</b><br/><small>{branchName(s.branchId)} · พัก {s.breakMin} นาที · {s.assignment}</small></span>)}</>:<span>ยังไม่มีกะถัดไป</span>}</div>
        <div className="personal-week">{daysIn(from,plusDays(from,6)).map(date=>{
          const d=mine.find(x=>x.date===date);
          return <button key={date} className={`personal-day ${date===me.today?'current':''}`} onClick={openSchedule}><b>{dayLabel(date)}</b><strong>{d?.status??'—'}</strong>{d?.segments.map((s,i)=><small key={i}>{s.start}–{s.end}<br/>{branchName(s.branchId)}</small>)}{!d&&<small>ยังไม่จัดกะ</small>}</button>;})}</div>
        <button onClick={openSchedule}>เปิดปฏิทินเต็ม</button>
      </div>
      <div className="panel"><h2>งานของฉัน</h2>
        {feed.data?<TaskList tasks={feed.data.tasks} go={go} limit={5}/>:<Loading error={feed.error} reload={feed.reload} what="งาน"/>}
      </div>
    </div>
    <div className="panel"><div className="earnings-title"><h2>💰 My Earnings</h2><MonthInput value={month} today={me.today} onChange={setMonth}/></div>
      {income.error&&<Loading error={income.error} reload={income.reload} what=""/>}
      {income.data&&own?<><p className="muted">ยอดประมาณการจากข้อมูลจำลองและอัตราตัวอย่าง</p><IncomePanel d={income.data} row={own}/></>:!income.error&&<Loading error="" reload={income.reload} what="รายได้"/>}</div>
  </>;
}
