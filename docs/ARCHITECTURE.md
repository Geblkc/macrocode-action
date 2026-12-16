# Architecture

```text
action.yml
   │  inputs
   ▼
inputs.ts ──► provider defaults / validation
   │
context.ts ──► GITHUB_EVENT_PATH + GITHUB_REPOSITORY
   │
github.ts ──► GET pull request, files, reviews        (REST, retries)
   │
diff.ts ────► parse hunks, line numbers, budgets      (pure)
   │
prompt.ts ──► system prompt, batch planning           (pure)
   │
engine.ts ──► provider calls (2 concurrent) ──► findings.ts validation
   │
output.ts ──► review body, inline comments, annotations, summary
   │
run.ts ─────► outputs, fail-on gate, GitHub writes
```

## Module responsibilities

| Module        | Responsibility                                                 | Side effects                                     |
| ------------- | -------------------------------------------------------------- | ------------------------------------------------ |
| `actions.ts`  | `getInput`, masking, annotations, outputs, summary, failure    | stdout / `GITHUB_OUTPUT` / `GITHUB_STEP_SUMMARY` |
| `inputs.ts`   | Read and validate inputs, provider defaults                    | none                                             |
| `context.ts`  | Repository, PR number, event name                              | reads the event file                             |
| `github.ts`   | REST client, pagination, retry/`Retry-After`                   | HTTP                                             |
| `diff.ts`     | `@@` parsing, RIGHT/LEFT line sets, file selection             | none                                             |
| `findings.ts` | Balanced-JSON extraction, severity filter, location validation | none                                             |
| `prompt.ts`   | Injection-resistant prompt, numbered diff, batching            | none                                             |
| `providers/*` | Provider-specific request/response mapping                     | HTTP                                             |
| `engine.ts`   | Batch concurrency, partial failure handling, usage totals      | provider HTTP                                    |
| `output.ts`   | Markdown rendering and annotation levels                       | via `actions.ts`                                 |
| `run.ts`      | Orchestration and the final gate                               | everything above                                 |

## Invariants

1. **No finding can target a line outside the diff.** `normalizeFindings` checks the
   file map and the side-specific line set before anything is rendered. This is what
   keeps GitHub from returning `422`.
2. **A model failure is not a CI failure** unless every provider request failed. A
   response without JSON produces a warning and zero findings.
3. **The action never executes repository code.** There is no checkout step inside
   the action and no shell invocation.
4. **The bundle matches the sources.** `npm run build` writes `dist/index.js`; CI
   fails if the committed file differs.
5. **Prompts are bounded.** Each batch is limited by `MAX_BATCH_CHARS` (60 000
   characters); oversized files are truncated with a visible marker.

## Failure modes

| Failure                   | Behavior                                          |
| ------------------------- | ------------------------------------------------- |
| GitHub `401`              | Job fails with a clear message.                   |
| GitHub `429`/`5xx`        | Retried twice, honoring `Retry-After`.            |
| Provider `429`/`5xx`      | Retried twice per batch.                          |
| Provider `4xx`            | Batch recorded as failed; other batches continue. |
| All provider batches fail | Job fails with the first error.                   |
| Inline review `422`       | Falls back to a single issue comment.             |
| Model returns prose       | Warning, no findings, job stays green.            |
