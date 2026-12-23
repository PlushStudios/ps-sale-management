import test from 'node:test';
import assert from 'node:assert/strict';
import type {AddressInfo} from 'node:net';
import {request} from 'node:http';
import {makeDemoServer} from '../../apps/api/demo/server.ts';

type Call=(method:string,path:string,body?:unknown,cookie?:string,headers?:Record<string,string>)=>Promise<{status:number;body:any;cookie:string}>;
const credentials={username:'Unit',password:'unit-only-value'}, start=Date.parse('2026-12-23T03:00:00Z');
async function withServer(fn:(call:Call,port:number,clock:{ms:number})=>Promise<void>){
  const clock={ms:start}, server=makeDemoServer({credentials,now:()=>new Date(clock.ms)});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const port=(server.address() as AddressInfo).port;
  try{await fn(async(method,path,body,cookie='',headers={'x-ps-request':'1'})=>{
    const r=await fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{...headers,cookie,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:r.status,body:await r.json(),cookie:(r.headers.get('set-cookie')??'').split(';')[0]!};
  },port,clock);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}
async function signInAs(call:Call,view:string){
  const {cookie}=await call('POST','/api/demo/login',credentials);
  const r=await call('POST','/api/demo/view',{view},cookie);
  return {cookie,body:r.body};
}
const week='/api/schedule?from=2026-12-21&to=2026-12-27';
const write={employeeId:'demo-a',date:'2026-12-24',kind:'PLANNED',status:'WD',segments:[{branchId:'siam',start:'12:00',end:'20:00',breakMin:60,otMin:0,assignment:'Store'}],reason:'test',expectedVersion:1};

test('No business data without a session; sign-out revokes it',()=>withServer(async call=>{
  for(const p of [week,'/api/me','/api/history']) assert.equal((await call('GET',p)).status,401);
  assert.equal((await call('GET',week,undefined,'ps_demo_session=forged')).status,401);
  const s=await signInAs(call,'manager');
  assert.equal((await call('GET',week,undefined,s.cookie)).status,200);
  await call('DELETE','/api/demo/session',undefined,s.cookie);
  assert.equal((await call('GET',week,undefined,s.cookie)).status,401);
}));
test('Sign-in needs the right user and password, and never says which was wrong',()=>withServer(async call=>{
  const wrong=[{...credentials,password:'x'},{...credentials,username:'x'}];
  const replies=[];for(const b of wrong) replies.push(await call('POST','/api/demo/login',b));
  for(const r of replies){assert.equal(r.status,401);assert.equal(r.cookie,'');}
  assert.deepEqual(replies[0]!.body,replies[1]!.body);
  assert.equal((await call('POST','/api/demo/login',{username:credentials.username})).status,422);
  // The old password-free entry is gone.
  assert.equal((await call('POST','/api/demo/session',{persona:'manager'})).status,401);
  const ok=await call('POST','/api/demo/login',credentials);
  assert.equal(ok.status,200);
  assert.equal(JSON.stringify(ok.body).includes(credentials.password),false);
}));
test('Five wrong passwords lock sign-in for a minute, even for the right one',()=>withServer(async(call,_port,clock)=>{
  for(let i=0;i<5;i++) assert.equal((await call('POST','/api/demo/login',{...credentials,password:'x'})).status,401);
  assert.equal((await call('POST','/api/demo/login',credentials)).status,429);
  clock.ms+=60001;
  assert.equal((await call('POST','/api/demo/login',credentials)).status,200);
}));
test('Sessions expire after eight hours',()=>withServer(async(call,_port,clock)=>{
  const s=await signInAs(call,'manager');
  clock.ms+=8*3600000;
  assert.equal((await call('GET','/api/me',undefined,s.cookie)).status,401);
}));
test('Switching view needs a session, accepts only fixed views, and applies that role on the server',()=>withServer(async call=>{
  assert.equal((await call('POST','/api/demo/view',{view:'administrator'})).status,401);
  const s=await signInAs(call,'staff');
  assert.equal(s.body.role,'STAFF');
  assert.equal((await call('POST','/api/schedule/day',write,s.cookie)).status,403);
  for(const view of ['owner','__proto__','STAFF']) assert.equal((await call('POST','/api/demo/view',{view},s.cookie)).status,422);
  assert.equal((await call('GET','/api/me',undefined,s.cookie)).body.role,'STAFF');
  assert.equal((await call('POST','/api/demo/view',{view:'manager'},s.cookie)).body.role,'MANAGER');
  assert.equal((await call('POST','/api/schedule/day',write,s.cookie)).status,200);
}));
test('Staff direct API writes are denied even when claiming another role',()=>withServer(async call=>{
  const s=await signInAs(call,'staff');
  const before=(await call('GET',week,undefined,s.cookie)).body.planned;
  for(const [p,b] of [['day',{...write,role:'ADMINISTRATOR'}],['target',{branchId:'siam',date:'2026-12-24',count:9,expectedVersion:1}],['verify',{employeeId:'demo-a',date:'2026-12-22',expectedVersion:1}],['swap',{date:'2026-12-24',a:'demo-a',b:'demo-b',versionA:1,versionB:1,reason:'x'}]] as const)
    assert.equal((await call('POST','/api/schedule/'+p,b,s.cookie)).status,403,p);
  assert.deepEqual((await call('GET',week,undefined,s.cookie)).body.planned,before);
}));
test('Manager saves, stale write gets 409, malformed input gets 422 not 500',()=>withServer(async call=>{
  const s=await signInAs(call,'manager');
  assert.equal((await call('POST','/api/schedule/day',write,s.cookie)).body.version,2);
  assert.equal((await call('POST','/api/schedule/day',{...write,status:'HD'},s.cookie)).status,409);
  for(const body of [{},{...write,segments:'x'},{...write,segments:[null]},{...write,kind:'OTHER'},{...write,expectedVersion:'2'}]) assert.equal((await call('POST','/api/schedule/day',body,s.cookie)).status,422);
}));
test('Cross-site writes and non-loopback hosts are refused',()=>withServer(async(call,port)=>{
  assert.equal((await call('POST','/api/demo/login',credentials,'',{})).status,403);
  assert.equal((await call('POST','/api/demo/login',credentials,'',{'x-ps-request':'1',origin:'https://evil.example'})).status,403);
  const status=await new Promise(r=>request({port,host:'127.0.0.1',path:'/api/me',headers:{host:'evil.example'}},x=>{x.resume();r(x.statusCode);}).end());
  assert.equal(status,421);
}));
test('Demo server refuses to start in production mode or without credentials',()=>{
  assert.throws(()=>makeDemoServer({credentials:{username:'',password:''}}),/DEMO_CREDENTIALS_REQUIRED/);
  const old=process.env.NODE_ENV;process.env.NODE_ENV='production';
  try{assert.throws(()=>makeDemoServer({credentials}),/PRODUCTION_DISABLED/);}finally{if(old===undefined) delete process.env.NODE_ENV;else process.env.NODE_ENV=old;}
});
