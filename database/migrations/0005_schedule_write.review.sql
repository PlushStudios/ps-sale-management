-- DEV ONLY, for review. Schedule writes: days, leave, staffing targets, history.
-- Adds to ps only. Drops nothing, seeds nothing, and does not touch ps_import.
-- The app must do each save in one transaction: day first, then segments/leave, then audit_event.
BEGIN;
-- @statement
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM ps.schedule_segment) THEN RAISE EXCEPTION 'schedule_segment must be empty before 0005'; END IF;
END $$;
-- @statement
-- Lets the exclusion constraint below compare uuid and text with "=".
CREATE EXTENSION IF NOT EXISTS btree_gist;
-- @statement
ALTER TABLE ps.branch ADD COLUMN active_to date;
-- @statement
GRANT SELECT(active_to) ON ps.branch TO ps_app_runtime;

-- ---------------------------------------------------------------- who may write
-- @statement
CREATE FUNCTION ps.can_write_schedule(request_company uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$
 SELECT EXISTS(SELECT 1 FROM ps.actor_context() a
  WHERE a.company_id=request_company AND a.app_role IN ('ADMINISTRATOR','MANAGER'))
$$;
-- @statement
REVOKE ALL ON FUNCTION ps.can_write_schedule(uuid) FROM PUBLIC;
-- @statement
GRANT EXECUTE ON FUNCTION ps.can_write_schedule(uuid) TO ps_app_runtime;

-- ---------------------------------------------------------------- one row per person, date and kind
-- @statement
CREATE TABLE ps.schedule_day (
 company_id uuid NOT NULL, employee_id uuid NOT NULL, business_date date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('PLANNED','ACTUAL')),
 -- Everyone in the company can read this row, so leave is only 'LEAVE' here. The type is in schedule_leave.
 status text NOT NULL CHECK(status IN ('WD','HD','PT','OT','Transfer','OFF','Day off','LEAVE')),
 review text CHECK(review IN ('PENDING_REVIEW','VERIFIED')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 verified_by uuid, verified_at timestamptz,
 PRIMARY KEY(company_id,employee_id,business_date,kind),
 FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id),
 FOREIGN KEY(company_id,recorded_by) REFERENCES ps.employee(company_id,id),
 FOREIGN KEY(company_id,verified_by) REFERENCES ps.employee(company_id,id),
 CONSTRAINT review_only_for_actual CHECK((kind='ACTUAL')=(review IS NOT NULL)),
 CONSTRAINT verified_has_reviewer CHECK((review IS NOT DISTINCT FROM 'VERIFIED')=(verified_by IS NOT NULL AND verified_at IS NOT NULL)),
 CONSTRAINT no_self_approval CHECK(verified_by IS NULL OR verified_by<>recorded_by)
);
-- @statement
CREATE INDEX schedule_day_by_date ON ps.schedule_day(company_id,business_date,kind);
-- @statement
CREATE TABLE ps.schedule_leave (
 company_id uuid NOT NULL, employee_id uuid NOT NULL, business_date date NOT NULL, kind text NOT NULL,
 leave_type text NOT NULL CHECK(leave_type IN ('BD Leave','Sick Leave','Vacation Leave')),
 private_reason text NOT NULL DEFAULT '' CHECK(length(private_reason)<=500),
 PRIMARY KEY(company_id,employee_id,business_date,kind),
 FOREIGN KEY(company_id,employee_id,business_date,kind) REFERENCES ps.schedule_day(company_id,employee_id,business_date,kind)
);

-- ---------------------------------------------------------------- shifts
-- @statement
ALTER TABLE ps.schedule_segment
 ALTER COLUMN id SET DEFAULT gen_random_uuid(),
 ADD CONSTRAINT segment_day_fk FOREIGN KEY(company_id,employee_id,business_date,kind)
  REFERENCES ps.schedule_day(company_id,employee_id,business_date,kind),
 -- No overnight shifts: both ends fall on the business date in Bangkok.
 ADD CONSTRAINT segment_same_bangkok_day CHECK(
  (starts_at AT TIME ZONE 'Asia/Bangkok')::date=business_date AND (ends_at AT TIME ZONE 'Asia/Bangkok')::date=business_date),
 ADD CONSTRAINT segment_has_work_time CHECK(break_min::bigint*60<EXTRACT(EPOCH FROM (ends_at-starts_at))),
 ADD CONSTRAINT segment_assignment CHECK(assignment IN ('Store','Live','Substitute')),
 -- Approval lives on schedule_day only, so the old flag can never contradict it.
 ADD CONSTRAINT segment_verified_unused CHECK(NOT verified),
 -- One person cannot overlap, in any branch. Touching shifts are fine: the range excludes its end.
 ADD CONSTRAINT segment_no_overlap EXCLUDE USING gist(
  company_id WITH =, employee_id WITH =, kind WITH =, tstzrange(starts_at,ends_at,'[)') WITH &&);
-- @statement
COMMENT ON COLUMN ps.schedule_segment.verified IS 'Unused since 0005. Read ps.schedule_day.review.';
-- @statement
COMMENT ON COLUMN ps.schedule_segment.version IS 'Unused since 0005. Read ps.schedule_day.version.';

-- ---------------------------------------------------------------- people needed per branch and date
-- @statement
CREATE TABLE ps.staffing_target (
 company_id uuid NOT NULL, branch_id uuid NOT NULL, business_date date NOT NULL,
 target_count integer NOT NULL CHECK(target_count BETWEEN 0 AND 99),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,branch_id,business_date),
 FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id),
 FOREIGN KEY(company_id,updated_by) REFERENCES ps.employee(company_id,id)
);

-- ---------------------------------------------------------------- history: before and after
-- @statement
ALTER TABLE ps.audit_event
 ALTER COLUMN id SET DEFAULT gen_random_uuid(),
 ADD COLUMN subject_employee_id uuid,
 ADD COLUMN branch_id uuid,
 ADD COLUMN business_date date,
 ADD COLUMN before_value text CHECK(length(before_value)<=2000),
 ADD COLUMN after_value text CHECK(length(after_value)<=2000),
 ADD CONSTRAINT audit_subject_fk FOREIGN KEY(company_id,subject_employee_id) REFERENCES ps.employee(company_id,id),
 ADD CONSTRAINT audit_branch_fk FOREIGN KEY(company_id,branch_id) REFERENCES ps.branch(company_id,id);
-- @statement
CREATE INDEX audit_by_time ON ps.audit_event(company_id,created_at DESC);

-- ---------------------------------------------------------------- values the app cannot forge
-- @statement
-- Sets author, version and review from the verified session, whatever the app sends.
CREATE FUNCTION ps.guard_schedule_day() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE a record;
BEGIN
 SELECT * INTO a FROM ps.actor_context();
 IF NOT FOUND OR a.company_id<>NEW.company_id OR a.app_role NOT IN ('ADMINISTRATOR','MANAGER') THEN
  RAISE EXCEPTION 'SCHEDULE_WRITE_DENIED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.company_id,NEW.employee_id,NEW.business_date,NEW.kind) IS DISTINCT FROM (OLD.company_id,OLD.employee_id,OLD.business_date,OLD.kind) THEN
   RAISE EXCEPTION 'SCHEDULE_KEY_IMMUTABLE' USING ERRCODE='check_violation';
  END IF;
  NEW.version:=OLD.version+1;
  IF NEW.review='VERIFIED' AND OLD.review='PENDING_REVIEW' THEN
   IF a.app_role<>'ADMINISTRATOR' OR a.employee_id=OLD.recorded_by THEN
    RAISE EXCEPTION 'VERIFY_DENIED' USING ERRCODE='insufficient_privilege';
   END IF;
   IF NEW.status<>OLD.status THEN RAISE EXCEPTION 'VERIFY_CANNOT_EDIT' USING ERRCODE='check_violation'; END IF;
   NEW.recorded_by:=OLD.recorded_by; NEW.recorded_at:=OLD.recorded_at;
   NEW.verified_by:=a.employee_id; NEW.verified_at:=now();
   RETURN NEW;
  END IF;
 ELSE
  NEW.version:=1;
 END IF;
 -- A new or edited record always goes back to review.
 NEW.recorded_by:=a.employee_id; NEW.recorded_at:=now();
 NEW.review:=CASE WHEN NEW.kind='ACTUAL' THEN 'PENDING_REVIEW' END;
 NEW.verified_by:=NULL; NEW.verified_at:=NULL;
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_schedule_day BEFORE INSERT OR UPDATE ON ps.schedule_day
 FOR EACH ROW EXECUTE FUNCTION ps.guard_schedule_day();
-- @statement
-- Approved hours cannot change underneath the approval, and closed branches take no shifts.
CREATE FUNCTION ps.guard_schedule_detail() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE r record;
BEGIN
 IF TG_OP='DELETE' THEN r:=OLD; ELSE r:=NEW; END IF;
 IF EXISTS(SELECT 1 FROM ps.schedule_day d WHERE (d.company_id,d.employee_id,d.business_date,d.kind)=(r.company_id,r.employee_id,r.business_date,r.kind) AND d.review='VERIFIED') THEN
  RAISE EXCEPTION 'DAY_ALREADY_VERIFIED' USING ERRCODE='check_violation';
 END IF;
 IF TG_TABLE_NAME='schedule_segment' AND TG_OP<>'DELETE' THEN
  IF EXISTS(SELECT 1 FROM ps.branch b WHERE (b.company_id,b.id)=(r.company_id,r.branch_id) AND b.active_to<r.business_date) THEN
   RAISE EXCEPTION 'BRANCH_CLOSED' USING ERRCODE='check_violation';
  END IF;
 END IF;
 RETURN r;
END $$;
-- @statement
CREATE TRIGGER guard_schedule_segment BEFORE INSERT OR UPDATE OR DELETE ON ps.schedule_segment
 FOR EACH ROW EXECUTE FUNCTION ps.guard_schedule_detail();
-- @statement
CREATE TRIGGER guard_schedule_leave BEFORE INSERT OR UPDATE OR DELETE ON ps.schedule_leave
 FOR EACH ROW EXECUTE FUNCTION ps.guard_schedule_detail();
-- @statement
-- Checked at COMMIT: working days have shifts, days off have none, leave has a leave row.
CREATE FUNCTION ps.check_schedule_day_complete() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE r record; day_status text; has_segment boolean; has_leave boolean;
BEGIN
 IF TG_OP='DELETE' THEN r:=OLD; ELSE r:=NEW; END IF;
 SELECT d.status INTO day_status FROM ps.schedule_day d
  WHERE (d.company_id,d.employee_id,d.business_date,d.kind)=(r.company_id,r.employee_id,r.business_date,r.kind);
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT s.id FROM ps.schedule_segment s
  WHERE (s.company_id,s.employee_id,s.business_date,s.kind)=(r.company_id,r.employee_id,r.business_date,r.kind)) INTO has_segment;
 SELECT EXISTS(SELECT l.leave_type FROM ps.schedule_leave l
  WHERE (l.company_id,l.employee_id,l.business_date,l.kind)=(r.company_id,r.employee_id,r.business_date,r.kind)) INTO has_leave;
 IF (day_status IN ('WD','HD','PT','OT','Transfer'))<>has_segment OR (day_status='LEAVE')<>has_leave THEN
  RAISE EXCEPTION 'SCHEDULE_DAY_INCOMPLETE' USING ERRCODE='check_violation';
 END IF;
 RETURN NULL;
END $$;
-- @statement
CREATE CONSTRAINT TRIGGER day_complete AFTER INSERT OR UPDATE ON ps.schedule_day
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ps.check_schedule_day_complete();
-- @statement
CREATE CONSTRAINT TRIGGER day_complete AFTER INSERT OR UPDATE OR DELETE ON ps.schedule_segment
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ps.check_schedule_day_complete();
-- @statement
CREATE CONSTRAINT TRIGGER day_complete AFTER INSERT OR UPDATE OR DELETE ON ps.schedule_leave
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ps.check_schedule_day_complete();
-- @statement
CREATE FUNCTION ps.guard_staffing_target() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE a record;
BEGIN
 SELECT * INTO a FROM ps.actor_context();
 IF NOT FOUND OR a.company_id<>NEW.company_id OR a.app_role NOT IN ('ADMINISTRATOR','MANAGER') THEN
  RAISE EXCEPTION 'SCHEDULE_WRITE_DENIED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF EXISTS(SELECT 1 FROM ps.branch b WHERE (b.company_id,b.id)=(NEW.company_id,NEW.branch_id) AND b.active_to<NEW.business_date) THEN
  RAISE EXCEPTION 'BRANCH_CLOSED' USING ERRCODE='check_violation';
 END IF;
 NEW.version:=CASE WHEN TG_OP='UPDATE' THEN OLD.version+1 ELSE 1 END;
 NEW.updated_by:=a.employee_id; NEW.updated_at:=now();
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_staffing_target BEFORE INSERT OR UPDATE ON ps.staffing_target
 FOR EACH ROW EXECUTE FUNCTION ps.guard_staffing_target();
-- @statement
REVOKE ALL ON FUNCTION ps.guard_schedule_day(),ps.guard_schedule_detail(),ps.check_schedule_day_complete(),ps.guard_staffing_target() FROM PUBLIC;

-- ---------------------------------------------------------------- row level security
-- @statement
ALTER TABLE ps.schedule_day ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.schedule_day FORCE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.schedule_leave ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.schedule_leave FORCE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.staffing_target ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps.staffing_target FORCE ROW LEVEL SECURITY;
-- @statement
REVOKE ALL ON ps.schedule_day,ps.schedule_leave,ps.staffing_target FROM PUBLIC;
-- @statement
CREATE POLICY schedule_day_read ON ps.schedule_day FOR SELECT TO ps_app_runtime
 USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
CREATE POLICY schedule_day_insert ON ps.schedule_day FOR INSERT TO ps_app_runtime WITH CHECK(ps.can_write_schedule(company_id));
-- @statement
CREATE POLICY schedule_day_update ON ps.schedule_day FOR UPDATE TO ps_app_runtime
 USING(ps.can_write_schedule(company_id)) WITH CHECK(ps.can_write_schedule(company_id));
-- @statement
-- Staff see only their own leave type and reason.
CREATE POLICY schedule_leave_read ON ps.schedule_leave FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=schedule_leave.company_id
  AND (a.employee_id=schedule_leave.employee_id OR a.app_role IN ('ADMINISTRATOR','MANAGER'))));
-- @statement
CREATE POLICY schedule_leave_insert ON ps.schedule_leave FOR INSERT TO ps_app_runtime WITH CHECK(ps.can_write_schedule(company_id));
-- @statement
CREATE POLICY schedule_leave_delete ON ps.schedule_leave FOR DELETE TO ps_app_runtime USING(ps.can_write_schedule(company_id));
-- @statement
CREATE POLICY schedule_segment_insert ON ps.schedule_segment FOR INSERT TO ps_app_runtime WITH CHECK(ps.can_write_schedule(company_id));
-- @statement
CREATE POLICY schedule_segment_delete ON ps.schedule_segment FOR DELETE TO ps_app_runtime USING(ps.can_write_schedule(company_id));
-- @statement
CREATE POLICY staffing_target_read ON ps.staffing_target FOR SELECT TO ps_app_runtime
 USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
CREATE POLICY staffing_target_insert ON ps.staffing_target FOR INSERT TO ps_app_runtime WITH CHECK(ps.can_write_schedule(company_id));
-- @statement
CREATE POLICY staffing_target_update ON ps.staffing_target FOR UPDATE TO ps_app_runtime
 USING(ps.can_write_schedule(company_id)) WITH CHECK(ps.can_write_schedule(company_id));
-- @statement
-- Schedule history only; other audit events stay closed. Staff see events about themselves.
CREATE POLICY schedule_audit_read ON ps.audit_event FOR SELECT TO ps_app_runtime
 USING(starts_with(event_type,'schedule.') AND EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=audit_event.company_id
  AND (a.employee_id=audit_event.subject_employee_id OR a.app_role IN ('ADMINISTRATOR','MANAGER'))));
-- @statement
CREATE POLICY schedule_audit_insert ON ps.audit_event FOR INSERT TO ps_app_runtime
 WITH CHECK(event_type IN ('schedule.plan.save','schedule.actual.save','schedule.actual.verify','schedule.target.set')
  AND ps.can_write_schedule(company_id)
  AND actor_employee_id=(SELECT a.employee_id FROM ps.actor_context() a));

-- ---------------------------------------------------------------- column grants: the least the app needs
-- @statement
GRANT SELECT ON ps.schedule_day,ps.schedule_leave,ps.staffing_target TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,employee_id,business_date,kind,status),UPDATE(status,review) ON ps.schedule_day TO ps_app_runtime;
-- @statement
GRANT INSERT,DELETE ON ps.schedule_leave TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,employee_id,branch_id,business_date,starts_at,ends_at,break_min,ot_min,kind,assignment),DELETE ON ps.schedule_segment TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,branch_id,business_date,target_count),UPDATE(target_count) ON ps.staffing_target TO ps_app_runtime;
-- @statement
GRANT SELECT(company_id,id,actor_employee_id,event_type,created_at,reason,subject_employee_id,branch_id,business_date,before_value,after_value),
 INSERT(company_id,actor_employee_id,event_type,reason,subject_employee_id,branch_id,business_date,before_value,after_value) ON ps.audit_event TO ps_app_runtime;
-- @statement
-- History is append-only and days are never deleted: no UPDATE or DELETE on audit_event, no DELETE on schedule_day.
COMMIT;
