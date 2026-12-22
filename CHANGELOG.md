# Changelog — PS Sale Management

เอกสารนี้ระบุสถานะของ **แบบและข้อกำหนด** ไม่ใช่เวอร์ชัน production release

## V2.17.8 / MD-1 — 2026-12-22
- สรุปคำสั่งล่าสุดเป็น master documentation พร้อม requirement IDs, matrix ของสิทธิ์, logical data model, วิธีคำนวณ/ตรวจสอบ, integration, security, test gates และ open issues.
- ตารางงาน Staff ดูทุกสาขาและรายบุคคลแบบอ่านอย่างเดียว; Calendar, Actual Hours, OT, Assignment. Fairness เฉพาะ Administrator; ไม่เปิด private reasons.
- My Workspace เป็นพื้นที่ส่วนตัวของเจ้าของบัญชี; Manager ดู/ตรวจ/แก้ไขยอดพร้อมเหตุผล/ยืนยันปิดยอดตรวจสอบ; Administrator ดูเพื่อวางแผนเงินเดือนและเดือนต่อไป. หลังปิดยอดใช้ Adjustment Request; Administrator เป็นผู้อนุมัติเปิดตรวจใหม่, การยืนยัน Manager ไม่ใช่จ่ายเงินจริง.
- V2.17.7: Staff menu My Workspace ถัดจาก Schedule.
- V2.17.6: Download dropdown รวมใน date/filter row; Actual Hours/OT/Assignment แยก summary และรายละเอียด; Fairness charts.
- V2.17.5: cancellation gauges รายสาขา, cancellation reasons และ product; staffing donut, earnings MoM, contribution layout.
- V2.17.3–2.17.4: แก้บทบาท Staff, calendar Day/Week/Month, team names-only vs personal detail, responsive, document status/difference, sales mix product + collection, day/hour scale, scoped exports.
- V2.17 และ 17.x: secure data caching/incremental sync, document wizard, reminders, ZORT 09:00 + month-end reconciliation, schedule change notification, private tasks/earnings, sales quality analytics, QR/bank transfer.
- V2.15–2.16: Username/password reset (ไม่แสดงรหัสเดิม), My Workspace, store notes, audit/validation; ลดขั้นตอน upload.
- V2.7–2.14: รวม navigation, CI/logo, responsive, dashboard filters, Top 5, sales/customer mix, collection pattern mapping, roles and upload steps.
- ยังไม่มีการ publish, deploy, เชื่อมบัญชี หรืออนุมัติยอดจริง

## V2.6 scaffold
Approved prototype direction: customer analytics, dynamic master data, configurable permissions, personalized dashboards and visual enhancements. Repository starter folders, docs, placeholder configuration and design tokens; no implemented application. คงประวัติเดิมเพื่อ traceability.
