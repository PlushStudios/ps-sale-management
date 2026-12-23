import type {Actor,Role} from '../shared/core.ts';
/** Account-target records read from authoritative repository, not client role or branch fields. */
export type AccountTarget=Readonly<{companyId:string;employeeId:string;role:Role;branchIds:readonly string[]}>;
export type AccountOperation='account.create'|'account.reset'|'account.disable';
/** No direct password retrieval. Deactivation preserves history. Re-auth, target scope and action are required.
 * Branch grants are per action+branch, not independent lists whose Cartesian product could elevate rights.
 */
export type BranchGrant=Readonly<{branchId:string;action:AccountOperation;active:boolean}>;
export function canManageAccount(actor:Actor|null,op:AccountOperation,target:AccountTarget,grants:readonly BranchGrant[],recentReauthentication:boolean){
 if(!actor?.active||!recentReauthentication||actor.companyId!==target.companyId||!target.employeeId||actor.employeeId===target.employeeId)return false;
 if(!['account.create','account.reset','account.disable'].includes(op))return false;
 if(actor.role==='ADMINISTRATOR')return target.role==='MANAGER'||target.role==='STAFF';
 if(actor.role!=='MANAGER'||target.role!=='STAFF'||!target.branchIds.length)return false;
 return target.branchIds.every(b=>!!b&&actor.assignedBranches.includes(b)&&grants.some(g=>g.active&&g.branchId===b&&g.action===op));
}
