import {useState} from 'react';
import type {Me} from '../lib/api.ts';
import {ops, timeLabel, useAction} from '../lib/ops.ts';
import type {ActionData, Go} from '../lib/ops.ts';
import {Loading, Notice} from '../components/Parts.tsx';
import {StatusBoard} from './ReportPage.tsx';

export const REQUEST_LABEL:Record<string,string>={WORK:'เวลาทำงาน / ตาราง',LEAVE:'ขอลา',PAY:'รายได้ของฉัน',CONFIDENTIAL:'เรื่องส่วนตัวถึง Administrator เท่านั้น'};
export type Feed={data:ActionData|null;error:string;reload:()=>Promise<unknown>};
export function TaskList({tasks,go,limit=99}:{tasks:ActionData['tasks'];go:Go;limit?:number}){
  if(!tasks.length) return <p className="muted">ไม่มีงานค้าง</p>;
  return <>{tasks.slice(0,limit).map(t=><div className="task" key={t.id}><span><b>{t.title}</b><br/><small>{t.detail}</small></span><span className={`status ${t.level==='pending'?'':t.level}`}>{t.level==='bad'?'เลยกำหนด':'รอดำเนินการ'}</span><button onClick={()=>go(t.page,{...(t.branchId?{branchId:t.branchId}:{}),...(t.date?{date:t.date}:{})})}>เปิดงาน</button></div>)}{tasks.length>limit&&<p className="muted">และอีก {tasks.length-limit} รายการ</p>}</>;
}
export function ActionsPage({me,feed,go,start=0}:{me:Me;feed:Feed;go:Go;start?:number}){
  const staff=me.role==='STAFF', [tab,setTab]=useState(start), {data,error,reload}=feed;
  if(!data) return <Loading error={error} reload={reload} what="งาน"/>;
  const tabs=staff?['งานของฉัน','ส่งคำขอส่วนตัว']:['งานค้าง','Approvals','Monthly Close','Private Request'], open=data.requests.filter(r=>r.status==='OPEN'&&!r.mine).length;
  const counts=staff?[data.tasks.length,0]:[data.tasks.length,data.approvals.length,0,open], late=data.tasks.filter(t=>t.level==='bad').length;
  return <>
    {error&&<Loading error={error} reload={reload} what=""/>}
    <div className="tabs">{tabs.map((t,i)=><button key={t} className={i===tab?'selected':''} aria-pressed={i===tab} onClick={()=>setTab(i)}>{t}{counts[i]?` (${counts[i]})`:''}</button>)}</div>
    {tab===0&&<>{!staff&&<div className="grid">{([['รายงานเลยกำหนด',late],['รออนุมัติ',data.approvals.length],['คำขอส่วนตัวที่ยังไม่ตอบ',open]] as const).map(([t,n])=><div className="panel" key={t}><div className="muted">{t}</div><div className="big">{n}</div></div>)}</div>}
      <div className="panel"><h2>{staff?'งานของฉัน':'Tasks · งานที่ต้องดำเนินการ'}</h2><TaskList tasks={data.tasks} go={go}/><p className="muted">กำหนดส่งรายงาน 13:00 น. ของวันถัดไป · หน้านี้ตรวจใหม่ทุก 15 นาทีขณะเปิดแอป</p></div>
      <div className="panel"><h2>สถานะเอกสารทุกสาขา · {data.statuses.date}</h2><StatusBoard rows={data.statuses.rows}/></div></>}
    {!staff&&tab===1&&<Approvals data={data} reload={reload}/>}
    {!staff&&tab===2&&(data.closing?<div className="panel"><h2>Payroll Closing Center · {data.closing.month}</h2>{([['เวลาจริงรอยืนยัน',`${data.closing.pendingHours} วัน`],['ยังไม่ตรวจยอด',`${data.closing.estimated} คน`],['ตรวจแล้ว รอ Administrator อนุมัติ',`${data.closing.reviewed} คน`],['อนุมัติและล็อกแล้ว',`${data.closing.approved} / ${data.closing.people} คน`]] as const).map(([a,b])=><div className="task" key={a}><span>{a}</span><b>{b}</b></div>)}<p className="muted">ระบบไม่จ่ายหรือโอนเงิน</p><button onClick={()=>go('earnings')}>เปิดหน้ารายได้</button></div>:null)}
    {tab===(staff?1:3)&&<Requests me={me} data={data} reload={reload}/>}
  </>;
}
function Approvals({data,reload}:{data:ActionData;reload:()=>Promise<unknown>}){
  const [reasons,setReasons]=useState<Record<string,string>>({}), {busy,message,run}=useAction(reload);
  return <div className="panel"><h2>รออนุมัติ</h2><Notice message={message}/>{data.approvals.map(a=>{const reason=reasons[a.id]??'', act=(approve:boolean)=>void run(()=>ops.decide({type:a.type,id:a.id,approve,reason}),approve?'อนุมัติแล้ว':'บันทึกว่าไม่อนุมัติแล้ว');
    return <div className="task" key={a.id}><span><b>{a.title}</b><br/><small>{a.detail} · โดย {a.by}</small></span>{a.allowed?<><input aria-label={`เหตุผล ${a.title}`} placeholder="เหตุผล (ต้องมีเมื่อไม่อนุมัติ)" maxLength={500} value={reason} onChange={e=>setReasons({...reasons,[a.id]:e.target.value})}/><button className="primary" disabled={busy} onClick={()=>act(true)}>อนุมัติ</button><button disabled={busy||!reason.trim()} onClick={()=>act(false)}>ไม่อนุมัติ</button></>:<span className="status">รอผู้มีสิทธิ์คนอื่น</span>}</div>;})}
    {!data.approvals.length&&<p className="muted">ไม่มีรายการรออนุมัติ</p>}<p className="muted">อนุมัติรายการที่ตนเองส่งไม่ได้</p></div>;
}
function Requests({me,data,reload}:{me:Me;data:ActionData;reload:()=>Promise<unknown>}){
  const [kind,setKind]=useState('WORK'), [text,setText]=useState(''), [replies,setReplies]=useState<Record<string,string>>({}), {busy,message,run}=useAction(reload);
  return <><Notice message={message}/>
    <div className="panel"><h2>ส่งคำขอส่วนตัว</h2><div className="rosterfilters"><label>ประเภท<select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(REQUEST_LABEL).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label></div><label className="full-label">รายละเอียด<textarea maxLength={1000} value={text} onChange={e=>setText(e.target.value)}/></label>
      <p className="muted">{kind==='CONFIDENTIAL'?'เห็นเฉพาะคุณและ Administrator':'เห็นเฉพาะคุณ Manager และ Administrator'} · ไม่ต้องใส่รายละเอียดสุขภาพ · คำขอลาไม่เปลี่ยนตารางเอง ผู้จัดการต้องแก้ในตารางงาน</p><button className="primary" disabled={busy||!text.trim()} onClick={()=>void run(()=>ops.sendRequest({kind,message:text}),'ส่งคำขอแล้ว').then(ok=>{if(ok) setText('');})}>ส่งคำขอ</button></div>
    <div className="panel"><h2>{me.role==='STAFF'?'คำขอของฉัน':'คำขอทั้งหมดที่เห็นได้'}</h2>{data.requests.map(r=>{const reply=replies[r.id]??'', answer=(done:boolean)=>void run(()=>ops.answerRequest({id:r.id,done,reply}),'ตอบคำขอแล้ว');
      return <div className="task" key={r.id}><span><b>{REQUEST_LABEL[r.kind]} · {r.by}</b><br/>{r.message}<br/><small>{timeLabel(r.at)}{r.reply?` · ${r.decidedBy}: ${r.reply}`:''}</small></span><span className={`status ${r.status==='DONE'?'good':r.status==='REJECTED'?'bad':''}`}>{r.status==='DONE'?'ดำเนินการแล้ว':r.status==='REJECTED'?'ไม่อนุมัติ':'รอตอบ'}</span>
        {r.status==='OPEN'&&!r.mine&&me.role!=='STAFF'&&<><input aria-label={`คำตอบถึง ${r.by}`} placeholder="คำตอบ" maxLength={500} value={reply} onChange={e=>setReplies({...replies,[r.id]:e.target.value})}/><button className="primary" disabled={busy||!reply.trim()} onClick={()=>answer(true)}>ดำเนินการแล้ว</button><button disabled={busy||!reply.trim()} onClick={()=>answer(false)}>ไม่อนุมัติ</button></>}</div>;})}
      {!data.requests.length&&<p className="muted">ยังไม่มีคำขอ</p>}</div></>;
}
