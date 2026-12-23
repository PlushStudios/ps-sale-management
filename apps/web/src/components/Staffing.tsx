import {useState} from 'react';
import {api} from '../lib/api.ts';
import type {Schedule} from '../lib/api.ts';
import {dayLabel} from '../lib/dates.ts';

const COLORS=['#006E94','#805625','#E5C29C','#ED2263','#A95028','#F1DEE0'];

export function Staffing({data,date,branch,onSaved}:{data:Schedule;date:string;branch:string;onSaved:(message:string)=>void}){
  const [editing,setEditing]=useState<string|null>(null), [value,setValue]=useState(''), [error,setError]=useState('');
  const day=data.staffing[date];
  if(!day) return null;
  const rows=day.rows.filter(r=>!branch||r.branchId===branch), total=rows.reduce((n,r)=>n+r.planned,0);
  const name=(id:string)=>data.branches.find(b=>b.id===id)?.name??'—', color=(id:string)=>COLORS[data.branches.findIndex(b=>b.id===id)%COLORS.length]!;
  const unique=new Set(data.planned.filter(d=>d.date===date&&d.segments.some(s=>!branch||s.branchId===branch)).map(d=>d.employeeId)).size;
  let at=0;const stops=rows.map(r=>{const from=at;at+=total?r.planned/total*100:0;return `${color(r.branchId)} ${from}% ${at}%`;});
  async function save(branchId:string){
    if(!/^\d{1,2}$/.test(value)){setError('จำนวนคนต้องเป็นจำนวนเต็ม 0–99');return;}
    try{await api.target({branchId,date,count:Number(value),expectedVersion:data.targetVersions[`${branchId}|${date}`]??0});setEditing(null);setError('');onSaved('บันทึกจำนวนคนที่ต้องการแล้ว');}
    catch(e){setError((e as Error).message);}
  }
  return <details className="section" open><summary>จำนวนพนักงานตามสาขา · {dayLabel(date)}</summary>
    <div className="staffing-mix">
      <div className="staffing-donut">
        <div className="donut staffing-ring" role="img" aria-label={`จัดคนลงสาขา ${total} รายการ`} style={{background:total?`conic-gradient(${stops.join(',')})`:'#eee'}}><div className="donut-center"><strong>{total}</strong><small>คน–สาขา</small></div></div>
        <small>พนักงานไม่ซ้ำ {unique} คน</small>
      </div>
      <div className="staffing-legend">
        <div className="staffing-head"><span>สาขา</span><span>จำนวน / เป้าหมาย</span><span>สัดส่วน</span><span/></div>
        {rows.map(r=><div key={r.branchId} className="staffing-line">
          <span className="label-dot"><i style={{background:color(r.branchId)}}/>{name(r.branchId)}</span>
          {editing===r.branchId?<input type="number" min={0} max={99} autoFocus aria-label={`จำนวนคนที่ต้องการ ${name(r.branchId)}`} value={value} onChange={e=>setValue(e.target.value)} onKeyDown={e=>{if(e.key==='Enter') void save(r.branchId);if(e.key==='Escape') setEditing(null);}}/>
            :<strong>{r.planned} คน{r.target===null?'':` / ${r.target}`}<br/>{r.target===null?<small className="muted">ยังไม่ตั้งเป้า</small>:r.shortBy?<span className="short">⚠ ขาด {r.shortBy} คน</span>:<small className="green">ครบ</small>}</strong>}
          <span>{total?(100*r.planned/total).toFixed(1):'0.0'}%</span>
          {data.canWrite?editing===r.branchId?<button onClick={()=>void save(r.branchId)}>บันทึก</button>:<button aria-label={`กำหนดจำนวนพนักงาน ${name(r.branchId)}`} onClick={()=>{setEditing(r.branchId);setValue(r.target===null?'':String(r.target));setError('');}}>แก้ไข</button>:<span/>}
        </div>)}
        {error&&<p className="error" role="alert">{error}</p>}
      </div>
    </div>
    <p className="muted staffing-note">คิดจากแผนของวันที่เลือก · ผู้ที่ทำงานสองสาขานับในแต่ละสาขา แต่พนักงานไม่ซ้ำนับคนเดียว</p>
  </details>;
}
