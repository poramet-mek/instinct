# ชั้นเสริม: Orca

Orca ไม่ใช่ harness แต่เป็นที่รัน harness หลายค่ายพร้อมกัน ไฟล์นี้จึงใช้ **คู่กับ** adapter ของค่ายที่คุณรันอยู่ (เช่น `claude-code.md`) ไม่ได้ใช้แทน คำกลางที่มีในตารางด้านล่างให้ใช้ตามไฟล์นี้ คำอื่นใช้ตาม adapter ของค่าย Grok ยังไม่มี adapter: ให้ใช้กฎสำรองใน `README.md` คู่กับไฟล์นี้ และอย่าเดาว่าตัวเองเป็น Cursor ไฟล์นี้ชนะทั้ง adapter, playbook และกฎสำรอง

## ใช้เมื่อไร

ใช้เมื่อ shell มีตัวแปร `ORCA_CLI_COMMAND` หรือ `ORCA_TERMINAL_HANDLE` ตัวใดตัวหนึ่ง ไม่มีทั้งคู่ให้ข้ามไฟล์นี้

ด้านล่าง `ORCA` หมายถึงค่าใน `ORCA_CLI_COMMAND` ถ้าไม่มีค่านี้ให้ใช้ `orca-dev` เมื่อมี `ORCA_DEV_REPO_ROOT` นอกนั้นใช้ `orca` ตัวอย่างใช้เครื่องหมาย `'...'` แบบ Bash และ PowerShell ถ้าใช้ `cmd.exe` ให้เปลี่ยนเป็น `"..."`

ดูก่อนว่าคุณเป็นใคร:

- prompt มี Task ID และ Dispatch ID → คุณเป็น **worker** อ่านเฉพาะหัวข้อ "ถ้าคุณเป็น worker"
- นอกนั้น → คุณเป็น **กัปตัน** (coordinator) รัน `ORCA skills get orchestration` หนึ่งครั้งก่อนเปิด worker ตัวแรก คู่มือนั้นตรงกับ Orca รุ่นที่ติดตั้ง ถ้าคำสั่งหรือ flag ขัดกับไฟล์นี้ให้เชื่อคู่มือ ส่วน model ที่ตั้งใน model config file ถือว่าผู้ใช้ระบุไว้แล้ว จึงส่ง `--model` ได้ตามที่คู่มืออนุญาต

## เลือกระหว่าง worker ของ Orca กับ subagent ของค่าย

| งาน | ใช้ |
|---|---|
| ค้นหา อ่าน หรือสรุปใน workspace เดิม | subagent ของค่าย |
| role หรือ panel seat ที่ระบุค่ายอื่น | worker ของ Orca |
| งานเขียนโค้ดขนานกันที่ต้องแยก checkout รวมถึงของ `fan-out-work` และ `compare-solutions` | worker ของ Orca |
| ผู้ใช้ขอ worker หรือเอ่ยชื่อ agent | worker ของ Orca |

## ส่งงานด้วยตัวส่งงาน

role ที่ค่าใน model config file ขึ้นต้นด้วย `<agent>:` ให้เปิดด้วยคำสั่งนี้ ไม่ต้องประกอบ `worker-start` เอง:

```
node <bundle>/skills/instinct/scripts/orca/team.mjs start --role "<role>" --brief <file> [--base <branch>]
```

- ขั้นที่ตาราง Team ในไฟล์งานให้ระดับไว้ ให้เติม `--level <S|M|L>` ตัวส่งงานจะใช้บรรทัด `<role> <ระดับ>` ใน config เช่น `bug-fix S: grok:grok-4.7 medium` ถ้าไม่มีบรรทัดนั้น จะใช้ model เดิมของ role โดยลด effort หนึ่งขั้นสำหรับ `S` และเพิ่มหนึ่งขั้นสำหรับ `L` ถ้าบรรทัดของระดับนั้นเป็น model ของค่ายตัวเอง ตัวส่งงานจะบอกให้เปิดเป็น subagent แทน
- ตัวส่งงานเลือก agent, model และ effort จาก config เติมบรรทัด `Read .../worker.md` แล้วเปิดทุกที่นั่งของ role นั้นพร้อมกัน แต่ละตัวได้ worktree ใหม่จาก branch ปัจจุบัน หรือจาก `--base` เมื่อตรวจงานของคนอื่น
- worker เห็นเฉพาะงานที่ commit แล้ว ถ้างานต้องใช้ไฟล์ที่ยังไม่ commit ให้ commit ก่อน
- `--here` ใช้ workspace ร่วมกัน ได้เฉพาะใบงานที่เขียนว่า `May edit: nothing`
- ถ้าตัวส่งงานหยุดเพราะ agent หรือ model ใช้ไม่ได้ ให้ถามผู้ใช้ ห้ามส่งงานให้ค่ายอื่นแทนเอง
- `doctor` ตรวจว่าพร้อมส่งงานหรือไม่ `report` บอกว่าใครทำอะไรใน session นี้ ทั้ง worker ของ Orca และ subagent ในค่ายเดียวกัน (`--all` แสดงทุกงานใน 24 ชั่วโมง) ให้ใส่ผลของ `report` ในสรุปท้ายงาน
- `cleanup` ลบ worktree และ branch ของ worker ที่ session นี้เปิด เฉพาะตัวที่ลบแล้วไม่มีอะไรหาย ดูหัวข้อ "ลบ worktree" ด้านล่าง
- กัปตันที่ไม่ใช่ Claude Code ต้องเติม `--config <model config file ของค่ายนั้น>`

ใบงานของ subagent ในค่ายตัวเองให้มีบรรทัด `Role: <role>` ตามด้วย `Level: <S|M|L>` เมื่อขั้นนั้นมีระดับ หรือ `Role: none` เมื่อเป็นงานค้นหาหรืองานนอก role ใน Claude Code จะมี hook ปฏิเสธ subagent ที่รับงานใน role ของค่ายอื่น ถ้าตัวส่งงานเปิดไม่สำเร็จ หรือผู้ใช้สั่งให้ใช้ model ของค่ายตัวเอง ให้เพิ่มบรรทัด `Fallback: <เหตุผล>` เหตุผลนี้จะแสดงใน `report`

ตารางด้านล่างใช้กับงานที่ตัวส่งงานไม่ครอบคลุม เช่น ผู้ใช้เอ่ยชื่อ agent ที่ไม่ได้อยู่ใน config หรือส่งงานต่อให้ worker เดิม

## ตารางแปลคำ

| คำกลาง | Orca |
|---|---|
| subagent ต่างค่าย | `ORCA orchestration worker-start --environment local --spec-file <file> --task-title '<ชื่องาน>' --worktree <ที่ทำงาน> --agent <id>` |
| named agent `<name>` | ไม่มี flag: ให้ใบงานสั่งอ่าน `<bundle>/agents/<name>.md` ด้วย path เต็ม ห้ามส่ง `poteto-agent` เป็น `--agent` |
| read-only | ไม่มี flag: เขียนในใบงานว่าห้ามแก้ไฟล์ แล้วเทียบ `git status` ก่อนและหลัง ถ้ามีอะไรเปลี่ยนให้แจ้งผู้ใช้ ห้าม revert ใน workspace ที่คนอื่นใช้อยู่ |
| background | เป็นค่าปกติ: เปิด worker แล้วจบเทิร์น Orca จะปลุกเมื่อมีรายงาน |
| in parallel | เปิดพร้อมกันในคำสั่ง shell เดียว ไม่เกินราว 4 ตัว ดูวิธีจาก `ORCA skills get orchestration --reference references/parallel-start.md` |
| isolated workspace | `--worktree new-child --name <ชื่อสั้น>` ห้ามรัน `git worktree add` เอง แม้ adapter หรือกฎสำรองจะบอกให้ทำ |
| shared workspace | `--worktree current` |
| worktree ที่มีอยู่แล้ว | `--worktree 'id:<worktreeId>'` โดยไม่ใส่ `--name`, `--base-branch` หรือ `--repo` ค่า `worktreeId` คือ `<repoId>::<path>` เต็มจาก `ORCA worktree ps --json` |
| base branch | `--base-branch <ref>` ใช้ได้เฉพาะตอนสร้าง worktree ใหม่ |
| continue subagent | งานต่อบน checkout เดิมใช้ worker เดิมเสมอ ห้ามเปิดตัวที่สองซ้อน: `ORCA orchestration send --to dispatch:<dispatch_id> --subject '<ชื่องาน>' --body-file <file>` |
| attach files | ใส่ path เต็มในใบงาน worker ต่างค่ายไม่เห็นบทสนทนาของคุณ |
| model role / effort | `--model <id> --effort <level>` โดย `--effort` ต้องมี `--model` เสมอ ถ้า model นั้นไม่รับ effort หรือไม่รับระดับนั้น ให้ใช้ระดับสูงสุดที่รับได้ซึ่งไม่เกินที่ตั้งไว้ หรือตัด `--effort` ออก |
| panel seat `other-vendor` | มีให้ใช้: เลือก agent จาก `ORCA agent installed` และ model จาก `ORCA agent models --agent <id> --json` (ดู `isDefault` และ `efforts`) ถ้าดึงรายการไม่ได้ให้ใช้ `<agent>:default` |
| coordinator project | แชตของกัปตัน |

"ต่างค่าย" ดูที่ **ผู้ผลิต model** ไม่ใช่ชื่อ agent เพราะ agent ตัวเดียวอาจรัน model ได้หลายค่าย เช่น Grok ที่ตั้งให้ใช้ model ของ Claude ไม่นับเป็นความเห็นต่างค่ายจากกัปตันที่เป็น Claude ก่อนเปิดที่นั่งต่างค่ายให้เช็กผู้ผลิตของ model ที่จะใช้จริง รวมถึงตัวที่เป็น `isDefault` เมื่อใช้ `<agent>:default`

## ระบุค่ายใน model config file

ค่าใน `instinct-models.md` ใส่ชื่อ agent นำหน้าได้: `<agent>:<model> <effort>`

```
feature, refactoring: opus xhigh
arena runners: opus high, grok:default
interrogate reviewers: opus high, antigravity:default, grok:default
swarm workers: antigravity:default
```

- ข้อความก่อน `:` ตัวแรกคือ agent id จาก `ORCA agent installed` ค่าที่ไม่มีชื่อนำหน้าหมายถึง model ของค่ายที่รันเซสชันอยู่ ถ้าค่ายนั้นไม่มี model ชื่อนี้ เช่นกัปตันเป็น Grok แต่ค่าเป็น `opus` ห้ามส่งไป ให้ใช้ *inherit* แล้วบอกผู้ใช้หนึ่งบรรทัด
- `<agent>:default` เป็นคำพิเศษ หมายถึงใช้ model ที่ agent นั้นตั้งไว้เอง: ไม่ส่งทั้ง `--model` และ `--effort` ห้ามส่ง `--model default` เพราะบางค่ายมี model ชื่อ `default` จริงซึ่งเป็นคนละตัว ถ้าอยากล็อก model ให้เขียนชื่อเต็ม เช่น `grok:grok-4.7 high`
- role ที่ระบุค่ายอื่นให้เปิดเป็น worker ของ Orca แม้ playbook จะบอกให้ใช้ `poteto-agent`
- agent ที่ไม่ได้ติดตั้ง หรือเซสชันที่อยู่นอก Orca: ใช้ค่าเริ่มต้นของ role นั้นแทน แล้วบอกผู้ใช้หนึ่งบรรทัด

## ตำแหน่งในทีม

ตำแหน่งคือชื่อเรียกของ role ที่มีอยู่แล้ว ค่ายไหนเล่นตำแหน่งไหนให้ตั้งใน model config file

| ตำแหน่ง | หน้าที่ | role | ที่ทำงาน |
|---|---|---|---|
| กัปตัน | วางแผน แจกงาน ถือไฟล์งาน ตัดสินใจ merge | แชตที่รับคำสั่ง | workspace ปัจจุบัน |
| กองกลาง | เขียนโค้ดหลัก | `feature, refactoring`, `bug-fix` | `new-child` |
| กองหน้า | ทำต้นแบบและทางเลือกอื่น | `arena runners` | `new-child` ตัวละหนึ่ง |
| กองหลัง | หาจุดพังในงานของคนอื่น | `interrogate reviewers` | `new-child` ที่แตกจาก branch ของผู้เขียน |
| ผู้รักษาประตู | รันของจริงเฉพาะจุดที่งานนั้นแก้ ตาม `skills/prove-change/SKILL.md` ก่อนจบงาน | `swarm workers` | `new-child` ที่แตกจาก branch ของผู้เขียน |

กองหลังและผู้รักษาประตูต้องไม่ใช่ตัวที่เขียนโค้ดนั้น และควรใช้ model คนละค่ายกับผู้เขียน ทั้งสองตำแหน่งตรวจจาก commit ใน worktree ของตัวเองผ่าน `--base-branch <branch ของผู้เขียน>` ผู้เขียนจึงต้อง commit ก่อนส่ง `worker_done` วิธีนี้ทำให้ผู้ตรวจทดลองแก้ได้โดยไม่ชนงานผู้เขียน

## ใบงานของ worker

เขียนใบงานลงไฟล์แล้วส่งด้วย `--spec-file` ให้ครบทุกข้อ แบบนี้ใช้แทนใบงานสั้นใน `skills/instinct/SKILL.md` เพราะ worker เห็นแค่ไฟล์นี้:

```
Read <path เต็ม>/skills/instinct/worker.md before anything else.

Goal: <ผลที่ผู้ใช้ต้องการ>
Task: <งานของ worker ตัวนี้ พร้อม path เต็มของไฟล์ที่ต้องอ่าน>
May edit: <ไฟล์หรือโฟลเดอร์ หรือ "nothing, read-only">
May merge: <เลข PR ที่อนุญาต หรือ "no">
Spots: <จุดที่งานนี้เปลี่ยน วิธีเปิด สิ่งที่เห็นก่อนแก้ และสิ่งที่ต้องเห็นหลังแก้ บรรทัดละจุด>
Done when: <ตาราง proof ของทุกจุดใน Spots ผ่าน และคำสั่ง test ชั้น `focused` ของงานชิ้นนี้ผ่าน>
Report: <สิ่งที่ต้องส่งใน worker_done และภาษาที่ใช้>
```

worker พิสูจน์แค่จุดใน `Spots` ห้ามสั่งให้ worker กวาดทั้งแอป การตรวจว่าทุกงานอยู่ด้วยกันได้เป็นของ agent ตัวเดียวตาม `skills/instinct/playbooks/integration-check.md` หลังรวมงานแล้ว

บรรทัด `Report` ต้องส่งต่อกฎภาษาของผู้ใช้ เพราะ agent ต่างค่ายอาจไม่ได้อ่านไฟล์กฎชุดเดียวกัน

## กฎที่ใช้แทน playbook เมื่ออยู่ใน Orca

- **รอ worker:** จบเทิร์นแล้วรอ Orca ปลุก ห้ามใช้ `/loop` หรือสคริปต์วนเช็ก worker ส่วนการเฝ้า CI ของ PR ตาม Watch PR ยังทำได้ เพราะ Orca ไม่ได้ปลุกให้เรื่องนั้น
- **worker เงียบ:** ความเงียบไม่ได้แปลว่าหยุดแล้ว ห้ามเปิดตัวแทนทันที ให้ดู `ORCA orchestration worker-show --dispatch <id>` และทำตาม `ORCA skills get orchestration --reference references/recovery-and-cleanup.md` ก่อน ไม่อย่างนั้นอาจมีสองตัวแก้งานเดียวกัน
- **ลบ worktree:** กัปตันเป็นคนลบ worktree ของ worker ที่ตัวเองเปิด เมื่อรวมงานของ worker เข้า branch ของงานแล้วและงานปิด ให้รัน `team.mjs cleanup` ก่อนตอบผู้ใช้ คำสั่งนี้ลบเฉพาะ worktree ที่ `team.mjs start` ของ session นี้เปิด (`--all` รวมของ session อื่นใน repo เดียวกัน) และลบเมื่อครบสามข้อ: worker จบแล้ว, ไม่มีการแก้ไฟล์ที่ git ติดตามค้างอยู่, และ commit ทุกตัวอยู่ใน branch อื่นหรืออยู่ใน branch ของกัปตันแล้ว (`--into <ref>` เปลี่ยน branch ที่ใช้เทียบ) lockfile ที่ Orca สร้างตอนตั้ง worktree เช่น `pnpm-lock.yaml` ไม่นับเป็นงานค้าง ไฟล์ใหม่อื่นที่ยังไม่ถูก commit จะถูกบอกชื่อ ให้เปิดดูก่อน ถ้าไม่มีอะไรต้องเก็บจึงรันซ้ำด้วย `--drop-untracked` ตัวที่ไม่ครบจะถูกเก็บไว้พร้อมเหตุผล ให้บอกผู้ใช้ในคำตอบว่าเหลือตัวใดและเพราะอะไร `--dry-run` แสดงผลโดยไม่ลบ ถ้าต้องลบเองทีละตัวใช้ `ORCA worktree rm --worktree 'id:<worktreeId>'` โดยไม่ใส่ `--force` ถ้า Orca ปฏิเสธให้หยุดแล้วถามผู้ใช้ ห้ามใช้ `git worktree remove` หรือ `rm -rf` กับ worktree ที่ Orca ดูแล worker ไม่ลบ worktree เอง
- **สิทธิ์ merge:** worker merge ได้เฉพาะ PR ที่อยู่ในบรรทัด `May merge` ไม่มีบรรทัดนี้แปลว่าไม่ได้ กฎนี้ใช้กับ playbook ที่ให้เจ้าของ PR merge เองด้วย เช่น Autopilot และ Shipping
- **สถานะงาน:** ไฟล์ `docs/task/<name>.md` เป็นแผนและหลักฐาน มีกัปตันแก้คนเดียว ส่วน Task ของ Orca บอกแค่ว่า worker ตัวไหนทำอะไรอยู่

## ถ้าคุณเป็น worker

- ทำตามข้อความกำกับงานของ Orca และ `skills/instinct/worker.md` หัวข้อ "Orca worker"
- ไม่ต้องอ่านคู่มือ orchestration และไม่ต้องเปิด playbook ของกัปตัน เว้นแต่ใบงานสั่ง

## สิ่งที่ยังไม่มี

- flag สำหรับ read-only และ named agent
- การเลือก effort โดยไม่ระบุ model
- ข้อมูลว่า worktree บนเครื่องอื่นมีใครใช้อยู่: `worktree-audit.sh` เห็นเฉพาะเครื่องนี้
