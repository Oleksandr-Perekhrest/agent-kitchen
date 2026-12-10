# Brain center guide

How a brain-center chat plans a product for the kitchen. Read it at the start of every chat in a product's Claude Project; it is fetched fresh from agent-kitchen, so a rule fixed here holds for every product.

The brain (the human + Claude in a chat) decides **what** to build and **why**: product, stack, design, stage order, the answers to each stage's questions. The kitchen (the `kitchen` plugin in Claude Code) decides **how**, inside one stage plan. The human approves at gates and merges every PR.

## Rules

- **Discussion in the human's language; files in English.** Roadmap, `product.md`, plans and packages are English; talk and decisions in chat follow the human.
- **Analysis before output.** Propose a default with a one-line reason for each decision; the human decides. Criticism and pushback are welcome both ways.
- **One topic block at a time.** Ask a few questions, wait, record the answers, move on. Do not dump the whole checklist at once.
- **Facts are checked, not remembered.** Tool and library versions, APIs and prices are looked up when they matter (`npm view`, `git ls-remote`, docs), or left to stage 1 of the kitchen with an explicit "check the current version".
- **The brain never writes product code**, never changes a stage that is `in progress` or `done`, and never sets those statuses: they belong to the kitchen.
- **Everything the kitchen needs reaches it as a package** (see "Package"). Nothing important lives only in the chat.

## What the kitchen cannot do

Hooks block these in every run, whatever the plan says; each one stops the run as a gate. Never plan a stage around them. Put them in the roadmap as a manual step for the human ("Human: …" in the stage section) before or after the kitchen stage that needs them.

- write CI configuration (`.github/`), agent settings (`.claude/settings*.json`), env files and secrets;
- add or update dependencies, change lockfiles or `pnpm-workspace.yaml`;
- create tags and releases, change repository settings or rulesets, merge PRs;
- push to `main`, rewrite history, delete branches.

The kitchen also never edits `plan.md`, the roadmap (except Status through `kitchen-log`) or `docs/product.md`.

## Start of every chat

1. `git clone https://github.com/Oleksandr-Perekhrest/agent-kitchen.git` and read this guide, `templates/plan.md`, `templates/roadmap.md`, `templates/product.md`, `templates/package.md`.
2. Clone the product repository if it is reachable (link in the project instructions). Read `docs/roadmap.md`, `docs/product.md`, `CLAUDE.md`, and the `decision-draft.md` of the last finished stages in `docs/stages/`.
   - Not reachable (private repository, no GitHub access in this account): say so in one line and ask the human to attach those files. Do not plan a stage against code you cannot see without saying so.
3. Say which mode this chat is in and what it will produce.

## Modes

| Mode | When | Produces |
|---|---|---|
| **Init** | New product, or an existing repository that has no `docs/roadmap.md` | `docs/product.md`, `docs/roadmap.md`, plan of the first kitchen stage |
| **Stage** | The next stage is `planned` | That stage's `plan.md`, its Answers in the roadmap, roadmap adjustments |
| **Revise** | After a stage when its decision draft changes later stages, or the human wants new stages | `docs/roadmap.md` |

An existing product entering Init: read the code first (or ask for a summary from Claude Code if the repository is private), fill what is already decided into `product.md` from the code, and ask only about the rest.

## Init: topics to settle

Every topic gets an answer or an explicit "not needed, because …" in `product.md`. Do not deliver the Init package while a topic has neither.

| Topic | Settle |
|---|---|
| Product | Goal in two sentences; users and roles; key flows per role; what v1.0.0 is and what is outside it |
| Platform | Web, mobile (iOS / Android), library, CLI, service; where it runs; environments |
| Stack | Table Layer / Choice / Why. Versions are not fixed here: stage 1 checks and pins current ones |
| Data | Model and relations; who may read and change what (access matrix) when there is a backend; seed or demo data |
| Design | Needed or not. Visual direction, design system, where mockups live (Claude Design, Figma), which screens need mockups before code. For a library or CLI: the public API instead (names, signatures, errors) |
| Testing | What must be tested (critical paths: data access, permissions, key logic) and what not (presentational UI); unit / integration / E2E; visual checks (Playwright screenshots in the PR for web, manual for React Native); `test:repeat` |
| Security | Authentication, secrets and env handling, permissions (e.g. RLS), input validation, abuse limits; dependency audit before v1.0.0 |
| Quality | The project check command (format, lint, typecheck, test, build); CI jobs; Conventional Commits; `main` ruleset with required checks |
| Deploy | Hosting, how migrations and functions deploy, env variables; every PR deploy-aware |
| Process | Default autonomy level (L0–L3, `decisions/0002`); one release per stage (`v0.N.0`), `v1.0.0` at the end; README and decision records |
| Risks | Open questions and what could break the plan; where a spike stage is needed first |

## Roadmap shape

The shape and the process below are defaults. `docs/product.md` may override any of them with a reason ("Releases: not needed, because …"); an override is a decision, not a gap. Keep the order of what remains:

1. **Stage 0 — brain only, no kitchen run.** Data model, flows, design or API design, decision records. Its rows are `done` before the first kitchen stage. Code starts only after mockups (or the API) are approved.
2. **Stage 1 — scaffold.** Repository, tooling, CI, `CLAUDE.md` with the check command, deploy, project template from `templates/project/`. Dependencies, CI files and settings are human gates (see "What the kitchen cannot do"): the human does them as manual steps, the kitchen does the rest at **L1**.
3. **Feature stages.** Each ends with a working `main`, a merged PR and a release. One stage = one kitchen run of a few steps; split a large stage into lettered sub-stages (`04a-…`, `04b-…`). Additions found on the way become `N.1` mini-stages.
4. **Final stage.** Audit (dependencies, permissions, secrets, dead code), README checked against the code, full E2E in CI, `v1.0.0`.

Stage names: lowercase, digits, dots and dashes, ordered by prefix (`04-relative-time`, `05a-booking-api`). Every open stage (`planned`, `ready`, `next`) has a section under `## Stages`: Result, Tasks, Questions, Answers, Depends on (`templates/roadmap.md`). Stages that are `done` or `dropped` need none. The table has exactly the columns Stage, Goal, Status; a stage's level goes into its plan, not the table.

Questions in a stage section are a starting list for its Stage chat, not decisions. Write a question when the answer changes the code; skip what the plan can simply state.

## Stage: writing a plan

1. Read the stage section, `Depends on`, the decision drafts of earlier stages and the code the stage touches.
2. Go through the stage's Questions with the human; add the ones the code raises. Record the answers in the plan's `Decisions` table and in the stage's `Answers` line in the roadmap.
3. Write `docs/stages/<stage>/plan.md` from `templates/plan.md`:
   - **Goal** — what exists after the merge, one or two sentences.
   - **Boundaries** — the exact files and directories that may change; dependencies allowed (with versions) or not.
   - **Steps** — coarse; the chef breaks them down. Each step has an Outcome and "Done when" items that are commands or observable behavior, plus a control check (break X → test Y fails).
   - **Tests** — a separate step after each functional step and its review.
   - **Existing behavior** — if the stage changes existing behavior, name every existing test whose expectation changes, including tests that use an old boundary as an invalid value. If nothing changes, say "no existing test changes; any failure is a stop".
   - **Exact strings** — user-visible text, in every language the product has, written out in Notes.
   - **Invisible characters** — name them in words with the code point ("U+00A0, non-breaking space") or as a brace escape `\u{A0}`, never as a four-digit escape or the bare character: agents pass text to tools as JSON, which turns a four-digit escape into the bare character, so the cook never sees it. `check-package` warns about both.
   - **Invalid input** — every error case names the error type and its message, and the test checks both (`toThrow(RangeError)` alone passes with the wrong message). When one input can fail in two ways, the plan says which error wins and has a test for that case.
   - **Checks** — the project check command from `CLAUDE.md`, verbatim.
   - **Gates** — the level and any extra stops; stage 1 and anything touching auth, payments or data deletion gets L1.
   - **Out of scope** — and where each item moved (a later stage, `N.1`).
4. Adjust later stage sections if this stage's answers change them (write it as "Decision <stage>: …" in the affected section).
5. Deliver the package.

## After a stage

When the human brings a finished stage (or the repository shows it `done`): read its `decision-draft.md`, especially "What went wrong".

A stage whose PR is merged is finished even if `docs/roadmap.md` on `main` still says `in progress`: when the human merges without the kitchen's `Approve`, the status reaches `main` with the next stage's first commit. A `decision-draft.md` on `main` is the sign; ask the human if in doubt, never set the status yourself.

- A lesson about the product → later stage sections or `product.md` (a Revise package).
- A lesson about the kitchen itself (an agent habit, a missing hook, a plan rule) → propose a gotcha row or a decision for agent-kitchen; it is fixed there, not in the product.

## Package

One markdown file that carries the brain's files to the kitchen; format in `templates/package.md`. Only `docs/roadmap.md`, `docs/product.md` and `docs/stages/<stage>/plan.md` may travel in it.

1. Include whole files, never fragments: the roadmap as it should be after import, each new plan in full. Statuses of stages the kitchen has started are kept on import whatever the package says.
2. Check it when a shell is available, and fix every error before delivering:
   `node agent-kitchen/plugins/kitchen/scripts/check-package.mjs <package.md>`
   Without a shell, check by hand against the same rules: every required plan section, "Done when" with `- [ ]` items, `Level: L<n>`, a check command in backticks, no `<placeholder>` left, a `## Stages` section for every open stage, a plan for every `ready` stage.
3. Name it `<product>-<stage or init>-package.md` and deliver it as a file (or, if this chat cannot create files, as one code block the human saves).
4. Tell the human the one command: `/kitchen:init <path to the file>`, run in Claude Code in the product repository, then `/kitchen:run`.
5. If `/kitchen:init` rejects the package, the human brings the `error` lines back here; fix and deliver again.
