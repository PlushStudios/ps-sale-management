-- DEV ONLY, for review. Promotions, earnings rules and closing, private requests, settings, and their history.
-- Adds to ps only. Drops no data, seeds nothing. Amounts are estimates for review, never a payment.
-- The app must do each change and its audit_event in one transaction.
BEGIN;

-- ---------------------------------------------------------------- what a manager has been given
-- @statement
CREATE TABLE ps.manager_delegation (
 company_id uuid NOT NULL REFERENCES ps.company(id),
 action text NOT NULL CHECK(action IN ('report.read','report.write','report.review','document.read','document.review','promotion.write','master.write','audit.read','export','earnings.export','performance.read')),
 enabled boolean NOT NULL, updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,action), FOREIGN KEY(company_id,updated_by) REFERENCES ps.employee(company_id,id)
);
-- @statement
-- Administrator: always. Manager: only while the action is switched on. Staff: never.
CREATE FUNCTION ps.may(request_company uuid,request_action text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$
 SELECT EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=request_company AND (a.app_role='ADMINISTRATOR'
  OR (a.app_role='MANAGER' AND EXISTS(SELECT 1 FROM ps.manager_delegation d WHERE d.company_id=a.company_id AND d.action=request_action AND d.enabled))))
$$;
-- @statement
CREATE FUNCTION ps.has_role(request_company uuid,VARIADIC roles text[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,ps
AS $$ SELECT EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=request_company AND a.app_role=ANY(roles)) $$;
-- @statement
-- As in 0006, and a report action switched off in Settings now stops a manager here too.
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
     AND NOT EXISTS(SELECT 1 FROM ps.manager_delegation d WHERE d.company_id=a.company_id AND d.action=request_action AND NOT d.enabled)
    WHEN 'STAFF' THEN request_action<>'report.review' AND (
      (request_action='report.read' AND x.assigned)
      OR EXISTS(SELECT 1 FROM ps.schedule_segment s
       WHERE (s.company_id,s.employee_id,s.branch_id,s.business_date)=(a.company_id,a.employee_id,request_branch,request_date)))
    ELSE false END)
$$;

-- ---------------------------------------------------------------- tables
-- @statement
CREATE TABLE ps.promotion (
 company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 80), type text NOT NULL CHECK(length(btrim(type)) BETWEEN 1 AND 60),
 detail text NOT NULL CHECK(length(btrim(detail)) BETWEEN 1 AND 200),
 branch_ids uuid[] NOT NULL CHECK(cardinality(branch_ids) BETWEEN 1 AND 200), starts_on date NOT NULL, ends_on date NOT NULL CHECK(ends_on>=starts_on),
 status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PENDING','APPROVED','REJECTED','ARCHIVED')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0), replaces uuid,
 created_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), decided_by uuid,
 PRIMARY KEY(company_id,id),
 FOREIGN KEY(company_id,replaces) REFERENCES ps.promotion(company_id,id),
 FOREIGN KEY(company_id,created_by) REFERENCES ps.employee(company_id,id), FOREIGN KEY(company_id,decided_by) REFERENCES ps.employee(company_id,id),
 CONSTRAINT promotion_decided CHECK(status='ARCHIVED' OR (status IN ('APPROVED','REJECTED'))=(decided_by IS NOT NULL)),
 CONSTRAINT promotion_no_self_approval CHECK(decided_by IS NULL OR decided_by<>created_by)
);
-- @statement
CREATE TABLE ps.earnings_rule (
 company_id uuid NOT NULL REFERENCES ps.company(id), id uuid NOT NULL DEFAULT gen_random_uuid(), version integer NOT NULL CHECK(version>0),
 month_start date NOT NULL CHECK(EXTRACT(day FROM month_start)=1),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND length(data::text)<=20000),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT now(), decided_by uuid, decided_at timestamptz,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,version),
 FOREIGN KEY(company_id,proposed_by) REFERENCES ps.employee(company_id,id), FOREIGN KEY(company_id,decided_by) REFERENCES ps.employee(company_id,id),
 CONSTRAINT rule_decided CHECK((status='PENDING')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT rule_no_self_approval CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
-- @statement
CREATE UNIQUE INDEX one_pending_rule ON ps.earnings_rule(company_id) WHERE status='PENDING';
-- @statement
CREATE TABLE ps.earnings_adjustment (
 company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), employee_id uuid NOT NULL,
 month_start date NOT NULL CHECK(EXTRACT(day FROM month_start)=1),
 amount_satang bigint NOT NULL CHECK(amount_satang<>0 AND abs(amount_satang)<=1000000000),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT now(), decided_by uuid, decided_at timestamptz,
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id),
 FOREIGN KEY(company_id,proposed_by) REFERENCES ps.employee(company_id,id), FOREIGN KEY(company_id,decided_by) REFERENCES ps.employee(company_id,id),
 CONSTRAINT adjustment_decided CHECK((status='PENDING')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT adjustment_no_self_approval CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
-- @statement
CREATE INDEX adjustment_by_month ON ps.earnings_adjustment(company_id,month_start,employee_id);
-- @statement
-- One closing per person and month: reviewed by one person, then approved and locked by another.
CREATE TABLE ps.earnings_statement (
 company_id uuid NOT NULL, employee_id uuid NOT NULL, month_start date NOT NULL CHECK(EXTRACT(day FROM month_start)=1),
 status text NOT NULL DEFAULT 'REVIEWED' CHECK(status IN ('REVIEWED','APPROVED')),
 figures jsonb NOT NULL CHECK(jsonb_typeof(figures)='object' AND length(figures::text)<=100000),
 fingerprint text NOT NULL CHECK(length(fingerprint) BETWEEN 1 AND 20000), adjustment_ids uuid[] NOT NULL DEFAULT '{}',
 reviewed_by uuid NOT NULL, reviewed_at timestamptz NOT NULL DEFAULT now(), approved_by uuid, approved_at timestamptz,
 PRIMARY KEY(company_id,employee_id,month_start), FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id),
 FOREIGN KEY(company_id,reviewed_by) REFERENCES ps.employee(company_id,id), FOREIGN KEY(company_id,approved_by) REFERENCES ps.employee(company_id,id),
 CONSTRAINT statement_approved CHECK((status='APPROVED')=(approved_by IS NOT NULL) AND (approved_by IS NULL)=(approved_at IS NULL)),
 CONSTRAINT statement_no_self_approval CHECK(approved_by IS NULL OR approved_by<>reviewed_by)
);
-- @statement
CREATE TABLE ps.private_request (
 company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), employee_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('WORK','PAY','LEAVE','CONFIDENTIAL')), message text NOT NULL CHECK(length(btrim(message)) BETWEEN 1 AND 1000),
 status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','DONE','REJECTED')), reply text NOT NULL DEFAULT '' CHECK(length(reply)<=500),
 requested_at timestamptz NOT NULL DEFAULT now(), decided_by uuid, decided_at timestamptz,
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,employee_id) REFERENCES ps.employee(company_id,id),
 FOREIGN KEY(company_id,decided_by) REFERENCES ps.employee(company_id,id),
 CONSTRAINT request_decided CHECK((status='OPEN')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT request_no_self_answer CHECK(decided_by IS NULL OR decided_by<>employee_id)
);
-- @statement
CREATE INDEX request_by_time ON ps.private_request(company_id,requested_at DESC);
-- @statement
CREATE TABLE ps.app_feedback (
 company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), message text NOT NULL CHECK(length(btrim(message)) BETWEEN 1 AND 1000),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,updated_by) REFERENCES ps.employee(company_id,id)
);
-- @statement
CREATE TABLE ps.export_log (
 company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('overview','promotions','earnings','performance','exports')), format text NOT NULL CHECK(format IN ('csv','xlsx')),
 scope text NOT NULL CHECK(length(scope)<=100), row_count integer NOT NULL CHECK(row_count>=0),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,updated_by) REFERENCES ps.employee(company_id,id)
);
-- @statement
CREATE TABLE ps.product_mapping (
 company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('exact','size2','nameColor')),
 match_key text NOT NULL CHECK(length(btrim(match_key)) BETWEEN 1 AND 100), collection_id text NOT NULL CHECK(length(btrim(collection_id)) BETWEEN 1 AND 60),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,updated_by) REFERENCES ps.employee(company_id,id)
);
-- @statement
CREATE UNIQUE INDEX one_active_mapping ON ps.product_mapping(company_id,kind,match_key) WHERE active;
-- @statement
CREATE TABLE ps.option_item (
 company_id uuid NOT NULL, list text NOT NULL CHECK(list IN ('tags','promotionTypes')), name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 60),
 active boolean NOT NULL DEFAULT true, position integer GENERATED ALWAYS AS IDENTITY, updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,list,name), FOREIGN KEY(company_id,updated_by) REFERENCES ps.employee(company_id,id)
);
-- @statement
-- Position in the fixed document order. Position 0 (Daily Sale) is always required, so it is never stored.
CREATE TABLE ps.report_document_rule (
 company_id uuid NOT NULL, position integer NOT NULL CHECK(position BETWEEN 1 AND 5), required boolean NOT NULL,
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,position), FOREIGN KEY(company_id,updated_by) REFERENCES ps.employee(company_id,id)
);

-- ---------------------------------------------------------------- values the app cannot forge
-- @statement
CREATE FUNCTION ps.stamp_author() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
BEGIN
 SELECT a.employee_id INTO NEW.updated_by FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 IF NEW.updated_by IS NULL THEN RAISE EXCEPTION 'WRITE_DENIED' USING ERRCODE='insufficient_privilege'; END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER stamp_author BEFORE INSERT OR UPDATE ON ps.manager_delegation FOR EACH ROW EXECUTE FUNCTION ps.stamp_author();
-- @statement
CREATE TRIGGER stamp_author BEFORE INSERT ON ps.app_feedback FOR EACH ROW EXECUTE FUNCTION ps.stamp_author();
-- @statement
CREATE TRIGGER stamp_author BEFORE INSERT ON ps.export_log FOR EACH ROW EXECUTE FUNCTION ps.stamp_author();
-- @statement
CREATE TRIGGER stamp_author BEFORE INSERT OR UPDATE ON ps.product_mapping FOR EACH ROW EXECUTE FUNCTION ps.stamp_author();
-- @statement
CREATE TRIGGER stamp_author BEFORE INSERT OR UPDATE ON ps.option_item FOR EACH ROW EXECUTE FUNCTION ps.stamp_author();
-- @statement
CREATE TRIGGER stamp_author BEFORE INSERT OR UPDATE ON ps.report_document_rule FOR EACH ROW EXECUTE FUNCTION ps.stamp_author();
-- @statement
CREATE FUNCTION ps.guard_promotion() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid; same boolean; admin boolean:=ps.has_role(NEW.company_id,'ADMINISTRATOR');
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 IF me IS NULL OR NOT ps.may(NEW.company_id,'promotion.write') THEN RAISE EXCEPTION 'PROMOTION_DENIED' USING ERRCODE='insufficient_privilege'; END IF;
 IF (SELECT count(DISTINCT b.id) FROM ps.branch b WHERE b.company_id=NEW.company_id AND b.id=ANY(NEW.branch_ids))<>cardinality(NEW.branch_ids) THEN
  RAISE EXCEPTION 'PROMOTION_BRANCH' USING ERRCODE='check_violation';
 END IF;
 NEW.updated_at:=now();
 IF TG_OP='INSERT' THEN
  IF NEW.replaces IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ps.promotion p WHERE (p.company_id,p.id)=(NEW.company_id,NEW.replaces) AND p.status='APPROVED') THEN
   RAISE EXCEPTION 'PROMOTION_REPLACES' USING ERRCODE='check_violation';
  END IF;
  NEW.status:='DRAFT'; NEW.version:=1; NEW.created_by:=me; NEW.decided_by:=NULL;
  RETURN NEW;
 END IF;
 IF (NEW.company_id,NEW.id,NEW.replaces) IS DISTINCT FROM (OLD.company_id,OLD.id,OLD.replaces) THEN RAISE EXCEPTION 'PROMOTION_KEY' USING ERRCODE='check_violation'; END IF;
 same:=(NEW.name,NEW.type,NEW.detail,NEW.branch_ids,NEW.starts_on,NEW.ends_on) IS NOT DISTINCT FROM (OLD.name,OLD.type,OLD.detail,OLD.branch_ids,OLD.starts_on,OLD.ends_on);
 NEW.version:=OLD.version+1; NEW.created_by:=OLD.created_by; NEW.decided_by:=OLD.decided_by;
 IF OLD.status IN ('DRAFT','REJECTED') AND NEW.status='DRAFT' THEN NEW.created_by:=me; NEW.decided_by:=NULL; RETURN NEW; END IF;
 -- Outside a draft only the status moves, one step at a time.
 IF NOT same THEN RAISE EXCEPTION 'PROMOTION_LOCKED' USING ERRCODE='check_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='PENDING' THEN RETURN NEW; END IF;
 IF OLD.status='PENDING' AND NEW.status IN ('APPROVED','REJECTED') THEN
  IF NOT admin OR OLD.created_by=me THEN RAISE EXCEPTION 'SELF_APPROVAL' USING ERRCODE='insufficient_privilege'; END IF;
  NEW.decided_by:=me; RETURN NEW;
 END IF;
 IF OLD.status<>'ARCHIVED' AND NEW.status='ARCHIVED' THEN
  IF OLD.status='APPROVED' AND NOT admin THEN RAISE EXCEPTION 'PROMOTION_DENIED' USING ERRCODE='insufficient_privilege'; END IF;
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'PROMOTION_STATUS' USING ERRCODE='check_violation';
END $$;
-- @statement
CREATE TRIGGER guard_promotion BEFORE INSERT OR UPDATE ON ps.promotion FOR EACH ROW EXECUTE FUNCTION ps.guard_promotion();
-- @statement
CREATE FUNCTION ps.guard_earnings_rule() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid;
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 IF TG_OP='INSERT' THEN
  IF me IS NULL OR NOT ps.may(NEW.company_id,'master.write') THEN RAISE EXCEPTION 'RULE_DENIED' USING ERRCODE='insufficient_privilege'; END IF;
  SELECT coalesce(max(r.version),0)+1 INTO NEW.version FROM ps.earnings_rule r WHERE r.company_id=NEW.company_id;
  NEW.status:='PENDING'; NEW.proposed_by:=me; NEW.proposed_at:=now(); NEW.decided_by:=NULL; NEW.decided_at:=NULL;
  RETURN NEW;
 END IF;
 IF me IS NULL OR OLD.proposed_by=me OR NOT ps.has_role(NEW.company_id,'ADMINISTRATOR') THEN RAISE EXCEPTION 'SELF_APPROVAL' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.status<>'PENDING' OR NEW.status NOT IN ('APPROVED','REJECTED')
  OR (NEW.company_id,NEW.id,NEW.version,NEW.month_start,NEW.data,NEW.reason,NEW.proposed_by,NEW.proposed_at) IS DISTINCT FROM (OLD.company_id,OLD.id,OLD.version,OLD.month_start,OLD.data,OLD.reason,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'RULE_LOCKED' USING ERRCODE='check_violation';
 END IF;
 IF NEW.status='APPROVED' AND EXISTS(SELECT 1 FROM ps.earnings_statement s WHERE s.company_id=NEW.company_id AND s.status='APPROVED' AND s.month_start>=NEW.month_start) THEN
  RAISE EXCEPTION 'PERIOD_LOCKED' USING ERRCODE='check_violation';
 END IF;
 NEW.decided_by:=me; NEW.decided_at:=now();
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_earnings_rule BEFORE INSERT OR UPDATE ON ps.earnings_rule FOR EACH ROW EXECUTE FUNCTION ps.guard_earnings_rule();
-- @statement
CREATE FUNCTION ps.guard_earnings_adjustment() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid;
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 IF TG_OP='INSERT' THEN
  IF me IS NULL OR NOT ps.has_role(NEW.company_id,'ADMINISTRATOR','MANAGER') THEN RAISE EXCEPTION 'ADJUSTMENT_DENIED' USING ERRCODE='insufficient_privilege'; END IF;
  NEW.status:='PENDING'; NEW.proposed_by:=me; NEW.proposed_at:=now(); NEW.decided_by:=NULL; NEW.decided_at:=NULL;
  RETURN NEW;
 END IF;
 IF me IS NULL OR OLD.proposed_by=me OR NOT ps.has_role(NEW.company_id,'ADMINISTRATOR') THEN RAISE EXCEPTION 'SELF_APPROVAL' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.status<>'PENDING' OR NEW.status NOT IN ('APPROVED','REJECTED')
  OR (NEW.company_id,NEW.id,NEW.employee_id,NEW.month_start,NEW.amount_satang,NEW.reason,NEW.proposed_by,NEW.proposed_at) IS DISTINCT FROM (OLD.company_id,OLD.id,OLD.employee_id,OLD.month_start,OLD.amount_satang,OLD.reason,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'ADJUSTMENT_LOCKED' USING ERRCODE='check_violation';
 END IF;
 NEW.decided_by:=me; NEW.decided_at:=now();
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_earnings_adjustment BEFORE INSERT OR UPDATE ON ps.earnings_adjustment FOR EACH ROW EXECUTE FUNCTION ps.guard_earnings_adjustment();
-- @statement
CREATE FUNCTION ps.guard_earnings_statement() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid;
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 IF me IS NULL OR NOT ps.has_role(NEW.company_id,'ADMINISTRATOR','MANAGER') THEN RAISE EXCEPTION 'STATEMENT_DENIED' USING ERRCODE='insufficient_privilege'; END IF;
 IF (NEW.month_start+interval '1 month')::date>(now() AT TIME ZONE 'Asia/Bangkok')::date THEN RAISE EXCEPTION 'MONTH_OPEN' USING ERRCODE='check_violation'; END IF;
 -- The adjustments that were counted must be exactly the ones approved now, and none may be waiting.
 IF ARRAY(SELECT x FROM unnest(NEW.adjustment_ids) x ORDER BY x) IS DISTINCT FROM
   ARRAY(SELECT j.id FROM ps.earnings_adjustment j WHERE (j.company_id,j.employee_id,j.month_start)=(NEW.company_id,NEW.employee_id,NEW.month_start) AND j.status='APPROVED' ORDER BY j.id) THEN
  RAISE EXCEPTION 'STATEMENT_STALE' USING ERRCODE='check_violation';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.status='APPROVED' OR (NEW.company_id,NEW.employee_id,NEW.month_start) IS DISTINCT FROM (OLD.company_id,OLD.employee_id,OLD.month_start) THEN
   RAISE EXCEPTION 'STATEMENT_LOCKED' USING ERRCODE='check_violation';
  END IF;
  IF NEW.status='APPROVED' THEN
   IF OLD.reviewed_by=me OR NOT ps.has_role(NEW.company_id,'ADMINISTRATOR') THEN RAISE EXCEPTION 'SELF_APPROVAL' USING ERRCODE='insufficient_privilege'; END IF;
   IF (NEW.figures,NEW.fingerprint,NEW.adjustment_ids) IS DISTINCT FROM (OLD.figures,OLD.fingerprint,OLD.adjustment_ids) THEN RAISE EXCEPTION 'STATEMENT_LOCKED' USING ERRCODE='check_violation'; END IF;
   NEW.reviewed_by:=OLD.reviewed_by; NEW.reviewed_at:=OLD.reviewed_at; NEW.approved_by:=me; NEW.approved_at:=now();
   RETURN NEW;
  END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM ps.earnings_adjustment j WHERE (j.company_id,j.employee_id,j.month_start)=(NEW.company_id,NEW.employee_id,NEW.month_start) AND j.status='PENDING') THEN
  RAISE EXCEPTION 'ADJUSTMENT_PENDING' USING ERRCODE='check_violation';
 END IF;
 NEW.status:='REVIEWED'; NEW.reviewed_by:=me; NEW.reviewed_at:=now(); NEW.approved_by:=NULL; NEW.approved_at:=NULL;
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_earnings_statement BEFORE INSERT OR UPDATE ON ps.earnings_statement FOR EACH ROW EXECUTE FUNCTION ps.guard_earnings_statement();
-- @statement
CREATE FUNCTION ps.guard_private_request() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,ps
AS $$
DECLARE me uuid;
BEGIN
 SELECT a.employee_id INTO me FROM ps.actor_context() a WHERE a.company_id=NEW.company_id;
 IF me IS NULL THEN RAISE EXCEPTION 'REQUEST_DENIED' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='INSERT' THEN
  NEW.employee_id:=me; NEW.status:='OPEN'; NEW.reply:=''; NEW.requested_at:=now(); NEW.decided_by:=NULL; NEW.decided_at:=NULL;
  RETURN NEW;
 END IF;
 IF OLD.employee_id=me OR NOT (ps.has_role(NEW.company_id,'ADMINISTRATOR') OR (OLD.kind<>'CONFIDENTIAL' AND ps.has_role(NEW.company_id,'MANAGER'))) THEN
  RAISE EXCEPTION 'REQUEST_DENIED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF OLD.status<>'OPEN' OR NEW.status NOT IN ('DONE','REJECTED') OR btrim(NEW.reply)=''
  OR (NEW.company_id,NEW.id,NEW.employee_id,NEW.kind,NEW.message,NEW.requested_at) IS DISTINCT FROM (OLD.company_id,OLD.id,OLD.employee_id,OLD.kind,OLD.message,OLD.requested_at) THEN
  RAISE EXCEPTION 'REQUEST_LOCKED' USING ERRCODE='check_violation';
 END IF;
 NEW.decided_by:=me; NEW.decided_at:=now();
 RETURN NEW;
END $$;
-- @statement
CREATE TRIGGER guard_private_request BEFORE INSERT OR UPDATE ON ps.private_request FOR EACH ROW EXECUTE FUNCTION ps.guard_private_request();
-- @statement
REVOKE ALL ON FUNCTION ps.may(uuid,text),ps.has_role(uuid,text[]),ps.stamp_author(),ps.guard_promotion(),ps.guard_earnings_rule(),ps.guard_earnings_adjustment(),ps.guard_earnings_statement(),ps.guard_private_request() FROM PUBLIC;
-- @statement
GRANT EXECUTE ON FUNCTION ps.may(uuid,text),ps.has_role(uuid,text[]) TO ps_app_runtime;

-- ---------------------------------------------------------------- row level security
-- @statement
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['manager_delegation','promotion','earnings_rule','earnings_adjustment','earnings_statement','private_request','app_feedback','export_log','product_mapping','option_item','report_document_rule'] LOOP
  EXECUTE format('ALTER TABLE ps.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE ps.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON ps.%I FROM PUBLIC',t);
 END LOOP;
END $$;
-- @statement
CREATE POLICY delegation_read ON ps.manager_delegation FOR SELECT TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR','MANAGER'));
-- @statement
CREATE POLICY delegation_insert ON ps.manager_delegation FOR INSERT TO ps_app_runtime WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR'));
-- @statement
CREATE POLICY delegation_update ON ps.manager_delegation FOR UPDATE TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR')) WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR'));
-- @statement
CREATE POLICY promotion_read ON ps.promotion FOR SELECT TO ps_app_runtime
 USING(ps.has_role(company_id,'ADMINISTRATOR','MANAGER') OR (status='APPROVED' AND ps.has_role(company_id,'STAFF')));
-- @statement
CREATE POLICY promotion_insert ON ps.promotion FOR INSERT TO ps_app_runtime WITH CHECK(ps.may(company_id,'promotion.write'));
-- @statement
CREATE POLICY promotion_update ON ps.promotion FOR UPDATE TO ps_app_runtime USING(ps.may(company_id,'promotion.write')) WITH CHECK(ps.may(company_id,'promotion.write'));
-- @statement
CREATE POLICY rule_read ON ps.earnings_rule FOR SELECT TO ps_app_runtime
 USING(ps.has_role(company_id,'ADMINISTRATOR','MANAGER') OR (status='APPROVED' AND ps.has_role(company_id,'STAFF')));
-- @statement
CREATE POLICY rule_insert ON ps.earnings_rule FOR INSERT TO ps_app_runtime WITH CHECK(ps.may(company_id,'master.write'));
-- @statement
CREATE POLICY rule_update ON ps.earnings_rule FOR UPDATE TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR')) WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR'));
-- @statement
-- Earnings: the person concerned, a manager or an administrator. Never a colleague.
CREATE POLICY adjustment_read ON ps.earnings_adjustment FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=earnings_adjustment.company_id AND (a.employee_id=earnings_adjustment.employee_id OR a.app_role IN ('ADMINISTRATOR','MANAGER'))));
-- @statement
CREATE POLICY adjustment_insert ON ps.earnings_adjustment FOR INSERT TO ps_app_runtime WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR','MANAGER'));
-- @statement
CREATE POLICY adjustment_update ON ps.earnings_adjustment FOR UPDATE TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR')) WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR'));
-- @statement
CREATE POLICY statement_read ON ps.earnings_statement FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=earnings_statement.company_id AND (a.employee_id=earnings_statement.employee_id OR a.app_role IN ('ADMINISTRATOR','MANAGER'))));
-- @statement
CREATE POLICY statement_insert ON ps.earnings_statement FOR INSERT TO ps_app_runtime WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR','MANAGER'));
-- @statement
CREATE POLICY statement_update ON ps.earnings_statement FOR UPDATE TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR','MANAGER')) WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR','MANAGER'));
-- @statement
-- Confidential requests: the sender and administrators only.
CREATE POLICY request_read ON ps.private_request FOR SELECT TO ps_app_runtime
 USING(EXISTS(SELECT 1 FROM ps.actor_context() a WHERE a.company_id=private_request.company_id
  AND (a.employee_id=private_request.employee_id OR a.app_role='ADMINISTRATOR' OR (a.app_role='MANAGER' AND private_request.kind<>'CONFIDENTIAL'))));
-- @statement
CREATE POLICY request_insert ON ps.private_request FOR INSERT TO ps_app_runtime WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR','MANAGER','STAFF'));
-- @statement
CREATE POLICY request_update ON ps.private_request FOR UPDATE TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR','MANAGER')) WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR','MANAGER'));
-- @statement
CREATE POLICY feedback_read ON ps.app_feedback FOR SELECT TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR'));
-- @statement
CREATE POLICY feedback_insert ON ps.app_feedback FOR INSERT TO ps_app_runtime WITH CHECK(ps.has_role(company_id,'ADMINISTRATOR','MANAGER','STAFF'));
-- @statement
CREATE POLICY export_read ON ps.export_log FOR SELECT TO ps_app_runtime USING(ps.may(company_id,'export'));
-- @statement
CREATE POLICY export_insert ON ps.export_log FOR INSERT TO ps_app_runtime WITH CHECK(ps.may(company_id,CASE WHEN kind IN ('earnings','performance') THEN 'earnings.export' ELSE 'export' END));
-- @statement
CREATE POLICY mapping_read ON ps.product_mapping FOR SELECT TO ps_app_runtime USING(ps.has_role(company_id,'ADMINISTRATOR','MANAGER'));
-- @statement
CREATE POLICY mapping_insert ON ps.product_mapping FOR INSERT TO ps_app_runtime WITH CHECK(ps.may(company_id,'master.write'));
-- @statement
CREATE POLICY mapping_update ON ps.product_mapping FOR UPDATE TO ps_app_runtime USING(ps.may(company_id,'master.write')) WITH CHECK(ps.may(company_id,'master.write'));
-- @statement
CREATE POLICY option_read ON ps.option_item FOR SELECT TO ps_app_runtime USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
CREATE POLICY option_insert ON ps.option_item FOR INSERT TO ps_app_runtime WITH CHECK(ps.may(company_id,'master.write'));
-- @statement
CREATE POLICY option_update ON ps.option_item FOR UPDATE TO ps_app_runtime USING(ps.may(company_id,'master.write')) WITH CHECK(ps.may(company_id,'master.write'));
-- @statement
CREATE POLICY document_rule_read ON ps.report_document_rule FOR SELECT TO ps_app_runtime USING(company_id IN (SELECT a.company_id FROM ps.actor_context() a));
-- @statement
CREATE POLICY document_rule_insert ON ps.report_document_rule FOR INSERT TO ps_app_runtime WITH CHECK(ps.may(company_id,'master.write'));
-- @statement
CREATE POLICY document_rule_update ON ps.report_document_rule FOR UPDATE TO ps_app_runtime USING(ps.may(company_id,'master.write')) WITH CHECK(ps.may(company_id,'master.write'));

-- ---------------------------------------------------------------- history
-- @statement
ALTER TABLE ps.audit_event ADD COLUMN label text CHECK(length(label)<=300);
-- @statement
CREATE POLICY operations_audit_read ON ps.audit_event FOR SELECT TO ps_app_runtime
 USING(split_part(event_type,'.',1) IN ('promotion','earnings','approval','settings','access') AND ps.may(company_id,'audit.read'));
-- @statement
CREATE POLICY operations_audit_insert ON ps.audit_event FOR INSERT TO ps_app_runtime
 WITH CHECK(actor_employee_id=(SELECT a.employee_id FROM ps.actor_context() a) AND CASE
  WHEN event_type IN ('promotion.create','promotion.revise','promotion.edit','promotion.submit','promotion.archive') THEN ps.may(company_id,'promotion.write')
  WHEN event_type IN ('earnings.review','earnings.adjust') THEN ps.has_role(company_id,'ADMINISTRATOR','MANAGER')
  WHEN event_type IN ('earnings.approve','approval.approve','approval.reject','access.grant','access.revoke') THEN ps.has_role(company_id,'ADMINISTRATOR')
  WHEN event_type IN ('settings.list.add','settings.list.on','settings.list.off','settings.document','settings.mapping.add','settings.mapping.remove','settings.rule.propose') THEN ps.may(company_id,'master.write')
  ELSE false END);

-- ---------------------------------------------------------------- column grants: the least the app needs
-- @statement
GRANT SELECT(label),INSERT(label) ON ps.audit_event TO ps_app_runtime;
-- @statement
GRANT SELECT ON ps.manager_delegation,ps.promotion,ps.earnings_rule,ps.earnings_adjustment,ps.earnings_statement,ps.private_request,ps.app_feedback,ps.export_log,ps.product_mapping,ps.option_item,ps.report_document_rule TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,action,enabled),UPDATE(enabled) ON ps.manager_delegation TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,name,type,detail,branch_ids,starts_on,ends_on,replaces),UPDATE(name,type,detail,branch_ids,starts_on,ends_on,status) ON ps.promotion TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,month_start,data,reason),UPDATE(status) ON ps.earnings_rule TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,employee_id,month_start,amount_satang,reason),UPDATE(status) ON ps.earnings_adjustment TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,employee_id,month_start,figures,fingerprint,adjustment_ids),UPDATE(status,figures,fingerprint,adjustment_ids) ON ps.earnings_statement TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,kind,message),UPDATE(status,reply) ON ps.private_request TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,message) ON ps.app_feedback TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,kind,format,scope,row_count) ON ps.export_log TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,kind,match_key,collection_id),UPDATE(active) ON ps.product_mapping TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,list,name,active),UPDATE(active) ON ps.option_item TO ps_app_runtime;
-- @statement
GRANT INSERT(company_id,position,required),UPDATE(required) ON ps.report_document_rule TO ps_app_runtime;
-- @statement
-- Nothing here can be deleted by the app: no DELETE anywhere.
COMMIT;
