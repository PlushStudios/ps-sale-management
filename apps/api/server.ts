/** Local readiness endpoint only. No public data or demo role-switch auth. This is NOT production server. */
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
export const progress={
 baseline:'V2.17.8',
 mode:'LOCAL_SYNTHETIC_ONLY',
 stages:[
 ['07.04','partial','Pinned dependencies and strict TypeScript check passed; React application pending'],
 ['07.05','partial','Neon Free Singapore DEV schema and isolated staging tested; full schema pending'],
 ['07.06','partial','Better Auth synthetic login/reset/TOTP and identity guard tested; no live login or DB session integration'],
 ['07.07','partial','Private workspace/estimate RLS and read adapter tests; full UI/API and payroll gates pending'],
 ['07.08','partial','Initial real ZORT aggregate and SKU staging; no published data or live recurring sync'],
 ['07.09','partial','Quota/reconciliation functions; no Drive/OCR connection'],
 ['07.10','partial','Timezone and reminder planning; no live scheduler'],
 ['07.11','partial','41 local tests, strict typecheck and three PostgreSQL rollback suites passed; end-to-end pending'],
 ['07.12','blocked','Production and UAT gates not satisfied']
 ]};
export function makeServer(){
 return createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Content-Type','application/json; charset=utf-8');
  if(req.method==='GET'&&req.url==='/health'){res.end(JSON.stringify({status:'local',productionReady:false,baseline:progress.baseline}));return;}
  if(req.method==='GET'&&req.url==='/progress'){res.end(JSON.stringify(progress));return;}
  // Deliberate fail closed: a real session provider has not been configured.
  res.statusCode=401;res.end(JSON.stringify({error:'AUTH_NOT_CONFIGURED'}));
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.env.NODE_ENV==='production')throw new Error('PRODUCTION_DISABLED');
 const port=Number(process.env.PORT||4178);
 makeServer().listen(port,'127.0.0.1',()=>console.log('Local readiness: http://127.0.0.1:'+port+'/progress'));
}
