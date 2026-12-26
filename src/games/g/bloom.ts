import type { Difficulty, GameMeta, StartGame } from "../types";
import { C, Fx, TAU, backdrop, board as boardFrame, font, hit, hud, rrect, text, tray, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Gardens grow from 5x5 to 8x8. Auto-X marks what your flowers rule out." },
    { id: "zen", name: "Zen", desc: "Endless gardens. No timer, no pressure, unlimited hints." },
    { id: "challenge", name: "Daily 9x9", desc: "One big garden per day. Race the clock, no auto-X." },
  ],
  howTo: [
    "Plant one flower in every row, column and colored plot.",
    "No two may touch, even diagonally. Tap to mark X, again to plant, drag to paint X's.",
    "No hints and no clashes make a perfect garden. Perfects in a row pay more.",
  ],
  keys: ["Click: X, again: flower", "Right-click plants directly", "Arrows/WASD move, Space acts", "X mark, F plant, H hint, Z undo"],
};

// ---------- Puzzle generation & logic (pure) ----------

type Rng = () => number;

export interface Puzzle {
  n: number;
  /** Region id per cell (row-major). */
  reg: Uint8Array;
  /** Flower column per row. */
  sol: Int8Array;
  /** Hardest deduction rule needed (1 singles .. 4 subsets), 0 if not logic-solvable. */
  level: number;
}

export function mulberry32(a: number): Rng {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(n: number, rng: Rng) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function randomSolution(n: number, rng: Rng) {
  const sol = new Int8Array(n);
  const used = new Uint8Array(n);
  const place = (r: number): boolean => {
    if (r === n) return true;
    for (const c of shuffled(n, rng)) {
      if (used[c] || (r > 0 && Math.abs(sol[r - 1] - c) < 2)) continue;
      used[c] = 1;
      sol[r] = c;
      if (place(r + 1)) return true;
      used[c] = 0;
    }
    return false;
  };
  place(0);
  return sol;
}

function growRegions(n: number, sol: Int8Array, rng: Rng) {
  const reg = new Int8Array(n * n).fill(-1);
  const ids = shuffled(n, rng);
  for (let r = 0; r < n; r++) reg[r * n + sol[r]] = ids[r];
  const open: number[] = [];
  for (let i = 0; i < n * n; i++) if (reg[i] < 0) open.push(i);
  while (open.length) {
    const k = Math.floor(rng() * open.length);
    const i = open[k];
    const r = (i / n) | 0, c = i % n;
    const nb: number[] = [];
    if (r > 0 && reg[i - n] >= 0) nb.push(reg[i - n]);
    if (r < n - 1 && reg[i + n] >= 0) nb.push(reg[i + n]);
    if (c > 0 && reg[i - 1] >= 0) nb.push(reg[i - 1]);
    if (c < n - 1 && reg[i + 1] >= 0) nb.push(reg[i + 1]);
    if (!nb.length) {
      // not adjacent to anything yet; try another cell
      if (open.length === 1) break;
      continue;
    }
    reg[i] = nb[Math.floor(rng() * nb.length)];
    open[k] = open[open.length - 1];
    open.pop();
  }
  return Uint8Array.from(reg);
}

export function countSolutions(n: number, reg: Uint8Array, cap: number) {
  let cnt = 0;
  const walk = (r: number, cm: number, gm: number, prev: number) => {
    if (r === n) {
      cnt++;
      return;
    }
    for (let c = 0; c < n && cnt < cap; c++) {
      if ((cm >> c) & 1 || (prev >= 0 && Math.abs(prev - c) < 2)) continue;
      const g = reg[r * n + c];
      if ((gm >> g) & 1) continue;
      walk(r + 1, cm | (1 << c), gm | (1 << g), c);
    }
  };
  walk(0, 0, 0, -1);
  return cnt;
}

function regionConnected(n: number, reg: Uint8Array, sol: Int8Array, g: number) {
  let total = 0, start = -1;
  for (let i = 0; i < n * n; i++) if (reg[i] === g) total++;
  for (let r = 0; r < n; r++) if (reg[r * n + sol[r]] === g) start = r * n + sol[r];
  const seen = new Uint8Array(n * n);
  const stack = [start];
  seen[start] = 1;
  let got = 0;
  while (stack.length) {
    const i = stack.pop()!;
    got++;
    const r = (i / n) | 0, c = i % n;
    const tryAdd = (j: number) => {
      if (!seen[j] && reg[j] === g) {
        seen[j] = 1;
        stack.push(j);
      }
    };
    if (r > 0) tryAdd(i - n);
    if (r < n - 1) tryAdd(i + n);
    if (c > 0) tryAdd(i - 1);
    if (c < n - 1) tryAdd(i + 1);
  }
  return got === total;
}

/** Reshape regions (keeping each flower in its own plot) until the solution is unique. */
function repair(n: number, reg: Uint8Array, sol: Int8Array, rng: Rng) {
  let cur = countSolutions(n, reg, 40);
  for (let it = 0; it < 900 && cur > 1; it++) {
    const x = Math.floor(rng() * n * n);
    const r = (x / n) | 0, c = x % n;
    if (sol[r] === c) continue;
    const g = reg[x];
    const nb: number[] = [];
    if (r > 0 && reg[x - n] !== g) nb.push(reg[x - n]);
    if (r < n - 1 && reg[x + n] !== g) nb.push(reg[x + n]);
    if (c > 0 && reg[x - 1] !== g) nb.push(reg[x - 1]);
    if (c < n - 1 && reg[x + 1] !== g) nb.push(reg[x + 1]);
    if (!nb.length) continue;
    reg[x] = nb[Math.floor(rng() * nb.length)];
    if (!regionConnected(n, reg, sol, g)) {
      reg[x] = g;
      continue;
    }
    const k = countSolutions(n, reg, 40);
    // k === 0 would delete the planted solution and leave an unwinnable garden.
    if (k > 0 && k <= cur) cur = k;
    else reg[x] = g;
  }
  return cur === 1;
}

export interface Step {
  cell: number;
  /** 0 row, 1 column, 2 region */
  t: number;
  id: number;
}

/**
 * Human-style solver. Rules: 1 singles, 2 line/plot confinement, 3 contradiction
 * on a single placement, 4 k-subset confinement. `pre` are flowers already planted.
 */
export function logicSolve(n: number, reg: Uint8Array, pre: number[] = []) {
  const N = n * n;
  const cand = new Uint8Array(N).fill(1);
  const done = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  const unitOf = (t: number, i: number) => (t === 0 ? (i / n) | 0 : t === 1 ? i % n : reg[i]);
  const steps: Step[] = [];
  let live = N;
  let placed = 0;

  /** A flower at i rules out j: same row, column or plot, or touching. */
  const blocks = (i: number, j: number) => {
    const dr = ((i / n) | 0) - ((j / n) | 0), dc = (i % n) - (j % n);
    return dr === 0 || dc === 0 || reg[i] === reg[j] || (dr * dr <= 1 && dc * dc <= 1);
  };
  const clear = (j: number) => {
    if (cand[j]) (cand[j] = 0), live--;
  };
  const place = (i: number) => {
    placed++;
    done[0][(i / n) | 0] = done[1][i % n] = done[2][reg[i]] = 1;
    for (let j = 0; j < N; j++) if (blocks(i, j)) clear(j);
  };
  const bits = (x: number) => {
    let k = 0;
    for (; x; x &= x - 1) k++;
    return k;
  };
  for (const i of pre) place(i);

  // Rule 1: an open row, column or plot with one candidate left gets the flower.
  const singles = () => {
    for (let t = 0; t < 3; t++) {
      for (let u = 0; u < n; u++) {
        if (done[t][u]) continue;
        let cnt = 0, last = -1;
        for (let i = 0; i < N; i++) if (cand[i] && unitOf(t, i) === u) (cnt++, (last = i));
        if (cnt === 1) {
          steps.push({ cell: last, t, id: u });
          place(last);
        }
      }
    }
  };
  // Rules 2 (one unit) and 4 (k units): k open plots confined to k lines of one
  // direction clear the rest of those lines, and k open lines confined to k plots
  // clear the rest of those plots.
  const confine = (one: boolean) => {
    for (const [A, B] of [[2, 0], [2, 1], [0, 2], [1, 2]]) {
      let open = 0;
      for (let u = 0; u < n; u++) if (!done[A][u]) open |= 1 << u;
      for (let mask = open; mask; mask = (mask - 1) & open) {
        const k = bits(mask);
        if ((k === 1) !== one) continue;
        let uni = 0;
        for (let i = 0; i < N; i++) if (cand[i] && (mask >> unitOf(A, i)) & 1) uni |= 1 << unitOf(B, i);
        if (bits(uni) === k) for (let j = 0; j < N; j++) if ((uni >> unitOf(B, j)) & 1 && !((mask >> unitOf(A, j)) & 1)) clear(j);
      }
    }
  };
  // Rule 3: a candidate whose flower would leave another open unit without room goes.
  const contradiction = () => {
    for (let i = 0; i < N; i++) {
      for (let t = 0; t < 3 && cand[i]; t++) {
        const own = unitOf(t, i);
        for (let u = 0; u < n && cand[i]; u++) {
          if (done[t][u] || u === own) continue;
          let room = false;
          for (let j = 0; j < N && !room; j++) room = cand[j] === 1 && unitOf(t, j) === u && !blocks(i, j);
          if (!room) clear(i);
        }
      }
    }
  };

  // Apply the lowest rule that makes progress, restarting from rule 1 after each;
  // the level is the hardest rule that was ever needed.
  const rules = [singles, () => confine(true), contradiction, () => confine(false)];
  let level = 1;
  for (let r = 0; r < rules.length && placed < n; ) {
    const before = live;
    rules[r]();
    if (live < before) (level = Math.max(level, r + 1)), (r = 0);
    else r++;
  }
  return { solved: placed === n, level, steps };
}

export function* genPuzzle(n: number, rng: Rng, diff: Difficulty): Generator<void, Puzzle> {
  let fallback: Puzzle | null = null;
  let unsolved: Puzzle | null = null;
  let last: Puzzle | null = null;
  for (let a = 0; a < 400; a++) {
    const sol = randomSolution(n, rng);
    const reg = growRegions(n, sol, rng);
    yield;
    const unique = repair(n, reg, sol, rng);
    const p: Puzzle = { n, reg, sol, level: 0 };
    last = p;
    if (!unique) continue;
    const res = logicSolve(n, reg);
    if (res.solved) {
      p.level = res.level;
      const ok = diff === "easy" ? p.level <= 2 : diff === "normal" ? p.level <= 3 : p.level >= 4;
      if (ok) return p;
      if (!fallback) fallback = p;
      if (a > 40) return fallback;
    } else if (!unsolved) unsolved = p;
  }
  return fallback ?? unsolved ?? last!;
}

// ---------- Visual constants ----------

const REGIONS = [
  { name: "pink", col: "#f4a3c4" },
  { name: "peach", col: "#f7bf94" },
  { name: "butter", col: "#f1e28b" },
  { name: "mint", col: "#98e0bd" },
  { name: "sky", col: "#86c8f2" },
  { name: "lilac", col: "#b9a4f0" },
  { name: "coral", col: "#f08a84" },
  { name: "sage", col: "#b2c98e" },
  { name: "sand", col: "#d9c3a0" },
];

const PETALS = [
  { o: "#ff4f8b", i: "#ff9cc0" },
  { o: "#8e6bff", i: "#c1adff" },
  { o: "#ff7a3d", i: "#ffb98a" },
  { o: "#ffd23f", i: "#fff09a" },
  { o: "#ffffff", i: "#ffd6ea" },
  { o: "#2bb8dd", i: "#a6ecfa" },
];
const ICE_PETALS = [
  { o: "#9ec4de", i: "#f4f8ff" },
  { o: "#d5e4f2", i: "#ffffff" },
  { o: "#6a98b8", i: "#c5d8ea" },
  { o: "#b7c6e0", i: "#eef3ff" },
  { o: "#e8f2ff", i: "#ffffff" },
  { o: "#7eb0d0", i: "#d7e8f6" },
];
const GOLD_PETALS = [
  { o: "#e8a018", i: "#ffe08a" },
  { o: "#ffd24a", i: "#fff6c4" },
  { o: "#c47a10", i: "#ffd98a" },
  { o: "#fff1a8", i: "#fffef4" },
  { o: "#f0b429", i: "#ffe9a0" },
  { o: "#ffe9b0", i: "#fff8dc" },
];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeBack = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ---------- Game ----------

const start: StartGame = (api) => {
  const { ctx, canvas, w, h, theme, mode, difficulty, skin } = api;
  const petals = skin === 1 ? ICE_PETALS : skin === 2 ? GOLD_PETALS : PETALS;
  let glitter = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const fx = new Fx();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    api.haptic(kind);
  };
  const challenge = mode === "challenge";
  const zen = mode === "zen";
  const today = new Date();
  // Official daily runs share api.random. The in-game Daily 9x9 keeps its date seed otherwise.
  const rng: Rng = api.daily
    ? api.random
    : challenge
      ? mulberry32(today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate() + { easy: 1, normal: 2, hard: 3 }[difficulty] * 7919)
      : api.random;
  const startSize = difficulty === "easy" ? 4 : difficulty === "hard" ? 6 : 5;
  const sizeFor = (lv: number) => (challenge ? 9 : Math.min(8, startSize + Math.floor((lv - 1) / 2)));
  const hintsMax = zen ? Infinity : difficulty === "easy" ? 5 : difficulty === "hard" ? 1 : 3;
  const autoOn = !challenge && difficulty !== "hard";
  const land = w > h * 1.15;

  canvas.style.touchAction = "none";
  canvas.style.userSelect = "none";

  // puzzle state
  let n = 0;
  let puz: Puzzle;
  let reg: Uint8Array = new Uint8Array(0);
  let st = new Uint8Array(0); // 0 empty, 1 X, 2 flower
  let grow = new Float32Array(0);
  let wig = new Float32Array(0);
  let bump = new Float32Array(0);
  let conf = new Uint8Array(0);
  let ax = new Uint8Array(0);
  let rowOk = new Uint8Array(0), colOk = new Uint8Array(0), regOk = new Uint8Array(0);
  let regCells: number[][] = [];
  let undo: { i: number; a: number; b: number }[][] = [];
  let cur: { i: number; a: number; b: number }[] | null = null;
  let bg: HTMLCanvasElement | null = null;
  let level = 1, score = 0, hintsLeft = hintsMax, hintsUsed = 0, elapsed = 0;
  let phase: "gen" | "play" | "won" = "gen";
  let winT = 0, ended = false;
  /** Clashing flowers planted in this garden, and perfect gardens in a row. */
  let slips = 0, perfects = 0;
  let waveQ: { t: number; i: number }[] = [];
  let tool: "mark" | "plant" = "mark";
  let status = "", statusT = 0, hintCell = -1, hintT = 0;
  let genIt: Generator<void, Puzzle> | null = null;
  let trayRects: Rect[] = [];
  let hover = -1;
  let cursor = -1;

  // layout
  let bx = 0, by = 0, cs = 40, bw = 0;
  let trayX = 0, trayW = w, trayY = h - 60;
  const hudB = 56;

  function layout() {
    let areaX = 0, areaW = w, areaY = hudB + 10, areaH: number;
    if (!land) {
      trayW = w;
      trayX = 0;
      trayY = h - 60;
      areaH = trayY - 30 - areaY;
    } else {
      trayW = Math.min(280, Math.max(220, w * 0.34));
      trayX = w - trayW;
      areaW = w - trayW;
      areaY = hudB + 6;
      areaH = h - areaY - 8;
      trayY = Math.round((hudB + h) / 2 - 10);
    }
    cs = Math.max(18, Math.floor(Math.min((areaW - 30) / n, (areaH - 8) / n, 62)));
    bw = cs * n;
    bx = Math.round(areaX + (areaW - bw) / 2);
    by = Math.round(Math.max(areaY + 4, areaY + (areaH - bw) / 2));
  }

  function buildBg() {
    const c = document.createElement("canvas");
    c.width = Math.ceil(bw * dpr);
    c.height = Math.ceil(bw * dpr);
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.beginPath();
    g.roundRect(0, 0, bw, bw, 12);
    g.clip();
    for (let i = 0; i < n * n; i++) {
      const x = (i % n) * cs, y = ((i / n) | 0) * cs;
      const id = reg[i];
      g.fillStyle = REGIONS[id].col;
      g.fillRect(x, y, cs, cs);
      g.save();
      g.beginPath();
      g.rect(x, y, cs, cs);
      g.clip();
      g.strokeStyle = "rgba(20,24,50,0.2)";
      g.fillStyle = "rgba(20,24,50,0.2)";
      g.lineWidth = Math.max(1.2, cs * 0.04);
      const line = (x1: number, y1: number, x2: number, y2: number) => {
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      };
      const s3 = cs / 3;
      switch (id) {
        case 1:
          for (const [px, py] of [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]]) {
            g.beginPath();
            g.arc(x + px * cs, y + py * cs, cs * 0.06, 0, TAU);
            g.fill();
          }
          break;
        case 2:
          for (let k = 1; k < 4; k++) line(x, y + k * cs * 0.25, x + cs, y + k * cs * 0.25);
          break;
        case 3:
          for (let k = -3; k <= 3; k++) line(x + k * s3, y + cs, x + k * s3 + cs, y);
          break;
        case 4:
          for (let k = 1; k < 3; k++) {
            line(x, y + k * s3, x + cs, y + k * s3);
            line(x + k * s3, y, x + k * s3, y + cs);
          }
          break;
        case 5:
          g.beginPath();
          g.arc(x + cs / 2, y + cs / 2, cs * 0.3, 0, TAU);
          g.stroke();
          break;
        case 6:
          for (let k = 1; k < 4; k++) line(x + k * cs * 0.25, y, x + k * cs * 0.25, y + cs);
          break;
        case 7:
          for (let k = -3; k <= 3; k++) line(x + k * s3, y, x + k * s3 + cs, y + cs);
          break;
        case 8:
          g.fillRect(x + cs * 0.12, y + cs * 0.12, cs * 0.22, cs * 0.22);
          g.fillRect(x + cs * 0.66, y + cs * 0.66, cs * 0.22, cs * 0.22);
          break;
      }
      g.restore();
    }
    g.strokeStyle = "rgba(20,24,50,0.12)";
    g.lineWidth = 1;
    for (let k = 1; k < n; k++) {
      g.beginPath();
      g.moveTo(k * cs, 0);
      g.lineTo(k * cs, bw);
      g.moveTo(0, k * cs);
      g.lineTo(bw, k * cs);
      g.stroke();
    }
    g.strokeStyle = C.panel;
    g.lineWidth = 3;
    for (let i = 0; i < n * n; i++) {
      const r = (i / n) | 0, cc = i % n;
      if (cc < n - 1 && reg[i + 1] !== reg[i]) {
        g.beginPath();
        g.moveTo((cc + 1) * cs, r * cs);
        g.lineTo((cc + 1) * cs, (r + 1) * cs);
        g.stroke();
      }
      if (r < n - 1 && reg[i + n] !== reg[i]) {
        g.beginPath();
        g.moveTo(cc * cs, (r + 1) * cs);
        g.lineTo((cc + 1) * cs, (r + 1) * cs);
        g.stroke();
      }
    }
    bg = c;
  }

  // ---------- puzzle lifecycle ----------

  function startLevel(lv: number) {
    level = lv;
    phase = "gen";
    genIt = genPuzzle(sizeFor(lv), rng, difficulty);
    status = "";
    hintCell = -1;
  }

  function load(p: Puzzle) {
    puz = p;
    n = p.n;
    reg = p.reg;
    const N = n * n;
    st = new Uint8Array(N);
    grow = new Float32Array(N);
    wig = new Float32Array(N);
    bump = new Float32Array(N).fill(-1);
    conf = new Uint8Array(N);
    ax = new Uint8Array(N);
    rowOk = new Uint8Array(n);
    colOk = new Uint8Array(n);
    regOk = new Uint8Array(n);
    regCells = Array.from({ length: n }, () => []);
    for (let i = 0; i < N; i++) regCells[reg[i]].push(i);
    undo = [];
    cur = null;
    waveQ = [];
    hintsLeft = hintsMax;
    hintsUsed = slips = 0;
    elapsed = 0;
    winT = 0;
    hintCell = -1;
    layout();
    buildBg();
    phase = "play";
    if (challenge) fx.banner("DAILY GARDEN", theme.a, "9×9");
    else fx.banner(`LEVEL ${level}`, theme.a, `${n}×${n}`);
  }

  function refresh() {
    const N = n * n;
    const rc = new Uint8Array(n), cc = new Uint8Array(n), gc = new Uint8Array(n);
    const fl: number[] = [];
    for (let i = 0; i < N; i++)
      if (st[i] === 2) {
        fl.push(i);
        rc[(i / n) | 0]++;
        cc[i % n]++;
        gc[reg[i]]++;
      }
    const prev = Uint8Array.from(conf);
    conf.fill(0);
    for (const i of fl) {
      const r = (i / n) | 0, c = i % n;
      let bad = rc[r] > 1 || cc[c] > 1 || gc[reg[i]] > 1;
      if (!bad)
        for (const j of fl)
          if (j !== i && Math.abs(((j / n) | 0) - r) <= 1 && Math.abs((j % n) - c) <= 1) {
            bad = true;
            break;
          }
      if (bad) {
        conf[i] = 1;
        if (!prev[i]) { wig[i] = 0.7; buzz("hit"); slips++; }
      }
    }
    const had = regOk.slice();
    rowOk.fill(0);
    colOk.fill(0);
    regOk.fill(0);
    for (const i of fl) {
      if (conf[i]) continue;
      rowOk[(i / n) | 0] = 1;
      colOk[i % n] = 1;
      regOk[reg[i]] = 1;
      if (!had[reg[i]] && phase === "play") {
        const x = bx + ((i % n) + 0.5) * cs, y = by + (((i / n) | 0) + 0.5) * cs;
        fx.ring(x, y, petals[(i * 5 + level) % PETALS.length].o, cs * 0.8);
        fx.burst(x, y, petals[(i * 5 + level) % PETALS.length].i, 8, 110);
      }
    }
    ax.fill(0);
    if (autoOn) {
      for (const f of fl) {
        const r = (f / n) | 0, c = f % n;
        for (let j = 0; j < N; j++) {
          if (st[j] !== 0) continue;
          const jr = (j / n) | 0, jc = j % n;
          if (jr === r || jc === c || reg[j] === reg[f] || (Math.abs(jr - r) <= 1 && Math.abs(jc - c) <= 1)) ax[j] = 1;
        }
      }
    }
    if (phase === "play" && fl.length === n && !conf.some((v) => v)) win();
  }

  function setCell(i: number, v: number) {
    const a = st[i];
    if (a === v) return;
    if (!cur) cur = [];
    cur.push({ i, a, b: v });
    st[i] = v;
    grow[i] = v === 2 ? 0.001 : 0;
    if (v === 2) buzz("tap");
    if (v !== 2) wig[i] = 0;
  }
  function endAct() {
    if (cur && cur.length) {
      undo.push(cur);
      if (undo.length > 200) undo.shift();
      refresh();
    }
    cur = null;
  }
  function doUndo() {
    const a = undo.pop();
    if (!a) return;
    for (let k = a.length - 1; k >= 0; k--) {
      st[a[k].i] = a[k].a;
      grow[a[k].i] = a[k].a === 2 ? 1 : 0;
    }
    hintCell = -1;
    refresh();
  }

  function tap(i: number, longPress: boolean) {
    const v = st[i];
    const plant = longPress ? tool === "mark" : tool === "plant";
    if (plant) setCell(i, v === 2 ? 0 : 2);
    else setCell(i, v === 0 ? 1 : v === 1 ? 2 : 0);
    hintCell = -1;
    endAct();
  }

  // ---------- hints ----------

  function reasonFor(step: Step) {
    if (step.t === 2) return `Only one spot left in the ${REGIONS[step.id].name} plot`;
    if (step.t === 0) return `Only one spot left in row ${step.id + 1}`;
    return `Only one spot left in column ${step.id + 1}`;
  }

  function useHint() {
    if (phase !== "play" || (hintsLeft <= 0 && !zen)) return;
    const flowers: number[] = [];
    for (let i = 0; i < n * n; i++) if (st[i] === 2) flowers.push(i);
    const wrong = flowers.filter((i) => puz.sol[(i / n) | 0] !== i % n);
    hintsUsed++;
    hintsLeft--;
    if (wrong.length) {
      const i = wrong.find((k) => conf[k]) ?? wrong[0];
      hintCell = i;
      hintT = 2.5;
      status = conf[i] ? "This flower is in conflict with another" : "This flower leaves another plot with no room";
      statusT = 6;
      return;
    }
    const res = logicSolve(n, reg, flowers);
    let cell = -1;
    let reason = "";
    if (res.steps.length) {
      cell = res.steps[0].cell;
      reason = reasonFor(res.steps[0]);
    } else {
      for (let r = 0; r < n; r++) {
        const i = r * n + puz.sol[r];
        if (st[i] !== 2) {
          cell = i;
          reason = `The ${REGIONS[reg[i]].name} plot belongs here`;
          break;
        }
      }
    }
    if (cell < 0) return;
    setCell(cell, 2);
    endAct();
    hintCell = cell;
    hintT = 2.5;
    status = reason;
    statusT = 7;
    fx.ring(bx + (cell % n + 0.5) * cs, by + (((cell / n) | 0) + 0.5) * cs, C.gold, cs);
  }

  // ---------- win ----------

  function win() {
    phase = "won";
    buzz("big");
    winT = 0;
    let gain: number;
    if (challenge) gain = Math.max(100, Math.round(3000 - elapsed * 8 - hintsUsed * 150));
    else if (zen) gain = 10 * n;
    else gain = Math.max(10, 100 * n + Math.max(0, Math.round(n * 30 - elapsed)) - hintsUsed * 40);
    const perfect = !hintsUsed && !slips;
    perfects = perfect ? perfects + 1 : 0;
    if (perfect) gain = Math.round(gain * (1 + 0.2 * Math.min(5, perfects)));
    score = challenge ? gain : score + gain;
    api.setScore(score);
    fx.banner(perfect ? "PERFECT GARDEN!" : "FULL BLOOM!", "#ff9ad0", `+${gain}${perfects > 1 ? ` · ${perfects} in a row` : ""}`);
    const fl: number[] = [];
    for (let i = 0; i < n * n; i++) if (st[i] === 2) fl.push(i);
    fl.sort((a, b) => (a % n) - (b % n));
    waveQ = fl.map((i, k) => ({ t: 0.2 + k * 0.17, i }));
    hintCell = -1;
  }

  // ---------- input ----------

  interface Press {
    id: number;
    cell: number;
    t0: number;
    painting: boolean;
    paintTo: number;
    long: boolean;
    last: number;
  }
  let press: Press | null = null;

  const pos = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (w / r.width), y: (e.clientY - r.top) * (h / r.height) };
  };
  const cellAt = (x: number, y: number) => {
    if (phase !== "play" || x < bx || y < by || x >= bx + bw || y >= by + bw) return -1;
    return Math.floor((y - by) / cs) * n + Math.floor((x - bx) / cs);
  };

  function onDown(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || api.isPaused()) return;
    const p = pos(e);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    for (let k = 0; k < trayRects.length; k++) {
      if (!hit(trayRects[k], p.x, p.y)) continue;
      if (k === 0) tool = "mark";
      else if (k === 1) tool = "plant";
      else if (k === 2) useHint();
      else if (phase === "play") doUndo();
      return;
    }
    const i = cellAt(p.x, p.y);
    if (i < 0) return;
    if (e.button === 2) {
      setCell(i, st[i] === 2 ? 0 : 2);
      hintCell = -1;
      endAct();
      return;
    }
    press = { id: e.pointerId, cell: i, t0: performance.now(), painting: false, paintTo: -1, long: false, last: i };
    hover = i;
  }
  function onMove(e: PointerEvent) {
    if (api.isPaused() || !press || e.pointerId !== press.id) return;
    const p = pos(e);
    const i = cellAt(p.x, p.y);
    hover = i;
    if (i < 0 || press.long || tool !== "mark") return;
    if (!press.painting && i !== press.cell) {
      press.painting = true;
      const v = st[press.cell];
      press.paintTo = v === 0 ? 1 : v === 1 ? 0 : -1;
      if (press.paintTo >= 0) setCell(press.cell, press.paintTo);
    }
    if (press.painting && i !== press.last) {
      press.last = i;
      const v = st[i];
      if (press.paintTo === 1 && v === 0) setCell(i, 1);
      else if (press.paintTo === 0 && v === 1) setCell(i, 0);
    }
  }
  function onUp(e: PointerEvent) {
    e.preventDefault();
    if (!press || e.pointerId !== press.id) return;
    const pr = press;
    press = null;
    hover = -1;
    if (api.isPaused()) {
      endAct();
      return;
    }
    if (pr.painting) {
      hintCell = -1;
      endAct();
    } else if (!pr.long && phase === "play") tap(pr.cell, false);
  }
  function onCancel(e: PointerEvent) {
    if (press && e.pointerId !== press.id) return;
    press = null;
    hover = -1;
    endAct();
  }
  function onKey(e: KeyboardEvent) {
    if (api.isPaused() || phase !== "play" || e.ctrlKey || e.metaKey || e.altKey) return;
    const d = ({ ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] } as Record<string, number[]>)[e.code];
    if (!d && !["Space", "Enter", "KeyX", "KeyF", "KeyP", "KeyH", "KeyZ", "KeyU"].includes(e.code)) return;
    e.preventDefault();
    if (e.repeat && !d) return;
    if (e.code === "KeyH") return useHint();
    if (e.code === "KeyZ" || e.code === "KeyU") return doUndo();
    if (d) cursor = cursor < 0 ? 0 : Math.max(0, Math.min(n - 1, ((cursor / n) | 0) + d[1])) * n + Math.max(0, Math.min(n - 1, (cursor % n) + d[0]));
    else if (cursor < 0) cursor = 0;
    else if (e.code === "KeyX") {
      setCell(cursor, st[cursor] === 1 ? 0 : 1);
      hintCell = -1;
      endAct();
    } else if (e.code === "KeyF" || e.code === "KeyP") {
      setCell(cursor, st[cursor] === 2 ? 0 : 2);
      hintCell = -1;
      endAct();
    } else tap(cursor, false);
  }
  const noMenu = (e: Event) => e.preventDefault();
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("contextmenu", noMenu);
  window.addEventListener("keydown", onKey);

  // ---------- drawing ----------

  function drawFlower(x: number, y: number, s: number, gr: number, t: number, ph: number, pal: { o: string; i: string }, wob: number, sc: number) {
    if (gr <= 0) return;
    const p1 = Math.min(1, gr / 0.45);
    const p2 = gr < 0.35 ? 0 : easeBack(clamp01((gr - 0.35) / 0.65));
    ctx.save();
    ctx.translate(x, y + s * 0.9);
    ctx.rotate(Math.sin(t * 1.3 + ph) * 0.06 + wob);
    ctx.translate(0, -s * 0.9);
    ctx.scale(sc, sc);
    const tip = s * 0.9 - s * 0.9 * p1;
    ctx.strokeStyle = "#2f8f5a";
    ctx.lineWidth = s * 0.16;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.lineTo(0, tip);
    ctx.stroke();
    if (p1 > 0.5) {
      const lf = (p1 - 0.5) * 2;
      ctx.fillStyle = "#3fae6f";
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(d * s * 0.28 * lf, s * 0.68, s * 0.22 * lf, s * 0.1 * lf, d * -0.6, 0, TAU);
        ctx.fill();
      }
    }
    if (p2 < 0.3) {
      ctx.fillStyle = "#58c98a";
      ctx.beginPath();
      ctx.arc(0, tip, s * 0.17, 0, TAU);
      ctx.fill();
    }
    if (p2 > 0) {
      const rot = t * 0.15 + ph;
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = "rgba(26,30,54,0.55)";
      for (let ring = 0; ring < 2; ring++) {
        ctx.fillStyle = ring ? pal.i : pal.o;
        for (let k = 0; k < 6; k++) {
          ctx.save();
          ctx.rotate(rot + k * (TAU / 6) + ring * (TAU / 12));
          ctx.beginPath();
          if (ring) ctx.ellipse(0, -s * 0.3 * p2, s * 0.19 * p2, s * 0.31 * p2, 0, 0, TAU);
          else ctx.ellipse(0, -s * 0.5 * p2, s * 0.3 * p2, s * 0.5 * p2, 0, 0, TAU);
          ctx.fill();
          if (!ring) ctx.stroke();
          ctx.restore();
        }
      }
      ctx.globalCompositeOperation = "lighter";
      const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.6 * p2);
      gl.addColorStop(0, skin === 1 ? "#e8f4ff55" : "#ffd96655");
      gl.addColorStop(1, skin === 1 ? "#e8f4ff00" : "#ffd96600");
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.6 * p2, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      const cg = ctx.createRadialGradient(0, -s * 0.05, 0, 0, 0, s * 0.27 * p2);
      cg.addColorStop(0, skin === 1 ? "#ffffff" : "#fff6c2");
      cg.addColorStop(1, skin === 1 ? "#b7cbe0" : "#ffb830");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.26 * p2, 0, TAU);
      ctx.fill();
      if (skin) {
        ctx.fillStyle = skin === 1 ? "#ffffffcc" : "#fff8d8cc";
        ctx.beginPath();
        ctx.ellipse(-s * 0.08 * p2, -s * 0.1 * p2, Math.max(0.4, s * 0.07 * p2), Math.max(0.2, s * 0.035 * p2), -0.6, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function wrapLines(str: string, maxW: number, size: number) {
    font(ctx, size, 700);
    const words = str.split(" ");
    const out: string[] = [];
    let line = "";
    for (const wd of words) {
      const t = line ? line + " " + wd : wd;
      if (line && ctx.measureText(t).width > maxW) {
        out.push(line);
        line = wd;
      } else line = t;
    }
    if (line) out.push(line);
    return out;
  }

  let time = 0;

  /** One butterfly joins the garden for every plot that has its flower. */
  function butterfly(k: number) {
    const a = time * 0.45 + k * 2.4, pal = petals[k % petals.length];
    const x = bx + bw * (0.5 + 0.46 * Math.sin(a) * Math.cos(a * 0.37 + k)), y = by + bw * (0.5 + 0.46 * Math.cos(a * 0.81 + k * 1.3));
    const flap = 0.35 + 0.65 * Math.abs(Math.sin(time * 11 + k)), s = Math.max(5, cs * 0.15);
    ctx.save();
    ctx.translate(x, y + Math.sin(time * 5 + k) * 3);
    ctx.rotate(Math.sin(a * 1.7) * 0.6);
    for (const side of [-1, 1]) {
      ctx.fillStyle = pal.o;
      ctx.strokeStyle = "rgba(26,30,54,0.6)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(side * s * 0.75 * flap, -s * 0.35, s * 0.75 * flap, s * 0.8, side * 0.5, 0, TAU);
      ctx.ellipse(side * s * 0.6 * flap, s * 0.5, s * 0.55 * flap, s * 0.55, side * -0.4, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.i;
      ctx.beginPath();
      ctx.arc(side * s * 0.8 * flap, -s * 0.4, s * 0.28, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = C.night;
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.16, s * 0.8, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    backdrop(ctx, w, h, time, theme, { level });
    const centerTxt = phase === "gen" ? "" : challenge ? fmtTime(elapsed) : `${n}×${n}`;
    hud(ctx, w, theme, {
      left: challenge ? "Daily" : `Level ${level}`,
      center: centerTxt,
      right: zen ? "Hints ∞" : `Hints ${hintsLeft}`,
    });

    if (phase === "gen") {
      text(ctx, "Shuffling the garden...", w / 2, h / 2 - 30, 18, C.ink);
      for (let k = 0; k < 6; k++) {
        const a = time * 2 + (k * TAU) / 6;
        ctx.beginPath();
        ctx.arc(w / 2 + Math.cos(a) * 18, h / 2 + 4 + Math.sin(a) * 18, 4, 0, TAU);
        ctx.fillStyle = petals[k % PETALS.length].o;
        ctx.fill();
      }
      fx.drawOverlay(ctx, w, h);
      return;
    }

    // board frame
    boardFrame(ctx, bx - 6, by - 6, bw + 12, bw + 12, theme, { r: 16 });
    if (bg) ctx.drawImage(bg, bx, by, bw, bw);

    const cx = (i: number) => bx + ((i % n) + 0.5) * cs;
    const cy = (i: number) => by + (((i / n) | 0) + 0.5) * cs;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);

    // satisfied plots
    for (let g = 0; g < n; g++) {
      if (!regOk[g]) continue;
      ctx.fillStyle = `rgba(255,255,255,${0.1 + pulse * 0.05})`;
      for (const i of regCells[g]) ctx.fillRect(bx + (i % n) * cs, by + ((i / n) | 0) * cs, cs, cs);
    }
    // row/col bars
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = C.good;
    ctx.globalAlpha = 0.6 + pulse * 0.3;
    for (let k = 0; k < n; k++) {
      if (rowOk[k]) {
        ctx.beginPath();
        ctx.moveTo(bx - 9, by + k * cs + 5);
        ctx.lineTo(bx - 9, by + (k + 1) * cs - 5);
        ctx.stroke();
      }
      if (colOk[k]) {
        ctx.beginPath();
        ctx.moveTo(bx + k * cs + 5, by - 9);
        ctx.lineTo(bx + (k + 1) * cs - 5, by - 9);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    if (hover >= 0 && press) {
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(bx + (hover % n) * cs, by + ((hover / n) | 0) * cs, cs, cs);
    }

    if (cursor >= 0 && cursor < n * n && phase === "play") {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = Math.max(2, cs * 0.07);
      ctx.strokeRect(bx + (cursor % n) * cs + 2, by + ((cursor / n) | 0) * cs + 2, cs - 4, cs - 4);
    }

    // marks
    for (let i = 0; i < n * n; i++) {
      if (st[i] === 1) {
        const m = cs * 0.15;
        ctx.strokeStyle = "rgba(20,24,50,0.6)";
        ctx.lineWidth = Math.max(2, cs * 0.06);
        ctx.beginPath();
        ctx.moveTo(cx(i) - m, cy(i) - m);
        ctx.lineTo(cx(i) + m, cy(i) + m);
        ctx.moveTo(cx(i) + m, cy(i) - m);
        ctx.lineTo(cx(i) - m, cy(i) + m);
        ctx.stroke();
      } else if (ax[i]) {
        ctx.fillStyle = "rgba(20,24,50,0.28)";
        ctx.beginPath();
        ctx.arc(cx(i), cy(i), cs * 0.06, 0, TAU);
        ctx.fill();
      }
    }

    // flowers
    const s = cs * 0.4;
    for (let i = 0; i < n * n; i++) {
      if (st[i] !== 2) continue;
      const x = cx(i), y = cy(i);
      if (conf[i]) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, cs * 0.62);
        g.addColorStop(0, `rgba(255,77,109,${0.55 + pulse * 0.25})`);
        g.addColorStop(1, "rgba(255,77,109,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - cs / 2, y - cs / 2, cs, cs);
      }
      let sc = 1;
      if (bump[i] >= 0) sc += 0.35 * Math.sin(clamp01(bump[i] / 0.7) * Math.PI);
      const wob = wig[i] > 0 ? Math.sin(time * 38) * 0.3 * Math.min(1, wig[i]) : conf[i] ? Math.sin(time * 9) * 0.04 : 0;
      drawFlower(x, y, s, grow[i], time, i * 1.7, petals[(i * 5 + level) % PETALS.length], wob, sc);
      if (conf[i]) {
        ctx.strokeStyle = C.bad;
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.5 + pulse * 0.4;
        rrect(ctx, x - cs / 2 + 2, y - cs / 2 + 2, cs - 4, cs - 4, 8);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    if (skin === 2) {
      const slot = (time * 3) | 0;
      if (slot !== glitter) {
        glitter = slot;
        const planted: number[] = [];
        for (let i = 0; i < n * n; i++) if (st[i] === 2) planted.push(i);
        if (planted.length) {
          const i = planted[(Math.random() * planted.length) | 0];
          fx.burst(cx(i), cy(i), "#fff4c2", 2, 24);
        }
      }
    }
    for (let g = 0; g < n; g++) if (regOk[g]) butterfly(g);
    if (hintCell >= 0) {
      const r = cs * (0.5 + 0.12 * Math.sin(time * 7));
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx(hintCell), cy(hintCell), r, 0, TAU);
      ctx.stroke();
    }
    // frame
    rrect(ctx, bx - 1.5, by - 1.5, bw + 3, bw + 3, 13);
    ctx.strokeStyle = "#0c0f29";
    ctx.lineWidth = 3;
    ctx.stroke();

    // tray + status
    const btns = [
      { icon: "✕", label: "Mark", active: tool === "mark", color: C.muted as string },
      { icon: "✿", label: "Plant", active: tool === "plant", color: C.pink as string },
      {
        icon: "✦",
        label: zen ? "Hint ∞" : "Hint",
        count: zen ? undefined : hintsLeft,
        color: C.gold as string,
        disabled: phase !== "play" || (!zen && hintsLeft <= 0),
      },
      { icon: "↶", label: "Undo", color: C.info as string, disabled: phase !== "play" || undo.length === 0 },
    ];
    ctx.save();
    ctx.translate(trayX, 0);
    const rs = tray(ctx, trayW, trayY, theme, btns);
    ctx.restore();
    trayRects = rs.map((r) => ({ ...r, x: r.x + trayX }));
    const msg = statusT > 0 && status ? status : tool === "mark" ? "Tap: mark ✕, again: plant. Drag paints ✕" : "Tap to plant or clear a flower";
    const col = statusT > 0 && status ? C.gold : C.dim;
    if (!land) text(ctx, msg, w / 2, trayY - 15, 13, col, { weight: 700 });
    else {
      const lines = wrapLines(msg, trayW - 24, 13);
      lines.slice(0, 3).forEach((l, k) => text(ctx, l, trayX + trayW / 2, trayY - 16 - (Math.min(lines.length, 3) - 1 - k) * 16, 13, col, { weight: 700 }));
    }

    fx.drawWorld(ctx);
    fx.drawOverlay(ctx, w, h);
  }

  // ---------- update ----------

  function update(dt: number) {
    fx.step(dt);
    if (phase === "gen" && genIt) {
      const t0 = performance.now();
      while (performance.now() - t0 < 9) {
        const r = genIt.next();
        if (r.done) {
          genIt = null;
          load(r.value);
          refresh();
          break;
        }
      }
      return;
    }
    for (let i = 0; i < n * n; i++) {
      if (grow[i] > 0 && grow[i] < 1) grow[i] = Math.min(1, grow[i] + dt / 0.75);
      if (wig[i] > 0) wig[i] = Math.max(0, wig[i] - dt * 1.1);
      if (bump[i] >= 0) {
        bump[i] += dt;
        if (bump[i] > 0.7) bump[i] = -1;
      }
    }
    if (statusT > 0) statusT -= dt;
    if (hintT > 0 && (hintT -= dt) <= 0) hintCell = -1;
    if (phase === "play") {
      elapsed += dt;
      if (press && !press.painting && !press.long && performance.now() - press.t0 > 450) {
        press.long = true;
        tap(press.cell, true);
      }
    } else if (phase === "won") {
      winT += dt;
      while (waveQ.length && waveQ[0].t <= winT) {
        const { i } = waveQ.shift()!;
        bump[i] = 0;
        const x = bx + ((i % n) + 0.5) * cs, y = by + (((i / n) | 0) + 0.5) * cs;
        const pal = petals[(i * 5 + level) % PETALS.length];
        fx.burst(x, y, pal.o, 18, 220);
        fx.burst(x, y, pal.i, 10, 150);
        fx.ring(x, y, "#ffd966", cs);
      }
      if (!ended && winT > (challenge ? 2.3 : 2.9)) {
        if (challenge) {
          ended = true;
          api.gameOver(`Solved in ${fmtTime(elapsed)}`);
        } else startLevel(level + 1);
      }
    }
  }

  // ---------- loop ----------

  startLevel(1);
  let raf = 0;
  let last = performance.now();
  function tick(now: number) {
    if (api.isPaused()) {
      if (press) press.t0 += now - last;
      last = now;
      raf = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;
    update(dt);
    draw();
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(raf);
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onCancel);
    canvas.removeEventListener("contextmenu", noMenu);
    window.removeEventListener("keydown", onKey);
  };
};

export default start;
