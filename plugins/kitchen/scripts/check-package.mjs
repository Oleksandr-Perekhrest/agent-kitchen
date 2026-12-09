#!/usr/bin/env node
// Checks a brain package without a project: the brain runs it before delivering the package.
// Usage: node plugins/kitchen/scripts/check-package.mjs <package.md>
// Exit 0: the package passes (warnings may remain). Exit 1: errors, listed one per line.

import { readFileSync } from "node:fs";
import { checkPackage } from "./package.mjs";

const file = process.argv[2];
if (!file) {
    process.stderr.write("usage: check-package.mjs <package.md>\n");
    process.exit(1);
}
const { files, errors, warnings } = checkPackage(readFileSync(file, "utf8"));
for (const f of files) process.stdout.write(`file  ${f.path}\n`);
for (const w of warnings) process.stdout.write(`warn  ${w}\n`);
for (const e of errors) process.stdout.write(`error ${e}\n`);
process.stdout.write(errors.length ? `FAIL ${errors.length} error(s)\n` : "OK\n");
process.exit(errors.length ? 1 : 0);
