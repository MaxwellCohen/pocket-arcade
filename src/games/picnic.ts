/**
 * The rules of Picnic Panic, without drawing: yards, waves, bugs and towers.
 * Positions are in cells of a COLS x ROWS yard, with cell centers on whole
 * numbers. Time runs in fixed steps, and only the waves use chance, so a seed
 * and the same moves always play out the same way.
 */

export const COLS = 8;
export const ROWS = 11;
export const STEP = 1 / 60;

export interface Point {
  x: number;
  y: number;
}

// ---------- Yards ----------

export interface Yard {
  name: string;
  /** Every cell a bug crosses, from its anthill to the basket. One lane or two. */
  lanes: Point[][];
}

/** Corner cells of each lane. Lanes of one yard end at the same basket. */
const YARDS: { name: string; lanes: [number, number][][] }[] = [
  { name: "Zigzag Lawn", lanes: [[[1, 0], [1, 2], [6, 2], [6, 5], [1, 5], [1, 8], [6, 8], [6, 10]]] },
  { name: "Knot Garden", lanes: [[[3, 0], [3, 8], [6, 8], [6, 4], [0, 4], [0, 10], [5, 10]]] },
  { name: "Snail Shell", lanes: [[[0, 0], [7, 0], [7, 9], [1, 9], [1, 3], [5, 3], [5, 6], [3, 6]]] },
  { name: "Switchback", lanes: [[[7, 0], [7, 2], [2, 2], [2, 4], [5, 4], [5, 6], [0, 6], [0, 8], [6, 8], [6, 10]]] },
  { name: "Two Hills", lanes: [
    [[0, 0], [0, 3], [3, 3], [3, 6], [1, 6], [1, 9], [6, 9]],
    [[7, 0], [7, 6], [3, 6], [1, 6], [1, 9], [6, 9]],
  ] },
];
export const YARD_COUNT = YARDS.length;

function walk(corners: [number, number][], mirror: boolean): Point[] {
  const cells: Point[] = [];
  let [x, y] = corners[0];
  const add = () => cells.push({ x: mirror ? COLS - 1 - x : x, y });
  add();
  for (const [tx, ty] of corners.slice(1)) {
    while (x !== tx || y !== ty) {
      x += Math.sign(tx - x);
      y += Math.sign(ty - y);
      add();
    }
  }
  return cells;
}

export function makeYard(index: number, mirror: boolean): Yard {
  const { name, lanes } = YARDS[index % YARD_COUNT];
  return { name, lanes: lanes.map((corners) => walk(corners, mirror)) };
}

// ---------- Bugs ----------

export type BugKind = "ant" | "runner" | "beetle" | "wasp" | "queen";

export interface BugStats {
  name: string;
  plural: string;
  hp: number;
  /** Cells per second. */
  speed: number;
  /** Taken off every hit. */
  armor: number;
  coins: number;
  /** Snacks it carries off when it reaches the basket. */
  bite: number;
  /** Flies over honey and melon blasts. */
  flies?: boolean;
}

export const BUGS: Record<BugKind, BugStats> = {
  ant: { name: "ant", plural: "ants", hp: 24, speed: 1.05, armor: 0, coins: 5, bite: 1 },
  runner: { name: "fire ant", plural: "fire ants", hp: 17, speed: 1.75, armor: 0, coins: 5, bite: 1 },
  beetle: { name: "beetle", plural: "beetles", hp: 62, speed: 0.72, armor: 4, coins: 11, bite: 2 },
  wasp: { name: "wasp", plural: "wasps", hp: 30, speed: 1.35, armor: 0, coins: 7, bite: 1, flies: true },
  queen: { name: "ant queen", plural: "ant queens", hp: 480, speed: 0.5, armor: 2, coins: 60, bite: 5 },
};

export interface Bug {
  kind: BugKind;
  lane: number;
  hp: number;
  max: number;
  /** Cells walked along its lane. */
  gone: number;
  x: number;
  y: number;
  /** Direction it faces, in radians. */
  turn: number;
  /** Speed factor from honey this step; 1 is free. */
  pace: number;
  /** Damage factor from honey this step. */
  weak: number;
  /** Seconds since its last hit. */
  hurt: number;
}

// ---------- Towers ----------

export type TowerKind = "popcorn" | "honey" | "melon" | "chili";
export const TOWER_KINDS: TowerKind[] = ["popcorn", "honey", "melon", "chili"];
export const TOP_LEVEL = 3;

export interface TowerStats {
  name: string;
  tip: string;
  /** Price to build, then to reach levels 2 and 3. */
  cost: [number, number, number];
  /** Per level, in cells. */
  range: [number, number, number];
  /** Shots per second. Honey never shoots. */
  rate: [number, number, number];
  damage: [number, number, number];
  /** Splash radius per level. */
  blast?: [number, number, number];
  /** Cells per second of a shot that homes in, or seconds aloft for a lob. */
  flight: number;
}

export const TOWERS: Record<TowerKind, TowerStats> = {
  popcorn: { name: "Popcorn", tip: "Fast, but weak against beetles", cost: [50, 50, 110], range: [2.1, 2.3, 2.6], rate: [2.2, 2.6, 3.2], damage: [6, 10, 18], flight: 11 },
  honey: { name: "Honey", tip: "Slows every bug on the ground", cost: [70, 65, 120], range: [1.6, 1.9, 2.3], rate: [0, 0, 0], damage: [0, 0, 0], flight: 0 },
  melon: { name: "Melon", tip: "Splashes groups, misses wasps", cost: [110, 100, 190], range: [2.7, 3, 3.3], rate: [0.6, 0.65, 0.7], damage: [24, 44, 88], blast: [1.1, 1.25, 1.5], flight: 0.65 },
  chili: { name: "Chili", tip: "Long shots that crack shells", cost: [100, 95, 180], range: [3.1, 3.4, 3.8], rate: [0.5, 0.55, 0.6], damage: [32, 64, 130], flight: 15 },
};
/** What honey does at each level: speed left, and extra damage taken. */
export const HONEY = { pace: [0.65, 0.55, 0.45], weak: [1, 1.15, 1.35] };

export interface Tower {
  kind: TowerKind;
  x: number;
  y: number;
  /** 1 to TOP_LEVEL. */
  level: number;
  /** Coins put into it. */
  spent: number;
  /** Seconds until it may fire. */
  wait: number;
  /** Where it last aimed, in radians. */
  aim: number;
  /** Seconds since its last shot. */
  idle: number;
}

/** Coins for the next level, or null at the top. */
export const upgradeCost = (t: Tower) => (t.level < TOP_LEVEL ? TOWERS[t.kind].cost[t.level] : null);
export const sellValue = (t: Tower) => Math.floor(t.spent * 0.7);
export const rangeOf = (kind: TowerKind, level = 1) => TOWERS[kind].range[level - 1];

export interface Shot {
  kind: TowerKind;
  level: number;
  x: number;
  y: number;
  /** Where it started, for the arc of a lob. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** The bug a homing shot follows; a lob has none. */
  target?: Bug;
  /** Share of a lob's flight behind it, 0 to 1. */
  t: number;
}

// ---------- Waves ----------

export interface Spawn {
  kind: BugKind;
  lane: number;
  /** Seconds after the wave starts. */
  at: number;
}
export type Wave = Spawn[];

const GAP: Record<BugKind, number> = { ant: 0.7, runner: 0.42, beetle: 1.15, wasp: 0.8, queen: 1 };
const WEIGHT: Record<BugKind, number> = { ant: 1, runner: 1, beetle: 2.5, wasp: 1.6, queen: 0 };

/** Wave `n` of a run, from 0. Later waves are longer and mix more kinds. */
export function makeWave(random: () => number, n: number, lanes: number, boss: boolean): Wave {
  const pool: BugKind[] = ["ant"];
  if (n >= 1) pool.push("runner");
  if (n >= 2) pool.push("beetle");
  if (n >= 4) pool.push("wasp");
  const groups = Math.min(4, 1 + Math.floor(n / 4) + (n > 0 && random() < 0.5 ? 1 : 0));
  const share = (6 + Math.min(n, 40) * 1.5) / groups;
  const wave: Wave = [];
  let at = 0;
  for (let g = 0; g < groups; g++) {
    // The newest bug leads the first wave that it can appear in.
    const debut = g === 0 && (n === 1 || n === 2 || n === 4);
    const kind = debut ? pool[pool.length - 1] : pool[Math.floor(random() * pool.length)];
    const count = Math.max(2, Math.round(share / WEIGHT[kind]));
    const lane = Math.floor(random() * lanes);
    for (let i = 0; i < count; i++) wave.push({ kind, lane: (lane + i) % lanes, at: at + i * GAP[kind] });
    // Groups overlap a little, so a wave ends mixed.
    at += count * GAP[kind] * 0.75 + 0.8;
  }
  if (boss) wave.push({ kind: "queen", lane: 0, at });
  return wave.sort((a, b) => a.at - b.at);
}

/** How a wave reads in the preview line: "8 ants, 3 beetles". */
export function describeWave(wave: Wave) {
  const counts = new Map<BugKind, number>();
  for (const { kind } of wave) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${n} ${n === 1 ? BUGS[kind].name : BUGS[kind].plural}`).join(", ");
}

// ---------- A yard in play ----------

export type PicnicEvent =
  | { t: "wave"; n: number }
  | { t: "shot"; tower: Tower }
  | { t: "hit"; shot: Shot }
  | { t: "squash"; bug: Bug }
  | { t: "bite"; bug: Bug }
  | { t: "calm" };

export interface Picnic {
  yard: Yard;
  bugs: Bug[];
  towers: Tower[];
  shots: Shot[];
  coins: number;
  snacks: number;
  /** Waves already started. */
  wave: number;
  /** Seconds until the next wave comes by itself. Runs only while the yard is calm. */
  countdown: number;
  /** Bugs of started waves that are still in their anthill. */
  coming: (Spawn & { hp: number })[];
}

/** Seconds to build before the first wave, and between waves. */
export const FIRST_BREAK = 20;
export const BREAK = 8;

export const openYard = (yard: Yard, coins: number, snacks: number): Picnic =>
  ({ yard, bugs: [], towers: [], shots: [], coins, snacks, wave: 0, countdown: FIRST_BREAK, coming: [] });

export const onPath = (yard: Yard, x: number, y: number) => yard.lanes.some((lane) => lane.some((p) => p.x === x && p.y === y));
export const inYard = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const towerAt = (p: Picnic, x: number, y: number) => p.towers.find((t) => t.x === x && t.y === y);
export const canBuild = (p: Picnic, x: number, y: number) => inYard(x, y) && !onPath(p.yard, x, y) && !towerAt(p, x, y);
/** No bug is on the lawn or on its way. */
export const isCalm = (p: Picnic) => !p.bugs.length && !p.coming.length;

export function build(p: Picnic, kind: TowerKind, x: number, y: number): Tower | null {
  const cost = TOWERS[kind].cost[0];
  if (p.coins < cost || !canBuild(p, x, y)) return null;
  p.coins -= cost;
  const tower: Tower = { kind, x, y, level: 1, spent: cost, wait: 0, aim: -Math.PI / 2, idle: 9 };
  p.towers.push(tower);
  return tower;
}

export function upgrade(p: Picnic, t: Tower) {
  const cost = upgradeCost(t);
  if (cost === null || p.coins < cost) return false;
  p.coins -= cost;
  t.spent += cost;
  t.level++;
  return true;
}

export function sell(p: Picnic, t: Tower) {
  const at = p.towers.indexOf(t);
  if (at < 0) return false;
  p.towers.splice(at, 1);
  p.coins += sellValue(t);
  return true;
}

/** Starts a wave now. `tough` scales the health of its bugs. */
export function startWave(p: Picnic, wave: Wave, tough: number, events: PicnicEvent[]) {
  for (const spawn of wave) p.coming.push({ ...spawn, hp: Math.round(BUGS[spawn.kind].hp * tough) });
  p.wave++;
  p.countdown = BREAK;
  events.push({ t: "wave", n: p.wave });
}

function place(bug: Bug, yard: Yard) {
  const lane = yard.lanes[bug.lane];
  const i = Math.min(lane.length - 2, Math.floor(bug.gone));
  const a = lane[i], b = lane[i + 1], k = bug.gone - i;
  bug.x = a.x + (b.x - a.x) * k;
  bug.y = a.y + (b.y - a.y) * k;
  bug.turn = Math.atan2(b.y - a.y, b.x - a.x);
}

function spawn(yard: Yard, kind: BugKind, lane: number, hp: number, gone = 0): Bug {
  const bug: Bug = { kind, lane, hp, max: hp, gone, x: 0, y: 0, turn: 0, pace: 1, weak: 1, hurt: 9 };
  place(bug, yard);
  return bug;
}

/** Cells left to the basket. */
const left = (p: Picnic, b: Bug) => p.yard.lanes[b.lane].length - 1 - b.gone;

const near = (a: Point, b: Point, r: number) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= r * r;

function damage(bug: Bug, amount: number) {
  bug.hp -= Math.max(1, amount - BUGS[bug.kind].armor) * bug.weak;
  bug.hurt = 0;
}

/** The bug closest to the basket that this tower can hit. */
function pickTarget(p: Picnic, t: Tower): Bug | undefined {
  const range = rangeOf(t.kind, t.level);
  let best: Bug | undefined;
  for (const bug of p.bugs) {
    if (bug.hp <= 0 || (t.kind === "melon" && BUGS[bug.kind].flies) || !near(bug, t, range)) continue;
    if (!best || left(p, bug) < left(p, best)) best = bug;
  }
  return best;
}

function fire(p: Picnic, t: Tower, target: Bug): Shot {
  const shot: Shot = { kind: t.kind, level: t.level, x: t.x, y: t.y, fromX: t.x, fromY: t.y, toX: target.x, toY: target.y, t: 0 };
  if (t.kind !== "melon") return { ...shot, target };
  // A lob lands where the bug will be, not where it is.
  const ahead: Bug = { ...target };
  const lane = p.yard.lanes[target.lane];
  ahead.gone = Math.min(lane.length - 1, target.gone + BUGS[target.kind].speed * target.pace * TOWERS.melon.flight);
  place(ahead, p.yard);
  return { ...shot, toX: ahead.x, toY: ahead.y };
}

/** Moves a shot; true once it lands. */
function fly(shot: Shot): boolean {
  const { flight } = TOWERS[shot.kind];
  if (!shot.target) {
    shot.t = Math.min(1, shot.t + STEP / flight);
    shot.x = shot.fromX + (shot.toX - shot.fromX) * shot.t;
    shot.y = shot.fromY + (shot.toY - shot.fromY) * shot.t;
    return shot.t >= 1;
  }
  if (shot.target.hp > 0) {
    shot.toX = shot.target.x;
    shot.toY = shot.target.y;
  }
  const dx = shot.toX - shot.x, dy = shot.toY - shot.y, d = Math.hypot(dx, dy), move = flight * STEP;
  if (d <= move) {
    shot.x = shot.toX;
    shot.y = shot.toY;
    return true;
  }
  shot.x += (dx / d) * move;
  shot.y += (dy / d) * move;
  return false;
}

/** One STEP of the yard. Tells what happened, in order. */
export function step(p: Picnic, events: PicnicEvent[]) {
  const wasCalm = isCalm(p);
  for (const s of p.coming) s.at -= STEP;
  p.coming = p.coming.filter((s) => {
    if (s.at > 0) return true;
    p.bugs.push(spawn(p.yard, s.kind, s.lane, s.hp));
    return false;
  });

  const honey = p.towers.filter((t) => t.kind === "honey");
  for (const bug of p.bugs) {
    const stats = BUGS[bug.kind];
    bug.pace = bug.weak = 1;
    if (!stats.flies) for (const t of honey) {
      if (!near(bug, t, rangeOf("honey", t.level))) continue;
      bug.pace = Math.min(bug.pace, HONEY.pace[t.level - 1]);
      bug.weak = Math.max(bug.weak, HONEY.weak[t.level - 1]);
    }
    bug.hurt += STEP;
    bug.gone += stats.speed * bug.pace * STEP;
    if (left(p, bug) > 0) place(bug, p.yard);
  }
  p.bugs = p.bugs.filter((bug) => {
    if (left(p, bug) > 0) return true;
    bug.hp = 0;
    p.snacks = Math.max(0, p.snacks - BUGS[bug.kind].bite);
    events.push({ t: "bite", bug });
    return false;
  });

  for (const t of p.towers) {
    t.wait = Math.max(0, t.wait - STEP);
    t.idle += STEP;
    if (t.wait > 0 || t.kind === "honey") continue;
    const target = pickTarget(p, t);
    if (!target) continue;
    const shot = fire(p, t, target);
    p.shots.push(shot);
    t.aim = Math.atan2(shot.toY - t.y, shot.toX - t.x);
    t.wait = 1 / TOWERS[t.kind].rate[t.level - 1];
    t.idle = 0;
    events.push({ t: "shot", tower: t });
  }

  p.shots = p.shots.filter((shot) => {
    if (!fly(shot)) return true;
    const stats = TOWERS[shot.kind], power = stats.damage[shot.level - 1];
    if (shot.target) {
      if (shot.target.hp > 0) damage(shot.target, power);
    } else for (const bug of p.bugs) {
      if (!BUGS[bug.kind].flies && near(bug, shot, stats.blast![shot.level - 1])) damage(bug, power);
    }
    events.push({ t: "hit", shot });
    return false;
  });

  const born: Bug[] = [];
  p.bugs = p.bugs.filter((bug) => {
    if (bug.hp > 0) return true;
    p.coins += BUGS[bug.kind].coins;
    events.push({ t: "squash", bug });
    // A queen leaves her guard behind.
    if (bug.kind === "queen") for (let i = 0; i < 5; i++) {
      born.push(spawn(p.yard, "ant", bug.lane, Math.max(1, Math.round(bug.max / 20)), Math.max(0, bug.gone - i * 0.35)));
    }
    return false;
  });
  p.bugs.push(...born);

  if (!isCalm(p)) return;
  if (!wasCalm) events.push({ t: "calm" });
  p.countdown = Math.max(0, p.countdown - STEP);
}

// ---------- A run ----------

export interface Terms {
  /** Health factor for every bug. */
  tough: number;
  snacks: number;
  /** Coins at the first yard. */
  coins: number;
}

export const TERMS: Record<"easy" | "normal" | "hard", Terms> = {
  easy: { tough: 0.75, snacks: 15, coins: 220 },
  normal: { tough: 1, snacks: 10, coins: 180 },
  hard: { tough: 1.2, snacks: 6, coins: 200 },
};
export const WAVES_PER_YARD = 4;

/** Later yards start richer, because their bugs start tougher. */
export const purse = (terms: Terms, yard: number) => terms.coins + yard * 110;

/** Health factor of wave `n`, from 0, counted over the whole run. */
export const toughness = (terms: Terms, n: number, endless: boolean) =>
  terms.tough * (endless ? 1.15 ** n : 1 + n * 0.16);
