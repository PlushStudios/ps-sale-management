-- DEV only: deny application-runtime access even if row IDs known.
DO $test$
DECLARE owner_role name:=current_user;
BEGIN
 BEGIN
  EXECUTE format('GRANT ps_app_runtime TO %I',owner_role);
  EXECUTE 'SET LOCAL ROLE ps_app_runtime';
  BEGIN PERFORM kind FROM ps_import.source_record; RAISE EXCEPTION 'FAIL import staging exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='PS_TEST_SUCCESS_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM<>'PS_TEST_SUCCESS_ROLLBACK' THEN RAISE; END IF;
 END;
END
$test$;
