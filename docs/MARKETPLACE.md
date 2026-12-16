# Publishing to GitHub Marketplace

Marketplace listing is **manual by design**. The release workflow creates the
GitHub release and moves the `v1` tag; a maintainer then publishes that release to
the Marketplace from the web UI. There is no public API for the Marketplace
checkbox.

## Pre-flight requirements

| Requirement                                 | Status in this repo                              |
| ------------------------------------------- | ------------------------------------------------ |
| Public repository                           | Must be public on GitHub.                        |
| `action.yml` at the repository root         | `action.yml`                                     |
| A single action per repository              | Only one metadata file at the root.              |
| Unique Marketplace `name`                   | `MacroCode Review` — re-check before publishing. |
| `name`, `description`, `author`, `branding` | Present.                                         |
| `runs.using` supported                      | `node24`, `main: dist/index.js`.                 |
| Committed, working bundle                   | `dist/index.js`, verified by CI.                 |
| README rendered as the listing body         | `README.md`.                                     |
| License                                     | `LICENSE` (GPL-2.0-only).                        |
| Repository description and topics           | Set once, see below.                             |
| Social preview image                        | `assets/social-preview.png` (1280×640).          |

## Repository settings

Description:

> AI pull request review with your own model and key — inline findings, no server, no telemetry.

Topics:

```
github-actions code-review pull-request ai llm anthropic openai byok developer-tools
```

Website: `https://github.com/Geblkc/MacroCode`

Social preview: upload `assets/social-preview.png` under
**Settings → General → Social preview**.

## Listing metadata

- **Display name:** `MacroCode Review`
- **Short description:** `AI pull request review with your own model and key: inline findings, no server, no telemetry.`
- **Primary category:** `Code quality`
- **Secondary category:** `Continuous integration`
- **Pricing:** free / no plans.
- **Listing body:** rendered from `README.md`.

## Publish a release

1. Confirm `package.json` version and the new `CHANGELOG.md` entry match, e.g. `1.0.0`.
2. Commit the rebuilt bundle: `npm run build && git add dist`.
3. Tag and push:

   ```bash
   git tag -a v1.0.0 -m "v1.0.0"
   git push origin main v1.0.0
   ```

4. The `release` workflow verifies the tag, creates the GitHub release and moves
   `v1` to the new tag.
5. Open **Releases → the new release → Edit**.
6. Tick **Publish this Action to the GitHub Marketplace**.
7. If the checkbox is disabled, accept the **GitHub Marketplace Developer
   Agreement** on the same page (repository owner only) and make sure 2FA is
   enabled on the account.
8. Pick the primary category `Code quality` and secondary `Continuous integration`.
9. Publish. The listing goes live immediately; GitHub does not review actions that
   meet the metadata requirements.

## Post-publish checklist

- [ ] Marketplace search for `MacroCode Review` returns the listing.
- [ ] The listing body renders (tables, code fences, images).
- [ ] The install snippet uses `Geblkc/macrocode-action@v1` and matches `action.yml`.
- [ ] The badge in the README resolves to the Marketplace page.
- [ ] `v1` points at the published release (`git ls-remote --tags origin v1`).
- [ ] A test repository runs the published version end to end.
- [ ] Security policy and privacy links work from the listing.

## After the first release

- Keep `v1` floating: every `vX.Y.Z` release moves it automatically.
- Never rename `action.yml` to `action.yaml` between releases; doing so hides older
  versions from the Marketplace listing.
- To delist, untick the Marketplace checkbox on **every** published release.
- The verified-creator badge is only available to GitHub partner organizations;
  individual accounts cannot obtain it.

## Verification notes

- `action.yml` `name` must not collide with an existing Marketplace action or a
  GitHub user/organization name. Search
  `https://github.com/marketplace?type=actions&query=macrocode` before the first
  release.
- Actions are run from the tagged commit. Always tag after `dist/` is committed and
  CI is green on `main`.
