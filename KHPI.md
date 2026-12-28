# KhPI LaTeX

This repository is a fork of [Ayakaleaf Pro](https://github.com/ayaka-notes/ayakaleaf-pro), which extends Overleaf Community Edition. The licence stays AGPL-3.0: a public server must offer its source, and the footer links to this repository.

This page lists what the fork changes, so that a new official version can be merged.

## What is different

| Change | Where |
|---|---|
| Automatic sync with GitHub, the sync button in the editor, the news in the project chat | `services/web/modules/github-auto-sync` |
| The place for the button in the toolbar (`toolbarActions`) | `toolbar.tsx`, `services/web/config/settings.defaults.js` |
| A pull keeps the text that people type during the sync | `github-sync`: `PulledFileMerger.mjs`, `PulledTextOps.mjs`, `GitMerge.mjs` |
| A failed pull does not repeat the push, a file deleted on GitHub does not block the sync, a comment makes no empty commit, `.github/` is never changed from the editor | `github-sync`: `GitMerge.mjs` |
| No "updated externally" window after a pull from GitHub | `editor-manager-context.tsx` |
| The department logo, the name "KhPI LaTeX", the footer link to this source, no "Digital Science" line | `services/web/public`, `services/web/frontend/js/shared` (`svgs`, `components/sidebar`), `services/web/config/settings.defaults.js`, `server-ce/config/settings.js`, `server-ce/Dockerfile` |

## Automatic sync

The sync uses the GitHub account of the project owner who linked the repository. The other people in the project need no GitHub account. It stops when the project gets another owner.

- New commits on GitHub arrive within 5 minutes.
- New text goes to GitHub after nobody has typed for 10 minutes. The button sends it at once. The commit message names the people who typed.
- When both sides changed the same lines, the app makes a branch on GitHub and the button turns red. After somebody merges the branch on GitHub, the sync continues.

| Setting | Default | Meaning |
|---|---|---|
| `GITHUB_AUTO_SYNC_MINUTES` | 5 | time between two checks, 0 turns the automatic sync off |
| `GITHUB_AUTO_SYNC_QUIET_MINUTES` | 10 | time without typing before a push |
| `OVERLEAF_APP_NAME` | KhPI LaTeX | name of the site |
| `OVERLEAF_HEADER_IMAGE_URL` | department logo | logo in the page header |

`GITHUB_SYNC_ENABLED=true` and its keys must be set as in the official documentation. Keep `SANDBOXED_COMPILES=true`: without it, a LaTeX project can read the secrets of the server, and the key of the stored GitHub tokens is one of them.

## Build

The workflow "Build Release Image" builds the newest `release-v*` branch and publishes `ghcr.io/<owner>/overleaf-pro:<version>`. Make the branch from `server-pro`, for example `release-v6.3.4-khpi.1`, and start the workflow by hand.

## Merge a new official version

1. Merge `ayaka-notes/ayakaleaf-pro` into a branch of this repository.
2. Solve the conflicts. They can only be in the files of the first table.
3. Run the unit tests of `modules/github-sync` and `modules/github-auto-sync`.
4. Start the new image on a test server with a linked test repository, and run the browser check. It makes two test commits.

```sh
APP_URL=http://localhost:8080 APP_EMAIL=... APP_PASSWORD=... APP_PROJECT=<project id> node server-ce/test/khpi-check.mjs
```
