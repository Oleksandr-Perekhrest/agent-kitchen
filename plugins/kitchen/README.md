# kitchen plugin

Claude Code plugin that executes a `plan.md` (see [templates/plan.md](../../templates/plan.md)) with three roles and stops at human gates.

| Component | Path | What it does |
|---|---|---|
| `/kitchen:run [<stage> \| <plan.md>] [--debug N]` | `skills/run/` | The chef: breaks steps into sub-steps, dispatches cook and reviewer, keeps `progress.md` and `questions.md`, raises gates. No argument: continues the last stage if it is not done; otherwise offers the next stage from `docs/roadmap.md`, or hands over to the brain center when the next stage has no plan or the roadmap is finished |
| `/kitchen:init <package.md>` | `skills/init/` | Imports a package from the brain center: `docs/roadmap.md`, `docs/product.md`, stage plans. Checks it first (`scripts/package.mjs`) and writes nothing if a check fails; keeps the kitchen's statuses; a stage with a plan becomes `ready`. Commits nothing |
| `/kitchen:status [stage]` | `skills/status/` | Stage, steps with sub-steps, open questions, last run |
| `/kitchen:answer <text>` | `skills/answer/` | Writes the answer into the open question: `approve`, `change: <what>`, `stop` |
| `/kitchen:log [last \| <run> \| <stage>] [--full]` | `skills/log/` | Short run summary; `--full` for the complete report |
| `kitchen:cook` | `agents/cook.md` | Implements one sub-step in a fresh context, runs checks, commits |
| `kitchen:reviewer` | `agents/reviewer.md` | Read-only review of one commit; returns `VERDICT: pass` or `VERDICT: fix` |
| `/kitchen:debrief [run]` | `skills/debrief/` | Analyzes a run log and proposes changes; changes nothing |
| Gotchas | `skills/gotchas/` | Known pitfalls: index plus topic files |
| Guard and log | `hooks/hooks.json`, `scripts/hook.mjs`, `scripts/guard.mjs` | Hard stops (gates for the human), corrections (redo it the right way) and the event log; active only during a run |
| `kitchen-log` | `bin/kitchen-log` | Run start and stop, chef decisions, alerts, status, answers, package import, `plan-check`, `approve` (merge gate closed and stage marked done on the branch, so the PR carries the record), `merged` (checks the merge with `gh`), deterministic summaries |
| Package check | `scripts/check-package.mjs` | `node check-package.mjs <package.md>`: the same checks without a project, for the brain before it delivers a package |

Stages live in `docs/stages/<stage>/`, in the order of `docs/roadmap.md` (template: [templates/roadmap.md](../../templates/roadmap.md)). The brain owns the roadmap; the kitchen changes only stage status, through `kitchen-log`. A stage is named by its folder or a unique prefix: `/kitchen:run 01` is `docs/stages/01-plural-uk/plan.md`.

A typical loop:

```
/kitchen:init ~/Downloads/package.md
/kitchen:run
/kitchen:status
/kitchen:answer approve
/kitchen:run
/kitchen:log
```

## Install

```
/plugin install kitchen --marketplace Oleksandr-Perekhrest/agent-kitchen
```

Or declare it in the project's `.claude/settings.json`, as [templates/project](../../templates/project/README.md) does.

## Status line

The project template configures Claude Code's status line to show the kitchen, refreshed every second:

```
🍳 02-duration · ⠹ cook 2.1 · 0:35
🍳 02-duration · ⠼ chef working · run 3:10
🍳 02-duration · ❓ Q4 waiting for you · /kitchen:answer
🍳 02-duration · ✅ done · /kitchen:run for the next stage
```

## Requirements

`node` on the `PATH` of the shell Claude Code starts from (hooks and `kitchen-log` are Node scripts with no dependencies). Check with `node -v` inside a Claude Code session before the first run.

## Run log

Everything goes to `.kitchen/` in the project (gitignored):

```
.kitchen/state/active.json        current run; hooks do nothing without it
.kitchen/logs/<run>.jsonl         every event
.kitchen/logs/<run>.watch.jsonl   only the WATCH block
.kitchen/state/alerts.jsonl       alerts the chef must read after each subagent
.kitchen/debriefs/<run>.md        written by /kitchen:debrief
```

Debug level per run: `--debug 0|1|2` on `/kitchen:run`, or `KITCHEN_DEBUG` in the environment.

| Level | Logged |
|---|---|
| 0 | Run and subagent boundaries, chef decisions, blocked actions, WATCH |
| 1 *(default)* | + every tool call and result, as summaries with durations |
| 2 | + tool inputs and outputs, truncated to 2000 characters |

Secrets that look like keys, tokens or `*_KEY=` assignments are redacted before writing.

### WATCH

Logged at every level, into the main log and a separate `.watch.jsonl`, and shown first in the summary and the debrief.

| Watch type | Concern | Source |
|---|---|---|
| `permission_prompt` | Unattended runs: the kitchen needed a human to approve a command, so the allowlist has a gap | `PermissionRequest` hook |
| `permission_denied` | Same, the command was refused | `PermissionDenied` hook |
| `waiting_for_human` | The session sat waiting for input; attributed to the running subagent when there is one (`inferred`) | `Notification` hook |
| `asked_human` | An agent tried to ask in the chat instead of `questions.md` | `PermissionRequest` for `AskUserQuestion` |
| `human_intervention` | The human typed into the session during a run | `UserPromptSubmit` hook |
| `correction` | An agent did something the wrong way (file write through Bash, `echo $?`, chat question) and was told to redo it | Guard in `PreToolUse` |
| `reviewer_write_attempt` | Reviewer integrity: the reviewer tried to change something and was blocked | Guard in `PreToolUse` |
| `reviewer_mutation` | Reviewer integrity: the repository differs after the reviewer ran (HEAD, branch, working tree or diff) | Git snapshot at `SubagentStart` vs `SubagentStop`; also raises an alert that stops the chef |
| `cook_no_commit`, `cook_dirty_tree` | The cook finished without a commit, or left uncommitted changes | Same snapshot |
| `compaction`, `compaction_resumed` | Context was compacted mid-run | `PreCompact`, `SessionStart` |
| `adhoc-package-exec`, `package_json_edit` | `npx`/`dlx` use and `package.json` edits that may smuggle dependencies | Guard in `PreToolUse` |

## Versioning

`version` in `.claude-plugin/plugin.json` pins installs. Bump it in every PR that changes agents, skills, hooks or scripts: every log line carries the version, so behavior changes can be traced to a prompt change.
