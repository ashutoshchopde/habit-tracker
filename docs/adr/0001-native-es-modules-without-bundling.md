# ADR-0001: Adopt native browser ES modules without a bundler

- **Status:** Accepted
- **Date:** 2026-12-19
- **Decision owners:** Habit Tracker maintainers
- **Scope:** Application JavaScript loading, dependency boundaries, PWA asset discovery and source-level testing

## Decision

Migrate the application from ordered classic-script globals to **native browser ES modules**, with no JavaScript bundler.

Use one application module entry point (planned: `app-entry.js`) and explicit static `import`/`export` dependencies. Keep application source readable and directly debuggable. Do not add a bundler or transpilation step solely to reduce the number of script requests.

Two existing exceptions remain classic scripts:

1. `themes.js` and `theme.js` remain synchronous in the document head. They apply the stored/system theme and validated theme preset before first paint. They are deliberately outside the deferred application module graph.
2. `sw.js` remains a separately generated classic Service Worker. Converting the application to modules does not justify changing the worker execution model.

Keep `window.HabitAppReady` as the browser-visible readiness signal if it remains useful to the running app and smoke harness. Keep `window.__HT_TEST_API__` only as an opt-in automated-test bridge, created only when `window.__HT_TEST__ === true` (or when an isolated storage integration test explicitly requests the storage inspection surface). Do not publish module namespaces or feature APIs as `window.Habit*` globals.

## Context and evidence

The current deployment has 40 external script tags in `index.html`: two synchronous theme bootstrap scripts and 38 ordered deferred classic scripts. No script uses `async`. The order is documented and enforced by `tests/security.cjs`. This is safe today, but dependencies are implicit: files are IIFEs which publish objects such as `window.TodoController`, `window.HabitBackupController` and `window.HabitDetailController`, and consumers discover those objects through global names.

The controller extractions in Steps 6A–6D have established feature boundaries, but they have not yet established JavaScript module boundaries. Keeping every feature connected through globals preserves hidden load-order coupling and makes the script order a second representation of the dependency graph.

The current PWA build has an important constraint. `scripts/build-pwa.cjs` discovers assets referenced by HTML and the manifest, then follows CSS `url()` and `@import` references. It does **not** traverse JavaScript imports. `assetFingerprint()` hashes the discovered asset set and `renderServiceWorker()` writes that set into the generated worker. Switching to ESM without first teaching asset discovery about transitive imports could produce a build that works online but fails offline because imported modules are absent from the precache.

Other relevant constraints:

- The document CSP allows same-origin scripts (`script-src 'self'`), prohibits inline script attributes, and does not enable `unsafe-eval`.
- The project has no runtime JavaScript dependency and its contributor guidance favors a lightweight, framework-free source workflow.
- `npm run build:pwa` generates the Pages output and versioned precache; it is not currently an application bundler.
- Browser CI covers Chromium, Firefox and Playwright WebKit. The project documentation correctly treats Playwright WebKit as a Safari-engine signal, not a substitute for native iOS Safari/device acceptance.
- Browser tests currently use a deliberate `window.__HT_TEST_API__` bridge, while deterministic tests and security regressions also inspect the classic script list and its order.

## Options considered

| Option | Benefits | Costs and risks | Decision |
|---|---|---|---|
| **A. Native ES modules, no bundler** | Explicit dependency edges; module scope; static imports; no new runtime dependency; source remains readable; browser and Node test harnesses can exercise source modules. | Requires conversion of IIFEs/global APIs; PWA builder must traverse the import graph; current load-order and global-based test assertions must be rewritten. Static module files are still separate network resources. | **Selected.** Best fit for the established feature boundaries and lightweight source workflow. |
| **B. ES modules plus a thin bundle** | Can collapse many module requests, support tree-shaking and code splitting, and emit a single optimized artifact. | Adds a pinned build dependency, output/source-map handling, build and cache complexity, and a greater gap between source and deployed output. Bundling alone does not create sound module boundaries. | Rejected for now. No measured performance evidence justifies the additional toolchain. Reconsider only against a documented startup/request budget. |
| **C. Keep ordered classic scripts with `defer`** | Lowest immediate migration risk; the current sequence is tested and works across the CI browser matrix; no new tooling. | Leaves global coupling and an order-sensitive HTML manifest in place; future extraction depends on discipline and repeated manual order maintenance. | Rejected as the long-term architecture. Retain only for the two first-paint theme scripts and the Service Worker. |

## Consequences and guardrails

### PWA build and offline correctness

Before changing the runtime entry point, extend PWA asset discovery to walk the static JavaScript module graph from the declared entry point. Use a real module lexer/parser rather than a hand-written regular expression. The scanner must:

- Include static `import` and `export ... from` dependencies recursively.
- Resolve only same-origin, relative module specifiers within the generated site root; reject bare package specifiers, remote URLs, absolute paths and path traversal unless an explicit, separately reviewed import-map design is introduced.
- Detect missing files and unsupported/unresolved module references as build errors.
- Handle cycles and duplicate imports safely.
- Include every discovered module in the deterministic asset list and fingerprint, so changing any imported module changes the generated cache identity.
- Initially prohibit dynamic imports. Add them only with explicit, statically analyzable URL support and tests proving their chunks are precached.

The generated Service Worker must continue to cache the complete app shell, refresh same-origin resources, preserve unrelated same-origin caches, and fall back offline. Do not change `sw.js` to a module worker as part of this decision.

### Runtime loading and dependency boundaries

After import-graph precaching is complete, introduce a single deferred module entry point. Migrate modules in dependency order and replace global reads with named imports. A short-lived compatibility bridge may expose a converted module's API on `window` while its remaining classic consumers are migrated, but every such bridge must be tracked and removed. The final state must not rely on source order in `index.html` for application dependencies.

Keep static, same-origin imports and avoid dynamic code generation. Preserve the current CSP posture; do not add `unsafe-eval`, inline scripts, remote module origins or a permissive policy to make the migration easier.

Do not change the pre-paint theme path during the first module migration. The two synchronous theme scripts are an intentional exception and remain ordered. `release-version.mjs` is explicitly imported by `app.js`; the PWA builder emits the package version as a named ESM export. Storage, backup, diagnostics and build metadata are imported directly rather than published as production globals.

### Testing

Replace the exact 40-script order assertion with checks for:

- The two synchronous, pre-paint theme scripts in their existing order.
- One application `type="module"` entry point, with no `async` application script.
- A valid static import graph with no unresolved or out-of-root dependency.
- Complete transitive module precaching and fingerprint sensitivity.
- Deterministic repeated PWA builds.
- Offline first launch, offline reload, upgrade activation and old-cache cleanup.
- Chromium, Firefox and WebKit smoke; Chromium browser-unit, IndexedDB/storage and axe suites.
- The production build output, not only the source tree.

Add source-level unit tests that import model/controller modules directly where practical. Do not make unit tests depend exclusively on a built bundle. The test-only global bridge remains opt-in and must not expose test methods in production.

### Performance policy

Native ESM is selected for explicit dependencies and maintainability, **not** as a claim that startup will become faster or that the 38 deferred module resources will become one request. Record cold-load and warm-load baselines before the runtime switch. Compare module evaluation/ready timings and the deployed offline experience afterward. If request overhead is demonstrated to be a material bottleneck, open a separate ADR amendment comparing a pinned bundler against the measured budget.

## Migration sequence

Keep the migration sequential; do not run competing branches that modify `index.html`, `scripts/build-pwa.cjs` or the module entry point at the same time.

1. **7A — PWA module-graph discovery.** Add static import graph discovery and negative/positive build tests. Keep the current runtime unchanged.
2. **7B — ESM entry-point bridge.** Add the single module entry point and migrate the application loading manifest. Keep compatibility globals temporarily so behavior remains unchanged while dependencies move.
3. **7C — Leaf utilities and domain modules.** Convert leaf utilities, stores and models to named exports/imports; add direct source-level tests.
4. **7D — Feature views and controllers.** Convert feature modules in dependency order and reduce compatibility globals after each complete feature cluster.
5. **7E — Application composition root.** Convert `app.js` into the module composition root, import feature APIs directly, and remove obsolete feature globals. Preserve only intentional public/test bridges.
6. **7F — Cleanup and deployed PWA acceptance.** Remove legacy order assertions and temporary bridges, document the final graph, and run full CI plus a deployed cold-start/offline/update acceptance pass.

Each phase is a focused PR with its own tests and rollback boundary. Do not combine the complete conversion with unrelated product changes.

## Acceptance criteria

- Application feature dependencies are explicit static imports; no hidden script-order dependency remains.
- Only the synchronous theme bootstrap remains as ordered classic scripts; `sw.js` remains a classic generated Service Worker.
- The PWA builder precaches the full transitive module graph and fingerprints every imported module.
- No remote modules, unresolved imports, unbounded dynamic imports, unsafe CSP relaxations or test globals in production.
- Source-level unit tests, deterministic PWA build tests, offline/update tests, Chromium/Firefox/WebKit smoke, storage and axe checks pass.
- The built and deployed PWA—not only the source tree—passes a clean browser install, complete transitive module-precache verification, service-worker update activation, persisted-data reload and offline reload.
- Performance results are measured and recorded; no unverified speedup claim is used to justify the decision.
