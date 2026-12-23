-- TEST BRANCH ONLY (Neon schedule-v1-test). Run once after report_demo.sql and 0007.
-- The same synthetic settings, example rule and promotions the in-memory demo starts with. Not real rates or targets.
DO $seed$
DECLARE
 c uuid := 'd0000000-0000-4000-8000-000000000001';
 b uuid[] := ARRAY['d0000000-0000-4000-8000-000000000011','d0000000-0000-4000-8000-000000000012','d0000000-0000-4000-8000-000000000013','d0000000-0000-4000-8000-000000000014']::uuid[];
 first_day date := date_trunc('month',now() AT TIME ZONE 'Asia/Bangkok')::date;
 next_month date := (first_day+interval '1 month')::date;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ps.company WHERE id=c AND name='DEMO') OR (SELECT count(*) FROM ps.company)<>1 THEN RAISE EXCEPTION 'Demo seed not found: wrong branch'; END IF;
 IF EXISTS(SELECT 1 FROM ps.manager_delegation) OR EXISTS(SELECT 1 FROM ps.earnings_rule) THEN RAISE EXCEPTION 'Settings already exist: seed not applied'; END IF;

 PERFORM set_config('ps.auth_subject','demo-admin',true);
 INSERT INTO ps.manager_delegation(company_id,action,enabled)
  SELECT c,x.action,x.enabled FROM (VALUES('report.read',true),('report.write',true),('report.review',true),('document.read',true),('document.review',true),('promotion.write',true),
   ('master.write',true),('audit.read',false),('export',false),('earnings.export',false),('performance.read',false)) x(action,enabled);
 INSERT INTO ps.option_item(company_id,list,name) SELECT c,'tags',x.name FROM unnest(ARRAY['ฝนตกหนัก','อากาศร้อน','กรุ๊ปทัวร์','งาน Event','ลูกค้าน้อย','ลูกค้าเยอะ','สินค้าขาดไซซ์','ลูกค้าสนใจโปรโมชั่น','ปัจจัยจากห้าง','อื่น ๆ']) WITH ORDINALITY x(name,n) ORDER BY x.n;
 INSERT INTO ps.option_item(company_id,list,name) SELECT c,'promotionTypes',x.name FROM unnest(ARRAY['Percentage','Fixed price','Bundle','BOGO']) WITH ORDINALITY x(name,n) ORDER BY x.n;
 INSERT INTO ps.report_document_rule(company_id,position,required) SELECT c,i,false FROM generate_series(1,5) i;
 INSERT INTO ps.product_mapping(company_id,kind,match_key,collection_id) VALUES(c,'size2','SHO-S-DEMO-PLAIN-BLK-**','UT'),(c,'exact','ACC-DEMO-01','ACC');

 -- Proposed by the manager and approved by the administrator, through the same guards as the app.
 PERFORM set_config('ps.auth_subject','demo-manager',true);
 INSERT INTO ps.earnings_rule(company_id,month_start,reason,data) VALUES(c,'2020-01-01','กติกาตัวอย่าง ไม่ใช่อัตราจริง',jsonb_build_object(
  'standardMin',480,
  'daily','[{"threshold":3000000,"reward":20000},{"threshold":4500000,"reward":30000},{"threshold":6000000,"reward":50000}]'::jsonb,
  'monthly','[{"threshold":80000000,"reward":200000},{"threshold":120000000,"reward":400000}]'::jsonb,'monthlyMode','highest',
  'incentive','{"collection":"FW26","goalQty":100,"cashSatang":150000,"reward":"รองเท้า 1 คู่"}'::jsonb,
  'targets',jsonb_build_object(b[1],180000000,b[2],140000000,b[3],130000000,b[4],80000000)));
 INSERT INTO ps.promotion(company_id,name,type,detail,branch_ids,starts_on,ends_on) VALUES
  (c,'40%','Percentage','Collection A / Model X',b[1:1],first_day,next_month-1),
  (c,'Bundle Set','Bundle','Collection B',b[2:2],first_day,next_month-1),
  (c,'BOGO','BOGO','Model Y',b[3:3],next_month,next_month+13);
 UPDATE ps.promotion SET status='PENDING' WHERE company_id=c;
 PERFORM set_config('ps.auth_subject','demo-admin',true);
 UPDATE ps.earnings_rule SET status='APPROVED' WHERE company_id=c;
 UPDATE ps.promotion SET status='APPROVED' WHERE company_id=c;
 -- Only needed to propose the example rule above.
 UPDATE ps.manager_delegation SET enabled=false WHERE company_id=c AND action='master.write';
END
$seed$;
