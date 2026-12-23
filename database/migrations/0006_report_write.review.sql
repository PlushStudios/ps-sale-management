-- DEV ONLY, for review. Daily report writes: status, contents, correction requests, history.
-- Builds on ps.report and ps.report_revision from 0001. Drops nothing, seeds nothing, stores no file or Drive id.
-- The app must do each save in one transaction: report first, then its revision, then audit_event.
BEGIN;
-- @statement
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM ps.report) THEN RAISE EXCEPTION 'report must be empty before 0006'; END IF;
END $$;

-- ---------------------------------------------------------------- who may read, write and review
-- @statement
ALTER TABLE ps.action_grant DROP CONSTRAINT action_grant_action_check,
 ADD CONSTRAINT action_grant_action_check CHECK(action IN ('report.read','report.write','report.review','document.read','document.review'));
-- @statement
-- Administrator: every branch. Manager: assigned branch and a granted action, as before.
-- Staff: write only where they have a shift that day; read there or in an assigned branch.
CREATE OR REPLACE FUNCTION ps.report_allowed(request_company uuid,request_branch uuid,request_date date,request_action text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$
 SELECT EXISTS(
  SELECT 1 FROM ps.actor_context() a
  CROSS JOIN LATERAL (SELECT EXISTS(SELECT 1 FROM ps.employee_branch_scope b
    WHERE (b.company_id,b.employee_id,b.branch_id)=(a.company_id,a.employee_id,request_branch)
     AND b.active_from<=request_date AND (b.active_to IS NULL OR b.active_to>=request_date)) AS assigned) x
  WHERE a.company_id=request_company AND request_action IN ('report.read','report.write','report.review')
   AND CASE a.app_role
    WHEN 'ADMINISTRATOR' THEN true
    WHEN 'MANAGER' THEN x.assigned AND EXISTS(SELECT 1 FROM ps.action_grant g
      WHERE (g.company_id,g.employee_id,g.branch_id)=(a.company_id,a.employee_id,request_branch) AND g.action=request_action
       AND g.active_from<=(now() AT TIME ZONE 'Asia/Bangkok')::date
       AND (g.active_to IS NULL OR g.active_to>=(now() AT TIME ZONE 'Asia/Bangkok')::date))
    WHEN 'STAFF' THEN request_action<>'report.review' AND (
      (request_action='report.read' AND x.assigned)
      OR EXISTS(SELECT 1 FROM ps.schedule_segment s
       WHERE (s.company_id,s.employee_id,s.branch_id,s.business_date)=(a.company_id,a.employee_id,request_branch,request_date)))
    ELSE false END)
$$;

-- ---------------------------------------------------------------- report status
-- @statement
ALTER TABLE ps.report
 ALTER COLUMN id SET DEFAULT gen_random_uuid(),
 ADD COLUMN submitted_by uuid, ADD COLUMN submitted_at timestamptz,
 ADD COLUMN verified_by uuid, ADD COLUMN verified_at timestamptz,
 ADD CONSTRAINT report_submitter_fk FOREIGN KEY(company_id,submitted_by) REFERENCES ps.employee(company_id,id),
 ADD CONSTRAINT report_verifier_fk FOREIGN KEY(company_id,verified_by) REFERENCES ps.employee(company_id,id),
 ADD CONSTRAINT report_submitted_has_sender CHECK((status='DRAFT')=(submitted_by IS NULL) AND (submitted_by IS NULL)=(submitted_at IS NULL)),
 ADD CONSTRAINT report_verified_has_reviewer CHECK((status='VERIFIED')=(verified_by IS NOT NULL) AND (verified_by IS NULL)=(verified_at IS NULL)),
 ADD CONSTRAINT report_no_self_review CHECK(verified_by IS NULL OR verified_by<>submitted_by);

-- ---------------------------------------------------------------- contents: every save is a new row, never an overwrite
-- @statement
ALTER TABLE ps.report_revision
 ADD COLUMN cash_satang bigint CHECK(cash_satang>=0), ADD COLUMN card_satang bigint CHECK(card_satang>=0),
 ADD COLUMN qr_satang bigint CHECK(qr_satang>=0), ADD COLUMN alipay_satang bigint CHECK(alipay_satang>=0),
 ADD COLUMN wechat_satang bigint CHECK(wechat_satang>=0),
 -- [{status,files,reason}] in the fixed document order. Counts only: files wait for the company Drive.
 ADD COLUMN docs jsonb NOT NULL CHECK(jsonb_typeof(docs)='array' AND jsonb_array_length(docs)=6 AND length(docs::text)<=8000),
 ADD COLUMN nations jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(nations)='array' AND jsonb_array_length(nations)<=60 AND length(nations::text)<=4000),
 ADD COLUMN tags text[] NOT NULL DEFAULT '{}' CHECK(cardinality(tags)<=60),
 ADD CONSTRAINT revision_note_length CHECK(length(notes)<=1000),
 ADD CONSTRAINT revision_traffic_order CHECK(purchasers<=visitors AND visitors<=passers);

-- ---------------------------------------------------------------- requests to reopen a sent report
-- @statement
CREATE TABLE ps.report_correction (
 company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), branch_id uuid NOT NULL, business_date date NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500), files integer NOT NULL DEFAULT 0 CHECK(files BETWEEN 0 AND 20),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
 requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(), decided_by uuid, decided_at timestamptz,
 PRIMARY KEY(company_id,id),
 FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id),
 FOREIGN KEY(company_id,requested_by) REFERENCES ps.employee(company_id,id),
 FOREIGN KEY(company_id,decided_by) REFERENCES ps.employee(company_id,id),
 CONSTRAINT correction_decided CHECK((status='PENDING')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT correction_no_self_approval CHECK(decided_by IS NULL OR decided_by<>requested_by)
);
-- @statement
CREATE UNIQUE INDEX one_pending_correction ON ps.report_correction(company_id,branch_id,business_date) WHERE status='PENDING';
-- @statement
CREATE INDEX correction_by_date ON ps.report_correction(company_id,business_date);

-- ---------------------------------------------------------------- values the app cannot forge
-- @statement
CREATE FUNCTION ps.guard_report() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid; needed text;
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 needed:=CASE WHEN TG_OP='UPDATE' AND OLD.status<>'DRAFT' THEN 'report.review' ELSE 'report.write' END;
 IF me IS NULL OR NOT ps.report_allowed(NEW.company_id,NEW.branch_id,NEW.business_date,needed) THEN
  RAISE EXCEPTION 'REPORT_DENIED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF NEW.business_date>(now() AT TIME ZONE 'Asia/Bangkok')::date THEN RAISE EXCEPTION 'FUTURE_REPORT' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status NOT IN ('DRAFT','SUBMITTED') THEN RAISE EXCEPTION 'REPORT_STATUS' USING ERRCODE='check_violation'; END IF;
  NEW.version:=1;
 ELSE
  IF (NEW.company_id,NEW.id,NEW.branch_id,NEW.business_date) IS DISTINCT FROM (OLD.company_id,OLD.id,OLD.branch_id,OLD.business_date) THEN
   RAISE EXCEPTION 'REPORT_KEY_IMMUTABLE' USING ERRCODE='check_violation';
  END IF;
  NEW.version:=OLD.version+1;
  IF OLD.status='SUBMITTED' AND NEW.status='VERIFIED' THEN
   IF OLD.submitted_by=me THEN RAISE EXCEPTION 'SELF_REVIEW' USING ERRCODE='insufficient_privilege'; END IF;
   NEW.submitted_by:=OLD.submitted_by; NEW.submitted_at:=OLD.submitted_at; NEW.verified_by:=me; NEW.verified_at:=now();
   RETURN NEW;
  ELSIF OLD.status<>'DRAFT' THEN
   -- Reopening needs a correction approved in this same transaction.
   IF NEW.status<>'DRAFT' OR NOT EXISTS(SELECT 1 FROM ps.report_correction c
     WHERE (c.company_id,c.branch_id,c.business_date)=(NEW.company_id,NEW.branch_id,NEW.business_date) AND c.status='APPROVED' AND c.decided_at=now()) THEN
    RAISE EXCEPTION 'REPORT_LOCKED' USING ERRCODE='check_violation';
   END IF;
  ELSIF NEW.status NOT IN ('DRAFT','SUBMITTED') THEN RAISE EXCEPTION 'REPORT_STATUS' USING ERRCODE='check_violation';
  END IF;
 END IF;
 NEW.verified_by:=NULL; NEW.verified_at:=NULL;
 NEW.submitted_by:=CASE WHEN NEW.status='SUBMITTED' THEN me END; NEW.submitted_at:=CASE WHEN NEW.status='SUBMITTED' THEN now() END;
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_report BEFORE INSERT OR UPDATE ON ps.report FOR EACH ROW EXECUTE FUNCTION ps.guard_report();
-- @statement
CREATE FUNCTION ps.guard_report_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid; r record;
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 SELECT p.branch_id,p.business_date,p.status,p.version INTO r FROM ps.report p WHERE (p.company_id,p.id)=(NEW.company_id,NEW.report_id);
 IF me IS NULL OR NOT FOUND OR NOT ps.report_allowed(NEW.company_id,r.branch_id,r.business_date,'report.write') THEN
  RAISE EXCEPTION 'REPORT_DENIED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF r.status='VERIFIED' THEN RAISE EXCEPTION 'REPORT_LOCKED' USING ERRCODE='check_violation'; END IF;
 -- One revision per version: contents cannot change without a new version.
 NEW.revision:=r.version; NEW.actor_employee_id:=me; NEW.created_at:=now();
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_report_revision BEFORE INSERT ON ps.report_revision FOR EACH ROW EXECUTE FUNCTION ps.guard_report_revision();
-- @statement
-- Checked at COMMIT: a new or sent report always has its contents.
CREATE FUNCTION ps.check_report_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$
BEGIN
 IF (NEW.status='SUBMITTED' OR NEW.version=1) AND NOT EXISTS(SELECT 1 FROM ps.report_revision v
   WHERE (v.company_id,v.report_id,v.revision)=(NEW.company_id,NEW.id,NEW.version)) THEN
  RAISE EXCEPTION 'REPORT_INCOMPLETE' USING ERRCODE='check_violation';
 END IF;
 RETURN NULL;
END $$;
-- @statement
CREATE CONSTRAINT TRIGGER report_complete AFTER INSERT OR UPDATE ON ps.report
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ps.check_report_complete();
-- @statement
CREATE FUNCTION ps.guard_report_correction() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid;
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 IF me IS NULL OR NOT ps.report_allowed(NEW.company_id,NEW.branch_id,NEW.business_date,CASE WHEN TG_OP='INSERT' THEN 'report.write' ELSE 'report.review' END) THEN
  RAISE EXCEPTION 'REPORT_DENIED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.business_date>(now() AT TIME ZONE 'Asia/Bangkok')::date THEN RAISE EXCEPTION 'FUTURE_REPORT' USING ERRCODE='check_violation'; END IF;
  NEW.status:='PENDING'; NEW.requested_by:=me; NEW.requested_at:=now(); NEW.decided_by:=NULL; NEW.decided_at:=NULL;
  RETURN NEW;
 END IF;
 IF OLD.requested_by=me THEN RAISE EXCEPTION 'SELF_APPROVAL' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.status<>'PENDING' OR NEW.status NOT IN ('APPROVED','REJECTED')
  OR (NEW.company_id,NEW.id,NEW.branch_id,NEW.business_date,NEW.reason,NEW.files,NEW.requested_by,NEW.requested_at)
   IS DISTINCT FROM (OLD.company_id,OLD.id,OLD.branch_id,OLD.business_date,OLD.reason,OLD.files,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'CORRECTION_LOCKED' USING ERRCODE='check_violation';
 END IF;
 NEW.decided_by:=me; NEW.decided_at:=now();
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_report_correction BEFORE INSERT OR UPDATE ON ps.report_correction
 FOR EACH ROW EXECUTE FUNCTION ps.guard_report_correction();

-- ---------------------------------------------------------------- what the whole company may see
-- @statement
-- Status, document states and customer counts of every branch. No amounts, notes, reasons or names.
CREATE FUNCTION ps.report_summary(range_from date,range_to date)
RETURNS TABLE(branch_id uuid,business_date date,status text,version integer,doc_states text[],passers integer,visitors integer,purchasers integer,nations jsonb,tags text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$
 SELECT r.branch_id,r.business_date,r.status,r.version,
  ARRAY(SELECT d.v->>'status' FROM jsonb_array_elements(x.docs) WITH ORDINALITY d(v,n) ORDER BY d.n),
  x.passers,x.visitors,x.purchasers,x.nations,x.tags
 FROM ps.actor_context() a JOIN ps.report r ON r.company_id=a.company_id
 CROSS JOIN LATERAL (SELECT v.* FROM ps.report_revision v WHERE (v.company_id,v.report_id)=(r.company_id,r.id) ORDER BY v.revision DESC LIMIT 1) x
 WHERE r.business_date BETWEEN range_from AND range_to AND range_to-range_from<=92
$$;
-- @statement
REVOKE ALL ON FUNCTION ps.guard_report(),ps.guard_report_revision(),ps.check_report_complete(),ps.guard_report_correction(),ps.report_summary(date,date) FROM PUBLIC;
-- @statement
GRANT EXECUTE ON FUNCTION ps.report_summary(date,date) TO ps_app_runtime;

-- ---------------------------------------------------------------- row level security
-- @statement
ALTER TABLE ps.report_correction ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.report_correction FORCE ROW LEVEL SECURITY;
-- @statement
REVOKE ALL ON ps.report_correction FROM PUBLIC;
-- @statement
CREATE POLICY report_insert ON ps.report FOR INSERT TO ps_app_runtime
 WITH CHECK(ps.report_allowed(company_id,branch_id,business_date,'report.write'));
-- @statement
CREATE POLICY report_update ON ps.report FOR UPDATE TO ps_app_runtime
 USING(ps.report_allowed(company_id,branch_id,business_date,'report.write') OR ps.report_allowed(company_id,branch_id,business_date,'report.review'))
 WITH CHECK(ps.report_allowed(company_id,branch_id,business_date,'report.write') OR ps.report_allowed(company_id,branch_id,business_date,'report.review'));
-- @statement
CREATE POLICY report_revision_insert ON ps.report_revision FOR INSERT TO ps_app_runtime
 WITH CHECK(EXISTS(SELECT 1 FROM ps.report r WHERE (r.company_id,r.id)=(report_revision.company_id,report_revision.report_id)
  AND ps.report_allowed(r.company_id,r.branch_id,r.business_date,'report.write')));
-- @statement
CREATE POLICY correction_read ON ps.report_correction FOR SELECT TO ps_app_runtime
 USING(ps.report_allowed(company_id,branch_id,business_date,'report.read'));
-- @statement
CREATE POLICY correction_insert ON ps.report_correction FOR INSERT TO ps_app_runtime
 WITH CHECK(ps.report_allowed(company_id,branch_id,business_date,'report.write'));
-- @statement
CREATE POLICY correction_update ON ps.report_correction FOR UPDATE TO ps_app_runtime
 USING(ps.report_allowed(company_id,branch_id,business_date,'report.review')) WITH CHECK(ps.report_allowed(company_id,branch_id,business_date,'report.review'));
-- @statement
CREATE POLICY report_audit_read ON ps.audit_event FOR SELECT TO ps_app_runtime
 USING(starts_with(event_type,'report.') AND ps.report_allowed(company_id,branch_id,business_date,'report.read'));
-- @statement
CREATE POLICY report_audit_insert ON ps.audit_event FOR INSERT TO ps_app_runtime
 WITH CHECK(actor_employee_id=(SELECT a.employee_id FROM ps.actor_context() a) AND CASE
  WHEN event_type IN ('report.draft.save','report.submit','report.correction.request') THEN ps.report_allowed(company_id,branch_id,business_date,'report.write')
  WHEN event_type IN ('report.verify','report.correction.approve','report.correction.reject') THEN ps.report_allowed(company_id,branch_id,business_date,'report.review')
  ELSE false END);

-- ---------------------------------------------------------------- column grants: the least the app needs
-- @statement
GRANT SELECT(submitted_by,submitted_at,verified_by,verified_at),INSERT(company_id,branch_id,business_date,status),UPDATE(status) ON ps.report TO ps_app_runtime;
-- @statement
GRANT SELECT(cash_satang,card_satang,qr_satang,alipay_satang,wechat_satang,docs,nations,tags),
 INSERT(company_id,report_id,passers,visitors,purchasers,notes,cash_satang,card_satang,qr_satang,alipay_satang,wechat_satang,docs,nations,tags) ON ps.report_revision TO ps_app_runtime;
-- @statement
GRANT SELECT,INSERT(company_id,branch_id,business_date,reason,files),UPDATE(status) ON ps.report_correction TO ps_app_runtime;
-- @statement
-- Nothing here can be deleted by the app, and saved contents cannot be edited: no DELETE anywhere, no UPDATE on report_revision.
COMMIT;
