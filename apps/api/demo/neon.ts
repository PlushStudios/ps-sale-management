/** Synthetic people of database/seeds/schedule_demo.sql, report_demo.sql and operations_demo.sql. A database without that seed refuses every request. */
import pg from 'pg';
import type {Actor} from '../../../packages/shared/core.ts';
import {createNeonSchedule} from '../../../packages/database/schedule-store.ts';
import {createNeonReports} from '../../../packages/database/report-store.ts';
import {createNeonOps} from '../../../packages/database/ops-store.ts';
import type {QueryPool} from '../../../packages/database/private-reads.ts';
import type {Backend, Personas} from './server.ts';

const id=(n:number)=>`d0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
export const DEMO_IDS={company:id(1),admin:id(21),manager:id(22),staffA:id(31)};
const person=(role:Actor['role'],employeeId:string,userId:string):Actor=>Object.freeze({companyId:DEMO_IDS.company,userId,employeeId,role,active:true,grants:[],assignedBranches:[]});
const personas:Personas={
  administrator:{label:'Demo Administrator',actor:person('ADMINISTRATOR',DEMO_IDS.admin,'demo-admin')},
  manager:{label:'Demo Manager',actor:person('MANAGER',DEMO_IDS.manager,'demo-manager')},
  staff:{label:'Demo A',actor:person('STAFF',DEMO_IDS.staffA,'demo-a')}
};
export const neonBackend=(pool:QueryPool,now?:()=>Date):Backend=>({storage:'neon',personas,service:createNeonSchedule(pool,{...(now?{now}:{}),offRoster:[DEMO_IDS.admin,DEMO_IDS.manager]}),reports:createNeonReports(pool),ops:createNeonOps(pool)});

/** Standard PG* variables. The login must be the restricted one: scoped() refuses an owner or elevated login. */
export function neonPool(env:Readonly<Record<string,string|undefined>>):QueryPool|null{
  const {PGHOST:host,PGDATABASE:database,PGUSER:user,PGPASSWORD:password}=env;
  if(!host||!database||!user||!password) return null;
  const pool=new pg.Pool({host,database,user,password,port:5432,ssl:{rejectUnauthorized:true},max:3,connectionTimeoutMillis:8000,idleTimeoutMillis:5000,query_timeout:8000});
  pool.on('error',()=>undefined); // an idle connection closed by Neon is replaced on the next request
  return pool;
}
