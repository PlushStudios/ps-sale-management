import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive=promisify(scrypt);
export const hashToken = value => createHash('sha256').update(value).digest('hex');
export async function passwordHash(password) {
  if (typeof password !== 'string' || password.length < 16 || Buffer.byteLength(password)>256) throw Error('Use 16–256 character private password');
  const salt=randomBytes(16);
  return salt.toString('hex')+':'+(await derive(password,salt,64)).toString('hex');
}
export async function verifyPassword(password, hash) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)||typeof password!=='string'||Buffer.byteLength(password)>256) return false;
  const [salt,key]=hash.split(':');
  return timingSafeEqual(await derive(password,Buffer.from(salt,'hex'),64),Buffer.from(key,'hex'));
}
export class MemoryStore {
  sessions=new Map(); window=0; count=0;
  async attempt(now) {const time=Math.floor(now/60000);if(time!==this.window){this.window=time;this.count=0;}return ++this.count<=10;}
  async put(hash,expires,now){for(const [key,end] of this.sessions)if(end<=now)this.sessions.delete(key);if(this.sessions.size>=1000)throw Error('Capacity');this.sessions.set(hash,expires);}
  async valid(hash,now){return (this.sessions.get(hash)??0)>now;}
  async remove(hash){this.sessions.delete(hash);}
}
export class PgStore {
  constructor(pool){this.pool=pool;}
  async check(){const r=await this.pool.query("select current_database() as db, current_user as role, has_schema_privilege(current_user,'beta_auth','USAGE') as access");if(r.rows[0]?.db!=='ps_beta_auth'||r.rows[0]?.role!=='ps_beta_runtime'||!r.rows[0]?.access)throw Error('Wrong beta database or role');}
  async attempt(now){const slot=Math.floor(now/60000);const r=await this.pool.query('insert into beta_auth.attempts (id,slot,uses) values (1,$1,1) on conflict (id) do update set uses=case when beta_auth.attempts.slot=excluded.slot then least(beta_auth.attempts.uses+1,11) else 1 end, slot=excluded.slot returning uses',[slot]);return r.rows[0].uses<=10;}
  async put(hash,expires,now){await this.pool.query('delete from beta_auth.sessions where expires_at <= $1',[now]);await this.pool.query('insert into beta_auth.sessions (token_hash,expires_at) values ($1,$2)',[hash,expires]);}
  async valid(hash,now){const r=await this.pool.query('select 1 from beta_auth.sessions where token_hash=$1 and expires_at>$2',[hash,now]);return r.rowCount===1;}
  async remove(hash){await this.pool.query('delete from beta_auth.sessions where token_hash=$1',[hash]);}
}
export function issueToken(){return randomBytes(32).toString('base64url');}
