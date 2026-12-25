# Deployed host security headers

## Decision — retain GitHub Pages temporarily; do not claim complete anti-clickjacking protection

The production site is published at `https://ashutoshchopde.github.io/habit-tracker/` using GitHub Pages.

GitHub Pages does not provide repository-level HTTP response-header configuration. A repository file such as `_headers`, `.htaccess` or a custom server config cannot inject arbitrary headers into the Pages response. GitHub's [Pages HTTP headers discussion](https://github.com/orgs/community/discussions/54257) documents this hosting limitation.

Consequently, the current direct GitHub Pages deployment **does not provide effective response-header anti-clickjacking protection**. The HTML meta CSP can restrict what Habit Tracker itself embeds, but it cannot enforce `frame-ancestors`. The app may still be embedded by another origin because `X-Frame-Options` and the CSP response-header directive are absent.

Do not add a meta `X-Frame-Options`, meta `frame-ancestors`, JavaScript frame-buster or invented `_headers` file. None is a reliable server-side replacement for the missing response headers.

**Decision for v7 hosting:** keep the existing GitHub Pages hostname for the current rollout so installed PWA origin and existing local data are not silently changed. For a release requiring complete response-header enforcement, migrate to a header-capable host or controlled edge proxy behind a domain under the operator's control. This is a deployment/infrastructure change, not something a repository commit can enforce on `github.io`. Because browser storage is origin-scoped, the hosting migration must include an export/backup and user-led restore plan before switching origins. No DNS or production-host change is made by this code PR.

## Target response-header policy

Apply at the edge/host once a controlled domain and header-capable origin are selected:

| Header | Target |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000` after confirming HTTPS is stable; do not add `includeSubDomains` or `preload` until every affected hostname is verified |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| CSP response header | Retain app directives and add `frame-ancestors 'none'` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |

Do not add `Access-Control-Allow-Origin: *`; the app does not need cross-origin API access. Do not set `Cross-Origin-Embedder-Policy: require-corp` without testing every resource and PWA capability first.

## Current deployed-site audit

Run:

```bash
node tests/deployed-security-headers.cjs
```

The scheduled/manual workflow `.github/workflows/security-posture.yml` verifies HTTPS, the deployed version, HTML-meta CSP supported directives, no-referrer policy and actual HTTP response headers.

A green audit means the page and checked policies are available; it does **not** mean missing response headers are enforced. Missing `X-Frame-Options`, `X-Content-Type-Options`, Permissions Policy and cross-origin isolation headers must remain visible as warnings while direct GitHub Pages hosting is used.

## CSP inline-style hardening

The app now uses:

```http
style-src 'self'; style-src-elem 'self'; style-src-attr 'none'
```

Theme preset/custom-theme values are validated and applied only through individual CSS custom-property updates using `document.documentElement.style.setProperty(...)`. Runtime theme selection no longer creates a dynamic `<style>` block or injects CSS text. Inline style attributes, `cssText` and style-attribute setters remain prohibited by regression tests.

The Settings controller and synchronous pre-paint bootstrap both clear the known theme-token set before applying the active palette. Mode changes reapply the matching light/dark token map, preserve accessible foreground contrast, and restore the active mode after calculating both `theme-color` meta entries. The shipped stylesheet remains the fallback for tokens not specified by a custom theme.

Direct CSS property updates are permitted by `style-src-attr 'none'`; setting the entire style attribute or `cssText` is blocked. See [MDN's style-src-attr reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src-attr) for the distinction.

Do not add a static nonce or fixed hash as a substitute for safe runtime theme handling: GitHub Pages cannot generate per-response nonces, and custom theme CSS is user-configurable.
