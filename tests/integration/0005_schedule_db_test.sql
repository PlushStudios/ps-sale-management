-- DEV ONLY. Run after 0005 on an isolated branch. Synthetic fixtures, all rolled back.
-- 0002_access_db_test.sql inserts shifts without a schedule_day, so run that one before 0005 only.
DO $test$
DECLARE
 c1 uuid := '50000000-0000-0000-0000-000000000001';
 c2 uuid := '50000000-0000-0000-0000-000000000002';
 b1 uuid := '50000000-0000-0000-0000-000000000011';
 b2 uuid := '50000000-0000-0000-0000-000000000012';
 b3 uuid := '50000000-0000-0000-0000-000000000013';
 s1 uuid := '50000000-0000-0000-0000-000000000021';
 s2 uuid := '50000000-0000-0000-0000-000000000022';
 m1 uuid := '50000000-0000-0000-0000-000000000023';
 a1 uuid := '50000000-0000-0000-0000-000000000024';
 a2 uuid := '50000000-0000-0000-0000-000000000025';
 o1 uuid := '50000000-0000-0000-0000-000000000026';
 d date := '2026-01-05';
 owner_role name := current_user;
 n bigint; v integer; who uuid; r text;
BEGIN
 IF EXISTS(SELECT 1 FROM ps.company) THEN RAISE EXCEPTION 'Requires empty DEV'; END IF;
 BEGIN
  INSERT INTO ps.company(id,name) VALUES(c1,'TEST A'),(c2,'TEST B');
  INSERT INTO ps.branch(company_id,id,code,name,active_to) VALUES(c1,b1,'A1','TEST',NULL),(c1,b2,'A2','TEST',NULL),(c1,b3,'A3','TEST CLOSED',d-1);
  INSERT INTO ps.employee(company_id,id,code,display_name) VALUES(c1,s1,'S1','TEST STAFF 1'),(c1,s2,'S2','TEST STAFF 2'),
   (c1,m1,'M1','TEST MANAGER'),(c1,a1,'A1','TEST ADMIN 1'),(c1,a2,'A2','TEST ADMIN 2'),(c2,o1,'O1','TEST OUTSIDE');
  INSERT INTO ps.app_principal(auth_subject,company_id,employee_id,username,app_role) VALUES
   ('t5-staff1',c1,s1,'staff1','STAFF'),('t5-staff2',c1,s2,'staff2','STAFF'),('t5-manager',c1,m1,'manager','MANAGER'),
   ('t5-admin1',c1,a1,'admin1','ADMINISTRATOR'),('t5-admin2',c1,a2,'admin2','ADMINISTRATOR'),('t5-outside',c2,o1,'outside','MANAGER');
  EXECUTE format('GRANT ps_app_runtime TO %I',owner_role);
  EXECUTE 'SET LOCAL ROLE ps_app_runtime';

  -- Manager saves a split day. Touching shifts in two branches are allowed.
  PERFORM set_config('ps.auth_subject','t5-manager',true);
  INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c1,s1,d,'PLANNED','WD');
  INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment) VALUES
   (c1,s1,b1,d,'2026-01-05 10:00+07','2026-01-05 14:00+07',0,0,'PLANNED','Store'),
   (c1,s1,b2,d,'2026-01-05 14:00+07','2026-01-05 19:00+07',60,0,'PLANNED','Live');
  SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;
  SELECT version,recorded_by INTO v,who FROM ps.schedule_day WHERE employee_id=s1;
  IF v<>1 OR who<>m1 THEN RAISE EXCEPTION 'FAIL author or version'; END IF;

  -- Rejected by the database, not only by the app.
  BEGIN INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
    VALUES(c1,s1,b2,d,'2026-01-05 13:30+07','2026-01-05 15:00+07',0,0,'PLANNED','Store');
   RAISE EXCEPTION 'FAIL overlap'; EXCEPTION WHEN exclusion_violation THEN NULL; END;
  BEGIN INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
    VALUES(c1,s1,b1,d,'2026-01-05 20:00+07','2026-01-06 02:00+07',0,0,'PLANNED','Store');
   RAISE EXCEPTION 'FAIL overnight'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
    VALUES(c1,s1,b3,d,'2026-01-05 20:00+07','2026-01-05 21:00+07',0,0,'PLANNED','Store');
   RAISE EXCEPTION 'FAIL closed branch'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c1,s2,d+1,'PLANNED','WD');
   SET CONSTRAINTS ALL IMMEDIATE;
   RAISE EXCEPTION 'FAIL working day without shift'; EXCEPTION WHEN check_violation THEN NULL; END;
  SET CONSTRAINTS ALL DEFERRED;
  BEGIN INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status,version) VALUES(c1,s2,d+1,'PLANNED','OFF',9);
   RAISE EXCEPTION 'FAIL client version'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Optimistic lock: the version goes up by itself and a stale write changes nothing.
  UPDATE ps.schedule_day SET status='Transfer' WHERE employee_id=s1 AND business_date=d AND kind='PLANNED' AND version=1;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'FAIL update'; END IF;
  UPDATE ps.schedule_day SET status='WD' WHERE employee_id=s1 AND business_date=d AND kind='PLANNED' AND version=1;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL stale write'; END IF;

  -- Leave and target.
  INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c1,s2,d,'PLANNED','LEAVE');
  INSERT INTO ps.schedule_leave(company_id,employee_id,business_date,kind,leave_type,private_reason) VALUES(c1,s2,d,'PLANNED','Sick Leave','TEST PRIVATE');
  INSERT INTO ps.staffing_target(company_id,branch_id,business_date,target_count) VALUES(c1,b1,d,2);
  UPDATE ps.staffing_target SET target_count=3 WHERE branch_id=b1 AND business_date=d AND version=1;
  SELECT version INTO v FROM ps.staffing_target WHERE branch_id=b1; IF v<>2 THEN RAISE EXCEPTION 'FAIL target version'; END IF;

  -- History: own name only, append-only.
  INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,subject_employee_id,business_date,before_value,after_value,reason)
   VALUES(c1,m1,'schedule.plan.save',s2,d,'OFF','LEAVE','TEST');
  BEGIN INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type) VALUES(c1,a1,'schedule.plan.save');
   RAISE EXCEPTION 'FAIL forged actor'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE ps.audit_event SET reason='x'; RAISE EXCEPTION 'FAIL history edit'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM ps.audit_event; RAISE EXCEPTION 'FAIL history delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM ps.schedule_day; RAISE EXCEPTION 'FAIL day delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Actual hours: recorded by an administrator, so only another administrator may verify.
  PERFORM set_config('ps.auth_subject','t5-admin1',true);
  INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c1,s1,d,'ACTUAL','WD');
  INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
   VALUES(c1,s1,b1,d,'2026-01-05 10:00+07','2026-01-05 20:00+07',60,60,'ACTUAL','Store');
  SELECT review INTO r FROM ps.schedule_day WHERE employee_id=s1 AND kind='ACTUAL';
  IF r IS DISTINCT FROM 'PENDING_REVIEW' THEN RAISE EXCEPTION 'FAIL starts pending'; END IF;
  BEGIN UPDATE ps.schedule_day SET review='VERIFIED' WHERE employee_id=s1 AND kind='ACTUAL';
   RAISE EXCEPTION 'FAIL self approval'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t5-manager',true);
  BEGIN UPDATE ps.schedule_day SET review='VERIFIED' WHERE employee_id=s1 AND kind='ACTUAL';
   RAISE EXCEPTION 'FAIL manager approval'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t5-admin2',true);
  UPDATE ps.schedule_day SET review='VERIFIED' WHERE employee_id=s1 AND kind='ACTUAL';
  SELECT verified_by INTO who FROM ps.schedule_day WHERE employee_id=s1 AND kind='ACTUAL';
  IF who IS DISTINCT FROM a2 THEN RAISE EXCEPTION 'FAIL reviewer'; END IF;
  BEGIN DELETE FROM ps.schedule_segment WHERE employee_id=s1 AND kind='ACTUAL';
   RAISE EXCEPTION 'FAIL edit under approval'; EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE ps.schedule_day SET status='WD' WHERE employee_id=s1 AND kind='ACTUAL';
  SELECT review INTO r FROM ps.schedule_day WHERE employee_id=s1 AND kind='ACTUAL';
  IF r IS DISTINCT FROM 'PENDING_REVIEW' THEN RAISE EXCEPTION 'FAIL edit returns to pending'; END IF;
  SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;

  -- Staff: reads the team, never another person's leave type, writes nothing.
  PERFORM set_config('ps.auth_subject','t5-staff1',true);
  SELECT count(*) INTO n FROM ps.schedule_day; IF n<>3 THEN RAISE EXCEPTION 'FAIL staff team read %',n; END IF;
  SELECT count(*) INTO n FROM ps.schedule_leave; IF n<>0 THEN RAISE EXCEPTION 'FAIL peer leave visible'; END IF;
  SELECT count(id) INTO n FROM ps.audit_event; IF n<>0 THEN RAISE EXCEPTION 'FAIL peer history visible'; END IF;
  BEGIN INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c1,s1,d+2,'PLANNED','OFF');
   RAISE EXCEPTION 'FAIL staff insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE ps.schedule_day SET status='OFF'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL staff update'; END IF;
  DELETE FROM ps.schedule_segment; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL staff delete'; END IF;
  UPDATE ps.staffing_target SET target_count=0; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL staff target'; END IF;
  PERFORM set_config('ps.auth_subject','t5-staff2',true);
  SELECT count(*) INTO n FROM ps.schedule_leave; IF n<>1 THEN RAISE EXCEPTION 'FAIL own leave'; END IF;
  SELECT count(id) INTO n FROM ps.audit_event; IF n<>1 THEN RAISE EXCEPTION 'FAIL own history'; END IF;

  -- Another company sees and changes nothing. Neither does a missing session.
  PERFORM set_config('ps.auth_subject','t5-outside',true);
  SELECT (SELECT count(*) FROM ps.schedule_day)+(SELECT count(*) FROM ps.schedule_leave)+(SELECT count(*) FROM ps.staffing_target)+(SELECT count(id) FROM ps.audit_event) INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'FAIL tenant read'; END IF;
  BEGIN INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c1,s1,d+2,'PLANNED','OFF');
   RAISE EXCEPTION 'FAIL tenant write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','',true);
  SELECT count(*) INTO n FROM ps.schedule_day; IF n<>0 THEN RAISE EXCEPTION 'FAIL missing session'; END IF;

  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='PS_TEST_SUCCESS_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM<>'PS_TEST_SUCCESS_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM ps.company) OR EXISTS(SELECT 1 FROM ps.schedule_day) OR EXISTS(SELECT 1 FROM ps.audit_event) THEN RAISE EXCEPTION 'FAIL fixtures remain'; END IF;
END
$test$;
