import {useState} from 'react';
import type {FormEvent} from 'react';
import type {Me} from '../lib/api.ts';
import {ops, useAction, useLoad} from '../lib/ops.ts';
import type {PromotionData} from '../lib/ops.ts';
import {BranchSelect, Export, Loading, Notice} from '../components/Parts.tsx';

type Item=PromotionData['items'][number];
type Draft={id?:string;name:string;type:string;detail:string;branchIds:string[];from:string;to:string;expectedVersion:number};
const STATE:Record<string,string>={DRAFT:'Draft',PENDING:'รออนุมัติ',REJECTED:'ไม่อนุมัติ',ARCHIVED:'เก็บเข้าคลัง',Active:'Active',Upcoming:'Upcoming',Ended:'Ended'};
export function PromotionPage({me}:{me:Me}){
  const {data,error,reload}=useLoad(ops.promotions,''), {busy,message,run}=useAction(reload);
  const [branch,setBranch]=useState(''), [state,setState]=useState('All'), [draft,setDraft]=useState<Draft|null>(null);
  if(!data) return <Loading error={error} reload={reload} what="โปรโมชั่น"/>;
  const stateOf=(p:Item)=>p.phase??p.status, name=(id:string)=>data.branches.find(b=>b.id===id)?.name??'—';
  const filters=['All','Active','Upcoming','Ended',...(data.canWrite||me.role!=='STAFF'?['DRAFT','PENDING','REJECTED','ARCHIVED']:[])];
  const shown=data.items.filter(p=>(!branch||p.branchIds.includes(branch))&&(state==='All'?p.status!=='ARCHIVED':stateOf(p)===state));
  const edit=(p?:Item)=>setDraft(p?{id:p.id,name:p.name,type:p.type,detail:p.detail,branchIds:[...p.branchIds],from:p.from,to:p.to,expectedVersion:p.version}:{name:'',type:data.types[0]??'',detail:'',branchIds:branch?[branch]:data.branches.map(b=>b.id),from:me.today,to:me.today,expectedVersion:0});
  const save=(e:FormEvent)=>{e.preventDefault();if(draft) void run(()=>ops.savePromotion(draft),'บันทึก Draft แล้ว').then(ok=>{if(ok) setDraft(null);});};
  return <>
    <div className="panel"><h2>Promotion Quick View</h2><div className="bar filter-inline"><BranchSelect branches={data.branches} value={branch} onChange={setBranch}/><label>สถานะ <select value={state} onChange={e=>setState(e.target.value)}>{filters.map(f=><option key={f} value={f}>{f==='All'?'ทั้งหมด':STATE[f]}</option>)}</select></label>{data.canWrite&&<button className="primary" onClick={()=>edit()}>+ สร้างโปรโมชั่น</button>}{data.canExport&&<Export choices={[['โปรโมชั่น',{kind:'promotions'}]]}/>}</div></div>
    <Notice message={message}/>
    {draft&&<form className="panel" onSubmit={save}><h2>{draft.id?'แก้ไขโปรโมชั่น':'สร้างโปรโมชั่น'}</h2>
      <div className="rosterfilters"><label>ชื่อ<input required maxLength={80} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label><label>ประเภท<select value={draft.type} onChange={e=>setDraft({...draft,type:e.target.value})}>{[...new Set([draft.type,...data.types])].map(t=><option key={t}>{t}</option>)}</select></label><label>วันเริ่ม<input type="date" required value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label><label>วันจบ<input type="date" required min={draft.from} value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/></label></div>
      <label className="full-label">สินค้าและเงื่อนไข<textarea required maxLength={200} value={draft.detail} onChange={e=>setDraft({...draft,detail:e.target.value})}/></label>
      <div>{data.branches.map(b=><label key={b.id}><input type="checkbox" checked={draft.branchIds.includes(b.id)} onChange={e=>setDraft({...draft,branchIds:e.target.checked?[...draft.branchIds,b.id]:draft.branchIds.filter(x=>x!==b.id)})}/> {b.name}</label>)}</div>
      <p className="muted">บันทึกเป็น Draft ก่อน พนักงานเห็นหลัง Administrator อนุมัติ · ถ้าแก้รายการที่อนุมัติแล้ว ฉบับเดิมใช้ต่อจนกว่าฉบับใหม่จะผ่าน</p>
      <button className="primary" disabled={busy||!draft.branchIds.length}>บันทึก Draft</button> <button type="button" onClick={()=>setDraft(null)}>ยกเลิก</button></form>}
    <div className="grid">{shown.map(p=><div className="panel" key={p.id}><span className="tag">{STATE[stateOf(p)]}</span><h2>{p.name}</h2><p>{p.detail}</p><p className="muted">{p.type} · {p.branchIds.length===data.branches.length?'ทุกสาขา':p.branchIds.map(name).join(', ')}<br/>{p.from} ถึง {p.to}{'by' in p&&<><br/>โดย {p.by}</>}</p>
      {data.canWrite&&<div className="bar filter-inline">{(p.status==='DRAFT'||p.status==='REJECTED'||p.status==='APPROVED')&&<button disabled={busy} onClick={()=>edit(p)}>แก้ไข</button>}{p.status==='DRAFT'&&<button disabled={busy} onClick={()=>void run(()=>ops.movePromotion({id:p.id,action:'submit',expectedVersion:p.version}),'ส่งอนุมัติแล้ว')}>ส่งอนุมัติ</button>}{p.status!=='ARCHIVED'&&(p.status!=='APPROVED'||me.role==='ADMINISTRATOR')&&<button disabled={busy} onClick={()=>{if(confirm(`เก็บ "${p.name}" เข้าคลัง? พนักงานจะไม่เห็นรายการนี้`)) void run(()=>ops.movePromotion({id:p.id,action:'archive',expectedVersion:p.version}),'เก็บเข้าคลังแล้ว');}}>เก็บเข้าคลัง</button>}</div>}</div>)}</div>
    {!shown.length&&<p className="muted">ไม่มีโปรโมชั่นตามตัวกรองนี้</p>}
  </>;
}
