/**
 * This oracle owns Pocket Arcade's Daily Challenge helpers: calendar date
 * formatting, daily score lookup, consecutive-day streak tracking, and the
 * seeded generator that gives everyone the same layout on a day. It owns
 * `src/components/daily.ts`.
 *
 * ```ts
 * localDate(new Date(2026, 11, 17, 23, 30)) // → "2026-12-17": local calendar YYYY-MM-DD
 * dailyKey("2026-12-17", "jewels") // → "arcade:daily:2026-12-17:jewels"
 * dailyBest("2026-12-17", "jewels") // → "Not played yet" when absent, "Today's best: 1,200" when stored
 * streak("2026-12-17", true) // → consecutive-day count; extends on day+1, resets after a gap
 * dailyRandom("2026-12-17:jewels") // → the FNV-1a-32 + mulberry32 reference sequence
 *   // → differs from every other date's jewels sequence and every other game's sequence that day
 * ```
 *
 * Why does a daily run at 11:30 PM in UTC-6 belong to today instead of
 * tomorrow? `Date.prototype.toISOString()` formats UTC, so the local offset
 * has to be removed first. And why would two emoji seeds (`"😀"` and `"😁"`)
 * share a layout? Hashing UTF-16 code units sees only their common high
 * surrogate first; the reference hashes whole code points.
 *
 * Four parts govern these helpers: the local calendar stamp (`localDate`), the
 * daily score slot (`dailyKey` / `dailyBest`), the streak record
 * (`arcade:streak`, the last recorded UTC day number and its count), and the
 * seed state (the 32-bit FNV-1a hash of the seed that starts mulberry32).
 *
 * Laws:
 * - For every calendar instant in 1970..2099 and timezone offset,
 *   `localDate(now)` returns the local `YYYY-MM-DD` date, and `localDate()`
 *   uses the current clock.
 * - For every date string and game slug, `dailyKey(date, slug)` formats
 *   `arcade:daily:${date}:${slug}`, and `dailyBest(date, slug)` formats the
 *   stored score or returns `"Not played yet"` when absent or storage throws.
 * - For every sequence of valid `YYYY-MM-DD` visits, `streak(date, record)`
 *   keeps the count on same-day visits, extends it by 1 on the next day when
 *   recording (a peek reports the prior count plus nothing), resets after a
 *   gap, never overwrites a newer stored day from an earlier date, and falls
 *   back to `Number(record)` when storage fails.
 * - For every seed, `dailyRandom(seed)` yields the reference sequence, and
 *   generators made from the same seed do not share state.
 * - For every game and two different dates in 2000..2199, and for every two
 *   games on one date, the daily seeds give different sequences. With a
 *   32-bit seed state, pairs that differ in both game and date can collide,
 *   and no promise covers them.
 *
 * The model formats dates from civil fields, keeps storage in a map, and runs
 * its own FNV-1a and mulberry32 in unsigned 32-bit words with a multiply
 * built from 16-bit halves. Constructed histories cover UTC-midnight
 * rollover, leap days and 31st days, storage errors, zero scores, every
 * streak transition, and astral-character seed pairs. The distinctness law
 * runs every date of the range for each game, and every game on each date.
 *
 * Limits: `streak` is modeled only for valid `YYYY-MM-DD` dates and
 * well-formed or failing storage; `streak("not-a-date")` and stored JSON
 * missing `count` have no adopted behavior.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import {
  dailyBest,
  dailyKey,
  dailyRandom,
  localDate,
  streak,
} from "../src/components/daily";
import { games } from "../src/games/registry";
import { drawInterleaved, fnv1a32, mulberry32Draws, type TwoSeedHistory } from "./support/prng-reference";
import { createMemoryStorage, withStorage } from "./support/storage";

function formatDayNumber(dayNum: number): string {
  const d = new Date(dayNum * 86400000);
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ============================================================================
// 1. localDate
// ============================================================================

interface LocalDateHistory {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  offsetMinutes: number | null; // null uses real local Date; number tests custom getTimezoneOffset
}

const LAST_LOCAL_DAY = Date.UTC(2099, 11, 31) / 86400000;

// A day number since 1970-01-01 becomes a civil date, so every real date
// (29 February, the 31st) is generated and no impossible one is.
const localDateArb: fc.Arbitrary<LocalDateHistory> = fc
  .record({
    dayNumber: fc.integer({ min: 0, max: LAST_LOCAL_DAY }),
    hour: fc.integer({ min: 0, max: 23 }),
    minute: fc.integer({ min: 0, max: 59 }),
    offsetMinutes: fc.constantFrom<number | null>(null, -840, -540, -60, 0, 60, 330, 360, 720),
  })
  .map(
    ({ dayNumber, ...rest }) => {
      const d = new Date(dayNumber * 86400000);
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), ...rest };
    },
    (value: unknown) => {
      const h = value as LocalDateHistory;
      const dayNumber = Date.UTC(h.year, h.month - 1, h.day) / 86400000;
      const d = new Date(dayNumber * 86400000);
      if (d.getUTCFullYear() !== h.year || d.getUTCMonth() + 1 !== h.month || d.getUTCDate() !== h.day) {
        throw new Error("not a calendar date");
      }
      return { dayNumber, hour: h.hour, minute: h.minute, offsetMinutes: h.offsetMinutes };
    },
  );

// Independent model: formats the local calendar date directly from civil components
// without going through `toISOString()` offset arithmetic.
function modelLocalDate(h: LocalDateHistory): string {
  const y = String(h.year).padStart(4, "0");
  const m = String(h.month).padStart(2, "0");
  const d = String(h.day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

oracleProperty({
  id: "local-date-format",
  owns: ["src/components/daily.ts#localDate"],
  law: {
    statement:
      "For every civil date and time in 1970..2099 and every timezone offset, localDate(now) returns the local YYYY-MM-DD calendar date.",
    authority:
      "src/pages/index.tsx:43-44 and src/components/GamePlayer.tsx:117 (daily challenge uses localDate() as YYYY-MM-DD local calendar day)",
    limits:
      "Offsets are drawn from nine real zones (UTC-12..UTC+14 sampled); an invalid Date is outside the domain.",
  },
  histories: {
    arbitrary: localDateArb,
    runs: 100,
    fixedSeeds: [42],
    states: [
      "negative-offset-rollover",
      "positive-offset-rollover",
      "utc-zero",
      "real-date",
      "leap-day",
      "day-31",
    ],
    constructed: [
      {
        name: "leap day late evening west of UTC",
        enters: ["leap-day", "positive-offset-rollover"],
        build: (): LocalDateHistory => ({
          year: 2024,
          month: 2,
          day: 29,
          hour: 23,
          minute: 45,
          offsetMinutes: 360,
        }),
      },
      {
        name: "New Year's Eve late evening west of UTC",
        enters: ["day-31", "positive-offset-rollover"],
        build: (): LocalDateHistory => ({
          year: 2031,
          month: 12,
          day: 31,
          hour: 23,
          minute: 30,
          offsetMinutes: 360,
        }),
      },
      {
        name: "late evening west of UTC rolls over in UTC",
        enters: ["positive-offset-rollover"],
        build: (base): LocalDateHistory => ({
          ...base,
          hour: 23,
          minute: 30,
          offsetMinutes: 360,
        }),
      },
      {
        name: "early morning east of UTC rolls back in UTC",
        enters: ["negative-offset-rollover"],
        build: (base): LocalDateHistory => ({
          ...base,
          hour: 0,
          minute: 30,
          offsetMinutes: -540,
        }),
      },
      {
        name: "exact UTC timezone offset",
        enters: ["utc-zero"],
        build: (base): LocalDateHistory => ({
          ...base,
          offsetMinutes: 0,
        }),
      },
      {
        name: "real Date instance with system timezone",
        enters: ["real-date"],
        build: (base): LocalDateHistory => ({
          ...base,
          offsetMinutes: null,
        }),
      },
    ],
  },
  model: (plan) => modelLocalDate(plan),
  reached: (plan) => {
    const states: string[] = [];
    if (plan.offsetMinutes === null) states.push("real-date");
    else if (plan.offsetMinutes === 0) states.push("utc-zero");
    else if (plan.offsetMinutes > 0 && plan.hour >= 22) states.push("positive-offset-rollover");
    else if (plan.offsetMinutes < 0 && plan.hour <= 2) states.push("negative-offset-rollover");
    if (plan.month === 2 && plan.day === 29) states.push("leap-day");
    if (plan.day === 31) states.push("day-31");
    return states;
  },
  driver: (plan, observe) => {
    let target: Date;
    if (plan.offsetMinutes === null) {
      target = new Date(plan.year, plan.month - 1, plan.day, plan.hour, plan.minute, 0, 0);
    } else {
      // Build a Date whose UTC epoch corresponds to the chosen local civil wall clock
      // at `offsetMinutes`, and override getTimezoneOffset to isolate the offset math.
      const utcMs =
        Date.UTC(plan.year, plan.month - 1, plan.day, plan.hour, plan.minute, 0, 0) +
        plan.offsetMinutes * 60000;
      target = new Date(utcMs);
      const offset = plan.offsetMinutes;
      target.getTimezoneOffset = () => offset;
    }
    try {
      observe("formatted", localDate(target));
      // Also exercise the default argument (`now = new Date()`) and verify it matches
      // the system local date bracketed before and after the call.
      const before = new Date();
      const def = localDate();
      const after = new Date();
      const fmt = (d: Date) =>
        `${String(d.getFullYear()).padStart(4, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      observe("default-valid", def === fmt(before) || def === fmt(after));
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const formatted = observations.find((o) => o.checkpoint === "formatted")?.value;
    const defaultValid = observations.find((o) => o.checkpoint === "default-valid")?.value;
    return (
      differs("error", "local-date-format", err, null) ??
      differs("formatted", "local-date-format", formatted, expected) ??
      differs("default-valid", "local-date-format", defaultValid, true) ??
      pass
    );
  },
  calibrations: [
    {
      name: "UTC date instead of local date across midnight",
      law: "local-date-format",
      history: { constructed: "late evening west of UTC rolls over in UTC" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "formatted" ? { ...o, value: "1999-01-01" } : o)),
    },
  ],
});

// ============================================================================
// 2. dailyKey & dailyBest
// ============================================================================

interface DailyBestHistory {
  date: string;
  slug: string;
  stored: string | null;
  throwing: boolean;
}

const dateStrArb = fc.integer({ min: 18000, max: 25000 }).map(formatDayNumber, (s: unknown) => {
  if (typeof s !== "string") throw new Error("not a string");
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) throw new Error("not a date");
  return Math.round(ms / 86400000);
});

const slugArb = fc.constantFrom(
  "jewels",
  "invaders",
  "gobble",
  "bricks",
  "flap",
  "bloom",
  "strike",
  "tictac",
);

const dailyBestArb: fc.Arbitrary<DailyBestHistory> = fc.record({
  date: dateStrArb,
  slug: slugArb,
  stored: fc.oneof(
    fc.constant(null),
    fc.integer({ min: 0, max: 250000 }).map(String, (s: unknown) => {
      if (typeof s !== "string") throw new Error("not a string");
      const n = Number(s);
      if (!Number.isInteger(n) || String(n) !== s) throw new Error("not int string");
      return n;
    }),
  ),
  throwing: fc.boolean(),
});

// Independent model for key construction and display text.
function modelDailyBest(h: DailyBestHistory) {
  const key = `arcade:daily:${h.date}:${h.slug}`;
  const text =
    !h.throwing && h.stored !== null
      ? `Today's best: ${Number(h.stored).toLocaleString()}`
      : "Not played yet";
  return { key, text };
}

oracleProperty({
  id: "daily-key-and-best",
  owns: ["src/components/daily.ts#dailyKey", "src/components/daily.ts#dailyBest"],
  law: {
    statement:
      "For every date, slug, and storage state, dailyKey formats arcade:daily:<date>:<slug> and dailyBest formats Today's best: <score> when present or Not played yet when absent or storage throws.",
    authority:
      "src/components/daily.ts:5-13 and src/components/GamePlayer.tsx:357 (Daily Challenge start sheet displays dailyBest)",
    limits:
      "Numeric score strings 0..250000 are modeled; malformed non-numeric strings in storage are outside normal gameplay.",
  },
  histories: {
    arbitrary: dailyBestArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["absent", "zero-score", "positive-score", "storage-error"],
    constructed: [
      {
        name: "missing score entry",
        enters: ["absent"],
        build: (base): DailyBestHistory => ({ ...base, stored: null, throwing: false }),
      },
      {
        name: "zero score recorded on run start",
        enters: ["zero-score"],
        build: (base): DailyBestHistory => ({ ...base, stored: "0", throwing: false }),
      },
      {
        name: "positive score formatted with locale separators",
        enters: ["positive-score"],
        build: (base): DailyBestHistory => ({ ...base, stored: "12500", throwing: false }),
      },
      {
        name: "storage throws on read",
        enters: ["storage-error"],
        build: (base): DailyBestHistory => ({ ...base, stored: "5000", throwing: true }),
      },
    ],
  },
  model: (plan) => modelDailyBest(plan),
  reached: (plan) => {
    if (plan.throwing) return ["storage-error"];
    if (plan.stored === null) return ["absent"];
    if (plan.stored === "0") return ["zero-score"];
    return ["positive-score"];
  },
  driver: (plan, observe) => {
    const key = dailyKey(plan.date, plan.slug);
    observe("key", key);
    const initial: Record<string, string> = {};
    if (plan.stored !== null) initial[key] = plan.stored;
    const storage = createMemoryStorage(initial, plan.throwing);
    const text = withStorage(storage, () => dailyBest(plan.date, plan.slug));
    observe("best", text);
  },
  check: (_plan, observations, expected) => {
    const key = observations.find((o) => o.checkpoint === "key")?.value;
    const best = observations.find((o) => o.checkpoint === "best")?.value;
    return (
      differs("key", "daily-key-and-best", key, expected.key) ??
      differs("best", "daily-key-and-best", best, expected.text) ??
      pass
    );
  },
  calibrations: [
    {
      name: "treats stored zero as Not played yet",
      law: "daily-key-and-best",
      history: { constructed: "zero score recorded on run start" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "best" ? { ...o, value: "Not played yet" } : o)),
    },
  ],
});

// ============================================================================
// 3. streak
// ============================================================================

interface StreakStep {
  dayOffset: number; // offset from baseDay (can be 0, +1, +2..+5, or negative)
  record: boolean;
  throwing: boolean;
}

interface StreakHistory {
  baseDay: number;
  steps: ReadonlyArray<StreakStep>;
}

const streakStepArb: fc.Arbitrary<StreakStep> = fc.record({
  dayOffset: fc.integer({ min: -3, max: 12 }),
  record: fc.boolean(),
  throwing: fc.boolean(),
});

const streakArb: fc.Arbitrary<StreakHistory> = fc.record({
  baseDay: fc.integer({ min: 19000, max: 22000 }),
  steps: fc.array(streakStepArb, { minLength: 1, maxLength: 12 }),
});

// Independent pure state-machine model of the daily streak.
function modelStreak(h: StreakHistory) {
  let savedDay: number | null = null;
  let savedCount = 0;
  const outputs: number[] = [];

  for (const step of h.steps) {
    const day = h.baseDay + step.dayOffset;
    if (step.throwing) {
      outputs.push(step.record ? 1 : 0);
      continue;
    }
    if (savedDay === day) {
      outputs.push(savedCount);
      continue;
    }
    const continues = savedDay !== null && savedDay === day - 1;
    const count = (continues ? savedCount : 0) + (step.record ? 1 : 0);
    if (step.record && (savedDay === null || savedDay <= day)) {
      savedDay = day;
      savedCount = count;
    }
    outputs.push(count);
  }

  return {
    outputs,
    finalStored: savedDay === null ? null : { day: savedDay, count: savedCount },
  };
}

oracleProperty({
  id: "daily-streak-lifecycle",
  owns: ["src/components/daily.ts#streak"],
  law: {
    statement:
      "For every sequence of calendar-day streak peeks and recordings, consecutive days extend the streak by 1, same-day repeats keep the current count, multi-day gaps reset it, earlier dates never overwrite a newer recorded day, and storage errors return Number(record).",
    authority:
      "src/components/daily.ts:15-27, src/components/trophies.ts:31-32 ('Play the Daily 3/7 days in a row'), and src/components/GamePlayer.tsx:157",
    limits:
      "Covers valid YYYY-MM-DD dates and clean or throwing storage; invalid date strings and manually corrupted JSON payloads are outside normal app input.",
  },
  histories: {
    arbitrary: streakArb,
    runs: 100,
    fixedSeeds: [42],
    states: [
      "first-record",
      "same-day-repeat",
      "consecutive-extend",
      "gap-reset",
      "past-date-preserved",
      "storage-error",
      "default-peek",
    ],
    constructed: [
      {
        name: "first play starts a 1-day streak",
        enters: ["first-record"],
        build: (base): StreakHistory => ({
          baseDay: base.baseDay,
          steps: [{ dayOffset: 0, record: true, throwing: false }],
        }),
      },
      {
        name: "same-day replay and peek keep streak unchanged",
        enters: ["first-record", "same-day-repeat", "default-peek"],
        build: (base): StreakHistory => ({
          baseDay: base.baseDay,
          steps: [
            { dayOffset: 0, record: true, throwing: false },
            { dayOffset: 0, record: true, throwing: false },
            { dayOffset: 0, record: false, throwing: false },
          ],
        }),
      },
      {
        name: "three consecutive days extend streak to 3",
        enters: ["first-record", "consecutive-extend"],
        build: (base): StreakHistory => ({
          baseDay: base.baseDay,
          steps: [
            { dayOffset: 0, record: true, throwing: false },
            { dayOffset: 1, record: true, throwing: false },
            { dayOffset: 2, record: true, throwing: false },
          ],
        }),
      },
      {
        name: "skipping a day resets streak on peek and record",
        enters: ["first-record", "gap-reset", "default-peek"],
        build: (base): StreakHistory => ({
          baseDay: base.baseDay,
          steps: [
            { dayOffset: 0, record: true, throwing: false },
            { dayOffset: 2, record: false, throwing: false },
            { dayOffset: 2, record: true, throwing: false },
          ],
        }),
      },
      {
        name: "recording an earlier date does not overwrite a newer stored day",
        enters: ["first-record", "consecutive-extend", "past-date-preserved"],
        build: (base): StreakHistory => ({
          baseDay: base.baseDay,
          steps: [
            { dayOffset: 5, record: true, throwing: false },
            { dayOffset: 6, record: true, throwing: false },
            { dayOffset: 3, record: true, throwing: false },
            { dayOffset: 6, record: false, throwing: false },
          ],
        }),
      },
      {
        name: "storage throws during peek and record",
        enters: ["storage-error"],
        build: (base): StreakHistory => ({
          baseDay: base.baseDay,
          steps: [
            { dayOffset: 0, record: false, throwing: true },
            { dayOffset: 0, record: true, throwing: true },
          ],
        }),
      },
    ],
  },
  model: (plan) => modelStreak(plan),
  reached: (plan) => {
    const states = new Set<string>();
    let savedDay: number | null = null;
    for (const step of plan.steps) {
      const day = plan.baseDay + step.dayOffset;
      if (step.throwing) {
        states.add("storage-error");
        continue;
      }
      if (!step.record) states.add("default-peek");
      if (savedDay === null && step.record) {
        states.add("first-record");
        savedDay = day;
      } else if (savedDay !== null) {
        if (day === savedDay) states.add("same-day-repeat");
        else if (day === savedDay + 1 && step.record) {
          states.add("consecutive-extend");
          savedDay = day;
        } else if (day > savedDay + 1) {
          states.add("gap-reset");
          if (step.record) savedDay = day;
        } else if (day < savedDay && step.record) {
          states.add("past-date-preserved");
        }
      }
    }
    return states;
  },
  driver: (plan, observe) => {
    const backing = new Map<string, string>();
    const outputs: number[] = [];
    for (const step of plan.steps) {
      const date = formatDayNumber(plan.baseDay + step.dayOffset);
      const storage = createMemoryStorage(Object.fromEntries(backing), step.throwing);
      const result = withStorage(storage, () =>
        step.record ? streak(date, true) : streak(date),
      );
      outputs.push(result);
      if (!step.throwing) {
        const raw = storage.getItem("arcade:streak");
        if (raw === null) backing.delete("arcade:streak");
        else backing.set("arcade:streak", raw);
      }
    }
    observe("outputs", outputs);
    const rawFinal = backing.get("arcade:streak");
    observe("finalStored", rawFinal ? JSON.parse(rawFinal) : null);
  },
  check: (_plan, observations, expected) => {
    const outputs = observations.find((o) => o.checkpoint === "outputs")?.value;
    const finalStored = observations.find((o) => o.checkpoint === "finalStored")?.value;
    return (
      differs("outputs", "daily-streak-lifecycle", outputs, expected.outputs) ??
      differs("finalStored", "daily-streak-lifecycle", finalStored, expected.finalStored) ??
      pass
    );
  },
  calibrations: [
    {
      name: "fails to increment streak on consecutive day",
      law: "daily-streak-lifecycle",
      history: { constructed: "three consecutive days extend streak to 3" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "outputs" ? { ...o, value: [1, 1, 1] } : o)),
    },
  ],
});

// ============================================================================
// 4. dailyRandom
// ============================================================================

// The reference generator (tests/support/prng-reference.ts) is written from
// the two published algorithms rather than from production: FNV-1a-32 over
// the seed's Unicode code points, whose 32-bit result seeds mulberry32.
const referenceDraws = (seed: string, count: number) => mulberry32Draws(fnv1a32(seed), count);

type DailyRandomHistory = TwoSeedHistory<string>;

const seedArb = fc.string({ unit: "binary", minLength: 0, maxLength: 32 });

const dailyRandomArb: fc.Arbitrary<DailyRandomHistory> = fc.record({
  seedA: seedArb,
  seedB: seedArb,
  samples: fc.integer({ min: 1, max: 12 }),
});

oracleProperty({
  id: "daily-random-reference",
  owns: ["src/components/daily.ts#dailyRandom"],
  law: {
    statement:
      "For every seed string, dailyRandom(seed) yields the reference sequence: FNV-1a-32 over the seed's Unicode code points seeds mulberry32, and each generator advances only its own state.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-17: dailyRandom is pinned to FNV-1a-32 over code points followed by the reference mulberry32, so a release cannot change a day's layouts. src/components/GamePlayer.tsx:356 promises 'Everyone gets the same layout today'.",
    limits:
      "Seeds are strings without lone surrogates (fast-check binary unit), up to 32 code points, with 1..12 draws per generator.",
  },
  histories: {
    arbitrary: dailyRandomArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["empty-seed", "daily-slug-seed", "identical-seeds", "astral-unicode-pair"],
    constructed: [
      {
        name: "empty seed vs single character",
        enters: ["empty-seed"],
        build: (base): DailyRandomHistory => ({ ...base, seedA: "", seedB: "a", samples: 6 }),
      },
      {
        name: "two games on the same daily date",
        enters: ["daily-slug-seed"],
        build: (base): DailyRandomHistory => ({
          ...base,
          seedA: "2026-12-17:jewels",
          seedB: "2026-12-17:bricks",
          samples: 6,
        }),
      },
      {
        name: "same seed for all three generators",
        enters: ["identical-seeds"],
        build: (base): DailyRandomHistory => ({ ...base, seedB: base.seedA, samples: 6 }),
      },
      {
        name: "distinct astral Unicode emoji sharing high surrogate",
        enters: ["astral-unicode-pair"],
        build: (base): DailyRandomHistory => ({ ...base, seedA: "😀", seedB: "😁", samples: 6 }),
      },
    ],
  },
  model: (plan) => ({
    seqA: referenceDraws(plan.seedA, plan.samples),
    seqB: referenceDraws(plan.seedB, plan.samples),
  }),
  reached: (plan) => {
    const states: string[] = [];
    if (plan.seedA === "" || plan.seedB === "") states.push("empty-seed");
    if (/^\d{4}-\d{2}-\d{2}:[a-z]+$/.test(plan.seedA) && /^\d{4}-\d{2}-\d{2}:[a-z]+$/.test(plan.seedB)) {
      states.push("daily-slug-seed");
    }
    if (plan.seedA === plan.seedB) states.push("identical-seeds");
    const [a, b] = [Array.from(plan.seedA), Array.from(plan.seedB)];
    if (
      a.length === 1 &&
      b.length === 1 &&
      plan.seedA !== plan.seedB &&
      plan.seedA.length === 2 &&
      plan.seedA.charCodeAt(0) === plan.seedB.charCodeAt(0)
    ) {
      states.push("astral-unicode-pair");
    }
    return states;
  },
  driver: (plan, observe) => drawInterleaved(plan, dailyRandom, observe),
  check: (_plan, observations, expected) => {
    const get = (checkpoint: string) => observations.find((o) => o.checkpoint === checkpoint)?.value;
    return (
      differs("error", "daily-random-reference", get("error"), null) ??
      differs("seqA1", "daily-random-reference", get("seqA1"), expected.seqA) ??
      differs("seqB", "daily-random-reference", get("seqB"), expected.seqB) ??
      differs("seqA2", "daily-random-reference", get("seqA2"), expected.seqA) ??
      pass
    );
  },
  calibrations: [
    {
      name: "hashing UTF-16 code units merges emoji that share a high surrogate",
      law: "daily-random-reference",
      history: { constructed: "distinct astral Unicode emoji sharing high surrogate" },
      driver: (plan, observe) =>
        drawInterleaved(
          plan,
          (seed) => {
            const draws = mulberry32Draws(fnv1a32(seed, "code unit"), plan.samples);
            let i = 0;
            return () => draws[i++]!;
          },
          observe,
        ),
    },
    {
      name: "a second generator from the same seed continues the first one's stream",
      law: "daily-random-reference",
      history: { constructed: "same seed for all three generators" },
      corrupt: (trace, plan) => {
        const continued = referenceDraws(plan.seedA, plan.samples * 2).slice(plan.samples);
        return trace.map((o) => (o.checkpoint === "seqA2" ? { ...o, value: continued } : o));
      },
    },
  ],
});

// ============================================================================
// 5. dailyRandom across real daily seeds
// ============================================================================

// GamePlayer seeds a daily run with `${localDate()}:${slug}`. Two groupings
// matter to players: one game on two different dates (yesterday's layout
// must not come back), and two games on the same date. A pair that differs in
// both game and date is not compared: its layouts are never side by side, and
// with a 32-bit seed state such pairs do collide (2030-06-23:simon and
// 2031-08-02:jewels share a sequence).
const FIRST_DAILY_DAY = Date.UTC(2000, 0, 1) / 86400000;
const LAST_DAILY_DAY = Date.UTC(2199, 11, 31) / 86400000;
const DAILY_SLUGS = games.map((g) => g.slug);
const DAILY_DATES = Array.from({ length: LAST_DAILY_DAY - FIRST_DAILY_DAY + 1 }, (_, i) =>
  formatDayNumber(FIRST_DAILY_DAY + i),
);

// `slug` set: that game on every date. `slug` null: every game, date by date.
interface DailySeedGroupHistory {
  slug: string | null;
}

function dailySeedGroups(plan: DailySeedGroupHistory): string[][] {
  const { slug } = plan;
  return slug === null
    ? DAILY_DATES.map((date) => DAILY_SLUGS.map((s) => `${date}:${s}`))
    : [DAILY_DATES.map((date) => `${date}:${slug}`)];
}

// Two seeds are reported only when their first eight draws agree, so every
// reported pair is a real collision for any sequence a game reads. A key on
// the first two draws finds candidates without holding every sequence.
function findCollisions(
  plan: DailySeedGroupHistory,
  seedOf: (seed: string) => string,
  observe: (checkpoint: string, value: unknown) => void,
) {
  const draws = (seed: string, n: number) => {
    const next = dailyRandom(seedOf(seed));
    return Array.from({ length: n }, () => next());
  };
  try {
    const collisions: [string, string][] = [];
    let compared = 0;
    for (const group of dailySeedGroups(plan)) {
      const byKey = new Map<string, string>();
      for (const seed of group) {
        compared++;
        const key = draws(seed, 2).join(",");
        const other = byKey.get(key);
        if (other === undefined) byKey.set(key, seed);
        else if (draws(other, 8).join(",") === draws(seed, 8).join(",") && collisions.length < 5) {
          collisions.push([other, seed]);
        }
      }
    }
    observe("collisions", collisions);
    observe("compared", compared);
    observe("error", null);
  } catch (err) {
    observe("error", err instanceof Error ? err.message : String(err));
  }
}

oracleProperty({
  id: "daily-random-distinct-days",
  owns: ["src/components/daily.ts#dailyRandom"],
  law: {
    statement:
      "For every registered game and every two different dates in 2000..2199, the daily seeds `<date>:<slug>` give different dailyRandom sequences, and on every date in that range, every two different games give different sequences.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-17: one game never repeats a daily sequence on two dates, and two games never share one on the same date; pairs that differ in both game and date are not promised distinct.",
    limits:
      "Dates 2000-01-01..2199-12-31 and the games in src/games/registry.ts. Sequences are compared on their first eight draws.",
  },
  histories: {
    enumerated: [...DAILY_SLUGS.map((slug) => ({ slug })), { slug: null }],
    states: ["one-game-across-dates", "games-on-one-date"],
  },
  label: (h) => (h.slug === null ? "every game, date by date" : `${h.slug} across dates`),
  model: (plan) => ({
    collisions: [],
    compared: plan.slug === null ? DAILY_DATES.length * DAILY_SLUGS.length : DAILY_DATES.length,
  }),
  reached: (plan) => [plan.slug === null ? "games-on-one-date" : "one-game-across-dates"],
  driver: (plan, observe) => findCollisions(plan, (seed) => seed, observe),
  check: (_plan, observations, expected) => {
    const get = (checkpoint: string) => observations.find((o) => o.checkpoint === checkpoint)?.value;
    return (
      differs("error", "daily-random-distinct-days", get("error"), null) ??
      differs("compared", "daily-random-distinct-days", get("compared"), expected.compared) ??
      differs("collisions", "daily-random-distinct-days", get("collisions"), expected.collisions) ??
      pass
    );
  },
  calibrations: [
    {
      name: "a seed without its date repeats the game's layout every day",
      law: "daily-random-distinct-days",
      history: { enumerated: 0 },
      driver: (plan, observe) => findCollisions(plan, (seed) => seed.slice(11), observe),
    },
    {
      name: "a seed without its slug gives every game the same layout",
      law: "daily-random-distinct-days",
      history: { enumerated: DAILY_SLUGS.length },
      driver: (plan, observe) => findCollisions(plan, (seed) => seed.slice(0, 10), observe),
    },
  ],
});
