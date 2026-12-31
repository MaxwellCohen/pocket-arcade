/**
 * This oracle owns Pocket Arcade's trophy aggregation, per-game unlock awards,
 * and run-progress persistence. It owns `src/components/trophies.ts`.
 *
 * ```ts
 * progress(true) // → { best, runs, days, global[8] } aggregated from localStorage
 * progress(false) // → empty snapshot with all 8 global trophies unearned (SSR-safe)
 * trophies(game, p) // → [First run, Silver look unlocked, Gold look unlocked]
 * recordRun("jewels", "timed", ["classic", "timed"], 3) // → marks mode played, sets variety when all modes played
 * recordRun("jewels", "classic", ["classic"], 2) // → arcade:longest stays "9" after a 9-day streak
 * ```
 *
 * Why does a player who scores 6,000 in the Daily Challenge of Gemquake unlock
 * the Silver look even without playing normal mode? `progress()` merges both
 * `arcade:best:<slug>:*` and `arcade:daily:<date>:<slug>` under `best[slug]`,
 * taking the maximum across every mode, difficulty, and daily run.
 *
 * Three moving parts govern trophy progress: storage scanning (`progress`),
 * threshold evaluation (`global` and per-game `trophies`), and mode/streak
 * recording (`recordRun`).
 *
 * Laws:
 * - For every localStorage snapshot (including non-arcade keys, multiple best/
 *   daily entries per game, non-numeric values, and throwing storage),
 *   `progress(true)` computes per-slug max scores across `best` and `daily`,
 *   per-slug run counts, `days = max(todayStreak, longest)`, and the exact
 *   earned state of all 8 global trophies at their documented thresholds
 *   (5, 15, all registered games; 3, 7 days; 100 total runs; hardWin; variety).
 *   `progress(false)` ignores storage and returns an empty unearned snapshot.
 * - For every registered game and every progress snapshot, `trophies(g, p)`
 *   returns First run (`Boolean(p.runs[g.slug])`), Silver look unlocked
 *   (`p.best[g.slug] >= g.unlock[0]`), and Gold look unlocked
 *   (`p.best[g.slug] >= g.unlock[1]`) with exact titles and formatted hints.
 * - For every sequence of `recordRun(slug, mode, modes, days)` calls,
 *   each played mode is persisted at `arcade:played:<slug>:<mode> = "1"`,
 *   `arcade:longest` holds the largest streak stored or reported so far, so
 *   a 2-day streak after a 9-day one leaves it at 9; `arcade:variety = "1"` is
 *   set iff `modes.length > 1` and every mode in `modes` has been recorded,
 *   and storage failures never throw.
 *
 * The model reads only the generated storage entries and call sequence, never
 * calling production helpers. Constructed histories sit on both sides and the
 * exact boundary of every numeric threshold (4/5, 14/15, all-but-one/all games, 2/3, 6/7,
 * 99/100, unlock-1/unlock).
 *
 * Limits: negative run counts in manually tampered storage are outside normal
 * gameplay.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { games } from "../src/games/registry";
import { localDate } from "../src/components/daily";
import { looks, progress, recordRun, trophies } from "../src/components/trophies";
import { createMemoryStorage, withStorage } from "./support/storage";

const SLUGS = games.map((g) => g.slug);

// ============================================================================
// 1. progress()
// ============================================================================

interface StorageEntry {
  key: string;
  value: string;
}

interface ProgressHistory {
  read: boolean;
  throwing: boolean;
  todayStreak: number; // stored as arcade:streak for today when > 0
  longest: number | null;
  hardWin: boolean;
  variety: boolean;
  entries: ReadonlyArray<StorageEntry>;
}

const slugArb = fc.constantFrom(...SLUGS);

const scoreValArb = fc.oneof(
  fc.constant("0"),
  fc.constant("bad"),
  fc.integer({ min: 1, max: 160000 }).map(String, (s: unknown) => {
    if (typeof s !== "string") throw new Error("not string");
    const n = Number(s);
    if (!Number.isInteger(n) || n < 1 || n > 160000 || String(n) !== s) {
      throw new Error("out of range");
    }
    return n;
  }),
);

const entryArb: fc.Arbitrary<StorageEntry> = fc.oneof(
  fc.record({
    key: slugArb.map(
      (s) => `arcade:runs:${s}`,
      (k: unknown) => {
        if (typeof k !== "string" || !k.startsWith("arcade:runs:")) throw new Error("not runs");
        return k.slice("arcade:runs:".length);
      },
    ),
    value: fc.oneof(
      fc.constant("0"),
      fc.constant("NaN"),
      fc.integer({ min: 1, max: 120 }).map(String, (s: unknown) => {
        if (typeof s !== "string") throw new Error("not string");
        const n = Number(s);
        if (!Number.isInteger(n) || n < 1 || n > 120 || String(n) !== s) {
          throw new Error("out of range");
        }
        return n;
      }),
    ),
  }),
  fc.record({
    key: fc
      .tuple(slugArb, fc.constantFrom("classic" as const, "timed" as const, "zen" as const), fc.constantFrom("easy" as const, "normal" as const, "hard" as const))
      .map(
        ([s, m, d]) => `arcade:best:${s}:${m}:${d}`,
        (k: unknown) => {
          if (typeof k !== "string" || !k.startsWith("arcade:best:")) throw new Error("not best");
          const parts = k.split(":");
          if (parts.length !== 5) throw new Error("bad best key");
          const m = parts[3];
          const d = parts[4];
          if (m !== "classic" && m !== "timed" && m !== "zen") throw new Error("bad mode");
          if (d !== "easy" && d !== "normal" && d !== "hard") throw new Error("bad diff");
          return [parts[2]!, m, d] as [string, "classic" | "timed" | "zen", "easy" | "normal" | "hard"];
        },
      ),
    value: scoreValArb,
  }),
  fc.record({
    key: fc.tuple(fc.constantFrom("2026-12-16" as const, "2026-12-17" as const), slugArb).map(
      ([d, s]) => `arcade:daily:${d}:${s}`,
      (k: unknown) => {
        if (typeof k !== "string" || !k.startsWith("arcade:daily:")) throw new Error("not daily");
        const parts = k.split(":");
        if (parts.length !== 4) throw new Error("bad daily key");
        const d = parts[2];
        if (d !== "2026-12-16" && d !== "2026-12-17") throw new Error("bad date");
        return [d, parts[3]!] as ["2026-12-16" | "2026-12-17", string];
      },
    ),
    value: scoreValArb,
  }),
  fc.record({
    key: fc.constantFrom("other:best:jewels:classic:normal", "arcade:skin:jewels", "arcade:recent"),
    value: fc.constant("99999"),
  }),
);

const progressArb: fc.Arbitrary<ProgressHistory> = fc.record({
  read: fc.boolean(),
  throwing: fc.boolean(),
  todayStreak: fc.integer({ min: 0, max: 10 }),
  longest: fc.option(fc.integer({ min: 0, max: 10 }), { nil: null }),
  hardWin: fc.boolean(),
  variety: fc.boolean(),
  // Room for a run of every game, which Full house needs.
  entries: fc.array(entryArb, { minLength: 0, maxLength: games.length }),
});

// Independent model computing the exact aggregated progress snapshot from raw entries.
function modelProgress(h: ProgressHistory) {
  const best: Record<string, number> = {};
  const runs: Record<string, number> = {};
  let hard = false;
  let variety = false;
  let days = 0;

  if (h.read && !h.throwing) {
    // Collapse duplicate keys by last-write-wins, matching Map/localStorage semantics.
    const kv = new Map<string, string>();
    for (const e of h.entries) kv.set(e.key, e.value);
    if (h.hardWin) kv.set("arcade:hardWin", "1");
    if (h.variety) kv.set("arcade:variety", "1");
    if (h.longest !== null) kv.set("arcade:longest", String(h.longest));

    for (const [k, raw] of kv.entries()) {
      const parts = k.split(":");
      if (parts[0] !== "arcade") continue;
      const type = parts[1];
      const num = Number(raw) || 0;
      if (type === "runs") {
        runs[parts[2]!] = num;
      } else if (type === "best") {
        const slug = parts[2]!;
        best[slug] = Math.max(best[slug] || 0, num);
      } else if (type === "daily") {
        const slug = parts[3]!;
        best[slug] = Math.max(best[slug] || 0, num);
      }
    }
    hard = kv.has("arcade:hardWin");
    variety = kv.has("arcade:variety");
    const longestVal = h.longest ?? 0;
    days = Math.max(h.todayStreak, longestVal);
  }

  let played = 0;
  let total = 0;
  for (const g of games) {
    const c = runs[g.slug] || 0;
    if (c) played++;
    total += c;
  }

  return {
    best,
    runs,
    days,
    global: [
      { name: "Explorer", hint: "Play 5 games", earned: played >= 5 },
      { name: "Regular", hint: "Play 15 games", earned: played >= 15 },
      { name: "Full house", hint: `Play all ${games.length} games`, earned: played === games.length },
      { name: "On fire", hint: "Play the Daily 3 days in a row", earned: days >= 3 },
      { name: "Unstoppable", hint: "Play the Daily 7 days in a row", earned: days >= 7 },
      { name: "Hard earned", hint: "Win a game on Hard", earned: hard },
      { name: "Centurion", hint: "Play 100 runs", earned: total >= 100 },
      { name: "All angles", hint: "Try every mode of one game", earned: variety },
    ],
  };
}

function makeRunEntries(countGames: number, runsEach = 1): StorageEntry[] {
  return SLUGS.slice(0, countGames).map((slug) => ({
    key: `arcade:runs:${slug}`,
    value: String(runsEach),
  }));
}

oracleProperty({
  id: "progress-aggregation",
  owns: ["src/components/trophies.ts#progress"],
  law: {
    statement:
      "For every localStorage state and read flag, progress(read) aggregates per-slug max best/daily scores, per-slug run counts, max(todayStreak, longest) days, and all 8 global trophies at their exact thresholds, ignoring storage when read=false or storage throws.",
    authority:
      "src/components/trophies.ts:6-37 (trophy hints specify exact thresholds 5/15 games and `Play all ${games.length} games`, 3/7 days, 100 runs) and src/pages/trophies.tsx:17-18 (SSR uses progress(false))",
    limits:
      "Covers non-negative run counts and valid score/corrupt string entries; negative run counts in tampered storage are outside normal gameplay.",
  },
  histories: {
    arbitrary: progressArb,
    runs: 100,
    fixedSeeds: [42],
    states: [
      "read-false",
      "storage-throws",
      "explorer-below",
      "explorer-exact",
      "regular-below",
      "regular-exact",
      "full-house-below",
      "full-house-exact",
      "centurion-below",
      "centurion-exact",
      "on-fire-below",
      "on-fire-exact",
      "unstoppable-below",
      "unstoppable-exact",
      "daily-beats-normal",
      "non-arcade-ignored",
    ],
    constructed: [
      {
        name: "SSR mode skips reading storage",
        enters: ["read-false"],
        build: (base): ProgressHistory => ({
          ...base,
          read: false,
          throwing: false,
          hardWin: true,
          variety: true,
          longest: 9,
          entries: makeRunEntries(5, 25),
        }),
      },
      {
        name: "storage throws falls back to empty progress",
        enters: ["storage-throws"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: true,
          hardWin: true,
          entries: makeRunEntries(5, 25),
        }),
      },
      {
        name: "4 games played is just below Explorer",
        enters: ["explorer-below"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: makeRunEntries(4, 1),
        }),
      },
      {
        name: "5 games played earns Explorer",
        enters: ["explorer-exact"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: makeRunEntries(5, 1),
        }),
      },
      {
        name: "14 games played is just below Regular",
        enters: ["regular-below"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: makeRunEntries(14, 1),
        }),
      },
      {
        name: "15 games played earns Regular",
        enters: ["regular-exact"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: makeRunEntries(15, 1),
        }),
      },
      {
        name: "all but one game played is just below Full house",
        enters: ["full-house-below"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: makeRunEntries(games.length - 1, 1),
        }),
      },
      {
        name: "every registered game played earns Full house",
        enters: ["full-house-exact"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: makeRunEntries(games.length, 1),
        }),
      },
      {
        name: "99 total runs is just below Centurion",
        enters: ["centurion-below"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: [{ key: "arcade:runs:jewels", value: "99" }],
        }),
      },
      {
        name: "100 total runs earns Centurion",
        enters: ["centurion-exact"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          entries: [
            { key: "arcade:runs:jewels", value: "50" },
            { key: "arcade:runs:bricks", value: "50" },
          ],
        }),
      },
      {
        name: "today's 2-day streak is just below On fire",
        enters: ["on-fire-below"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          todayStreak: 2,
          longest: null,
        }),
      },
      {
        name: "today's 3-day streak earns On fire",
        enters: ["on-fire-exact"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          todayStreak: 3,
          longest: 1,
        }),
      },
      {
        name: "a longest streak of 6 is just below Unstoppable",
        enters: ["unstoppable-below"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          todayStreak: 0,
          longest: 6,
        }),
      },
      {
        name: "a longest streak of 7 earns Unstoppable while today's is 1",
        enters: ["unstoppable-exact"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          todayStreak: 1,
          longest: 7,
        }),
      },
      {
        name: "daily score overrides lower normal best and non-arcade keys are ignored",
        enters: ["daily-beats-normal", "non-arcade-ignored"],
        build: (base): ProgressHistory => ({
          ...base,
          read: true,
          throwing: false,
          todayStreak: 2,
          longest: 6,
          entries: [
            { key: "arcade:best:jewels:classic:normal", value: "5000" },
            { key: "arcade:daily:2026-12-17:jewels", value: "8000" },
            { key: "other:best:jewels:classic:normal", value: "99999" },
            { key: "arcade:skin:jewels", value: "99999" },
          ],
        }),
      },
    ],
  },
  model: (plan) => modelProgress(plan),
  reached: (plan) => {
    const states = new Set<string>();
    if (!plan.read) {
      states.add("read-false");
      return states;
    }
    if (plan.throwing) {
      states.add("storage-throws");
      return states;
    }
    const expected = modelProgress(plan);
    const played = games.filter((g) => (expected.runs[g.slug] || 0) > 0).length;
    const total = games.reduce((s, g) => s + (expected.runs[g.slug] || 0), 0);
    if (played === 4) states.add("explorer-below");
    if (played === 5) states.add("explorer-exact");
    if (played === 14) states.add("regular-below");
    if (played === 15) states.add("regular-exact");
    if (played === games.length - 1) states.add("full-house-below");
    if (played === games.length) states.add("full-house-exact");
    if (total === 99) states.add("centurion-below");
    if (total === 100) states.add("centurion-exact");
    if (expected.days === 2) states.add("on-fire-below");
    if (expected.days === 3) states.add("on-fire-exact");
    if (expected.days === 6) states.add("unstoppable-below");
    if (expected.days === 7) states.add("unstoppable-exact");
    const hasDaily = plan.entries.some((e) => e.key.startsWith("arcade:daily:"));
    const hasBest = plan.entries.some((e) => e.key.startsWith("arcade:best:"));
    if (hasDaily && hasBest) states.add("daily-beats-normal");
    if (plan.entries.some((e) => !e.key.startsWith("arcade:"))) states.add("non-arcade-ignored");
    return states;
  },
  driver: (plan, observe) => {
    const initial: Record<string, string> = {};
    for (const e of plan.entries) initial[e.key] = e.value;
    if (plan.hardWin) initial["arcade:hardWin"] = "1";
    if (plan.variety) initial["arcade:variety"] = "1";
    if (plan.longest !== null) initial["arcade:longest"] = String(plan.longest);
    if (plan.todayStreak > 0) {
      const todayDay = Date.parse(localDate()) / 86400000;
      initial["arcade:streak"] = JSON.stringify({ day: todayDay, count: plan.todayStreak });
    }
    const storage = createMemoryStorage(initial, plan.throwing);
    try {
      const actual = withStorage(storage, () => (plan.read ? progress() : progress(false)));
      observe("progress", actual);
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const actual = observations.find((o) => o.checkpoint === "progress")?.value;
    return (
      differs("error", "progress-aggregation", err, null) ??
      differs("progress", "progress-aggregation", actual, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "uses strict > instead of >= for Explorer threshold",
      law: "progress-aggregation",
      history: { constructed: "5 games played earns Explorer" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "progress") return o;
          const v = o.value as ReturnType<typeof modelProgress>;
          return {
            ...o,
            value: {
              ...v,
              global: v.global.map((g) => (g.name === "Explorer" ? { ...g, earned: false } : g)),
            },
          };
        }),
    },
  ],
});

// ============================================================================
// 2. trophies()
// ============================================================================

interface GameTrophiesHistory {
  gameIndex: number;
  runs: number | null;
  best: number | null;
}

const gameTrophiesArb: fc.Arbitrary<GameTrophiesHistory> = fc.record({
  gameIndex: fc.integer({ min: 0, max: games.length - 1 }),
  runs: fc.option(fc.integer({ min: 0, max: 50 }), { nil: null }),
  best: fc.option(fc.integer({ min: 0, max: 200000 }), { nil: null }),
});

// Independent model for per-game trophies.
function modelGameTrophies(h: GameTrophiesHistory) {
  const g = games[h.gameIndex]!;
  const hasRun = Boolean(h.runs);
  const score = h.best;
  return [
    { name: "First run", hint: "Play once", earned: hasRun },
    {
      name: `${looks[1]} look unlocked`,
      hint: `Score ${g.unlock[0].toLocaleString("en-US")}`,
      earned: score !== null && score >= g.unlock[0],
    },
    {
      name: `${looks[2]} look unlocked`,
      hint: `Score ${g.unlock[1].toLocaleString("en-US")}`,
      earned: score !== null && score >= g.unlock[1],
    },
  ];
}

oracleProperty({
  id: "game-trophies-unlocks",
  owns: ["src/components/trophies.ts#trophies", "src/components/trophies.ts#looks"],
  law: {
    statement:
      "For every registered game and progress snapshot, trophies(g, p) returns First run, Silver look unlocked, and Gold look unlocked earned at runs > 0, best >= unlock[0], and best >= unlock[1].",
    authority:
      "src/components/trophies.ts:4,39-47 and src/components/GamePlayer.tsx:69,328-332 (Classic/Silver/Gold looks unlock at info.unlock thresholds)",
    limits: "Covers non-negative run counts and scores for all registered games.",
  },
  histories: {
    arbitrary: gameTrophiesArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["no-runs", "below-silver", "exact-silver", "below-gold", "exact-gold"],
    constructed: [
      {
        name: "unplayed game has no trophies earned",
        enters: ["no-runs"],
        build: (base): GameTrophiesHistory => ({ ...base, runs: null, best: null }),
      },
      {
        name: "one point below Silver threshold",
        enters: ["below-silver"],
        build: (base): GameTrophiesHistory => {
          const g = games[base.gameIndex]!;
          return { ...base, runs: 1, best: g.unlock[0] - 1 };
        },
      },
      {
        name: "exact Silver threshold unlocks Silver",
        enters: ["exact-silver"],
        build: (base): GameTrophiesHistory => {
          const g = games[base.gameIndex]!;
          return { ...base, runs: 1, best: g.unlock[0] };
        },
      },
      {
        name: "one point below Gold threshold",
        enters: ["below-gold"],
        build: (base): GameTrophiesHistory => {
          const g = games[base.gameIndex]!;
          return { ...base, runs: 3, best: g.unlock[1] - 1 };
        },
      },
      {
        name: "exact Gold threshold unlocks Silver and Gold",
        enters: ["exact-gold"],
        build: (base): GameTrophiesHistory => {
          const g = games[base.gameIndex]!;
          return { ...base, runs: 5, best: g.unlock[1] };
        },
      },
    ],
  },
  model: (plan) => modelGameTrophies(plan),
  reached: (plan) => {
    const g = games[plan.gameIndex]!;
    const states: string[] = [];
    if (!plan.runs) states.push("no-runs");
    if (plan.best === g.unlock[0] - 1) states.push("below-silver");
    if (plan.best === g.unlock[0]) states.push("exact-silver");
    if (plan.best === g.unlock[1] - 1) states.push("below-gold");
    if (plan.best !== null && plan.best >= g.unlock[1]) states.push("exact-gold");
    return states;
  },
  driver: (plan, observe) => {
    const g = games[plan.gameIndex]!;
    const p: ReturnType<typeof progress> = {
      best: plan.best === null ? {} : { [g.slug]: plan.best },
      runs: plan.runs === null ? {} : { [g.slug]: plan.runs },
      days: 0,
      global: [],
    };
    try {
      observe("awards", trophies(g, p));
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const actual = observations.find((o) => o.checkpoint === "awards")?.value;
    return (
      differs("error", "game-trophies-unlocks", err, null) ??
      differs("awards", "game-trophies-unlocks", actual, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects Silver not earned at exact threshold",
      law: "game-trophies-unlocks",
      history: { constructed: "exact Silver threshold unlocks Silver" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "awards") return o;
          const arr = o.value as Array<{ name: string; hint: string; earned: boolean }>;
          return {
            ...o,
            value: arr.map((a, i) => (i === 1 ? { ...a, earned: false } : a)),
          };
        }),
    },
  ],
});

// ============================================================================
// 3. recordRun()
// ============================================================================

interface RecordRunCall {
  slug: string;
  modes: ReadonlyArray<string>;
  modeIndex: number;
  days: number;
  throwing: boolean;
}

// `storedLongest` is the longest streak an earlier session left in storage.
interface RecordRunHistory {
  storedLongest: number | null;
  calls: ReadonlyArray<RecordRunCall>;
}

const MODES_ONE = ["classic"] as const;
const MODES_TWO = ["classic", "timed"] as const;
const MODES_THREE = ["classic", "moves", "zen"] as const;
const modeListArb = fc.constantFrom(MODES_ONE, MODES_TWO, MODES_THREE);

const recordRunCallArb: fc.Arbitrary<RecordRunCall> = fc.record({
  slug: fc.constantFrom("jewels", "flap", "bloom"),
  modes: modeListArb,
  modeIndex: fc.integer({ min: 0, max: 2 }),
  days: fc.integer({ min: 0, max: 14 }),
  throwing: fc.boolean(),
});

const recordRunArb: fc.Arbitrary<RecordRunHistory> = fc.record({
  storedLongest: fc.option(fc.integer({ min: 0, max: 14 }), { nil: null }),
  calls: fc.array(recordRunCallArb, { minLength: 1, maxLength: 8 }),
});

// Independent model of persisted storage after a sequence of recordRun calls.
// The longest streak is the largest of the stored value and every `days` a
// successful call reported: a shorter streak never replaces a longer one.
function modelRecordRun(h: RecordRunHistory) {
  const kv: Record<string, string> = {};
  if (h.storedLongest !== null) kv["arcade:longest"] = String(h.storedLongest);
  for (const call of h.calls) {
    if (call.throwing) continue;
    const mode = call.modes[call.modeIndex % call.modes.length]!;
    kv["arcade:longest"] = String(Math.max(Number(kv["arcade:longest"] ?? 0), call.days));
    kv[`arcade:played:${call.slug}:${mode}`] = "1";
    if (
      call.modes.length > 1 &&
      call.modes.every((m) => kv[`arcade:played:${call.slug}:${m}`] !== undefined)
    ) {
      kv["arcade:variety"] = "1";
    }
  }
  return kv;
}

oracleProperty({
  id: "record-run-persistence",
  owns: ["src/components/trophies.ts#recordRun"],
  law: {
    statement:
      "For every stored longest streak and sequence of recordRun calls, each played mode is stored under arcade:played:<slug>:<mode>, arcade:longest holds the largest streak stored or reported so far (it never decreases), arcade:variety is set iff a multi-mode game has every mode played, and storage errors never throw.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-17: the longest streak never decreases. 'All angles: Try every mode of one game' (src/components/trophies.ts:35) and GamePlayer's call after each run (src/components/GamePlayer.tsx:142).",
    limits:
      "days are whole numbers 0..14 and stored longest values are well-formed; a non-numeric arcade:longest counts as 0.",
  },
  histories: {
    arbitrary: recordRunArb,
    runs: 100,
    fixedSeeds: [42],
    states: [
      "single-mode-no-variety",
      "partial-modes",
      "all-modes-variety",
      "storage-throws",
      "shorter-streak-after-longer",
    ],
    constructed: [
      {
        name: "a 2-day streak after a 9-day one keeps the longest at 9",
        enters: ["partial-modes", "shorter-streak-after-longer"],
        build: (): RecordRunHistory => ({
          storedLongest: null,
          calls: [
            { slug: "jewels", modes: MODES_TWO, modeIndex: 0, days: 9, throwing: false },
            { slug: "jewels", modes: MODES_TWO, modeIndex: 0, days: 2, throwing: false },
          ],
        }),
      },
      {
        name: "a run shorter than an earlier session's longest keeps that longest",
        enters: ["single-mode-no-variety", "shorter-streak-after-longer"],
        build: (base): RecordRunHistory => ({
          storedLongest: 14,
          calls: [{ ...base.calls[0]!, slug: "flap", modes: MODES_ONE, days: 13, throwing: false }],
        }),
      },
      {
        name: "single-mode game does not earn All angles",
        enters: ["single-mode-no-variety"],
        build: (): RecordRunHistory => ({
          storedLongest: null,
          calls: [{ slug: "flap", modes: MODES_ONE, modeIndex: 0, days: 2, throwing: false }],
        }),
      },
      {
        name: "playing one of two modes does not yet earn All angles",
        enters: ["partial-modes"],
        build: (): RecordRunHistory => ({
          storedLongest: null,
          calls: [
            { slug: "jewels", modes: MODES_TWO, modeIndex: 0, days: 1, throwing: false },
          ],
        }),
      },
      {
        name: "playing every mode of a multi-mode game earns All angles",
        enters: ["all-modes-variety"],
        build: (): RecordRunHistory => ({
          storedLongest: null,
          calls: [
            { slug: "jewels", modes: MODES_TWO, modeIndex: 0, days: 1, throwing: false },
            { slug: "jewels", modes: MODES_TWO, modeIndex: 1, days: 3, throwing: false },
          ],
        }),
      },
      {
        name: "storage errors are swallowed cleanly",
        enters: ["storage-throws"],
        build: (): RecordRunHistory => ({
          storedLongest: null,
          calls: [
            { slug: "bloom", modes: MODES_TWO, modeIndex: 0, days: 4, throwing: true },
          ],
        }),
      },
    ],
  },
  model: (plan) => modelRecordRun(plan),
  reached: (plan) => {
    const states = new Set<string>();
    const played = new Set<string>();
    let longest = plan.storedLongest ?? 0;
    for (const c of plan.calls) {
      if (c.throwing) {
        states.add("storage-throws");
        continue;
      }
      if (c.days < longest) states.add("shorter-streak-after-longer");
      longest = Math.max(longest, c.days);
      const mode = c.modes[c.modeIndex % c.modes.length]!;
      played.add(`${c.slug}:${mode}`);
      if (c.modes.length === 1) states.add("single-mode-no-variety");
      else if (c.modes.every((m) => played.has(`${c.slug}:${m}`))) states.add("all-modes-variety");
      else states.add("partial-modes");
    }
    return states;
  },
  driver: (plan, observe) => {
    const backing = new Map<string, string>();
    if (plan.storedLongest !== null) backing.set("arcade:longest", String(plan.storedLongest));
    try {
      for (const c of plan.calls) {
        const mode = c.modes[c.modeIndex % c.modes.length]!;
        const storage = createMemoryStorage(Object.fromEntries(backing), c.throwing);
        withStorage(storage, () => recordRun(c.slug, mode, [...c.modes], c.days));
        if (!c.throwing) {
          backing.clear();
          for (let i = 0; i < storage.length; i++) {
            const k = storage.key(i)!;
            backing.set(k, storage.getItem(k)!);
          }
        }
      }
      observe("storage", Object.fromEntries(backing));
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const actual = observations.find((o) => o.checkpoint === "storage")?.value;
    return (
      differs("error", "record-run-persistence", err, null) ??
      differs("storage", "record-run-persistence", actual, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects missing arcade:variety when all modes were played",
      law: "record-run-persistence",
      history: { constructed: "playing every mode of a multi-mode game earns All angles" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "storage") return o;
          const copy = { ...(o.value as Record<string, string>) };
          delete copy["arcade:variety"];
          return { ...o, value: copy };
        }),
    },
    {
      name: "the latest streak overwrites a longer one",
      law: "record-run-persistence",
      history: { constructed: "a 2-day streak after a 9-day one keeps the longest at 9" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "storage"
            ? { ...o, value: { ...(o.value as Record<string, string>), "arcade:longest": "2" } }
            : o,
        ),
    },
  ],
});
