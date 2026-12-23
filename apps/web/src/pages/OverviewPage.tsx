import {useState} from 'react';
import type {ReactNode} from 'react';
import type {Me} from '../lib/api.ts';
import {dayLabel, plusDays} from '../lib/dates.ts';
import {countryName, money, number, ops, percent, useLoad} from '../lib/ops.ts';
import type {OverviewData} from '../lib/ops.ts';
import {Bars, BranchSelect, Export, Loading, Mom, Ring, Section, color} from '../components/Parts.tsx';

const SECTIONS=[['trend','📈 Sales Trend'],['quality','🧾 Sales Quality Analytics'],['branch','🎯 ยอดขายรายสาขา'],['share','🏬 Sales Contribution by Branch'],['collections','📦 Sales Mix by Collection'],['products','🏆 Top 5 Product Seller'],
  ['customer','🌏 ลูกค้าและ Traffic'],['hours','🕒 Peak Shopping Hours'],['payment','💳 Payment Methods'],['promotion','🏷️ Promotion Performance'],['completeness','📋 Data Completeness']] as const;
type Key=typeof SECTIONS[number][0];
const WIDE=new Set<Key>(['trend','quality','collections','products','customer']);
type Layout=Readonly<{order:Key[];hidden:Key[]}>;
const STORE='ps-dashboard', ALL=SECTIONS.map(s=>s[0]);
/** Personal card order only; it never changes what the server sends. */
function readLayout():Layout{
  try{
    const v=JSON.parse(localStorage.getItem(STORE)??'') as Layout, known=(list:unknown)=>Array.isArray(list)?ALL.filter(k=>list.includes(k)):[];
    const order=(v.order as Key[]).filter(k=>ALL.includes(k));
    return {order:[...new Set([...order,...ALL])],hidden:known(v.hidden)};
  }catch{return {order:ALL,hidden:[]};}
}
const range=(preset:string,today:string)=>{const last=plusDays(today,-1);return preset==='day'?[last,last]:preset==='week'?[plusDays(last,-6),last]:[last.slice(0,8)+'01',last];};

export function OverviewPage({me}:{me:Me}){
  const [dates,setDates]=useState(()=>range('month',me.today)), [branchId,setBranch]=useState(''), [channel,setChannel]=useState(''), [layout,setLayout]=useState(readLayout);
  const [from,to]=dates as [string,string], days=(Date.parse(to)-Date.parse(from))/86400000+1, valid=!!from&&!!to&&days>=1&&days<=90;
  const {data,error,loading,reload}=useLoad(()=>valid?ops.overview({from,to,branchId,channel}):Promise.reject(new Error('เลือกช่วงวันที่ 1–90 วัน')),`${from}|${to}|${branchId}|${channel}`);
  const save=(next:Layout)=>{setLayout(next);try{localStorage.setItem(STORE,JSON.stringify(next));}catch{/* private mode: keep for this visit */}};
  const up=(k:Key)=>{const order=[...layout.order], i=order.indexOf(k);if(i>0){order.splice(i,1);order.splice(i-1,0,k);save({...layout,order});}};
  return <>
    <div className="hero"><small>BUSINESS PERFORMANCE</small><h2>ภาพรวมบริษัท</h2></div>
    <div className="panel bar filter-inline">
      <label>จาก <input type="date" value={from} max={to} onChange={e=>setDates([e.target.value,to])}/></label><label>ถึง <input type="date" value={to} min={from} onChange={e=>setDates([from,e.target.value])}/></label>
      {[['day','วันล่าสุด'],['week','7 วัน'],['month','เดือนนี้']].map(([k,t])=><button key={k} onClick={()=>setDates(range(k!,me.today))}>{t}</button>)}
      <BranchSelect branches={data?.allBranches??[]} value={branchId} onChange={setBranch}/>
      <label>ช่องทาง <select value={channel} onChange={e=>setChannel(e.target.value)}><option value="">ทุกช่องทาง</option>{['Offline','Online','Pop-up','Wholesale'].map(c=><option key={c}>{c}</option>)}</select></label>
      {data?.canExport&&<Export choices={[['ภาพรวม',{kind:'overview',from,to,branchId}]]}/>}
    </div>
    {error&&<Loading error={error} reload={reload} what=""/>}
    {!data?!error&&<Loading error="" reload={reload} what="ภาพรวม"/>:<div aria-busy={loading} className={loading||error?'stale':''}>
      <Kpis d={data}/>
      <div className="overviewgrid">{layout.order.filter(k=>!layout.hidden.includes(k)).map(k=><div key={k} data-section={k} className={`overviewcell ${WIDE.has(k)?'wide':''}`}><Section title={SECTIONS.find(s=>s[0]===k)![1]}>{card(k,data)}</Section></div>)}</div>
      <Section title="📝 Store Notes · หมายเหตุหน้าร้าน" open={false}>{data.notes.length?data.notes.map((n,i)=><div className="task" key={i}><span><b>{dayLabel(n.date)} · {n.branch}</b><br/><small>{[...n.tags,n.note].filter(Boolean).join(' · ')}</small></span></div>):<p className="muted">ยังไม่มีหมายเหตุในช่วงที่เลือก</p>}</Section>
      <Section title="🎛️ ปรับ Dashboard" open={false}><p className="muted">จำเฉพาะในเบราว์เซอร์นี้</p>{layout.order.map((k,i)=><div key={k}><label><input type="checkbox" checked={!layout.hidden.includes(k)} onChange={e=>save({...layout,hidden:e.target.checked?layout.hidden.filter(x=>x!==k):[...layout.hidden,k]})}/> {SECTIONS.find(s=>s[0]===k)![1]}</label><button aria-label={`เลื่อน ${k} ขึ้น`} disabled={!i} onClick={()=>up(k)}>↑</button></div>)}</Section>
    </div>}
  </>;
}
function Kpis({d}:{d:OverviewData}){
  const k=d.kpi, gap=k.targetSatang!==null&&k.netSatang!==null?Math.max(0,k.targetSatang-k.netSatang):null;
  const cards:[string,string,ReactNode][]=[
    ['💰 Net Sales',money(k.netSatang),<>ยอดขายสุทธิ <Mom value={d.growth?.net??null}/></>],['🎯 Sales Target',money(k.targetSatang),d.through?`เป้าหมายถึง ${d.through}`:'เป้าหมายยอดขาย'],['🏆 Achievement',percent(k.achievement),gap===null?'N/A':gap?`ยอดที่ขาด ${money(gap)}`:'ถึงเป้าแล้ว'],
    ['🧾 Transactions',number(k.bills),<>จำนวนบิล <Mom value={d.growth?.bills??null}/></>],['📦 QTY',number(k.qty),<>จำนวนชิ้น <Mom value={d.growth?.qty??null}/></>],['👥 Conversion',percent(k.conversion),'ซื้อจริง ÷ เข้าร้าน'],
    ['ATV / ATP',`${money(k.atvSatang)} / ${money(k.atpSatang)}`,'ต่อบิล / ต่อชิ้น'],['Cancelled Orders',number(k.cancelled),k.cancelRate===null?'N/A':`${percent(k.cancelRate,2)} ของออเดอร์`],['🛒 UPT',number(k.upt,2),'ชิ้นเฉลี่ยต่อบิล']];
  return <div className="kpi9">{cards.map(([t,v,s])=><div className="panel" key={t}><div className="muted">{t}</div><div className="big">{v}</div><div className="green">{s}</div></div>)}</div>;
}
function card(k:Key,d:OverviewData):ReactNode{
  switch(k){
    case 'trend': return <Trend d={d}/>;
    case 'quality': return <Quality d={d}/>;
    case 'branch': return <div className="panel"><h2>Sales &amp; Target</h2>{d.branches.map((b,i)=>{const r=b.targetSatang?b.netSatang/b.targetSatang:null;return <div key={b.id}><p><b>{b.name}</b> · {d.through?money(b.netSatang):'N/A'} / {money(b.targetSatang)}</p><div className="scale"><div style={{width:`${Math.min(100,(r??0)*80)}%`,background:['#27845c','#006E94','#A95028','#ED2263'][i%4]}}/><i/></div><p className="right">{r===null?'N/A':`${percent(r)} Target`}</p></div>;})}<small>เส้นแนวตั้ง = 100% Target · สเกล 125%{d.branches.every(b=>b.targetSatang===null)&&' · เป้าหมายตั้งรายสาขา จึงไม่แสดงเมื่อกรองช่องทาง'}</small></div>;
    case 'share': return <div className="panel"><h2>สัดส่วนยอดขายรายสาขา</h2><Ring items={d.branches.map(b=>({name:b.name,value:b.netSatang,note:money(b.netSatang)}))} center={money(d.kpi.netSatang)}/><small>100% ของสาขาที่เลือก ไม่ใช่เป้าหมาย</small></div>;
    case 'collections': return <Mix d={d}/>;
    case 'products': return <Top d={d}/>;
    case 'customer': {const t=d.traffic, known=t.reported>0, counted=t.nations.reduce((n,x)=>n+x.count,0), top=t.nations.filter(n=>n.code!=='ZZ'), rest=[...top.slice(6)].reduce((n,x)=>n+x.count,0), unknown=(t.nations.find(n=>n.code==='ZZ')?.count??0)+Math.max(0,t.buyer-counted);
      return <><div className="grid">{([['Passerby',t.passer,'ลูกค้าเดินผ่าน'],['Visitors',t.visitor,`Capture ${t.passer?percent(t.visitor/t.passer):'N/A'}`],['Purchasers',t.buyer,`Conversion ${t.visitor?percent(t.buyer/t.visitor):'N/A'}`]] as const).map(([a,v,s])=><div className="panel" key={a}><div className="muted">{a}</div><div className="big">{known?number(v):'N/A'}</div><div className="green">{s}</div></div>)}</div>
        <div className="panel"><h2>Nationality</h2><Ring items={[...top.slice(0,6).map(n=>({name:countryName(n.code).split(' / ')[0]!,value:n.count})),{name:'Others',value:rest},{name:'Unknown',value:unknown}].filter(x=>x.value).map(x=>({...x,note:`${number(x.value)} คน`}))} center={`${number(t.buyer)} คน`}/><small>จากรายงานที่ส่งแล้ว {t.reported} / {t.expected} ฉบับ · ไม่รวมวันที่ยังไม่ส่ง และไม่แยกตามช่องทาง</small></div></>;}
    case 'hours': return <Heat d={d}/>;
    case 'payment': return <div className="panel"><h2>Payment mix</h2><Ring items={d.payments.map(p=>({name:p.id,value:p.netSatang,note:money(p.netSatang)}))} center={money(d.kpi.netSatang)}/></div>;
    case 'promotion': return <div className="panel"><h2>Promotion analytics</h2><p>N/A — รอข้อมูลการใช้โปรโมชั่นจาก ZORT</p><small className="muted">ไม่เดาว่าบิลใดใช้โปรโมชั่น</small></div>;
    case 'completeness': return <div className="panel"><h2>ความครบถ้วน</h2><p>ยอดขาย: {d.source}</p><p>ข้อมูลถึง: {d.through??'ยังไม่มีในช่วงนี้'} · ซิงก์รายวัน 09:00 น.</p><p>รายงานลูกค้า: ส่งแล้ว {d.traffic.reported} / {d.traffic.expected}</p><p>ค่าคอม: ประมาณการ</p></div>;
  }
}
function Trend({d}:{d:OverviewData}){
  const points=d.trend.map((t,i)=>({...t,i})).filter(t=>t.netSatang!==null), max=Math.max(1,...points.map(p=>p.netSatang!)), n=Math.max(1,d.trend.length-1);
  const x=(i:number)=>60+i/n*720, y=(v:number)=>200-v/max*175;
  if(!points.length) return <div className="panel"><p className="muted">N/A — ยังไม่มียอดขายในช่วงที่เลือก</p></div>;
  const labels=[...new Set([0,Math.round(n/2),d.trend.length-1])];
  return <div className="panel"><h2>แนวโน้มยอดขายรายวัน</h2>
    <svg viewBox="0 0 800 230" role="img" aria-label={`ยอดขายรายวัน สูงสุด ${money(max)}`}>
      {[0,0.5,1].map(g=><g key={g}><line x1="60" x2="780" y1={y(max*g)} y2={y(max*g)} stroke="#e4ded6"/><text x="54" y={y(max*g)+4} textAnchor="end" fontSize="11" fill="#6a625b">{number(max*g/100000,0)}K</text></g>)}
      <polyline points={points.map(p=>`${x(p.i)},${y(p.netSatang!)}`).join(' ')} fill="none" stroke="#006E94" strokeWidth="3" strokeLinejoin="round"/>
      {points.map(p=><circle key={p.date} cx={x(p.i)} cy={y(p.netSatang!)} r={points.length>45?2:4} fill="#006E94"><title>{`${p.date} · ${money(p.netSatang)}`}</title></circle>)}
      {labels.map(i=><text key={i} x={x(i)} y="222" textAnchor={i===0?'start':i===d.trend.length-1&&i?'end':'middle'} fontSize="11" fill="#6a625b">{d.trend[i]!.date.slice(5)}</text>)}
    </svg>
    <small>{d.comparedTo?`MoM เทียบ ${d.comparedTo.from} ถึง ${d.comparedTo.to} (จำนวนวันเท่ากัน) · YoY: N/A`:'MoM / YoY: N/A'}</small></div>;
}
function Quality({d}:{d:OverviewData}){
  const q=d.quality, total=d.kpi.cancelled??0, part=(n:number)=>`${n} · ${percent(total?n/total:null)}`;
  return <div className="panel"><div className="quality-kpis"><div><small>All orders</small><strong>{number(d.kpi.placed)}</strong><small>ในช่วงที่เลือก</small></div><div><small>Cancelled</small><strong>{number(d.kpi.cancelled)}</strong><small>{percent(d.kpi.cancelRate,2)}</small></div><div><small>Cancelled value</small><strong>{money(d.kpi.cancelledSatang)}</strong><small>ไม่ได้รวมใน Net Sales</small></div></div>
    <div className="quality-summary"><span>ยกเลิก {number(total)} / {number(d.kpi.placed)} ออเดอร์ ({percent(d.kpi.cancelRate,2)})</span><div className="quality-ratio"><span style={{width:`${(d.kpi.cancelRate??0)*100}%`}}/></div><small>สัดส่วนยกเลิกเทียบ 100% ของออเดอร์</small></div>
    <details className="section quality-details"><summary>Expand analysis</summary>
      <div className="quality-location"><div className="chartheading"><div><h3>Cancelled rate by branch / channel</h3><small>อัตรายกเลิก = จำนวนยกเลิก / ออเดอร์ทั้งหมดของสาขาหรือช่องทางนั้น</small></div><div className="gauge-key"><span><i style={{background:'#a95028'}}/>ยกเลิก</span><span><i style={{background:'#e8e3da'}}/>ไม่ยกเลิก</span></div></div>
        <div className="cancel-gauges">{q.byPlace.map(p=>{const r=p.cancelled/p.placed;return <div className="cancel-gauge" key={p.id}><b>{p.id}</b><div className="donut rate" style={{background:`conic-gradient(#a95028 0% ${r*100}%,#e8e3da ${r*100}% 100%)`}}><div className="donut-center"><strong>{percent(r,2)}</strong><small>Cancelled</small></div></div><span><b>{p.cancelled}</b> / {p.placed} orders</span></div>;})}</div></div>
      <div className="quality-grid quality-pair"><div className="quality-chart"><h3>Cancellation reasons</h3><small>สาเหตุ · จำนวนออเดอร์และสัดส่วนของออเดอร์ยกเลิก</small><Bars tone="#a95028" of={Math.max(...q.reasons.map(r=>r.count),1)} items={q.reasons.map(r=>({name:r.id,value:r.count,note:part(r.count)}))}/></div>
        <div className="quality-chart"><h3>Cancelled by Product Name</h3><small>นับ 1 รุ่นหลักต่อออเดอร์ · แสดง 8 อันดับแรก</small><Bars tone="#006e94" of={Math.max(...q.products.map(r=>r.count),1)} items={q.products.map(r=>({name:r.id,value:r.count,note:part(r.count)}))}/></div></div>
      <p className="muted quality-foot">Return / refund: N/A จนกว่าจะมีข้อมูลจากระบบจริง</p></details></div>;
}
type Metric='QTY'|'Net Sales';
const valueOf=(m:Metric,x:{qty:number;netSatang:number})=>m==='QTY'?x.qty:x.netSatang, show=(m:Metric,v:number)=>m==='QTY'?`${number(v)} ชิ้น`:money(v);
const MetricSelect=({label,value,onChange}:{label:string;value:Metric;onChange:(m:Metric)=>void})=><label>{label} <select value={value} onChange={e=>onChange(e.target.value as Metric)}><option>QTY</option><option>Net Sales</option></select></label>;
function Mix({d}:{d:OverviewData}){
  const [metric,setMetric]=useState<Metric>('QTY'), [collection,setCollection]=useState(''), [all,setAll]=useState(false);
  const groups=[...d.collections].sort((a,b)=>valueOf(metric,b)-valueOf(metric,a)), total=groups.reduce((n,x)=>n+valueOf(metric,x),0);
  const products=d.products.filter(p=>!collection||p.collection===collection).sort((a,b)=>valueOf(metric,b)-valueOf(metric,a)), base=products.reduce((n,x)=>n+valueOf(metric,x),0), shown=all?products:products.slice(0,8);
  return <div className="panel"><div className="mix-filter"><MetricSelect label="แสดงตาม" value={metric} onChange={setMetric}/><small>ใช้สาขาและช่วงวันที่จากตัวกรองภาพรวมเดียวกัน</small></div>
    <div className="mix-compare"><div className="mix-chart"><h3>Sales Mix by Collection</h3><small>สัดส่วนต่อยอดรวมทั้งหมด</small><Ring items={groups.map(g=>({name:g.id,value:valueOf(metric,g),note:show(metric,valueOf(metric,g))}))} center={show(metric,total)}/></div>
      <div className="mix-chart"><div className="mix-product-head"><div><h3>Sales Mix by Product</h3><small>เรียงจากมากไปน้อย</small></div><label>Collection <select value={collection} onChange={e=>setCollection(e.target.value)}><option value="">All</option>{d.collections.map(c=><option key={c.id}>{c.id}</option>)}</select></label></div>
        <div className="mix-product-list"><Bars of={base} items={shown.map(p=>({name:`${p.product} · ${p.collection}`,value:valueOf(metric,p),note:`${percent(base?valueOf(metric,p)/base:null)} · ${show(metric,valueOf(metric,p))}`}))}/></div>
        <div className="mix-product-footer"><small>ฐาน 100%: {collection||'สินค้าทั้งหมด'} · {show(metric,base)}</small>{products.length>8&&<button onClick={()=>setAll(!all)}>{all?'แสดง 8 อันดับแรก':`แสดงสินค้าทั้งหมด (${products.length})`}</button>}</div></div></div></div>;
}
function Top({d}:{d:OverviewData}){
  const [metric,setMetric]=useState<Metric>('QTY'), [collection,setCollection]=useState(''), total=d.products.reduce((n,p)=>n+p.netSatang,0);
  const list=d.products.filter(p=>!collection||p.collection===collection).sort((a,b)=>valueOf(metric,b)-valueOf(metric,a)||a.product.localeCompare(b.product)).slice(0,5);
  return <div className="panel"><h2>Top Best Sellers</h2><div className="bar filter-inline"><MetricSelect label="Rank by" value={metric} onChange={setMetric}/><label>Collection <select value={collection} onChange={e=>setCollection(e.target.value)}><option value="">All</option>{d.collections.map(c=><option key={c.id}>{c.id}</option>)}</select></label></div>
    {list.length?<div className="rankgrid">{list.map((p,i)=><div className="panel" key={p.product}><h2>#{i+1} {p.product}</h2><svg className="illustration" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="44" fill="#fff"/><path d="M28 72c14 2 22-8 28-20l10 8c8 8 18 10 28 12v8H28z" fill={color(i)}/><path d="M26 82h70v5H26z" fill="#15110B"/></svg><p>{p.collection} · {number(p.qty)} ชิ้น</p><b>{money(p.netSatang)}</b><p className="muted">Share: {percent(total?p.netSatang/total:null)} · Stock: N/A</p></div>)}</div>:<p className="muted">N/A — ไม่มีข้อมูล</p>}
    <small>ภาพเป็นตัวอย่าง · Stock รอข้อมูลจาก ZORT</small></div>;
}
function Heat({d}:{d:OverviewData}){
  const max=Math.max(...d.hours.flatMap(h=>h.days));
  if(!max) return <div className="panel"><p className="muted">N/A — ไม่มีข้อมูล</p></div>;
  return <div className="panel"><h2>จำนวนบิลตามวันและชั่วโมง</h2><div className="heatmap"><div className="heat-time">เวลา</div>{Array.from({length:7},(_,i)=><span key={i}/>)}
    {d.hours.map(h=>[<div className="heat-time" key={h.hour}>{h.hour}:00</div>,...h.days.map((n,i)=>{const a=0.08+n/max*0.87;return <div className="heat-cell" key={`${h.hour}-${i}`} style={{background:`rgba(0,110,148,${a.toFixed(2)})`,color:a>0.62?'#fff':'#15110B'}}>{n}</div>;})])}
    <div className="heat-time">วัน</div>{['Mo','Tu','We','Th','Fr','Sa','Su'].map(w=><div className="heat-day" key={w}>{w}</div>)}</div>
    <div className="heat-key"><span>เบาบาง</span><div/><span>หนาแน่น</span></div><small className="muted">รวมทุกวันในช่วงที่เลือก จากเวลาในบิล ไม่ใช่จำนวนคนเดินผ่าน</small></div>;
}
