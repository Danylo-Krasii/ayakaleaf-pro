# MMI LaTeX Editor

This repository is a fork of [Ayakaleaf Pro](https://github.com/ayaka-notes/ayakaleaf-pro), which extends Overleaf Community Edition. The licence stays AGPL-3.0: a public server must offer its source, and the footer links to this repository.

This page lists what the fork changes, so that a new official version can be merged. The build of the image, the installation and the settings of a public server are in [INSTALL.md](INSTALL.md).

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
| One address gets at most three activation emails in an hour | `login-register`: `RegisterController.mjs` |
| A third level of access, "Admin", next to view and write: an admin of a project invites people and changes their access. A pending invitation has a button that copies its link, so the invitation needs no mail server | see "Access to a project" |
| An import from GitHub brings the earlier commits into the history of the project, with their dates, authors and messages | see "History", `github-sync`: `EarlierCommits.mjs` |
| A click in the history compares the version with the newest one. Tick boxes show the ticked changes together, as if they were one change | see "History" |
| "Compare versions" in the history: any two versions against each other. The button that opens the history shows its name | see "History", `show-history-button.tsx` |
| The changes of the whole paper in one text, and in the PDF side by side, with a download of the comparison as one PDF | see "History", `services/web/modules/history-pdf-diff`, `pdf-lib` in `services/web/package.json` |
| The browser loads only the changed parts of a PDF | see "Faster PDF", `server-ce/config/settings.js` |
| No "Run" button for Python files, because the code ran with the rights of the reader's account. The build does not download its packages | `splitTestOverrides` in `services/web/config/settings.defaults.js`, `server-ce/genScript.js`, `.github/workflows/test_ops_image.yml` |
| Limits for each compile: 1 processor, 512 processes, 512 MB for one file | `services/clsi/app/js/DockerRunner.mjs` |
| The GitHub sync does not start without sandboxed compiles | `github-sync`: `index.mjs` |
| A complete `yarn.lock`, and builds that use exactly these versions | `yarn.lock`, `develop/bin/sync`, `server-ce/genScript.js`, `.github/workflows/build_*.yml` |
| 60 people in one network can register, set a first password and log in within one minute (before: 5, 6 and 20). A reset link counts three times, so 20 people can use one within a minute, but only 6 can ask for one | `LoginRegisterRouter.mjs`, `PasswordResetRouter.mjs`, `router.mjs`, `services/web/config/settings.defaults.js` |
| The server keeps the last 1,500 edits of a file (Overleaf: 100), so that text typed offline merges after ten minutes | `services/document-updater/app/js/RedisManager.js` |
| The screens hide an accepted change after the server has saved it, not before | `TrackChangesController.mjs`, `TrackedChangeTools.mjs` |
| An upload or an import with an old Cyrillic encoding (cp1251, cp866, KOI8-U) stops with a message that names the file. The same happens to a few other files that are not UTF-8. The history restores such a file unchanged | `FileSystemImportManager.mjs`, `ArchiveErrors.mjs`, `ProjectUploadController.mjs`, `error-message.tsx`, `RestoreManager.mjs`, `github-sync`, `locales_patches/added` |
| No project chat, because the comments in the text do its work. `OVERLEAF_DISABLE_CHAT=false` brings it back | `disableChat` in `services/web/config/settings.defaults.js` |
| The web server compresses the program files, so that the first visit loads about 1.6 MB and not 4.9 MB | `server-ce/nginx/nginx.conf.template` |
| The colours of the department logo in place of the Overleaf green | see "Colours" |
| Pages of the fork: this one, `INSTALL.md` and `README.md`. In a merge keep the `README.md` of the fork | `README.md`, `INSTALL.md`, `KHPI.md`, `doc/screenshot-mmi*.png` |

## Colours

`services/web/frontend/stylesheets/foundations/colors.scss` holds the scale `$brand-*`, made from the logo colour `#81413a`. The Overleaf names `$green-*` point to it, so that the other stylesheets stay as they are. The real green is `$positive-*`, and it stays where green means success or added text. `--border-accent-themed` is the line under an active tab: the logo colour, and a lighter shade of it in the dark theme. The colours of the emails are in `emailStyles.mjs`.

## Access to a project

Everybody with an account sees only the own projects and the projects with an invitation. The owner and the admins of a project invite people by email in the "Share" window and give each person view, write or admin access. They can change it later. Only the owner deletes the project, gives it to another person or answers a request for access. The flag is `projectAdmin_refs` in `Project.mjs`, and an admin always has write access too. The check is `ensureUserCanShareProject` in `AuthorizationMiddleware.mjs`.

An invitation belongs to the person who has its link. So the notice in the project list appears only for a confirmed email address when the sign-up is open to everybody: otherwise a stranger could register the address of an invited colleague and accept. "Resend" makes a new link, and the old one stops working.

## History

- **Click.** A click on a version shows everything that changed from this version to the newest one (`selectVersion` in `compared.ts`). The newest version shows its own change. "Restore this version" restores the version of the click.
- **Ticks.** A tick shows only the change of this version, and several ticks show the ticked changes together. `only=3-5,8-9` in the requests to `project-history` names the ticked versions. The text is that of the last ticked version. Changes without a tick stay in it as normal text without a colour (`DiffGenerator.js`, `FileTreeDiffGenerator.js`). Text that is deleted and then added again in the same place gets no colour.
- **Compare versions.** The button above the list ticks the newest version, and a tick or a click on another version compares the two, with all changes between them. Any two versions can be compared: untick the newest one first. A third choice replaces the second one (`compared.ts`).
- **Files of the paper.** At first the history shows only the versions that change a file of the paper, because an imported repository often holds code and notes too. These are the LaTeX files, the bibliographies, the figures and the data tables in the folder of the main LaTeX file, without its own PDF (`isPaperFile` in `paper-folder.ts`). Each person chooses a folder with all its files, or all project files, in the tree "Show changes in" above the files (`folder-picker.tsx`), and the browser remembers the choice. The history follows a folder that had another name in an older version. A version lists five changed files, and a click opens the full list.
- **Earlier commits.** An import makes the project from the last commit and opens it at once. In the background it builds a second history from the commits of the default branch, one version for each commit. Until then a line above the list says that the earlier commits are loading (`history-loading-notice.tsx`), and the list reloads when they are there. The download has 3 hours, and at most two projects load at the same time. A merged branch is one version. The project gets the second history only when it is complete, so an error leaves the normal import as it is. The author and the message stand in the origin of the version (`git_commit_origin.js`). The history takes at most the last 500 commits, and a repository above 1 GB keeps the short history. A linked project that was imported before this change gets the commits once, at an automatic sync after nobody has typed for 10 minutes. So this needs `GITHUB_AUTO_SYNC_MINUTES` above 0. An import whose download failed, for example after a restart of the server, gets them in the same way. The app looks for the commit whose files equal the imported files and puts the commits up to it in the place of the import. All later versions and the labels stay. The files at the end of both histories must be equal, or the project keeps its old history. It also keeps it when no commit fits, for example after an import from a branch that somebody rewrote.
- **Whole paper.** The browser loads the changed files one by one and joins them (`join-diffs.ts`).
- **PDF.** The choice of a version starts no compile: the button "Compare PDFs" starts it. The browser keeps the last three PDFs while the history is open (`pdf-cache.ts`). So the next comparison with the newest version compiles only the other one, and two versions that are already there appear at once. Above each column stand the date and the message of its version. When the old version has no LaTeX file, only the new PDF is shown. `history-pdf-diff` compiles both versions, one after the other, in one compile folder that is not the folder of the editor. So the PDF of the editor stays as it is, and the second compile uses the files of the first one. When no file of the paper changed, the view says so and offers two buttons: "Compare with the newest paper" and "Compare anyway". The browser reads the words and the pictures of both files, matches them, and glues the pages into two columns. Red words on the left are removed, green words on the right are added. A changed picture gets a frame. A word or a picture that only moved to another page gets no mark. Numbers that LaTeX counts (citations, equations, figures) get only a line under them when the numbering shifts.
- **Download PDF.** The button above the comparison saves the whole paper as one PDF, with the old version on the left, the new one on the right and the same marks (`export-pdf.ts`). The browser makes the file with `pdf-lib`, so nothing goes to a server. The text and the drawings stay sharp, and the links do not work in it. No line is cut at the end of a page (`find-breaks.ts`). Two versions of a paper of 43 pages give 45 pages and 18.5 MB. A page of the paper that is cut into pieces stands in the file once for each piece, so a search can find a word more than once.

A drawing made with LaTeX commands (TikZ) is not a picture for the comparison: only its words are compared.

## Faster PDF

The PDF cache of Overleaf is on: the browser keeps the parts of a PDF and loads only the changed ones, in the editor and in the comparison. Measured with a paper of 43 pages (7.6 MB): a new PDF after a small edit needs 0.5 to 1.4 MB and not 8.9 MB, when all pages are read. The first comparison of two versions needs 12.4 MB, the next ones 2.6 and 0.9 MB, and without the cache each one needs 18.2 MB. `ENABLE_PDF_CACHING=false` turns the cache off.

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

`GITHUB_SYNC_ENABLED=true` and its keys must be set as in [INSTALL.md](INSTALL.md#4-connect-github). `SANDBOXED_COMPILES=true` is necessary too: without it, a LaTeX project can read the secrets of the server, and the key of the stored GitHub tokens is one of them. The site does not start when the sync is on and the sandbox is off.

## Merge a new official version

1. Merge `ayaka-notes/ayakaleaf-pro` into a branch of this repository.
2. Solve the conflicts. They can only be in the files of the first table.
3. Run `develop/bin/sync`, which completes `yarn.lock`, and commit the file. The builds stop when it is not complete.
4. Run the tests of `libraries/overleaf-editor-core`, the unit tests of the modules `github-sync`, `github-auto-sync`, `history-pdf-diff`, `login-register` and `user-emails` and of `Collaborators` and `Authorization`, the frontend tests of `github-auto-sync`, `history-pdf-diff` and `history/utils`, and the tests of `services/clsi` and `services/project-history`.
5. Start the new image on a test server with a linked test repository, and run the browser check. It makes two test commits.

```sh
APP_URL=http://localhost:8080 APP_EMAIL=... APP_PASSWORD=... APP_PROJECT=<project id> node server-ce/test/khpi-check.mjs
```
