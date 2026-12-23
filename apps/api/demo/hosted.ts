/** Vercel entry for the synthetic test link. Closed until the owner sets DEMO_USERNAME and DEMO_PASSWORD there. */
import type {RequestListener} from 'node:http';
import {makeDemoHandler} from './server.ts';

let handler:RequestListener|undefined;
const hosted:RequestListener=(req,res)=>{
  const username=process.env.DEMO_USERNAME??'', password=process.env.DEMO_PASSWORD??'';
  if(!username||!password){
    res.statusCode=503;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify({error:'NOT_CONFIGURED',message:'ยังไม่เปิดให้เข้าใช้ ผู้ดูแลต้องตั้งชื่อผู้ใช้และรหัสผ่านก่อน'}));
    return;
  }
  handler??=makeDemoHandler({credentials:{username,password},hosted:true});
  handler(req,res);
};
export default hosted;
