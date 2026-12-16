# Privacy

MacroCode Review is a GitHub Action that runs entirely inside your GitHub Actions
runner. There is no MacroCode service, no relay and no analytics endpoint.

## What leaves the runner

Two destinations, both configured by you:

1. **Your model provider.** The pull request title, description and the filtered
   diff are sent to the endpoint selected by `provider` / `base-url`, authenticated
   with your `api-key`. The provider's own privacy policy applies to that data.
2. **The GitHub API.** The action reads pull request metadata and diff files, and
   (unless `comment-mode: annotations` or `dry-run`) posts the review.

Nothing else is transmitted. There are no cookies, no identifiers, no usage
reporting and no third-party SDKs.

## What is stored

- **In the runner:** the bundle, the fetched diff and the provider response, for the
  duration of the job. The job summary and annotations are written to GitHub's
  standard job artifacts.
- **In GitHub:** the review/comment text if `comment-mode` posts one. That text is
  written by the model and may quote parts of the diff. It is stored under your
  repository's normal retention rules.
- **By the provider:** governed by the provider's terms. Some providers retain API
  inputs for abuse monitoring; check yours before sending private code.

## Secrets

The API key and GitHub token are read from action inputs, masked in logs, and used
only in request headers. They are never written to disk, outputs or summaries.

If you believe a secret was exposed, rotate it immediately and follow
[SECURITY.md](../SECURITY.md).
