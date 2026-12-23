import {ops, useLoad} from '../lib/ops.ts';
import {Loading} from './Parts.tsx';

export function Fairness({from,to,branch,employee}:{from:string;to:string;branch:string;employee:string}){
  const {data,error,loading,reload}=useLoad(()=>ops.fairness({from,to,branchId:branch}),`${from}|${to}|${branch}`);
  if(!data) return <Loading error={error} reload={reload} what="ข้อมูล"/>;
  const rows=data.rows.filter(r=>!employee||r.id===employee), pending=rows.reduce((n,r)=>n+r.pending,0);
  const charts=[['วันทำงาน','วัน','#006e94',(r:typeof rows[number])=>r.days],['วันเสาร์–อาทิตย์','วัน','#805625',(r:typeof rows[number])=>r.weekend],['OT','ชม.','#ed2263',(r:typeof rows[number])=>r.otMin/60],['วันยอดขายสูง','วัน','#27845c',(r:typeof rows[number])=>r.highDays],['Live','วัน','#a95028',(r:typeof rows[number])=>r.live],['Substitute','วัน','#578a98',(r:typeof rows[number])=>r.substitute]] as const;
  return <div className={loading?'stale':''}>
    {error&&<Loading error={error} reload={reload} what=""/>}
    <h2>Fairness · Opportunity review</h2><small className="muted">เวลาจริงที่ยืนยันแล้วในช่วงและสาขาที่เลือก{pending>0&&` · ไม่รวม ${pending} รายการที่รอยืนยัน`}</small>
    <div className="fair-charts">{charts.map(([name,unit,color,value])=>{const max=Math.max(0,...rows.map(value));
      return <div className="fair-chart" key={name}><h3>{name}</h3>{rows.map(r=><div className="fair-row" key={r.id}><span>{r.name}</span><div className="fair-track"><i style={{width:`${max?value(r)/max*100:0}%`,background:color}}/></div><b>{value(r)} {unit}</b></div>)}<div className="fair-axis"><span>0</span><span>{max} {unit}</span></div></div>;})}</div>
    <p className="muted">วันยอดขายสูง = ยอดสาขาตั้งแต่ 120% ของค่าเฉลี่ย 28 วันก่อนหน้า · ใช้ทบทวนโอกาสทำงาน ไม่ใช่คะแนนตัดสิน · ต้องดูความพร้อม คุณสมบัติ และเหตุผลการจัดกะก่อนสรุป</p>
  </div>;
}
