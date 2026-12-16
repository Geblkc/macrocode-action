import {
  appendSummary,
  info,
  setFailed,
  setOutput,
  setSecret,
  warning,
} from './actions.js';
import { getContext } from './context.js';
import { selectFiles } from './diff.js';
import { reviewDiff } from './engine.js';
import { GitHubClient, GitHubError } from './github.js';
import { isIncluded } from './globs.js';
import { getInputs } from './inputs.js';
import {
  addAnnotations,
  buildReviewBody,
  buildStepSummary,
  toInlineComments,
} from './output.js';
import { PROVIDERS } from './inputs.js';
import { createProvider } from './providers/index.js';
import { SEVERITY_RANK } from './types.js';

export async function run(): Promise<void> {
  const inputs = getInputs();
  setSecret(inputs.apiKey);
  if (inputs.githubToken) setSecret(inputs.githubToken);

  const context = getContext();
  const ownerRepo = `${context.owner}/${context.repo}`;
  info(`MacroCode Review: ${ownerRepo}#${context.prNumber}`);

  if (!inputs.githubToken) {
    warning(
      'No github-token was provided; the review cannot be read from or posted to the pull request.',
    );
  }

  const github = new GitHubClient(inputs.githubToken);
  const pr = await github.getPullRequest(context.owner, context.repo, context.prNumber);
  info(`Pull request "${pr.title}" by ${pr.user?.login ?? 'unknown'} (${pr.head.sha})`);

  const marker = `<!-- macrocode-review:sha=${pr.head.sha} -->`;
  if (inputs.skipIfReviewed && !inputs.dryRun) {
    const reviews = await github.listPullRequestReviews(
      context.owner,
      context.repo,
      context.prNumber,
    );
    const alreadyReviewed = reviews.some((review) =>
      (review.body ?? '').includes(marker),
    );
    if (alreadyReviewed) {
      info(
        'This commit was already reviewed; skipping. Set skip-if-reviewed: false to force.',
      );
      setOutput('skipped', 'already reviewed');
      setOutput('findings', '0');
      setOutput('blocking', 'false');
      return;
    }
  }

  const files = await github.listPullRequestFiles(
    context.owner,
    context.repo,
    context.prNumber,
    Math.max(inputs.maxFiles * 3, inputs.maxFiles),
  );

  const { selected, skipped, totalDiffChars } = selectFiles(files, {
    include: inputs.include,
    ignore: inputs.ignore,
    maxFiles: inputs.maxFiles,
    maxDiffChars: inputs.maxDiffKb * 1024,
    isIncluded,
  });

  info(
    `Changed files: ${files.length}; reviewing ${selected.length}; skipped ${skipped.length}; ` +
      `diff ${Math.round(totalDiffChars / 1024)} KiB.`,
  );

  if (selected.length === 0) {
    info('Nothing to review after filters. Exiting without posting.');
    setOutput('findings', '0');
    setOutput('blocking', 'false');
    setOutput('usage-tokens', '0');
    appendSummary('### MacroCode Review\n\nNo reviewable files matched the filters.\n');
    return;
  }

  const provider = createProvider(inputs);
  const providerLabel = PROVIDERS[inputs.provider].label;

  const outcome = await reviewDiff({
    client: provider,
    files: selected,
    pr: {
      number: pr.number,
      title: pr.title,
      body: pr.body ?? '',
      author: pr.user?.login ?? 'unknown',
      baseRef: pr.base.ref,
      headRef: pr.head.ref,
    },
    model: inputs.model,
    apiKey: inputs.apiKey,
    baseUrl: inputs.baseUrl,
    language: inputs.reviewLanguage,
    severityThreshold: inputs.severityThreshold,
    maxFindings: inputs.maxFindings,
  });

  addAnnotations(outcome.findings);

  const body = buildReviewBody({
    headSha: pr.head.sha,
    providerLabel,
    model: inputs.model,
    findings: outcome.findings,
    filesReviewed: selected.length,
    filesSkipped: skipped.length,
    usage: outcome.usage,
    failures: outcome.failures,
  });

  let reviewUrl: string | undefined;
  const canPost = Boolean(inputs.githubToken) && !inputs.dryRun;

  if (canPost && inputs.commentMode === 'review' && outcome.findings.length > 0) {
    try {
      const review = await github.createReview(
        context.owner,
        context.repo,
        context.prNumber,
        {
          commit_id: pr.head.sha,
          body,
          comments: toInlineComments(outcome.findings),
        },
      );
      reviewUrl = review.html_url;
      info(`Posted review${reviewUrl ? `: ${reviewUrl}` : ''}`);
    } catch (error) {
      if (error instanceof GitHubError && error.status === 422) {
        warning(
          `GitHub rejected the inline review (422). Falling back to a single comment. ${error.message}`,
        );
        const comment = await github.createIssueComment(
          context.owner,
          context.repo,
          context.prNumber,
          `${body}\n\n_GitHub could not attach inline comments to this diff, so the findings are listed above._`,
        );
        reviewUrl = comment.html_url;
      } else {
        throw error;
      }
    }
  } else if (canPost && inputs.commentMode === 'comment') {
    const comment = await github.createIssueComment(
      context.owner,
      context.repo,
      context.prNumber,
      body,
    );
    reviewUrl = comment.html_url;
    info(`Posted comment${reviewUrl ? `: ${reviewUrl}` : ''}`);
  } else if (inputs.commentMode === 'annotations' || !canPost) {
    info('Findings are available as job annotations only.');
  }

  appendSummary(
    buildStepSummary({
      headSha: pr.head.sha,
      providerLabel,
      model: inputs.model,
      findings: outcome.findings,
      filesReviewed: selected.length,
      filesSkipped: skipped.length,
      usage: outcome.usage,
      failures: outcome.failures,
      files: selected,
      skipped,
      dryRun: inputs.dryRun,
      commentMode: inputs.commentMode,
      reviewUrl,
    }),
  );

  const failThreshold = inputs.failOn === 'none' ? null : SEVERITY_RANK[inputs.failOn];
  const blocking =
    failThreshold !== null &&
    outcome.findings.some((finding) => SEVERITY_RANK[finding.severity] >= failThreshold);

  setOutput('findings', String(outcome.findings.length));
  setOutput('blocking', String(blocking));
  setOutput(
    'usage-tokens',
    String(outcome.usage.inputTokens + outcome.usage.outputTokens),
  );
  if (reviewUrl) setOutput('review-url', reviewUrl);

  if (outcome.failures.length > 0) {
    warning(
      `${outcome.failures.length} review request(s) failed. First error: ${outcome.failures[0]}`,
    );
  }

  if (blocking) {
    setFailed(
      `MacroCode Review found ${outcome.findings.length} issue(s) at or above "${inputs.failOn}".`,
    );
  }
}
