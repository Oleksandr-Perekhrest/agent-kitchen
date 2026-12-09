# Terminal and shell

| Symptom | Cause | Fix |
|---|---|---|
| `fatal: ambiguous argument '#'` after pasting a command with a trailing comment | In interactive zsh `#` is not a comment by default (`interactive_comments` is off), so it is passed as an argument | Commands meant to be pasted into a terminal carry no inline comments; put explanations outside the code block |
| A patch landed on `main`, the pushed branch is empty, `gh pr create` tries `main` → `main` | Only the second half of an `&&` chain was pasted, so `git switch -c <branch>` never ran | Paste and run a chain as a whole; recovery: `git branch -f <branch> main && git reset --hard origin/main && git switch <branch>` |
