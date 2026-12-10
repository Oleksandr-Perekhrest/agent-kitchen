# Changelog

What changed in each version of agent-kitchen, by part of the system. The why behind a change lives in the linked decision record; what the runs showed lives in [analysis/](analysis/README.md).

Parts:

- **Brain center** — `templates/brain/` (guide, instructions), packages, `/kitchen:init`.
- **Chef** — `skills/run/` and the other `/kitchen:*` skills: how a stage is run, gates and pickers.
- **Cook** — `agents/cook.md`.
- **Reviewer** — `agents/reviewer.md`.
- **Hooks** — `scripts/guard.mjs`, `scripts/hook.mjs`: gates, corrections, event log.
- **kitchen-log and reports** — `kitchen-log` commands, `/kitchen:log`, summaries, `/kitchen:debrief`, status line.
- **Templates** — `templates/plan.md`, `templates/roadmap.md`, `templates/project/`.
- **Repository** — tests, CI, docs, decisions, the Claude Project files.

Every PR that changes the plugin adds its version here, with only the parts it touched. Changes outside the plugin collect under `Unreleased` until the next version. `npm test` fails if the version in `plugin.json` has no entry.

## Unreleased

- **Repository:** `CHANGELOG.md` with every version by part; [analysis/](analysis/README.md) keeps findings from every chat in git with an index and a summary of all runs; `test/docs.test.mjs` checks both. Update steps after every patch in `claude-project/`.

## [0.6.0] — 2026-12-10 · [0008](decisions/0008-after-merge-and-ad-hoc-checks.md)

From the sandbox runs 04-relative-time and 05-parse-duration ([analysis](analysis/README.md)).

- **Brain center:** invisible characters in plans are named in words or as `\u{A0}`, never as four-digit escapes. Every invalid-input case names the error type and message, the test checks both, and the plan says which error wins when two apply. A stage with a merged PR counts as finished even if `main` still says `in progress`. `init` prints `kept <stage>: <status>` for every status the project kept.
- **Chef:** the merge picker gets `Approve`: `kitchen-log approve` closes the merge gate and marks the stage done on the branch, the chef commits it as `docs(<stage>): approve merge` and pushes, so `main` stays clean after the merge. Only `kitchen-log merged` can say a PR is merged. `MERGE_FIRST`: no new stage starts from a finished stage's branch. After a merge without approve, the files `merged` wrote are kitchen bookkeeping in the next stage's first commit.
- **Cook:** `pnpm test <path>` for one test file; no `node -e` probes; the Grep tool instead of `grep $'…'`; invisible characters in code as brace escapes; the test runner's summary line is copied verbatim into the report.
- **Reviewer:** the same tool rules as the cook.
- **Hooks:** corrections `test-runner-direct` (`pnpm vitest`), `node-eval` (`node -e/-p/--eval/--print/--input-type`), `grep-ansi-c` (`grep` with `$'…'`).
- **kitchen-log and reports:** new `approve` command. `merged` closes an open merge gate itself and lists the files it wrote. `/kitchen:log` shows `permission_prompt N (M commands)`. `plan-check` and `check-package` warn about bare invisible characters and four-digit escapes.
- **Templates:** the plan's Notes line covers invisible characters and invalid input.

## [0.5.1] — 2026-12-09 · [0007](decisions/0007-brain-center-and-packages.md), cross-review addendum

- **Brain center:** guide sections "What the kitchen cannot do" (CI, secrets, dependencies, merges become manual steps for the human), the roadmap skeleton as a default, `## Stages` sections only for open stages, the roadmap table exactly Stage / Goal / Status.
- **Chef:** brain files left by `/kitchen:init` are committed on their own as `docs(<stage>): plan from the brain` right after the branch is created, never in a cook commit.

## [0.5.0] — 2026-12-09 · [0007](decisions/0007-brain-center-and-packages.md)

- **Brain center:** a Claude Project per product working from `templates/brain/guide.md`; modes Init, Stage, Revise; packages (one markdown file with `## File:` blocks) imported by `/kitchen:init`; `check-package.mjs` for the brain before delivery.
- **kitchen-log and reports:** `init` (checks first, writes only without errors, keeps the project's `in progress` and `done`), `plan-check`.
- **Templates:** roadmap stage sections (Result, Tasks, Questions, Answers, Depends on), `templates/product.md`, `templates/package.md`.

## [0.4.1] — 2026-12-09 · [0006](decisions/0006-roadmap-and-status-line.md), addendum

- **Chef:** stage files and roadmap statuses stay out of "Outside the plan" in the PR body.
- **Templates:** `docs/roadmap.md` in `prettierignore.snippet`; a plan that changes behavior lists every existing test whose expectation changes.
- **Repository:** plugin tests in the repository (`npm test`) and the `checks` CI job; `DEVELOPMENT.md`.

## [0.4.0] — 2026-12-09 · [0006](decisions/0006-roadmap-and-status-line.md)

- **Chef:** `/kitchen:run` without arguments follows `docs/roadmap.md`: continue, offer the next stage, or hand over to the brain.
- **Hooks:** agents cannot edit the roadmap; the kitchen changes only Status, through `kitchen-log`.
- **kitchen-log and reports:** roadmap statuses, `merged` (checks the merge with `gh`), status line with `refreshInterval: 1` (running subagent, sub-step, elapsed time, waiting question).
- **Templates:** `templates/roadmap.md`.

## [0.3.1] — 2026-12-09 · [0005](decisions/0005-first-full-stage.md)

- **Chef:** PR body through `--body-file`; merge gate and stage notes committed before the push; a separate merge picker (I merged it / Not yet / Stop); the PR body lists files outside `May change`.
- **Hooks:** `no-cd` correction.

## [0.3.0] — 2026-12-09 · [0005](decisions/0005-first-full-stage.md)

- **Chef:** gate picker at the end of a run; free user text never goes into `!` commands.
- **Cook, Reviewer:** git from the working directory; no shell loops (`test:repeat` in the project template).
- **kitchen-log and reports:** only files that became dirty during the cook's run are reported; tagged prompts logged as `system_prompt`.

## [0.2.0] — 2026-12-09 · [0004](decisions/0004-short-commands.md)

- **Chef:** `/kitchen:run` (stage name or prefix, continues the last stage), `/kitchen:status`, `/kitchen:answer`, `/kitchen:log`.
- **Templates:** `prettierignore.snippet` in the project template.

## [0.1.2] — 2026-12-09 · [0003](decisions/0003-kitchen-plugin-and-run-log.md)

- **Chef:** no `AskUserQuestion` during a run; questions go to `questions.md`. The run skill starts `kitchen-log start` itself.
- **Cook, Reviewer:** a "How to use tools" section in every role. The reviewer verifies only committed code through the project's tests.
- **Hooks:** corrections `bash-file-write`, `exit-echo`; running subagents tracked, their events attributed to them.
- **kitchen-log and reports:** a warning when the previous run ended without a gate or done; the human's prompts during a run logged as `human_intervention`.

## [0.1.1] — 2026-12-09

- **Hooks:** shell form `node "${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs"`, works on every Claude Code version.
- **Templates:** `Read(~/.claude/plugins/cache/agent-kitchen/**)` in the project allowlist.

## [0.1.0] — 2026-12-09 · [0003](decisions/0003-kitchen-plugin-and-run-log.md)

- **Chef, Cook, Reviewer:** first plugin: the chef skill with gates in `questions.md`, cook and reviewer subagents.
- **Hooks:** guard hooks with gates for the human; event log.
- **kitchen-log and reports:** run log with the WATCH block, `/kitchen:debrief`.
