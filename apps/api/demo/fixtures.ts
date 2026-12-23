/** Synthetic data only. Names, shifts and targets are invented and live in memory. */
import {bangkokParts} from '../../../packages/shared/core.ts';
import type {Actor} from '../../../packages/shared/core.ts';
import {dayKey, emptyStore} from '../../../packages/schedule/service.ts';
import type {DayRecord, ScheduleStore} from '../../../packages/schedule/service.ts';
import type {DayStatus, Segment} from '../../../packages/schedule/rules.ts';

export const COMPANY='demo-company';
export const addDays=(date:string,n:number)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const person=(role:Actor['role'],id:string):Actor=>Object.freeze({companyId:COMPANY,userId:'user-'+id,employeeId:id,role,active:true,grants:[],assignedBranches:[]});
/** Fixed demo identities. The browser may pick one at sign-in but can never send a role. */
export const personas:Readonly<Record<string,Readonly<{label:string;actor:Actor}>>>={
  administrator:{label:'Demo Administrator',actor:person('ADMINISTRATOR','demo-admin')},
  manager:{label:'Demo Manager',actor:person('MANAGER','demo-manager')},
  staff:{label:'Demo A',actor:person('STAFF','demo-a')}
};

export function demoStore(now=new Date()):ScheduleStore {
  const store=emptyStore(COMPANY), today=bangkokParts(now).date;
  const monday=addDays(today,-bangkokParts(now).weekday);
  store.branches.push({id:'ctw-5fl',name:'Central World 5FL'},{id:'siam',name:'Siam Center'},{id:'fashion',name:'Fashion Island'},{id:'popup',name:'Pop-up'});
  for(const letter of ['A','B','C','D','E','F']) store.employees.push({id:'demo-'+letter.toLowerCase(),name:'Demo '+letter,active:true});
  store.people.set('demo-admin','Demo Administrator').set('demo-manager','Demo Manager');
  const home=['ctw-5fl','siam','fashion','ctw-5fl','siam','fashion'], off=[6,5,4,2,1,3];
  const seg=(branchId:string,start='10:00',end='19:00',breakMin=60,otMin=0,assignment:Segment['assignment']='Store'):Segment=>({branchId,start,end,breakMin,otMin,assignment});
  const job=(n:number,weekday:number):Segment['assignment']=>n===2&&weekday===1||n===4&&weekday===5?'Live':n===3&&weekday===3?'Substitute':'Store';
  const put=(employeeId:string,date:string,kind:DayRecord['kind'],status:DayStatus,segments:Segment[],review:DayRecord['review']=null)=>
    store.days.set(dayKey(kind,employeeId,date),Object.freeze({employeeId,date,kind,status,segments,privateReason:'',review,version:1,updatedBy:'demo-manager',verifiedBy:review==='VERIFIED'?'demo-admin':null}));
  // History starts on the first day two months back, so last month and the month it is compared with are both complete.
  const first=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7))-3,1)).getTime(), start=Math.round((first-Date.parse(monday+'T00:00:00Z'))/86400000);
  for(let i=start;i<21;i++){
    const date=addDays(monday,i), weekday=((i%7)+7)%7;
    store.employees.forEach((e,n)=>{
      const rest=weekday===off[n];
      put(e.id,date,'PLANNED',rest?'Day off':'WD',rest?[]:[seg(home[n]!,'10:00','19:00',60,0,job(n,weekday))]);
      if(date<today&&!rest&&(date<addDays(today,-1)||n<3)){
        const otMin=n===0&&weekday===0?60:n===1&&weekday===1?90:0; // two people with OT each week
        put(e.id,date,'ACTUAL','WD',[seg(home[n]!,'10:00',otMin===90?'20:30':otMin===60?'20:00':'19:00',60,otMin,job(n,weekday))],date<addDays(today,-2)?'VERIFIED':'PENDING_REVIEW');
      }
    });
    for(const [branchId,count] of [['ctw-5fl',2],['siam',2],['fashion',weekday>4?3:2]] as const) store.targets.set(`${branchId}|${date}`,Object.freeze({branchId,date,count,version:1}));
  }
  const special=addDays(monday,7); // one split-branch day and one leave day next week
  put('demo-a',special,'PLANNED','Transfer',[seg('ctw-5fl','10:00','14:00',0),seg('siam','14:00','19:00',60)]);
  put('demo-b',addDays(special,2),'PLANNED','Vacation Leave',[]);
  return store;
}
