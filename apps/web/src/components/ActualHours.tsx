import type {ReactNode} from 'react';
import type {Segment} from '../../../../packages/schedule/rules.ts';
import {actualRows, summarize} from '../lib/actual.ts';
import type {ActualMode, ActualRow} from '../lib/actual.ts';
import type {Day, Schedule} from '../lib/api.ts';
import {dayLabel, hours} from '../lib/dates.ts';
import {statusText} from '../pages/SchedulePage.tsx';
import type {Selection} from '../pages/SchedulePage.tsx';

type Props={mode:ActualMode;data:Schedule;today:string;date:string;branch:string;employee:string;onOpen:(s:Selection)=>void};
const HEADS:Record<ActualMode,readonly string[]>={
  'Actual Hours':['Staff','สาขา','แผนกะ','เวลาทำงานจริง','ปกติ','OT','สถานะ','รายละเอียด'],
  OT:['Staff','สาขา','เวลาทำงานจริง','OT','สถานะ','รายละเอียด'],
  Assignment:['Staff','สาขา / งาน','ช่วงเวลา','แหล่งข้อมูล / สถานะ','รายละเอียด']
};
const RULE:Record<ActualMode,string>={
  'Actual Hours':'เวลาสุทธิ = ออก − เข้า − เวลาพัก · OT แยกจากเวลาปกติ · แสดงถึงวันนี้เท่านั้น',
  OT:'แสดงเฉพาะช่วงที่มี OT · OT แยกจากชั่วโมงถ่วงน้ำหนักค่าคอม · แสดงถึงวันนี้เท่านั้น',
  Assignment:'แสดงงานตามช่วงกะ · แผนกะยังไม่ใช่เวลาทำงานจริง'
};
const EMPTY:Record<ActualMode,string>={'Actual Hours':'ไม่มีรายการในช่วงและตัวกรองที่เลือก',OT:'ไม่มี OT ที่บันทึกในช่วงและตัวกรองที่เลือก',Assignment:'ไม่มีรายการในช่วงและตัวกรองที่เลือก'};
const GRID:Record<ActualMode,string>={'Actual Hours':'actual',OT:'ot',Assignment:'assignment'};

export function ActualHours({mode,data,today,date:selected,branch,employee,onOpen}:Props){
  const rows=actualRows(data,{mode,today,branch,employee}), sum=summarize(rows);
  const branchName=(id:string)=>data.branches.find(b=>b.id===id)?.name??'—';
  const branchesOf=(segments:readonly Segment[])=>[...new Set(segments.map(s=>branchName(s.branchId)))].join(', ')||'—';
  const dates=[...new Set(rows.map(r=>r.date))];
  const stat=(label:string,value:string,note?:string)=><div className="shift-stat"><span>{label}</span><strong>{value}</strong>{note&&<small>{note}</small>}</div>;
  const cell=(label:string,content:ReactNode,extra='')=><div className={`shift-cell ${extra}`}><span className="shift-mobile-label">{label}</span>{content}</div>;
  const time=(segments:readonly Segment[],day:Day|undefined,none:string)=>segments.length?segments.map((s,i)=><div key={i} className="shift-segment">{segments.length>1&&<small>{branchName(s.branchId)}</small>}<b>{s.start} – {s.end}</b><small>พัก {s.breakMin} นาที</small></div>):<span className="muted">{day?statusText(day.status):none}</span>;

  function row({date,person,plan,actual,planned,worked,totals}:ActualRow){
    const pill=<span className={`shift-pill ${!actual?'neutral':actual.review==='VERIFIED'?'good':'pending'}`}>{!actual?'ยังไม่บันทึก':actual.review==='VERIFIED'?'ยืนยันแล้ว':'รอยืนยัน'}</span>;
    const day=actual??plan, status=day&&<small className="shift-status">{statusText(day.status)}</small>;
    const staff=cell('Staff',<b>{person.name}</b>,'shift-person');
    // Actual time cannot be recorded ahead, so a future day opens its plan instead.
    const kind=date>today?'PLANNED':'ACTUAL', verb=!data.canWrite?'ดู':kind==='ACTUAL'?'ดู / บันทึก':'ดู / แก้ไข';
    const action=cell('รายละเอียด',<button className="shift-action" aria-label={`${verb.replace(' / ','หรือ')} ${person.name} ${dayLabel(date)}`} onClick={()=>onOpen({employeeId:person.id,date,kind})}>{verb}</button>,'shift-link');
    if(mode==='Assignment'){
      const source=actual?worked:planned;
      return <div key={person.id} className="shift-row">{staff}
        {cell('สาขา / งาน',source.length?source.map((s,i)=><div key={i} className="shift-segment"><b>{s.assignment}</b><small>{branchName(s.branchId)}</small></div>):<span className="muted">{day?statusText(day.status):'—'}</span>)}
        {cell('ช่วงเวลา',source.length?time(source,day,'—'):'—')}
        {cell('แหล่งข้อมูล / สถานะ',<><span className="shift-source">{actual?'เวลาจริง':'แผนกะ · ยังไม่ยืนยัน'}</span>{pill}{status}</>)}
        {action}</div>;
    }
    const ot=mode==='OT', moved=!ot&&!!actual?.segments.length&&!!plan?.segments.length&&branchesOf(actual.segments)!==branchesOf(plan.segments);
    return <div key={person.id} className="shift-row">{staff}
      {cell('สาขา',<><span>{branchesOf(actual?worked:planned)}</span>{moved&&<small>ต่างจากแผน: {branchesOf(plan.segments)}</small>}</>)}
      {!ot&&cell('แผนกะ',time(planned,plan,'ไม่มีแผน'))}
      {cell('เวลาทำงานจริง',time(worked,actual,'ยังไม่บันทึก'))}
      {!ot&&cell('ชั่วโมงปกติ',<b className="shift-number">{actual?hours(totals.normal):'—'}</b>)}
      {cell('OT',<b className={`shift-number ${totals.ot?'ot-number':''}`}>{actual?hours(totals.ot):'—'}</b>)}
      {cell('สถานะ',<>{pill}{ot&&status}</>)}
      {action}</div>;
  }
  return <>
    <div className="shift-stats">{mode==='OT'?<>
        {stat('OT รวม',hours(sum.ot))}{stat('พนักงานที่มี OT',`${sum.people} คน`)}{stat('รายการ OT',`${rows.length} รายการ`)}{stat('รอยืนยัน',`${sum.pending} รายการ`)}
      </>:mode==='Assignment'?<>
        {stat('รายการงาน',`${rows.length} รายการ`)}{stat('เวลาจริง',`${sum.recorded} รายการ`)}{stat('แผนกะ / ยังไม่บันทึก',`${rows.length-sum.recorded} รายการ`)}{stat('รอยืนยัน',`${sum.pending} รายการ`)}
      </>:<>
        {stat('ชั่วโมงปกติ',sum.recorded?hours(sum.normal):'—','เฉพาะรายการที่บันทึก')}{stat('OT',sum.recorded?hours(sum.ot):'—','แยกจากชั่วโมงปกติ')}
        {stat('บันทึกแล้ว',`${sum.recorded} / ${rows.length} รายการ`,'ถึงวันนี้')}{stat('รอยืนยัน',`${sum.pending} รายการ`,`ยืนยันแล้ว ${sum.verified} รายการ`)}
      </>}</div>
    <p className="muted shift-rule">{RULE[mode]}</p>
    {!rows.length&&<p>{EMPTY[mode]}</p>}
    <div className="shift-groups">{dates.map((date,i)=>{
      const group=rows.filter(r=>r.date===date), recorded=group.filter(r=>r.actual).length;
      const open=mode==='Assignment'?dates.length===1||recorded>0||date===selected:i>=dates.length-7;
      return <details key={mode+date} className="shift-day" open={open}>
        <summary><span><b>{dayLabel(date)}</b><small>{date}</small></span><span className="shift-day-count">{recorded} / {group.length} บันทึกแล้ว</span></summary>
        <div className={`shift-grid ${GRID[mode]}`}>
          <div className="shift-head">{HEADS[mode].map(h=><span key={h}>{h}</span>)}</div>
          {group.map(row)}
        </div></details>;
    })}</div>
  </>;
}
