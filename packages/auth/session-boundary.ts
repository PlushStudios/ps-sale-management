import type {Actor,Role} from '../shared/core.ts';
/**
 * Provider-neutral server contract. The provider MUST verify the opaque cookie/session,
 * expiry, revocation and actual MFA challenge on its own server. No token parser, identity
 * issuance or password storage here. Never populate these records from request JSON/headers.
 */
export type VerifiedSession=Readonly<{
  subject:string; expiresAtMs:number; authenticatedAtMs:number;
  mfaVerifiedAtMs:number|null; credentialVersion:number;
}>;
export type Principal=Readonly<{
  subject:string; companyId:string; employeeId:string; role:Role;
  enabled:boolean; employeeActive:boolean; credentialVersion:number;
  mustChangePassword:boolean; grants:readonly string[]; assignedBranches:readonly string[];
}>;
export interface ServerIdentityProvider {
  verifySession(request:Request):Promise<VerifiedSession|null>;
}
export interface PrincipalRepository {
  findActivePrincipalBySubject(subject:string):Promise<Principal|null>;
}
export type SessionResult=
 | {ok:true; actor:Actor; subject:string; recentReauthentication:boolean}
 | {ok:false; code:'UNAUTHENTICATED'|'PASSWORD_CHANGE_REQUIRED'|'MFA_REQUIRED'|'AUTH_UNAVAILABLE'};
const roles:readonly Role[]=['ADMINISTRATOR','MANAGER','STAFF'];
const validTime=(n:number)=>Number.isSafeInteger(n)&&n>=0;
// Preliminary DEV thresholds only; O02 recovery, max session age, recent auth policy pending.
export const proposedPolicy=Object.freeze({maxSessionAgeMs:8*60*60*1000,reauthAgeMs:10*60*1000});
export async function authorizeSession(request:Request,provider:ServerIdentityProvider,repo:PrincipalRepository,nowMs=Date.now()):Promise<SessionResult>{
  try {
    const s=await provider.verifySession(request);
    if(!s||typeof s.subject!=='string'||!s.subject||s.subject.length>256||
      !validTime(nowMs)||!validTime(s.expiresAtMs)||!validTime(s.authenticatedAtMs)||
      s.expiresAtMs<=nowMs||s.authenticatedAtMs>nowMs||
      nowMs-s.authenticatedAtMs>proposedPolicy.maxSessionAgeMs||
      !Number.isSafeInteger(s.credentialVersion)||s.credentialVersion<1)
      return {ok:false,code:'UNAUTHENTICATED'};
    const p=await repo.findActivePrincipalBySubject(s.subject);
    if(!p||p.subject!==s.subject||!p.enabled||!p.employeeActive||
      !p.companyId||!p.employeeId||!roles.includes(p.role)||p.credentialVersion!==s.credentialVersion)
      return {ok:false,code:'UNAUTHENTICATED'};
    if(p.mustChangePassword)return {ok:false,code:'PASSWORD_CHANGE_REQUIRED'};
    const mfa=s.mfaVerifiedAtMs;
    const validMfa=mfa!==null&&validTime(mfa)&&mfa>=s.authenticatedAtMs&&mfa<=nowMs;
    if(p.role!=='STAFF'&&!validMfa)return {ok:false,code:'MFA_REQUIRED'};
    const recentReauthentication=nowMs-s.authenticatedAtMs<=proposedPolicy.reauthAgeMs&&
      (p.role==='STAFF'||(validMfa&&nowMs-mfa!<=proposedPolicy.reauthAgeMs));
    return {ok:true,subject:s.subject,recentReauthentication,
      actor:Object.freeze({companyId:p.companyId,userId:p.subject,employeeId:p.employeeId,role:p.role,active:true,
        grants:Object.freeze([...p.grants]),assignedBranches:Object.freeze([...p.assignedBranches])})};
  } catch {return {ok:false,code:'AUTH_UNAVAILABLE'};}
}
