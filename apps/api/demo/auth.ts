/** Test-account sign-in for the synthetic demo. Not a replacement for Better Auth (FR-10). */
import {createHmac, randomBytes, scryptSync, timingSafeEqual} from 'node:crypto';
import {ScheduleError} from '../../../packages/schedule/service.ts';
import {personas} from './fixtures.ts';

export type Credentials=Readonly<{username:string;password:string}>;
type Session=Readonly<{id:string;view:string;expiresAt:number}>;
const SESSION_MS=8*3600000, LOCK_MS=60000, MAX_FAILURES=5, MAX_CLIENTS=1000;

export function createDemoAuth(credentials:Credentials,now:()=>Date){
  if(!credentials.username||!credentials.password) throw new Error('DEMO_CREDENTIALS_REQUIRED');
  const derive=(username:string,password:string,salt:Buffer|string)=>scryptSync(JSON.stringify([username.trim().toLowerCase(),password]),salt,32);
  // Only a salted hash of the pair is kept after start-up.
  const salt=randomBytes(16), expected=derive(credentials.username,credentials.password,salt);
  // Sessions are signed so any copy of the hosted server can read them. Changing the password ends them all.
  const key=derive(credentials.username,credentials.password,'ps-demo-session-v1');
  const sign=(payload:string)=>createHmac('sha256',key).update(payload).digest();
  const issue=(session:Session)=>{const payload=Buffer.from(JSON.stringify(session)).toString('base64url');return `${payload}.${sign(payload).toString('base64url')}`;};
  const revoked=new Map<string,number>();
  const clients=new Map<string,{failures:number;lockedUntil:number}>();
  const read=(token:string|undefined):Session|undefined=>{
    const [payload,signature,extra]=(token??'').split('.');
    if(!payload||!signature||extra!==undefined) return undefined;
    const given=Buffer.from(signature,'base64url'), right=sign(payload);
    if(given.length!==right.length||!timingSafeEqual(given,right)) return undefined;
    const session=JSON.parse(Buffer.from(payload,'base64url').toString('utf8')) as Session;
    return session.expiresAt>now().getTime()&&!revoked.has(session.id)?session:undefined;
  };
  return {
    signIn(username:string,password:string,client='local'){
      const time=now().getTime(), state=clients.get(client)??{failures:0,lockedUntil:0};
      if(time<state.lockedUntil) throw new ScheduleError(429,'LOCKED','ใส่ผิดหลายครั้ง กรุณารอ 1 นาทีแล้วลองใหม่');
      const valid=username.length<=100&&password.length<=200&&timingSafeEqual(derive(username,password,salt),expected);
      if(!valid){
        if(++state.failures>=MAX_FAILURES){state.failures=0;state.lockedUntil=time+LOCK_MS;}
        clients.delete(client);clients.set(client,state);
        if(clients.size>MAX_CLIENTS) clients.delete(clients.keys().next().value!);
        throw new ScheduleError(401,'INVALID_LOGIN','ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      }
      clients.delete(client);
      return issue({id:randomBytes(16).toString('base64url'),view:'administrator',expiresAt:time+SESSION_MS});
    },
    /** Hosted: other running copies do not see this list, so there sign-out mainly relies on clearing the cookie. */
    signOut(token:string|undefined){
      const session=read(token), time=now().getTime();
      for(const [id,expiresAt] of revoked) if(expiresAt<=time) revoked.delete(id);
      if(session) revoked.set(session.id,session.expiresAt);
    },
    /** The persona this session is viewing as, or undefined when signed out or expired. */
    view:(token:string|undefined)=>read(token)?.view,
    /** Picks one of the fixed personas; each keeps its own unchanged permissions. Returns the replacement token. */
    switchView(token:string|undefined,view:string){
      const session=read(token);
      if(!session) throw new ScheduleError(401,'UNAUTHENTICATED','กรุณาเข้าสู่ระบบ');
      if(!Object.hasOwn(personas,view)) throw new ScheduleError(422,'INVALID_INPUT','ไม่พบมุมมองสิทธิ์นี้');
      return issue({...session,view});
    }
  };
}
