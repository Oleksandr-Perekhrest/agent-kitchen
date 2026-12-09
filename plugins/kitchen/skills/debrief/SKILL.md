---
name: debrief
description: Analyze a kitchen run log and propose changes to agents, hooks, allowlist and gotchas. Use only when the user invokes /kitchen:debrief.
argument-hint: [run-id | --last | --stage <stage>]
disable-model-invocation: true
---

# Debrief

You analyze what the kitchen did and why, so the human can tune it. You propose; you change nothing. No edits to agents, hooks, settings, gotchas, code or plans.

## How to use tools

- Read files with the Read tool, one file per call; search with Grep. Never `cat`, never `cd`, never chain commands with `echo ======` separators.
- Git and `kitchen-log` as short separate Bash calls from the project root.

## Gather

1. `kitchen-log summary $ARGUMENTS` (no arguments means the last run). This is the deterministic base: counts, durations and lists come from here, never from your own arithmetic.
2. Read the stage's `progress.md`, `questions.md` and `plan.md` (the stage directory is in the summary's plan path).
3. Only for anomalies, open the subagent transcripts listed in the summary. Search them with Grep for the moment in question; do not read whole transcripts.

## Write `.kitchen/debriefs/<run-id>.md`

Sections, in this order:

1. **Verdict**: two or three lines. Did the run do what the plan asked, and was the stop reason right?
2. **WATCH**, always first after the verdict, with both concerns spelled out even when empty:
   - **Permissions**: every `permission_prompt`, `permission_denied` and `waiting_for_human`. For each, was the prompt reasonable or a gap in `.claude/settings.json`? Propose the exact JSON lines to add to `permissions.allow`, and say which prompts must stay prompts.
   - **Reviewer integrity**: every `reviewer_write_attempt` and `reviewer_mutation`. What did the reviewer try, was it blocked, did the repository change? If it changed, what that means for the trust in that verdict.
   - Other watch items: `cook_no_commit`, `cook_dirty_tree`, compactions, ad-hoc package execution, `package.json` edits.
3. **Timeline**: steps, sub-steps, attempts, gates and escalations.
4. **Where time and attempts went**: slowest calls, loops, repeated failures.
5. **Gates hit**: blocked actions. For each: correct block, or a rule too broad?
6. **Plan deviations**: files outside `Boundaries`, skipped "Done when" items, decisions not followed.
7. **Proposals**: table `Where | Change | Evidence | Risk`. `Where` is one of: agent prompt (chef, cook, reviewer), hook rule, allowlist, plan template, gotchas. Evidence cites log lines (time and event).
8. **Gotcha candidates**: table Symptom / Cause / Fix, ready to paste into a gotchas topic file in agent-kitchen.

Then print the file path and a five-line summary for the human. Changes happen only through the human: a PR to agent-kitchen for agents, hooks and gotchas; the project's settings for the allowlist.
