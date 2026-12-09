---
name: answer
description: Answer the open kitchen question of the current stage without editing questions.md. Use only when the user invokes /kitchen:answer.
argument-hint: approve | change: <what> | stop
disable-model-invocation: true
allowed-tools: Bash(kitchen-log *)
---

!`kitchen-log answer $ARGUMENTS 2>&1 || true`

The line above is the result of writing the human's answer into `questions.md`.

- If it says `Q… answered`, confirm it in one line and say that `/kitchen:run` continues the stage. Do not start the run yourself.
- If it says the answer text is missing, run `kitchen-log answer $ARGUMENTS` once yourself, then report as above.
- Any other error: show it and stop. Never edit `questions.md` by hand from this command.
