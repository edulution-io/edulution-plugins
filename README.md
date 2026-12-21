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

edulution-ui versions that read the catalog install `docker-compose.yml` files and Traefik configurations only from a signed catalog. Older edulution-ui versions still read them from `main`, and runtime assets outside the catalog, such as the SOGo themes, are always read from `main`: for those, merging to `main` is a release. The catalog is `catalog.json`: every `*.yml` file under `apps/` with its contents, the commit it was built from and a version that only ever grows. It is published with its minisign signature `catalog.json.minisig` as the release `catalog-v<version>`. edulution-ui verifies the signature with the public keys it ships, refuses a catalog older than the newest one it has accepted, and keeps using its last valid catalog when the newest one cannot be fetched or verified.

The signature states that a maintainer reviewed and released this content; it does not make the content safe. Review what you sign.

### What a catalog may contain

The builder refuses anything a reviewer could miss:

- YAML files must be named `*.yml`; `*.yaml` or other spellings of the extension fail the build instead of being left out.
- File contents may contain only LF line breaks, printable ASCII, the German umlauts `ÄÖÜäöüß` and the dashes `–` and `—`. YAML treats CR, NEL, U+2028 and U+2029 as line breaks, which a diff does not show, and other characters can be invisible, look like ASCII or take two columns, which hides content in the review. Extend the list in `scripts/build-catalog.mjs` only with characters that are one column wide and cannot be mistaken for another.
- No symlinks, and path segments made only of `A-Z a-z 0-9 . _ -` that do not start with a dot.

### Releasing a catalog

1. Merge the plugin change to `main`. For older edulution-ui versions and runtime assets this already releases it (see above).
2. Run **Actions → Sign plugin catalog → Run workflow** on `main`. The workflow refuses any other branch.
3. The *Build catalog* job takes as baseline the highest published `catalog-v*` release whose catalog verifies with a key in [`.github/plugin-catalog-keys`](.github/plugin-catalog-keys) and whose tag points at the catalog's commit. Releases that fail these checks are skipped and listed in the job summary. The job checks that `main` contains the baseline's commit, numbers the new catalog above the baseline and above every `catalog-v*` release or tag that is at most 1000 above the baseline or above another such number, and writes the diff between the baseline's contents and the new catalog into its job summary and the artifact `catalog-review`, together with the SHA-256 of `catalog.json`. The diff lists every added, removed and changed file and folds lines longer than 120 characters.
4. A reviewer of the `plugin-catalog-signing` environment, other than the person who started the run, reads that diff and approves the *Sign and publish* job within 30 days. Approving means having reviewed the diff.
5. The job checks that `catalog.json` has the reviewed SHA-256, signs it, verifies the signature with a trusted key, creates the tag `catalog-v<version>` at the built commit and publishes the release as the latest one.

Sign a catalog right after merging a change that raises a Traefik configuration's `# version:` header. Until then, installations on older edulution-ui versions adopt it from `main`, and once they upgrade to a catalog-reading version they would write the older configuration from the catalog back.

Re-running an old workflow run fails once a newer catalog exists; start a new run instead.

### Releases and tags

Do not create `catalog-v*` tags or publish any other release in this repository. A stray `catalog-v*` tag or release does not become a baseline, but its number is skipped: with immutable releases, GitHub never frees the tag name of a deleted release, and the tag ruleset keeps `catalog-v*` tags from being deleted. Numbers are counted upward from the baseline, and a gap of more than 1000 ends the count; the numbers above it are ignored and listed in the job summary. So a single stray tag cannot use up the version numbers, while a baseline that falls back to an older release, for example after a failed download, never lowers the version. To remove a stray tag anyway, a repository admin sets the tag ruleset to *Disabled*, deletes the tag and sets the ruleset back to *Active*.

**Known gap:** GitHub does not protect which release is marked *latest*, and edulution-ui currently downloads `catalog.json` from the latest release. Anyone with write access can mark an older signed catalog as latest, which a fresh installation without a stored catalog accepts, or publish an unrelated release as latest, which stops catalog updates. edulution-ui must therefore pick the highest `catalog-v*` release that verifies instead of following *latest*, and ship a minimum catalog version.

Run the scripts' tests locally with `node --test scripts/*.test.mjs`.

### Repository settings the signature relies on

Set by a repository admin; without them, anyone with write access can get content signed.

- **Ruleset on `main`:** changes only through a pull request with one approving review by someone other than the author, code owner review required (`.github/CODEOWNERS`), *Dismiss stale pull request approvals when new commits are pushed* on, *Require approval of the most recent reviewable push* on, no force pushes, no deletion, and no bypass actors.
- **Ruleset on tags `catalog-v*`:** no updates, no deletion, and no bypass actors. Creation stays allowed, because the workflow creates the tag.
- **Actions:** *Allow GitHub Actions to create and approve pull requests* off.
- **Environment `plugin-catalog-signing`:** required reviewers, *Prevent self-reviews* on, *Allow administrators to bypass configured protection rules* off, deployment branches limited to `main`. Secret `MINISIGN_SECRET_KEY`.
- **Immutable releases** on, so a published catalog and its tag cannot be changed.
- **Team access:** `release-managers` needs write access to count as code owner of `.github/` and `scripts/`. Grant it before enabling the ruleset and check that `gh api repos/edulution-io/edulution-plugins/codeowners/errors` reports no errors.

The trusted public keys live in `.github/plugin-catalog-keys`, not in Actions variables, because anyone with write access can change repository variables.

### Key handling

Generate the key pair once, on a trusted machine, with minisign 0.11 or 0.12: `minisign -G -W -p plugin-catalog.pub -s plugin-catalog.key`. minisign 2 creates SLH-DSA keys by default, which neither the workflow's minisign nor edulution-ui accepts; with minisign 2, add `-E` for an Ed25519 key. The CI copy has no password (`-W`) because a password stored next to the key in the same environment adds nothing; keep an offline backup of the key encrypted. Store the contents of `plugin-catalog.key` as the environment secret `MINISIGN_SECRET_KEY`, add the second line of `plugin-catalog.pub` to `.github/plugin-catalog-keys` through a pull request, and hand the public key to edulution-ui.

**Rotation:** first release edulution-ui with both the old and the new public key, since it re-verifies its stored catalog on every load. Add the new key to `.github/plugin-catalog-keys` next to the old one, store the new secret key and sign a catalog. Afterwards remove the old key from the file and from edulution-ui.

**Compromised key:** a leaked key can sign any content under any version, including one so high that installations refuse every later catalog. Remove the key from `.github/plugin-catalog-keys` and replace the secret right away, and ship an edulution-ui release that drops the key and resets the minimum catalog version it stored for that key. edulution-ui must keep that minimum per key for this to work.

## Prerequisites

- **Docker:** Version 27.5.0 or newer
- **Docker Compose:** Version 2.32.0 or newer
- **Traefik:** Version v3.1 or newer
