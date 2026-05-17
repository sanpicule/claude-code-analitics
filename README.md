# Claude Project Inspector

Claude Project Inspector is an OSS-oriented local diagnostics tool for Claude Code project configuration.

It scans `CLAUDE.md`, `.claude/`, custom commands, agents, skills, hooks, MCP settings, local settings, related AI docs, and Git history. The CLI can print JSON for automation or start a local GUI called **Claude Code Architect**.

## Usage

```bash
npx claude-project-inspector
npx claude-project-inspector --port 3333
npx claude-project-inspector --target /path/to/project
npx claude-project-inspector --json
npx claude-project-inspector --ci
```

## MVP Features

- Claude-related file tree detection
- Rule-based diagnostics and scoring
- Local dashboard inspired by Claude Code Architect
- JSON report export
- CI mode with non-zero exit on errors or low overall score
- Simple Git history extraction for Claude-related files
- Extensible analyzer provider boundary for future LLM diagnostics

## Scanned Paths

- `CLAUDE.md`
- `.claude/settings.json`
- `.claude/settings.local.json`
- `.claude/commands/**/*.md`
- `.claude/agents/**/*.md`
- `.claude/skills/**/SKILL.md`
- `.claude/hooks/**/*`
- `.claude/mcp.json`
- `docs/ai/**`
- `docs/decisions.md`

## Development

```bash
npm install
npm test
npm run build
node dist/cli/index.js --json --target tests/fixtures/good
```

## JSON Report Shape

The CLI and GUI share the same report object:

- `projectRoot`
- `scannedAt`
- `files`
- `scores`
- `findings`
- `recommendations`
- `history`
- `suggestedStructure`

## Roadmap

- Markdown and PDF reports
- GitHub Actions first-class integration
- Configurable rule packs
- LLM-assisted natural-language diagnosis
- Saved project templates and remediation snippets
