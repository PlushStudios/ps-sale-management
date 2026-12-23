-- Initial development migration, executed on isolated DEV only. Not approved for production.
-- Run on an isolated DEV database only after review. No live data seeds.
BEGIN;
CREATE SCHEMA ps;
CREATE TABLE ps.company (id uuid PRIMARY KEY, name text NOT NULL, timezone text NOT NULL DEFAULT 'Asia/Bangkok', currency char(3) NOT NULL DEFAULT 'THB');
CREATE TABLE ps.employee (
 company_id uuid NOT NULL REFERENCES ps.company(id), id uuid NOT NULL,
 code text NOT NULL, display_name text NOT NULL, active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,code)
);
CREATE TABLE ps.branch (
 company_id uuid NOT NULL REFERENCES ps.company(id), id uuid NOT NULL,
 code text NOT NULL, name text NOT NULL, active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,code)
);
CREATE TABLE ps.schedule_segment(
 company_id uuid NOT NULL, id uuid NOT NULL, employee_id uuid NOT NULL, branch_id uuid NOT NULL,
 business_date date NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 break_min integer NOT NULL DEFAULT 0 CHECK(break_min>=0), ot_min integer NOT NULL DEFAULT 0 CHECK(ot_min>=0),
 kind text NOT NULL CHECK(kind IN ('PLANNED','ACTUAL')), verified boolean NOT NULL DEFAULT false,
 assignment text NOT NULL, version integer NOT NULL DEFAULT 1 CHECK(version>0),
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id),
 FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id),
 CHECK(ends_at>starts_at AND (break_min::bigint+ot_min::bigint)*60<=EXTRACT(EPOCH FROM (ends_at-starts_at)))
);
CREATE INDEX schedule_by_date ON ps.schedule_segment(company_id,business_date,branch_id);
CREATE TABLE ps.report(
 company_id uuid NOT NULL, id uuid NOT NULL, branch_id uuid NOT NULL, business_date date NOT NULL,
 status text NOT NULL CHECK(status IN ('DRAFT','SUBMITTED','REVIEW_REQUIRED','VERIFIED')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 PRIMARY KEY(company_id,id), UNIQUE(company_id,branch_id,business_date),
 FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id)
);
CREATE TABLE ps.report_revision(
 company_id uuid NOT NULL, report_id uuid NOT NULL, revision int NOT NULL CHECK(revision>0),
 actor_employee_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 passers int CHECK(passers>=0), visitors int CHECK(visitors>=0), purchasers int CHECK(purchasers>=0),
 notes text, reason text, PRIMARY KEY(company_id,report_id,revision),
 FOREIGN KEY(company_id,report_id) REFERENCES ps.report(company_id,id),
 FOREIGN KEY(company_id,actor_employee_id) REFERENCES ps.employee(company_id,id)
);
CREATE TABLE ps.document_version(
 company_id uuid NOT NULL, id uuid NOT NULL, report_id uuid NOT NULL, type text NOT NULL,
 version integer NOT NULL CHECK(version>0), actor_employee_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 drive_file_id text, sha256 char(64), byte_size bigint CHECK(byte_size>=0), reviewed_amount_satang bigint,
 deposit_date date, status text NOT NULL CHECK(status IN ('PENDING','UPLOADED','NOT_APPLICABLE','REVIEW_REQUIRED','VERIFIED')),
 reason text, PRIMARY KEY(company_id,id), UNIQUE(company_id,report_id,type,version),
 FOREIGN KEY(company_id,report_id) REFERENCES ps.report(company_id,id),
 FOREIGN KEY(company_id,actor_employee_id) REFERENCES ps.employee(company_id,id)
);
CREATE TABLE ps.sales_order(
 company_id uuid NOT NULL REFERENCES ps.company(id), id uuid NOT NULL, source_system text NOT NULL DEFAULT 'ZORT',
 source_store text NOT NULL, source_id text NOT NULL, branch_id uuid, channel_code text,
 business_date date NOT NULL, source_updated_at timestamptz NOT NULL,
 source_status text NOT NULL, net_satang bigint, normalized_hash char(64) NOT NULL,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,source_system,source_store,source_id),
 FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id)
);
CREATE INDEX sales_by_scope ON ps.sales_order(company_id,business_date,branch_id,channel_code);
CREATE TABLE ps.sync_run(
 company_id uuid NOT NULL REFERENCES ps.company(id), id uuid NOT NULL, job_key text NOT NULL,
 state text NOT NULL CHECK(state IN ('RUNNING','FAILED','PARTIAL','SUCCEEDED')),
 started_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz, safe_error_code text,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,job_key)
);
CREATE TABLE ps.notification(
 company_id uuid NOT NULL, id uuid NOT NULL, recipient_employee_id uuid NOT NULL,
 dedupe_key text NOT NULL, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,recipient_employee_id,dedupe_key),
 FOREIGN KEY(company_id,recipient_employee_id) REFERENCES ps.employee(company_id,id)
);
CREATE TABLE ps.audit_event(
 company_id uuid NOT NULL REFERENCES ps.company(id), id uuid NOT NULL, actor_employee_id uuid,
 event_type text NOT NULL, object_id uuid, created_at timestamptz NOT NULL DEFAULT now(), reason text,
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,actor_employee_id) REFERENCES ps.employee(company_id,id)
);
-- Fail-closed intentionally. No public grants or permissive policies.
-- Role grants, verified auth context, assignment-scoped policies, append-only and
-- transaction invariants must be implemented and verified before app access.
ALTER TABLE ps.company ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.company FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.company FROM PUBLIC;
ALTER TABLE ps.employee ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.employee FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.employee FROM PUBLIC;
ALTER TABLE ps.branch ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.branch FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.branch FROM PUBLIC;
ALTER TABLE ps.schedule_segment ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.schedule_segment FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.schedule_segment FROM PUBLIC;
ALTER TABLE ps.report ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.report FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.report FROM PUBLIC;
ALTER TABLE ps.report_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.report_revision FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.report_revision FROM PUBLIC;
ALTER TABLE ps.document_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.document_version FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.document_version FROM PUBLIC;
ALTER TABLE ps.sales_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.sales_order FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.sales_order FROM PUBLIC;
ALTER TABLE ps.sync_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.sync_run FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.sync_run FROM PUBLIC;
ALTER TABLE ps.notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.notification FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.notification FROM PUBLIC;
ALTER TABLE ps.audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE ps.audit_event FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ps.audit_event FROM PUBLIC;
REVOKE ALL ON SCHEMA ps FROM PUBLIC;
COMMIT;
