/** Vercel entry for the synthetic test link. Closed until the owner sets DEMO_USERNAME and DEMO_PASSWORD there.
 *  With PGHOST set it uses the Neon test branch, and stays closed if any other PG* value is missing. */
import type {RequestListener} from 'node:http';
import {neonBackend, neonPool} from './neon.ts';
import {makeDemoHandler} from './server.ts';

let handler:RequestListener|undefined;
const hosted:RequestListener=(req,res)=>{
  const username=process.env.DEMO_USERNAME??'', password=process.env.DEMO_PASSWORD??'', wantsDatabase=!!process.env.PGHOST;
  if(!handler&&username&&password){
    const pool=wantsDatabase?neonPool(process.env):null;
    if(!wantsDatabase||pool) handler=makeDemoHandler({credentials:{username,password},hosted:true,...(pool?{backend:neonBackend(pool)}:{})});
  }
  if(!handler){
    res.statusCode=503;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify({error:'NOT_CONFIGURED',message:'ยังไม่เปิดให้เข้าใช้ ผู้ดูแลต้องตั้งค่าให้ครบก่อน'}));
    return;
  }
  handler(req,res);
};
export default hosted;
