import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { handler } from '../server.mjs';
import { MemoryStore,passwordHash,verifyPassword } from '../auth.mjs';
const pw='local-only-fixture-not-a-real-password';
const hash=await passwordHash(pw);
test('hash validation, random salts and wrong password',async()=>{assert.notEqual(hash,await passwordHash(pw));assert(await verifyPassword(pw,hash));assert.equal(await verifyPassword('wrong',hash),false);});
test('hosted demo refuses memory store and missing config',()=>{assert.throws(()=>handler({store:new MemoryStore(),passwordHash:hash,origin:'https://demo.test'}));assert.throws(()=>handler({origin:'https://demo.test'}));});
test('HTTP end-to-end login, authorization, logout, expiry and rate limiting',async t=>{
 let now=Date.now(); const store=new MemoryStore();
 const server=createServer(); await new Promise(r=>server.listen(0,'127.0.0.1',r)); t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 server.on('request',handler({store,passwordHash:hash,origin,secure:false,clock:()=>now}));
 const get=(path,cookie)=>fetch(origin+path,{redirect:'manual',headers:cookie?{cookie}:{}});
 const post=(path,password=pw,cookie,from=origin)=>fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin:from,'content-type':'application/x-www-form-urlencoded',...(cookie?{cookie}:{})},body:new URLSearchParams({username:'Test',password})});
 let r=await get('/');assert.equal(r.status,200);assert.match(await r.text(),/เข้าสู่ระบบทดลอง/);
 for(const path of ['/beta','/private/prototype.html','/api/beta','/prototype.html','/server.mjs','/../private/prototype.html','/private%2Fprototype.html']){r=await get(path);assert([303,404].includes(r.status));assert(!((await r.text()).includes('Team Review')));}
 r=await post('/login',pw,undefined,'https://foreign.test');assert.equal(r.status,403);
 r=await post('/login','wrong');assert.equal(r.status,401);assert.equal(r.headers.get('set-cookie'),null);
 r=await post('/login');assert.equal(r.status,303);assert.equal(r.headers.get('location'),'/beta');const full=r.headers.get('set-cookie');assert.match(full,/HttpOnly/);assert.match(full,/SameSite=Strict/);const cookie=full.split(';')[0];
 r=await get('/beta',cookie);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('content-security-policy'),/connect-src 'none'/);assert.match(await r.text(),/Test · Role simulation/);
 r=await get('/beta',cookie+'x');assert.equal(r.status,303);
 r=await post('/logout',pw,cookie);assert.equal(r.status,303);assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await get('/beta',cookie)).status,303);
 r=await post('/login');const cookie2=r.headers.get('set-cookie').split(';')[0];now+=1800001;assert.equal((await get('/beta',cookie2)).status,303);
 for(let i=0;i<10;i++)assert.equal((await post('/login','wrong')).status,401);
 assert.equal((await post('/login')).status,429);
});
