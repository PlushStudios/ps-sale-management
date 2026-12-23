# Foundation.3 — auth and private workspace verification
2026-12-23 Asia/Bangkok | Design baseline V2.17.8

## Executed local checks
- Installed/pinned open-source Better Auth 1.7.31, pg 8.23.1, TypeScript and Node 24 types, with npm lockfile. No paid service or cloud auth enabled.
- npm run check: TypeScript strict noEmit succeeded; runtime module imports succeeded; 41/41 local tests passed (21 prior + 11 identity/account guards + 3 actual Better Auth provider tests + 6 private-query transaction tests).
- npm audit (all dependencies): zero reported vulnerabilities at check time. Not a complete security audit or guarantee; dependencies and runtime must be checked before deployment.
- Actual Better Auth via its memory adapter, HTTPS test origin, ephemeral random secrets, synthetic accounts only:
  - Server-side account creation, username/password sign-in, incorrect password denied, self-signup denied, hash rather than plaintext in credential store, logout.
  - One-time password-reset token captured in memory, re-use rejected, previous password and session rejected after reset, new password works. No email or real credential delivery.
  - TOTP enrollment with verification, subsequent password-only sign-in yields challenge and no session, valid TOTP succeeds. No trusted-device bypass in test.
- Separate server identity boundary rejects missing, revoked/stale/expired, unknown, disabled or mismatched principal, demands password change when marked, and requires actual MFA assurance for Manager/Administrator. It ignores client role headers. This contract is tested with fake trusted-provider/repository port, **not yet wired to Better Auth**.
- Account policy requires recent re-auth, same company, target role, all assigned branches plus matching per-branch/action grants; denies self-management and unknown action. No actual account mutation route.
- Private read adapter uses read-only transaction, rejects privileged/owner DB login, switches to NOLOGIN restricted role, parameterizes transaction-local subject, checks current identity context, allows fixed roster and workspace queries only, bounds result/range and rolls back on error. Tested with structural mock of pg pool; not yet connected to Neon via driver. No connection secret issued.
- Local readiness server remains closed for protected endpoints. No frontend or live login deployed.

## Executed Neon PostgreSQL check
- Existing Free project, development-v2.17.8 only: migration 0003_private_workspace.review.sql applied in a 12-statement transaction. Added private workspace_task and earnings_estimate (estimate-only, not payroll). Each has forced RLS, read-only grants and own/management tenant-scoped policies.
- Actual SQL test 0003_workspace_db_test.sql passed in one rollback block: Staff own tasks/estimates only; direct peer ID lookup returns nothing; switching subject returns only new subject data; Manager views company tasks/estimates; Admin views company estimates; cross-company isolation; no direct Staff or Manager update; clearing subject denies access. Synthetic rows rolled back.
- Readback: 16 tables, 16 forced RLS, 8 read policies; companies=0, principals=0, tasks=0, estimates=0. Main not targeted. All three migrations have been tested only in DEV; no actual business data.

## Open gates and decisions
- Self-managed Better Auth is the existing STACK candidate, chosen for in-memory verification because username, password reset and TOTP are supported by plugins. See https://better-auth.com/docs/plugins/username, https://better-auth.com/docs/plugins/2fa, https://better-auth.com/docs/plugins/admin and https://better-auth.com/docs/reference/security. Do not expose unrestricted provider admin or security endpoints.
- Candidate DEV settings: 15-character minimum password, 15-minute reset token, 8-hour max session, 10-minute freshness rule; provisional pending O02 and real recovery/run-time benchmark. Better Auth default scrypt, not custom crypto; no weaker substitute. MFA enrollment alone is not trusted proof of a challenge. Need a verified per-session assurance mechanism and server-enforced privileged MFA, revoke sessions on account/scope/password change, forced credential change and secure initial admin bootstrap, account-level rate limit verification and independent recovery. No production fallback or demo role picker.
- Need generated provider schema/migrations in separate auth schema, credential repository isolation, least-privileged service login, actual driver integration, secure reset delivery and endpoint allowlist, account lifecycle orchestration/audit, and end-to-end permission/security tests. No payroll calculation policy, automatic OT pay, Manager direct database write or production close approved.
- Preserve user-approved Prototype V2.17.8 unchanged. No paid upgrade or deployment.
