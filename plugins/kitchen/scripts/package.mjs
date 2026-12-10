// Brain packages: one markdown file that carries the brain's files into a project.
//
//   # Kitchen package: <project> · <what>
//
//   <!-- kitchen-package: 1 -->
//
//   ## File: docs/roadmap.md
//
//   ````markdown
//   ...file content...
//   ````
//
// A file block is "## File: <path>" followed by a fence of four or more backticks; the content ends at the
// matching closing fence, so the files themselves may contain ``` code blocks.
// Only the brain's files may travel in a package: docs/roadmap.md, docs/product.md, docs/stages/<stage>/plan.md.
//
// The checks here are the mechanical half of a good plan. The brain runs them before delivering a package
// (scripts/check-package.mjs) and /kitchen:init runs them again before writing anything.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CLOSED, parseRoadmap, ROADMAP, roadmapText, setCell, STATUSES, stageSections } from "./roadmap.mjs";

export const PACKAGE_MARKER = /<!--\s*kitchen-package:\s*1\s*-->/;
export const STAGE_NAME = /^[a-z0-9][a-z0-9.-]*$/;
const ALLOWED = [/^docs\/roadmap\.md$/, /^docs\/product\.md$/, /^docs\/stages\/([a-z0-9][a-z0-9.-]*)\/plan\.md$/];

export function parsePackage(text) {
    const errors = [];
    const files = [];
    if (!PACKAGE_MARKER.test(text)) errors.push("not a kitchen package: the `<!-- kitchen-package: 1 -->` marker is missing");
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
        const head = lines[i].match(/^##\s+File:\s*`?([^`\s]+)`?\s*$/);
        if (!head) continue;
        const path = head[1];
        let j = i + 1;
        while (j < lines.length && lines[j].trim() === "") j++;
        const open = lines[j]?.match(/^(`{4,})\S*\s*$/);
        if (!open) {
            errors.push(`${path}: the file block must start with a fence of four backticks`);
            continue;
        }
        const close = new RegExp(`^${open[1]}\\s*$`);
        let k = j + 1;
        while (k < lines.length && !close.test(lines[k])) k++;
        if (k >= lines.length) {
            errors.push(`${path}: the closing fence is missing`);
            break;
        }
        if (!ALLOWED.some((re) => re.test(path))) {
            errors.push(`${path}: a package may carry only docs/roadmap.md, docs/product.md and docs/stages/<stage>/plan.md`);
        } else if (files.some((f) => f.path === path)) {
            errors.push(`${path}: the file appears twice`);
        } else {
            files.push({ path, content: `${lines.slice(j + 1, k).join("\n").replace(/\s*$/, "")}\n` });
        }
        i = k;
    }
    if (errors.length === 0 && files.length === 0) errors.push("the package carries no files");
    return { files, errors };
}

export const stageOfPlan = (path) => path.match(ALLOWED[2])?.[1] ?? null;

// Template text left in place, outside comments and code: "<command or observable behavior>".
function placeholders(text) {
    const visible = text
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/^(`{3,}|~{3,})[\s\S]*?^\1\s*$/gm, "")
        .replace(/`[^`\n]*`/g, "");
    return [...visible.matchAll(/<[A-Za-z][^<>\n]*>/g)].map((m) => m[0]);
}

function sections(text) {
    const map = new Map();
    let current = null;
    for (const line of text.split("\n")) {
        const h = line.match(/^##\s+(.+?)\s*$/);
        if (h && !line.startsWith("###")) {
            current = h[1].toLowerCase();
            map.set(current, []);
        } else if (current) map.get(current).push(line);
    }
    return new Map([...map].map(([k, v]) => [k, v.join("\n")]));
}

const REQUIRED = ["goal", "decisions", "context", "boundaries", "steps", "gates", "checks", "limits", "out of scope", "report"];

// Agents pass text to tools as JSON, where a four-digit Unicode escape is decoded into the character itself.
// A plan that names an invisible character that way reaches the cook as the bare character, or already holds it.
// This source avoids such escapes on purpose: brace escapes and a backslash built from its code survive.
const INVISIBLE = /[\u{A0}\u{2007}\u{2009}\u{200A}\u{200B}\u{200C}\u{200D}\u{202F}\u{2060}\u{FEFF}]/u;
const FOUR_DIGIT_ESCAPE = new RegExp(`${String.fromCharCode(92, 92)}u(00a0|2007|2009|200a|200b|200c|200d|202f|2060|feff)`, "i");

function invisibleWarnings(text) {
    const warnings = [];
    text.split("\n").forEach((line, i) => {
        const char = line.match(INVISIBLE)?.[0];
        if (char) {
            const code = `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
            warnings.push(`line ${i + 1}: invisible character ${code}; name it in words or as a brace escape (\\u{${code.slice(2).replace(/^0+/, "")}}), the cook cannot see it`);
        }
        const escape = line.match(FOUR_DIGIT_ESCAPE)?.[0];
        if (escape) warnings.push(`line ${i + 1}: four-digit escape ${escape} turns into the bare character in agent tool calls; write it as a brace escape \\u{${escape.slice(2).replace(/^0+/, "").toUpperCase()}} or in words`);
    });
    return warnings;
}

export function checkPlan(text) {
    const errors = [];
    const warnings = [];
    const s = sections(text);
    for (const name of REQUIRED) if (!s.has(name)) errors.push(`section "## ${name[0].toUpperCase()}${name.slice(1)}" is missing`);
    const goal = s.get("goal")?.replace(/<!--[\s\S]*?-->/g, "").trim();
    if (s.has("goal") && !goal) errors.push("Goal is empty");
    const boundaries = s.get("boundaries") ?? "";
    if (s.has("boundaries")) {
        if (!/^-\s*May change:/im.test(boundaries)) errors.push('Boundaries: no "May change:" line');
        if (!/^-\s*New dependencies:/im.test(boundaries)) errors.push('Boundaries: no "New dependencies:" line');
    }
    const steps = (s.get("steps") ?? "").split(/^(?=###\s)/m).filter((b) => /^###\s/.test(b));
    if (s.has("steps") && steps.length === 0) errors.push('Steps: no "### 1. <name>" step');
    for (const step of steps) {
        const title = step.match(/^###\s+(.+)$/m)[1].trim();
        if (!/Done when/i.test(step)) errors.push(`step "${title}": no "Done when"`);
        else if (!/^\s*-\s*\[ \]\s+\S/m.test(step)) errors.push(`step "${title}": "Done when" has no "- [ ]" item`);
    }
    if (steps.length > 0 && !steps.some((b) => /^###\s+.*\btests?\b/im.test(b))) {
        warnings.push("Steps: no step named for tests; tests are a separate step after functionality and review");
    }
    if (s.has("gates") && !/^Level:\s*L[0-3]\b/m.test(s.get("gates"))) errors.push('Gates: no "Level: L0".."L3" line');
    if (s.has("checks") && !/`[^`\n]+`/.test(s.get("checks"))) errors.push("Checks: no command in backticks");
    for (const p of new Set(placeholders(text))) errors.push(`template text left in place: ${p}`);
    warnings.push(...invisibleWarnings(text));
    return { errors, warnings };
}

// `plans`: stage names that have a plan (in the package or on disk).
export function checkRoadmap(text, plans = new Set()) {
    const errors = [];
    const warnings = [];
    const roadmap = parseRoadmap(text);
    if (!roadmap) return { errors: ["no Stage / Goal / Status table"], warnings, roadmap: null };
    if (roadmap.col.goal < 0) errors.push("the table has no Goal column");
    const seen = new Set();
    for (const row of roadmap.stages) {
        if (!STAGE_NAME.test(row.stage)) errors.push(`stage "${row.stage}": use lowercase letters, digits, dots and dashes`);
        if (seen.has(row.stage)) errors.push(`stage "${row.stage}" appears twice`);
        seen.add(row.stage);
        if (!STATUSES.has(row.status)) errors.push(`stage "${row.stage}": unknown status "${row.status}"`);
        if (row.status === "ready" && !plans.has(row.stage)) errors.push(`stage "${row.stage}" is ready but has no plan`);
    }
    const described = stageSections(roadmap);
    for (const row of roadmap.stages) {
        if (!CLOSED.has(row.status) && row.status !== "in progress" && !described.has(row.stage)) {
            errors.push(`stage "${row.stage}": no "### ${row.stage}" section under "## Stages"`);
        }
    }
    for (const name of described) if (!seen.has(name)) warnings.push(`"### ${name}" under "## Stages" has no row in the table`);
    if (!roadmap.brain) warnings.push('no "Brain: <link>" line; the kitchen cannot point the human back to the brain center');
    return { errors, warnings, roadmap };
}

// Checks a package on its own: the brain runs this before delivering it.
export function checkPackage(text) {
    const { files, errors } = parsePackage(text);
    const warnings = [];
    const plans = new Set(files.map((f) => stageOfPlan(f.path)).filter(Boolean));
    for (const f of files) {
        const stage = stageOfPlan(f.path);
        if (stage) collect(f.path, checkPlan(f.content), errors, warnings);
    }
    const roadmapFile = files.find((f) => f.path === "docs/roadmap.md");
    if (roadmapFile) {
        const r = checkRoadmap(roadmapFile.content, plans);
        collect("docs/roadmap.md", r, errors, warnings);
        for (const stage of plans) {
            if (r.roadmap && !r.roadmap.stages.some((s) => s.stage === stage)) errors.push(`docs/roadmap.md: no row for stage "${stage}" that has a plan`);
        }
    }
    return { files, errors, warnings };
}

function collect(prefix, result, errors, warnings) {
    for (const e of result.errors) errors.push(`${prefix}: ${e}`);
    for (const w of result.warnings) warnings.push(`${prefix}: ${w}`);
}

// What /kitchen:init would write into `project`. Writes nothing itself.
// The kitchen's statuses win over the package's: a stage in progress or done stays so.
export function prepareImport(project, text) {
    const { files, errors } = parsePackage(text);
    const warnings = [];
    const kept = [];
    if (errors.length) return { writes: [], errors, warnings, kept };
    const exists = (rel) => existsSync(join(project, rel));
    const disk = exists(ROADMAP) ? parseRoadmap(readFileSync(join(project, ROADMAP), "utf8")) : null;
    const startedOnDisk = (stage) => {
        const row = disk?.stages.find((s) => s.stage === stage);
        return Boolean(row && (row.status === "in progress" || row.status === "done")) || exists(join("docs", "stages", stage, "progress.md"));
    };

    const packagePlans = new Set();
    for (const f of files) {
        const stage = stageOfPlan(f.path);
        if (!stage) continue;
        packagePlans.add(stage);
        if (startedOnDisk(stage)) errors.push(`${f.path}: stage ${stage} has already started; its plan cannot be replaced`);
        collect(f.path, checkPlan(f.content), errors, warnings);
    }
    const plansOnDisk = new Set(
        (disk?.stages ?? []).map((s) => s.stage).filter((stage) => exists(join("docs", "stages", stage, "plan.md"))),
    );
    const allPlans = new Set([...plansOnDisk, ...packagePlans]);

    const writes = files.filter((f) => f.path !== "docs/roadmap.md");
    const roadmapFile = files.find((f) => f.path === "docs/roadmap.md");
    let target = null;
    if (roadmapFile) {
        target = parseRoadmap(roadmapFile.content);
        if (target && disk) {
            for (const row of disk.stages) {
                if (row.status !== "in progress" && row.status !== "done") continue;
                if (!target.stages.some((s) => s.stage === row.stage)) errors.push(`docs/roadmap.md: stage ${row.stage} is ${row.status} in the project but missing from the package`);
                else {
                    const from = target.stages.find((s) => s.stage === row.stage).status;
                    if (from !== row.status) kept.push({ stage: row.stage, status: row.status, from });
                    setCell(target, row.stage, row.status);
                }
            }
        }
    } else if (disk) {
        target = disk;
    }
    if (target) {
        for (const stage of packagePlans) {
            const row = target.stages.find((s) => s.stage === stage);
            if (!row) errors.push(`docs/roadmap.md: no row for stage "${stage}" that has a plan`);
            else if (row.status === "planned" || row.status === "") setCell(target, stage, "ready");
        }
        const text = roadmapText(target);
        collect("docs/roadmap.md", checkRoadmap(text, allPlans), errors, warnings);
        if (roadmapFile || packagePlans.size > 0) writes.unshift({ path: "docs/roadmap.md", content: text.endsWith("\n") ? text : `${text}\n` });
    } else if (packagePlans.size > 0) {
        warnings.push("no docs/roadmap.md in the project or the package: /kitchen:run will need the stage named");
    }
    return { writes, errors, warnings, kept };
}
