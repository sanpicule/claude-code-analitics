import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Home,
  Info,
  Lightbulb,
  LoaderCircle,
  Menu,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import type { Finding, InspectedFile, InspectionReport, Score, ScoreKey, SuggestedStructureNode } from "../core/types.js";
import "./styles.css";

const scoreOrder: ScoreKey[] = ["overall", "harness", "context", "security", "team", "documentation"];
type ViewKey = "dashboard" | "tree" | "diagnostics" | "history" | "recommendations";
type FilePayload = { path: string; content: string };
type TemplateApplyResult = { created: string[]; skipped: string[] };
type FileGuide = {
  title: string;
  role: string;
  placement: string;
  gitPolicy: string;
  cautions: string[];
  bestPractices: string[];
};

const views: Array<{ key: ViewKey; label: string; icon: typeof Home }> = [
  { key: "dashboard", label: "ダッシュボード", icon: Home },
  { key: "tree", label: "構成ツリー", icon: GitBranch },
  { key: "diagnostics", label: "診断", icon: ShieldCheck },
  { key: "history", label: "履歴", icon: ClipboardList },
  { key: "recommendations", label: "提案", icon: Lightbulb }
];

const severityLabels: Record<Finding["severity"], string> = {
  error: "注意",
  warning: "要対応",
  info: "情報",
  success: "良好"
};

export function App() {
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Finding["severity"] | "all">("all");
  const [activeView, setActiveView] = useState<ViewKey>("dashboard");
  const [selectedFile, setSelectedFile] = useState<InspectedFile | null>(null);
  const [filePayload, setFilePayload] = useState<FilePayload | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [templateResult, setTemplateResult] = useState<TemplateApplyResult | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateApplying, setTemplateApplying] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/report");
      if (!response.ok) throw new Error("診断レポートを取得できませんでした");
      setReport(await response.json());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  };

  const openFile = async (file: InspectedFile) => {
    if (file.children?.length || !file.detected || file.path === ".") {
      setSelectedFile(file);
      setFilePayload(null);
      setFileError("ファイルではないため内容プレビューはありません。");
      return;
    }

    setActiveView("tree");
    setSelectedFile(file);
    setFilePayload(null);
    setFileError(null);
    setFileLoading(true);
    try {
      const response = await fetch(`/api/file?path=${encodeURIComponent(file.path)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "ファイルを読み込めませんでした");
      setFilePayload(payload);
    } catch (caught) {
      setFileError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setFileLoading(false);
    }
  };

  const applyTemplate = async () => {
    setTemplateApplying(true);
    setTemplateError(null);
    setTemplateResult(null);
    try {
      const response = await fetch("/api/apply-template", { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "テンプレートを適用できませんでした");
      setTemplateResult(payload);
      await loadReport();
    } catch (caught) {
      setTemplateError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setTemplateApplying(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, []);

  const findings = useMemo(() => {
    if (!report) return [];
    return filter === "all" ? report.findings : report.findings.filter((finding) => finding.severity === filter);
  }, [filter, report]);

  if (loading) {
    return (
      <div className="center-state">
        <LoaderCircle className="spin" size={28} />
        <p>プロジェクトをスキャンしています</p>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="center-state">
        <AlertTriangle size={28} />
        <p>{error ?? "レポートを表示できません"}</p>
        <button className="primary-button" onClick={loadReport}>再試行</button>
      </div>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Sparkles size={26} />
          </div>
          <div>
            <h1>Claude Code Architect</h1>
            <p>Claude Code プロジェクト診断ツール</p>
          </div>
        </div>
        <button className="menu-toggle" onClick={() => setNavOpen((current) => !current)} aria-expanded={navOpen} aria-label="メニューを開閉">
          {navOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <nav className={`topnav ${navOpen ? "open" : ""}`} aria-label="Main">
          {views.map((view) => {
            const Icon = view.icon;
            return (
              <button
                key={view.key}
                className={activeView === view.key ? "active" : ""}
                onClick={() => {
                  setActiveView(view.key);
                  setNavOpen(false);
                }}
              >
                <Icon size={18} />{view.label}
              </button>
            );
          })}
        </nav>
        <div className={`toolbar ${navOpen ? "open" : ""}`}>
          <button className="primary-button" onClick={loadReport}>
            <RefreshCw size={17} />スキャン実行
          </button>
        </div>
      </header>

      <section className={`layout ${activeView === "tree" ? "layout-no-sidebar" : ""}`}>
        {activeView !== "tree" ? (
          <aside className="sidebar">
            <PanelTitle title="プロジェクト構成" meta={`${countFiles(report.files)} 件`} />
            <div className="tree-list">
              {report.files.map((file) => (
                <FileTree key={file.path} file={file} level={0} onSelect={openFile} selectedPath={selectedFile?.path} />
              ))}
            </div>
            <div className="legend">
              <span><i className="dot good" />検出済み</span>
              <span><i className="dot warn" />問題あり</span>
              <span><i className="dot muted" />未検出</span>
            </div>
          </aside>
        ) : null}

        <section className="dashboard">
          {activeView === "dashboard" ? (
            <DashboardView report={report} findings={findings} filter={filter} setFilter={setFilter} />
          ) : null}
          {activeView === "tree" ? (
            <TreeView
              report={report}
              selectedFile={selectedFile}
              filePayload={filePayload}
              fileLoading={fileLoading}
              fileError={fileError}
              onSelect={openFile}
            />
          ) : null}
          {activeView === "diagnostics" ? (
            <DiagnosticsView report={report} findings={findings} filter={filter} setFilter={setFilter} />
          ) : null}
          {activeView === "history" ? <HistoryView report={report} /> : null}
          {activeView === "recommendations" ? (
            <RecommendationsView
              report={report}
              onApplyTemplate={applyTemplate}
              templateApplying={templateApplying}
              templateResult={templateResult}
              templateError={templateError}
            />
          ) : null}
        </section>
      </section>
    </main>
  );
}

function PanelTitle({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="panel-title">
      <h2>{title}</h2>
      {meta ? <span>{meta}</span> : null}
    </div>
  );
}

function ScoreCard({ score }: { score: Score }) {
  return (
    <article className="score-card">
      <h3>{score.label}</h3>
      <div className="score-main">
        <strong>{score.value}</strong>
        <span>/100</span>
        <div className={`grade-ring ${score.status}`}>{score.grade}</div>
      </div>
      <p><i className={`dot ${score.status === "good" ? "good" : "warn"}`} />{score.status === "good" ? "良好" : "改善の余地あり"}</p>
    </article>
  );
}

function DashboardView({
  report,
  findings,
  filter,
  setFilter
}: {
  report: InspectionReport;
  findings: Finding[];
  filter: Finding["severity"] | "all";
  setFilter: (filter: Finding["severity"] | "all") => void;
}) {
  return (
    <>
      <PageHeading title="プロジェクト診断サマリー" report={report} />

      <div className="score-grid">
        {scoreOrder.map((key) => (
          <ScoreCard key={key} score={report.scores[key]} />
        ))}
      </div>

      <div className="content-grid">
        <FindingsPanel report={report} findings={findings} filter={filter} setFilter={setFilter} limit={8} />
        <section className="panel radar-panel">
          <PanelTitle title="構成バランス" meta="5軸レーダーチャート" />
          <Radar scores={report.scores} />
          <div className="highlights">
            <h3>ハイライト</h3>
            {buildHighlights(report).map((highlight) => (
              <p key={highlight}><CheckCircle2 size={16} />{highlight}</p>
            ))}
          </div>
        </section>
      </div>

      <HistoryPanel report={report} compact />
    </>
  );
}

function TreeView({
  report,
  selectedFile,
  filePayload,
  fileLoading,
  fileError,
  onSelect
}: {
  report: InspectionReport;
  selectedFile: InspectedFile | null;
  filePayload: FilePayload | null;
  fileLoading: boolean;
  fileError: string | null;
  onSelect: (file: InspectedFile) => void;
}) {
  return (
    <>
      <PageHeading title="構成ツリー" report={report} />
      <div className="tree-workspace">
        <section className="panel tree-browser">
          <PanelTitle title="Claude関連ファイル" meta={`${countFiles(report.files)} 件`} />
          <div className="tree-list">
            {report.files.map((file) => (
              <FileTree key={file.path} file={file} level={0} onSelect={onSelect} selectedPath={selectedFile?.path} />
            ))}
          </div>
        </section>
        <section className="panel code-panel">
          <PanelTitle title={selectedFile?.path ?? "ファイル内容"} meta={selectedFile?.kind} />
          {!selectedFile ? (
            <div className="empty-state"><Info size={20} />左のツリーからファイルを選択してください。</div>
          ) : (
            <>
              <FileGuidePanel file={selectedFile} />
              {fileLoading ? (
                <div className="empty-state"><LoaderCircle className="spin" size={20} />ファイルを読み込んでいます。</div>
              ) : fileError ? (
                <div className="empty-state"><AlertTriangle size={20} />{fileError}</div>
              ) : (
                <pre className="code-viewer"><code>{filePayload?.content ?? ""}</code></pre>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

function FileGuidePanel({ file }: { file: InspectedFile }) {
  const guide = getFileGuide(file);
  return (
    <section className="file-guide">
      <div className="file-guide-head">
        <div>
          <h3>{guide.title}</h3>
          <p>{guide.role}</p>
        </div>
        <span>{guide.gitPolicy}</span>
      </div>
      <div className="file-guide-meta">
        <strong>推奨配置</strong>
        <span>{guide.placement}</span>
      </div>
      <div className="file-guide-grid">
        <div>
          <h4>注意点</h4>
          <ul>
            {guide.cautions.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
        <div>
          <h4>書き方のベストプラクティス</h4>
          <ul>
            {guide.bestPractices.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}

function DiagnosticsView({
  report,
  findings,
  filter,
  setFilter
}: {
  report: InspectionReport;
  findings: Finding[];
  filter: Finding["severity"] | "all";
  setFilter: (filter: Finding["severity"] | "all") => void;
}) {
  return (
    <>
      <PageHeading title="診断" report={report} />
      <div className="score-grid compact-scores">
        {scoreOrder.map((key) => (
          <ScoreCard key={key} score={report.scores[key]} />
        ))}
      </div>
      <FindingsPanel report={report} findings={findings} filter={filter} setFilter={setFilter} />
    </>
  );
}

function HistoryView({ report }: { report: InspectionReport }) {
  return (
    <>
      <PageHeading title="履歴" report={report} />
      <HistoryPanel report={report} />
    </>
  );
}

function RecommendationsView({
  report,
  onApplyTemplate,
  templateApplying,
  templateResult,
  templateError
}: {
  report: InspectionReport;
  onApplyTemplate: () => void;
  templateApplying: boolean;
  templateResult: TemplateApplyResult | null;
  templateError: string | null;
}) {
  return (
    <>
      <PageHeading title="提案" report={report} />
      <div className="recommendation-grid">
        <section className="panel">
          <PanelTitle title="推奨アクション" meta={`${report.recommendations.length} 件`} />
          <RecommendationList report={report} />
        </section>
        <section className="panel">
          <PanelTitle title="推奨構成" meta="ベストプラクティス" />
          <div className="suggested-tree">
            {report.suggestedStructure.map((node) => (
              <SuggestedNode key={node.name} node={node} level={0} />
            ))}
          </div>
          <TemplateApplyButton
            onApply={onApplyTemplate}
            applying={templateApplying}
            result={templateResult}
            error={templateError}
          />
        </section>
      </div>
    </>
  );
}

function PageHeading({ title, report }: { title: string; report: InspectionReport }) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        <p>{report.projectRoot}</p>
      </div>
      <time>最終スキャン: {formatDate(report.scannedAt)}</time>
    </div>
  );
}

function FindingsPanel({
  report,
  findings,
  filter,
  setFilter,
  limit
}: {
  report: InspectionReport;
  findings: Finding[];
  filter: Finding["severity"] | "all";
  setFilter: (filter: Finding["severity"] | "all") => void;
  limit?: number;
}) {
  const visibleFindings = limit ? findings.slice(0, limit) : findings;
  return (
    <section className="panel findings-panel">
      <PanelTitle title="診断結果の概要" meta={`${report.findings.length} 件`} />
      <div className="filters">
        {(["all", "error", "warning", "info"] as const).map((item) => (
          <button key={item} className={filter === item ? "selected" : ""} onClick={() => setFilter(item)}>
            {item === "all" ? "すべて" : severityLabels[item]}
          </button>
        ))}
      </div>
      <div className="finding-list">
        {visibleFindings.length === 0 ? (
          <div className="empty-state">
            <CheckCircle2 size={22} />
            <span>この条件の診断結果はありません</span>
          </div>
        ) : (
          visibleFindings.map((finding) => <FindingRow key={finding.id} finding={finding} />)
        )}
      </div>
    </section>
  );
}

function HistoryPanel({ report, compact = false }: { report: InspectionReport; compact?: boolean }) {
  return (
    <section className="panel history-panel">
      <PanelTitle title={compact ? "最近の変更履歴" : "Claude関連ファイルの変更履歴"} meta={report.history.length ? "Git履歴" : "未検出"} />
      {report.history.length === 0 ? (
        <div className="empty-state"><Info size={20} />Claude関連ファイルのGit履歴はまだ見つかりません。</div>
      ) : (
        <div className="history-list">
          {report.history.slice(0, compact ? 6 : undefined).map((event, index) => (
            <div className="history-row" key={`${event.date}-${event.path}-${index}`}>
              <span>{event.date}</span>
              <strong className={`tag ${event.type}`}>{event.type}</strong>
              <p>{event.summary}</p>
              <small>{event.author ?? "unknown"}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function RecommendationList({ report }: { report: InspectionReport }) {
  return (
    <div className="action-list">
      {report.recommendations.length === 0 ? (
        <div className="empty-state"><CheckCircle2 size={18} />優先対応はありません。</div>
      ) : (
        report.recommendations.map((item) => (
          <div className="action-item" key={`${item.priority}-${item.title}`}>
            <b>{item.priority}</b>
            <div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </div>
            <button>{item.actionLabel}</button>
          </div>
        ))
      )}
    </div>
  );
}

function TemplateApplyButton({
  onApply,
  applying,
  result,
  error
}: {
  onApply: () => void;
  applying: boolean;
  result: TemplateApplyResult | null;
  error: string | null;
}) {
  return (
    <div className="template-apply">
      <button className="wide-button" onClick={onApply} disabled={applying}>
        {applying ? "適用中..." : "このテンプレートを適用"}
      </button>
      {result ? (
        <p className="template-status success">
          {result.created.length}件を作成、{result.skipped.length}件を保持しました
        </p>
      ) : null}
      {error ? <p className="template-status error">{error}</p> : null}
    </div>
  );
}

function FileTree({
  file,
  level,
  onSelect,
  selectedPath
}: {
  file: InspectedFile;
  level: number;
  onSelect?: (file: InspectedFile) => void;
  selectedPath?: string;
}) {
  const hasChildren = Boolean(file.children?.length);
  const icon = hasChildren ? <FolderOpen size={17} /> : file.kind === "other" ? <Folder size={17} /> : <FileText size={17} />;
  return (
    <div>
      <button className={`tree-row ${selectedPath === file.path ? "selected" : ""}`} style={{ paddingLeft: `${level * 18 + 6}px` }} onClick={() => onSelect?.(file)}>
        {hasChildren ? <ChevronRight className="chevron" size={14} /> : <span className="chevron-spacer" />}
        {icon}
        <div>
          <strong>{file.name}</strong>
          <span>{file.role}</span>
        </div>
        <i className={`dot ${file.detected ? "good" : "muted"}`} />
      </button>
      {file.children?.map((child) => <FileTree key={child.path} file={child} level={level + 1} onSelect={onSelect} selectedPath={selectedPath} />)}
    </div>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const Icon = finding.severity === "error" || finding.severity === "warning" ? AlertTriangle : Info;
  return (
    <article className={`finding-row ${finding.severity}`}>
      <Icon size={20} />
      <div>
        <h3>{finding.title}</h3>
        <p>{finding.description}</p>
        {finding.path ? <small>{finding.path}</small> : null}
      </div>
      <span>{severityLabels[finding.severity]}</span>
    </article>
  );
}

function Radar({ scores }: { scores: InspectionReport["scores"] }) {
  const keys: ScoreKey[] = ["harness", "context", "security", "documentation", "team"];
  const labels = keys.map((key) => scores[key].label.replace("設計", ""));
  const center = 130;
  const radius = 86;
  const points = keys.map((key, index) => {
    const angle = (Math.PI * 2 * index) / keys.length - Math.PI / 2;
    const valueRadius = radius * (scores[key].value / 100);
    return `${center + Math.cos(angle) * valueRadius},${center + Math.sin(angle) * valueRadius}`;
  });

  return (
    <svg className="radar" viewBox="0 0 260 260" role="img" aria-label="構成バランス">
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon key={scale} points={keys.map((_, index) => polygonPoint(index, keys.length, center, radius * scale)).join(" ")} />
      ))}
      {keys.map((_, index) => {
        const [x, y] = polygonPoint(index, keys.length, center, radius).split(",").map(Number);
        return <line key={index} x1={center} y1={center} x2={x} y2={y} />;
      })}
      <polygon className="radar-fill" points={points.join(" ")} />
      <polyline className="radar-line" points={`${points.join(" ")} ${points[0]}`} />
      {keys.map((_, index) => {
        const [x, y] = polygonPoint(index, keys.length, center, radius + 24).split(",").map(Number);
        return <text key={labels[index]} x={x} y={y}>{labels[index]}</text>;
      })}
    </svg>
  );
}

function polygonPoint(index: number, total: number, center: number, radius: number): string {
  const angle = (Math.PI * 2 * index) / total - Math.PI / 2;
  return `${center + Math.cos(angle) * radius},${center + Math.sin(angle) * radius}`;
}

function SuggestedNode({ node, level }: { node: SuggestedStructureNode; level: number }) {
  return (
    <div>
      <div className="suggested-row" style={{ paddingLeft: `${level * 18}px` }}>
        {node.kind === "directory" ? <Folder size={16} /> : <FileText size={16} />}
        <span>{node.name}</span>
        <i className={node.status}>{node.status === "present" ? "検出" : node.status === "missing" ? "不足" : "推奨"}</i>
      </div>
      {node.children?.map((child) => <SuggestedNode key={`${node.name}-${child.name}`} node={child} level={level + 1} />)}
    </div>
  );
}

function getFileGuide(file: InspectedFile): FileGuide {
  const gitPolicyLabels: Record<InspectedFile["gitPolicy"], string> = {
    track: "git管理推奨",
    ignore: "gitignore推奨",
    review: "レビュー対象",
    unknown: "要確認"
  };

  if (file.path === "CLAUDE.md" || file.kind === "root") {
    return {
      title: "CLAUDE.md の役割",
      role: "Claude Codeが最初に読むプロジェクトガイドです。概要、制約、検証方法、作業ルールを短く明確に伝えます。",
      placement: "プロジェクトルートの CLAUDE.md",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "長くなりすぎると重要な指示が埋もれ、コンテキスト効率が落ちます。",
        "古いコマンドや矛盾した禁止事項を残すと、エージェントの判断が不安定になります。",
        "秘密情報や個人環境に依存する内容は書かないでください。"
      ],
      bestPractices: [
        "プロジェクト概要、主要コマンド、テスト方法、禁止事項を見出しで分けます。",
        "詳細な設計資料は docs/ai 配下へ分割し、@import で参照します。",
        "破壊的操作、外部通信、秘密情報、承認が必要な作業を明文化します。"
      ]
    };
  }

  if (file.kind === "settings") {
    return {
      title: "settings.json の役割",
      role: "チームで共有するClaude Code設定です。権限、許可コマンド、MCPなどの共有前提を定義します。",
      placement: ".claude/settings.json",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "個人環境のパスや秘密情報を含めないでください。",
        "許可コマンドを広くしすぎると、安全設計が弱くなります。",
        "JSON構文エラーがあると設定全体を読めない可能性があります。"
      ],
      bestPractices: [
        "共有してよい最小限の権限だけを定義します。",
        "危険操作は許可せず、必要な場合は明示的承認フローにします。",
        "設定変更はレビュー対象として扱い、理由をPRやdocsに残します。"
      ]
    };
  }

  if (file.kind === "local-settings") {
    return {
      title: "settings.local.json の役割",
      role: "個人のローカル環境だけで使う設定です。チーム共有設定とは分離して扱います。",
      placement: ".claude/settings.local.json",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "git管理すると個人設定や秘密情報が混入する恐れがあります。",
        "APIキー、トークン、パスワードは保存しないでください。",
        "共有すべき設定をここに置くとチームで再現できません。"
      ],
      bestPractices: [
        ".gitignore に .claude/settings.local.json を追加します。",
        "秘密情報は環境変数やシークレット管理へ逃がします。",
        "共有化したい設定は settings.json へ移し、レビューします。"
      ]
    };
  }

  if (file.kind === "command") {
    return {
      title: "commands の役割",
      role: "繰り返し使う作業手順やワークフローをカスタムコマンドとして定義します。",
      placement: ".claude/commands/**/*.md",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "rm -rf、git reset --hard、sudo、curl | sh などの危険操作を直接書かないでください。",
        "曖昧な手順は実行者ごとに結果が変わります。",
        "対象範囲や完了条件がないコマンドはレビューしづらくなります。"
      ],
      bestPractices: [
        "目的、入力、手順、確認方法、出力形式を短く分けます。",
        "危険操作が必要な場合は承認確認と安全な代替案を明記します。",
        "テストやlintなど、完了前に実行する検証を必ず含めます。"
      ]
    };
  }

  if (file.kind === "agent") {
    return {
      title: "agents の役割",
      role: "特定の専門性や責務を持つサブエージェントの使いどころを定義します。",
      placement: ".claude/agents/**/*.md",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "責務が広すぎると通常のエージェントとの差がなくなります。",
        "入力、成果物、避けるべき作業がないと委譲判断が曖昧になります。",
        "複数エージェント間で責務が重複しすぎないようにします。"
      ],
      bestPractices: [
        "使うべき場面、期待する成果物、参照すべきファイルを明記します。",
        "レビュー、調査、実装など責務を狭く設計します。",
        "制約、禁止事項、品質基準を箇条書きで示します。"
      ]
    };
  }

  if (file.kind === "skill") {
    return {
      title: "SKILL.md の役割",
      role: "再利用可能な知識、手順、ドメイン固有ルールをスキルとしてパッケージ化します。",
      placement: ".claude/skills/<skill-name>/SKILL.md",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "一つのスキルに複数領域を詰め込むと再利用しづらくなります。",
        "トリガー条件が曖昧だと必要な場面で使われません。",
        "巨大な参照資料を無条件に読ませるとコンテキストを浪費します。"
      ],
      bestPractices: [
        "いつ使うか、何を読むか、どの手順に従うかを明確にします。",
        "関連資料は必要時だけ読むように分割します。",
        "成果物の品質基準や検証手順を含めます。"
      ]
    };
  }

  if (file.kind === "hook") {
    return {
      title: "hooks の役割",
      role: "ツール実行前後や停止時に、自動チェックや安全ガードを差し込む仕組みです。",
      placement: ".claude/hooks/**/*",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "副作用の強い処理や長時間処理を入れると開発体験が悪化します。",
        "失敗時のメッセージが不明瞭だと原因調査が難しくなります。",
        "秘密情報をログに出力しないでください。"
      ],
      bestPractices: [
        "軽量で決定的なチェックに限定します。",
        "なぜ止めたのか、次に何をすべきかを出力します。",
        "pre-tool-use、post-tool-use、stopなど目的別に分けます。"
      ]
    };
  }

  if (file.kind === "mcp") {
    return {
      title: "mcp.json の役割",
      role: "プロジェクトで利用するMCPサーバー接続を定義します。",
      placement: ".claude/mcp.json",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "認証情報や個人トークンを直接書かないでください。",
        "外部サービス接続はチームで利用可否をレビューしてください。",
        "不要なサーバーを残すと権限面と保守面のリスクになります。"
      ],
      bestPractices: [
        "必要なMCPだけを最小構成で定義します。",
        "認証は環境変数や安全な資格情報管理へ分離します。",
        "用途と導入理由を docs/ai や decisions に残します。"
      ]
    };
  }

  if (file.kind === "doc") {
    return {
      title: "AI補助ドキュメントの役割",
      role: "CLAUDE.mdを肥大化させず、設計背景、開発ルール、テスト、意思決定を分割して保持します。",
      placement: "docs/ai/** または docs/decisions.md",
      gitPolicy: gitPolicyLabels[file.gitPolicy],
      cautions: [
        "CLAUDE.mdから参照されない重要資料は見落とされやすくなります。",
        "古い意思決定や廃止済みルールを残すと診断精度が下がります。",
        "開発者向け説明とエージェント向け指示を混ぜすぎないようにします。"
      ],
      bestPractices: [
        "project-overview、development-rules、testing、decisionsのように役割で分けます。",
        "CLAUDE.mdから@importで必要な資料だけ参照します。",
        "変更理由や運用ルールを短く追記し、履歴を追えるようにします。"
      ]
    };
  }

  return {
    title: `${file.name} の役割`,
    role: file.role || "Claude Code運用に関連するファイルまたはディレクトリです。",
    placement: file.path,
    gitPolicy: gitPolicyLabels[file.gitPolicy],
    cautions: [
      "役割が不明なファイルはチームで扱いが揺れやすくなります。",
      "個人設定、秘密情報、古い運用ルールを混在させないでください。"
    ],
    bestPractices: [
      "このファイルが何のためにあるかを短く説明できる状態にします。",
      "共有すべきものとローカル専用のものを分離します。",
      "レビュー対象にするか、gitignore対象にするかを明確にします。"
    ]
  };
}

function countFiles(files: InspectedFile[]): number {
  return files.reduce((total, file) => total + 1 + countFiles(file.children ?? []), 0);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function buildHighlights(report: InspectionReport): string[] {
  const goodScores = scoreOrder.filter((key) => key !== "overall" && report.scores[key].value >= 80);
  const highlights = goodScores.slice(0, 3).map((key) => `${report.scores[key].label}が良好に構成されています`);
  if (report.findings.every((finding) => finding.severity !== "error")) {
    highlights.push("重大なセキュリティ問題は検出されませんでした");
  }
  return highlights.length ? highlights : ["優先度の高い改善点があります"];
}
