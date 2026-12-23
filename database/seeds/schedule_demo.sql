-- TEST BRANCH ONLY (Neon schedule-v1-test). Synthetic people and shifts for the shared test link.
-- Run once after 0001-0005. Refuses a database that already has a company or any privately imported record.
-- The ids match apps/api/demo/neon.ts. Creates no login and no password.
DO $seed$
DECLARE
 c uuid := 'd0000000-0000-4000-8000-000000000001';
 admin uuid := 'd0000000-0000-4000-8000-000000000021';
 manager uuid := 'd0000000-0000-4000-8000-000000000022';
 branches uuid[] := ARRAY['d0000000-0000-4000-8000-000000000011','d0000000-0000-4000-8000-000000000012','d0000000-0000-4000-8000-000000000013']::uuid[];
 popup uuid := 'd0000000-0000-4000-8000-000000000014';
 staff uuid[] := ARRAY['d0000000-0000-4000-8000-000000000031','d0000000-0000-4000-8000-000000000032','d0000000-0000-4000-8000-000000000033',
  'd0000000-0000-4000-8000-000000000034','d0000000-0000-4000-8000-000000000035','d0000000-0000-4000-8000-000000000036']::uuid[];
 rest_day int[] := ARRAY[6,5,4,2,1,3]; -- Monday is 0
 today date := (now() AT TIME ZONE 'Asia/Bangkok')::date;
 monday date := today-(EXTRACT(ISODOW FROM today)::int-1);
 split_day date := monday+7; leave_day date := monday+9;
 d date; wd int; n int; b uuid; job text; ot int;
BEGIN
 IF EXISTS(SELECT 1 FROM ps.company) THEN RAISE EXCEPTION 'Already has a company: seed not applied'; END IF;
 IF EXISTS(SELECT 1 FROM ps_import.source_record) THEN RAISE EXCEPTION 'Has imported records: wrong branch'; END IF;

 INSERT INTO ps.company(id,name) VALUES(c,'DEMO');
 INSERT INTO ps.branch(company_id,id,code,name) VALUES(c,branches[1],'D1','Central World 5FL'),(c,branches[2],'D2','Siam Center'),(c,branches[3],'D3','Fashion Island'),(c,popup,'D4','Pop-up');
 INSERT INTO ps.employee(company_id,id,code,display_name) VALUES(c,admin,'ADMIN','Demo Administrator'),(c,manager,'MANAGER','Demo Manager');
 INSERT INTO ps.employee(company_id,id,code,display_name) SELECT c,staff[i],chr(64+i),'Demo '||chr(64+i) FROM generate_series(1,6) i;
 INSERT INTO ps.app_principal(auth_subject,company_id,employee_id,username,app_role) VALUES
  ('demo-admin',c,admin,'demo-admin','ADMINISTRATOR'),('demo-manager',c,manager,'demo-manager','MANAGER'),('demo-a',c,staff[1],'demo-a','STAFF');

 PERFORM set_config('ps.auth_subject','demo-manager',true);
 FOR i IN -7..34 LOOP
  d:=monday+i; wd:=((i%7)+7)%7;
  FOR n IN 1..6 LOOP
   b:=branches[((n-1)%3)+1];
   job:=CASE WHEN (n=3 AND wd=1) OR (n=5 AND wd=5) THEN 'Live' WHEN n=4 AND wd=3 THEN 'Substitute' ELSE 'Store' END;
   IF n=1 AND d=split_day THEN
    INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c,staff[n],d,'PLANNED','Transfer');
    INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment) VALUES
     (c,staff[n],branches[1],d,(d+time '10:00') AT TIME ZONE 'Asia/Bangkok',(d+time '14:00') AT TIME ZONE 'Asia/Bangkok',0,0,'PLANNED','Store'),
     (c,staff[n],branches[2],d,(d+time '14:00') AT TIME ZONE 'Asia/Bangkok',(d+time '19:00') AT TIME ZONE 'Asia/Bangkok',60,0,'PLANNED','Store');
   ELSIF n=2 AND d=leave_day THEN
    INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c,staff[n],d,'PLANNED','LEAVE');
    INSERT INTO ps.schedule_leave(company_id,employee_id,business_date,kind,leave_type) VALUES(c,staff[n],d,'PLANNED','Vacation Leave');
   ELSIF wd=rest_day[n] THEN
    INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c,staff[n],d,'PLANNED','Day off');
   ELSE
    INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c,staff[n],d,'PLANNED','WD');
    INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
     VALUES(c,staff[n],b,d,(d+time '10:00') AT TIME ZONE 'Asia/Bangkok',(d+time '19:00') AT TIME ZONE 'Asia/Bangkok',60,0,'PLANNED',job);
   END IF;
   IF d<today AND wd<>rest_day[n] AND (d<today-1 OR n<=3) THEN
    ot:=CASE WHEN n=1 AND wd=0 THEN 60 WHEN n=2 AND wd=1 THEN 90 ELSE 0 END;
    INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c,staff[n],d,'ACTUAL','WD');
    INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
     VALUES(c,staff[n],b,d,(d+time '10:00') AT TIME ZONE 'Asia/Bangkok',(d+time '19:00'+make_interval(mins=>ot)) AT TIME ZONE 'Asia/Bangkok',60,ot,'ACTUAL',job);
   END IF;
  END LOOP;
  INSERT INTO ps.staffing_target(company_id,branch_id,business_date,target_count) VALUES(c,branches[1],d,2),(c,branches[2],d,2),(c,branches[3],d,CASE WHEN wd>4 THEN 3 ELSE 2 END);
 END LOOP;
 SET CONSTRAINTS ALL IMMEDIATE;
 PERFORM set_config('ps.auth_subject','demo-admin',true);
 UPDATE ps.schedule_day SET review='VERIFIED' WHERE company_id=c AND kind='ACTUAL' AND business_date<today-2;
END
$seed$;
