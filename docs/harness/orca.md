# ชั้นเสริม: Orca

Orca ไม่ใช่ harness แต่เป็นที่รัน harness หลายค่ายพร้อมกัน ไฟล์นี้จึงใช้ **คู่กับ** adapter ของค่ายที่คุณรันอยู่ (เช่น `claude-code.md`) ไม่ได้ใช้แทน คำกลางที่มีในตารางด้านล่างให้ใช้ตามไฟล์นี้ คำอื่นใช้ตาม adapter ของค่าย ค่ายที่ไม่มี adapter เช่น Grok ใช้กฎสำรองใน `README.md`

## ใช้เมื่อไร

ใช้เมื่อ shell มีตัวแปร `ORCA_CLI_COMMAND` หรือ `ORCA_TERMINAL_HANDLE` ตัวใดตัวหนึ่ง ไม่มีทั้งคู่ให้ข้ามไฟล์นี้

ด้านล่าง `ORCA` หมายถึงค่าใน `ORCA_CLI_COMMAND` ถ้าไม่มีค่านี้ให้ใช้ `orca` ห้ามรัน `orca` เฉย ๆ บน Linux นอก terminal ของ Orca เพราะจะไปเรียกโปรแกรมอ่านหน้าจอ

ดูก่อนว่าคุณเป็นใคร:

- prompt มี Task ID และ Dispatch ID → คุณเป็น **worker** อ่านเฉพาะหัวข้อ "ถ้าคุณเป็น worker"
- นอกนั้น → คุณเป็น **กัปตัน** (coordinator) รัน `ORCA skills get orchestration` หนึ่งครั้งก่อนเปิด worker ตัวแรก คู่มือนั้นตรงกับ Orca รุ่นที่ติดตั้ง ถ้าขัดกับไฟล์นี้ให้เชื่อคู่มือ

## เลือกระหว่าง worker ของ Orca กับ subagent ของค่าย

| งาน | ใช้ |
|---|---|
| ค้นหา อ่าน หรือสรุปใน workspace เดิม | subagent ของค่าย |
| role หรือ panel seat ที่ระบุค่ายอื่น | worker ของ Orca |
| งานเขียนโค้ดขนานกันที่ต้องแยก checkout | worker ของ Orca |
| ผู้ใช้ขอ worker หรือเอ่ยชื่อ agent | worker ของ Orca |

## ตารางแปลคำ

| คำกลาง | Orca |
|---|---|
| subagent ต่างค่าย | `ORCA orchestration worker-start --environment local --spec-file <file> --task-title '<ชื่องาน>' --worktree <ที่ทำงาน> --agent <id>` |
| named agent `<name>` | ไม่มี flag: ให้ใบงานสั่งอ่าน `<bundle>/agents/<name>.md` ด้วย path เต็ม |
| read-only | ไม่มี flag: เขียนในใบงานว่าห้ามแก้ไฟล์ แล้วตรวจ `git status` เมื่อ worker จบ |
| background | เป็นค่าปกติ: เปิด worker แล้วจบเทิร์น Orca จะปลุกเมื่อมีรายงาน |
| in parallel | เปิดพร้อมกันในคำสั่ง shell เดียว ไม่เกินราว 4 ตัว ดูวิธีจาก `ORCA skills get orchestration --reference references/parallel-start.md` |
| isolated workspace | `--worktree new-child --name <ชื่อสั้น>` ห้ามรัน `git worktree add` เอง |
| shared workspace | `--worktree current` |
| base branch | `--base-branch <ref>` ใช้ได้เฉพาะตอนสร้าง worktree ใหม่ |
| continue subagent | `ORCA orchestration send --to dispatch:<dispatch_id> --subject '<ชื่องาน>' --body-file <file>` |
| attach files | ใส่ path เต็มในใบงาน worker ต่างค่ายไม่เห็นบทสนทนาของคุณ |
| model role / effort | `--model <id> --effort <level>` โดย `--effort` ต้องมี `--model` เสมอ ถ้า agent ไม่รับ effort ให้ตัดออก |
| panel seat `other-vendor` | มีให้ใช้: เลือก agent จาก `ORCA agent installed` และ model จาก `ORCA agent models --agent <id>` |
| coordinator project | แชตของกัปตัน |

"ต่างค่าย" ดูที่ **ผู้ผลิต model** ไม่ใช่ชื่อ agent เพราะ agent ตัวเดียวอาจรัน model ได้หลายค่าย เช่น Grok ที่ตั้งให้ใช้ model ของ Claude ไม่นับเป็นความเห็นต่างค่ายจากกัปตันที่เป็น Claude

## ระบุค่ายใน model config file

ค่าใน `instinct-models.md` ใส่ชื่อ agent นำหน้าได้: `<agent>:<model> <effort>`

```
feature, refactoring: opus xhigh
arena runners: opus high, grok:default
interrogate reviewers: opus high, antigravity:default, grok:default
swarm workers: antigravity:default
```

- ข้อความก่อน `:` ตัวแรกคือ agent id จาก `ORCA agent installed` ค่าที่ไม่มีชื่อนำหน้าหมายถึง model ของค่ายที่รันเซสชันอยู่
- `<agent>:default` หมายถึงใช้ model ที่ agent นั้นตั้งไว้เอง: ไม่ส่งทั้ง `--model` และ `--effort`
- role ที่ระบุค่ายอื่นให้เปิดเป็น worker ของ Orca แม้ playbook จะบอกให้ใช้ `poteto-agent`
- agent ที่ไม่ได้ติดตั้ง หรือเซสชันที่อยู่นอก Orca: ใช้ค่าเริ่มต้นของ role นั้นแทน แล้วบอกผู้ใช้หนึ่งบรรทัด

## ตำแหน่งในทีม

ตำแหน่งคือชื่อเรียกของ role ที่มีอยู่แล้ว ค่ายไหนเล่นตำแหน่งไหนให้ตั้งใน model config file

| ตำแหน่ง | หน้าที่ | role | ที่ทำงาน |
|---|---|---|---|
| กัปตัน | วางแผน แจกงาน ถือไฟล์งาน ตัดสินใจ merge | แชตที่รับคำสั่ง | workspace ปัจจุบัน |
| กองกลาง | เขียนโค้ดหลัก | `feature, refactoring`, `bug-fix` | `new-child` |
| กองหน้า | ทำต้นแบบและทางเลือกอื่น | `arena runners` | `new-child` ตัวละหนึ่ง |
| กองหลัง | หาจุดพังในงานของคนอื่น | `interrogate reviewers` | worktree ของผู้เขียน แบบ read-only |
| ผู้รักษาประตู | รันของจริงก่อนจบงาน | `swarm workers` | worktree ของผู้เขียน หลังผู้เขียนจบงาน |

กองหลังและผู้รักษาประตูต้องไม่ใช่ตัวที่เขียนโค้ดนั้น และควรใช้ model คนละค่ายกับผู้เขียน

## ใบงานของ worker

เขียนใบงานลงไฟล์แล้วส่งด้วย `--spec-file` ให้ครบทุกข้อ เพราะ worker เห็นแค่ไฟล์นี้:

```
Read <path เต็ม>/skills/instinct/worker.md before anything else.

Goal: <ผลที่ผู้ใช้ต้องการ>
Task: <งานของ worker ตัวนี้ พร้อม path เต็มของไฟล์ที่ต้องอ่าน>
May edit: <ไฟล์หรือโฟลเดอร์ หรือ "nothing, read-only">
Done when: <คำสั่งหรือหลักฐานที่พิสูจน์ว่าเสร็จ>
Report: <สิ่งที่ต้องส่งใน worker_done และภาษาที่ใช้>
```

บรรทัด `Report` ต้องส่งต่อกฎภาษาของผู้ใช้ เพราะ agent ต่างค่ายอาจไม่ได้อ่านไฟล์กฎชุดเดียวกัน

## กฎที่ใช้แทน playbook เมื่ออยู่ใน Orca

- **รอ worker:** จบเทิร์นแล้วรอ Orca ปลุก ห้ามใช้ `/loop` หรือสคริปต์วนเช็ก worker ส่วนการเฝ้า CI ของ PR ตาม Watch PR ยังทำได้ เพราะ Orca ไม่ได้ปลุกให้เรื่องนั้น
- **worker เงียบ:** ความเงียบไม่ได้แปลว่าหยุดแล้ว ห้ามเปิดตัวแทนทันที ให้ดู `ORCA orchestration worker-show --dispatch <id>` และทำตาม `references/recovery-and-cleanup.md` ก่อน ไม่อย่างนั้นอาจมีสองตัวแก้งานเดียวกัน
- **ลบ worktree:** ใช้ `ORCA worktree rm --worktree 'id:<worktree id>'` โดยไม่ใส่ `--force` ถ้า Orca ปฏิเสธให้หยุดแล้วถามผู้ใช้ ห้ามใช้ `git worktree remove` หรือ `rm -rf` กับ worktree ที่ Orca ดูแล
- **สิทธิ์ merge:** worker merge ได้เฉพาะ PR ที่ใบงานอนุญาตไว้ชัดเจน
- **สถานะงาน:** ไฟล์ `docs/task/<name>.md` เป็นแผนและหลักฐาน มีกัปตันแก้คนเดียว ส่วน Task ของ Orca บอกแค่ว่า worker ตัวไหนทำอะไรอยู่

## ถ้าคุณเป็น worker

- ทำตามข้อความกำกับงานของ Orca และ `skills/instinct/worker.md` หัวข้อ "Orca worker"
- ไม่ต้องอ่านคู่มือ orchestration และไม่ต้องเปิด playbook ของกัปตัน เว้นแต่ใบงานสั่ง

## สิ่งที่ยังไม่มี

- flag สำหรับ read-only และ named agent
- การเลือก effort โดยไม่ระบุ model
- ข้อมูลว่า worktree บนเครื่องอื่นมีใครใช้อยู่: `worktree-audit.sh` เห็นเฉพาะเครื่องนี้
