-- TEST BRANCH ONLY (Neon schedule-v1-test). Run once after schedule_demo.sql and 0006.
-- Gives the synthetic manager the four demo branches and the daily report actions. Adds no report and no person.
DO $seed$
DECLARE
 c uuid := 'd0000000-0000-4000-8000-000000000001';
 manager uuid := 'd0000000-0000-4000-8000-000000000022';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ps.company WHERE id=c AND name='DEMO') OR (SELECT count(*) FROM ps.company)<>1 THEN RAISE EXCEPTION 'Demo seed not found: wrong branch'; END IF;
 IF EXISTS(SELECT 1 FROM ps.action_grant) THEN RAISE EXCEPTION 'Grants already exist: seed not applied'; END IF;
 INSERT INTO ps.employee_branch_scope(company_id,employee_id,branch_id,active_from) SELECT c,manager,b.id,'2026-01-01' FROM ps.branch b WHERE b.company_id=c;
 INSERT INTO ps.action_grant(company_id,employee_id,branch_id,action,active_from)
  SELECT c,manager,b.id,x.action,'2026-01-01' FROM ps.branch b CROSS JOIN (VALUES('report.read'),('report.write'),('report.review')) x(action) WHERE b.company_id=c;
END
$seed$;
