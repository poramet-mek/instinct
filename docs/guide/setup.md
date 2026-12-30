# ติดตั้งและตั้งค่า

[คู่มือครบตั้งแต่ติดตั้งจนตรวจรับงาน](manual.md) · [คำสั่งและตัวเลือกทั้งหมด](cli-reference.md)

การตั้งค่ามีสี่ส่วน: ติดตั้ง plugin, เลือกโมเดล, บันทึกโปรเจกต์ และตั้งทีมบน Orca ถ้าใช้ สองส่วนแรกทำครั้งเดียวต่อเครื่อง ส่วนที่สามทำครั้งเดียวต่อโปรเจกต์

## 1. ติดตั้ง plugin

### Claude Code

```text
/plugin marketplace add poramet-mek/instinct
/plugin install instinct@instinct
```

หรือจาก terminal:

```text
claude plugin marketplace add poramet-mek/instinct
claude plugin install instinct@instinct --scope user
```

อัปเดตเป็นรุ่นใหม่:

```text
claude plugin marketplace update instinct
claude plugin update instinct@instinct --scope user
```

คำสั่งของ skill ใน Claude Code ขึ้นต้นด้วย `/instinct:` เช่น `/instinct:instinct` และ `/instinct:write-spec`

### Antigravity

ติดตั้งจากสำเนาที่ export ออกมา ไม่ใช่จากโฟลเดอร์ repo ที่กำลังทำงาน:

```text
git archive HEAD | tar -x -C <โฟลเดอร์ปลายทาง>
agy plugin install <โฟลเดอร์ปลายทาง>
```

Antigravity มีงบสำหรับ skill, subagent และ workflow รวมกัน 20,000 token ถ้าเกิน ให้ติดตั้งเฉพาะ skill ที่ใช้ด้วย `node scripts/install.mjs antigravity --skills <a,b>`

### เครื่องมืออื่น

```text
node scripts/install.mjs <claude|cursor|antigravity|gemini|copilot|codex> [--scope project|user] [--dir <project>] [--skills a,b] [--dry-run]
node scripts/install.mjs <harness> --uninstall
```

script ตรวจทุกอย่างก่อนเริ่มแก้ไฟล์ และคืนของเดิมทั้งหมดถ้ามีขั้นใดล้ม มันเขียน `instinct-install.json` ไว้ข้างโฟลเดอร์ skill แทนที่เฉพาะสิ่งที่มันติดตั้งไว้เอง และไม่เขียนทับ skill ที่มันไม่ได้ติดตั้ง

| สิ่งที่พบ | สิ่งที่ script ทำ |
|---|---|
| ไฟล์ที่คุณแก้ และรุ่นใหม่ไม่ได้เปลี่ยนไฟล์นั้น | เก็บฉบับของคุณไว้ที่เดิม |
| ไฟล์ที่คุณแก้ และรุ่นใหม่เปลี่ยนด้วย | ย้ายฉบับของคุณไป `instinct-backup/<เวลา>/` แล้ววางรุ่นใหม่ |
| ไฟล์ที่คุณเพิ่มเอง | ไม่แตะ ยกเว้นรุ่นใหม่มีไฟล์ชื่อเดียวกัน จะย้ายฉบับของคุณไป backup |
| ถอนการติดตั้งขณะมีไฟล์ที่คุณแก้หรือเพิ่ม | ย้ายไฟล์นั้นไป `instinct-backup/<เวลา>/` และบอกชื่อ |
| โฟลเดอร์ `node_modules` ใน skill | ไม่แตะตอนอัปเดต เมื่อถอนหรือเลิกใช้ skill นั้น ย้ายทั้งโฟลเดอร์ไป `instinct-backup/<เวลา>/` เพราะแยกไม่ได้ว่าไฟล์ไหนเป็นของคุณ ถ้าไม่มีไฟล์ของคุณ ลบสำเนานั้นได้ |
| ติดตั้งด้วย script รุ่นเก่า ซึ่งไม่ได้จด hash | อ่านได้ ไฟล์ที่ต่างจากรุ่นใหม่ถูกเก็บใน backup ก่อนเปลี่ยน |
| ไฟล์ที่คุณบันทึกขณะ script กำลังทำงาน | เก็บไว้ที่เดิม หรือย้ายไป `instinct-backup/<เวลา>/` และบอกชื่อ บางกรณีหยุด คืนของเดิม และให้รันใหม่ |
| การรันครั้งก่อนถูกตัดกลางทาง | การรันครั้งถัดไปคืนของเดิมก่อนแล้วทำต่อ ไฟล์อื่นใน `instinct-install.work/` ถูกย้ายไป backup |
| `instinct-install.work/` มีไฟล์แต่ไม่มี journal ที่อ่านได้ | หยุดโดยไม่แก้ไฟล์ และบอกให้ย้ายโฟลเดอร์นั้นออกไปก่อนรันใหม่ |
| โฟลเดอร์ปลายทางเป็น symlink หรือ junction หรือบันทึกชี้ไปที่อื่น | หยุดโดยไม่แก้ไฟล์ |

Codex และ Antigravity ใช้ `.agents/` ร่วมกันในโปรเจกต์ การถอนตัวหนึ่งไม่กระทบไฟล์ที่อีกตัวยังใช้

การติดตั้งด้วย script คัดลอกไฟล์ของ hook มาแต่ไม่ได้เปิดใช้ สำหรับ Claude Code script จะบอกว่า hook ตัวใดยังไม่ได้ต่อใน `settings.json` และต้องเพิ่มบรรทัดใด การติดตั้งเป็น plugin ได้ hook ครบเอง

รายละเอียดของแต่ละเครื่องมืออยู่ใน [adapter](../harness/README.md) Grok และ Pi ยังไม่มีรูปแบบการติดตั้งใน script นี้ เมื่อเป็น worker ใน Orca ทั้งสองไม่ต้องติดตั้ง เพราะใบงานสั่งให้อ่าน `worker.md` จาก path ของ plugin โดยตรง

## 2. เลือกโมเดล

```text
/instinct:setup-models
```

skill นี้ตรวจโมเดลที่คุณใช้ได้ ถามงบการคิด (`small`, `medium`, `large`) แสดงแต่ละบทบาท แล้วเขียนไฟล์ config ใน Claude Code ไฟล์นี้คือ `~/.claude/rules/instinct-models.md`

ไฟล์มีหนึ่งบรรทัดต่อบทบาท:

```text
feature, refactoring: opus xhigh
bug-fix: grok:grok-4.7 high
swarm workers: antigravity:gemini-4-neon high
interrogate reviewers: opus high, grok:grok-4.7 high, antigravity:gemini-4-neon high
```

- ค่าที่ไม่มี `<agent>:` นำหน้า คือโมเดลของเครื่องมือที่คุณรันอยู่
- ค่าที่เขียนเป็น `<agent>:<model>` คือ agent ค่ายอื่นที่รันเป็น worker ของ Orca
- บรรทัดอย่าง `bug-fix S: grok:grok-4.7 medium` กำหนดโมเดลของบทบาทนั้นเฉพาะงานระดับ S
- ลบบรรทัดใดออก บทบาทนั้นกลับไปใช้ค่าเริ่มต้น

## 3. บันทึกโปรเจกต์

```text
/instinct:setup-project
```

สิ่งที่บันทึก:

- ชื่อโปรเจกต์และกลุ่ม กลุ่มคือชุดโปรเจกต์ที่รายงานฉบับเดียวครอบคลุม
- ระบบ ticket: `jira`, `lark`, `github` หรือ `none` งานที่ไม่มี ticket ใช้ `NO-TICKET`
- host ของ repo และนโยบาย PR: เปิดแบบ `ready`, `draft` หรือไม่ใช้ PR วิธี merge และคนที่ต้องขอ review ดู [GitHub, issue และ pull request](github-and-pull-requests.md)
- ภาษาของรายงาน: `th` หรือ `en`
- โหมด: `ask` ให้ agent หยุดถามในแชต หรือ `auto` ให้จดคำถามไว้แล้วทำต่อ และค่า `land` ว่า agent merge เข้า trunk เองได้หรือไม่ ดู [ทำงานโดยไม่ต้องเฝ้า](unattended.md)
- เมื่อบันทึกเป็น `mode: auto` และ `land: never` skill จะรัน `guard.mjs install` ให้ เพื่อให้ git ของ repo นั้นปฏิเสธการขยับ trunk จากทุก agent ไม่มีไฟล์ใดถูก commit
- branch ที่ agent แตกงานออกไปและรวมงานกลับ (`trunk`) กับ branch ที่อยู่เหนือมัน (`upstream`) skill จะถามทุกครั้ง เช่น `develop` ← `develop-<user>` ← `feat/<งาน>` ชุดเทสต์เต็มรันครั้งเดียวตอน `develop-<user>` ขึ้น `develop`
- ที่เก็บเอกสารแต่ละชนิด และโฟลเดอร์อื่นที่ agent ควรอ่าน
- คำสั่งเทสต์ของแต่ละขอบเขต: `focused`, `affected`, `full`

บันทึกอยู่ที่ `~/.instinct/projects.json` นอก repo ทุก worktree ของ repo เดียวกันและทุกเครื่องมือใช้ร่วมกัน ดูบันทึกได้ด้วย:

```text
node skills/instinct/scripts/project/project.mjs show
```

ใน Claude Code hook จะพิมพ์บันทึกนี้และรายชื่องานที่ยังเปิดอยู่ให้เองเมื่อเริ่ม session, resume, clear หรือ compact รายละเอียดอยู่ใน [บันทึกโปรเจกต์ เอกสาร worklog และรายงาน](11-project-records.md)

## 4. ตั้งทีมบน Orca (ถ้าใช้)

Orca รัน agent หลายค่ายพร้อมกัน instinct ใช้ความสามารถนี้ส่งงานแต่ละบทบาทให้ agent ที่ config ระบุ

1. ใส่ค่า `<agent>:<model> <effort>` ในบทบาทที่ต้องการให้ค่ายอื่นทำ ตามตัวอย่างในส่วนที่ 2
2. ตรวจว่าพร้อม:

   ```text
   node skills/instinct/scripts/orca/team.mjs doctor
   ```

   คำสั่งนี้ตรวจว่าอยู่ใน Orca หรือไม่ agent แต่ละตัวติดตั้งแล้วหรือยัง และมีโมเดลที่ระบุหรือไม่ แล้วพิมพ์รายชื่อทีม
3. สั่งงานผ่าน `/instinct:instinct` ตามปกติ captain ส่งงานให้ worker เอง แต่ละ worker ได้ worktree ของตัวเอง และ Orca ปลุก captain เมื่อ worker รายงานกลับ

นอก Orca บทบาทที่ตั้งเป็นค่ายอื่นจะรันด้วยโมเดลของเครื่องมือที่คุณใช้อยู่ และ agent จะบอกหนึ่งครั้ง รายละเอียดอยู่ใน [ชั้นเสริม Orca](../harness/orca.md)

## ตรวจว่าตั้งค่าครบ

| ตรวจ | คำสั่ง | ผลที่ควรได้ |
|---|---|---|
| plugin โหลดแล้ว | `/instinct:instinct-help มี skill อะไรบ้าง` | ได้คำตอบพร้อมลิงก์ |
| โมเดล | เปิดไฟล์ config | มีบรรทัดของบทบาทที่คุณตั้ง |
| โปรเจกต์ | `project.mjs show` | เห็นชื่อ กลุ่ม ที่เก็บเอกสาร และคำสั่งเทสต์ |
| ทีม Orca | `team.mjs doctor` | ทุกบรรทัดขึ้น `ok` |

ถัดไป: [วิธีใช้งาน](usage.md)
