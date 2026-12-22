# Master Project Documentation — V2.17.8 / MD-1

**Internal · Plush Studios · 22/12/2026**  
เหตุผล: ใช้เอกสารเดียวเป็น baseline ใน GitHub ไม่ต้องอ่านบทสนทนาและ prototype รุ่นเก่าทั้งหมดทุกครั้ง

## หลักฐานและลำดับความสำคัญ
1. คำสั่งล่าสุดที่ผู้ใช้ยืนยันในบทสนทนา (รวม V2.17.8 และวัตถุประสงค์ Staff ดูตารางงานเพื่อประสานงาน)
2. Prototype V2.17.8 สำหรับ UI/interaction ที่เห็นจริง ไม่ถือว่าข้อมูลจำลองหรือการรักษาความปลอดภัยฝั่ง browser เป็น production requirement
3. Starter baseline V2.6 ใน ZIP ที่ผู้ใช้ส่งล่าสุด (ใช้เฉพาะคำสั่งเดิมที่ไม่ถูกแก้)
4. ข้อเสนอในการพัฒนาจากเอกสารนี้ที่ติดป้าย PROPOSED หรือ TBD ต้องได้รับการยืนยันเมื่อถึงขั้นที่เกี่ยวข้อง ไม่ถือว่าอนุมัติสูตรหรือค่าใช้จ่ายแล้ว

Prototype reference: `PS-V2.17.8-Team-Review.html` (offline synthetic prototype, ไม่รวมใน ZIP เอกสารนี้). SHA-256: `5d93ab6fc0fec60c4404571e33b0aa349a7f01cbde32d0d5ee5cfed87ccd1e19`. ไม่มี production data.
Starter reference: `ps-sale-management-feature-starter-v2.6 (1).zip`, 37 files, branch `feature/starter-v2.6`.
Repository: `https://github.com/PlushStudios/ps-sale-management` (Private ตาม screenshot; ยังไม่ได้ตรวจ live repo/historical commits ในขั้นนี้).

## ป้ายกำกับ
- **CONFIRMED** — ข้อกำหนดที่ยืนยันแล้ว; สิ่งที่ไม่ระบุค่าจริงให้ตั้งค่าได้ ไม่ hard-code ตัวอย่าง
- **PROPOSED** — ข้อเสนอ implementation เพื่อให้ทำงานสอดคล้องกับ baseline แต่ยังต้องทดสอบ/ตกลง
- **TBD** — ขาดข้อมูลจริง; ห้ามสมมุติหรือใช้ตัวอย่างเป็นค่า production
- **PHASE 2+** — ไม่สร้างใน phase แรก
- **DEMO** — mock only; ไม่รับรองว่าคำนวณ/เชื่อมต่อ/ปลอดภัยใน production

## อ่านตามงาน
| เอกสาร | ใช้ทำอะไร |
|---|---|
| [STATUS](01-project/STATUS.md) | สถานะ, gate, step ต่อไป |
| [OPEN_ISSUES](01-project/OPEN_ISSUES.md) | คำถาม/ข้อผิดพลาดที่ต้องตรวจ/ตัดสินใจ |
| [DECISIONS](01-project/DECISIONS.md) | การแก้คำสั่งเก่าและข้อยืนยันล่าสุด |
| [SOURCE_AUDIT](01-project/SOURCE_AUDIT.md) | ผลตรวจ ZIP และข้อจำกัด |
| [BASELINE](02-requirements/BASELINE.md) | Functional requirement IDs |
| [UX_UI](02-requirements/UX_UI.md) | Navigation, screens, visual/interaction |
| [PERMISSIONS](02-requirements/PERMISSIONS.md) | Role, action, scope, privacy |
| [STACK](03-architecture/STACK.md) | Architecture, cost and technology decision |
| [DATA_MODEL](03-architecture/DATA_MODEL.md) | Proposed logical DB, keys and consistency |
| [SECURITY_CONTROLS](04-security/SECURITY_CONTROLS.md) | Threats, mitigation, identity and secrets |
| [BUSINESS_RULES](05-business-rules/BUSINESS_RULES.md) | Net sales, KPI, commission, adjustments |
| [INTEGRATIONS](06-integrations/INTEGRATIONS.md) | ZORT, Drive, OCR, scheduled jobs |
| [ACCEPTANCE_TESTS](07-testing/ACCEPTANCE_TESTS.md) | Acceptance/regression/security tests |
| [DEPLOYMENT_PLAN](08-deployment/DEPLOYMENT_PLAN.md) | Gates, backup, quota, rollback |
| [HANDOVER](09-handover/HANDOVER.md) | GitHub upload, change protocol |
| [Root CHANGELOG](../CHANGELOG.md) | ลำดับ revision |
| [Root README](../README.md) | Project landing |

## กฎการเปลี่ยนแปลง
การแก้ screen/permission/calculation ต้องระบุ requirement ID, old/new, เหตุผล, actor/วันที่, ผลกระทบ, test และอนุมัติตามสิทธิ์. อัปเดต STATUS, DECISIONS, BASELINE และ CHANGELOG ใน PR เดียวกัน; หากขัดกันให้หยุดและยืนยันกับ Administrator ก่อน. ห้ามลบหรือย้ายข้อมูล/เมนูนอก scope โดยไม่ได้แจ้ง. เก็บ production data ใน Neon/Drive เท่านั้น ไม่ในเอกสารหรือ repository. ใช้ดัชนีนี้และ Git diff เพื่ออ่านเฉพาะเรื่องที่เปลี่ยน ลดงานซ้ำโดยไม่รับประกันจำนวน token.
