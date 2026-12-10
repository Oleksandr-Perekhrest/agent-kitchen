// Hard stops. These rules hold whatever the agent remembers or decides.
// A blocked call is a gate: the human decides, the kitchen records a question and stops.

import { basename } from "node:path";

const CHAIN = /&&|\|\||;|\||&|\n/;

// `git -c key=val -C dir push` must still read as `git push`.
function normalize(command) {
    return command.replace(/\bgit((?:\s+(?:-c\s+\S+|-C\s+\S+|--git-dir=\S+|--work-tree=\S+|--no-pager))+)/g, "git");
}

function segments(command) {
    return normalize(command)
        .split(CHAIN)
        .map((s) => s.trim())
        .filter(Boolean);
}

const stripQuotes = (command) => command.replace(/'[^']*'|"[^"]*"/g, "''");

const isSub = (agent, role) => typeof agent === "string" && agent.endsWith(`:${role}`);

const ENV_FILE = /(^|\/)\.env(?!\.example\b)(\.[\w.-]+)?$/;
const ENV_IN_COMMAND = /(^|[\s"'=/])\.env(?!\.example\b)(\.[\w.-]+)?(\s|$|["'])/;
const LOCKFILES = new Set(["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lockb", "bun.lock"]);

// Bash rules for everyone. `full` is checked against the whole normalized command, `seg` against each part of a chain.
const BASH_RULES = [
    { id: "force-push", seg: /^git\s+push\b.*(\s--force\b|\s--force-with-lease\b|\s-f\b|\s\+\S)/, why: "force push rewrites published history" },
    { id: "push-delete", seg: /^git\s+push\b.*(\s--delete\b|\s-d\b|\s:\S)/, why: "deleting a remote branch or tag" },
    { id: "history-rewrite", seg: /^git\s+(rebase|filter-branch|filter-repo)\b/, why: "rewriting history" },
    { id: "hard-reset", seg: /^git\s+reset\s+.*--hard\b(?!\s+HEAD\s*$)(?=.*\S)/, why: "hard reset to another commit discards work" },
    { id: "git-clean", seg: /^git\s+clean\s+-\S*f/, why: "git clean -f deletes untracked files" },
    { id: "branch-delete", seg: /^git\s+branch\s+-D\b/, why: "force-deleting a branch" },
    { id: "merge-pr", seg: /^gh\s+pr\s+merge\b/, why: "merging a PR is always the human's decision" },
    { id: "release", seg: /^(git\s+tag\s+(?!-l\b|--list\b)\S|gh\s+release\s+(create|delete|edit|upload)\b)/, why: "tags and releases are always the human's decision" },
    { id: "new-dependency", seg: /^(pnpm|yarn|bun)\s+(add|up|update|upgrade|approve-builds)\b/, why: "dependencies are always the human's decision" },
    { id: "new-dependency", seg: /^npm\s+(i|install|add|update|up)\s+(?:-\S+\s+)*[^-\s]/, why: "dependencies are always the human's decision" },
    { id: "new-dependency", seg: /^pnpm\s+(i|install)\s+(?:-\S+\s+)*[^-\s]/, why: "dependencies are always the human's decision" },
    { id: "repo-settings", seg: /^gh\s+(repo\s+(edit|delete|rename|archive)|secret|variable|ruleset|auth)\b/, why: "repository settings and secrets" },
    { id: "repo-settings", seg: /^gh\s+api\b.*(\s(-X|--method)\s*(POST|PUT|PATCH|DELETE)\b|\s-[fF]\s|\s--(raw-)?field\b|\s--input\b)/i, why: "write calls to the GitHub API" },
    { id: "destructive", seg: /^(sudo\s|rm\s+(-\S*r|--recursive))/, why: "recursive delete or sudo" },
    { id: "destructive", full: /\b(curl|wget)\b[^|]*\|\s*(sh|bash|zsh)\b/, why: "piping a download into a shell" },
    { id: "secrets", full: ENV_IN_COMMAND, why: "reading or writing env files with secrets" },
    { id: "protected-path", full: /(>|\btee\b)[^|;&]*(\.github\/|\.claude\/settings[\w.-]*\.json|pnpm-workspace\.yaml)/, why: "writing CI, agent permissions or workspace build settings" },
];

// Extra Bash rules for the reviewer: it reads and runs checks, it never changes anything.
const REVIEWER_BASH_RULES = [
    { id: "reviewer-git-write", seg: /^git\s+(add|commit|reset|checkout|restore|stash|push|pull|merge|rebase|cherry-pick|revert|switch|am|apply|tag|branch\s+-[dDmMcC]|mv|rm)\b/ },
    { id: "reviewer-fs-write", seg: /^(rm|mv|cp|touch|mkdir|tee|truncate|ln|chmod|patch)\b/ },
    { id: "reviewer-fs-write", seg: /^sed\s+(-\S*i|--in-place)/ },
    { id: "reviewer-fs-write", unquoted: /(^|[^0-9&>=-])>{1,2}\s*(?!&|\/dev\/null)[^\s&|]/ },
    { id: "reviewer-pkg-write", seg: /^(pnpm|npm|yarn|bun)\s+(add|install|i|ci|remove|rm|uninstall|update|up|dedupe|prune)\b/ },
    { id: "reviewer-auto-fix", seg: /^(pnpm|npm|yarn|npx|bunx|vitest|jest|prettier|eslint|playwright)\b.*\s(--write|--fix|-u|--update|--updateSnapshot|--update-snapshots)\b/ },
    { id: "reviewer-gh-write", seg: /^gh\s+(pr\s+(create|edit|comment|close|reopen|ready|review)|issue\s+(create|edit|comment|close))\b/ },
];

// Not gates: the action is fine, the way of doing it is not. The agent corrects itself and continues.
const TMP_TARGET = /^(\/dev\/|\/tmp\/|\$TMPDIR|\$\{TMPDIR\}|&\d)/;

function bashFileWriteTarget(command) {
    const unquoted = stripQuotes(normalize(command));
    for (const match of unquoted.matchAll(/(?:^|[^0-9&>=<-])(?:&?>>?)\s*([^\s&|;<>()]+)/g)) {
        if (!TMP_TARGET.test(match[1])) return match[1];
    }
    const tee = unquoted.match(/\btee\s+(?:-a\s+)?([^\s&|;]+)/);
    if (tee && !TMP_TARGET.test(tee[1])) return tee[1];
    return null;
}

const CORRECTION_RULES = [
    {
        id: "bash-file-write",
        test: (command) => bashFileWriteTarget(command) !== null || /(^|[\s;&|])(sed\s+(-\S*i|--in-place)|perl\s+-\S*i|awk\s+-i\s+inplace)/.test(stripQuotes(normalize(command))),
        fix: "Write and edit files only with the Write and Edit tools, never through Bash (no redirects, heredocs, tee, sed -i). Redo this as a Write or Edit call; keep the rest of the command, if still needed, as a separate Bash call.",
    },
    {
        id: "no-cd",
        test: (command) => segments(command).some((s) => /^(cd|pushd)(\s|$)/.test(s)),
        fix: "The session already runs in the project root. Drop the `cd` (and any absolute project path) and run the command as is; read files with the Read tool.",
    },
    {
        id: "test-runner-direct",
        test: (command) => segments(command).some((s) => /^pnpm\s+vitest\b/.test(s)),
        fix: "Run tests through the project's script: `pnpm test` for the suite, `pnpm test <path>` for one file. `pnpm vitest …` is not in the allowlist and stops the run for a permission prompt.",
    },
    {
        id: "node-eval",
        test: (command) => segments(command).some((s) => /^node\s+(?:-\S+\s+)*(-e|-p|--eval|--print|--input-type)(?=[\s=]|$)/.test(s)),
        fix: "Do not probe code with `node -e`: it is not in the allowlist, and it tests a copy instead of the commit. Check behavior through the project's tests (`pnpm test <path>`) or the plan's Checks command; if a case is not covered yet, name it for the test step.",
    },
    {
        id: "grep-ansi-c",
        test: (command) => segments(command).some((s) => /^grep\b/.test(s) && /\$'/.test(s)),
        fix: "Claude Code cannot check `$'…'` quoting, so it always asks for permission. Search with the Grep tool instead; it takes a regex such as `\\x{00A0}` for invisible characters.",
    },
    {
        id: "exit-echo",
        test: (command) => /\becho\b[^;&|]*\$\?/.test(command),
        fix: "The Bash tool already reports the exit code. Run the command without `; echo $?` or similar.",
    },
];

const SUBAGENT_BASH_RULES = [{ id: "subagent-push", seg: /^git\s+push\b/, why: "only the chef pushes and opens PRs" }];

const WATCH_BASH = [
    { id: "adhoc-package-exec", seg: /^(npx|pnpm\s+dlx|yarn\s+dlx|bunx)\s/ },
];

function matchRules(rules, command) {
    const parts = segments(command);
    const normalized = normalize(command);
    const unquoted = stripQuotes(normalized);
    for (const rule of rules) {
        if (rule.full && rule.full.test(normalized)) return rule;
        if (rule.unquoted && rule.unquoted.test(unquoted)) return rule;
        if (rule.seg && parts.some((part) => rule.seg.test(part))) return rule;
    }
    return null;
}

function currentBranchRule(command, branch) {
    if (!branch || !["main", "master"].includes(branch)) return null;
    const parts = segments(command);
    if (parts.some((p) => /^git\s+commit\b/.test(p))) return { id: "commit-main", why: "commits go to a branch, never to main" };
    if (parts.some((p) => /^git\s+push\b/.test(p))) return { id: "push-main", why: "pushing from main" };
    return null;
}

function pushToMainRule(command) {
    const parts = segments(command);
    return parts.some((p) => /^git\s+push\b.*\s(\S+:)?(main|master)\s*$/.test(p) || /^git\s+push\b.*\s\S*:(main|master)\b/.test(p))
        ? { id: "push-main", why: "pushing to main" }
        : null;
}

function fileRule(tool, filePath, active) {
    if (!filePath) return null;
    const name = basename(filePath);
    const writing = ["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool);
    if (ENV_FILE.test(filePath)) return { id: "secrets", why: "env files with secrets" };
    if (!writing) return null;
    if (/(^|\/)\.github\//.test(filePath)) return { id: "protected-path", why: "CI configuration is the human's decision" };
    if (/(^|\/)\.claude\/settings[\w.-]*\.json$/.test(filePath)) return { id: "protected-path", why: "agent permissions are the human's decision" };
    if (name === "pnpm-workspace.yaml") return { id: "new-dependency", why: "workspace build settings (allowBuilds) are the human's decision" };
    if (LOCKFILES.has(name)) return { id: "new-dependency", why: "lockfiles change only through the package manager" };
    if (active?.plan && filePath.endsWith(active.plan)) return { id: "plan-edit", why: "the kitchen never edits plan.md; a wrong plan is a question for the brain" };
    if (/(^|\/)skills\/gotchas\//.test(filePath)) return { id: "protected-path", why: "gotchas change only through a PR to agent-kitchen" };
    if (/(^|\/)docs\/roadmap\.md$/.test(filePath)) return { id: "roadmap-edit", why: "the roadmap belongs to the brain; the kitchen changes stage status only through kitchen-log" };
    return null;
}

// Returns { block, rule, why, watch } or null.
export function evaluate({ tool, input = {}, agent, branch, active }) {
    const reviewer = isSub(agent, "reviewer");
    const subagent = typeof agent === "string" && agent.includes(":");

    if (tool === "Bash" && typeof input.command === "string") {
        const command = input.command;
        if (reviewer) {
            const rule = matchRules(REVIEWER_BASH_RULES, command);
            if (rule) return { block: true, rule: rule.id, why: "the reviewer is read-only", watch: "reviewer_write_attempt" };
        }
        if (subagent) {
            const rule = matchRules(SUBAGENT_BASH_RULES, command);
            if (rule) return { block: true, rule: rule.id, why: rule.why };
        }
        const rule = matchRules(BASH_RULES, command) ?? currentBranchRule(command, branch) ?? pushToMainRule(command);
        if (rule) return { block: true, rule: rule.id, why: rule.why };
        const correction = CORRECTION_RULES.find((c) => c.test(command));
        if (correction) return { block: true, kind: "correction", rule: correction.id, why: correction.fix, watch: "correction" };
        const watched = matchRules(WATCH_BASH, command);
        if (watched) return { block: false, watch: watched.id };
        return null;
    }

    if (tool === "AskUserQuestion") {
        return {
            block: true,
            kind: "correction",
            rule: "ask-in-questions-md",
            why: "During a kitchen run, questions never go to the chat: a run must not wait on a live answer. Raise it as a gate: append it to questions.md with the Edit tool, log it with `kitchen-log decision gate`, stop the run.",
            watch: "correction",
        };
    }

    if (reviewer && ["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) {
        return { block: true, rule: "reviewer-file-write", why: "the reviewer is read-only", watch: "reviewer_write_attempt" };
    }

    const filePath = input.file_path ?? input.notebook_path ?? input.path;
    const rule = fileRule(tool, filePath, active);
    if (rule) return { block: true, rule: rule.id, why: rule.why };

    if (["Edit", "Write", "MultiEdit"].includes(tool) && filePath && basename(filePath) === "package.json") {
        return { block: false, watch: "package_json_edit" };
    }
    return null;
}

export function blockMessage(verdict, agent) {
    if (verdict.kind === "correction") {
        return `KITCHEN CORRECTION [${verdict.rule}]: ${verdict.why} This is not a gate: correct the approach and continue.`;
    }
    const who = typeof agent === "string" && agent.includes(":")
        ? "You are a subagent: put this block, with the command you tried, at the top of your final report to the chef, then finish."
        : "Record a question in questions.md (Gate: " + verdict.rule + "), log it with `kitchen-log decision gate`, then stop and report.";
    return [
        `KITCHEN GATE [${verdict.rule}]: ${verdict.why}.`,
        "This action is reserved for the human. Do not retry it and do not work around it with another command or tool.",
        who,
    ].join(" ");
}
