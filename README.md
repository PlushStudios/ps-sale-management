# PS Sale Management — Plush Studios

**Private Internal Sales Management System**  
Design baseline: **Interactive Prototype V2.17.8** · Documentation: **MD-1** · วันที่ 22 ธันวาคม 2026 (Asia/Bangkok)

## สถานะจริง
- STEP 07.03.4: Master Documentation V2.17.8 รวมเข้า starter branch แล้ว (commit e240c6f); ตรวจสอบ GitHub Private และสร้าง development branch แยกแล้ว.
- STEP 07.04–07.12: ติดตามหลักฐานล่าสุดที่ [Foundation Progress](docs/01-project/FOUNDATION_PROGRESS.md). ยังไม่ใช่ production; ยังไม่มีข้อมูลจริงหรือการ deploy.
- STEP 07.03.1: ผู้ใช้ยืนยัน Private GitHub และ branch `feature/starter-v2.6` จากภาพหน้าจอ
- STEP 07.03.2: ตรวจ ZIP ของ branch แล้ว: 37 ไฟล์ เป็น starter scaffold V2.6; ยังไม่มี application ที่รันได้, database migrations หรือ workflows ที่รันได้
- STEP 07.03.3: จัดทำ master documentation เพื่อ review และ upload เข้า private repository; commit/merge เอกสารแล้ว; ยังไม่ได้ deploy
- Prototype V2.17.8 เป็น HTML offline, synthetic data, ทดลอง UI/logic เท่านั้น ไม่ใช่ระบบ Login/Payroll/Database/Integration ที่ใช้จริง
- เป้าหมายค่าใช้จ่ายเพิ่มเติม 0 THB/เดือน ไม่รับประกัน; ไม่สมัครบริการเสียเงินหรืออัปเกรดอัตโนมัติโดยไม่ได้รับอนุมัติ

## อ่านก่อนพัฒนา
1. [Master index / วิธีใช้เอกสาร](docs/00-INDEX.md)
2. [Requirements baseline](docs/02-requirements/BASELINE.md)
3. [UX/UI](docs/02-requirements/UX_UI.md)
4. [Permission matrix](docs/02-requirements/PERMISSIONS.md)
5. [Open issues](docs/01-project/OPEN_ISSUES.md)
6. [Acceptance tests](docs/07-testing/ACCEPTANCE_TESTS.md)

## Repository structure
คง `apps/web`, `apps/api`, `database/migrations`, `database/seeds`, `packages`, `scripts`, `tests`, `.github/workflows` ตาม scaffold เดิม; แยกเอกสารใน `docs/`. รายละเอียด stack ใน [STACK](docs/03-architecture/STACK.md). ไม่มี code deployment ในแพ็กนี้

## Configuration
บริษัท Plush Studios · THB · ไทยหลัก/อังกฤษรอง · timezone Asia/Bangkok · สัปดาห์เริ่มวันจันทร์ · invitation only · private repository. Role display names: Administrator (เจ้าของระบบ), Manager, Staff (พนักงานหน้าร้าน). ชื่อ role ภายในฐานข้อมูลต้องคงเสถียรไม่อิงข้อความแสดงผล

## Security
อ่าน [SECURITY.md](SECURITY.md) ของ repository และ [Security controls](docs/04-security/SECURITY_CONTROLS.md). ห้ามนำรหัสผ่าน, credentials, เอกสารยอดขาย, ข้อมูลลูกค้า/พนักงานจริง, backups หรือไฟล์ payroll เข้า GitHub. ใช้ข้อมูลสังเคราะห์เท่านั้น. ไม่เปิด Public registration. ระบบจริงต้องตรวจสิทธิ์ฝั่ง server และทดสอบการแยกข้อมูลก่อนใช้ข้อมูลบริษัท

## Private development workflow
สร้าง feature branch จาก branch ที่ตรวจแล้ว, review diff และ tests ก่อน merge; อย่าแก้ `main` โดยตรง. รายละเอียด [handover](docs/09-handover/HANDOVER.md). ดู [CHANGELOG.md](CHANGELOG.md) และ [STATUS](docs/01-project/STATUS.md). บริษัทเป็นเจ้าของบัญชี โค้ด และข้อมูล
