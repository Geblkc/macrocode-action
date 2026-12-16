<div align="center">
  <h1>MacroCode Review</h1>
  <p><strong>AI pull request review with your own model and key — no server, no telemetry.</strong></p>
  <p>
    <a href="https://github.com/Geblkc/macrocode-action/actions/workflows/ci.yml"><img src="https://github.com/Geblkc/macrocode-action/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/Geblkc/macrocode-action/actions/workflows/codeql.yml"><img src="https://github.com/Geblkc/macrocode-action/actions/workflows/codeql.yml/badge.svg" alt="CodeQL" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--2.0--only-blue.svg" alt="License: GPL-2.0-only" /></a>
    <a href="https://github.com/marketplace/actions/macrocode-review"><img src="https://img.shields.io/badge/GitHub%20Marketplace-MacroCode%20Review-00E676.svg" alt="GitHub Marketplace" /></a>
  </p>
</div>

MacroCode Review reads a pull request diff, asks the model **you** chose (with the API key **you** own) for concrete problems, and posts them as an inline review. There is no MacroCode server in the middle: the only network calls are to the provider you configure and to the GitHub API.

- **9 providers, any model** — Anthropic, OpenAI, OpenRouter, DeepSeek, xAI, Gemini and any OpenAI-compatible endpoint.
- **Findings, not noise** — only issues attached to a line that actually changed; formatting and style nits are filtered out.
- **Safe by construction** — the action never checks out or executes pull request code.
- **Predictable cost** — file, diff, token and finding budgets; token usage reported per run.
- **No runtime dependencies** — the bundled action is a single, auditable 45 KB file.

## Quick start

1. Add your provider key as a repository secret, for example `ANTHROPIC_API_KEY`.
2. Create `.github/workflows/review.yml`:

```yaml
name: review

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

jobs:
  macrocode:
    runs-on: ubuntu-latest
    steps:
      - uses: Geblkc/macrocode-action@v1
        with:
          api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          provider: anthropic
          model: claude-sonnet-4-5
```

That is the whole setup. No checkout step is required: the action reads the diff through the GitHub API.

### What a run looks like

```
MacroCode Review: acme/web#482
Pull request "Cache invalidation for team scopes" by octocat (9f2c1ab)
Changed files: 7; reviewing 6; skipped 1; diff 84 KiB.
::warning title=medium: Cache key ignores the tenant,file=src/cache.ts,line=88::...
Posted review: https://github.com/acme/web/pull/482#pullrequestreview-123456
```

The review body lists every finding in a table and links each one to its line. Findings include a concrete `suggestion` block when the model can express the fix as a replacement for that line.

## Inputs

| Input                | Default                                     | Description                                                                                           |
| -------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `api-key`            | —                                           | **Required.** Provider API key. Always pass it from a secret.                                         |
| `provider`           | `anthropic`                                 | `anthropic`, `openai`, `openrouter`, `deepseek`, `xai`, `gemini` or `custom`.                         |
| `model`              | provider default                            | Model id. See the provider table below.                                                               |
| `base-url`           | provider default                            | OpenAI-compatible endpoint. Required for `custom`.                                                    |
| `github-token`       | `${{ github.token }}`                       | Token used to read the pull request and post the review.                                              |
| `fail-on`            | `high`                                      | Fail the job at this severity or higher: `none`, `low`, `medium`, `high`, `critical`.                 |
| `severity-threshold` | `low`                                       | Lowest severity to report.                                                                            |
| `comment-mode`       | `review`                                    | `review` (inline review), `comment` (single comment), `annotations` (job annotations only) or `none`. |
| `review-language`    | `English`                                   | Language for finding titles and bodies.                                                               |
| `paths`              | all files                                   | Comma or newline separated include globs.                                                             |
| `ignore`             | lockfiles, `dist`, `vendor`, `node_modules` | Comma or newline separated exclude globs.                                                             |
| `max-findings`       | `25`                                        | Hard cap on reported findings.                                                                        |
| `max-files`          | `50`                                        | Hard cap on reviewed files.                                                                           |
| `max-diff-kb`        | `300`                                       | Hard cap on the diff size sent to the provider.                                                       |
| `skip-if-reviewed`   | `true`                                      | Skip when the exact head commit already has a review from this action.                                |
| `dry-run`            | `false`                                     | Run everything, publish nothing.                                                                      |

## Outputs

| Output         | Description                                      |
| -------------- | ------------------------------------------------ |
| `findings`     | Number of validated findings.                    |
| `blocking`     | `true` when the `fail-on` threshold was reached. |
| `review-url`   | URL of the posted review or comment.             |
| `usage-tokens` | Input + output tokens reported by the provider.  |
| `skipped`      | Reason the run was skipped, when it was.         |

Use outputs to build your own gates:

```yaml
- id: review
  uses: Geblkc/macrocode-action@v1
  with:
    api-key: ${{ secrets.OPENROUTER_API_KEY }}
    provider: openrouter
    fail-on: none
- if: steps.review.outputs.findings != '0'
  run: echo "Review produced ${{ steps.review.outputs.findings }} findings"
```

## Providers and models

| `provider`   | Endpoint                                   | Default model                 |
| ------------ | ------------------------------------------ | ----------------------------- |
| `anthropic`  | `api.anthropic.com`                        | `claude-sonnet-4-5`           |
| `openai`     | `api.openai.com/v1`                        | `gpt-5`                       |
| `openrouter` | `openrouter.ai/api/v1`                     | `anthropic/claude-sonnet-4.5` |
| `deepseek`   | `api.deepseek.com/v1`                      | `deepseek-chat`               |
| `xai`        | `api.x.ai/v1`                              | `grok-4`                      |
| `gemini`     | `generativelanguage.googleapis.com/v1beta` | `gemini-2.5-pro`              |
| `custom`     | your `base-url`                            | required                      |

Defaults are a starting point, not a compatibility promise: model ids change. Pin a model you have verified. Any OpenAI-compatible gateway (LiteLLM, vLLM, Ollama behind a proxy, Azure OpenAI-compatible endpoints) works with `provider: custom`.

## Permissions and fork pull requests

The action needs `contents: read` and `pull-requests: write` for inline reviews. `pull-requests: write` is not available to workflows triggered by a pull request from a fork, because GitHub gives fork PRs a read-only token.

Two supported ways to handle forks:

**Option A — annotations only (no extra permissions).**

```yaml
permissions:
  contents: read
  pull-requests: write
```

```yaml
- uses: Geblkc/macrocode-action@v1
  with:
    api-key: ${{ secrets.ANTHROPIC_API_KEY }}
    comment-mode: annotations
```

Findings appear as workflow annotations and in the job summary. Nothing is posted to the PR.

**Option B — `pull_request_target`.**

```yaml
on:
  pull_request_target:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

jobs:
  macrocode:
    runs-on: ubuntu-latest
    steps:
      - uses: Geblkc/macrocode-action@v1
        with:
          api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          comment-mode: review
```

This is safer than a typical `pull_request_target` workflow **because MacroCode Review never checks out the pull request and never executes its code** — it only reads the diff through the GitHub API. Do not add a checkout of the PR head to that job.

If you use `pull_request` and the token is read-only, the action posts nothing and tells you so in the log instead of failing.

## How it works

1. **Read the PR** through the GitHub REST API (metadata, changed files, diff hunks).
2. **Filter** by `paths`/`ignore`, drop deleted and binary files, then apply `max-files` and `max-diff-kb`.
3. **Batch** the diff into groups that fit one request; large diffs are split, not silently truncated.
4. **Ask your model** for a single JSON object with `file`, `line`, `side`, `severity`, `title`, `body` and an optional `suggestion`.
5. **Validate every finding** against the diff: the file must exist, the line must be visible on the chosen side. Invalid findings are dropped before GitHub can reject them.
6. **Publish** one atomic review with inline comments (or a single comment, or annotations), plus a job summary.
7. **Repeat runs** on the same commit are skipped via a marker in the review body; a new push gets a new review.

The diff is the only code context the model sees, which keeps prompts small and behavior predictable. There are no tools, no shell and no file reads.

## Cost and limits

Every run prints the diff size, file counts and token usage, and writes them to the job summary. Four independent budgets bound the cost:

- `max-files` — number of files considered.
- `max-diff-kb` — total diff text sent.
- `max-findings` — findings accepted.
- 4096 output tokens per batch (fixed).

A typical 5–10 file pull request costs a few thousand input tokens. If your provider supports prompt caching, the stable system prompt is a natural cache target, but the action does not currently set cache breakpoints.

## Security and privacy

- **Your key stays in the runner.** It is read from the input, masked with `::add-mask::`, and sent only to the configured provider.
- **No MacroCode infrastructure.** There is no telemetry, no analytics and no proxy: the runner talks to the provider and `api.github.com` directly.
- **Untrusted diff.** The diff is clearly delimited and the system prompt tells the model to treat it as data. There are no tools to hijack; the worst case is a bad review comment.
- **GitHub token scope.** Pass a token with `pull-requests: write` and nothing more.
- **No PR code execution.** No `actions/checkout`, no `npm install`, no scripts from the pull request.

See [SECURITY.md](SECURITY.md) for the threat model and how to report a vulnerability, and [docs/PRIVACY.md](docs/PRIVACY.md) for the data-flow summary.

## Troubleshooting

| Symptom                                       | Cause and fix                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `401` from GitHub                             | `github-token` is empty. The default `${{ github.token }}` is fine on `pull_request`; pass a token explicitly for other events. |
| `422` when posting                            | GitHub rejected an inline position. The action falls back to a single comment automatically; the log keeps the original error.  |
| `Every review request failed`                 | Bad key, unknown model or an unreachable `base-url`. The first provider error is included in the message.                       |
| `Event "..." does not include a pull request` | The workflow must run on `pull_request`, `pull_request_target` or an equivalent event.                                          |
| No findings                                   | Try a larger model, lower `severity-threshold`, or check that `ignore` is not hiding the changed files.                         |
| `403` from GitHub                             | The workflow lacks `pull-requests: write`, usually because the PR comes from a fork. See the fork section.                      |

## Development

```bash
npm ci
npm test          # vitest
npm run verify    # typecheck + lint + format + tests + build
```

`dist/index.js` is generated by `npm run build` and **must be committed**: GitHub runs the committed bundle, not your TypeScript. CI fails when `dist/` is out of date.

See [CONTRIBUTING.md](CONTRIBUTING.md) for conventions and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the module map.

## Related

MacroCode Review is the CI companion to **MacroCode**, an open-source desktop AI terminal with a local agent, multi-provider chat, MCP servers and a built-in Git panel: [Geblkc/MacroCode](https://github.com/Geblkc/MacroCode).

## License

GPL-2.0-only. See [LICENSE](LICENSE).

```
Copyright (C) 2026 Gökhan Efe Balıkçı
```
