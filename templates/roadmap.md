# Roadmap: <project>

Brain: <link to the brain center, e.g. the claude.ai project>

The brain owns this file: it adds stages, describes them under "Stages" and writes their plans in `docs/stages/<stage>/plan.md`. It delivers them as a package that `/kitchen:init` imports; a stage with a plan becomes `ready`. The kitchen changes only the Status cell, through `kitchen-log`: `in progress` when a run starts, `done` after the human merges the stage PR, `next` on the stage that follows.

Statuses: `planned` (no plan yet) · `ready` (plan committed) · `next` · `in progress` · `done` · `dropped`

| Stage | Goal | Status |
|---|---|---|
| 00-<name> | <one line> | done |
| 01-<name> | <one line> | ready |
| 02-<name> | <one line> | planned |

## Stages

Every open stage has a section here. The brain fills Answers when it writes the stage plan; until then the questions are a starting list, not a contract.

### 00-<name>

Brain only, no kitchen run: <what was decided, where the decision record is>.

### 01-<name>

Result: <what exists when the stage is merged>

Tasks:

- <task>

Questions:

- <question to settle before the plan>

Answers: <filled by the brain with the plan, or "see plan">

Depends on: <earlier stages or decisions this stage builds on>

### 02-<name>

Result: <...>

Tasks:

- <task>

Questions:

- <question>

Answers:

Depends on: 01-<name>
