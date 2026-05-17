import path from "node:path";
import { stat } from "node:fs/promises";
import type { Finding, InspectedFile, InspectionReport, Recommendation, ScoreKey } from "./types.js";
import { includesAny, pathExists, readTextIfExists } from "./file-utils.js";

const dangerousCommandPatterns = [
  /\brm\s+-rf\b/,
  /\bgit\s+reset\s+--hard\b/,
  /\bgit\s+clean\s+-fd\b/,
  /\bsudo\b/,
  /\bcurl\b.*\|\s*(sh|bash)\b/,
  /\bdd\s+if=/
];

const secretPatterns = [
  /api[_-]?key/i,
  /secret/i,
  /token/i,
  /password/i,
  /private[_-]?key/i
];

function finding(input: Omit<Finding, "id"> & { id: string }): Finding {
  return input;
}

export async function applyRules(report: InspectionReport): Promise<InspectionReport> {
  const findings: Finding[] = [];
  const root = report.projectRoot;
  const claudeMdPath = path.join(root, "CLAUDE.md");
  const claudeMd = await readTextIfExists(claudeMdPath);
  const gitignore = await readTextIfExists(path.join(root, ".gitignore"));

  if (!claudeMd) {
    findings.push(
      finding({
        id: "missing-claude-md",
        title: "CLAUDE.md が見つかりません",
        description: "Claude Code向けのプロジェクト概要、作業ルール、検証コマンドが未定義です。",
        severity: "error",
        category: "context",
        path: "CLAUDE.md",
        recommendation: "プロジェクト概要、禁止事項、テスト方法、主要コマンドを含むCLAUDE.mdを追加してください。"
      })
    );
  } else {
    if (claudeMd.length > 12000) {
      findings.push(
        finding({
          id: "large-claude-md",
          title: "CLAUDE.md が肥大化しています",
          description: "長い単一ファイルはコンテキスト効率と保守性を下げます。",
          severity: "warning",
          category: "context",
          path: "CLAUDE.md",
          recommendation: "@importでdocs/ai配下の役割別ドキュメントへ分割してください。"
        })
      );
    }
    if (!includesAny(claudeMd, [/test/i, /テスト/, /npm\s+test/, /pnpm\s+test/, /pytest/, /cargo\s+test/])) {
      findings.push(
        finding({
          id: "missing-test-guidance",
          title: "テスト方法がCLAUDE.mdに明記されていません",
          description: "エージェントが変更後に何を検証すべきか判断しづらい状態です。",
          severity: "warning",
          category: "harness",
          path: "CLAUDE.md",
          recommendation: "テスト、lint、型チェック、ビルドの実行コマンドを追記してください。"
        })
      );
    }
    if (!includesAny(claudeMd, [/禁止/, /do not/i, /never/i, /danger/i, /破壊/])) {
      findings.push(
        finding({
          id: "missing-guardrails",
          title: "禁止事項やガードレールが不足しています",
          description: "危険操作、編集範囲、承認が必要な操作の境界が曖昧です。",
          severity: "warning",
          category: "security",
          path: "CLAUDE.md",
          recommendation: "破壊的操作、秘密情報、外部送信、レビュー必須箇所のルールを明記してください。"
        })
      );
    }

    const imports = [...claudeMd.matchAll(/@import\s+([^\s)]+)/g)];
    for (const importMatch of imports) {
      const rawImport = importMatch[1].replace(/^["']|["']$/g, "");
      if (!(await pathExists(path.resolve(root, rawImport)))) {
        findings.push(
          finding({
            id: `broken-import-${rawImport}`,
            title: "@import の参照先が見つかりません",
            description: `${rawImport} が存在しないため、期待した文脈が読み込まれません。`,
            severity: "error",
            category: "context",
            path: "CLAUDE.md",
            recommendation: "参照先ファイルを追加するか、@importのパスを修正してください。"
          })
        );
      }
    }
  }

  const localSettingsPath = path.join(root, ".claude/settings.local.json");
  const localSettings = await readTextIfExists(localSettingsPath);
  if (localSettings) {
    if (!gitignore || !gitignore.includes(".claude/settings.local.json")) {
      findings.push(
        finding({
          id: "local-settings-not-ignored",
          title: "settings.local.json がgitignore対象に設定されていません",
          description: "ローカル専用設定が共有リポジトリへ混入する可能性があります。",
          severity: "warning",
          category: "team",
          path: ".claude/settings.local.json",
          recommendation: ".gitignore に .claude/settings.local.json を追加してください。"
        })
      );
    }
    if (includesAny(localSettings, secretPatterns)) {
      findings.push(
        finding({
          id: "local-settings-secret-like-value",
          title: "settings.local.json に秘密情報らしきキーがあります",
          description: "APIキー、トークン、パスワードを示す名前が検出されました。",
          severity: "error",
          category: "security",
          path: ".claude/settings.local.json",
          recommendation: "秘密情報は環境変数やシークレット管理へ移し、設定ファイルには保存しないでください。"
        })
      );
    }
  }

  const commandFiles = report.files.flatMap((file) => flattenFiles(file)).filter((file) => file.kind === "command");
  for (const commandFile of commandFiles) {
    const text = await readTextIfExists(path.join(root, commandFile.path));
    if (text && includesAny(text, dangerousCommandPatterns)) {
      findings.push(
        finding({
          id: `dangerous-command-${commandFile.path}`,
          title: "危険なコマンドが含まれています",
          description: "破壊的または承認が必要な操作がカスタムコマンド内で検出されました。",
          severity: "error",
          category: "security",
          path: commandFile.path,
          recommendation: "危険操作を削除するか、明示的な承認ステップと安全な代替手順へ分離してください。"
        })
      );
    }
  }

  const agents = report.files.flatMap((file) => flattenFiles(file)).filter((file) => file.kind === "agent");
  for (const agent of agents) {
    const text = await readTextIfExists(path.join(root, agent.path));
    if (text && text.trim().length < 120) {
      findings.push(
        finding({
          id: `thin-agent-${agent.path}`,
          title: "エージェントの役割説明が不足しています",
          description: "担当範囲、入力、成果物、制約が短すぎて読み取れません。",
          severity: "info",
          category: "team",
          path: agent.path,
          recommendation: "責務、使うべき場面、避けるべき作業、期待する出力を追記してください。"
        })
      );
    }
  }

  const hasHooks = report.files.some((file) => flattenFiles(file).some((item) => item.kind === "hook"));
  if (!hasHooks) {
    findings.push(
      finding({
        id: "missing-hooks",
        title: "hooks が未設定または未検出です",
        description: "自動チェックや安全ガードの導線がありません。",
        severity: "warning",
        category: "harness",
        path: ".claude/hooks",
        recommendation: "pre-tool-use、post-tool-use、stopなど、必要なタイミングのhookを追加してください。"
      })
    );
  }

  const hasSkill = report.files.some((file) => flattenFiles(file).some((item) => item.kind === "skill"));
  if (!hasSkill) {
    findings.push(
      finding({
        id: "missing-skills",
        title: "skills が未整備です",
        description: "再利用可能な知識や作業手順がSKILL.mdとして分離されていません。",
        severity: "info",
        category: "documentation",
        path: ".claude/skills",
        recommendation: "繰り返し使う開発ルールやレビュー観点をskillsへ切り出してください。"
      })
    );
  }

  if (!(await pathExists(path.join(root, "docs/ai"))) && !(await pathExists(path.join(root, "docs/decisions.md")))) {
    findings.push(
      finding({
        id: "missing-ai-docs",
        title: "AI向け補助ドキュメントが不足しています",
        description: "CLAUDE.md以外の設計資料、意思決定、開発ルールが見つかりません。",
        severity: "info",
        category: "documentation",
        path: "docs/ai",
        recommendation: "docs/ai/project-overview.md、development-rules.md、testing.md、decisions.mdを追加してください。"
      })
    );
  }

  await addJsonSyntaxFindings(root, findings);

  const mergedFindings = [...report.findings, ...findings];
  const scores = scoreFindings(mergedFindings);

  return {
    ...report,
    findings: mergedFindings,
    scores,
    recommendations: buildRecommendations(mergedFindings)
  };
}

function flattenFiles(file: InspectedFile): InspectedFile[] {
  return [file, ...(file.children ?? []).flatMap((child) => flattenFiles(child))];
}

async function addJsonSyntaxFindings(root: string, findings: Finding[]): Promise<void> {
  for (const jsonPath of [".claude/settings.json", ".claude/settings.local.json", ".claude/mcp.json"]) {
    const fullPath = path.join(root, jsonPath);
    try {
      await stat(fullPath);
      const text = await readTextIfExists(fullPath);
      if (text) {
        JSON.parse(text);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        findings.push(
          finding({
            id: `invalid-json-${jsonPath}`,
            title: "JSON設定ファイルを解析できません",
            description: `${jsonPath} のJSON構文を確認してください。`,
            severity: "error",
            category: "security",
            path: jsonPath,
            recommendation: "末尾カンマ、コメント、引用符、括弧の対応を修正してください。"
          })
        );
      }
    }
  }
}

function scoreFindings(findings: Finding[]): InspectionReport["scores"] {
  const labels: Record<ScoreKey, string> = {
    overall: "総合スコア",
    harness: "ハーネス設計",
    context: "コンテキスト設計",
    security: "セキュリティ",
    team: "チーム運用",
    documentation: "ドキュメント品質"
  };
  const categories: Exclude<ScoreKey, "overall">[] = ["harness", "context", "security", "team", "documentation"];
  const values = Object.fromEntries(
    categories.map((category) => {
      const categoryFindings = findings.filter((finding) => finding.category === category);
      const penalty = categoryFindings.reduce((total, item) => {
        if (item.severity === "error") return total + 22;
        if (item.severity === "warning") return total + 12;
        if (item.severity === "info") return total + 6;
        return total;
      }, 0);
      return [category, Math.max(35, 100 - penalty)];
    })
  ) as Record<Exclude<ScoreKey, "overall">, number>;

  const overall = Math.round(categories.reduce((total, key) => total + values[key], 0) / categories.length);
  const allValues = { overall, ...values } as Record<ScoreKey, number>;

  return Object.fromEntries(
    (["overall", ...categories] as ScoreKey[]).map((key) => [
      key,
      {
        key,
        label: labels[key],
        value: allValues[key],
        grade: gradeFor(allValues[key]),
        status: allValues[key] >= 80 ? "good" : allValues[key] >= 65 ? "attention" : "poor"
      }
    ])
  ) as InspectionReport["scores"];
}

function gradeFor(score: number): string {
  if (score >= 92) return "A";
  if (score >= 85) return "A-";
  if (score >= 80) return "B+";
  if (score >= 72) return "B";
  if (score >= 65) return "C+";
  if (score >= 55) return "C";
  return "D";
}

function buildRecommendations(findings: Finding[]): Recommendation[] {
  const priorityFindings = findings
    .filter((item) => item.severity !== "success")
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))
    .slice(0, 5);

  return priorityFindings.map((item, index) => ({
    title: item.title,
    description: item.recommendation,
    priority: index + 1,
    actionLabel: item.severity === "error" ? "修正ガイド" : item.severity === "warning" ? "設定ガイド" : "活用ガイド"
  }));
}

function severityRank(severity: Finding["severity"]): number {
  return { success: 0, info: 1, warning: 2, error: 3 }[severity];
}
