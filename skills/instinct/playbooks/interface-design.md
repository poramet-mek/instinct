### Interface design

**You own what the user sees and does: the flow (UX), the look (UI), and the motion between states. They are one job, because one screen carries all three and one look at it proves all three.**

Use it when the look or the flow is still to be decided. A picture that already decides it goes to **Visual parity**. New behavior on a screen that keeps its look goes to **Feature**. The art inside the screen, such as a sprite or a 3D model, goes to **Art asset**. The rules of a game go to **Game design**.

**Task file.** Put these in the todo list as the first and last items. First: open `docs/task/<name>.md`, or run `playbooks/plan-task.md` if the task has none. Last: tick each box whose evidence exists and note what changed during the work.

A screen for staff, such as an admin panel, a dashboard, a data table or the tool that runs a live game, also follows `references/backoffice.md`. Read it before step 2.

Do the parts the request needs. A new animation on a finished screen runs steps 1, 2, 6, 7 and 8. A step left out keeps its todo item with `n/a: <reason>`.

1. **Read what is there.** Find the project's colors, type sizes, spacing, components and motion values in its code, and screenshot the screens next to the new one. They are the design system, written down or not. Name the platform, the smallest and largest screen, and the input: touch, mouse, keyboard or controller.
2. **Write the user's job in one sentence:** who, on what device, trying to do what, how often. Every later choice is judged against it.
3. **Flow first, in words.** List the steps from entry to done, then every state of each screen: empty, loading, partial, full, error, offline, no permission, longest text. Cut each step the user does not need. Show the flow with the directions of step 4. Stop for an answer here only when two flows are possible and they lead to different screens, and settle that with plain gray boxes.
4. **Make two or three directions that differ in idea,** in layout, density or tone, not in accent color alone. Build them per `playbooks/prototype.md`, behind one switcher, with real text and real data lengths, on the smallest and the largest screen. Two directions that become the same screen on one of the sizes count as one there: say so. When the project has a look already, every direction keeps it, unless the operator asked for a new one. When the session has a design skill or an image generator, use it here. A generated picture is a direction to look at, never the source of the build.
5. **The operator picks.** Show a screenshot of each, what it does best, what it costs, and your recommendation. In `mode: ask`, and in a project nobody recorded, wait for the answer. In `mode: auto`, park the question per `references/park-questions.md` and go on with your recommendation only where it is easy to undo. Record the choice under Decisions, with who made it.
6. **Motion.** For each animation write one row: what triggers it, what it tells the user, the property, the duration, the easing, and what happens when it is interrupted. No row, no animation. Start from 100 to 200 ms for feedback on a press and 200 to 350 ms for a change of place, then judge it running. Move position, scale and opacity before anything that makes the layout compute again. Honor the system's reduced-motion setting.
7. **Build it for real** per **Feature** from its step 2, with the project's own components. A new color, size or duration goes into the project's theme or token file under a name, not into the screen. Take the prototype's decisions, not its code. A part it copied from the project is taken from the project again.
8. **Prove it on the running app,** with **prove-change**:
   - each state from step 3, reached and screenshotted on the smallest and the largest screen
   - the user's job from step 2, done from entry to end with the real input
   - text contrast of at least 4.5 to 1, or 3 to 1 for large text, measured. Touch targets of at least 44 by 44 points (CSS pixels on the web), or the platform's own rule. A dense tool used only with a mouse may go down to 24 by 24. Keyboard focus visible and in order where there is a keyboard
   - each animation captured as frames or video, interrupted once, and run once with reduced motion on. Slow or pause it through the browser's or the framework's own animation control to catch the frames. Frames prove the path and the end state. How the motion feels needs a person: say how to see it
   - next to the chosen direction, with each difference named as kept on purpose or fixed

**Reply:** the picked direction and who picked it, screenshots of the states, the motion table when there is one, what was measured, and what still needs a person's eye. Whether it looks good is the operator's call. Never report it as proven.
