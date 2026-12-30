# เอกสารของ instinct

**ตัวอย่างพร้อม Prompt และแผนทดสอบ** [เกมและสมดุลร้านค้า](guide/case-game.md) · [ระบบทั่วไปและการจองห้อง](guide/case-general.md) · [ระบบหลังบ้านและการอนุมัติคืนเงิน](guide/case-backoffice.md)

[คู่มือครบตั้งแต่ติดตั้งจนตรวจรับงาน](guide/manual.md) · [คำสั่งและตัวเลือกทั้งหมด](guide/cli-reference.md)

instinct คือชุด skill และ playbook ที่ทำให้ coding agent ทำงานวิศวกรรมอย่างมีหลักฐาน คุณบอกเป้าหมายและวิธีตรวจว่าเสร็จ แล้ว `/instinct` เลือกขั้นตอน เรียก skill ที่ต้องใช้ และแสดงหลักฐานให้ดู

## เริ่มที่ไหน

| ต้องการ | อ่าน |
|---|---|
| ลองใช้ให้ได้ภายในไม่กี่นาที | [เริ่มต้นแบบเร็ว](guide/quick-start.md) |
| ติดตั้งและตั้งค่าให้ครบ | [ติดตั้งและตั้งค่า](guide/setup.md) |
| รู้ว่าใช้งานประจำวันอย่างไร | [วิธีใช้งาน](guide/usage.md) |
| รู้ว่า skill แต่ละตัวมีไว้ทำอะไร | [skill ทั้งหมด](guide/skills/README.md) |
| รู้ว่า agent เดินตามขั้นตอนอะไร | [playbook ทั้งหมด](guide/playbooks/README.md) |

## เอกสารทั้งหมด

**คู่มือ (ภาษาไทย)**

- [เริ่มต้นแบบเร็ว](guide/quick-start.md)
- [ติดตั้งและตั้งค่า](guide/setup.md)
- [วิธีใช้งาน](guide/usage.md)
- [บันทึกโปรเจกต์ เอกสาร worklog และรายงาน](guide/11-project-records.md)
- [หลักฐานของงาน การติดตั้ง และตัวเลข](guide/evidence.md)
- [ทำงานโดยไม่ต้องเฝ้า คิวคำถาม dashboard และโรงงานแก้ bug](guide/unattended.md)
- [GitHub, issue และ pull request](guide/github-and-pull-requests.md)

**รายการ skill และ playbook (ภาษาไทย)**

- [skill ทั้งหมด](guide/skills/README.md) แยกไฟล์ตามกลุ่ม: เริ่มต้นและตั้งค่า, ทำความเข้าใจ, ออกแบบและวางแผน, สร้างและตรวจสอบ, เขียนและบันทึก, เรียนรู้จากงาน, หลักการ
- [playbook ทั้งหมด](guide/playbooks/README.md) แยกไฟล์ตามกลุ่ม: วางแผนและคุม session, ทำความเข้าใจและสืบหาสาเหตุ, สร้างและแก้, วัดผลและปรับปรุง, ส่งงาน, ทำงานเองต่อเนื่อง

**คู่มือเชิงลึก (ภาษาอังกฤษ)**

- [The guide](guide/README.md) สิบบทพร้อมตัวอย่าง prompt ตั้งแต่ทำความเข้าใจโค้ดจนถึงรันข้ามคืน

**สำหรับแต่ละเครื่องมือ**

- [adapter ของแต่ละ harness](harness/README.md): Claude Code, Cursor, Antigravity, Gemini CLI, Copilot, Codex
- [ชั้นเสริม Orca](harness/orca.md): ให้ agent หลายค่ายทำงานในทีมเดียวกัน

**ข้อเสนอและงาน**

- [ข้อเสนอ](proposals/): ระบบ workflow งานวิศวกรรม, ทีมบน Orca, โหมดทำงานเองและ dashboard, หลักฐานและการมองเห็นงาน
- [งานของ plugin เอง](task/README.md)
