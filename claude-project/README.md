# Claude Project for developing agent-kitchen

The claude.ai project where agent-kitchen is designed and developed lives in an account, and accounts change (a work subscription ends, a new organization). Everything needed to recreate it is here.

| File | Goes to | What |
|---|---|---|
| [instructions.md](instructions.md) | Project settings → Instructions | How every chat in the project starts and works |
| [context.md](context.md) | Project knowledge, as `agent-kitchen-context.md` | Where things stand and where to start; updated in the same patch whenever the state changes |

## Recreate the project

1. Create a Claude Project (any name; the original is «автоматизація процесів»).
2. Paste [instructions.md](instructions.md) into the project's instructions.
3. Add [context.md](context.md) to the project knowledge (upload the file or paste it into a new doc named `agent-kitchen-context.md`).
4. Start a chat: it clones this repository and reads `DEVELOPMENT.md` and the decision records from here.

The repository stays the source of truth. If the project copy of `context.md` and this file disagree, this file is right.
