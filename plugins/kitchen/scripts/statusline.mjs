// Kitchen status line. Copied into the project as .kitchen/statusline.mjs by kitchen-log,
// so it must stay self-contained: Node built-ins only, no imports from the plugin.
// Configure in .claude/settings.json:
//   "statusLine": { "type": "command", "command": "node .kitchen/statusline.mjs", "refreshInterval": 1 }

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

function readStdin() {
    try {
        return JSON.parse(readFileSync(0, "utf8") || "{}");
    } catch {
        return {};
    }
}

const json = (file) => {
    try {
        return JSON.parse(readFileSync(file, "utf8"));
    } catch {
        return null;
    }
};

const input = readStdin();
const project = input.workspace?.project_dir ?? input.workspace?.current_dir ?? input.cwd ?? process.cwd();
const state = join(project, ".kitchen", "state");
const active = json(join(state, "active.json"));
const running = json(join(state, "running.json")) ?? {};

function elapsed(iso) {
    const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function lastDispatchStep(run) {
    const file = join(project, ".kitchen", "logs", `${run}.jsonl`);
    if (!existsSync(file)) return null;
    const lines = readFileSync(file, "utf8").trim().split("\n").reverse();
    for (const line of lines) {
        try {
            const e = JSON.parse(line);
            if (e.event === "decision" && e.decision === "dispatch" && e.step) return e.step;
        } catch {
            // skip
        }
    }
    return null;
}

function openQuestion(stageDir) {
    const file = join(project, stageDir, "questions.md");
    if (!existsSync(file)) return null;
    const blocks = readFileSync(file, "utf8").split(/(?=^## Q\d+ · )/m);
    const open = blocks.find((b) => /^## Q\d+ · open/.test(b) && /^Answer:[ \t]*$/m.test(b));
    return open ? open.match(/^## (Q\d+)/)[1] : null;
}

function render() {
    const spin = SPIN[Math.floor(Date.now() / 1000) % SPIN.length];
    if (active) {
        const agents = Object.values(running).map((r) => (typeof r === "string" ? { type: r } : r));
        const step = lastDispatchStep(active.run);
        if (agents.length) {
            const who = agents
                .map((a) => `${String(a.type).replace(/^kitchen:/, "")}${step ? ` ${step}` : ""}${a.started ? ` · ${elapsed(a.started)}` : ""}`)
                .join(", ");
            return `🍳 ${active.stage} · ${spin} ${who}`;
        }
        return `🍳 ${active.stage} · ${spin} chef working · run ${elapsed(active.started)}`;
    }
    const last = json(join(state, "last-run.json"));
    if (!last) return "";
    const q = last.stageDir ? openQuestion(last.stageDir) : null;
    if (q) return `🍳 ${last.stage} · ❓ ${q} waiting for you · /kitchen:answer`;
    if (last.endReason === "done") return `🍳 ${last.stage} · ✅ done · /kitchen:run for the next stage`;
    return `🍳 ${last.stage} · ⏸ stopped (${last.endReason ?? "?"}) · /kitchen:run`;
}

try {
    process.stdout.write(render());
} catch {
    // a status line must never break the session
}
