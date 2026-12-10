# Developing agent-kitchen

How the system is built, how to change it safely, and where it stands. Read this first in any new session that works on the plugin.

## The system in one picture

```
BRAIN (human + Claude, templates/brain/)       KITCHEN (Claude Code + plugin "kitchen")
docs/product.md  ── what and why               /kitchen:init <package.md> → checks, writes brain files
docs/roadmap.md  ── stages in order            /kitchen:run  → chef (main session)
docs/stages/<s>/plan.md ── the contract  ───►     ├─ kitchen:cook      one sub-step, fresh context, commits
                                                  ├─ kitchen:reviewer  read-only review of the commit
                                                  ├─ hooks             gates, corrections, run log
                                                  └─ kitchen-log       state, decisions, status, roadmap
       ◄── questions.md (gates), decision-draft.md, PR ──┘
human: answers gates, merges PRs, approves gotchas
```

- **The brain delivers a package**: one markdown file with whole brain files (`templates/package.md`). `/kitchen:init` checks it and writes it, or writes nothing; the brain checks it first with `scripts/check-package.mjs`.
- **State lives in files and git**, never in an agent's context: `plan.md` (brain → kitchen, read-only for the kitchen), `progress.md` and `questions.md` (kept by the chef), `docs/roadmap.md` (brain-owned; the kitchen changes only Status), `.kitchen/` (run log, gitignored).
- **Short runs.** A run is one `/kitchen:run` until a gate, an escalation or the end. Gates are deferred questions: the run stops, the human answers (`/kitchen:answer` or the picker), the next run continues from files.
- **Mechanics over prompts.** Anything that must hold is a hook (gate or correction), not a sentence in a prompt. Prompts say how to work; hooks make the important parts true.

Decision records with the reasoning: [decisions/](decisions/README.md).

## Repository layout

| Path | What |
|---|---|
| `.claude-plugin/marketplace.json` | Makes the repository a Claude Code plugin marketplace |
| `plugins/kitchen/.claude-plugin/plugin.json` | Plugin manifest; `version` pins installs |
| `plugins/kitchen/skills/run/` | `/kitchen:run` — the chef's procedure |
| `plugins/kitchen/skills/init/` | `/kitchen:init <package.md>` — imports a brain package through `kitchen-log init` |
| `plugins/kitchen/skills/{status,answer,log,debrief}/` | Short commands; data comes from `kitchen-log` through `!` injection |
| `plugins/kitchen/skills/gotchas/` | Known pitfalls: `SKILL.md` is the index, topic files hold tables |
| `plugins/kitchen/agents/{cook,reviewer}.md` | Subagents |
| `plugins/kitchen/hooks/hooks.json` | One shell-form command for 13 events → `scripts/hook.mjs` |
| `plugins/kitchen/scripts/hook.mjs` | Dispatcher: guard, event log, WATCH, git snapshots around subagents |
| `plugins/kitchen/scripts/guard.mjs` | Rules: gates (human decides), corrections (redo it right), watch-only |
| `plugins/kitchen/scripts/kitchen-log.mjs` | CLI behind `bin/kitchen-log`: runs, decisions, alerts, status, answers, roadmap, summaries |
| `plugins/kitchen/scripts/roadmap.mjs` | Reads `docs/roadmap.md`, changes Status cells, finds the next stage, lists `## Stages` sections |
| `plugins/kitchen/scripts/package.mjs` | Brain packages: parse, plan and roadmap checks, import that keeps the kitchen's statuses |
| `plugins/kitchen/scripts/check-package.mjs` | Package check without a project, for the brain |
| `plugins/kitchen/scripts/statusline.mjs` | Status line; copied into each project's `.kitchen/` (self-contained on purpose) |
| `plugins/kitchen/templates/` | `progress.md`, `questions.md` the chef creates |
| `templates/plan.md`, `templates/roadmap.md`, `templates/product.md`, `templates/package.md` | Brain's templates |
| `templates/brain/` | Brain center: `guide.md` (rules every brain chat follows), `instructions.md` (for a product's Claude Project) |
| `templates/project/` | Copied once into a project: settings with allowlist and status line, ignore snippets |
| `test/` | `guard.test.mjs` (rules), `kitchen.test.mjs` (end-to-end in throwaway git repos), `package.test.mjs` (packages and plan checks), `docs.test.mjs` (changelog entry for the current version, analysis index) |
| `decisions/` | Decision records about the system itself |
| `CHANGELOG.md` | Every version by part of the system: brain center, chef, cook, reviewer, hooks, kitchen-log and reports, templates, repository |
| `analysis/` | Findings from every chat that watches runs or checks them against the code, with an index and a summary of all runs |
| `claude-project/` | Instructions and context for the claude.ai project where the plugin is developed; recreate it on any account from here |

## Development loop

1. **Change** the plugin. Node built-ins only, no dependencies: hooks must run on any machine with `node`.
2. **Test:** `npm test` (no install needed). Every new guard rule gets a case in `test/guard.test.mjs`, preferably the real command that showed the problem. Behavior of hooks or `kitchen-log` gets a scenario in `test/kitchen.test.mjs`.
3. **Validate:** `claude plugin validate ./plugins/kitchen` and `claude plugin validate .` (the icon warning is expected).
4. **Try it locally** without publishing: `claude --plugin-dir ./plugins/kitchen` in a test project, or add this checkout as a marketplace (`claude plugin marketplace add ./`).
5. **Real run:** [kitchen-sandbox](https://github.com/Oleksandr-Perekhrest/kitchen-sandbox) is the test project. Write a small stage, run it at `--debug 2`, read `/kitchen:log` and `/kitchen:debrief`.
6. **Record** what you learned: a gotcha row (`kitchen-behavior.md` for agent behavior), a decision record for a design choice, findings from a chat in `analysis/` (named `<chat>-chat-findings-<YYYY-MM-DD-HH-MM>.md`, added to its index and summary).

## Releasing

1. Bump `version` in `plugins/kitchen/.claude-plugin/plugin.json` in every PR that changes the plugin. Every log line carries the version, so behavior changes trace back to a release.
2. Add the version to `CHANGELOG.md`, one line per part it touched, and move anything from `Unreleased` into it. `npm test` fails without the entry.
3. Branch, PR with a Conventional Commits title, required checks `PR title` and `checks`, squash merge.
4. In each project, after the merge (the patch hand-over ends with these steps):
   1. `/plugin marketplace update agent-kitchen`
   2. `/plugin` → `kitchen`: check the version; if it is old, choose "Update now"
   3. `/reload-plugins`

   Restart `claude` when the status line changed.
5. Never update the plugin in the middle of a stage: finish or stop the stage first.

## Conventions

- **Languages:** code, prompts, plans, gotchas, README: English. Decision records and discussion: Ukrainian.
- **Prompts** (skills, agents) say *how to work*; anything that must hold goes into `guard.mjs` with a test.
- **Gate vs correction:** a gate is reserved for the human (merge, dependencies, secrets, history rewrites, leaving the plan's boundaries); a correction is "wrong way, redo it" (file writes through Bash, `cd`, `echo $?`, chat questions during a run).
- **Free user text never goes into a `!` shell injection** in a skill; the model calls `kitchen-log` with the text single-quoted.
- **Commands for the human:** no inline comments (zsh), one slash command per message, chains start with `test -f <patch> &&` when they apply a patch.
- **Hooks never break a session:** logging errors are swallowed and logged as `hook_error`; only guard verdicts exit 2.

## The Claude Project

Design and development happen in a claude.ai project whose instructions and context are kept in [claude-project/](claude-project/README.md), so the project can be recreated on any account. When the state changes (a release, a finished stage, a new decision), update `claude-project/context.md` in the same patch, then replace the project's knowledge copy.

## Working without the GitHub connector

The work organization's Claude account has the GitHub connector disabled, so a Claude chat cannot push. The flow that works: Claude builds changes in its own clone of the (public) repository, commits them with the author's identity and hands over a `.patch`; the author applies it:

```bash
test -f ~/Downloads/<name>.patch && git switch main && git pull && git switch -c <branch> && git am ~/Downloads/<name>.patch && git push -u origin <branch> && gh pr create --fill
```

## Where it stands (plugin 0.6.0)

Proven on kitchen-sandbox: stages 01 (L1), 02 and 03 (L2) went plan → kitchen → PR → merge; roadmap-driven next stage and hand-over to the brain work. Stages 04 and 05 (L2) went the whole new way: brain package from a fresh Claude Project → `/kitchen:init` → kitchen → PR → merge, every sub-step accepted on the first review ([0008](decisions/0008-after-merge-and-ad-hoc-checks.md)).

New in 0.6.0, not yet proven in a run: `Approve` in the merge picker (`kitchen-log approve` puts the merge record into the PR, `main` stays clean), corrections for ad-hoc checks (`pnpm vitest`, `node -e`, `grep $'…'`), plan warnings for invisible characters.

Next, roughly in order:

- Stage 06-money in kitchen-sandbox, the first run at L3, on 0.6.0.
- Status line colors (proposal F1 from the 04–05 findings), after checking that Claude Code renders ANSI in the status line.
- `/kitchen:plan <stage>` in Claude Code as the alternative to a chat package; `/kitchen:survey` for private repositories.
- First real project stage (Pawspital).
- Version B of the kitchen: an external orchestrator with headless runs and GitHub events (own Node script, LangGraph, or Claude Agent SDK / Managed Agents) — after more runs show where version A falls short.
- Open items in decision records: time limits per sub-step (the chef has no clock), visual checks for React Native, `plan-check` at run start.
