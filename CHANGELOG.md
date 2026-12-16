# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] — 2026-12-16

### Added

- AI pull request review as a GitHub Action: inline reviews, single comments,
  annotations or summary-only modes.
- Providers: Anthropic, OpenAI, OpenRouter, DeepSeek, xAI, Google Gemini and any
  OpenAI-compatible endpoint.
- Diff validation so only lines that exist in the pull request can receive inline
  comments, with an automatic fallback to a single comment on `422`.
- File, diff, finding and output-token budgets, plus token usage in outputs and the
  job summary.
- Idempotent runs: a commit that was already reviewed is skipped.
- `fail-on` severity gate and `dry-run` mode.
- Zero runtime dependencies; a single ~45 KB bundled action.
