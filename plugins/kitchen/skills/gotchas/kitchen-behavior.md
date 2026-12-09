# Kitchen behavior

How the kitchen agents (chef, cook, reviewer) misbehave in practice and what was changed in response. Filled from `/kitchen:debrief` proposals approved by the author.

| Symptom | Cause | Change made (plugin version) |
|---|---|---|
| Every hook fails with `Failed with non-blocking status code: [stdin]:1`; guards and the log silently do nothing | Hooks used exec form (`command` + `args`); Claude Code 2.1.123 ignores `args`, runs bare `node`, and Node executes the event JSON from stdin as code | Shell form `node "${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs"`, works on every version (0.1.1) |
| Every run starts with a permission prompt to read `skills/gotchas/SKILL.md` | The plugin lives in `~/.claude/plugins/cache/…`, outside the project's working directory | `Read(~/.claude/plugins/cache/agent-kitchen/**)` in the project allowlist template (0.1.1) |
