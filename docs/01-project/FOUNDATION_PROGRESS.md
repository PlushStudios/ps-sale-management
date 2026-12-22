# PS Sale Management — STEP 07.04–07.12 execution checkpoint
23 December 2026 (Asia/Bangkok) | Foundation.1 | Design baseline V2.17.8

## Verified progress
- Verified via GitHub API: PR #1 merged into feature/starter-v2.6, commit e240c6f (short SHA). Main not merged in that operation.
- GitHub connected; private repository and push permission verified. Created feature/application-foundation-v2.17.8 from e240c6f. This checkpoint is the proposed first implementation commit; no merge to main or deployment. Neon company organization Free verified; zero projects at inspection. Waiting for project selection/creation confirmation.
- Existing offline V2.17.8 UI remains unchanged. This overlay is a partial domain/backend foundation, **not** the working full app and **not** a replacement for the approved prototype. React/Tailwind build, managed auth, actual data integration and final app UI remain pending.
- Node 24 type stripping allows deterministic local TypeScript tests without downloading dependencies. Type-checker/build/lint not run. No dependency on public CDNs. Do not use this as a final runtime selection.
- Local readiness API binds loopback, fails closed for all business endpoints, blocks production start; no actual login, no real company data or credentials.

| Step | Current status | Evidence / blocker |
|---|---|---|
| 07.04 Application Foundation | Partial local | TypeScript modules, dependency-free local readiness endpoint and test command. GitHub development branch created; React build/runtime benchmark pending. |
| 07.05 Neon | Draft | SQL review draft with tenant FKs, unique constraints, fail-closed RLS; no postgres run, no full schema, no migrations applied. |
| 07.06 Login & permissions | Partial local | Authorization function and privacy projection tests; effective grants, auth provider, password resets, MFA, sessions, revocation, DB scope and e2e NOT implemented. |
| 07.07 Core modules | Partial local | KPI/traffic/mix, sample estimate-only commission/tiers, verified hours/OT/split cap, SKU collection mapping, reconciliation. UI/forms/actual persistence, promotion and pay workflows, exports, approval gates pending. |
| 07.08 ZORT | Partial local | Non-destructive staged-sync contract and synthetic tests. No real API endpoint mapping/entitlement/credential/sync; no data imported. |
| 07.09 Drive/OCR | Partial local | Required-document and quota, reconciliation calculations. No OAuth/Uploader, Tesseract.js or Thai OCR implemented. |
| 07.10 Automation | Partial local | Bangkok time planning and 15-minute dedupe key. No cron, queue, notification delivery/DB persistence. Configurable window and approvals pending. |
| 07.11 Testing | Partial local | Node unit/HTTP checks (see TEST_RESULTS.txt); does not certify production security. |
| 07.12 Private deployment & UAT | Blocked | No deployment, account plan/quotas/identity/recovery/pay policy and integration gates not resolved. |

## Decisions / limitations
- Existing design not revised. No new visual layout, role changes or real salary/payout calculations.
- Draft uses integer satang and a sample floor-to-satang residual shown separately; exact rounding, minimum thresholds, VAT/returns, standard hours, stacked tiers and final payroll approval still require O04–O08/O14 decisions. Split-shift total > standard requires review; no automatic payroll action.
- Authorization policy is partial and must receive validated actor/session, effective branch assignments and data-specific grants from backend. Test functions alone cannot prove real row-security policies, MFA, audit, privilege revocation or per-record file and export access.
- RLS draft is deny-all, not a usable application schema. PostgreSQL syntax/constraints, time-overlap, immutable history and non-owner runtime roles must be reviewed/tested on DEV. Never run against production.
- ZORT normalized fact contract is not actual API field schema; equal version conflicting hash rejected, incomplete batches rejected; database transaction/watermark not yet implemented.
- Approved daily 09:00 and month-end 23:59 Bangkok, reminder 13:00 next day every 15 min. Proposed 00:15 month recheck not enabled. Scheduler is pure planning, no running job.
- Current official references: Neon plans https://neon.com/docs/introduction/plans (verify account capacity), Workers Free CPU per HTTP/cron 10ms https://developers.cloudflare.com/workers/platform/limits/ (must benchmark before selecting), OAuth External Testing refresh token 7 days for Drive scope https://developers.google.com/identity/protocols/oauth2. Docs checked; actual accounts not verified. No paid service enabled.
- Preserve the existing master docs in private Git; no production deploy before approval. Do not share this archive publicly. No real keys or accounts in this bundle.

## Resume
1. GitHub and Neon organization connected. User confirms Free Singapore project creation; inspect plan/limits, migrate only isolated development database. Scope approvals to required repository/project.
2. Review draft PR for the isolated development branch; inspect actual framework/environment and Free plan gates. Keep master docs intact and no merge to main.
3. Resolve P0 open issues at relevant stage as documented. Build React UI and managed login, complete reviewed migrations and verified test cases using synthetic data before real accounts, source data, payroll or deployment.
4. Update this progress document and test evidence in future PRs, retain prior baseline.
