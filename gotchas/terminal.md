# Terminal and shell

| Symptom | Cause | Fix |
|---|---|---|
| `fatal: ambiguous argument '#'` after pasting a command with a trailing comment | In interactive zsh `#` is not a comment by default (`interactive_comments` is off), so it is passed as an argument | Commands meant to be pasted into a terminal carry no inline comments; put explanations outside the code block |
