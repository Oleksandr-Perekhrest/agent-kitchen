// kitchen-log: the chef's side of the run log, plus a deterministic summary for /kitchen:debrief.
// Usage:
//   kitchen-log start <plan.md> [--debug 0|1|2]
//   kitchen-log decision <type> [--step S] [--attempt N] [--verdict V] [--why "..."] [--key value ...]
//       types: breakdown, dispatch, verdict, retry, escalate, gate, step_done, plan_done, note
//   kitchen-log alerts [--peek]
//   kitchen-log stop [--reason done|gate|escalation|limit|error]
//   kitchen-log status
//   kitchen-log list
//   kitchen-log summary [run-id | --last | --stage <stage>]

import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import {
    closeActive,
    ensureDirs,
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

function stamp() {
    return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

const { flags, positional } = parseFlags(rest);

switch (command) {
    case "start": {
        const plan = positional[0];
        if (!plan) fail("start needs the path to plan.md");
        const planAbs = resolve(plan);
        if (!existsSync(planAbs)) fail(`plan not found: ${plan}`);
        ensureDirs(p);
        const previous = readActive(project);
        const relPlan = relative(project, planAbs);
        // The skill starts the run before the model sees it; the chef may call start again. Same plan, fresh run: no-op.
        if (previous && previous.plan === relPlan && Date.now() - new Date(previous.started).getTime() < 10 * 60 * 1000) {
            process.stdout.write(`run ${previous.run} already active (plugin ${previous.pluginVersion}, debug ${previous.debug})\n`);
            break;
        }
        if (previous) {
            log(project, previous, { agent: "chef", event: "run_stop", reason: "superseded_by_new_start" });
            closeActive(project, "superseded_by_new_start");
        }
        const stage = basename(dirname(planAbs));
        const debug = flags.debug !== undefined ? Number.parseInt(flags.debug, 10) : 1;
        const active = {
            run: `${stage}-${stamp()}`,
            stage,
            plan: relative(project, planAbs),
            stageDir: relative(project, dirname(planAbs)),
            started: new Date().toISOString(),
            pluginVersion: pluginVersion(),
            debug: Number.isInteger(debug) ? debug : 1,
        };
        const warning = previousRunWarning(stage);
        writeActive(project, active);
        log(project, active, { agent: "chef", event: "run_start", plan: active.plan, debug: active.debug, ...(warning ? { warning } : {}) });
        process.stdout.write(`run ${active.run} started (plugin ${active.pluginVersion}, debug ${active.debug})\n`);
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
        const active = readActive(project);
        process.stdout.write(active ? `${JSON.stringify(active, null, 2)}\n` : "no active run\n");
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
    default:
        fail("commands: start, decision, alerts, stop, status, list, summary");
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
