import type { Difficulty, GameMeta, StartGame } from "../types";
import { dailyRandom } from "../../components/daily";
import { C, Fx, TAU, accent, backdrop, ball, bar, bomb, glow, hit, hud, panel, pill, reducedMotion, rrect, shade, star, text, tray, type Rect, type Theme } from "../kit";

/** Levels in the adventure: 20 worlds of 50. */
export const LEVELS = 1000;
const PER_WORLD = 50;

export const meta: GameMeta = {
  modes: [
    { id: "levels", name: "Levels", desc: `${LEVELS.toLocaleString("en-US")} levels in ${LEVELS / PER_WORLD} worlds. Picks up where you left off.` },
    { id: "endless", name: "Endless", desc: "A new row every few shots, faster and faster. Stay above the line." },
  ],
  howTo: [
    "Drag to aim and let go to shoot. Match 3 or more to pop them; whatever hangs below falls. Clear the level before your bubbles run out.",
    "Two-tone bubbles match either color. Stones never match, so drop them. Ice melts when something pops beside it.",
    "Tap the small bubble to swap. Pops charge your boosters: bomb, lightning, rainbow and rocket.",
  ],
  keys: ["Move the mouse to aim, click to shoot", "← → aim, Space shoot, ↓ swap", "1–4 boosters, M level map, Enter gives up when out of bubbles"],
};

// ---------- Board and rules (pure) ----------

/** The board is 11 bubbles wide; every other row is shifted half a bubble and holds 10. */
const COLS = 11;
const WIDTH = 360;
const R = WIDTH / COLS / 2;
const ROW = R * Math.sqrt(3);
/** Rows a level shows at once; taller boards scroll. An endless board is lost below row 12. */
const ROWS_SEEN = 11, LAST_ROW = 12;

/** A bubble: two colors of three bits (equal unless two-tone), then what kind it is, then ice. */
const EMPTY = -1, KIND = 7 << 6, STONE = 1 << 6, CHICK = 2 << 6, BLAST = 3 << 6, ICE = 1 << 9;
const one = (color: number) => color | (color << 3);
const two = (a: number, b: number) => a | (b << 3);
const colored = (cell: number) => cell >= 0 && (cell & KIND) !== STONE && (cell & KIND) !== CHICK;
const matches = (cell: number, color: number) =>
  colored(cell) && !(cell & ICE) && ((cell & 7) === color || ((cell >> 3) & 7) === color);

export interface Board {
  /** Row by row from the ceiling, COLS a row. */
  cells: number[];
  /** 1 when the top row is a shifted one. */
  odd: number;
}

/** What can be shot: a color 0-5, or a booster. */
export const RAINBOW = 6, BOMB = 7, BOLT = 8, ROCKET = 9;

const shifted = (b: Board, row: number) => (row + b.odd) & 1;
const at = (b: Board, i: number) => {
  const row = Math.floor(i / COLS);
  return { x: R * (1 + 2 * (i % COLS) + shifted(b, row)), y: R + row * ROW };
};

/** Neighbors of each cell, for either parity of the top row, looked up once. */
const near: number[][][] = [[], []];

function around(b: Board, i: number) {
  const known = near[b.odd][i];
  if (known) return known;
  const row = Math.floor(i / COLS), col = i % COLS, s = shifted(b, row), out: number[] = near[b.odd][i] = [];
  const add = (r: number, c: number) => {
    if (r >= 0 && c >= 0 && c < COLS - shifted(b, r)) out.push(r * COLS + c);
  };
  add(row, col - 1);
  add(row, col + 1);
  for (const r of [row - 1, row + 1]) {
    add(r, col + s - 1);
    add(r, col + s);
  }
  return out;
}

const filled = (b: Board, i: number) => b.cells[i] >= 0;

/** Everything reached from `from` through neighbors that pass `test`. */
function flood(b: Board, from: number[], test: (i: number) => boolean) {
  const seen = new Uint8Array(b.cells.length + 2 * COLS), out = from.slice();
  for (const i of from) seen[i] = 1;
  for (const i of out) {
    for (const j of around(b, i)) {
      if (seen[j] || !test(j)) continue;
      seen[j] = 1;
      out.push(j);
    }
  }
  return out;
}

/** Bubbles that no longer hang from the ceiling. */
function floating(b: Board) {
  const held = new Uint8Array(b.cells.length), out: number[] = [];
  const top = Array.from({ length: COLS }, (_, i) => i).filter((i) => filled(b, i));
  for (const i of flood(b, top, (j) => b.cells[j] >= 0)) held[i] = 1;
  for (let i = 0; i < held.length; i++) if (b.cells[i] >= 0 && !held[i]) out.push(i);
  return out;
}

interface Spot { i: number; x: number; y: number }
const skins = new WeakMap<Board, { shell: Spot[]; open: Spot[] }>();

/**
 * What a ball can touch and where it can settle. A bubble with six neighbors is
 * out of reach behind them. Boards never change in place, so each is read once.
 */
function skin(b: Board) {
  let known = skins.get(b);
  if (!known) {
    skins.set(b, known = { shell: [], open: [] });
    const rows = Math.ceil(b.cells.length / COLS) + 1;
    for (let i = 0; i < rows * COLS; i++) {
      if (i % COLS >= COLS - shifted(b, Math.floor(i / COLS))) continue;
      const beside = around(b, i).filter((j) => filled(b, j)).length;
      if (filled(b, i) ? beside < 6 : beside || i < COLS) (filled(b, i) ? known.shell : known.open).push({ i, ...at(b, i) });
    }
  }
  return known;
}

export interface Flight {
  /** Corners of the path, from the launcher to where the ball stops. */
  path: { x: number; y: number }[];
  /** The cell it settles in. */
  cell: number;
}

/** Bubbles squeeze through gaps a little narrower than they are. */
const REACH = R * 1.74;

/** Follows a shot from x, y at `angle` (0 is straight up), off the walls, until it touches a bubble or the ceiling. */
export function trace(b: Board, x: number, y: number, angle: number): Flight {
  let dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const path = [{ x, y }], { shell, open } = skin(b);
  for (;;) {
    let far = (y - R) / -dy, wall = false;
    const side = dx > 0 ? (WIDTH - R - x) / dx : dx < 0 ? (R - x) / dx : Infinity;
    if (side < far) [far, wall] = [Math.max(0, side), true];
    for (const p of shell) {
      const fx = p.x - x, fy = p.y - y, along = fx * dx + fy * dy;
      const inside = REACH * REACH - (fx * fx + fy * fy - along * along);
      if (along <= 0 || inside <= 0) continue;
      const t = Math.max(0, along - Math.sqrt(inside));
      if (t < far) [far, wall] = [t, false];
    }
    x += dx * far;
    y += dy * far;
    path.push({ x, y });
    if (!wall) break;
    dx = -dx;
  }
  let cell = 0, best = Infinity;
  for (const p of open) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < best) [cell, best] = [p.i, d];
  }
  return { path, cell };
}

/** A rocket's straight way out, and every bubble it goes through, nearest first. */
export function pierce(b: Board, x: number, y: number, angle: number) {
  const dx = Math.sin(angle), dy = -Math.cos(angle);
  const far = Math.min((y + R * 2) / -dy, dx ? ((dx > 0 ? WIDTH + R * 2 : -R * 2) - x) / dx : Infinity);
  const on = b.cells.flatMap((cell, i) => {
    const p = at(b, i), along = (p.x - x) * dx + (p.y - y) * dy;
    const off = Math.abs((p.x - x) * dy - (p.y - y) * dx);
    return cell >= 0 && along > 0 && along < far + R && off < R * 1.5 ? [{ i, along }] : [];
  });
  return {
    path: [{ x, y }, { x: x + dx * far, y: y + dy * far }],
    cells: on.sort((p, q) => p.along - q.along).map((o) => o.i),
  };
}

export interface Outcome {
  board: Board;
  /** Cells that burst, in order. */
  popped: number[];
  /** Cells that fell because nothing held them. */
  dropped: number[];
  /** Ice that melted. */
  thawed: number[];
}

/** Bursts `first`, sets off blast bubbles, melts ice next to a pop and drops what is left hanging. */
export function burst(b: Board, first: number[]): Outcome {
  const gone = new Set(first);
  for (const i of gone) {
    if ((b.cells[i] & KIND) === BLAST) for (const j of around(b, i)) if (filled(b, j)) gone.add(j);
  }
  const next = { cells: b.cells.slice(), odd: b.odd };
  const thawed: number[] = [];
  for (const i of gone) next.cells[i] = EMPTY;
  for (const i of gone) {
    for (const j of around(b, i)) {
      if (filled(next, j) && next.cells[j] & ICE) {
        next.cells[j] &= ~ICE;
        thawed.push(j);
      }
    }
  }
  const dropped = floating(next);
  for (const i of dropped) next.cells[i] = EMPTY;
  let rows = Math.ceil(next.cells.length / COLS);
  while (rows && next.cells.slice((rows - 1) * COLS).every((cell) => cell < 0)) next.cells.length = --rows * COLS;
  return { board: next, popped: [...gone], dropped, thawed: thawed.filter((i) => !dropped.includes(i)) };
}

/** What happens when `shot` settles in the empty cell `cell`. */
export function settle(b: Board, cell: number, shot: number): Outcome {
  if (shot === BOMB) {
    const near = [cell, ...around(b, cell)];
    const wide = new Set(near.flatMap((i) => [i, ...around(b, i)]));
    return burst(b, [...wide].filter((i) => filled(b, i)));
  }
  if (shot === BOLT) {
    const row = Math.floor(cell / COLS);
    return burst(b, b.cells.flatMap((c, i) => (c >= 0 && [row, row - 1].includes(Math.floor(i / COLS)) ? [i] : [])));
  }
  if (shot === RAINBOW) {
    const hues = around(b, cell).flatMap((i) => {
      const c = b.cells[i];
      return filled(b, i) && colored(c) && !(c & ICE) ? [c & 7, (c >> 3) & 7] : [];
    });
    const groups = [...new Set(hues)].flatMap((hue) => flood(b, [cell], (i) => matches(b.cells[i], hue)));
    return burst(b, [...new Set(groups)].filter((i) => i !== cell));
  }
  const cells = b.cells.slice();
  while (cells.length <= cell) cells.push(EMPTY);
  cells[cell] = one(shot);
  const next = { cells, odd: b.odd };
  const group = flood(next, [cell], (i) => matches(cells[i], shot));
  return group.length >= 3 ? burst(next, group) : { board: next, popped: [], dropped: [], thawed: [] };
}

export const count = (b: Board, test: (cell: number) => boolean) => b.cells.filter((cell) => cell >= 0 && test(cell)).length;
const isChick = (cell: number) => (cell & KIND) === CHICK;

/** A color worth shooting: one that shows on the underside of the board. */
export function pickColor(b: Board, rng: () => number, colors: number) {
  const open = b.cells.flatMap((cell, i) => {
    if (!colored(cell)) return [];
    const row = Math.floor(i / COLS);
    return around(b, i).some((j) => Math.floor(j / COLS) >= row && !filled(b, j)) ? [cell & 7, (cell >> 3) & 7] : [];
  });
  return open.length ? open[Math.floor(rng() * open.length)] : Math.floor(rng() * colors);
}

const onBoard = (b: Board, color: number) => b.cells.some((cell) => colored(cell) && ((cell & 7) === color || ((cell >> 3) & 7) === color));

// ---------- Levels (pure) ----------

export interface Level {
  board: Board;
  colors: number;
  /** Bubbles that `rehearse` needed: the budget is measured from it. */
  par: number;
  /** Free every chick, instead of clearing the board. */
  rescue: boolean;
}

/** The levels that bring something new, and what the player hears about it. */
const NEW: Record<number, [string, string]> = {
  1: ["LEVEL 1", "Pop every bubble"],
  5: ["CHICK RESCUE", "Pop what holds the chicks up"],
  7: ["STONES", "They never match: drop them"],
  11: ["BLAST BUBBLES", "Pop one and its neighbors go too"],
  16: ["TWO-TONE", "They match either color"],
  26: ["ICE", "Pop something beside it to melt it"],
};

/** Outlines a board can have: whether there is a bubble at u (-1 to 1 across) and v (0 to 1 down). `k` and `m` vary them. */
type Outline = (u: number, v: number, row: number, k: number, m: number) => boolean;
const OUTLINES: Outline[] = [
  () => true,
  (u, v) => Math.abs(u) <= 1.05 - v * 0.8,
  (u, v, _, k, m) => v <= 0.62 + 0.38 * Math.cos(u * Math.PI * (k + 1) + m * Math.PI),
  (u, _, row, k) => row < 2 || Math.cos(u * Math.PI * (k + 1)) > -0.3,
  (u, v, _, k, m) => Math.sin((u + 1) * Math.PI * (k + 1)) * Math.sin(v * Math.PI * (m + 2)) < 0.45,
  (u, v, row, k) => row < 2 || Math.abs(u) > 0.2 + v * 0.15 * k,
  (u, v, row) => !row || Math.abs(v - Math.abs(u)) < 0.42,
  (u, _, row, k, m) => row % (k + 3) !== k + 2 || (m ? Math.abs(u) > 0.55 : Math.abs(u) < 0.45),
  (u, v) => Math.abs(u) <= 0.4 + 0.65 * Math.abs(2 * v - 1),
  (u, v, row) => !row || Math.abs(u) + Math.abs(2 * v - 1) <= 1.2,
  (u, v, row, k) => !row || Math.abs(Math.hypot(u, (v - 0.5) * 2) - 0.75) < 0.34 || Math.hypot(u, v - 0.5) < 0.12 * k,
  (u, v, row, k) => row < 2 || Math.sin((u * 2 + v * (k + 2)) * Math.PI) > -0.45,
];

/** Which band of color a spot belongs to. Bands repeat over the palette. */
type Pattern = (u: number, row: number, k: number) => number;
const PATTERNS: Pattern[] = [
  (u, row, k) => (u * 5 + row * (k - 0.5) + 40) / 2,
  (_, row, k) => row / (1 + (k & 1)),
  (u, row, k) => Math.hypot(u * 5.5, (row - 4) * 0.87) / (1.3 + k * 0.4),
  (u, row, k) => (Math.abs(u * 5) + (k & 1 ? row : 40 - row)) / 1.7,
  (u, _, k) => (u + 1) * (2 + k),
  (u, row) => Math.floor((u + 1) * 2.2) + Math.floor(row / 2) * 2,
];

/** One try at a board for level `level`. */
function draft(level: number, rng: () => number): Omit<Level, "par"> {
  const int = (n: number) => Math.floor(rng() * n);
  const grown = 1 - Math.exp(-level / 90), boss = level % 10 === 0, rescue = level % 5 === 0;
  const colors = level < 3 ? 3 : level < 18 ? 4 : level < 70 ? 4 + int(2) : 4 + int(3);
  const rows = Math.round(level < 4 ? 4 + level : 7 + grown * 9 + rng() * 3 + (boss ? 2 : 0));
  const outline = OUTLINES[level === 1 ? 0 : int(OUTLINES.length)], k = int(3), m = int(2);
  const pattern = PATTERNS[int(PATTERNS.length)], wave = int(3);
  const free = rng() < 0.35, mirrored = rng() < 0.7;
  // Stray colors break up the bands: more of them later on.
  const stray = free ? 1 : 0.1 + grown * 0.22 + rng() * 0.1;
  const palette = [0, 1, 2, 3, 4, 5].map((color) => ({ color, key: rng() })).sort((a, b) => a.key - b.key).map((p) => p.color).slice(0, colors);

  const b: Board = { cells: new Array<number>(rows * COLS).fill(EMPTY), odd: 0 };
  for (let row = 0; row < rows; row++) {
    const wide = COLS - shifted(b, row);
    for (let col = 0; col < wide; col++) {
      const i = row * COLS + col, twin = row * COLS + wide - 1 - col;
      if (mirrored && twin < i) {
        b.cells[i] = b.cells[twin];
        continue;
      }
      const u = (at(b, i).x * 2) / WIDTH - 1;
      let color = palette[Math.floor(pattern(u, row, wave)) % colors];
      if (rng() < stray) {
        const kin = around(b, i).filter((j) => j < i && filled(b, j));
        color = kin.length && rng() < 0.6 ? b.cells[kin[int(kin.length)]] & 7 : palette[int(colors)];
      }
      b.cells[i] = outline(u, row / (rows - 1), row, k, m) ? one(color) : EMPTY;
    }
  }
  if (!b.cells.slice(0, COLS).some((cell) => cell >= 0)) for (let i = 0; i < COLS; i++) b.cells[i] = one(palette[(i >> 1) % colors]);
  for (const i of floating(b)) b.cells[i] = EMPTY;

  /** Turns `n` plain bubbles below the second row into something else. */
  const sprinkle = (n: number, change: (cell: number) => number, below = 2) => {
    const plain = b.cells.flatMap((cell, i) => (i >= below * COLS && cell >= 0 && cell < 64 && (cell & 7) === cell >> 3 ? [i] : []));
    while (n-- > 0 && plain.length) {
      const [i] = plain.splice(int(plain.length), 1);
      b.cells[i] = change(b.cells[i]);
    }
  };
  const size = count(b, () => true);
  /** How many of a feature: always some on the level that introduces it, on half of the others after it. */
  const some = (from: number, share: number) =>
    level === from ? Math.ceil(size * share) : level > from && rng() < 0.55 ? Math.ceil(size * share * (0.4 + rng() * (0.6 + grown))) : 0;
  if (rescue) sprinkle(3 + int(2) + Math.round(grown * 3), () => CHICK);
  sprinkle(some(7, 0.06), () => STONE);
  sprinkle(some(11, 0.05), (cell) => cell | BLAST);
  sprinkle(some(16, 0.1), (cell) => two(cell & 7, palette[(palette.indexOf(cell & 7) + 1 + int(colors - 1)) % colors]));
  sprinkle(some(26, 0.09), (cell) => cell | ICE);
  return { board: b, colors, rescue };
}

/** Whether a level is over: every chick free, or nothing left. */
export const cleared = (b: Board, rescue: boolean) => !b.cells.some(rescue ? isChick : (cell) => cell >= 0);

/** The largest share of the board that popping one group takes down. */
function weakest(b: Board, rescue: boolean) {
  const seen = new Set<number>(), test = rescue ? isChick : () => true, all = count(b, test);
  let worst = 0;
  b.cells.forEach((cell, i) => {
    if (seen.has(i) || !colored(cell)) return;
    const group = flood(b, [i], (j) => colored(b.cells[j]) && (b.cells[j] & 7) === (cell & 7));
    for (const j of group) seen.add(j);
    worst = Math.max(worst, 1 - count(burst(b, group).board, test) / all);
  });
  return worst;
}

const ANGLES = Array.from({ length: 65 }, (_, i) => (i - 32) * 0.04);

/** Plays a level without boosters, always taking the best shot in sight. Returns the shots it took, or null after `most`. Pauses after each shot. */
export function* rehearse({ board, colors, rescue }: Omit<Level, "par">, rng: () => number, most = 90): Generator<void, number | null> {
  let b = board, hand = [pickColor(b, rng, colors), pickColor(b, rng, colors)];
  for (let shot = 1; shot <= most; shot++) {
    const y = Math.max(b.cells.length / COLS, ROWS_SEEN) * ROW + 100, tried = new Set<number>();
    const chicks = count(b, isChick);
    let best = -Infinity, next = b, used = 0;
    for (const angle of ANGLES) {
      const { cell } = trace(b, WIDTH / 2, y, angle);
      if (tried.has(cell)) continue;
      tried.add(cell);
      hand.forEach((color, h) => {
        const out = settle(b, cell, color);
        const kin = around(b, cell).some((j) => matches(b.cells[j], color)) ? 2 : 0;
        const worth = out.popped.length
          ? out.popped.length + out.dropped.length * 1.5 + out.thawed.length + (rescue ? (chicks - count(out.board, isChick)) * 12 : 0)
          : kin - 4 - cell / COLS / 10;
        if (worth > best) [best, next, used] = [worth, out.board, h];
      });
    }
    b = next;
    if (cleared(b, rescue)) return shot;
    hand = [hand[1 - used], pickColor(b, rng, colors)].map((color) => (onBoard(b, color) ? color : pickColor(b, rng, colors)));
    yield;
  }
  return null;
}

/**
 * Builds level `level`: the draft whose length is nearest to what the level
 * should take, among those that one lucky shot does not end. The same level and
 * random stream always give the same board. It is a lot of work for one frame, so
 * it pauses often: take it a few steps at a time.
 */
export function* construct(level: number, rng: () => number): Generator<void, Level> {
  const aim = level < 4 ? 5 + level : (10 + 16 * (1 - Math.exp(-level / 120))) * (level % 10 === 0 ? 1.3 : 0.85 + rng() * 0.3);
  let best: Level | undefined, miss = Infinity;
  for (let tries = 0, played = 0; !best || (tries < 60 && played < 5 && miss > 0.2); tries++) {
    if (tries > 200) return { ...draft(level, rng), par: 60 };
    const made = draft(level, rng);
    yield;
    if (tries < 50 && weakest(made.board, made.rescue) > 0.34) continue;
    played++;
    const par = yield* rehearse(made, rng);
    if (par && Math.abs(par / aim - 1) < miss) [best, miss] = [{ ...made, par }, Math.abs(par / aim - 1)];
  }
  return best;
}

/** Bubbles to shoot: what the rehearsal took, and room for mistakes. */
export const budget = (par: number, difficulty: Difficulty) =>
  Math.ceil(par * { easy: 1.9, normal: 1.5, hard: 1.15 }[difficulty]) + 3;

/** Stars for a win with `left` of `budget` bubbles unspent. */
export const starsFor = (left: number, all: number) => (left >= all * 0.35 ? 3 : left >= all * 0.15 ? 2 : 1);

/** The next row of an endless run. */
export function endlessRow(wide: number, colors: number, rows: number, rng: () => number) {
  let last = Math.floor(rng() * colors);
  return Array.from({ length: COLS }, (_, col) => {
    if (col >= wide) return EMPTY;
    if (rng() > 0.5) last = Math.floor(rng() * colors);
    const luck = rng();
    if (rows > 12 && luck < 0.04) return STONE;
    if (luck < 0.08) return one(last) | BLAST;
    if (rows > 20 && luck < 0.16) return two(last, Math.floor(rng() * colors));
    return one(last);
  });
}


// ---------- Progress ----------

/** Every difficulty is its own climb. */
const saveKey = (difficulty: Difficulty) => `arcade:bubbles:stars:${difficulty}`;

/**
 * The level last open per difficulty, for as long as the player stays on the
 * game's page (the element that holds its canvases), so that Restart and Play
 * again return to it. A new visit starts at the first unfinished level.
 */
const places = new WeakMap<Element, Partial<Record<Difficulty, number>>>();

/** Stars won per level, as digits: its length is how many levels are done. */
function readStars(difficulty: Difficulty) {
  try {
    const saved = localStorage.getItem(saveKey(difficulty)) ?? "";
    return /^[1-3]*$/.test(saved) ? saved.slice(0, LEVELS) : "";
  } catch {
    return "";
  }
}

function saveStars(difficulty: Difficulty, stars: string) {
  try {
    localStorage.setItem(saveKey(difficulty), stars);
  } catch {}
}

// ---------- Pictures ----------

const COLORS = ["#ff4259", "#ffc928", "#3f7dff", "#2fce7f", "#b660ff", "#ff8a2e"];
const ROCK = "#7d84a6";

const WORLDS: [string, Theme][] = [
  ["Soda Springs", { a: "#4cc9ff", b: "#4f6bff" }], ["Jelly Lagoon", { a: "#2fe0b5", b: "#1f8fe0" }],
  ["Gumball Grove", { a: "#8fe04a", b: "#22a86b" }], ["Mango Moon", { a: "#ffc04a", b: "#ff7a3c" }],
  ["Candyfloss Cliffs", { a: "#ff8fd0", b: "#a86bff" }], ["Frostbite Bay", { a: "#a5ecff", b: "#4a90ff" }],
  ["Lava Lounge", { a: "#ff6a3c", b: "#e0285a" }], ["Neon Nebula", { a: "#c05bff", b: "#3d5bff" }],
  ["Pickle Planet", { a: "#c5e83c", b: "#3f9e3a" }], ["Thunder Tub", { a: "#ffe04a", b: "#5a6bff" }],
  ["Pearl Reef", { a: "#ffd0dc", b: "#5ac8d8" }], ["Rubber Duck River", { a: "#ffdf3c", b: "#2fa8ff" }],
  ["Disco Dunes", { a: "#ffa05a", b: "#d84ab8" }], ["Cosmic Carwash", { a: "#5af0e0", b: "#7a4aff" }],
  ["Bubblegum Badlands", { a: "#ff6fae", b: "#ff9a5a" }], ["Sherbet Summit", { a: "#ffb08a", b: "#8ae0c0" }],
  ["Fizz Falls", { a: "#6ae0ff", b: "#2fc08a" }], ["Marble Mesa", { a: "#e0a878", b: "#8a5ae0" }],
  ["Midnight Lather", { a: "#7a8aff", b: "#3a2aa8" }], ["The Big Rinse", { a: "#ffd84d", b: "#ff4f8a" }],
];

/** A button's tap area: about 44 pixels tall even on the smallest phones. */
const touchable = ({ x, y, w, h }: Rect): Rect => {
  const more = Math.max(0, 50 - h) / 2;
  return { x: x - 4, y: y - more, w: w + 8, h: h + more * 2 };
};

const PRAISE = ["", "", "Nice!", "Sweet!", "Awesome!", "Bubbletastic!"];

const BOOSTERS = [
  { shot: BOMB, icon: "💣", label: "Bomb", color: "#ff6b7d" },
  { shot: BOLT, icon: "⚡", label: "Lightning", color: "#ffd84d" },
  { shot: RAINBOW, icon: "🌈", label: "Rainbow", color: "#c77bff" },
  { shot: ROCKET, icon: "🚀", label: "Rocket", color: "#5ad8ff" },
];
/** Pops that charge the next booster. */
const CHARGE = 45;

/** The wavy half of a two-tone bubble, right side. */
function wave(c: CanvasRenderingContext2D, r: number) {
  c.beginPath();
  c.moveTo(r * 0.3, -r * 1.1);
  c.bezierCurveTo(r * 0.55, -r * 0.2, -r * 0.55, r * 0.1, -r * 0.2, r * 1.1);
  c.lineTo(r * 1.2, r * 1.1);
  c.lineTo(r * 1.2, -r * 1.1);
  c.closePath();
}

function chick(c: CanvasRenderingContext2D, r: number) {
  ball(c, 0, 0, r, "#8fd8ff");
  ball(c, 0, r * 0.12, r * 0.68, "#ffdd4a");
  c.fillStyle = "#2a1d3a";
  for (const side of [-1, 1]) {
    c.beginPath();
    c.arc(side * r * 0.25, 0, r * 0.1, 0, TAU);
    c.fill();
  }
  c.fillStyle = "#ff8a2e";
  c.beginPath();
  c.moveTo(-r * 0.16, r * 0.16);
  c.lineTo(r * 0.16, r * 0.16);
  c.lineTo(0, r * 0.4);
  c.fill();
  c.lineWidth = r * 0.09;
  c.strokeStyle = "#ffffffb0";
  c.beginPath();
  c.arc(0, 0, r * 0.94, 0, TAU);
  c.stroke();
}

/** Each color's own sign, so that no pair is told apart by hue alone. */
function mark(c: CanvasRenderingContext2D, color: number, x: number, y: number, r: number, ink = shade(COLORS[color], [0, 2, 4].includes(color) ? 0.75 : -0.6)) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.beginPath();
  if (color === 0) c.moveTo(0, -0.95), c.lineTo(0.95, 0.75), c.lineTo(-0.95, 0.75), c.closePath();
  else if (color === 1) c.arc(0, 0, 0.8, 0, TAU);
  else if (color === 2) c.rect(-0.75, -0.75, 1.5, 1.5);
  else if (color === 3) c.moveTo(-1, 0), c.lineTo(1, 0), c.moveTo(0, -1), c.lineTo(0, 1);
  else if (color === 4) c.moveTo(-0.8, -0.8), c.lineTo(0.8, 0.8), c.moveTo(0.8, -0.8), c.lineTo(-0.8, 0.8);
  else c.moveTo(-0.9, -0.45), c.lineTo(0.9, -0.45), c.moveTo(-0.9, 0.45), c.lineTo(0.9, 0.45);
  c.lineWidth = 0.42;
  c.lineCap = c.lineJoin = "round";
  c.strokeStyle = ink;
  c.stroke();
  c.restore();
}

/** Paints a bubble around 0, 0. */
function paintBubble(c: CanvasRenderingContext2D, cell: number, r: number) {
  const kind = cell & KIND, a = COLORS[cell & 7], b = COLORS[(cell >> 3) & 7];
  if (kind === CHICK) return chick(c, r);
  if (kind === STONE) {
    ball(c, 0, 0, r, ROCK);
    c.fillStyle = shade(ROCK, -0.45);
    for (const [x, y, s] of [[0.35, 0.1, 0.17], [-0.2, 0.42, 0.13], [-0.5, 0, 0.09], [0.22, 0.6, 0.08]]) {
      c.beginPath();
      c.arc(x * r, y * r, s * r, 0, TAU);
      c.fill();
    }
    return;
  }
  ball(c, 0, 0, r, a);
  if (a !== b) {
    c.save();
    wave(c, r);
    c.clip();
    ball(c, 0, 0, r, b);
    c.restore();
  }
  if (kind === BLAST) {
    star(c, 0, 0, r * 0.85);
    c.fillStyle = "#fff6d8";
    c.fill();
  }
  if (cell & ICE) {
    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.fillStyle = "#d8f4ff8c";
    c.fill();
    c.lineWidth = r * 0.14;
    c.strokeStyle = "#f2fcff";
    c.beginPath();
    c.arc(0, 0, r * 0.92, 0, TAU);
    c.stroke();
    c.lineWidth = r * 0.09;
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const x = Math.cos((i * TAU) / 6), y = Math.sin((i * TAU) / 6);
      c.moveTo(x * r * 0.56, y * r * 0.56);
      c.lineTo(x * r * 0.85, y * r * 0.85);
      c.moveTo(x * r * 0.7 - y * r * 0.16, y * r * 0.7 + x * r * 0.16);
      c.lineTo(x * r * 0.7 + y * r * 0.16, y * r * 0.7 - x * r * 0.16);
    }
    c.stroke();
  }
  const ink = kind === BLAST || cell & ICE ? "#2a1d3a" : undefined;
  if (a === b) mark(c, cell & 7, 0, r * 0.06, r * (kind === BLAST ? 0.24 : 0.3), ink);
  else {
    mark(c, cell & 7, -r * 0.46, r * 0.14, r * 0.2, ink);
    mark(c, (cell >> 3) & 7, r * 0.44, r * 0.06, r * 0.2, ink);
  }
}

/** Paints a ball that can be shot around 0, 0: a color, or a booster. */
function paintShot(c: CanvasRenderingContext2D, shot: number, r: number, t: number, angle: number) {
  if (shot < RAINBOW) {
    ball(c, 0, 0, r, COLORS[shot]);
    return mark(c, shot, 0, r * 0.06, r * 0.3);
  }
  if (shot === BOMB) return bomb(c, 0, 0, r * 0.9, t);
  if (shot === RAINBOW) {
    COLORS.forEach((color, i) => {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, r, t * 2 + (i * TAU) / 6, t * 2 + ((i + 1) * TAU) / 6);
      c.fillStyle = color;
      c.fill();
    });
    c.fillStyle = "#ffffff9c";
    c.beginPath();
    c.ellipse(-r * 0.34, -r * 0.5, r * 0.3, r * 0.17, -0.5, 0, TAU);
    c.fill();
    return;
  }
  if (shot === BOLT) {
    glow(c, 0, 0, r * 1.8, "#7db4ff", 0.5 + 0.2 * Math.sin(t * 14));
    ball(c, 0, 0, r, "#5a74ff");
    c.beginPath();
    for (const [x, y] of [[0.15, -0.75], [-0.45, 0.12], [-0.05, 0.12], [-0.15, 0.75], [0.45, -0.15], [0.05, -0.15]]) c.lineTo(x * r, y * r);
    c.closePath();
    c.fillStyle = "#fff3b0";
    c.fill();
    return;
  }
  c.save();
  c.rotate(angle);
  c.beginPath();
  c.moveTo(-r * 0.28, r * 0.75);
  c.lineTo(0, r * (1.25 + 0.25 * Math.sin(t * 30)));
  c.lineTo(r * 0.28, r * 0.75);
  c.fillStyle = "#ffb03c";
  c.fill();
  c.beginPath();
  c.moveTo(-r * 0.75, r * 0.85);
  c.lineTo(0, 0);
  c.lineTo(r * 0.75, r * 0.85);
  c.fillStyle = "#ff4259";
  c.fill();
  ball(c, 0, 0, r * 0.5, "#e8eeff", r);
  ball(c, 0, -r * 0.2, r * 0.22, "#3f7dff");
  c.restore();
}

// ---------- Game ----------

/** A bubble that has left the board and is still in the picture. */
interface Leaving { cell: number; x: number; y: number; vx: number; vy: number; wait: number; falls: boolean }
interface Flying { shot: number; path: { x: number; y: number }[]; cell: number; hits: number[]; gone: number; leg: number }

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, daily, random, skin }) => {
  const endless = mode === "endless";
  // The picture is 360 wide and at least 560 tall; taller screens get more sky.
  const scale = Math.min(w / WIDTH, h / 560), H = h / scale, left = (w - WIDTH * scale) / 2;
  const TOP = 56, TRAY = H - 60, LX = WIDTH / 2, LY = TRAY - 42, NEXT = { x: LX + 56, y: LY + 6 };
  const LINE = TOP + 2 * R + (LAST_ROW - 1) * ROW + 4;
  const fx = new Fx(), still = reducedMotion();

  // Bubbles are painted once each, then stamped.
  const stamps = new Map<number, HTMLCanvasElement>();
  const density = (canvas.width / w) * scale, SIDE = 2 * R + 4;
  function bubble(cell: number, x: number, y: number, size = 1) {
    let stamp = stamps.get(cell);
    if (!stamp) {
      stamps.set(cell, stamp = document.createElement("canvas"));
      stamp.width = stamp.height = Math.ceil(SIDE * density);
      const s = stamp.getContext("2d")!;
      s.scale(stamp.width / SIDE, stamp.width / SIDE);
      s.translate(SIDE / 2, SIDE / 2);
      paintBubble(s, cell, R - 0.4);
    }
    c.drawImage(stamp, x - (SIDE / 2) * size, y - (SIDE / 2) * size, SIDE * size, SIDE * size);
  }

  let stars = daily ? "" : readStars(difficulty);
  const page = canvas.parentElement;
  const remember = (n: number) => {
    if (page && !daily) places.set(page, { ...places.get(page), [difficulty]: n });
  };
  let level = (!daily && page && places.get(page)?.[difficulty]) || Math.min(stars.length + 1, LEVELS);
  let board: Board = { cells: [], odd: 0 };
  let colors = 4, rescue = false, all = 0, shots = 0, rows = 0, waited = 0;
  let hand = [0, 0], loaded = -1;
  let phase: "load" | "aim" | "fly" | "bonus" | "card" | "lost" = "aim";
  let map = -1; // the open page of the level map
  let score = 0, streak = 0, charge = 0, earned = 0, levelScore = 0;
  let stock = [1, 0, 1, 0];
  /** What the run has for sure: a level adds to it when it is won and left behind, not when it is replayed or walked out of. */
  let kept = { score, charge, stock };
  /** Levels this run was paid for. Each pays once, so going back to an easy one earns nothing. */
  const paid = new Set<number>();
  let angle = 0, aiming = false, keyTurn = 0, swapT = 0;
  let flying: Flying | null = null, leaving: Leaving[] = [];
  const nudges = new Map<number, { x: number; y: number; t: number }>();
  /** How far the board is scrolled up, and where it is heading. */
  let scroll = 0, goal = 0, hold = 0;
  let age = 0, time = 0, last = performance.now(), frame = 0, ended = false;
  let trayRects: Rect[] = [], cardRects: { rect: Rect; act: () => void }[] = [];
  let guide: { key: string; flight: Flight } | null = null;

  const world = () => (endless || daily ? 0 : Math.floor((level - 1) / PER_WORLD));
  const look = () => (endless || daily ? theme : WORLDS[world()][1]);
  const mult = () => Math.min(5, Math.max(1, streak));
  const setPhase = (p: typeof phase) => { phase = p; age = 0; };
  const nextColor = () => pickColor(board, random, colors);
  const add = (points: number) => {
    levelScore += points;
    if (!paid.has(level)) setScore(score += points);
  };
  const outOfShots = () => !endless && shots === 0 && loaded < 0;
  /** Shots between two new rows of an endless run. Boosters are free. */
  const patience = () => Math.max(2, { easy: 6, normal: 5, hard: 4 }[difficulty] - Math.floor(rows / 12));

  function aimScroll() {
    const tall = Math.ceil(board.cells.length / COLS);
    goal = endless ? 0 : Math.max(0, (tall - ROWS_SEEN) * ROW);
  }

  function deal() {
    colors = Math.min(6, 4 + Math.floor(rows / 18));
    board = { cells: [...endlessRow(COLS - (1 - board.odd), colors, rows, random), ...board.cells], odd: 1 - board.odd };
    rows++;
  }

  /** The level being built, or the last one that was. The next one is built while the win is celebrated. */
  let making: { n: number; steps: Generator<void, Level>; made?: Level } | null = null;

  /** Builds level `n` a little further, and returns it once it is done. */
  function construction(n: number) {
    // A Daily climbs its own ladder of levels, dealt from the day's stream.
    if (making?.n !== n) making = { n, steps: daily ? construct(6 + n * 4, random) : construct(n, dailyRandom(`bubbles:${n}`)) };
    // A fixed number of steps, not a time limit, so that a run plays out the same on every device.
    for (let i = 0; i < 4 && !making.made; i++) {
      const step = making.steps.next();
      if (step.done) making.made = step.value;
    }
    return making.made;
  }

  function open(n: number) {
    if (phase === "card" && n !== level && !paid.has(level)) {
      paid.add(level);
      kept = { score, charge, stock };
    }
    if (score !== kept.score) setScore(kept.score);
    ({ score, charge } = kept);
    stock = kept.stock.slice();
    level = n;
    map = -1;
    leaving = [];
    flying = null;
    guide = null;
    nudges.clear();
    streak = levelScore = waited = 0;
    loaded = -1;
    if (endless) {
      for (let i = 0; i < 6; i++) deal();
      fx.banner("ENDLESS", C.good, "New rows come down as you shoot");
      return begin();
    }
    remember(level);
    board = { cells: [], odd: 0 };
    rescue = false;
    setPhase("load");
    load();
  }

  function load() {
    const made = construction(level);
    if (!made) return;
    ({ board, colors, rescue } = made);
    all = shots = budget(made.par, difficulty);
    const news = daily ? undefined : NEW[level];
    fx.banner(news ? news[0] : `${daily ? "STAGE" : "LEVEL"} ${level}`, rescue ? C.warn : C.ink, news ? news[1] : rescue ? "Free every chick" : "Pop every bubble");
    begin();
  }

  function begin() {
    hand = [nextColor(), nextColor()];
    aimScroll();
    // A tall board shows its top first, then pans down to where the play is.
    scroll = still ? goal : 0;
    hold = goal && !still ? 0.7 : 0;
    setPhase("aim");
  }

  const ready = () => phase === "aim" && map < 0 && Math.abs(scroll - goal) < 0.5;
  const origin = () => ({ x: LX, y: LY - TOP + goal });
  const current = () => (loaded >= 0 ? BOOSTERS[loaded].shot : hand[0]);

  function shoot() {
    if (!ready() || outOfShots()) return;
    const from = origin(), shot = current();
    if (shot === ROCKET) {
      const { path, cells } = pierce(board, from.x, from.y, angle);
      flying = { shot, path, cell: 0, hits: cells, gone: 0, leg: 0 };
    } else {
      const { path, cell } = trace(board, from.x, from.y, angle);
      flying = { shot, path, cell, hits: [], gone: 0, leg: 0 };
    }
    if (loaded >= 0) {
      stock[loaded]--;
      loaded = -1;
    } else {
      if (endless) waited++;
      else shots--;
      hand = [hand[1], shots === 1 && !endless ? hand[1] : nextColor()];
      swapT = 1;
    }
    haptic("tap");
    setPhase("fly");
  }

  function swap() {
    if (phase !== "aim" || map >= 0 || (!endless && shots < 2)) return;
    if (loaded >= 0) loaded = -1;
    else hand = [hand[1], hand[0]];
    swapT = 1;
    haptic("tap");
  }

  function pick(i: number) {
    if (phase !== "aim" || map >= 0 || !stock[i]) return;
    loaded = loaded === i ? -1 : i;
    haptic("tap");
  }

  /** Neighbors of an impact give way for a moment. */
  function bump(cell: number) {
    const from = at(board, cell);
    for (const i of around(board, cell)) {
      if (!filled(board, i)) continue;
      const p = at(board, i), d = Math.hypot(p.x - from.x, p.y - from.y) || 1;
      nudges.set(i, { x: (p.x - from.x) / d, y: (p.y - from.y) / d, t: 0 });
    }
  }

  function arrive({ shot, cell, hits }: Flying) {
    const before = shot < RAINBOW && !filled(board, cell) ? { ...board, cells: board.cells.slice() } : board;
    const out = shot === ROCKET ? burst(board, hits) : settle(board, cell, shot);
    if (before !== board) {
      while (before.cells.length <= cell) before.cells.push(EMPTY);
      before.cells[cell] = one(shot);
    }
    const spot = at(board, cell), bang = shot === ROCKET && hits.length ? at(board, hits[hits.length >> 1]) : spot;
    const chicks = count(board, isChick);
    out.popped.forEach((i, n) => {
      const p = at(before, i);
      leaving.push({ cell: before.cells[i], ...p, vx: 0, vy: 0, wait: shot >= RAINBOW ? Math.hypot(p.x - spot.x, p.y - spot.y) / 1400 : n * 0.028, falls: false });
    });
    for (const i of out.dropped) {
      const p = at(before, i);
      leaving.push({ cell: before.cells[i], ...p, vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 90, wait: 0.08 + Math.random() * 0.12, falls: true });
    }
    for (const i of out.thawed) {
      const p = at(board, i);
      fx.burst(p.x, p.y, "#d8f4ff", 8, 130);
    }
    board = out.board;
    guide = null;
    const freed = chicks - count(board, isChick), took = out.popped.length + out.dropped.length;
    if (took) {
      streak++;
      const points = (out.popped.length * 10 + out.dropped.length * 20 + freed * 100) * mult();
      add(points);
      fx.popup(Math.max(50, Math.min(WIDTH - 50, bang.x)), bang.y - 8, `+${points}`, shot < RAINBOW ? shade(COLORS[shot], 0.35) : C.warn, took >= 8);
      if (freed) fx.popup(LX, goal + 170, freed > 1 ? `${freed} chicks free!` : "Chick free!", C.warn, true);
      else if (out.dropped.length >= 12) fx.popup(LX, goal + 170, "AVALANCHE!", C.info, true);
      else if (streak > 1) fx.popup(LX, goal + 170, `${PRAISE[mult()]} x${mult()}`, C.good, true);
      if (shot === BOMB) fx.impact(spot.x, spot.y, "#ff8a4a", 1.4);
      if (shot === BOLT) {
        fx.flash("#bcd4ff");
        fx.shake(8);
        for (let x = R; x < WIDTH; x += R * 2) fx.burst(x, spot.y, "#fff3b0", 5, 160);
      }
      if (shot === ROCKET || out.dropped.length >= 6) fx.shake(6);
      haptic(took >= 8 || shot >= RAINBOW ? "hit" : "tap");
      gain(out.popped.length + out.dropped.length);
    } else {
      streak = 0;
      if (shot < RAINBOW) bump(cell);
    }
    hand = hand.map((color) => (onBoard(board, color) ? color : nextColor()));
    aimScroll();
    setPhase("aim");
    if (endless) afterEndless();
    else if (cleared(board, rescue)) win();
    else if (shots === 0 && !stock.some(Boolean)) lose("Out of bubbles");
  }

  function gain(bubbles: number) {
    charge += bubbles;
    while (charge >= CHARGE) {
      charge -= CHARGE;
      const i = stock.indexOf(Math.min(...stock));
      if (stock[i] >= 9) {
        charge = CHARGE;
        return;
      }
      stock[i]++;
      const { label, color } = BOOSTERS[i], r = trayRects[i];
      if (r) fx.ring(r.x + r.w / 2, TRAY + 25 - TOP + scroll, color, 60);
      fx.popup(LX, LY - TOP + goal - 60, `+1 ${label}`, color, true);
    }
  }

  function afterEndless() {
    if (!board.cells.some(colored)) {
      add(500);
      fx.banner("ALL CLEAR", C.good, "+500");
      haptic("big");
      board = { cells: [], odd: board.odd };
      for (let i = 0; i < 6; i++) deal();
      scroll = ROW * 6;
      guide = null;
      hand = [nextColor(), nextColor()];
    } else if (waited >= patience()) {
      waited = 0;
      deal();
      nudges.clear();
      scroll += ROW;
      guide = null;
      add(25);
      haptic("hit");
    }
    const deepest = Math.ceil(board.cells.length / COLS);
    fx.danger = Math.max(0, Math.min(1, (deepest - LAST_ROW + 2) / 2));
    if (deepest > LAST_ROW) lose(`${rows} rows held back`);
  }

  function win() {
    // Whatever a rescue leaves behind comes down as well.
    board.cells.forEach((cell, i) => {
      if (cell >= 0) leaving.push({ cell, ...at(board, i), vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 160, wait: Math.random() * 0.4, falls: true });
    });
    add(count(board, () => true) * 10);
    board = { cells: [], odd: 0 };
    earned = starsFor(shots, all);
    if (!daily) {
      // Another tab may have saved more since this run began.
      const saved = readStars(difficulty), won = stars.slice(0, level - 1) + Math.max(earned, Number(stars[level - 1] ?? 0)) + stars.slice(level);
      stars = Array.from({ length: Math.max(saved.length, won.length) }, (_, i) => Math.max(Number(saved[i] ?? 0), Number(won[i] ?? 0))).join("");
      saveStars(difficulty, stars);
      remember(Math.min(level + 1, LEVELS));
    }
    fx.banner(rescue ? "ALL FREE!" : "CLEARED!", C.good);
    haptic("big");
    setPhase("bonus");
  }

  let ending = "";
  function lose(message: string) {
    ending = message;
    fx.banner(message.toUpperCase(), C.bad);
    fx.shake(8);
    haptic("big");
    setPhase("lost");
  }

  function finish(message: string) {
    cleanup();
    gameOver(message);
  }

  function onward() {
    if (!daily && level === LEVELS) return finish("All levels clear!");
    open(level + 1);
  }

  // ---------- Drawing ----------

  const boardY = (y: number) => TOP + y - scroll;

  function drawGuide() {
    if (!ready() || outOfShots()) return;
    const from = origin(), shot = current(), key = `${angle}|${shot === ROCKET}|${goal}`;
    if (guide?.key !== key) {
      const flight = shot === ROCKET ? { path: pierce(board, from.x, from.y, angle).path, cell: -1 } : trace(board, from.x, from.y, angle);
      guide = { key, flight };
    }
    const { path, cell } = guide.flight;
    const color = shot < RAINBOW ? shade(COLORS[shot], 0.4) : "#ffffff";
    // Hard shows only where the shot sets out.
    let walked = 0;
    const reach = difficulty === "hard" ? 150 : Infinity, gap = 15;
    let offset = 26 + ((time * 40) % gap);
    c.fillStyle = color;
    for (let i = 1; i < path.length && walked < reach; i++) {
      const p = path[i - 1], q = path[i], len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      for (; offset < len && walked + offset < reach; offset += gap) {
        const x = p.x + ((q.x - p.x) * offset) / len, y = p.y + ((q.y - p.y) * offset) / len;
        if (boardY(y) < TOP) continue;
        c.globalAlpha = aiming ? 0.95 : 0.5;
        c.beginPath();
        c.arc(x, boardY(y), 2.4, 0, TAU);
        c.fill();
      }
      offset -= len;
      walked += len;
    }
    c.globalAlpha = 1;
    if (cell >= 0 && difficulty !== "hard") {
      const p = at(board, cell);
      c.beginPath();
      c.arc(p.x, boardY(p.y), R - 2, 0, TAU);
      c.globalAlpha = 0.25;
      c.fill();
      c.globalAlpha = 0.9;
      c.lineWidth = 2;
      c.strokeStyle = color;
      c.stroke();
      c.globalAlpha = 1;
    }
  }

  function drawBoard() {
    board.cells.forEach((cell, i) => {
      if (cell < 0) return;
      const p = at(board, i), y = boardY(p.y), n = nudges.get(i);
      if (y < TOP - R * 2 || y > H + R) return;
      const push = n ? Math.sin(n.t * 18) * 5 * Math.max(0, 1 - n.t * 4) : 0;
      bubble(cell, p.x + (n ? n.x * push : 0), y + (n ? n.y * push : 0));
    });
    for (const l of leaving) bubble(l.cell, l.x, boardY(l.y), l.falls ? 1 : 1 + Math.max(0, 0.05 - l.wait) * 4);
  }

  function drawLauncher() {
    glow(c, LX, LY, 46, look().a, 0.35);
    c.beginPath();
    c.arc(LX, LY, 24, 0, TAU);
    c.fillStyle = "#0c0f29b0";
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = skin === 1 ? "#d5e4f4" : skin === 2 ? C.gold : accent(c, look(), LX - 24, LX + 24);
    c.stroke();
    c.save();
    c.translate(LX, LY);
    c.rotate(angle);
    c.beginPath();
    c.moveTo(-7, -27);
    c.lineTo(0, -38);
    c.lineTo(7, -27);
    c.closePath();
    c.fillStyle = c.strokeStyle;
    c.fill();
    c.restore();
    if (outOfShots()) {
      if (phase === "aim") {
        pill(c, LX - 54, LY - 19, 108, 38, C.bad);
        text(c, "Give up", LX, LY + 1, 14, "#fff");
        text(c, "Last chance: use a booster!", LX, LY - 50, 14, C.warn, { outline: true });
      }
      return;
    }
    const grown = 1 - swapT * 0.35;
    c.save();
    c.translate(LX + swapT * 40, LY + swapT * 5);
    paintShot(c, current(), R * grown, time, angle);
    c.restore();
    if (endless || shots > 1) {
      c.save();
      c.translate(NEXT.x - swapT * 40, NEXT.y);
      paintShot(c, loaded >= 0 ? hand[0] : hand[1], R * 0.68, time, 0);
      c.restore();
      c.lineWidth = 2;
      c.lineCap = "round";
      c.strokeStyle = "#ffffffa0";
      c.beginPath();
      c.arc(NEXT.x, NEXT.y, R + 3, -2.6, -0.9);
      c.moveTo(NEXT.x + R + 3, NEXT.y);
      c.arc(NEXT.x, NEXT.y, R + 3, 0.5, 2.2);
      c.stroke();
      c.lineCap = "butt";
    }
    const label = endless ? patience() - waited === 1 ? "New row after this shot" : `New row in ${patience() - waited} shots` : String(shots);
    if (endless) text(c, label, LX, LY + 33, 11, patience() - waited < 2 ? C.warn : C.muted);
    else {
      rrect(c, LX - 19, LY + 19, 38, 20, 10);
      c.fillStyle = shots <= 5 ? C.bad : "#0c0f29";
      c.fill();
      text(c, label, LX, LY + 29.5, 15, "#fff", { weight: 900 });
    }
  }

  const mapButton = { x: 14, y: LY - 20, w: 76, h: 40 };

  function drawHud() {
    const left = endless ? rows : rescue ? count(board, isChick) : count(board, () => true);
    hud(c, WIDTH, look(), {
      left: endless ? `Row ${rows}` : daily ? `Stage ${level}` : `Level ${level}`,
      center: endless ? "Endless" : phase === "load" ? "Shuffling…" : rescue ? `🐥 ${left} to free` : `${left} to pop`,
      right: endless ? (streak > 1 ? `x${mult()}` : "") : "      ",
    });
    if (!endless) {
      const now = starsFor(shots, all);
      for (let i = 0; i < 3; i++) {
        star(c, 298 + i * 20, 29, 8.5);
        c.fillStyle = i < now ? C.gold : "#ffffff26";
        c.fill();
      }
    }
    if (!endless && !daily) {
      rrect(c, mapButton.x, mapButton.y, mapButton.w, mapButton.h, 20);
      c.fillStyle = "#0c0f29b0";
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = look().a;
      c.stroke();
      text(c, "Levels", mapButton.x + mapButton.w / 2, LY + 1, 14);
    }
    bar(c, 10, TRAY - 6, WIDTH - 20, charge / CHARGE, accent(c, look(), 10, WIDTH - 10), 4);
    trayRects = tray(c, WIDTH, TRAY, look(), BOOSTERS.map(({ icon, label, color }, i) => (
      { icon, label, color, count: stock[i], active: loaded === i, disabled: !stock[i] })));
  }

  function button(rect: Rect, label: string, main: boolean, act: () => void) {
    if (main) pill(c, rect.x, rect.y, rect.w, rect.h, accent(c, look(), rect.x, rect.x + rect.w));
    else {
      rrect(c, rect.x, rect.y, rect.w, rect.h, rect.h / 2);
      c.fillStyle = "#ffffff1a";
      c.fill();
    }
    text(c, label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1, main ? 18 : 14, main ? C.night : C.ink);
    cardRects.push({ rect: touchable(rect), act });
  }

  function dim(alpha: number) {
    c.fillStyle = `rgb(6 7 20 / ${alpha})`;
    c.fillRect(-left / scale, 0, w / scale, H);
  }

  function drawCard() {
    dim(Math.min(0.6, age * 3));
    const y = H / 2 - 130, pop = still ? 1 : Math.min(1, age * 5);
    c.save();
    c.translate(LX, y + 120);
    c.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
    c.translate(-LX, -y - 120);
    panel(c, 40, y, 280, 240, { r: 24, alpha: 0.98 });
    text(c, daily ? `Stage ${level} clear!` : `Level ${level} clear!`, LX, y + 34, 22);
    for (let i = 0; i < 3; i++) {
      const t = still ? 1 : Math.max(0, Math.min(1, (age - 0.25 - i * 0.22) * 4)), lit = i < earned && t > 0;
      const x = LX + (i - 1) * 66, sy = y + 88 - (i === 1 ? 8 : 0);
      star(c, x, sy, 27);
      c.fillStyle = "#ffffff1f";
      c.fill();
      if (!lit) continue;
      glow(c, x, sy, 46 * t, C.gold, 0.5);
      star(c, x, sy, 27 * (1 + Math.sin(t * Math.PI) * 0.4), (1 - t) * 2);
      c.fillStyle = C.gold;
      c.fill();
    }
    if (paid.has(level)) text(c, "Already scored in this run", LX, y + 142, 15, C.muted);
    else text(c, `+${levelScore.toLocaleString("en-US")}`, LX, y + 142, 20, C.warn);
    button({ x: 75, y: y + 166, w: 210, h: 44 }, "Next", true, onward);
    c.restore();
    if (!daily) {
      button({ x: 75, y: y + 250, w: 100, h: 46 }, "Replay", false, () => open(level));
      button({ x: 185, y: y + 250, w: 100, h: 46 }, "Levels", false, () => { map = world(); });
    }
  }

  const mapCell = (i: number) => {
    const high = (H - 178) / 10;
    return { x: 36 + (i % 5) * 60, y: 112 + Math.floor(i / 5) * high, w: 48, h: Math.min(44, high - 5) };
  };

  function drawMap() {
    dim(0.86);
    const [name, tint] = WORLDS[map], open_ = stars.length + 1;
    const mine = [...stars.slice(map * PER_WORLD, (map + 1) * PER_WORLD)].reduce((sum, s) => sum + Number(s), 0);
    text(c, name, LX, 38, 22, accent(c, tint, 90, 270));
    text(c, `World ${map + 1} of ${WORLDS.length}`, LX, 63, 13, C.muted);
    star(c, LX - 28, 86, 8);
    c.fillStyle = C.gold;
    c.fill();
    text(c, `${mine} / ${PER_WORLD * 3}`, LX - 14, 87, 13, C.ink, { align: "left" });
    for (let i = 0; i < PER_WORLD; i++) {
      const n = map * PER_WORLD + i + 1, r = mapCell(i), won = Number(stars[n - 1] ?? 0), locked = n > open_;
      rrect(c, r.x, r.y, r.w, r.h, 11);
      c.globalAlpha = locked ? 0.35 : 1;
      c.fillStyle = n === open_ ? accent(c, tint, r.x, r.x + r.w) : won ? "#2f3672" : "#20254c";
      c.fill();
      if (n === level) {
        c.lineWidth = 2.5;
        c.strokeStyle = "#ffffff";
        c.stroke();
      }
      text(c, String(n), r.x + r.w / 2, r.y + r.h * (won ? 0.36 : 0.52), 15, n === open_ ? C.night : C.ink, { alpha: locked ? 0.35 : 1 });
      for (let s = 0; s < 3 && won; s++) {
        star(c, r.x + r.w / 2 + (s - 1) * 12, r.y + r.h * 0.76, 5);
        c.fillStyle = s < won ? C.gold : "#ffffff30";
        c.fill();
      }
      c.globalAlpha = 1;
      if (!locked) cardRects.push({ rect: { x: r.x - 6, y: r.y, w: 60, h: (H - 178) / 10 }, act: () => open(n) });
    }
    const y = H - 54;
    if (map > 0) button({ x: 36, y, w: 70, h: 46 }, "Back", false, () => { map--; });
    if (map < WORLDS.length - 1) button({ x: 254, y, w: 70, h: 46 }, "More", false, () => { map++; });
    button({ x: 120, y, w: 120, h: 46 }, "Close", true, () => { map = -1; });
  }

  function render() {
    backdrop(c, w, h, time, look(), { level });
    c.save();
    c.translate(left, 0);
    c.scale(scale, scale);
    c.save();
    c.beginPath();
    c.rect(-left / scale, TOP - 6, w / scale, H);
    c.clip();
    fx.camera(c, LX, H / 2);
    if (endless) {
      c.setLineDash([6, 7]);
      c.lineWidth = 2;
      c.strokeStyle = fx.danger ? C.bad : "#ffffff38";
      c.beginPath();
      c.moveTo(0, LINE);
      c.lineTo(WIDTH, LINE);
      c.stroke();
      c.setLineDash([]);
    }
    drawBoard();
    drawGuide();
    if (flying) {
      const p = flying.path[flying.leg], q = flying.path[flying.leg + 1], len = Math.hypot(q.x - p.x, q.y - p.y) || 1, f = flying.gone / len;
      c.save();
      c.translate(p.x + (q.x - p.x) * f, boardY(p.y + (q.y - p.y) * f));
      paintShot(c, flying.shot, R, time, angle);
      c.restore();
    }
    c.save();
    c.translate(0, TOP - scroll);
    fx.drawWorld(c);
    c.restore();
    c.restore();
    drawLauncher();
    drawHud();
    fx.drawOverlay(c, WIDTH, H);
    cardRects = [];
    if (map >= 0) drawMap();
    else if (phase === "card") drawCard();
    c.restore();
  }

  // ---------- Loop ----------

  function fly(f: Flying, dt: number) {
    f.gone += dt * (f.shot === ROCKET ? 760 : 1050);
    for (;;) {
      const p = f.path[f.leg], q = f.path[f.leg + 1], len = Math.hypot(q.x - p.x, q.y - p.y);
      if (f.gone < len) {
        if (f.shot === ROCKET) fx.burst(p.x + ((q.x - p.x) * f.gone) / len, p.y + ((q.y - p.y) * f.gone) / len, "#ffb03c", 2, 60);
        return;
      }
      if (f.leg + 2 >= f.path.length) {
        flying = null;
        return arrive(f);
      }
      f.gone -= len;
      f.leg++;
    }
  }

  function updateLeaving(dt: number) {
    leaving = leaving.filter((l) => {
      l.wait -= dt;
      if (l.wait > 0) return true;
      const color = (l.cell & KIND) === STONE ? ROCK : (l.cell & KIND) === CHICK ? "#ffdd4a" : COLORS[l.cell & 7];
      if (l.falls) {
        l.vy += 1300 * dt;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        if (l.x < R || l.x > WIDTH - R) l.vx = -l.vx;
        l.x = Math.max(R, Math.min(WIDTH - R, l.x));
        if (boardY(l.y) < LY - 10) return true;
      }
      fx.burst(l.x, l.y, color, l.falls ? 5 : 7, 150);
      if (!l.falls) fx.ring(l.x, l.y, color, 24);
      return false;
    });
  }

  function update(dt: number) {
    age += dt;
    time += dt;
    swapT = Math.max(0, swapT - dt * 7);
    if (still) scroll = goal;
    else if (hold > 0) hold -= dt;
    else {
      const gap = goal - scroll;
      // Pans at a steady pace over long ways, and eases into place.
      scroll += Math.sign(gap) * Math.min(Math.abs(gap), dt * Math.max(60, Math.min(900, Math.abs(gap) * 9)));
    }
    for (const [i, n] of nudges) if ((n.t += dt) > 0.25) nudges.delete(i);
    updateLeaving(dt);
    if (keyTurn && ready()) turn(angle + keyTurn * dt * 1.1);
    if (phase === "load") load();
    else if ((phase === "bonus" || phase === "card") && (daily || level < LEVELS)) construction(level + 1);
    if (flying) fly(flying, dt);
    else if (phase === "bonus" && age > 0.09 && !leaving.length) {
      if (shots > 0) {
        shots--;
        add(50);
        age = 0;
        fx.burst(40 + Math.random() * 280, goal + 40 + Math.random() * 260, COLORS[Math.floor(Math.random() * 6)], 18, 260);
      } else if (age > 0.6) setPhase("card");
    } else if (phase === "lost" && age > 1.4) finish(ending);
  }

  function tick(now: number) {
    const paused = isPaused(), elapsed = paused ? 0 : Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused) update(fx.step(elapsed));
    if (ended) return;
    render();
    frame = requestAnimationFrame(tick);
  }

  // ---------- Input ----------

  const turn = (to: number) => { angle = Math.max(-1.38, Math.min(1.38, to)); };
  let down: { x: number; y: number } | null = null;

  function pointer(e: PointerEvent) {
    if (!e.isPrimary) return;
    if (isPaused()) {
      down = null;
      aiming = false;
      return;
    }
    const x = (e.offsetX - left) / scale, y = e.offsetY / scale;
    const above = y < LY - 26;
    if (e.type === "pointerdown") {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      down = { x, y };
      aiming = above && map < 0 && phase !== "card";
    }
    if (e.type === "pointercancel") {
      down = null;
      aiming = false;
    }
    if (map < 0 && above && (aiming || (!down && e.pointerType === "mouse"))) turn(Math.atan2(x - LX, LY - y));
    if (e.type !== "pointerup" || !down) return;
    const from = down, shooting = aiming;
    down = null;
    aiming = false;
    if (map >= 0 || phase === "card") {
      if (map >= 0 && Math.abs(x - from.x) > 60) map = Math.max(0, Math.min(WORLDS.length - 1, map + (x < from.x ? 1 : -1)));
      else if (map >= 0 || age > 0.3) cardRects.find((b) => hit(b.rect, x, y) && hit(b.rect, from.x, from.y))?.act();
      return;
    }
    // Sliding back down to the launcher calls the shot off.
    if (shooting) {
      if (above) shoot();
      return;
    }
    const booster = trayRects.findIndex((r) => hit(r, x, y));
    if (booster >= 0) pick(booster);
    else if (!endless && !daily && hit(touchable(mapButton), x, y)) openMap();
    else if (outOfShots() && phase === "aim") {
      if (Math.abs(x - LX) < 60 && Math.abs(y - LY) < 26) lose("Out of bubbles");
    } else if (x > LX - 30 && x < NEXT.x + 34 && Math.abs(y - LY) < 34) swap();
  }

  function openMap() {
    if (phase === "aim" || phase === "card") map = map < 0 ? world() : -1;
  }

  function key(e: KeyboardEvent) {
    const side = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.type === "keyup") {
      if (side === keyTurn) keyTurn = 0;
      return;
    }
    if (isPaused()) return;
    const digit = "1234".indexOf(e.key);
    if (map >= 0 && side && !e.repeat) map = Math.max(0, Math.min(WORLDS.length - 1, map + side));
    else if (side) keyTurn = side;
    else if (e.repeat) return;
    else if (e.key === " ") {
      if (map >= 0) map = -1;
      else if (phase === "card") onward();
      else shoot();
    } else if (e.key === "Enter" && phase === "aim" && map < 0 && outOfShots()) lose("Out of bubbles");
    else if (e.key === "ArrowDown") swap();
    else if (e.key.toLowerCase() === "m" && !endless && !daily) openMap();
    else if (digit >= 0) pick(digit);
    else return;
    e.preventDefault();
  }

  const POINTER = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    ended = true;
    cancelAnimationFrame(frame);
    for (const type of POINTER) canvas.removeEventListener(type, pointer);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
  }
  for (const type of POINTER) canvas.addEventListener(type, pointer);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  open(level);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
