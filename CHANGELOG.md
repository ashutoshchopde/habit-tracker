# Changelog

All notable project changes are documented here.

## [Unreleased]

### Added
- Reusable generic lists managed from Settings, with editable items, configurable quantity presets, unit-aware totals, and task-level checklist snapshots.
- Expandable To-Do checklists with individual item completion, automatic task completion, and recurring-task reset/undo support.
- Immediate synchronization of reusable-list edits to linked pending recurring tasks, preserving checked state for unchanged items and task-specific quantity overrides; completed occurrences remain unchanged.

## [7.0.0] — 2026-12-19

### Added
- Replaced the fixed floating + overlay with an inline add row after the final visible habit or To-Do task, keeping completion controls unobstructed.
- Updated the Settings footer to show the application version and “Created with ❤️ by Ashu & AI”.
- Extracted Stats presentation, tabs, activity heatmaps, reliability overview composition, trends and habit summaries into `stats-view.js` with injected app dependencies and dedicated keyboard/navigation regression tests.
- Extracted per-habit Calendar rendering into `calendar-view.js` with an explicit application context and focused month, note, completion, rest-day and script-order regression tests.
- Extracted the Settings screen into `settings-view.js` with an explicit application context and focused control, backup, install, privacy and script-order tests.
- Optional passphrase-protected device data vault for app-owned IndexedDB/localStorage records, with AES-GCM authenticated encryption, PBKDF2-HMAC-SHA-256 key derivation, startup unlock, five-minute auto-lock, passphrase rotation, and explicit disable controls. The locked screen also offers a two-step erase-and-restore route for users who lose the passphrase.
- Scheduled/manual deployed-host security posture audit for HTTPS, CSP and response headers; documents GitHub Pages response-header limitations and the required proxy/host decision for full server-header enforcement.
- Privacy-complete JSON backups now include Trends disclosure preferences and quick-log favourites; import validates/restores them and clears stale app-namespaced keys.
- Settings now offers explicit, confirmed app-data erasure; deleting one habit also removes its note/activity/goal history and clears old automatic restore points before attempting a fresh snapshot.
- GDPR and Canadian privacy engineering control matrix with jurisdiction-specific operational follow-up requirements and limitations.

### Security
- New encrypted exports use versioned PBKDF2-HMAC-SHA-256 at 600,000 iterations with a 12-character minimum password; legacy 100,000-iteration encrypted exports remain supported.
- Added a no-referrer policy, expanded local-data erasure to legacy namespaced localStorage keys, and made import clean stale local browser copies when IndexedDB is the active backend.
- Added required GDPR/PIPEDA/provincial privacy-control regression tests to CI.
- Per-habit quick-log favourites for measured habits, with local persistence, a four-favourite limit, accessible removal controls, and no progress write until a favourite is selected.
- Scroll-edge fades on the main PWA content area that track the actual top/bottom scroll position.
- Explicit rolling SLO guidance that defines the last seven complete days, excludes today and rest/unscheduled dates, and explains error budget versus consecutive streaks.
- Personal Reliability Overview separates SLO attainment, remaining error budget, and current/best consecutive streaks into distinct metrics.
- Per-habit quantitative and duration tracking with validated daily targets, additive progress logging, partial/completed states, and a compact Today progress indicator. Duration is entered in minutes and stored as seconds.
- Subtle, preference- and capability-guarded haptic feedback when marking or undoing a planned rest day.
- Native keyboard-operable overdue-backup action button with preserved warning styling and export-sheet behavior.
- Native semantic picker controls for theme, appearance, week-start, accent presets and habit packs, with explicit selected states and visible keyboard focus.
- Accessible app-owned alert, confirmation and password sheets for import, restore, deletion and validation flows; blocking browser-native JavaScript dialogs are no longer used.
- iOS HIG visual foundation with semantic typography, a collapsing large title, toolbar Add action, consistent SVG navigation icons, flat system palettes, inset-grouped Settings controls, and accessible native-style switches.
- More compact Today layout removes repeated time-of-day heading cards and combines Search and Filter into one accessible toolbar action while retaining both panel controls.
- Today time-of-day carousel creates pages only for populated slots (including a single Anytime-only page), carries incomplete Anytime habits through their completion slot, hides them from later slots, and prioritizes unfinished habits including pending carryovers.
- Friendly time-of-day choices with expressive icons, clear labels, short descriptions, and matching Today carousel headings.
- Forgiving 7-day and 30-day progress insights with proportional partial-activity credit.
- Date-aware Today navigation with a daily progress card and collapsible search/category controls.
- Swipeable, responsive Today time-of-day panels with native scroll snapping, dynamically populated Morning/Afternoon/Evening or Anytime pages, and pending-task carryover.
- Seven-day activity dots with partial/rest/missed/pending states and recent-streak context.
- iPhone-oriented floating translucent navigation, safe-area-aware controls, 16pt compact and 20pt regular content margins, and progressive blur fallbacks.
- Scalable rem-based app typography, wrapping for long content, and global Reduce Motion support.
- 44pt minimum interactive targets, including the narrow-phone calendar grid; distinct shape/outline cues for activity states; high-contrast habit initials and completion marks.
- Persistent, dismissible notifications for explicit status and recovery actions; Today habit completion and unmarking stay inline without interrupting toasts.
- Planned rest-day markers and recovery insights, without rewriting history or changing existing streak calculations.

## [6.0.0] — first tagged release

The first public release baseline, aligned with application version 6.0.0.

### Highlights

- Private, local-first habit tracking with browser-local storage and no user accounts.
- Daily, weekday, weekend, weekly, fortnightly, custom-frequency, and selected-day schedules.
- Completion history, current and best streaks, grace days, notes, monthly heatmaps, and progress insights.
- Starter habit packs, light/dark/system appearance, built-in palettes, and custom themes.
- JSON import/export, optional password-encrypted exports, CSV export, calendar export, and rotating local backups.
- Installable Progressive Web App with cached app-shell support for offline use.
- Browser-backed unit and Playwright tests, CI checks, and reproducible product screenshot capture.

### Privacy and security notes

Habit records stay in browser storage. The service worker makes same-origin requests for navigation and cached asset refreshes; the app does not include analytics or third-party tracking. See [SECURITY.md](SECURITY.md) for the precise architecture and encrypted-export details.
