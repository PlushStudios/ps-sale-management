/** Promotions, earnings rules and closing, private requests and settings on Neon. Every call is one transaction as the signed-in
 *  person; the database (migration 0007) checks role, author, version and approval again. Needs migrations 0001-0007. */
import type {Actor} from '../shared/core.ts';
import {reportConflict as conflict} from '../operations/report-store.ts';
import {OPS_EVENTS} from '../operations/ops-store.ts';
import type {OpsBook, OpsChange, OpsEvent, OpsLog, OpsStore} from '../operations/ops-store.ts';
import {READ, WRITE, translate} from './report-store.ts';
import {scoped} from './private-reads.ts';
import type {QueryConnection, QueryPool} from './private-reads.ts';

const ISO=(column:string)=>`to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const WHO=(column:string)=>`(SELECT json_build_object('id',e.id,'name',e.display_name) FROM ps.employee e WHERE (e.company_id,e.id)=(x.company_id,x.${column}))`;
/** The newest `limit` rows, returned oldest first. Row level security leaves out what this person may not see. */
const rows=(table:string,fields:string,newest:string,limit:number,where='true')=>
  `(SELECT coalesce(json_agg(t.row ORDER BY t.n DESC),'[]') FROM (SELECT json_build_object(${fields}) AS row,row_number() OVER (ORDER BY ${newest}) AS n FROM ps.${table} x WHERE x.company_id=$1 AND ${where} ORDER BY n LIMIT ${limit}) t)`;
const LOAD=`SELECT json_build_object(
  'promotions',${rows('promotion',`'id',x.id,'name',x.name,'type',x.type,'detail',x.detail,'branchIds',x.branch_ids,'from',x.starts_on,'to',x.ends_on,'status',x.status,'version',x.version,'replaces',x.replaces,'by',${WHO('created_by')},'decidedBy',${WHO('decided_by')}`,'x.starts_on DESC,x.id',1000)},
  'rules',${rows('earnings_rule',`'id',x.id,'version',x.version,'month',to_char(x.month_start,'YYYY-MM'),'data',x.data,'status',x.status,'reason',x.reason,'at',${ISO('x.proposed_at')},'by',${WHO('proposed_by')},'decidedBy',${WHO('decided_by')}`,'x.version DESC',500)},
  'adjustments',${rows('earnings_adjustment',`'id',x.id,'employeeId',x.employee_id,'month',to_char(x.month_start,'YYYY-MM'),'satang',x.amount_satang,'reason',x.reason,'at',${ISO('x.proposed_at')},'status',x.status,'by',${WHO('proposed_by')},'decidedBy',${WHO('decided_by')}`,'x.proposed_at DESC,x.id',5000)},
  'statements',${rows('earnings_statement',`'employeeId',x.employee_id,'month',to_char(x.month_start,'YYYY-MM'),'status',x.status,'fingerprint',x.fingerprint,'row',x.figures,'adjustments',x.adjustment_ids,'reviewedBy',${WHO('reviewed_by')},'approvedBy',${WHO('approved_by')}`,'x.month_start DESC,x.employee_id',5000)},
  'requests',${rows('private_request',`'id',x.id,'kind',x.kind,'message',x.message,'employeeId',x.employee_id,'at',${ISO('x.requested_at')},'status',x.status,'reply',x.reply,'by',${WHO('employee_id')},'decidedBy',${WHO('decided_by')}`,'x.requested_at DESC,x.id',500)},
  'feedback',${rows('app_feedback',`'at',${ISO('x.updated_at')},'message',x.message,'by',${WHO('updated_by')}`,'x.updated_at DESC,x.id',100)},
  'exports',${rows('export_log',`'at',${ISO('x.updated_at')},'kind',x.kind,'format',x.format,'scope',x.scope,'rows',x.row_count,'by',${WHO('updated_by')}`,'x.updated_at DESC,x.id',1000)},
  'mapping',${rows('product_mapping',`'id',x.id,'kind',x.kind,'key',x.match_key,'collectionId',x.collection_id`,'x.created_at DESC,x.id',1000,'x.active')},
  'options',${rows('option_item',`'list',x.list,'name',x.name,'active',x.active`,'x.position DESC',1000)},
  'documents',${rows('report_document_rule',`'position',x.position,'required',x.required`,'x.position DESC',10)},
  'delegated',(SELECT coalesce(json_agg(x.action ORDER BY x.action),'[]') FROM ps.manager_delegation x WHERE x.company_id=$1 AND x.enabled)) AS book`;
type Loaded=Omit<OpsBook,'lists'|'required'>&{options:{list:string;name:string;active:boolean}[];documents:{position:number;required:boolean}[]};
type LogRow={at:string;actor:string;event_type:string;label:string|null;before_value:string|null;after_value:string|null;reason:string|null};

async function change(c:QueryConnection,company:string,x:OpsChange):Promise<string>{
  /** Exactly one row must change; none means somebody else was first. */
  const one=async(sql:string,values:readonly unknown[])=>{if((await c.query(sql,[company,...values])).rowCount!==1) throw conflict();return '';};
  const month=(m:string)=>m+'-01';
  switch(x.op){
    case 'promotion.create':{
      const f=x.fields, {rows:made}=await c.query<{id:string}>('INSERT INTO ps.promotion(company_id,name,type,detail,branch_ids,starts_on,ends_on,replaces) VALUES($1,$2,$3,$4,$5::uuid[],$6::date,$7::date,$8) RETURNING id',[company,f.name,f.type,f.detail,[...f.branchIds],f.from,f.to,x.replaces]);
      return made[0]!.id;
    }
    case 'promotion.edit':{const f=x.fields;return one("UPDATE ps.promotion SET name=$4,type=$5,detail=$6,branch_ids=$7::uuid[],starts_on=$8::date,ends_on=$9::date,status='DRAFT' WHERE company_id=$1 AND id=$2 AND version=$3",[x.id,x.version,f.name,f.type,f.detail,[...f.branchIds],f.from,f.to]);}
    case 'promotion.move':{
      const move='UPDATE ps.promotion SET status=$4 WHERE company_id=$1 AND id=$2 AND version=$3';
      await one(move,[x.id,x.version,x.status]);
      return x.archive?one(move,[x.archive.id,x.archive.version,'ARCHIVED']):'';
    }
    case 'rule.create': return one('INSERT INTO ps.earnings_rule(company_id,month_start,reason,data) VALUES($1,$2::date,$3,$4::jsonb)',[month(x.month),x.reason,JSON.stringify(x.data)]);
    case 'rule.decide': return one("UPDATE ps.earnings_rule SET status=$3 WHERE company_id=$1 AND id=$2 AND status='PENDING'",[x.id,x.status]);
    case 'adjustment.create': return one('INSERT INTO ps.earnings_adjustment(company_id,employee_id,month_start,amount_satang,reason) VALUES($1,$2,$3::date,$4,$5)',[x.employeeId,month(x.month),x.satang,x.reason]);
    case 'adjustment.decide': return one("UPDATE ps.earnings_adjustment SET status=$3 WHERE company_id=$1 AND id=$2 AND status='PENDING'",[x.id,x.status]);
    case 'statement.review': return one(`INSERT INTO ps.earnings_statement(company_id,employee_id,month_start,figures,fingerprint,adjustment_ids) VALUES($1,$2,$3::date,$4::jsonb,$5,$6::uuid[])
      ON CONFLICT(company_id,employee_id,month_start) DO UPDATE SET status='REVIEWED',figures=excluded.figures,fingerprint=excluded.fingerprint,adjustment_ids=excluded.adjustment_ids`,[x.employeeId,month(x.month),JSON.stringify(x.row),x.fingerprint,[...x.adjustments]]);
    case 'statement.approve': return one("UPDATE ps.earnings_statement SET status='APPROVED' WHERE company_id=$1 AND employee_id=$2 AND month_start=$3::date AND fingerprint=$4 AND status='REVIEWED'",[x.employeeId,month(x.month),x.fingerprint]);
    case 'request.create': return one('INSERT INTO ps.private_request(company_id,kind,message) VALUES($1,$2,$3)',[x.kind,x.message]);
    case 'request.answer': return one("UPDATE ps.private_request SET status=$3,reply=$4 WHERE company_id=$1 AND id=$2 AND status='OPEN'",[x.id,x.status,x.reply]);
    case 'feedback': return one('INSERT INTO ps.app_feedback(company_id,message) VALUES($1,$2)',[x.message]);
    case 'export': return one('INSERT INTO ps.export_log(company_id,kind,format,scope,row_count) VALUES($1,$2,$3,$4,$5)',[x.kind,x.format,x.scope,x.rows]);
    case 'list': return one('INSERT INTO ps.option_item(company_id,list,name,active) VALUES($1,$2,$3,$4) ON CONFLICT(company_id,list,name) DO UPDATE SET active=excluded.active',[x.list,x.name,x.active]);
    case 'required': return one('INSERT INTO ps.report_document_rule(company_id,position,required) VALUES($1,$2,$3) ON CONFLICT(company_id,position) DO UPDATE SET required=excluded.required',[x.index,x.required]);
    case 'delegation': return one('INSERT INTO ps.manager_delegation(company_id,action,enabled) VALUES($1,$2,$3) ON CONFLICT(company_id,action) DO UPDATE SET enabled=excluded.enabled',[x.id,x.on]);
    case 'mapping.add': return one('INSERT INTO ps.product_mapping(company_id,kind,match_key,collection_id) VALUES($1,$2,$3,$4)',[x.kind,x.key,x.collectionId]);
    case 'mapping.remove': return one('UPDATE ps.product_mapping SET active=false WHERE company_id=$1 AND id=$2 AND active',[x.id]);
  }
}

export function createNeonOps(pool:QueryPool):OpsStore{
  async function run<T>(actor:Actor,begin:string,fn:(c:QueryConnection)=>Promise<T>):Promise<T>{
    try{return await scoped(pool,{ok:true,subject:actor.userId,recentReauthentication:false,actor},fn,begin);}catch(e){throw translate(e);}
  }
  return {
    load:actor=>run(actor,READ,async c=>{
      const {options,documents,...book}=(await c.query<{book:Loaded}>(LOAD,[actor.companyId])).rows[0]!.book;
      const list=(key:string)=>options.filter(o=>o.list===key).map(({name,active})=>({name,active}));
      return {...book,lists:{tags:list('tags'),promotionTypes:list('promotionTypes')},required:[true,...[1,2,3,4,5].map(i=>documents.find(d=>d.position===i)?.required??false)]};
    }),
    apply:(actor,x,event)=>run(actor,WRITE,async c=>{
      const id=await change(c,actor.companyId,x);
      if(event) await audit(c,actor,event);
      return id;
    }),
    history:(actor,limit)=>run(actor,READ,async c=>(await c.query<LogRow>(`SELECT ${ISO('x.created_at')} AS at,e.display_name AS actor,x.event_type,x.label,x.before_value,x.after_value,x.reason
      FROM ps.audit_event x JOIN ps.employee e ON (e.company_id,e.id)=(x.company_id,x.actor_employee_id)
      WHERE x.company_id=$1 AND x.event_type=ANY($2::text[]) ORDER BY x.created_at DESC,x.id LIMIT $3`,[actor.companyId,Object.keys(OPS_EVENTS),limit])).rows
      .map((r):OpsLog=>({type:r.event_type as OpsLog['type'],at:r.at,actor:r.actor,label:r.label??'',before:r.before_value??'',after:r.after_value??'',reason:r.reason??''})))
  };
}
const audit=(c:QueryConnection,a:Actor,e:OpsEvent)=>c.query('INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,label,before_value,after_value,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',
  [a.companyId,a.employeeId,e.type,e.label,e.before??'',e.after??'',e.reason||null]);
