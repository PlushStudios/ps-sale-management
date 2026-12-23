import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { hashToken, issueToken, verifyPassword, MemoryStore } from './auth.mjs';

const protectedHtml = new URL('./private/prototype.html',import.meta.url);
const loginCsp="default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const demoCsp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
function page(title,body){return '<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>*{box-sizing:border-box}body{background:#ecebe7;color:#15110b;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}main{background:white;border:1px solid #e5c29c;border-radius:16px;padding:32px;width:min(100%,420px)}h1{font-size:27px;margin:12px 0}label{display:block;margin:16px 0 5px}input,button{width:100%;padding:13px;font:inherit;border:1px solid #b9b1a9;border-radius:8px}button{background:#15110b;color:white;margin-top:20px;cursor:pointer}small,p{color:#695f55}a{color:#805625}</style><main><small>PLUSH STUDIOS</small><h1>'+title+'</h1>'+body+'<p><small>V2.17.8 · ข้อมูลจำลองเท่านั้น</small></p></main></html>'}
const login=(msg='')=>page('PS Sale Management', '<p>เข้าสู่ระบบทดลอง</p>'+ (msg?'<p role="alert">'+msg+'</p>':'')+'<form action="/login" method="post"><label for="u">Username</label><input id="u" name="username" autocomplete="username" required maxlength="50"><label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required maxlength="256"><button>เข้าสู่ระบบ</button></form>');
const logout=()=>page('ออกจากระบบ','<form action="/logout" method="post"><button>ยืนยันออกจากระบบ</button></form><p><a href="/beta">กลับไปยังระบบ</a></p>');
function headers(res,csp=loginCsp){res.setHeader('Cache-Control','no-store, private');res.setHeader('Content-Security-Policy',csp);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');}
function send(res,status,body,csp){headers(res,csp);res.statusCode=status;res.setHeader('Content-Type','text/html; charset=utf-8');res.end(body);}
function redirect(res,path){headers(res);res.statusCode=303;res.setHeader('Location',path);res.end();}
function cookie(req,name){const pairs=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));return pairs.length===1?pairs[0].slice(name.length+1):'';}
async function form(req){if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']??''))throw Error('type');if(req.body!==undefined){if(typeof req.body==='string'&&Buffer.byteLength(req.body)<=2048)return new URLSearchParams(req.body);throw Error('body');}let length=0,parts=[];for await(const chunk of req){length+=chunk.length;if(length>2048)throw Error('size');parts.push(chunk);}return new URLSearchParams(Buffer.concat(parts).toString());}
export function handler({store,passwordHash,origin,secure=true,clock=Date.now}){
  if(!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(passwordHash??'')||!store||!origin)throw Error('Beta configuration missing');
  if(secure&&(!origin.startsWith('https://')||store instanceof MemoryStore))throw Error('Hosted beta requires HTTPS and durable store');
  if(!secure&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Local beta loopback only');
  const name=secure?'__Host-ps_beta':'ps_beta_local';
  const setCookie=(res,token,age)=>res.setHeader('Set-Cookie',name+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':''));
  return async(req,res)=>{
    try{
      headers(res);const path=new URL(req.url,origin).pathname, method=req.method;
      if(method==='POST'&&req.headers.origin!==origin)return send(res,403,'Forbidden');
      const token=cookie(req,name);const key=/^[A-Za-z0-9_-]{43}$/.test(token)?hashToken(token):null;
      const now=clock();
      if(method==='GET'&&(path==='/'||path==='/login'))return send(res,200,login());
      if(method==='POST'&&path==='/login'){
        if(!await store.attempt(now)){res.setHeader('Retry-After','60');return send(res,429,login('ลองใหม่ในอีกสักครู่'));}
        let f;try{f=await form(req)}catch{return send(res,400,login('คำขอไม่ถูกต้อง'));}
        const good=await verifyPassword(f.get('password'),passwordHash);
        if(!good||f.get('username')!=='Test'||f.getAll('password').length!==1||f.getAll('username').length!==1)return send(res,401,login('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'));
        if(key)await store.remove(key);
        const fresh=issueToken();await store.put(hashToken(fresh),now+1800000,now);setCookie(res,fresh,1800);return redirect(res,'/beta');
      }
      if(path==='/beta'&&method==='GET'){
        if(!key||!await store.valid(key,now))return redirect(res,'/login');
        const html=await readFile(protectedHtml,'utf8');return send(res,200,html,demoCsp);
      }
      if(path==='/logout'&&method==='GET')return send(res,200,logout());
      if(path==='/logout'&&method==='POST'){if(key)await store.remove(key);setCookie(res,'',0);return redirect(res,'/login');}
      return send(res,404,'Not found');
    }catch{return send(res,503,'Beta unavailable');}
  };
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.env.VERCEL||process.env.NODE_ENV==='production')throw Error('Local server only');
  const port=Number(process.env.PORT??3030);
  createServer(handler({store:new MemoryStore(),passwordHash:process.env.BETA_PASSWORD_HASH,origin:'http://127.0.0.1:'+port,secure:false})).listen(port,'127.0.0.1',()=>console.log('Beta loopback ready'));
}
