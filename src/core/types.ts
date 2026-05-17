export type Severity = "error" | "warning" | "info" | "success";

export type ScoreKey =
  | "overall"
  | "harness"
  | "context"
  | "security"
  | "team"
  | "documentation";

export interface Score {
  key: ScoreKey;
  label: string;
  value: number;
  grade: string;
  status: "good" | "attention" | "poor";
}

export interface InspectedFile {
  path: string;
  name: string;
  kind:
    | "root"
    | "settings"
    | "local-settings"
    | "command"
    | "agent"
    | "skill"
    | "hook"
    | "mcp"
    | "doc"
    | "other";
  role: string;
  detected: boolean;
  gitPolicy: "track" | "ignore" | "review" | "unknown";
  sizeBytes?: number;
  summary?: string;
  children?: InspectedFile[];
}

export interface Finding {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  category: ScoreKey;
  path?: string;
  recommendation: string;
}

export interface Recommendation {
  title: string;
  description: string;
  priority: number;
  actionLabel: string;
}

export interface HistoryEvent {
  date: string;
  type: "add" | "update" | "delete" | "scan";
  path: string;
  author?: string;
  summary: string;
}

export interface SuggestedStructureNode {
  name: string;
  kind: "file" | "directory";
  status: "present" | "missing" | "recommended";
  children?: SuggestedStructureNode[];
}

export interface InspectionReport {
  projectRoot: string;
  scannedAt: string;
  files: InspectedFile[];
  scores: Record<ScoreKey, Score>;
  findings: Finding[];
  recommendations: Recommendation[];
  history: HistoryEvent[];
  suggestedStructure: SuggestedStructureNode[];
}

export interface AnalyzerProvider {
  name: string;
  analyze(report: InspectionReport): Promise<InspectionReport> | InspectionReport;
}
