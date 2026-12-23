import {useEffect, useState} from 'react';
import type {ChangeEvent} from 'react';
import type {Me} from '../lib/api.ts';
import {plusDays} from '../lib/dates.ts';
import {COUNTRIES, changeLabel, countryName, money, ops, percent, timeLabel, toSatang, useAction, useLoad} from '../lib/ops.ts';
import type {ReportData, Target} from '../lib/ops.ts';
import {Loading, Notice, Section, Track} from '../components/Parts.tsx';

type Full=NonNullable<ReportData['report']>;
type Doc=Full['docs'][number];
type Payment=Full['verification'][number]['payment'];
const DOC_LABEL:Record<Doc['status'],string>={MISSING:'ยังไม่มี',UPLOADED:'มีภาพแล้ว',NOT_APPLICABLE:'ไม่เกี่ยวข้อง',PENDING:'รอเอกสาร'};
const STATUS={DRAFT:'ยังไม่ส่ง',SUBMITTED:'ส่งแล้ว · รอตรวจ',VERIFIED:'ตรวจแล้ว'}, TONE={DRAFT:'bad',SUBMITTED:'',VERIFIED:'good'};
const chip=(s:string)=>s==='MATCHED'?['verified','Matched']:s==='DISCREPANCY'?['mismatch','Discrepancy']:['pending','Pending'];

export function StatusBoard({rows,onOpen}:{rows:ReportData['statuses'];onOpen?:(branchId:string)=>void}){
  return <><div className="branch-docs">{rows.map(s=><div className="branch-doc" key={s.branchId}><b>{s.name}</b><span className={`status ${s.missing?'bad':'good'}`}>{s.missing?`เอกสารขาด ${s.missing}`:'เอกสารครบ'}</span><small>รายงาน: {STATUS[s.status]}{s.overdue?' · เลยกำหนด':''}</small>{onOpen&&<button onClick={()=>onOpen(s.branchId)}>เปิด</button>}</div>)}</div>
    <small className="muted">แสดงสถานะรวมทุกสาขา · ไม่แสดงเอกสารหรือข้อมูลบุคคลของสาขาอื่น</small></>;
}
export function ReportPage({me,target,onDirty}:{me:Me;target:Target;onDirty:(v:boolean)=>void}){
  const [branchId,setBranch]=useState(target.branchId??''), [date,setDate]=useState(target.date??plusDays(me.today,-1)), [dirty,markDirty]=useState(false);
  const setDirty=(v:boolean)=>{markDirty(v);onDirty(v);};
  const {data,error,loading,reload}=useLoad(async()=>{
    const r=await ops.report(branchId,date);
    // Staff start at the branch they are scheduled at.
    const mine=!branchId&&!r.report?r.myBranches[0]:undefined;
    return mine?ops.report(mine,date):r;
  },`${branchId}|${date}`);
  // Our own save keeps the form (photos, step, message) open; anyone else's newer version starts a fresh form.
  const [kept,setKept]=useState<Record<string,string>>({});
  const leave=()=>!dirty||confirm('ยังไม่ได้บันทึกรายงานนี้ ต้องการเปลี่ยนโดยไม่บันทึกหรือไม่');
  const open=(id:string)=>{if(id!==data?.branchId&&leave()){setDirty(false);setBranch(id);}};
  if(!data) return <Loading error={error} reload={reload} what="รายงาน"/>;
  const r=data.report, versionKey=r?`${r.branchId}|${r.date}|${r.version}`:'', formKey=kept[versionKey]??versionKey;
  return <>
    <div className="panel"><h2>สาขาและวันที่รายงาน</h2><div className="rosterfilters">
      <label>สาขา<select value={data.branchId} onChange={e=>open(e.target.value)}>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>วันที่ขาย<input type="date" value={date} max={me.today} min={plusDays(me.today,-89)} onChange={e=>{if(e.target.value&&leave()){setDirty(false);setDate(e.target.value);}}}/></label></div>
      <p>{r&&<><span className={`status ${TONE[r.status]}`}>{STATUS[r.status]}</span> · </>}กำหนดส่ง 13:00 น. ของวันถัดไป{data.overdue&&r?.status==='DRAFT'?' · เลยกำหนดแล้ว':''} · เตือนในแอปทุก 15 นาทีเมื่อยังขาด</p></div>
    {error&&<Loading error={error} reload={reload} what=""/>}
    <div className="panel"><h2>สถานะเอกสารทุกสาขา</h2><StatusBoard rows={data.statuses} onOpen={open}/></div>
    {r?<Editor key={formKey} onSaved={v=>setKept(k=>({...k,[`${r.branchId}|${r.date}|${v}`]:formKey}))} data={data} report={r} busy={loading} reload={reload} onDirty={setDirty}/>
      :<div className="panel"><h2>ไม่มีสิทธิ์ดูรายละเอียด</h2><p className="muted">คุณไม่ได้มีกะที่สาขานี้ในวันที่เลือก จึงเห็นเฉพาะสถานะรวม</p></div>}
  </>;
}

function Editor({data,report:r,busy:loading,reload,onDirty,onSaved}:{onSaved:(version:number)=>void;data:ReportData;report:Full;busy:boolean;reload:()=>Promise<unknown>;onDirty:(v:boolean)=>void}){
  const [docs,setDocs]=useState<Doc[]>([...r.docs]), [photos,setPhotos]=useState<string[][]>(()=>r.docs.map(()=>[])), [step,setStep]=useState(0), [skip,setSkip]=useState('');
  const [amounts,setAmounts]=useState<Record<string,string>>(()=>Object.fromEntries(r.verification.map(v=>[v.payment,v.document===null?'':String(v.document/100)])));
  const [traffic,setTraffic]=useState(()=>({passer:r.traffic.passer?.toString()??'',visitor:r.traffic.visitor?.toString()??'',buyer:r.traffic.buyer?.toString()??''}));
  const [nations,setNations]=useState(()=>r.nations.length||!data.canWrite?r.nations.map(n=>({code:n.code,count:String(n.count)})):[{code:'TH',count:''}]);
  const [tags,setTags]=useState<string[]>([...r.tags]), [note,setNote]=useState(r.note), [find,setFind]=useState(''), [pick,setPick]=useState(''), [confirming,setConfirming]=useState(false), [reason,setReason]=useState('');
  const [fix,setFix]=useState(''), [fixFiles,setFixFiles]=useState(0), [touched,setTouched]=useState(false);
  const {busy,message,run}=useAction(async()=>{setTouched(false);onDirty(false);await reload();});
  const keep=(work:Promise<{version:number}>)=>work.then(x=>onSaved(x.version));
  const write=data.canWrite, off=!write||busy||loading;
  const edit=<A extends unknown[]>(f:(...a:A)=>void)=>(...a:A)=>{setTouched(true);onDirty(true);setConfirming(false);f(...a);};
  useEffect(()=>{if(!touched) return;const warn=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[touched]);
  const doc=docs[step]!, setDoc=edit((d:Doc)=>setDocs(docs.map((x,i)=>i===step?d:x)));
  async function addPhotos(e:ChangeEvent<HTMLInputElement>){
    const files=[...e.target.files??[]].filter(f=>f.type.startsWith('image/')&&f.size<=15e6);e.target.value='';if(!files.length) return;
    const urls=await Promise.all(files.map(f=>new Promise<string>((ok,no)=>{const x=new FileReader();x.onload=()=>ok(String(x.result));x.onerror=()=>no(x.error);x.readAsDataURL(f);})));
    setPhotos(photos.map((p,i)=>i===step?[...p,...urls].slice(0,20):p));
  }
  function confirmPhotos(){setDoc({status:'UPLOADED',files:photos[step]!.length||doc.files,reason:''});if(step<5) setStep(step+1);}
  function skipDoc(){
    if(!skip) return;
    setDoc(skip==='PENDING'?{status:'PENDING',files:0,reason:''}:{status:'NOT_APPLICABLE',files:0,reason:skip});setSkip('');if(step<5) setStep(step+1);
  }
  const whole=(t:string)=>t.trim()===''?null:Number(t), n=(k:keyof typeof traffic)=>whole(traffic[k]);
  const amount=(p:Payment)=>amounts[p]!.trim()===''?null:toSatang(amounts[p]!)??Number.NaN;
  const input=()=>{
    const list={} as Record<Payment,number|null>;
    for(const v of r.verification){const a=amount(v.payment);if(Number.isNaN(a)) throw new Error(`ยอด ${v.payment} ไม่ถูกต้อง ใส่ตัวเลขและทศนิยมไม่เกิน 2 ตำแหน่ง`);list[v.payment]=a;}
    return {branchId:r.branchId,date:r.date,docs,amounts:list,traffic:{passer:n('passer'),visitor:n('visitor'),buyer:n('buyer')},nations:nations.filter(x=>x.count.trim()!=='').map(x=>({code:x.code,count:Number(x.count)})),tags,note,expectedVersion:r.version};
  };
  const live=r.verification.map(v=>{const a=amount(v.payment), diff=v.reference===null||a===null||Number.isNaN(a)?null:a-v.reference;return {...v,difference:diff,status:diff===null?'PENDING':diff?'DISCREPANCY':'MATCHED'};});
  const counted=(s:string)=>live.filter(v=>v.status===s).length, rate=(a:number|null,b:number|null)=>a!==null&&b?percent(a/b):'—', ready=docs.filter(d=>d.status==='UPLOADED'||d.status==='NOT_APPLICABLE').length;
  const matches=COUNTRIES.filter(c=>!nations.some(x=>x.code===c.code)&&c.label.toLowerCase().includes(find.trim().toLowerCase()));
  const added=pick&&matches.some(c=>c.code===pick)?pick:matches[0]?.code;
  return <>
    <Notice message={message}/>{message&&!message.ok&&<button onClick={()=>void reload()}>โหลดข้อมูลล่าสุด</button>}
    <div className="panel"><h2>Photo Upload Wizard · {step+1} / 6</h2><p className="muted">ภาพแสดงในหน้านี้เท่านั้น ระบบบันทึกแค่จำนวนภาพ เพราะยังไม่ได้เชื่อม Google Drive ของบริษัท</p><Track value={ready/6}/>
      <div className="bar wizard">{docs.map((d,i)=><button key={i} aria-current={i===step?'step':undefined} aria-label={`${data.docNames[i]} ${DOC_LABEL[d.status]}`} className={i===step?'on':''} onClick={()=>{setStep(i);setSkip('');}}>{i+1} {d.status==='UPLOADED'?'✓':d.status==='NOT_APPLICABLE'?'–':''}</button>)}</div>
      <h2>{data.docNames[step]}</h2><p>{data.required[step]?'บังคับ':'ตามเงื่อนไข'} · {DOC_LABEL[doc.status]}{doc.files?` ${doc.files} ภาพ`:''}{doc.reason?` · ${doc.reason}`:''}</p>
      {write&&<><div className="bar filter-inline"><label className="filebtn">📷 ถ่ายภาพ<input type="file" accept="image/*" capture="environment" disabled={off} onChange={e=>void addPhotos(e)}/></label><label className="filebtn">เลือกภาพ<input type="file" accept="image/*" multiple disabled={off} onChange={e=>void addPhotos(e)}/></label></div>
        <div className="photos">{photos[step]!.map((src,i)=><figure key={i}><img src={src} alt={`${data.docNames[step]} ภาพที่ ${i+1}`}/><button aria-label={`ลบภาพที่ ${i+1}`} onClick={()=>setPhotos(photos.map((p,k)=>k===step?p.filter((_,j)=>j!==i):p))}>ลบ</button></figure>)}</div>
        <p>OCR: ยังไม่เชื่อมต่อ · ตรวจภาพด้วยตนเอง</p><button className="primary" disabled={off||!photos[step]!.length} onClick={confirmPhotos}>ยืนยันภาพและไปต่อ</button>
        <div className="bar filter-inline"><select aria-label="เหตุผลที่ข้าม" value={skip} disabled={off} onChange={e=>setSkip(e.target.value)}><option value="">เลือกเหตุผลที่ข้าม</option>{!data.required[step]&&<option value="ไม่มีรายการ / ไม่เกี่ยวข้อง">ไม่มีรายการ / ไม่เกี่ยวข้อง</option>}<option value="PENDING">รอเอกสาร</option></select><button disabled={off||!skip} onClick={skipDoc}>ข้าม Step</button></div></>}
      <div className="bar filter-inline"><button disabled={!step} onClick={()=>setStep(step-1)}>ย้อนกลับ</button><button disabled={step===5} onClick={()=>setStep(step+1)}>ถัดไป</button>{write&&<button disabled={off} onClick={()=>void run(async()=>keep(ops.saveReport(input())),'บันทึก Draft แล้ว')}>บันทึก Draft</button>}</div></div>
    <Section title="Document Verification"><div className="verification"><div className="verification-top"><div><b>สถานะตรวจสอบยอดเอกสาร</b><small>ยอดอ้างอิงจำลอง · เฉพาะเงินที่รับหน้าร้าน</small></div></div>
      <div className="verify-summary"><div className="verified"><span>Matched</span><strong>{counted('MATCHED')}</strong></div><div className="pending"><span>Pending</span><strong>{counted('PENDING')}</strong></div><div className="mismatch"><span>Discrepancy</span><strong>{counted('DISCREPANCY')}</strong></div></div>
      <div className="verify-table"><div className="verify-head"><span>Payment</span><span>Reference</span><span>Document amount</span><span>Difference</span><span>Status</span></div>{live.map(v=>{const [tone,label]=chip(v.status);return <div className="verify-row" key={v.payment}><b className="verify-payment">{v.payment}</b><div className="verify-ref"><small>Reference</small><b>{money(v.reference,2)}</b></div>
        <label className="verify-input"><small>Document amount</small><input inputMode="decimal" aria-label={`ยอดเอกสาร ${v.payment}`} disabled={off} value={amounts[v.payment]} onChange={e=>edit(setAmounts)({...amounts,[v.payment]:e.target.value})}/></label><div className="verify-diff"><small>Difference</small><b>{v.difference===null?'—':money(v.difference,2)}</b></div><div className="verify-state"><span className={`verify-chip ${tone}`}>{label}</span></div></div>;})}</div>
      <div className="verify-doc"><h3>Document checklist</h3><div className="verify-doc-grid">{docs.map((d,i)=><div key={i}><span>{data.docNames[i]}</span><span className={`verify-chip ${d.status==='UPLOADED'?'verified':d.status==='NOT_APPLICABLE'?'neutral':d.status==='PENDING'?'pending':'mismatch'}`}>{DOC_LABEL[d.status]}</span></div>)}</div></div>
      <div className="verification-bottom"><small>{live[0]!.reference===null?`ยอดอ้างอิงมาหลังซิงก์ 09:00 น. ของวันถัดไป · ข้อมูลถึง ${data.syncedThrough}`:'ยอดไม่ตรงไม่ทำให้ค่าคอมถูกหักอัตโนมัติ'}</small></div>
      {data.canVerify&&<div className="confirm"><label className="full-label">หมายเหตุการตรวจ {counted('DISCREPANCY')?'(ต้องระบุเพราะยอดไม่ตรง)':''}<textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="primary" disabled={busy} onClick={()=>void run(()=>keep(ops.verifyReport({branchId:r.branchId,date:r.date,reason,expectedVersion:r.version})),'ยืนยันการตรวจแล้ว')}>ยืนยันว่าตรวจยอดแล้ว</button></div>}
    </div></Section>
    <div className="panel"><h2>Traffic &amp; Nationality</h2><div className="traffic-grid">{([['passer','ลูกค้าเดินผ่าน'],['visitor','ลูกค้าเข้าร้าน'],['buyer','ลูกค้าซื้อจริง']] as const).map(([k,t])=><label key={k}>{t}<input type="number" min="0" step="1" disabled={off} value={traffic[k]} onChange={e=>edit(setTraffic)({...traffic,[k]:e.target.value})}/></label>)}</div>
      <div className="traffic-rates"><div><small>Capture</small><b>{rate(n('visitor'),n('passer'))}</b></div><div><small>Conversion</small><b>{rate(n('buyer'),n('visitor'))}</b></div><div><small>ซื้อจริง / เดินผ่าน</small><b>{rate(n('buyer'),n('passer'))}</b></div></div>
      <h3>Nationality · ลูกค้าที่ซื้อจริง</h3>{nations.map((x,i)=><div className="national-row" key={x.code}><span>{countryName(x.code)}</span><input type="number" min="0" step="1" aria-label={`จำนวน ${countryName(x.code)}`} disabled={off} value={x.count} onChange={e=>edit(setNations)(nations.map((y,k)=>k===i?{...y,count:e.target.value}:y))}/>{write&&<button aria-label={`ลบ ${countryName(x.code)}`} disabled={off} onClick={()=>edit(setNations)(nations.filter((_,k)=>k!==i))}>−</button>}</div>)}
      {write&&<div className="national-add"><input placeholder="ค้นหาประเทศ" aria-label="ค้นหาประเทศ" value={find} onChange={e=>setFind(e.target.value)}/><select aria-label="เลือกประเทศ" value={added??''} onChange={e=>setPick(e.target.value)}>{matches.map(c=><option key={c.code} value={c.code}>{c.label}</option>)}</select><button disabled={off||!added||nations.length>=60} onClick={()=>{edit(setNations)([...nations,{code:added!,count:''}]);setFind('');setPick('');}}>+ เพิ่มประเทศ</button></div>}</div>
    <div className="panel"><div className="note"><h3>Daily Store Notes · หมายเหตุประจำวัน</h3><small>ไม่บังคับ · เลือกหลายรายการได้</small><div className="bar filter-inline">{[...new Set([...data.tags,...tags])].map(t=><button key={t} type="button" aria-pressed={tags.includes(t)} className={tags.includes(t)?'tag-on':''} disabled={off} onClick={()=>edit(setTags)(tags.includes(t)?tags.filter(x=>x!==t):[...tags,t])}>{t}</button>)}</div>
      <textarea aria-label="หมายเหตุประจำวัน" maxLength={1000} disabled={off} value={note} onChange={e=>edit(setNote)(e.target.value)}/><small>{note.length}/1,000</small><p className="muted">บันทึกร่วมกับรายงาน · ไม่กระทบค่าคอมมิชชัน · ไม่ใส่ข้อมูลส่วนตัวของลูกค้า</p></div></div>
    {write?<div className="panel"><h2>ยืนยันรายงาน</h2><p>ตรวจเอกสารและจำนวนลูกค้าก่อนส่ง หลังส่งแล้วต้องขออนุมัติก่อนแก้</p>
      {confirming?<div className="confirm"><p>เอกสารพร้อม {ready} / 6 · ยอดไม่ตรง {counted('DISCREPANCY')} · ยังไม่กรอกยอด {counted('PENDING')}</p><button className="primary" disabled={off} onClick={()=>void run(async()=>keep(ops.submitReport(input())),'ส่งรายงานแล้ว').then(()=>setConfirming(false))}>{busy?'กำลังส่ง…':'ส่งรายงาน'}</button> <button disabled={busy} onClick={()=>setConfirming(false)}>กลับไปแก้</button></div>:<button className="primary" disabled={off} onClick={()=>setConfirming(true)}>ยืนยันส่งรายงาน</button>}<Notice message={message}/></div>
    :r.status!=='DRAFT'&&<Section title="Other Documents · เอกสารเพิ่มเติม / แก้ไขย้อนหลัง" open={data.corrections.length>0}>{data.corrections.map(c=><div className="task" key={c.id}><span><b>{c.reason}</b><br/><small>{c.by} · {timeLabel(c.at)}{c.files?` · แนบ ${c.files} ไฟล์`:''}</small></span><span className={`status ${c.status==='APPROVED'?'good':c.status==='REJECTED'?'bad':''}`}>{c.status==='APPROVED'?'อนุมัติแล้ว':c.status==='REJECTED'?'ไม่อนุมัติ':'รออนุมัติ'}</span></div>)}
      <label className="full-label">เหตุผลและสิ่งที่ต้องแก้<textarea maxLength={500} value={fix} onChange={e=>setFix(e.target.value)}/></label><input type="file" multiple accept="image/*" aria-label="แนบเอกสาร" onChange={e=>setFixFiles(Math.min(20,e.target.files?.length??0))}/> <button disabled={busy||!fix.trim()} onClick={()=>void run(()=>ops.correctReport({branchId:r.branchId,date:r.date,reason:fix,files:fixFiles}),'ส่งคำขอแก้แล้ว').then(ok=>{if(ok){setFix('');setFixFiles(0);}})}>ส่งคำขอแก้</button><p className="muted">เมื่ออนุมัติแล้ว รายงานจะเปิดให้แก้และต้องส่งใหม่</p></Section>}
    <Section title="Activity History" open={false}>{data.history.length?<ul className="history">{data.history.map(h=><li key={h.id}><b>{h.action}</b> · {h.actor}<small>{timeLabel(h.at)}{changeLabel(h)&&` · ${changeLabel(h)}`}{h.reason?` · ${h.reason}`:''}</small></li>)}</ul>:<p className="muted">ยังไม่มีการแก้ไข{r.submittedBy?` · ส่งโดย ${r.submittedBy}`:''}</p>}</Section>
  </>;
}
