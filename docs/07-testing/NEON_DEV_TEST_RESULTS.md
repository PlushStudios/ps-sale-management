# Neon development verification — 2026-12-23 (Asia/Bangkok)

Authorized test infrastructure only; not a production readiness certificate.
- Project: ps-sale-management; organization plan Free, AWS Singapore, PostgreSQL 17; 0.25 CU fixed size with default idle suspension.
- Database: ps_sale_management, isolated branch development-v2.17.8.
- No paid upgrade, production deployment, live accounts, ZORT or Drive data. No credentials stored in Git.
- Migration 0001 ran as 48 SQL statements in one transaction on DEV; 11 tables, 11 forced RLS, no permissive policies at that stage, 15 FKs.
- Migration 0002 ran as 29 SQL statements in one transaction on DEV; 14 tables total, 14 forced RLS, six read-only policies; ps_app_runtime is NOLOGIN/NOBYPASSRLS. Owner role is for migrations, never runtime.

## Test evidence
- 0001_foundation_db_test.sql passed on actual PostgreSQL: duplicate branch-day report, cross-tenant branch FK, negative traffic, duplicate source order, invalid break/OT, fail-closed read and unauthorized insert. Temporary test role and data rolled back.
- 0002_access_db_test.sql passed on actual PostgreSQL: missing identity denied; Staff team roster, schedule and report status across company; report details assigned branch only; notifications own; raw sales, principal and private reason denied; mutation denied; read-only helper rejects write action; Manager assigned branch plus active delegation; Admin company-only; disabled identity denied; cross-company isolation.
- Readback: companies=0, principals=0, reports=0, orders=0; role is NOLOGIN/NOBYPASSRLS. Main branch readback: application_schema_exists=false.
- Local npm run check: 21/21 tests passed, runtime module loading passed. No static typecheck, React build, live login or endpoint integration test.
- Tests only verify the scenarios above, not all access controls or complete schema. RLS trusts ps.auth_subject supplied exclusively by a future trusted authenticated server. No login role for clients was created. A direct connection with ability to set this context must never be issued to the client. Free-text assignment must be operational only; private reasons must be separate. Manager revocation must be effective immediately, with audited transactional account/scope changes and session invalidation.
- Managed login not enabled pending username/password, restricted provisioning, reset and privileged MFA compatibility. No weakening of requirements; auth provider, runtime service connection, full workspace/earnings, branch rules and secure mutations remain pending.

## Gate
Do not run in main or expose development API to internet. Review full schema and end-to-end permissions, MFA, recovery, audit, backup/restore, integrations, and free-tier limits before any actual business data or private UAT. No assumption that future operation costs zero.
