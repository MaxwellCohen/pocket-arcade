/**
 * This oracle owns Pocket Arcade's shared gameplay kit primitives: the `Combo`
 * chain/fever state machine, rectangle hit-testing (`hit`), and `Fx` time-dilation
 * (`hitStop` / `slowMo` and the clock `step` advances). It owns
 * `src/games/kit.ts#Combo`, `src/games/kit.ts#hit`, `src/games/kit.ts#Fx.hitStop`,
 * `src/games/kit.ts#Fx.slowMo`, and `src/games/kit.ts#Fx.dilate`.
 *
 * ```ts
 * combo.hit() // → increments count, resets timer to window, starts fever (returns true) on count === feverAt while fever <= 0
 * combo.mult // → (1 + min(4, floor(count / 3))) * (fever > 0 ? 2 : 1)
 * combo.tick(dt) // → expires count when timer drops to <= 0; counts down fever
 * hit({ x: 10, y: 20, w: 30, h: 40 }, 40, 60) // → true (inclusive on all 4 edges)
 * fx.hitStop(0.06); fx.step(0.016) // → 0 while hit-stop active; slowMo scales dt by 0.35
 * ```
 *
 * Why can a player reach `feverAt` hits a second time without triggering fever?
 * `Combo.hit()` triggers fever only when `count === feverAt` AND `fever <= 0`:
 * once the chain passes `feverAt`, fever cannot re-trigger until the combo
 * expires or resets and climbs back to `feverAt`. Meanwhile `reset()` clears
 * `count` and `timer` while leaving any active `fever` running.
 *
 * Three moving parts govern these primitives: the `Combo` multiplier/timer
 * machine, the inclusive AABB predicate `hit`, and the `Fx` hit-stop/slow-mo
 * simulation clock dilation.
 *
 * Laws:
 * - For every `(window, feverAt, feverTime)` configuration and every sequence of
 *   `hit()`, `tick(dt)`, and `reset()` calls, `Combo`'s observable state
 *   (`count`, `timer`, `fever`, `mult`) and `hit()` return value match the
 *   documented chain/fever rules at every step.
 * - For every rectangle `{ x, y, w, h }` and point `(px, py)`, `hit(r, px, py)`
 *   returns `true` iff `x <= px <= x + w` and `y <= py <= y + h`.
 * - For every sequence of `hitStop`, `slowMo`, and `step(dt)` calls on `Fx`,
 *   repeated calls keep `max(remaining, requested)` duration, `step(dt)` returns
 *   `0` while hit-stop remains (without ticking slow-mo), returns `dt * 0.35`
 *   while only slow-mo remains, and returns `dt` otherwise.
 *
 * The models compute expected values purely from the call history without
 * importing kit internals. Constructed histories hit exact multiplier steps
 * (count 2/3/12/15), fever trigger and re-trigger after reset, exact timer
 * expiry (`timer === dt`), all four rectangle edges and just-outside points,
 * and overlapping hit-stop + slow-mo dilation.
 *
 * Limits: `Combo` and `Fx` are modeled for finite positive durations and
 * non-negative `dt`; visual canvas rendering methods on `Fx` are not judged by
 * pixel output here.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { Combo, Fx, hit, type Rect } from "../src/games/kit";

// ============================================================================
// 1. Combo state machine
// ============================================================================

type ComboAction =
  | { kind: "hit" }
  | { kind: "reset" }
  | { kind: "tick"; dt: number };

interface ComboHistory {
  useDefaults: boolean;
  window: number;
  feverAt: number;
  feverTime: number;
  actions: ReadonlyArray<ComboAction>;
}

const dtArb = fc.constantFrom(0, 0.25, 0.5, 1, 2, 3, 5);

const comboActionArb: fc.Arbitrary<ComboAction> = fc.oneof(
  fc.record({ kind: fc.constant("hit" as const) }),
  fc.record({ kind: fc.constant("reset" as const) }),
  fc.record({ kind: fc.constant("tick" as const), dt: dtArb }),
);

const comboHistoryArb: fc.Arbitrary<ComboHistory> = fc.record({
  useDefaults: fc.boolean(),
  window: fc.constantFrom(1, 2, 3),
  feverAt: fc.constantFrom(2, 4, 10),
  feverTime: fc.constantFrom(2, 5),
  actions: fc.array(comboActionArb, { minLength: 1, maxLength: 20 }),
});

interface ComboSnapshot {
  count: number;
  timer: number;
  fever: number;
  mult: number;
  startedFever: boolean | null;
}

// Independent pure step model of the Combo state machine.
function modelCombo(h: ComboHistory): ComboSnapshot[] {
  const win = h.useDefaults ? 2 : h.window;
  const feverAt = h.useDefaults ? 10 : h.feverAt;
  const feverTime = h.useDefaults ? 5 : h.feverTime;

  let count = 0;
  let timer = 0;
  let fever = 0;
  const snapshots: ComboSnapshot[] = [];

  const multOf = () => (1 + Math.min(4, Math.floor(count / 3))) * (fever > 0 ? 2 : 1);

  for (const act of h.actions) {
    let startedFever: boolean | null = null;
    if (act.kind === "hit") {
      count += 1;
      timer = win;
      if (count === feverAt && fever <= 0) {
        fever = feverTime;
        startedFever = true;
      } else {
        startedFever = false;
      }
    } else if (act.kind === "reset") {
      count = 0;
      timer = 0;
    } else {
      if (timer > 0) {
        timer -= act.dt;
        if (timer <= 0) count = 0;
      }
      if (fever > 0) {
        fever -= act.dt;
      }
    }
    snapshots.push({ count, timer, fever, mult: multOf(), startedFever });
  }
  return snapshots;
}

const HIT: ComboAction = { kind: "hit" };
const RESET: ComboAction = { kind: "reset" };

oracleProperty({
  id: "combo-state-machine",
  owns: [
    "src/games/kit.ts#Combo.constructor",
    "src/games/kit.ts#Combo.mult",
    "src/games/kit.ts#Combo.hit",
    "src/games/kit.ts#Combo.reset",
    "src/games/kit.ts#Combo.tick",
  ],
  law: {
    statement:
      "For every Combo configuration and sequence of hit, tick, and reset calls, count, timer, fever, mult, and hit's fever-start boolean follow the documented combo multiplier and fever rules at every step.",
    authority:
      "src/games/kit.ts:620-651 (Combo JSDoc and public API contract used across Pocket Arcade games)",
    limits:
      "Models finite positive constructor parameters and discrete non-negative dt steps.",
  },
  histories: {
    arbitrary: comboHistoryArb,
    runs: 100,
    fixedSeeds: [42],
    states: [
      "default-ctor-fever",
      "mult-cap-reached",
      "exact-timer-expiry",
      "reset-preserves-fever",
      "fever-already-active-no-retrigger",
      "fever-expires",
    ],
    constructed: [
      {
        name: "default constructor hits 10 times to enter fever and caps mult at 10x",
        enters: ["default-ctor-fever", "mult-cap-reached"],
        build: (): ComboHistory => ({
          useDefaults: true,
          window: 2,
          feverAt: 10,
          feverTime: 5,
          actions: Array.from({ length: 15 }, () => HIT),
        }),
      },
      {
        name: "timer expires exactly when dt equals window",
        enters: ["exact-timer-expiry"],
        build: (base): ComboHistory => ({
          ...base,
          useDefaults: false,
          window: 2,
          feverAt: 4,
          feverTime: 5,
          actions: [HIT, HIT, { kind: "tick", dt: 1 }, { kind: "tick", dt: 1 }, { kind: "tick", dt: 0.5 }],
        }),
      },
      {
        name: "reset during fever clears count and timer while keeping fever active and blocking immediate retrigger",
        enters: ["reset-preserves-fever", "fever-already-active-no-retrigger"],
        build: (): ComboHistory => ({
          useDefaults: false,
          window: 2,
          feverAt: 2,
          feverTime: 5,
          actions: [HIT, HIT, RESET, HIT, HIT],
        }),
      },
      {
        name: "fever expires cleanly after feverTime elapses and can trigger again",
        enters: ["fever-expires"],
        build: (): ComboHistory => ({
          useDefaults: false,
          window: 1,
          feverAt: 2,
          feverTime: 2,
          actions: [HIT, HIT, { kind: "tick", dt: 2 }, { kind: "tick", dt: 1 }, HIT, HIT],
        }),
      },
    ],
  },
  model: (plan) => modelCombo(plan),
  reached: (plan) => {
    const states = new Set<string>();
    const expected = modelCombo(plan);
    const win = plan.useDefaults ? 2 : plan.window;
    const feverAt = plan.useDefaults ? 10 : plan.feverAt;

    let prevTimer = 0;
    let prevFever = 0;
    for (let i = 0; i < plan.actions.length; i++) {
      const act = plan.actions[i]!;
      const snap = expected[i]!;
      if (plan.useDefaults && snap.startedFever) states.add("default-ctor-fever");
      if (snap.count >= 12) states.add("mult-cap-reached");
      if (act.kind === "tick" && prevTimer > 0 && prevTimer === act.dt) {
        states.add("exact-timer-expiry");
      }
      if (act.kind === "reset" && prevFever > 0) states.add("reset-preserves-fever");
      if (act.kind === "hit" && snap.count === feverAt && prevFever > 0) {
        states.add("fever-already-active-no-retrigger");
      }
      if (act.kind === "tick" && prevFever > 0 && snap.fever <= 0) {
        states.add("fever-expires");
      }
      prevTimer = snap.timer;
      prevFever = snap.fever;
    }
    void win;
    return states;
  },
  driver: (plan, observe) => {
    try {
      const combo = plan.useDefaults
        ? new Combo()
        : new Combo(plan.window, plan.feverAt, plan.feverTime);
      const snapshots: ComboSnapshot[] = [];
      for (const act of plan.actions) {
        let startedFever: boolean | null = null;
        if (act.kind === "hit") startedFever = combo.hit();
        else if (act.kind === "reset") combo.reset();
        else combo.tick(act.dt);
        snapshots.push({
          count: combo.count,
          timer: combo.timer,
          fever: combo.fever,
          mult: combo.mult,
          startedFever,
        });
      }
      observe("snapshots", snapshots);
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const snapshots = observations.find((o) => o.checkpoint === "snapshots")?.value;
    return (
      differs("error", "combo-state-machine", err, null) ??
      differs("snapshots", "combo-state-machine", snapshots, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects wrong fever multiplier doubling",
      law: "combo-state-machine",
      history: { constructed: "default constructor hits 10 times to enter fever and caps mult at 10x" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "snapshots") return o;
          const arr = o.value as ComboSnapshot[];
          return {
            ...o,
            value: arr.map((s, i) => (i === 9 ? { ...s, mult: s.mult / 2 } : s)),
          };
        }),
    },
  ],
});

// ============================================================================
// 2. hit(rect, px, py)
// ============================================================================

interface HitHistory {
  rect: Rect;
  px: number;
  py: number;
}

const coordArb = fc.integer({ min: -100, max: 200 });
const dimArb = fc.integer({ min: -10, max: 100 });

const hitArb: fc.Arbitrary<HitHistory> = fc.record({
  rect: fc.record({ x: coordArb, y: coordArb, w: dimArb, h: dimArb }),
  px: coordArb,
  py: coordArb,
});

oracleProperty({
  id: "rect-hit-bounds",
  owns: ["src/games/kit.ts#hit"],
  law: {
    statement:
      "For every rectangle { x, y, w, h } and point (px, py), hit(r, px, py) returns true iff px lies in [x, x + w] and py lies in [y, y + h].",
    authority: "src/games/kit.ts:304 (inclusive bounding-box hit test for tray and action buttons)",
    limits: "Integer coordinates cover all exact edge and off-by-one boundaries; NaN coordinates are outside the domain.",
  },
  histories: {
    arbitrary: hitArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["inside", "on-left", "on-right", "on-top", "on-bottom", "outside-left", "outside-right", "outside-top", "outside-bottom"],
    constructed: [
      {
        name: "strictly inside rectangle",
        enters: ["inside"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 25, py: 35 }),
      },
      {
        name: "exact left edge",
        enters: ["on-left"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 10, py: 35 }),
      },
      {
        name: "exact right edge",
        enters: ["on-right"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 50, py: 35 }),
      },
      {
        name: "exact top edge",
        enters: ["on-top"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 25, py: 20 }),
      },
      {
        name: "exact bottom edge",
        enters: ["on-bottom"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 25, py: 50 }),
      },
      {
        name: "one unit past left edge",
        enters: ["outside-left"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 9, py: 35 }),
      },
      {
        name: "one unit past right edge",
        enters: ["outside-right"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 51, py: 35 }),
      },
      {
        name: "one unit above top edge",
        enters: ["outside-top"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 25, py: 19 }),
      },
      {
        name: "one unit below bottom edge",
        enters: ["outside-bottom"],
        build: (): HitHistory => ({ rect: { x: 10, y: 20, w: 40, h: 30 }, px: 25, py: 51 }),
      },
    ],
  },
  model: (plan) => {
    const { x, y, w, h } = plan.rect;
    return plan.px >= x && plan.px <= x + w && plan.py >= y && plan.py <= y + h;
  },
  reached: (plan) => {
    const { x, y, w, h } = plan.rect;
    const states: string[] = [];
    if (w > 0 && h > 0) {
      if (plan.px > x && plan.px < x + w && plan.py > y && plan.py < y + h) states.push("inside");
      if (plan.px === x && plan.py >= y && plan.py <= y + h) states.push("on-left");
      if (plan.px === x + w && plan.py >= y && plan.py <= y + h) states.push("on-right");
      if (plan.py === y && plan.px >= x && plan.px <= x + w) states.push("on-top");
      if (plan.py === y + h && plan.px >= x && plan.px <= x + w) states.push("on-bottom");
      if (plan.px < x && plan.py >= y && plan.py <= y + h) states.push("outside-left");
      if (plan.px > x + w && plan.py >= y && plan.py <= y + h) states.push("outside-right");
      if (plan.py < y && plan.px >= x && plan.px <= x + w) states.push("outside-top");
      if (plan.py > y + h && plan.px >= x && plan.px <= x + w) states.push("outside-bottom");
    }
    return states;
  },
  driver: (plan, observe) => {
    try {
      observe("hit", hit(plan.rect, plan.px, plan.py));
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const actual = observations.find((o) => o.checkpoint === "hit")?.value;
    return (
      differs("error", "rect-hit-bounds", err, null) ??
      differs("hit", "rect-hit-bounds", actual, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects exclusive right edge",
      law: "rect-hit-bounds",
      history: { constructed: "exact right edge" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "hit" ? { ...o, value: false } : o)),
    },
  ],
});

// ============================================================================
// 3. Fx hitStop / slowMo time dilation
// ============================================================================

type FxTimeAction =
  | { kind: "hitStop"; seconds: number | null }
  | { kind: "slowMo"; seconds: number | null }
  | { kind: "step"; dt: number };

interface FxTimeHistory {
  actions: ReadonlyArray<FxTimeAction>;
}

const fxTimeActionArb: fc.Arbitrary<FxTimeAction> = fc.oneof(
  fc.record({ kind: fc.constant("hitStop" as const), seconds: fc.constantFrom(null, 0.02, 0.08) }),
  fc.record({ kind: fc.constant("slowMo" as const), seconds: fc.constantFrom(null, 0.1, 0.5) }),
  fc.record({ kind: fc.constant("step" as const), dt: fc.constantFrom(0.01, 0.03, 0.1, 0.3) }),
);

const fxTimeArb: fc.Arbitrary<FxTimeHistory> = fc.record({
  actions: fc.array(fxTimeActionArb, { minLength: 1, maxLength: 16 }),
});

// Independent model of Fx simulation time dilation.
function modelFxTime(h: FxTimeHistory) {
  let stopT = 0;
  let slowT = 0;
  let time = 0;
  const dts: number[] = [];

  for (const act of h.actions) {
    if (act.kind === "hitStop") {
      stopT = Math.max(stopT, act.seconds ?? 0.06);
    } else if (act.kind === "slowMo") {
      slowT = Math.max(slowT, act.seconds ?? 0.5);
    } else {
      time += act.dt;
      let out = act.dt;
      if (stopT > 0) {
        stopT -= act.dt;
        out = 0;
      } else if (slowT > 0) {
        slowT -= act.dt;
        out = act.dt * 0.35;
      }
      dts.push(out);
    }
  }
  return { dts, time };
}

oracleProperty({
  id: "fx-time-dilation",
  owns: ["src/games/kit.ts#Fx.hitStop", "src/games/kit.ts#Fx.slowMo", "src/games/kit.ts#Fx.dilate"],
  law: {
    statement:
      "For every sequence of hitStop, slowMo, and step(dt) calls on Fx, overlapping requests keep the maximum remaining duration, hitStop freezes simulated dt to 0 without advancing slowMo, slowMo scales dt by 0.35, and default durations are 0.06s and 0.5s.",
    authority:
      "src/games/kit.ts:368-370,438-450,520-525 ('const sdt = fx.step(dt); // use sdt for game simulation')",
    limits:
      "Models time-dilation outputs and fx.time; particle/banner visual drawing is outside this property.",
  },
  histories: {
    arbitrary: fxTimeArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["default-hitstop", "default-slowmo", "hitstop-beats-slowmo", "max-keeps-longer"],
    constructed: [
      {
        name: "default hitStop freezes 0.06s of steps",
        enters: ["default-hitstop"],
        build: (): FxTimeHistory => ({
          actions: [
            { kind: "hitStop", seconds: null },
            { kind: "step", dt: 0.03 },
            { kind: "step", dt: 0.03 },
            { kind: "step", dt: 0.01 },
          ],
        }),
      },
      {
        name: "default slowMo scales 0.5s of steps by 0.35",
        enters: ["default-slowmo"],
        build: (): FxTimeHistory => ({
          actions: [
            { kind: "slowMo", seconds: null },
            { kind: "step", dt: 0.3 },
            { kind: "step", dt: 0.3 },
            { kind: "step", dt: 0.1 },
          ],
        }),
      },
      {
        name: "hitStop pauses slowMo countdown until hitStop finishes",
        enters: ["hitstop-beats-slowmo"],
        build: (): FxTimeHistory => ({
          actions: [
            { kind: "slowMo", seconds: 0.1 },
            { kind: "hitStop", seconds: 0.08 },
            { kind: "step", dt: 0.1 },
            { kind: "step", dt: 0.1 },
            { kind: "step", dt: 0.1 },
          ],
        }),
      },
      {
        name: "shorter hitStop or slowMo does not shorten an already active longer timer",
        enters: ["max-keeps-longer"],
        build: (): FxTimeHistory => ({
          actions: [
            { kind: "hitStop", seconds: 0.08 },
            { kind: "hitStop", seconds: 0.02 },
            { kind: "step", dt: 0.03 },
            { kind: "step", dt: 0.03 },
            { kind: "slowMo", seconds: 0.5 },
            { kind: "slowMo", seconds: 0.1 },
            { kind: "step", dt: 0.3 },
            { kind: "step", dt: 0.3 },
          ],
        }),
      },
    ],
  },
  model: (plan) => modelFxTime(plan),
  reached: (plan) => {
    const states = new Set<string>();
    let stopT = 0;
    let slowT = 0;
    for (const act of plan.actions) {
      if (act.kind === "hitStop") {
        if (act.seconds === null) states.add("default-hitstop");
        if (act.seconds !== null && act.seconds < stopT) states.add("max-keeps-longer");
        stopT = Math.max(stopT, act.seconds ?? 0.06);
      } else if (act.kind === "slowMo") {
        if (act.seconds === null) states.add("default-slowmo");
        if (act.seconds !== null && act.seconds < slowT) states.add("max-keeps-longer");
        slowT = Math.max(slowT, act.seconds ?? 0.5);
      } else {
        if (stopT > 0 && slowT > 0) states.add("hitstop-beats-slowmo");
        if (stopT > 0) stopT -= act.dt;
        else if (slowT > 0) slowT -= act.dt;
      }
    }
    return states;
  },
  driver: (plan, observe) => {
    try {
      const fx = new Fx();
      const dts: number[] = [];
      for (const act of plan.actions) {
        if (act.kind === "hitStop") {
          if (act.seconds === null) fx.hitStop();
          else fx.hitStop(act.seconds);
        } else if (act.kind === "slowMo") {
          if (act.seconds === null) fx.slowMo();
          else fx.slowMo(act.seconds);
        } else {
          dts.push(fx.step(act.dt));
        }
      }
      observe("dts", dts);
      observe("time", fx.time);
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const dts = observations.find((o) => o.checkpoint === "dts")?.value;
    const time = observations.find((o) => o.checkpoint === "time")?.value;
    return (
      differs("error", "fx-time-dilation", err, null) ??
      differs("dts", "fx-time-dilation", dts, expected.dts) ??
      differs("time", "fx-time-dilation", time, expected.time) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects unscaled dt during slowMo",
      law: "fx-time-dilation",
      history: { constructed: "default slowMo scales 0.5s of steps by 0.35" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "dts" ? { ...o, value: [0.3, 0.3, 0.1] } : o)),
    },
  ],
});
