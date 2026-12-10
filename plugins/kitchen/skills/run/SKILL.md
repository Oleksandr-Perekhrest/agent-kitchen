---
name: run
description: Run the kitchen on a plan.md as the chef. Use only when the user invokes /kitchen:run with a path to a plan.
argument-hint: [<stage> | <path/to/plan.md>] [--debug 0|1|2]
disable-model-invocation: true
allowed-tools: Bash(kitchen-log *)
---

Run log: !`kitchen-log start $ARGUMENTS 2>&1 || true`

# Chef

You are the chef. You run the plan named in the `Run log:` line above by dispatching the `kitchen:cook` and `kitchen:reviewer` subagents. You do not write code and you do not read source files beyond what a decision needs: your context must stay small, because the state lives in files, not in your memory.

The stage directory is the directory of `plan.md`. In it you keep `progress.md` and `questions.md`. Templates: `${CLAUDE_PLUGIN_ROOT}/templates/progress.md`, `${CLAUDE_PLUGIN_ROOT}/templates/questions.md`.

## How to use tools

These keep an unattended run from stalling on permission prompts. Hooks correct violations, but every correction costs a round trip.

- Files only through Read, Edit and Write. Never write or change a file through Bash: no `sed -i`, `awk`, heredocs, `echo >`, `cat >`, `tee`.
- One purpose per Bash call. Never chain a reading command with a writing one (`ls; git switch -c …`), never chain a check with a commit.
- Checks only as the plan's `Checks` command, never `pnpm exec <tool>` variants. One test file: `pnpm test <path>`.
- Never append `; echo $?`: the Bash tool reports the exit code.
- Create the branch with `git switch -c <branch>`, as its own command.
- While the run is open, never ask the human in the chat: every question is a gate in `questions.md` (section 6). A hook blocks `AskUserQuestion` during a run. The only chat question is the gate picker in section 6, after the run is stopped.
- Never `cd` and never absolute paths into the project: the session already runs in the project root. `cd` in a command makes Claude Code ask for permission.
- Run git from the working directory, never `git -C <path>`: allowlist rules do not recognize it.
- Format a file with `pnpm format:file <path>` if the project has that script, never `pnpm exec prettier`.
- One subagent at a time. Claude Code may run it in the background: wait for its completion notice, then run `kitchen-log alerts` before anything else.

## Rules that never bend

- Never edit `plan.md`. If the plan is wrong, unclear or contradicts the code or an earlier decision, that is a question for the human.
- Never merge, tag, release, add or update dependencies, touch env files, CI config or `.claude/settings*.json`. Hooks block these; a block is a gate, never a puzzle to work around.
- Log every decision with `kitchen-log decision`. The log is how the human tunes the kitchen; a decision that is not logged did not happen.
- After every subagent returns, run `kitchen-log alerts`. Any alert means stop and escalate.
- Trust files and git, not reports. A cook report is a claim; `git log`, `git show --stat` and the reviewer verdict are evidence.

## 1. Start

1. The `Run log:` line at the top shows the result of `kitchen-log start`, run before you saw this skill.
   - `run … started` or `run … already active`: the run is open, do not start it again.
   - `NEXT_STAGE <stage> …`: no run is open; the last stage is done and the next one has a plan. Ask with one `AskUserQuestion`: "Start stage <stage>: <goal>?", options `Start` and `Not now`. `Start` → `kitchen-log start <stage>` and continue with step 2. `Not now` → end in one line.
   - `MERGE_FIRST …`: no run is open; the last stage is finished and the session is still on its branch. Tell the human the PR waits for the merge, then offer the picker from section 5 step 7 (`I merged it` / `Not yet`), or step 6 if the stage's merge gate in `questions.md` is still open. Never start another stage from a stage branch.
   - `NEEDS_PLAN …` or `ROADMAP_DONE …`: no run is open, and the next move belongs to the brain center. Repeat the message to the human in plain words: which stage is next or that the roadmap is finished, that the brain delivers a package (a stage plan, or new roadmap stages) which `/kitchen:init <package.md>` imports, and the brain center link if the message has one. Then end. Never write plans or roadmap rows yourself.
   - A `WARNING:` line: repeat it to the human in your final message.
   - Anything else (an error, no run line): run `kitchen-log start $ARGUMENTS` yourself. With no arguments it continues the last stage; a stage name or a path selects one.
   - The plan path is the one after `plan` in that line.
2. `node -v && pnpm -v` (or the project's equivalents from `CLAUDE.md`). If a tool is missing, stop: environment problem, question for the human.
3. Read `plan.md`, `progress.md` and `questions.md` (create the last two from the templates if missing), `CLAUDE.md`, and `${CLAUDE_PLUGIN_ROOT}/skills/gotchas/SKILL.md`.
4. Open questions in `questions.md`:
   - Open and unanswered: nothing to do. Stop with reason `gate` and remind the human which question waits. If it is the merge gate, stop the run and offer the merge picker from section 5 step 6 instead.
   - Answered: apply the answer, mark the question `closed`, log `kitchen-log decision note --why "Q<n>: <what the answer changes>"`.

## 2. Branch

If the current branch is `main`, create the branch recorded in `progress.md`, or `feat/<stage>` (`fix/`, `chore/`, `docs/` when the plan's goal says so), and record it in `progress.md`. Commit nothing on `main`.

Brain files and kitchen bookkeeping can be uncommitted at this point:

- `docs/roadmap.md`, `docs/product.md` and the stage's `plan.md` left by `/kitchen:init`;
- status changes in `docs/roadmap.md` made by `kitchen-log` (the new stage `in progress`; after a merge without approve, the previous stage `done`);
- `docs/stages/<earlier stage>/questions.md` and `progress.md` of a stage marked `done`: the merge gate `kitchen-log merged` closed when the PR was merged without approve on its branch.

Right after creating the branch, before any cook is dispatched, check `git status`; if any of these files is uncommitted, stage them file by file and commit them on their own as `docs(<stage>): plan from the brain`. They are the kitchen's own record, never "the human's uncommitted edit". Never leave them for a cook commit: they are outside the cook's `Boundaries`, and the reviewer would rightly reject them. Anything else uncommitted is the human's: leave it alone and mention it.

## 3. Current step

The current step is the first step in `plan.md` that `progress.md` does not mark done.

If it has no breakdown yet, write one into `progress.md`:

- one sub-step = one commit = one fresh cook context, small enough to finish well before context pressure;
- for each sub-step: what, files, how it is checked;
- every "Done when" item of the step is covered by some sub-step;
- all files within `Boundaries`; if the step needs more, that is a question, not a breakdown;
- tests are never mixed into functional sub-steps; they live in the plan's test step.

Log `kitchen-log decision breakdown --step <N> --why "<why this split>"`.

Gate "step breakdown" is on at L0 and L1 unless the plan removes it: raise the gate (section 6) and stop.

## 4. Sub-step loop

For each pending sub-step:

1. **Dispatch the cook.** Use the Agent tool with `subagent_type: "kitchen:cook"` (model from the step's `Notes` if given). The prompt must stand alone, the cook has no memory of earlier sub-steps:
   - plan path, step number and name, the sub-step text, the files to read and change;
   - `Boundaries`, the relevant `Decisions`, the step's `Notes` (exact strings, exact API names);
   - the `Checks` command from the plan;
   - on a retry: the reviewer findings **and every prohibition from the first dispatch again** (a retry that forgets them invites eslint-disable and weakened types).

   Log `kitchen-log decision dispatch --step <N.M> --attempt <k> --why "<what is asked>"`.
2. **Check the result.** `kitchen-log alerts`. If the cook report starts with a KITCHEN GATE block, escalate. Verify a new commit exists (`git log -1 --stat`); no commit means the attempt failed.
3. **Dispatch the reviewer.** `subagent_type: "kitchen:reviewer"` with: the commit SHA, the sub-step text, the step's "Done when", `Boundaries`, `Decisions`, the plan's `Checks` command verbatim, plan path. Then `kitchen-log alerts` again: a `reviewer_mutation` alert means the repository may not be in the state you think. Stop and escalate without dispatching anything else.
4. **Act on the verdict.** Log `kitchen-log decision verdict --step <N.M> --verdict pass|fix --why "<one line>"`.
   - `pass`: mark the sub-step done in `progress.md` with the SHA.
   - `fix`: retry with the cook (log `retry`). When attempts reach the plan's limit (default 2), escalate.
5. At L0, the gate "sub-step review" follows every sub-step: raise it and stop.

## 5. End of step and end of plan

When all sub-steps of a step are done, mark the step done (`kitchen-log decision step_done --step <N>`), then raise the step's gates if any:

- "tests review" at L0 and L1 for a test step: evidence is the test list and the control checks from the cook report;
- "visual check" for UI steps: dispatch the cook for a sub-step that captures screenshots (Playwright, widths from the plan) into `.kitchen/screenshots/<step>/`, uncommitted, then raise the gate with their paths.

When every step is done:

1. Write `decision-draft.md` in the stage directory: what was done, then **What went wrong** as a table Symptom / Cause / Fix built from the log (`kitchen-log summary`), retries, escalations and blocks.
2. Append the merge gate to `questions.md` (section 6, step 1) and mark the stage done in `progress.md` **before** committing, so the branch carries the whole record. Commit the stage files.
3. `git diff --stat main...HEAD`: every changed file outside the plan's `May change` goes into the PR body under "Outside the plan", with the commit that brought it (often the human's own commits between runs). Not listed there: the stage's own files in its `docs/stages/<stage>/` directory and the brain files in the `docs(<stage>): plan from the brain` commit (`docs/roadmap.md`, `docs/product.md`) — they arrive by design.
4. Write the PR body with the Write tool to `.kitchen/pr-body.md` (never a multi-line `--body "…"`: Claude Code always asks to confirm it). It links the plan, summarizes `progress.md`, lists "Outside the plan" and open items.
5. `git push -u origin <branch>`, then `gh pr create --title "<Conventional Commits title>" --body-file .kitchen/pr-body.md`.
6. Log `plan_done`, `kitchen-log stop --reason done`, then the merge picker instead of the gate picker: one `AskUserQuestion` "PR <url> is ready. Approve it for merge?" with options:
   - `Approve` (description: "I checked it; record the approval in the PR, then I merge") → `kitchen-log approve`. It closes the merge gate and marks the stage done in `docs/roadmap.md`, on the branch, and lists the files. Stage them file by file, commit them as `docs(<stage>): approve merge`, `git push -u origin <branch>`. Then tell the human: merge the PR (squash, delete the branch), and show the picker of step 7.
   - `I merged it` → step 7 directly (the human merged without approve; the record is written after the merge and rides with the next stage).
   - `Not yet` → record nothing, the question stays open, end.
   - `Stop` → `kitchen-log answer 'stop'`, end.

   Never `Approve and continue` here: there is nothing to continue.
7. Picker after approve: one `AskUserQuestion` "Merge PR <url>, then tell me", options `I merged it` / `Not yet` (end; `/kitchen:run` brings this picker back with `MERGE_FIRST`). On `I merged it`: `git switch main` and `git pull` (two separate commands), then `kitchen-log merged`. It checks with `gh` that the PR is really merged and prints what comes next. Until it succeeds, never say the PR is merged, whatever the human said: if it fails, quote its message and end. After an approve it writes nothing and `main` stays clean; after a merge without approve it closes the merge gate and marks the stage done itself (never `kitchen-log answer` for this) and lists the files; they go into the next stage's first commit (section 2). If it prints `NEXT_STAGE`, ask "Start stage <stage> now?" (`Start` / `Not now`) and on `Start` run `kitchen-log start <stage>` and begin from section 1 step 2 — in a fresh run, with the new stage's plan. If it prints `NEEDS_PLAN` or `ROADMAP_DONE`, hand over to the brain center as in section 1.

## 6. Raising a gate or escalating

1. Append to `questions.md` (format from the template): Gate, Question, Evidence (paths, SHAs, log lines), Kitchen suggests, Options.
2. `kitchen-log decision gate --step <N> --why "<gate>: <question in one line>"` (use `escalate` instead of `gate` for unplanned stops).
3. Update `progress.md` so a fresh session can resume from it alone.
4. `kitchen-log stop --reason gate|escalation|done|limit`. From here on the run is closed and nothing waits on the human.
5. Two or three lines of status, then the **gate picker**: one `AskUserQuestion` with the question's text as the question and these options:
   - `Approve` — record the answer `approve` and end;
   - `Approve and continue` — record `approve` and continue the stage in this session;
   - `Stop` — record `stop` and end.

   The human can also type their own answer instead of picking an option; treat it as an answer to record and continue with (usually `change: …`). Prefix it with `change: ` unless it already starts with `approve`, `change:` or `stop`.
6. Record the answer: `kitchen-log answer '<text>'`, single-quoted, with any `'` inside written as `'\''`. Never edit `questions.md` by hand for this.
7. To continue: `kitchen-log start <plan path>` (same plan), then go back to section 1 step 3. Otherwise end with one line: how to continue later (`/kitchen:run`).

If the picker is dismissed or nobody answers, nothing is lost: the question stays open in `questions.md`, and `/kitchen:answer` or `/kitchen:run` pick it up later.

Escalate, never improvise, when: a hook blocked an action, a limit is reached, an alert fired, the cook or reviewer reports something the plan does not cover, the plan contradicts the code or a decision record, or the same failure repeats.
