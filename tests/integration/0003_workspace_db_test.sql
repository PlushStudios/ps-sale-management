-- DEV ONLY. No payroll; synthetic fixtures; rolled back.
DO $test$
DECLARE
 c1 uuid := '30000000-0000-0000-0000-000000000001';
 c2 uuid := '30000000-0000-0000-0000-000000000002';
 e1 uuid := '30000000-0000-0000-0000-000000000011';
 e2 uuid := '30000000-0000-0000-0000-000000000012';
 e3 uuid := '30000000-0000-0000-0000-000000000013';
 e4 uuid := '30000000-0000-0000-0000-000000000014';
 e5 uuid := '30000000-0000-0000-0000-000000000015';
 d date := '2026-01-01';
 owner_role name := current_user;
 n bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM ps.company) THEN RAISE EXCEPTION 'Requires empty DEV'; END IF;
 BEGIN
  INSERT INTO ps.company(id,name) VALUES(c1,'TEST A'),(c2,'TEST B');
  INSERT INTO ps.employee(company_id,id,code,display_name) VALUES(c1,e1,'S1','TEST STAFF'),(c1,e2,'S2','TEST STAFF 2'),(c1,e3,'M1','TEST MANAGER'),(c1,e4,'A1','TEST ADMIN'),(c2,e5,'S1','TEST OUTSIDE');
  INSERT INTO ps.app_principal(auth_subject,company_id,employee_id,username,app_role,enabled) VALUES
   ('ws-staff1',c1,e1,'staff1','STAFF',true),('ws-staff2',c1,e2,'staff2','STAFF',true),
   ('ws-manager',c1,e3,'manager','MANAGER',true),('ws-admin',c1,e4,'admin','ADMINISTRATOR',true),
   ('ws-outside',c2,e5,'outside','STAFF',true);
  INSERT INTO ps.workspace_task(company_id,id,employee_id,business_date,title,status) VALUES
   (c1,e1,e1,d,'TEST A','PENDING'),(c1,e2,e2,d,'TEST B','DONE'),(c2,e5,e5,d,'TEST C','PENDING');
  INSERT INTO ps.earnings_estimate(company_id,id,employee_id,month_start,revision,daily_commission_satang,monthly_commission_satang,incentive_satang,estimate_status) VALUES
   (c1,e1,e1,d,1,100,200,300,'ESTIMATE'),(c1,e2,e2,d,1,400,500,600,'ESTIMATE'),(c2,e5,e5,d,1,700,800,900,'ESTIMATE');
  EXECUTE format('GRANT ps_app_runtime TO %I',owner_role);
  EXECUTE 'SET LOCAL ROLE ps_app_runtime';
  PERFORM set_config('ps.auth_subject','ws-staff1',true);
  SELECT count(id) INTO n FROM ps.workspace_task;
  IF n<>1 OR EXISTS(SELECT id FROM ps.workspace_task WHERE employee_id<>e1) THEN RAISE EXCEPTION 'FAIL staff tasks'; END IF;
  SELECT count(id) INTO n FROM ps.earnings_estimate;
  IF n<>1 OR EXISTS(SELECT id FROM ps.earnings_estimate WHERE employee_id<>e1) THEN RAISE EXCEPTION 'FAIL staff earnings'; END IF;
  IF EXISTS(SELECT id FROM ps.earnings_estimate WHERE employee_id=e2) THEN RAISE EXCEPTION 'FAIL direct peer lookup'; END IF;
  BEGIN UPDATE ps.earnings_estimate SET daily_commission_satang=0 WHERE employee_id=e1; RAISE EXCEPTION 'FAIL own earnings change'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','ws-staff2',true);
  SELECT count(id) INTO n FROM ps.earnings_estimate;
  IF n<>1 OR EXISTS(SELECT id FROM ps.earnings_estimate WHERE employee_id<>e2) THEN RAISE EXCEPTION 'FAIL context switch'; END IF;
  PERFORM set_config('ps.auth_subject','ws-manager',true);
  SELECT count(id) INTO n FROM ps.workspace_task;
  IF n<>2 THEN RAISE EXCEPTION 'FAIL manager task review'; END IF;
  SELECT count(id) INTO n FROM ps.earnings_estimate;
  IF n<>2 THEN RAISE EXCEPTION 'FAIL manager pay review'; END IF;
  BEGIN UPDATE ps.earnings_estimate SET estimate_status='REVIEWED_ESTIMATE'; RAISE EXCEPTION 'FAIL direct manager update'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','ws-admin',true);
  SELECT count(id) INTO n FROM ps.earnings_estimate;
  IF n<>2 THEN RAISE EXCEPTION 'FAIL admin company'; END IF;
  PERFORM set_config('ps.auth_subject','ws-outside',true);
  SELECT count(id) INTO n FROM ps.earnings_estimate;
  IF n<>1 OR EXISTS(SELECT id FROM ps.earnings_estimate WHERE company_id<>c2) THEN RAISE EXCEPTION 'FAIL other tenant'; END IF;
  PERFORM set_config('ps.auth_subject','',true);
  SELECT count(id) INTO n FROM ps.earnings_estimate;
  IF n<>0 THEN RAISE EXCEPTION 'FAIL context reset'; END IF;
  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='PS_TEST_SUCCESS_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM<>'PS_TEST_SUCCESS_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM ps.company) OR EXISTS(SELECT 1 FROM ps.workspace_task) OR EXISTS(SELECT 1 FROM ps.earnings_estimate) THEN RAISE EXCEPTION 'FAIL fixtures remain'; END IF;
END
$test$;
