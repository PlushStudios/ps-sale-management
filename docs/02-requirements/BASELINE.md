# Approved design baseline V2.6 (summary, not full PRD)
- Sales: ZORT read-only source; date range up to 90 days; branch/channel multi-select; net sales, transactions, QTY, ATV, UPT, MoM, YoY, achievement. Missing comparisons N/A.
- Customer analytics: nationality, Thai/international/unknown, branch mix, traffic, capture and conversion, trends and heatmaps. Count purchasers, not transactions or unique customers. Advanced spending/returning/collection analytics only with verified linked data.
- Daily report: branch/date, traffic, nationality counts and reorder/add/hide, remarks, draft/submit, deadline 11am next day Bangkok; distinguish blank and zero; validate counts; approval for edits after submission.
- Documents: all branches see status only; scoped files, conditional requirements, OCR review, deposit date separate, private Drive, warning at 3GB remaining. No automatic deletion.
- Reconciliation: ZORT vs daily sale vs settlement/deposit; grouped payments without double counting; discrepancies require review, never automatic deductions.
- Promotion: month and multi-branch filters; percentage, fixed, bundle, BOGO and configurable supported types; copy, effective dates, versions, Owner approval; no ZORT writeback.
- Schedule: day/week/month/custom range, planned vs actual, breaks, assignments, split branches, OT separately, fairness review Owner only.
- Commission: daily shared pool or individual fixed; actual eligible normal hours, cap combined daily weight at 1; pool share = pool * weight / max(1,sum weights). OT excluded. Monthly bundle highest-only or cumulative selectable. Special incentives across individual/branch/multi-branch/team/channel/company; cash and noncash rewards. Rates and thresholds not approved. Calculate first, verify before approval; missing documents do not zero earnings; hold only disputed amount subject to lawful deadlines. Closed periods append adjustments.
- Management: branches, channels, employees, roles, collection/SKU mapping, promotions, targets, commission, rewards, nationality, documents, payment, schedule, assignments, tags, notifications. Archive referenced records; audit changes; Owner delegates per action and scope. No self approval.
- Dashboard: Owner role defaults, personal cards and ordering, filters; never bypass permissions. Admin own compensation only; aggregate sales permitted. Private complaints isolated.
- Import/export: scoped validation preview, audit, no closed-period overwrite; CSV injection prevention. Encrypted backup and restore testing; no real backups in Git.
- Security and cost: invitation only, MFA, server authorization, RLS testing, private Drive, no secrets, no automatic paid upgrades. Free quotas and integration compatibility unverified.
- Visual: warm neutral brand, semantic colors plus labels/icons, accessible charts, private product/branch/staff/reward images, responsive desktop/mobile.

