/** Prototype building blocks shared by the menus beside the schedule. */
import {useState} from 'react';
import type {ReactNode} from 'react';
import {download, percent} from '../lib/ops.ts';
import type {ExportQuery} from '../lib/ops.ts';

export const PALETTE=['#006E94','#805625','#E5C29C','#ED2263','#A95028','#F1DEE0','#578A98','#8D8982'];
export const color=(i:number)=>PALETTE[i%PALETTE.length]!;
export type Slice=Readonly<{name:string;value:number;note?:string}>;
const share=(items:readonly Slice[])=>{const total=items.reduce((n,x)=>n+x.value,0);return (v:number)=>total>0?v/total:0;};
export function gradient(items:readonly Slice[]){
  const of=share(items);let at=0;
  return `conic-gradient(${items.map((x,i)=>{const from=at;at+=of(x.value)*100;return `${color(i)} ${from}% ${at}%`;}).join(',')})`;
}
export function Ring({items,center}:{items:readonly Slice[];center:string}){
  const of=share(items);
  if(!items.some(x=>x.value>0)) return <p className="muted">N/A — ไม่มีข้อมูลในช่วงที่เลือก</p>;
  return <div className="ringwrap">
    <div className="ring" style={{background:gradient(items)}} role="img" aria-label={items.map(x=>`${x.name} ${percent(of(x.value))}`).join(', ')}><div>{center}</div></div>
    <div className="legend">{items.map((x,i)=><div className="legend-row" key={x.name}><span className="legend-name"><i style={{background:color(i)}}/>{x.name}</span><b>{percent(of(x.value))}</b><small>{x.note}</small></div>)}</div>
  </div>;
}
export function Bars({items,tone,of}:{items:readonly Slice[];tone?:string;of:number}){
  if(!items.length) return <p className="muted">N/A — ไม่มีรายการ</p>;
  return <>{items.map((x,i)=><div className="hbar" key={x.name}><div className="hbar-label"><b>{x.name}</b><span>{x.note}</span></div><div className="hbar-track"><div style={{width:`${of>0?Math.min(100,x.value/of*100):0}%`,background:tone??color(i)}}/></div></div>)}</>;
}
export const Track=({value}:{value:number})=><div className="track"><div className="fill" style={{width:`${Math.max(0,Math.min(100,value*100))}%`}}/></div>;
export function Mom({value}:{value:number|null}){
  if(value===null) return <span className="mom neutral">MoM N/A</span>;
  return <span className={`mom ${value<0?'down':'up'}`}>{value<0?'↓ −':'↑ +'}{Math.abs(value*100).toFixed(1)}% MoM</span>;
}
export const Section=({title,children,open=true}:{title:string;children:ReactNode;open?:boolean})=><details className="section" open={open}><summary>{title}</summary>{children}</details>;
export const Notice=({message}:{message:{ok:boolean;text:string}|null})=>message&&<div className={message.ok?'okbox':'error'} role={message.ok?'status':'alert'}>{message.text}</div>;
export function Loading({error,reload,what}:{error:string;reload:()=>unknown;what:string}){
  return error?<div className="error" role="alert">{error} <button onClick={()=>void reload()}>ลองใหม่</button></div>:<p role="status">กำลังโหลด{what}…</p>;
}
export const BranchSelect=({branches,value,onChange,all=true}:{branches:readonly {id:string;name:string}[];value:string;onChange:(id:string)=>void;all?:boolean})=>
  <label className="branchselect">🏬 สาขา <select value={value} onChange={e=>onChange(e.target.value)}>{all&&<option value="">ทุกสาขา</option>}{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>;
/** Shown only to people the server allows to export; the server checks again. */
export function Export({choices}:{choices:readonly (readonly [string,Omit<ExportQuery,'format'>])[]}){
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const pick=(v:string)=>{
    const [i,format]=v.split('|'), choice=choices[Number(i)];if(!choice||!format) return;
    setBusy(true);setError('');download({...choice[1],format}).catch((e:Error)=>setError(e.message)).finally(()=>setBusy(false));
  };
  return <div className="inline-export"><select className="export-select" aria-label="ดาวน์โหลดข้อมูล" value="" disabled={busy} onChange={e=>pick(e.target.value)}>
    <option value="">⇩ ดาวน์โหลดข้อมูล</option>{choices.map(([name],i)=>[['xlsx','Excel (.xlsx)'],['csv','CSV (.csv)']].map(([f,label])=><option key={i+f!} value={`${i}|${f}`}>{choices.length>1?`${name} · `:''}{label}</option>))}
  </select>{error&&<small className="short" role="alert">{error}</small>}</div>;
}
