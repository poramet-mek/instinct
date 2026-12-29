# Backoffice screens

Read this with the Interface design playbook when the screen is for staff: an admin panel, a dashboard, a data table, a settings or approval screen, or the tool that runs a live game. It adds to the playbook's steps. Take only the sections the screen needs.

## Before the flow (step 2)

- Name each role that opens the screen, what it decides or does there, and how often. A screen used all day is built for speed and density. A screen used once a month is built for clarity.
- Write the permission table: role by action, with see, change, approve and export apart. The server enforces every cell. A hidden button protects nothing, but do hide or explain what a role cannot do before it fills in a form.
- Ask in one round, together with the pick of step 5, for what only the operator knows: the limits per action and per day, who approves above them, and what happens when the only approver is the one who asked. Offer a value for each. A limit nobody confirmed is listed in the reply as your choice.
- Read how the project already does tables, forms, permissions and history. Copy that.

## Dashboard

- Start from the decision: "when this number is bad, who does what". A number nobody acts on is left out, unless the operator asked for it.
- Each number carries its definition, its source, its period with the time zone, when it was last updated, and what it is compared with. Two screens never define one number twice.
- The most urgent state comes first, then the trend, then the detail behind a click that keeps the same filter.
- Pick the chart by the question: change over time is a line, comparison is bars, an exact value is a number or a table. Never show meaning by color alone.
- No data, zero, still loading, and failed to load look different from each other. Old data says that it is old.

## Tables and forms

- Search, filter, sort and paging run on the server once the data can outgrow one page. The address holds them, so a colleague can open the same view.
- Say what "select all" selects: this page or every match. A bulk action shows the count first, and reports what succeeded and what failed, row by row.
- Numbers line up on the right with their unit. A long name, an empty cell and a very large number each have a decided look.
- An export holds what the filter shows, follows the same permissions, and is recorded.
- Two people editing one record: the second save is told, and nothing is lost silently.

## An action that can do harm

For money, access, deletion, anything a customer sees, and anything done to many records at once:

1. Show what will change, old value beside new, and how many records it touches.
2. Ask for a reason where someone will later ask why.
3. Confirm by naming the thing and its size, not with "Are you sure?".
4. Send it with an id the server uses once, so a double click or a retry does it once.
5. Above a limit the operator sets, a second person approves, and nobody approves their own.
6. Record who, when, what, old, new and why, in a history that staff cannot edit.
7. Offer an undo, or say plainly that there is none.

The server holds rules 4, 5 and 6. Personal data is masked until a role that needs it opens it, and that opening is recorded. When a finished screen next to yours breaks a rule here, report it. Do not change it in this task.

## Running a live game

- **Grants of items or currency:** a limit per grant and per day, rules 4 to 6 above, and the player's balance before and after. A grant to many players shows the count and the total value first, and can be stopped halfway and continued without giving twice.
- **Balance, drop rates, prices, events:** the numbers go through **Game design** first. The screen checks the values, shows the difference from what is live, tries it on a test environment, sets a start and an end with the time zone, and can put the earlier version back. Say what happens to a player who is in the middle of a match.
- **Player support:** find a player by any id they can give, and show purchases, grants, sign-ins and penalties on one time line. A ban or a restore holds its reason, its length, its evidence and its way to appeal.
- **Watching the game:** players online, sign-in failures, payment failures, currency made against currency spent, and unusual gains, each with the level that calls someone.
- Test, staging and live never look the same. The live one says so on every screen.

## Proof, on top of step 8

- Every role, signed in for real: what it sees, and a forbidden action sent straight to the server, which must refuse.
- Each number on a dashboard compared with a query on the source, for a normal period, an empty one and one across midnight in the time zone.
- The table with at least 10,000 rows, or ten times the real count when it is known and larger: first rows and a filter each within a second, measured.
- Each harmful action sent twice at once, cut off in the middle, and done by two people at once: approve against reject, continue against continue, save against save. Then read the records and the history, not the message on the screen.
- Never on live data. Use a test environment with made-up people.
