---
name: answer
description: Answer the open kitchen question of the current stage, with a picker when no text is given. Use only when the user invokes /kitchen:answer.
argument-hint: [approve | change: <what> | stop]
disable-model-invocation: true
allowed-tools: Bash(kitchen-log *)
---

Current stage:

!`kitchen-log status 2>&1 || true`

The human's answer, as typed after the command (may be empty):

<answer>
$ARGUMENTS
</answer>

Steps:

1. If the status above has no open question waiting for an answer, say so in one line and stop.
2. If the answer above is empty, ask with one `AskUserQuestion`: the open question's text as the question, options `Approve` (record `approve`), `Stop` (record `stop`). The human can type their own answer instead; prefix it with `change: ` unless it already starts with `approve`, `change:` or `stop`.
3. Record it with one Bash call: `kitchen-log answer '<text>'`, the text single-quoted, any `'` inside written as `'\''`. Never put the text in the command unquoted and never edit `questions.md` by hand.
4. Confirm in one line which question was answered, and that `/kitchen:run` continues the stage. Do not start the run yourself.
