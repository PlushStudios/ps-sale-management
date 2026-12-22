# Deployment, costs, recovery and actual step gates

Current stage only documentation, no external changes. Proposed private app hosted with Cloudflare candidate, Neon PostgreSQL, private Drive; no Vercel or paid service chosen in this step. Confirm terms and capability before commitments.

## Step-by-step gate
1. 07.03.3: review MD-1, create private docs feature branch from inspected scaffold, upload only reviewed Markdown, compare diff, commit, approve. No secrets. Keep original starter branch and main unchanged until reviewed. 
2. 07.04: runnable local foundation with synthetic data, package manifest/lockfile, typed routes, private auth design, tests/build and CI. Verify runtime/host fit, no real upload/deploy.
3. 07.05: create/configure company-owned Neon project/dev branch; exact schema, role policy and migrations reviewed. Test database credentials in secret store only; dev synthetic data; no staging/prod assumptions. Verify Free plan before creating paid resource.
4. 07.06: implement invite-only accounts username/password/MFA/verification, actual stable account bindings and RBAC/RLS; reset and revoke, scope tests. No production login until tests.
5. 07.07: implement responsive screens all requirements and business engines with approved rule configurations and synthetic fixtures; close/adjustment accuracy UAT; no payment. No price/commission examples promoted to active rules.
6. 07.08: verify ZORT entitlement/field mapping, small test read-only sync, Drive OAuth dev → verified company access, private file flow, client OCR, scheduler, storage quota and retry; no writeback. 
7. 07.09: security/integration/physical device/performance/accessibility tests, quota measurements, incident/backup restore, accounting/HR/privacy review. Fix blockers before next step.
8. 07.10: private staging (auth enforced, no data embedded in build), then authorized company production after Administrator signs off; gradual pilot/store(s), structured feedback, no public release. Confirm service budgets/limits and company ownership, deployment url not data security boundary.
9. Procedure rollback: abort incomplete migrations/sync, previous app build, validated reversible schema migration or recovery from approved restore point with data reconciliation; rotate secrets if leak. Do not drop DB or delete Drive evidence to roll back. Notify affected roles, hold disputed review, preserve logs.

## Cost / capacity gate (no paid plan without Administrator)
| Resource | Verify actual plan/limit before deployment | Management approach |
|---|---|---|
| Neon | available free storage, compute, branching, connections, transfer, backups/retention, commercial plan terms | normalized data + aggregate index, scale-to-zero if supported, monitor size/compute/lag, synthetic separate development, warn before approaching quota |
| Cloudflare | Workers/Pages Functions Free request/CPU/memory/cron/subrequest/file upload/size, auth crypto/runtime and DB compatibility, commercial terms | bounded batched jobs, chunk uploads, no server OCR heavy CPU, private auth and tests. If secure hash runtime doesn't fit, pick approved free alternative instead of degrading security |
| Google Drive | company account storage aggregate, limit/usage query, OAuth consent/refresh and scope; 3GB threshold | warning ≤3GB with status/actor, dedup; no auto-delete. Admin storage review, secure retention and backup; no auto-upgrade |
| ZORT | company's current plan includes API? access credentials and read scope, rate/update filter/history fields | incremental cache and bounded batch, retry, no writeback; halt if entitlement extra cost |
| GitHub | private plan availability, actions minutes/storage, enforced branch protection/secret security features/collaborators, existing 2FA | private repo, least privilege, reviewed PRs and local CI/scan where features unavailable, actual limits checked; not assume paid scanning/protection |
| OCR | Tesseract.js image processing device capability, Thai/English worker/model license and bundle | self-host assets, local OCR/manual verified extraction, avoid paid Cloud OCR and AI inference; detect unsupported PDF |
| Export/backups | storage, bandwidth, independent restore possibility, file size/runtime limits | scoped exports, generation memory limits, encryption and separate retention; no backups in Git |

Do not present THB 0 as guarantee. Provider limits and commercial eligibility change; real account meters and workload needed. Measure sample records/day, items/order, staff/stores, docs/day bytes, retention, dashboard daily opens, sync changes/pages, reminder cadence, expected peak concurrency. Estimate bytes/day and monthly growth with compression/dedup; record usage headroom and failure behaviors. Proposed alerts on approaching quota (thresholds except Drive TBD); no automatic billing activation, chargeable egress/payment features, paid upgrades. 
Official docs consulted 2026-12-22: Cloudflare Workers https://developers.cloudflare.com/workers/platform/limits/ and https://developers.cloudflare.com/workers/platform/pricing/; Neon plans https://neon.com/docs/introduction/plans. Verify again in company account and current terms before deploy.

## Operational readiness
- Separate dev/staging/prod, company-owned logins, recovery codes protected, MFA, test with synthetic data. Production credentials in secret store/env only, not chat/Git. Restricted DB migration role and app role, no public Drive object, revoke access on offboarding.
- Audit dashboards (last successful source run & coverage, failed retry, reconciliation queues, notification backlog, storage/quota, close/lock) and sanitized incident alerts. 
- Backup and restore: approved schedule and RPO/RTO pending, consistent snapshot + file manifest checksums/versions, encrypted independent storage controlled by company with least privileges; test isolated restore/point-in-time capability and quota. Keep credentials and backups out of Git; do not assume same Drive folder is independent backup; no automatic deletion.
- UAT first on synthetic then scoped real stores only after security and privacy controls; compare actual accountant-approved ZORT daily sales and slips, manager confirmations and Admin final payroll approval. Check date cutoff and late adjustments after lock. Record sign-off. No actual payroll payment/HR integration in phase 1.
