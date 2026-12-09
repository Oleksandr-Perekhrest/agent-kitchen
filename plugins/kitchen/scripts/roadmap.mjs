// docs/roadmap.md: the project's stages in order, owned by the brain.
// The kitchen reads it and changes only the Status cell of a row, through kitchen-log.
//
//   | Stage        | Goal                  | Status      |
//   |--------------|-----------------------|-------------|
//   | 01-plural-uk | Ukrainian plurals     | done        |
//   | 02-duration  | Durations             | in progress |
//   | 03-days      | Days in durations     | planned     |
//
// Statuses: planned (no plan yet) · ready (plan committed) · next (the stage to take) · in progress · done · dropped

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const ROADMAP = join("docs", "roadmap.md");
export const CLOSED = new Set(["done", "dropped"]);

const clean = (cell) =>
    cell
        .trim()
        .replace(/^\[([^\]]+)\]\([^)]*\)$/, "$1")
        .replace(/^`(.+)`$/, "$1")
        .trim();

function splitRow(line) {
    return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|");
}

export function readRoadmap(project) {
    const file = join(project, ROADMAP);
    if (!existsSync(file)) return null;
    const lines = readFileSync(file, "utf8").split("\n");
    const headerAt = lines.findIndex((l) => /^\s*\|/.test(l) && /stage/i.test(l) && /status/i.test(l));
    if (headerAt === -1) return null;
    const header = splitRow(lines[headerAt]).map((c) => clean(c).toLowerCase());
    const col = { stage: header.indexOf("stage"), goal: header.indexOf("goal"), status: header.indexOf("status") };
    const stages = [];
    for (let i = headerAt + 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) {
        const cells = splitRow(lines[i]);
        stages.push({
            line: i,
            stage: clean(cells[col.stage] ?? ""),
            goal: col.goal >= 0 ? clean(cells[col.goal] ?? "") : "",
            status: clean(cells[col.status] ?? "").toLowerCase(),
        });
    }
    const brain = lines.map((l) => l.match(/^Brain:\s*(.+)$/)?.[1]?.trim()).find(Boolean) ?? null;
    return { file, lines, col, stages, brain };
}

export function setStatus(roadmap, stage, status) {
    const row = roadmap.stages.find((s) => s.stage === stage);
    if (!row) return false;
    const cells = splitRow(roadmap.lines[row.line]);
    const old = cells[roadmap.col.status];
    const pad = old.length - old.trimStart().length;
    cells[roadmap.col.status] = `${" ".repeat(Math.max(pad, 1))}${status} `;
    roadmap.lines[row.line] = `|${cells.join("|")}|`;
    row.status = status;
    writeFileSync(roadmap.file, roadmap.lines.join("\n"));
    return true;
}

// The first stage after the last closed one that is not closed itself.
export function nextOpen(roadmap) {
    let lastClosed = -1;
    roadmap.stages.forEach((s, i) => {
        if (CLOSED.has(s.status)) lastClosed = i;
    });
    return roadmap.stages.slice(lastClosed + 1).find((s) => !CLOSED.has(s.status)) ?? null;
}
