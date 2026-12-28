/**
 * The rules of a Gemquake board, without drawing: its shape, its blockers,
 * matches, moves, and how gems fall. Cells are numbered 0..63, row by row.
 */

export const N = 8;
export const CELLS = N * N;
/** Colors that never match: a prism, and a crown to bring down. */
export const PRISM = -1;
export const CROWN = -2;

export type Power = "row" | "column" | "bomb" | "prism" | "lightning" | "seeker" | "time";
/** A chained gem matches in place, but cannot be swapped or fall. */
export type Gem = { color: number; power?: Power; chain?: boolean };
/** Clear `left` more gems of this color. */
export type Collect = { color: number; left: number };

export interface Field {
  /** False where the board has a hole. Gems fall straight through holes. */
  open: boolean[];
  gems: (Gem | undefined)[];
  /** Layers of ice under each cell. */
  ice: number[];
  /** Hits left on the crate in each cell. */
  crates: number[];
}

interface Layout {
  name: string;
  rows: string[];
  /** Moves on Normal. */
  moves: number;
  /** Gems to clear, one entry per color. */
  collect: number[];
}

type Pick = (n: number) => number;

/**
 * `.` hole, `#` gem, `i` ice, `I` thick ice, `x` crate, `X` strong crate,
 * `c` chained gem, `w` crown.
 */
export const LAYOUTS: readonly Layout[] = [
  { name: "Cut Gem", moves: 14, collect: [26, 26], rows: ["..####..", ".######.", "########", "########", "########", "########", ".######.", "..####.."] },
  { name: "Cross", moves: 14, collect: [20], rows: ["..####..", "..####..", "##iiii##", "##iiii##", "##iiii##", "##iiii##", "..####..", "..####.."] },
  { name: "Heart", moves: 20, collect: [26], rows: [".##..##.", "########", "########", "########", "########", ".xxxxxx.", "..xxxx..", "...xx..."] },
  { name: "Hourglass", moves: 21, collect: [20], rows: ["#w####w#", "########", ".######.", "..####..", "..####..", ".######.", "########", "########"] },
  { name: "Ring", moves: 16, collect: [24], rows: [".######.", "########", "##iiii##", "##i..i##", "##i..i##", "##iiii##", "########", ".######."] },
  { name: "Bridge", moves: 27, collect: [30], rows: ["###..###", "###..###", "########", "##cxxc##", "##cxxc##", "########", "###..###", "###..###"] },
  { name: "Stairs", moves: 20, collect: [24], rows: ["w#w#....", "#####...", "######..", "###xxx##", "##xxx###", "..######", "...#####", "....####"] },
  { name: "Islands", moves: 20, collect: [], rows: ["####.###", "#ii#.#i#", "#ii#.#i#", "####.###", "###.####", "#i#.#ii#", "#i#.#ii#", "###.####"] },
  { name: "Vault", moves: 20, collect: [24], rows: ["##.##.##", "########", "##x##x##", "##xiix##", "##xiix##", "##x##x##", "########", "##.##.##"] },
  { name: "Butterfly", moves: 18, collect: [30], rows: ["##....##", "###..###", "#ii##ii#", "#iiccii#", "#iiccii#", "#ii##ii#", "###..###", "##....##"] },
  { name: "Crown", moves: 24, collect: [], rows: ["#..##..#", "##.##.##", "##w##w##", "########", "###XX###", "x##xx##x", "########", "########"] },
  { name: "Fault Line", moves: 32, collect: [], rows: ["w##.####", "####.##w", "IIII.###", "cccXX###", "###XXccc", "###.IIII", "###.####", "####.###"] },
];

const row = (i: number) => i >> 3;
const col = (i: number) => i & 7;

/** The cells that share an edge with i. */
export const around = (i: number) =>
  [i - N, i + N, i - 1, i + 1].filter((j) => j >= 0 && j < CELLS && Math.abs(col(j) - col(i)) < 2);

export const isSpecial = (gem?: Gem) => !!gem?.power && gem.power !== "time";
/** The player can swap this gem. */
export const loose = (gem?: Gem): gem is Gem => !!gem && !gem.chain;

/** The next open cell in the column, going up (-1) or down (1); -1 past the edge. */
function next(f: Field, i: number, way: 1 | -1) {
  let j = i + way * N;
  while (j >= 0 && j < CELLS && !f.open[j]) j += way * N;
  return j < 0 || j >= CELLS ? -1 : j;
}

/** Every straight line of 3 or more gems of one color. */
export function runs(f: Field) {
  const lines: number[][] = [];
  for (const step of [1, N]) {
    for (let lane = 0; lane < N; lane++) {
      let line: number[] = [];
      for (let k = 0; k <= N; k++) {
        const i = step === 1 ? lane * N + k : lane + k * N;
        const color = k < N ? f.gems[i]?.color ?? CROWN : CROWN;
        if (line.length && color === f.gems[line[0]]!.color) line.push(i);
        else {
          if (line.length >= 3) lines.push(line);
          line = color >= 0 ? [i] : [];
        }
      }
    }
  }
  return lines;
}

/** Every 2×2 square of one color. */
export function squares(f: Field) {
  const found: number[][] = [];
  for (let i = 0; i < CELLS - N; i++) {
    const color = f.gems[i]?.color ?? CROWN;
    const square = [i, i + 1, i + N, i + N + 1];
    if (col(i) < N - 1 && color >= 0 && square.every((j) => f.gems[j]?.color === color)) found.push(square);
  }
  return found;
}

export const hasMatch = (f: Field) => runs(f).length > 0 || squares(f).length > 0;

export function swap(f: Field, a: number, b: number) {
  [f.gems[a], f.gems[b]] = [f.gems[b], f.gems[a]];
}

/** The first pair of loose neighbors that `test` accepts. */
function pair(f: Field, test: (a: Gem, b: Gem, i: number, j: number) => boolean) {
  for (let i = 0; i < CELLS; i++) {
    for (const j of around(i)) {
      const a = f.gems[i], b = f.gems[j];
      if (j > i && loose(a) && loose(b) && test(a, b, i, j)) return [i, j];
    }
  }
}

export const specialPair = (f: Field) => pair(f, (a, b) => isSpecial(a) && isSpecial(b));

/** A swap that does something, or undefined when the board is stuck. */
export const findMove = (f: Field) => pair(f, (a, b, i, j) => {
  if (isSpecial(a) && isSpecial(b)) return true;
  if ((a.power === "prism" && b.color >= 0) || (b.power === "prism" && a.color >= 0)) return true;
  if (a.color === b.color) return false;
  swap(f, i, j);
  const valid = hasMatch(f);
  swap(f, i, j);
  return valid;
});

/** Gives gem i a color that makes no match with the cells before it. */
function paint(f: Field, i: number, colors: number, pick: Pick) {
  const at = (j: number) => f.gems[j]?.color;
  const taken = new Set<number | undefined>();
  if (col(i) > 1 && at(i - 1) === at(i - 2)) taken.add(at(i - 1));
  if (row(i) > 1 && at(i - N) === at(i - 2 * N)) taken.add(at(i - N));
  if (col(i) > 0 && row(i) > 0 && at(i - 1) === at(i - N) && at(i - 1) === at(i - N - 1)) taken.add(at(i - 1));
  const free = Array.from({ length: colors }, (_, color) => color).filter((color) => !taken.has(color));
  return free[pick(free.length)];
}

/** The most that later laps add to a collect goal. */
const EXTRA = 16;

const layoutOf = (level: number) => LAYOUTS[(level - 1) % LAYOUTS.length];
export const levelName = (level: number) => layoutOf(level).name;
export const levelMoves = (level: number) => layoutOf(level).moves;

/**
 * A level's cells and blockers. After the last layout they come around again,
 * mirrored and with thicker ice.
 */
function shapeOf(level: number) {
  const lap = Math.floor((level - 1) / LAYOUTS.length);
  const cells = layoutOf(level).rows.flatMap((line) => lap % 2 ? [...line].reverse() : [...line]);
  return {
    cells,
    lap,
    open: cells.map((s) => s !== "."),
    ice: cells.map((s) => s === "I" || (s === "i" && lap) ? 2 : s === "i" ? 1 : 0),
    crates: cells.map((s) => s === "X" ? 2 : s === "x" ? 1 : 0),
  };
}

/** The board of a level, with no match on it and at least one move. */
export function deal(level: number, colors: number, pick: Pick): Field & { collect: Collect[] } {
  const { cells, lap, ...shape } = shapeOf(level);
  const f: Field = { ...shape, gems: [] };
  // A deal without a move is rare; shuffle() repairs the last of them.
  for (let tries = 0; tries < 50 && !findMove(f); tries++) {
    f.gems = new Array<Gem | undefined>(CELLS).fill(undefined);
    cells.forEach((s, i) => {
      if (s === "w") f.gems[i] = { color: CROWN };
      else if (f.open[i] && !f.crates[i]) f.gems[i] = { color: paint(f, i, colors, pick), ...(s === "c" && { chain: true }) };
    });
  }
  if (!findMove(f)) shuffle(f, colors, pick);
  const first = pick(colors);
  const collect = layoutOf(level).collect.map((left, k) => ({ color: (first + k) % colors, left: left + Math.min(EXTRA, 4 * lap) }));
  return { ...f, collect };
}

/** Rearranges the loose gems until a move exists and nothing matches. */
export function shuffle(f: Field, colors: number, pick: Pick) {
  const cells = f.gems.flatMap((gem, i) => loose(gem) && gem.color !== CROWN ? [i] : []);
  for (let attempt = 0; attempt < 160; attempt++) {
    for (let k = cells.length - 1; k > 0; k--) swap(f, cells[k], cells[pick(k + 1)]);
    // The gems at hand may not allow it at all, so later attempts repaint them.
    if (attempt >= 80) for (const i of cells) if (f.gems[i]!.color >= 0) f.gems[i]!.color = paint(f, i, colors, pick);
    if (!hasMatch(f) && findMove(f)) return;
  }
  // Too cramped for any match: a prism next to a gem always works.
  const spot = cells.find((i) => around(i).some((j) => cells.includes(j)));
  if (spot !== undefined) f.gems[spot] = { color: PRISM, power: "prism" };
}

/** Where a gem is over time: it reaches `cell` at step `at`, one step after leaving the cell before. */
export type Stop = { at: number; cell: number };

/**
 * Lets every gem fall until nothing moves, refilling from the top. Crates and
 * chained gems hold still; what lies below them fills from the sides. A path
 * with a single stop is a gem that grew in place.
 */
export function settle(f: Field, spawn: () => Gem) {
  const paths = new Map<Gem, Stop[]>();
  const empty = (i: number) => f.open[i] && !f.gems[i] && !f.crates[i];
  const move = (gem: Gem, from: number, to: number, at: number) => {
    if (!paths.has(gem)) paths.set(gem, [{ at, cell: from }]);
    paths.get(gem)!.push({ at: at + 1, cell: to });
    if (from >= 0 && f.gems[from] === gem) f.gems[from] = undefined;
    f.gems[to] = gem;
  };
  /** Nothing can reach i from straight above. */
  const roofed = (i: number) => {
    let j = next(f, i, -1);
    while (j >= 0 && empty(j)) j = next(f, j, -1);
    return j >= 0 && !loose(f.gems[j]);
  };
  let steps = 0;
  for (let moved = true; moved; steps++) {
    moved = false;
    // Bottom row first, so a whole column moves down together.
    for (let r = N - 1; r >= 0; r--) {
      for (let i = r * N; i < r * N + N; i++) {
        if (!empty(i)) continue;
        const above = next(f, i, -1);
        const gem = above < 0 ? spawn() : f.gems[above];
        if (!loose(gem)) continue;
        move(gem, above < 0 ? i - N : above, i, steps);
        moved = true;
      }
      for (let i = r * N; r && i < r * N + N; i++) {
        if (!empty(i) || !roofed(i)) continue;
        const side = steps % 2 ? 1 : -1;
        const from = [i - N + side, i - N - side].find((j) => row(j) === r - 1 && loose(f.gems[j]));
        if (from === undefined) continue;
        move(f.gems[from]!, from, i, steps);
        moved = true;
      }
    }
  }
  // Pockets that nothing can reach grow their own gems, so a board is never left with gaps.
  for (let i = 0; i < CELLS; i++) {
    if (!empty(i)) continue;
    const gem = spawn();
    f.gems[i] = gem;
    paths.set(gem, [{ at: 0, cell: i }]);
  }
  return { paths, steps: steps - 1 };
}

/** The crowns that reached the bottom of their column. */
export const landed = (f: Field) =>
  f.gems.flatMap((gem, i) => gem?.color === CROWN && next(f, i, 1) < 0 ? [i] : []);

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** What is left to do on the board, besides collecting gems. */
export const chores = (f: Field) => ({
  ice: sum(f.ice),
  crates: sum(f.crates),
  crowns: f.gems.filter((gem) => gem?.color === CROWN).length,
});

// ---------- Saved runs ----------

/** `run` is missing after a lost board: the next run retries that level. */
export interface Save {
  level: number;
  boosters: number[];
  run?: {
    score: number;
    streak: number;
    moves: number;
    movesLeft: number;
    timeLeft: number;
    /** Matches that still earn a power gem, and seconds of double points left. */
    cascade: number;
    fever: number;
    field: Field;
    collect: Collect[];
  };
}

const list = (value: unknown, length: number, test: (v: never) => boolean) =>
  Array.isArray(value) && value.length === length && (value as never[]).every(test);
const POWERS: readonly unknown[] = ["row", "column", "bomb", "prism", "lightning", "seeker", "time"];
/** No real run comes near this. Past 2^53 a counter could no longer grow by 1. */
const MOST = 1e9;
const count = (v: number) => Number.isInteger(v) && v >= 0 && v <= MOST;

/** A field that a run on this level could have left behind. */
function sound(f: Field, level: number, colors: number) {
  const { open, crates, ice } = shapeOf(level);
  return list(f.open, CELLS, () => true) && f.open.every((on, i) => on === open[i]) &&
    list(f.ice, CELLS, count) && f.ice.every((n, i) => n <= ice[i]) &&
    list(f.crates, CELLS, count) && f.crates.every((n, i) => n <= crates[i]) &&
    list(f.gems, CELLS, () => true) && f.gems.every((gem, i) => open[i] && !f.crates[i]
      ? !!gem && Number.isInteger(gem.color) && gem.color >= CROWN && gem.color < colors && (gem.color !== PRISM || gem.power === "prism") &&
        (gem.power === undefined || POWERS.includes(gem.power))
      : !gem);
}

/** The saved run, or nothing if any part of it is damaged. */
function parseRun(run: Save["run"], level: number, colors: number): Save["run"] {
  const asked = layoutOf(level).collect;
  try {
    if (!run || ![run.score, run.streak, run.moves, run.movesLeft, run.cascade].every(count) ||
      ![run.timeLeft, run.fever].every((v) => Number.isFinite(v) && v >= 0 && v <= MOST) || !sound(run.field, level, colors) ||
      !list(run.collect, asked.length, (c: Collect) => count(c.color) && c.color < colors && count(c.left)) ||
      !run.collect.every((c, i) => c.left <= asked[i] + EXTRA)) return;
    // JSON writes an empty cell as null.
    return { ...run, field: { ...run.field, gems: run.field.gems.map((gem) => gem ?? undefined) } };
  } catch {
    // A part that is missing altogether, such as a null field.
    return;
  }
}

/**
 * Reads a save back. A damaged run is dropped; its level and boosters stay.
 * `palette` tells how many colors a level has: a goal in any other color could never be met.
 */
export function parseSave(json: string | null, palette: (level: number) => number): Save | undefined {
  try {
    const save = JSON.parse(json ?? "null") as Save | null;
    if (!save || !count(save.level) || !save.level || !list(save.boosters, 4, count)) return;
    const { level, boosters } = save;
    const run = parseRun(save.run, level, palette(level));
    return run ? { level, boosters, run } : { level, boosters };
  } catch {
    return;
  }
}
