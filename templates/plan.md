# Plan: <project> · <stage or ticket>

<!--
Written by the brain, read by the kitchen. English only.
The kitchen does not edit this file. If the plan is wrong or contradicts the code,
the kitchen stops and asks (see Gates → always-on escalations).
-->

## Goal

One or two sentences: what exists when this plan is done.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| | | |

## Context

Read before starting:

- `CLAUDE.md`
- <files or directories>
- <previous decision records>

## Boundaries

- May change: <dirs/files>
- Must not change: <dirs/files>
- New dependencies: not allowed | allowed: <package@version, ...>
- Tooling changes (scripts, configs, settings) made by the human between runs go in their own commit on the stage branch and are listed by the chef in the PR under "Outside the plan".

## Steps

If this plan changes existing behavior, name in the step every existing test whose expectation changes and allow changing exactly those. Any other failing test is a real problem the kitchen must stop on.

Steps are coarse. The chef breaks each step into sub-steps (one sub-step = one commit = one fresh cook context) and writes the breakdown to `progress.md` before work starts. Tests are always a separate step after functionality and review.

### 1. <name>

Outcome: <what exists after this step>

Done when:

- [ ] <command or observable behavior>
- [ ] <control check: break X → test Y fails>

Notes: <only when needed: exact strings in all languages, exact API names, "do not research library internals", model hint; invisible characters in words or as \u{A0}, never a four-digit escape; for invalid input: error type, message and which error wins when two apply>

### 2. Tests for step 1

Outcome: tests that would fail on broken code.

Done when:

- [ ] <scenarios>
- [ ] control check: each key test fails when the behavior it covers is broken
- [ ] `pnpm test:repeat` passes (the full suite several times in a row)

## Gates

Level: L1

Add: <extra gates for specific steps>

Remove: <gates not needed for specific steps, with reason>

## Checks

Run at the end of every sub-step:

`<project check command, e.g. pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build>`

## Limits

- Review attempts per sub-step: 2
- Time per sub-step: <minutes>
- Stop if no file is written for 3 minutes

## Out of scope

- <item> → moved to <where>

## Report

- PR link(s)
- `progress.md` summary
- Draft "What went wrong" for the decision record: Symptom / Cause / Fix
