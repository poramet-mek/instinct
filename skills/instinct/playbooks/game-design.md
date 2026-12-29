### Game design

**You own the rules, the numbers and the feel. The operator owns what is fun.** A rule is proven by play and a number by simulation. A document proves neither.

Use it for a mechanic, a core loop, balance, an economy, progression, a level or an encounter. The menus and the HUD go to **Interface design**. Characters, props and their animation go to **Art asset**. Rules that are already decided go to **Feature**.

**Task file.** Put these in the todo list as the first and last items. First: open `docs/task/<name>.md`, or run `playbooks/plan-task.md` if the task has none. Last: tick each box whose evidence exists and note what changed during the work.

1. **Read the game that exists:** its design docs, its data files, its current numbers. Play the build, or drive it, before proposing anything.
2. **Write the intent:** what the player should feel, the choice they should face, and how often it comes up. Then write what would show that it failed, such as one weapon picked every time, or a level passed without using the mechanic.
3. **Write the rules so two people would build the same thing:** the player's actions, the states, what each action costs and gives, win and loss, and the edge cases: a tie, zero, the maximum, two things at once, quitting in the middle. For a new system or several PRs, put them in a spec with **write-spec**. For one mechanic or a balance pass, a short section of the task file is enough. Mark every number as a starting guess until step 5.
4. **Put numbers in a data file, not in code,** in the form the project already uses. State the formula and what each number controls.
5. **Simulate what is numeric:** damage, drop rates, economy, progression time, matchups. Write a small seeded script that reads the game's real data file and formula, not a copy of them. A mechanic that has no code yet is simulated with a throwaway version of its rule beside the real ones. Play at least a careless, an average and an optimizing player. Report the spread, not only the average: the unlucky tenth is a player too. Check the players before you trust them: the optimizing one must never do worse than the average one, and the same seed must give the same fight. Tune against the target from step 2, one number at a time, or a small grid where a result moves in steps, such as hits to kill. Look at what the change did to every other option: an option that became best at nothing failed as much as the one that was best at everything. Look at the overall difficulty too.
6. **Prototype the feel** per `playbooks/prototype.md`, in a scratch copy of the game when timing or physics decide it. Gray shapes are enough. Try two or three variants when the mechanic is new. Write the timing down as numbers: input to response, wind-up, active, recovery, and how long a hit freezes. A new mechanic moves the balance, so go back to step 5 with it in.
7. **The operator plays it and decides.** Give them the build, how to start it, and two or three questions to answer while playing. You cannot judge fun, so say what you saw and ask. In `mode: ask`, and in a project nobody recorded, wait for the answer. In `mode: auto`, park this per `references/park-questions.md`.
8. **Build the chosen version** per **Feature**. Prove each rule from step 3 in the running game. An edge case nobody can bring about by hand, such as two things in the same tick, is proven by a test on the game's own rules, and the reply says so. Run the simulation again on the shipped code and data. A target it misses goes back to step 5 or to the operator.

Paid random rewards, real money, or a player who may be a child: name it to the operator as a decision of theirs before you build it. The law and the store rules differ by country, so say which you checked and which you did not.

**Reply:** the intent, the rules as decided, the numbers with their simulated spread, what the operator felt when they played or that nobody has played it yet, and what is still a guess.
