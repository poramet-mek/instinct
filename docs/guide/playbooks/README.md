# playbook ทั้งหมด

หน้านี้เป็นสารบัญของ playbook ทั้ง 22 ตัว ใช้ดูว่าเมื่อพิมพ์ `/instinct <งาน>` แล้ว agent จะเดินตามขั้นตอนใด และหยุดรอผู้ใช้ตรงไหน ไฟล์ที่ agent อ่านจริงอยู่ใน [`skills/instinct/playbooks/`](../../../skills/instinct/playbooks/) ถ้าหน้านี้ไม่ตรงกับไฟล์เหล่านั้น ให้ยึดไฟล์เหล่านั้น

## playbook คืออะไร

playbook คือไฟล์ขั้นตอนของงานหนึ่งประเภท แต่ละไฟล์บอกว่า agent รับผิดชอบผลอะไร ทำขั้นไหนก่อน ใช้ skill ใด และรายงานอะไรตอนจบ ผู้ใช้ไม่ต้องเรียก playbook เอง `/instinct` เลือกให้

แชตที่รับคำสั่ง `/instinct` คือ lead ของงาน lead เดินตาม playbook เอง และเปิด subagent ให้ทำส่วนย่อย lead ตรวจ diff ของ subagent ทุกตัวและเขียนสรุปเอง

## `/instinct` เลือก playbook อย่างไร

1. ดูว่ารันอยู่ในเครื่องมือใด เช่น Claude Code หรือ Codex แล้วอ่านไฟล์เทียบคำของเครื่องมือนั้นใน [`docs/harness/`](../../harness/README.md) ถ้ารันใน Orca จะอ่าน [`orca.md`](../../harness/orca.md) เพิ่ม และกฎใน `orca.md` ชนะ playbook
2. อ่านบันทึกโปรเจกต์ด้วย `project.mjs show` เพื่อรู้ที่อยู่ของเอกสาร ระบบ ticket และคำสั่งเทสต์
3. ทวนเป้าหมายของผู้ใช้ พร้อมการแก้ที่เล็กที่สุดที่ถึงเป้าหมาย แล้วทำต่อโดยไม่รอ
4. เทียบงานกับรายชื่อ playbook แล้วคัดลอกขั้นตอนของตัวที่ตรงลง todo list ก่อนเริ่ม
5. งานใหญ่ งานที่กระทบหลายส่วน งานที่ไม่มีคนเฝ้า หรืองานที่ไม่มี playbook ตรง จะไปที่ skill `plan-large-task` ซึ่งออกแบบขั้นตอนเฉพาะงานนั้น

ขั้นที่ 1 และ 2 ทำครั้งเดียวต่อ session

ถ้อยคำบางคำเปลี่ยนเส้นทางหรือวิธีทำงานได้

| คำในคำสั่ง | ผล |
|---|---|
| `don't change any code yet` | ไปที่ investigation |
| `new task` | เลือก playbook ใหม่ ไม่ทำ playbook เดิมต่อ |
| `repro first` | ทำให้อาการเกิดซ้ำก่อนแก้ |
| `don't stop`, `going to bed`, `run until done`, `be fully autonomous` | ทำต่อโดยไม่หยุด |

ไม่ต้องไล่ชื่อ skill ในคำสั่ง เพราะ playbook เรียง skill ไว้แล้ว รายละเอียดการเขียนคำสั่งอยู่ใน[คู่มือบทที่ 2](../02-instinct.md)

## กฎที่ใช้ร่วมกัน

กฎในส่วนนี้มาจาก [`SKILL.md`](../../../skills/instinct/SKILL.md), [`plan-task.md`](../../../skills/instinct/playbooks/plan-task.md) และไฟล์ใน [`references/`](../../../skills/instinct/references/) ใช้กับทุก playbook ที่เข้าเงื่อนไข

### task file มาก่อนการแก้ไฟล์

งานที่จะแก้ไฟล์ในโปรเจกต์ต้องมี `docs/task/<name>.md` ก่อนเริ่ม ไฟล์นี้เก็บเป้าหมาย checklist ตาราง Team และวิธีตรวจผล งานที่อ่านแล้วตอบอย่างเดียวไม่ต้องมี เช่น investigation

lead ติ๊กช่องเมื่อมีหลักฐานของขั้นนั้น การเขียนโค้ดเสร็จยังไม่นับเป็นหลักฐาน เมื่อผู้ใช้เพิ่ม เปลี่ยน หรือตัดงาน lead แก้ checklist ก่อนลงมือ

ถ้า requirement ไม่ชัด ย้ายโค้ดมาจากโปรเจกต์อื่น หรืองานมีหลาย PR `/instinct` จะรัน `write-spec` ก่อนเขียน task file

### ระดับ S, M, L และผู้ตรวจ

lead ให้ระดับกับแต่ละขั้นใน checklist โดยไล่ตารางนี้จากบนลงล่าง และหยุดที่แถวแรกที่ตรง

| ระดับ | เกณฑ์ | ผู้ตรวจ | เทสต์ที่รัน |
|---|---|---|---|
| `L` | พลาดแล้วเสียเงิน ข้อมูล หรือสิทธิ์เข้าถึง หรือย้อนยาก | คณะผู้ตรวจจาก role `interrogate reviewers` | ครบทั้งสามชั้นก่อนเปิด PR |
| `M` | ไม่รู้สาเหตุ แก้หลายส่วน หรือไม่มีเทสต์ที่จับความผิดพลาดได้ | ผู้ตรวจหนึ่งตัวบน model ของ role `swarm workers` | `focused` และ `affected` |
| `S` | ขอบเขตชัด ย้อนง่าย และมีวิธีตรวจ | lead รันเทสต์ | `focused` แล้วรอ CI |

ความเสี่ยงสำคัญกว่าขนาด โค้ดคืนเงินบรรทัดเดียวเป็นระดับ `L` ผู้ตรวจต้องไม่ใช่ตัวที่เขียนขั้นนั้น และมาจากค่ายอื่นเมื่อเครื่องมือรองรับ ขั้นที่ตรวจไม่ผ่านสองครั้งเลื่อนขึ้นหนึ่งระดับและเปลี่ยนผู้ทำ

### ขอบเขตการรันเทสต์

| ชั้น | รันอะไร | ใครรัน | เมื่อไร |
|---|---|---|---|
| `focused` | เทสต์ของไฟล์ที่แก้และของโค้ดที่เรียกไฟล์นั้นโดยตรง | ผู้เขียนขั้นนั้น | หลังจบงานแต่ละหน่วย |
| `affected` | ชุดเทสต์ของทุก module ที่แตะ พร้อม lint และ type check | lead หรือผู้ตรวจหนึ่งตัว | ครั้งเดียว ที่ head ที่พร้อมเปิด PR |
| `full` | ชุดเทสต์ทั้ง repo และการตรวจบนของจริง | CI หรือ lead | เฉพาะจุดตรวจ |

จุดตรวจของ `full` มีสี่จุด: ก่อน merge, ก่อน release หรือ deploy, หลัง rebase ที่มี conflict และเมื่อแตะของกลาง เช่น build config, lockfile, type ที่ใช้ร่วมกัน, schema หรือสิทธิ์เข้าถึง

ถ้า CI รันชุดเต็มบน head เดียวกันแล้ว ให้ใช้ผลนั้น ถ้าชุดเต็มจบในราวสองนาที ให้รันชุดเต็มทุกครั้งและไม่ต้องเลือกชั้น subagent ที่ทำงานขนานกันรันแค่ `focused` ของส่วนตัวเอง

### บรรทัด `**Stop:**`

task file ที่มีขั้นระดับ `M` หรือ `L` ต้องมีบรรทัดที่ขึ้นต้นด้วย `**Stop:**` บรรทัดนี้บอกตัววัดที่แปลว่าถึงเป้าหมาย และงบเป็นจำนวนรอบหรือเวลา ตัวเลขของผู้ใช้มาก่อน ถ้าผู้ใช้ไม่ได้ให้ lead เขียน `3 rounds per step` และแจ้งในคำตอบ

เมื่องบหมดแต่ยังไม่ถึงตัววัด lead หยุด ตั้งสถานะงานเป็น `blocked` แล้วบอกว่าลองอะไรไปแล้วและจะลองอะไรต่อ lead เพิ่มงบเองไม่ได้

### ผู้เขียน task file และ worklog

lead เป็นผู้เขียน task file, สารบัญงาน และ worklog แต่ผู้เดียว subagent รายงานผลกลับมา แล้ว lead ตรวจและติ๊กช่องให้ lead จด worklog หนึ่งรายการเมื่องานติด เมื่อปัญหาทำให้เสียเวลา เมื่องานจบ และเมื่องานที่ไม่มี task file จบ

### closing check

เมื่องานที่แก้ไฟล์กำลังจะจบ lead ตรวจตาม [`closing-check.md`](../../../skills/instinct/references/closing-check.md) เช่น ไฟล์ใน diff เคยแก้บั๊กสามครั้งขึ้นไปใน 90 วัน หรือเอกสารยังพูดถึงชื่อที่ diff เปลี่ยน ผลเป็นคำแนะนำไม่เกินสามข้อพร้อมหลักฐาน และไม่ใช่ด่าน "ไม่มีคำแนะนำ" เป็นผลที่ถูกต้อง งานที่ทุกขั้นเป็น `S` ตรวจเฉพาะเรื่องเอกสาร

### สิ่งที่ทำเอง และสิ่งที่รอผู้ใช้

agent ทำงานที่ย้อนได้ต่อโดยไม่ถาม รวมถึงส่งข้อความในแชตทีมและอัปเดต ticket คำถามที่การรันตอบได้ agent จะทำ prototype แทนการถาม

agent หยุดรอผู้ใช้ในกรณีต่อไปนี้

- การเขียนที่ย้อนไม่ได้ ได้แก่ force-push ไป branch ที่ใช้ร่วมกัน, deploy, ลบข้อมูล และส่งข้อความถึงลูกค้า
- งาน PR เดียวที่มีขั้นระดับ `L` lead แสดงตาราง Team แล้วรอคำอนุมัติก่อนเริ่ม
- งานหลาย PR lead ส่งที่อยู่ของ task file แล้วหยุดจนผู้ใช้สั่งเริ่ม
- PR ที่เปลี่ยนวิธีโต้ตอบกับผู้ใช้ ต้องรอผู้ใช้รีวิวก่อน merge

ในหน้าของแต่ละกลุ่ม ด่านเฉพาะของ playbook ขึ้นต้นด้วยคำว่า **รอผู้ใช้:** playbook ที่ไม่มีคำนี้ไม่ได้ตั้งด่านเพิ่มจากรายการข้างบน

### การส่งงานให้ agent ตัวอื่น

playbook ที่แก้โค้ดส่งงานเขียนให้ subagent โดยเลือก model จาก role ในไฟล์ `instinct-models.md` ซึ่ง `/setup-models` เป็นผู้เขียน

| role | ใช้ใน |
|---|---|
| `feature, refactoring` | feature และ refactoring |
| `bug-fix` | bug-fix |
| `perf-issue` | perf-issue |
| `hillclimb` | optimize-metric |
| `judgment and prose` | งานเขียนและงานตัดสิน |
| `swarm workers` | งานแก้ตามแบบที่ไม่ซับซ้อน และงานตรวจผล |

role ที่ไม่มีบรรทัดในไฟล์ใช้ค่าเริ่มต้น `strong xhigh` ยกเว้น `swarm workers` ที่ใช้ `strong high` ถ้าไม่มีบรรทัดเฉพาะระดับ เช่น `bug-fix S` ขั้นระดับ `S` ลด effort หนึ่งขั้น และขั้นระดับ `L` เพิ่มหนึ่งขั้นแต่ไม่เกิน `xhigh`

เมื่อรันใน Orca ค่าแบบ `<agent>:<model>` ส่งงานให้ agent ของค่ายอื่นได้ lead เปิด worker ด้วย `scripts/orca/team.mjs` แต่ละ worker ได้ worktree ของตัวเองและเห็นเฉพาะงานที่ commit แล้ว กฎใน Orca ต่างจาก playbook สามข้อ

- lead จบเทิร์นแล้วรอ Orca ปลุก ไม่วนเช็ก worker
- worker merge ได้เฉพาะ PR ที่อยู่ในบรรทัด `May merge` ของใบงาน
- worker ที่เงียบไม่ได้แปลว่าหยุด lead ตรวจสถานะก่อนเปิดตัวแทน

นอก Orca ค่าแบบ `<agent>:<model>` ใช้ไม่ได้ agent จะใช้ค่าเริ่มต้นของ role นั้นและแจ้งหนึ่งบรรทัด

## ตาราง playbook

| playbook | ใช้กับงานแบบใด | ผลที่ได้ |
|---|---|---|
| [plan-task](./01-plan-and-session.md#plan-task-วางแผนงาน) | งานที่จะแก้ไฟล์และยังไม่มี task file หรือผู้ใช้ขอแผน | task file พร้อม checklist และตาราง Team |
| [session-pickup](./01-plan-and-session.md#session-pickup-รับงานต่อ) | รับช่วงงานที่ค้างจาก agent หรือ session ก่อน | จุดที่ทำต่อ และงานที่เหลือใน playbook ที่ตรง |
| [pause-safely](./01-plan-and-session.md#pause-safely-พักงาน) | ผู้ใช้สั่งพักงาน | commit `wip:` และหัวข้อ `## Resume` ใน task file |
| [investigation](./02-understand-and-diagnose.md#investigation-หาคำตอบ) | คำถามที่อ่านอย่างเดียว | คำอธิบายพร้อมที่มา หรือข้อแนะนำ |
| [runtime-forensics](./02-understand-and-diagnose.md#runtime-forensics-วินิจฉัยจาก-process-ที่รันอยู่) | อาการที่เกิดอยู่ใน process เช่น memory leak หรือ CPU หมุนเปล่า | สาเหตุพร้อมตำแหน่งในโค้ด ยังไม่แก้ |
| [trace-forensics](./02-understand-and-diagnose.md#trace-forensics-วินิจฉัยจากไฟล์ที่บันทึกไว้) | ไฟล์ profile, trace, spindump หรือ heap snapshot ที่บันทึกไว้แล้ว | สาเหตุพร้อมตำแหน่งในโค้ด ยังไม่แก้ |
| [feature](./03-build-and-fix.md#feature-เพิ่มหรือเปลี่ยนพฤติกรรม) | พฤติกรรมใหม่หรือเปลี่ยนพฤติกรรมเดิม | PR ที่ตรวจบนของจริงแล้ว |
| [bug-fix](./03-build-and-fix.md#bug-fix-แก้บั๊ก) | ข้อผิดพลาดที่ต้องหาสาเหตุ | PR ที่มีหลักฐานก่อนแก้และหลังแก้ |
| [refactoring](./03-build-and-fix.md#refactoring-ปรับโครงสร้าง) | เปลี่ยนโครงสร้างโดยพฤติกรรมเท่าเดิม | PR พร้อมหลักฐานว่าพฤติกรรมไม่เปลี่ยน |
| [prototype](./03-build-and-fix.md#prototype-ทำต้นแบบเพื่อตัดสินใจ) | การตัดสินใจที่ลองทำแล้วตอบได้ | ข้อแนะนำ และต้นแบบที่ใช้แล้วทิ้ง |
| [authoring-a-skill](./03-build-and-fix.md#authoring-a-skill-เขียนหรือแก้-skill) | เขียนหรือแก้ `SKILL.md` | PR ของ skill ที่ตรวจแล้ว |
| [perf-issue](./04-measure-and-improve.md#perf-issue-แก้ความช้า) | ความช้าที่วัดได้ แก้ครั้งเดียว | PR พร้อมตัวเลขก่อนและหลัง |
| [optimize-metric](./04-measure-and-improve.md#optimize-metric-ปรับตัวเลขให้ถึงเป้า) | ปรับตัวเลขหนึ่งตัวให้ถึงเป้าโดยวนหลายรอบ | commit ของทุกรอบที่ได้ผล และบันทึกทุกรอบ |
| [eval](./04-measure-and-improve.md#eval-ทดสอบผลของ-skill-หรือ-prompt) | ทดสอบว่า skill หรือ prompt ที่แก้เปลี่ยนพฤติกรรม agent อย่างไร | ผลตัดสินแบบปิดชื่อ และข้อแนะนำว่าควรใช้หรือไม่ |
| [visual-parity](./04-measure-and-improve.md#visual-parity-ทำหน้าจอให้ตรงต้นแบบ) | หน้าจอที่ต้องตรงกับต้นแบบทุก pixel | component ที่ image diff เป็นศูนย์ |
| [opening-a-pr](./05-ship.md#opening-a-pr-เปิด-pr) | งานเสร็จและพร้อมเปิด PR | PR สถานะ ready พร้อมคำอธิบาย |
| [watch-pr](./05-ship.md#watch-pr-ดูแล-pr-จนพร้อม-merge) | PR ที่เปิดแล้วและมี conflict, review thread หรือ CI ค้าง | PR ที่พร้อม merge หรือรายงานสถานะ |
| [shipping](./05-ship.md#shipping-นำ-pr-ลง-trunk) | นำ PR หรือ stack ที่เขียวแล้วลง trunk | PR ที่ผู้ตรวจอิสระให้ผ่านและ merge แล้ว |
| [worktree-cleanup](./05-ship.md#worktree-cleanup-คืนพื้นที่ดิสก์) | ดิสก์ใกล้เต็มเพราะ worktree หรือ simulator เก่า | พื้นที่ที่คืนได้ และเหตุผลของตัวที่เก็บไว้ |
| [autonomous-run](./06-unattended.md#autonomous-run-ทำต่อจนถึงเงื่อนไขจบ) | งานยาวที่ต้องทำจนเสร็จโดยไม่หยุด | งานที่ผ่านเงื่อนไขจบ และบันทึกทุกรอบ |
| [autopilot](./06-unattended.md#autopilot-ทำคิว-pr-จน-merge) | คิวของ PR ที่ไม่ขึ้นต่อกัน และให้ merge ได้ | PR ในคิวที่ตรวจและ merge แล้ว |
| [autopilot-stack](./06-unattended.md#autopilot-stack-ทำคิว-pr-โดยไม่-merge) | คิวของ PR ที่ผู้ใช้จะ merge เอง | PR ที่ตรวจแล้วและรอผู้ใช้ merge |

เอกสารบางหน้าใน repo เรียก `perf-issue` ว่า perf เรียก `optimize-metric` ว่า hillclimb และเรียก `watch-pr` ว่า babysit ทั้งหมดหมายถึง playbook ตัวเดียวกัน

## หน้าในกลุ่มนี้

1. [วางแผนและคุม session](./01-plan-and-session.md)
2. [ทำความเข้าใจและสืบหาสาเหตุ](./02-understand-and-diagnose.md)
3. [สร้างและแก้](./03-build-and-fix.md)
4. [วัดผลและปรับปรุง](./04-measure-and-improve.md)
5. [ส่งงาน](./05-ship.md)
6. [ทำงานเองต่อเนื่อง](./06-unattended.md)
