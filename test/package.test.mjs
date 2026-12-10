// Brain packages: parsing, plan and roadmap checks, import into a project.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkPackage, checkPlan, checkRoadmap, parsePackage, prepareImport } from "../plugins/kitchen/scripts/package.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const PLAN = `# Plan: demo · 04-relative

## Goal

\`formatRelative\` exists.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Input | seconds | pure |

## Context

- \`CLAUDE.md\`

## Boundaries

- May change: \`src/relative.ts\`
- Must not change: everything else
- New dependencies: not allowed

## Steps

### 1. Function

Outcome: it works.

Done when:

- [ ] \`formatRelative(-300)\` returns "5 хвилин тому"

\`\`\`ts
const example = "<not a placeholder inside code>";
\`\`\`

### 2. Tests for step 1

Done when:

- [ ] tests fail when the function is broken

## Gates

Level: L2

## Checks

\`pnpm test\`

## Limits

- Review attempts per sub-step: 2

## Out of scope

- weeks

## Report

- PR link
`;

const ROADMAP = (status04 = "planned") => `# Roadmap: demo

Brain: https://example.com/brain

| Stage | Goal | Status |
|---|---|---|
| 03-days | Days | done |
| 04-relative | Relative time | ${status04} |

## Stages

### 04-relative

Result: relative time.
`;

const pkg = (files) =>
    ["# Kitchen package: demo", "", "<!-- kitchen-package: 1 -->", ""]
        .concat(...Object.entries(files).map(([path, content]) => [`## File: ${path}`, "", "````markdown", content.trimEnd(), "````", ""]))
        .join("\n");

test("parsePackage reads file blocks with inner code fences", () => {
    const { files, errors } = parsePackage(pkg({ "docs/stages/04-relative/plan.md": PLAN, "docs/product.md": "# Product\n" }));
    assert.deepEqual(errors, []);
    assert.deepEqual(files.map((f) => f.path), ["docs/stages/04-relative/plan.md", "docs/product.md"]);
    assert.match(files[0].content, /```ts\n/);
    assert.match(files[0].content, /## Report\n\n- PR link\n$/);
});

test("parsePackage refuses paths outside the brain's files and a missing marker", () => {
    const bad = parsePackage(pkg({ "src/index.ts": "x", "docs/stages/../../x/plan.md": "x" }));
    assert.equal(bad.errors.length, 2);
    assert.match(bad.errors[0], /may carry only/);
    assert.match(parsePackage("## File: docs/product.md\n\n````\nx\n````\n").errors[0], /marker is missing/);
    assert.match(parsePackage(pkg({}) + "## File: docs/product.md\n\n```\nx\n```\n").errors[0], /four backticks/);
});

test("checkPlan passes a complete plan and ignores angle brackets in code", () => {
    assert.deepEqual(checkPlan(PLAN), { errors: [], warnings: [] });
});

test("checkPlan names what is missing", () => {
    const broken = PLAN.replace("Level: L2", "Level: high")
        .replace("- [ ] tests fail when the function is broken", "tests fail")
        .replace("## Limits", "## Limitz")
        .replace("Outcome: it works.", "Outcome: <what exists after this step>")
        .replace("- New dependencies: not allowed\n", "");
    const { errors } = checkPlan(broken);
    assert.ok(errors.some((e) => /"## Limits" is missing/.test(e)));
    assert.ok(errors.some((e) => /Level/.test(e)));
    assert.ok(errors.some((e) => /Tests for step 1.*no "- \[ \]"/.test(e)));
    assert.ok(errors.some((e) => /template text left in place: <what exists after this step>/.test(e)));
    assert.ok(errors.some((e) => /New dependencies/.test(e)));
});

test("checkPlan warns when no step is about tests", () => {
    const { warnings } = checkPlan(PLAN.replace("### 2. Tests for step 1", "### 2. More"));
    assert.match(warnings[0], /tests are a separate step/);
});

// Built from character codes: a four-digit escape typed into this file would be decoded on the way in.
test("checkPlan warns about invisible characters and four-digit escapes, not brace escapes", () => {
    const backslash = String.fromCharCode(92);
    const nbsp = String.fromCharCode(0xa0);
    const plan = PLAN.replace("## Goal\n", `## Goal\n\nGroups split by "1${nbsp}234"; write ${backslash}u202F in tests; ${backslash}u{A0} is fine.\n`);
    assert.notEqual(plan, PLAN);
    const { errors, warnings } = checkPlan(plan);
    assert.deepEqual(errors, []);
    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /invisible character U\+00A0; .*\\u\{A0\}/);
    assert.match(warnings[1], /four-digit escape .*u202F .*brace escape \\u\{202F\}/);
});

test("checkRoadmap: open stages need a section, ready stages need a plan", () => {
    assert.deepEqual(checkRoadmap(ROADMAP("ready"), new Set(["04-relative"])).errors, []);
    assert.match(checkRoadmap(ROADMAP("ready")).errors[0], /ready but has no plan/);
    const noSection = checkRoadmap(ROADMAP().replace("### 04-relative", "### 05-other")).errors;
    assert.match(noSection[0], /no "### 04-relative" section/);
    assert.match(checkRoadmap(ROADMAP("soon")).errors[0], /unknown status "soon"/);
});

test("checkPackage requires a roadmap row for every plan", () => {
    const ok = checkPackage(pkg({ "docs/roadmap.md": ROADMAP("ready"), "docs/stages/04-relative/plan.md": PLAN }));
    assert.deepEqual(ok.errors, []);
    const orphan = checkPackage(pkg({ "docs/roadmap.md": ROADMAP(), "docs/stages/05-x/plan.md": PLAN }));
    assert.ok(orphan.errors.some((e) => /no row for stage "05-x"/.test(e)));
});

function projectWith(files) {
    const dir = mkdtempSync(join(tmpdir(), "kitchen-pkg-"));
    for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), content);
    }
    return dir;
}

test("prepareImport keeps the kitchen's statuses and marks planned stages ready", () => {
    const dir = projectWith({ "docs/roadmap.md": ROADMAP().replace("| 03-days | Days | done |", "| 03-days | Days | in progress |") });
    const fresh = ROADMAP().replace("| 03-days | Days | done |", "| 03-days | Days | planned |");
    const { writes, errors, kept } = prepareImport(dir, pkg({ "docs/roadmap.md": fresh, "docs/stages/04-relative/plan.md": PLAN }));
    assert.deepEqual(errors, []);
    assert.deepEqual(kept, [{ stage: "03-days", status: "in progress", from: "planned" }]);
    const roadmap = writes.find((w) => w.path === "docs/roadmap.md").content;
    assert.match(roadmap, /\| 03-days \| Days \| in progress \|/);
    assert.match(roadmap, /\| 04-relative \| Relative time \| ready \|/);
});

test("prepareImport refuses to replace the plan of a started stage or drop a done one", () => {
    const dir = projectWith({ "docs/roadmap.md": ROADMAP(), "docs/stages/04-relative/progress.md": "x\n" });
    const started = prepareImport(dir, pkg({ "docs/stages/04-relative/plan.md": PLAN }));
    assert.match(started.errors[0], /already started/);
    const dropped = prepareImport(projectWith({ "docs/roadmap.md": ROADMAP() }), pkg({ "docs/roadmap.md": ROADMAP().replace("| 03-days | Days | done |\n", "") }));
    assert.ok(dropped.errors.some((e) => /03-days is done in the project but missing/.test(e)));
});

test("check-package CLI exits 1 on errors and 0 on a good package", () => {
    const dir = projectWith({
        "good.md": pkg({ "docs/roadmap.md": ROADMAP("ready"), "docs/stages/04-relative/plan.md": PLAN }),
        "bad.md": pkg({ "docs/stages/04-relative/plan.md": "# Plan\n" }),
    });
    const run = (f) => spawnSync("node", [join(ROOT, "plugins", "kitchen", "scripts", "check-package.mjs"), join(dir, f)], { encoding: "utf8" });
    const good = run("good.md");
    assert.equal(good.status, 0, good.stdout);
    assert.match(good.stdout, /OK\n$/);
    const bad = run("bad.md");
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /FAIL \d+ error/);
});

test("kitchen-log init writes an accepted package and nothing from a rejected one", () => {
    const dir = projectWith({ "docs/roadmap.md": ROADMAP() });
    const env = { ...process.env, CLAUDE_PROJECT_DIR: dir, PATH: `${join(ROOT, "plugins", "kitchen", "bin")}:${process.env.PATH}` };
    const kl = (...args) => spawnSync("kitchen-log", args, { cwd: dir, env, encoding: "utf8" });
    writeFileSync(join(dir, "bad.md"), pkg({ "docs/stages/04-relative/plan.md": "# Plan\n" }));
    const rejected = kl("init", join(dir, "bad.md"));
    assert.equal(rejected.status, 1);
    assert.match(rejected.stdout, /PACKAGE_REJECTED/);
    assert.equal(spawnSync("test", ["-e", join(dir, "docs", "stages", "04-relative", "plan.md")]).status, 1);

    writeFileSync(join(dir, "good.md"), pkg({ "docs/stages/04-relative/plan.md": PLAN, "docs/product.md": "# Product\n" }));
    const imported = kl("init", join(dir, "good.md"));
    assert.equal(imported.status, 0, imported.stdout + imported.stderr);
    assert.match(imported.stdout, /wrote docs\/roadmap\.md\nwrote docs\/stages\/04-relative\/plan\.md\nwrote docs\/product\.md/);
    assert.match(imported.stdout, /PACKAGE_IMPORTED 3 file\(s\), plans: 04-relative/);
    assert.match(imported.stdout, /NEXT_STAGE 04-relative/);
    assert.match(kl("plan-check", "04").stdout, /^OK docs\/stages\/04-relative\/plan\.md/m);
});

test("kitchen-log init leaves exactly the brain files for the chef's own commit", () => {
    const dir = projectWith({ "docs/roadmap.md": ROADMAP(), "src/a.ts": "a\n" });
    const git = (...args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
    writeFileSync(join(dir, "p.md"), pkg({ "docs/stages/04-relative/plan.md": PLAN, "docs/product.md": "# Product\n" }));
    const env = { ...process.env, CLAUDE_PROJECT_DIR: dir, PATH: `${join(ROOT, "plugins", "kitchen", "bin")}:${process.env.PATH}` };
    assert.equal(spawnSync("kitchen-log", ["init", join(dir, "p.md")], { cwd: dir, env, encoding: "utf8" }).status, 0);
    const changed = git("status", "--porcelain", "--untracked-files=all").stdout.trimEnd().split("\n").map((l) => l.slice(3)).filter((f) => f !== "p.md").sort();
    assert.deepEqual(changed, ["docs/product.md", "docs/roadmap.md", "docs/stages/04-relative/plan.md"]);
});
