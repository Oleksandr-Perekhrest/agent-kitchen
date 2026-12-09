// Shared helpers for kitchen hooks and the kitchen-log CLI.
// Node built-ins only: hooks must work without installing anything.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function pluginVersion() {
    try {
        return JSON.parse(readFileSync(join(PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8")).version ?? "unknown";
    } catch {
        return "unknown";
    }
}

export function git(args, cwd) {
    try {
        return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
        return null;
    }
}

export function projectDir(cwd = process.cwd()) {
    return process.env.CLAUDE_PROJECT_DIR || git(["rev-parse", "--show-toplevel"], cwd) || cwd;
}

export function paths(project) {
    const root = join(project, ".kitchen");
    return {
        root,
        state: join(root, "state"),
        logs: join(root, "logs"),
        debriefs: join(root, "debriefs"),
        active: join(root, "state", "active.json"),
        lastRun: join(root, "state", "last-run.json"),
        alerts: join(root, "state", "alerts.jsonl"),
        alertsRead: join(root, "state", "alerts.read.jsonl"),
    };
}

export function ensureDirs(p) {
    for (const dir of [p.state, p.logs, p.debriefs]) mkdirSync(dir, { recursive: true });
}

export function readJson(file) {
    try {
        return JSON.parse(readFileSync(file, "utf8"));
    } catch {
        return null;
    }
}

export function writeJson(file, value) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readActive(project) {
    return readJson(paths(project).active);
}

export function writeActive(project, active) {
    writeJson(paths(project).active, active);
}

export function closeActive(project, reason) {
    const p = paths(project);
    const active = readJson(p.active);
    if (!active) return null;
    const closed = { ...active, ended: new Date().toISOString(), endReason: reason };
    writeJson(p.lastRun, closed);
    rmSync(p.active, { force: true });
    rmSync(join(p.state, "running.json"), { force: true });
    return closed;
}

// 0: decisions, gates, blocks, watch, run and subagent boundaries
// 1: + every tool call and result (summaries)
// 2: + truncated tool inputs and outputs
export function debugLevel(active) {
    const fromEnv = Number.parseInt(process.env.KITCHEN_DEBUG ?? "", 10);
    if (Number.isInteger(fromEnv)) return fromEnv;
    return Number.isInteger(active?.debug) ? active.debug : 1;
}

const SECRET_PATTERNS = [
    /\b(sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/g,
    /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
    /\b([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASS)[A-Z0-9_]*)=("[^"]*"|'[^']*'|\S+)/g,
];

export function redact(text) {
    if (typeof text !== "string") return text;
    let out = text;
    for (const pattern of SECRET_PATTERNS) {
        out = out.replace(pattern, (match, name) =>
            typeof name === "string" && match.includes("=") ? `${name}=[redacted]` : "[redacted]",
        );
    }
    return out;
}

export function trunc(value, max) {
    if (value == null) return value;
    const text = typeof value === "string" ? value : JSON.stringify(value);
    const clean = redact(text);
    return clean.length > max ? `${clean.slice(0, max)}… [+${clean.length - max} chars]` : clean;
}

export function log(project, active, entry) {
    if (!active?.run) return;
    const p = paths(project);
    ensureDirs(p);
    const line = JSON.stringify({ t: new Date().toISOString(), run: active.run, v: active.pluginVersion, ...entry });
    appendFileSync(join(p.logs, `${active.run}.jsonl`), `${line}\n`);
    if (entry.watch) appendFileSync(join(p.logs, `${active.run}.watch.jsonl`), `${line}\n`);
}

export function addAlert(project, active, alert) {
    const p = paths(project);
    ensureDirs(p);
    appendFileSync(p.alerts, `${JSON.stringify({ t: new Date().toISOString(), run: active?.run, ...alert })}\n`);
}

export function readJsonl(file) {
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => {
            try {
                return JSON.parse(line);
            } catch {
                return null;
            }
        })
        .filter(Boolean);
}

export function takeAlerts(project, { peek = false } = {}) {
    const p = paths(project);
    const alerts = readJsonl(p.alerts);
    if (!peek && alerts.length > 0) {
        appendFileSync(p.alertsRead, alerts.map((a) => JSON.stringify(a)).join("\n") + "\n");
        rmSync(p.alerts, { force: true });
    }
    return alerts;
}

export function gitSnapshot(project) {
    // The run log lives in .kitchen/ and changes during every run: never part of the snapshot.
    const outsideLog = ["--", ".", ":(exclude).kitchen"];
    const status = git(["status", "--porcelain=v1", "--untracked-files=all", ...outsideLog], project) ?? "";
    const diff = git(["diff", "HEAD", ...outsideLog], project) ?? "";
    return {
        head: git(["rev-parse", "HEAD"], project),
        branch: git(["rev-parse", "--abbrev-ref", "HEAD"], project),
        status,
        diffHash: createHash("sha1").update(diff).digest("hex"),
    };
}

export function moveFile(from, to) {
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
}

export function summarizeTool(tool, input = {}) {
    switch (tool) {
        case "Bash":
            return trunc(input.command, 300);
        case "Read":
        case "Edit":
        case "Write":
        case "MultiEdit":
            return input.file_path;
        case "NotebookEdit":
            return input.notebook_path;
        case "Grep":
            return trunc(`${input.pattern} ${input.path ?? ""}`.trim(), 200);
        case "Glob":
            return trunc(input.pattern, 200);
        case "Agent":
        case "Task":
            return trunc(`${input.subagent_type ?? "?"}: ${input.description ?? ""}`, 200);
        case "Skill":
            return input.skill ?? input.name;
        default:
            return trunc(input, 200);
    }
}

export function readStdinJson() {
    try {
        return JSON.parse(readFileSync(0, "utf8") || "{}");
    } catch {
        return {};
    }
}
