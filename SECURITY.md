# Security Policy

## Architecture & Threat Model

Habit Tracker is a static, client-side Progressive Web App with no backend application server and no user accounts.

- **Local habit data:** Production persistence uses an app-owned IndexedDB database in the browser. If IndexedDB cannot be opened, the storage adapter has a documented browser localStorage fallback (and can degrade to memory if neither backend is available). Habit records, notes, preferences, quick-log favourites and automatic restore points remain client-side; the app does not send habit content to an application backend.
- **Hosting metadata:** The PWA is a static site hosted on GitHub Pages. A browser must request pages and application assets from the host, and the hosting provider may process ordinary request/security metadata under its own service terms and privacy policy. The app's service worker also makes same-origin GET requests to refresh the app shell and assets. “No app backend receives habit records” is accurate; “the website makes no network requests” is not.
- **No third-party tracking:** The application does not include analytics or third-party tracking scripts. Its Content Security Policy restricts executable scripts and connections to the app's own origin (`connect-src 'self'`); a `no-referrer` meta policy prevents outbound navigation from disclosing page paths/query strings as referrer data.
- **Offline behavior:** Previously cached app resources can remain available offline. A network connection is needed to fetch or refresh resources that are not already cached.
- **Encrypted backups:** JSON exports are plaintext unless the user chooses encryption. New encrypted exports use format version 3 with Web Crypto AES-GCM (256-bit keys), PBKDF2-HMAC-SHA-256 at 600,000 iterations, a randomly generated 16-byte salt and 12-byte initialization vector. Version 3 authenticates its export purpose, format version, KDF and iteration count as AES-GCM additional authenticated data (AAD). Version 2 exports (600,000 iterations, no AAD) and pre-versioned exports (fixed 100,000 iterations, no AAD) remain readable for backwards compatibility. New encrypted-export passwords must contain at least 12 characters. Passwords are not stored by the app and cannot be recovered by the maintainer.
- **Portability and erasure:** JSON export/import includes habit records, notes, activity and goal history, Trends disclosure preferences and quick-log favourites. Settings provides an explicit action to erase all `ht:`-namespaced local app records, preferences and restore points. Deleting one habit also removes its history and replaces automatic restore points so that deleted habit data is not retained in those app-managed backups. Files already downloaded, shared or copied outside the app must be deleted separately by the user.
- **Import validation:** Imported JSON backups, preference values, quick-log favourites and custom themes are validated and sanitized before they are written to browser storage.

By default, live browser records are stored without application-level at-rest encryption. Users can opt into the Device data protection vault in Settings. The vault encrypts app-owned records before persistence using AES-GCM with a passphrase-derived PBKDF2-HMAC-SHA-256 key (600,000 iterations), prompts on startup, and automatically locks after five minutes of inactivity or backgrounding. The passphrase is not stored or recoverable. A separate encrypted JSON backup is still required. The vault does not protect data while unlocked from malicious same-origin code, extensions or malware, and the small theme bootstrap preference remains outside the vault.

## Supported Versions

Security fixes are applied to the latest version on the `main` branch. Browser storage and exported files are within the user's control; the app cannot erase files downloaded, shared or backed up outside its origin.

| Version | Supported |
| ------- | --------- |
| `main` (v7.0.0+) | Yes |
| Older snapshots (v6.x and earlier) | No |

## Reporting a Vulnerability

If you discover a security vulnerability—such as Cross-Site Scripting (XSS) via imported JSON/themes, CSV formula injection bypasses, Content Security Policy weaknesses, or service-worker cache issues—please report it responsibly:

1. **Do not open a public GitHub issue** with exploit details.
2. Use **GitHub Private Vulnerability Reporting** (under the repository's **Security → Advisories** tab) if enabled, or email the maintainer directly at **`ashutoshchopde@gmail.com`**.
3. Include a clear description of the issue, reproduction steps, and potential impact.

You can expect an acknowledgment within a few days and a fix once the issue is verified.

## Automated security validation and merge gates

Every pull request is checked by the required `lint` status check in `.github/workflows/ci.yaml`. The check includes:

- ESLint rules that reject dynamic code execution primitives such as `eval`, `Function`, and `javascript:` URLs.
- Dependency-free security regression tests for the Content Security Policy, safe DOM construction, service-worker origin/cache boundaries, immutable workflow action pins, CI token permissions, and repository ownership configuration.
- Gitleaks scanning of fetched repository history and pull-request changes. Pull-request comments and SARIF artifact uploads are disabled; the scan runs with read-only repository and pull-request permissions.
- Existing unit and browser smoke suites, including regression tests for unsafe themes, hostile display text, prototype-pollution inputs, CSV formulas, backup restoration, and cache isolation.

The workflow pins every third-party action to a full commit SHA, disables checkout credential persistence, and uses a read-only token. Dependabot checks the GitHub Actions ecosystem weekly.

The active `main` ruleset requires pull requests, an approval, code-owner review, approval of the latest push, resolved review threads, signed commits, the `lint` status check, and CodeQL/code-quality thresholds. The valid owner file is `.github/CODEOWNERS`. Keep the `lint` job name stable because it is the required status-check context.

The scheduled/manual workflow `.github/workflows/security-alerts.yml` inventories open Dependabot and code-scanning alerts with read-only `GITHUB_TOKEN` permissions and writes summary counts/links to the Actions job summary. GitHub documents that secret-scanning alert records cannot be read with `GITHUB_TOKEN`; review the repository's [Secret scanning alerts](https://github.com/ashutoshchopde/habit-tracker/security/secret-scanning) page manually or configure a separately approved GitHub App/PAT with read-only access. This workflow does not create, close, dismiss or modify alerts.

GitHub Pages cannot configure custom HTTP response headers for this repository. The direct Pages deployment therefore lacks enforced `X-Frame-Options` and CSP `frame-ancestors` protection while hosted on the default GitHub Pages domain. See [the deployed-host security decision](docs/DEPLOYED_HOST_SECURITY.md); do not claim anti-clickjacking protection from the HTML meta CSP alone.

These automated checks reduce risk but are not proof that code is secure. Review new network access, browser storage, import/export paths, DOM sinks, permissions, and dependencies as part of each change. Do not add a Gitleaks allowlist entry simply to make a scan pass; verify false positives and keep any exception narrowly scoped and documented.


## Privacy engineering controls and legal scope

The project includes code-level regression tests for data minimisation by architecture, same-origin network boundaries, export/restore portability, in-app erasure, storage sanitisation, and backup encryption. These are engineering safeguards, **not a legal-compliance certification**. Applicability of the GDPR, PIPEDA, Alberta PIPA, British Columbia PIPA or Quebec's private-sector privacy law depends on the organisation, users, processing activity, territorial scope and hosting arrangements. See [the privacy and security control matrix](docs/PRIVACY_SECURITY_COMPLIANCE.md).

Operational duties cannot be fulfilled by client-side tests alone. The site operator must determine the controller/organisation responsible for processing, publish an accurate privacy notice and contact route, document purposes and lawful authority where required, review GitHub Pages/hosting terms and cross-border handling, maintain an incident-response and breach-assessment process, and retain any required breach register. Do not interpret this repository's local-first architecture as an exemption from applicable privacy law.


## Device vault and browser at-rest protection

The optional Device data protection vault encrypts app-owned records before they are persisted. It uses AES-GCM authenticated encryption, a fresh 96-bit IV per record, record-key associated data, and PBKDF2-HMAC-SHA-256 at 600,000 iterations. New vault metadata is versioned and fixed to supported KDF parameters; the app never stores the passphrase or a recoverable key.

The unlock path fails closed for a wrong passphrase, invalid vault metadata, unavailable protected IndexedDB data or authenticated-record corruption. It does not silently fall back to an unprotected copy. Existing plaintext localStorage app records prevent vault activation until the user has reviewed/removed those legacy copies. The app keeps the theme bootstrap cache outside the vault because it contains presentation preference only.

The vault is opt-in. Users must first create a separate encrypted JSON backup and keep their passphrase safe; losing the passphrase makes the local vault records unrecoverable. The locked screen provides an explicit, two-step erase action so users can remove this browser's protected app records and then restore a separate backup. This erases data; it does not recover or decrypt it. The vault auto-locks after five minutes of inactivity or when the page has remained in the background for five minutes. This is browser-level protection against offline inspection of stored data, not protection from active same-origin script execution, browser extensions, malware, or a compromised unlocked device.

### Client-side trust boundaries

- **Same-origin script compromise:** the app's `script-src 'self'` policy blocks scripts from unapproved origins, but it cannot distinguish a legitimate app asset from a compromised script served by the same origin. Code executing in the Habit Tracker page can inspect or change the DOM, observe user input, and access the app's origin-scoped IndexedDB/localStorage. It can read plaintext records while the vault is disabled or unlocked, and can interact with the page while the vault is locked. A vault protects persisted records at rest; it is not an execution sandbox.
- **Sibling GitHub Pages projects:** `https://OWNER.github.io/project-a/` and `https://OWNER.github.io/project-b/` are different paths on the same origin. A script running in either page can access origin-scoped storage, including Habit Tracker's named IndexedDB database and localStorage keys, subject to the browser same-origin policy. A service-worker path scope does not partition IndexedDB or localStorage. Do not host mutually untrusted projects under the same `github.io` origin; use separate registrable domains/origins.
- **Browser extensions:** extensions permitted to run on the site can inspect or modify page content and user interactions. Extensions with broader host, scripting or site-data privileges may be able to inject code or access/exfiltrate site data. The app's CSP and vault cannot override permissions granted by the browser/user to an extension. Review extension publishers and requested site access, and avoid granting broad access to untrusted extensions.
- **Theme bootstrap cache:** the small `ht:theme:v1` entry remains outside the vault so the synchronous pre-paint scripts can apply appearance settings before the application modules load. The theme bootstrap cache contains appearance preferences only: theme mode, accent, preset and a validated custom palette. It is not an application-data or secret store. The pre-paint bootstrap bounds the serialized value to 8,192 JavaScript characters, rejects non-string preset identifiers, validates palette tokens, and rewrites the entry to a canonical allowlisted schema. The app loader applies the same size limit before parsing. Same-origin code can still overwrite this key, so never place habit data, notes, passphrases or other secrets in it.

These are explicit platform trust boundaries, not mitigations that can be enabled by a client-side toggle. A separate origin and browser/device security controls are required when hostile same-origin applications, privileged extensions or device malware are in scope.
