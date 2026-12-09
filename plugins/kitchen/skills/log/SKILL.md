---
name: log
description: Show a short summary of the last kitchen run, a run by id, or every run of a stage. Use only when the user invokes /kitchen:log.
argument-hint: [last | <run-id> | <stage>] [--full]
disable-model-invocation: true
allowed-tools: Bash(kitchen-log *)
---

!`kitchen-log log $ARGUMENTS 2>&1 || true`

Show the summary above to the human exactly as it is, in a code block. Do not analyze it, do not read transcripts: that is what `/kitchen:debrief` is for. If something in it needs the human's attention (a WATCH item, a run that ended without a gate or done), say so in one line.
