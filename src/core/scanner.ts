import path from "node:path";
import { stat } from "node:fs/promises";
import type { InspectedFile, InspectionReport, SuggestedStructureNode } from "./types.js";
import { applyRules } from "./rules.js";
import { listFilesRecursive, pathExists, readTextIfExists, relativePosix } from "./file-utils.js";
import { readHistory } from "./history.js";

interface ScanOptions {
  projectRoot: string;
}

const roles: Record<InspectedFile["kind"], string> = {
  root: "メイン設定・プロジェクトガイド",
  settings: "共有設定",
  "local-settings": "ローカル専用設定",
  command: "カスタムコマンド・ワークフロー",
  agent: "サブエージェント定義",
  skill: "再利用可能なスキル",
  hook: "自動化フック・ガード",
  mcp: "MCPサーバー設定",
  doc: "補助ドキュメント",
  other: "Claude関連ファイル"
};

export async function inspectProject(options: ScanOptions): Promise<InspectionReport> {
  const projectRoot = path.resolve(options.projectRoot);
  const files = await buildFileTree(projectRoot);
  const baseReport: InspectionReport = {
    projectRoot,
    scannedAt: new Date().toISOString(),
    files,
    scores: emptyScores(),
    findings: [],
    recommendations: [],
    history: await readHistory(projectRoot),
    suggestedStructure: await buildSuggestedStructure(projectRoot)
  };

  return applyRules(baseReport);
}

async function buildFileTree(root: string): Promise<InspectedFile[]> {
  const children: InspectedFile[] = [];

  const claudeMd = await fileNode(root, "CLAUDE.md", "root");
  if (claudeMd) children.push(claudeMd);

  const claudeDir = path.join(root, ".claude");
  if (await pathExists(claudeDir)) {
    const claudeChildren: InspectedFile[] = [];
    for (const [relative, kind] of [
      ["settings.json", "settings"],
      ["settings.local.json", "local-settings"],
      ["mcp.json", "mcp"]
    ] as const) {
      const node = await fileNode(claudeDir, relative, kind, `.claude/${relative}`);
      if (node) claudeChildren.push(node);
    }

    for (const folder of [
      { name: "agents", kind: "agent" as const },
      { name: "commands", kind: "command" as const },
      { name: "skills", kind: "skill" as const },
      { name: "hooks", kind: "hook" as const }
    ]) {
      const folderPath = path.join(claudeDir, folder.name);
      const descendants = await filesInFolder(root, folderPath, folder.kind);
      if (descendants.length > 0) {
        claudeChildren.push({
          path: `.claude/${folder.name}`,
          name: folder.name,
          kind: "other",
          role: folder.name === "skills" ? "再利用スキル・ベストプラクティス" : roles[folder.kind],
          detected: true,
          gitPolicy: "review",
          children: descendants
        });
      }
    }

    children.push({
      path: ".claude",
      name: ".claude",
      kind: "other",
      role: "Claude Codeプロジェクト設定",
      detected: true,
      gitPolicy: "review",
      children: claudeChildren
    });
  }

  const docs = await collectDocs(root);
  if (docs.length > 0) {
    children.push({
      path: "docs",
      name: "docs",
      kind: "doc",
      role: "関連ドキュメント",
      detected: true,
      gitPolicy: "track",
      children: docs
    });
  }

  if (children.length === 0) {
    return [
      {
        path: ".",
        name: "ルート",
        kind: "other",
        role: "Claude関連設定は未検出",
        detected: false,
        gitPolicy: "unknown",
        children: []
      }
    ];
  }

  return children;
}

async function fileNode(
  root: string,
  relative: string,
  kind: InspectedFile["kind"],
  displayPath = relative
): Promise<InspectedFile | undefined> {
  const fullPath = path.join(root, relative);
  try {
    const info = await stat(fullPath);
    if (!info.isFile()) return undefined;
    const text = await readTextIfExists(fullPath);
    return {
      path: displayPath,
      name: path.basename(relative),
      kind,
      role: roles[kind],
      detected: true,
      gitPolicy: kind === "local-settings" ? "ignore" : "track",
      sizeBytes: info.size,
      summary: summarize(text)
    };
  } catch {
    return undefined;
  }
}

async function filesInFolder(
  root: string,
  folderPath: string,
  kind: InspectedFile["kind"]
): Promise<InspectedFile[]> {
  const files = await listFilesRecursive(folderPath);
  const filtered = files.filter((file) => {
    if (kind === "command" || kind === "agent") return file.endsWith(".md");
    if (kind === "skill") return path.basename(file) === "SKILL.md";
    return true;
  });

  return Promise.all(
    filtered.map(async (file) => {
      const info = await stat(file);
      const text = await readTextIfExists(file);
      const relative = relativePosix(root, file);
      return {
        path: relative,
        name: path.basename(file),
        kind,
        role: roles[kind],
        detected: true,
        gitPolicy: "track",
        sizeBytes: info.size,
        summary: summarize(text)
      };
    })
  );
}

async function collectDocs(root: string): Promise<InspectedFile[]> {
  const docs: InspectedFile[] = [];
  const docsAi = path.join(root, "docs/ai");
  for (const file of await listFilesRecursive(docsAi)) {
    const info = await stat(file);
    const text = await readTextIfExists(file);
    docs.push({
      path: relativePosix(root, file),
      name: path.basename(file),
      kind: "doc",
      role: roles.doc,
      detected: true,
      gitPolicy: "track",
      sizeBytes: info.size,
      summary: summarize(text)
    });
  }

  const decisions = await fileNode(root, "docs/decisions.md", "doc");
  if (decisions) docs.push(decisions);
  return docs;
}

function summarize(text?: string): string | undefined {
  if (!text) return undefined;
  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .find(Boolean);
  return firstLine?.slice(0, 120);
}

async function buildSuggestedStructure(root: string): Promise<SuggestedStructureNode[]> {
  async function status(relativePath: string, kind: "file" | "directory"): Promise<SuggestedStructureNode["status"]> {
    return (await pathExists(path.join(root, relativePath))) ? "present" : "missing";
  }

  return [
    {
      name: ".claude",
      kind: "directory",
      status: await status(".claude", "directory"),
      children: [
        { name: "agents", kind: "directory", status: await status(".claude/agents", "directory") },
        { name: "commands", kind: "directory", status: await status(".claude/commands", "directory") },
        { name: "context", kind: "directory", status: "recommended" },
        { name: "skills", kind: "directory", status: await status(".claude/skills", "directory") },
        { name: "hooks", kind: "directory", status: await status(".claude/hooks", "directory") },
        { name: "settings.json", kind: "file", status: await status(".claude/settings.json", "file") },
        { name: "settings.local.json", kind: "file", status: await status(".claude/settings.local.json", "file") }
      ]
    },
    { name: "CLAUDE.md", kind: "file", status: await status("CLAUDE.md", "file") },
    {
      name: "docs/ai",
      kind: "directory",
      status: await status("docs/ai", "directory"),
      children: [
        { name: "project-overview.md", kind: "file", status: await status("docs/ai/project-overview.md", "file") },
        { name: "development-rules.md", kind: "file", status: await status("docs/ai/development-rules.md", "file") },
        { name: "testing.md", kind: "file", status: await status("docs/ai/testing.md", "file") },
        { name: "decisions.md", kind: "file", status: await status("docs/decisions.md", "file") }
      ]
    }
  ];
}

function emptyScores(): InspectionReport["scores"] {
  const labels = {
    overall: "総合スコア",
    harness: "ハーネス設計",
    context: "コンテキスト設計",
    security: "セキュリティ",
    team: "チーム運用",
    documentation: "ドキュメント品質"
  } as const;

  return Object.fromEntries(
    Object.entries(labels).map(([key, label]) => [
      key,
      { key, label, value: 100, grade: "A", status: "good" }
    ])
  ) as InspectionReport["scores"];
}
