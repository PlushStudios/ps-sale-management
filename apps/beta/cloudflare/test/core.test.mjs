import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createBeta } from '../core.mjs';
const html=await readFile(new URL('../../private/prototype.html',import.meta.url),'utf8');
const schema=await readFile(new URL('../schema.sql',import.meta.url),'utf8');
const origin='https://beta.example.test',key='01'.repeat(32),password='ab'.repeat(24);
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);
 const db={prepare(sql){return{bind(...args){return{first:async()=>sqlite.prepare(sql).get(...args)??null,run:async()=>sqlite.prepare(sql).run(...args)};}};},async batch(stmts){sqlite.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 let now=1800000000000;
 const env={BETA_DB:db,BETA_ORIGIN:origin,BETA_AUTH_KEY:key,BETA_AUTH_MAC:createHmac('sha256',Buffer.from(key,'hex')).update(password).digest('hex')};
 const handle=createBeta(html,{now:()=>now});
 const get=(path,cookie,where=origin)=>handle(new Request(where+path,{headers:cookie?{cookie}:{}}),env);
 const post=(path,pw=password,cookie,from=origin)=>handle(new Request(origin+path,{method:'POST',headers:{origin:from,'content-type':'application/x-www-form-urlencoded',...(cookie?{cookie}:{})},body:new URLSearchParams({username:'Test',password:pw})}),env);
 return {env,get,post,advance:ms=>now+=ms,sqlite};
}
test('login and static asset isolation',async()=>{const {get,post,sqlite}=fixture();let r=await get('/');assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/Role simulation/);for(const p of ['/beta','/private/prototype.html','/worker.mjs','/core.mjs','/api/beta','/private%2fprototype.html']){r=await get(p);assert([303,404].includes(r.status));assert(!((await r.text()).includes('Role simulation')));}assert.equal((await post('/login','wrong')).status,401);r=await post('/login');assert.equal(r.status,303);const raw=r.headers.get('set-cookie');assert.match(raw,/Secure; HttpOnly; SameSite=Strict/);const cookie=raw.split(';')[0];const found=sqlite.prepare('SELECT token_hash FROM sessions').get().token_hash;assert.notEqual(found,cookie.split('=')[1]);r=await get('/beta',cookie);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(await r.text(),/Role simulation/);assert.equal((await get('/beta',cookie+'x')).status,303);assert.equal((await post('/logout',password,cookie)).status,303);assert.equal((await get('/beta',cookie)).status,303);});
test('origin, expiry, duplicate cookie, secret rotation and fail closed',async()=>{const {get,post,env,advance}=fixture();assert.equal((await post('/login',password,undefined,'https://other.test')).status,403);assert.equal((await get('/',undefined,'https://other.test')).status,503);const cookie=(await post('/login')).headers.get('set-cookie').split(';')[0];assert.equal((await get('/beta',cookie+'; '+cookie)).status,303);advance(1800001);assert.equal((await get('/beta',cookie)).status,303);const c2=(await post('/login')).headers.get('set-cookie').split(';')[0];env.BETA_AUTH_MAC='21'.repeat(32);assert.equal((await get('/beta',c2)).status,303);delete env.BETA_AUTH_KEY;assert.equal((await get('/')).status,503);});
test('shared database limit and rollover',async()=>{const {post,advance,sqlite}=fixture();for(let i=0;i<10;i++)assert.equal((await post('/login','wrong')).status,401);assert.equal((await post('/login')).status,429);assert.equal(sqlite.prepare('SELECT uses FROM attempts').get().uses,11);advance(60000);assert.equal((await post('/login')).status,303);});
