# Deployed host security headers

## Current hosting constraint

The production site is published at `https://ashutoshchopde.github.io/habit-tracker/` using GitHub Pages.

GitHub Pages does not provide a per-repository response-header configuration surface. A repository file such as `_headers`, `.htaccess` or a custom server config cannot inject arbitrary response headers on the hosted Pages response. GitHub staff have confirmed the limitation in the [GitHub Pages HTTP headers discussion](https://github.com/orgs/community/discussions/54257). This is a hosting limitation, not a setting that can be fixed by adding another HTML meta tag.

The app already sends a restrictive HTML meta CSP and a `no-referrer` meta policy. The CSP is enforced for supported directives, but **a CSP meta tag cannot provide the `frame-ancestors` directive**. Nor can a meta tag replace `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` or an HTTP `Strict-Transport-Security` response header.

## Response-header target policy

When the app is served through a host or edge proxy that supports response-header configuration, use a policy similar to:

| Header | Target |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000` after confirming HTTPS is stable; do not add `includeSubDomains` or `preload` until every affected subdomain is verified |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| CSP response header | Retain the app's directives and add `frame-ancestors 'none'` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |

Do not add `Access-Control-Allow-Origin: *`; the app does not need cross-origin API access. Do not set `Cross-Origin-Embedder-Policy: require-corp` without testing every resource and PWA capability first.

## Automated deployed-site audit

Run:

```bash
node tests/deployed-security-headers.cjs
```

The script verifies HTTPS, a successful response, the deployed CSP directives and the no-referrer policy. It also reports the actual HTTP response headers for HSTS, MIME sniffing, framing, Permissions Policy and opener isolation. Missing response headers are emitted as warnings because the current GitHub Pages host cannot be configured per repository to add them; they are not represented as passing controls.

The scheduled/manual workflow `.github/workflows/security-posture.yml` runs the same check from GitHub-hosted runners. A green result means the deployed page and meta policies passed, **not** that all recommended response headers are present.

## Deployment decision

For a production release requiring full response-header enforcement, put the site behind a controlled edge proxy (for example, a Cloudflare Worker/zone with response-header rules) or move it to a static host with header-file support. That requires control of the domain/DNS and a tested deployment change; this repository cannot perform that infrastructure change on its own.

Before enabling long-lived HSTS, verify all hostnames and subdomains under the chosen domain, configure HTTPS redirects, and test the app's service worker and backup/download flows through the proxy. Preserve same-origin asset requests and the existing CSP.

## Inline-style CSP hardening

The app now sets `style-src-attr 'none'` in its HTML meta CSP. This blocks inline `style="..."` attributes and style-attribute assignment paths such as `setAttribute('style', ...)` or `element.style.cssText = ...`. Runtime source is regression-tested to keep those patterns out.

The policy still permits direct, property-level style updates such as `element.style.color = ...` and `element.style.setProperty(...)`; this is the supported CSSOM path for runtime presentation updates. See the [CSP `style-src-attr` reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src-attr) for the distinction.

**Important: `style-src 'unsafe-inline'` has not been removed.** It remains temporarily necessary for validated theme preset/custom-theme CSS emitted through the dynamic `<style id="theme-override">` element by the pre-paint bootstrap and Settings controller. Theme values are normalized and contrast-checked before CSS is produced.

To remove the remaining `'unsafe-inline'` permission safely in a future pass:

1. Replace selector-based theme CSS generation with a validated per-mode CSS custom-property map, then apply only the active theme values through direct `document.documentElement.style.setProperty(...)` calls when the effective theme changes.
2. Remove the dynamic `<style id="theme-override">` element once both preset and custom-theme behavior are covered without style blocks.
3. Tighten the policy to `style-src 'self'; style-src-elem 'self'; style-src-attr 'none'` and verify pre-paint light/dark rendering, system-theme changes, custom-theme persistence, contrast, and the complete Chromium/Firefox/WebKit matrix.

Do not add a static nonce or a fixed hash as a substitute for safe runtime theme handling: GitHub Pages cannot generate per-response nonces, and custom theme CSS is user-configurable.
