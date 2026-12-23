import type {Actor} from '../shared/core.ts';
type Action = 'overview.read'|'schedule.read'|'schedule.write'|'workspace.read'|'workspace.review'|'earnings.read'|'earnings.finalize'|'earnings.export'|'report.read'|'report.write'|'report.review'|'document.read'|'document.status'|'document.review'|'promotion.read'|'promotion.write'|'rule.approve'|'account.create'|'account.reset'|'master.write'|'export'|'audit.read'|'sync.retry'|'fairness.read'|'performance.read';
type Resource = Readonly<{companyId:string; employeeId?:string; branchId?:string; targetRole?:Actor['role']; createdBy?:string; published?:boolean}>;
/** Pure policy. A server must construct Actor from a verified session, effective grants and assignments; NEVER from client inputs. */
export function permits(actor:Actor|null,action:Action,resource:Resource):boolean{
  if(!actor?.active||actor.companyId!==resource.companyId||!['ADMINISTRATOR','MANAGER','STAFF'].includes(actor.role)) return false;
  const admin=actor.role==='ADMINISTRATOR', manager=actor.role==='MANAGER';
  const own=!!resource.employeeId&&actor.employeeId===resource.employeeId;
  const branch=!!resource.branchId&&actor.assignedBranches.includes(resource.branchId);
  const delegated=actor.grants.includes(action);
  switch(action){
    case 'overview.read':case 'schedule.read':case 'document.status':return true;
    case 'promotion.read':return admin||manager||resource.published===true;
    case 'schedule.write':return admin||manager;
    case 'workspace.read':case 'earnings.read':return admin||manager||own;
    case 'workspace.review':return admin||manager;
    case 'earnings.finalize':case 'rule.approve':return admin&&!!resource.createdBy&&resource.createdBy!==actor.userId;
    case 'earnings.export':case 'export':return admin||(manager&&delegated);
    case 'report.read':case 'report.write':case 'document.read':return admin||(manager?branch&&delegated:branch);
    case 'report.review':case 'document.review':return admin||(manager&&branch&&delegated);
    case 'account.create':case 'account.reset':return admin?(resource.targetRole==='MANAGER'||resource.targetRole==='STAFF'):manager&&resource.targetRole==='STAFF'&&branch&&delegated;
    case 'promotion.write':case 'master.write':case 'audit.read':case 'sync.retry':case 'performance.read':return admin||(manager&&delegated);
    case 'fairness.read':return admin;
    default:return false;
  }
}
export type ScheduleEntry = {companyId:string;employeeId:string;displayName:string;branchId:string;businessDate:string;start:string;end:string;actualMinutes:number|null;otMinutes:number|null;assignment:string;privateReason?:string;paySatang?:number;};
export function teamSchedule(actor:Actor|null,records:readonly ScheduleEntry[]){
  if(!actor?.active) throw new Error('UNAUTHENTICATED');
  return records.filter(x=>permits(actor,'schedule.read',x)).map(({employeeId,displayName,branchId,businessDate,start,end,actualMinutes,otMinutes,assignment})=>({employeeId,displayName,branchId,businessDate,start,end,actualMinutes,otMinutes,assignment}));
}
