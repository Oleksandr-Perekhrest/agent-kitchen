# agent-kitchen

Personal AI dev workflow: a planning "brain" writes stage plans, autonomous Claude Code agents build them, with human review at defined gates.

> Status: early design. The structure is in place; the plugin and templates are being built.

## How it works

```
BRAIN (with a human)
  playbook + project roadmap
  stage discussion: open questions → decisions
        ↓
  plan.md  ← the contract: decisions, steps, boundaries, done criteria, gates
        ↓
KITCHEN (autonomous, no copy-paste)
  chef:     picks the next step, runs cook and reviewer, updates progress
  cook:     implements one step in a fresh context, runs checks, commits
  reviewer: reads the diff (not the cook's report), returns a verdict
  → stops and asks the human at defined gates
        ↓
  PR(s) + draft decision record ("what went wrong")
        ↓
BRAIN
  human finalizes the decision record; new gotchas go back into this repo
```

Key principles:

- **State lives in files and git, not in the agent's context.** Compaction or a fresh session loses nothing important.
- **Short runs.** Event → one step → write state → stop.
- **Gates are deferred decisions.** The kitchen asks, stops, and the human's answer resumes the work.
- **Git is the source of truth.** claude.ai is only an interface; everything valuable lives in repositories the author owns.

## Repository layout

| Path | What | How projects use it |
|---|---|---|
| `playbook/` | Process, git, CI, conventions — for the human and the brain | Read |
| `gotchas/` | Known pitfalls by topic, with an index | Read by agents on demand |
| `plugins/kitchen/` | Claude Code plugin: agents, hooks, skills | Installed, updated via git |
| `templates/project/` | Starter files for a new project (CLAUDE.md skeleton, docs skeleton, CI, lint config) | Copied once |
| `decisions/` | Decision records about this system itself | — |

Shared, evolving parts (agents, rules, gotchas) are **connected** as a plugin so every project gets improvements. Project starter files are **copied** once because each project diverges.

## License

[MIT](LICENSE)
