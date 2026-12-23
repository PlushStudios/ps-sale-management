-- DEV ONLY. Run after 0007 on an isolated, empty branch. Synthetic fixtures, all rolled back.
DO $test$
DECLARE
 c1 uuid := '70000000-0000-0000-0000-000000000001'; c2 uuid := '70000000-0000-0000-0000-000000000002';
 b1 uuid := '70000000-0000-0000-0000-000000000011'; b9 uuid := '70000000-0000-0000-0000-000000000019';
 s1 uuid := '70000000-0000-0000-0000-000000000021'; s2 uuid := '70000000-0000-0000-0000-000000000025';
 m1 uuid := '70000000-0000-0000-0000-000000000022'; a1 uuid := '70000000-0000-0000-0000-000000000023'; o1 uuid := '70000000-0000-0000-0000-000000000024';
 mon date := '2026-01-01';
 owner_role name := current_user;
 p uuid; q uuid; r uuid; j uuid; k uuid; n bigint; v integer; who uuid; t text; cmd text;
BEGIN
 IF EXISTS(SELECT 1 FROM ps.company) THEN RAISE EXCEPTION 'Requires empty DEV'; END IF;
 BEGIN
  INSERT INTO ps.company(id,name) VALUES(c1,'TEST A'),(c2,'TEST B');
  INSERT INTO ps.branch(company_id,id,code,name) VALUES(c1,b1,'A1','TEST'),(c2,b9,'B1','TEST');
  INSERT INTO ps.employee(company_id,id,code,display_name) VALUES(c1,s1,'S1','TEST STAFF'),(c1,s2,'S2','TEST STAFF 2'),(c1,m1,'M1','TEST MANAGER'),(c1,a1,'A1','TEST ADMIN'),(c2,o1,'O1','TEST OUTSIDE');
  INSERT INTO ps.app_principal(auth_subject,company_id,employee_id,username,app_role) VALUES
   ('t7-staff',c1,s1,'staff','STAFF'),('t7-staff2',c1,s2,'staff2','STAFF'),('t7-manager',c1,m1,'manager','MANAGER'),('t7-admin',c1,a1,'admin','ADMINISTRATOR'),('t7-outside',c2,o1,'outside','ADMINISTRATOR');
  EXECUTE format('GRANT ps_app_runtime TO %I',owner_role);
  EXECUTE 'SET LOCAL ROLE ps_app_runtime';

  -- A manager has nothing until the administrator gives it, and cannot give it to themselves.
  PERFORM set_config('ps.auth_subject','t7-manager',true);
  BEGIN INSERT INTO ps.promotion(company_id,name,type,detail,branch_ids,starts_on,ends_on) VALUES(c1,'X','BOGO','X',ARRAY[b1],mon,mon);
   RAISE EXCEPTION 'FAIL ungranted promotion'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO ps.manager_delegation(company_id,action,enabled) VALUES(c1,'promotion.write',true);
   RAISE EXCEPTION 'FAIL self grant'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-admin',true);
  INSERT INTO ps.manager_delegation(company_id,action,enabled) VALUES(c1,'promotion.write',true),(c1,'master.write',true);

  -- Promotions: draft, sent, approved by somebody else; staff see approved ones only.
  PERFORM set_config('ps.auth_subject','t7-manager',true);
  INSERT INTO ps.promotion(company_id,name,type,detail,branch_ids,starts_on,ends_on) VALUES(c1,'X','BOGO','X',ARRAY[b1],mon,mon) RETURNING id,created_by,version INTO p,who,v;
  IF who<>m1 OR v<>1 THEN RAISE EXCEPTION 'FAIL promotion author'; END IF;
  BEGIN INSERT INTO ps.promotion(company_id,name,type,detail,branch_ids,starts_on,ends_on) VALUES(c1,'X','BOGO','X',ARRAY[b9],mon,mon);
   RAISE EXCEPTION 'FAIL foreign branch'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE ps.promotion SET status='APPROVED' WHERE id=p; RAISE EXCEPTION 'FAIL draft approved'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE ps.promotion SET decided_by=a1 WHERE id=p; RAISE EXCEPTION 'FAIL forged approver'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE ps.promotion SET status='PENDING' WHERE id=p AND version=1;
  BEGIN UPDATE ps.promotion SET name='Y' WHERE id=p; RAISE EXCEPTION 'FAIL edit while pending'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE ps.promotion SET status='APPROVED' WHERE id=p; RAISE EXCEPTION 'FAIL own promotion'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-staff',true);
  SELECT count(*) INTO n FROM ps.promotion; IF n<>0 THEN RAISE EXCEPTION 'FAIL staff sees pending'; END IF;
  PERFORM set_config('ps.auth_subject','t7-admin',true);
  UPDATE ps.promotion SET status='APPROVED' WHERE id=p;
  BEGIN UPDATE ps.promotion SET detail='Y' WHERE id=p; RAISE EXCEPTION 'FAIL edit approved'; EXCEPTION WHEN check_violation THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-manager',true);
  BEGIN UPDATE ps.promotion SET status='ARCHIVED' WHERE id=p; RAISE EXCEPTION 'FAIL manager ends live promotion'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-staff',true);
  SELECT count(*) INTO n FROM ps.promotion; IF n<>1 THEN RAISE EXCEPTION 'FAIL staff sees approved'; END IF;

  -- Rules: one waiting at a time, never approved by the proposer.
  BEGIN INSERT INTO ps.earnings_rule(company_id,month_start,reason,data) VALUES(c1,mon,'X','{}'); RAISE EXCEPTION 'FAIL staff rule'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-admin',true);
  INSERT INTO ps.earnings_rule(company_id,month_start,reason,data) VALUES(c1,mon,'X','{}') RETURNING id INTO r;
  BEGIN INSERT INTO ps.earnings_rule(company_id,month_start,reason,data) VALUES(c1,mon,'X','{}'); RAISE EXCEPTION 'FAIL two pending rules'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN UPDATE ps.earnings_rule SET status='APPROVED' WHERE id=r; RAISE EXCEPTION 'FAIL own rule'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-manager',true);
  UPDATE ps.earnings_rule SET status='APPROVED' WHERE id=r; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL manager approves rule'; END IF;

  -- Closing: reviewed by one, approved by another, then locked. Adjustments counted must be the approved ones.
  INSERT INTO ps.earnings_adjustment(company_id,employee_id,month_start,amount_satang,reason) VALUES(c1,s1,mon,-500,'TEST') RETURNING id INTO j;
  BEGIN INSERT INTO ps.earnings_statement(company_id,employee_id,month_start,figures,fingerprint) VALUES(c1,s1,mon,'{}','f'); RAISE EXCEPTION 'FAIL pending adjustment'; EXCEPTION WHEN check_violation THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-admin',true);
  UPDATE ps.earnings_adjustment SET status='APPROVED' WHERE id=j;
  BEGIN UPDATE ps.earnings_adjustment SET status='REJECTED' WHERE id=j; RAISE EXCEPTION 'FAIL decided twice'; EXCEPTION WHEN check_violation THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-manager',true);
  BEGIN INSERT INTO ps.earnings_statement(company_id,employee_id,month_start,figures,fingerprint) VALUES(c1,s1,mon,'{}','f'); RAISE EXCEPTION 'FAIL uncounted adjustment'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO ps.earnings_statement(company_id,employee_id,month_start,figures,fingerprint) VALUES(c1,s2,date_trunc('month',now() AT TIME ZONE 'Asia/Bangkok')::date,'{}','f'); RAISE EXCEPTION 'FAIL open month'; EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO ps.earnings_statement(company_id,employee_id,month_start,figures,fingerprint,adjustment_ids) VALUES(c1,s1,mon,'{"daily":1}','f',ARRAY[j]);
  BEGIN UPDATE ps.earnings_statement SET status='APPROVED'; RAISE EXCEPTION 'FAIL own statement'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('ps.auth_subject','t7-admin',true);
  BEGIN UPDATE ps.earnings_statement SET status='APPROVED',figures='{"daily":2}'; RAISE EXCEPTION 'FAIL figures changed on approval'; EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE ps.earnings_statement SET status='APPROVED';
  BEGIN UPDATE ps.earnings_statement SET figures='{"daily":2}',status='REVIEWED'; RAISE EXCEPTION 'FAIL locked statement'; EXCEPTION WHEN check_violation THEN NULL; END;
  -- A rule for a closed period cannot be approved any more. Proposed by the manager here so only the lock stops it.
  UPDATE ps.earnings_rule SET status='REJECTED' WHERE id=r AND proposed_by<>a1;
  RESET ROLE; ALTER TABLE ps.earnings_rule DISABLE TRIGGER guard_earnings_rule; UPDATE ps.earnings_rule SET proposed_by=m1 WHERE id=r; ALTER TABLE ps.earnings_rule ENABLE TRIGGER guard_earnings_rule; EXECUTE 'SET LOCAL ROLE ps_app_runtime';
  BEGIN UPDATE ps.earnings_rule SET status='APPROVED' WHERE id=r; RAISE EXCEPTION 'FAIL rule in closed period'; EXCEPTION WHEN check_violation THEN NULL; END;

  -- Private requests: the sender and the right reviewers only.
  PERFORM set_config('ps.auth_subject','t7-staff',true);
  INSERT INTO ps.private_request(company_id,kind,message) VALUES(c1,'CONFIDENTIAL','TEST SECRET') RETURNING id INTO k;
  INSERT INTO ps.private_request(company_id,kind,message) VALUES(c1,'LEAVE','TEST LEAVE') RETURNING id INTO q;
  BEGIN INSERT INTO ps.private_request(company_id,employee_id,kind,message) VALUES(c1,s2,'PAY','x'); RAISE EXCEPTION 'FAIL request as somebody else'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE ps.private_request SET status='DONE',reply='x' WHERE id=q; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL own answer'; END IF;
  SELECT (SELECT count(*) FROM ps.earnings_statement)+(SELECT count(*) FROM ps.earnings_adjustment) INTO n; IF n<>2 THEN RAISE EXCEPTION 'FAIL own earnings'; END IF;
  INSERT INTO ps.app_feedback(company_id,message) VALUES(c1,'TEST');
  SELECT (SELECT count(*) FROM ps.app_feedback)+(SELECT count(*) FROM ps.manager_delegation)+(SELECT count(*) FROM ps.earnings_rule) INTO n; IF n<>0 THEN RAISE EXCEPTION 'FAIL staff reads settings'; END IF;
  PERFORM set_config('ps.auth_subject','t7-staff2',true);
  SELECT (SELECT count(*) FROM ps.private_request)+(SELECT count(*) FROM ps.earnings_statement)+(SELECT count(*) FROM ps.earnings_adjustment) INTO n; IF n<>0 THEN RAISE EXCEPTION 'FAIL colleague sees private data'; END IF;
  PERFORM set_config('ps.auth_subject','t7-manager',true);
  SELECT count(*) INTO n FROM ps.private_request; IF n<>1 THEN RAISE EXCEPTION 'FAIL manager sees confidential'; END IF;
  UPDATE ps.private_request SET status='DONE',reply='x' WHERE id=k; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'FAIL manager answers confidential'; END IF;
  UPDATE ps.private_request SET status='DONE',reply='ok' WHERE id=q;
  BEGIN UPDATE ps.private_request SET reply='changed' WHERE id=q; RAISE EXCEPTION 'FAIL answered twice'; EXCEPTION WHEN check_violation THEN NULL; END;

  -- Exports and history follow the switches.
  BEGIN INSERT INTO ps.export_log(company_id,kind,format,scope,row_count) VALUES(c1,'overview','csv','x',1); RAISE EXCEPTION 'FAIL ungranted export'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,label) VALUES(c1,m1,'settings.list.add','TEST');
  SELECT count(id) INTO n FROM ps.audit_event WHERE starts_with(event_type,'settings.'); IF n<>0 THEN RAISE EXCEPTION 'FAIL history without audit.read'; END IF;
  BEGIN INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,label) VALUES(c1,m1,'approval.approve','TEST'); RAISE EXCEPTION 'FAIL forged approval history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO ps.audit_event(company_id,actor_employee_id,event_type,label) VALUES(c1,a1,'settings.list.add','TEST'); RAISE EXCEPTION 'FAIL history as somebody else'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Nothing can be deleted, by anyone using the app.
  PERFORM set_config('ps.auth_subject','t7-admin',true);
  FOREACH t IN ARRAY ARRAY['manager_delegation','promotion','earnings_rule','earnings_adjustment','earnings_statement','private_request','app_feedback','export_log','product_mapping','option_item','report_document_rule'] LOOP
   BEGIN EXECUTE format('DELETE FROM ps.%I',t); RAISE EXCEPTION 'FAIL delete %',t; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  UPDATE ps.manager_delegation SET enabled=false WHERE action='promotion.write';
  PERFORM set_config('ps.auth_subject','t7-manager',true);
  BEGIN INSERT INTO ps.promotion(company_id,name,type,detail,branch_ids,starts_on,ends_on) VALUES(c1,'X','BOGO','X',ARRAY[b1],mon,mon); RAISE EXCEPTION 'FAIL withdrawn grant'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Another company and a missing session see nothing.
  FOREACH cmd IN ARRAY ARRAY['t7-outside',''] LOOP
   PERFORM set_config('ps.auth_subject',cmd,true);
   FOREACH t IN ARRAY ARRAY['manager_delegation','promotion','earnings_rule','earnings_adjustment','earnings_statement','private_request','app_feedback','export_log','product_mapping','option_item','report_document_rule'] LOOP
    EXECUTE format('SELECT count(*) FROM ps.%I',t) INTO n; IF n<>0 THEN RAISE EXCEPTION 'FAIL tenant read %',t; END IF;
   END LOOP;
  END LOOP;

  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='PS_TEST_SUCCESS_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM<>'PS_TEST_SUCCESS_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM ps.company) OR EXISTS(SELECT 1 FROM ps.promotion) THEN RAISE EXCEPTION 'FAIL fixtures remain'; END IF;
END
$test$;
