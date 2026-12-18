/**
 * This oracle owns Bloom Plots' pure puzzle core: exact solution counting,
 * the human-style logic solver, and the seeded generator. It owns
 * `src/games/g/bloom.ts#countSolutions`, `src/games/g/bloom.ts#logicSolve`,
 * and `src/games/g/bloom.ts#mulberry32`.
 *
 * ```ts
 * countSolutions(5, reg, 2) // → min(2, number of valid flower placements)
 * logicSolve(5, reg, pre) // → { solved, level, steps } from the closure of rules 1..4
 * mulberry32(20261217 + 3 * 7919)() // → the reference mulberry32's first draw
 * ```
 *
 * Why isn't "the solver finds the solution" enough? The game grades a
 * garden's difficulty by the hardest rule it needs, and a hint plants the
 * solver's first step and names the row, column, or plot that forces it. A
 * solver that guesses, skips a rule, or reports the last rule it fired
 * instead of the hardest one needed would still find solutions while
 * grading gardens wrong.
 *
 * Three moving parts: the placement rule (one flower per row, column, and
 * plot; no two touching, even diagonally), the capped counter, and the four
 * deduction rules, whose closure defines both "logic-solvable" and "level".
 *
 * Laws:
 * - For every board size `n` in 1..6, plot layout `reg`, and cap,
 *   `countSolutions(n, reg, cap)` equals `min(cap, exact valid solutions)`.
 * - For every garden with a planted solution and every set of its flowers
 *   already planted, `logicSolve` reports solved exactly when rules 1..4
 *   plant every flower, places exactly the flowers those rules add, labels
 *   each with a unit that holds it, and reports as level the least k whose
 *   rules 1..k reach the same state as rules 1..4.
 * - For every safe-integer seed, `mulberry32(seed)` yields the reference
 *   mulberry32 sequence from `seed mod 2^32`, and each generator advances
 *   only its own state.
 *
 * The models count placements by permutation enumeration, apply the four
 * rules to a fixpoint over plain sets, and compute mulberry32 in unsigned
 * 32-bit words; none imports production code.
 *
 * Limits: counting is exact for n <= 6. Rules 2 and 4 pair plots with
 * lines; a row/column subset is not a rule. Step order is not specified.
 * `growRegions`, `repair`, and `genPuzzle` are exercised only through the
 * 23-game contract oracle.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import { countSolutions, logicSolve, mulberry32 } from "../src/games/g/bloom";
import { TWO_32, drawInterleaved, mulberry32Draws, wordOf, type TwoSeedHistory } from "./support/prng-reference";

// Independent brute-force permutation verifier for Bloom Plots rules:
// 1. One flower per row and per column (a permutation of 0..n-1)
// 2. No two flowers touch orthogonally or diagonally (|col[r] - col[r-1]| >= 2)
// 3. One flower per region (all reg[r * n + col[r]] distinct)
function exactSolutionCount(n: number, reg: ReadonlyArray<number>): number {
  const perm = Array.from({ length: n }, (_, i) => i);
  let count = 0;

  function checkCurrent(): boolean {
    const usedRegions = new Set<number>();
    for (let r = 0; r < n; r++) {
      const c = perm[r]!;
      if (r > 0 && Math.abs(c - perm[r - 1]!) <= 1) return false;
      const g = reg[r * n + c]!;
      if (usedRegions.has(g)) return false;
      usedRegions.add(g);
    }
    return true;
  }

  function heapPermute(k: number) {
    if (k === 1) {
      if (checkCurrent()) count++;
      return;
    }
    heapPermute(k - 1);
    for (let i = 0; i < k - 1; i++) {
      const swapIdx = k % 2 === 0 ? i : 0;
      const tmp = perm[swapIdx]!;
      perm[swapIdx] = perm[k - 1]!;
      perm[k - 1] = tmp;
      heapPermute(k - 1);
    }
  }

  heapPermute(n);
  return count;
}

// ============================================================================
// 1. countSolutions
// ============================================================================

interface CountSolutionsHistory {
  n: number;
  reg: ReadonlyArray<number>;
  cap: number;
}

const countSolutionsArb: fc.Arbitrary<CountSolutionsHistory> = fc.oneof(
  ...[1, 2, 3, 4, 5, 6].map((n) =>
    fc.record({
      n: fc.constant(n),
      reg: fc.array(fc.integer({ min: 0, max: n - 1 }), { minLength: n * n, maxLength: n * n }),
      cap: fc.integer({ min: 0, max: 5 }),
    }),
  ),
);

const FOUR_BY_FOUR_TWO_SOLS = [
  0, 1, 2, 3,
  0, 1, 2, 3,
  0, 1, 2, 3,
  0, 1, 2, 3,
];

oracleProperty({
  id: "count-solutions-reference",
  owns: ["src/games/g/bloom.ts#countSolutions"],
  law: {
    statement:
      "For every board size n in 1..6, region layout reg over 0..n-1, and non-negative cap, countSolutions(n, reg, cap) equals min(cap, exactValidSolutions(n, reg)).",
    authority:
      "src/games/g/bloom.ts:10-12 ('one flower in every row, column and colored plot; no two may touch, even diagonally') and src/games/g/bloom.ts:96-112",
    limits:
      "Exact permutation reference covers n in 1..6; larger boards follow the same bitmask rules.",
  },
  histories: {
    arbitrary: countSolutionsArb,
    runs: 60,
    fixedSeeds: [42],
    states: ["zero-solutions", "unique-solution", "capped-below-total", "cap-zero"],
    constructed: [
      {
        name: "3x3 board has zero non-touching solutions",
        enters: ["zero-solutions"],
        build: (): CountSolutionsHistory => ({
          n: 3,
          reg: [0, 1, 2, 0, 1, 2, 0, 1, 2],
          cap: 5,
        }),
      },
      {
        name: "4x4 board capped at 1 stops before counting second solution",
        enters: ["capped-below-total"],
        build: (): CountSolutionsHistory => ({
          n: 4,
          reg: FOUR_BY_FOUR_TWO_SOLS,
          cap: 1,
        }),
      },
      {
        name: "4x4 board with cap 0 returns 0",
        enters: ["cap-zero"],
        build: (): CountSolutionsHistory => ({
          n: 4,
          reg: FOUR_BY_FOUR_TWO_SOLS,
          cap: 0,
        }),
      },
      {
        name: "1x1 trivial board has 1 unique solution",
        enters: ["unique-solution"],
        build: (): CountSolutionsHistory => ({
          n: 1,
          reg: [0],
          cap: 2,
        }),
      },
    ],
  },
  model: (plan) => Math.min(plan.cap, exactSolutionCount(plan.n, plan.reg)),
  reached: (plan) => {
    const exact = exactSolutionCount(plan.n, plan.reg);
    const states: string[] = [];
    if (plan.cap === 0) states.push("cap-zero");
    if (exact === 0) states.push("zero-solutions");
    if (exact === 1 && plan.cap >= 2) states.push("unique-solution");
    if (plan.cap > 0 && exact > plan.cap) states.push("capped-below-total");
    return states;
  },
  driver: (plan, observe) => {
    try {
      const actual = countSolutions(plan.n, Uint8Array.from(plan.reg), plan.cap);
      observe("count", actual);
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const actual = observations.find((o) => o.checkpoint === "count")?.value;
    return (
      differs("error", "count-solutions-reference", err, null) ??
      differs("count", "count-solutions-reference", actual, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects ignoring cap and returning total count",
      law: "count-solutions-reference",
      history: { constructed: "4x4 board capped at 1 stops before counting second solution" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "count" ? { ...o, value: 2 } : o)),
    },
  ],
});

// ============================================================================
// 2. logicSolve: the closure of the four deduction rules
// ============================================================================

// A garden is a board (size, plots, and one planted solution) plus the rows
// whose solution flower is already planted. Generated gardens grow plots from
// a random non-touching solution, as the game's generator does, but by an
// algorithm of the test's own. Known gardens are fixed regressions.
interface Board {
  n: number;
  reg: ReadonlyArray<number>;
  sol: ReadonlyArray<number>;
}

interface GrownGarden {
  source: "grown";
  n: number;
  /** Column preference keys for the solution search, cycled. */
  prefs: ReadonlyArray<number>;
  /** Choices for plot growth, cycled. */
  picks: ReadonlyArray<number>;
  /** Bit r set: row r's solution flower is planted before solving. */
  preMask: number;
}

interface KnownGarden {
  source: "known";
  board: string;
  preMask: number;
}

type LogicSolveHistory = GrownGarden | KnownGarden;

const KNOWN_BOARDS: Readonly<Record<string, Board>> = {
  "single cell": { n: 1, reg: [0], sol: [0] },
  "singles 5x5": {
    n: 5,
    reg: [
      1, 1, 1, 1, 1,
      0, 1, 4, 4, 4,
      0, 0, 4, 4, 4,
      0, 0, 3, 4, 2,
      0, 0, 2, 2, 2,
    ],
    sol: [1, 3, 0, 2, 4],
  },
  "confinement 5x5": {
    n: 5,
    reg: [
      3, 3, 3, 3, 1,
      3, 3, 3, 3, 4,
      2, 2, 3, 4, 4,
      0, 2, 4, 4, 4,
      0, 0, 4, 4, 4,
    ],
    sol: [4, 2, 0, 3, 1],
  },
  "contradiction 5x5": {
    n: 5,
    reg: [
      3, 2, 4, 4, 4,
      3, 2, 2, 2, 4,
      3, 0, 1, 1, 1,
      0, 0, 1, 1, 1,
      0, 0, 0, 0, 1,
    ],
    sol: [4, 2, 0, 3, 1],
  },
  "subsets 5x5": {
    n: 5,
    reg: [
      2, 2, 0, 3, 3,
      2, 0, 0, 3, 4,
      2, 2, 0, 0, 4,
      1, 0, 0, 0, 4,
      1, 1, 1, 0, 0,
    ],
    sol: [3, 0, 2, 4, 1],
  },
  "two solutions 4x4": { n: 4, reg: FOUR_BY_FOUR_TWO_SOLS, sol: [1, 3, 0, 2] },
  // Stuck after rule 3 under the line/plot reading of rules 2 and 4; a
  // row/column subset rule would raise its level to 4.
  "row-column subset 4x4": {
    n: 4,
    reg: [
      0, 0, 0, 1,
      3, 3, 0, 1,
      2, 3, 3, 1,
      2, 2, 3, 3,
    ],
    sol: [1, 3, 0, 2],
  },
};

const at = <T,>(values: ReadonlyArray<T>, i: number): T => values[i % values.length]!;

function growBoard(plan: GrownGarden): Board {
  const { n } = plan;
  const sol: number[] = [];
  const used = new Set<number>();
  const search = (row: number): boolean => {
    if (row === n) return true;
    const cols = Array.from({ length: n }, (_, c) => c).sort(
      (a, b) => at(plan.prefs, row * n + a) - at(plan.prefs, row * n + b) || a - b,
    );
    for (const c of cols) {
      if (used.has(c) || (row > 0 && Math.abs(sol[row - 1]! - c) < 2)) continue;
      used.add(c);
      sol[row] = c;
      if (search(row + 1)) return true;
      used.delete(c);
    }
    return false;
  };
  if (!search(0)) throw new Error(`no non-touching solution for n=${n}`);
  const reg: number[] = new Array<number>(n * n).fill(-1);
  sol.forEach((c, row) => (reg[row * n + c] = row));
  const neighbours = (i: number) => {
    const r = Math.floor(i / n), c = i % n;
    return [r > 0 ? i - n : -1, r < n - 1 ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1].filter(
      (j) => j >= 0 && reg[j]! >= 0,
    );
  };
  for (let step = 0; ; step++) {
    const frontier = reg.flatMap((g, i) => (g < 0 && neighbours(i).length > 0 ? [i] : []));
    if (frontier.length === 0) break;
    const pick = at(plan.picks, step);
    const cell = frontier[pick % frontier.length]!;
    const from = neighbours(cell);
    reg[cell] = reg[from[Math.floor(pick / 97) % from.length]!]!;
  }
  return { n, reg, sol };
}

const boardOf = (plan: LogicSolveHistory): Board =>
  plan.source === "known" ? KNOWN_BOARDS[plan.board]! : growBoard(plan);

const preOf = (board: Board, preMask: number): number[] =>
  board.sol.flatMap((c, row) => ((preMask >> row) & 1 ? [row * board.n + c] : []));

// ---- The rules, from logicSolve's documented rule list ----
// Units are rows, columns, and plots. A garden state is a candidate set plus
// the planted flowers. Planting removes every candidate the flower rules out.
//   1 singles: an unfilled unit with exactly one candidate gets that flower.
//   2 line/plot confinement: one unfilled plot whose candidates lie in one
//     line (row or column) clears the rest of that line, and one unfilled
//     line whose candidates lie in one plot clears the rest of that plot.
//   3 contradiction on a single placement: a candidate whose flower would
//     leave another unfilled unit with no candidate is removed.
//   4 k-subset confinement: k unfilled plots whose candidates lie in exactly
//     k lines of one direction clear the rest of those lines, and k unfilled
//     lines of one direction whose candidates lie in exactly k plots clear
//     the rest of those plots.
// The level of a garden is the least k whose rules 1..k reach the same state
// as rules 1..4 together. Each rule only removes candidates and stays valid
// as candidates shrink, so a rule set's end state does not depend on the
// order the rules fire in.
type UnitKind = "row" | "col" | "plot";
const UNIT_KINDS: ReadonlyArray<UnitKind> = ["row", "col", "plot"];
const CONFINEMENTS: ReadonlyArray<readonly [UnitKind, UnitKind]> = [
  ["plot", "row"],
  ["plot", "col"],
  ["row", "plot"],
  ["col", "plot"],
];

interface GardenState {
  cand: Set<number>;
  flowers: Set<number>;
}

function unitOf(board: Board, kind: UnitKind, cell: number): number {
  if (kind === "row") return Math.floor(cell / board.n);
  return kind === "col" ? cell % board.n : board.reg[cell]!;
}

function rulesOut(board: Board, flower: number, cell: number): boolean {
  const dr = Math.floor(flower / board.n) - Math.floor(cell / board.n);
  const dc = (flower % board.n) - (cell % board.n);
  return dr === 0 || dc === 0 || board.reg[flower] === board.reg[cell] || (Math.abs(dr) <= 1 && Math.abs(dc) <= 1);
}

function plantFlower(board: Board, state: GardenState, flower: number) {
  state.flowers.add(flower);
  for (const cell of state.cand) if (rulesOut(board, flower, cell)) state.cand.delete(cell);
}

function isFilled(board: Board, state: GardenState, kind: UnitKind, unit: number): boolean {
  for (const f of state.flowers) if (unitOf(board, kind, f) === unit) return true;
  return false;
}

function applySingle(board: Board, state: GardenState): boolean {
  for (const kind of UNIT_KINDS) {
    for (let unit = 0; unit < board.n; unit++) {
      if (isFilled(board, state, kind, unit)) continue;
      const cells = [...state.cand].filter((cell) => unitOf(board, kind, cell) === unit);
      if (cells.length === 1) {
        plantFlower(board, state, cells[0]!);
        return true;
      }
    }
  }
  return false;
}

function applyConfinement(board: Board, state: GardenState, kmin: number, kmax: number): boolean {
  for (const [a, b] of CONFINEMENTS) {
    const open = Array.from({ length: board.n }, (_, u) => u).filter((u) => !isFilled(board, state, a, u));
    for (let m = 1; m < 1 << open.length; m++) {
      const chosen = new Set(open.filter((_, i) => (m >> i) & 1));
      if (chosen.size < kmin || chosen.size > kmax) continue;
      const inChosen = (cell: number) => chosen.has(unitOf(board, a, cell));
      const lines = new Set([...state.cand].filter(inChosen).map((cell) => unitOf(board, b, cell)));
      if (lines.size !== chosen.size) continue;
      const cleared = [...state.cand].filter((cell) => lines.has(unitOf(board, b, cell)) && !inChosen(cell));
      if (cleared.length > 0) {
        for (const cell of cleared) state.cand.delete(cell);
        return true;
      }
    }
  }
  return false;
}

function applyContradiction(board: Board, state: GardenState): boolean {
  for (const cell of state.cand) {
    for (const kind of UNIT_KINDS) {
      for (let unit = 0; unit < board.n; unit++) {
        if (unit === unitOf(board, kind, cell) || isFilled(board, state, kind, unit)) continue;
        const left = [...state.cand].filter((d) => unitOf(board, kind, d) === unit && !rulesOut(board, cell, d));
        if (left.length === 0) {
          state.cand.delete(cell);
          return true;
        }
      }
    }
  }
  return false;
}

function closure(board: Board, pre: ReadonlyArray<number>, rules: number): GardenState {
  const state: GardenState = { cand: new Set(Array.from({ length: board.n * board.n }, (_, i) => i)), flowers: new Set() };
  for (const flower of pre) plantFlower(board, state, flower);
  while (
    applySingle(board, state) ||
    (rules >= 2 && applyConfinement(board, state, 1, 1)) ||
    (rules >= 3 && applyContradiction(board, state)) ||
    (rules >= 4 && applyConfinement(board, state, 2, board.n))
  );
  return state;
}

const sortedCells = (cells: Iterable<number>) => [...cells].sort((a, b) => a - b);
const stateKey = (state: GardenState) => JSON.stringify([sortedCells(state.cand), sortedCells(state.flowers)]);

interface LogicSolveExpectation {
  n: number;
  pre: number[];
  solved: boolean;
  level: number;
  placed: number[];
}

function expectLogicSolve(plan: LogicSolveHistory): LogicSolveExpectation {
  const board = boardOf(plan);
  const pre = preOf(board, plan.preMask);
  const full = closure(board, pre, 4);
  const level = [1, 2, 3].find((k) => stateKey(closure(board, pre, k)) === stateKey(full)) ?? 4;
  return {
    n: board.n,
    pre,
    solved: full.flowers.size === board.n,
    level,
    placed: sortedCells([...full.flowers].filter((f) => !pre.includes(f))),
  };
}

const preMaskArb = fc.oneof(fc.constant(0), fc.nat({ max: 511 }));

const gardenArb: fc.Arbitrary<LogicSolveHistory> = fc.oneof(
  { weight: 4, arbitrary: fc.record({
    source: fc.constant("grown" as const),
    n: fc.constantFrom(1, 4, 5, 6, 7, 8, 9),
    prefs: fc.array(fc.nat({ max: 1000 }), { minLength: 1, maxLength: 81 }),
    picks: fc.array(fc.nat({ max: 1 << 16 }), { minLength: 1, maxLength: 81 }),
    preMask: preMaskArb,
  }) },
  { weight: 1, arbitrary: fc.record({
    source: fc.constant("known" as const),
    board: fc.constantFrom(...Object.keys(KNOWN_BOARDS)),
    preMask: preMaskArb,
  }) },
);

interface ObservedStep {
  cell: number;
  t: number;
  id: number;
}

const LABEL_KINDS: Readonly<Record<number, UnitKind>> = { 0: "row", 1: "col", 2: "plot" };

oracleProperty({
  id: "logic-solve-closure",
  owns: ["src/games/g/bloom.ts#logicSolve"],
  law: {
    statement:
      "For every garden with a planted solution and every set of that solution's flowers already planted, logicSolve reports solved exactly when rules 1..4 plant every flower, places exactly the flowers those rules add, labels each placed flower with a row, column, or plot that contains it, and reports as level the least k whose rules 1..k reach the same state as rules 1..4.",
    authority:
      "src/games/g/bloom.ts:174-176 ('Human-style solver. Rules: 1 singles, 2 line/plot confinement, 3 contradiction on a single placement, 4 k-subset confinement') and bloom.ts:28 ('Hardest deduction rule needed (1 singles .. 4 subsets)'); bloom.ts:680-684 plants the first step as a hint and names its unit.",
    limits:
      "Rules 2 and 4 pair plots with lines; a subset of rows confined to columns is not a rule. The order of the steps, and so which flower a hint plants first, is not specified. Planted flowers outside every solution are outside the domain: the hint asks only when every planted flower is correct. Boards are 1x1 and 4x4..9x9.",
  },
  histories: {
    arbitrary: gardenArb,
    runs: 60,
    fixedSeeds: [42],
    states: [
      "single-cell",
      "solved-level-1",
      "solved-level-2",
      "solved-level-3",
      "solved-level-4",
      "solved-with-pre",
      "stuck",
      "stuck-level-4",
    ],
    constructed: [
      {
        name: "1x1 garden",
        enters: ["single-cell", "solved-level-1"],
        build: (): LogicSolveHistory => ({ source: "known", board: "single cell", preMask: 0 }),
      },
      {
        name: "5x5 garden solved by singles",
        enters: ["solved-level-1"],
        build: (): LogicSolveHistory => ({ source: "known", board: "singles 5x5", preMask: 0 }),
      },
      {
        name: "5x5 garden that needs line/plot confinement",
        enters: ["solved-level-2"],
        build: (): LogicSolveHistory => ({ source: "known", board: "confinement 5x5", preMask: 0 }),
      },
      {
        name: "5x5 garden that needs a contradiction",
        enters: ["solved-level-3"],
        build: (): LogicSolveHistory => ({ source: "known", board: "contradiction 5x5", preMask: 0 }),
      },
      {
        name: "5x5 garden that needs k-subset confinement",
        enters: ["solved-level-4"],
        build: (): LogicSolveHistory => ({ source: "known", board: "subsets 5x5", preMask: 0 }),
      },
      {
        name: "k-subset garden completed from 2 planted flowers",
        enters: ["solved-with-pre"],
        build: (): LogicSolveHistory => ({ source: "known", board: "subsets 5x5", preMask: 5 }),
      },
      {
        name: "4x4 garden with two solutions stays unsolved",
        enters: ["stuck"],
        build: (): LogicSolveHistory => ({ source: "known", board: "two solutions 4x4", preMask: 0 }),
      },
      {
        name: "4x4 garden stuck where only a row/column subset would help",
        enters: ["stuck"],
        build: (): LogicSolveHistory => ({ source: "known", board: "row-column subset 4x4", preMask: 0 }),
      },
      {
        name: "8x8 garden stuck after k-subset confinement",
        enters: ["stuck", "stuck-level-4"],
        build: (): LogicSolveHistory => ({ source: "grown", n: 8, prefs: [3, 1, 4, 1, 5, 9, 2, 6], picks: [271, 828, 1828, 459], preMask: 0 }),
      },
    ],
  },
  model: expectLogicSolve,
  reached: (plan) => {
    const expected = expectLogicSolve(plan);
    const states: string[] = [];
    if (expected.n === 1) states.push("single-cell");
    if (expected.solved && expected.pre.length === 0) states.push(`solved-level-${expected.level}`);
    if (expected.solved && expected.pre.length > 0) states.push("solved-with-pre");
    if (!expected.solved) states.push("stuck");
    if (!expected.solved && expected.level === 4) states.push("stuck-level-4");
    return states;
  },
  driver: (plan, observe) => {
    const board = boardOf(plan);
    try {
      const res = logicSolve(board.n, Uint8Array.from(board.reg), preOf(board, plan.preMask));
      observe("solved", res.solved);
      observe("level", res.level);
      observe("steps", res.steps.map(({ cell, t, id }): ObservedStep => ({ cell, t, id })));
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (plan, observations, expected) => {
    const get = (cp: string) => observations.find((o) => o.checkpoint === cp)?.value;
    const steps = (get("steps") ?? []) as ObservedStep[];
    const board = boardOf(plan);
    const mislabeled = steps.filter(({ cell, t, id }) => {
      const kind = LABEL_KINDS[t];
      return kind === undefined || unitOf(board, kind, cell) !== id;
    });
    return (
      differs("error", "logic-solve-closure", get("error"), null) ??
      differs("solved", "logic-solve-closure", get("solved"), expected.solved) ??
      differs("steps", "logic-solve-closure", sortedCells(steps.map((s) => s.cell)), expected.placed) ??
      (mislabeled.length > 0
        ? violation("steps", `steps labeled with a unit that does not hold their cell: ${JSON.stringify(mislabeled)}`, "logic-solve-closure", {
            actual: mislabeled,
            expected: "every step's (t, id) names a row, column, or plot containing its cell",
          })
        : null) ??
      differs("level", "logic-solve-closure", get("level"), expected.level) ??
      pass
    );
  },
  work: { ratio: 1 },
  calibrations: [
    {
      name: "level of the last rule fired instead of the hardest one needed",
      law: "logic-solve-closure",
      history: { constructed: "5x5 garden that needs k-subset confinement" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "level" ? { ...o, value: 1 } : o)),
    },
    {
      name: "a garden with two solutions reported solved",
      law: "logic-solve-closure",
      history: { constructed: "4x4 garden with two solutions stays unsolved" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "solved" ? { ...o, value: true } : o)),
    },
    {
      name: "a planted flower repeated as a step",
      law: "logic-solve-closure",
      history: { constructed: "k-subset garden completed from 2 planted flowers" },
      corrupt: (trace, plan) => {
        const [planted] = preOf(boardOf(plan), plan.preMask);
        return trace.map((o) =>
          o.checkpoint === "steps" ? { ...o, value: [...(o.value as ObservedStep[]), { cell: planted!, t: 0, id: 0 }] } : o,
        );
      },
    },
    {
      name: "the first step labeled with the next unit of its kind",
      law: "logic-solve-closure",
      history: { constructed: "5x5 garden solved by singles" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "steps") return o;
          const [first, ...rest] = o.value as ObservedStep[];
          return { ...o, value: [{ ...first!, id: (first!.id + 1) % 5 }, ...rest] };
        }),
    },
    {
      name: "level counted from rule 0 when singles suffice",
      law: "logic-solve-closure",
      history: { constructed: "1x1 garden" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "level" ? { ...o, value: 0 } : o)),
    },
  ],
});

// ============================================================================
// 3. mulberry32
// ============================================================================

type MulberryHistory = TwoSeedHistory<number>;

const integerSeedArb = fc.oneof(
  fc.integer(),
  fc.integer({ min: 0, max: TWO_32 - 1 }),
  fc.maxSafeInteger(),
  fc.constantFrom(0, -0, -1, 2 ** 31, 2 ** 32, -(2 ** 31) - 1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER),
);

const mulberryArb: fc.Arbitrary<MulberryHistory> = fc.record({
  seedA: integerSeedArb,
  seedB: integerSeedArb,
  samples: fc.integer({ min: 1, max: 12 }),
});

const challengeSeed = (y: number, m: number, d: number, difficulty: 1 | 2 | 3) => y * 10000 + m * 100 + d + difficulty * 7919;

oracleProperty({
  id: "bloom-mulberry32-reference",
  owns: ["src/games/g/bloom.ts#mulberry32"],
  law: {
    statement:
      "For every safe-integer seed, mulberry32(seed) yields the reference mulberry32 sequence started from seed mod 2^32, and each generator advances only its own state.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-17: Bloom's mulberry32 is pinned to the reference mulberry32, so a release cannot change a day's Daily 9x9 garden. src/games/g/bloom.ts:369 seeds the Daily 9x9 garden from the date and difficulty.",
    limits:
      "Fractional, NaN, and infinite seeds are outside the domain: every caller passes an integer. 1..12 draws per generator.",
  },
  histories: {
    arbitrary: mulberryArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["negative-seed", "beyond-32-bits", "identical-seeds", "daily-garden-seeds"],
    constructed: [
      {
        name: "a negative seed and its absolute value",
        enters: ["negative-seed"],
        build: (base): MulberryHistory => ({ ...base, seedA: -5, seedB: 5, samples: 6 }),
      },
      {
        name: "seeds 2^32 apart",
        enters: ["beyond-32-bits"],
        build: (base): MulberryHistory => ({ ...base, seedA: 7 + TWO_32, seedB: 7, samples: 6 }),
      },
      {
        name: "same seed for all three generators",
        enters: ["identical-seeds"],
        build: (base): MulberryHistory => ({ ...base, seedB: base.seedA, samples: 6 }),
      },
      {
        name: "today's hard and normal Daily 9x9 seeds",
        enters: ["daily-garden-seeds"],
        build: (base): MulberryHistory => ({
          ...base,
          seedA: challengeSeed(2026, 12, 17, 3),
          seedB: challengeSeed(2026, 12, 17, 2),
          samples: 12,
        }),
      },
    ],
  },
  model: (plan) => ({
    seqA: mulberry32Draws(wordOf(plan.seedA), plan.samples),
    seqB: mulberry32Draws(wordOf(plan.seedB), plan.samples),
  }),
  reached: (plan) => {
    const states: string[] = [];
    if (plan.seedA < 0 || plan.seedB < 0) states.push("negative-seed");
    if (Math.abs(plan.seedA) >= TWO_32 || Math.abs(plan.seedB) >= TWO_32) states.push("beyond-32-bits");
    if (plan.seedA === plan.seedB) states.push("identical-seeds");
    const isDaily = (seed: number) => [1, 2, 3].some((k) => seed - k * 7919 >= 20000101 && seed - k * 7919 <= 21991231);
    if (isDaily(plan.seedA) && isDaily(plan.seedB)) states.push("daily-garden-seeds");
    return states;
  },
  driver: (plan, observe) => drawInterleaved(plan, mulberry32, observe),
  check: (_plan, observations, expected) => {
    const get = (checkpoint: string) => observations.find((o) => o.checkpoint === checkpoint)?.value;
    return (
      differs("error", "bloom-mulberry32-reference", get("error"), null) ??
      differs("seqA1", "bloom-mulberry32-reference", get("seqA1"), expected.seqA) ??
      differs("seqB", "bloom-mulberry32-reference", get("seqB"), expected.seqB) ??
      differs("seqA2", "bloom-mulberry32-reference", get("seqA2"), expected.seqA) ??
      pass
    );
  },
  calibrations: [
    {
      name: "a negative seed taken as its absolute value",
      law: "bloom-mulberry32-reference",
      history: { constructed: "a negative seed and its absolute value" },
      driver: (plan, observe) => drawInterleaved(plan, (seed) => mulberry32(Math.abs(seed)), observe),
    },
    {
      name: "a second generator from the same seed continues the first one's stream",
      law: "bloom-mulberry32-reference",
      history: { constructed: "same seed for all three generators" },
      corrupt: (trace, plan) => {
        const continued = mulberry32Draws(wordOf(plan.seedA), plan.samples * 2).slice(plan.samples);
        return trace.map((o) => (o.checkpoint === "seqA2" ? { ...o, value: continued } : o));
      },
    },
  ],
});
