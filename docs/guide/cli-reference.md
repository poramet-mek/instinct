# ดัชนีคำสั่ง Instinct
[กลับไปคู่มือหลัก](manual.md)

คัดจากผล --help ของซอร์ส ฉบับรองรับโปรไฟล์ เก็บชื่อและรูปแบบเดิมเพื่อให้เทียบกับ Terminal ได้ ในโปรเจกต์ใช้ node ตามด้วยพาธเต็มของสคริปต์แล้วตามด้วยคำสั่งย่อย แทนค่าภายใน < > ตัดวงเล็บเหลี่ยมออกเมื่อเลือกใช้ option เครื่องหมาย | ให้เลือกอย่างใดอย่างหนึ่ง และ ... หมายถึงใส่ซ้ำได้ ตรวจ --help อีกครั้งเมื่ออัปเดตรุ่น

## install · ติดตั้ง อัปเดต และถอน

`scripts/install.mjs`

```text
Usage: node scripts/install.mjs <claude|cursor|antigravity|gemini|copilot|codex> [--scope project|user] [--dir <project>] [--skills a,b] [--uninstall] [--dry-run]
```

## project · ทะเบียนโปรเจกต์ แผนงานและนโยบาย

`skills/instinct/scripts/project/project.mjs`

```text
Usage: project.mjs <command> [--dir <folder>]
  workflow --plan <file.json> [--report <file.json>]
  show [--json]
  detect
  set --name <n> [--profile game,general,backoffice|none] [--group <g>] [--tracker jira|lark|github|none] [--lang th|en] [--mode ask|auto] [--land never|verified]
      [--trunk <branch>] [--upstream <branch>|none] [--release <branch>|none] [--full-on <from:to,release,deploy>|none] [--test-env <command>]...
      [--forge github|gitlab|bitbucket|other|none|auto] [--pr ready|draft|none] [--merge-method squash|merge|rebase] [--reviewers <a,b>]
      [--report-skill <skill>|none] [--report-dir <folder>|none] [--docs <type>=<place>]... [--test <tier>=<command>]... [--timeout <tier>=<minutes>|none|default]... [--weight <tier>=light|heavy|whole|default]... [--read <place>=<what it holds>]...
  machine [--slots <number>] [--queue-minutes <number>]
  list
  audit
  order --what <what> --quote <the operator's words> [--minutes 30] | order --clear
```

## test-runs · วางขอบเขต รัน และตรวจผลเทสต์

`skills/instinct/scripts/project/test-runs.mjs`

```text
Usage: test-runs.mjs <command> [--dir <folder>]
  policy --event <event> [--from <branch>] [--to <branch>] [--scope <tier>] [--cmd <command>] [--json]
  run --tier <tier> [--task <name>] [--who <name>] [--timeout <minutes>|none] [--fresh] [--dry-run] [-- <command>]
                       without a command, the recorded one
  run --again <id> [--timeout <minutes>|none] [--fresh] [--dry-run]
                       one failed run, exactly as it was
  record --tier <tier> --cmd <command> --result pass|fail [--ci <run address>] [--seconds <n>] [--task <name>] [--who <name>]
  void --run <id> --why <reason>
  check --tier <tier> [--cmd <command>]
  since [--every <number>]
  stats
A tier is focused, affected, full. An event is task-start, task-complete, task-merge, integration, promote, pr-create, pr-update, release, deploy, explicit-request.
Use studio:web, studio:unity or studio:unreal as the command for a counted Game Studios run at the project root.
A heavy run waits for its turn, over every project on this computer (project.mjs machine). BUSY means that it never started.
A run is stopped after its limit: --timeout, else the one recorded for the project, else 60 minutes.
When the same test already runs on the same committed files, run waits and takes its result. --fresh runs it anyway, after it.
--dry-run says what would run, and runs nothing. Everything after -- belongs to the command.
```

## health · ตรวจสำเนาโปรแกรมและ Hook

`skills/instinct/scripts/project/health.mjs`

```text
Usage: health.mjs [check] [--harness <name>] [--reference <folder>] [--probe] [--discover] [--json] [--dir <folder>]
       health.mjs hooks [--config <folder>] [--json]
check reads files and changes nothing. --reference names a copy of the source of instinct to compare with.
--probe also runs the scripts with --help and asks each program for its version.
--discover also asks the programs that can say it for free which skills they see. No option calls a model.
hooks prints what to add to settings.json, and never writes it.
A harness is claude, codex, antigravity, cursor, copilot, gemini, orca, grok, opencode, qwen, aider, amp, goose, droid, kiro, windsurf.
```

## worklog · บันทึกและค้นงาน

`skills/instinct/scripts/project/worklog.mjs`

```text
Usage:
  worklog.mjs add --kind start|milestone|problem|decision|blocked|done|note --text <sentence> [--task <name>] [--ticket <id>] [--evidence <pointer>]... [--work bug|feature|ui|docs|investigation|decision|other] [--needs-owner]
      a pointer is a commit, the id of a test run, a file in the project, or an address. before:<pointer> shows the state before the work
  worklog.mjs query [--project <p> | --group <g> | --all] [--task <t>] [--ticket <id>] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json] [--no-derive] [--all-authors]
  worklog.mjs last-report [--group <g>]
  worklog.mjs report-path --name <period> [--group <g>]
```

## evidence · ตรวจหลักฐานและบันทึกการตัดสินของเจ้าของ

`skills/instinct/scripts/project/evidence.mjs`

```text
Usage: evidence.mjs status [--project <p> | --group <g> | --all] [--task <name>] [--status <word>] [--json]
       evidence.mjs audit [--project <p> | --group <g> | --all] [--dry-run] [--json]
       evidence.mjs add --for <entry id | task:name> --evidence <pointer>...
       evidence.mjs accept --for <entry id | task:name> [--why <words>]
       evidence.mjs reject --for <entry id | task:name> --why <words>
status says what is proven now, and why. audit says where the evidence of old entries is. Neither writes anything.
add links evidence to an entry that is there. A pointer is a commit, the id of a test run, a file in the project, or an address.
accept and reject are for the owner alone, in a terminal of their own.
```

## dashboard · สร้างหน้าเว็บและเปิดดูในเครื่อง

`skills/instinct/scripts/project/dashboard.mjs`

```text
Usage: dashboard.mjs [--group <g> | --project <n> | --all] [--days 7] [--lang th|en] [--out <file> | --text | --json] [--dir <folder>]
       dashboard.mjs evidence [--group <g> | --project <n> | --all] [--days 30] [--lang th|en] [--reference <folder>] [--probe] [--out <file> | --json] [--dir <folder>]
       dashboard.mjs serve [--port 4747] [--open] [--hours 12] [the same scope, days and language]
The first writes one page. evidence writes another, ~/.instinct/evidence.html: what is proven of each piece of work, the installs and the numbers. serve keeps a page open on this machine until its hours are over.
```

## metrics · สรุปตัวเลขและช่วงเวลา

`skills/instinct/scripts/project/metrics.mjs`

```text
Usage: metrics.mjs [--project <p> | --group <g> | --all] [--days 30] [--json]
Numbers about tasks, the test runner and the evidence. It reads and writes nothing. --json also holds what each number means.
```

## docs-check · ตรวจเอกสารหรือเขียนดัชนี

`skills/instinct/scripts/project/docs-check.mjs`

```text
Usage: docs-check.mjs [check] [--strict] | index   (both take --dir <folder>)
check reads the docs and changes nothing. index writes the task index from the task files.
```

## guard · ตรวจหรือติดตั้งกฎป้องกันใน Git

`skills/instinct/scripts/project/guard.mjs`

```text
Usage: guard.mjs install | remove | status   [--dir <folder>]
With no command it reads a Claude Code PreToolUse payload from stdin.
```

## bugs · จัดการคิวบั๊ก การดึง issue ใช้บริการภายนอก

`skills/instinct/scripts/project/bugs.mjs`

```text
Usage: bugs.mjs add --text <symptom> [--ticket <id>] [--source <where>] [--url <link>] [--detail <text>]
       bugs.mjs pull [--label <label>] [--limit 30]        GitHub issues with the label, when the project tracks work there
       bugs.mjs next [--json]                              take the next report, if the limits allow one
       bugs.mjs done <id> --result <fixed|not-reproduced|gave-up|duplicate|not-a-bug|needs-operator> [--pr <url> | --branch <name>] [--question <Q id>] [--note <text>]
       bugs.mjs release <id> --note <why>                  give a report back untried
       bugs.mjs list [--state open|new|working|closed|all] [--json]
       bugs.mjs limits [--concurrent 2] [--daily 6] [--minutes 45] [--tries 2] [--label bug]
       every command takes --project <name> to act on another recorded project
```

## questions · บันทึกคำถามและติดตามคำตอบ

`skills/instinct/scripts/project/questions.mjs`

```text
Usage: questions.mjs add --text <question> (--blocks <what waits> | --default <what you did> --undo <how>) [--task <name>] [--ticket <id>] [--choice <option>]... [--recommend <option>] [--context <why>]
       questions.mjs list [--answered | --unapplied | --every] [--project <name> | --group <group> | --all] [--task <name>] [--json]
       questions.mjs answer <id> --text <answer> [--by <who>] [--project <name>]
       questions.mjs applied <id> [--note <what the run did>] [--project <name>]   (all take --dir <folder>)
```

## team · ตรวจและจัดการทีม Orca การเริ่ม worker อาจมีค่าใช้โมเดล

`skills/instinct/scripts/orca/team.mjs`

```text
Usage: node team.mjs <command> [--config <instinct-models.md>]
  doctor                                    check Orca, the project, and every Orca seat
  start --role <role> --brief <file>        start one worker per Orca seat of the role
        [--level S|M|L]                     the step's level from the task file's Team table
        [--base <ref>]                      branch new worktrees start from (default: current branch)
        [--here]                            share this workspace; only for a read-only brief
        [--title <text>] [--dry-run]
  report [--hours <n>] [--all]              who did what: this session's work, or with --all everything in the last 24 hours
  cleanup [--all] [--into <ref>] [--dry-run]  remove the worker worktrees and branches this session opened, once nothing would be lost
          [--drop-untracked]                also drop the untracked files it listed, after you looked at them
```
