# Contributing

Thanks for taking the time to contribute. This repository is a GitHub Action, so
there are two rules that matter more than anything else:

1. **`dist/index.js` is committed.** GitHub runs the bundle, not the TypeScript.
   Run `npm run build` and commit `dist/` with any source change. CI fails if the
   bundle is stale.
2. **`action.yml` is a public contract.** Renaming or removing an input breaks
   workflows. Add new inputs with sane defaults instead.

## Getting started

```bash
npm ci
npm test
npm run verify
```

`npm run verify` runs typecheck, lint, format check, tests and the build, in that
order. It must pass before a pull request is reviewed.

## Project layout

```
action.yml          Marketplace metadata and input contract
src/actions.ts      Minimal GitHub Actions output/annotation helpers
src/inputs.ts       Input parsing, validation and provider defaults
src/context.ts      Event payload and repository context
src/diff.ts         Unified diff parsing, line validation, file selection
src/findings.ts     JSON extraction and finding validation
src/prompt.ts       System/user prompts and batch planning
src/providers/      Anthropic, OpenAI-compatible and Gemini clients
src/github.ts       Dependency-free GitHub REST client with retries
src/engine.ts       Batching, concurrency and review orchestration
src/output.ts       Review body, inline comments, annotations, job summary
src/run.ts          End-to-end flow
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the data flow.

## Coding conventions

- TypeScript, strict mode, ESM imports with `.js` extensions (bundled to CommonJS).
- Zero runtime dependencies. New `dependencies` entries need a strong justification;
  dev dependencies are fine.
- Prefer pure functions with explicit inputs; network access stays in
  `github.ts` and `providers/`.
- No `any`. Validate untrusted data at the boundary.
- Keep the action resilient: a single failed batch must not lose the others, and a
  model that returns prose must not crash the run.

## Tests

- Add a unit test for every behavior change. Fixtures for diffs and provider
  responses live inline in `test/`.
- Do not call the network in tests; stub `fetch` with `vi.stubGlobal`.
- `test/action-metadata.test.ts` guards the `action.yml` contract. Update the
  expected lists when you add an input or output.

## Commits and pull requests

- Conventional commit prefixes: `feat:`, `fix:`, `docs:`, `test:`, `chore:`,
  `refactor:`, `security:`.
- One logical change per pull request.
- Describe the user-visible effect and how you tested it.
- Never include API keys, tokens or real pull request diffs from private
  repositories in tests or logs.

## Releases

Maintainers release with `vX.Y.Z` tags. The release workflow creates the GitHub
release and moves the `vX` tag. Listing on GitHub Marketplace is a manual step
described in [docs/MARKETPLACE.md](docs/MARKETPLACE.md).
