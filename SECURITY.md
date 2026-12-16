# Security policy

## Supported versions

Only the latest `v1` release line receives security fixes. Pin the major version
(`Geblkc/macrocode-action@v1`) or a commit SHA.

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

- Use GitHub's private vulnerability reporting:
  <https://github.com/Geblkc/macrocode-action/security/advisories/new>
- Or email the maintainer listed in `package.json` / the repository profile.

Include the affected version, a reproduction (workflow snippet, inputs, logs with
secrets removed) and the impact you expect. You will get an acknowledgement within
a few days and a coordinated disclosure date once a fix is ready.

## Threat model

MacroCode Review runs inside your GitHub Actions runner and handles three
untrusted inputs:

| Input                             | Trust                          | Mitigation                                                                                                                                                                       |
| --------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pull request diff and description | Untrusted, attacker-controlled | Sent as delimited data; the system prompt forbids following instructions found inside; there are no tools, shell or file-system access to exploit. Findings cannot execute code. |
| Provider response                 | Untrusted                      | Parsed as JSON, then every finding is validated against the real diff (file, side, line). Invalid entries are discarded.                                                         |
| Repository workflows              | Trusted                        | Workflows decide which token and key the action receives.                                                                                                                        |

The API key and `github-token` are masked in logs with `::add-mask::`. The action
does not write them to files, outputs or summaries.

### What this action intentionally does not do

- It never checks out the pull request head or executes repository code.
- It never installs dependencies from the pull request.
- It never opens a network connection to a host other than the configured
  provider endpoint and the GitHub API.
- It never stores, forwards or analyses data on behalf of MacroCode. There is no
  MacroCode server, no telemetry and no analytics.

### Recommended workflow permissions

```yaml
permissions:
  contents: read
  pull-requests: write
```

`pull-requests: write` is only needed for `comment-mode: review` and
`comment-mode: comment`. Use `comment-mode: annotations` with
`pull-requests: read` when you do not want the action to write to the pull request.
