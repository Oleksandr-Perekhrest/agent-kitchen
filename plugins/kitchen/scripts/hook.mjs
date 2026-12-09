// Single entry point for every kitchen hook event.
// Outside a kitchen run (no .kitchen/state/active.json) it does nothing, so normal Claude Code sessions are untouched.
// Logging never blocks work: any internal error is swallowed and the call proceeds, except for guard decisions.

import {
    addAlert,
    closeActive,
    debugLevel,
    git,
    gitSnapshot,
    log,
    paths,
    projectDir,
    readActive,
    readJson,
    readStdinJson,
    summarizeTool,
    trunc,
    writeActive,
    writeJson,
} from "./lib.mjs";
import { blockMessage, evaluate } from "./guard.mjs";
import { join } from "node:path";
import { rmSync } from "node:fs";

const input = readStdinJson();
const event = input.hook_event_name;
const project = projectDir(input.cwd);
const active = readActive(project);

if (!active) process.exit(0);

const runningFile = join(paths(project).state, "running.json");
const running = () => readJson(runningFile) ?? {};

// Notifications and permission requests may arrive without agent_type even when a subagent caused them.
// Attribute them to the running subagent(s) when there are any, and say that the attribution is inferred.
function attributedAgent() {
    if (input.agent_type) return { agent: input.agent_type };
    const types = [...new Set(Object.values(running()).map((r) => r.type ?? r))];
    return types.length ? { agent: types.join("+"), attributed: "inferred" } : { agent: "chef" };
}

const agent = input.agent_type || "chef";
const level = debugLevel(active);
const at = (min, entry) => {
    if (level >= min) log(project, active, { agent, ...entry });
};
const watch = (type, entry) => log(project, active, { agent, watch: type, event: "watch", ...entry });

if (!active.session_id && input.session_id && !input.agent_type) {
    writeActive(project, { ...active, session_id: input.session_id });
}

const snapshotFile = (agentId) => join(paths(project).state, `snapshot-${agentId}.json`);

try {
    switch (event) {
        case "PreToolUse": {
            const branch = input.tool_name === "Bash" ? git(["rev-parse", "--abbrev-ref", "HEAD"], project) : null;
            const verdict = evaluate({ tool: input.tool_name, input: input.tool_input, agent, branch, active });
            const summary = summarizeTool(input.tool_name, input.tool_input);
            if (verdict?.block) {
                log(project, active, {
                    agent,
                    event: verdict.kind === "correction" ? "corrected" : "blocked",
                    rule: verdict.rule,
                    tool: input.tool_name,
                    summary,
                    ...(verdict.watch ? { watch: verdict.watch } : {}),
                });
                process.stderr.write(blockMessage(verdict, agent));
                process.exit(2);
            }
            if (verdict?.watch) watch(verdict.watch, { tool: input.tool_name, summary });
            at(1, {
                event: "tool",
                tool: input.tool_name,
                summary,
                ...(level >= 2 ? { input: trunc(input.tool_input, 2000) } : {}),
            });
            break;
        }
        case "PostToolUse":
            at(1, {
                event: "tool_result",
                tool: input.tool_name,
                ok: true,
                ms: input.duration_ms,
                summary: summarizeTool(input.tool_name, input.tool_input),
                ...(level >= 2 ? { output: trunc(input.tool_response, 2000) } : {}),
            });
            break;
        case "PostToolUseFailure":
            at(1, {
                event: "tool_result",
                tool: input.tool_name,
                ok: false,
                ms: input.duration_ms,
                interrupted: input.is_interrupt ?? false,
                summary: summarizeTool(input.tool_name, input.tool_input),
                error: trunc(input.error, level >= 2 ? 2000 : 400),
            });
            break;

        // Concern 1: the kitchen should never need a human for routine commands.
        case "PermissionRequest": {
            const who = attributedAgent();
            const type = input.tool_name === "AskUserQuestion" ? "asked_human" : "permission_prompt";
            log(project, active, {
                ...who,
                watch: type,
                event: "watch",
                tool: input.tool_name,
                summary: summarizeTool(input.tool_name, input.tool_input),
                ...(type === "permission_prompt" ? { suggestions: input.permission_suggestions ?? null } : {}),
            });
            break;
        }
        case "PermissionDenied":
            watch("permission_denied", {
                tool: input.tool_name,
                summary: summarizeTool(input.tool_name, input.tool_input),
                reason: trunc(input.reason, 400),
            });
            break;
        case "Notification": {
            const type = input.notification_type ?? input.type ?? null;
            const message = trunc(input.message, 300);
            if (!type || ["permission_prompt", "idle_prompt", "agent_needs_input", "elicitation_dialog"].includes(type)) {
                log(project, active, { ...attributedAgent(), watch: "waiting_for_human", event: "watch", type, message });
            } else {
                at(1, { event: "notification", type, message });
            }
            break;
        }

        // Concern 2: the reviewer must leave the repository exactly as it found it.
        case "SubagentStart":
            writeJson(runningFile, { ...running(), [input.agent_id]: { type: agent, started: new Date().toISOString() } });
            writeJson(snapshotFile(input.agent_id), { agent, ...gitSnapshot(project) });
            log(project, active, { agent, event: "subagent_start", agent_id: input.agent_id });
            break;
        case "SubagentStop": {
            const { [input.agent_id]: _finished, ...stillRunning } = running();
            writeJson(runningFile, stillRunning);
            const before = readJson(snapshotFile(input.agent_id));
            const after = gitSnapshot(project);
            rmSync(snapshotFile(input.agent_id), { force: true });
            log(project, active, {
                agent,
                event: "subagent_stop",
                agent_id: input.agent_id,
                transcript: input.agent_transcript_path,
                last: trunc(input.last_assistant_message, level >= 2 ? 2000 : 400),
            });
            if (!before) break;
            const headMoved = before.head !== after.head;
            const treeChanged = before.status !== after.status || before.diffHash !== after.diffHash;
            if (agent.endsWith(":reviewer") && (headMoved || treeChanged || before.branch !== after.branch)) {
                const detail = {
                    agent_id: input.agent_id,
                    head: { before: before.head, after: after.head },
                    branch: { before: before.branch, after: after.branch },
                    status_before: trunc(before.status, 1000),
                    status_after: trunc(after.status, 1000),
                };
                watch("reviewer_mutation", detail);
                addAlert(project, active, { type: "reviewer_mutation", ...detail });
            }
            if (agent.endsWith(":cook")) {
                if (!headMoved) watch("cook_no_commit", { agent_id: input.agent_id });
                // Only what the cook left behind: files the chef had already changed before the dispatch are not the cook's.
                const was = new Set(before.status.split("\n").filter(Boolean));
                const left = after.status.split("\n").filter((line) => line && !was.has(line));
                if (left.length) watch("cook_dirty_tree", { agent_id: input.agent_id, status: trunc(left.join("\n"), 1000) });
            }
            break;
        }

        // A human typing into the session during a run is an intervention the debrief must see.
        case "UserPromptSubmit": {
            // Completion notices of background subagents arrive as tagged prompts; they are not the human.
            const prompt = String(input.prompt ?? "");
            if (/^\s*<[a-z][\w-]*[\s>]/i.test(prompt)) at(1, { event: "system_prompt", prompt: trunc(prompt, 200) });
            else watch("human_intervention", { prompt: trunc(prompt, 500) });
            break;
        }

        case "PreCompact":
            watch("compaction", { trigger: input.trigger });
            break;
        case "SessionStart":
            log(project, active, { agent, event: "session_start", source: input.source });
            if (input.source === "compact") watch("compaction_resumed", { source: input.source });
            break;
        case "Stop":
            log(project, active, { agent, event: "stop", last: trunc(input.last_assistant_message, level >= 2 ? 2000 : 400) });
            break;
        case "SessionEnd":
            log(project, active, { agent, event: "session_end", reason: input.reason });
            if (active.session_id && active.session_id === input.session_id) {
                log(project, active, { agent, event: "run_stop", reason: `session_end:${input.reason}` });
                closeActive(project, `session_end:${input.reason}`);
            }
            break;
        default:
            at(2, { event: "other", hook: event });
    }
} catch (error) {
    try {
        log(project, active, { agent: "hook", event: "hook_error", hook: event, error: trunc(String(error?.stack ?? error), 800) });
    } catch {
        // never break the session because of logging
    }
}

process.exit(0);
