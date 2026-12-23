/**
 * This oracle owns the goal that a run chases: the line under the game's name
 * always asks for the nearest thing still out of reach. It reads that line on
 * the page `GamePlayer` renders, and owns `src/components/goals.ts#runGoals`
 * and `src/components/goals.ts#nextGoal`.
 *
 * ```ts
 * // Skyscraper Snap unlocks Silver at 500 and Gold at 3000.
 * score 0 on a first run        // → "500 to Silver"
 * score 450 with a best of 900  // → "451 to best": equalling the best is not enough
 * score 901 with a best of 900  // → "2,099 to Gold"
 * score 10 after 901            // → "891 to best" again
 * score 0 when another mode reached 9999 // → no goal
 * ```
 *
 * Which best counts? Two do, and mixing them up asks for the wrong thing. The
 * best to beat belongs to this mode and difficulty, or to today's Daily. A look
 * belongs to the whole game, so 9999 in Speed leaves no look to chase in
 * Classic, although Classic has no best yet.
 *
 * The goals are fixed when a run starts: its previous best, if above 0, and
 * every look whose score no earlier run reached. The chase is where the score
 * stands among them, and it moves both ways, because some games take points
 * back.
 *
 * Law: for every score, the goal shown is the lowest one still above it, among
 * the previous best and the looks still locked. A look is reached at its score
 * and the best one point above itself ("score > before" is a new best). A
 * wrong goal sends the player after something they have, or hides the next one.
 *
 * The model keeps the best of this setting and the top of the game, and takes
 * the minimum of what lies above the score. Histories store bests here and in
 * another mode, score up and down around the edges, and restart, so the first
 * run becomes the previous best of the second. The page is read before the
 * first point and after every score.
 *
 * Limits: when the best and a look need the same score, either name is
 * accepted. The wording once nothing is left, the bar's length and the message
 * on reaching a goal are presentation, and not judged. Scores are whole
 * numbers from 0. The game is Skyscraper Snap, so other thresholds are covered
 * only by the same code.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { vi } from "vitest";
import { localDate } from "../src/components/daily";
import { openPlayer } from "./support/player";
import { createMemoryStorage } from "./support/storage";

vi.mock("../src/games/g/stack", () => import("./support/scripted-game"));

interface GoalHistory {
  daily: boolean;
  /** The best stored for the setting that is played. */
  own: number | null;
  /** The best stored for another mode of the same game. */
  other: number | null;
  first: number[];
  /** Scores of a second run, after Restart. */
  second: number[] | null;
}

const LOOKS = [{ name: "Silver", at: 500 }, { name: "Gold", at: 3000 }];

const points = fc.oneof(fc.integer({ min: 0, max: 5000 }), fc.constantFrom(0, 499, 500, 501, 2999, 3000, 3001));
const goalArb: fc.Arbitrary<GoalHistory> = fc.record({
  daily: fc.boolean(),
  own: fc.option(points, { nil: null }),
  other: fc.option(points, { nil: null }),
  first: fc.array(points, { maxLength: 4 }),
  second: fc.option(fc.array(points, { maxLength: 3 }), { nil: null }),
});

/** What the page may ask for: how many points, for which of these names. */
type Asked = { left: number; names: string[] } | null;

function modelGoals(plan: GoalHistory) {
  let best = plan.own ?? 0;
  let top = Math.max(best, plan.other ?? 0);
  const asked: Asked[] = [];
  for (const scores of [plan.first, plan.second]) {
    if (!scores) continue;
    const goals = LOOKS.filter((look) => look.at > top);
    if (best > 0) goals.push({ name: "best", at: best + 1 });
    for (const score of [0, ...scores]) {
      const above = goals.filter((goal) => goal.at > score);
      const at = Math.min(...above.map((goal) => goal.at));
      asked.push(above.length ? { left: at - score, names: above.filter((goal) => goal.at === at).map((goal) => goal.name) } : null);
    }
    best = Math.max(best, scores.at(-1) ?? 0);
    top = Math.max(top, best);
  }
  return asked;
}

/** "2,099 to Gold" → 2099 and "Gold"; anything else asks for nothing. */
function read(line: string | null) {
  const found = line?.match(/^([\d,]+) to (.+)$/);
  return found ? { left: Number(found[1].replaceAll(",", "")), name: found[2] } : null;
}

oracleProperty({
  id: "nearest-goal-shown",
  owns: ["src/components/goals.ts#runGoals", "src/components/goals.ts#nextGoal"],
  law: {
    statement:
      "For every score, the goal shown is the lowest one still above it, among the previous best and the looks still locked.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-23: the goal shown is the lowest one still above the score, among your previous best and the looks still locked.",
    limits:
      "Either name is accepted when the best and a look need the same score. Wording without a goal, the bar's length and the message on reaching a goal are not judged. Whole scores from 0, in one game.",
  },
  histories: {
    arbitrary: goalArb,
    runs: 40,
    fixedSeeds: [42],
    states: ["best", "look", "none", "tie", "fell-back", "unlocked-elsewhere", "second-run", "daily"],
    constructed: [
      {
        name: "a first run climbs past both looks",
        enters: ["look", "none"],
        build: (): GoalHistory => ({ daily: false, own: null, other: null, first: [499, 500, 2999, 3000], second: null }),
      },
      {
        name: "the best is equalled, passed and lost again",
        enters: ["best", "look", "fell-back"],
        build: (): GoalHistory => ({ daily: false, own: 900, other: null, first: [900, 901, 10], second: null }),
      },
      {
        name: "a best below Silver comes first",
        enters: ["best", "look"],
        build: (): GoalHistory => ({ daily: false, own: 40, other: null, first: [41], second: null }),
      },
      {
        name: "a best of exactly 500 has Silver already",
        enters: ["best"],
        build: (): GoalHistory => ({ daily: false, own: 500, other: null, first: [], second: null }),
      },
      {
        name: "another mode unlocked every look",
        enters: ["none", "unlocked-elsewhere"],
        build: (): GoalHistory => ({ daily: false, own: null, other: 3000, first: [100], second: null }),
      },
      {
        name: "a best of 0 is nothing to beat",
        enters: ["none", "unlocked-elsewhere"],
        build: (): GoalHistory => ({ daily: false, own: 0, other: 5000, first: [], second: null }),
      },
      {
        name: "the best and Silver need the same score",
        enters: ["tie"],
        build: (): GoalHistory => ({ daily: false, own: 499, other: null, first: [499], second: null }),
      },
      {
        name: "the first run is what the second must beat",
        enters: ["second-run", "best"],
        build: (): GoalHistory => ({ daily: false, own: null, other: null, first: [120], second: [120, 121] }),
      },
      {
        name: "a Daily chases today's best",
        enters: ["daily", "best"],
        build: (): GoalHistory => ({ daily: true, own: 200, other: 700, first: [201], second: null }),
      },
    ],
  },
  model: modelGoals,
  reached: (plan) => {
    const asked = modelGoals(plan);
    const names = asked.flatMap((goal) => goal?.names ?? []);
    return [
      ...(names.includes("best") ? ["best"] : []),
      ...(names.some((name) => name !== "best") ? ["look"] : []),
      ...(asked.includes(null) ? ["none"] : []),
      ...(asked.some((goal) => goal?.names.length === 2) ? ["tie"] : []),
      ...(plan.first.some((score, i) => i > 0 && score < plan.first[i - 1]) ? ["fell-back"] : []),
      ...((plan.other ?? 0) >= LOOKS[0].at && (plan.own ?? 0) < LOOKS[0].at ? ["unlocked-elsewhere"] : []),
      ...(plan.second ? ["second-run"] : []),
      ...(plan.daily ? ["daily"] : []),
    ];
  },
  driver: async (plan, observe) => {
    const own = plan.daily ? `arcade:daily:${localDate()}:stack` : "arcade:best:stack:classic:normal";
    const storage = createMemoryStorage({
      "arcade:runs:stack": "1",
      ...(plan.own === null ? {} : { [own]: String(plan.own) }),
      ...(plan.other === null ? {} : { "arcade:best:stack:blitz:hard": String(plan.other) }),
    });
    const player = await openPlayer({ slug: "stack", view: { w: 390, h: 844 }, touch: true, storage, daily: plan.daily });
    try {
      const lines: (string | null)[] = [];
      for (const scores of [plan.first, plan.second]) {
        if (!scores) continue;
        await player.press(scores === plan.first ? "Play" : "Restart");
        lines.push(player.text(".goal"));
        for (const score of scores) {
          await player.game((api) => api.setScore(score));
          lines.push(player.text(".goal"));
        }
      }
      observe("lines", lines);
    } catch (error) {
      observe("crash", String(error));
    } finally {
      await player.close();
    }
  },
  check: (_plan, observations, expected) => {
    const lines = observations.find((o) => o.checkpoint === "lines")?.value as (string | null)[] | undefined;
    const crash = observations.find((o) => o.checkpoint === "crash")?.value;
    // A shared score has two names; the one on the page stands for both.
    const owed = expected.map((want, i) => {
      if (!want) return null;
      const shown = read(lines?.[i] ?? null)?.name;
      return { left: want.left, name: want.names.find((name) => name === shown) ?? want.names[0] };
    });
    return (
      differs("crash", "nearest-goal-shown", crash, undefined) ??
      differs("lines", "nearest-goal-shown", lines?.map(read), owed) ??
      pass
    );
  },
  calibrations: [
    {
      name: "equalling the best is taken for beating it",
      law: "nearest-goal-shown",
      history: { constructed: "the best is equalled, passed and lost again" },
      corrupt: (trace) =>
        trace.map((o) => ({ ...o, value: ["900 to best", "2,100 to Gold", "2,099 to Gold", "890 to best"] })),
    },
    {
      name: "a look that another mode unlocked is asked for again",
      law: "nearest-goal-shown",
      history: { constructed: "another mode unlocked every look" },
      corrupt: (trace) => trace.map((o) => ({ ...o, value: ["500 to Silver", "400 to Silver"] })),
    },
  ],
});
