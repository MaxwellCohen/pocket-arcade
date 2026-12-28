import { C, Combo, Fx, TAU, accent, backdrop, bar, block, font, hit as inRect, hud, panel, reducedMotion, rrect, text, tray, well } from "../kit";
import type { Rect, TrayButton } from "../kit";
import {
  CELLS, CROWN, LAYOUTS, N, PRISM, around, chores, deal, findMove, hasMatch, isSpecial, landed, levelMoves, levelName, loose,
  parseSave, runs, settle, shuffle, specialPair, squares, swap,
} from "../gemquake";
import type { Collect, Field, Gem, Power, Save, Stop } from "../gemquake";
import type { GameMeta, StartGame } from "../types";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Beat the clock. Every board you clear adds time." },
    { id: "moves", name: "Moves", desc: "No timer. Clear each board before its moves run out." },
    { id: "zen", name: "Zen", desc: "No timer, no limits. Reshape board after board; tap Done when you like." },
  ],
  howTo: [
    "Match 3 or more to meet the goals. Then the board quakes into a new shape.",
    "Match 4, 5, an L or a 2×2 square to make power gems. Tap one twice to fire it, or swap two to combine them.",
    "Break crates by matching beside them, ice by matching on it. Your progress is saved.",
  ],
  keys: ["Arrows + Space to pick/swap", "H R C boosters, S shuffle", "Enter fires gem", "Click or drag to swap"],
};

/** `pace` scales the moves of each board; `extra` is the time a cleared board adds. */
const CFG = {
  easy: { time: 90, extra: 40, pace: 1.5, colors: 4, hint: 3500, thunder: 6, rain: 4, booster: 2000, boosters: 2, bonus: 1, crystal: 0.5 },
  normal: { time: 65, extra: 24, pace: 1.1, colors: 5, hint: 5000, thunder: 8, rain: 8, booster: 3000, boosters: 1, bonus: 1, crystal: 0.3 },
  hard: { time: 46, extra: 20, pace: 1, colors: 5, hint: 8000, thunder: 9, rain: 12, booster: 4500, boosters: 0, bonus: 0, crystal: 0.15 },
};
/** Later boards add a sixth color. */
const SIXTH_COLOR = 6;

type Info = { name: string; tint: string; mult: number };
const COMBOS: Record<string, Info> = {
  "line+line": { name: "CROSSFIRE!", tint: "#71ffbd", mult: 3 },
  "bomb+line": { name: "MEGA CROSS!", tint: "#ff9eee", mult: 4 },
  "bomb+bomb": { name: "BIG BANG!", tint: "#ff834c", mult: 4 },
  "lightning+line": { name: "STORM!", tint: "#ffeb60", mult: 5 },
  "bomb+lightning": { name: "STORM!", tint: "#ffeb60", mult: 5 },
  "lightning+lightning": { name: "SUPERCELL!", tint: "#fff27a", mult: 6 },
  "line+prism": { name: "LASER SHOW!", tint: "#5dffd0", mult: 5 },
  "bomb+prism": { name: "CARPET BOMB!", tint: "#ff6a3d", mult: 5 },
  "lightning+prism": { name: "TEMPEST!", tint: "#b9a8ff", mult: 6 },
  "prism+prism": { name: "SUPERNOVA!", tint: "#ffffff", mult: 10 },
  "seeker+seeker": { name: "SWARM!", tint: "#8dffb0", mult: 3 },
  "line+seeker": { name: "AIR MAIL!", tint: "#8dffb0", mult: 3 },
  "bomb+seeker": { name: "AIR STRIKE!", tint: "#ff834c", mult: 4 },
  "lightning+seeker": { name: "STORM CHASER!", tint: "#ffeb60", mult: 5 },
  "prism+seeker": { name: "FLOCK!", tint: "#b9a8ff", mult: 5 },
};

const NAMES: Record<Power, string> = { row: "Line Gem", column: "Line Gem", bomb: "Bomb Gem", prism: "Prism",
  lightning: "Lightning Gem", seeker: "Seeker", time: "Time Crystal" };
const TINTS: Record<Power, string> = { row: "#71ffbd", column: "#ff9eee", bomb: "#ff834c", prism: "#dfa1ff",
  lightning: "#ffeb60", seeker: "#8dffb0", time: "#63f5ff" };
const BOOSTERS = [
  { key: "KeyH", icon: "⚒", label: "Hammer", tip: "Tap a tile to smash it" },
  { key: "KeyR", icon: "↔", label: "Row", tip: "Tap a tile to clear its row" },
  { key: "KeyC", icon: "↕", label: "Column", tip: "Tap a tile to clear its column" },
  { key: "KeyS", icon: "⟳", label: "Shuffle", tip: "" },
];
const SHUFFLE = 3;
/** Shown on the first board with each new piece. */
const LESSONS: Record<number, string> = {
  2: "Match gems on the ice to break it",
  3: "Match beside a crate to break it",
  4: "Clear below a crown to bring it down",
  6: "Match a chained gem in place to free it",
};
/** Seconds a seeker flies. */
const FLIGHT = 0.38;

type Arc = { path: Path2D; d: number };
type Vfx = { k: "row" | "col" | "ring" | "nova"; i: number; d: number; r: number };
type Beam = { power: Power; i: number; d: number };
type Flight = { from: number; to: number; d: number };
type Phase = "idle" | "swap" | "return" | "clear" | "drop" | "shuffle" | "party" | "quake" | "finish";
const kind = (p: Power) => (p === "row" || p === "column" ? "line" : p);

const colors = ["#ff4072", "#25dfff", "#ffd33c", "#28eda4", "#bb72ff", "#ff8338", "#729aff"];
const ICE = ["#ff9db5", "#9be9ff", "#ffe9a0", "#9ff5d3", "#dcb8ff", "#ffbf96", "#b8ccff"];
const GOLD_GEMS = ["#e0115f", "#0f82e8", "#ffc61a", "#08b86b", "#9b30ff", "#ff6a00", "#3d5afe"];
const cell = 42;
const size = cell * N;
// These also hold for the cells above the board, where new gems start.
const x = (i: number) => ((i & 7) + 0.5) * cell;
const y = (i: number) => ((i >> 3) + 0.5) * cell;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => t * t * (3 - 2 * t);

function sprite(color: string, index: number, metal?: { dark: string; palette: readonly string[] }) {
  const image = document.createElement("canvas");
  image.width = image.height = 132;
  const g = image.getContext("2d")!;
  g.scale(3, 3);
  g.translate(22, index === 2 ? 24 : 22);
  const n = [4, 12, 3, 6, 5, 8, 10, 8][index];
  const prism = index === colors.length;
  const points = Array.from({ length: n }, (_, k) => {
    const a = (k + (index === 5 ? 0.5 : 0)) * Math.PI * 2 / n;
    const r = (index === 6 && k % 2 ? 11 : [18, 15, 19, 16, 17, 16, 18, 17][index]);
    return [Math.sin(a) * r, -Math.cos(a) * r];
  });

  function path(s: number) {
    g.beginPath();
    for (const [px, py] of points) g.lineTo(px * s, py * s);
    g.closePath();
  }

  const palette = metal?.palette ?? colors;
  const face = g.createLinearGradient(-6, -17, 6, 17);
  face.addColorStop(0, "#ffffff");
  face.addColorStop(0.34, color);
  face.addColorStop(1, metal?.dark ?? "#362056");
  path(1);
  g.shadowColor = color + "88";
  g.shadowBlur = 12;
  g.fillStyle = face;
  g.fill();
  g.shadowBlur = 0;
  for (let k = 0; k < n; k++) {
    const [ax, ay] = points[k];
    const [bx, by] = points[(k + 1) % n];
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.lineTo(bx * 0.59, by * 0.59);
    g.lineTo(ax * 0.59, ay * 0.59);
    g.closePath();
    g.fillStyle = prism ? palette[k % palette.length] :
      ["#ffffff77", "#ffffff20", "#120a4740", "#ffffff33"][k % 4];
    g.fill();
  }
  path(1);
  g.lineJoin = "round";
  g.strokeStyle = "#ffffff9c";
  g.lineWidth = 1;
  g.stroke();
  path(0.59);
  g.fillStyle = prism ? "#fff" : face;
  g.fill();
  g.strokeStyle = "#ffffff46";
  g.stroke();
  g.fillStyle = "#fffe";
  g.beginPath();
  g.ellipse(-4, -6, 3.2, 1.3, -0.62, 0, Math.PI * 2);
  g.fill();
  if (metal) {
    g.fillStyle = "#ffffffd0";
    g.beginPath();
    g.ellipse(-7, -11, 2.2, 0.7, -0.5, 0, Math.PI * 2);
    g.fill();
  }
  return image;
}

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, haptic, isPaused, random, daily, skin }) => {
  const pick = (n: number) => Math.floor(random() * n);
  // Bolt kink and fallback spark color are draw-only; keep them off the seeded stream.
  const spark = (n: number) => Math.floor(Math.random() * n);
  const cfg = CFG[difficulty];
  const timed = mode === "classic";
  const counted = mode === "moves";
  const saveKey = `arcade:save:jewels:${mode}:${difficulty}`;
  /** Reduced motion: nothing spins, and the next board appears without the tiles shrinking away. */
  const calm = reducedMotion();
  const fx = new Fx();
  const fever = new Combo(1e9, 3, 5);
  const controls = new AbortController();
  const gemColors = skin === 1 ? ICE : skin === 2 ? GOLD_GEMS : colors;
  const metal = skin === 1 || skin === 2 ? { dark: skin === 1 ? "#243044" : "#6a3c08", palette: gemColors } : undefined;
  const images = [...gemColors, "#fffaff"].map((color, index) => sprite(color, index, metal));
  let glitter = 0;

  let field: Field;
  let collect: Collect[] = [];
  /** Outlines of the board's shape: its rim, its floor, and where gems show. */
  let rim: Path2D, floor: Path2D, mask: Path2D;
  let paths = new Map<Gem, Stop[]>();
  let steps = 0;

  // ---- what one clear does, filled by resolve() ----
  const hit = new Set<number>();
  const consumed = new Set<number>();
  const delay = new Map<number, number>();
  const rewards = new Map<number, Gem>();
  let leaving: number[] = [];
  const arcs: Arc[] = [];
  const vfx: Vfx[] = [];
  const beams: Beam[] = [];
  const flights: Flight[] = [];

  // ---- layout: board + (goals, tray, note) either stacked or in a side column ----
  const TOP = 56, GOALS_H = 40;
  const colW = 216;
  const wideFit = Math.min((h - TOP - 8) / size, (w - 32 - colW) / size);
  // Use the full width in the stacked layout, less the rim, so gems stay near 40px on a 320px phone.
  const stackFit = Math.min((w - 10) / size, (h - TOP - GOALS_H - 74) / size);
  const wide = w > h * 1.1 && wideFit >= stackFit;
  const scale = Math.min(1.6, wide ? wideFit : stackFit);
  let left: number, top: number, goalX: number, goalY: number, trX: number, trY: number, trW: number, noteY: number, noteW: number;
  if (wide) {
    left = (w - (size * scale + 16 + colW)) / 2;
    top = TOP + (h - TOP - 8 - size * scale) / 2;
    trX = left + size * scale + 16;
    trW = colW;
    goalX = trX + colW / 2;
    goalY = top + 20;
    trY = top + 56;
    noteY = trY + 76;
    noteW = colW;
  } else {
    left = (w - size * scale) / 2;
    const room = h - 66 - TOP - GOALS_H - size * scale;
    // On a short screen the slack goes under the board, where it holds one line of tips.
    const snug = room >= 24 && room < 56;
    top = TOP + GOALS_H + (snug ? (room - 24) / 2 : room / 2);
    trW = Math.min(w, 400);
    trX = (w - trW) / 2;
    trY = h - 58;
    goalX = w / 2;
    goalY = TOP + GOALS_H / 2 + (snug ? 0 : Math.max(0, room / 2 - 10) / 2);
    // Without any slack, tips have to cover the goals.
    noteY = room >= 56 ? top + size * scale + room / 4 + 4 : snug ? top + size * scale + 17 : goalY;
    noteW = w - 24;
  }
  let trayRects: Rect[] = [];

  let level = 1, streak = 0, score = 0;
  let boosters = BOOSTERS.map(() => cfg.boosters);
  let moves = 0, movesLeft = 0, movesMax = 1;
  let timeLeft = cfg.time;
  let matched = 0;
  let cascade = 0;
  let armed = -1;
  let madeLightning = false, madeCrystal = false;
  let tipUntil = 0, tipped = false;
  let clock = 0;
  let zapN = 8;
  let mult = 1;
  let curTint = "#fff";
  let pendingBlast = -1;
  let clearBase = 0.18;
  let finishMsg = "";
  /** Rounds of fireworks since the goals were met; 0 while playing. */
  let finale = 0;
  /** A tap during the fireworks skips the rest of them. */
  let hurry = false;
  let bump = 0;
  let frame = 0;
  let last = performance.now();
  const buzzRank = { tap: 0, hit: 1, big: 2 };
  let lastBuzz = 0, lastBuzzRank = 0;
  function buzz(kind: "tap" | "hit" | "big") {
    const t = performance.now();
    if (t - lastBuzz < 100 && buzzRank[kind] <= lastBuzzRank) return;
    lastBuzz = t;
    lastBuzzRank = buzzRank[kind];
    haptic(kind);
  }
  let combo = 0;
  let phase: Phase = "idle";
  let progress = 0;
  let duration = 0;
  let selected = -1;
  let cursor = -1;
  let anchor: { id: number; x: number; y: number } | undefined;
  let origin = -1;
  let from = -1;
  let to = -1;
  let hint: number[] | undefined;
  let idleSince = last;
  let notice = "";
  let noticeUntil = 0;
  // A Daily starts on a shape of its own, the same for everyone.
  const shift = daily ? pick(LAYOUTS.length) : 0;
  const palette = (of: number) => cfg.colors + (of >= SIXTH_COLOR ? 1 : 0);
  const ncol = () => palette(level);

  // ---------- Boards and progress ----------

  function outline() {
    const open = (i: number, dx: number, dy: number) => {
      const cx = (i & 7) + dx, cy = (i >> 3) + dy;
      return cx >= 0 && cx < N && cy >= 0 && cy < N && field.open[cy * N + cx];
    };
    /** The open cells grown by `grow`, rounded only at the shape's own corners. */
    const shape = (grow: number, r: number) => {
      const path = new Path2D();
      field.open.forEach((on, i) => {
        if (!on) return;
        const corner = (dx: number, dy: number) => open(i, dx, 0) || open(i, 0, dy) ? 0 : r;
        path.roundRect(x(i) - cell / 2 - grow, y(i) - cell / 2 - grow, cell + 2 * grow, cell + 2 * grow,
          [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]);
      });
      return path;
    };
    rim = shape(5, 14);
    floor = shape(2.5, 12);
    mask = shape(2, 11);
  }

  /** Up to n plain gems, picked at random, become power gems. */
  function gift(n: number) {
    const plain = shuffled(field.gems.flatMap((gem, i) => gem && gem.color >= 0 && !gem.power && !gem.chain ? [i] : []));
    for (const i of plain.slice(0, n)) {
      const power = (["row", "column", "bomb", "seeker"] as const)[pick(4)];
      field.gems[i] = { ...field.gems[i]!, power };
      showPower(power, i);
    }
  }

  function openBoard() {
    const dealt = deal(level + shift, ncol(), pick);
    field = dealt;
    collect = dealt.collect;
    movesMax = movesLeft = Math.round(levelMoves(level + shift) * cfg.pace);
    finale = 0;
    hurry = false;
    outline();
    gift(Math.min(3, streak));
    hint = findMove(field);
  }

  function save(over = false) {
    if (daily) return;
    const state: Save = { level, boosters, run: over ? undefined : { score, streak, moves, movesLeft, timeLeft, cascade, fever: Math.max(0, fever.fever), field, collect } };
    try { localStorage.setItem(saveKey, JSON.stringify(state)); } catch {}
  }

  function load() {
    let saved: Save | undefined;
    if (!daily) try { saved = parseSave(localStorage.getItem(saveKey), palette); } catch {}
    if (saved) ({ level, boosters } = saved);
    const run = restarting ? undefined : saved?.run;
    if (!run) return openBoard();
    ({ score, streak, moves, movesLeft, timeLeft, cascade, field, collect } = run);
    fever.fever = run.fever;
    movesMax = Math.max(movesLeft, Math.round(levelMoves(level) * cfg.pace));
    outline();
    if (!(hint = findMove(field))) {
      shuffle(field, ncol(), pick);
      hint = findMove(field);
    }
    setScore(score);
  }

  /** What the goal chips show; `color` is set for gems to collect. */
  function goals() {
    const { ice, crates, crowns } = chores(field);
    return [
      ...collect.map(({ color, left }) => ({ kind: "gem", color, left })),
      { kind: "ice", color: 0, left: ice },
      { kind: "crate", color: 0, left: crates },
      { kind: "crown", color: 0, left: crowns },
    ];
  }
  /** The kinds of goal this board started with, so a finished one stays on show. */
  let asked: string[] = [];
  const won = () => goals().every((goal) => goal.left <= 0);

  function enter(next: Phase, seconds: number) {
    phase = next;
    progress = 0;
    duration = seconds;
  }

  // ---------- Matches and powers ----------

  function pop(i: number, count: number, tint?: string) {
    fx.burst(x(i), y(i), tint ?? gemColors[field.gems[i]?.color ?? 0] ?? gemColors[spark(gemColors.length)], count, 170);
  }

  function announce(name: string, tint: string, i: number) {
    const half = name.length * 5.5;
    if (name) fx.popup(Math.max(half, Math.min(size - half, x(i))), y(i) - 16, name, tint);
    fx.ring(x(i), y(i), tint, 44);
    fx.burst(x(i), y(i), tint, 10);
  }

  /** Names each kind of power gem once a run; after that a spark is enough. */
  const named = new Set<string>();
  function showPower(power: Power, i: number) {
    const name = NAMES[power];
    announce(named.has(name) ? "" : name, TINTS[power], i);
    named.add(name);
  }

  /** A power gem may take the place of the gem cleared here. */
  const vacant = (i: number) => !rewards.has(i) && (field.gems[i]?.color ?? CROWN) >= PRISM;

  function createPower(i: number, power: Power) {
    rewards.set(i, { color: power === "prism" ? PRISM : field.gems[i]!.color, power });
    showPower(power, i);
  }

  /** Clears every match, and makes the power gem each one earns. */
  function reward() {
    const lines = runs(field);
    const swapped = (cells: number[]) => phase === "swap" ? [to, from].find((i) => cells.includes(i)) : undefined;
    const strong = new Set<number>();
    while (lines.length) {
      let longest = lines.pop()!;
      const group = new Set(longest);
      let junction = -1;
      for (let k = lines.length - 1; k >= 0; k--) {
        const cross = lines[k].find((i) => group.has(i));
        if (cross === undefined) continue;
        junction = cross;
        const line = lines.splice(k, 1)[0];
        if (line.length > longest.length) longest = line;
        for (const i of line) group.add(i);
        k = lines.length;
      }
      for (const i of group) add(i);
      if (cascade > 0) {
        cascade--;
        const i = longest[longest.length >> 1];
        if (vacant(i)) createPower(i, (["row", "column", "bomb", "seeker"] as const)[pick(4)]);
      }
      if (longest.length < 4 && junction < 0) continue;
      for (const i of group) strong.add(i);
      const power = longest.length >= 5 ? "prism" : junction >= 0 ? "bomb" : longest[1] - longest[0] === 1 ? "row" : "column";
      const best = power === "bomb" ? junction : swapped(longest) ?? longest[longest.length >> 1];
      const at = vacant(best) ? best : [...group].find(vacant);
      if (at !== undefined) createPower(at, power);
    }
    for (const square of squares(field)) {
      const spent = square.some((i) => strong.has(i));
      for (const i of square) {
        add(i);
        strong.add(i);
      }
      const best = swapped(square) ?? square[0];
      const at = vacant(best) ? best : square.find(vacant);
      if (!spent && at !== undefined) createPower(at, "seeker");
    }
    // A match also cracks the crates beside it.
    for (const i of [...hit]) for (const j of around(i)) if (field.crates[j]) add(j, 0.04);
  }

  /** Add a cell to the hit set; its clear animation starts `d` seconds in. */
  function add(i: number, d = 0) {
    if (!field.crates[i] && (field.gems[i]?.color ?? CROWN) === CROWN) return;
    hit.add(i);
    if (!delay.has(i)) delay.set(i, Math.min(d, 1.3));
  }

  function bolt(a: number, b: number, d: number) {
    const path = new Path2D();
    path.moveTo(x(a), y(a));
    for (let k = 1; k < 7; k++) {
      path.lineTo(x(a) + (x(b) - x(a)) * k / 7 + spark(15) - 7, y(a) + (y(b) - y(a)) * k / 7 + spark(15) - 7);
    }
    path.lineTo(x(b), y(b));
    arcs.push({ path, d });
  }

  function blast(i: number, reach: number, d: number, pace = 0.03) {
    for (let r = Math.max(0, (i >> 3) - reach); r <= Math.min(N - 1, (i >> 3) + reach); r++) {
      for (let k = Math.max(0, (i & 7) - reach); k <= Math.min(N - 1, (i & 7) + reach); k++) {
        add(r * N + k, d + Math.hypot(r - (i >> 3), k - (i & 7)) * pace);
      }
    }
  }

  function sweep(i: number, power: "row" | "column", d: number) {
    for (let k = 0; k < N; k++) {
      if (power === "row") add((i & 56) + k, d + Math.abs(k - (i & 7)) * 0.025);
      else add((i & 7) + k * N, d + Math.abs(k - (i >> 3)) * 0.025);
    }
  }

  /** The tile a seeker flies to: something the goals still need, or else any gem. */
  function target() {
    const free = field.open.flatMap((on, i) => on && !hit.has(i) && (field.crates[i] || (field.gems[i]?.color ?? CROWN) >= PRISM) ? [i] : []);
    const wanted = free.filter((i) => field.crates[i] || field.ice[i] || field.gems[i]!.chain);
    // Clearing the way under a crown brings it down.
    const under = free.filter((i) => field.gems.some((gem, j) => gem?.color === CROWN && j < i && (i - j) % N === 0));
    const colored = free.filter((i) => collect.some((want) => want.left > 0 && want.color === field.gems[i]?.color));
    const from = [wanted, under, colored, free].find((cells) => cells.length);
    return from ? from[pick(from.length)] : -1;
  }

  /** A seeker leaves cell i and lands on its target, with the power it carries. */
  function fly(i: number, d: number, carry?: Power) {
    const goal = target();
    if (goal < 0) return;
    flights.push({ from: i, to: goal, d });
    add(goal, d + FLIGHT);
    if (carry) fire(carry, goal, d + FLIGHT);
  }

  function fire(power: Power, i: number, d: number, color?: number) {
    beams.push({ power, i, d });
    if (power === "row" || power === "column") sweep(i, power, d);
    else if (power === "bomb") blast(i, 1, d + 0.04, 0);
    else if (power === "seeker") {
      for (const j of around(i)) add(j, d + 0.04);
      fly(i, d + 0.08);
    } else if (power === "lightning") {
      const cells = shuffled(targets().filter((j) => !hit.has(j))).slice(0, zapN);
      cells.forEach((j, k) => {
        bolt(k ? cells[k - 1] : i, j, d + k * 0.04);
        add(j, d + (k + 1) * 0.04);
      });
    } else if (power === "prism") {
      const chosen = color ?? mostCommon();
      field.gems.forEach((gem, j) => { if (gem?.color === chosen) add(j, d + 0.05); });
    }
  }

  /** Every cell that holds something to clear. */
  const targets = () => field.open.flatMap((_, i) => field.crates[i] || (field.gems[i]?.color ?? CROWN) >= PRISM ? [i] : []);

  function mostCommon() {
    const counts = new Uint8Array(colors.length);
    let best = 0;
    field.gems.forEach((gem, i) => {
      if (gem && gem.color >= 0 && !hit.has(i) && ++counts[gem.color] > counts[best]) best = gem.color;
    });
    return best;
  }

  function shuffled(list: number[]) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = pick(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /** Two power gems swapped into each other: build the combined effect. */
  function merge() {
    const pa = field.gems[from]!.power!;
    const pb = field.gems[to]!.power!;
    const key = [kind(pa), kind(pb)].sort().join("+");
    const at = to;
    consumed.add(from).add(to);
    add(from);
    add(to);
    /** The power that is not `p` (or `p` itself, when both are). */
    const besides = (p: string) => kind(pa) === p ? pb : pa;
    const line = (): Power => (random() < 0.5 ? "row" : "column");
    // convert-and-fire: every cell in `cells` gets a power and fires in sequence
    const sequence = (cells: number[], make: () => Power, step: number) => cells.forEach((j, k) => {
      const gem = field.gems[j];
      const d = 0.1 + k * step;
      add(j, d);
      if (gem && !gem.chain) field.gems[j] = { ...gem, power: make() };
      else fire(make(), j, d);
    });
    if (key === "line+line") {
      sweep(at, "row", 0);
      sweep(at, "column", 0);
      vfx.push({ k: "row", i: at, d: 0, r: 12 }, { k: "col", i: at, d: 0, r: 12 });
    } else if (key === "bomb+line") {
      for (let dd = -1; dd <= 1; dd++) {
        if ((at >> 3) + dd >= 0 && (at >> 3) + dd < N) sweep(at + dd * N, "row", 0);
        if ((at & 7) + dd >= 0 && (at & 7) + dd < N) sweep(at + dd, "column", 0);
      }
      vfx.push({ k: "row", i: at, d: 0, r: cell * 3 }, { k: "col", i: at, d: 0, r: cell * 3 });
    } else if (key === "bomb+bomb") {
      blast(at, 2, 0);
      vfx.push({ k: "ring", i: at, d: 0, r: 150 }, { k: "ring", i: at, d: 0.12, r: 110 });
      pendingBlast = at;
    } else if (key === "bomb+lightning" || key === "lightning+line") {
      const picks = shuffled(targets().filter((i) => !hit.has(i))).slice(0, 8);
      picks.forEach((j, k) => bolt(k ? picks[k - 1] : at, j, 0.08 + k * 0.08));
      sequence(picks, () => (key === "bomb+lightning" ? "bomb" : line()), 0.08);
      vfx.push({ k: "ring", i: at, d: 0, r: 90 });
    } else if (key === "lightning+lightning") {
      zapN = 16;
      fire("lightning", at, 0);
      vfx.push({ k: "ring", i: at, d: 0, r: 120 }, { k: "ring", i: at, d: 0.2, r: 160 });
    } else if (key === "seeker+seeker") {
      for (let k = 0; k < 3; k++) fly(at, k * 0.1);
    } else if (key === "prism+prism") {
      for (const i of targets()) add(i, Math.hypot(x(i) - x(at), y(i) - y(at)) / 420);
      vfx.push({ k: "nova", i: at, d: 0, r: size * 1.1 }, { k: "ring", i: at, d: 0.15, r: 200 });
    } else if (key.includes("prism")) {
      const other = besides("prism");
      const color = mostCommon();
      const cells = shuffled(targets().filter((i) => field.gems[i]?.color === color && !hit.has(i)));
      if (other === "lightning") zapN = 3;
      sequence(cells, () => (kind(other) === "line" ? line() : other), Math.min(0.07, 0.7 / Math.max(1, cells.length)));
      vfx.push({ k: "ring", i: at, d: 0, r: 140 });
    } else {
      // A seeker carries the other power to where it is needed.
      const other = besides("seeker");
      for (const j of around(at)) add(j, 0.04);
      fly(at, 0.05, other);
      if (kind(other) === "line") fire(other === "row" ? "column" : "row", flights[0]?.to ?? at, 0.05 + FLIGHT);
    }
    mult = COMBOS[key].mult;
    curTint = COMBOS[key].tint;
    return COMBOS[key];
  }

  /** What the swap (or the last fall) sets off by itself. */
  function react(): Info | void {
    const a = field.gems[from], b = field.gems[to];
    if (phase === "swap" && isSpecial(a) && isSpecial(b)) return merge();
    const other = phase !== "swap" ? undefined : a?.power === "prism" ? b : b?.power === "prism" ? a : undefined;
    if (!other || other.color < 0) return reward();
    add(from);
    add(to);
    const prism = a?.power === "prism" ? from : to;
    consumed.add(prism);
    fire("prism", prism, 0, other.color);
  }

  /**
   * Clears what `plan` hits, with everything that sets off, and scores it.
   * False when nothing is hit. Boosters and the finale are `free`: no move.
   */
  function resolve(plan: () => Info | void = react, free = false) {
    hit.clear();
    rewards.clear();
    consumed.clear();
    delay.clear();
    leaving = [];
    arcs.length = vfx.length = beams.length = flights.length = 0;
    zapN = 8;
    mult = 1;
    const info = plan();
    if (!hit.size) return false;
    const turn = !combo && !free;
    if (turn) {
      moves++;
      movesLeft = Math.max(0, movesLeft - 1);
    }
    if (!combo) {
      matched = 0;
      madeLightning = madeCrystal = false;
      fever.reset();
    }
    const matching = plan === react && !info && !beams.length;
    if (matching) matched += hit.size;
    const focus = hit.has(to) && !combo ? to : hit.values().next().value!;
    if (matching && !madeLightning && matched >= cfg.thunder) {
      const i = [...hit].find(vacant);
      if (i !== undefined) createPower(i, "lightning");
      madeLightning = i !== undefined;
    }
    if (timed && !finale && !madeCrystal && combo >= 1 && random() < (combo >= 2 ? 0.55 : 0.2) * cfg.crystal) {
      const i = [...hit].find(vacant);
      if (i !== undefined) createPower(i, "time");
      madeCrystal = i !== undefined;
    }

    // Grows while it runs: a power gem that is hit fires too.
    for (const i of hit) {
      const gem = field.gems[i];
      if (!gem?.power || gem.chain || consumed.has(i)) continue;
      if (gem.power === "time") {
        if (timed) timeLeft += 10;
        announce("+10s", TINTS.time, i);
      } else fire(gem.power, i, delay.get(i) ?? 0);
    }
    const special = !!info || beams.length > 0;
    combo++;
    if (timed && !finale && combo >= 3) timeLeft += cfg.bonus;
    if (fever.hit()) announce("Fever ×2", "#ff965e", focus);
    if (turn && moves % cfg.rain === 0) {
      cascade += 3;
      announce("Rainbow Cascade", "#ffa5ea", focus);
    }
    const points = hit.size * 5 * (finale ? 1 : Math.min(combo, 10)) * (fever.fever > 0 ? 2 : 1) * mult;
    addScore(points, focus);
    buzz(hit.size >= 30 || combo >= 4 ? "big" : combo >= 2 || special ? "hit" : "tap");
    fx.popup(Math.max(38, Math.min(size - 38, x(focus))), y(focus), "+" + points, info?.tint ?? C.gold, !!info);
    if (info) {
      fx.banner(info.name, info.tint, "x" + info.mult + " points");
      fx.flash(info.tint);
      fx.hitStop(0.06);
      fx.punch(0.05);
      fx.shake(12);
      fx.ring(x(focus), y(focus), info.tint, 140);
      fx.burst(x(focus), y(focus), info.tint, 30, 280);
    } else if (special || combo >= 3 || hit.size >= 5) {
      fx.shake(special ? 5 : 3);
      fx.punch(special ? 0.02 : 0.01);
    }
    clearBase = special ? 0.27 : 0.18;
    const maxD = Math.max(0, ...delay.values(), ...arcs.map((a) => a.d), ...vfx.map((v) => v.d), ...flights.map((f) => f.d + FLIGHT));
    enter("clear", clearBase + maxD + (arcs.length || vfx.length ? 0.12 : 0));
    return true;
  }

  function say(message: string, seconds: number) {
    notice = message;
    noticeUntil = clock + seconds * 1000;
  }

  function addScore(points: number, at: number) {
    for (let k = Math.floor(score / cfg.booster) + 1; k <= Math.floor((score + points) / cfg.booster); k++) {
      const { label } = BOOSTERS[k % BOOSTERS.length];
      boosters[k % BOOSTERS.length]++;
      announce("+1 " + label, "#ffc35e", at);
    }
    setScore(score += points);
  }

  /** The hits land: crates crack, chains break, ice melts, gems leave. */
  function breakHits() {
    const before = goals().map((goal) => goal.left);
    for (const i of leaving) field.gems[i] = undefined;
    for (const i of hit) {
      if (field.crates[i]) {
        field.crates[i]--;
        fx.debris(x(i), y(i), "#c98d4b", 6);
        continue;
      }
      const gem = field.gems[i]!;
      pop(i, Math.max(1, Math.min(6, Math.floor(150 / hit.size))));
      if (gem.chain && !rewards.has(i)) {
        field.gems[i] = { ...gem, chain: false };
        fx.debris(x(i), y(i), "#c3cbe6", 6);
        continue;
      }
      field.gems[i] = rewards.get(i);
      for (const want of collect) if (want.color === gem.color && want.left > 0) want.left--;
      if (field.ice[i]) {
        field.ice[i]--;
        fx.debris(x(i), y(i), "#c9f4ff", 5);
      }
    }
    if (goals().some((goal, k) => goal.left < before[k])) bump = 1;
  }

  function drop() {
    breakHits();
    ({ paths, steps } = settle(field, () => ({ color: pick(ncol()) })));
    enter("drop", steps ? fallTime(steps) / 0.8 : 0.06);
  }

  // Gems speed up as they fall: step s is reached when 11t + 18t² = s.
  const fallTime = (s: number) => (Math.sqrt(121 + 72 * s) - 11) / 36;

  /** Crowns at the bottom leave the board. */
  function bringDown() {
    const down = landed(field);
    if (!down.length) return false;
    hit.clear();
    rewards.clear();
    arcs.length = vfx.length = beams.length = flights.length = 0;
    leaving = down;
    for (const i of down) {
      addScore(500, i);
      fx.popup(x(i), y(i) - 20, "+500", C.gold, true);
      fx.burst(x(i), y(i), C.gold, 18, 240);
    }
    buzz("big");
    enter("clear", 0.32);
    return true;
  }

  /** The goals are met: leftover moves become fireworks, then the board quakes. */
  function celebrate() {
    const loaded = field.gems.some(isSpecial);
    if (!finale) {
      const spare = counted ? movesLeft : 3;
      const bonus = 500 + 100 * Math.min(level, 20) + 50 * Math.max(0, spare - 8);
      addScore(bonus, 27);
      movesLeft = 0;
      gift(Math.min(8, spare));
      fx.banner("BOARD CLEARED!", C.good, "+" + bonus.toLocaleString());
      buzz("big");
      combo = 0;
      finale = 1;
      enter("party", 0.5);
    } else if (loaded && finale < 2 && !hurry) {
      finale++;
      resolve(() => shuffled(field.gems.flatMap((gem, i) => isSpecial(gem) ? [i] : [])).forEach((i, k) => add(i, k * 0.06)), true);
    } else {
      // Skipping costs nothing: what did not fire still pays.
      if (hurry) addScore(40 * field.gems.filter(isSpecial).length, 27);
      hurry = false;
      fx.banner("QUAKE!", theme.a, levelName(level + shift + 1));
      fx.shake(14);
      buzz("big");
      enter("quake", calm ? 0.4 : 0.8);
    }
  }

  function nextBoard() {
    level++;
    streak++;
    if (timed) timeLeft += cfg.extra;
    openBoard();
    teach();
    save();
  }

  function teach() {
    asked = goals().filter((goal) => goal.left > 0).map((goal) => goal.kind + goal.color);
    if (!daily && LESSONS[level]) say(LESSONS[level], 4);
  }

  function finish(msg: string, tone: string = theme.a) {
    finishMsg = msg;
    buzz("big");
    enter("finish", 0.5);
    fx.banner(msg.toUpperCase(), tone);
    selected = cursor = armed = -1;
    anchor = undefined;
    save(true);
  }

  // ---------- Input ----------

  function arm(k: number) {
    selected = -1;
    anchor = undefined;
    if (!boosters[k]) return;
    if (k === SHUFFLE) {
      boosters[k]--;
      armed = -1;
      enter("shuffle", 0.7);
    } else armed = armed === k ? -1 : k;
  }

  function choose(i: number) {
    const gem = field.gems[i];
    if (armed >= 0) {
      const tool = armed;
      combo = 0;
      from = to = i;
      if (resolve(() => tool ? fire(tool === 1 ? "row" : "column", i, 0) : add(i), true)) {
        boosters[tool]--;
        armed = -1;
      }
    } else if (selected === i && gem?.power) {
      selected = -1;
      from = to = i;
      combo = 0;
      resolve(() => add(i));
    } else if (!loose(gem)) {
      selected = -1;
      say(gem ? "Match a chained gem in place to free it" : "Match beside a crate to break it", 2);
    } else if (selected >= 0 && around(selected).includes(i)) {
      from = selected;
      to = i;
      selected = -1;
      combo = 0;
      notice = "";
      enter("swap", 0.12);
    } else selected = selected === i ? -1 : i;
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      if (e.type === "pointercancel" || e.type === "pointerup") anchor = undefined;
      return;
    }
    if (finale && phase !== "quake" && e.type === "pointerdown") hurry = true;
    // A new touch does not wait for a refused swap to slide back.
    if (phase === "return" && e.isPrimary && e.type === "pointerdown" && !(timed && timeLeft <= 0)) {
      swap(field, from, to);
      phase = "idle";
    }
    if (!e.isPrimary || phase !== "idle") return;
    if (e.type === "pointercancel") {
      anchor = undefined;
      return;
    }
    if (e.type === "pointerdown") {
      cursor = -1;
      const button = trayRects.findIndex((r) => inRect(r, e.offsetX, e.offsetY));
      if (button >= 0) return button < BOOSTERS.length ? arm(button) : finish("Nice session!");
      const cx = Math.floor((e.offsetX - left) / (scale * cell));
      const cy = Math.floor((e.offsetY - top) / (scale * cell));
      if (cx < 0 || cy < 0 || cy >= N || cx >= N || !field.open[cy * N + cx]) return;
      canvas.setPointerCapture(e.pointerId);
      anchor = { id: e.pointerId, x: e.offsetX, y: e.offsetY };
      origin = cy * N + cx;
    } else if (anchor?.id === e.pointerId) {
      const dx = e.offsetX - anchor.x;
      const dy = e.offsetY - anchor.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 13 * scale) {
        const dest = origin + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : N * Math.sign(dy));
        anchor = undefined;
        if (armed >= 0 || !around(origin).includes(dest) || !field.open[dest]) return;
        if (loose(field.gems[origin])) selected = origin;
        choose(selected === origin ? dest : origin);
      } else if (e.type === "pointerup") {
        anchor = undefined;
        choose(origin);
      }
    }
  }

  const dirs: Record<string, number> = { ArrowUp: -N, ArrowDown: N, ArrowLeft: -1, ArrowRight: 1 };
  /** The next open cell from i in a direction, across holes. */
  function stepTo(i: number, d: number) {
    for (let j = i; around(j).includes(j + d);) {
      j += d;
      if (field.open[j]) return j;
    }
    return i;
  }

  function key(e: KeyboardEvent) {
    if (isPaused() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (finale && phase !== "quake" && e.code === "Space") hurry = true;
    const booster = BOOSTERS.findIndex((b) => b.key === e.code);
    if (phase !== "idle" || !(e.code in dirs || e.code === "Space" || e.code === "Enter" || booster >= 0)) return;
    e.preventDefault();
    anchor = undefined;
    if (cursor < 0 || !field.open[cursor]) cursor = field.open.indexOf(true, 27);
    if (e.code === "Enter") {
      if (field.gems[selected]?.power) choose(selected);
    } else if (booster >= 0) arm(booster);
    else if (e.code === "Space") choose(cursor);
    else cursor = stepTo(cursor, dirs[e.code]);
  }

  // ---------- Time ----------

  /** `dt` drives the animation. The clock runs on `real` time, so slow frames do not stretch it. */
  function update(dt: number, real: number) {
    clock += dt * 1000;
    bump = Math.max(0, bump - dt * 4);
    fever.tick(dt);
    if (timed && !finale && phase !== "finish") timeLeft = Math.max(0, timeLeft - real);
    fx.danger = phase === "finish" || finale ? 0 : timed && timeLeft <= 8 ? 1 : counted && movesLeft <= 3 ? 0.6 : 0;

    if (phase === "idle") {
      if (timed && timeLeft <= 0) finish("Time’s up!");
      return;
    }
    const before = progress;
    progress = clamp(progress + dt * (hurry ? 8 : finale && phase !== "quake" ? 1.6 : 1) / duration);
    if (phase === "finish") {
      for (let i = 0; i < CELLS; i++) {
        const late = Math.hypot(x(i) - size / 2, y(i) - size / 2) / 370;
        if (field.gems[i] && before < late && progress >= late) pop(i, 2);
      }
      return;
    }
    if (before < 0.5 && progress >= 0.5) {
      if (phase === "shuffle") shuffle(field, ncol(), pick);
      if (phase === "quake") {
        nextBoard();
        fx.shake(8);
      }
    }
    if (progress < 1) return;
    if (phase === "clear") return drop();
    if (phase === "party") return celebrate();
    if (phase === "swap" || phase === "return") swap(field, from, to);
    if (phase === "swap") {
      if (!resolve()) enter("return", 0.12);
      return;
    }
    if (phase === "drop" || phase === "shuffle") {
      if (pendingBlast >= 0) {
        const at = pendingBlast;
        pendingBlast = -1;
        const again = () => {
          blast(at, 2, 0);
          vfx.push({ k: "ring", i: at, d: 0, r: 170 });
          curTint = COMBOS["bomb+bomb"].tint;
          mult = 3;
        };
        if (resolve(again)) return;
      }
      phase = "drop";
      if (hasMatch(field) && resolve()) return;
      if (bringDown()) return;
      if (won()) return celebrate();
      if (counted && !movesLeft) return finish("Out of moves!");
      hint = findMove(field);
      if (!hint) {
        fx.banner("SHUFFLING", C.info, "No moves left");
        if (timed) timeLeft += 0.85;
        enter("shuffle", 0.85);
        return;
      }
    }
    if (timed && timeLeft <= 0) return finish("Time’s up!");
    phase = "idle";
    if (!tipUntil && field.gems.some(isSpecial)) tipUntil = clock + 5000;
    if (!tipped) {
      const two = specialPair(field);
      if (two) {
        tipped = true;
        hint = two;
        say("Swap two power gems to combine them!", 6);
      }
    }
    idleSince = last;
    save();
  }

  // ---------- Drawing ----------

  function box(px: number, py: number, width: number, height: number, r: number, fill: string | CanvasGradient) {
    rrect(c, px, py, width, height, r);
    c.fillStyle = fill;
    c.fill();
  }

  function drawPower(power: Power) {
    c.lineWidth = 2;
    c.strokeStyle = "#fff";
    c.fillStyle = "#120f32";
    c.beginPath();
    if (power === "bomb") {
      c.arc(0, 1, 7, 0, TAU);
      c.fill();
      c.moveTo(1, -6);
      c.quadraticCurveTo(3, -13, 8, -9);
      c.stroke();
      c.fillStyle = "#fffda5";
      c.fillRect(7, -11, 4, 4);
    } else if (power === "prism") {
      c.rotate(calm ? 0 : last * 0.002);
      for (let k = 0; k < 8; k++) {
        const r = k % 2 ? 3.5 : 10;
        c.lineTo(0, -r);
        c.rotate(Math.PI / 4);
      }
      c.fillStyle = "#7b43ee";
      c.fill();
    } else if (power === "seeker") drawSeeker(last * 0.006);
    else if (power === "lightning") {
      for (const [px, py] of [[3, -13], [-8, 2], [-1, 2], [-3, 13], [8, -3], [1, -3]]) c.lineTo(px, py);
      c.closePath();
      c.lineJoin = "round";
      c.fillStyle = "#ffe14d";
      c.stroke();
      c.fill();
    } else if (power === "time") {
      c.arc(0, 0, 9, 0, TAU);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(0, -5);
      c.lineTo(0, 0);
      c.lineTo(4, 2);
      c.stroke();
    } else {
      if (power === "column") c.rotate(Math.PI / 2);
      c.moveTo(-5, -2);
      for (let k = 0; k < 2; k++) {
        c.lineTo(-5, -2);
        c.lineTo(-5, -6);
        c.lineTo(-13, 0);
        c.lineTo(-5, 6);
        c.lineTo(-5, 2);
        c.lineTo(5, 2);
        c.rotate(Math.PI);
      }
      c.closePath();
      c.fill();
      c.stroke();
    }
  }

  /** Four spinning blades around a hub. */
  function drawSeeker(turn: number) {
    c.save();
    c.rotate(calm ? 0 : turn);
    c.beginPath();
    for (let k = 0; k < 4; k++) {
      c.moveTo(0, 0);
      c.quadraticCurveTo(11, -11, 12, 0);
      c.quadraticCurveTo(8, 3, 0, 0);
      c.rotate(Math.PI / 2);
    }
    c.lineJoin = "round";
    c.lineWidth = 3;
    c.strokeStyle = "#0d3b2c";
    c.stroke();
    c.fillStyle = TINTS.seeker;
    c.fill();
    c.beginPath();
    c.arc(0, 0, 3.5, 0, TAU);
    c.fillStyle = "#fff";
    c.fill();
    c.restore();
  }

  function drawIce(px: number, py: number, layers: number) {
    box(px - 20, py - 20, 40, 40, 9, layers > 1 ? "#a9e6ffd0" : "#7fd4ff66");
    c.lineWidth = layers > 1 ? 2.5 : 1.5;
    c.strokeStyle = "#e6fbff";
    c.stroke();
    c.beginPath();
    c.moveTo(px - 15, py - 6);
    c.lineTo(px - 6, py - 15);
    c.moveTo(px + 6, py + 15);
    c.lineTo(px + 15, py + 6);
    if (layers > 1) {
      c.moveTo(px - 15, py);
      c.lineTo(px, py - 15);
      c.moveTo(px, py + 15);
      c.lineTo(px + 15, py);
    }
    c.stroke();
  }

  function drawCrate(px: number, py: number, hits: number) {
    block(c, px - 19, py - 19, 38, 38, hits > 1 ? "#8794b8" : "#c98d4b", { r: 6, lip: 5, gloss: 0.3 });
    c.strokeStyle = hits > 1 ? "#4a5474" : "#7c4d20";
    c.lineWidth = 2.5;
    rrect(c, px - 13, py - 13, 26, 22, 3);
    c.stroke();
    c.beginPath();
    c.moveTo(px - 12, py - 12);
    c.lineTo(px + 12, py + 8);
    c.moveTo(px + 12, py - 12);
    c.lineTo(px - 12, py + 8);
    c.stroke();
  }

  function drawCrown(px: number, py: number) {
    c.beginPath();
    for (const [dx, dy] of [[-15, 11], [-17, -7], [-8, 0], [0, -14], [8, 0], [17, -7], [15, 11]]) c.lineTo(px + dx, py + dy);
    c.closePath();
    c.lineJoin = "round";
    c.lineWidth = 4;
    c.strokeStyle = "#7a4a05";
    c.stroke();
    c.fillStyle = C.gold;
    c.fill();
    c.fillStyle = "#fff3c4";
    c.fillRect(px - 13, py + 5, 26, 2.5);
    c.beginPath();
    for (const [dx, dy] of [[-17, -8], [0, -15], [17, -8]]) {
      c.moveTo(px + dx + 3, py + dy);
      c.arc(px + dx, py + dy, 3, 0, TAU);
    }
    c.fillStyle = "#ff5f8f";
    c.fill();
  }

  function drawChain() {
    c.setLineDash([5, 3]);
    for (const [width, color] of [[6, "#2a3050"], [3, "#c3cbe6"]] as const) {
      c.beginPath();
      c.moveTo(-17, -17);
      c.lineTo(17, 17);
      c.moveTo(17, -17);
      c.lineTo(-17, 17);
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    }
    c.setLineDash([]);
  }

  /** How big the tiles are at cell i while the board quakes: down to 0 and back, from the center out. */
  function tremor(i: number) {
    if (phase !== "quake" || calm) return 1;
    const late = Math.hypot(x(i) - size / 2, y(i) - size / 2) / 700;
    return progress < 0.5 ? 1 - ease(clamp((progress - late * 0.5) * 4)) : ease(clamp((progress - 0.5 - late * 0.5) * 4));
  }

  /** Where a falling gem is, in board units, and whether it has landed. */
  function falling(stops: Stop[], i: number) {
    const t = progress * duration;
    const s = 11 * t + 18 * t * t;
    const k = stops.findIndex((stop) => stop.at > s);
    if (k < 0) return { px: x(i), py: y(i), since: t - fallTime(stops.at(-1)!.at) };
    // Refills wait above the board until it is their turn.
    if (!k) return { px: x(stops[0].cell), py: y(stops[0].cell), since: -1 };
    const a = stops[k - 1].cell, b = stops[k].cell;
    const u = clamp(s - (stops[k].at - 1));
    return { px: x(a) + (x(b) - x(a)) * u, py: y(a) + (y(b) - y(a)) * u, since: -1 };
  }

  function drawGem(i: number, pulse: number) {
    const gem = field.gems[i];
    if (!gem) return;
    let px = x(i);
    let py = y(i);
    let zoom = i === selected || (anchor && i === origin) ? 1.1 : gem.power ? 1 + pulse * 0.08 : 1;
    let squash = 0;
    const stops = phase === "drop" ? paths.get(gem) : undefined;
    if (stops?.length === 1) zoom = ease(progress);
    else if (stops) {
      const at = falling(stops, i);
      ({ px, py } = at);
      squash = at.since < 0 ? -0.06 : at.since < 0.1 ? 0.12 * Math.sin(at.since * Math.PI / 0.1) : 0;
    } else if ((phase === "swap" || phase === "return") && (i === from || i === to)) {
      const j = i === from ? to : from;
      px += (x(j) - px) * ease(progress);
      py += (y(j) - py) * ease(progress);
      zoom += Math.sin(progress * Math.PI) * (i === from ? 0.13 : -0.14);
    } else if (phase === "clear" && leaving.includes(i)) {
      py += ease(progress) * cell;
    } else if (phase === "clear" && hit.has(i) && (!gem.chain || rewards.has(i))) {
      const lp = clamp((progress * duration - (delay.get(i) ?? 0)) / clearBase);
      zoom = 1 + 0.24 * Math.sin(lp * Math.PI) - ease(clamp((lp - 0.32) / 0.68));
    } else if (phase === "shuffle" && loose(gem)) {
      zoom = Math.abs(Math.cos(progress * Math.PI));
    } else if (phase === "quake") {
      zoom *= tremor(i);
    } else if (phase === "finish") {
      const d = Math.hypot(px - size / 2, py - size / 2) / 370;
      zoom = 1 - ease(clamp((progress - d) * 5));
    }
    if (zoom <= 0) return;
    c.save();
    c.translate(px, py);
    c.scale(zoom * (1 + squash), zoom * (1 - squash));
    if (gem.color === CROWN) drawCrown(0, 0);
    else c.drawImage(images[gem.color < 0 ? colors.length : gem.color], -22, -22, 44, 44);
    if (gem.chain) drawChain();
    if (gem.power) drawPower(gem.power);
    c.restore();
  }

  function effects() {
    const t = progress * duration;
    for (const { power, i, d } of beams) {
      const lt = clamp((t - d) / 0.3);
      if (lt <= 0 || lt >= 1) continue;
      c.globalAlpha = Math.sin(lt * Math.PI) * 0.55;
      if (power === "row") box(0, y(i) - 5, size, 10, 5, "#fff");
      if (power === "column") box(x(i) - 5, 0, 10, size, 5, "#fff");
      if (power === "bomb" || power === "prism") {
        c.beginPath();
        c.arc(x(i), y(i), lt * (power === "bomb" ? 63 : 170), 0, TAU);
        c.strokeStyle = "#fff";
        c.lineWidth = 5;
        c.stroke();
      }
    }
    for (const i of hit) {
      c.globalAlpha = Math.sin(clamp((t - (delay.get(i) ?? 0)) / clearBase) * Math.PI) * 0.55;
      box(x(i) - 20, y(i) - 20, 40, 40, 8, "#ffffff88");
    }
    for (const v of vfx) {
      const lt = (t - v.d) / 0.4;
      if (lt < 0 || lt > 1) continue;
      c.globalAlpha = Math.sin(lt * Math.PI) * 0.75;
      if (v.k === "row") box(0, y(v.i) - v.r / 2, size, v.r, v.r / 2, curTint);
      else if (v.k === "col") box(x(v.i) - v.r / 2, 0, v.r, size, v.r / 2, curTint);
      else {
        c.beginPath();
        c.arc(x(v.i), y(v.i), lt * v.r, 0, TAU);
        c.strokeStyle = v.k === "nova" ? "#fff" : curTint;
        c.lineWidth = v.k === "nova" ? 26 * (1 - lt) + 4 : 7;
        c.stroke();
      }
    }
    c.lineWidth = 3;
    c.lineJoin = "round";
    c.strokeStyle = "#fff8b0";
    for (const a of arcs) {
      const lt = (t - a.d) / 0.3;
      if (lt < 0 || lt > 1) continue;
      c.globalAlpha = Math.sin(lt * Math.PI);
      c.stroke(a.path);
    }
    c.globalAlpha = 1;
  }

  /** Seekers in the air, over everything, holes included. */
  function drawFlights() {
    const t = progress * duration;
    for (const f of flights) {
      const u = (t - f.d) / FLIGHT;
      if (u < 0 || u > 1) continue;
      const at = (v: number) => {
        const k = ease(clamp(v)), lift = Math.sin(k * Math.PI) * 46;
        return [x(f.from) + (x(f.to) - x(f.from)) * k, y(f.from) + (y(f.to) - y(f.from)) * k - lift];
      };
      for (let k = 5; k > 0; k--) {
        const [px, py] = at(u - k * 0.05);
        c.globalAlpha = 0.5 - k * 0.08;
        c.beginPath();
        c.arc(px, py, 7 - k, 0, TAU);
        c.fillStyle = TINTS.seeker;
        c.fill();
      }
      c.globalAlpha = 1;
      const [px, py] = at(u);
      c.save();
      c.translate(px, py);
      c.scale(1.3, 1.3);
      drawSeeker(t * 26);
      c.restore();
    }
  }

  function drawCell(i: number, pulse: number, showHint: boolean) {
    const px = x(i), py = y(i);
    const zoom = tremor(i);
    if (zoom < 1) {
      c.save();
      c.translate(px, py);
      c.scale(zoom, zoom);
      c.translate(-px, -py);
    }
    well(c, px - 20, py - 20, 40, 40, 9);
    if (field.ice[i]) drawIce(px, py, field.ice[i]);
    if (field.crates[i]) {
      const shake = phase === "clear" && hit.has(i) ? Math.sin(progress * 40) * 2 : 0;
      drawCrate(px + shake, py, field.crates[i]);
    }
    if (zoom < 1) c.restore();
    const glow = showHint && hint?.includes(i);
    const active = i === selected || (anchor && i === origin);
    if (active || glow || i === cursor) {
      c.save();
      rrect(c, px - 20, py - 20, 40, 40, 9);
      c.strokeStyle = active ? "#fff" : i === cursor ? C.gold : C.info;
      c.lineWidth = 2;
      if (glow && !active) {
        c.globalAlpha = 0.35 + pulse * 0.65;
        c.shadowColor = C.info;
        c.shadowBlur = 9;
      }
      c.stroke();
      c.fillStyle = "#ffffff26";
      c.fill();
      c.restore();
    }
    if (active && field.gems[i]?.power) {
      c.save();
      c.beginPath();
      c.arc(px, py, 22 + pulse * 5, 0, TAU);
      c.strokeStyle = C.gold;
      c.globalAlpha = 0.5 + pulse * 0.5;
      c.lineWidth = 3;
      c.stroke();
      c.restore();
    }
  }

  function drawBoard(pulse: number) {
    c.save();
    c.globalAlpha = phase === "quake" && !calm ? Math.abs(Math.cos(progress * Math.PI)) : 1;
    c.translate(0, 5);
    c.fillStyle = "#05061866";
    c.fill(rim);
    c.translate(0, -5);
    c.fillStyle = accent(c, theme, -5, size + 5);
    c.fill(rim);
    c.fillStyle = "#0c0f29";
    c.fill(floor);
    c.globalAlpha = 1;
    const showHint = phase === "idle" && last - idleSince >= cfg.hint;
    for (let i = 0; i < CELLS; i++) if (field.open[i]) drawCell(i, pulse, showHint);
    c.save();
    c.clip(mask);
    for (let i = 0; i < CELLS; i++) drawGem(i, pulse);
    if (phase === "clear") effects();
    c.restore();
    if (phase === "clear") drawFlights();
    c.restore();
  }

  function note(str: string, cx: number, cy: number, maxW: number, color: string) {
    font(c, 13, 700);
    const lines: string[] = [];
    let line = "";
    for (const word of str.split(" ")) {
      const next = line ? line + " " + word : word;
      if (line && c.measureText(next).width > maxW) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    lines.forEach((l, k) => text(c, l, cx, cy + (k - (lines.length - 1) / 2) * 16, 13, color, { weight: 700 }));
  }

  function drawGoals() {
    const shown = goals().filter((goal) => asked.includes(goal.kind + goal.color));
    const chip = 66;
    const width = shown.length * chip + 12;
    panel(c, goalX - width / 2, goalY - 18, width, 36, { r: 18 });
    shown.forEach((goal, k) => {
      const gx = goalX - width / 2 + 6 + k * chip;
      const zoom = 0.62 * (1 + 0.25 * bump);
      c.save();
      c.translate(gx + 18, goalY);
      c.scale(zoom, zoom);
      if (goal.kind === "gem") c.drawImage(images[goal.color], -22, -22, 44, 44);
      else if (goal.kind === "ice") drawIce(0, 0, Math.max(1, ...field.ice));
      else if (goal.kind === "crate") drawCrate(0, 0, Math.max(1, ...field.crates));
      else drawCrown(0, 0);
      c.restore();
      text(c, goal.left > 0 ? String(goal.left) : "✓", gx + 46, goalY + 1, 16, goal.left > 0 ? C.ink : C.good);
    });
  }

  function drawUi() {
    const feverOn = fever.fever > 0;
    hud(c, w, theme, {
      left: "Level " + level,
      center: timed ? Math.ceil(timeLeft) + "s" : counted ? movesLeft + (movesLeft === 1 ? " move" : " moves") : "Zen",
      right: feverOn ? "Fever ×2" : combo > 1 && phase !== "idle" ? "Combo ×" + combo : streak ? "🔥 " + streak : "",
    });
    if (timed) bar(c, 20, 51, w - 40, timeLeft / cfg.time, timeLeft <= 10 ? C.bad : theme.a, 4);
    else if (counted) bar(c, 20, 51, w - 40, movesLeft / movesMax, movesLeft <= 3 ? C.bad : theme.a, 4);
    const buttons: TrayButton[] = BOOSTERS.map(({ icon, label }, k) =>
      ({ icon, label, count: boosters[k], color: C.gold, active: armed === k, disabled: !boosters[k] }));
    if (mode === "zen") buttons.push({ icon: "✓", label: "Done", color: C.good });
    c.save();
    c.translate(trX, 0);
    trayRects = tray(c, trW, trY, theme, buttons).map((r) => ({ ...r, x: r.x + trX }));
    c.restore();
    const said = notice && clock < noticeUntil;
    const power = field.gems[selected]?.power;
    const tip = said ? notice : power ? "Tap again to fire!" : armed >= 0 ? BOOSTERS[armed].tip :
      tipUntil && clock < tipUntil ? "Double-tap a power gem to fire it" : "";
    if (!tip || noteY !== goalY) drawGoals();
    if (tip) note(tip, goalX, noteY, noteW, said || power ? C.gold : C.muted);
  }

  function draw() {
    const pulse = 0.5 + Math.sin(last / 270) * 0.5;
    const feverOn = fever.fever > 0;
    backdrop(c, w, h, last / 1000, theme, { level, pulse: feverOn ? 1 : 0 });
    if (feverOn) {
      c.globalAlpha = 0.07 + pulse * 0.05;
      c.fillStyle = "#ff965e";
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    drawUi();
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    fx.camera(c, size / 2, size / 2);
    drawBoard(pulse);
    fx.drawWorld(c);
    c.restore();
    fx.drawOverlay(c, w, h);
  }

  function stop() {
    if (controls.signal.aborted) return;
    if (phase === "idle") save();
    controls.abort();
    cancelAnimationFrame(frame);
    // The restart button stops one run and starts the next in the same breath.
    restarting = true;
    setTimeout(() => { restarting = false; });
  }

  function tick(now: number) {
    if (isPaused()) {
      idleSince += now - last;
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const passed = Math.max(0, Math.min(1, (now - last) / 1000));
    const real = Math.min(0.05, passed);
    last = now;
    update(fx.step(real), passed);
    if (skin === 2) {
      glitter += real;
      if (glitter > 0.42) {
        glitter = 0;
        const i = Math.floor(Math.random() * CELLS);
        if (field.gems[i]) fx.burst(x(i), y(i), "#fff4c2", 2, 30);
      }
    }
    draw();
    if (phase === "finish" && progress >= 1) {
      stop();
      gameOver(finishMsg);
    } else frame = requestAnimationFrame(tick);
  }

  load();
  teach();
  save();
  const { signal } = controls;
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const) {
    canvas.addEventListener(type, pointer, { signal });
  }
  window.addEventListener("keydown", key, { signal });
  // Closing the page keeps the clock where it was.
  window.addEventListener("pagehide", () => { if (phase === "idle") save(); }, { signal });
  fx.banner("LEVEL " + level, theme.a, levelName(level + shift));
  tick(last);
  return stop;
};

/** True right after a run stops: a run that starts now is a restart, not a return. */
let restarting = false;

export default start;
