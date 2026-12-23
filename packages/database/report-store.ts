/** Daily reports on Neon. Every call is one transaction as the signed-in person; the database (migration 0006)
 *  checks role, branch, author, version and approval again. Needs migrations 0001-0006. Stores no files. */
import type {Actor} from '../shared/core.ts';
import {ScheduleError} from '../schedule/service.ts';
import {REPORT_EVENTS, reportConflict, reportKey} from '../operations/report-store.ts';
import type {Correction, DocState, Report, ReportEvent, ReportLog, ReportStore} from '../operations/report-store.ts';
import {scoped} from './private-reads.ts';
import type {QueryConnection, QueryPool} from './private-reads.ts';

type Status=Report['status'];
type SummaryRow={branch_id:string;date:string;status:Status;version:number;doc_states:DocState['status'][];passers:number|null;visitors:number|null;purchasers:number|null;nations:Report['nations'];tags:string[]};
type Money=string|number|null;
type DetailRow={branch_id:string;date:string;submitted_by:string|null;submitter:string|null;submitted_at:string|null;verified_by:string|null;verifier:string|null;docs:DocState[];notes:string|null;cash_satang:Money;card_satang:Money;qr_satang:Money;alipay_satang:Money;wechat_satang:Money};
type CorrectionRow={id:string;branch_id:string;date:string;reason:string;files:number;status:Correction['status'];requested_by:string;requester:string;at:string};
type LogRow={at:string;actor:string;event_type:string;branch_id:string;date:string;before_value:string|null;after_value:string|null;reason:string|null};

export const READ='BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', WRITE='BEGIN ISOLATION LEVEL REPEATABLE READ';
const ISO=(column:string)=>`to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const money=(v:Money)=>v===null?null:Number(v); // pg returns bigint as text; the rules keep amounts within safe integers
const person=(id:string|null,name:string|null)=>id?{id,name:name??'—'}:null;

/** Database refusals become the same kind of answer the rules give. Nothing internal reaches the browser. */
export function translate(e:unknown):unknown{
  if(e instanceof ScheduleError) return e;
  const code=(e as {code?:unknown}|null)?.code;
  if(code==='23505'||code==='40001'||code==='40P01') return reportConflict();
  if(code==='42501') return new ScheduleError(403,'FORBIDDEN','ไม่มีสิทธิ์ทำรายการนี้');
  if(code==='23514') return new ScheduleError(422,'DATABASE_RULE','ฐานข้อมูลไม่รับรายการนี้ กรุณาโหลดใหม่และตรวจข้อมูล');
  return e;
}

export function createNeonReports(pool:QueryPool):ReportStore{
  async function run<T>(actor:Actor,begin:string,fn:(c:QueryConnection)=>Promise<T>):Promise<T>{
    try{return await scoped(pool,{ok:true,subject:actor.userId,recentReauthentication:false,actor},fn,begin);}catch(e){throw translate(e);}
  }
  async function write(c:QueryConnection,a:Actor,next:Report,contents:boolean){
    const key=[a.companyId,next.branchId,next.date,next.status];
    const {rows}=next.version===1
      ?await c.query<{id:string}>('INSERT INTO ps.report(company_id,branch_id,business_date,status) VALUES($1,$2,$3::date,$4) RETURNING id',key)
      :await c.query<{id:string}>('UPDATE ps.report SET status=$4 WHERE company_id=$1 AND branch_id=$2 AND business_date=$3::date AND version=$5 RETURNING id',[...key,next.version-1]);
    if(rows.length!==1) throw reportConflict();
    // Verifying or reopening keeps the contents that were sent.
    if(!contents) return;
    const t=next.traffic, m=next.amounts;
    await c.query(`INSERT INTO ps.report_revision(company_id,report_id,passers,visitors,purchasers,notes,cash_satang,card_satang,qr_satang,alipay_satang,wechat_satang,docs,nations,tags)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14::text[])`,
      [a.companyId,rows[0]!.id,t.passer,t.visitor,t.buyer,next.note,m.Cash,m.Card,m.QR,m.Alipay,m.WeChat,JSON.stringify(next.docs),JSON.stringify(next.nations),[...next.tags]]);
  }
  const audit=(c:QueryConnection,a:Actor,x:Readonly<{branchId:string;date:string}>,e:ReportEvent)=>c.query(
    'INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,reason,branch_id,business_date,before_value,after_value) VALUES($1,$2,$3,$4,$5,$6::date,$7,$8)',
    [a.companyId,a.employeeId,e.type,e.reason||null,x.branchId,x.date,e.before,e.after]);

  return {
    load:(actor,from,to)=>run(actor,READ,async c=>{
      const range=[actor.companyId,from,to], reports=new Map<string,Report>();
      for(const r of (await c.query<SummaryRow>('SELECT branch_id,business_date::text AS date,status,version,doc_states,passers,visitors,purchasers,nations,tags FROM ps.report_summary($1::date,$2::date)',[from,to])).rows)
        reports.set(reportKey(r.branch_id,r.date),{branchId:r.branch_id,date:r.date,status:r.status,version:r.version,docs:r.doc_states.map(status=>({status,files:0,reason:''})),traffic:{passer:r.passers,visitor:r.visitors,buyer:r.purchasers},nations:r.nations,tags:r.tags,
          note:'',amounts:{Cash:null,Card:null,QR:null,Alipay:null,WeChat:null},submittedBy:null,submittedAt:null,verifiedBy:null});
      // Row level security leaves out the contents of branches this person may not open.
      if(reports.size) for(const r of (await c.query<DetailRow>(`SELECT r.branch_id,r.business_date::text AS date,r.submitted_by,s.display_name AS submitter,${ISO('r.submitted_at')} AS submitted_at,r.verified_by,w.display_name AS verifier,
          v.docs,v.notes,v.cash_satang,v.card_satang,v.qr_satang,v.alipay_satang,v.wechat_satang
        FROM ps.report r CROSS JOIN LATERAL (SELECT x.docs,x.notes,x.cash_satang,x.card_satang,x.qr_satang,x.alipay_satang,x.wechat_satang FROM ps.report_revision x WHERE x.company_id=r.company_id AND x.report_id=r.id ORDER BY x.revision DESC LIMIT 1) v
        LEFT JOIN ps.employee s ON (s.company_id,s.id)=(r.company_id,r.submitted_by) LEFT JOIN ps.employee w ON (w.company_id,w.id)=(r.company_id,r.verified_by)
        WHERE r.company_id=$1 AND r.business_date BETWEEN $2::date AND $3::date`,range)).rows){
        const key=reportKey(r.branch_id,r.date), base=reports.get(key);if(!base) continue;
        reports.set(key,{...base,docs:r.docs.map(d=>({status:d.status,files:d.files,reason:d.reason})),note:r.notes??'',amounts:{Cash:money(r.cash_satang),Card:money(r.card_satang),QR:money(r.qr_satang),Alipay:money(r.alipay_satang),WeChat:money(r.wechat_satang)},
          submittedBy:person(r.submitted_by,r.submitter),submittedAt:r.submitted_at,verifiedBy:person(r.verified_by,r.verifier)});
      }
      const corrections=(await c.query<CorrectionRow>(`SELECT x.id,x.branch_id,x.business_date::text AS date,x.reason,x.files,x.status,x.requested_by,e.display_name AS requester,${ISO('x.requested_at')} AS at
        FROM ps.report_correction x JOIN ps.employee e ON (e.company_id,e.id)=(x.company_id,x.requested_by)
        WHERE x.company_id=$1 AND (x.status='PENDING' OR x.business_date BETWEEN $2::date AND $3::date) ORDER BY x.requested_at,x.id LIMIT 1000`,range)).rows
        .map((x):Correction=>({id:x.id,branchId:x.branch_id,date:x.date,reason:x.reason,files:x.files,by:{id:x.requested_by,name:x.requester},at:x.at,status:x.status}));
      return {reports,corrections};
    }),
    put:(actor,next,event)=>run(actor,WRITE,async c=>{await write(c,actor,next,next.status!=='VERIFIED');await audit(c,actor,next,event);}),
    request:(actor,q,event)=>run(actor,WRITE,async c=>{
      await c.query('INSERT INTO ps.report_correction(company_id,branch_id,business_date,reason,files) VALUES($1,$2,$3::date,$4,$5)',[actor.companyId,q.branchId,q.date,q.reason,q.files]);
      await audit(c,actor,q,event);
    }),
    decide:(actor,x,reopened,event)=>run(actor,WRITE,async c=>{
      if((await c.query("UPDATE ps.report_correction SET status=$3 WHERE company_id=$1 AND id=$2 AND status='PENDING'",[actor.companyId,x.id,reopened?'APPROVED':'REJECTED'])).rowCount!==1) throw reportConflict();
      if(reopened) await write(c,actor,reopened,reopened.version===1);
      await audit(c,actor,x,event);
    }),
    history:(actor,scope,limit)=>run(actor,READ,async c=>(await c.query<LogRow>(`SELECT ${ISO('x.created_at')} AS at,e.display_name AS actor,x.event_type,x.branch_id,x.business_date::text AS date,x.before_value,x.after_value,x.reason
      FROM ps.audit_event x JOIN ps.employee e ON (e.company_id,e.id)=(x.company_id,x.actor_employee_id)
      WHERE x.company_id=$1 AND starts_with(x.event_type,'report.') AND ($2::uuid IS NULL OR x.branch_id=$2::uuid) AND ($3::date IS NULL OR x.business_date=$3::date)
      ORDER BY x.created_at DESC,x.id LIMIT $4`,[actor.companyId,scope?.branchId??null,scope?.date??null,limit])).rows
      .filter(r=>Object.hasOwn(REPORT_EVENTS,r.event_type)).map((r):ReportLog=>({type:r.event_type as ReportLog['type'],at:r.at,actor:r.actor,branchId:r.branch_id,date:r.date,before:r.before_value??'',after:r.after_value??'',reason:r.reason??''})))
  };
}
