# คู่มือ Instinct ตั้งแต่ติดตั้งจนตรวจรับงาน

[โปรไฟล์และการเชื่อม Game-Studios](domain-workflows.md) · ตัวอย่างแผนเดิมใช้ได้เมื่อยังไม่ได้ตั้งโปรไฟล์ หากตั้งแล้วให้ใช้ template ที่สร้างจากโปรเจกต์นั้น

**ตัวอย่างพร้อม Prompt และแผนทดสอบ** [เกมและสมดุลร้านค้า](case-game.md) · [ระบบทั่วไปและการจองห้อง](case-general.md) · [ระบบหลังบ้านและการอนุมัติคืนเงิน](case-backoffice.md)

สำหรับผู้ใช้และผู้ดูแลเครื่อง อ้างอิงซอร์สรุ่น `670c4ec` ที่เพิ่ม Workflow Effectiveness ตรวจรุ่นที่มีจริงด้วย Git และบันทึกติดตั้ง เพราะเลขเวอร์ชันอาจเหมือนกันหลาย commit

**ถ้าติดตั้งแล้ว** เปิดแชตใหม่ในโฟลเดอร์โปรเจกต์ ตรวจตามข้อ 3 แล้วลองข้อความในข้อ 5 ก่อน หนึ่งงานใช้แชตเดียวได้ ผู้ใช้ไม่จำเป็นต้องกรอก JSON เอง ให้ Agent ทำตามข้อ 6 แล้วเปิดหลักฐานตามข้อ 8

| เป้าหมาย | อ่านต่อ |
|---|---|
| เลือกวิธีลงและจัดการเครื่องหลายตัว | ข้อ 1–3 และ [รายละเอียดการติดตั้ง](setup.md) |
| ตั้งโปรเจกต์และสั่งงาน | ข้อ 4–5 และ [การทำงานประจำวัน](usage.md) |
| วางแผน ตรวจงาน และวัดผล | ข้อ 6–9 และ [การอ่านหลักฐาน](evidence.md) |
| อัปเดต ถอน กู้คืน หรือหาสาเหตุ | ข้อ 10–11 |
| เปิดดูตัวเลือกทุกคำสั่ง | [คำสั่งและพารามิเตอร์](cli-reference.md) |
| เลือกงานเฉพาะทาง | [64 สกิล](skills/README.md) · [Playbook](playbooks/README.md) · [วิธีใช้แต่ละโปรแกรม](../harness/README.md) |

## 1. เลือกวิธีติดตั้งและเตรียมเครื่อง

Instinct ให้คำแนะนำผ่านสกิล มีสคริปต์สำหรับทดสอบและเก็บหลักฐาน และมี Hook ให้ต่อเพิ่ม โปรแกรม Agent กับบัญชีโมเดลต้องมีอยู่แล้ว การลงไฟล์อย่างเดียวไม่เปิด Hook ไม่เรียกโมเดล และไม่ทำให้ทุกแชตทำตามขั้นตอนโดยอัตโนมัติ

- ถ้าต้องการ Claude Code ผ่าน Marketplace ใช้ [ขั้นตอนของ Claude](setup.md) แล้วเรียก `/instinct:instinct` รุ่นที่เผยแพร่อาจตามหลัง branch ในเครื่อง
- ถ้าต้องการรุ่นจาก Git ที่เลือกเอง หรือใช้หลายโปรแกรม ให้ใช้ตัวติดตั้ง Node ด้านล่าง ใน Claude ที่ลงแบบไฟล์เรียก `/instinct` อย่าลงซ้ำสองวิธีในโปรไฟล์เดียวโดยไม่ตรวจว่าแชตโหลดจากที่ใด
- เตรียม Git และ Node.js 18 ขึ้นไปตามข้อกำหนดของตัวติดตั้ง แนะนำทดสอบด้วย Node 24 ขึ้นไปสำหรับชุดคำสั่งในคู่มือนี้ เครื่องมืออย่าง Bun, Cargo, pnpm และเบราว์เซอร์ขึ้นกับสกิลหรือโปรเจกต์นั้น อ่านคำสั่งก่อนติดตั้ง dependency

ตัวอย่างใช้ PowerShell เปลี่ยนพาธตัวอย่างเป็นโฟลเดอร์จริง ตัวแปรอยู่เฉพาะหน้าต่างนี้ `$Src` คือซอร์ส Instinct ส่วน `$Repo` คือโปรเจกต์ที่ต้องการให้ Agent ทำงาน **อย่าใช้สองพาธสลับกัน**

```powershell
git --version
node --version
# เฉพาะกรณียังไม่มีซอร์ส ให้สร้างสำเนาในโฟลเดอร์ใหม่
git clone https://github.com/poramet-mek/instinct.git C:\Dev\instinct
```

```powershell
$Src = 'C:\Dev\instinct'
$Repo = 'C:\Dev\my-app'
$Install = Join-Path $Src 'scripts/install.mjs'
git -C $Src status -sb
git -C $Src log -1 --oneline
git -C $Repo status -sb
node $Install --help
```

หากใช้สำเนาที่ทีมส่งให้ ข้ามการ clone และชี้ `$Src` ไปยังสำเนานั้น ตรวจว่า `skills/instinct/scripts/project/workflow.mjs` มีอยู่ ถ้าไม่มี ให้ขอรุ่นที่รวมฟีเจอร์นี้จากผู้ดูแลก่อนใช้ข้อ 6 การ clone จากสาขาสาธารณะอาจยังไม่มี commit ในเครื่องทีม อย่าสลับ branch ทับงานที่ค้าง

## 2. ติดตั้งจากซอร์ส

เลือก **หนึ่งขอบเขตต่อโปรแกรม** ค่าเริ่มต้นคือ `project` ที่โฟลเดอร์ปัจจุบัน ระบุให้ชัดทุกครั้ง `user` มีผลกับบัญชีผู้ใช้ปัจจุบัน ส่วน `project` สร้างไฟล์ใต้โปรเจกต์และอาจปรากฏใน Git

| ค่าให้ตัวติดตั้ง | โปรแกรม | user ใต้โฮม | project ใต้โปรเจกต์ |
|---|---|---|---|
| claude | Claude Code | .claude | .claude |
| codex | OpenAI Codex | .agents | .agents |
| antigravity | Antigravity | .gemini/config | .agents |
| cursor | Cursor | .cursor | .cursor |
| copilot | GitHub Copilot | .copilot | .github |
| gemini | Gemini CLI | .gemini | .gemini |

ใต้รากแต่ละแห่งมี `skills/`, `docs/instinct/` และ `instinct-install.json` ตัว Agent อยู่ใน `agents/` ยกเว้น Codex ใช้ `.codex/agents/` ใต้โฮมหรือโปรเจกต์ ระวัง Codex กับ Antigravity ใช้ `.agents` ร่วมกันในระดับโปรเจกต์

```powershell
# ทางเลือก A ลง Codex ให้ผู้ใช้ปัจจุบัน ตรวจรายการก่อนสั่งบรรทัดจริง
node $Install codex --scope user --dry-run
node $Install codex --scope user

# ทางเลือก B ลงเฉพาะในโปรเจกต์
node $Install codex --scope project --dir "$Repo" --dry-run
node $Install codex --scope project --dir "$Repo"
```

**ลงหลายโปรแกรมในบัญชีเดียว** ใช้แทน A/B เลือกเฉพาะโปรแกรมที่ต้องการ รันรอบจำลองให้ครบก่อน ดูไฟล์ที่จะสำรองหรือย้ายออก แล้วค่อยรันรอบจริงทีละตัว หากตัวใดล้ม ตัวก่อนหน้านั้นที่สำเร็จแล้วจะยังเป็นรุ่นใหม่

```powershell
$Apps = 'claude','codex','antigravity','cursor','copilot','gemini'
foreach ($App in $Apps) {
  node $Install $App --scope user --dry-run
  if ($LASTEXITCODE -ne 0) { throw "ตรวจไม่ผ่าน $App" }
}
```

```powershell
foreach ($App in $Apps) {
  node $Install $App --scope user
  if ($LASTEXITCODE -ne 0) { throw "ติดตั้งไม่สำเร็จ $App" }
}
```

ไม่ใส่ `--skills` จะลงทั้งชุด ถ้าต้องการเฉพาะบางสกิล ลอง `node $Install claude --scope user --skills "instinct,check-impact,prove-change" --dry-run` ก่อน รายการนี้เป็นชุดที่ต้องการให้เหลือ การละชื่อเดิมอาจถอนสกิลนั้น รวม `instinct` เพื่อให้มี CLI และตรวจว่าสกิลที่อ้างถึงมีครบ อย่าใช้รายการว่างแทนการถอน

บน macOS หรือ Linux ใช้ชื่อโฟลเดอร์เดียวกันภายใต้ `$HOME` ตัวอย่าง Bash ต่อไปนี้ใช้แทนตัวแปร PowerShell ในขั้นต้น

```bash
SRC="$HOME/src/instinct"
REPO="$HOME/src/my-app"
node "$SRC/scripts/install.mjs" codex --scope user --dry-run
# ตรวจรายการก่อนใช้คำสั่งจริง
node "$SRC/scripts/install.mjs" codex --scope user
P="$HOME/.agents/skills/instinct/scripts/project"
cd "$REPO"
node "$P/health.mjs" check --reference "$SRC" --probe
```

## 3. ยืนยันการติดตั้งและเชื่อม Agent

เปิด Session ใหม่ ตั้ง `$Root` ตามตาราง ตัวอย่างใช้ Codex แบบ user สำหรับ Claude ใช้ `Join-Path $HOME '.claude'` ถ้าลงระดับ project เปลี่ยน `$HOME` เป็น `$Repo` ด้วย

```powershell
$Root = Join-Path $HOME '.agents'
$P = Join-Path $Root 'skills/instinct/scripts/project'
Set-Location -LiteralPath $Repo
Get-Content (Join-Path $Root 'instinct-install.json') -Raw | ConvertFrom-Json | Select-Object version,commit
node "$P/health.mjs" check --reference "$Src" --probe --discover
node "$P/project.mjs" show --json
```

อ่านผลแยกกัน `files` มีบันทึกติดตั้ง, `integrity` ไฟล์ตรงกับบันทึก, `script` เรียกตัวรันได้, `program` พบแอป, `discovered` แอปมองเห็น, `invoked` มีร่องรอยเปิดสกิล, `runtime` มีสคริปต์ทำงานภายใต้โปรแกรมนั้น ค่า `unknown` คือยังไม่มีข้อมูลยืนยัน สั่ง `--probe` เพื่อตรวจสคริปต์และรุ่นโปรแกรม ส่วน `--discover` สอบถามเฉพาะโปรแกรมที่รองรับโดยไม่เรียกโมเดล สำหรับการลงเฉพาะโปรเจกต์ให้ตรวจ manifest และเรียกสคริปต์จากรากนั้นด้วย ผลสแกนระดับผู้ใช้อาจเป็นคนละสำเนา

ทดสอบในแชตใหม่ด้วยข้อความ “ใช้สกิล instinct อ่านข้อมูลโปรเจกต์ด้วย project.mjs show แล้วบอกพาธ SKILL.md และชื่อ branch โดยไม่แก้ไฟล์” ตรวจประวัติการเรียกเครื่องมือประกอบ คำขอในแชตอาจมีค่าใช้โมเดลตามบัญชี

### Claude Hook และ Orca

```powershell
node "$P/health.mjs" hooks --config "$HOME/.claude"
node "$P/guard.mjs" status
```

คำสั่งแรกแสดงสิ่งที่ควรเพิ่ม ตรวจพาธและสำรอง `settings.json` ก่อนรวมรายการที่ขาดเข้ากับ `hooks` เดิม อย่าแทนทั้งไฟล์หรือเพิ่มตัวเดิมซ้ำ เปิดแชตใหม่แล้วตรวจอีกครั้ง ตัวที่สองตรวจ Git guard ของโปรเจกต์ ซึ่งแยกจาก Claude Hook

| Hook | เวลาทำงานและหน้าที่ |
|---|---|
| project-session | SessionStart ส่งข้อมูลโปรเจกต์ งานค้าง และคำแนะนำ Workflow สำหรับโปรเจกต์ที่ลงทะเบียน |
| project-subagent | SubagentStart เตือน worker ให้ใช้ตัวรันเทสต์ |
| trunk-guard | PreToolUse ตรวจ Bash และ PowerShell ตามนโยบาย branch หลัก |
| orca-prompt | UserPromptSubmit บอกบทบาททีม Orca |
| orca-compact | SessionStart หลังย่อบริบท ทวนบทบาท |
| orca-agent | PreToolUse ตรวจการส่งงาน Agent หรือ Task ตามบทบาทที่ตั้ง |

Orca ใช้โปรไฟล์ของ Agent ตรวจ `health.mjs check` ว่าลิงก์ไปที่ใด ตรวจ Hook ของแต่ละโปรไฟล์ด้วย `hooks --config` ตามพาธที่ผลตรวจแสดง Grok และ OpenCode อาจใช้สกิลร่วมจากโฟลเดอร์อื่น ทั้งสามไม่มีชื่อติดตั้งโดยตรงในสคริปต์นี้ ดู [การตั้งทีม Orca](../harness/orca.md) ก่อนจ่ายงานต่างโมเดล

## 4. ตั้งโมเดลและลงทะเบียนโปรเจกต์

เปิด Agent ในโฟลเดอร์โปรเจกต์ ใช้ `/setup-models` ครั้งแรกเพื่อเลือกงบคิดและบทบาท ถ้าลง Claude ผ่าน Marketplace ใช้ `/instinct:setup-models` ตรวจชื่อรุ่นที่บัญชีใช้ได้ ใน Claude ไฟล์อยู่ที่ `~/.claude/rules/instinct-models.md` โปรแกรมอื่นดู [ตารางของแต่ละโปรแกรม](../harness/README.md) แล้วใช้ `/setup-project` หรือ `/instinct:setup-project` สำหรับแต่ละโปรเจกต์ ถ้าไม่มีเมนู slash ให้ระบุชื่อสกิลในข้อความและดูว่ามีการเปิดไฟล์จริง

ตรวจของเดิมก่อนเสมอ ถ้าเคยลงทะเบียนแล้ว อย่าตั้งชื่อหรือกลุ่มใหม่เพื่อทดลอง เพราะข้อมูลเดิมอาจถูกย้าย

```powershell
Set-Location -LiteralPath $Repo
git branch --show-current
node "$P/project.mjs" show
node "$P/project.mjs" detect
node "$P/project.mjs" list
node "$P/project.mjs" audit
```

`detect` สำรวจไฟล์ `show` อ่านค่าปัจจุบัน `list` แสดงรายการที่ลงทะเบียน `audit` แสดงค่าที่ขาด ตัวอย่างต่อไป **เขียนการตั้งค่าจริง** สำหรับโปรเจกต์ใหม่ที่มี branch main และใช้ Node test เท่านั้น เปลี่ยนคำสั่งให้ตรงกับโปรเจกต์ ห้ามคัดลอกทับโปรเจกต์ที่ตั้งไว้แล้ว

```powershell
node "$P/project.mjs" set --name demo-app --group demo --lang th --tracker none --mode ask --land never --trunk main --upstream none --release none --full-on release,deploy --test "focused=node --test test/smoke.test.mjs" --test "affected=node --test test/price.test.mjs" --test "full=node --test"
node "$P/project.mjs" show --json
node "$P/test-runs.mjs" policy --event task-start
```

- `trunk` คือฐานของงาน `upstream` คือ branch ถัดขึ้นไป `release` คือ branch สำหรับออกรุ่น ใช้ `none` เมื่อไม่มี `full-on` ระบุคู่ต้นทางและปลายทางหรือ event เช่น `develop:main,release,deploy`
- `mode ask` ให้เจ้าของตอบข้อสงสัย `auto` ให้ Agent บันทึกข้อสงสัยแล้วทำส่วนที่ไม่ติดขัดต่อ `land never` ห้ามรวมเอง `verified` ยังต้องผ่านกฎที่โครงการกำหนด การตั้งค่าไม่ได้อนุญาตให้เผยแพร่หรือส่งข้อมูลออกเอง
- ใช้ `--docs "task=docs/task"` ระบุที่เก็บงาน และ `--read "docs/api=สัญญา API"` บอกสิ่งที่ต้องอ่าน ตั้ง `--forge`, `--pr`, `--merge-method` และ `--reviewers` ตาม [คู่มือ Git และ PR](github-and-pull-requests.md)
- ข้อมูลส่วนตัวของ Instinct ปกติอยู่ที่ `~/.instinct` หรือ `INSTINCT_HOME` ถ้ากำหนดไว้ แยกจากสกิลที่ติดตั้งและไฟล์ใน Git อย่าเอาโฟลเดอร์นี้ขึ้น repo อ่านเพิ่มที่ [ทะเบียนและรายงาน](11-project-records.md)

## 5. สั่งงานจริงในแชต

เริ่มด้วยผลที่ต้องการ ขอบเขต เกณฑ์รับ และสิ่งที่ไม่อนุญาต ระบุชื่อสกิลตามวิธีติดตั้ง ตัวอย่างนี้ใช้แบบไฟล์

```text
/instinct ตรวจปัญหาราคาแสดงผิดเมื่อจำนวนเป็นศูนย์
ก่อนแก้ให้ทำซ้ำได้ ระบุ input และผลที่ควรได้ แล้วเขียน test ที่ล้มก่อน
แก้เฉพาะตัวคำนวณกับ test ไม่เปลี่ยน API
ใช้ workflow วางแผนก่อนแก้ และ test-runs ตาม policy
รวมข้อค้นพบครั้งเดียว แนบ run ID และรายการที่ยังไม่ได้ตรวจ
ห้าม merge, push หรือ deploy
```

| งาน | ข้อความที่ใช้ต่อจากชื่อสกิล |
|---|---|
| สำรวจระบบ | อธิบายเส้นทางข้อมูลจากปุ่มบันทึกถึงฐานข้อมูล พร้อมอ้างไฟล์ ห้ามแก้ไข |
| เพิ่มฟีเจอร์ | เพิ่มตัวกรองสถานะ ต้องล้างค่าได้ ใช้คีย์บอร์ดได้ และไม่ทำให้หน้ามือถือล้น |
| ตรวจงาน | ตรวจ diff เทียบเกณฑ์ในไฟล์งาน จัดกลุ่มตามสาเหตุ ระบุวิธีทำซ้ำและข้อจำกัด ห้ามแก้โค้ด |
| รับช่วง | อ่านไฟล์งาน ผลรัน และ Git status บอกสิ่งที่ค้างก่อนทำต่อ ห้ามทำซ้ำสิ่งที่มีหลักฐานใช้ได้ |
| ทำงานต่อเนื่อง | ทำเฉพาะรายการที่ตกลงไว้ เก็บคำถามที่ขวางบางส่วนไว้ และหยุดก่อนขั้นที่ต้องอนุมัติ ดู [งานอัตโนมัติ](unattended.md) |

งานแก้ไฟล์ให้มีเป้าหมายและ checklist ในไฟล์งานตามที่ตั้งไว้ ปกติใช้ `docs/task/<ชื่อ>.md` ระบุ `type: task` และ `status: in progress` ใน frontmatter บันทึกหลักฐานก่อนติ๊กเสร็จ แยกไฟล์ทดลองไว้ที่ `.scratch/<ชื่อ>/` ตรวจด้วย `git status` ว่าไฟล์ส่วนตัวไม่ถูกเพิ่มเข้า commit โดยไม่ตั้งใจ

## 6. Workflow Effectiveness ตั้งแต่แผนถึงรายงาน

Agent เลือกประเภทจากเป้าหมาย แล้วส่งข้อมูลให้ CLI ตัว CLI ไม่อ่านข้อความในแชตเพื่อทายประเภทเอง ตารางนี้บอกสิ่งที่ระบบแนะนำ

| kind | เมื่อใช้ | สกิล |
|---|---|---|
| bug | แก้บั๊ก | write-test-first, prove-change |
| recurring | ปัญหากลับมาอีก | write-test-first, prevent-mistakes, learn-lessons, prove-change |
| feature | เพิ่มความสามารถ | design-code, check-impact |
| refactor | ปรับโครงสร้าง | check-impact, prove-change |
| decision | เปลี่ยนกฎตัดสิน | stress-test, check-impact |
| performance | วัดหรือปรับความเร็ว | check-benchmark |
| large | หลายส่วนที่ต้องประสาน | plan-large-task, fan-out-work |
| docs | เอกสาร | write-docs |

เลือก `impact` ตามส่วนที่ได้รับผลกว้างที่สุด `docs` ใช้ได้กับ kind docs เท่านั้น กรณีแก้คำผิดเล็กน้อยตรวจเอกสารโดยตรงได้

| impact | ชื่อ check ที่ต้องมีในรายงาน |
|---|---|
| docs | docs-check |
| local | focused |
| shared | affected และ integration |
| core หรือ release | full |

`risks` ใส่ได้หลายข้อ ได้แก่ `integrity` ความถูกต้องของข้อมูล, `installer` การติดตั้ง, `deletion` การลบ, `verdict` การตัดสินผ่านหรือล้ม, `multi-system` หลายระบบ เมื่อมีความเสี่ยงอย่างน้อยหนึ่งข้อ หรือเป็น decision, core หรือ release ให้ใช้ผู้ตรวจแยกและมีกรณี `normal`, `invalid`, `recovery` งานอื่นต้องมี `normal` อย่างน้อยหนึ่งข้อ เพิ่มกรณีชื่ออื่นได้โดยไม่ซ้ำ

### ทดลองสร้างแผนโดยไม่แตะไฟล์โปรเจกต์

ใช้ PowerShell ร่วมกับ `$P` จากข้อ 3 ตัวอย่างเขียนลงโฟลเดอร์ใหม่ใต้พื้นที่ชั่วคราวเท่านั้น สำหรับงานจริงใช้พื้นที่ส่วนตัวของงาน เก็บแผนเดิมไว้ก่อนเริ่มแก้ ผูกชื่อ task กับ worklog และการรันเทสต์

```powershell
$Job = Join-Path ([IO.Path]::GetTempPath()) ("instinct-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $Job | Out-Null
$Plan = Join-Path $Job 'plan.json'
$Report = Join-Path $Job 'report.json'
@{
  task='price-zero'
  scope='คำนวณยอดรวมเมื่อจำนวนเป็นศูนย์'
  kind='bug'
  impact='local'
  risks=@()
  cases=@(@{id='normal'; input='ราคา 20 จำนวน 0'; expected='ยอดรวม 0'})
} | ConvertTo-Json -Depth 10 | Set-Content $Plan -Encoding utf8
$Route = node "$P/project.mjs" workflow --plan "$Plan" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'ตรวจแผนก่อนทำต่อ' }
$Route | ConvertTo-Json -Depth 10
$Route.template | ConvertTo-Json -Depth 10 | Set-Content $Report -Encoding utf8
$Report
```

เปิดไฟล์ที่พิมพ์ออกมาด้วยตัวแก้ไขข้อความ กรอกตามหลักฐานจริง ห้ามนำแผนทั้งก้อนไปแทน template และอย่าเขียนทับรายงานเดิมเมื่อกลับมาทำต่อ

| ช่อง | สิ่งที่ต้องกรอก |
|---|---|
| planId | คงค่าจาก template ถ้าขอบเขตหรือสกิลที่พบเปลี่ยนให้เปรียบเทียบแผนใหม่และเก็บฉบับเก่า |
| implementer, revision | รหัสผู้ทำจริงและรุ่นที่ตรวจ เช่น commit เต็ม งานที่ยังมีไฟล์เปลี่ยนให้บอกข้อจำกัดแยกไว้ |
| skills | ทุกรายการใส่ action เป็น used, skipped หรือ failed พร้อม evidence ที่ชี้การเรียกและผล หรือเหตุผลที่ข้ามกับวิธีทดแทน สกิลที่หาไม่พบห้ามอ้างว่าใช้แล้ว |
| cases | เก็บ id เดิม ใส่ revision, actual, result เป็น pass หรือ fail และ evidence ของแต่ละกรณี |
| runs | เก็บตามลำดับเวลา ใส่ check, revision, result เป็น pass, fail หรือ infra และ evidence เช่น run ID ระบุ infra เฉพาะเมื่อพิสูจน์สาเหตุได้ |
| review | ถ้าต้องตรวจแยก ให้คนหรือ Agent อีกตัวอ่านแผน diff และหลักฐาน ใส่ reviewer, revision, scope ตรงแผน, result เป็น pass หรือ fail และ evidence ห้ามเปลี่ยนชื่อผู้ทำเพื่อให้ผ่าน |
| findings | ถ้าไม่มีใช้ [] ถ้ามีใส่ severity, likelihood, source, detail ทุกข้อ P0/P1 ขวางการส่งมอบ P2/P3 ต้องมี followUp ที่ติดตามได้ |

```powershell
node "$P/project.mjs" workflow --plan "$Plan" --report "$Report"
$LASTEXITCODE
```

- `2` ข้อมูลไม่ถูกต้อง เช่น template ยังว่าง แผนเปลี่ยน หรือ id ซ้ำ อ่านข้อความแล้วแก้ข้อมูลจริง
- `1 BLOCKED` รายงานยังขาดหลักฐาน มีข้อขวาง หรือผลไม่ตรงรุ่น ดู `blockers` แล้วตรวจเฉพาะส่วนที่ขาด
- `0 READY_FOR_OWNER` รายงานครบตามเงื่อนไข ส่งให้เจ้าของตรวจได้ ดู `followUps` ประกอบ

คำสั่งนี้ตรวจข้อมูลที่ส่งเข้ามาเท่านั้น ไม่รันเทสต์ ไม่เปิดลิงก์เพื่อตรวจความจริง ไม่รับรองว่าเขียนแผนก่อนแก้จริง และไม่ให้สถานะ VERIFIED หรือการอนุมัติของเจ้าของโดยอัตโนมัติ

## 7. รันเทสต์ตามนโยบายและแก้เมื่อไม่ผ่าน

```powershell
node "$P/test-runs.mjs" policy --event task-start
node "$P/test-runs.mjs" policy --event task-complete
node "$P/test-runs.mjs" since
node "$P/test-runs.mjs" stats
```

ถามก่อนขั้นที่กำลังทำจริง เช่น `integration`, `task-merge`, `pr-create`, `pr-update`, `promote`, `release` หรือ `deploy` ดูคำสั่งที่ระบบพิมพ์ใน next และขอบเขตที่ยังไม่ได้ตรวจ แผนข้อ 6 ช่วยบอกว่าควรมีหลักฐานอะไร แต่ไม่ข้ามนโยบาย ถ้าจำเป็นต้องใช้ full แต่ยังไม่ได้รับอนุญาต ให้รายงานส่วนที่ยังขาด

| คำตอบ | ทำต่ออย่างไร |
|---|---|
| NOTHING | ขั้นนี้ไม่มีอะไรต้องรัน |
| ASK | ตรวจค่าที่ยังไม่ตั้ง ดู branch และยืนยันฝั่งที่จะตรวจ ใช้ `--from refs/heads/main` หรือ `--from origin/main` เมื่อต้องการระบุฝั่ง เปลี่ยนชื่อให้ตรงจริง ข้อมูล origin มาจากการ fetch ครั้งล่าสุด |
| RUN | ดู tier กับคำสั่งจริง ตรวจด้วย dry-run ก่อนเมื่อไม่คุ้นเคย |
| REUSE | อ้าง run ID ที่ผ่านและยังใช้ได้ |
| RECHECK | ตรวจสาเหตุและรันรายการที่ขวางตามคำแนะนำ |

ตัวอย่างต่อไปสำหรับโปรเจกต์ที่ใช้ Node และมีชุดทดสอบตรงพาธนี้เท่านั้น วาง option ของ Runner ก่อน `--` ทุกคำหลังจากนั้นส่งไปยังโปรแกรมทดสอบ ตรวจสคริปต์ภายนอกก่อนเรียกแม้แต่ `--help` เพราะบางโปรเจกต์จะเริ่มทดสอบจริง

```powershell
node "$P/test-runs.mjs" run --tier focused --task price-zero --dry-run -- "node --test test/price.test.mjs"
# หลังตรวจผลจำลองและนโยบายแล้วจึงใช้บรรทัดถัดไป
node "$P/test-runs.mjs" run --tier focused --task price-zero --timeout 10 -- "node --test test/price.test.mjs"
```

- ถ้าไม่ใส่คำสั่งหลัง `--` จะใช้ค่าที่บันทึกไว้ หากมีช่องให้เติมให้ส่งคำสั่งเต็ม ตรวจว่าคำสั่งมาจากแหล่งที่ไว้ใจได้
- ค่าเริ่มต้นหมดเวลา 60 นาที ตั้งรายโปรเจกต์ด้วย `project.mjs set --timeout full=90` และน้ำหนักด้วย `--weight full=whole` สำหรับชุดหนักที่ควรใช้ทุกช่อง `project.mjs machine` แสดงคิวทั้งเครื่อง ค่าเริ่มต้นสองช่อง `--slots 0` ปิดการจำกัด หลีกเลี่ยงบนเครื่องที่มีหลาย Agent
- งานซ้ำที่เข้าเงื่อนไขรอใช้ผลเดียวกันได้ `--fresh` ขอรันใหม่หลังงานก่อนจบ ไฟล์ที่ยังไม่ commit ทำให้ผลอาจใช้ซ้ำไม่ได้ อย่าลบงานที่ค้างเพื่อให้ผ่าน
- `BUSY` ยังไม่เริ่ม `TIMEOUT` ขวางจนกว่าจะตรวจผ่าน เก็บผลครั้งแรกไว้ ใช้ `run --again <id>` สำหรับรายการล้มเดิม แยกสาเหตุจากเครื่องออกจากข้อผิดพลาดโค้ด การผ่านเฉพาะส่วนไม่ได้พิสูจน์ว่าชุดเต็มผ่าน
- ในรายงาน Workflow ผล fail ของ check เดียวกันยังขวาง revision นั้นแม้ครั้งถัดมาผ่าน ส่วน infra ที่ยืนยันแล้วแก้ได้ด้วยผลผ่านถัดไปของ check เดียวกัน อย่าจัดประเภทใหม่เพียงเพราะอยากให้ผ่าน
- การรันตรงผ่าน shell อยู่นอกคิวและการติดตามของ Runner หาก process หลุดจาก parent อาจระบุเจ้าของไม่ได้ ตรวจรายการก่อนหยุด อย่าปิดทั้งเบราว์เซอร์หรือทุก process ของ Node

## 8. แสดงหลักฐานและตรวจรับ

ให้ผู้ทำงานลง worklog หนึ่งรายการต่อชิ้นงานพร้อม commit และ run ID ที่เกี่ยวข้องจริง หากมีอยู่แล้วให้เพิ่มหลักฐานกับรายการเดิม ตัวอย่างคำสั่งเขียนใช้ตัวแปรจากงานจริงเท่านั้น

```powershell
node "$P/worklog.mjs" query --task price-zero
node "$P/evidence.mjs" status --task price-zero
node "$P/evidence.mjs" audit --dry-run
node "$P/dashboard.mjs" evidence --lang th --reference "$Src" --probe
node "$P/metrics.mjs" --days 30 --json
```

```text
node worklog.mjs add --kind done --work bug --task price-zero --text "แก้การคิดยอดรวมเมื่อจำนวนเป็นศูนย์" --evidence <commit> --evidence <run-id>
node evidence.mjs add --for <entry-id> --evidence <run-id>
```

สองบรรทัดหลังแสดงรูปแบบคำสั่ง ใช้พาธ `"$P/worklog.mjs"` และ `"$P/evidence.mjs"` ตามข้อ 3 แทนชื่อไฟล์สั้น เปลี่ยนตัวที่อยู่ในวงเล็บมุมทั้งหมดก่อนรัน หลักฐานก่อนแก้ใช้ `before:` นำหน้า อย่าใช้แทนผลหลังแก้

เปิดไฟล์ HTML จากพาธที่พิมพ์ ปกติคือ `~/.instinct/evidence.html` ไฟล์นี้เป็นภาพ ณ เวลาสร้าง ต้องสร้างใหม่จึงจะเห็นข้อมูลใหม่ ถ้าต้องการโหลดข้อมูลใหม่เมื่อรีเฟรชใช้ `node "$P/dashboard.mjs" serve --open` แล้วเปิด `/evidence` บนเครื่องตนเอง จำกัดรายงานด้วย `--project` หรือ `--group` ระวังรายงานรวมมีชื่อโปรเจกต์ พาธ และข้อมูลงานส่วนตัว

`REPORTED` คือมีรายงานแต่หลักฐานยังไม่พอ `STALE` ให้ตรวจไฟล์ที่เปลี่ยน `PENDING OWNER REVIEW` ต้องใช้เจ้าของพิจารณา `VERIFIED` คือผ่านเกณฑ์หลักฐานที่ระบบตรวจได้ อ่านเหตุผลต่อรายการที่ [สถานะและการตัดสิน](evidence.md) การตัดสินรับหรือไม่รับเป็นของเจ้าของใน Terminal ของตนเองเท่านั้น ใช้ `evidence.mjs accept --for <id>` หรือ `evidence.mjs reject --for <id> --why "เหตุผล"` หลังอ่านหลักฐานแล้ว

## 9. เริ่ม Pilot โดยไม่รบกวนงานอื่น

ตัวอย่างจากโปรเจกต์ที่มี `packages/shared` และใช้ `node --test` ให้ตรวจว่าอยู่ใน repo ที่ถูกต้องและอ่านชุดทดสอบก่อน ตัวอย่างนี้แสดงเฉพาะการขอนโยบายและการจำลอง

```powershell
git status -sb
node "$P/test-runs.mjs" policy --event task-complete --cmd "cd packages/shared && node --test"
node "$P/test-runs.mjs" run --tier affected --task pilot-01 --dry-run -- "cd packages/shared && node --test"
```

เลือก kind performance และ impact shared ถ้าต้องการวัดทั้งเทสต์และการทำงานร่วมกัน เมื่อ policy อนุญาตให้รันตาม next เก็บเวลาเริ่มจนจบ เวลาเทสต์จริง จำนวนข้อผ่าน ล้ม ข้าม และ run ID แยกการทดสอบ integration ออกมาต่างหาก เช่น ส่งรายงานผิด planId ต้องได้ exit 2 แล้วใช้แผนที่ถูกต้องตรวจใหม่ทุกจุดติดตั้ง ตรวจ `git status` เมื่อจบ

วัดหลายงานชนิดใกล้เคียงกันก่อนและหลัง เปรียบเทียบค่ากลางเวลาจนเจ้าของรับงาน จำนวนรันซ้ำ จำนวนรอบแก้ และสัดส่วนสกิลที่มีร่องรอยการใช้ ตรวจรายงานกับประวัติเครื่องมือจริง อย่านับเวลาที่หลาย Agent ทำงานพร้อมกันซ้ำเป็นเวลาที่คนรอ การผ่านครั้งเดียวไม่พิสูจน์ว่าเร็วขึ้น 30%

## 10. อัปเดต ถอน และกู้คืน

1. หยุดงานที่กำลังเขียนไฟล์ติดตั้ง บันทึก commit เดิมและขอบเขต สำรอง manifest, รายการใน installs รวม Agent ของ Codex ที่แยกพาธ, settings, ไฟล์โมเดล และประวัติ `~/.instinct` หากต้องการกู้ข้อมูลด้วย สำรองไว้นอกโฟลเดอร์ปลายทาง ตรวจว่าเปิดสำเนาได้
2. เลือกซอร์สที่ตรวจแล้ว ใช้คำสั่งติดตั้งเดิมพร้อม scope, dir และชุด skills เดิม ตรวจ dry-run ก่อน ตัวติดตั้งจะอัปเดตไฟล์ที่ดูแลอยู่ ดูนโยบายการรักษาไฟล์แก้เองและ `node_modules` ที่ [ตารางการติดตั้ง](setup.md)
3. หลังอัปเดตตรวจ commit และ health เปิด session ใหม่ ตรวจค่าเรียกอัตโนมัติของสกิลที่ปรับเองจาก backup เปรียบเทียบเฉพาะค่าที่ต้องการ อย่าเขียนทับไฟล์รุ่นใหม่ทั้งฉบับ
4. หากต้องการถอนเฉพาะ Codex แบบ user ใช้สองบรรทัดด้านล่างแยกกัน สำหรับ project เปลี่ยนเป็น `--scope project --dir "$Repo"` ถ้าลงผ่าน Marketplace ใช้ตัวจัดการ plugin เดิม และตรวจ Hook ที่อ้างพาธเก่าด้วย
5. หากต้องย้อนรุ่น ใช้ซอร์สเดิมในโฟลเดอร์แยก ตรวจ dry-run กับขอบเขตเดิมก่อนติดตั้งกลับ ถ้า manifest เสียให้หยุด เก็บสภาพปัจจุบันไว้และกู้ไฟล์กับ manifest จากสำเนาชุดเดียวกัน ตรวจไฟล์ผู้ใช้แยกต่างหาก

```powershell
node $Install codex --scope user --uninstall --dry-run
# ใช้เฉพาะเมื่อตั้งใจถอนจริง
node $Install codex --scope user --uninstall
```

การถอนอาจเหลือ `instinct-backup/` เพื่อรักษาไฟล์ผู้ใช้ ตรวจเนื้อหาก่อนจัดการพื้นที่ หากถูกขัดจังหวะอย่าลบ `instinct-install.work` หรือตัวยืนยันการติดตั้งเอง ให้ตรวจข้อความของตัวติดตั้งก่อนลองซ้ำ

## 11. แก้ปัญหาจากอาการ

| อาการ | ตรวจตามลำดับ |
|---|---|
| หาไฟล์ .mjs ไม่พบ | ตรวจ `$Root`, `$P`, scope และมีสกิล instinct ในชุดที่เลือกหรือไม่ |
| ไม่รู้จัก workflow | เช็ก commit และพาธที่แชตใช้ เทียบกับซอร์ส ตรวจสำเนาซ้ำในโปรเจกต์และระดับผู้ใช้ |
| โปรแกรมไม่เห็นสกิล | เปิด session ใหม่ ดู health และ adapter ตรวจชื่อแบบ Marketplace กับแบบไฟล์ รวมถึงจำนวนสกิลที่โปรแกรมโหลดได้ |
| not registered | ตรวจโฟลเดอร์และ `INSTINCT_HOME` แล้วใช้ setup-project จากราก repo |
| ไม่มีคำแนะนำเมื่อเข้าแชต | ตรวจทะเบียน, Hook ของโปรไฟล์จริง และ log ของโปรแกรม การมีไฟล์ hook.mjs ไม่ได้หมายถึงต่อแล้ว |
| ติดตั้งหยุดเพราะ link หรือไฟล์ไม่ทราบเจ้าของ | ตรวจปลายทางจริงและ manifest สำรองก่อนแก้ เลือกติดตั้งที่รากจริง ห้ามลบโฟลเดอร์ร่วมเพื่อบังคับผ่าน |
| แผนเปลี่ยนทั้งที่งานเหมือนเดิม | เทียบความพร้อมของสกิลระหว่างเครื่องและข้อมูล cases รวมลำดับรายการ |
| ผลผ่านแต่ยังไม่ VERIFIED | ตรวจ commit, worktree, คำสั่ง, ผลล้มค้างและบันทึกเสีย ดูเหตุผลจาก evidence status |
| ตัวเลขไม่เปลี่ยน | ตรวจขอบเขตและช่วงวัน สร้างไฟล์ dashboard ใหม่ ตรวจว่าการรันผ่าน Runner จริง |
| ต้องขอความช่วยเหลือ | ส่งเวอร์ชัน โปรแกรม scope คำสั่งที่ตัดความลับแล้ว exit code และข้อความผิดพลาด ไม่ส่งโฟลเดอร์ประวัติหรือโทเคนทั้งชุด |

อ่านเพิ่มเติม [งานอัตโนมัติ](07-overnight.md) · [หลักการ](08-principles.md) · [ปรับใช้กับทีม](09-make-it-yours.md) · [ตัวอย่างและข้อผิดพลาดที่พบบ่อย](10-recipes-and-pitfalls.md)
