/** Starts the synthetic API and the web app together, on this machine only. */
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {makeDemoServer} from '../../apps/api/demo/server.ts';

const envFile=fileURLToPath(new URL('../../.env.demo',import.meta.url));
if(existsSync(envFile)) process.loadEnvFile(envFile);
const username=process.env.DEMO_USERNAME??'', password=process.env.DEMO_PASSWORD??'';
if(!username||!password) throw new Error('Set DEMO_USERNAME and DEMO_PASSWORD in .env.demo');
const api=makeDemoServer({credentials:{username,password}});
await new Promise<void>((resolve,reject)=>{api.once('error',reject);api.listen(4179,'127.0.0.1',resolve);});
const web=await createServer({configFile:fileURLToPath(new URL('../../apps/web/vite.config.ts',import.meta.url))});
await web.listen();
console.log('Demo (synthetic data, resets on restart): http://127.0.0.1:5178');
