# Stats 2.0 analytics contract — Stage 1

This document records the calculation contracts established before the Stats 2.0 interface is changed.

## Existing persisted activity states

The activity store remains schema version 1. No storage migration is part of this stage.

- `completed`: a completed opportunity.
- `partial`: a partial/minimum-viable opportunity. Binary habits earn 0.5 credit. Quantitative and timer habits earn a clamped progress-to-target ratio when a valid measurement and target exist; legacy partial records without a usable measurement retain the 0.5 fallback.
- `skipped`: an explicitly skipped/rest opportunity. Existing reason-aware semantics remain authoritative: Busy, Sick and Forgot are missed opportunities; planned rest and legacy/unknown skip reasons remain excused according to the existing compatibility rule.
- Missing activity on a scheduled date is a miss unless the date is excused by vacation/rest semantics.
- Vacation exclusions and weekly-target schedule semantics remain owned by the existing app scheduling layer.

The shared `getActivityCredit` helper now centralizes the existing credit policy. It does not change persisted data or status values.

## Two different rates — intentionally

The existing `summarizeWindow` remains unchanged for the current forgiving dashboard. Its eligible denominator subtracts both excused and tolerated opportunities. This preserves existing product behavior.

Stats 2.0 uses `summarizeConsistencyWindow`:

`eligible = scheduled - excused`

`consistencyRate = earned / eligible * 100`

Grace/tolerance is exposed separately as `graceBufferUsed`; it does not reduce the consistency denominator or add earned credit. This makes the rolling consistency measure comparable across windows without silently forgiving misses.

## Comparison windows

`compareRollingWindows(current, previous)` applies the same consistency calculation independently to both supplied windows. It reports the percentage-point delta only when both windows have an eligible denominator. The caller is responsible for supplying completed, non-future date ranges and the same schedule/exclusion policy to each window.

## Habit health

`classifyHabitHealth` uses a default minimum of five eligible opportunities. Below that sample it returns `insufficient-data`. Otherwise:

- Thriving: >=80%.
- Building: >=50% and <80%.
- Drifting: <50%.

The minimum is configurable for tests and future product tuning.

## Bounce-back

`computeBounceBackRate` expects one normalized record per scheduled opportunity for a single habit. The schedule-aware caller must omit unscheduled and excused dates (or provide excused dates as `skipped`). Skipped opportunities are ignored. A missed opportunity is included in the denominator only when a later eligible opportunity is observed. The next eligible `completed` or `partial` opportunity counts as recovery; a next `missed` opportunity does not. A final miss without an observed follow-up remains pending and is excluded from the denominator.

Conflicting duplicate dates are discarded rather than arbitrarily selecting one status. Partial activity counts as resumed effort, consistent with its existing earned-credit semantics.

## Rhythm patterns

`computePatternSummary` accepts normalized scheduled opportunities with a valid local date key and optional `timeWindow` (`morning`, `afternoon`, `evening`, or `anytime`). The schedule-aware caller supplies the habit's intended time window. Full, partial, missed and non-excused skipped opportunities contribute 1, fractional, or 0 earned credit. The schedule-aware caller omits vacation/rest/other excused opportunities before aggregation; a Busy, Sick or Forgot skip remains eligible and contributes zero. Peak/friction callouts require the configured minimum sample (default three) so sparse data does not create misleading observations.

Weekday is derived from the date key using UTC calendar arithmetic, avoiding machine-timezone drift for a local date key.

## Non-goals in Stage 1

- No new persisted state, migration, telemetry, or network dependency.
- No dashboard rendering or controller wiring.
- No changes to the current forgiving summary or streak calculations.
- No causal claims from co-occurrence patterns.


## Habit Health & Recovery — Stage 4 implementation

The Overview computes one rolling 30-day health snapshot per active, unpaused Build habit, ending yesterday so the current incomplete day cannot become a miss. The eligible denominator is scheduled opportunities minus rest/vacation exclusions. Shared activity credit is used for completed and partial progress; reason-aware Busy/Sick/Forgot skips remain eligible zero-credit misses. No new stored state is introduced.

Health tiers use the existing classifyHabitHealth contract and a minimum of five eligible opportunities: Thriving (>=80%), Building (>=50% and <80%), Drifting (<50%), and Insufficient data below the sample threshold. Each habit receives a conservative next action: keep the current rhythm, protect the next scheduled opportunity, consider a smaller goal or a different cue/time, or keep recording to build a baseline.

Bounce-back is computed per habit from eligible scheduled opportunities in chronological order. A miss enters the denominator only when the next eligible scheduled opportunity is observed. The next completed or partial opportunity counts as recovery; a next miss does not. The latest miss remains pending and is excluded. Rest days, vacation and unscheduled dates are omitted before calling the analytics helper. The Overview aggregates the per-habit numerators and denominators without merging opportunity sequences across habits.

The All / Core / category scope is shared by Consistency Pulse, Rhythm & Patterns and Habit Health & Recovery. Per-habit rows retain a calendar-history drill-down. No guilt-based language, score, streak pressure, telemetry or network dependency is added.


## Personal Insights — Stage 5 implementation

The Overview surfaces at most two observations from the same filtered 12-week opportunity set used by Rhythm & Patterns. Weekday and configured time-window comparisons are emitted only when each compared group meets the eight-opportunity minimum. Within-user habit co-occurrence compares only dates on which both habits had an eligible scheduled opportunity. Partial progress counts as progress; missed and non-excused skipped opportunities remain zero-credit. Rest/vacation and unscheduled dates are omitted before analysis.

Duplicate records for the same habit/date are discarded from pairwise co-occurrence rather than selected arbitrarily. A pair is shown only after at least eight overlapping eligible dates; the observation reports both-progress days over overlapping scheduled days. The wording explicitly labels this as a descriptive association and states that it does not establish causation. At most two observations are shown; insufficient sample sizes produce an explanatory empty state rather than weak or speculative claims.
