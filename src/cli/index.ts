#!/usr/bin/env node
import path from "node:path";
import { inspectProject } from "../core/scanner.js";
import { startServer } from "../server/server.js";

interface CliOptions {
  port: number;
  target: string;
  json: boolean;
  ci: boolean;
  help: boolean;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const projectRoot = path.resolve(options.target);
  if (options.json || options.ci) {
    const report = await inspectProject({ projectRoot });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (options.ci && (report.findings.some((finding) => finding.severity === "error") || report.scores.overall.value < 70)) {
      process.exitCode = 1;
    }
    return;
  }

  const server = await startServer({ projectRoot, port: options.port });
  process.stdout.write(`Claude Code Architect is running at ${server.url}\n`);
  process.stdout.write(`Inspecting: ${projectRoot}\n`);
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    port: 3333,
    target: process.cwd(),
    json: false,
    ci: false,
    help: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--ci") options.ci = true;
    else if (arg === "--port") options.port = Number(args[++index] ?? options.port);
    else if (arg.startsWith("--port=")) options.port = Number(arg.slice("--port=".length));
    else if (arg === "--target") options.target = args[++index] ?? options.target;
    else if (arg.startsWith("--target=")) options.target = arg.slice("--target=".length);
  }

  if (!Number.isInteger(options.port) || options.port <= 0) {
    throw new Error("--port must be a positive integer");
  }

  return options;
}

function printHelp(): void {
  process.stdout.write(`Claude Project Inspector

Usage:
  claude-project-inspector [--port 3333] [--target <path>]
  claude-project-inspector --json [--target <path>]
  claude-project-inspector --ci [--target <path>]

Options:
  --port <port>     Local server port. Defaults to 3333.
  --target <path>   Project root to inspect. Defaults to the current directory.
  --json            Print the inspection report as JSON.
  --ci              Print JSON and exit non-zero on errors or low overall score.
`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
