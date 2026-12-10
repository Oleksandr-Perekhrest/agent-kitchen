# Decision records

Decisions about agent-kitchen itself, in Ukrainian. Each record: context, a table Topic / Decision / Why, open items.

| # | Record | Summary |
|---|---|---|
| 0001 | [Architecture](0001-architecture.md) | Brain and kitchen, `plan.md` as the contract, state in files and git, gates as deferred questions |
| 0002 | [Plan format and gates](0002-plan-format-and-gates.md) | `plan.md` template, always-on stops, autonomy levels L0–L3, merge always human |
| 0003 | [Kitchen plugin and run log](0003-kitchen-plugin-and-run-log.md) | Plugin layout, roles, guard hooks, run log with the WATCH block; first runs |
| 0004 | [Short commands](0004-short-commands.md) | `/kitchen:run`, `status`, `answer`, `log`; gate picker |
| 0005 | [First full stage](0005-first-full-stage.md) | kitchen-sandbox stage 01 end to end: numbers, what went wrong, lessons |
| 0006 | [Roadmap and status line](0006-roadmap-and-status-line.md) | `docs/roadmap.md`, next stage, hand-over to the brain, status line |
| 0007 | [Brain center and packages](0007-brain-center-and-packages.md) | Claude Project per product with `templates/brain/guide.md`, roadmap stage sections, packages imported by `/kitchen:init`, plan checks |
| 0008 | [After merge and ad-hoc checks](0008-after-merge-and-ad-hoc-checks.md) | `Approve` in the merge picker puts the merge record into the PR; corrections for `pnpm vitest`, `node -e`, `grep $'…'`; plan warnings for invisible characters (0.6.0) |
