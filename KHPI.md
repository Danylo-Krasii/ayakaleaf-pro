# MMI LaTeX Editor

This repository is a fork of [Ayakaleaf Pro](https://github.com/ayaka-notes/ayakaleaf-pro), which extends Overleaf Community Edition. The licence stays AGPL-3.0: a public server must offer its source, and the footer links to this repository.

This page lists what the fork changes, so that a new official version can be merged.

## What is different

| Change | Where |
|---|---|
| Automatic sync with GitHub, the sync button in the editor | `services/web/modules/github-auto-sync` |
| The place for the button in the toolbar (`toolbarActions`) | `toolbar.tsx`, `services/web/config/settings.defaults.js` |
| A pull keeps the text that people type during the sync | `github-sync`: `PulledFileMerger.mjs`, `PulledTextOps.mjs`, `GitMerge.mjs` |
| A failed pull does not repeat the push, a file deleted on GitHub does not block the sync, a comment makes no empty commit, `.github/` never goes to GitHub from the editor | `github-sync`: `GitMerge.mjs`, `GitHubSyncHandler.mjs` |
| No "updated externally" window after a pull from GitHub | `editor-manager-context.tsx` |
| The department logo, the name "MMI LaTeX Editor", the footer link to this source, no "Digital Science" line | `services/web/public`, `services/web/frontend/js/shared` (`svgs`, `components/sidebar`), `services/web/config/settings.defaults.js`, `server-ce/config/settings.js`, `server-ce/Dockerfile` |
| An error in a page of a module does not stop the site (`catchErrors`), a bad link to the login page gives an error page. An error during the start stops the web server, so that it starts again | `services/web/config/settings.defaults.js`, `services/web/app.mjs`, `login-register`: `LoginRegisterRouter.mjs` |
| A new email address needs a confirmation code. Without a mail server only an administrator changes it | `user-emails`: `UserEmailsRouter.mjs` |
| The site does not start with a sign-up that skips the email check. One address gets at most three activation emails in an hour | `login-register`: `index.mjs`, `RegisterController.mjs` |
| No "Run" button for Python files, because the code ran with the rights of the reader's account. The build does not download its packages | `splitTestOverrides` in `services/web/config/settings.defaults.js`, `server-ce/genScript.js`, `.github/workflows/test_ops_image.yml` |
| Limits for each compile: 1 processor, 512 processes, 512 MB for one file | `services/clsi/app/js/DockerRunner.mjs` |
| The GitHub sync does not start without sandboxed compiles | `github-sync`: `index.mjs` |
| A complete `yarn.lock`, and builds that use exactly these versions | `yarn.lock`, `develop/bin/sync`, `server-ce/genScript.js`, `.github/workflows/build_*.yml` |
| 60 people in one network can register, set a first password and log in within one minute (before: 5, 6 and 20). A reset link counts three times, so 20 people can use one within a minute, but only 6 can ask for one | `LoginRegisterRouter.mjs`, `PasswordResetRouter.mjs`, `router.mjs`, `services/web/config/settings.defaults.js` |
| The server keeps the last 1,500 edits of a file (Overleaf: 100), so that text typed offline merges after ten minutes | `services/document-updater/app/js/RedisManager.js` |
| The screens hide an accepted change after the server has saved it, not before | `TrackChangesController.mjs`, `TrackedChangeTools.mjs` |
| An upload or an import with an old Cyrillic encoding (cp1251, cp866, KOI8-U) stops with a message that names the file. The same happens to a few other files that are not UTF-8. The history restores such a file unchanged | `FileSystemImportManager.mjs`, `ArchiveErrors.mjs`, `ProjectUploadController.mjs`, `error-message.tsx`, `RestoreManager.mjs`, `github-sync`, `locales_patches/added` |
| No project chat, because the comments in the text do its work. `OVERLEAF_DISABLE_CHAT=false` brings it back | `disableChat` in `services/web/config/settings.defaults.js` |
| The colours of the department logo in place of the Overleaf green | see "Colours" |

## Colours

`services/web/frontend/stylesheets/foundations/colors.scss` holds the scale `$brand-*`, made from the logo colour `#81413a`. The Overleaf names `$green-*` point to it, so that the other stylesheets stay as they are. The real green is `$positive-*`, and it stays where green means success or added text. `--border-accent-themed` is the line under an active tab: the logo colour, and a lighter shade of it in the dark theme. The colours of the emails are in `emailStyles.mjs`.

## Automatic sync

The sync uses the GitHub account of the project owner who linked the repository. The other people in the project need no GitHub account. It stops when the project gets another owner.

- New commits on GitHub arrive within 5 minutes. The project history marks them with "via GitHub".
- New text goes to GitHub after nobody has typed for 10 minutes. The button sends it at once. The commit message names the people who typed.
- When both sides changed the same lines, the app makes a branch on GitHub and the button turns red. A click on it opens the branch. After somebody merges the branch on GitHub, the sync continues. Merge the branch and do not delete it: after a deletion the button makes a new one.
- When a sync fails, the button turns red until a sync succeeds. The next automatic try is one hour later, and a click tries at once.

| Setting | Default | Meaning |
|---|---|---|
| `GITHUB_AUTO_SYNC_MINUTES` | 5 | time between two checks, 0 turns the automatic sync off |
| `GITHUB_AUTO_SYNC_QUIET_MINUTES` | 10 | time without typing before a push |
| `OVERLEAF_APP_NAME` | MMI LaTeX Editor | name of the site |
| `OVERLEAF_HEADER_IMAGE_URL` | department logo | logo in the page header |

`GITHUB_SYNC_ENABLED=true` and its keys must be set as in the official documentation. `SANDBOXED_COMPILES=true` is necessary too: without it, a LaTeX project can read the secrets of the server, and the key of the stored GitHub tokens is one of them. The site does not start when the sync is on and the sandbox is off.

## Public server

| Setting | Value | Reason |
|---|---|---|
| `OVERLEAF_TRUSTED_PROXY_IPS` | `loopback,<address of the HTTPS server>` | without it all visitors share one login limit, and one person can block the login |
| `OVERLEAF_SECURE_COOKIE` | `true` | the browser sends the login cookie only over HTTPS |
| `OVERLEAF_ALLOW_PUBLIC_REGISTRATION` | `@<domain>` | the sign-up sends an activation email, so that nobody registers the address of another person |
| `RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY` | keys from Google | stops programs that sign up many addresses |

Put the compile folders (`data/compiles` and `data/output`) and the data folder of Docker (`/var/lib/docker`, where a compile writes its temporary files) on a disk partition without the database. The file limit holds for one file, not for all files of a compile.

## Build

The workflow "Build Release Image" builds the newest `release-v*` branch and publishes `ghcr.io/<owner>/overleaf-pro:<version>`. Make the branch from `server-pro`, for example `release-v6.3.4-khpi.1`, and start the workflow by hand.

## Merge a new official version

1. Merge `ayaka-notes/ayakaleaf-pro` into a branch of this repository.
2. Solve the conflicts. They can only be in the files of the first table.
3. Run `develop/bin/sync`, which completes `yarn.lock`, and commit the file. The builds stop when it is not complete.
4. Run the unit tests of the modules `github-sync`, `github-auto-sync`, `login-register` and `user-emails`, the frontend test of `github-auto-sync`, and the tests of `services/clsi`.
5. Start the new image on a test server with a linked test repository, and run the browser check. It makes two test commits.

```sh
APP_URL=http://localhost:8080 APP_EMAIL=... APP_PASSWORD=... APP_PROJECT=<project id> node server-ce/test/khpi-check.mjs
```
