# Decision register — precedence of current instructions

| ID | เรื่อง | ข้อกำหนดล่าสุด / สถานะ | แทนที่ |
|---|---|---|---|
| D01 | Roles | Administrator (เดิม Owner), Manager, Staff (เดิม Admin); จำกัดตาม action & scope; ผู้มีสิทธิ์สูงสุด reset password ไม่ดูรหัสเดิม | ชื่อ/สิทธิ์เก่า, การขอดูรหัสผ่านเดิม |
| D02 | Sales input | ZORT read-only source; Staff ไม่คีย์ยอดขายหรือรหัสบิลซ้ำ | Individual manual sale; Bill Reference = Phase 2; co-selling tagging earlier requested, proposed with source-order attribution later (confirm O21), not forgotten |
| D03 | Team scheduling | Staff อ่าน Calendar/Actual Hours/OT/Assignment ทุกสาขา/รายบุคคลเพื่อประสานงาน, ไม่มีแก้ไข/รายได้/เหตุผลส่วนตัวคนอื่น; Fairness Administrator only | V2.17.7 ตาราง Staff เฉพาะตน |
| D04 | Personal workspace | Staff own only; Manager/Administrator เลือกรายบุคคล; Manager review/correction & close confirmation; Administrator final authority/payment planning; staff schedule+tasks before earnings | My Workspace แยก tab รายได้, Active Promotions ซ้ำ |
| D05 | Commission | daily fixed amount/threshold & working-hour share; monthly branch bundle tiers & weighted actual work; incentive monthly weighted by eligible work, exclude OT. Stacking configurable. Rates TBD | ยอดส่วนบุคคล manual, ค่าคอมแบบสมมุติจาก prototype |
| D06 | Reports | branch shared report; document upload/OCR first, traffic & notes after, verify difference/status inline; ไม่มี tab Sales Verification ซ้ำ dashboard | เดิม report order/11:00 |
| D07 | Required documents | Daily Sale required, Credit Card, QR/Bank Transfer, Alipay/WeChat conditional, Cash & Float optional, Cash Deposit conditional; Other Docs separate reason; deposit date separate business date | ขั้น Wizard เดิมหลายหัวข้อ |
| D08 | Deadline | next-day 13:00 Bangkok; missing required/conditional applicable every 15 minutes in-app all roles, dedup and stop when complete; 11:00 superseded | deadline 11:00 |
| D09 | Sync | ZORT 09:00 daily; cache incrementally in Neon; month end 23:59 recheck/replace current snapshots safely; final 00:15 prior-month recheck per prototype (recommended, confirm feasibility); notify Manager/Admin on failure with reason | pull same range per view, delete+replace unsafe |
| D10 | Documents storage | Company email Drive (not chat email); no public links; notify Administrator/Manager when remaining ≤ 3 GB; no deletion or paid upgrade automatically; OAuth scopes verify | external paid OCR or Chat account |
| D11 | Analytics | Dashboard combined; branch/channel + calendar 1–90 days; growth MoM/YoY, Top 5 one row desktop, collection/product mix side by side QTY vs Net; branch donut; traffic nationalities count + %; peak days Mo–Su; cancelled analytics reasons/product/branch/channel | separate redundant goals/customer mix |
| D12 | Dashboard additions | ATV/ATP one card + cancelled orders card; expand analysis tidy charts, coverage, no fabricated data | earlier 9-grid spacing |
| D13 | Schedule UI | Day/Week/Month and existing Range; team overview names-only grouped branch, individual detailed; staffing donut, count vs goal; actual hours/OT/assignment compact | long duplicate per-row detail |
| D14 | Exports | Excel/CSV (Administrator + Manager permission); inline dropdown same date/filter row; Earnings/Performance/History & PDF/Print; Staff no export in prototype | separate export bar |
| D15 | Account creation | Administrator creates managers; managers create Staff in approved scope; admin overall account lifecycle; password reset and audit. Account name is not stable employee ID | demo by name only |
| D16 | Collection mapping | model/color, exact SKU, prefix and size wildcard approved direction; e.g. SHO-S-BIM2-PLAIN-LPK-** only final two size digits; owner approval & versioning | every-size manual |
| D17 | Update governance | user requests only specified edits; freeze other UI. Brand colors/logo provided. Keep history and confirm-submit | unilateral changes |
| D18 | Who's Working Today | PROPOSED future same Calendar, not implemented in V2.17.8; user accepted direction, not separate new tab | no new mandatory screen |
| D19 | Actual hours fairness | planned + actual separate, in/out/break/OT, branch split/Live/substitute, reasons and Administrator notification on changed Manager record; staff requests for own time; no automatic favoritism score | planned-only attendance |
| D20 | Cost and scope | additional THB 0 target, no paid services without approval; proposed Cloudflare + Neon + Drive + client OCR; confirm actual limits before deployment | paid Cloud OCR/paid hosting as default |

Notes: User approved design examples (e.g. 5,000/1%, 30,000/100, 50,000/200, 10 pairs/shoe) are not universally active payroll rules. No final rate/threshold, eligibility, accounting tax/refund definition or OT law configuration is approved. Use [OPEN_ISSUES](OPEN_ISSUES.md).
