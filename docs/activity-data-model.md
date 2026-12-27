# Activity Data Model — Schema v1

## Purpose

This document describes the local-first activity persistence foundation used by binary completion, planned rest days, and forgiving progress analytics. Activity records are persisted through the app-owned storage adapter in browser IndexedDB. The adapter uses a namespaced localStorage compatibility fallback only when IndexedDB cannot be initialized; no service or remote database is introduced.

## Habit tracking configuration

Each habit now has validated tracking metadata:

| Field | Values | Meaning |
|---|---|---|
| `trackingType` | `binary`, `quantitative`, `timer` | How the habit will be measured |
| `targetValue` | Positive finite number or `null` | Target quantity or target duration |
| `unit` | Short validated unit label | For example `ml`, `pages`, or `seconds` |

Existing habits without these fields migrate to `binary`, with a `null` target and an empty unit. The Add/Edit UI exposes three modes: binary completion, quantitative targets with a short custom unit, and duration targets entered in minutes. Duration targets and logged duration are stored as integer seconds. The UI validates positive targets, allows incremental entries for today or a selected past date, and marks a measured day complete when its target is reached. Once a habit has activity history, its measurement type and unit are locked to protect the meaning of previously recorded values; its target remains editable and progress is recalculated without rewriting history. Existing binary habits remain unchanged.

## Activity storage

Daily activity is stored in a monthly bucket per habit:

- Key: `ht:a:<habitId>:YYYY-MM`
- Bucket schema: `schemaVersion: 1` plus a `days` object keyed by day of month.
- One daily aggregate exists per habit and date. Each quantity or duration entry adds to that day's existing measured value; entries are not capped at the target, so users can record more than their goal. The visual progress indicator is capped at 100%. A timer entry is converted from minutes to seconds before it is saved.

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

## Forgiving analytics and rest days

The per-habit calendar can record an intentional rest day as a `skipped` activity with `reason: "Rest day"`. It is an explicit daily record, not a fabricated missed entry. The user can undo the rest-day marker. A completed date cannot also be marked as a rest day.

The Stats Overview derives rolling 7-day and 30-day progress from activity records and the habit schedule:

Both rolling windows use completed calendar days through yesterday. Today's activity remains in the Today view and does not reduce a rolling score or consume the missed-day buffer before the day ends.

- Completed records receive full credit.
- Partial quantitative and timer records receive credit in proportion to the recorded value or duration, capped at the habit target. An unmeasured partial record receives a conservative 50% credit.
- Planned rest days are excluded from the eligible target; they do not earn completion credit.
- For day-based routines with at least five scheduled days in a calendar week, one missed scheduled opportunity per habit per week is buffered. The buffer is applied independently in each rolling window. Weekend and lower-frequency routines do not receive a daily buffer; they are evaluated against their own weekly target.
- Daily schedules use scheduled dates. Weekly-frequency schedules are evaluated against their existing weekly target and prorated only for the portion of the week inside a rolling window.
- Recovery insights describe a return after missed scheduled opportunities. Current-day opportunities and unfinished weekly goals are not marked missed. They do not change the existing current/best streak calculations or rewrite history.
- If an activity record is unavailable, the existing completion bitmask remains a read fallback.

No schema migration was needed: all records continue to use activity schema v1. The measured `value` and `durationSeconds` fields were already part of the validated record contract and are included by JSON export, encrypted export, automatic backup, import and restore. CSV export includes each recorded measurement, target, unit, partial/completed state, and explicit rest-day entries; timer quantities are exported in seconds with the unit labelled. Native widget integration remains future work.

## Per-habit weekly consistency trends

The Personal reliability overview can show a 12-week consistency series for each Build habit. It uses 12 completed calendar weeks, aligned to the user's configured week start; the unfinished current week is never plotted as a zero. Break occurrence counts and Reduce measurements remain separate metrics and are not converted into Build completion percentages.

Each weekly point reuses the Stats reliability calculation:

- A scheduled opportunity is eligible unless the date is a planned rest day or vacation day.
- A recorded intentional rest day is excluded. Reason-aware non-rest skips such as Busy, Sick, and Forgot remain eligible missed opportunities.
- Daily schedules use scheduled dates; weekly-frequency habits use their existing weekly target, including the fortnightly target cadence.
- A tracked partial entry is not counted as a completed opportunity until its target is reached; forgiving progress continues to provide its separate proportional-credit view.
- Weeks with no eligible opportunities remain gaps, not 0% values. A trend chart requires at least three sampled completed weeks; the direction comparison is shown only after six sampled weeks and compares the first three with the latest three.
- A currently paused Build habit is shown as paused rather than assigned a zero trend.

The trend is calculated from existing activity and schedule functions. It adds no persisted records or schema migration. **Historical schedule revisions are not stored:** past weeks are evaluated using the habit's current saved schedule, and changing a schedule can therefore change how earlier weeks are interpreted. The interface discloses this limitation; exact historical cadence reconstruction would require effective-dated schedule history in a future storage change.


## Regression coverage

`tests/unit.cjs` covers record validation, dates within calendar months, idempotent migration, preservation of existing records, retry after a partial storage failure, backup/import compatibility, quantitative and timer accumulation, target completion, limit rejection, forgiving window calculations, weekly targets, proportional partial credit, and recovery after rest days. `tests/smoke.cjs` verifies binary completion mirroring, rest-day recording and undo, quantitative/duration habit creation, incremental progress logging, Add/Edit persistence, target edits without history rewrites, and reload behavior.


## Personal reliability goals — schema v1 extension

Goal direction is independent of measurement type. Existing habits default to `goalDirection: "build"`; supported directions are `build`, `break`, and `reduce`. Measurement remains `binary`, `quantitative`, or `timer`. Build goals may define an SLO objective (`sloTarget`, 50–100%, default 80%). Reduce goals may additionally define a daily or weekly `limitValue`.

Break occurrences and Reduce measurements are stored separately from daily completion and planned rest-day records:

- Key: `ht:g:<habitId>:YYYY-MM`
- Bucket: `schemaVersion: 1` plus an `events` array.
- Occurrence events record a date, optional trigger and context, and an event ID so accidental entries can be corrected.
- Measurement events record a quantity or duration in seconds. They never overwrite completion activity records.
- Import validates habit ownership, month/date consistency, event shape, unique IDs within a bucket, and value bounds. Export, encrypted export, automatic backups, snapshot inspection, import, and restore rollback preserve the event buckets.

The first UI workflow adds Break occurrence logging with optional trigger/context and explicit correction, plus Reduce usage logging and daily/weekly limit feedback. Occurrence entries are blameless observations, not missed or skipped completion records.
