-- DEV ONLY: run on isolated synthetic database; every fixture and the NOLOGIN role are
-- created in an inner transaction and deliberately rolled back. No persistent rows or grants.
DO $test$
DECLARE
  c1 uuid := '10000000-0000-0000-0000-000000000001';
  c2 uuid := '10000000-0000-0000-0000-000000000002';
  b1 uuid := '10000000-0000-0000-0000-000000000011';
  b2 uuid := '10000000-0000-0000-0000-000000000012';
  e1 uuid := '10000000-0000-0000-0000-000000000021';
  r1 uuid := '10000000-0000-0000-0000-000000000031';
  r2 uuid := '10000000-0000-0000-0000-000000000032';
  oid1 uuid := '10000000-0000-0000-0000-000000000041';
  owner_role name := current_user;
  n bigint;
BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='ps_dev_rls_probe') THEN
    RAISE EXCEPTION 'Probe role already exists; stop before testing';
  END IF;
  IF EXISTS(SELECT 1 FROM ps.company) THEN
    RAISE EXCEPTION 'Synthetic test requires empty development database';
  END IF;
  BEGIN
    INSERT INTO ps.company(id,name) VALUES(c1,'TEST ONLY company A'),(c2,'TEST ONLY company B');
    INSERT INTO ps.branch(company_id,id,code,name) VALUES(c1,b1,'TEST-A','TEST ONLY branch'),(c2,b2,'TEST-B','TEST ONLY branch');
    INSERT INTO ps.employee(company_id,id,code,display_name) VALUES(c1,e1,'TEST-E','TEST ONLY employee');
    INSERT INTO ps.report(company_id,id,branch_id,business_date,status) VALUES(c1,r1,b1,'2026-01-01','DRAFT');
    INSERT INTO ps.sales_order(company_id,id,source_store,source_id,branch_id,business_date,source_updated_at,source_status,net_satang,normalized_hash)
      VALUES(c1,oid1,'TEST','ORDER-1',b1,'2026-01-01',now(),'OPEN',5000,repeat('a',64));
    BEGIN
      INSERT INTO ps.report(company_id,id,branch_id,business_date,status) VALUES(c1,r2,b1,'2026-01-01','DRAFT');
      RAISE EXCEPTION 'FAIL duplicate branch-day report was accepted';
    EXCEPTION WHEN unique_violation THEN NULL; END;
    BEGIN
      INSERT INTO ps.report(company_id,id,branch_id,business_date,status) VALUES(c1,r2,b2,'2026-01-02','DRAFT');
      RAISE EXCEPTION 'FAIL cross-company branch reference was accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
    BEGIN
      INSERT INTO ps.report_revision(company_id,report_id,revision,actor_employee_id,passers) VALUES(c1,r1,1,e1,-1);
      RAISE EXCEPTION 'FAIL negative traffic was accepted';
    EXCEPTION WHEN check_violation THEN NULL; END;
    BEGIN
      INSERT INTO ps.sales_order(company_id,id,source_store,source_id,branch_id,business_date,source_updated_at,source_status,net_satang,normalized_hash)
        VALUES(c1,r2,'TEST','ORDER-1',b1,'2026-01-01',now(),'OPEN',5000,repeat('b',64));
      RAISE EXCEPTION 'FAIL duplicate source order was accepted';
    EXCEPTION WHEN unique_violation THEN NULL; END;
    BEGIN
      INSERT INTO ps.schedule_segment(company_id,id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment)
        VALUES(c1,r2,e1,b1,'2026-01-01','2026-01-01 10:00+07','2026-01-01 11:00+07',30,40,'ACTUAL','TEST');
      RAISE EXCEPTION 'FAIL impossible break/OT was accepted';
    EXCEPTION WHEN check_violation THEN NULL; END;
    CREATE ROLE ps_dev_rls_probe NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    EXECUTE format('GRANT ps_dev_rls_probe TO %I',owner_role);
    GRANT USAGE ON SCHEMA ps TO ps_dev_rls_probe;
    GRANT SELECT,INSERT ON ps.company TO ps_dev_rls_probe;
    EXECUTE 'SET LOCAL ROLE ps_dev_rls_probe';
    SELECT count(*) INTO n FROM ps.company;
    IF n<>0 THEN RAISE EXCEPTION 'FAIL RLS returned unauthorized data'; END IF;
    BEGIN
      INSERT INTO ps.company(id,name) VALUES('10000000-0000-0000-0000-000000000003','TEST ONLY denied');
      RAISE EXCEPTION 'FAIL RLS permitted unauthorized insert';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    RESET ROLE;
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='PS_TEST_SUCCESS_ROLLBACK';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM<>'PS_TEST_SUCCESS_ROLLBACK' THEN RAISE; END IF;
  END;
  IF EXISTS(SELECT 1 FROM ps.company) OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='ps_dev_rls_probe') THEN
    RAISE EXCEPTION 'FAIL rollback left test fixtures or role behind';
  END IF;
END
$test$;
