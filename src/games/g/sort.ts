import type { Difficulty, GameMeta, StartGame } from "../types";
import { dailyRandom } from "../../components/daily";
import { C, Fx, TAU, backdrop, ball, glow, hit, hud, reducedMotion, rrect, shade, star, text, tray, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "levels", name: "Levels", desc: "Endless levels that pick up where you left off. Every fifth one is special." },
    { id: "special", name: "Special", desc: "Endless levels, all with locked marbles and the keys that free them." },
  ],
  howTo: [
    "Tap a tube to lift its top marbles, then tap where they go: an empty tube or the same color.",
    "Fill every tube with a single color. Fewer moves score more.",
    "Chained marbles stay put. Move a key marble, or finish its tube, to open the lock nearest a tube's top.",
  ],
  keys: ["Click a tube, then another", "Arrows move, Space picks", "Z undo, T extra tube, R restart level"],
};

// ---------- Board, moves and levels (pure) ----------

/** A marble: its color in the low five bits, two flags, and an id above them. */
const COLOR = 31, KEY = 32, LOCK = 64, LOOK = 127, ID = 7;

/** Marbles bottom to top, per tube. Never changed in place. */
export type Tubes = readonly (readonly number[])[];

export interface Shape {
  colors: number;
  /** Marbles of each color, and the height of a full tube. */
  cap: number;
  /** Keys, and as many locks. */
  locks: number;
}

/** What level `level` looks like. Grows to a plateau, where every other level is one color smaller. */
export function shapeOf(level: number, mode: string, difficulty: Difficulty): Shape {
  const [from, to] = { easy: [3, 8], normal: [3, 12], hard: [6, 12] }[difficulty];
  const grown = from + Math.floor((level - 1) / 2);
  return {
    colors: grown > to ? to - (level % 5 ? level % 2 : 0) : grown,
    cap: difficulty === "hard" || (difficulty === "normal" && level > 10) ? 5 : 4,
    locks: mode === "special" || level % 5 === 0 ? Math.min(3, 1 + Math.floor(level / 10)) : 0,
  };
}

/** A finished tube: full height, one color. */
export const done = (tube: readonly number[], cap: number) =>
  tube.length === cap && tube.every((m) => (m & COLOR) === (tube[0] & COLOR));

export const solved = (tubes: Tubes, cap: number) => tubes.every((tube) => !tube.length || done(tube, cap));

/** The free run on top: marbles of one color with no lock among them. */
function runOf(tube: readonly number[]) {
  const color = tube[tube.length - 1] & COLOR;
  let i = tube.length;
  while (i > 0 && (tube[i - 1] & (COLOR | LOCK)) === color) i--;
  return tube.length - i;
}

/** How many marbles a move takes along: the free run on top, as far as it fits. */
export function pourable(tubes: Tubes, room: readonly number[], cap: number, from: number, to: number) {
  const a = tubes[from], b = tubes[to];
  if (from === to || !a.length || done(a, cap)) return 0;
  if (b.length && (a[a.length - 1] ^ b[b.length - 1]) & COLOR) return 0;
  return Math.min(runOf(a), room[to] - b.length);
}

/** Opens the lock with the fewest marbles above it. */
function openLock(tubes: (readonly number[])[]) {
  let tube = -1, at = 0, above = Infinity;
  tubes.forEach((marbles, t) => {
    for (let i = marbles.length - 1; i >= 0 && marbles.length - i < above; i--) {
      if (marbles[i] & LOCK) [tube, at, above] = [t, i, marbles.length - i];
    }
  });
  if (tube >= 0) tubes[tube] = tubes[tube].map((m, i) => i === at ? m & ~LOCK : m);
}

/** The board after a legal move. A key is used up when it moves or its tube is finished. */
export function pour(tubes: Tubes, room: readonly number[], cap: number, from: number, to: number): Tubes {
  const n = pourable(tubes, room, cap, from, to);
  const next = tubes.slice(), a = tubes[from], b = tubes[to];
  const target = [...b, ...a.slice(a.length - n).reverse()];
  let keys = 0;
  for (let i = done(target, cap) ? 0 : b.length; i < target.length; i++) {
    if (!(target[i] & KEY)) continue;
    target[i] &= ~KEY;
    keys++;
  }
  next[from] = a.slice(0, a.length - n);
  next[to] = target;
  while (keys--) openLock(next);
  return next;
}

/** Moves that finish the board, or null when none turn up within `budget` positions. */
export function solve(start: Tubes, room: readonly number[], cap: number, budget = 200): [number, number][] | null {
  const seen = new Set<string>();
  const path: [number, number][] = [];
  // A move shares every tube it leaves alone, so each tube is spelled once.
  const spelled = new WeakMap<readonly number[], string>();
  const spell = (tube: readonly number[]) => {
    let out = spelled.get(tube);
    if (out === undefined) spelled.set(tube, out = String.fromCharCode(...tube.map((m) => m & LOOK)));
    return out;
  };
  const visit = (tubes: Tubes): boolean => {
    if (solved(tubes, cap)) return true;
    const look = tubes.map(spell).sort().join("|");
    if (seen.has(look) || seen.size >= budget) return false;
    seen.add(look);
    const moves: { from: number; to: number; worth: number }[] = [];
    tubes.forEach((a, from) => {
      if (!a.length || done(a, cap)) return;
      const run = runOf(a), whole = run === a.length;
      if (!run) return;
      // Part of a longer run stays behind, held by a lock.
      const splits = !whole && !((a[a.length - 1 - run] ^ a[a.length - 1]) & COLOR);
      // Empty tubes are alike, and a whole tube gains nothing there unless it holds a key.
      let useEmpty = !whole || a.some((m) => m & KEY);
      tubes.forEach((b, to) => {
        const space = room[to] - b.length;
        if (from === to || space <= 0) return;
        if (b.length ? (a[a.length - 1] ^ b[b.length - 1]) & COLOR : !useEmpty) return;
        if (!b.length) useEmpty = false;
        moves.push({ from, to, worth: (b.length ? 4 : 0) - (splits || space < run ? 3 : 0) + (whole && space >= run ? 1 : 0) });
      });
    });
    moves.sort((x, y) => y.worth - x.worth);
    for (const { from, to } of moves) {
      path.push([from, to]);
      if (visit(pour(tubes, room, cap, from, to))) return true;
      path.pop();
    }
    return false;
  };
  return visit(start) ? path : null;
}

function shuffle(list: number[], rng: () => number) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export const roomFor = ({ colors, cap }: Shape) => new Array<number>(colors + 2).fill(cap);

/** Deals a level, two tubes empty. Only a board that `solve` finished is dealt. */
export function deal(shape: Shape, rng: () => number): Tubes {
  const { colors, cap, locks } = shape;
  const total = colors * cap, room = roomFor(shape);
  for (;;) {
    const marbles = shuffle(Array.from({ length: total }, (_, i) => i % colors), rng).map((color, i) => color | (i << ID));
    const spots = shuffle(Array.from({ length: total }, (_, i) => i), rng);
    // A lock on top of a tube would only take the tube away, so locks start deeper.
    const locked = spots.filter((i) => i % cap < cap - 1).slice(0, locks);
    const keyed = spots.filter((i) => !locked.includes(i)).slice(0, locks);
    for (const i of locked) marbles[i] |= LOCK;
    for (const i of keyed) marbles[i] |= KEY;
    const tubes = room.map((_, t) => marbles.slice(t * cap, (t + 1) * cap));
    if (!tubes.some((tube) => done(tube, cap)) && solve(tubes, room, cap)) return tubes;
  }
}

// ---------- Game ----------

const COLORS = [
  "#f0343f", "#3f55ff", "#ffe14d", "#1f9a50", "#a044f5", "#ff9447",
  "#58c2ff", "#ff7db4", "#8ef5ae", "#9a5a2c", "#8a93a8", "#9bab2a",
];

/** Marks tell the colors apart without color. Dark marbles carry light ones. */
const LIGHT_MARKS = new Set([0, 1, 3, 4, 9]);

function drawMark(ctx: CanvasRenderingContext2D, color: number, x: number, y: number, r: number, ink = shade(COLORS[color], LIGHT_MARKS.has(color) ? 0.72 : -0.55)) {
  const dot = (dx: number, dy: number, size: number) => {
    ctx.moveTo(x + (dx + size) * r, y + dy * r);
    ctx.arc(x + dx * r, y + dy * r, size * r, 0, TAU);
  };
  const line = (...points: number[]) => {
    for (let i = 0; i < points.length; i += 2) {
      if (i) ctx.lineTo(x + points[i] * r, y + points[i + 1] * r);
      else ctx.moveTo(x + points[0] * r, y + points[1] * r);
    }
  };
  ctx.fillStyle = ctx.strokeStyle = ink;
  ctx.lineWidth = r * 0.28;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  let filled = false;
  switch (color) {
    case 0: dot(0, 0, 0.42); filled = true; break;
    case 1: dot(0, 0, 0.6); break;
    case 2: line(0, -0.65, 0.65, 0.5, -0.65, 0.5, 0, -0.65); break;
    case 3: line(-0.65, 0, 0.65, 0); line(0, -0.65, 0, 0.65); break;
    case 4: line(-0.5, -0.5, 0.5, 0.5); line(0.5, -0.5, -0.5, 0.5); break;
    case 5: line(-0.65, 0, 0.65, 0); break;
    case 6: line(0, -0.7, 0.7, 0, 0, 0.7, -0.7, 0, 0, -0.7); break;
    case 7: dot(-0.42, 0, 0.27); dot(0.42, 0, 0.27); filled = true; break;
    case 8: line(-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -0.5, -0.5); break;
    case 9: line(0, -0.65, 0, 0.65); break;
    case 10: dot(0, -0.45, 0.25); dot(-0.45, 0.35, 0.25); dot(0.45, 0.35, 0.25); filled = true; break;
    default: line(-0.6, 0.3, 0, -0.35, 0.6, 0.3);
  }
  if (filled) ctx.fill();
  else ctx.stroke();
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
}

const CHARGES = { easy: { undo: 10, tube: 3 }, normal: { undo: 5, tube: 2 }, hard: { undo: 3, tube: 1 } };

/** The Daily is three boards, as big as these levels; the last one has locks. */
const DAILY = [9, 14, 25];

function drawKey(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.scale(r, r);
  for (const [color, wide] of [["#2b1700", 0.62], [C.gold, 0.2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = wide;
    ctx.beginPath();
    ctx.arc(-0.4, 0, 0.27, 0, TAU);
    ctx.moveTo(-0.13, 0);
    ctx.lineTo(0.7, 0);
    ctx.moveTo(0.38, 0);
    ctx.lineTo(0.38, 0.28);
    ctx.moveTo(0.64, 0);
    ctx.lineTo(0.64, 0.28);
    ctx.stroke();
  }
  ctx.restore();
}

/** The marble's mark takes the place of the keyhole. */
function drawLock(ctx: CanvasRenderingContext2D, color: number, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-0.86, -0.72 * side);
    ctx.lineTo(0.86, 0.72 * side);
    ctx.setLineDash([]);
    ctx.lineWidth = 0.3;
    ctx.strokeStyle = "#23263f";
    ctx.stroke();
    ctx.setLineDash([0.2, 0.09]);
    ctx.lineWidth = 0.17;
    ctx.strokeStyle = "#cfd5ea";
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(0, -0.14, 0.27, Math.PI, 0);
  ctx.lineWidth = 0.17;
  ctx.strokeStyle = "#fff0b8";
  ctx.stroke();
  rrect(ctx, -0.45, -0.16, 0.9, 0.7, 0.14);
  ctx.fillStyle = C.gold;
  ctx.fill();
  ctx.lineWidth = 0.08;
  ctx.strokeStyle = "#7a4a00";
  ctx.stroke();
  ctx.restore();
  drawMark(ctx, color, x, y + r * 0.19, r * 0.3, "#2b1700");
}

const start: StartGame = ({ ctx, canvas, w, h, theme, mode, difficulty, daily, random, setScore, gameOver, isPaused, haptic, skin }) => {
  const scale = Math.min(w / 360, h / 520);
  const height = Math.min(780, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  // The whole canvas in game units: the sky fills it, past the 360-wide stage.
  const sx = -left / scale, sy = -top / scale, sw = w / scale, sh = h / scale;
  const trayY = height - 60;
  canvas.style.touchAction = "none";
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);

  /** Seconds a marble takes from tube to tube. */
  const FLIGHT = reducedMotion() ? 0.08 : 0.26;
  const fx = new Fx();
  const glass = ["#c9d2f5", "#e8f1ff", C.gold][skin] ?? "#c9d2f5";
  const saveKey = `arcade:level:sort:${mode}:${difficulty}`;
  const deck = daily ? String(random()) : "level";

  let level = 1;
  if (!daily) try {
    const saved = Number(localStorage.getItem(saveKey));
    if (Number.isSafeInteger(saved) && saved > 0) level = saved;
  } catch {}

  let shape!: Shape, dealt!: Tubes, tubes!: Tubes, room: number[] = [];
  let past: Tubes[] = [], undos = 0, extras = 0;
  let score = 0, picked = -1, cursor = -1, keyboard = false, stuck = false, held = false;
  let frame = 0, last = performance.now(), time = 0, cleared = 0, over = false;
  let buttons: Rect[] = [];

  // Where each marble sits, and the trip that brings it there.
  interface Seat { x: number; y: number; tube: number; lip: number; trip?: { x: number; y: number; lip: number; t: number } }
  const seats = new Map<number, Seat>();
  let later: { t: number; run: () => void }[] = [];

  let pitch = 0, size = 0, perRow = 0, rowTall = 0, firstRow = 0;
  function layout() {
    const count = room.length, rows = count > 7 ? 2 : 1;
    perRow = Math.ceil(count / rows);
    pitch = Math.min(344 / perRow, 60);
    const space = trayY - 30 - 58;
    size = Math.min(pitch * 0.76, (space / rows - 26) / (shape.cap + 1), 44);
    rowTall = Math.min(space / rows, (shape.cap + 1) * size + 48);
    firstRow = 58 + (space - rowTall * rows) / 2;
  }
  const rowOf = (t: number) => Math.floor(t / perRow);
  const tubeX = (t: number) => {
    const inRow = Math.min(perRow, room.length - rowOf(t) * perRow);
    return 180 + (t % perRow - (inRow - 1) / 2) * pitch;
  };
  const tubeEnd = (t: number) => firstRow + (rowOf(t) + 1) * rowTall - 10;
  const mouth = (t: number) => tubeEnd(t) - room[t] * size;

  function place(seat: Seat) {
    const { trip } = seat;
    if (!trip || trip.t >= 1) return seat;
    if (trip.t <= 0) return trip;
    // Up to the lip, across, and down, at one speed.
    const up = Math.abs(trip.y - trip.lip), across = Math.abs(seat.x - trip.x), down = Math.abs(seat.y - trip.lip);
    let far = trip.t * trip.t * (3 - 2 * trip.t) * (up + across + down);
    if (far < up) return { x: trip.x, y: trip.y + Math.sign(trip.lip - trip.y) * far };
    if ((far -= up) < across) return { x: trip.x + Math.sign(seat.x - trip.x) * far, y: trip.lip };
    return { x: seat.x, y: trip.lip + Math.sign(seat.y - trip.lip) * (far - across) };
  }

  /** Seats every marble; those that changed tubes fly there, one after another. Returns the time it takes. */
  function seat(fly: boolean) {
    let flying = 0;
    tubes.forEach((tube, t) => tube.forEach((m, i) => {
      const id = m >> ID, old = seats.get(id);
      const next: Seat = { x: tubeX(t), y: tubeEnd(t) - (i + 0.5) * size, tube: t, lip: mouth(t) - size * 0.7 };
      if (old && fly && old.tube !== t) {
        const from = place(old);
        next.trip = { x: from.x, y: from.y, lip: Math.min(next.lip, old.lip), t: -0.2 * flying++ };
      } else if (old?.trip && fly) next.trip = old.trip;
      seats.set(id, next);
    }));
    return flying ? FLIGHT * (1 + 0.2 * (flying - 1)) : 0;
  }

  const tidy = () => tubes.filter((tube) => done(tube, shape.cap)).length;
  const showScore = () => setScore(score + tidy() * 20);

  function reset() {
    room = roomFor(shape);
    tubes = dealt;
    past = [];
    later = [];
    ({ undo: undos, tube: extras } = CHARGES[difficulty]);
    picked = cursor = -1;
    cleared = 0;
    stuck = held = false;
    layout();
    showScore();
  }

  function open() {
    shape = shapeOf(daily ? DAILY[level - 1] : level, mode, difficulty);
    dealt = deal(shape, dailyRandom(`sort:${deck}:${mode}:${difficulty}:${level}`));
    seats.clear();
    reset();
    seat(false);
    fx.banner(shape.locks ? "SPECIAL LEVEL" : `LEVEL ${level}`, shape.locks ? C.gold : theme.a, shape.locks ? "Keys open locks" : undefined);
  }

  function checkStuck() {
    stuck = !solved(tubes, shape.cap) && !tubes.some((_, a) => tubes.some((_, b) => pourable(tubes, room, shape.cap, a, b)));
  }

  function clearLevel() {
    const spare = Math.max(0, Math.floor(shape.colors * shape.cap * 1.5) - past.length) * 2;
    const bonus = 50 + spare + undos * 5 + extras * 25;
    score += tidy() * 20 + bonus;
    setScore(score);
    cleared = 1.9;
    picked = -1;
    if (!daily) try {
      localStorage.setItem(saveKey, String(level + 1));
    } catch {}
    later.push({ t: FLIGHT * 1.6, run: () => {
      haptic("big");
      fx.banner("SORTED!", C.good, `+${bonus} bonus`);
      room.forEach((_, t) => tubes[t].length && fx.burst(tubeX(t), mouth(t), COLORS[tubes[t][0] & COLOR], 10, 200));
    } });
  }

  function move(from: number, to: number) {
    const before = tubes;
    past.push(before);
    tubes = pour(before, room, shape.cap, from, to);
    const wait = seat(true);
    haptic("tap");
    const wasLocked = new Set(before.flat().filter((m) => m & LOCK).map((m) => m >> ID));
    for (const m of tubes.flat()) {
      if (m & LOCK || !wasLocked.has(m >> ID)) continue;
      later.push({ t: wait, run: () => {
        const at = seats.get(m >> ID)!;
        haptic("hit");
        fx.ring(at.x, at.y, C.gold, size * 1.6);
        fx.debris(at.x, at.y, "#cfd5ea", 10);
        fx.popup(at.x, at.y - size, "Unlocked!", C.gold);
      } });
    }
    if (done(tubes[to], shape.cap)) {
      later.push({ t: wait, run: () => {
        haptic("hit");
        fx.burst(tubeX(to), mouth(to), COLORS[tubes[to][0] & COLOR], 22);
        fx.popup(tubeX(to), mouth(to) - 8, "+20", C.gold);
      } });
    }
    showScore();
    if (solved(tubes, shape.cap)) {
      later = [];
      clearLevel();
    } else checkStuck();
  }

  function tapTube(t: number) {
    held = false;
    if (picked === t) picked = -1;
    else if (picked >= 0 && pourable(tubes, room, shape.cap, picked, t)) {
      move(picked, t);
      picked = -1;
    } else {
      const tube = tubes[t];
      const full = done(tube, shape.cap);
      if (!full && tube[tube.length - 1] & LOCK) {
        held = true;
        haptic("hit");
        return;
      }
      const free = tube.length > 0 && !full;
      if (free) haptic("tap");
      picked = free ? t : -1;
    }
  }

  function undo() {
    if (!undos || !past.length) return;
    undos--;
    const back = past.pop()!;
    // Tubes added since then stay.
    tubes = [...back, ...room.slice(back.length).map(() => [])];
    later = [];
    picked = -1;
    held = false;
    seat(true);
    showScore();
    checkStuck();
  }

  /** The first use adds a tube one marble tall; the next ones make it taller. */
  function extraTube() {
    if (!extras) return;
    extras--;
    const base = shape.colors + 2;
    if (room.length === base) {
      room.push(1);
      tubes = [...tubes, []];
    } else room[base]++;
    picked = -1;
    layout();
    seat(false);
    checkStuck();
    haptic("hit");
    fx.ring(tubeX(base), mouth(base), theme.a, 50);
  }

  function restart() {
    reset();
    seat(true);
  }

  const tools = [undo, extraTube, restart];
  const blocked = () => isPaused() || over || cleared > 0;

  // ---------- Drawing ----------

  function drawTube(t: number) {
    const x = tubeX(t), half = Math.min(size / 2 + 3, pitch / 2 - 3), y1 = tubeEnd(t) + 3, y0 = mouth(t) - 5;
    const full = done(tubes[t], shape.cap);
    const color = full ? COLORS[tubes[t][0] & COLOR] : glass;
    const r = Math.min(half, size * 0.42);
    ctx.beginPath();
    ctx.moveTo(x - half - 3, y0);
    ctx.quadraticCurveTo(x - half, y0, x - half, y0 + 5);
    ctx.lineTo(x - half, y1 - r);
    ctx.quadraticCurveTo(x - half, y1, x - half + r, y1);
    ctx.lineTo(x + half - r, y1);
    ctx.quadraticCurveTo(x + half, y1, x + half, y1 - r);
    ctx.lineTo(x + half, y0 + 5);
    ctx.quadraticCurveTo(x + half, y0, x + half + 3, y0);
    ctx.fillStyle = "#0c0f2999";
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = t === picked || (keyboard && t === cursor) ? theme.a : full ? shade(color, 0.3) : color + "b0";
    ctx.stroke();
    ctx.lineCap = "butt";
  }

  function drawMarbles() {
    const flying: (() => void)[] = [];
    tubes.forEach((tube, t) => {
      const lifted = t === picked ? tube.length - runOf(tube) : Infinity;
      tube.forEach((m, i) => {
        const s = seats.get(m >> ID)!;
        const at = place(s);
        const y = at.y - (i >= lifted ? size * 0.6 : 0);
        const paint = () => {
          if (i >= lifted) glow(ctx, at.x, y, size * 0.85, COLORS[m & COLOR], 0.5);
          ball(ctx, at.x, y, size * 0.47, COLORS[m & COLOR]);
          const color = m & COLOR;
          if (m & LOCK) drawLock(ctx, color, at.x, y, size * 0.5);
          else if (m & KEY) {
            drawMark(ctx, color, at.x - size * 0.2, y + size * 0.2, size * 0.13);
            drawKey(ctx, at.x + size * 0.06, y - size * 0.06, size * 0.36 * (1 + 0.06 * Math.sin(time * 4 + i)));
          } else drawMark(ctx, color, at.x, y, size * 0.2);
        };
        if (s.trip && s.trip.t < 1) flying.push(paint);
        else paint();
      });
      if (done(tube, shape.cap)) {
        star(ctx, tubeX(t), mouth(t) - 10, 7);
        ctx.fillStyle = C.gold;
        ctx.fill();
      }
    });
    for (const paint of flying) paint();
  }

  function tip() {
    if (stuck) {
      const ways = [undos && past.length ? "undo" : "", extras ? "add a tube" : "", "restart the level"].filter(Boolean);
      return `No moves left: ${ways.join(" or ")}`;
    }
    if (held) return "Chained until a key opens its lock";
    if (picked >= 0) return "Tap an empty tube or a matching top";
    if (shape.locks && tubes.some((tube) => tube.some((m) => m & LOCK))) return "Move a key, or finish its tube, to open a lock";
    if (tubes[shape.colors + 2]?.length && room[shape.colors + 2] < shape.cap) return "Empty the short tube to finish the level";
    return "Fill each tube with one color";
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (isPaused()) {
      last = now;
      return;
    }
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const dt = fx.step(real);
    time += dt;
    for (const s of seats.values()) if (s.trip && (s.trip.t += dt / FLIGHT) >= 1) s.trip = undefined;
    const due = later.filter((l) => (l.t -= dt) <= 0);
    later = later.filter((l) => l.t > 0);
    for (const l of due) l.run();
    if (cleared > 0 && (cleared -= dt) <= 0) {
      if (daily && level === DAILY.length) {
        // This frame is the last: the results cover the board.
        over = true;
        cancelAnimationFrame(frame);
        gameOver("All levels clear!");
      } else {
        level++;
        open();
      }
    }

    ctx.translate(sx, sy);
    backdrop(ctx, sw, sh, time, theme, { level });
    ctx.translate(-sx, -sy);
    ctx.save();
    fx.camera(ctx, 180, height / 2);
    room.forEach((_, t) => drawTube(t));
    drawMarbles();
    fx.drawWorld(ctx);
    ctx.restore();
    hud(ctx, 360, theme, {
      left: daily ? `Board ${level}/${DAILY.length}` : `Level ${level}`,
      center: past.length + (past.length === 1 ? " move" : " moves"),
      right: `${tidy()}/${shape.colors} tubes`,
    });
    text(ctx, tip(), 180, trayY - 14, 13, stuck ? C.warn : "#d2d9f3");
    buttons = tray(ctx, 360, trayY, theme, [
      { icon: "↶", label: "Undo", count: undos, color: C.violet, disabled: !undos || !past.length },
      { icon: "+", label: "Extra tube", count: extras, color: C.info, disabled: !extras },
      { icon: "↻", label: "Restart level", color: C.gold },
    ]);
    ctx.translate(sx, sy);
    fx.drawOverlay(ctx, sw, sh);
    ctx.translate(-sx, -sy);
  }

  // ---------- Input ----------

  const pointerdown = (e: PointerEvent) => {
    if (blocked()) return;
    keyboard = false;
    const x = (e.offsetX - left) / scale, y = (e.offsetY - top) / scale;
    const tool = buttons.findIndex((r) => hit(r, x, y));
    if (tool >= 0) return tools[tool]();
    const t = room.findIndex((_, i) => Math.abs(x - tubeX(i)) <= pitch / 2 && y <= tubeEnd(i) + 8 && y > tubeEnd(i) + 8 - rowTall);
    if (t >= 0) tapTube(t);
    else picked = -1;
  };

  const step: Record<string, () => number> = { ArrowLeft: () => -1, ArrowRight: () => 1, ArrowUp: () => -perRow, ArrowDown: () => perRow };
  const shortcuts: Record<string, () => void> = { z: undo, u: undo, t: extraTube, r: restart };
  const keydown = (e: KeyboardEvent) => {
    if (blocked() || e.ctrlKey || e.metaKey || e.altKey) return;
    const by = step[e.key];
    if (by) {
      const to = cursor < 0 ? 0 : cursor + by();
      if (to >= 0 && to < room.length) cursor = to;
    } else if (e.key === " " || e.key === "Enter") {
      if (e.repeat) return e.preventDefault();
      if (cursor >= 0) tapTube(cursor);
    } else if (shortcuts[e.key.toLowerCase()] && !e.repeat) shortcuts[e.key.toLowerCase()]();
    else return;
    keyboard = true;
    e.preventDefault();
  };

  canvas.addEventListener("pointerdown", pointerdown);
  window.addEventListener("keydown", keydown);
  open();
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", pointerdown);
    window.removeEventListener("keydown", keydown);
    ctx.restore();
  };
};

export default start;
