-- DEV ONLY. Private read-only workspace and estimate-only earnings.
-- Never final payroll, no peer data in the team roster, no write privileges.
BEGIN;
-- @statement
CREATE TABLE ps.workspace_task (
 company_id uuid NOT NULL, id uuid NOT NULL, employee_id uuid NOT NULL,
 business_date date NOT NULL, title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
 status text NOT NULL CHECK(status IN ('PENDING','IN_PROGRESS','DONE')),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,id),
 FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id)
);
-- @statement
CREATE INDEX workspace_task_employee_date ON ps.workspace_task(company_id,employee_id,business_date);
-- @statement
CREATE TABLE ps.earnings_estimate (
 company_id uuid NOT NULL, id uuid NOT NULL, employee_id uuid NOT NULL,
 month_start date NOT NULL CHECK(EXTRACT(day FROM month_start)=1),
 revision int NOT NULL CHECK(revision>0),
 daily_commission_satang bigint NOT NULL CHECK(daily_commission_satang>=0),
 monthly_commission_satang bigint NOT NULL CHECK(monthly_commission_satang>=0),
 incentive_satang bigint NOT NULL CHECK(incentive_satang>=0),
 estimate_status text NOT NULL CHECK(estimate_status IN ('ESTIMATE','REVIEW_REQUIRED','REVIEWED_ESTIMATE')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,id), UNIQUE(company_id,employee_id,month_start,revision),
 FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id)
);
-- @statement
ALTER TABLE ps.workspace_task ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.workspace_task FORCE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.earnings_estimate ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.earnings_estimate FORCE ROW LEVEL SECURITY;
-- @statement
REVOKE ALL ON ps.workspace_task,ps.earnings_estimate FROM PUBLIC;
-- @statement
CREATE POLICY private_task_read ON ps.workspace_task FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=workspace_task.company_id
 AND (a.employee_id=workspace_task.employee_id OR a.app_role IN ('ADMINISTRATOR','MANAGER'))));
-- @statement
CREATE POLICY private_estimate_read ON ps.earnings_estimate FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=earnings_estimate.company_id
 AND (a.employee_id=earnings_estimate.employee_id OR a.app_role IN ('ADMINISTRATOR','MANAGER'))));
-- @statement
GRANT SELECT(company_id,id,employee_id,business_date,title,status,updated_at) ON ps.workspace_task TO ps_app_runtime;
-- @statement
GRANT SELECT(company_id,id,employee_id,month_start,revision,daily_commission_satang,monthly_commission_satang,incentive_satang,estimate_status,created_at) ON ps.earnings_estimate TO ps_app_runtime;
-- @statement
COMMIT;
