# Activity Data Model — Schema v1

## Purpose

This document describes the persistence foundation introduced before quantitative, timer and skip controls are exposed in the UI. The application remains local-first: activity records are stored in browser `localStorage`; no service or remote database is introduced.

## Habit tracking configuration

Each habit now has validated tracking metadata:

| Field | Values | Meaning |
|---|---|---|
| `trackingType` | `binary`, `quantitative`, `timer` | How the habit will be measured |
| `targetValue` | Positive finite number or `null` | Target quantity or target duration |
| `unit` | Short validated unit label | For example `ml`, `pages`, or `seconds` |

Existing habits without these fields migrate to `binary`, with a `null` target and an empty unit. Timer targets use seconds. The Add/Edit UI still exposes binary completion only in this phase; tracking controls are planned for the next foundation PR.

## Activity storage

Daily activity is stored in a monthly bucket per habit:

- Key: `ht:a:<habitId>:YYYY-MM`
- Bucket schema: `schemaVersion: 1` plus a `days` object keyed by day of month.
- One daily aggregate exists per habit and date. Quantitative values can be accumulated into that day's record; timer duration can be accumulated into the same record.

Example bucket:

```json
{
  "schemaVersion": 1,
  "days": {
    "16": {
      "schemaVersion": 1,
      "status": "completed",
      "source": "legacy",
      "value": null,
      "durationSeconds": null,
      "completedAt": null,
      "createdAt": null,
      "updatedAt": "2026-12-16T08:00:00.000Z",
      "reason": null
    }
  }
}
```

Supported statuses are `completed`, `partial`, and `skipped`. A missed opportunity is derived by analytics from the habit schedule and the absence of a successful or skipped record; the migration does not fabricate missed records. `source` is restricted to `legacy`, `app`, `import`, or `widget`.

`activity-store.js` exposes validated `get`, `set`, `remove`, `listForHabit`, bucket sanitization, and migration operations. Dates, month/day combinations, numeric values, durations, timestamps, reasons, source values, and schema versions are checked before writes and imports.

## Legacy migration and compatibility

The existing completion bitmasks remain under `ht:d:<habitId>:YYYY-MM`. Migration version 1:

1. Scans valid legacy month keys for known habits, including archived habits.
2. Converts each set bit into a `completed` activity record with `source: legacy`.
3. Preserves an activity record that already exists for the same habit/date.
4. Writes the migration version to app metadata only after all activity buckets are written.
5. Leaves every legacy bitmask untouched.

If storage fails part-way through, some buckets may already have been written. Re-running migration is safe: existing daily records are preserved and missing records are filled. The legacy bitmasks remain the fallback source until the later UI/data cutover.

During this transition, current binary completion, Undo, yesterday backfill, and sample-history paths update both the legacy bitmask and the activity store. If a mirror write fails, the existing bitmask completion flow remains usable and the failure is logged.

JSON export, encrypted JSON export, automatic backups, import validation, restore rollback, and backup inspection include the `activities` map. Old backups without `activities` remain valid and are migrated after restore.

## Deliberate scope limits

- No quantitative or timer entry UI yet.
- No explicit skip/rest-day UI yet.
- No missed-record generation.
- No analytics definitions or dashboard changes yet.
- No native widget integration.

These are subsequent work items. Phase 2 should build Habit Strength and Bounce-Back metrics from this record model after richer tracking controls are implemented.

## Regression coverage

`tests/unit.cjs` covers record validation, dates within calendar months, idempotent migration, preservation of existing records, retry after a partial storage failure, tracking metadata defaults, and backup/import compatibility. `tests/smoke.cjs` verifies that the existing one-tap completion and Undo flows mirror activity records.
