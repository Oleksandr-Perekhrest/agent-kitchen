---
name: gotchas
description: Index of known pitfalls collected from real projects (shell, git, CI, libraries, agent behavior). Read before planning, implementing or reviewing a step; open only the topic files the step touches.
---

# Gotchas index

Each topic file is a table: Symptom / Cause / Fix. Open a topic file only when the current task touches that topic. Topic files live next to this file: `${CLAUDE_PLUGIN_ROOT}/skills/gotchas/<file>`.

| Topic | File | Covers |
|---|---|---|
| Terminal and shell | [terminal.md](terminal.md) | zsh behavior, commands meant to be pasted, command chains |
| TypeScript and tooling versions | [typescript.md](typescript.md) | tsconfig rules and peer ranges that break builds |
| Kitchen behavior | [kitchen-behavior.md](kitchen-behavior.md) | How the kitchen agents misbehave and what was changed in response |

New gotchas arrive through a PR to the agent-kitchen repository, approved by the author. Agents never edit these files in a project.
