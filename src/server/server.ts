import { createServer } from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectProject } from "../core/scanner.js";

interface ServerOptions {
  projectRoot: string;
  port: number;
}

const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8"
};

export async function startServer(options: ServerOptions): Promise<{ url: string; close: () => Promise<void> }> {
  const uiRoot = resolveUiRoot();
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      if (url.pathname === "/api/report") {
        const report = await inspectProject({ projectRoot: options.projectRoot });
        response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify(report));
        return;
      }

      if (url.pathname === "/api/file") {
        const relativePath = url.searchParams.get("path");
        if (!relativePath) {
          response.writeHead(400, { "content-type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ error: "Missing path" }));
          return;
        }

        const projectRoot = path.resolve(options.projectRoot);
        const resolvedFile = path.resolve(projectRoot, relativePath);
        if (resolvedFile !== projectRoot && !resolvedFile.startsWith(`${projectRoot}${path.sep}`)) {
          response.writeHead(403, { "content-type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ error: "Forbidden" }));
          return;
        }

        const content = await readFile(resolvedFile, "utf8");
        response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ path: relativePath, content }));
        return;
      }

      if (url.pathname === "/api/apply-template" && request.method === "POST") {
        const result = await applyTemplate(options.projectRoot);
        response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify(result));
        return;
      }

      const filePath = url.pathname === "/" ? "/index.html" : url.pathname;
      const resolved = path.normalize(path.join(uiRoot, filePath));
      if (!resolved.startsWith(uiRoot)) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
      }

      const content = await readFile(resolved);
      response.writeHead(200, { "content-type": mimeTypes[path.extname(resolved)] ?? "application/octet-stream" });
      response.end(content);
    } catch {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", () => resolve());
  });

  return {
    url: `http://127.0.0.1:${options.port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      })
  };
}

async function applyTemplate(projectRootInput: string): Promise<{ created: string[]; skipped: string[] }> {
  const projectRoot = path.resolve(projectRootInput);
  const created: string[] = [];
  const skipped: string[] = [];

  for (const directory of [".claude", ".claude/agents", ".claude/commands", ".claude/skills/project-conventions", ".claude/hooks", "docs/ai"]) {
    const fullPath = path.join(projectRoot, directory);
    if (await pathExists(fullPath)) {
      skipped.push(directory);
    } else {
      await mkdir(fullPath, { recursive: true });
      created.push(directory);
    }
  }

  const files: Record<string, string> = {
    "CLAUDE.md": `# Project Guide

## Project Overview

@import docs/ai/project-overview.md
@import docs/ai/development-rules.md
@import docs/ai/testing.md

## Guardrails

- Do not run destructive commands without explicit approval.
- Never store secrets in repository files.
- Keep changes focused and verify them before finishing.
`,
    ".claude/settings.json": `{
  "permissions": {
    "allow": []
  }
}
`,
    ".claude/settings.local.json": `{
}
`,
    ".claude/commands/plan.md": `# Plan

Create an implementation plan with scope, risks, validation steps, and expected files.
`,
    ".claude/agents/code-reviewer.md": `# Code Reviewer

Use this agent for code review. It prioritizes bugs, regressions, security risks, missing tests, and unclear behavior. Findings should include file references and severity.
`,
    ".claude/skills/project-conventions/SKILL.md": `# Project Conventions

Use this skill when making code changes in this repository. Follow local patterns, preserve unrelated user changes, and run the relevant checks before finishing.
`,
    ".claude/hooks/pre-tool-use.sh": `#!/usr/bin/env sh
echo "pre-tool-use checks are not configured yet"
`,
    "docs/ai/project-overview.md": `# Project Overview

Describe the product, users, architecture, and key constraints for coding agents.
`,
    "docs/ai/development-rules.md": `# Development Rules

Document coding style, ownership boundaries, review expectations, and prohibited operations.
`,
    "docs/ai/testing.md": `# Testing

List the commands agents should run for tests, linting, type checks, and builds.
`,
    "docs/decisions.md": `# Decisions

Record AI-coding setup decisions and changes over time.
`
  };

  for (const [relativePath, content] of Object.entries(files)) {
    const fullPath = path.join(projectRoot, relativePath);
    if (await pathExists(fullPath)) {
      skipped.push(relativePath);
    } else {
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, content, "utf8");
      created.push(relativePath);
    }
  }

  await ensureGitignoreEntry(projectRoot, ".claude/settings.local.json", created, skipped);
  return { created, skipped };
}

async function ensureGitignoreEntry(projectRoot: string, entry: string, created: string[], skipped: string[]): Promise<void> {
  const gitignorePath = path.join(projectRoot, ".gitignore");
  let current = "";
  if (await pathExists(gitignorePath)) {
    current = await readFile(gitignorePath, "utf8");
  }

  if (current.split(/\r?\n/).includes(entry)) {
    skipped.push(".gitignore");
    return;
  }

  const next = `${current}${current && !current.endsWith("\n") ? "\n" : ""}${entry}\n`;
  await writeFile(gitignorePath, next, "utf8");
  created.push(".gitignore");
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function resolveUiRoot(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../../ui"),
    path.resolve(currentDir, "../ui"),
    path.resolve(process.cwd(), "dist/ui"),
    path.resolve(process.cwd(), "src/ui")
  ];
  return candidates.find((candidate) => existsSync(path.join(candidate, "index.html"))) ?? candidates[0];
}
