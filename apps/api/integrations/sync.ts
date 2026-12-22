import {createHash} from 'node:crypto';
import {dateOnly} from '../../../packages/shared/core.ts';
type Fact={sourceStore:string;sourceId:string;updatedAt:string;businessDate:string;status:string;netSatang:number|null};
type Batch={complete:boolean;records:readonly Fact[];expectedCount:number};
export function prepareSync(existing:readonly Fact[],batch:Batch){
 if(!batch.complete||batch.records.length!==batch.expectedCount)throw new Error('INCOMPLETE_COVERAGE');
 const key=(x:Fact)=>JSON.stringify([x.sourceStore,x.sourceId]);
 const hash=(x:Fact)=>createHash('sha256').update(JSON.stringify([x.sourceStore,x.sourceId,x.updatedAt,x.businessDate,x.status,x.netSatang])).digest('hex');
 const known=new Map(existing.map(x=>[key(x),x]));const seen=new Set<string>();
 const inserted:Fact[]=[],updated:Fact[]=[],unchanged:Fact[]=[],stale:Fact[]=[];
 for(const f of batch.records){
  if(!f.sourceStore||!f.sourceId||!f.status||!Number.isFinite(Date.parse(f.updatedAt))||!/(Z|[+-]\d{2}:\d{2})$/.test(f.updatedAt)||(f.netSatang!==null&&!Number.isSafeInteger(f.netSatang)))throw new Error('INVALID_SOURCE_RECORD');
  dateOnly(f.businessDate); const k=key(f);if(seen.has(k))throw new Error('DUPLICATE_SOURCE');seen.add(k);
  const old=known.get(k);if(!old){inserted.push(f);continue}
  const a=Date.parse(f.updatedAt),b=Date.parse(old.updatedAt);
  if(a<b){stale.push(f);continue}
  if(hash(f)===hash(old)){unchanged.push(f);continue}
  if(a===b)throw new Error('CONFLICT_SAME_VERSION');
  updated.push(f);
 }
 // An absent source order is never deleted automatically.
 return {inserted,updated,unchanged,stale,deleteIds:[] as string[]};
}
export interface SalesReader{
 listOrders(input:{from:string;to:string;changedSince?:string;cursor?:string}):Promise<{records:readonly Fact[];nextCursor?:string;complete:boolean}>;
}
/** Until ZORT entitlement, field mappings and credentials are verified, live adapter must be unavailable. */
export class UnconfiguredZort implements SalesReader{
 async listOrders():Promise<never>{throw new Error('ZORT_NOT_CONFIGURED');}
}
