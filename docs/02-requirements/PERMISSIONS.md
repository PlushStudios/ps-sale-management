# Authorization matrix — V2.17.8

This is the **logical policy**, not proof of backend security. Internal roles proposed stable enum `ADMINISTRATOR`, `MANAGER`, `STAFF`; existing Prototype values Owner/Manager/Admin map to these, never treat legacy Admin as highest. Company ID fixed from authenticated session. Scope checks at API & data query; no trust in client role selector, branch/employee IDs or filters. Deny default. Manager's cross-company work/pay review rights are confirmed **within Plush Studios**; other granular admin capabilities may be delegated/revoked. Staff cannot escalate through email, URL, export, cache or alternate route. Owner authority = Administrator; protected independent complaint workflow.

Legend: **R** read, **W** create/update permitted subset, **A** approve, **S** own/assigned scope, **D** explicit delegation (role + action + data), **—** denied. All mutations audited; no self approval for governed records (use another authorized person or escalation; single-admin exceptional policy TBD, not automatic bypass). Archived/disabled account denied. Validity/effective time for assignments. Public branch status = authenticated company users only, not internet.

| ID | Capability / fields | Administrator | Manager | Staff |
|---|---|---|---|---|
| P01 | Company/branch/channel aggregate dashboard | R | R | R aggregate only |
| P02 | Individual Sales Performance incl contribution metrics | R/export | R if delegated performance; export D | — (own earnings, not peer sales) |
| P03 | Products + published promotions visible | R/W/A | R, W proposal D | R published |
| P04 | Sales data ingestion/ZORT sync status errors | R, manage authorized retry | R, retry D | aggregate freshness/status only |
| P05 | Branch report status incl missing docs | R all | R all | R all status only |
| P06 | Branch daily report draft & submit traffic, notes, nationalities | R/W | R/W D scope | R/W assigned business scope |
| P07 | Confidential file preview/download & reconciliation detail | R audited | R assigned D | R only assigned/scope necessary for own branch report; no other branch file |
| P08 | Initial upload and add omitted doc | W | W D | W assigned branch/date, no overwrite |
| P09 | Post-submit corrections & Other Documents | A W, audit | A traffic, document acknowledgement/confirm within scope | request W only, no self-approval |
| P10 | Team Calendar actual assignment across branches and person, operational status, hours, OT duration | R all | R all | R all, read-only |
| P11 | Planned/actual schedule, staffing targets & reason changes | W/A | W, review/notify admin | own leave/time correction requests; no staff edit others |
| P12 | Actual-hours verification | A | review/submit corrections | own status only; team operational actual status may appear |
| P13 | Fairness and nonpublic review detail | R | — | — |
| P14 | Sensitive leave/absence reason | R necessary | R need-to-know scoped | own only; not team schedule |
| P15 | My Workspace / personal schedule, task status, own earnings & incentives | R every employee | R every employee for review | R own only |
| P16 | Named employee earnings/export of compensation | R/export | R for review; export D separate | own read only; no export |
| P17 | Edit estimated earnings with reason; confirm reviewed monthly close | W/A as highest scope | W and confirm reviewed after validation | request correction own; no editing amounts |
| P18 | Publish KPI/rules/incentive (policy change) | A/W | create/distribute/propose W D | R own published progress |
| P19 | Final payroll approval/lock/HR export/pay planning | A/export | review confirmation only; export D if explicitly authorized | own status R |
| P20 | Post-close adjustment request | W/A independent (reopen review/new adjustment) | W propose; no direct reopen/overwrite | W own request |
| P21 | Create Manager / top-level roles, assign/delegate permissions | W | — | — |
| P22 | Create/activate/reset Staff / revocation | W | W assigned Staff D; no escalation/new Manager | own password change/reset request only |
| P23 | View original password, raw secret or reset token | — | — | — |
| P24 | Master data CRUD/archive | W/A | W D for approved types/fields | R allowed reference; own country/notes in report only |
| P25 | Audit history | R relevant detail; independent complaints | R relevant action & own scopes | own personal history, public branch status, branch report action within scope; no cross-peer audit reason |
| P26 | Export XLSX/CSV/print & export history | R/W permitted data, audit | D per dataset/fields; scoped history | — |
| P27 | Personal private work/pay correction request | R/A | R assigned and necessary | W/R own |
| P28 | Independent confidential complaint (not ordinary adjustment) | R designated administrator; separate conflict workflow TBD | no unless independent explicit policy agreed | W/R own |
| P29 | Settings/system health | R/W allowed, secret value never exposed | R D non-secret sync/quota | own preferences; public status only |
| P30 | Account private data/employee profile | R necessary; no plaintext password | R necessary review/admin scope | own only |
| P31 | Integration credential/OAuth grant rotation | admin-controlled separate secure flow, audit metadata only | D if explicit administrator approval, no raw secret view | — |

## Sensitive boundaries and edge cases
- Staff roster is operational coordination: names, branch, time, work status, normal/OT duration and assignment. No notes explaining health/private issues, pay values, pay review history or private requests of another user. Absence display can show generic unavailable/leave to peers; detailed reasons private. Staff schedules and tasks still own in workspace, links may open team schedule filtered to own. Manager and Admin see personal details only as necessary. Read-only staff team roster does not authorize editing/export.
- Manager's ability to **view and correct individual compensation** is separate from authority to change company commission rules, authorize payment, or export. No automatic escalation of export/config permissions when pay review granted.
- Manager reviewed close is not final payment. Administrator approval and legal/accounting validation, then lock and export. User who created/changed rule must not self approve; use independent authorized role or agreed governance. Do not implement unilateral reopening by Manager; adjustments preserve history.
- All branch missing-document statuses authenticated only, no confidential numbers/files in broadcast alerts. Branch report shared editing initially, Manager validates later changes. Staff access inferred from real branch assignment/approved exception plus recorded business date, not simply arbitrary dropdown. Privilege revocation immediately changes server results.
- IDs stable, username/display name not authorization. Role switching is demo only removed in production. Each API validates session/tenant, subject/object/action, field selection and permission effective dates. Scoped bulk exports and chart detail checked independently. RLS must not expose other company/employee records from query or download. No frontend dataset embedding named earnings and then hiding UI.
- Staff own personal requests cannot be read by other Staff. Do not expose non-operational personal identifiers, salary, health, banking details in team directory. Do not use staff profile data beyond purpose. File/exports request verifies each resource. Soft archive preserves audit but revoked accounts cannot log in.
- Explicit authorizations and reason for overrides, time and actor. Default reject unknown scope, stale approvals/versions, no self approval. For role changes invalidate sessions/cache; audit and re-auth for sensitive actions.
