---
name: init
description: Import a package from the brain center (roadmap, product notes, stage plans) into the project. Use only when the user invokes /kitchen:init with a path to a package file.
argument-hint: <path/to/package.md>
disable-model-invocation: true
allowed-tools: Bash(kitchen-log *)
---

# Import a brain package

The human gave this path: $ARGUMENTS

1. Run `kitchen-log init '<path>'` once, with the path exactly as given, in single quotes. Do not read, edit or fix the package or the project files yourself: `kitchen-log` checks the package and writes it, or writes nothing.
2. Answer in the human's language, briefly:
   - `PACKAGE_IMPORTED`: list the written files, say they are not committed yet and `/kitchen:run` commits them on their own right after creating the stage branch; repeat every `kept` line as it is (the project's status won, nothing was lost), and show the next step from the last line (`NEXT_STAGE …` means `/kitchen:run` starts it).
   - `PACKAGE_REJECTED`: show the `error` lines in a code block, unchanged, and say that the package goes back to the brain center with them. Nothing was written.
   - Anything else (no path, file not found): say what is missing in one line.
3. Then end. Do not start a run.
