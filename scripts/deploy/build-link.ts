/** Builds the synthetic test link into .vercel/output (Vercel Build Output API v3).
 *  Only the built page and one bundled function are uploaded: no source, docs, SQL or .env files. */
import {mkdir, rm, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';

const at=(path:string)=>fileURLToPath(new URL('../../'+path,import.meta.url));
const out=at('.vercel/output'), fn=out+'/functions/api.func';
await rm(out,{recursive:true,force:true});
await mkdir(fn,{recursive:true});
await build({configFile:at('apps/web/vite.config.ts'),build:{outDir:out+'/static',emptyOutDir:true,sourcemap:false}});
await build({configFile:false,root:at(''),publicDir:false,ssr:{noExternal:true},build:{ssr:at('apps/api/demo/hosted.ts'),outDir:fn,emptyOutDir:true,rollupOptions:{output:{entryFileNames:'index.mjs'}}}});
await writeFile(fn+'/.vc-config.json',JSON.stringify({runtime:'nodejs24.x',handler:'index.mjs',launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:10,regions:['sin1']}));
const headers={
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'
};
await writeFile(out+'/config.json',JSON.stringify({version:3,routes:[{src:'/(.*)',headers,continue:true},{src:'/api/.*',dest:'/api'},{handle:'filesystem'}]},null,2));
console.log('Built '+out);
