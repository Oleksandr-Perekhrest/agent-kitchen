---
name: status
description: Show the kitchen stage status - steps, open questions, last run. Use only when the user invokes /kitchen:status.
argument-hint: [stage]
disable-model-invocation: true
allowed-tools: Bash(kitchen-log *)
---

!`kitchen-log status $ARGUMENTS 2>&1 || true`

Show the status above to the human exactly as it is, in a code block. Add one line only if it helps: what to do next. Do not read files, do not run anything else, do not start a run.

If the status above is an error about a missing or ambiguous stage, run `kitchen-log stages` and show that instead.
