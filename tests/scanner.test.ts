import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { inspectProject } from "../src/core/scanner.js";
import { parseGitLog } from "../src/core/history.js";

const fixtures = path.resolve("tests/fixtures");

describe("inspectProject", () => {
  it("detects a healthy Claude project structure", async () => {
    const report = await inspectProject({ projectRoot: path.join(fixtures, "good") });

    assert.equal(report.files.some((file) => file.path === "CLAUDE.md"), true);
    assert.equal(report.findings.some((finding) => finding.severity === "error"), false);
    assert.equal(report.scores.overall.value >= 80, true);
  });

  it("reports risky commands, broken imports, local settings risks, and missing hooks", async () => {
    const report = await inspectProject({ projectRoot: path.join(fixtures, "bad") });
    const ids = report.findings.map((finding) => finding.id);

    assert.equal(ids.includes("broken-import-docs/ai/missing.md"), true);
    assert.equal(ids.includes("local-settings-not-ignored"), true);
    assert.equal(ids.includes("local-settings-secret-like-value"), true);
    assert.equal(ids.some((id) => id.startsWith("dangerous-command-")), true);
    assert.equal(ids.includes("missing-hooks"), true);
    assert.equal(report.scores.overall.value < 80, true);
  });
});

describe("parseGitLog", () => {
  it("extracts Claude-related file events", () => {
    const events = parseGitLog(`commit\t2026-05-15\tAda
A\tCLAUDE.md
M\t.claude/commands/plan.md
M\tsrc/index.ts
`);

    assert.equal(events.length, 2);
    assert.deepEqual(
      { date: events[0].date, author: events[0].author, type: events[0].type, path: events[0].path },
      { date: "2026-05-15", author: "Ada", type: "add", path: "CLAUDE.md" }
    );
    assert.deepEqual(
      { type: events[1].type, path: events[1].path },
      { type: "update", path: ".claude/commands/plan.md" }
    );
  });
});
