import { readFileSync } from 'node:fs';

export interface PullRequestContext {
  owner: string;
  repo: string;
  prNumber: number;
  eventName: string;
}

interface EventPayload {
  pull_request?: { number?: number };
  issue?: { number?: number; pull_request?: unknown };
  number?: number;
}

/**
 * Action bağlamını ortam değişkenlerinden okur.
 * Yalnızca pull_request / pull_request_target olayları desteklenir; başka
 * olaylarda PR numarası olmadığı için anlaşılır bir hata verilir.
 */
export function getContext(env: NodeJS.ProcessEnv = process.env): PullRequestContext {
  const repository = env.GITHUB_REPOSITORY?.trim() ?? '';
  const [owner, repo] = repository.split('/');
  if (!owner || !repo) {
    throw new Error(
      'GITHUB_REPOSITORY is missing or malformed; this action must run inside GitHub Actions.',
    );
  }

  const eventName = env.GITHUB_EVENT_NAME?.trim() || 'unknown';
  const eventPath = env.GITHUB_EVENT_PATH?.trim();
  if (!eventPath) {
    throw new Error(
      'GITHUB_EVENT_PATH is not set; cannot read the pull request event payload.',
    );
  }

  let payload: EventPayload;
  try {
    payload = JSON.parse(readFileSync(eventPath, 'utf8')) as EventPayload;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read the event payload at ${eventPath}: ${message}`, {
      cause: error,
    });
  }

  const prNumber =
    payload.pull_request?.number ??
    (payload.issue?.pull_request ? payload.issue.number : undefined) ??
    payload.number;

  if (!prNumber) {
    throw new Error(
      `Event "${eventName}" does not include a pull request. Trigger this action with pull_request or pull_request_target.`,
    );
  }

  return { owner, repo, prNumber, eventName };
}
