// Synthetic review only. No real data, no asset/static serving, no external API.
const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const unhex=str=>Uint8Array.from(str.match(/../g),v=>parseInt(v,16));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const cookieName='__Host-ps_beta';
const loginCsp="default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const demoCsp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
function reply(body,status=200,extras={},csp=loginCsp){return new Response(body,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store, private','Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive','Strict-Transport-Security':'max-age=31536000',...extras}});}
const redirect=(path,extras={})=>reply(null,303,{Location:path,...extras});
const setCookie=(token,age)=>cookieName+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const page=(title,body)=>'<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>*{box-sizing:border-box}body{background:#ecebe7;color:#15110b;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}main{background:white;border:1px solid #e5c29c;border-radius:16px;padding:32px;width:min(100%,420px)}h1{font-size:27px;margin:12px 0}label{display:block;margin:16px 0 5px}input,button{width:100%;padding:13px;font:inherit;border:1px solid #b9b1a9;border-radius:8px}button{background:#15110b;color:white;margin-top:20px;cursor:pointer}small,p{color:#695f55}a{color:#805625}</style><main><small>PLUSH STUDIOS</small><h1>'+title+'</h1>'+body+'<p><small>V2.17.8 · ข้อมูลจำลองเท่านั้น</small></p></main></html>';
const login=(msg='')=>page('PS Sale Management','<p>เข้าสู่ระบบทดลอง</p>'+(msg?'<p role="alert">'+msg+'</p>':'')+'<form action="/login" method="post"><label for="u">Username</label><input id="u" name="username" autocomplete="username" maxlength="50" required><label for="p">Password</label><input id="p" type="password" name="password" autocomplete="current-password" maxlength="128" required><button>เข้าสู่ระบบ</button></form>');
function tokenFrom(req){const matches=(req.headers.get('cookie')??'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookieName+'='));const token=matches.length===1?matches[0].slice(cookieName.length+1):'';return /^[a-f0-9]{64}$/.test(token)?token:null;}
async function form(req){if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('content-type')??''))throw Error('type');let size=0;const reader=req.body?.getReader();if(!reader)throw Error('missing body');let data='';const decoder=new TextDecoder();while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();throw Error('size');}data+=decoder.decode(value,{stream:true});}return new URLSearchParams(data+decoder.decode());}
async function verify(pass,env){if(!/^[a-f0-9]{48}$/.test(pass??''))return false;const key=await crypto.subtle.importKey('raw',unhex(env.BETA_AUTH_KEY),{name:'HMAC',hash:'SHA-256'},false,['verify']);return crypto.subtle.verify('HMAC',key,unhex(env.BETA_AUTH_MAC),enc.encode(pass));}
export function createBeta(html,{now=Date.now}={}){
 return async(req,env)=>{
  try{
   const url=new URL(req.url),path=url.pathname,method=req.method;
   if(url.protocol!=='https:'||env.BETA_ORIGIN!==url.origin||!env.BETA_DB||!(/^[a-f0-9]{64}$/.test(env.BETA_AUTH_KEY??''))||!(/^[a-f0-9]{64}$/.test(env.BETA_AUTH_MAC??'')))return reply('Beta unavailable',503);
   if(method==='POST'&&req.headers.get('Origin')!==env.BETA_ORIGIN)return reply('Forbidden',403);
   const db=env.BETA_DB,time=now(),token=tokenFrom(req),hash=token?await digest(token+':'+env.BETA_AUTH_MAC):null;
   if(method==='GET'&&(path==='/'||path==='/login'))return reply(login());
   if(method==='POST'&&path==='/login'){
    const attempt=await db.prepare('INSERT INTO attempts (id,slot,uses) VALUES (1,?,1) ON CONFLICT (id) DO UPDATE SET uses=CASE WHEN attempts.slot=excluded.slot THEN min(attempts.uses+1,11) ELSE 1 END,slot=excluded.slot RETURNING uses').bind(Math.floor(time/60000)).first();
    if(!attempt||attempt.uses>10)return reply(login('ลองใหม่ในอีกสักครู่'),429,{'Retry-After':'60'});
    let f;try{f=await form(req)}catch{return reply(login('คำขอไม่ถูกต้อง'),400);}
    if(!(await verify(f.get('password'),env))||f.get('username')!=='Test'||f.getAll('username').length!==1||f.getAll('password').length!==1)return reply(login('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'),401);
    const fresh=random(),freshHash=await digest(fresh+':'+env.BETA_AUTH_MAC);
    const changes=[db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(time),db.prepare('INSERT INTO sessions (token_hash,expires_at) VALUES (?,?)').bind(freshHash,time+1800000)];
    if(hash)changes.unshift(db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash));
    await db.batch(changes);
    return redirect('/beta',{'Set-Cookie':setCookie(fresh,1800)});
   }
   if(method==='GET'&&path==='/beta'){
    if(!hash||!await db.prepare('SELECT 1 FROM sessions WHERE token_hash=? AND expires_at>?').bind(hash,time).first())return redirect('/login');
    return reply(html,200,{},demoCsp);
   }
   if(method==='GET'&&path==='/logout')return reply(page('ออกจากระบบ','<form action="/logout" method="post"><button>ยืนยันออกจากระบบ</button></form><p><a href="/beta">กลับไปยังระบบ</a></p>'));
   if(method==='POST'&&path==='/logout'){
    if(hash)await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(hash).run();
    return redirect('/login',{'Set-Cookie':setCookie('',0)});
   }
   return reply('Not found',404);
  }catch{return reply('Beta unavailable',503);}
 };
}
