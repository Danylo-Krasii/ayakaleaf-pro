# Installation

This guide is for the person who runs the editor for a group. The people who write need only a browser and the address of the site.

The editor runs in Docker. The [toolkit of Ayakaleaf](https://github.com/ayaka-notes/toolkit) holds the start scripts and the settings, and the image of this fork takes the place of the official image.

1. [What the computer needs](#1-what-the-computer-needs)
2. [Get the image](#2-get-the-image)
3. [Set up and start](#3-set-up-and-start)
4. [Connect GitHub](#4-connect-github)
5. [Give the site a public address](#5-give-the-site-a-public-address)
6. [Update and back up](#6-update-and-back-up)
7. [Problems](#7-problems)

## 1. What the computer needs

- Linux, or Windows with WSL 2 and Docker Desktop. On Windows keep all folders inside WSL, for example in the home folder, and not under `/mnt/c`.
- Docker with Compose 2. The command `docker ps` must work without `sudo`. A person who can use Docker has full control of the computer, so many clusters do not allow it.
- `git` and `openssl`. To build the image on this computer, also `make` and `jq`.
- Memory: about 2 GB for the running site, and more for each compile. A build on this computer needs 8 GB.
- Disk: about 5 GB for the images of the site, and the TeX Live image from the table in step 3.

## 2. Get the image

Choose one of the two ways. Both use the same files of this repository.

### Build it on GitHub

GitHub builds the image for a public repository free of charge.

1. Open the tab "Actions" of the repository and allow the workflows, if GitHub asks for it.
2. Make a branch from `server-pro` with the name `release-v<version>`, for example `release-v6.3.4-khpi.1`. The first three numbers are the official version in the fork.
3. In "Actions", choose "Build Release Image" and press "Run workflow". It builds the newest `release-v*` branch.
4. The image appears in "Packages" as `ghcr.io/<owner>/overleaf-pro:<version>`. The owner is written in small letters, for example `ghcr.io/danylo-krasii/overleaf-pro:6.3.4-khpi.1`.
5. In the settings of the package, set its visibility to public. Otherwise each server needs a login to download it.

### Build it on this computer

```sh
git clone https://github.com/Danylo-Krasii/ayakaleaf-pro.git
cd ayakaleaf-pro/server-ce
make build-base build-community
```

The build takes about 7 minutes on 6 processors, with the downloads. The image is `sharelatex/sharelatex:server-pro`. The build writes the texts of this fork into `services/web/locales`. Run `git checkout -- ../services/web/locales` before the next `git pull`.

## 3. Set up and start

```sh
git clone https://github.com/ayaka-notes/toolkit.git mmi-latex
cd mmi-latex
bin/init
echo 6.3.4 > config/version
chmod 600 config/variables.env
```

`config/version` takes only an official version number. It must be the official version in the fork, because the toolkit uses it for the image `git-bridge`.

Make the file `config/docker-compose.override.yml` with the image from step 2:

```yaml
services:
  sharelatex:
    image: ghcr.io/danylo-krasii/overleaf-pro:6.3.4-khpi.1
```

Change these lines in `config/overleaf.rc`:

```sh
SERVER_PRO=true
OVERLEAF_PORT=8080
GIT_BRIDGE_ENABLED=true
```

`SERVER_PRO=true` runs each compile in a container of its own. The editor opens its GitHub panel only with `GIT_BRIDGE_ENABLED=true`.

In `config/variables.env`, delete the line `OVERLEAF_APP_NAME`, so that the site keeps the name "MMI LaTeX Editor". Then add these lines at the end:

```sh
OVERLEAF_SITE_URL=http://localhost:8080
OVERLEAF_ALLOW_PUBLIC_REGISTRATION=true
ALL_TEX_LIVE_DOCKER_IMAGES=ghcr.io/ayaka-notes/texlive-full:2026.1
ALL_TEX_LIVE_DOCKER_IMAGE_NAMES="TeX Live 2026"
TEX_LIVE_DOCKER_IMAGE=ghcr.io/ayaka-notes/texlive-full:2026.1
```

`OVERLEAF_ALLOW_PUBLIC_REGISTRATION=true` lets everybody who opens the site make an account. An account sees only its own projects and the projects with an invitation. Without this line only an administrator makes accounts.

The TeX Live image compiles the papers. A comma-separated list gives the choice of several versions.

| Image | Download | Holds |
|---|---|---|
| `ghcr.io/ayaka-notes/texlive-full:2026.1` | 9.4 GB | all packages of TeX Live 2026 |
| `ghcr.io/ayaka-notes/texlive-full:2024.1.slim` | 2.7 GB | all packages of TeX Live 2025 (not 2024), without their manuals |
| `ghcr.io/ayaka-notes/texlive-basic:2026.1` | 0.2 GB | 180 packages. `booktabs`, `siunitx`, the class `elsarticle` and the Cyrillic fonts are missing |

Start the site. The first start downloads the images:

```sh
bin/up -d
```

Open <http://localhost:8080/launchpad> and make the first account, which is the administrator. Do this before the site gets a public address, because the page gives the administrator account to the first person who fills it in.

To check the installation, log in, press "New project", "Example project", and look at the PDF.

## 4. Connect GitHub

The sync needs an OAuth app of GitHub. It is free, and one app serves all people of the site.

1. Open <https://github.com/settings/developers>, then "OAuth Apps" and "New OAuth App".
2. Homepage URL: the address of the site, for example `http://localhost:8080`.
3. Authorization callback URL: `<address of the site>/user/github-sync/oauth2/callback`.
4. Press "Generate a new client secret". GitHub shows the secret once.
5. Add these lines to `config/variables.env`:

```sh
GITHUB_SYNC_ENABLED=true
GITHUB_SYNC_CLIENT_ID=<Client ID>
GITHUB_SYNC_CLIENT_SECRET=<client secret>
GITHUB_TOKEN_CIPHER_PASSWORD=<output of: openssl rand -hex 32>
```

6. Run `bin/up -d`.

Keep `GITHUB_TOKEN_CIPHER_PASSWORD` unchanged after that. It encrypts the GitHub keys of the people in the database, and with another password everybody must connect GitHub again.

Each person who brings a repository then connects GitHub once: "Account settings", then "Link" next to "GitHub".

A private repository of an organization is not in the list of "Import from GitHub" until the organization allows the app. The person opens <https://github.com/settings/applications>, "Authorized OAuth Apps", the name of the app, and presses "Grant" next to the organization. A member who is not an owner sees "Request", and an owner approves it.

The sync commits straight to the default branch of the repository. The times of the automatic sync are in [KHPI.md](KHPI.md#automatic-sync).

## 5. Give the site a public address

People from other networks need an HTTPS address. Before this step, make the administrator account (step 3).

### Tailscale Funnel: a free address without an own domain

This way also works for a laptop behind a router. The address stays the same after each start.

1. Make a free account at <https://tailscale.com>.
2. Make the file `config/tailscale/serve.json`. Tailscale puts the address in place of `${TS_CERT_DOMAIN}`:

```json
{
  "TCP": { "443": { "HTTPS": true } },
  "Web": {
    "${TS_CERT_DOMAIN}:443": {
      "Handlers": {
        "/": { "Proxy": "http://sharelatex:80" },
        "/git/": { "Text": "Not available" }
      }
    }
  },
  "AllowFunnel": { "${TS_CERT_DOMAIN}:443": true }
}
```

3. Add the service to `config/docker-compose.override.yml`, below `sharelatex`. The paths start at the folder `lib` of the toolkit:

```yaml
  tailscale:
    image: tailscale/tailscale:v1.104.7
    container_name: tailscale
    hostname: mmi-latex
    restart: "no"
    environment:
      TS_HOSTNAME: mmi-latex
      TS_STATE_DIR: /var/lib/tailscale
      TS_USERSPACE: "true"
      TS_AUTH_ONCE: "true"
      TS_SERVE_CONFIG: /config/serve.json
    volumes:
      - ../data/tailscale:/var/lib/tailscale
      - ../config/tailscale:/config:ro
```

4. Run `bin/up -d`, then `docker logs tailscale`. Open the link `https://login.tailscale.com/a/...` from the log and press "Connect".
5. Run `docker exec tailscale timeout 5 tailscale funnel --https=443 text:test`. It prints a second link. Open it and press "Enable". This allows HTTPS and public links in your Tailscale network.
6. Run `docker restart tailscale`, then `docker exec tailscale tailscale funnel status`. It shows the address, for example `https://mmi-latex.<name>.ts.net`.
7. In `config/variables.env`, change `OVERLEAF_SITE_URL` to this address and add:

```sh
OVERLEAF_SECURE_COOKIE=true
OVERLEAF_TRUSTED_PROXY_IPS=loopback,uniquelocal
```

8. Run `bin/up -d`. The first page can take a minute, because Tailscale gets the HTTPS certificate.
9. Change the callback URL of the OAuth app (step 4) to the new address.

From now on use only the new address: the login at `localhost` stops working. `docker stop tailscale` takes the site off the internet, and `docker start tailscale` brings it back. With `restart: "no"` it also stays off after a restart of the computer.

### A server with an own domain

The toolkit has an HTTPS server (nginx) for this: see `doc/tls-proxy.md` in the toolkit. In `config/variables.env`, set `OVERLEAF_SITE_URL` to the address, and add:

```sh
OVERLEAF_SECURE_COOKIE=true
OVERLEAF_TRUSTED_PROXY_IPS=loopback,<address of the HTTPS server>
```

This way is not tested with this fork yet.

### What each setting protects

| Setting | Reason |
|---|---|
| `OVERLEAF_TRUSTED_PROXY_IPS` | Without it all visitors share one login limit, and one person can block the login. The value `uniquelocal` is only for Tailscale, which replaces the address that a visitor claims to have. |
| `OVERLEAF_SECURE_COOKIE` | The browser sends the login cookie only over HTTPS. |
| `OVERLEAF_ALLOW_PUBLIC_REGISTRATION` | `true`: everybody makes an account with a password, without an email check. `@<domain>`: only addresses of this domain, and the sign-up sends an activation email, so it needs a mail server. |
| `RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY` | Keys from Google. They stop programs that sign up many addresses. |

The address is not a secret: each HTTPS certificate stands in a public list, and strangers find the site within minutes. With an open sign-up they can make an account and use the computer for compiles.

On a server that is always on, put the compile folders (`data/overleaf/data/compiles` and `data/overleaf/data/output`) and the data folder of Docker (`/var/lib/docker`) on a disk partition without the database. A compile can fill the disk, because the size limit holds for one file and not for all files together.

## 6. Update and back up

A new version of the fork: get the new image (step 2), write its tag into `config/docker-compose.override.yml` and run `bin/up -d`. When the official version in the fork has changed, change `config/version` too. Make a backup before each update.

A backup needs three things: the database, the folder `data` and the settings.

```sh
bin/docker-compose stop sharelatex
bin/docker-compose exec -T mongo mongodump --db sharelatex --archive --gzip > mongo-backup.gz
sudo tar czf data-backup.tar.gz data/overleaf data/redis data/git-bridge
bin/backup-config ../mmi-latex-config-backup
bin/docker-compose start sharelatex
```

The copy of the settings holds all keys and passwords of the site. Do not put it into a repository.

To restore, stop `sharelatex` again, unpack `data-backup.tar.gz` and load the database:

```sh
bin/docker-compose exec -T mongo mongorestore --archive --gzip --drop < mongo-backup.gz
```

## 7. Problems

| What happens | Reason and fix |
|---|---|
| `invalid version` at the start | `config/version` holds the version of the fork. Write the official number, for example `6.3.4`. |
| The site shows "Our Overleaf Instance" | The line `OVERLEAF_APP_NAME` is still in `config/variables.env`. |
| The site does not start, and the log says `GITHUB_SYNC_ENABLED needs SANDBOXED_COMPILES=true` | `SERVER_PRO=true` or `SIBLING_CONTAINERS_ENABLED=true` is missing in `config/overleaf.rc`. |
| A repository is missing in "Import from GitHub" | It belongs to an organization that has not allowed the app. See step 4. |
| GitHub says that the `redirect_uri` is not correct | The callback URL of the OAuth app and `OVERLEAF_SITE_URL` are not the same address. |
| The login page comes back after a correct password | `OVERLEAF_SECURE_COOKIE=true` is set, but the page is open over `http`. |
| `jq: command not found` in the build | Install `jq` and start the build again. |

`bin/logs web` shows the log of the site, and `bin/doctor` checks the settings.
