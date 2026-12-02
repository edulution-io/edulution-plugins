# edulution Plugins Repository

This repository contains a collection of **Docker Compose files** and **Traefik configurations** that cover various use cases. It is used for the installation of edulution extensions and can also be used to roll out applications independently.

## Contents of the repository

### 1. **Docker Compose files**

**Setup:** A customized Docker-Compose to be installed within edulution.

### 2. **Traefik configurations**

**Dynamic configurations:** YAML files that define dynamic routes, services and middlewares used for redirection within edulution.

Every Traefik configuration starts with a version header:

```yaml
# version: v1.0
# updated: 2026-08-06T00:00:00Z
```

edulution installations reconcile their local copy of the file against this header on startup and adopt the published config whenever the version differs from the one they last adopted. **Raise `version` whenever a change should reach existing installations** — a config edited without raising it is only picked up by new installs. The `updated` timestamp is informational and is not compared.

Between two version bumps an administrator may adapt the config locally, and those changes survive; the next bump replaces them. A file without a version header is never rolled out to existing installations.

## Repository structure

Plugins are grouped by edulution app under `apps/<app>/<container>/`. Each container directory holds the files that edulution-ui fetches at install time:

```
apps/
└── <app>/                       # e.g. filesharing
    └── edulution-<container>/    # e.g. edulution-eurooffice
        ├── docker-compose.yml    # required – the service definition
        ├── filesharing.yml       # optional – Traefik dynamic configuration
        └── <assets>/             # optional – static files the platform fetches at runtime
```

edulution-ui loads `docker-compose.yml` and the Traefik configuration from the latest [signed plugin catalog](#signed-plugin-catalog) when an application is installed; older edulution-ui versions still read them directly from `main` (raw GitHub). A container directory may also host other static assets that the edulution platform fetches at runtime — for example the SOGo webmail themes under `apps/mail/edulution-mail/sogo/`, which the platform reads to check for and apply theme updates.

## Available applications

| edulution app | Container directory | Purpose | Main image | Traefik route |
| --- | --- | --- | --- | --- |
| classmanagement | `edulution-veyon` | Classroom/PC management via Veyon WebAPI | `veyon/webapi-proxy` | – |
| desktopdeployment | `edulution-guacamole` | Clientless remote desktop gateway (Apache Guacamole) | `guacamole/guacamole`, `guacamole/guacd` | `/guacamole` |
| filesharing | `edulution-onlyoffice` | ONLYOFFICE document editor | `onlyoffice/documentserver` | `/docservice/` |
| filesharing | `edulution-collabora` | Collabora Online document editor | `collabora/code` | `/collabora` |
| filesharing | `edulution-eurooffice` | Euro-Office document editor (FOSS ONLYOFFICE fork) | `ghcr.io/euro-office/documentserver` | `/eurooffice/` |
| learningmanagement | `edulution-moodle` | Moodle learning management system | `ghcr.io/edulution-io/edulution-moodle` | `/moodle-app` |
| mail | `edulution-mail` | Mail stack (SOGo webmail) | `ghcr.io/edulution-io/edulution-mail` | `/sogo-mail` |
| wireguard | `edulution-wireguard` | WireGuard VPN gateway | `ghcr.io/edulution-io/edulution-wireguard` | – |
| edulution-manager | `edulution-manager-agent` | Management agent for edulution | `ghcr.io/edulution-io/edulution-manager/edulution-manager-agent` | – |

> The three `filesharing` editors are mutually exclusive alternatives – pick one as the active document editor.

## Configuration placeholders

Values inside the compose files use two different placeholder syntaxes that edulution-ui treats differently:

| Syntax | Example | Handling in edulution-ui |
| --- | --- | --- |
| `<...>` | `<EDULUTION_MAIL_HOSTNAME>` | Rendered as an **input field** in the installation dialog. The admin enters the value, which is then substituted into the compose file. |
| `${...}` | `${EDULUTION_EUROOFFICE_JWT_SECRET}` | Resolved from the **API environment** (`appConfigValues` / `process.env`). Secrets (passwords, JWT secrets, …) that have no value are **auto-generated** and persisted. Supports `${VAR:-default}` fallbacks. |

Rule of thumb: use `<...>` for values the admin must provide (hostnames, external URLs), and `${...}` for values that come from the edulution environment or should be generated automatically (secrets, passwords, tokens).

## Signed plugin catalog

A change merged to `main` reaches edulution installations only once it is part of a signed catalog. The catalog is `catalog.json`: every `*.yml` file under `apps/` with its contents, the commit it was built from and a version that only ever grows. It is published with its minisign signature `catalog.json.minisig` as the release `catalog-v<version>`. edulution-ui verifies the signature with the public key it ships, refuses a catalog older than the newest one it has accepted, and keeps using its last valid catalog when the newest one cannot be fetched or verified.

The signature states that a maintainer reviewed and released this content; it does not make the content safe. Review what you sign.

### Releasing a catalog

1. Merge the plugin change to `main`.
2. Run **Actions → Sign plugin catalog → Run workflow** on `main`. The workflow refuses any other branch.
3. The *Build catalog* job writes the diff of every `*.yml` under `apps/` since the previous catalog into its job summary.
4. A reviewer of the `plugin-catalog-signing` environment, other than the person who started the run, reads that diff and approves the *Sign and publish* job. Approving means having reviewed the diff.
5. The job signs `catalog.json`, verifies the signature and publishes the release `catalog-v<version>`.

Run the builder's tests locally with `node --test scripts/*.test.mjs`.

### Repository settings the signature relies on

Set by a repository admin; without them, anyone with write access can get content signed.

- **Ruleset on `main`:** changes only through a pull request with one approving review by someone other than the author, code owner review required (`.github/CODEOWNERS`), no force pushes, no deletion.
- **Environment `plugin-catalog-signing`:** required reviewers, *Prevent self-reviews* on, deployment branches limited to `main`. Secret `MINISIGN_SECRET_KEY`, variable `MINISIGN_PUBLIC_KEY`.
- **Immutable releases** on, so a published catalog and its tag cannot be changed.
- **Team access:** `release-managers` needs write access to count as code owner of `.github/` and `scripts/`.

### Key handling

Generate the key pair once, on a trusted machine: `minisign -G -W -p plugin-catalog.pub -s plugin-catalog.key`. The CI copy has no password (`-W`) because a password stored next to the key in the same environment adds nothing; keep an offline backup of the key encrypted. Store the contents of `plugin-catalog.key` as `MINISIGN_SECRET_KEY` and the second line of `plugin-catalog.pub` as `MINISIGN_PUBLIC_KEY`, and hand the public key to edulution-ui. Rotating the key needs an edulution-ui release that ships the new public key before the first catalog signed with it.

## Prerequisites

- **Docker:** Version 27.5.0 or newer
- **Docker Compose:** Version 2.32.0 or newer
- **Traefik:** Version v3.1 or newer
