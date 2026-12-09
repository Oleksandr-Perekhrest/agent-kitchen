# Kitchen behavior

How the kitchen agents (chef, cook, reviewer) misbehave in practice and what was changed in response. Filled from `/kitchen:debrief` proposals approved by the author.

| Symptom | Cause | Change made (plugin version) |
|---|---|---|
| Every hook fails with `Failed with non-blocking status code: [stdin]:1`; guards and the log silently do nothing | Hooks used exec form (`command` + `args`); Claude Code 2.1.123 ignores `args`, runs bare `node`, and Node executes the event JSON from stdin as code | Shell form `node "${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs"`, works on every version (0.1.1) |
| Every run starts with a permission prompt to read `skills/gotchas/SKILL.md` | The plugin lives in `~/.claude/plugins/cache/…`, outside the project's working directory | `Read(~/.claude/plugins/cache/agent-kitchen/**)` in the project allowlist template (0.1.1) |
| 11 permission prompts in one stage, none from a real allowlist gap | Agents wrote files through Bash (`sed -i`, `cat > … <<EOF`), chained reads with writes, appended `; echo "exit $?"`, ran `pnpm exec prettier` instead of the plan's checks | Correction hooks (`bash-file-write`, `exit-echo`) and a "How to use tools" section in every role (0.1.2) |
| The chef asked the human in the chat; an unattended run would hang | `AskUserQuestion` was available to the chef | Removed from the chef skill and blocked by a hook during runs; questions go to `questions.md` only (0.1.2) |
| The reviewer "verified" behavior on a hand-copied version of the code in `node -e` | No rule on how to probe behavior before tests exist | Verify only on committed code through the project's tests; untested behavior is named for the test step (0.1.2) |
| Permission notifications during a subagent were logged as the chef's | `Notification` arrives without `agent_type` | Running subagents tracked in state; such events attributed to them, marked "inferred" (0.1.2) |
| A crashed run left no trace of the human's answer in the chat | Answers in the chat never reach `questions.md` | `kitchen-log start` warns when the previous run of the stage ended without a gate or done; the human's prompts during a run are logged as `human_intervention` (0.1.2) |
| The chef could skip `kitchen-log start` | The run start depended on the model following step 1 | The skill runs `kitchen-log start` itself before the model sees it; the chef starts it manually only if that failed (0.1.2) |
| `format:check` failed on `questions.md` after the human answered (trailing blank line) | Prettier checks markdown in `docs/`, and kitchen-managed files are edited by hand between runs | `prettierignore.snippet` in the project template; `/kitchen:answer` writes the answer without editing by hand (0.2.0) |
| Starting a run needed `/kitchen:run docs/stages/<stage>/plan.md --debug 2` every time | The plan path was the only way to name a stage | `/kitchen:run` continues the last stage with its debug level; a stage name or prefix also works; `/kitchen:status`, `/kitchen:answer`, `/kitchen:log` (0.2.0) |
| `/kitchen:answer change: … (1234567) …` failed: "A group in parentheses in this command can't be checked" | The answer text was substituted into a `!` shell command; parentheses are shell syntax | Free user text never goes into `!` commands; the model runs `kitchen-log answer '<text>'` single-quoted (0.3.0) |
| `for i in 1 2 3 4 5; do pnpm test; done` → "Parse error", permission prompt | Claude Code cannot check shell loops, so no allow rule matches them | `test:repeat` script in the project template; agents never use shell loops (0.3.0) |
| `git -C /abs/path diff …` prompted although `git diff *` is allowed | Allow rules match the command as written; `git -C` is a different form | Agents run git from the working directory (0.3.0) |
| `cook_dirty_tree` on every cook run | The chef's own uncommitted `progress.md` and `questions.md` counted as the cook's | Only files that became dirty during the cook's run are reported (0.3.0) |
| `human_intervention` logged while the human typed nothing | Completion notices of background subagents arrive as tagged prompts | Tagged prompts are logged as `system_prompt`, not as interventions (0.3.0) |
