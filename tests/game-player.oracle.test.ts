/**
 * This oracle owns what happens to a run around its game: the board keeps
 * fitting its area, the best score is kept, and a win on Hard is awarded. It
 * reads the page that `GamePlayer` renders and the scores it stores.
 *
 * ```ts
 * resize the window mid-run // → same run and score, picture rescaled, paused
 * // → a game that returned `resize` gets a new playfield that fills the area
 * turn the phone at game over // → the game-over screen stays
 * press Restart at 900 points // → 900 is stored when the best was lower
 * gameOver("2048!") // → "Hard earned" is awarded when the difficulty is Hard
 * ```
 *
 * Why not start the game again at the new size? A game lays itself out once:
 * `w` and `h` are "fixed for the life of one run" (src/games/types.ts). A new
 * layout needs a new run, and dragging a window edge by ten pixels would throw
 * away a ten-minute score. But a run that starts on a phone held sideways then
 * plays as a thin strip upright, so a game that can lay itself out again may
 * return `resize` with its cleanup, and is given the new area instead.
 *
 * Three parts answer for this. The area is the stage inside its padding, whose
 * size the window decides. The board is one run's playfield, shown at whatever
 * scale fits the area; it is fixed unless the game offers `resize`. The record is the best score stored for one
 * game, mode and difficulty, or for one Daily date.
 *
 * Laws:
 * - For every resize or rotation, the current run, its score and any game-over
 *   screen survive, and the game fits its area. The board is as large as its
 *   proportions allow, so turning a phone back restores the exact picture. A
 *   running game pauses, because the picture moved under the player's finger;
 *   an open help sheet stays open. A game that can lay itself out again fills
 *   the new area instead: it hears the size that a run started there would get,
 *   once for each change, and its picture is not scaled. While no area is left
 *   at all, it hears nothing. A trophy banner leaves the board alone too. A window that changes without changing the
 *   area leaves the game running. The board keeps its sharpness and its name
 *   for screen readers, and leaves nothing behind when the player goes back to
 *   the start sheet.
 * - For every run that is finished, restarted or left midway, a score above the
 *   stored best becomes the stored best, and the start sheet shows it with the
 *   looks it unlocks. Closing the tab counts as leaving, although nothing
 *   unmounts then. Looking at another tab stores the score early, and the
 *   finish still says "New best" against the best from before the run.
 * - For every winning ending on Hard, "Hard earned" is awarded. An ending is
 *   only its message, so every message the games can end on is listed here
 *   as a win or not.
 *
 * The model keeps the run's playfield, score and open dialog, and computes the
 * largest scale that fits. Histories mix resizes with scoring, help, resuming
 * and ending on a tall and a wide game. The driver works the rendered page by
 * its buttons, with a scripted game behind the real registry. It compares the
 * page after every step.
 *
 * Limits: the laws own the board (`board.ts`) and the record (`record.ts`). The
 * rest of `GamePlayer` runs in every history, but its other promises, such as
 * sharing and the run clock, are not stated here. happy-dom has no layout, so
 * `tests/support/player.ts` restates the stage's CSS sizes, and centring the
 * board is left to the stylesheet. A new game's winning message must be added
 * to `WINS` by hand.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { vi } from "vitest";
import type { Difficulty } from "../src/games/types";
import { localDate } from "../src/components/daily";
import { progress } from "../src/components/trophies";
import { area, openPlayer, type Size } from "./support/player";
import { runs, script } from "./support/scripted-game";
import { createMemoryStorage, withStorage } from "./support/storage";

vi.mock("../src/games/g/stack", () => import("./support/scripted-game"));
vi.mock("../src/games/g/runner", () => import("./support/scripted-game"));

const DECISION = "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-21: ";
const DESKTOP: Size = { w: 1280, h: 800 };
const PHONE: Size = { w: 390, h: 844 };

// ============================================================================
// 1. The run survives every resize, and the board fits
// ============================================================================

interface Step {
  do: "resize" | "score" | "end" | "help" | "resume";
  w: number;
  h: number;
  points: number;
}
interface ResizeHistory {
  /** A tall game (default proportions) or a wide one (registry `aspect`). */
  slug: "stack" | "runner";
  touch: boolean;
  /** The game offers to lay itself out again at a new size. */
  fluid: boolean;
  view: Size;
  steps: Step[];
}

const width = fc.integer({ min: 320, max: 2200 });
const height = fc.integer({ min: 340, max: 1500 });

const resizeArb: fc.Arbitrary<ResizeHistory> = fc.record({
  slug: fc.constantFrom<ResizeHistory["slug"]>("stack", "runner"),
  touch: fc.boolean(),
  fluid: fc.boolean(),
  view: fc.record({ w: width, h: height }),
  steps: fc.array(
    fc.record({
      do: fc.constantFrom<Step["do"]>("resize", "resize", "score", "end", "help", "resume"),
      // A window may be squeezed until no stage is left beside the bar (62 px).
      w: fc.oneof({ weight: 9, arbitrary: width }, { weight: 1, arbitrary: fc.constant(0) }),
      h: fc.oneof({ weight: 9, arbitrary: height }, { weight: 1, arbitrary: fc.constant(62) }),
      points: fc.integer({ min: 0, max: 9999 }),
    }),
    { minLength: 1, maxLength: 6 },
  ),
});

const step = (what: Step["do"], size: Size = PHONE, points = 0): Step => ({ do: what, ...size, points });

/** Widest play area for its height on big screens (src/games/registry.ts, `aspect`). */
const PROPORTIONS = { stack: 0.66, runner: 1.6 };

function modelResize(plan: ResizeHistory) {
  // A framed board is at most 1000 px high; a phone's board fills the stage.
  const room = (view: Size) => {
    const box = area(view);
    return { ...box, h: box.framed ? Math.min(box.h, 1000) : box.h };
  };
  let now = room(plan.view);
  const playfield = () => ({
    w: now.framed ? Math.min(now.w, Math.round(now.h * PROPORTIONS[plan.slug])) : now.w,
    h: now.h,
  });
  let run = playfield();
  const told: string[] = [];
  let score = 0;
  let dialog: string | null = null;
  const screen = () => {
    const scale = Math.min(now.w / run.w, now.h / run.h);
    const board = { w: run.w * scale, h: run.h * scale };
    // The how-to panel stands beside the board, where 250 px are free.
    return { board, frame: board, score: String(score), dialog, help: now.framed && (now.w - board.w) / 2 >= 250, name: "img: Scripted" };
  };
  const screens = [screen()];
  for (const s of plan.steps) {
    if (s.do === "resize") {
      const next = room(s);
      const moved = area(s).w !== area(plan.view).w || area(s).h !== area(plan.view).h;
      plan = { ...plan, view: s };
      now = next;
      if (moved) dialog ??= "Paused";
      // A game cannot lay itself out on nothing, so it keeps its last size.
      if (moved && plan.fluid && now.w > 0 && now.h > 0) {
        run = playfield();
        told.push(`${run.w}x${run.h}`);
      }
    } else if (dialog === "Game over") {
      // Only a new run leaves this screen, and no step here starts one.
    } else if (s.do === "help") dialog = "How to play";
    else if (s.do === "resume") dialog = null;
    else if (dialog === null) {
      if (s.do === "score") score = s.points;
      else dialog = "Game over";
    }
    screens.push(screen());
  }
  return { screens, run: { started: 1, stopped: false, playfield: run, told }, counted: "2", left: { canvas: 0, size: "", watching: 0 } };
}

type Screen = ReturnType<typeof modelResize>["screens"][number];

/** Rounds away the last bits, where two ways to multiply may differ. */
const rounded = (size: Size | null) => size && { w: Math.round(size.w * 16) / 16, h: Math.round(size.h * 16) / 16 };
const near = (a: Size | null, b: Size) => !!a && Math.abs(a.w - b.w) < 0.01 && Math.abs(a.h - b.h) < 0.01;

oracleProperty({
  id: "run-survives-resize",
  owns: ["src/components/board.ts"],
  law: {
    statement:
      "For every resize or rotation, the current run, its score and any game-over screen survive, and the picture is scaled to fit its area; a game that can lay itself out again fills the new area instead.",
    authority: `Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-31: a game that can lay itself out again fills the new area instead. ${DECISION}for every resize or rotation, the current run, its score and any game-over screen survive, and the game fits its area; a resize pauses the run and scales the picture. src/games/registry.ts (\`aspect\`: widest play-area width/height on big screens, default 0.66).`,
    limits:
      "Stage sizes come from a restatement of src/styles.css, not from a layout engine; the tutorial of a first run is not covered.",
  },
  histories: {
    arbitrary: resizeArb,
    runs: 60,
    fixedSeeds: [42],
    states: ["mid-run", "game-over", "help-open", "rotated-back", "layout-change", "same-area", "tall-screen", "beside-panel", "trophy", "laid-out-again", "laid-out-same-area", "no-width", "no-height"],
    constructed: [
      {
        name: "a window edge dragged ten pixels mid-run",
        enters: ["mid-run"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: false,
          view: DESKTOP,
          steps: [step("score", PHONE, 288), step("resize", { w: 1280, h: 790 })],
        }),
      },
      {
        name: "a game started sideways and played on upright",
        enters: ["laid-out-again"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: true,
          fluid: true,
          view: { w: 844, h: 390 },
          steps: [step("score", PHONE, 30), step("resize", PHONE), step("resume"), step("score", PHONE, 60)],
        }),
      },
      {
        name: "a game that can lay itself out, in a window that changes around it",
        enters: ["laid-out-same-area"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: false,
          fluid: true,
          view: { w: 500, h: 800 },
          steps: [step("resize", { w: 700, h: 800 }), step("score", PHONE, 7)],
        }),
      },
      ...(
        [
          ["no-width", { w: 0, h: 844 }],
          ["no-height", { w: 390, h: 62 }],
        ] as const
      ).map(([state, size]) => ({
        name: `a window squeezed to ${state} and back`,
        enters: [state],
        build: (base: ResizeHistory): ResizeHistory => ({
          ...base,
          touch: false,
          fluid: true,
          view: PHONE,
          steps: [step("resize", size), step("resize", PHONE)],
        }),
      })),
      {
        name: "a phone turned at game over",
        enters: ["game-over"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: true,
          view: PHONE,
          steps: [step("score", PHONE, 41), step("end"), step("resize", { w: 844, h: 390 })],
        }),
      },
      {
        // 500 points unlock Silver, which a banner announces.
        name: "a run that ends on a trophy",
        enters: ["trophy"],
        build: (base): ResizeHistory => ({
          ...base,
          slug: "stack",
          view: PHONE,
          steps: [step("score", PHONE, 500), step("end")],
        }),
      },
      {
        name: "a phone turned with help open",
        enters: ["help-open"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: true,
          view: PHONE,
          steps: [step("help"), step("resize", { w: 844, h: 390 })],
        }),
      },
      {
        name: "a phone turned and turned back",
        enters: ["rotated-back"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: true,
          view: PHONE,
          steps: [step("resize", { w: 844, h: 390 }), step("resume"), step("resize", PHONE), step("resume")],
        }),
      },
      {
        name: "a desktop window shrunk to the phone layout and grown again",
        enters: ["layout-change"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: false,
          view: DESKTOP,
          steps: [step("resize", { w: 400, h: 800 }), step("resize", DESKTOP)],
        }),
      },
      {
        name: "a window widened beyond the phone column",
        enters: ["same-area"],
        build: (base): ResizeHistory => ({
          ...base,
          touch: false,
          view: { w: 500, h: 800 },
          steps: [step("resize", { w: 700, h: 800 }), step("score", PHONE, 7)],
        }),
      },
      {
        name: "a screen taller than the largest board",
        enters: ["tall-screen"],
        build: (base): ResizeHistory => ({
          ...base,
          slug: "stack",
          view: { w: 1300, h: 1450 },
          steps: [step("resize", { w: 1300, h: 1300 }), step("resize", DESKTOP)],
        }),
      },
      {
        // 660 + 2 × 250 + 40 of padding is exactly enough, and one less is not.
        name: "the last pixel of room beside the board",
        enters: ["beside-panel"],
        build: (base): ResizeHistory => ({
          ...base,
          slug: "stack",
          view: { w: 1200, h: 1102 },
          steps: [step("resize", { w: 1199, h: 1102 }), step("resize", { w: 1200, h: 1102 })],
        }),
      },
    ],
  },
  model: modelResize,
  reached: ({ slug, fluid, view, steps }) => {
    const entered = new Set<string>();
    let score = 0;
    let [last, dialog] = [view, "none" as "none" | "over" | "help"];
    for (const s of steps) {
      if (s.do === "score" && dialog === "none") score = s.points;
      if (s.do === "end" && dialog === "none") {
        dialog = "over";
        if (slug === "stack" && score >= 500) entered.add("trophy");
      }
      if (s.do === "help" && dialog !== "over") dialog = "help";
      if (s.do === "resume" && dialog === "help") dialog = "none";
      if (s.do !== "resize") continue;
      entered.add(dialog === "none" ? "mid-run" : dialog === "over" ? "game-over" : "help-open");
      const [from, to] = [area(last), area(s)];
      if (from.framed !== to.framed) entered.add("layout-change");
      const same = from.w === to.w && from.h === to.h;
      if (same) entered.add("same-area");
      if (fluid && to.w === 0 && to.h > 0) entered.add("no-width");
      if (fluid && to.w > 0 && to.h === 0) entered.add("no-height");
      if (fluid && to.w > 0 && to.h > 0) entered.add(same ? "laid-out-same-area" : "laid-out-again");
      if (to.framed && to.h > 1000) entered.add("tall-screen");
      if (to.framed && to.w === 1160 && to.h === 1000) entered.add("beside-panel");
      if (last !== view && s.w === view.w && s.h === view.h) entered.add("rotated-back");
      last = s;
    }
    return entered;
  },
  driver: async (plan, observe) => {
    const storage = createMemoryStorage({ [`arcade:runs:${plan.slug}`]: "1" });
    const player = await openPlayer({ ...plan, storage });
    script.fluid = plan.fluid;
    try {
      await player.press("Play") || (await player.press("PlayEnter"));
      const screens = [player.screen()];
      for (const s of plan.steps) {
        if (s.do === "resize") await player.resize(s);
        else if (s.do === "help") await player.press("How to play");
        else if (s.do === "resume") await (player.text(".final") === null && player.press("Resume"));
        else await player.game((api) => (s.do === "score" ? api.setScore(s.points) : api.gameOver()));
        screens.push(player.screen());
      }
      observe("screens", screens);
      const { api, stopped, size, told } = runs.at(-1)!;
      observe("run", { started: runs.length, stopped, playfield: size, told });
      observe("pixels", { w: api.canvas.width, h: api.canvas.height });
      // Where the far corner of the playfield lands when the game draws there.
      const { zoom } = api.ctx as unknown as { zoom: Size };
      observe("drawn", { w: size.w * zoom.w, h: size.h * zoom.h });
      observe("counted", storage.getItem(`arcade:runs:${plan.slug}`));
      if (!player.text(".panel")) await player.press("Pause");
      await player.press("Change mode");
      observe("left", player.leftovers());
    } catch (error) {
      observe("crash", String(error));
    } finally {
      script.fluid = false;
      await player.close();
    }
  },
  check: (_plan, observations, expected) => {
    const law = "run-survives-resize";
    const get = (cp: string) => observations.find((o) => o.checkpoint === cp)?.value;
    const crash = differs("crash", law, get("crash"), undefined);
    if (crash) return crash;
    const actual = (get("screens") as Screen[]).map((screen, i) => {
      const { board, frame } = expected.screens[i]!;
      return {
        ...screen,
        board: near(screen.board, board) ? rounded(board) : rounded(screen.board),
        frame: near(screen.frame, frame) ? rounded(frame) : rounded(screen.frame),
      };
    });
    const { w, h } = expected.run.playfield;
    return (
      differs("run", law, get("run"), expected.run) ??
      differs(
        "screens",
        law,
        actual,
        expected.screens.map((s) => ({ ...s, board: rounded(s.board), frame: rounded(s.frame) })),
      ) ??
      // A screen with two pixels per CSS pixel gets a bitmap twice the playfield.
      differs("pixels", law, get("pixels"), { w: 2 * w, h: 2 * h }) ??
      differs("drawn", law, get("drawn"), { w: 2 * w, h: 2 * h }) ??
      differs("left", law, get("left"), expected.left) ??
      differs("counted", law, get("counted"), expected.counted) ??
      pass
    );
  },
  calibrations: [
    {
      name: "a new run at the new size",
      law: "run-survives-resize",
      history: { constructed: "a window edge dragged ten pixels mid-run" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "run" ? { ...o, value: { ...(o.value as object), started: 2 } } : o)),
    },
    {
      name: "a game that is never told its new size",
      law: "run-survives-resize",
      history: { constructed: "a game started sideways and played on upright" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "run" ? { ...o, value: { ...(o.value as object), told: [] } } : o)),
    },
    {
      name: "a board left at its old size",
      law: "run-survives-resize",
      history: { constructed: "a desktop window shrunk to the phone layout and grown again" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "screens") return o;
          const screens = o.value as Screen[];
          return { ...o, value: screens.map((s) => ({ ...s, board: screens[0]!.board })) };
        }),
    },
  ],
});

// ============================================================================
// 2. A better score is kept, however the run ends
// ============================================================================

const EXITS = ["finish", "restart", "restart-paused", "menu", "leave", "close-tab"] as const;

interface BestHistory {
  mode: "classic" | "blitz";
  difficulty: Difficulty;
  daily: boolean;
  stored: number | null;
  scores: number[];
  exit: (typeof EXITS)[number];
  /** The player looks at another tab before the run stops. */
  away: boolean;
  /** Storage that throws on every access, as with site data blocked. */
  blocked: boolean;
}

const points = fc.integer({ min: 0, max: 5000 });
const bestArb: fc.Arbitrary<BestHistory> = fc.record({
  mode: fc.constantFrom<BestHistory["mode"]>("classic", "blitz"),
  difficulty: fc.constantFrom<Difficulty>("easy", "normal", "hard"),
  daily: fc.boolean(),
  stored: fc.option(points, { nil: null }),
  scores: fc.array(points, { maxLength: 3 }),
  exit: fc.constantFrom(...EXITS),
  away: fc.boolean(),
  blocked: fc.boolean(),
});

const bestKeyOf = (plan: BestHistory) =>
  plan.daily ? `arcade:daily:${localDate()}:stack` : `arcade:best:stack:${plan.mode}:${plan.difficulty}`;

oracleProperty({
  id: "best-score-kept",
  owns: ["src/components/record.ts"],
  law: {
    statement:
      "For every run that is finished, restarted or left midway, a score above the stored best becomes the stored best.",
    authority: `${DECISION}save a new best score when leaving or restarting mid-run. README.md ("Scores, recent games and settings stay in local storage").`,
    limits: "A browser that is killed without telling the page is not covered. Scores are whole numbers from 0.",
  },
  histories: {
    arbitrary: bestArb,
    runs: 60,
    fixedSeeds: [42],
    states: [...EXITS, "beaten", "not-beaten", "daily", "blocked", "away"],
    constructed: [
      ...EXITS.map((exit) => ({
        name: `a better score, then ${exit}`,
        enters: [exit, "beaten"],
        build: (base: BestHistory): BestHistory => ({
          ...base, exit, daily: false, stored: 200, scores: [100, 900], blocked: false,
        }),
      })),
      ...EXITS.map((exit) => ({
        name: `a lower score, then ${exit}`,
        enters: ["not-beaten"],
        build: (base: BestHistory): BestHistory => ({
          ...base, exit, daily: false, stored: 900, scores: [899], blocked: false,
        }),
      })),
      {
        name: "an equal score is no new best",
        enters: ["not-beaten"],
        build: (base): BestHistory => ({ ...base, exit: "finish", stored: 900, scores: [900], blocked: false }),
      },
      {
        name: "a better score that finishes after a look at another tab",
        enters: ["away"],
        build: (base): BestHistory => ({
          ...base, exit: "finish", away: true, daily: false, stored: 200, scores: [900], blocked: false,
        }),
      },
      {
        name: "a run left before its first point",
        enters: ["not-beaten"],
        build: (base): BestHistory => ({ ...base, exit: "leave", daily: false, stored: null, scores: [], blocked: false }),
      },
      {
        name: "a Daily run left before its first point",
        enters: ["daily"],
        build: (base): BestHistory => ({ ...base, exit: "menu", daily: true, stored: null, scores: [], blocked: false }),
      },
      {
        name: "a Daily run left for its start sheet",
        enters: ["daily", "beaten"],
        build: (base): BestHistory => ({
          ...base, exit: "menu", daily: true, stored: null, scores: [700], blocked: false,
        }),
      },
      {
        name: "blocked storage",
        enters: ["blocked"],
        build: (base): BestHistory => ({ ...base, exit: "finish", scores: [700], blocked: true }),
      },
    ],
  },
  model: (plan) => {
    const stored = plan.blocked ? 0 : plan.stored ?? 0;
    const score = plan.scores.at(-1) ?? 0;
    const best = Math.max(stored, score);
    const kept = plan.blocked ? 0 : best;
    // A Daily counts as played once it starts, even at 0. Other games store
    // nothing before there is a score.
    const written = !plan.blocked && (plan.stored !== null || plan.daily || best > 0);
    return {
      kept: written ? String(best) : null,
      sees:
        plan.exit === "finish"
          ? { newBest: score > stored }
          : plan.exit === "menu"
            ? {
                line: plan.daily
                  ? plan.blocked ? "Not played yet" : `Today's best: ${kept.toLocaleString()}`
                  : kept > 0 ? `Best: ${kept.toLocaleString()}` : null,
                // Skyscraper Snap unlocks Silver at 500 points and Gold at 3000.
                looks: { silver: kept >= 500, gold: kept >= 3000 },
              }
            : null,
    };
  },
  reached: (plan) => {
    const beaten = (plan.scores.at(-1) ?? 0) > (plan.stored ?? 0);
    return [
      plan.exit,
      ...(plan.blocked ? ["blocked"] : [beaten ? "beaten" : "not-beaten"]),
      ...(plan.daily ? ["daily"] : []),
      ...(plan.away ? ["away"] : []),
    ];
  },
  driver: async (plan, observe) => {
    const storage = createMemoryStorage(
      {
        "arcade:runs:stack": "1",
        "arcade:stack": JSON.stringify({ mode: plan.mode, difficulty: plan.difficulty }),
        ...(plan.stored === null ? {} : { [bestKeyOf(plan)]: String(plan.stored) }),
      },
      plan.blocked,
    );
    const player = await openPlayer({ slug: "stack", view: PHONE, touch: true, storage, daily: plan.daily });
    try {
      // Blocked storage forgets the last settings too, so they are chosen here.
      await player.press("Play");
      // A first run opens on the tutorial, which a tap dismisses.
      await player.press("Tap to drop the block");
      for (const score of plan.scores) await player.game((api) => api.setScore(score));
      if (plan.away) {
        // The run waits, paused, for the player to come back.
        await player.switchTab();
        await player.press("Resume");
      }
      let sees: unknown = null;
      if (plan.exit === "finish") {
        await player.game((api) => api.gameOver("Game over"));
        sees = { newBest: player.text(".new-best") !== null };
      } else if (plan.exit === "restart") await player.press("Restart");
      else if (plan.exit === "leave") await player.leave();
      else if (plan.exit === "close-tab") await player.closeTab();
      else {
        await player.press("Pause");
        if (plan.exit === "menu") {
          await player.press(plan.daily ? "Challenge info" : "Change mode");
          sees = {
            line: player.text(".best-line"),
            looks: { silver: player.enabled("Silver"), gold: player.enabled("Gold") },
          };
        } else await player.press("Restart");
      }
      observe("sees", sees);
      observe("kept", plan.blocked ? null : storage.getItem(bestKeyOf(plan)));
    } catch (error) {
      observe("crash", String(error));
    } finally {
      await player.close();
    }
  },
  check: (_plan, observations, expected) => {
    const get = (cp: string) => observations.find((o) => o.checkpoint === cp)?.value;
    return (
      differs("crash", "best-score-kept", get("crash"), undefined) ??
      differs("kept", "best-score-kept", get("kept"), expected.kept) ??
      differs("sees", "best-score-kept", get("sees"), expected.sees) ??
      pass
    );
  },
  calibrations: [
    {
      name: "a best score lost on Restart",
      law: "best-score-kept",
      history: { constructed: "a better score, then restart" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "kept" ? { ...o, value: "200" } : o)),
    },
    {
      name: "a worse score that replaces the best",
      law: "best-score-kept",
      history: { constructed: "a lower score, then menu" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "kept" ? { ...o, value: "899" } : o)),
    },
  ],
});

// ============================================================================
// 3. Every winning ending on Hard is awarded
// ============================================================================

// Every message the games in src/games/g pass to `gameOver`, one example each.
// A win is the goal of a game that has one; a run that only stops is not.
const WINS = [
  "2048!",
  "All 33 pairs!",
  "All fields cleared!",
  "All levels clear! Score 5120",
  "All levels clear!  ★ 30/36",
  "Board filled!",
  "Cleared in 3:07",
  "Field cleared!",
  "Match won!",
  "Solved in 1:07",
  "You win!",
  "2000 m in 48.2s",
];
const STOPS = [
  "12 rallies", "Absorbed!", "Army wiped out · Level 4", "Boom!", "CPU wins", "CPU wins the match",
  "Caught a bomb!", "Fleet landed!", "Flight over", "Hit the wall!", "Impact!", "Mind the gap!",
  "Missed the landing!", "Nice session!", "No moves", "Out of hearts!", "Out of lives", "Out of lives!",
  "Out of moves!", "Out of time", "Overrun at 2000 m", "Reached level 12", "Run over · Wave 3",
  "Session complete", "Ship destroyed", "Ship lost!", "Sliced at 2000 m", "The giant stands · Level 5",
  "The wall closed in!", "Time! 31 coins", "Time's up", "Time’s up!", "Time's up on level 3  ★ 7",
  "Time's up! Mass 2048", "Tower · 12 blocks",
  "Customer left! Served 3", "Dropped the sushi! 12 sliced", "Flattened!", "No room left!",
  "Order mix-up! Served 3", "Out of room · Level 4", "Sliced a pufferfish!", "Snatched by the hawk!",
  "Soggy chicken!", "Time's up! 12 lines", "Time's up! 12 sliced",
];

interface Ending {
  message: string;
  won: boolean;
  difficulty: Difficulty;
}
const ENDINGS: ReadonlyArray<Ending> = [
  ...WINS.map((message) => ({ message, won: true })),
  ...STOPS.map((message) => ({ message, won: false })),
].flatMap((ending) => (["easy", "normal", "hard"] as const).map((difficulty) => ({ ...ending, difficulty })));

oracleProperty({
  id: "hard-win-awarded",
  owns: ["src/components/record.ts"],
  law: {
    statement: 'For every winning ending on Hard, "Hard earned" is awarded.',
    authority: `${DECISION}for every winning ending on Hard, "Hard earned" is awarded. src/components/trophies.ts ("Hard earned": "Win a game on Hard").`,
    limits: "Takes one example of each message; which endings count as a win is listed by hand from src/games/g.",
  },
  histories: {
    enumerated: ENDINGS,
    states: ["won-on-hard", "won-below-hard", "stopped-on-hard"],
  },
  label: ({ message, difficulty }) => `ending:${message}:${difficulty}`,
  model: ({ won, difficulty }) => {
    const awarded = won && difficulty === "hard";
    return { stored: awarded, announced: awarded };
  },
  reached: ({ won, difficulty }) =>
    won ? [difficulty === "hard" ? "won-on-hard" : "won-below-hard"] : difficulty === "hard" ? ["stopped-on-hard"] : [],
  driver: async ({ message, difficulty }, observe) => {
    const storage = createMemoryStorage({
      "arcade:runs:stack": "1",
      "arcade:stack": JSON.stringify({ mode: "classic", difficulty }),
    });
    const player = await openPlayer({ slug: "stack", view: PHONE, touch: true, storage });
    try {
      await player.press("Play");
      await player.game((api) => api.gameOver(message));
      observe("award", {
        stored: withStorage(storage, () => progress().global.find((t) => t.name === "Hard earned")!.earned),
        announced: !!player.text(".award-toast")?.includes("Hard earned"),
      });
    } finally {
      await player.close();
    }
  },
  check: (_plan, observations, expected) =>
    differs("award", "hard-win-awarded", observations.find((o) => o.checkpoint === "award")?.value, expected) ?? pass,
  calibrations: [
    {
      name: "a 2048 on Hard that earns nothing",
      law: "hard-win-awarded",
      history: { enumerated: "ending:2048!:hard" },
      corrupt: (trace) => trace.map((o) => ({ ...o, value: { stored: false, announced: false } })),
    },
  ],
});
