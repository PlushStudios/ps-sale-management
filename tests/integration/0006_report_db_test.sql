-- DEV ONLY. Run after 0006 on an isolated, empty branch. Synthetic fixtures, all rolled back.
DO $test$
DECLARE
 c1 uuid := '60000000-0000-0000-0000-000000000001';
 c2 uuid := '60000000-0000-0000-0000-000000000002';
 b1 uuid := '60000000-0000-0000-0000-000000000011';
 b2 uuid := '60000000-0000-0000-0000-000000000012';
 s1 uuid := '60000000-0000-0000-0000-000000000021';
 m1 uuid := '60000000-0000-0000-0000-000000000022';
 a1 uuid := '60000000-0000-0000-0000-000000000023';
 o1 uuid := '60000000-0000-0000-0000-000000000024';
 d date := '2026-01-05';
 docs jsonb := '[{"status":"UPLOADED","files":1,"reason":""},{"status":"MISSING","files":0,"reason":""},{"status":"MISSING","files":0,"reason":""},{"status":"MISSING","files":0,"reason":""},{"status":"MISSING","files":0,"reason":""},{"status":"MISSING","files":0,"reason":""}]';
 owner_role name := current_user;
 rep uuid; fix uuid; n bigint; v integer; who uuid; st text;
BEGIN
 IF EXISTS(SELECT 1 FROM ps.company) THEN RAISE EXCEPTION 'Requires empty DEV'; END IF;
 BEGIN
  INSERT INTO ps.company(id,name) VALUES(c1,'TEST A'),(c2,'TEST B');
  INSERT INTO ps.branch(company_id,id,code,name) VALUES(c1,b1,'A1','TEST'),(c1,b2,'A2','TEST');
  INSERT INTO ps.employee(company_id,id,code,display_name) VALUES(c1,s1,'S1','TEST STAFF'),(c1,m1,'M1','TEST MANAGER'),(c1,a1,'A1','TEST ADMIN'),(c2,o1,'O1','TEST OUTSIDE');
  INSERT INTO ps.app_principal(auth_subject,company_id,employee_id,username,app_role) VALUES
   ('t6-staff',c1,s1,'staff','STAFF'),('t6-manager',c1,m1,'manager','MANAGER'),('t6-admin',c1,a1,'admin','ADMINISTRATOR'),('t6-outside',c2,o1,'outside','ADMINISTRATOR');
  -- The manager is assigned to both branches but granted actions on branch 1 only. The staff member has a shift there that day.
  INSERT INTO ps.employee_branch_scope(company_id,employee_id,branch_id,active_from) VALUES(c1,m1,b1,'2026-01-01'),(c1,m1,b2,'2026-01-01');
  INSERT INTO ps.action_grant(company_id,employee_id,branch_id,action,active_from) SELECT c1,m1,b1,x,'2026-01-01' FROM unnest(ARRAY['report.read','report.write','report.review']) x;
  PERFORM set_config('ps.auth_subject','t6-manager',true);
  INSERT INTO ps.schedule_day(company_id,employee_id,business_date,kind,status) VALUES(c1,s1,d,'PLANNED','WD');
  INSERT INTO ps.schedule_segment(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
   VALUES(c1,s1,b1,d,'2026-01-05 10:00+07','2026-01-05 19:00+07',60,0,'PLANNED','Store');
  EXECUTE format('GRANT ps_app_runtime TO %I',owner_role);
  EXECUTE 'SET LOCAL ROLE ps_app_runtime';

  -- Staff: own branch and day only.
  PERFORM set_config('ps.auth_subject','t6-staff',true);
  INSERT INTO ps.report(company_id,branch_id,business_date,status) VALUES(c1,b1,d,'DRAFT') RETURNING id INTO rep;
  INSERT INTO ps.report_revision(company_id,report_id,passers,visitors,purchasers,notes,cash_satang,docs) VALUES(c1,rep,10,5,1,'TEST NOTE',100,docs);
  SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;
  SELECT revision,actor_employee_id INTO v,who FROM ps.report_revision; IF v<>1 OR who<>s1 THEN RAISE EXCEPTION 'FAIL revision author'; END IF;
  BEGIN INSERT INTO ps.report(company_id,branch_id,business_date,status) VALUES(c1,b2,d,'DRAFT');
   RAISE EXCEPTION 'FAIL other branch'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO ps.report(company_id,branch_id,business_date,status) VALUES(c1,b1,d+1,'DRAFT');
   RAISE EXCEPTION 'FAIL day without shift'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE ps.report_revision SET notes='x'; RAISE EXCEPTION 'FAIL edit contents'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM ps.report; RAISE EXCEPTION 'FAIL delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE ps.report SET verified_by=a1; RAISE EXCEPTION 'FAIL forged reviewer'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO ps.report_revision(company_id,report_id,docs) VALUES(c1,rep,docs);
   RAISE EXCEPTION 'FAIL contents without a new version'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN UPDATE ps.report SET status='VERIFIED'; RAISE EXCEPTION 'FAIL draft verified'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE ps.report SET status='SUBMITTED'; SET CONSTRAINTS ALL IMMEDIATE;
   RAISE EXCEPTION 'FAIL sent without contents'; EXCEPTION WHEN check_violation THEN NULL; END;
  SET CONSTRAINTS ALL DEFERRED;
  BEGIN INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,branch_id,business_date) VALUES(c1,a1,'report.submit',b1,d);
   RAISE EXCEPTION 'FAIL forged history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,branch_id,business_date) VALUES(c1,s1,'report.verify',b1,d);
   RAISE EXCEPTION 'FAIL staff review history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,branch_id,business_date) VALUES(c1,s1,'report.draft.save',b1,d);

  -- Manager sends it, so somebody else must verify. A stale write changes nothing.
  PERFORM set_config('ps.auth_subject','t6-manager',true);
  UPDATE ps.report SET status='SUBMITTED' WHERE id=rep AND version=1;
  INSERT INTO ps.report_revision(company_id,report_id,passers,visitors,purchasers,notes,cash_satang,docs) VALUES(c1,rep,10,5,1,'',200,docs);
  SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;
  UPDATE ps.report SET status='SUBMITTED' WHERE id=rep AND version=1; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL stale write'; END IF;
  BEGIN UPDATE ps.report SET status='VERIFIED' WHERE id=rep; RAISE EXCEPTION 'FAIL self review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE ps.report SET status='DRAFT' WHERE id=rep; RAISE EXCEPTION 'FAIL reopen without approval'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO ps.report(company_id,branch_id,business_date,status) VALUES(c1,b2,d,'DRAFT');
   RAISE EXCEPTION 'FAIL manager without grant'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t6-staff',true);
  BEGIN UPDATE ps.report SET status='VERIFIED' WHERE id=rep; RAISE EXCEPTION 'FAIL staff review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t6-admin',true);
  UPDATE ps.report SET status='VERIFIED' WHERE id=rep;
  SELECT verified_by,version INTO who,v FROM ps.report; IF who<>a1 OR v<>3 THEN RAISE EXCEPTION 'FAIL reviewer'; END IF;
  BEGIN INSERT INTO ps.report_revision(company_id,report_id,docs) VALUES(c1,rep,docs);
   RAISE EXCEPTION 'FAIL contents under approval'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO ps.report(company_id,branch_id,business_date,status) VALUES(c1,b2,d,'VERIFIED');
   RAISE EXCEPTION 'FAIL born verified'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO ps.report(company_id,branch_id,business_date,status) VALUES(c1,b2,(now() AT TIME ZONE 'Asia/Bangkok')::date+1,'DRAFT');
   RAISE EXCEPTION 'FAIL future'; EXCEPTION WHEN check_violation THEN NULL; END;

  -- Correction: one at a time, never approved by its sender, and it is what reopens the report.
  PERFORM set_config('ps.auth_subject','t6-manager',true);
  INSERT INTO ps.report_correction(company_id,branch_id,business_date,reason,files) VALUES(c1,b1,d,'TEST',0) RETURNING id INTO fix;
  BEGIN INSERT INTO ps.report_correction(company_id,branch_id,business_date,reason,files) VALUES(c1,b1,d,'TEST 2',0);
   RAISE EXCEPTION 'FAIL second request'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN UPDATE ps.report_correction SET status='APPROVED' WHERE id=fix; RAISE EXCEPTION 'FAIL own request'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t6-admin',true);
  UPDATE ps.report_correction SET status='APPROVED' WHERE id=fix;
  UPDATE ps.report SET status='DRAFT' WHERE id=rep;
  SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;
  SELECT status INTO st FROM ps.report WHERE submitted_by IS NULL AND verified_by IS NULL; IF st IS DISTINCT FROM 'DRAFT' THEN RAISE EXCEPTION 'FAIL reopened'; END IF;
  BEGIN UPDATE ps.report_correction SET status='REJECTED' WHERE id=fix; RAISE EXCEPTION 'FAIL decided twice'; EXCEPTION WHEN check_violation THEN NULL; END;

  -- Staff without a shift that day see counts, never contents. Another company and a missing session see nothing.
  RESET ROLE; PERFORM set_config('ps.auth_subject','t6-manager',true);
  DELETE FROM ps.schedule_segment; DELETE FROM ps.schedule_day;
  EXECUTE 'SET LOCAL ROLE ps_app_runtime';
  PERFORM set_config('ps.auth_subject','t6-staff',true);
  SELECT count(*) INTO n FROM ps.report_summary(d,d); IF n<>1 THEN RAISE EXCEPTION 'FAIL summary'; END IF;
  SELECT (SELECT count(notes) FROM ps.report_revision)+(SELECT count(*) FROM ps.report_correction)+(SELECT count(id) FROM ps.audit_event) INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'FAIL contents visible'; END IF;
  PERFORM set_config('ps.auth_subject','t6-outside',true);
  SELECT (SELECT count(*) FROM ps.report_summary(d,d))+(SELECT count(id) FROM ps.report)+(SELECT count(notes) FROM ps.report_revision)+(SELECT count(*) FROM ps.report_correction) INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'FAIL tenant read'; END IF;
  PERFORM set_config('ps.auth_subject','',true);
  SELECT (SELECT count(*) FROM ps.report_summary(d,d))+(SELECT count(id) FROM ps.report) INTO n; IF n<>0 THEN RAISE EXCEPTION 'FAIL missing session'; END IF;

  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='PS_TEST_SUCCESS_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM<>'PS_TEST_SUCCESS_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM ps.company) OR EXISTS(SELECT 1 FROM ps.report) THEN RAISE EXCEPTION 'FAIL fixtures remain'; END IF;
END
$test$;
