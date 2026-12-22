-- DEV-only isolated private import staging, not published app facts.
-- No auth credentials, customer PII, raw receipts, private absence reasons, or wage approval.
-- Existing app runtime has no usage on this separate schema; all staging rows force RLS.
BEGIN;
-- @statement
CREATE SCHEMA ps_import;
-- @statement
REVOKE ALL ON SCHEMA ps_import FROM PUBLIC,ps_app_runtime;
-- @statement
CREATE TABLE ps_import.source_record (
 kind text NOT NULL CHECK(kind IN ('WAREHOUSE_MAP','DAILY_SALES_REPORT','DAILY_WAREHOUSE_AMOUNT','PRODUCT_SKU','MONTHLY_TARGET','TARGET_RULE_REVIEW','PLANNED_SHIFT_REVIEW','PROMOTION_MEMO_REVIEW','IMPORT_COVERAGE')),
 source_key text NOT NULL CHECK(length(source_key) BETWEEN 1 AND 300),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 source_ref text NOT NULL CHECK(length(source_ref) BETWEEN 1 AND 400),
 imported_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(kind,source_key)
);
-- @statement
ALTER TABLE ps_import.source_record ENABLE ROW LEVEL SECURITY;
-- @statement
ALTER TABLE ps_import.source_record FORCE ROW LEVEL SECURITY;
-- @statement
REVOKE ALL ON ps_import.source_record FROM PUBLIC,ps_app_runtime;
-- @statement
COMMIT;
