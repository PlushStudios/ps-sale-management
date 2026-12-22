-- DEV ONLY — authorization infrastructure for existing read workflows.
-- Auth provider is not configured. This is not a login implementation.
-- This role must NEVER be exposed to a browser or used with unverified claims.
-- All mutations intentionally denied until audited transactional services are built.
BEGIN;
-- @statement
CREATE ROLE ps_app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
-- @statement
CREATE TABLE ps.app_principal (
  auth_subject text PRIMARY KEY CHECK(length(auth_subject) BETWEEN 1 AND 256),
  company_id uuid NOT NULL, employee_id uuid NOT NULL,
  username text NOT NULL CHECK(length(username) BETWEEN 1 AND 128 AND username=lower(btrim(username))),
  app_role text NOT NULL CHECK(app_role IN ('ADMINISTRATOR','MANAGER','STAFF')),
  enabled boolean NOT NULL DEFAULT true,
  UNIQUE(company_id,username), UNIQUE(company_id,employee_id),
  FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id)
);
-- @statement
CREATE TABLE ps.employee_branch_scope (
  company_id uuid NOT NULL, employee_id uuid NOT NULL, branch_id uuid NOT NULL,
  active_from date NOT NULL, active_to date CHECK(active_to IS NULL OR active_to>=active_from),
  PRIMARY KEY(company_id,employee_id,branch_id,active_from),
  FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id),
  FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id)
);
-- @statement
CREATE TABLE ps.action_grant (
  company_id uuid NOT NULL, employee_id uuid NOT NULL, branch_id uuid NOT NULL,
  action text NOT NULL CHECK(action IN ('report.read','report.write','document.read','document.review')),
  active_from date NOT NULL, active_to date CHECK(active_to IS NULL OR active_to>=active_from),
  PRIMARY KEY(company_id,employee_id,branch_id,action,active_from),
  FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id),
  FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id)
);
-- @statement
ALTER TABLE ps.app_principal ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.app_principal FORCE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.employee_branch_scope ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.employee_branch_scope FORCE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.action_grant ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.action_grant FORCE ROW LEVEL SECURITY;
-- @statement
REVOKE ALL ON ps.app_principal,ps.employee_branch_scope,ps.action_grant FROM PUBLIC;
-- @statement
CREATE FUNCTION ps.actor_context()
RETURNS TABLE(company_id uuid,employee_id uuid,app_role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$
  SELECT p.company_id,p.employee_id,p.app_role
  FROM ps.app_principal p JOIN ps.employee e ON (e.company_id,e.id)=(p.company_id,p.employee_id)
  WHERE p.auth_subject=NULLIF(current_setting('ps.auth_subject',true),'')
    AND p.enabled AND e.active
$$;
-- @statement
REVOKE ALL ON FUNCTION ps.actor_context() FROM PUBLIC;
-- @statement
CREATE FUNCTION ps.report_allowed(request_company uuid,request_branch uuid,request_date date,request_action text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$
 SELECT EXISTS (
  SELECT 1 FROM ps.actor_context() a
  WHERE a.company_id=request_company AND request_action='report.read'
  AND (
    a.app_role='ADMINISTRATOR'
    OR (
      EXISTS (SELECT 1 FROM ps.employee_branch_scope b
        WHERE (b.company_id,b.employee_id,b.branch_id)=(a.company_id,a.employee_id,request_branch)
          AND b.active_from<=request_date AND (b.active_to IS NULL OR b.active_to>=request_date))
      AND (
        a.app_role='STAFF'
        OR (a.app_role='MANAGER' AND EXISTS (
          SELECT 1 FROM ps.action_grant g
          WHERE (g.company_id,g.employee_id,g.branch_id)=(a.company_id,a.employee_id,request_branch)
            AND g.action=request_action
            AND g.active_from<=(now() AT TIME ZONE 'Asia/Bangkok')::date
            AND (g.active_to IS NULL OR g.active_to>=(now() AT TIME ZONE 'Asia/Bangkok')::date)
        ))
      )
    )
  )
 )
$$;
-- @statement
REVOKE ALL ON FUNCTION ps.report_allowed(uuid,uuid,date,text) FROM PUBLIC;
-- @statement
GRANT USAGE ON SCHEMA ps TO ps_app_runtime;
-- @statement
GRANT EXECUTE ON FUNCTION ps.actor_context(),ps.report_allowed(uuid,uuid,date,text) TO ps_app_runtime;
-- @statement
-- Read-only operational roster: tenant boundary, never private data/pay.
CREATE POLICY roster_employee_read ON ps.employee FOR SELECT TO ps_app_runtime
 USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
CREATE POLICY roster_branch_read ON ps.branch FOR SELECT TO ps_app_runtime
 USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
CREATE POLICY roster_schedule_read ON ps.schedule_segment FOR SELECT TO ps_app_runtime
 USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
-- Branch report status is shared across company; detailed revision is scoped.
CREATE POLICY report_status_read ON ps.report FOR SELECT TO ps_app_runtime
 USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
CREATE POLICY report_revision_read ON ps.report_revision FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.report r
  WHERE (r.company_id,r.id)=(report_revision.company_id,report_revision.report_id)
  AND ps.report_allowed(r.company_id,r.branch_id,r.business_date,'report.read')));
-- @statement
CREATE POLICY own_notification_read ON ps.notification FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.actor_context() a
  WHERE (a.company_id,a.employee_id)=(notification.company_id,notification.recipient_employee_id)));
-- @statement
GRANT SELECT(company_id,id,display_name,active) ON ps.employee TO ps_app_runtime;
-- @statement
GRANT SELECT(company_id,id,code,name,active) ON ps.branch TO ps_app_runtime;
-- @statement
GRANT SELECT(company_id,id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,verified,assignment,version)
 ON ps.schedule_segment TO ps_app_runtime;
-- @statement
GRANT SELECT(company_id,id,branch_id,business_date,status,version) ON ps.report TO ps_app_runtime;
-- @statement
GRANT SELECT(company_id,report_id,revision,actor_employee_id,created_at,passers,visitors,purchasers,notes)
 ON ps.report_revision TO ps_app_runtime;
-- @statement
GRANT SELECT(company_id,id,recipient_employee_id,kind,created_at,read_at) ON ps.notification TO ps_app_runtime;
-- @statement
-- No runtime access to source orders, Drive file handles, audit events, role grants,
-- credential data, or any INSERT/UPDATE/DELETE. No LOGIN or credential exists.
COMMIT;
