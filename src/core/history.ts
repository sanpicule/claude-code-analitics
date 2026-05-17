import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import type { HistoryEvent } from "./types.js";
import { pathExists } from "./file-utils.js";

const execFileAsync = promisify(execFile);
const claudePathPattern = /^(CLAUDE\.md|\.claude\/|docs\/ai\/|docs\/decisions\.md)/;

export async function readHistory(projectRoot: string): Promise<HistoryEvent[]> {
  try {
    if (!(await pathExists(path.join(projectRoot, ".git")))) {
      return [];
    }
    const { stdout } = await execFileAsync(
      "git",
      ["log", "--date=short", "--pretty=format:commit%x09%ad%x09%an", "--name-status", "--", "CLAUDE.md", ".claude", "docs/ai", "docs/decisions.md"],
      { cwd: projectRoot, maxBuffer: 1024 * 512, timeout: 2000 }
    );
    return parseGitLog(stdout);
  } catch {
    return [];
  }
}

export function parseGitLog(log: string): HistoryEvent[] {
  const events: HistoryEvent[] = [];
  let date = "";
  let author = "";

  for (const line of log.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line.startsWith("commit\t")) {
      const [, commitDate, commitAuthor] = line.split("\t");
      date = commitDate;
      author = commitAuthor;
      continue;
    }

    const [status, filePath] = line.split(/\t+/);
    if (!filePath || !claudePathPattern.test(filePath)) continue;
    const type = status.startsWith("A") ? "add" : status.startsWith("D") ? "delete" : "update";
    events.push({
      date,
      author,
      type,
      path: filePath,
      summary: `${filePath} を${type === "add" ? "追加" : type === "delete" ? "削除" : "更新"}`
    });
  }

  return events.slice(0, 12);
}
