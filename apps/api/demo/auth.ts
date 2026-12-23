/** Test-account sign-in for the local synthetic demo. Not a replacement for Better Auth (FR-10). */
import {randomBytes, scryptSync, timingSafeEqual} from 'node:crypto';
import {ScheduleError} from '../../../packages/schedule/service.ts';
import {personas} from './fixtures.ts';

export type Credentials=Readonly<{username:string;password:string}>;
type Session={view:string;expiresAt:number};
const SESSION_MS=8*3600000, LOCK_MS=60000, MAX_FAILURES=5;

export function createDemoAuth(credentials:Credentials,now:()=>Date){
  if(!credentials.username||!credentials.password) throw new Error('DEMO_CREDENTIALS_REQUIRED');
  // Only a salted hash of the pair is kept after start-up.
  const salt=randomBytes(16);
  const digest=(username:string,password:string)=>scryptSync(JSON.stringify([username.trim().toLowerCase(),password]),salt,32);
  const expected=digest(credentials.username,credentials.password);
  const sessions=new Map<string,Session>();
  let failures=0, lockedUntil=0;
  const read=(token:string|undefined)=>{
    const session=token?sessions.get(token):undefined;
    if(session&&session.expiresAt<=now().getTime()){sessions.delete(token!);return undefined;}
    return session;
  };
  return {
    signIn(username:string,password:string){
      const time=now().getTime();
      if(time<lockedUntil) throw new ScheduleError(429,'LOCKED','ใส่ผิดหลายครั้ง กรุณารอ 1 นาทีแล้วลองใหม่');
      const valid=username.length<=100&&password.length<=200&&timingSafeEqual(digest(username,password),expected);
      if(!valid){
        if(++failures>=MAX_FAILURES){failures=0;lockedUntil=time+LOCK_MS;}
        throw new ScheduleError(401,'INVALID_LOGIN','ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      }
      failures=0;
      const token=randomBytes(32).toString('base64url');
      sessions.set(token,{view:'administrator',expiresAt:time+SESSION_MS});
      return token;
    },
    signOut(token:string|undefined){if(token) sessions.delete(token);},
    /** The persona this session is viewing as, or undefined when signed out or expired. */
    view:(token:string|undefined)=>read(token)?.view,
    /** Picks one of the fixed personas; each keeps its own unchanged permissions. */
    switchView(token:string|undefined,view:string){
      const session=read(token);
      if(!session) throw new ScheduleError(401,'UNAUTHENTICATED','กรุณาเข้าสู่ระบบ');
      if(!Object.hasOwn(personas,view)) throw new ScheduleError(422,'INVALID_INPUT','ไม่พบมุมมองสิทธิ์นี้');
      session.view=view;
    }
  };
}
