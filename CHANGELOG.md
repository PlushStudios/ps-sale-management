# Changelog — PS Sale Management

เอกสารนี้ระบุสถานะของ **แบบและข้อกำหนด** ไม่ใช่เวอร์ชัน production release

## v1 local demo — 2026-12-23
- เพิ่มกติกาตารางงาน (`packages/schedule`): กันกะซ้อน, เตือนคนไม่พอ, คำนวณชั่วโมงสุทธิ/ปกติ/OT, สลับกะ, ยืนยันเวลาจริงโดย Administrator คนอื่น, ประวัติการแก้ไข
- เพิ่มหน้าเว็บ (`apps/web`) ตาม CSS ของ prototype V2.17.8: Calendar, Actual Hours, My Workspace
- เพิ่ม API จำลอง (`apps/api/demo`) ใช้ได้เฉพาะในเครื่อง ข้อมูลอยู่ในหน่วยความจำ; `apps/api/server.ts` ไม่เปลี่ยน
- เพิ่มแท็บ OT ตาม prototype: เฉพาะเวลาจริงที่มี OT แสดงเป็นชั่วโมง ไม่มียอดเงิน
- เพิ่มแท็บ Assignment ตาม prototype: งาน (Store/Live/Substitute) ตามช่วงกะ ใช้เวลาจริงถ้าบันทึกแล้ว ไม่เช่นนั้นใช้แผน และระบุแหล่งข้อมูลทุกแถว
- เพิ่มล็อกอินด้วยบัญชีทดสอบ (อ่านจาก `.env.demo` ซึ่งไม่เข้า Git) และ dropdown "ดูในสิทธิ์" สำหรับผู้พัฒนา; กติกาสิทธิ์ของแต่ละบทบาทไม่เปลี่ยน
- แก้ Actual Hours: เมื่อกรองสาขา นับเฉพาะชั่วโมงของสาขานั้นในวันที่ทำหลายสาขา
- รัน: `npm run dev:demo` · ตรวจ: `npm run check`
- เพิ่ม migration 0005 (วันทำงาน/ลา, กันกะซ้อน, จำนวนคน, ประวัติ, สิทธิ์เขียนตาม role) พร้อมชุดตรวจ SQL
- 2026-12-23: รัน 0001–0005 บน Neon branch `schedule-v1-test` (สร้างจาก `main` ที่ว่าง) สำเร็จ; ชุดตรวจ 0002 ผ่านก่อนลง 0005 และ 0003, 0004, 0005 ผ่านหลังลง 0005 — **ยังไม่ได้รัน 0005 บน `development-v2.17.8` หรือ `main`**
- เพิ่มโหมดลิงก์ทดสอบบน Vercel (`apps/api/demo/hosted.ts`, `npm run build:link`): ข้อมูลจำลองเท่านั้น, ล็อกอินเดิม, อัปโหลดเฉพาะไฟล์ที่ build แล้ว, ปิดอยู่จนกว่าจะตั้ง `DEMO_USERNAME`/`DEMO_PASSWORD` ใน Vercel; เซสชันเป็น cookie ที่ลงลายเซ็น; ใส่รหัสผิด 5 ครั้งล็อกตามผู้ใช้แต่ละ IP ต่อหนึ่งสำเนาของเซิร์ฟเวอร์
- 2026-12-23: deploy ที่ https://ps-sale-management-test.vercel.app (โปรเจกต์ `ps-sale-management-test`; repo: Public)
- เพิ่มตัวเชื่อม Neon (`packages/database/schedule-store.ts`): ใช้กติกาเดิมทั้งหมด, ทุกคำขอเป็น transaction เดียวในบทบาท `ps_app_runtime`, กันแก้ทับกันด้วย version, ปฏิเสธการเชื่อมด้วยบัญชีเจ้าของฐานข้อมูล; เปิดใช้บนลิงก์ทดสอบเมื่อตั้ง `PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` ใน Vercel ครบ (ถ้าไม่ครบระบบจะปิด ไม่กลับไปใช้หน่วยความจำ)
- เพิ่ม `database/seeds/schedule_demo.sql` (ข้อมูลจำลอง) และ `test_login.sql` (บัญชีฐานข้อมูลจำกัดสิทธิ์ ไม่มีรหัสในไฟล์) สำหรับ branch `schedule-v1-test` เท่านั้น
- 2026-12-23: เปิดเมนูที่เหลือทั้งหมดตามแบบ V2.17.8 (ภาพรวม, รายงานประจำวัน, โปรโมชั่น, รายได้และรางวัล, My Workspace, ศูนย์ดำเนินการ, ตั้งค่า) และแท็บ Fairness เฉพาะ Administrator; กติกาและสิทธิ์อยู่ที่เซิร์ฟเวอร์ (`packages/operations`)
  - ข้อมูลขายเป็นข้อมูลจำลอง (`apps/api/demo/sales.ts`); อัตราค่าคอมและเป้าหมายเป็นตัวอย่าง (O04–O07 ยังไม่อนุมัติ); OT แสดงเป็นเวลาเท่านั้น
  - ข้อมูลของเมนูใหม่อยู่ในหน่วยความจำ ยังไม่มี migration; ภาพเอกสารไม่ถูกอัปโหลดเพราะยังไม่เชื่อม Google Drive
  - คนเสนออนุมัติรายการของตนเองไม่ได้; เซิร์ฟเวอร์ตรวจสิทธิ์ทุกคำขอ; ส่งออก Excel/CSV เฉพาะผู้ได้รับสิทธิ์
- 2026-12-23: อัปเดตลิงก์ทดสอบให้มีครบทุกเมนู และเชื่อม Neon branch `schedule-v1-test` แล้ว; ตรวจบนลิงก์จริง: ไม่ล็อกอินได้ 401, ตารางงานอ่าน/บันทึก/อ่านกลับได้, บันทึกทับด้วย version เก่าได้ 409, Manager และ Staff เปิด Fairness และส่งออกไม่ได้ (403); **เก็บถาวรเฉพาะตารางงาน** เมนูอื่นยังอยู่ในหน่วยความจำ
- 2026-12-23: **รายงานประจำวันเก็บถาวรใน Neon** (migration 0006, `packages/database/report-store.ts`, seed `report_demo.sql`): ร่าง, ส่ง, ตรวจ, คำขอแก้ไข และประวัติ; ลบรายงานหรือแก้เนื้อหาเวอร์ชันเก่าไม่ได้; คนส่งตรวจของตนเองไม่ได้; Staff เขียนได้เฉพาะสาขาและวันที่มีกะ; สาขาอื่นเห็นเฉพาะสถานะและจำนวนลูกค้า
  - รัน 0006 บน Neon branch `schedule-v1-test` เท่านั้น — **ยังไม่ได้รันบน `development-v2.17.8` หรือ `main`**
  - ตรวจกับ Neon ก่อนขึ้นลิงก์: บันทึก/อ่านกลับ/ส่ง/ตรวจได้, version เก่าได้ 409, ตรวจของตนเองและ Staff ตรวจได้ 403; คำขอแก้ไขและการเปิดรายงานใหม่ตรวจกับ Postgres ในเครื่องเท่านั้น
  - ไม่เก็บภาพเอกสาร (เก็บเพียงสถานะและจำนวนไฟล์) เพราะยังไม่เชื่อม Google Drive; โปรโมชั่น, รายได้, คำขออื่น และตั้งค่า ยังอยู่ในหน่วยความจำ
- 2026-12-23: **เมนูที่เหลือเก็บถาวรใน Neon** (migration 0007, `packages/database/ops-store.ts`, seed `operations_demo.sql`): โปรโมชั่น, กติกาค่าคอม, การปรับยอดและปิดยอด, คำขอส่วนตัว, ความเห็น, ตั้งค่า, สิทธิ์ที่มอบให้ Manager, บันทึกการส่งออก และประวัติ; กติกาเดิมไม่เปลี่ยน และฐานข้อมูลตรวจซ้ำ: อนุมัติของตนเองไม่ได้, ยอดที่ล็อกแล้วแก้ไม่ได้, คำขอแบบลับเห็นเฉพาะผู้ส่งและ Administrator, แอปลบข้อมูลไม่ได้
  - รัน 0007 บน Neon branch `schedule-v1-test` เท่านั้น — **ยังไม่ได้รันบน `development-v2.17.8` หรือ `main`**
  - ตรวจกับ Neon ก่อนขึ้นลิงก์: โปรโมชั่นครบทุกขั้น, คำขอ, เอกสารบังคับ, ส่งออก และประวัติ; version เก่าได้ 409, อนุมัติของตนเองได้ 403; การปรับยอด ปิดยอด เปลี่ยนกติกาค่าคอม และมอบสิทธิ์ ตรวจกับ Postgres ในเครื่องเท่านั้น
  - ภาพเอกสารยังไม่ถูกเก็บ; ข้อมูลขายและอัตราค่าคอมยังเป็นตัวอย่าง
- ยังไม่มีล็อกอินจริงรายบุคคล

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
