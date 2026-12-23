import {useEffect, useRef, useState} from 'react';
import type {FormEvent} from 'react';
import {ApiError, SIGNED_OUT, api} from './lib/api.ts';
import type {Me, View} from './lib/api.ts';
import {ops, useLoad} from './lib/ops.ts';
import type {Page, Target} from './lib/ops.ts';
import {ActionsPage} from './pages/ActionsPage.tsx';
import {EarningsPage} from './pages/EarningsPage.tsx';
import {OverviewPage} from './pages/OverviewPage.tsx';
import {PromotionPage} from './pages/PromotionPage.tsx';
import {ReportPage} from './pages/ReportPage.tsx';
import {SchedulePage} from './pages/SchedulePage.tsx';
import {SettingsPage} from './pages/SettingsPage.tsx';
import {WorkspacePage} from './pages/WorkspacePage.tsx';
import logo from './styles/logo.webp';

/** The built version is the shared test link; the dev server is the local demo. */
const LINK=import.meta.env.PROD;
const LABEL:Record<Page,string>={overview:'📊 ภาพรวม',report:'📝 รายงานประจำวัน',schedule:'📅 ตารางงาน',promotion:'🏷️ โปรโมชั่น',earnings:'💎 รายได้และรางวัล',actions:'🔔 ศูนย์ดำเนินการ',settings:'⚙️ ตั้งค่า'};
const STAFF_LABEL:Partial<Record<Page,string>>={earnings:'💎 My Workspace',actions:'🔔 การแจ้งเตือน'};
const MOBILE_LABEL:Partial<Record<Page,string>>={report:'📝 รายงาน',earnings:'💎 งานของฉัน',actions:'🔔 งานค้าง'};
const VIEWS:readonly (readonly [View,string])[]=[['administrator','Administrator'],['manager','Manager'],['staff','Staff (Demo A)']];

export function App(){
  const [me,setMe]=useState<Me|null>(), [error,setError]=useState(''), [onSchedule,setOnSchedule]=useState(false);
  useEffect(()=>{
    const ended=()=>{setError('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง');setMe(null);};
    window.addEventListener(SIGNED_OUT,ended);return()=>window.removeEventListener(SIGNED_OUT,ended);
  },[]);
  useEffect(()=>{api.me().then(setMe,(e:unknown)=>{setMe(null);if(!(e instanceof ApiError&&e.status===401)) setError((e as Error).message);});},[]);
  if(me===undefined) return <p className="signin" role="status">กำลังโหลด…</p>;
  if(!me) return <SignIn error={error} onSignIn={m=>{setError('');setOnSchedule(false);setMe(m);}}/>;
  // The key drops every piece of the previous view's state when the permission view changes.
  return <Shell key={me.employeeId} me={me} startOnSchedule={onSchedule} onSwitched={(m,schedule)=>{setOnSchedule(schedule);setMe(m);}}
    onSignOut={()=>{api.signOut().catch(()=>undefined).finally(()=>{setError('');setMe(null);});}}/>;
}

function SignIn({error,onSignIn}:{error:string;onSignIn:(me:Me)=>void}){
  const [username,setUsername]=useState(''), [password,setPassword]=useState(''), [failed,setFailed]=useState(''), [busy,setBusy]=useState(false);
  async function submit(e:FormEvent){
    e.preventDefault();setBusy(true);
    try{onSignIn(await api.signIn(username,password));}
    catch(x){setFailed((x as Error).message);setPassword('');setBusy(false);}
  }
  return <div className="signin">
    <div className="brand"><img className="brandlogo" src={logo} alt="Plush Studios"/></div>
    <form className="panel" onSubmit={e=>void submit(e)}>
      <h1>เข้าสู่ระบบ</h1>
      <p className="muted">บัญชีทดสอบสำหรับผู้พัฒนา ข้อมูลทั้งหมดเป็นข้อมูลจำลอง</p>
      {(failed||error)&&<p className="error" role="alert">{failed||error}</p>}
      <label>User<input name="username" autoComplete="username" autoCapitalize="none" required maxLength={100} value={username} onChange={e=>setUsername(e.target.value)}/></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className="primary" disabled={busy}>{busy?'กำลังเข้าสู่ระบบ…':'เข้าสู่ระบบ'}</button>
    </form>
  </div>;
}

function Shell({me,startOnSchedule,onSwitched,onSignOut}:{me:Me;startOnSchedule:boolean;onSwitched:(me:Me,onSchedule:boolean)=>void;onSignOut:()=>void}){
  const staff=me.role==='STAFF';
  const [page,setPage]=useState<Page>(startOnSchedule?'schedule':staff?'earnings':'overview'), [more,setMore]=useState(false);
  const [switching,setSwitching]=useState(false), [failed,setFailed]=useState('');
  const [target,setTarget]=useState<Target>({}), [visit,setVisit]=useState(0), [tab,setTab]=useState(0), unsaved=useRef(false);
  // Reminders are checked on every page change and every 15 minutes while the app is open.
  const feed=useLoad(ops.actions,`${page}|${visit}`), {reload}=feed, late=feed.data?.tasks.filter(t=>t.level==='bad').length??0;
  useEffect(()=>{const timer=setInterval(()=>void reload(),15*60000);return()=>clearInterval(timer);},[reload]);
  const mayLeave=()=>!unsaved.current||confirm('ยังไม่ได้บันทึกรายงานนี้ ต้องการออกโดยไม่บันทึกหรือไม่');
  const change=(view:View)=>{if(!mayLeave()) return;setSwitching(true);setFailed('');api.switchView(view).then(m=>onSwitched(m,page==='schedule'&&!more),(e:Error)=>{setFailed(e.message);setSwitching(false);});};
  const order:Page[]=staff?['overview','report','schedule','earnings','promotion','actions','settings']:['overview','report','schedule','promotion','earnings','actions','settings'];
  const tabs:Page[]=['overview','report','schedule',staff?'earnings':'actions'];
  const label=(p:Page)=>(staff&&STAFF_LABEL[p])||LABEL[p];
  const go=(p:Page,to:Target={},startTab=0)=>{if(!mayLeave()) return;unsaved.current=false;setTarget(to);setTab(startTab);setVisit(v=>v+1);setPage(p);setMore(false);window.scrollTo(0,0);};
  const button=(p:Page,active=p===page,text=label(p))=><button key={p} className={active?'active':''} aria-current={active?'page':undefined} onClick={()=>go(p)}>{text}</button>;
  return <>
    <aside>
      <img className="brandlogo" src={logo} alt="Plush Studios"/><small>SALE MANAGEMENT · V2.17.8</small>
      <nav aria-label="เมนูหลัก">{order.map(p=>button(p))}</nav>
      <div className="sidefoot">🔒 {LINK?'TEST LINK':'LOCAL DEMO'}<br/><small>ข้อมูลจำลอง</small></div>
    </aside>
    <main>
      <header>
        <div><small className="muted">PLUSH STUDIOS / INTERNAL</small><h1>{more?'☰ เพิ่มเติม':label(page)}</h1></div>
        <div className="viewas">
          <label>ดูในสิทธิ์<select value={me.view} disabled={switching} onChange={e=>change(e.target.value as View)}>{VIEWS.map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
          <button onClick={()=>{if(mayLeave()) onSignOut();}}>ออกจากระบบ</button>
        </div>
      </header>
      {failed&&<div className="error" role="alert">{failed}</div>}
      <div className="notice">โหมดผู้พัฒนา · ข้อมูลจำลองทั้งหมด · {me.storage==='neon'?'บันทึกในฐานข้อมูลทดลอง ทุกคนเห็นตรงกัน · ห้ามกรอกข้อมูลจริง':<>{LINK?'การแก้ไขอาจหายได้ทุกเมื่อ ห้ามกรอกข้อมูลจริง':'การแก้ไขจะหายเมื่อปิดแอป'} · ยังไม่ได้เชื่อม Neon</>}{me.storage==='neon'&&page!=='schedule'&&page!=='report'?' · เมนูนี้เก็บในหน่วยความจำ อาจหายได้':''}</div>
      {late>0&&!more&&page!=='report'&&page!=='actions'&&<div className="notice" role="status">🔔 มีรายงานเลยกำหนดส่ง {late} รายการ <button onClick={()=>go('actions')}>เปิดดู</button></div>}
      {more?<div className="panel"><div className="grid settingsgrid">{order.filter(p=>!tabs.includes(p)).map(p=>button(p,false))}</div></div>
        :page==='schedule'?<SchedulePage me={me}/>
        :page==='earnings'&&staff?<WorkspacePage me={me} feed={feed} go={go}/>
        :page==='earnings'?<EarningsPage me={me}/>
        :page==='overview'?<OverviewPage me={me}/>
        :page==='report'?<ReportPage key={visit} me={me} target={target} onDirty={v=>{unsaved.current=v;}}/>
        :page==='promotion'?<PromotionPage me={me}/>
        :page==='actions'?<ActionsPage key={visit} me={me} feed={feed} go={go} start={tab}/>
        :<SettingsPage me={me} go={go} openRequests={()=>go('actions',{},1)}/>}
    </main>
    <div className="mobilebar" role="navigation" aria-label="เมนูมือถือ">
      {tabs.map(p=>button(p,!more&&p===page,MOBILE_LABEL[p]||label(p)))}
      <button className={more||!tabs.includes(page)?'active':''} onClick={()=>{if(mayLeave()){unsaved.current=false;setMore(true);}}}>☰ เพิ่มเติม</button>
    </div>
  </>;
}
