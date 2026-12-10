// Repository records that keep the project's history outside any Claude account.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

test("CHANGELOG.md has an entry for the plugin's current version", () => {
    const { version } = JSON.parse(read("plugins/kitchen/.claude-plugin/plugin.json"));
    const changelog = read("CHANGELOG.md");
    assert.match(changelog, new RegExp(`^## \\[${version.replaceAll(".", "\\.")}\\] — \\d{4}-\\d{2}-\\d{2}`, "m"), `add "## [${version}] — <date>" to CHANGELOG.md`);
});

test("CHANGELOG.md entries name parts of the system", () => {
    const parts = ["Brain center", "Chef", "Cook", "Reviewer", "Hooks", "kitchen-log and reports", "Templates", "Repository"];
    const entries = read("CHANGELOG.md").split(/^## (?=\[|Unreleased)/m).slice(1);
    for (const entry of entries) {
        const bullets = entry.split("\n").filter((line) => line.startsWith("- **"));
        assert.ok(bullets.length > 0, `entry "${entry.split("\n")[0]}" has no "- **<part>:**" lines`);
        for (const line of bullets) {
            const named = line.match(/^- \*\*([^*]+):\*\*/)?.[1];
            assert.ok(named, `not a part line: ${line.slice(0, 60)}`);
            for (const part of named.split(", ")) assert.ok(parts.includes(part), `unknown part "${part}" in ${entry.split("\n")[0]}`);
        }
    }
});

test("every analysis document is in the analysis index and carries a date", () => {
    const index = read("analysis/README.md");
    const docs = readdirSync(join(ROOT, "analysis")).filter((f) => f.endsWith(".md") && f !== "README.md");
    assert.ok(docs.length > 0);
    for (const doc of docs) {
        assert.match(doc, /^[a-z0-9-]+-chat-findings-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}\.md$/, `name ${doc} as <chat>-chat-findings-<YYYY-MM-DD-HH-MM>.md`);
        assert.ok(index.includes(`](${doc})`), `${doc} is missing from analysis/README.md`);
        assert.match(read(`analysis/${doc}`).split("\n").slice(0, 4).join("\n"), /^Дата: \d{4}-\d{2}-\d{2}/m, `${doc}: header line "Дата: …"`);
    }
});
