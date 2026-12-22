# UX/UI specification — V2.17.8

Reference: offline HTML V2.17.8 and confirmed revisions. Visual source: Plush Studios supplied white logotype and CI; use company-authorized assets only. Existing starter tokens are old placeholders, do not override approved visual direction with unrelated theme. Design intent warm neutral white/cream, dark charcoal header/sidebar, gold trim, semantic teal/blue, green success, amber pending, red discrepancy, violet reward; sample palette in prototype + existing token CSS to reconcile before shipping. Check contrast and legibility, use icon+label (never color alone). Desktop sidebar and mobile bottom tabs, simple Thai copy, English SKU/collection and approved terms. Every action must work; no decorative filler or duplicate buttons/sections.

## Navigation
| Desktop order | Administrator / Manager | Staff |
|---|---|---|
| 1 | ภาพรวม | ภาพรวม |
| 2 | รายงานประจำวัน | รายงานประจำวัน |
| 3 | ตารางงาน | ตารางงาน |
| 4 | โปรโมชั่น | My Workspace · รายได้และรางวัล |
| 5 | รายได้และรางวัล | โปรโมชั่น |
| 6 | ศูนย์ดำเนินการ | การแจ้งเตือน |
| 7 | ตั้งค่า | ตั้งค่า |
Staff mobile: Overview, Report, Schedule, My Workspace, More (Promotion/Notifications/Settings). Manager/Admin mobile: Overview, Report, Schedule, Action Center, More (others). Keep route IDs stable; no unnecessary extra tab. Staff default landing My Workspace; manager/admin overview. Protected navigation redirects unauthenticated to Login; no sales until API authorizes.

## Overview (SAL-01–07)
- Top date range calendar, branch select All/one, channel select, scoped download same row, freshness/coverage status and data as-of. Range default and presets TBD; enforce max 90 days server. Single-select dropdown rather than tick marks for overview; promotions may select multiple branches where needed.
- Balanced KPI grid as SAL-03. Small MoM/YoY when meaningful; missing base = N/A. Use label for Net Sales source and policy; target scale and actual target completion percent. No Quick Actions (already tabs).
- Section layout responsive: sales trend; branch target scales and branch sales donut; Sales Mix by Collection beside Sales Mix by Product; Top 5 product row desktop (avoid excessive vertical scrolling); customer & traffic with independent branch/all selector matching denominators; Peak Shopping Hours + Mo–Su; payment mix; promotion performance; quality/cancel analysis and completeness. User can reorder/hide authorized sections. Top 5 selected dimension QTY or Net Sales; no fictitious product images. Donut title/legend below or beside per width, not overlap. Mode QTY = count + share; Net Sales = amount + share. Collection and product reconcile using same source/scope. Expand analysis uses concise charts, scales, labels not text-heavy.
- Nationality donut count + share, purchaser count, coverage and Other/Unknown; low sample note (threshold configurable); traffic conversion under matched measure. No decorative world map unless meaningful, separate unnecessary Customer mix removed. 
- Sales quality expand: cancelled-rate by branch individually gauged (not percentages summing to 100; denominator total orders per branch); channel filter, reasons left + cancelled product right; show unknown/missing, actual order count + percent; trend if timestamps sufficient. Note cancellations/late changes within selected period. Do not confuse cancelled value with net discounts/refunds.

## Daily Store Report (REP-01–07)
1. Branch & Date panel with download right in same row (if allowed); current status/deadline.
2. Document status across stores visible to all roles (status only cross-branch). Document wizard 6 labeled categories in agreed order. Progress step, preview, upload/camera, Back/Next, Skip if conditional no payment or optional; required cannot be silently skipped. Cash Deposit actual deposit date and sales date both. Other Documents separate free-text reason field and add/late-edit approval. Upload audit display.
3. Document Verification compact summary: expected vs reported/verified actual vs Difference vs Status; itemized grouped method below if needed, not 8 long columns mobile. No unnecessary “Zort 9.00” caption; freshness elsewhere. Matched/Discrepancy/N/A/Pending/Verified text and color. If expected missing, never show apparent zero difference. Show loss/gain sign consistently; reconcile deposits separately.
4. Traffic/customer counts on separate rows, 0 vs blank; search all countries, country left count input right, add/reorder/remove, unknown/other; show validation. Daily Store Notes free text/quick tags, optional. 
5. Review & Submit confirmation, success with actor/date, status updates, append activity history compact. After submit add missing doc or request edit, not direct overwrite; manager approval state visible.
Admin/Manager edit authorized requirements/status, staff actions scoped. No separate sales verification tab. Status overdue awareness for all roles, no cross-branch private documents.

## Work Schedule (SCH-01–05)
- Same filters for all: branch/all, employee/all, Day/Week/Month/Range, calendar; date navigation, download in same filter row if permitted. All-team grid by day and branch shows **names only** (plus absence group; no unnecessary shift details). Select person -> planned detail incl time/branch/status, normal/OT, break/assignment. Staff can open team details read-only; self request correction. Manager/Administrator edit with reason, confirmation, audit/owner notification. Staff can view all operational schedule, no other's confidential reason.
- Tabs Calendar, Actual Hours, OT, Assignment; Administrator also Fairness. Staffing donut + branch counts/targets + unique person count separately; staffing goals editable authorized. Day display week Monday. Month grid 7 columns desktop, mobile adapt; no text overlap; range navigation preserves scope.
- Actual Hours: summary normal/OT/recorded/pending; compact groups by date, expand details; planned vs actual, branch segments, statuses and "view/edit" per permission. Unrecorded is blank/dash, not 0. OT: only OT records, totals + role/read-only detail. Assignment: planned vs verified actual, work type (Store/Live/Substitute/etc), split branch segments. Fairness only Administrator: opportunity charts normal work days/weekends, OT, high-sales days; data should be from validated schedule plus documented attribution/eligibility, not demo static figures; no employee fault score. If missing data N/A. 
- Who's Working Today PROPOSED as Calendar option, current shift planned/actual label, no new tab or claim of real-time presence until HR. 
- Color labels WD/HD/OFF/OT/Transfer/Live etc; status codes configurable; Staff sees operational unavailable/leave as needed, private reasons excluded.

## Promotions (MD-03)
- month and branch dropdown All/one/multi if applicable, status and search model/SKU/collection; clear valid dates and conditions/results; all roles can see published promotions. Manager/Administrator management in Settings (create/version/approve, effective scope, no public edits). Avoid duplicated promotions inside My Workspace. Filter-based download when authorized.

## Earnings & Rewards (PAY-01–07)
- Manager/Administrator: header Earnings & Rewards + month calendar, branch, individual/all dropdown. Download inline with date filter; single grouped menu includes earnings/performance/history Excel/CSV, PDF/Print when permitted. No separate Export History block. Total additional earnings, breakdown daily/monthly/incentive/OT and small comparable MoM; staff count relevant. Individual filter -> My Workspace review for employee (schedule/actual status, tasks, private work correction, rewards and earnings), edit reason/review close button roles and confirm. Lock/reopen via adjustment request, owner planned payment. All-staff contribution chart and details only authorized; responsive chart/legend, point-in-time scope. If no data show N/A; don't show example awards as others' achievement.
- Staff: My Workspace + earnings same page. Greeting own, today shift and weekly schedule, Tasks before pay. Own month selector and earnings breakdown with estimates/status, MoM when comparable. Daily fixed target, monthly tiers, special reward progress & remaining, only published own rules; cash vs noncash separate. No peer names/amounts, no active promotions duplicated, no export. Open calendar shortcut defaults own schedule, team Calendar available separately.
- No interactive edit of another person's data for Staff. Confirmation of Manager review is not actual payment. Post-close adjustment requires reason and owner approval; show review date, actor and decision.

## Action Center / Settings (OPS-01–03)
- Role-scope approval list and tasks. All roles see branch missing-status; no raw financial details in alert. Administrator sees Manager roster/close changes, sync failure and approvals. Manager sees scoped tasks/requests/errors. Staff own tasks and private requests. Distinguish fiscal close/approval and notifications.
- Management Center only authorized functions: Branch, Channel, Employee, Account, Role, Product+Collection, Promotion, KPI/Target, Commission Rules, Incentive, Nationality, Document Requirements, Work Schedule Settings/Assignment, Payment Method, Notification, Dashboard Settings, Remark tags, Import/Export, Configuration History, Security/System Health/ZORT Sync; icons all distinctive. Staff personal dashboard settings/feedback and More links only. Dropdown add/edit/archive; preview+confirm; audit and status; no reset of other user's password in Staff view.

## Cross-screen standards
- Prefer dropdowns over dense tickmarks. Same date scope/filter+download rail, mobile wraps; date/time localized timezone, ISO data storage. Do not reset unrelated filters unexpectedly; when switching role/employee reset private state and requests, clear cached results.
- Forms: loading, retry, error, draft vs submitted vs verified/approved, N/A vs zero, empty states, conflict message, save confirmation and feedback. Clear who/time updated. After submit only approved corrections. Limited text, no redundant quick actions.
- Desktop target width tested e.g. 1280/1440 pixels and 390/360 mobile; tablet and orientation; keyboard/visible focus + screen reader names, text contrast, chart text and numbers legible, touch targets and mobile file/camera permission. Test Thai + long SKU/branch, 90-day and many roster entries, no unintended clipping; mobile table cards with labels or intentional local scrolling. Test iOS Safari, Chrome Android, PC Chromium/Edge. Real device tests pending.
