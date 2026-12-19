# Habit Tracker v6.0.0 — Public launch readiness

This checklist separates repository changes from GitHub settings and release actions that must happen after the launch-preparation pull request is merged.

## Repository and product checks

- [x] Application version is `6` in `src/app.js`.
- [x] Service-worker cache is `habit-tracker-v15`.
- [x] README includes the live app link, installation instructions, product features, privacy architecture, real desktop/iPhone-emulation screenshots, and the short demo GIF.
- [x] Release notes are prepared in [`docs/releases/v6.0.0.md`](releases/v6.0.0.md).
- [x] Changelog includes the v6.0.0 feature summary.
- [x] Security documentation distinguishes local habit storage from the service worker's same-origin resource requests.
- [ ] Merge the launch-preparation pull request after review.
- [ ] Confirm the pull request's checks pass and the post-merge workflow on `main` succeeds.
- [ ] Open the live app on desktop and mobile; verify Today, Stats, Settings, add/edit habit, completion, import/export, and offline app-shell fallback.
- [ ] Verify README screenshots and demo GIF load on the repository page.

## GitHub repository presentation

Update the repository's **About** details:

**Suggested description**

> Privacy-first, offline-capable habit tracker. Your habit data stays on your device. No accounts, cloud sync, or third-party tracking. Built with vanilla JavaScript.

Keep the existing GitHub Pages website URL:
`https://ashutoshchopde.github.io/habit-tracker/`

Upload the 1280 × 640 JPEG supplied with this launch handoff as the repository's **Social preview**. Follow [`docs/SOCIAL_PREVIEW.md`](SOCIAL_PREVIEW.md). The dashboard artwork in that promotional image is illustrative; the README screenshots are the actual captured app UI.

## Publish v6.0.0

Do this only after the launch-preparation PR is merged and the post-merge CI workflow on `main` is successful.

1. Create the annotated tag `v6.0.0` on the reviewed merge commit on `main`.
2. Push the tag to GitHub.
3. Create a GitHub Release for tag `v6.0.0`.
4. Use [`docs/releases/v6.0.0.md`](releases/v6.0.0.md) as the release description.
5. Mark it as the first public release; do not mark it as a pre-release.
6. Verify the release page and tag are visible from the repository's **Releases** link.

The release notes are prepared but the tag and GitHub Release have not been published by this checklist.

## Community readiness (recommended before announcing widely)

- [ ] Enable **Discussions** in repository Settings → General → Features.
- [ ] Create the **Ideas** and **Q&A** categories to match the existing discussion templates.
- [ ] Publish a short Welcome discussion explaining the app's privacy model, how to try it, and how to contribute.
- [ ] Keep the first public issue backlog small and actionable; label suitable starter tasks `good first issue`.

## Suggested launch announcement

> Habit Tracker v6.0.0 is now available: a privacy-first, offline-capable habit tracker built with vanilla JavaScript. No account, cloud sync, or third-party tracking. Try it at https://ashutoshchopde.github.io/habit-tracker/ and explore the source on GitHub.

## Scope guardrails

Keep the launch focused on trust, clarity, and contributions. Do not add analytics, accounts, or cloud sync as part of this launch. Explain browser-storage limitations clearly and remind users to export backups regularly.
