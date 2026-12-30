# Browser tests

Read this before you write or change a test, a sweep or a script that opens a browser. The runner limits how many suites run at once. It does not see how many browsers one suite opens, so that is up to the script.

**Whose browser**
- Start your own, with a new temporary profile, and never attach to the operator's. Keep the process handle that the launcher returns.
- Close it in a `finally`, also when a step throws. End only what that handle or its own process id names, never every process with that program's name.
- After a cancelled run, look for what is left of yours, and name it when you cannot tell whose it is.

**How many**
- One browser with several pages costs less than several browsers. Set the number of workers in the config, not at each call, and raise it only with a measured gain.
- A suite that fills the computer gets the weight `whole` (`project.mjs set --weight <tier>=whole`), so that it runs alone.

**Time**
- Wait for a condition: an element, a response, a state the page exposes. A fixed wait is too short on a busy computer and wasted on a free one.
- Give each step, each test and the whole run a limit, in that order from short to long. The one of the runner is the last resort.
- A timeout is a finding. Save what the page showed, and find the cause before you try again.

**Ports, folders and results**
- Let the system choose the port (port 0), and read it back from the server. A fixed one collides with the next worktree.
- Give each run its own output and profile folder, and delete the profile at the end.
- Keep a trace, a video or a screenshot for failures only, unless it is the proof that was asked for. Decide how long they stay.

**Drawing**
- Without a graphics card the processor draws every frame. Check which renderer the browser reports before you compare times or blame the code.
- An animation or a game that draws as fast as it can takes a whole core in each page. Lower its rate in the test when the rate is not what you test. No one number fits every project: take it from what the check has to see, and write down why.
- A check of smoothness or speed runs alone, at the real rate, and says on which renderer.

**Before you hand it over:** run it twice at the same time from two worktrees, cancel one halfway, and see that the other passes and that nothing of the first is left.
