// kitchen-log: the chef's side of the run log, plus a deterministic summary for /kitchen:debrief.
// Usage:
//   kitchen-log start [last | <stage> | <plan.md>] [--debug 0|1|2]   (no argument = last)
//   kitchen-log status [<stage>]            stage, steps, open questions
//   kitchen-log stages                      every stage at a glance
//   kitchen-log answer <text>               answer the open question of the current stage
//   kitchen-log log [run-id | last | <stage>] [--full]
//   kitchen-log next                        what /kitchen:run without arguments would take
//   kitchen-log merged                      after the human merged the stage PR: verify, mark done, point at the next stage
//   kitchen-log init <package.md>           write a brain package (roadmap, product notes, stage plans) into the project
//   kitchen-log plan-check [<stage> | <plan.md>]   mechanical checks of a plan
//   kitchen-log decision <type> [--step S] [--attempt N] [--verdict V] [--why "..."] [--key value ...]
//       types: breakdown, dispatch, verdict, retry, escalate, gate, step_done, plan_done, note
//   kitchen-log alerts [--peek]
//   kitchen-log stop [--reason done|gate|escalation|limit|error]
//   kitchen-log status
//   kitchen-log list
//   kitchen-log summary [run-id | --last | --stage <stage>]

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPlan, prepareImport, stageOfPlan } from "./package.mjs";
import { CLOSED, nextOpen, readRoadmap, setStatus } from "./roadmap.mjs";
import {
    closeActive,
    ensureDirs,
    git,
    log,
    paths,
    pluginVersion,
    projectDir,
    readActive,
    readJson,
    readJsonl,
    takeAlerts,
    writeActive,
} from "./lib.mjs";

process.stdout.on("error", (error) => {
    if (error.code === "EPIPE") process.exit(0);
    throw error;
});

const [, , command, ...rest] = process.argv;
const STAGES_DIR = join("docs", "stages");
const project = projectDir();
const p = paths(project);

function parseFlags(args) {
    const flags = {};
    const positional = [];
    for (let i = 0; i < args.length; i++) {
        if (args[i].startsWith("--")) {
            const key = args[i].slice(2);
            const next = args[i + 1];
            if (next === undefined || next.startsWith("--")) flags[key] = true;
            else {
                flags[key] = next;
                i++;
            }
        } else positional.push(args[i]);
    }
    return { flags, positional };
}

function fail(message) {
    process.stderr.write(`kitchen-log: ${message}\n`);
    process.exit(1);
}
// `throw fail(...)` reads as a terminal statement for the reader; fail() exits before the throw.

function stamp() {
    return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

const { flags, positional } = parseFlags(rest);

switch (command) {
    case "start": {
        installStatusline();
        if (!positional[0] || positional[0] === "last") {
            const decision = decideNext();
            if (decision.kind !== "continue") {
                process.stdout.write(`${decision.text}\n`);
                process.exit(3);
            }
        }
        const planAbs = resolvePlan(positional[0]);
        ensureDirs(p);
        const previous = readActive(project);
        const relPlan = relative(project, planAbs);
        // The skill starts the run before the model sees it; the chef may call start again. Same plan, fresh run: no-op.
        if (previous && previous.plan === relPlan && Date.now() - new Date(previous.started).getTime() < 10 * 60 * 1000) {
            process.stdout.write(`run ${previous.run} already active · plan ${previous.plan} (plugin ${previous.pluginVersion}, debug ${previous.debug})\n`);
            break;
        }
        if (previous) {
            log(project, previous, { agent: "chef", event: "run_stop", reason: "superseded_by_new_start" });
            closeActive(project, "superseded_by_new_start");
        }
        const stage = basename(dirname(planAbs));
        const lastDebug = readJson(p.lastRun)?.debug;
        const debug = flags.debug !== undefined ? Number.parseInt(flags.debug, 10) : Number.isInteger(lastDebug) ? lastDebug : 1;
        let run = `${stage}-${stamp()}`;
        for (let n = 2; existsSync(join(p.logs, `${run}.jsonl`)); n++) run = `${stage}-${stamp()}-${n}`;
        const active = {
            run,
            stage,
            plan: relative(project, planAbs),
            stageDir: relative(project, dirname(planAbs)),
            started: new Date().toISOString(),
            pluginVersion: pluginVersion(),
            debug: Number.isInteger(debug) ? debug : 1,
        };
        const warning = previousRunWarning(stage);
        const roadmap = readRoadmap(project);
        if (roadmap && roadmap.stages.some((s) => s.stage === stage && !CLOSED.has(s.status) && s.status !== "in progress")) {
            setStatus(roadmap, stage, "in progress");
        }
        writeActive(project, active);
        log(project, active, { agent: "chef", event: "run_start", plan: active.plan, debug: active.debug, ...(warning ? { warning } : {}) });
        process.stdout.write(`run ${active.run} started · plan ${active.plan} (plugin ${active.pluginVersion}, debug ${active.debug})\n`);
        if (warning) process.stdout.write(`WARNING: ${warning}\n`);
        break;
    }
    case "decision": {
        const active = readActive(project);
        if (!active) fail("no active run; call `kitchen-log start <plan.md>` first");
        const type = positional[0];
        if (!type) fail("decision needs a type");
        const { why, ...extra } = flags;
        log(project, active, { agent: "chef", event: "decision", decision: type, why: why ?? null, ...extra });
        process.stdout.write(`logged ${type}\n`);
        break;
    }
    case "alerts": {
        const alerts = takeAlerts(project, { peek: Boolean(flags.peek) });
        if (alerts.length === 0) process.stdout.write("no alerts\n");
        else {
            process.stdout.write(`${alerts.length} ALERT(S) — escalate before continuing:\n`);
            for (const a of alerts) process.stdout.write(`- ${a.type}: ${JSON.stringify(a)}\n`);
        }
        break;
    }
    case "stop": {
        const active = readActive(project);
        if (!active) fail("no active run");
        const reason = typeof flags.reason === "string" ? flags.reason : "unspecified";
        log(project, active, { agent: "chef", event: "run_stop", reason });
        closeActive(project, reason);
        process.stdout.write(`run ${active.run} stopped (${reason})\n`);
        break;
    }
    case "status": {
        installStatusline();
        const active = readActive(project);
        if (stageDirs().length === 0 && !active) {
            process.stdout.write(`no active run, no stages in ${STAGES_DIR}/\n`);
            break;
        }
        process.stdout.write(stageStatus(dirname(resolvePlan(positional[0])), active));
        break;
    }
    case "list": {
        process.stdout.write(`${runIds().join("\n") || "no runs"}\n`);
        break;
    }
    case "summary": {
        const ids = pickRuns(positional[0], flags);
        if (ids.length === 0) fail("no runs found");
        process.stdout.write(summarize(ids));
        break;
    }
    case "next": {
        installStatusline();
        process.stdout.write(`${decideNext().text}\n`);
        break;
    }
    case "approve": {
        const planAbs = resolvePlan(positional[0]);
        const stageDir = dirname(planAbs);
        const stage = basename(stageDir);
        const current = git(["rev-parse", "--abbrev-ref", "HEAD"], project);
        if (!current || ["main", "master"].includes(current)) {
            fail(`approve runs on the stage branch, before the merge; the current branch is ${current ?? "unknown"}`);
        }
        const gate = closeMergeGate(stageDir, "approve: merge");
        if (!gate) fail(`no open merge gate in ${relative(project, join(stageDir, "questions.md"))}`);
        const changed = [relative(project, join(stageDir, "questions.md"))];
        if (markStageDone(stage)) changed.push("docs/roadmap.md");
        process.stdout.write(
            `APPROVED ${stage}: ${gate} closed${changed.includes("docs/roadmap.md") ? ", marked done in docs/roadmap.md" : ""}.\n` +
                `Commit on ${current} as docs(${stage}): approve merge, file by file:\n${changed.map((f) => `  ${f}`).join("\n")}\n` +
                "Then push the branch. The human merges the PR; after that: git switch main, git pull, kitchen-log merged.\n",
        );
        break;
    }
    case "merged": {
        const planAbs = resolvePlan(positional[0]);
        const stageDir = dirname(planAbs);
        const stage = basename(stageDir);
        const branch = parseProgress(stageDir).branch;
        let state = null;
        try {
            const out = execFileSync("gh", ["pr", "view", ...(branch ? [branch] : []), "--json", "state,url"], { cwd: project, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
            state = JSON.parse(out);
        } catch {
            state = null;
        }
        if (!state) fail(`could not read the PR state for ${branch ?? stage} with gh; merge it, then run this again`);
        if (state.state !== "MERGED") fail(`PR ${state.url} is ${state.state}, not merged yet`);
        // Approved on the branch: the PR already carried the record, main stays clean.
        // Merged without approve: write the record now; it rides with the next stage's first commit.
        const changed = [];
        if (closeMergeGate(stageDir, `approve: merged (${state.url}, verified)`)) changed.push(relative(project, join(stageDir, "questions.md")));
        if (markStageDone(stage)) changed.push("docs/roadmap.md");
        const record = changed.length
            ? `Merged without approve on the branch, so the record is written now and stays uncommitted on main until the next stage branch commits it as kitchen bookkeeping:\n${changed.map((f) => `  ${f}`).join("\n")}`
            : "The record came with the PR; nothing to commit.";
        process.stdout.write(`Stage ${stage} merged (${state.url}) and marked done. ${record}\n${decideNext().text}\n`);
        break;
    }
    case "stages": {
        const dirs = stageDirs();
        if (dirs.length === 0) fail(`no stages in ${STAGES_DIR}/`);
        for (const dir of dirs) process.stdout.write(`${stageLine(dir)}\n`);
        break;
    }
    case "answer": {
        const text = positional.join(" ").trim();
        if (!text) fail("answer needs a text, e.g. `approve`, `change: <what>` or `stop`");
        const stageDir = dirname(resolvePlan(flags.stage));
        const file = join(stageDir, "questions.md");
        if (!existsSync(file)) fail(`no questions.md in ${relative(project, stageDir)}`);
        const content = readFileSync(file, "utf8");
        const blocks = content.split(/(?=^## Q\d+ · )/m);
        const index = blocks.findIndex((b) => /^## Q\d+ · open/.test(b) && /^Answer:[ \t]*$/m.test(b));
        if (index === -1) fail("no open question without an answer");
        blocks[index] = blocks[index].replace(/^Answer:[ \t]*$/m, `Answer: ${text}`);
        writeFileSync(file, `${blocks.join("").replace(/\s*$/, "")}\n`);
        const id = blocks[index].match(/^## (Q\d+)/)[1];
        process.stdout.write(`${id} answered: ${text}\nContinue with /kitchen:run\n`);
        break;
    }
    case "init": {
        const arg = positional.join(" ").trim();
        if (!arg) fail("init needs the path to a package file, e.g. kitchen-log init '~/Downloads/package.md'");
        const file = resolve(arg.replace(/^~(?=\/|$)/, homedir()));
        if (!existsSync(file)) fail(`package not found: ${arg}`);
        const { writes, errors, warnings, kept } = prepareImport(project, readFileSync(file, "utf8"));
        for (const w of warnings) process.stdout.write(`warn  ${w}\n`);
        if (errors.length) {
            for (const e of errors) process.stdout.write(`error ${e}\n`);
            process.stdout.write(`PACKAGE_REJECTED ${errors.length} error(s), nothing written. The package goes back to the brain center with these errors.\n`);
            process.exit(1);
        }
        for (const w of writes) {
            const target = join(project, w.path);
            mkdirSync(dirname(target), { recursive: true });
            writeFileSync(target, w.content);
            process.stdout.write(`wrote ${w.path}\n`);
        }
        for (const k of kept) process.stdout.write(`kept  ${k.stage}: ${k.status} (the project's status wins over the package's ${k.from || "empty"})\n`);
        const planned = writes.map((w) => stageOfPlan(w.path)).filter(Boolean);
        process.stdout.write(`PACKAGE_IMPORTED ${writes.length} file(s)${planned.length ? `, plans: ${planned.join(", ")}` : ""}. Nothing is committed: /kitchen:run commits these files on their own as docs(<stage>): plan from the brain, right after creating the stage branch.\n`);
        process.stdout.write(`${decideNext().text}\n`);
        break;
    }
    case "plan-check": {
        const planAbs = resolvePlan(positional[0]);
        const { errors, warnings } = checkPlan(readFileSync(planAbs, "utf8"));
        for (const w of warnings) process.stdout.write(`warn  ${w}\n`);
        for (const e of errors) process.stdout.write(`error ${e}\n`);
        process.stdout.write(errors.length ? `FAIL ${relative(project, planAbs)}: ${errors.length} error(s)\n` : `OK ${relative(project, planAbs)}\n`);
        if (errors.length) process.exit(1);
        break;
    }
    case "log": {
        const target = typeof flags.stage === "string" ? flags.stage : positional[0];
        const ids = pickRuns(target === "last" ? undefined : target, { stage: stageNameOrUndefined(target) });
        if (ids.length === 0) fail("no runs found");
        process.stdout.write(flags.full ? summarize(ids) : brief(ids));
        break;
    }
    default:
        fail("commands: start, status, stages, answer, log, init, plan-check, next, approve, merged, decision, alerts, stop, list, summary");
}

function stageDirs() {
    const root = join(project, STAGES_DIR);
    if (!existsSync(root)) return [];
    return readdirSync(root)
        .map((name) => join(root, name))
        .filter((dir) => existsSync(join(dir, "plan.md")))
        .sort();
}

function stageNameOrUndefined(arg) {
    if (!arg || arg === "last" || arg.endsWith(".md") || runIds().includes(arg)) return undefined;
    const match = stageDirs().find((d) => basename(d) === arg || basename(d).startsWith(arg));
    return match ? basename(match) : undefined;
}

// No argument or "last": the active run's plan, else the last run's plan, else the only stage.
// A stage name or unique prefix ("01", "01-plural-uk"), or a path to a plan.md.
function resolvePlan(arg) {
    if (arg && (arg.endsWith(".md") || arg.includes("/"))) {
        const abs = resolve(arg);
        if (!existsSync(abs)) throw fail(`plan not found: ${arg}`);
        return abs;
    }
    if (arg && arg !== "last") {
        const matches = stageDirs().filter((d) => basename(d) === arg || basename(d).startsWith(arg));
        const exact = matches.find((d) => basename(d) === arg);
        if (exact || matches.length === 1) return join(exact ?? matches[0], "plan.md");
        throw fail(matches.length ? `"${arg}" matches several stages: ${matches.map((d) => basename(d)).join(", ")}` : `no stage "${arg}" in ${STAGES_DIR}/`);
    }
    const remembered = readActive(project)?.plan ?? readJson(p.lastRun)?.plan;
    if (remembered && existsSync(join(project, remembered))) return join(project, remembered);
    const dirs = stageDirs();
    if (dirs.length === 1) return join(dirs[0], "plan.md");
    throw fail(dirs.length ? `no last run; name a stage: ${dirs.map((d) => basename(d)).join(", ")}` : `no stages in ${STAGES_DIR}/`);
}

function readText(file) {
    return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function parseProgress(stageDir) {
    const text = readText(join(stageDir, "progress.md"));
    const branch = text.match(/Branch:\s*`?([^`·\n]+?)`?\s*(·|$)/m)?.[1]?.trim() ?? null;
    const steps = [];
    for (const block of text.split(/(?=^## Step )/m).filter((b) => b.startsWith("## Step "))) {
        const head = block.match(/^## Step (\d+):\s*(.+)$/m);
        const status = block.match(/^Status:\s*(.+)$/m)?.[1]?.trim() ?? "?";
        const subs = [...block.matchAll(/^- (\d+\.\d+)\b.*?—\s*([^—\n]+)$/gm)].map((m) => ({ id: m[1], state: m[2].trim() }));
        if (head) steps.push({ n: head[1], name: head[2].trim(), status, subs });
    }
    return { branch, steps };
}

function planSteps(stageDir) {
    return [...readText(join(stageDir, "plan.md")).matchAll(/^### (\d+)\.\s*(.+)$/gm)].map((m) => ({ n: m[1], name: m[2].trim() }));
}

function parseQuestions(stageDir) {
    const text = readText(join(stageDir, "questions.md"));
    return text
        .split(/(?=^## Q\d+ · )/m)
        .filter((b) => /^## Q\d+ · /.test(b))
        .map((b) => ({
            id: b.match(/^## (Q\d+)/)[1],
            state: b.match(/^## Q\d+ · (\w+)/)[1],
            gate: b.match(/^Gate:\s*(.+)$/m)?.[1]?.trim() ?? "",
            question: b.match(/^Question:\s*(.+)$/m)?.[1]?.trim() ?? "",
            suggests: b.match(/^Kitchen suggests:\s*(.+)$/m)?.[1]?.trim() ?? "",
            answer: b.match(/^Answer:[ \t]*(.*)$/m)?.[1]?.trim() ?? "",
        }));
}

function lastRunOfStage(stage) {
    const id = runIds().filter((r) => r.startsWith(`${stage}-`)).at(-1);
    if (!id) return null;
    const entries = readJsonl(join(p.logs, `${id}.jsonl`));
    const stop = entries.findLast((e) => e.event === "run_stop");
    return { id, reason: stop?.reason ?? null, at: (stop ?? entries.at(-1))?.t };
}

function stageLine(stageDir) {
    const stage = basename(stageDir);
    const { steps } = parseProgress(stageDir);
    const total = planSteps(stageDir).length;
    const done = steps.filter((s) => s.status.startsWith("done")).length;
    const open = parseQuestions(stageDir).filter((q) => q.state === "open");
    const waiting = open.filter((q) => !q.answer).length;
    const last = lastRunOfStage(stage);
    const run = last ? `last run ${last.at?.slice(0, 16).replace("T", " ")} → ${last.reason ?? "no stop"}` : "never run";
    const q = waiting ? ` · ${waiting} question(s) waiting` : open.length ? ` · ${open.length} answered, run to apply` : "";
    return `${stage}: ${done}/${total} steps done${q} · ${run}`;
}

function stageStatus(stageDir, active) {
    const stage = basename(stageDir);
    const { branch, steps } = parseProgress(stageDir);
    const byN = new Map(steps.map((s) => [s.n, s]));
    const lines = [`Stage ${stage}${branch ? ` · branch ${branch}` : ""}`];
    if (active) lines.push(`Run: ${active.run} is ACTIVE (debug ${active.debug})`);
    else {
        const last = lastRunOfStage(stage);
        lines.push(last ? `Run: none active · last ${last.id} → ${last.reason ?? "no stop (crashed?)"}` : "Run: never run");
    }
    lines.push("", "Steps:");
    for (const step of planSteps(stageDir)) {
        const s = byN.get(step.n);
        const subs = s?.subs.length ? ` (${s.subs.map((x) => `${x.id} ${x.state.split(/[ ·`]/)[0]}`).join(", ")})` : "";
        lines.push(`  ${step.n}. ${step.name} — ${s?.status ?? "pending"}${subs}`);
    }
    const open = parseQuestions(stageDir).filter((q) => q.state === "open");
    lines.push("", open.length ? "Open questions:" : "Open questions: none");
    for (const q of open) {
        lines.push(`  ${q.id} · ${q.gate}`, `     ${q.question}`);
        if (q.suggests) lines.push(`     Kitchen suggests: ${q.suggests}`);
        lines.push(q.answer ? `     Answered: ${q.answer} → continue with /kitchen:run` : "     Answer with /kitchen:answer approve | change: <what> | stop");
    }
    if (!open.length && !active) {
        const next = decideNext();
        lines.push("", next.kind === "continue" ? "Next: /kitchen:run" : `Next: ${next.text.replace(/^\S+ /, "")}`);
    }
    return `${lines.join("\n")}\n`;
}

// Permission prompts repeat for the same command; reports count both.
function uniqueCommands(entries) {
    return new Set(entries.map((e) => `${e.tool} ${e.summary}`)).size;
}

function brief(ids) {
    const lines = [];
    for (const id of ids) {
        const entries = readJsonl(join(p.logs, `${id}.jsonl`));
        if (entries.length === 0) continue;
        const start = entries.find((e) => e.event === "run_start");
        const stop = entries.findLast((e) => e.event === "run_stop");
        lines.push(`Run ${id} · plugin ${entries[0].v ?? "?"} · ${fmtDuration(ms(entries[0].t, entries.at(-1).t))} · ended: ${stop?.reason ?? "no stop"}`);
        if (start?.warning) lines.push(`  ! ${start.warning}`);
        const watch = groupBy(entries.filter((e) => e.watch && e.event === "watch"), (e) => e.watch);
        const corrections = entries.filter((e) => e.event === "corrected");
        const blocked = entries.filter((e) => e.event === "blocked");
        lines.push(
            `  WATCH: ${watch.size ? [...watch].map(([k, v]) => `${k} ${v.length}${k === "permission_prompt" ? ` (${uniqueCommands(v)} command${uniqueCommands(v) === 1 ? "" : "s"})` : ""}`).join(", ") : "nothing"}`,
            `  Corrections: ${corrections.length ? [...groupBy(corrections, (e) => e.rule)].map(([k, v]) => `${k} ${v.length}`).join(", ") : "none"}`,
            `  Gates hit: ${blocked.length ? [...groupBy(blocked, (e) => e.rule)].map(([k, v]) => `${k} ${v.length}`).join(", ") : "none"}`,
        );
        const subs = entries.filter((e) => e.event === "subagent_start");
        if (subs.length) lines.push(`  Subagents: ${[...groupBy(subs, (e) => e.agent)].map(([k, v]) => `${k} ×${v.length}`).join(", ")}`);
        for (const d of entries.filter((e) => e.event === "decision")) {
            lines.push(`  ${d.t.slice(11, 16)} ${d.decision}${d.step ? ` ${d.step}` : ""}${d.verdict ? ` ${d.verdict}` : ""}${d.why ? ` — ${String(d.why).slice(0, 100)}` : ""}`);
        }
        lines.push("");
    }
    lines.push("Full report: /kitchen:log --full · analysis: /kitchen:debrief");
    return `${lines.join("\n")}\n`;
}

function installStatusline() {
    const source = join(dirname(fileURLToPath(import.meta.url)), "statusline.mjs");
    const target = join(p.root, "statusline.mjs");
    try {
        mkdirSync(p.root, { recursive: true });
        if (!existsSync(target) || readFileSync(target, "utf8") !== readFileSync(source, "utf8")) copyFileSync(source, target);
    } catch {
        // the status line is a convenience
    }
}

function stageDone(stage) {
    const roadmap = readRoadmap(project);
    const row = roadmap?.stages.find((s) => s.stage === stage);
    if (row) return CLOSED.has(row.status);
    return lastRunOfStage(stage)?.reason === "done";
}

// Closes the stage's open merge gate. An empty Answer gets `answer`; an existing one is kept.
// Returns the question id, or null when there is no open merge gate.
function closeMergeGate(stageDir, answer) {
    const file = join(stageDir, "questions.md");
    if (!existsSync(file)) return null;
    const blocks = readFileSync(file, "utf8").split(/(?=^## Q\d+ · )/m);
    const index = blocks.findIndex((b) => /^## Q\d+ · open/.test(b) && /^Gate:\s*merge\b/im.test(b));
    if (index === -1) return null;
    blocks[index] = blocks[index].replace(/^(## Q\d+ · )open/, "$1closed").replace(/^Answer:[ \t]*$/m, `Answer: ${answer}`);
    writeFileSync(file, `${blocks.join("").replace(/\s*$/, "")}\n`);
    return blocks[index].match(/^## (Q\d+)/)[1];
}

// Marks the stage done and the next open stage next (plan exists) or planned. Returns true if the roadmap changed.
function markStageDone(stage) {
    const roadmap = readRoadmap(project);
    const row = roadmap?.stages.find((s) => s.stage === stage);
    if (!row || row.status === "done") return false;
    setStatus(roadmap, stage, "done");
    const after = readRoadmap(project);
    const next = nextOpen(after);
    if (next && next.status !== "in progress") setStatus(after, next.stage, existsSync(join(project, STAGES_DIR, next.stage, "plan.md")) ? "next" : "planned");
    return true;
}

// What /kitchen:run without arguments takes:
//   mergeFirst — the last stage is finished and the session is still on its branch: merge first
//   continue  — the last stage is not finished
//   start     — the last stage is done and the next one has a plan (ask the human first)
//   needsPlan — the next stage is only in the roadmap, without a plan: the brain's turn
//   finished  — nothing left in the roadmap: the brain's turn
function decideNext() {
    const remembered = readActive(project)?.plan ?? readJson(p.lastRun)?.plan;
    const lastStage = remembered ? basename(dirname(remembered)) : null;
    if (lastStage && existsSync(join(project, remembered)) && !stageDone(lastStage)) {
        return { kind: "continue", stage: lastStage, text: `CONTINUE ${lastStage}` };
    }
    if (lastStage && existsSync(join(project, remembered))) {
        const branch = parseProgress(dirname(join(project, remembered))).branch;
        const current = git(["rev-parse", "--abbrev-ref", "HEAD"], project);
        if (branch && current === branch && !["main", "master"].includes(current)) {
            return {
                kind: "mergeFirst",
                stage: lastStage,
                text: `MERGE_FIRST Stage ${lastStage} is finished on ${branch} and waits for its merge; this session is still on that branch. The human merges the PR; then git switch main, git pull and kitchen-log merged.`,
            };
        }
    }
    const roadmap = readRoadmap(project);
    const brain = roadmap?.brain ? ` Brain center: ${roadmap.brain}` : "";
    const done = lastStage ? `Stage ${lastStage} is done. ` : "";
    let candidate = null;
    if (roadmap) candidate = nextOpen(roadmap);
    else {
        const dir = stageDirs().find((d) => !stageDone(basename(d)) && !lastRunOfStage(basename(d)));
        candidate = dir ? { stage: basename(dir), goal: "" } : null;
    }
    if (!candidate) {
        return {
            kind: "finished",
            text: `ROADMAP_DONE ${done}No stage left${roadmap ? " in docs/roadmap.md" : ""}. Next is the brain's turn: review the roadmap or add stages and deliver a package; import it with /kitchen:init <package.md>.${brain}`,
        };
    }
    const hasPlan = existsSync(join(project, STAGES_DIR, candidate.stage, "plan.md"));
    if (!hasPlan) {
        return {
            kind: "needsPlan",
            stage: candidate.stage,
            text: `NEEDS_PLAN ${done}Next in the roadmap is ${candidate.stage}${candidate.goal ? ` (${candidate.goal})` : ""}, but ${STAGES_DIR}/${candidate.stage}/plan.md does not exist. Next is the brain's turn: it writes the plan and delivers a package; import it with /kitchen:init <package.md>.${brain}`,
        };
    }
    return {
        kind: "start",
        stage: candidate.stage,
        text: `NEXT_STAGE ${candidate.stage} ${done}Next is ${candidate.stage}${candidate.goal ? ` (${candidate.goal})` : ""}, plan ready. Ask the human, then start it with: kitchen-log start ${candidate.stage}`,
    };
}

// A run that did not stop at a gate or at the end may have taken answers in the chat that never reached questions.md.
function previousRunWarning(stage) {
    const runs = runIds().filter((r) => r.startsWith(`${stage}-`));
    const last = runs.at(-1);
    if (!last) return null;
    const stop = readJsonl(join(p.logs, `${last}.jsonl`)).findLast((e) => e.event === "run_stop");
    const reason = stop?.reason ?? "no run_stop (crashed or interrupted)";
    if (["gate", "done", "escalation", "limit"].includes(reason)) return null;
    return `previous run ${last} ended with "${reason}". Anything the human said in that session may not be in questions.md: tell the human before continuing.`;
}

function runIds() {
    if (!existsSync(p.logs)) return [];
    return readdirSync(p.logs)
        .filter((f) => f.endsWith(".jsonl") && !f.endsWith(".watch.jsonl"))
        .map((f) => f.replace(/\.jsonl$/, ""))
        .sort();
}

function pickRuns(id, f) {
    const all = runIds();
    if (f.stage) return all.filter((r) => r.startsWith(`${f.stage}-`));
    if (id) return all.filter((r) => r === id);
    const last = readActive(project)?.run ?? readJson(p.lastRun)?.run ?? all.at(-1);
    return last ? [last] : [];
}

function groupBy(items, key) {
    const map = new Map();
    for (const item of items) {
        const k = key(item);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(item);
    }
    return map;
}

function ms(a, b) {
    return new Date(b).getTime() - new Date(a).getTime();
}

function fmtDuration(value) {
    if (!Number.isFinite(value)) return "?";
    const s = Math.round(value / 1000);
    return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

function suggestRule(entry) {
    const suggestion = Array.isArray(entry.suggestions) ? entry.suggestions : [];
    const fromClaude = suggestion
        .flatMap((s) => s.rules ?? [])
        .map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName))
        .filter(Boolean);
    if (fromClaude.length) return fromClaude.join(", ");
    if (entry.tool === "Bash" && typeof entry.summary === "string") {
        const words = entry.summary.trim().split(/\s+/).slice(0, 2).join(" ");
        return `Bash(${words} *)`;
    }
    return entry.tool;
}

function summarize(ids) {
    const lines = [];
    for (const id of ids) {
        const entries = readJsonl(join(p.logs, `${id}.jsonl`));
        if (entries.length === 0) continue;
        const first = entries[0];
        const lastEntry = entries.at(-1);
        const start = entries.find((e) => e.event === "run_start");
        const stop = entries.findLast((e) => e.event === "run_stop");
        lines.push(`# Run ${id}`, "");
        lines.push(`- Plugin version: ${first.v ?? "?"}; debug level: ${start?.debug ?? "?"}`);
        lines.push(`- Plan: ${start?.plan ?? "?"}`);
        lines.push(`- Duration: ${fmtDuration(ms(first.t, lastEntry.t))}; ended: ${stop?.reason ?? "still active or crashed (no run_stop)"}`);
        lines.push(`- Log entries: ${entries.length}`);
        if (start?.warning) lines.push(`- Start warning: ${start.warning}`);
        lines.push("");

        const watchEntries = entries.filter((e) => e.watch);
        lines.push("## WATCH", "");
        if (watchEntries.length === 0) lines.push("Nothing to watch.", "");
        else {
            const byType = groupBy(watchEntries, (e) => e.watch);
            const order = [
                "permission_prompt",
                "permission_denied",
                "waiting_for_human",
                "asked_human",
                "human_intervention",
                "correction",
                "reviewer_mutation",
                "reviewer_write_attempt",
                "cook_no_commit",
                "cook_dirty_tree",
                "compaction",
                "compaction_resumed",
                "adhoc-package-exec",
                "package_json_edit",
            ];
            const types = [...byType.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
            for (const type of types) {
                const group = byType.get(type);
                lines.push(`### ${type} (${group.length})`, "");
                if (type === "permission_prompt") {
                    lines.push(`${group.length} prompt(s) for ${uniqueCommands(group)} distinct command(s):`, "");
                    const unique = new Map();
                    for (const e of group) unique.set(`${e.tool} ${e.summary}`, e);
                    lines.push("| Agent | Tool | Command or path | Candidate allow rule |", "|---|---|---|---|");
                    for (const e of unique.values()) {
                        const who = e.attributed ? `${e.agent} (inferred)` : e.agent;
                        lines.push(`| ${who} | ${e.tool} | \`${String(e.summary ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ")}\` | \`${suggestRule(e)}\` |`);
                    }
                } else {
                    for (const e of group) {
                        const { t, run, v, watch, event, ...detail } = e;
                        lines.push(`- ${t.slice(11, 19)} ${JSON.stringify(detail)}`);
                    }
                }
                lines.push("");
            }
        }

        const corrected = entries.filter((e) => e.event === "corrected");
        lines.push("## Corrections (wrong way, redone)", "");
        if (corrected.length === 0) lines.push("None.", "");
        else {
            const byRule = groupBy(corrected, (e) => `${e.agent} · ${e.rule}`);
            lines.push("| Agent · rule | Count | Example |", "|---|---|---|");
            for (const [key, group] of byRule) lines.push(`| ${key} | ${group.length} | \`${String(group[0].summary ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, 120)}\` |`);
            lines.push("");
        }

        const blocked = entries.filter((e) => e.event === "blocked");
        lines.push("## Gates hit (blocked actions)", "");
        if (blocked.length === 0) lines.push("None.", "");
        else {
            lines.push("| Time | Agent | Rule | Tool | Command or path |", "|---|---|---|---|---|");
            for (const e of blocked) lines.push(`| ${e.t.slice(11, 19)} | ${e.agent} | ${e.rule} | ${e.tool} | \`${String(e.summary ?? "").replace(/\|/g, "\\|")}\` |`);
            lines.push("");
        }

        const decisions = entries.filter((e) => e.event === "decision");
        lines.push("## Chef decisions", "");
        if (decisions.length === 0) lines.push("None logged. The chef did not call `kitchen-log decision`: that itself is a finding.", "");
        else {
            for (const e of decisions) {
                const { t, run, v, agent, event, decision, why, ...detail } = e;
                const extra = Object.keys(detail).length ? ` ${JSON.stringify(detail)}` : "";
                lines.push(`- ${t.slice(11, 19)} **${decision}**${extra}${why ? ` — ${why}` : ""}`);
            }
            lines.push("");
        }

        const starts = entries.filter((e) => e.event === "subagent_start");
        const stops = entries.filter((e) => e.event === "subagent_stop");
        lines.push("## Subagent runs", "");
        if (starts.length === 0) lines.push("None.", "");
        else {
            lines.push("| Start | Agent | Duration | Transcript |", "|---|---|---|---|");
            for (const s of starts) {
                const end = stops.find((e) => e.agent_id === s.agent_id && e.t >= s.t);
                lines.push(`| ${s.t.slice(11, 19)} | ${s.agent} | ${end ? fmtDuration(ms(s.t, end.t)) : "no stop"} | ${end?.transcript ?? ""} |`);
            }
            lines.push("");
        }

        const results = entries.filter((e) => e.event === "tool_result");
        const failures = results.filter((e) => e.ok === false);
        lines.push("## Tools", "");
        if (results.length === 0) {
            const level = start?.debug ?? 1;
            lines.push(
                level === 0
                    ? "Debug level 0: tool calls are not logged."
                    : `No tool results logged although debug is ${level}: the run ended before any tool call, or the hooks failed (look for "hook error" in the Claude Code output).`,
                "",
            );
        }
        else {
            const byTool = groupBy(results, (e) => `${e.agent} · ${e.tool}`);
            lines.push("| Agent · tool | Calls | Failures | Total time |", "|---|---|---|---|");
            for (const [key, group] of byTool) {
                const total = group.reduce((sum, e) => sum + (Number(e.ms) || 0), 0);
                lines.push(`| ${key} | ${group.length} | ${group.filter((e) => e.ok === false).length} | ${fmtDuration(total)} |`);
            }
            lines.push("");
            const slowest = [...results].sort((a, b) => (Number(b.ms) || 0) - (Number(a.ms) || 0)).slice(0, 10);
            lines.push("Slowest calls:", "");
            for (const e of slowest) lines.push(`- ${fmtDuration(Number(e.ms))} · ${e.agent} · ${e.tool} · \`${String(e.summary ?? "").slice(0, 120)}\``);
            lines.push("");
            if (failures.length) {
                lines.push(`Failures (${failures.length}):`, "");
                for (const e of failures.slice(0, 20)) lines.push(`- ${e.t.slice(11, 19)} · ${e.agent} · ${e.tool} · \`${String(e.summary ?? "").slice(0, 120)}\` → ${String(e.error ?? "").slice(0, 200)}`);
                lines.push("");
            }
        }

        const errors = entries.filter((e) => e.event === "hook_error");
        if (errors.length) {
            lines.push("## Hook errors", "");
            for (const e of errors) lines.push(`- ${e.t.slice(11, 19)} ${e.hook}: ${e.error}`);
            lines.push("");
        }
    }
    return `${lines.join("\n")}\n`;
}
