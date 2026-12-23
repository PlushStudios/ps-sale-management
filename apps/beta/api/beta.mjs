import { handler } from '../server.mjs';
import { PgStore } from '../auth.mjs';
import pg from 'pg';
let ready;
async function setup(){
  const url=new URL(process.env.BETA_DATABASE_URL??'');
  if(url.protocol!=='postgresql:'||url.pathname!=='/ps_beta_auth'||decodeURIComponent(url.username)!=='ps_beta_runtime'||url.searchParams.get('sslmode')!=='verify-full')throw Error('Isolated TLS database required');
  const origin=process.env.BETA_ORIGIN;
  if(!origin||new URL(origin).origin!==origin)throw Error('Canonical origin required');
  const pool=new pg.Pool({connectionString:url.toString(),max:2,connectionTimeoutMillis:4000,query_timeout:4000});
  const store=new PgStore(pool);await store.check();
  return handler({store,passwordHash:process.env.BETA_PASSWORD_HASH,origin,secure:true});
}
export default async function beta(req,res){
  try{
    // Rewrite targets are strictly whitelisted. Direct calls have the same auth checks.
    const url=new URL(req.url,'https://invalid.example');
    const route=url.searchParams.get('route')??(url.pathname==='/api/beta'?'/':url.pathname);
    if(!['/','/login','/beta','/logout'].includes(route)){res.statusCode=404;res.setHeader('Cache-Control','no-store');return res.end('Not found');}
    req.url=route;
    ready??=setup().catch(e=>{ready=undefined;throw e;});
    const serve=await ready;
    return await serve(req,res);
  }catch{res.statusCode=503;res.setHeader('Cache-Control','no-store');return res.end('Beta unavailable');}
}
