# PS Sale Management — STEP 07.04–07.12 execution checkpoint
23 December 2026 (Asia/Bangkok) | Foundation.4 | Design baseline V2.17.8

## Verified progress
- Verified via GitHub API: PR #1 merged into feature/starter-v2.6, commit e240c6f (short SHA). Main not merged in that operation.
- GitHub connected; private repository and push permission verified. Created feature/application-foundation-v2.17.8 from e240c6f. Implementation is tracked in draft PR #2; no merge to main or deployment. Neon Free project ps-sale-management (AWS Singapore, PostgreSQL 17) created with user approval. Development branch development-v2.17.8 contains migrations 0001–0004; main remains without application schema. No paid upgrade.
- Existing offline V2.17.8 UI remains unchanged. This overlay is a partial domain/backend foundation, **not** the working full app and **not** a replacement for the approved prototype. React/Tailwind build, managed auth, actual data integration and final app UI remain pending.
- Node 24 local TypeScript checks now use pinned Better Auth and pg packages; strict typecheck and 41 local tests passed; npm audit reports zero known vulnerabilities. React build and deployment target benchmark still pending. No dependency on public CDNs.
- Local readiness API binds loopback, fails closed for all business endpoints, blocks production start; no actual login or credentials. User authorized narrow real source staging in isolated DEV schema ps_import; no runtime read access; no published app facts.

| Step | Current status | Evidence / blocker |
|---|---|---|
| 07.04 Application Foundation | Partial local | TypeScript modules, dependency-free local readiness endpoint and test command. GitHub development branch created; React build/runtime benchmark pending. |
| 07.05 Neon | Initial DEV passed | Free project and test DB created; migrations 0001–0004 applied, 16 app tables + 1 isolated staging table, forced RLS; full schema still pending. |
| 07.06 Login & permissions | Partial local | Actual Better Auth username login/reset/TOTP passed with in-memory fixtures; trusted session/account policy and read adapter tests passed; no live account, linked auth schema, actual provider-to-DB session proof, write orchestration or e2e. |
| 07.07 Core modules | Partial local | KPI/traffic/mix, sample estimate-only commission/tiers, verified hours/OT/split cap, SKU collection mapping, reconciliation. Private workspace and estimate schema + scoped reads tested. UI/forms, actual workflow writes, promotion and pay approval, exports pending. |
| 07.08 ZORT | Partial local | Read-only ZORT connector retrieved daily report and warehouse amounts, 4 warehouse mappings and top 50 exact SKU matches, staged privately; order details, production sync, scheduler and accounting rules pending. |
| 07.09 Drive/OCR | Partial local | Required-document and quota, reconciliation calculations. No OAuth/Uploader, Tesseract.js or Thai OCR implemented. |
| 07.10 Automation | Partial local | Bangkok time planning and 15-minute dedupe key. No cron, queue, notification delivery/DB persistence. Configurable window and approvals pending. |
| 07.11 Testing | Partial local | 41 local tests and strict typecheck, plus three actual PostgreSQL rollback suites passed; see [Neon verification](../07-testing/NEON_DEV_TEST_RESULTS.md) and [Auth/Workspace verification](../07-testing/AUTH_WORKSPACE_TEST_RESULTS.md). Not production security certification. |
| 07.12 Private deployment & UAT | Blocked | No deployment, account plan/quotas/identity/recovery/pay policy and integration gates not resolved. |

## Decisions / limitations
- Existing design not revised. No new visual layout, role changes or real salary/payout calculations.
- Draft uses integer satang and a sample floor-to-satang residual shown separately; exact rounding, minimum thresholds, VAT/returns, standard hours, stacked tiers and final payroll approval still require O04–O08/O14 decisions. Split-shift total > standard requires review; no automatic payroll action.
- Authorization policy is partial and must receive validated actor/session, effective branch assignments and data-specific grants from backend. Test functions alone cannot prove real row-security policies, MFA, audit, privilege revocation or per-record file and export access.
- DEV RLS foundation is read-only with NOLOGIN runtime role; actual auth context from a trusted server remains missing. Full schema, immutable history, mutations, per-field privacy and effective revocation must be completed. Never run against production.
- ZORT normalized fact contract is not actual API field schema; equal version conflicting hash rejected, incomplete batches rejected; database transaction/watermark not yet implemented.
- Approved daily 09:00 and month-end 23:59 Bangkok, reminder 13:00 next day every 15 min. Proposed 00:15 month recheck not enabled. Scheduler is pure planning, no running job.
- Current official references: Neon plans https://neon.com/docs/introduction/plans (verify account capacity), Workers Free CPU per HTTP/cron 10ms https://developers.cloudflare.com/workers/platform/limits/ (must benchmark before selecting), OAuth External Testing refresh token 7 days for Drive scope https://developers.google.com/identity/protocols/oauth2. Docs checked; actual accounts not verified. No paid service enabled.
- Preserve the existing master docs in private Git; no production deploy before approval. Do not share this archive publicly. No real keys or accounts in this bundle.

## Resume
1. GitHub and Neon connected. User confirmed Free Singapore project; created and tested isolated development database. Preserve main and free-only constraint.
2. Review draft PR for the isolated development branch; inspect actual framework/environment and Free plan gates. Keep master docs intact and no merge to main.
3. Resolve P0 open issues at relevant stage as documented. Build React UI and link Better Auth to verified session assurance and isolated DB; complete reviewed migrations and verified test cases using synthetic data before real accounts, source data, payroll or deployment.
4. Update this progress document and test evidence in future PRs, retain prior baseline.

## Foundation.4 import evidence
[Private source staging checkpoint](../07-testing/PRIVATE_IMPORT_CHECKPOINT.md): 641 isolated staging records, no published app data or runtime credential, no real business figures or employee records committed. Actual staged records must remain unavailable to the app until permission and data review gates are met.
