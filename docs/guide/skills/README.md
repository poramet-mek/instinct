# Skill ทั้งหมดของ instinct

skill คือไฟล์ `SKILL.md` หนึ่งไฟล์ที่บอก agent ว่างานชนิดหนึ่งต้องทำอย่างไร plugin `instinct` มี 64 skill เป็น skill ทำงาน 39 ตัว และ principle ที่มีกฎเดียวอีก 25 ตัว หน้านี้บอกเป้าหมายของทุกตัวในหนึ่งบรรทัด กดชื่อ skill เพื่ออ่านว่าใช้เมื่อใด ทำอะไร และได้อะไรกลับมา

ใน Claude Code พิมพ์ `/instinct:<name>` ตามด้วยสิ่งที่ต้องการ เช่น `/instinct:explain-code do we dedupe notifications?` ถ้าคัดลอก skill ไปไว้ใน `.claude/skills/` แทนการติดตั้ง plugin ให้พิมพ์ `/<name>` เอกสารชุดนี้เขียนชื่อแบบสั้นโดยไม่มี `instinct:` เครื่องมืออื่นดูที่ [docs/harness](../../harness/README.md)

ถ้าไม่รู้ว่าจะเริ่มที่ตัวใด ใช้ [`/instinct`](./01-entry-and-setup.md#instinct) กับงานที่ต้องการความรอบคอบ มันเลือก playbook ซึ่งเป็นรายการขั้นตอนของงานแต่ละชนิด แล้วเปิด skill อื่นให้เมื่อถึงขั้นที่ต้องใช้ ถ้ามีแค่คำถาม ใช้ [`/instinct-help`](./01-entry-and-setup.md#instinct-help)

## อ่านคอลัมน์ "ใครเรียก"

- **พิมพ์เอง** คือกฎและ playbook ของ `/instinct` ไม่ได้สั่งให้เปิด skill นี้ บางตัว `/instinct` แนะนำให้คุณใช้แต่รอคุณสั่ง
- **ทั้งสองแบบ** คือพิมพ์เองได้ และมีกฎหรือ playbook ของ `/instinct` ที่ใช้มันเป็นขั้นหนึ่ง บางตัวต้องถามคุณก่อนรัน
- **instinct เรียกให้** คือปกติไม่ต้องพิมพ์ คุณพูดชื่อ principle กลางงานเพื่อเปลี่ยนทิศได้ และยังพิมพ์คำสั่งตรงได้ถ้าต้องการ

60 skill จาก 62 ตั้ง `disable-model-invocation: true` โมเดลจึงไม่หยิบมาใช้เองจากคำอธิบาย มันรันเมื่อคุณพิมพ์หรือเมื่อ skill อื่นสั่งให้เปิดอ่าน ข้อยกเว้นคือ [`/setup-models`](./01-entry-and-setup.md#setup-models) และ [`/setup-project`](./01-entry-and-setup.md#setup-project) ซึ่งขอด้วยคำพูดธรรมดาได้

## จุดเริ่มและการตั้งค่า

รายละเอียดอยู่ที่ [01-entry-and-setup.md](./01-entry-and-setup.md)

| skill | เป้าหมาย | ใครเรียก |
|---|---|---|
| [`/instinct`](./01-entry-and-setup.md#instinct) | บอกเป้าหมาย แล้วให้ agent เลือกขั้นตอน ทำจนครบ และแสดงหลักฐาน | พิมพ์เอง |
| [`/instinct-help`](./01-entry-and-setup.md#instinct-help) | รู้ว่าควรใช้ skill, playbook หรือ principle ตัวใด โดยยังไม่เริ่มงาน | พิมพ์เอง |
| [`/setup-models`](./01-entry-and-setup.md#setup-models) | กำหนดโมเดลและงบการคิดของแต่ละบทบาทในไฟล์เดียว | พิมพ์เอง |
| [`/setup-project`](./01-entry-and-setup.md#setup-project) | บันทึกข้อมูลโปรเจกต์ครั้งเดียว session ต่อไปไม่ต้องค้นหรือถามซ้ำ | พิมพ์เอง |
| [`/create-personal-mode`](./01-entry-and-setup.md#create-personal-mode) | ได้ skill ที่ทำให้ agent ทำงานแบบคุณ ถอดจากแชตจริง | พิมพ์เอง |

## ทำความเข้าใจก่อนลงมือ

รายละเอียดอยู่ที่ [02-understand.md](./02-understand.md)

| skill | เป้าหมาย | ใครเรียก |
|---|---|---|
| [`/restate-goal`](./02-understand.md#restate-goal) | จับความเข้าใจผิดเรื่องเป้าหมายก่อน agent เริ่มทำ | พิมพ์เอง |
| [`/sharpen-prompt`](./02-understand.md#sharpen-prompt) | ทำให้ prompt ขอผลงานที่ลึกขึ้นโดยงานไม่ใหญ่ขึ้น | พิมพ์เอง |
| [`/learn-vocabulary`](./02-understand.md#learn-vocabulary) | รู้คำที่ผู้เชี่ยวชาญใช้เรียกสิ่งที่คุณกำลังสร้าง | พิมพ์เอง |
| [`/explain-code`](./02-understand.md#explain-code) | เข้าใจว่าโค้ดทำงานอย่างไรพอที่จะเริ่มแก้ได้ | พิมพ์เอง |
| [`/explain-history`](./02-understand.md#explain-history) | รู้ว่าทำไมโค้ดเป็นแบบนี้ จากบันทึกที่คนเขียนไว้จริง | ทั้งสองแบบ |
| [`/recall-history`](./02-understand.md#recall-history) | กู้บริบทของงานที่ค้างจากหลายแชตกลับมาเป็นสรุปสั้น | พิมพ์เอง |
| [`/catch-up`](./02-understand.md#catch-up) | รู้ว่าแชตนี้มีอะไรเปลี่ยน และตัดสินใจเรื่องที่รออยู่ได้จากคำตอบเดียว | ทั้งสองแบบ |
| [`/teach-concept`](./02-understand.md#teach-concept) | เข้าใจการแก้หรือระบบย่อยจริง ๆ เมื่อสรุปอย่างเดียวไม่พอ | พิมพ์เอง |
| [`/say-plainly`](./02-understand.md#say-plainly) | แปลงคำตอบล่าสุดเป็นภาษาที่คนพูดกัน | พิมพ์เอง |

## ออกแบบและวางแผน

รายละเอียดอยู่ที่ [03-design-and-plan.md](./03-design-and-plan.md)

| skill | เป้าหมาย | ใครเรียก |
|---|---|---|
| [`/write-spec`](./03-design-and-plan.md#write-spec) | ตกลงก่อนเขียนโค้ดว่าจะสร้างอะไรและสร้างจากอะไร | ทั้งสองแบบ |
| [`/design-code`](./03-design-and-plan.md#design-code) | เลือก type และขอบเขต module ให้ถูกก่อนเขียน | ทั้งสองแบบ |
| [`/check-impact`](./03-design-and-plan.md#check-impact) | หาว่าการแก้เล็กทำอะไรพังนอก diff และพิสูจน์ด้วยการรัน | ทั้งสองแบบ |
| [`/compare-solutions`](./03-design-and-plan.md#compare-solutions) | ให้หลายโมเดลทำโจทย์เดียวกัน แล้วรวมส่วนที่ดีที่สุด | ทั้งสองแบบ |
| [`/fan-out-work`](./03-design-and-plan.md#fan-out-work) | ทำหรือตรวจหลายชิ้นพร้อมกัน แล้วได้รายงานเดียว | ทั้งสองแบบ |
| [`/plan-large-task`](./03-design-and-plan.md#plan-large-task) | ออกแบบขั้นตอนที่ตรวจย้อนได้ให้งานใหญ่ที่ไม่มี playbook ตรง | ทั้งสองแบบ |
| [`/find-better-architecture`](./03-design-and-plan.md#find-better-architecture) | รู้ว่าควร refactor ส่วนใดก่อน จากประวัติจริง | พิมพ์เอง |

## สร้างและพิสูจน์

รายละเอียดอยู่ที่ [04-build-and-verify.md](./04-build-and-verify.md)

| skill | เป้าหมาย | ใครเรียก |
|---|---|---|
| [`/prove-change`](./04-build-and-verify.md#prove-change) | ตรวจเฉพาะจุดที่แก้ด้วยวิธีที่ตรงกับชนิดของจุดนั้น เทียบก่อนกับหลัง | ทั้งสองแบบ |
| [`/write-test-first`](./04-build-and-verify.md#write-test-first) | พิสูจน์บั๊กด้วย test ที่ล้มก่อน แล้วจึงแก้ | ทั้งสองแบบ |
| [`/stress-test`](./04-build-and-verify.md#stress-test) | ให้หลายโมเดลพยายามทำให้พัง และเก็บเฉพาะปัญหาที่รันแล้วเห็นจริง | ทั้งสองแบบ |
| [`/check-benchmark`](./04-build-and-verify.md#check-benchmark) | กันการรายงานหรือตัดสินใจจากตัวเลขที่วัดผิด | ทั้งสองแบบ |
| [`/remove-comments`](./04-build-and-verify.md#remove-comments) | เอา comment ที่ไม่จำเป็นออกก่อนรีวิว โดยผู้ตรวจที่ไม่ได้เขียนมัน | ทั้งสองแบบ |
| [`/create-verification-skill`](./04-build-and-verify.md#create-verification-skill) | ให้ agent ขับแอปจริงและเก็บหลักฐานได้เอง | ทั้งสองแบบ |
| [`/maintain-verification-skill`](./04-build-and-verify.md#maintain-verification-skill) | ทำให้ verification skill ยังตรงกับแอปที่เปลี่ยนไป | ทั้งสองแบบ |
| [`/create-formal-verification-skill`](./04-build-and-verify.md#create-formal-verification-skill) | ตรวจคำสัญญาหนึ่งข้อของโค้ดในกรณีที่ test แทบไม่ไปถึง | ทั้งสองแบบ |
| [`/maintain-formal-verification-skill`](./04-build-and-verify.md#maintain-formal-verification-skill) | กันการตรวจที่ผ่านแต่บรรยายโค้ดเก่า | ทั้งสองแบบ |
| [`/draw-statechart`](./04-build-and-verify.md#draw-statechart) | ให้เจ้าของพฤติกรรมเห็นสถานะและจุดผิดกฎเป็นภาพ | พิมพ์เอง |

## เขียนและบันทึก

รายละเอียดอยู่ที่ [05-write-and-record.md](./05-write-and-record.md)

| skill | เป้าหมาย | ใครเรียก |
|---|---|---|
| [`/clean-prose`](./05-write-and-record.md#clean-prose) | ตัดสำนวน AI และคำที่ไม่บอกอะไรออกจากข้อความ | ทั้งสองแบบ |
| [`/write-docs`](./05-write-and-record.md#write-docs) | เขียนเอกสารที่อ่านเข้าใจในรอบเดียว | ทั้งสองแบบ |
| [`/log-decisions`](./05-write-and-record.md#log-decisions) | ทิ้งบันทึกการตัดสินใจไว้ให้ตรวจงานที่ agent ทำเอง | ทั้งสองแบบ |
| [`/log-work`](./05-write-and-record.md#log-work) | จดงานทุกชิ้นตอนจบ แล้วตอบได้ว่าทำอะไร ทำไม และได้ผลอะไร | ทั้งสองแบบ |
| [`/write-report`](./05-write-and-record.md#write-report) | ได้รายงานที่ทุกประโยคย้อนไปหาบันทึกจริงได้ | พิมพ์เอง |
| [`/create-report-skill`](./05-write-and-record.md#create-report-skill) | ได้ skill ส่วนตัวที่เขียนรายงานประจำในรูปแบบเดิมของคุณเป็นไฟล์ Word | พิมพ์เอง |

## เรียนรู้จากงานที่ทำแล้ว

รายละเอียดอยู่ที่ [06-learn-from-work.md](./06-learn-from-work.md)

| skill | เป้าหมาย | ใครเรียก |
|---|---|---|
| [`/learn-lessons`](./06-learn-from-work.md#learn-lessons) | เก็บบทเรียนจากแชตนี้ลง skill | พิมพ์เอง |
| [`/prevent-mistakes`](./06-learn-from-work.md#prevent-mistakes) | เปลี่ยน repo ให้ความผิดซ้ำเกิดอีกไม่ได้ | พิมพ์เอง |

## Principles

รายละเอียดอยู่ที่ [07-principles.md](./07-principles.md)

| skill | เป้าหมาย | ใครเรียก |
|---|---|---|
| [`/principle-copy-existing-code-first`](./07-principles.md#principle-copy-existing-code-first) | คัดลอกโค้ดที่ทำงานได้มาปรับ แทนการเขียนใหม่จาก mockup | instinct เรียกให้ |
| [`/principle-smallest-change`](./07-principles.md#principle-smallest-change) | แก้ให้น้อยที่สุดที่แก้ปัญหาได้ | instinct เรียกให้ |
| [`/principle-data-shape-first`](./07-principles.md#principle-data-shape-first) | กำหนดโครงสร้างข้อมูลให้ถูกก่อนเขียน logic | instinct เรียกให้ |
| [`/principle-redesign-for-new-requirements`](./07-principles.md#principle-redesign-for-new-requirements) | ออกแบบใหม่เหมือนความต้องการมีมาแต่แรก | instinct เรียกให้ |
| [`/principle-question-the-assumption`](./07-principles.md#principle-question-the-assumption) | ทดสอบสมมติฐานร่วมเมื่อแก้หลายครั้งแล้วยังล้ม | instinct เรียกให้ |
| [`/principle-delete-before-adding`](./07-principles.md#principle-delete-before-adding) | ลบส่วนที่ไม่ใช้ก่อนสร้างเพิ่ม | instinct เรียกให้ |
| [`/principle-keep-code-easy-to-read`](./07-principles.md#principle-keep-code-easy-to-read) | ลดชั้นและ state ที่คนอ่านต้องไล่ตาม | instinct เรียกให้ |
| [`/principle-go-straight-to-target`](./07-principles.md#principle-go-straight-to-target) | ไปที่โครงสร้างปลายทางโดยไม่สร้างของชั่วคราว | instinct เรียกให้ |
| [`/principle-user-experience-first`](./07-principles.md#principle-user-experience-first) | เลือกผู้ใช้ก่อนความสะดวกของคนเขียนโค้ด | instinct เรียกให้ |
| [`/principle-compare-designs-first`](./07-principles.md#principle-compare-designs-first) | เทียบ prototype สองถึงสามแบบก่อนตัดสินใจ | instinct เรียกให้ |
| [`/principle-automate-repetitive-work`](./07-principles.md#principle-automate-repetitive-work) | สร้างเครื่องมือที่ทำหรือพิสูจน์งานแทนการทำมือ | instinct เรียกให้ |
| [`/principle-encode-rules-in-types`](./07-principles.md#principle-encode-rules-in-types) | เก็บกฎไว้ในโครงสร้างข้อมูลแทนเงื่อนไขกระจัดกระจาย | instinct เรียกให้ |
| [`/principle-validate-at-boundaries`](./07-principles.md#principle-validate-at-boundaries) | ตรวจข้อมูลครั้งเดียวตรงจุดที่เข้าระบบ | instinct เรียกให้ |
| [`/principle-make-invalid-states-impossible`](./07-principles.md#principle-make-invalid-states-impossible) | ให้ compiler ปฏิเสธสถานะที่ไม่ควรมี | instinct เรียกให้ |
| [`/principle-safe-to-retry`](./07-principles.md#principle-safe-to-retry) | รันซ้ำกี่ครั้งก็จบที่สถานะเดียวกัน | instinct เรียกให้ |
| [`/principle-replace-old-api-in-one-go`](./07-principles.md#principle-replace-old-api-in-one-go) | ย้ายผู้เรียกและลบ API เก่าในรอบเดียว | instinct เรียกให้ |
| [`/principle-avoid-shared-writes`](./07-principles.md#principle-avoid-shared-writes) | ให้แต่ละตัวเขียนที่ของตัวเอง | instinct เรียกให้ |
| [`/principle-verify-for-real`](./07-principles.md#principle-verify-for-real) | ตรวจของจริงก่อนบอกว่าเสร็จ | instinct เรียกให้ |
| [`/principle-fix-root-causes`](./07-principles.md#principle-fix-root-causes) | แก้ที่จุดแรกที่ระบบทำผิด | instinct เรียกให้ |
| [`/principle-small-verified-steps`](./07-principles.md#principle-small-verified-steps) | ทำทีละหน่วยเล็กและตรวจก่อนไปต่อ | instinct เรียกให้ |
| [`/principle-test-what-users-see`](./07-principles.md#principle-test-what-users-see) | ให้ test ตรวจสิ่งที่ผู้ใช้โค้ดสังเกตได้ | instinct เรียกให้ |
| [`/principle-explain-measurements`](./07-principles.md#principle-explain-measurements) | รู้ว่าอะไรจำกัดตัวเลขก่อนเชื่อมัน | instinct เรียกให้ |
| [`/principle-protect-context`](./07-principles.md#principle-protect-context) | ส่งงานอ่านเยอะให้ subagent เก็บแค่สรุปไว้ | instinct เรียกให้ |
| [`/principle-act-without-asking`](./07-principles.md#principle-act-without-asking) | ทำงานที่ย้อนได้เลยแล้วค่อยแสดงผล | instinct เรียกให้ |
| [`/principle-automate-lessons`](./07-principles.md#principle-automate-lessons) | เปลี่ยนคำสั่งที่พูดซ้ำเป็นการตรวจอัตโนมัติ | instinct เรียกให้ |

## อ่านต่อ

- [คู่มือการใช้งาน](../README.md) สอนตามลำดับงานจริงพร้อมตัวอย่าง prompt
- [โฟลเดอร์ playbook](../../../skills/instinct/playbooks/) เก็บขั้นตอนของงานแต่ละชนิดที่ `/instinct` เลือกใช้
