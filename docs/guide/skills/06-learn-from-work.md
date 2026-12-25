# เรียนรู้จากงานที่ทำแล้ว

สอง skill ในหน้านี้เปลี่ยนสิ่งที่พลาดไปแล้วให้มีผลกับงานครั้งหน้า [`/learn-lessons`](#learn-lessons) แก้ skill จากบทเรียนของแชตเดียว [`/prevent-mistakes`](#prevent-mistakes) แก้ repo เพื่อให้ความผิดซ้ำเกิดอีกไม่ได้ ตัวอย่างเขียนคำสั่งแบบสั้น ถ้าติดตั้งเป็น plugin ใน Claude Code ให้พิมพ์ `/instinct:<name>` กลับไปที่[สารบัญ](./README.md)

## /learn-lessons

- **เป้าหมาย:** เก็บสิ่งที่งานนี้สอนไว้ใน skill เพื่อให้ agent ตัวถัดไปไม่ต้องเรียนเรื่องเดิมใหม่
- **ใช้เมื่อ:** จบงานที่นานเกินคาดหรือที่คุณต้องแก้ agent หลายครั้ง
- **ทำอะไร:**
  1. อ่านบทสนทนาทั้งหมด หาคำแก้ของคุณ สิ่งที่ agent ต้องค้นเอง การตรวจที่ข้ามไป และ skill ที่ควรถูกใช้แต่ไม่ถูกใช้
  2. เก็บเฉพาะข้อที่ยังจริงในหกเดือน เปลี่ยนการทำงานของ agent ได้ และเข้ากับ skill ที่ใช้ใน session นี้
  3. เสนอเป็นสามกลุ่ม คือ Accepted, Rejected และ Backlog แล้วรอคุณอนุมัติ
  4. แก้สำเนาของ skill ในโฟลเดอร์ของโปรเจกต์หรือของผู้ใช้ ไม่แก้ตัวที่ติดตั้งมากับ plugin
- **ได้อะไรกลับมา:** รายการข้อเสนอ และ skill ที่แก้แล้วเมื่อคุณอนุมัติ skill นี้ไม่เปิด PR และไม่ push
- **ใครเรียก:** พิมพ์เอง ตอนปิดงาน [`/instinct`](./01-entry-and-setup.md#instinct) แนะนำให้ใช้เมื่อบทเรียนจาก session นี้จะยังจริงในหกเดือน ([closing-check.md](../../../skills/instinct/references/closing-check.md))
- **ตัวอย่าง:**

```text
/learn-lessons that took too long. capture what we learned so the next run doesn't repeat it.
```

ต้นทาง [SKILL.md](../../../skills/learn-lessons/SKILL.md)

## /prevent-mistakes

- **เป้าหมาย:** เปลี่ยน repo ให้ agent ทำผิดแบบเดิมไม่ได้ คุณจะได้ไม่ต้องแก้เรื่องเดียวกันในแชตทุกครั้ง
- **ใช้เมื่อ:** แก้ agent เรื่องเดิมซ้ำใน repo นี้ ความผิดนับเป็นหนึ่งชนิดเมื่อเกิดแล้วสองครั้ง
- **ทำอะไร:**
  1. อ่าน commit, revert, ความเห็นรีวิว ไฟล์กฎของ agent และ comment ที่อธิบายทางอ้อม แล้วจัดกลุ่มความผิด
  2. แก้แต่ละชนิดในระดับสูงสุดที่ได้ผล ตามลำดับคือสถาปัตยกรรม, type, lint หรือ CI, test และเอกสารเป็นทางสุดท้าย
  3. แก้ชนิดที่เกิดบ่อยที่สุดก่อน ชนิดละหนึ่ง commit และพิสูจน์ว่าการตรวจใหม่จับความผิดเก่าได้จริง
  4. เก็บตารางในไฟล์กฎของ agent ที่จับคู่กฎกับสิ่งที่บังคับมัน
- **ได้อะไรกลับมา:** ความผิดแต่ละชนิดพร้อมหลักฐาน ระดับที่เลือกแก้ และเหตุผลที่ระดับสูงกว่าใช้ไม่ได้
- **ใครเรียก:** พิมพ์เอง ตอนปิดงาน [`/instinct`](./01-entry-and-setup.md#instinct) แนะนำให้ใช้เมื่อคุณแก้ความผิดชนิดเดียวกันสองครั้งใน session เดียว ([closing-check.md](../../../skills/instinct/references/closing-check.md))
- **ตัวอย่าง:**

```text
/prevent-mistakes agents keep calling the database client directly instead of going through the repository layer
```

ต้นทาง [SKILL.md](../../../skills/prevent-mistakes/SKILL.md)
