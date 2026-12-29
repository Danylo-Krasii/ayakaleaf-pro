<p align="center">
  <img src="services/web/public/img/ol-brand/logo.svg" alt="Logo of the department" width="140">
</p>

<h1 align="center">MMI LaTeX Editor</h1>

A web editor in which a group writes a LaTeX paper together. The text stays in step with a GitHub repository, which can be private. The editor is free, and it runs on your own computer or server.

It is made at the Department of Mathematical Modelling and Intelligent Computing in Engineering, NTU "KhPI". It is a fork of [Ayakaleaf Pro](https://github.com/ayaka-notes/ayakaleaf-pro), which extends [Overleaf Community Edition](https://github.com/overleaf/overleaf).

![A paper in the editor, with the PDF on the right](doc/screenshot-mmi.png)

## What the fork adds

| Function | What it does |
|---|---|
| Automatic GitHub sync | New commits arrive within 5 minutes, and new text goes to the default branch on GitHub after 10 minutes without typing. One person connects the repository. The others need no GitHub account. |
| Earlier commits | An import from GitHub brings the last 500 commits into the history, with their dates, authors and messages. The project opens at once, and the commits follow in the background. A project that was imported before this function existed gets them at the next automatic sync. |
| Click and tick in the history | A click on a version shows everything that changed since then. A tick shows the change of this version only, and several ticks show their changes together, as if they were one change. |
| Compare versions | Compare the newest version with an older one, or any two older versions. |
| Files of the paper | The history lists only the versions that change the text, the bibliography or the figures. "Show changes in" shows one folder or the whole project. |
| Whole paper | The changes of all files stand in one text. |
| PDF comparison | The old and the new PDF stand side by side in one scroll. Changed words are coloured, and changed pictures have a frame. "Download PDF" saves the comparison as one file to share. |
| Access for each person | Viewer, Reviewer, Editor or Admin. An admin of a project invites people and changes their access. |
| Invitation links | "Copy link" gives the link of an invitation, so the site needs no mail server. |

![Two versions of the PDF side by side in the history](doc/screenshot-mmi-history.png)

Track changes, comments, reference managers, templates and compiles in a separate container come from Ayakaleaf Pro: see [its list of functions](https://github.com/ayaka-notes/ayakaleaf-pro#ayakaleaf-pro-edition). The project chat and the Python runner are turned off here.

## Write a paper

You need a browser and the address of the site.

1. Press "Sign up" and make an account. If you have an invitation link, open it first: after the login the site brings you back to the invitation.
2. Press "New project". "Import from GitHub" takes a repository, and "Existing project (.zip)" takes a ZIP file.
3. Press "Share", write the email address of a colleague and choose the access. Then press "Copy link" and send the link to them.
4. Press "History" to see who changed what. The buttons "File", "Whole paper" and "PDF" choose the view.

For the import, connect your GitHub account once: "Account", "Account settings", then "Link" next to "GitHub". A repository of an organization can be missing in the list: [INSTALL.md](INSTALL.md#4-connect-github) says how to allow it. The button with the GitHub mark at the top of the editor shows the state of the sync, and a click syncs at once.

## Documents

| File | For whom |
|---|---|
| [INSTALL.md](INSTALL.md) | The person who runs the site: installation, GitHub connection, public address, backup |
| [KHPI.md](KHPI.md) | The person who changes the code: each difference from Ayakaleaf Pro, and how to merge a new official version |
| [develop/README.md](develop/README.md) | The development environment |

## Licence

[GNU Affero General Public License, version 3](LICENSE). A public site must offer its source code, and the link "Source code" in the footer does this.

- Copyright (c) Overleaf, 2014-2025.
- Copyright (c) [the authors of Ayakaleaf Pro](https://ayakaleaf-pro.ayaka.space/on-premises/readme/features-and-copyright), 2026-now.
- The fork changes the code since December 2026. The changes are in [KHPI.md](KHPI.md) and in the commit history.

This project is not affiliated with Overleaf or Digital Science.
