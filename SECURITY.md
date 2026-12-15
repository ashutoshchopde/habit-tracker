# Security Policy

## Architecture & Threat Model

Habit Tracker is a static, client-side Progressive Web App with no backend application server and no user accounts.

- **Local habit data:** Habit records, completion history, notes, and preferences are stored in the browser's `localStorage` on the user's device. The app does not intentionally upload this data to a remote application service.
- **Service-worker network activity:** The service worker makes same-origin requests. It uses a network-first strategy for page navigation, falls back to the cached app shell when the network is unavailable, and attempts to fetch same-origin app assets while serving cached copies when available. The app therefore does make network requests; it is not accurate to describe it as making zero network requests after installation or caching.
- **No third-party tracking:** The application does not include analytics or third-party tracking scripts, and its Content Security Policy limits connections to the app's own origin (`connect-src 'self'`).
- **Offline behavior:** Previously cached app resources can remain available offline. A network connection is needed to fetch or refresh resources that are not already cached.
- **Encrypted backups:** JSON exports are plaintext unless the user chooses encryption. Optional encrypted exports use the Web Crypto API with AES-GCM (256-bit keys), with a key derived from the user's password using PBKDF2 and SHA-256 (100,000 iterations). The export uses a randomly generated 16-byte salt and 12-byte initialization vector. Passwords are not stored by the app and cannot be recovered by the maintainer.
- **Import validation:** Imported JSON backups and custom themes are validated and sanitized before they are written to local storage.

The local-storage design reduces server-side exposure, but it does not protect data from someone or software with access to the user's browser profile or device. Users should protect their devices and keep encrypted backup passwords safe.

## Supported Versions

Security fixes are applied to the latest version on the `main` branch.

| Version | Supported |
| ------- | --------- |
| `main` (v6+) | Yes |
| Older snapshots | No |

## Reporting a Vulnerability

If you discover a security vulnerability—such as Cross-Site Scripting (XSS) via imported JSON/themes, CSV formula injection bypasses, Content Security Policy weaknesses, or service-worker cache issues—please report it responsibly:

1. **Do not open a public GitHub issue** with exploit details.
2. Use **GitHub Private Vulnerability Reporting** (under the repository's **Security → Advisories** tab) if enabled, or contact the maintainer directly through their GitHub profile.
3. Include a clear description of the issue, reproduction steps, and potential impact.

You can expect an acknowledgment within a few days and a fix once the issue is verified.

## Automated security validation and merge gates

Every pull request is checked by the required `lint` status check in `.github/workflows/ci.yaml`. The check includes:

- ESLint rules that reject dynamic code execution primitives such as `eval`, `Function`, and `javascript:` URLs.
- Dependency-free security regression tests for the Content Security Policy, safe DOM construction, service-worker origin/cache boundaries, immutable workflow action pins, CI token permissions, and repository ownership configuration.
- Gitleaks scanning of fetched repository history and pull-request changes. Pull-request comments and SARIF artifact uploads are disabled; the scan runs with read-only repository and pull-request permissions.
- Existing unit and browser smoke suites, including regression tests for unsafe themes, hostile display text, prototype-pollution inputs, CSV formulas, backup restoration, and cache isolation.

The workflow pins every third-party action to a full commit SHA, disables checkout credential persistence, and uses a read-only token. Dependabot checks the GitHub Actions ecosystem weekly.

The active `main` ruleset requires pull requests, an approval, code-owner review, approval of the latest push, resolved review threads, signed commits, and the `lint` status check. The valid owner file is `.github/CODEOWNERS`. Keep the `lint` job name stable because it is the required status-check context.

These automated checks reduce risk but are not proof that code is secure. Review new network access, browser storage, import/export paths, DOM sinks, permissions, and dependencies as part of each change. Do not add a Gitleaks allowlist entry simply to make a scan pass; verify false positives and keep any exception narrowly scoped and documented.
