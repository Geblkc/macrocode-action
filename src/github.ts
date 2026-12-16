import { retryDelayFromHeaders, withRetry } from './retry.js';

const API_VERSION = '2022-11-28';
const USER_AGENT = 'macrocode-action';

export interface PullRequest {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  draft?: boolean;
  user: { login: string } | null;
  base: { sha: string; ref: string };
  head: { sha: string; ref: string };
  changed_files?: number;
}

export interface PullRequestFile {
  filename: string;
  previous_filename?: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

export interface PullRequestReview {
  id: number;
  body?: string | null;
  html_url?: string;
  user?: { login: string } | null;
}

export interface ReviewComment {
  path: string;
  line: number;
  side: 'RIGHT' | 'LEFT';
  body: string;
}

export class GitHubError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    options: {
      status?: number;
      retryable?: boolean;
      retryAfterMs?: number;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'GitHubError';
    this.status = options.status ?? 0;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs;
  }
}

/** Bağımlılıksız, sayfalı GitHub REST istemcisi. */
export class GitHubClient {
  private readonly token: string;
  private readonly apiUrl: string;

  constructor(token: string, apiUrl?: string) {
    this.token = token;
    this.apiUrl = (
      apiUrl?.trim() ||
      process.env.GITHUB_API_URL?.trim() ||
      'https://api.github.com'
    ).replace(/\/+$/, '');
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    accept = 'application/vnd.github+json',
  ): Promise<T> {
    const url = `${this.apiUrl}${path}`;
    return withRetry(
      async () => {
        let response: Response;
        try {
          response = await fetch(url, {
            method,
            headers: {
              accept,
              authorization: `Bearer ${this.token}`,
              'x-github-api-version': API_VERSION,
              'user-agent': USER_AGENT,
              ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new GitHubError(`GitHub request failed: ${message}`, {
            retryable: true,
            cause: error,
          });
        }

        if (!response.ok) {
          const text = (await response.text().catch(() => ''))
            .replace(/\s+/g, ' ')
            .slice(0, 600);
          throw new GitHubError(
            `GitHub API ${method} ${path} returned ${response.status}${text ? `: ${text}` : ''}`,
            {
              status: response.status,
              retryable: response.status === 429 || response.status >= 500,
              retryAfterMs: retryDelayFromHeaders(response.headers),
            },
          );
        }

        if (response.status === 204) return undefined as T;
        return (await response.json()) as T;
      },
      {
        retries: 2,
        onRetry: (error, attempt, delayMs) => {
          const reason = error instanceof Error ? error.message : String(error);
          console.warn(
            `[macrocode] GitHub request failed (attempt ${attempt}), retrying in ${Math.round(
              delayMs / 1000,
            )}s: ${reason}`,
          );
        },
      },
    );
  }

  getPullRequest(owner: string, repo: string, number: number): Promise<PullRequest> {
    return this.request('GET', `/repos/${owner}/${repo}/pulls/${number}`);
  }

  /** Değişen dosyaları sayfalar; `limit` kadar dosya toplar. */
  async listPullRequestFiles(
    owner: string,
    repo: string,
    number: number,
    limit = 300,
  ): Promise<PullRequestFile[]> {
    const files: PullRequestFile[] = [];
    for (let page = 1; files.length < limit; page += 1) {
      const batch = await this.request<PullRequestFile[]>(
        'GET',
        `/repos/${owner}/${repo}/pulls/${number}/files?per_page=100&page=${page}`,
      );
      files.push(...batch);
      if (batch.length < 100) break;
    }
    return files.slice(0, limit);
  }

  async listPullRequestReviews(
    owner: string,
    repo: string,
    number: number,
    limit = 200,
  ): Promise<PullRequestReview[]> {
    const reviews: PullRequestReview[] = [];
    for (let page = 1; reviews.length < limit; page += 1) {
      const batch = await this.request<PullRequestReview[]>(
        'GET',
        `/repos/${owner}/${repo}/pulls/${number}/reviews?per_page=100&page=${page}`,
      );
      reviews.push(...batch);
      if (batch.length < 100) break;
    }
    return reviews.slice(0, limit);
  }

  createReview(
    owner: string,
    repo: string,
    number: number,
    review: { commit_id: string; body: string; comments: ReviewComment[] },
  ): Promise<{ id: number; html_url?: string }> {
    return this.request('POST', `/repos/${owner}/${repo}/pulls/${number}/reviews`, {
      ...review,
      event: 'COMMENT',
    });
  }

  createIssueComment(
    owner: string,
    repo: string,
    number: number,
    body: string,
  ): Promise<{ id: number; html_url?: string }> {
    return this.request('POST', `/repos/${owner}/${repo}/issues/${number}/comments`, {
      body,
    });
  }
}
