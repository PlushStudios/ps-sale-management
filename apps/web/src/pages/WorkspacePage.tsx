import {useCallback, useEffect, useState} from 'react';
import {api} from '../lib/api.ts';
import type {Me, Schedule} from '../lib/api.ts';
import {dayLabel, daysIn, monday, plusDays} from '../lib/dates.ts';

export function WorkspacePage({me,openSchedule}:{me:Me;openSchedule:()=>void}){
  const [data,setData]=useState<Schedule|null>(null), [error,setError]=useState('');
  const from=monday(me.today);
  const load=useCallback(()=>{api.schedule(from,plusDays(from,20)).then(d=>{setData(d);setError('');},(e:Error)=>setError(e.message));},[from]);
  useEffect(load,[load]);
  if(error) return <div className="error" role="alert">{error} <button onClick={load}>ลองใหม่</button></div>;
  if(!data) return <p role="status">กำลังโหลดตารางของคุณ…</p>;
  const branchName=(id:string)=>data.branches.find(b=>b.id===id)?.name??'—';
  const mine=data.planned.filter(d=>d.employeeId===me.employeeId).sort((a,b)=>a.date.localeCompare(b.date));
  const next=mine.find(d=>d.date>=me.today&&d.segments.length), pending=data.actual.filter(d=>d.employeeId===me.employeeId&&d.review==='PENDING_REVIEW');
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
      <div className="panel"><h2>⏱ เวลาทำงานจริงของฉัน</h2>
        {pending.length?pending.map(d=><div key={d.date} className="task"><span><b>{dayLabel(d.date)}</b><br/><small>{d.segments.map(s=>`${s.start}–${s.end}`).join(', ')||d.status}</small></span><span className="status">รอยืนยัน</span></div>):<p className="muted">ไม่มีรายการรอยืนยันในสัปดาห์นี้</p>}
      </div>
    </div>
    <div className="panel"><h2>💰 My Earnings</h2><p className="muted">ยังไม่เปิดใช้ในรอบแรก</p></div>
  </>;
}
