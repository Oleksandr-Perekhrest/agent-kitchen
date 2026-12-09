# Roadmap: <project>

Brain: <link to the brain center, e.g. the claude.ai project>

The brain owns this file: it adds stages, writes their plans in `docs/stages/<stage>/plan.md` and sets a stage to `ready` when its plan is committed. The kitchen changes only the Status cell, through `kitchen-log`: `in progress` when a run starts, `done` after the human merges the stage PR, `next` on the stage that follows.

Statuses: `planned` (no plan yet) · `ready` (plan committed) · `next` · `in progress` · `done` · `dropped`

| Stage | Goal | Status |
|---|---|---|
| 01-<name> | <one line> | ready |
| 02-<name> | <one line> | planned |
