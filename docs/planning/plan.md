# Runtime Reliability and Architecture Remediation Plan

## Current execution checkpoint — 29 December 2026

**Verified main:** `de85c8b90a6f61d2ee698b4f8c59ea6cd3798c9c` (PR #338; latest main checkpoint).  
**Latest deployed runtime commit:** `50ec60a1796ea64ce79d19816454b18eef06b52f` (PR #336; Pages run 169 passed build, deployment and post-deploy acceptance). PRs #337–#338 changed smoke/test assertions only; no runtime deployment was needed.  
**Application/package version:** `7.0.0`.  
**Open pull requests:** 0. **Open issues:** [#288 Pillow advisory follow-up](https://github.com/ashutoshchopde/habit-tracker/issues/288), [#170 physical-device PWA acceptance](https://github.com/ashutoshchopde/habit-tracker/issues/170), and [#58 VoiceOver/TalkBack validation](https://github.com/ashutoshchopde/habit-tracker/issues/58).  
**Latest post-merge main CI:** [CI run 1760](https://github.com/ashutoshchopde/habit-tracker/actions/runs/52511551960) for `de85c8b` completed successfully; all six jobs passed.  
**Latest Pages deployment:** [run 169](https://github.com/ashutoshchopde/habit-tracker/actions/runs/52509930597) passed for PR #336 runtime commit `50ec60a`, including build, deployment and post-deploy acceptance. No Pages run was required for the test-only follow-up PRs #337–#338.

**Recent merged product/quality work:** PR #332 Stats interactivity; #333 excused-day consistency; #334 streak recovery/calendar boundaries; #335 dependency update; #336 Stats usability and reduced cognitive load; #337 Stats Overview disclosure smoke coverage and #338 Category Insights smoke assertion corrections. All are merged. Main CI is green.

**Step 8:** Complete through PR #242 (8A–8F). Models, stores, views, controllers, shared utilities, data, bootstrap scripts, styles and icons are organized under their dedicated directories.

**Step 9:** Complete through PR #248 (9A–9F). The current `src/app.js` is 3,702 lines; five module-scoped mutable bindings remain in the composition root. Do not reopen broad extraction solely to reduce line count; make another change only for a concrete coupling, testability or lifecycle defect.

**Release acceptance still pending:** physical iOS Safari/installed-PWA and Android Chrome/installed-PWA validation under [#170](https://github.com/ashutoshchopde/habit-tracker/issues/170), and hands-on VoiceOver/TalkBack evidence under [#58](https://github.com/ashutoshchopde/habit-tracker/issues/58). Automated browser/axe checks do not substitute for these manual gates.

**Security advisory follow-up:** [#288](https://github.com/ashutoshchopde/habit-tracker/issues/288) tracks CVE-2026-137940 in the CI-only, hash-pinned Pillow 13.0.0 dependency used for demo GIF generation. PNG-signature validation is an interim mitigation, not a patched dependency. Upgrade only after verifying the upstream fixed release and refreshing the exact wheel hash.

**Repository hygiene:** branch inventory counts in older notes are historical. Classify branch ancestry and unique commits before any deletion; do not delete a branch solely because it looks historical or its associated PR is closed.

**Original planning date:** 20 December 2026 (historical plan baseline).  
**Baseline branch:** \`main\`  
**Original remediation baseline:** `8959fc1d117aa0ddcda4e68fb3fa540f3cdb0a20` (PR #247 merge; historical and superseded by the verified checkpoint above)
**Execution model:** test-first, small sequential pull requests, full CI before each merge  
**Scope:** service-worker correctness, error visibility, cryptographic hardening, lint coverage, script loading and application-controller decomposition.

---

## 1. Executive summary

Deliver these changes incrementally. Do not combine the Service Worker fix, storage diagnostics, crypto format change, and controller extraction into one large refactor.

**Recommended order**

1. Fix Service Worker fetch-event lifetime handling and invalid offline responses.
2. Tighten ESLint's global scope and catch-variable checks; enable the requested correctness rules.
3. Make storage and application failures diagnosable without persisting or transmitting user data.
4. Add authenticated metadata to a new encrypted-backup format version and make Base64 conversion linear/chunked.
5. Remove avoidable render-blocking script execution while preserving the existing dependency order and early theme initialization.
6. Extract feature controllers from \`app.js\`, one feature boundary per PR.
7. Reassess ES modules/bundling after the controller boundaries are stable. Keep the current no-build runtime as the default until an ADR demonstrates a concrete benefit from a bundle.

**Do not** change persisted habit/task schemas, remove old backup compatibility, rewrite the application, or introduce remote telemetry as part of this work.

---

## 2. Verified baseline

The following inventory was measured against \`main\` at \`68578102e943d878faabb79a00f785b9bb6eae00\`, not copied from an older planning snapshot.

| Area | Current baseline |
|---|---|
| \`sw.js\` | Non-navigation fetch handler registers \`waitUntil()\` from inside a later Promise callback and can resolve \`respondWith()\` to \`null\` on an offline cache miss. |
| Navigation fetch path | \`handleNavigation()\` also calls \`event.waitUntil()\` after awaiting a network/timeout race. Audit this sibling lifetime issue in the same Service Worker workstream. |
| \`app.js\` | 5,247 lines, approximately 215 KB of UTF-8 source, 44 catch blocks; 7 empty/comment-only catches in the current source. |
| \`storage.js\` | 1,100 lines, 42 catch blocks; 20 empty/comment-only catches in the current source. |
| \`index.html\` | 34 external classic scripts: 2 in \`<head>\`, 32 in \`<body>\`; none currently has \`defer\`, \`async\`, or \`type="module"\`. |
| \`eslint.config.cjs\` | Service Worker globals are included for every \`**/*.js\` file; \`caughtErrors\` is set to \`none\`. |
| \`backup-crypto.js\` | New encrypted backups use format version 2, AES-GCM-256 and PBKDF2-HMAC-SHA-256 at 600,000 iterations. Pre-versioned backups retain a fixed 100,000-iteration legacy path. AES-GCM currently has no backup-header AAD. |
| \`scripts/build-pwa.cjs\` | Copies discovered static assets, fingerprints source assets and generates the Service Worker cache/asset list. It does not currently bundle application scripts. |
| Existing tests | Service Worker navigation behavior is covered in \`tests/pwa-regressions.cjs\`; encrypted backup coverage is in \`tests/backup-crypto.cjs\`; browser/storage behavior is covered by the existing smoke and storage suites. |

The catch counts above are a working inventory, not an instruction to eliminate every empty catch. Some cleanup and shutdown paths are intentionally best-effort. Each catch must be classified by behavior before it is changed.

---

## 3. Engineering principles

1. **Tests first:** add a regression that fails for the reported defect before changing production code.
2. **Preserve semantics:** retain cache strategy, existing data formats, error propagation and user-visible behavior unless a deliberate change is documented.
3. **One owner per responsibility:** models own domain rules, stores own persistence, views own presentation, controllers own feature orchestration, and \`app.js\` composes them.
4. **No silent data loss:** storage, migration, import, restore and vault failures must either be surfaced safely or explicitly classified as benign.
5. **Privacy by design:** diagnostics stay in memory on the device; never record habit names, task titles, record keys, backup contents, passwords, raw cryptographic material or full exception messages.
6. **No risky parallel edits:** changes that touch \`sw.js\`, \`storage.js\`, \`app.js\`, \`index.html\` or the build pipeline should be sequenced unless the file sets are demonstrably disjoint.
7. **Merge discipline:** one focused PR at a time; full PR CI must pass; inspect the exact head SHA and verify the GitHub-generated merge commit after merging to protected \`main\`.

---

## Historical execution status — 19 December 2026 (superseded by the current checkpoint above)

| Work item | Status | Evidence |
|---|---|---|
| Step 6A — To-Do controller | Complete | PR [#181](https://github.com/ashutoshchopde/habit-tracker/pull/181) merged; post-merge CI and Pages deployment passed. |
| Step 6B — Backup controller | Complete | PR [#182](https://github.com/ashutoshchopde/habit-tracker/pull/182) merged; quality, CodeQL, Chromium/Firefox/WebKit, storage, axe and Pages checks passed. |
| Step 6C — Habit detail controller | Complete | PR [#183](https://github.com/ashutoshchopde/habit-tracker/pull/183) merged at `7dab665`; post-merge CI and Pages deployment passed. |
| Step 6D — Composition cleanup | Complete | PR [#184](https://github.com/ashutoshchopde/habit-tracker/pull/184) merged at `b364718`; post-merge CI, Chromium/Firefox/WebKit, axe, storage, demo-assets, deployed security posture and GitHub Pages deployment passed. |
| Step 7 — ES-module/bundle ADR | Decision complete | [ADR-0001](../adr/0001-native-es-modules-without-bundling.md) selects native browser ES modules without a bundler; implementation is sequenced as Steps 7A–7F. |

---

## 4. Step-by-step implementation plan

### Step 0 — Establish regression baselines and the extraction map

**Priority:** P0 preparation  
**Files:** tests and this plan; no runtime behavior change.

Tasks:

- Capture the current Service Worker behavior for cache hit, online cache miss, offline cache hit, and offline cache miss.
- Add a Service Worker test harness that captures registered \`fetch\` listeners and records whether \`waitUntil()\` is called before the listener returns.
- Record the current \`index.html\` script order, script attributes and which head scripts are needed to apply the saved theme before first paint.
- Inventory all catch blocks in \`storage.js\` and \`app.js\`, recording the function, failure type, current fallback and whether the catch is intentionally best-effort.
- Inventory \`app.js\` functions and mutable state by feature: To-Do, backup/import/export, habit detail/calendar, settings, modal/lifecycle, and bootstrap/navigation.
- Map each candidate function's callers and dependencies before extraction. Identify state reads/writes, persistence calls, DOM access, event registration and teardown responsibilities.

**Acceptance criteria**

- Regression tests demonstrate the current Service Worker defects.
- The script-order test reflects the current 34-script baseline and records intentional pre-paint exceptions.
- The catch inventory has a disposition for every catch: rethrow, user-safe handling, diagnostic event, or documented intentional ignore.
- The controller map identifies one authoritative owner for each state slice and event listener.

---

### Step 1 — Fix Service Worker event lifetime and response correctness

**Priority:** P0 — fix first  
**Files:** \`sw.js\`, \`tests/pwa-regressions.cjs\` or a focused \`tests/service-worker-fetch.cjs\`, and \`package.json\` only if a new test file is registered.

#### 1.1 Register lifetime work synchronously

- Create the non-navigation \`networkPromise\` inside the fetch listener, before returning from the event handler.
- Register it with \`e.waitUntil(networkPromise)\` directly in the synchronous fetch-listener body.
- Keep cache refresh work in the Promise chain whose lifetime has already been registered. Do not call \`waitUntil()\` from a later \`.then()\` callback.
- Keep the fetched network response usable if the cache write fails. A best-effort cache update failure must not discard a valid network response.
- Keep the existing same-origin, GET-only scope and the current response/cache policy.

#### 1.2 Always resolve \`respondWith()\` to a Response

- Keep cache lookup and network fetch failure paths explicit.
- When there is no cached response and the network request fails, return \`Response.error()\` (or a deliberately chosen 503 response) rather than \`null\`.
- Never cache failed/non-successful network responses.
- Handle cache-open/cache-put failures without returning an invalid value from \`respondWith()\`.

#### 1.3 Audit navigation lifetime handling

- Review the navigation handler's post-\`await\` \`event.waitUntil()\` call. It has the same late-registration shape as the non-navigation issue.
- Ensure navigation cache writes are covered by a lifetime promise registered synchronously by the fetch listener, or are awaited as part of the Promise supplied to \`respondWith()\`.
- Preserve the bounded navigation timeout, cached app-shell fallback and 503 behavior when no app shell is available.

#### Required tests

- Cache hit returns the cached response even when the network is unavailable.
- Online cache miss returns the network response and refreshes the cache.
- Offline cache miss resolves to a valid error Response, never \`null\` or \`undefined\`.
- Non-successful network responses are not written to Cache Storage.
- Cache-write failure does not hide a successful network response.
- The fetch listener calls \`waitUntil()\` synchronously, before the listener returns.
- Navigation timeout, cached-shell fallback and no-shell 503 behavior remain correct.
- No cross-origin or non-GET request is intercepted by this handler.

**Acceptance criteria**

- The test suite proves there is no late \`waitUntil()\` registration in either fetch path.
- \`respondWith()\` always receives a Promise that resolves to a Response.
- \`npm run test:pwa\`, \`npm run lint\` and the full CI/browser matrix pass.
- The generated PWA build includes the corrected worker and its precache fingerprint changes as expected.

---

### Step 2 — Tighten ESLint globals and correctness rules

**Priority:** P1 — quick guardrail improvement  
**Files:** \`eslint.config.cjs\`, and only the source files identified by the new rules.

#### 2.1 Scope Service Worker globals

- Keep browser globals in the general browser JavaScript configuration.
- Remove \`globals.serviceworker\` from the shared \`**/*.js\` configuration.
- Add a dedicated \`files: ['sw.js']\` override that supplies Service Worker globals.
- Keep Node globals scoped to CommonJS test/config files as they are today.
- Keep \`sourceType: 'script'\` until a separately reviewed ES-module migration is approved.

#### 2.2 Make catch-variable checks useful

- Change \`caughtErrors\` from \`none\` to \`all\`.
- Use a narrow ignored-name convention such as \`caughtErrorsIgnorePattern: '^_'\` only for catch variables intentionally unused.
- Require an explanatory code comment for a deliberately ignored error; the underscore convention alone is not sufficient documentation.

#### 2.3 Enable the additional rules incrementally

Introduce and fix findings in small groups:

- \`eqeqeq: ['error', 'smart']\`
- \`no-var: 'error'\`
- \`prefer-const: 'warn'\`

Because CI runs ESLint with \`--max-warnings=0\`, a \`prefer-const\` warning still fails the lint job. Resolve the findings before merging; do not weaken the warning threshold to make the check green. In particular, migrate the legacy \`var\` declarations in \`theme.js\` to \`const\`/\`let\` with no behavior change.

**Required tests**

- \`npm run lint\` passes with zero warnings.
- A lint/config regression proves Service Worker globals are accepted in \`sw.js\` but rejected in ordinary browser scripts.
- Existing browser, Node and test-harness globals remain correctly scoped.
- No new \`eslint-disable\` directives are added merely to silence findings.

**Acceptance criteria**

- The shared browser config no longer exposes Service Worker-only APIs.
- Catch bindings are checked.
- All three requested rules are active with no outstanding warnings/errors.
- Full CI passes.

---

### Step 3 — Replace silent operational failure swallowing with local diagnostics

**Priority:** P1 — reliability and debuggability  
**Files:** \`storage.js\`, \`app.js\`, a small diagnostics helper only if needed, and focused storage/application tests.

#### 3.1 Classify before changing catches

Classify every empty catch into one of these groups:

| Classification | Required behavior |
|---|---|
| Expected cleanup/shutdown | May remain ignored; add a comment explaining why failure is benign. |
| Unsupported optional capability | Keep the graceful fallback; record only a safe category when useful. |
| Storage open/read/write/transaction failure | Preserve fallback or rejection semantics and record a diagnostic event. |
| Quota exhaustion | Preserve the explicit quota failure path and make it observable to the caller/diagnostics. |
| Migration/parse/corrupt record failure | Do not silently continue if that could lose or misinterpret user data; report a safe failure and preserve the original data. |
| Vault encrypt/decrypt/unlock failure | Fail closed; never downgrade to plaintext or suppress an integrity failure. |
| App orchestration failure | Keep the UI usable where safe, show a non-sensitive user message for an interrupted action, and record a safe diagnostic category. |

#### 3.2 Add a strictly local diagnostic buffer

- Prefer a small bounded in-memory ring buffer/counter over persistent telemetry.
- Record only an allow-listed event category, a safe error code/name, and a bounded timestamp/sequence value if needed.
- Do not record raw \`error.message\`, stack traces, storage keys, habit/task data, user-entered text, file contents, URLs, passwords, salts, IVs or ciphertext.
- Keep the buffer bounded (for example, the latest 50 events) and expose a read-only snapshot for tests/support diagnostics if a public API is required.
- Keep diagnostics in memory only: no localStorage, IndexedDB, backup inclusion, analytics service or network request.
- Avoid duplicate events when an error is already propagated to a higher-level handler.

#### 3.3 Preserve behavior and error contracts

- Re-throw operational errors when the caller must stop or roll back.
- Keep quota, IndexedDB abort and vault integrity failures distinguishable through safe codes.
- Preserve transactional rollback and the existing fallback backend behavior.
- Add comments to intentionally ignored cleanup catches, stating what is being cleaned up and why an error is harmless.
- Replace generic swallowed errors around user actions with a controlled UI error path; do not expose technical stack details to users.

#### Required tests

- Simulated \`QuotaExceededError\` increments the appropriate diagnostic and remains visible to the caller.
- IndexedDB open/read/write/abort failures do not disappear silently.
- Migration/corrupt-record failures preserve original records and report a safe category.
- Vault authentication/integrity failures remain fail-closed.
- Diagnostic ring buffer stays within its configured bound.
- Diagnostic snapshots contain no user values, record keys, raw error messages, stack traces or cryptographic fields.
- No diagnostic is written to persistent storage or sent over the network.
- Benign cleanup failures do not create noisy operational alerts.

**Acceptance criteria**

- Every remaining empty catch has an explicit benign rationale.
- All operational storage failures are observable without weakening data-integrity guarantees.
- Existing storage, backup/restore, vault, privacy and cross-tab tests pass.
- No personal data enters diagnostics.

---

### Step 4 — Harden encrypted backup metadata and Base64 conversion

**Priority:** P2 — bounded crypto change  
**Files:** \`backup-crypto.js\`, \`tests/backup-crypto.cjs\`, and backup-format documentation if required.

#### 4.1 Introduce a new encrypted-backup format version

- Do not retrofit AAD into version 2: existing v2 ciphertext was produced without AAD and must remain decryptable.
- Make new exports use a new version (proposed version 3).
- Define a deterministic UTF-8 AAD value that binds the backup domain/purpose plus the format \`version\`, \`kdf\` and \`iterations\`.
- Pass the same canonical AAD to AES-GCM during encryption and decryption.
- Validate version/KDF/iteration metadata before deriving the key or decrypting.
- Preserve exact read compatibility for version 2 and the pre-versioned legacy format at its fixed 100,000 PBKDF2 iterations.
- Do not allow an imported backup to select arbitrary PBKDF2 work factors.

#### 4.2 Make binary-to-Base64 conversion chunked

- Replace per-byte string concatenation in \`u8ToB64()\` with bounded chunks using \`String.fromCharCode.apply\` (or an equivalent bounded conversion).
- Choose a chunk size that is comfortably below engine argument/stack limits.
- Preserve exact byte ordering and Base64 output.
- Keep the existing encoded-field size bounds; do not increase the accepted maximum as part of this optimization.

#### Required tests

- New v3 encrypted backup round-trips with AAD.
- Altering authenticated metadata or ciphertext causes decryption failure.
- A version-3 envelope cannot be downgraded to v2 by editing its header.
- Existing v2 encrypted fixtures still decrypt.
- Existing pre-versioned 100,000-iteration fixtures still decrypt.
- Unsupported versions/KDFs/iteration counts remain rejected.
- Base64 conversion round-trips empty, single-byte, chunk-boundary, multi-chunk and near-limit byte arrays.
- Large export conversion has no stack overflow and does not use timing-sensitive pass/fail thresholds.
- Wrong passwords continue to fail without exposing plaintext.

**Acceptance criteria**

- New exports use the AAD-bound version.
- v2 and legacy read paths remain unchanged and covered by fixtures.
- No change to plaintext export/import format.
- Crypto and backup/restore suites pass.

---

### Step 5 — Reduce render-blocking classic script loads

**Priority:** P2 — low-risk loading improvement  
**Files:** \`index.html\`, script-order/build regression tests.

The current HTML has 34 external classic scripts (2 head, 32 body), all parser-blocking. Avoid a bulk conversion to modules before the global dependencies have been mapped.

#### 5.1 Preserve critical theme initialization

- Inspect \`themes.js\` and \`theme.js\` to confirm which code must run before first paint to avoid a theme flash.
- Keep only truly critical pre-paint initialization synchronous.
- Document any script deliberately left synchronous and add a regression test for its ordering.
- Do not defer the theme bootstrap until its visual impact has been validated in light, dark and system appearance.

#### 5.2 Defer non-critical classic scripts

- Add \`defer\` to ordered external classic scripts that do not need to run during parsing.
- Preserve the exact relative order of all dependent scripts.
- Do not add \`async\` to scripts that depend on the global namespace or on earlier scripts.
- Keep script tags classic for this step; do not mix in \`type="module"\` while the code still depends on ordered \`window.*\` globals.
- Verify that the application bootstrap, first-run flow, theme setup and service-worker registration still occur correctly after parsing.

#### Required tests

- A regression parses \`index.html\` and asserts the intended \`defer\` policy and explicit pre-paint allowlist.
- Script order remains deterministic and unchanged.
- The app reaches \`HabitAppReady\` and the initial view renders in Chromium, Firefox and WebKit.
- Light, dark and system themes do not flash or apply late.
- PWA build asset discovery still includes all referenced scripts and produces a valid precache manifest.

**Acceptance criteria**

- Only documented critical scripts remain parser-blocking.
- No ordered dependency script is changed to \`async\`.
- Browser smoke, visual/theme checks and the generated PWA build pass.

---

### Step 6 — Extract feature controllers from \`app.js\`

**Priority:** P2/P3 — architectural work; multiple small PRs  
**Files:** \`app.js\`, one new controller module per PR, controller tests and script wiring.

Do not try to make \`app.js\` small in one operation. First map dependencies; then move one feature's orchestration at a time.

#### 6.1 Define the controller contract

Each controller should:

- Be created with explicit dependencies rather than reading unrelated module globals.
- Own feature-specific event wiring and state transitions only.
- Delegate domain rules to the existing model and persistence to the existing store.
- Delegate markup to the existing view module.
- Accept narrow callbacks/services for app navigation, notifications, focus restoration and rerendering.
- Expose a small public API and a deterministic teardown/dispose method where it registers listeners.
- Avoid owning a duplicate copy of habit/task state.

#### 6.2 Extract in this order

**PR 6A — To-Do controller**

Reuse \`todo-model.js\`, \`todo-controller-state.js\`, \`todo-view.js\` and \`todo-form-view.js\`.

Move To-Do orchestration out of \`app.js\`: create/edit flows, completion/reopen transitions, recurrence advancement, planner navigation, form submission, focus restoration and task-specific event wiring. Keep scheduling/recurrence rules in the model, rendering in the views and persistence in the existing metadata/storage path.

**PR 6B — Backup controller**

Reuse \`backup-store.js\`, \`backup-inspector.js\` and \`backup-crypto.js\`.

Move backup UI orchestration out of \`app.js\`: export/import sheet actions, encrypted export password flow, validation/preview, restore/erase confirmation, auto-backup triggers and status feedback. Do not move cryptographic primitives or persistence responsibilities into the controller.

**PR 6C — Habit detail/controller boundary**

After the dependency inventory, extract the remaining habit-detail/calendar interaction orchestration that is still embedded in \`app.js\`. Reuse \`calendar-history-model.mjs\`, \`calendar-view.js\`, \`today-model.mjs\` and existing form modules. Avoid creating a second source of truth for habit completion or history.

**PR 6D — Composition cleanup**

- Remove obsolete controller pass-through wrappers and duplicate event wiring found during the extractions; pass stable controller methods directly to views and event handlers.
- Preserve the existing automated-test API names as aliases to controller methods, without retaining production wrappers.
- Remove the empty compact top toolbar that previously held the obsolete top-level add action and now reserves blank vertical space on every page.
- Keep the large in-page heading, safe-area inset, scroll-edge indicators and tab-bar hide/reveal behavior; do not replace the removed toolbar with another sticky header.
- Keep app.js as bootstrap, dependency composition, cross-feature navigation and application-level lifecycle.
- Keep each module's public contract small and document its ownership.
- Update docs/app-controller-inventory.md after each completed extraction.
#### Required tests for each controller PR

- Unit tests cover initial state, transitions, error paths, repeated actions and instance isolation.
- Tests prove the controller delegates model rules rather than copying them.
- Tests prove view callbacks are wired once and disposed listeners do not fire.
- Existing focus, keyboard, modal, scroll, accessibility and navigation regressions remain green.
- Browser smoke covers the feature end-to-end.
- Storage/backup suites cover any flow that touches persistence or restore.

**Acceptance criteria**

- Each extraction removes a coherent group of responsibilities from \`app.js\`.
- State ownership and dependencies are explicit.
- No duplicate model or persistence logic is introduced.
- Existing product behavior and data formats remain unchanged.
- \`app.js\` trends toward a composition root; line count alone is not the success metric.

---

### Step 7 — Adopt native ES modules without a bundler

**Decision:** [ADR-0001 — Native ES modules without bundling](../adr/0001-native-es-modules-without-bundling.md) is accepted.

The project will move from ordered classic-script globals to browser-native ES modules with explicit static imports/exports. No bundler or runtime dependency is introduced. Keep `themes.js` and `theme.js` synchronous and classic for pre-paint theme application; keep the generated `sw.js` as a classic Service Worker. This decision is about dependency correctness and maintainability, not an assumed performance improvement.

**Why this is the selected option**

- Current `index.html` has 40 script tags: two synchronous theme bootstraps and 38 ordered deferred classic scripts.
- Feature modules are IIFEs which publish `window.*` APIs; the HTML order and many source-level tests encode hidden dependency order.
- `scripts/build-pwa.cjs` currently discovers HTML, manifest and CSS references but does not traverse static JavaScript imports. Import-graph-aware precaching must land before the runtime entry-point switch.
- A bundle would add toolchain and deployed-output complexity without current performance evidence. Native ESM keeps the source workflow direct and bundle-free.

**Implementation sequence — one focused PR at a time**

1. **7A — PWA module-graph discovery:** recursively discover static same-origin imports/exports, reject unsupported specifiers and path escapes, include the complete graph in precache and fingerprint tests. Do not change runtime loading in this PR.
2. **7B — ESM entry-point bridge:** introduce one module entry point and preserve temporary global compatibility while the existing features continue to behave unchanged.
3. **7C — Leaf utilities and domain modules:** convert modules in dependency order to named exports/imports and add direct source-level tests.
4. **7D — Feature views and controllers:** migrate feature clusters and remove their compatibility globals as consumers switch.
5. **7E — Application composition root:** convert `app.js` to explicit imports and remove obsolete feature namespaces; retain only intentional readiness and test-mode bridges.
6. **7F — Deployed PWA acceptance:** remove legacy script-order assertions, verify deterministic builds and transitive precache, and test fresh install, update activation, offline reload, Chromium/Firefox/WebKit, storage and axe.

**Guardrails**

- Keep the two theme bootstrap scripts synchronous; do not defer them or move them into the module graph until a separate pre-paint-safe design is proven.
- Keep `sw.js` classic and preserve same-origin-only fetch/cache boundaries.
- Start with static relative imports only. Do not introduce remote imports or dynamic imports until PWA discovery can prove those assets are precached.
- Preserve strict CSP and test-only API gating. Never add `unsafe-eval` or inline handlers.
- Measure cold/warm startup before and after; do not claim ESM reduces requests or improves speed without data.
- Keep source modules directly testable; tests must not rely exclusively on generated output.

**Acceptance criteria**

- App dependencies are explicit; no application dependency is encoded solely by HTML script order.
- The build fails on a missing or out-of-root module and precaches every transitive import.
- Module changes affect the build fingerprint and cache name.
- Deterministic build, offline/update, unit, security, storage, axe and three-engine browser checks pass against generated output.
- The deployed PWA remains usable offline after a clean install and upgrade.

---

## Step 7 implementation tracking

| Phase | Status | Scope |
|---|---|---|
| 7A — PWA module graph | Complete | PR [#187](https://github.com/ashutoshchopde/habit-tracker/pull/187) merged at `5141f65`; static import/re-export discovery, safe resolution, transitive precache and fingerprint tests. |
| 7B — ESM entry-point bridge | Complete | PR [#188](https://github.com/ashutoshchopde/habit-tracker/pull/188) merged at `236c06e`; one native entrypoint, ordered side-effect imports and passing post-merge browser/PWA checks. |
| 7C — Leaf utilities and domain modules | Complete | Date-key, StatsModel, SettingsModel, TodayModel, HabitFormModel, TodoModel, CalendarHistoryModel, HabitForgivingAnalytics, and HabitGoalStore are merged through PRs [#189](https://github.com/ashutoshchopde/habit-tracker/pull/189), [#190](https://github.com/ashutoshchopde/habit-tracker/pull/190), [#193](https://github.com/ashutoshchopde/habit-tracker/pull/193), [#194](https://github.com/ashutoshchopde/habit-tracker/pull/194), [#195](https://github.com/ashutoshchopde/habit-tracker/pull/195), [#196](https://github.com/ashutoshchopde/habit-tracker/pull/196), [#197](https://github.com/ashutoshchopde/habit-tracker/pull/197), [#198](https://github.com/ashutoshchopde/habit-tracker/pull/198), and [#199](https://github.com/ashutoshchopde/habit-tracker/pull/199). ActivityStore named ESM migration is merged through [PR #200](https://github.com/ashutoshchopde/habit-tracker/pull/200) at `1bbcc6f`; Habit Packs named ESM export and direct module tests are merged through [PR #201](https://github.com/ashutoshchopde/habit-tracker/pull/201) at `3676d2a`. Local Diagnostics named ESM exports with a bounded compatibility bridge are merged through [PR #202](https://github.com/ashutoshchopde/habit-tracker/pull/202) at `a90f26c`; ModalLifecycle named ESM migration is merged through [PR #203](https://github.com/ashutoshchopde/habit-tracker/pull/203) at `5f26eed`; ViewScrollLifecycle named ESM migration is merged through [PR #204](https://github.com/ashutoshchopde/habit-tracker/pull/204) at `860f765`. |
| 7D — Feature views/controllers | Complete | PWA Install Controller named ESM migration merged through [PR #205](https://github.com/ashutoshchopde/habit-tracker/pull/205) at `01b69f7`; Onboarding View through [PR #206](https://github.com/ashutoshchopde/habit-tracker/pull/206) at `bfabc3b`; Floating Action View through [PR #207](https://github.com/ashutoshchopde/habit-tracker/pull/207) at `12f813a`; Stats Controller State through [PR #208](https://github.com/ashutoshchopde/habit-tracker/pull/208) at `e2e1a06`; Settings View through [PR #209](https://github.com/ashutoshchopde/habit-tracker/pull/209) at `348b436`; Stats View through [PR #211](https://github.com/ashutoshchopde/habit-tracker/pull/211) at `ed1cc86`; To-Do View through [PR #212](https://github.com/ashutoshchopde/habit-tracker/pull/212) at `4760a85`; To-Do Form View through [PR #213](https://github.com/ashutoshchopde/habit-tracker/pull/213) at `9e87de1`; Today View through [PR #214](https://github.com/ashutoshchopde/habit-tracker/pull/214) at `b9d0ac1`; Habit Form View through [PR #216](https://github.com/ashutoshchopde/habit-tracker/pull/216) at `6a34930`; Today Controller State through [PR #217](https://github.com/ashutoshchopde/habit-tracker/pull/217) at `f8b08cc`; Backup View through [PR #218](https://github.com/ashutoshchopde/habit-tracker/pull/218) at `d567511`; Calendar View through [PR #219](https://github.com/ashutoshchopde/habit-tracker/pull/219) at `6b0c95f`. Habit Detail View named ESM migration was completed in PR #221; PR #222 migrated To-Do Controller State to a named ESM export and merged at `c6e9794`. The combined To-Do and Backup Controller ESM migration merged through PR [#223](https://github.com/ashutoshchopde/habit-tracker/pull/223) at `ffd345c`. Habit Detail Controller named ESM migration merged through PR [#224](https://github.com/ashutoshchopde/habit-tracker/pull/224) at `8279d0a`; feature/controller ESM conversion is complete. |
| 7E — Application composition root | Complete | PR [#226](https://github.com/ashutoshchopde/habit-tracker/pull/226) merged at `8479b7c`; `app.js` imports storage, backup crypto/store/inspector, diagnostics and build metadata directly. Legacy support-module `window.Habit*` facades are removed; automated tests use the opt-in `__HT_TEST_API__` and explicitly select localStorage or IndexedDB test modes. |
| 7F — Deployed PWA acceptance | Complete | PR [#231](https://github.com/ashutoshchopde/habit-tracker/pull/231) gates Pages builds on `npm test` and isolates To-Do persistence; PR [#232](https://github.com/ashutoshchopde/habit-tracker/pull/232) releases V7.0.0. The 19 December 2026 Pages run passed clean-browser acceptance: 39 ESM modules precached, habit persistence across reload, update check, offline reload and zero page errors. The live security audit also read version `7.0.0` over HTTPS. |

### Step 8 — Organize feature modules under src/

**Priority:** P2 — maintainability, no runtime behavior change  
**Status:** Complete through PR #242. Steps 8A Models (#234), 8B Stores (#235), 8C Views (#237), 8D Controllers (#240), 8E shared utilities/data (#241), and 8F remaining root-file organization (#242) are merged.

All application modules are now grouped by responsibility under `src/`: models, stores, views, controllers, shared utilities/lifecycle modules, and static data. Step 8E completes the remaining shared-module placement and the final root/documentation audit.

#### Target layout

| Destination | Module group |
|---|---|
| src/models/ | calendar-history-model.mjs, habit-form-model.mjs, settings-model.mjs, stats-model.mjs, today-model.mjs, todo-model.mjs |
| src/views/ | All feature *-view.mjs modules: backup, calendar, habit detail/form, onboarding, settings, stats, Today, and To-Do |
| src/controllers/ | Feature controllers and controller-state modules: backup, habit detail, PWA install, stats, Today and To-Do |
| src/stores/ | Activity, backup and goal stores, storage adapter, and To-Do store |
| src/data/ | Static starter habit-pack catalogue |
| src/utils/ | Backup crypto and inspection, local date keys, diagnostics, lifecycle helpers, and forgiving analytics |

Keep the root intentionally small and limited to browser/build and repository boundaries: `index.html`, the thin `app-entry.js` shim, `sw.js`, `manifest.json`, build-generated `release-version.mjs`, `package.json` / lockfile, `eslint.config.cjs`, `.gitignore`, and conventional repository documents (`README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`, `LICENSE`). The application composition module is `src/app.js`; pre-paint classic scripts are in `src/bootstrap/`; CSS and icons are in `assets/css/` and `assets/icons/`; the active plan is `docs/planning/plan.md`. The theme scripts must remain synchronous, classic, ordered, and before first paint.

#### Migration sequence

1. **8A — Models:** complete in PR #234; the six domain models are under `src/models/`, with app imports, direct tests, security assertions, model-coverage globs and browser cache expectations updated.
2. **8B — Stores:** complete in PR #235; Activity, Backup, Goal, Storage and To-Do stores are under `src/stores/`, with app imports, storage-relative dependencies, direct Node/browser tests, security assertions and offline-cache expectations updated.
3. **8C — Views:** complete in PR #237 (`a6707bb`); all eleven view/form modules are under `src/views/`, with app imports, direct view-test imports, security assertions and PWA precache expectations updated.
4. **8D — Controllers:** complete in PR #240; all seven feature-controller and controller-state modules are under `src/controllers/`, with app imports, direct tests, security assertions and offline-cache expectations updated.
5. **8E — Shared modules and static data:** complete in PR #241. Shared utility/lifecycle/backup modules are under `src/utils/`; the starter-pack catalogue is under `src/data/`; imports, tests, security/precache assertions, deployed-module requirements and documentation are updated.

6. **8F — Remaining root-file cleanup:** complete in PR #242. Application composition is `src/app.js`; synchronous classic theme scripts are in `src/bootstrap/` with their original head order; stylesheets and icons are under `assets/`; the active plan is `docs/planning/plan.md`. The thin root entry shim, PWA boundaries, generated version artifact, package/tooling files and conventional repository documents remain intentionally at the root.

Steps 8A–8F are complete. The full module graph, generated precache, clean-install/update/offline behavior, and theme bootstrap ordering remain required regression gates.

#### Required validation

- npm test, npm run lint, browser unit tests and the Chromium/Firefox/WebKit smoke matrix pass after each category PR.
- npm run build:pwa resolves every nested static import; generated sw.js contains the complete nested ESM graph and uses the updated content fingerprint.
- Deployed clean-install/update/offline acceptance confirms nested modules are served and cached correctly.
- Security and module-graph tests assert that moved modules are included at their new paths and are not referenced at stale root paths.
- No persisted data, backup format, DOM behavior, first-paint theme behavior or offline semantics change.

### Step 9 — Decompose src/app.js into feature composition modules

**Status:** Complete. Steps 9A–9F are merged through PRs [#243–#248](https://github.com/ashutoshchopde/habit-tracker/pulls?q=is%3Apr+is%3Amerged+243..248). The current `src/app.js` is 3,702 lines at the 29 December 2026 checkpoint; the Step 9F extraction leaves five module-scoped mutable bindings in the composition root. The work now has explicit Today, Habit Form, Settings, Stats, startup and protected-storage responsibility boundaries. Do not reopen extraction solely to reduce line count; make another change only when a concrete coupling, testability or lifecycle defect justifies it.

## 5. Pull-request sequence and ownership

Keep these PRs sequential. Do not open competing branches that edit the same high-risk files.

| PR sequence | Scope | Primary files | Dependency |
|---|---|---|---|
| 1 | Service Worker runtime correctness + lifecycle tests | \`sw.js\`, PWA tests | Step 0 |
| 2 | ESLint globals and rule tightening | \`eslint.config.cjs\`, targeted legacy files | PR 1 |
| 3 | Storage/app error classification and local diagnostics | \`storage.js\`, \`app.js\`, diagnostics tests | PR 2 |
| 4 | Backup format v3 AAD + chunked Base64 | \`backup-crypto.js\`, crypto tests | Independent after PR 3 |
| 5 | Deferred script loading and ordering tests | \`index.html\`, build/smoke tests | PR 4 |
| 6A | To-Do controller extraction | \`app.js\`, new controller and tests | PR 5 |
| 6B | Backup controller extraction | \`app.js\`, new controller and tests | PR 6A |
| 6C | Habit detail/calendar orchestration extraction | \`app.js\`, new controller and tests | PR 6B |
| 6D | Composition cleanup and controller inventory | \`app.js\`, docs/tests | PR 6C |
| 7A–7F | Native ES-module migration: PWA import graph, entry point, feature modules, composition root and deployed acceptance | `scripts/build-pwa.cjs`, `index.html`, ESM modules and tests | ADR-0001; complete |
| 8A–8F | Organize models, stores, views, controllers, utilities, data, app composition, bootstrap and assets | `src/`, `assets/`, `docs/planning/`, tests and docs | Complete in PRs #234–#242 |
| 9A | Composition-root responsibility inventory and migration design — complete in [#243](https://github.com/ashutoshchopde/habit-tracker/pull/243) | `docs/planning/step-9-composition-root.md`, inventory and continuity docs | Step 8 complete |
| 9B | Today orchestration controller — complete in [#244](https://github.com/ashutoshchopde/habit-tracker/pull/244) | `src/app.js`, `src/controllers/today-controller.mjs`, Today view and tests | 9A review |
| 9C | Habit Form orchestration controller — complete in [#245](https://github.com/ashutoshchopde/habit-tracker/pull/245) | `src/app.js`, `src/controllers/habit-form-controller.mjs`, tests and checkpoint docs | 9B merged |
| 9D | Settings/theme orchestration — complete in [#246](https://github.com/ashutoshchopde/habit-tracker/pull/246) | `src/app.js`, `src/controllers/settings-controller.mjs`, tests | 9C merged |
| 9E | Stats orchestration and shared UI ownership — complete in [#247](https://github.com/ashutoshchopde/habit-tracker/pull/247) | `src/app.js`, `src/controllers/stats-controller.mjs`, views and tests | 9D merged |
| 9F | Startup and protected-storage lifecycle — complete in [#248](https://github.com/ashutoshchopde/habit-tracker/pull/248) | `src/app.js`, `src/controllers/`, `src/views/`, startup tests | 9E merged |

Each PR must have one coherent purpose, a bounded file set and tests that fail before the fix. After merging, verify the protected \`main\` head and post-merge CI before beginning the next branch.

---

## 6. Cross-cutting validation gates

Run the relevant focused tests during development, then the full repository gates before merge.

| Gate | Required evidence |
|---|---|
| Lint | \`npm run lint\`, zero errors and zero warnings |
| Unit/model | Existing model/unit suites plus new controller/diagnostic tests |
| PWA | \`npm run test:pwa\`, Service Worker fetch/lifecycle regressions and deterministic build |
| Storage | \`npm run test:storage\`, quota, transaction, migration, vault and rollback tests |
| Crypto | \`npm run test:backup-crypto\`, v3 AAD plus v2 and legacy compatibility fixtures |
| Browser | Chromium, Firefox and WebKit smoke tests |
| Accessibility | Existing axe audit and keyboard/focus regression suite |
| Build | \`npm run build:pwa\`; validate generated \`_site\`, worker cache name and asset inventory |
| Security/privacy | Existing dependency, secret, privacy and security checks; verify diagnostics remain local-only |
| Post-merge | Main CI and applicable Pages/deployed smoke checks pass after each merge |

For any failure: inspect the failing job and exact commit, reproduce locally or in the smallest focused test, fix the root cause, push to the same PR branch, and rerun the full required checks. Do not use blind retries to mask deterministic failures.

---

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Service Worker event closes before cache write | Register lifetime work synchronously; regression-test call timing and offline/cache cases. |
| Cache update error hides a valid network response | Separate response success from best-effort cache persistence; test cache failure explicitly. |
| Diagnostics leak sensitive user data | Allow-listed categories only; no raw messages, keys, values, stacks, backup fields or network transport. |
| Diagnostic changes mask failures | Preserve rethrow/rollback/fail-closed contracts and test quota, transaction abort and vault failures. |
| Backup format upgrade breaks existing exports | Write v3 only; keep explicit v2 and pre-versioned legacy readers with fixtures. |
| Deferred scripts change initialization order or theme appearance | Preserve source order; keep and test the pre-paint theme bootstrap. |
| Controller extraction duplicates state or event listeners | Dependency-injected controller contracts, lifecycle teardown and one authoritative state owner. |
| Bundling breaks precache or offline update behavior | Do not bundle before the ADR; fingerprint generated output and test the built site. |

---

## 8. Definition of done

This remediation is complete when:

- The non-navigation and navigation Service Worker fetch paths have no late \`waitUntil()\` registration and never resolve \`respondWith()\` to a non-Response.
- Service Worker offline, cache-refresh and timeout behavior is covered by deterministic tests.
- ESLint scopes Service Worker globals correctly, checks caught errors and enforces the selected equality/variable rules with zero warnings.
- Every storage/app catch is classified; operational failures are observable through privacy-safe local diagnostics; intentional ignores are documented.
- New encrypted backups authenticate their metadata with AES-GCM AAD, while v2 and legacy backups remain decryptable.
- Base64 conversion is chunked and covered at chunk and size boundaries.
- Non-critical scripts no longer block HTML parsing, with early theme behavior and script order preserved.
- To-Do, backup and habit-detail orchestration are extracted behind tested controller contracts; \`app.js\` acts primarily as the composition root.
- The module/bundle decision is evidence-based and documented; no bundler is introduced by default.
- All required PR checks, post-merge main CI and applicable deployed-PWA checks pass.
- Step 8A–8F layout migration is complete and documented; Step 9 responsibility boundaries are extracted or explicitly retained with a risk-based rationale.

**Release discipline:** keep this work separate from the physical-device acceptance tracked in issues #170 and #58. Passing automated browser/axe tests does not mark VoiceOver, TalkBack or real-device PWA acceptance complete.
