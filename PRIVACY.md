# Privacy Policy

**Effective date:** December 19, 2026  
**Product:** Habit Tracker (v7.0.0)  
**Operator / Contact & Grievance Officer:** Ashutosh Chopde — `ashutoshchopde@gmail.com`

## Summary

**No app backend receives your habit records. The hosting provider processes standard request logs under its own privacy policy.**

Habit Tracker is a static, offline-capable Progressive Web App (PWA) with no user accounts, no advertising SDKs, no third-party analytics, and no application database server.

## 1. What Is Stored on Your Device

All personal content you create lives in your browser's local storage layers on your device:

- **Habit records & history:** habit definitions, schedules, daily completions, measured progress, rest days, notes, and streaks.
- **To-Do planner tasks:** task titles, due dates, recurrence rules, and completion states.
- **Preferences & customization:** theme, accent color, text-size preference, week-start day, Stats disclosure preferences, and quick-log favourites.
- **Automatic restore points:** local backup snapshots maintained inside browser storage for rollback convenience.

Persistence uses browser **IndexedDB** by default, falling back to browser **localStorage** (or temporary in-memory storage) only if IndexedDB cannot be opened.

### Default At-Rest Encryption Notice

By default, live browser records are **unencrypted at the application layer** and rely on your operating system's and browser profile's built-in security (for example, full-disk encryption and OS account lock).

For additional local at-rest protection, you can opt into the **Device data protection vault** in **Settings**. When enabled, app-owned records are encrypted before persistence using AES-GCM (256-bit keys) with a PBKDF2-HMAC-SHA-256 derived key (600,000 iterations), a fresh 96-bit IV per record, and a five-minute auto-lock. Your passphrase is never stored or recoverable. The small theme bootstrap preference stays outside the vault so the app renders the right theme before unlock.

## 2. Network Requests & Hosting Logs

Although Habit Tracker sends **no habit content** to an app backend, loading a web app requires network requests:

- **Hosting provider (GitHub Pages):** When your browser fetches HTML, CSS, JavaScript, icons, or updates, GitHub Pages processes standard HTTP request and security metadata (such as IP address, timestamp, user agent, and requested path). That metadata is handled by GitHub under the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-privacy-statement).
- **Service Worker refreshes:** The app's Service Worker makes same-origin `GET` requests to keep the cached app shell up to date.
- **Referrer & origin restrictions:** A strict `no-referrer` policy prevents outbound navigation from disclosing page paths or query strings, and the Content Security Policy restricts scripts and `connect-src` requests to `'self'`.

## 3. Backups & Exported Copies

- **Plaintext vs. encrypted exports:** JSON exports are plaintext unless you explicitly choose an encrypted export (AES-GCM 256-bit, PBKDF2-HMAC-SHA-256 at 600,000 iterations, format version 3).
- **Passphrases:** Export passphrases are never stored and cannot be reset or recovered by the maintainer.
- **External copies:** Files you download, email, or copy to cloud storage leave Habit Tracker's control. You are responsible for safeguarding and deleting those copies separately.

## 4. Your Rights & How to Erase Your Data

Because Habit Tracker does not operate a user-account backend, you exercise access, portability, correction, and erasure directly on your device:

- **Access & portability:** Export your full dataset at any time via **Settings → Export / Backup** (JSON, CSV, or ICS).
- **Correction & deletion:** Edit or delete individual habits and tasks inside the app. Deleting a habit removes its history and replaces app-managed automatic restore points.
- **Full erasure:** Use **Settings → Erase all data** (or the two-step erase action on the locked vault screen) to permanently delete all app-owned local records, preferences, and restore points from this browser profile. You can also clear site data and cached assets through your browser settings.

Users covered by India's Digital Personal Data Protection (DPDP) Act, the EU/UK GDPR, or comparable privacy laws may also send privacy questions, access clarifications, or grievance requests to `ashutoshchopde@gmail.com`.

## 5. Health & Wellness Notice

Habit Tracker is a general-purpose personal organization and routine-tracking tool. It does not provide medical advice, diagnosis, treatment, or clinical monitoring.

## 6. Changes to This Notice

Updates to this policy are committed to the repository and reflected by the effective date above. For technical control mappings, see [`docs/PRIVACY_SECURITY_COMPLIANCE.md`](docs/PRIVACY_SECURITY_COMPLIANCE.md) and [`SECURITY.md`](SECURITY.md).
