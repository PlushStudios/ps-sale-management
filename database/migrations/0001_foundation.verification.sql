-- Read-only checks; this is a DEV migration test, not a production apply.
SELECT count(*) AS table_count
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='ps' AND c.relkind='r';

SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='ps' AND c.relkind='r' ORDER BY c.relname;

SELECT tablename,policyname FROM pg_policies WHERE schemaname='ps';

SELECT table_name,privilege_type,grantee
FROM information_schema.table_privileges
WHERE table_schema='ps' AND grantee='PUBLIC';

SELECT count(*) AS tenant_fks
FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace
WHERE n.nspname='ps' AND c.contype='f';
