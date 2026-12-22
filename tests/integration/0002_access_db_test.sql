-- DEV ONLY. All fixtures and temporary grants rolled back inside this test.
DO $test$
DECLARE
 c1 uuid := '20000000-0000-0000-0000-000000000001';
 c2 uuid := '20000000-0000-0000-0000-000000000002';
 b1 uuid := '20000000-0000-0000-0000-000000000011';
 b2 uuid := '20000000-0000-0000-0000-000000000012';
 b3 uuid := '20000000-0000-0000-0000-000000000013';
 e1 uuid := '20000000-0000-0000-0000-000000000021';
 e2 uuid := '20000000-0000-0000-0000-000000000022';
 e3 uuid := '20000000-0000-0000-0000-000000000023';
 e4 uuid := '20000000-0000-0000-0000-000000000024';
 e5 uuid := '20000000-0000-0000-0000-000000000025';
 r1 uuid := '20000000-0000-0000-0000-000000000031';
 r2 uuid := '20000000-0000-0000-0000-000000000032';
 r3 uuid := '20000000-0000-0000-0000-000000000033';
 d date := '2026-01-01';
 owner_role name := current_user;
 n bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM ps.company) THEN RAISE EXCEPTION 'Requires empty DEV'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='ps_app_runtime' AND (rolcanlogin OR rolbypassrls OR rolsuper OR rolcreaterole OR rolcreatedb)) THEN
  RAISE EXCEPTION 'FAIL runtime role elevated';
 END IF;
 BEGIN
  INSERT INTO ps.company(id,name) VALUES(c1,'TEST A'),(c2,'TEST B');
  INSERT INTO ps.branch(company_id,id,code,name) VALUES(c1,b1,'A1','TEST'),(c1,b2,'A2','TEST'),(c2,b3,'B1','TEST');
  INSERT INTO ps.employee(company_id,id,code,display_name) VALUES(c1,e1,'S1','TEST STAFF'),(c1,e2,'S2','TEST DISABLED'),(c1,e3,'M1','TEST MANAGER'),(c1,e4,'A1','TEST ADMIN'),(c2,e5,'S1','TEST OUTSIDE');
  INSERT INTO ps.app_principal(auth_subject,company_id,employee_id,username,app_role,enabled) VALUES
   ('test-staff',c1,e1,'staff','STAFF',true),('test-disabled',c1,e2,'disabled','STAFF',false),
   ('test-manager',c1,e3,'manager','MANAGER',true),('test-admin',c1,e4,'admin','ADMINISTRATOR',true),
   ('test-outside',c2,e5,'outside','STAFF',true);
  INSERT INTO ps.employee_branch_scope(company_id,employee_id,branch_id,active_from) VALUES
   (c1,e1,b1,d),(c1,e3,b1,d),(c1,e3,b2,d),(c2,e5,b3,d);
  INSERT INTO ps.action_grant(company_id,employee_id,branch_id,action,active_from) VALUES(c1,e3,b1,'report.read',d);
  INSERT INTO ps.report(company_id,id,branch_id,business_date,status) VALUES(c1,r1,b1,d,'DRAFT'),(c1,r2,b2,d,'DRAFT'),(c2,r3,b3,d,'DRAFT');
  INSERT INTO ps.report_revision(company_id,report_id,revision,actor_employee_id,notes) VALUES
   (c1,r1,1,e1,'TEST assigned'),(c1,r2,1,e2,'TEST unassigned'),(c2,r3,1,e5,'TEST outside');
  INSERT INTO ps.schedule_segment(company_id,id,employee_id,branch_id,business_date,starts_at,ends_at,kind,assignment) VALUES
   (c1,r1,e1,b1,d,'2026-01-01 10:00+07','2026-01-01 18:00+07','PLANNED','TEST'),
   (c1,r2,e2,b2,d,'2026-01-01 10:00+07','2026-01-01 18:00+07','PLANNED','TEST'),
   (c2,r3,e5,b3,d,'2026-01-01 10:00+07','2026-01-01 18:00+07','PLANNED','TEST');
  INSERT INTO ps.notification(company_id,id,recipient_employee_id,dedupe_key,kind) VALUES
   (c1,r1,e1,'N1','TEST'),(c1,r2,e2,'N2','TEST'),(c2,r3,e5,'N3','TEST');
  EXECUTE format('GRANT ps_app_runtime TO %I',owner_role);
  EXECUTE 'SET LOCAL ROLE ps_app_runtime';
  PERFORM set_config('ps.auth_subject','',true);
  SELECT count(id) INTO n FROM ps.employee;
  IF n<>0 THEN RAISE EXCEPTION 'FAIL missing session'; END IF;
  PERFORM set_config('ps.auth_subject','test-staff',true);
  SELECT count(id) INTO n FROM ps.employee;
  IF n<>4 THEN RAISE EXCEPTION 'FAIL team roster %',n; END IF;
  SELECT count(id) INTO n FROM ps.schedule_segment;
  IF n<>2 THEN RAISE EXCEPTION 'FAIL team schedule %',n; END IF;
  SELECT count(id) INTO n FROM ps.report;
  IF n<>2 THEN RAISE EXCEPTION 'FAIL shared status %',n; END IF;
  SELECT count(report_id) INTO n FROM ps.report_revision;
  IF n<>1 OR EXISTS(SELECT report_id FROM ps.report_revision WHERE report_id<>r1) THEN RAISE EXCEPTION 'FAIL assigned report'; END IF;
  SELECT count(id) INTO n FROM ps.notification;
  IF n<>1 OR EXISTS(SELECT id FROM ps.notification WHERE recipient_employee_id<>e1) THEN RAISE EXCEPTION 'FAIL private notification'; END IF;
  BEGIN PERFORM id FROM ps.sales_order; RAISE EXCEPTION 'FAIL raw sales read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM auth_subject FROM ps.app_principal; RAISE EXCEPTION 'FAIL identity read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM reason FROM ps.report_revision; RAISE EXCEPTION 'FAIL private field read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE ps.report SET status='VERIFIED' WHERE id=r1; RAISE EXCEPTION 'FAIL staff mutation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF ps.report_allowed(c1,b1,d,'report.write') THEN RAISE EXCEPTION 'FAIL write permission'; END IF;
  PERFORM set_config('ps.auth_subject','test-manager',true);
  SELECT count(report_id) INTO n FROM ps.report_revision;
  IF n<>1 OR EXISTS(SELECT report_id FROM ps.report_revision WHERE report_id<>r1) THEN RAISE EXCEPTION 'FAIL manager delegation'; END IF;
  PERFORM set_config('ps.auth_subject','test-admin',true);
  SELECT count(report_id) INTO n FROM ps.report_revision;
  IF n<>2 THEN RAISE EXCEPTION 'FAIL admin tenant scope'; END IF;
  PERFORM set_config('ps.auth_subject','test-disabled',true);
  SELECT count(id) INTO n FROM ps.employee;
  IF n<>0 THEN RAISE EXCEPTION 'FAIL disabled user'; END IF;
  PERFORM set_config('ps.auth_subject','test-outside',true);
  SELECT count(id) INTO n FROM ps.employee;
  IF n<>1 OR EXISTS(SELECT id FROM ps.employee WHERE company_id<>c2) THEN RAISE EXCEPTION 'FAIL tenant isolation'; END IF;
  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='PS_TEST_SUCCESS_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM<>'PS_TEST_SUCCESS_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM ps.company) OR EXISTS(SELECT 1 FROM ps.app_principal) THEN RAISE EXCEPTION 'FAIL fixtures remain'; END IF;
END
$test$;
