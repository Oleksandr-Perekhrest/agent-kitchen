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
| `.claude-plugin/marketplace.json` | Makes this repository a Claude Code plugin marketplace | `extraKnownMarketplaces` in project settings |
| `plugins/kitchen/` | The kitchen plugin: chef skill, cook and reviewer agents, guard hooks, run log, debrief, gotchas | Installed, updated via git |
| `templates/brain/` | The brain center: `guide.md` with the rules every planning chat follows, `instructions.md` for a product's Claude Project | Read by the brain chat from git |
| `templates/plan.md`, `roadmap.md`, `product.md`, `package.md` | The brain's files and the package that carries them to the kitchen | Written by the brain, imported with `/kitchen:init` |
| `templates/project/` | Starter files for a new project: settings with allowlist, gitignore lines | Copied once |
| `playbook/` | Process, git, CI, conventions — for the human and the brain | Read |
| `decisions/` | Decision records about this system itself ([index](decisions/README.md)) | — |
| `claude-project/` | Instructions and context for the claude.ai project where the plugin is developed | — |
| `test/` | Plugin tests: guard rules and end-to-end runs (`npm test`) | — |

Shared, evolving parts (agents, rules, gotchas) are **connected** as a plugin so every project gets improvements. Project starter files are **copied** once because each project diverges.

## Quick start in a project

1. Copy `templates/project/.claude/settings.json` and append `templates/project/gitignore.snippet` to `.gitignore`.
2. Start Claude Code at the repository root, trust the folder, check `/plugin` shows `kitchen@agent-kitchen`.
3. Plan in a Claude Project set up from `templates/brain/instructions.md`; it delivers a package. Import it with `/kitchen:init <package.md>`, then `/kitchen:run`.
4. When it stops: `/kitchen:status`, then `/kitchen:answer approve` (or `change: <what>`, `stop`), then `/kitchen:run` to continue.
5. After a run: `/kitchen:log` for a short summary, `/kitchen:debrief` to see what to tune.

## Developing the plugin

See [DEVELOPMENT.md](DEVELOPMENT.md): architecture, development loop, tests (`npm test`), releasing, conventions, current state.

## License

[MIT](LICENSE)
