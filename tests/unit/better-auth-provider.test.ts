import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {memoryAdapter} from 'better-auth/adapters/memory';
import {createAuthCandidate} from '../../packages/auth/better-auth-config.ts';
const origin='https://ps-local.test';
function makeFixture(){
 const db:Record<string,any[]>={user:[],session:[],account:[],verification:[],twoFactor:[],rateLimit:[]};
 let resetToken:string|undefined;
 const auth=createAuthCandidate({baseURL:origin,secret:randomBytes(32).toString('hex'),database:memoryAdapter(db),
  sendReset:async({token})=>{resetToken=token;}});
 let cookies=new Map<string,string>();
 async function call(path:string,body?:Record<string,unknown>){
  const headers=new Headers({origin,cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),'content-type':'application/json','x-forwarded-for':'127.0.0.1'});
  const response=await auth.handler(new Request(origin+'/api/auth'+path,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})}));
  for(const s of response.headers.getSetCookie()){const p=s.split(';')[0],i=p.indexOf('=');if(i>=0){if(s.includes('Max-Age=0'))cookies.delete(p.slice(0,i));else cookies.set(p.slice(0,i),p.slice(i+1));}}
  const result=await response.json().catch(()=>null);
  return {status:response.status,result};
 }
 return {auth,db,call,clear:()=>cookies.clear(),cookie:()=>[...cookies].map(([k,v])=>k+'='+v).join('; '),get resetToken(){return resetToken;}};
}
function syntheticSecret(){return randomBytes(24).toString('base64url');}
async function addUser(f:ReturnType<typeof makeFixture>,password:string){
 return f.auth.api.createUser({body:{email:'staff@example.invalid',name:'Synthetic test only',password,role:'user',data:{username:'staff.test'}}});
}
test('actual Better Auth: server-created username login, public signup disabled, no plaintext stored, logout',async()=>{
 const f=makeFixture(),password=syntheticSecret();
 assert.ok((await f.call('/sign-up/email',{email:'outsider@example.invalid',name:'Test',password,username:'outside'})).status>=400);
 await addUser(f,password);
 assert.equal(f.db.user.length,1);
 assert.notEqual(f.db.account[0]?.password,password);
 assert.equal(typeof f.db.account[0]?.password,'string');
 assert.ok((await f.call('/sign-in/username',{username:'staff.test',password:syntheticSecret()})).status>=400);
 assert.equal((await f.call('/sign-in/username',{username:'staff.test',password})).status,200);
 const s=await f.call('/get-session');
 assert.equal(s.result?.user?.username,'staff.test');
 assert.equal((await f.call('/sign-out',{})).status,200);
 assert.equal((await f.call('/get-session')).result,null);
});
test('actual Better Auth: reset token one-use, previous session and previous password invalidated',async()=>{
 const f=makeFixture(),password=syntheticSecret(),replacement=syntheticSecret();
 await addUser(f,password);
 assert.equal((await f.call('/sign-in/username',{username:'staff.test',password})).status,200);
 const oldCookie=f.cookie();
 assert.ok(oldCookie);
 assert.equal((await f.call('/request-password-reset',{email:'staff@example.invalid',redirectTo:origin+'/reset'})).status,200);
 assert.ok(f.resetToken);
 const token=f.resetToken!;
 assert.equal((await f.call('/reset-password',{token,newPassword:replacement})).status,200);
 const stale=await f.auth.api.getSession({headers:new Headers({cookie:oldCookie})});
 assert.equal(stale,null);
 assert.ok((await f.call('/reset-password',{token,newPassword:syntheticSecret()})).status>=400);
 f.clear();
 assert.ok((await f.call('/sign-in/username',{username:'staff.test',password})).status>=400);
 assert.equal((await f.call('/sign-in/username',{username:'staff.test',password:replacement})).status,200);
});
function testTotp(uri:string):string{
 const raw=new URL(uri).searchParams.get('secret')!;
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,acc=0;const bytes:number[]=[];
 for(const ch of raw.toUpperCase().replace(/=+$/,'')){const n=alphabet.indexOf(ch);if(n<0)throw new Error('invalid synthetic TOTP URI');acc=(acc<<5)|n;bits+=5;if(bits>=8){bits-=8;bytes.push((acc>>bits)&255);}}
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const digest=createHmac('sha1',Buffer.from(bytes)).update(counter).digest();const offset=digest[digest.length-1]&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
test('actual Better Auth TOTP enrollment and challenge: password alone yields no session for enrolled synthetic user',async()=>{
 const f=makeFixture(),password=syntheticSecret();
 await addUser(f,password);
 assert.equal((await f.call('/sign-in/username',{username:'staff.test',password})).status,200);
 const enrolled=await f.call('/two-factor/enable',{password,method:'totp'});
 assert.equal(enrolled.status,200);assert.ok(enrolled.result?.totpURI);
 const uri=enrolled.result.totpURI;
 assert.equal((await f.call('/two-factor/verify-totp',{code:testTotp(uri),trustDevice:false})).status,200);
 await f.call('/sign-out',{});f.clear();
 const login=await f.call('/sign-in/username',{username:'staff.test',password});
 assert.equal(login.status,200);assert.equal(login.result?.twoFactorRedirect,true);
 assert.equal((await f.call('/get-session')).result,null);
 assert.equal((await f.call('/two-factor/verify-totp',{code:testTotp(uri),trustDevice:false})).status,200);
 assert.equal((await f.call('/get-session')).result?.user?.username,'staff.test');
});
