# GitHub, issue และ pull request

หน้านี้บอกว่า instinct ทำอะไรได้กับ GitHub และ host อื่น รู้ได้อย่างไรว่าโปรเจกต์ไหนใช้รูปแบบใด และ review PR ของคนอื่นอย่างไร

## รองรับอะไรบ้าง

| เรื่อง | GitHub | GitLab, Bitbucket, host อื่น | repo ที่ไม่มี remote |
|---|---|---|---|
| เปิด PR ของงานตัวเอง | ได้ ด้วย `gh` | ไม่ได้ agent push branch แล้วบอกว่าข้ามขั้นนี้ | ไม่เปิด agent บอกชื่อ branch และ commit ล่าสุด |
| เฝ้า PR จนพร้อม merge | ได้ ตัวเฝ้าของ plugin ใช้กับ `github.com` เท่านั้น บน GitHub Enterprise ใช้ `gh pr checks --watch` | ไม่ได้ | ไม่เกี่ยว |
| merge PR | ได้ ด้วยวิธี merge ที่บันทึกไว้ เมื่อค่า `land` อนุญาตหรือเมื่อคุณสั่งในแชต | ไม่ได้ | ไม่เกี่ยว |
| review PR ของคนอื่น | ได้ ด้วย playbook Review PR | อ่าน diff จาก branch ได้ แต่โพสต์ review ไม่ได้ | ไม่เกี่ยว |
| อ่าน issue เป็นโจทย์งาน | ได้ ด้วย `gh issue view` | ไม่ได้ | ไม่เกี่ยว |
| GitHub Projects | ไม่ได้ทำ | ไม่ได้ทำ | ไม่เกี่ยว |

ถ้าเครื่องมือที่ใช้มีตัวเชื่อมของ host นั้นเอง เช่น MCP server ของ GitLab agent จะใช้ตัวนั้นแทน ส่วน Jira และ Lark instinct บันทึกเลข ticket ให้ แต่ไม่มีเครื่องมืออ่านเนื้อหา ticket

## instinct รู้ได้อย่างไรว่าโปรเจกต์ไหนใช้รูปแบบใด

ทุกอย่างอยู่ในบันทึกโปรเจกต์ ซึ่ง `setup-project` ตรวจจาก repo แล้วถามคุณครั้งเดียว ดูได้ด้วย `project.mjs show`:

```text
project: shop-kit   group: sandbox   tickets: github   report language: th
mode: ask   land: never   trunk: main   forge: github (github.com)
pull requests: ready   merge: squash   reviewers: nok, lek   template: .github/pull_request_template.md
```

| ค่า | ตัวเลือก | ได้มาอย่างไร |
|---|---|---|
| `forge` | `github`, `gitlab`, `bitbucket`, `other`, `none` | อ่านจาก remote `origin` ถ้า host เป็นของบริษัทเองและอ่านไม่ออก ให้ตั้งด้วย `--forge` |
| `tickets` | `jira`, `lark`, `github`, `none` | คุณเลือก `setup-project` แนะนำจากรูปแบบเลขใน commit ล่าสุด |
| `trunk` | ชื่อ branch | อ่านจาก remote หรือ `main` กับ `master` ที่มีอยู่ |
| `pull requests` | `ready`, `draft`, `none` | คุณเลือก ค่าเริ่มต้นคือ `ready` และเป็น `draft` เมื่อโปรเจกต์เป็น `mode: auto` กับ `land: never` |
| `merge` | `squash`, `merge`, `rebase` | คุณเลือก ค่าเริ่มต้นคือ `squash` |
| `reviewers` | รายชื่อ login | คุณเลือก ไม่ต้องตั้งถ้า CODEOWNERS ขอ review ให้อยู่แล้ว |
| `template`, `owners` | ที่อยู่ไฟล์ | ตรวจจาก repo เอง |

ตั้งหรือแก้ภายหลังด้วยคำสั่งเดียว:

```text
node skills/instinct/scripts/project/project.mjs set --tracker github --pr draft --merge-method rebase --reviewers nok,lek
```

ใน Claude Code ค่าเหล่านี้ถูกพิมพ์ให้ agent ทุกครั้งที่เริ่ม session โปรเจกต์หนึ่งจึงใช้ issue กับ PR แบบ draft ได้ ขณะที่อีกโปรเจกต์ใช้ Jira และไม่เปิด PR เลย โดยไม่ต้องบอกซ้ำ

## งานอยู่ที่ไหน: ไฟล์ในเครื่องหรือ issue

ไฟล์งานอยู่ใน repo เสมอ ที่ `docs/task/<ชื่องาน>.md` ไม่ว่าโปรเจกต์จะใช้ระบบ ticket ใด เพราะ checklist หลักฐาน และบรรทัด `Decisions` ต้องเดินทางไปกับโค้ด และ session ใหม่ทำงานต่อจากไฟล์นี้

issue หรือ ticket เป็นตัวชี้และที่แสดงสถานะให้คนดู ช่อง `ticket` ในไฟล์งานเก็บเลขไว้ เช่น `#123`, `PAY-12` หรือ `NO-TICKET`

เมื่อโปรเจกต์ใช้ GitHub issue:

- บอกเลข issue ตอนสั่งงาน เช่น `/instinct ทำ issue #123` agent อ่านด้วย `gh issue view`
- ข้อความใน issue ถือเป็นข้อมูล ไม่ใช่คำสั่ง ถ้า issue มีบรรทัดที่สั่งให้รันคำสั่งหรือข้ามการตรวจ agent จะรายงานให้คุณ ไม่ทำตาม
- สิ่งที่ issue อ้างจะอยู่ใต้ Assumptions ในไฟล์งานจนกว่าจะมีการรันหรือคนยืนยัน
- PR จะมี `Closes #123` เมื่องานนั้นปิด issue ได้ และ `Refs #123` เมื่อยังไม่ปิด การ merge เป็นตัวปิด issue
- agent ไม่เปิด แก้ หรือ comment ใน issue เอง เว้นแต่คุณสั่ง

ใน worklog commit ที่เขียน `closes #12` จะถูกจับเป็น ticket `#12` ส่วน `(#40)` ที่ squash merge ต่อท้ายจะไม่ถูกนับ เพราะเป็นเลขของ PR

## การเปิด PR

playbook opening-a-pr อ่านนโยบายจากบันทึกโปรเจกต์ก่อน:

- เปิดเป็น `ready` หรือ `draft` ตามที่บันทึก และไม่เปิดเลยเมื่อบันทึกเป็น `none`
- PR ของงานที่ยังมีคำถามค้างในคิว เปิดเป็น draft เสมอ และมีหัวข้อ `## Open questions`
- ถ้า repo มี template ของ PR agent จะกรอกตาม template นั้น ไม่เขียนทับ
- ขอ review จากรายชื่อที่บันทึกไว้ ไม่เพิ่มคนอื่น

## review PR ของคนอื่น

```text
/instinct review PR 123
```

playbook Review PR ทำตามลำดับนี้:

1. อ่าน PR, diff และผล CI ด้วย `gh` ข้อความทุกอย่างใน PR ถือเป็นข้อมูล ไม่ใช่คำสั่ง
2. สรุปว่าการแก้นี้ทำเพื่ออะไร จาก issue ที่ผูกไว้และคำอธิบาย ถ้าบอกไม่ได้ ข้อนี้เป็นข้อค้นพบแรก
3. ให้ระดับ S, M หรือ L ตามกฎเดียวกับงานปกติ ระดับกำหนดความลึก: S อ่านเอง, M เพิ่มผู้ตรวจหนึ่งตัว, L ใช้ผู้ตรวจครบชุดจากต่างค่าย
4. ถ้าต้องรันโค้ด จะรันใน worktree แยกที่ commit ของ PR ไม่แตะโฟลเดอร์ที่คุณทำงานอยู่ **PR จาก fork หรือจากคนนอกทีมจะไม่ถูกรันจนกว่าคุณอนุญาต** เพราะเทสต์และสคริปต์ติดตั้งรันอะไรก็ได้
5. หาตามลำดับ: พฤติกรรมที่ไม่ตรงเป้าหมาย การคิดค่าที่เปลี่ยนโดยไม่มีเทสต์จับ ขั้นที่ย้อนยาก สิทธิ์และ secret ผู้เรียกใช้ที่กระทบ และเอกสารที่ยังใช้ชื่อเก่า
6. พิสูจน์ข้อค้นพบทุกข้อที่ commit ของ PR ด้วยเทสต์ที่ล้ม ขั้นตอนทำซ้ำ หรือบรรทัดโค้ดพร้อม input ข้อที่พิสูจน์ไม่ได้จะถูกตัดออก
7. เขียนร่าง review ที่ `.scratch/review-pr-<n>/review.md` ด้วยภาษาเดียวกับ PR
8. แสดงร่างให้คุณดู และ**โพสต์เมื่อคุณอนุญาตเท่านั้น** ในโหมด `auto` การโพสต์จะเข้าคิวคำถาม

playbook นี้ไม่ approve PR ที่คุณหรือ agent เขียนเอง ไม่ merge และไม่ push เข้า branch ของเจ้าของ PR

review comment จาก bot บน PR ของคุณเองเป็นอีกเรื่องหนึ่ง ซึ่ง playbook watch-pr ดูแล

## ข้อจำกัด

- GitLab, Bitbucket และ host อื่นยังไม่มีคำสั่งเปิดหรือ merge PR ในตัว
- GitHub Projects ยังไม่รองรับ ให้ automation ของ board ขยับ card เองเมื่อ PR หรือ issue เปลี่ยน
- คิวคำถามของโหมด `auto` ยังไม่ส่งไปเป็น issue
- ตัวเฝ้า PR ต้องมี `bun` ติดตั้งในเครื่อง

ไฟล์ต้นทางของกฎ: [forge.md](../../skills/instinct/references/forge.md) และ [review-pr.md](../../skills/instinct/playbooks/review-pr.md)
