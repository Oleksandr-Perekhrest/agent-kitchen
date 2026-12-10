// End-to-end: hooks, kitchen-log, roadmap and status line against throwaway git repositories.
// Hooks run exactly as Claude Code runs them: the shell-form command from hooks.json, event JSON on stdin.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = join(ROOT, "plugins", "kitchen");
const HOOK_COMMAND = JSON.parse(readFileSync(join(PLUGIN, "hooks", "hooks.json"), "utf8")).hooks.PreToolUse[0].hooks[0].command;

function project({ stages = { "01": "" }, roadmap = null } = {}) {
    const dir = mkdtempSync(join(tmpdir(), "kitchen-test-"));
    const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
    git("init", "-q", "-b", "main");
    git("config", "user.email", "t@t");
    git("config", "user.name", "t");
    writeFileSync(join(dir, ".gitignore"), ".kitchen/\nbin/\n");
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "a.ts"), "a\n");
    for (const [stage, plan] of Object.entries(stages)) {
        mkdirSync(join(dir, "docs", "stages", stage), { recursive: true });
        writeFileSync(join(dir, "docs", "stages", stage, "plan.md"), plan || `# Plan ${stage}\n\n## Steps\n\n### 1. One\n`);
    }
    if (roadmap) writeFileSync(join(dir, "docs", "roadmap.md"), roadmap);
    git("add", "-A");
    git("commit", "-qm", "init");
    git("switch", "-qc", "feat/x");
    mkdirSync(join(dir, "bin"));
    const env = { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_PLUGIN_ROOT: PLUGIN, PATH: `${join(dir, "bin")}:${join(PLUGIN, "bin")}:${process.env.PATH}` };
    const kl = (...args) => spawnSync("kitchen-log", args, { cwd: dir, env, encoding: "utf8" });
    const hook = (event) => spawnSync("sh", ["-c", HOOK_COMMAND], { cwd: dir, env, input: JSON.stringify({ session_id: "s", ...event }), encoding: "utf8" });
    const statusline = () => spawnSync("node", [join(dir, ".kitchen", "statusline.mjs")], { cwd: dir, input: "{}", encoding: "utf8" }).stdout;
    const logOf = () => {
        const run = JSON.parse(readFileSync(join(dir, ".kitchen", "state", "last-run.json"), "utf8")).run;
        return readFileSync(join(dir, ".kitchen", "logs", `${run}.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    };
    const fakeGh = (state) => {
        const file = join(dir, "bin", "gh");
        writeFileSync(file, `#!/bin/sh\necho '{"state":"${state}","url":"https://github.com/o/r/pull/1"}'\n`);
        chmodSync(file, 0o755);
    };
    return { dir, kl, hook, statusline, logOf, fakeGh, git };
}

test("hooks do nothing outside a run", () => {
    const p = project();
    const r = p.hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "gh pr merge" } });
    assert.equal(r.status, 0);
    assert.equal(existsSync(join(p.dir, ".kitchen", "logs")), false);
});

test("start is idempotent and stop closes the run", () => {
    const p = project();
    assert.match(p.kl("start", "01").stdout, /started · plan docs\/stages\/01\/plan\.md/);
    assert.match(p.kl("start", "01").stdout, /already active/);
    assert.match(p.kl("stop", "--reason", "gate").stdout, /stopped \(gate\)/);
    assert.match(p.kl("status").stdout, /no active run|Run: none active/);
});

test("a crashed previous run makes the next start warn", () => {
    const p = project();
    p.kl("start", "01");
    p.kl("stop", "--reason", "error");
    const out = p.kl("start", "01").stdout;
    assert.match(out, /WARNING: previous run .* ended with "error"/);
});

test("a gate blocks with exit 2 and a correction says how to redo it", () => {
    const p = project();
    p.kl("start", "01");
    const gate = p.hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "gh pr merge --squash" } });
    assert.equal(gate.status, 2);
    assert.match(gate.stderr, /KITCHEN GATE \[merge-pr\]/);
    const fix = p.hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "cd /x && sed -i s/a/b/ q.md" } });
    assert.equal(fix.status, 2);
    assert.match(fix.stderr, /KITCHEN CORRECTION/);
    p.kl("stop", "--reason", "gate");
    const events = p.logOf().map((e) => e.event);
    assert.ok(events.includes("blocked"));
    assert.ok(events.includes("corrected"));
});

test("a reviewer that changes the repository raises an alert; a clean one does not", () => {
    const p = project();
    p.kl("start", "01");
    p.hook({ hook_event_name: "SubagentStart", agent_id: "r1", agent_type: "kitchen:reviewer" });
    p.hook({ hook_event_name: "SubagentStop", agent_id: "r1", agent_type: "kitchen:reviewer" });
    assert.match(p.kl("alerts").stdout, /no alerts/);
    p.hook({ hook_event_name: "SubagentStart", agent_id: "r2", agent_type: "kitchen:reviewer" });
    writeFileSync(join(p.dir, "src", "a.ts"), "changed\n");
    p.hook({ hook_event_name: "SubagentStop", agent_id: "r2", agent_type: "kitchen:reviewer" });
    assert.match(p.kl("alerts").stdout, /reviewer_mutation/);
});

test("cook_dirty_tree reports only what the cook left, not the chef's edits", () => {
    const p = project();
    p.kl("start", "01");
    writeFileSync(join(p.dir, "docs", "stages", "01", "progress.md"), "chef\n");
    p.hook({ hook_event_name: "SubagentStart", agent_id: "c1", agent_type: "kitchen:cook" });
    writeFileSync(join(p.dir, "src", "b.ts"), "b\n");
    p.git("add", "src/b.ts");
    p.git("commit", "-qm", "feat: b");
    p.hook({ hook_event_name: "SubagentStop", agent_id: "c1", agent_type: "kitchen:cook" });
    p.kl("stop", "--reason", "gate");
    assert.equal(p.logOf().filter((e) => e.watch === "cook_dirty_tree").length, 0);
});

test("subagent completion notices are not human interventions", () => {
    const p = project();
    p.kl("start", "01", "--debug", "1");
    p.hook({ hook_event_name: "UserPromptSubmit", prompt: "<task-notification>\n<task-id>a</task-id>" });
    p.hook({ hook_event_name: "UserPromptSubmit", prompt: "use 1234567 instead" });
    p.kl("stop", "--reason", "gate");
    const interventions = p.logOf().filter((e) => e.watch === "human_intervention");
    assert.equal(interventions.length, 1);
    assert.match(interventions[0].prompt, /1234567/);
});

test("a permission prompt during a subagent is attributed to it", () => {
    const p = project();
    p.kl("start", "01");
    p.hook({ hook_event_name: "SubagentStart", agent_id: "r1", agent_type: "kitchen:reviewer" });
    p.hook({ hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: "node -e 1" } });
    p.kl("stop", "--reason", "gate");
    const prompt = p.logOf().find((e) => e.watch === "permission_prompt");
    assert.equal(prompt.agent, "kitchen:reviewer");
    assert.equal(prompt.attributed, "inferred");
});

test("secrets are redacted in the log", () => {
    const p = project();
    p.kl("start", "01", "--debug", "1");
    p.hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "API_KEY=sk-abcdefghijklmnopqrstuv pnpm test" } });
    p.kl("stop", "--reason", "gate");
    const line = JSON.stringify(p.logOf());
    assert.ok(!line.includes("sk-abcdefghijklmnopqrstuv"));
    assert.match(line, /API_KEY=\[redacted\]/);
});

test("answer writes free text with parentheses and quotes", () => {
    const p = project();
    writeFileSync(join(p.dir, "docs", "stages", "01", "questions.md"), "# Q\n\n## Q1 · open\n\nGate: merge\n\nQuestion: ok?\n\nAnswer:\n");
    p.kl("start", "01");
    p.kl("stop", "--reason", "gate");
    const out = p.kl("answer", "change: add (1234567) — don't hardcode");
    assert.equal(out.status, 0, out.stderr);
    assert.match(readFileSync(join(p.dir, "docs", "stages", "01", "questions.md"), "utf8"), /^Answer: change: add \(1234567\) — don't hardcode$/m);
    assert.notEqual(p.kl("answer", "again").status, 0);
});

test("log accepts the stage as a flag or a positional argument", () => {
    const p = project({ stages: { "01-a": "", "02-b": "" } });
    p.kl("start", "01-a");
    p.kl("stop", "--reason", "done");
    p.kl("start", "02-b");
    p.kl("stop", "--reason", "gate");
    assert.match(p.kl("log", "--stage", "01").stdout, /Run 01-a-/);
    assert.match(p.kl("log", "01").stdout, /Run 01-a-/);
    assert.doesNotMatch(p.kl("log", "01").stdout, /Run 02-b-/);
});

const ROADMAP = `# Roadmap: test

Brain: https://example.com/brain

| Stage | Goal | Status |
|---|---|---|
| 01-a | First | ready |
| 02-b | Second | planned |
`;

test("roadmap: start, merge check, next stage and hand-over to the brain", () => {
    const p = project({ stages: { "01-a": "" }, roadmap: ROADMAP });
    writeFileSync(join(p.dir, "docs", "stages", "01-a", "progress.md"), "Plan: `plan.md` · Branch: `feat/01-a` · Level: L2\n");
    p.kl("start", "01-a");
    assert.match(readFileSync(join(p.dir, "docs", "roadmap.md"), "utf8"), /\| 01-a \| First \| in progress \|/);
    p.kl("stop", "--reason", "done");

    p.fakeGh("OPEN");
    const open = p.kl("merged");
    assert.notEqual(open.status, 0);
    assert.match(open.stderr, /not merged yet/);

    p.fakeGh("MERGED");
    const merged = p.kl("merged");
    assert.equal(merged.status, 0, merged.stderr);
    assert.match(merged.stdout, /NEEDS_PLAN .*02-b.*Brain center: https:\/\/example\.com\/brain/);
    assert.match(readFileSync(join(p.dir, "docs", "roadmap.md"), "utf8"), /\| 01-a \| First \| done \|/);

    const noPlan = p.kl("start");
    assert.equal(noPlan.status, 3);
    assert.match(noPlan.stdout, /^NEEDS_PLAN/);

    mkdirSync(join(p.dir, "docs", "stages", "02-b"));
    writeFileSync(join(p.dir, "docs", "stages", "02-b", "plan.md"), "# Plan\n");
    const next = p.kl("start");
    assert.equal(next.status, 3);
    assert.match(next.stdout, /^NEXT_STAGE 02-b/);
});

test("roadmap: nothing left means the roadmap is done", () => {
    const p = project({ stages: { "01-a": "" }, roadmap: ROADMAP.replace("| 02-b | Second | planned |\n", "") });
    p.kl("start", "01-a");
    p.kl("stop", "--reason", "done");
    p.fakeGh("MERGED");
    assert.match(p.kl("merged").stdout, /ROADMAP_DONE/);
});

test("status line shows work, waiting and done", () => {
    const p = project();
    writeFileSync(join(p.dir, "docs", "stages", "01", "questions.md"), "## Q1 · open\n\nAnswer:\n");
    p.kl("start", "01");
    assert.match(p.statusline(), /chef working/);
    p.hook({ hook_event_name: "SubagentStart", agent_id: "c1", agent_type: "kitchen:cook" });
    p.kl("decision", "dispatch", "--step", "1.1");
    assert.match(p.statusline(), /cook 1\.1 · 0:0\d/);
    p.hook({ hook_event_name: "SubagentStop", agent_id: "c1", agent_type: "kitchen:cook" });
    p.kl("stop", "--reason", "gate");
    assert.match(p.statusline(), /Q1 waiting for you/);
    p.kl("answer", "approve");
    p.kl("start", "01");
    p.kl("stop", "--reason", "done");
    assert.match(p.statusline(), /done/);
});

const MERGE_GATE = "# Questions\n\n## Q1 · open\n\nGate: merge · Step 2\n\nQuestion: Merge the PR?\n\nAnswer:\n";

function finishedStage() {
    const p = project({ stages: { "01-a": "" }, roadmap: ROADMAP });
    const stageDir = join(p.dir, "docs", "stages", "01-a");
    writeFileSync(join(stageDir, "progress.md"), "Plan: `plan.md` · Branch: `feat/01-a` · Level: L2\n");
    p.git("switch", "-qc", "feat/01-a");
    p.kl("start", "01-a");
    writeFileSync(join(stageDir, "questions.md"), MERGE_GATE);
    p.git("add", "-A");
    p.git("commit", "-qm", "stage files");
    p.kl("stop", "--reason", "done");
    return { ...p, stageDir };
}

test("approve on the branch puts the whole record into the PR; merged leaves main clean", () => {
    const p = finishedStage();
    const approved = p.kl("approve");
    assert.equal(approved.status, 0, approved.stderr);
    assert.match(approved.stdout, /APPROVED 01-a: Q1 closed, marked done/);
    assert.match(approved.stdout, /docs\/stages\/01-a\/questions\.md\n {2}docs\/roadmap\.md/);
    const questions = readFileSync(join(p.stageDir, "questions.md"), "utf8");
    assert.match(questions, /## Q1 · closed/);
    assert.match(questions, /^Answer: approve: merge$/m);
    assert.match(readFileSync(join(p.dir, "docs", "roadmap.md"), "utf8"), /\| 01-a \| First \| done \|/);

    const waiting = p.kl("start");
    assert.equal(waiting.status, 3);
    assert.match(waiting.stdout, /^MERGE_FIRST Stage 01-a is finished on feat\/01-a/);

    p.git("add", "-A");
    p.git("commit", "-qm", "docs(01-a): approve merge");
    p.git("switch", "-q", "main");
    p.git("merge", "-q", "--squash", "feat/01-a");
    p.git("commit", "-qm", "feat: 01-a (#1)");
    p.fakeGh("MERGED");
    const merged = p.kl("merged");
    assert.equal(merged.status, 0, merged.stderr);
    assert.match(merged.stdout, /The record came with the PR; nothing to commit\./);
    assert.match(merged.stdout, /NEEDS_PLAN/);
    assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: p.dir, encoding: "utf8" }), "");
});

test("approve refuses main and a stage without an open merge gate", () => {
    const p = finishedStage();
    p.git("switch", "-q", "main");
    assert.match(p.kl("approve", "01-a").stderr, /approve runs on the stage branch/);
    p.git("switch", "-q", "feat/01-a");
    writeFileSync(join(p.stageDir, "questions.md"), "# Questions\n");
    assert.match(p.kl("approve").stderr, /no open merge gate/);
});

test("merged without approve closes the merge gate and lists the bookkeeping files", () => {
    const p = finishedStage();
    p.fakeGh("OPEN");
    assert.notEqual(p.kl("merged").status, 0);
    assert.match(readFileSync(join(p.stageDir, "questions.md"), "utf8"), /## Q1 · open/);
    p.fakeGh("MERGED");
    const merged = p.kl("merged");
    assert.equal(merged.status, 0, merged.stderr);
    assert.match(merged.stdout, /Merged without approve.*\n {2}docs\/stages\/01-a\/questions\.md\n {2}docs\/roadmap\.md/);
    assert.match(readFileSync(join(p.stageDir, "questions.md"), "utf8"), /^Answer: approve: merged \(https:\/\/github\.com\/o\/r\/pull\/1, verified\)$/m);
});

test("log counts permission prompts and the distinct commands behind them", () => {
    const p = project();
    p.kl("start", "01");
    for (const command of ["node -e 1", "node -e 1", "pnpm vitest run"]) {
        p.hook({ hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command } });
    }
    p.kl("stop", "--reason", "gate");
    assert.match(p.kl("log").stdout, /permission_prompt 3 \(2 commands\)/);
    assert.match(p.kl("log", "--full").stdout, /3 prompt\(s\) for 2 distinct command\(s\)/);
});
