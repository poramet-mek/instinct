# Principles

principle คือ skill สั้นที่มีกฎเดียว มี 25 ตัวในห้ากลุ่ม ตามที่ [`skills/instinct/SKILL.md`](../../../skills/instinct/SKILL.md) จัดไว้ [`/instinct`](./01-entry-and-setup.md#instinct) อ่านรายการนี้ก่อนทำงาน เปิดไฟล์เต็มของตัวที่ใช้ แล้วบอกในคำตอบว่า principle ใดเปลี่ยนการตัดสินใจข้อไหน

ปกติคุณไม่ต้องเรียก principle เอง ให้พูดชื่อของมันกลางงานเพื่อเปลี่ยนทิศ บรรทัด "พิมพ์กลางงาน" เป็นตัวอย่างประโยคแบบนั้น ถ้าอยากโหลดตรง ๆ พิมพ์ `/instinct:principle-<name>` ใน Claude Code ได้

| กลุ่ม | ตอบเรื่อง | จำนวน |
|---|---|---|
| [Core](#core) | จะสร้างแค่ไหน และเมื่อใดควรคิดดีไซน์ใหม่ | 11 |
| [Architecture](#architecture) | state, การตรวจข้อมูล และ API เก่าควรอยู่ที่ไหน | 6 |
| [Verification](#verification) | อะไรนับเป็นหลักฐาน | 5 |
| [Delegation](#delegation) | แบ่งงานให้ subagent และตัดสินใจเองแค่ไหน | 2 |
| [Meta](#meta) | ทำอะไรกับคำสั่งที่ต้องพูดซ้ำ | 1 |

## Core

### /principle-copy-existing-code-first

คัดลอกโค้ดที่ทำงานได้อยู่แล้วมาปรับให้เข้ามาตรฐานของโปรเจกต์แล้วรีวิว และเขียนใหม่เฉพาะส่วนที่ไม่มีต้นฉบับ

- **ใช้เมื่อ:** สร้างสิ่งที่มีโค้ดทำงานอยู่แล้วในโปรเจกต์อื่นหรือแอปเก่า หรือได้ทั้งโค้ดจริงและ mockup มาพร้อมกัน
- **พิมพ์กลางงาน:** `copy existing code first หน้านี้มีอยู่ในแอปเก่าแล้ว คัดลอกมาปรับ ส่วน mockup ใช้ดูหน้าตาเท่านั้น`

ต้นทาง [SKILL.md](../../../skills/principle-copy-existing-code-first/SKILL.md)

### /principle-smallest-change

แก้ให้น้อยที่สุดที่แก้ปัญหาได้ และเลือกลบก่อนเลือกเพิ่ม

- **ใช้เมื่อ:** refactor ดูว่า diff ใหญ่ไปไหม หรือกำลังจะเพิ่ม abstraction หรือ layer
- **พิมพ์กลางงาน:** `smallest change ไม่ต้องเพิ่ม layer แก้เฉพาะจุดที่คิดยอดผิด`

ต้นทาง [SKILL.md](../../../skills/principle-smallest-change/SKILL.md)

### /principle-data-shape-first

กำหนด type และโครงสร้างข้อมูลหลักให้ถูกก่อนเขียน logic

- **ใช้เมื่อ:** กำลังจะเริ่มเขียน logic จัดลำดับงานโครงกับงานฟีเจอร์ หรือมีหลายตัวใช้ state ร่วมกัน
- **พิมพ์กลางงาน:** `data shape first ขอดู type ของคำสั่งซื้อก่อน แล้วค่อยเขียน logic`

ต้นทาง [SKILL.md](../../../skills/principle-data-shape-first/SKILL.md)

### /principle-redesign-for-new-requirements

ออกแบบใหม่เหมือนความต้องการนี้มีมาตั้งแต่วันแรก แทนการแปะเพิ่มบนของเดิม

- **ใช้เมื่อ:** นำความต้องการใหม่เข้าไปในดีไซน์ที่มีอยู่
- **พิมพ์กลางงาน:** `redesign for new requirements ถ้ารู้ตั้งแต่แรกว่าต้องรองรับหลายสกุลเงิน จะออกแบบอย่างไร`

ต้นทาง [SKILL.md](../../../skills/principle-redesign-for-new-requirements/SKILL.md)

### /principle-question-the-assumption

เขียนสมมติฐานที่การแก้ทุกครั้งใช้ร่วมกันออกมา แล้วทดสอบมันตรง ๆ ก่อนแก้ครั้งต่อไป

- **ใช้เมื่อ:** แก้ไปสองครั้งขึ้นไปด้วยสมมติฐานเดียวกัน แล้วยังไม่ผ่านด่านเดิม
- **พิมพ์กลางงาน:** `question the assumption แก้มาสองรอบแล้วยังล้ม เขียนมาว่าเราเชื่ออะไรอยู่ แล้วทดสอบข้อนั้นก่อน`

ต้นทาง [SKILL.md](../../../skills/principle-question-the-assumption/SKILL.md)

### /principle-delete-before-adding

ลบโค้ดที่ตายแล้วและส่วนซ้ำออกก่อน แล้วสร้างบนฐานที่ง่ายลง

- **ใช้เมื่อ:** จัดลำดับงานเพิ่มฟีเจอร์ refactor หรือเขียนใหม่
- **พิมพ์กลางงาน:** `delete before adding ลบ adapter เก่าที่เลิกใช้ก่อน แล้วค่อยออกแบบส่วนที่เหลือ`

ต้นทาง [SKILL.md](../../../skills/principle-delete-before-adding/SKILL.md)

### /principle-keep-code-easy-to-read

ลดจำนวนชั้นที่คนอ่านต้องไล่ และลด state ที่ต้องจำไว้ในหัว

- **ใช้เมื่อ:** รีวิวหรือจัดรูปโค้ดที่ตามยาก เกณฑ์คือคนอ่านใหม่ต้องตอบได้ใน 30 วินาทีว่าค่านี้มาจากไหนและอะไรเปลี่ยนมันได้
- **พิมพ์กลางงาน:** `keep code easy to read wrapper ตัวนี้มีผู้เรียกที่เดียว ยุบเข้าไปเลย`

ต้นทาง [SKILL.md](../../../skills/principle-keep-code-easy-to-read/SKILL.md)

### /principle-go-straight-to-target

มุ่งไปที่โครงสร้างปลายทาง และไม่สร้างโค้ดรองรับชั่วคราวเพื่อให้ทุกช่วงกลางทางเรียบร้อย

- **ใช้เมื่อ:** rewrite หรือ migration ที่วางแผนไว้และแบ่ง phase ชัด ต้องบอกก่อนว่าช่วงใดยอมให้พังได้ และตรวจเต็มเมื่อจบแผน
- **พิมพ์กลางงาน:** `go straight to target ไม่ต้องทำชั้น compatibility ย้ายไปโครงใหม่เลย แล้วบอกว่าช่วงไหนจะพังชั่วคราว`

ต้นทาง [SKILL.md](../../../skills/principle-go-straight-to-target/SKILL.md)

### /principle-user-experience-first

เมื่อความสะดวกของคนเขียนโค้ดขัดกับประสบการณ์ของผู้ใช้ ให้เลือกผู้ใช้ และส่งของน้อยชิ้นที่เรียบร้อย

- **ใช้เมื่อ:** ต้องเลือกระหว่างทางเลือกเรื่องผลิตภัณฑ์ UX หรือขอบเขตฟีเจอร์ ผู้ใช้หมายรวมถึงเพื่อนร่วมทีมที่ import library ด้วย
- **พิมพ์กลางงาน:** `user experience first ตัดเหลือสามฟีเจอร์ แต่ทำสถานะ error กับ loading ให้ครบ`

ต้นทาง [SKILL.md](../../../skills/principle-user-experience-first/SKILL.md)

### /principle-compare-designs-first

สร้าง prototype สองถึงสามแบบแล้วเทียบกันก่อนตัดสินใจ

- **ใช้เมื่อ:** เจอ UI หรือการตัดสินใจด้านสถาปัตยกรรมที่ codebase ยังไม่เคยมีแบบอย่าง
- **พิมพ์กลางงาน:** `compare designs first ทำมาสามแบบให้กดสลับดู แล้วค่อยเลือก`

ต้นทาง [SKILL.md](../../../skills/principle-compare-designs-first/SKILL.md)

### /principle-automate-repetitive-work

สร้างเครื่องมือที่ทำงานหรือพิสูจน์งานให้ แทนการทำด้วยมือ เพื่อให้คนรีวิวรันซ้ำได้

- **ใช้เมื่อ:** งานใดก็ตามที่ไม่ใช่เรื่องเล็ก แม้ทำครั้งเดียว ข้ามได้เมื่อแก้แค่สองสามจุดที่เห็นชัด
- **พิมพ์กลางงาน:** `automate repetitive work เขียน codemod เปลี่ยนชื่อทั้ง repo อย่าไล่แก้มือ`

ต้นทาง [SKILL.md](../../../skills/principle-automate-repetitive-work/SKILL.md)

## Architecture

### /principle-encode-rules-in-types

เก็บกฎของระบบไว้ในโครงสร้างข้อมูล เช่น state machine หรือตาราง แทนการกระจายเป็นเงื่อนไขหลายที่

- **ใช้เมื่อ:** เขียน logic ที่มี state หรือโค้ดแตกเงื่อนไขมากและสมมติรูปข้อมูลซ้ำในหลายไฟล์ โค้ดที่ชัดอยู่แล้วและอยู่ที่เดียวไม่ต้องเปลี่ยน
- **พิมพ์กลางงาน:** `encode rules in types สถานะคำสั่งซื้อมี boolean สี่ตัวแล้ว ทำเป็น state machine`

ต้นทาง [SKILL.md](../../../skills/principle-encode-rules-in-types/SKILL.md)

### /principle-validate-at-boundaries

ตรวจข้อมูลครั้งเดียวตรงจุดที่เข้าระบบ แล้วเชื่อ type ข้างใน

- **ใช้เมื่อ:** วางจุดตรวจข้อมูล การจัดการ error หรือ adapter ของ framework
- **พิมพ์กลางงาน:** `validate at boundaries ตรวจ payload ที่ webhook handler ที่เดียว ข้างในไม่ต้องเช็ก null ซ้ำ`

ต้นทาง [SKILL.md](../../../skills/principle-validate-at-boundaries/SKILL.md)

### /principle-make-invalid-states-impossible

ออกแบบ type ให้ compiler ปฏิเสธสถานะที่ไม่ควรมี ค่าที่สลับกัน และกรณีที่ลืมจัดการ

- **ใช้เมื่อ:** ออกแบบ type หรือรีวิว signature ในภาษาที่มี static type
- **พิมพ์กลางงาน:** `make invalid states impossible userId กับ orderId เป็น string ทั้งคู่ แยก type กันไม่ให้ส่งสลับ`

ต้นทาง [SKILL.md](../../../skills/principle-make-invalid-states-impossible/SKILL.md)

### /principle-safe-to-retry

ทำให้คำสั่งจบที่สถานะเดียวกันเสมอ จะรันกี่ครั้งหรือครั้งก่อนหยุดกลางทางตรงไหนก็ตาม

- **ใช้เมื่อ:** ออกแบบคำสั่ง ขั้นเริ่มหรือปิดระบบ หรือ loop ที่อาจ crash แล้วรันซ้ำ
- **พิมพ์กลางงาน:** `safe to retry ถ้า job นี้ตายหลังเขียนไฟล์ไปครึ่งเดียว รอบหน้าจะเกิดอะไรขึ้น`

ต้นทาง [SKILL.md](../../../skills/principle-safe-to-retry/SKILL.md)

### /principle-replace-old-api-in-one-go

ย้ายผู้เรียกทั้งหมดและลบ API เก่าในรอบเดียว ไม่เก็บชั้นรองรับของเก่าไว้

- **ใช้เมื่อ:** เพิ่ม API ภายในตัวใหม่ขณะที่ยังมีผู้เรียกตัวเก่า และไม่มีผู้ใช้ภายนอกที่ต้องพึ่งของเก่า
- **พิมพ์กลางงาน:** `replace old api in one go ย้ายผู้เรียกทั้งหมดแล้วลบ getUserSync ใน PR เดียวกัน`

ต้นทาง [SKILL.md](../../../skills/principle-replace-old-api-in-one-go/SKILL.md)

### /principle-avoid-shared-writes

ให้แต่ละตัวเขียนที่ของตัวเองแล้วค่อยรวมตอนอ่าน ใช้ lock เฉพาะเมื่อจำเป็นต้องมีที่เขียนเดียวจริง

- **ใช้เมื่อ:** หลาย process หรือหลาย agent อาจเขียนไฟล์ branch key หรือ object เดียวกัน
- **พิมพ์กลางงาน:** `avoid shared writes ให้แต่ละตัวมี worktree และไฟล์ผลของตัวเอง ไม่ต้องใช้ lock`

ต้นทาง [SKILL.md](../../../skills/principle-avoid-shared-writes/SKILL.md)

## Verification

### /principle-verify-for-real

ตรวจของจริงโดยตรงก่อนบอกว่าเสร็จ คำว่า build ผ่านหรือ agent รายงานว่าสำเร็จไม่นับ

- **ใช้เมื่อ:** ทำงานเสร็จและกำลังจะประกาศว่าเสร็จ
- **พิมพ์กลางงาน:** `verify for real รัน import จริงแล้วให้ดูแถวที่เขียนลงฐานข้อมูล`

ต้นทาง [SKILL.md](../../../skills/principle-verify-for-real/SKILL.md)

### /principle-fix-root-causes

ไล่อาการกลับไปหาจุดแรกที่ระบบทำผิด แล้วแก้ตรงนั้น

- **ใช้เมื่อ:** ดีบัก การใส่เงื่อนไขกันไว้นับเป็นการแก้เฉพาะเมื่อสถานะที่มันรับเกิดขึ้นได้โดยถูกต้อง
- **พิมพ์กลางงาน:** `fix root causes อย่าแค่กัน null หาว่าใครส่ง null มา`

ต้นทาง [SKILL.md](../../../skills/principle-fix-root-causes/SKILL.md)

### /principle-small-verified-steps

แบ่งงานเป็นหน่วยเล็กที่จบด้วยการตรวจ และไม่ไปหน่วยถัดไปจนกว่าหน่วยนี้จะผ่าน

- **ใช้เมื่อ:** ทำงานหลายขั้น เช่น migration หรือแก้แบบเดียวกันหลายที่ และเมื่อจัดลำดับ commit กับ PR
- **พิมพ์กลางงาน:** `small verified steps ย้ายทีละ package รัน test ผ่านแล้วค่อยไปตัวถัดไป`

ต้นทาง [SKILL.md](../../../skills/principle-small-verified-steps/SKILL.md)

### /principle-test-what-users-see

เขียน test ที่ตรวจสิ่งที่ผู้ใช้โค้ดสังเกตได้ test จะล้มเมื่อพฤติกรรมพัง และผ่านต่อเมื่อเปลี่ยนแค่ข้างใน

- **ใช้เมื่อ:** เขียน แก้ หรือตัดสินใจว่าจะเก็บ test ตัวใด
- **พิมพ์กลางงาน:** `test what users see test นี้เช็กว่า helper ถูกเรียก เปลี่ยนเป็นเช็กยอดที่ลูกค้าเห็น`

ต้นทาง [SKILL.md](../../../skills/principle-test-what-users-see/SKILL.md)

### /principle-explain-measurements

ก่อนเชื่อตัวเลข ให้หาว่าอะไรจำกัดมัน และตัดความเป็นไปได้ว่ามันวัดอย่างอื่นอยู่

- **ใช้เมื่อ:** ก่อนวัด และก่อนเชื่อ รายงาน หรือทำตามตัวเลขที่วัดเอง ตัวเลขด้านความเร็วใช้ [`/check-benchmark`](./04-build-and-verify.md#check-benchmark)
- **พิมพ์กลางงาน:** `explain measurements เร็วขึ้น 40% เพราะอะไร แล้วทำไมไม่เร็วเป็นสองเท่า`

ต้นทาง [SKILL.md](../../../skills/principle-explain-measurements/SKILL.md)

## Delegation

### /principle-protect-context

ส่งงานที่ต้องอ่านเยอะไปให้ subagent และเก็บแค่สรุปไว้ในแชตหลัก

- **ใช้เมื่อ:** context กำลังเต็ม เช่น ผลลัพธ์ยาว ไฟล์ยาว อ่านซ้ำ หรือกำลังวางแผนแบ่งงาน
- **พิมพ์กลางงาน:** `protect context ให้ subagent อ่าน log แล้วส่งมาแค่ข้อสรุปกับบรรทัดที่เกี่ยว`

ต้นทาง [SKILL.md](../../../skills/principle-protect-context/SKILL.md)

### /principle-act-without-asking

งานที่ย้อนได้ให้ทำเลยแล้วค่อยแสดงผล เก็บการถามไว้สำหรับสิ่งที่ย้อนไม่ได้

- **ใช้เมื่อ:** agent กำลังจะถามว่า "ให้ทำเลยไหม" กับงานที่ย้อนได้ ข้อยกเว้นคือเมื่อไม่รู้ว่าโค้ดใดเป็นต้นฉบับ ให้ถามก่อน
- **พิมพ์กลางงาน:** `act without asking แก้ได้เลย เสร็จแล้วให้ดู diff`

ต้นทาง [SKILL.md](../../../skills/principle-act-without-asking/SKILL.md)

## Meta

### /principle-automate-lessons

เปลี่ยนคำสั่งที่ต้องพูดซ้ำให้เป็น lint, การตรวจตอนรัน หรือสคริปต์ แทนการเขียนข้อความเพิ่ม

- **ใช้เมื่อ:** รู้ตัวว่ากำลังเขียนคำสั่งเดิมเป็นครั้งที่สอง หรือเห็นการแก้แบบเดิมซ้ำ ถ้าบทเรียนต้องใช้ดุลยพินิจและเขียนเป็นการตรวจไม่ได้ ให้ทำคำสั่งนั้นให้เด่นขึ้นพร้อมตัวอย่างความผิด
- **พิมพ์กลางงาน:** `automate lessons เตือนเรื่องนี้ไปแล้วรอบหนึ่ง ทำเป็น lint เลย`

ต้นทาง [SKILL.md](../../../skills/principle-automate-lessons/SKILL.md)
