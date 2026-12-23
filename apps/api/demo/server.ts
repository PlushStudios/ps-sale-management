/** SYNTHETIC DEMO ONLY: on this machine, or as a test link through hosted.ts. One test account, no real data; in memory, or the Neon test branch through neon.ts.
 *  apps/api/server.ts stays fail-closed. Replace demo sessions with Better Auth before real use. */
import {createServer} from 'node:http';
import type {IncomingMessage, RequestListener, ServerResponse} from 'node:http';
import {bangkokParts} from '../../../packages/shared/core.ts';
import type {Actor} from '../../../packages/shared/core.ts';
import {ScheduleError, createScheduleService} from '../../../packages/schedule/service.ts';
import type {SaveDay, ScheduleStore} from '../../../packages/schedule/service.ts';
import type {AsyncScheduleService} from '../../../packages/database/schedule-store.ts';
import {createDemoAuth} from './auth.ts';
import type {Credentials} from './auth.ts';
import {demoStore, personas} from './fixtures.ts';
import {createOperations} from '../../../packages/operations/service.ts';
import type {OpsStore} from '../../../packages/operations/ops-store.ts';
import type {ReportStore} from '../../../packages/operations/report-store.ts';
import {Download, opsRoute} from './ops-routes.ts';
import {demoSales} from './sales.ts';

const COOKIE='ps_demo_session', LOOPBACK=/^(127\.0\.0\.1|localhost)(:\d+)?$/;
type Body=Record<string,unknown>;

async function readBody(req:IncomingMessage):Promise<Body>{
  if(!/^application\/json\b/.test(req.headers['content-type']??'')) throw new ScheduleError(415,'JSON_REQUIRED','รูปแบบข้อมูลไม่ถูกต้อง');
  let size=0;const chunks:Buffer[]=[];
  for await(const chunk of req){size+=(chunk as Buffer).length;if(size>32768) throw new ScheduleError(413,'TOO_LARGE','ข้อมูลใหญ่เกินไป');chunks.push(chunk as Buffer);}
  try{const v:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(v&&typeof v==='object'&&!Array.isArray(v)) return v as Body;}catch{/* handled below */}
  throw new ScheduleError(400,'INVALID_JSON','รูปแบบข้อมูลไม่ถูกต้อง');
}
const bad=()=>new ScheduleError(422,'INVALID_INPUT','ข้อมูลไม่ครบหรือไม่ถูกต้อง');
const text=(v:unknown,optional=false):string=>{if(typeof v==='string') return v;if(optional&&v===undefined) return '';throw bad();};
const int=(v:unknown):number=>{if(typeof v==='number'&&Number.isSafeInteger(v)) return v;throw bad();};
function saveInput(b:Body):SaveDay{
  if(!Array.isArray(b.segments)) throw bad();
  const segments=b.segments.map((raw:unknown)=>{
    if(!raw||typeof raw!=='object') throw bad();
    const s=raw as Body;
    return {branchId:text(s.branchId),start:text(s.start),end:text(s.end),breakMin:int(s.breakMin),otMin:int(s.otMin),assignment:text(s.assignment)};
  });
  // Enumerated values are validated by the domain rules.
  return {employeeId:text(b.employeeId),date:text(b.date),kind:text(b.kind),status:text(b.status),segments,privateReason:text(b.privateReason,true),reason:text(b.reason,true),expectedVersion:int(b.expectedVersion)} as SaveDay;
}

export type Personas=typeof personas;
/** Where the data lives: a backend without its own stores keeps those menus in memory. Personas differ because each backend has its own employee ids; permissions do not. */
export type Backend=Readonly<{storage:'memory'|'neon';personas:Personas;service:AsyncScheduleService;reports?:ReportStore;ops?:OpsStore}>;
const memoryBackend=(store:ScheduleStore,now:()=>Date):Backend=>{
  const s=createScheduleService(store,now);
  return {storage:'memory',personas,service:{schedule:async(...a)=>s.schedule(...a),save:async(...a)=>s.save(...a),swap:async(...a)=>s.swap(...a),verify:async(...a)=>s.verify(...a),setTarget:async(...a)=>s.setTarget(...a),history:async(...a)=>s.history(...a)}};
};
type Options=Readonly<{credentials:Credentials;store?:ScheduleStore;backend?:Backend;now?:()=>Date;hosted?:boolean}>;
export const makeDemoServer=(options:Options)=>createServer(makeDemoHandler(options));
export function makeDemoHandler(options:Options):RequestListener{
  const hosted=options.hosted===true;
  if(process.env.NODE_ENV==='production'&&!hosted) throw new Error('PRODUCTION_DISABLED');
  const now=options.now??(()=>new Date());
  const {service,storage,personas,reports,ops:records}=options.backend??memoryBackend(options.store??demoStore(now()),now);
  const people=Object.values(personas), reader=personas.administrator!.actor;
  const ops=createOperations({companyId:reader.companyId,names:Object.fromEntries(people.map(p=>[p.actor.userId,p.label])),sales:demoSales(),schedule:(from,to)=>service.schedule(reader,from,to),...(reports?{reports}:{}),...(records?{ops:records}:{}),now});
  const auth=createDemoAuth(options.credentials,now);
  const tokenOf=(req:IncomingMessage)=>/(?:^|;\s*)ps_demo_session=([\w.-]+)/.exec(req.headers.cookie??'')?.[1];
  const setCookie=(res:ServerResponse,value:string,extra='')=>res.setHeader('Set-Cookie',`${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/${hosted?'; Secure':''}${extra}`);
  // Hosted: the page and the API share one host, so a write must come from that same host.
  const sameSite=(req:IncomingMessage,origin:string)=>hosted?origin===`https://${req.headers.host}`:LOOPBACK.test(origin.replace(/^http:\/\//,''));
  // Hosted: Vercel sets x-real-ip itself, so a visitor cannot choose it.
  const clientOf=(req:IncomingMessage)=>hosted?String(req.headers['x-real-ip']??'unknown'):'local';

  async function route(req:IncomingMessage,res:ServerResponse):Promise<unknown>{
    if(!hosted&&!LOOPBACK.test(req.headers.host??'')) throw new ScheduleError(421,'LOCAL_ONLY','ใช้ได้เฉพาะในเครื่องนี้');
    const url=new URL(req.url??'/','http://127.0.0.1'), call=`${req.method} ${url.pathname}`;
    if(req.method!=='GET'){
      const origin=req.headers.origin;
      if(req.headers['x-ps-request']!=='1'||(origin&&!sameSite(req,origin))) throw new ScheduleError(403,'CSRF','คำขอไม่ถูกต้อง');
    }
    const token=tokenOf(req), persona=auth.view(token);
    const actor:Actor|null=persona?personas[persona]!.actor:null;
    const me=(key:string)=>({view:key,name:personas[key]!.label,role:personas[key]!.actor.role,employeeId:personas[key]!.actor.employeeId,today:bangkokParts(now()).date,storage});
    if(call==='POST /api/demo/login'){
      const body=await readBody(req), next=auth.signIn(text(body.username),text(body.password),clientOf(req));
      auth.signOut(token);
      setCookie(res,next);
      return me(auth.view(next)!);
    }
    if(!actor||!persona) throw new ScheduleError(401,'UNAUTHENTICATED','กรุณาเข้าสู่ระบบ');
    if(url.pathname.startsWith('/api/ops/')){
      const found=await opsRoute(ops,actor,req.method??'',url,()=>readBody(req));
      if(found!==undefined) return found;
    }
    switch(call){
      case 'POST /api/demo/view': {const view=text((await readBody(req)).view);setCookie(res,auth.switchView(token,view));return me(view);}
      case 'DELETE /api/demo/session': auth.signOut(token);setCookie(res,'','; Max-Age=0');return {};
      case 'GET /api/me': return me(persona);
      case 'GET /api/schedule': return service.schedule(actor,url.searchParams.get('from')??'',url.searchParams.get('to')??'');
      case 'GET /api/history': return service.history(actor);
      case 'POST /api/schedule/day': return service.save(actor,saveInput(await readBody(req)));
      case 'POST /api/schedule/swap': {const b=await readBody(req);return service.swap(actor,{date:text(b.date),a:text(b.a),b:text(b.b),versionA:int(b.versionA),versionB:int(b.versionB),reason:text(b.reason)});}
      case 'POST /api/schedule/verify': {const b=await readBody(req);return service.verify(actor,{employeeId:text(b.employeeId),date:text(b.date),expectedVersion:int(b.expectedVersion)});}
      case 'POST /api/schedule/target': {const b=await readBody(req);return service.setTarget(actor,{branchId:text(b.branchId),date:text(b.date),count:int(b.count),expectedVersion:int(b.expectedVersion)});}
      default: throw new ScheduleError(404,'NOT_FOUND','ไม่พบคำขอนี้');
    }
  }
  return (req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Type','application/json; charset=utf-8');
    route(req,res).then(body=>{
      if(!(body instanceof Download)){res.end(JSON.stringify(body));return;}
      res.setHeader('Content-Type',body.type);res.setHeader('Content-Disposition',`attachment; filename="${body.name}"`);res.end(body.data);
    },(e:unknown)=>{
      const known=e instanceof ScheduleError;
      if(!known) console.error('Unexpected demo API error',hosted?{code:(e as {code?:unknown})?.code,message:(e as Error)?.message}:e);
      res.statusCode=known?e.status:500;
      res.end(JSON.stringify(known?{error:e.code,message:e.message,issues:e.issues}:{error:'INTERNAL',message:'ระบบขัดข้อง กรุณาลองใหม่'}));
    });
  };
}
