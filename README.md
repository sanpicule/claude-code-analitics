# Claude Project Inspector

Claude Project Inspector は、あなたのプロジェクトにある Claude Code 向け設定をローカルGUIで可視化・診断するツールです。

`CLAUDE.md`、`.claude/`、カスタムコマンド、エージェント、スキル、hooks、MCP設定、AI向けドキュメントなどをまとめて確認し、設定の不足やリスク、改善案をスコア付きで確認できます。

## できること

- Claude関連ファイルをツリーで確認
- `CLAUDE.md` や `.claude/commands/*.md` などの内容を画面上で閲覧
- 各ファイルの役割、注意点、書き方のベストプラクティスを確認
- ハーネス設計、コンテキスト設計、セキュリティ、チーム運用、ドキュメント品質をスコア化
- 危険なコマンド、壊れた `@import`、ローカル設定のgitignore漏れなどを検出
- 推奨ディレクトリ構成を確認
- 不足しているClaude設定テンプレートを対象プロジェクトへ適用

## インストールせずに使う

### npm公開前にGitHubから使う

現在このパッケージをnpm registryへ公開していない場合、次のようにGitHubリポジトリを指定して実行してください。

```bash
npx git+ssh://git@github.com/sanpicule/claude-code-analitics.git
```

HTTPSで取得したい場合:

```bash
npx github:sanpicule/claude-code-analitics
```

ポートを変えたい場合:

```bash
npx git+ssh://git@github.com/sanpicule/claude-code-analitics.git --port 3334
```

別の場所にあるプロジェクトを診断したい場合:

```bash
npx git+ssh://git@github.com/sanpicule/claude-code-analitics.git --target /path/to/your/project
```

### npm公開後に使う

診断したいプロジェクトのルートで実行します。

```bash
npx claude-project-inspector
```

ブラウザでローカル画面が開きます。開かない場合は、表示されたURLを手動で開いてください。

```text
http://127.0.0.1:3333/
```

npm registryに公開していない状態で `npx claude-project-inspector` を実行すると、`404 Not Found` になります。その場合は上のGitHub指定のコマンドを使ってください。

ポートを変えたい場合:

```bash
npx claude-project-inspector --port 3334
```

別の場所にあるプロジェクトを診断したい場合:

```bash
npx claude-project-inspector --target /path/to/your/project
```

## 開発依存として追加する

チームで同じコマンドを使いたい場合は、対象プロジェクトにdev dependencyとして追加できます。

GitHubから追加する場合:

```bash
npm install -D git+ssh://git@github.com/sanpicule/claude-code-analitics.git
npx claude-project-inspector
```

npm公開後に追加する場合:

```bash
npm install -D claude-project-inspector
npx claude-project-inspector
```

`package.json` にスクリプトを追加しておくと便利です。

```json
{
  "scripts": {
    "claude:inspect": "claude-project-inspector",
    "claude:inspect:ci": "claude-project-inspector --ci"
  }
}
```

## 画面の見方

### ダッシュボード

プロジェクト全体の診断サマリーを確認できます。

- 総合スコア
- ハーネス設計
- コンテキスト設計
- セキュリティ
- チーム運用
- ドキュメント品質
- 診断結果の概要
- 構成バランス
- Git履歴

### 構成ツリー

Claude関連ファイルをツリー表示します。ファイルをクリックすると、右側に以下が表示されます。

- ファイルの役割
- 推奨配置
- git管理方針
- 注意点
- 書き方のベストプラクティス
- 実際のファイル内容

### 診断

検出された問題や改善点を一覧で確認できます。重大度ごとに絞り込みできます。

### 履歴

Git履歴から、Claude関連ファイルの追加・更新履歴を確認できます。

### 提案

現在の構成に対する推奨アクションと、推奨ディレクトリ構成を確認できます。

`このテンプレートを適用` を押すと、不足しているClaude設定ファイルやディレクトリを対象プロジェクトに作成します。既存ファイルは上書きしません。

## 診断対象

主に以下のファイルやディレクトリを確認します。

```text
CLAUDE.md
.claude/
  settings.json
  settings.local.json
  mcp.json
  commands/
  agents/
  skills/
  hooks/
docs/
  ai/
  decisions.md
```

具体的には以下を検出・解析します。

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

## チェックされる内容

例として、以下のような観点を診断します。

- `CLAUDE.md` が存在するか
- `CLAUDE.md` にテスト方法、禁止事項、開発ルールが書かれているか
- `@import` の参照先が存在するか
- `.claude/settings.local.json` が `.gitignore` 対象になっているか
- ローカル設定に秘密情報らしきキーが含まれていないか
- カスタムコマンドに危険な操作が含まれていないか
- エージェントの役割説明が十分か
- スキルが `SKILL.md` として整理されているか
- hooks による安全ガードや自動チェックがあるか
- AI向けドキュメントが整理されているか

## JSONで確認する

GUIを開かずに、診断結果をJSONで出力できます。

```bash
npx claude-project-inspector --json
```

別プロジェクトを指定する場合:

```bash
npx claude-project-inspector --json --target /path/to/your/project
```

出力には主に以下が含まれます。

- `projectRoot`
- `scannedAt`
- `files`
- `scores`
- `findings`
- `recommendations`
- `history`
- `suggestedStructure`

## CIで使う

CI用には `--ci` を使います。

```bash
npx claude-project-inspector --ci
```

重大な問題がある場合、または総合スコアが低い場合は非ゼロ終了します。

GitHub Actionsで使う例:

```yaml
name: Claude Project Inspector

on:
  pull_request:
  push:
    branches: [main]

jobs:
  inspect:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npx claude-project-inspector --ci
```

## 推奨構成

このツールでは、Claude Codeをチームで安全に使いやすくするため、以下のような構成を推奨しています。

```text
.claude/
  settings.json
  settings.local.json
  mcp.json
  commands/
    plan.md
  agents/
    code-reviewer.md
  skills/
    project-conventions/
      SKILL.md
  hooks/
    pre-tool-use.sh
CLAUDE.md
docs/
  ai/
    project-overview.md
    development-rules.md
    testing.md
  decisions.md
```

## テンプレート適用時の注意

`このテンプレートを適用` は、不足しているファイルだけを作成します。

- 既存ファイルは上書きしません
- `.claude/settings.local.json` を `.gitignore` に追加します
- 作成後は内容をプロジェクトに合わせて編集してください
- 生成された設定は必ずレビューしてください

## よくある使い方

### まず現在の状態を見たい

```bash
npx claude-project-inspector
```

### チーム導入前に設定品質を確認したい

```bash
npx claude-project-inspector --target /path/to/team/project
```

### PRでClaude設定の問題を検出したい

```bash
npx claude-project-inspector --ci
```

### 診断結果を別ツールで扱いたい

```bash
npx claude-project-inspector --json > claude-inspection-report.json
```

## トラブルシューティング

### ポートが競合して起動できない

デフォルトでは `127.0.0.1:3333` でGUIサーバーを起動します。すでに別のプロセスが `3333` を使っている場合は、次のようなエラーになることがあります。

```text
listen EADDRINUSE: address already in use 127.0.0.1:3333
```

まず、別のポートで起動できるなら `--port` を指定するのが安全です。

```bash
npx claude-project-inspector --port 3334
```

既存の `3333` 番プロセスを停止したい場合は、macOS / Linux では以下で確認できます。

```bash
lsof -ti tcp:3333
```

表示されたPIDを指定して停止します。

```bash
kill <PID>
```

複数表示された場合:

```bash
kill <PID1> <PID2>
```

停止できない場合だけ、最後の手段として強制終了します。

```bash
kill -9 <PID>
```

コマンドを一行で実行する場合:

```bash
kill $(lsof -ti tcp:3333)
```

Windows PowerShell の場合は、以下でPIDを確認できます。

```powershell
Get-NetTCPConnection -LocalPort 3333 | Select-Object -ExpandProperty OwningProcess
```

停止する場合:

```powershell
Stop-Process -Id <PID>
```

## 注意事項

- このツールはローカルで対象プロジェクトを読み取ります
- GUIは `127.0.0.1` で起動します
- 診断はルールベースです
- セキュリティ検出は補助的なものです。秘密情報や権限設定は必ず人間がレビューしてください
- `settings.local.json` などのローカル専用設定は、原則としてGit管理しないことを推奨します
