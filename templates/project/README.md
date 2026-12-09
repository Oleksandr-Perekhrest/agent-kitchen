# Project template

Files copied once into a new project. Each project then adapts them; improvements to the shared parts come through the `kitchen` plugin, not through these copies.

| File | Copy to | What it does |
|---|---|---|
| `.claude/settings.json` | `.claude/settings.json` | Declares the `agent-kitchen` marketplace, enables the `kitchen` plugin, sets `acceptEdits` and the command allowlist for unattended runs |
| `gitignore.snippet` | append to `.gitignore` | Keeps the run log, agent memory and local settings out of git |
| `docs/roadmap.md` from `templates/roadmap.md` | `docs/roadmap.md` | Stages in order with their status; lets `/kitchen:run` pick the next stage and hand over to the brain when there is none |
| `prettierignore.snippet` | append to `.prettierignore` | Keeps kitchen-managed stage files out of `format:check`: they are edited between runs and a trailing blank line must not fail the checks |

## Scripts the kitchen expects

Besides the checks (`format:check`, `lint`, `typecheck`, `test`, `build`):

| Script | Example (pnpm + Prettier + Vitest) | Why |
|---|---|---|
| `format:file` | `prettier --write` | Formats only the files passed to it; `pnpm format <file>` formats the whole project and can touch files outside the step |
| `test:repeat` | `vitest run && vitest run && vitest run && vitest run && vitest run` | Plans ask for the suite to pass several times in a row; shell loops cannot be pre-approved, a script can |

## Status line

`settings.json` sets a status line that shows what the kitchen is doing, refreshed every second: the running subagent with its sub-step and elapsed time, the chef working, a question waiting for you, or a finished stage. `kitchen-log` copies the script into `.kitchen/statusline.mjs` on every start and status, so it follows the plugin version. A status line in your user settings is overridden in this project.

## Adapting the allowlist

The allowlist assumes a pnpm + TypeScript project with the check scripts from the playbook (`format:check`, `lint`, `typecheck`, `test`, `build`). Change the `pnpm …` lines to the project's own commands.

Keep it narrow: every line is a command the kitchen may run without asking. Dangerous actions are blocked by the plugin's hooks whatever the allowlist says, but the allowlist is what decides whether an unattended run stalls on a prompt. Every prompt during a run is logged as `permission_prompt`, and `/kitchen:debrief` proposes the exact lines to add.

`acceptEdits` lets the kitchen edit files in the project without asking. Protected paths (env files, `.github/`, `.claude/settings*.json`, `pnpm-workspace.yaml`, lockfiles, `plan.md`) are still blocked by the hooks.

## Stage files

Each stage or ticket lives in `docs/stages/<stage>/`:

```
docs/stages/<stage>/
  plan.md            from agent-kitchen templates/plan.md, written by the brain
  progress.md        created and kept by the chef
  questions.md       created by the chef, answered by the human
  decision-draft.md  written by the chef at the end
```

## First run checklist

1. Copy the files above and commit them on a branch.
2. Start Claude Code at the repository root and trust the folder: marketplace and allow rules from a committed settings file apply only after that.
3. Inside the session: `/plugin` shows `kitchen@agent-kitchen` enabled; `!node -v` prints a version (hooks need Node).
4. Write `docs/stages/<stage>/plan.md` and run `/kitchen:run <stage>`.
