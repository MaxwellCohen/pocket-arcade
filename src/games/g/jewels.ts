import { C, Combo, Fx, TAU, backdrop, bar, board as boardFrame, font, hit as inRect, hud, powerRow, rrect, text, tray, well } from "../kit";
import type { Rect, TrayButton } from "../kit";
import type { GameMeta, StartGame } from "../types";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Beat the clock. Combos and time crystals add seconds." },
    { id: "moves", name: "Moves", desc: "A fixed number of moves, no timer. Make each one count." },
    { id: "zen", name: "Zen", desc: "No timer, endless play. Auto-shuffles; tap Done when you like." },
  ],
  howTo: ["Swap neighbors to match 3 or more.", "Collect the ordered gems to win a power gem.", "Tap a power gem twice to fire it, or swap two to combine them."],
  keys: ["Arrows + Space to pick/swap", "H hammer, Enter fires gem", "Click or drag to swap"],
};

const CFG = {
  easy: { time: 90, moves: 40, colors: 3, hint: 3500, thunder: 5, rain: 4, hammer: 2000, bonus: 1, crystal: 0.5 },
  normal: { time: 65, moves: 30, colors: 4, hint: 5000, thunder: 6, rain: 5, hammer: 3000, bonus: 1, crystal: 0.3 },
  hard: { time: 46, moves: 22, colors: 5, hint: 8000, thunder: 8, rain: 7, hammer: 4500, bonus: 0, crystal: 0.15 },
};

const COMBOS: Record<string, { name: string; tint: string; mult: number }> = {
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
};

type Arc = { path: Path2D; d: number };
type Vfx = { k: "row" | "col" | "ring" | "nova"; i: number; d: number; r: number };
const isSpecial = (g: Gem) => !!g.power && g.power !== "time";
const kind = (p: Power) => (p === "row" || p === "column" ? "line" : p);

type Power = "row" | "column" | "bomb" | "prism" | "lightning" | "time";
type Gem = { color: number; power?: Power };
type Phase = "idle" | "swap" | "return" | "clear" | "drop" | "shuffle" | "finish";

const colors = ["#ff4072", "#25dfff", "#ffd33c", "#28eda4", "#bb72ff", "#ff8338", "#729aff"];
const ICE = ["#ff9db5", "#9be9ff", "#ffe9a0", "#9ff5d3", "#dcb8ff", "#ffbf96", "#b8ccff"];
const GOLD_GEMS = ["#e0115f", "#0f82e8", "#ffc61a", "#08b86b", "#9b30ff", "#ff6a00", "#3d5afe"];
const cell = 42;
const size = cell * 8;
const x = (i: number) => (i % 8 + 0.5) * cell;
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

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, haptic, isPaused, random, skin }) => {
  const pick = (n: number) => Math.floor(random() * n);
  // Bolt kink and fallback spark color are draw-only; keep them off the seeded stream.
  const spark = (n: number) => Math.floor(Math.random() * n);
  const cfg = CFG[difficulty];
  const timed = mode === "classic";
  const fx = new Fx();
  const fever = new Combo(1e9, 3, 5);
  const controls = new AbortController();
  const gemColors = skin === 1 ? ICE : skin === 2 ? GOLD_GEMS : colors;
  const metal = skin === 1 || skin === 2 ? { dark: skin === 1 ? "#243044" : "#6a3c08", palette: gemColors } : undefined;
  const images = [...gemColors, "#fffaff"].map((color, index) => sprite(color, index, metal));
  let glitter = 0;
  const board: Gem[] = [];
  const falls = new Uint8Array(64);
  const hit = new Set<number>();
  const consumed = new Set<number>();
  const delay = new Map<number, number>();
  const rewards = new Map<number, Gem>();
  const arcs: Arc[] = [];
  const vfx: Vfx[] = [];
  const names: Record<Power, string> = { row: "Line Gem", column: "Line Gem", bomb: "Bomb Gem", prism: "Prism",
    lightning: "Lightning Gem", time: "Time Crystal" };
  const tints: Record<Power, string> = { row: "#71ffbd", column: "#ff9eee", bomb: "#ff834c", prism: "#dfa1ff",
    lightning: "#ffeb60", time: "#63f5ff" };
  const randomPowers: Power[] = ["row", "column", "bomb", "prism"];

  // ---- layout: board + (powerRow, tray, note) either stacked or in a side column ----
  const TOP = 56;
  const colW = mode === "zen" ? 180 : 150;
  const wideFit = Math.min((h - TOP - 8) / size, (w - 32 - colW) / size);
  // Use the full width in the stacked layout so an 8-wide board stays a 40px target on a 320px phone.
  const stackFit = Math.min(w / size, (h - TOP - 34 - 66) / size);
  const wide = w > h * 1.1 && wideFit >= stackFit;
  const scale = Math.min(1.6, wide ? wideFit : stackFit);
  let left: number, top: number, prX: number, prY: number, trX: number, trY: number, noteX: number, noteY: number, noteW: number;
  if (wide) {
    left = (w - (size * scale + 16 + colW)) / 2;
    top = TOP + (h - TOP - 8 - size * scale) / 2;
    prX = left + size * scale + 16 + colW / 2;
    prY = top + 18;
    trX = left + size * scale + 16;
    trY = top + 46;
    noteX = prX;
    noteY = trY + 76;
    noteW = colW;
  } else {
    left = (w - size * scale) / 2;
    top = TOP + 34 + (h - 66 - TOP - 34 - size * scale) / 2;
    prX = w / 2;
    prY = TOP + 17;
    trX = (w - colW) / 2;
    trY = h - 58;
    noteX = w / 2;
    noteY = prY;
    noteW = w - 24;
  }
  let trayRects: Rect[] = [];

  let moves = 0;
  let movesLeft = cfg.moves;
  let timeLeft = cfg.time;
  let elapsed = 0;
  let matched = 0;
  // The running order: clear `left` gems of one color for points and a free power gem.
  let orders = 0, gifts = 0;
  const order = { color: 0, left: 12 };
  let cascade = 0;
  let hammers = 0;
  let armed = false;
  let madeLightning = false;
  let madeCrystal = false;
  let tipUntil = 0;
  let tipped = false;
  let clock = 0;
  let zapN = 8;
  let mult = 1;
  let curTint = "#fff";
  let pendingBlast = -1;
  let clearBase = 0.18;
  let finishMsg = "";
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
  let score = 0;
  let level = 1;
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
  const ncol = () => Math.min(colors.length, level + cfg.colors);

  function enter(next: Phase, seconds: number) {
    phase = next;
    progress = 0;
    duration = seconds;
  }

  function swap(a: number, b: number) {
    const gem = board[a];
    board[a] = board[b];
    board[b] = gem;
  }

  function runs() {
    const lines: number[][] = [];
    for (const step of [1, 8]) {
      for (let lane = 0; lane < 8; lane++) {
        const base = step === 1 ? lane * 8 : lane;
        for (let a = 0, b; a < 8; a = b) {
          const color = board[base + a * step].color;
          b = a + 1;
          while (b < 8 && board[base + b * step].color === color) b++;
          if (color >= 0 && b - a >= 3) {
            const line = [];
            for (let k = a; k < b; k++) line.push(base + k * step);
            lines.push(line);
          }
        }
      }
    }
    return lines;
  }

  function findMove() {
    for (let i = 0; i < 64; i++) {
      for (const j of [i + 1, i + 8]) {
        if (j >= 64 || (j === i + 1 && i % 8 === 7)) continue;
        if (board[i].power === "prism" || board[j].power === "prism") return [i, j];
        if (isSpecial(board[i]) && isSpecial(board[j])) return [i, j];
        if (board[i].color === board[j].color) continue;
        swap(i, j);
        const valid = runs().length > 0;
        swap(i, j);
        if (valid) return [i, j];
      }
    }
  }

  function specialPair() {
    for (let i = 0; i < 64; i++) {
      for (const j of [i + 1, i + 8]) {
        if (j >= 64 || (j === i + 1 && i % 8 === 7)) continue;
        if (isSpecial(board[i]) && isSpecial(board[j])) return [i, j];
      }
    }
  }

  function deal() {
    do {
      for (let i = 0; i < 64; i++) {
        let color;
        do color = pick(ncol());
        while ((i % 8 >= 2 && color === board[i - 1].color && color === board[i - 2].color) ||
          (i >= 16 && color === board[i - 8].color && color === board[i - 16].color));
        board[i] = { color };
      }
      hint = findMove();
    } while (!hint);
  }
  deal();
  order.color = pick(ncol());

  function shuffle() {
    for (let attempt = 0; attempt < 80; attempt++) {
      for (let i = 63; i > 0; i--) swap(i, pick(i + 1));
      if (!runs().length && (hint = findMove())) return;
    }
    const powers = board.map(gem => gem.power);
    deal();
    powers.forEach((power, i) => { board[i].power = power; });
    // Powers glued back onto a fresh deal can recreate a match or erase the only move.
    if (runs().length || !(hint = findMove())) deal();
  }

  function pop(i: number, count: number, tint?: string) {
    fx.burst(x(i), y(i), tint ?? gemColors[board[i].color] ?? gemColors[spark(gemColors.length)], count, 170);
  }

  function announce(name: string, tint: string, i: number) {
    fx.pickup(x(i), y(i), name, tint);
  }

  function createPower(i: number, power: Power) {
    rewards.set(i, { color: power === "prism" ? -1 : board[i].color, power });
    announce(names[power], tints[power], i);
  }

  function reward(lines: number[][]) {
    while (lines.length) {
      let longest = lines.pop()!;
      const group = new Set(longest);
      let junction = -1;
      for (let k = lines.length - 1; k >= 0; k--) {
        const cross = lines[k].find(i => group.has(i));
        if (cross === undefined) continue;
        junction = cross;
        const line = lines.splice(k, 1)[0];
        if (line.length > longest.length) longest = line;
        for (const i of line) group.add(i);
        k = lines.length;
      }
      for (const i of group) hit.add(i);
      if (cascade > 0) {
        cascade--;
        const i = longest[longest.length >> 1];
        createPower(i, randomPowers[pick(randomPowers.length)]);
        if (longest.length < 4 && junction < 0) continue;
      }
      if (longest.length < 4 && junction < 0) continue;
      const power = longest.length >= 5 ? "prism" : junction >= 0 ? "bomb" :
        longest[1] - longest[0] === 1 ? "row" : "column";
      const at = power === "bomb" ? junction :
        phase === "swap" && longest.includes(to) ? to :
        phase === "swap" && longest.includes(from) ? from : longest[longest.length >> 1];
      if (rewards.has(at)) {
        const extra = longest.find(i => !rewards.has(i))!;
        rewards.set(extra, rewards.get(at)!);
      }
      createPower(at, power);
    }
  }

  /** Add a cell to the hit set; its clear animation starts `d` seconds in. */
  function add(i: number, d = 0) {
    if (i < 0 || i >= 64) return;
    hit.add(i);
    if (!delay.has(i)) delay.set(i, Math.min(d, 0.9));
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

  function zap(origin: number, d0: number, n: number) {
    const available = [];
    for (let i = 0; i < 64; i++) if (!hit.has(i)) available.push(i);
    let prev = origin;
    for (let k = 0; k < n && available.length; k++) {
      const j = available.splice(pick(available.length), 1)[0];
      bolt(prev, j, d0 + k * 0.04);
      add(j, d0 + (k + 1) * 0.04);
      prev = j;
    }
  }

  function mostCommon(skip: number[] = []) {
    const counts = new Uint8Array(colors.length);
    let best = 0;
    board.forEach((gem, i) => {
      if (gem.color >= 0 && !skip.includes(i) && ++counts[gem.color] > counts[best]) best = gem.color;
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
    const pa = board[from].power!;
    const pb = board[to].power!;
    const key = [kind(pa), kind(pb)].sort().join("+");
    const info = COMBOS[key];
    const at = to;
    const r = at >> 3;
    const col = at % 8;
    consumed.add(from).add(to);
    add(from);
    add(to);
    const other = kind(pa) === "lightning" || kind(pa) === "prism" ? pb : pa;
    // convert-and-fire: every cell in `cells` becomes `make()` and fires in sequence
    const sequence = (cells: number[], make: () => Power, step: number) => {
      cells.forEach((j, k) => {
        board[j] = { ...board[j], power: make() };
        add(j, 0.1 + k * step);
      });
    };
    const rest = (skip: number[] = []) => {
      const list: number[] = [];
      for (let i = 0; i < 64; i++) if (i !== from && i !== to && !skip.includes(i)) list.push(i);
      return shuffled(list);
    };
    const line = () => (random() < 0.5 ? "row" : "column") as Power;
    if (key === "line+line") {
      for (let k = 0; k < 8; k++) {
        add(r * 8 + k, Math.abs(k - col) * 0.03);
        add(k * 8 + col, Math.abs(k - r) * 0.03);
      }
      vfx.push({ k: "row", i: at, d: 0, r: 12 }, { k: "col", i: at, d: 0, r: 12 });
    } else if (key === "bomb+line") {
      for (let dd = -1; dd <= 1; dd++) {
        for (let k = 0; k < 8; k++) {
          if (r + dd >= 0 && r + dd < 8) add((r + dd) * 8 + k, Math.abs(k - col) * 0.025);
          if (col + dd >= 0 && col + dd < 8) add(k * 8 + col + dd, Math.abs(k - r) * 0.025);
        }
      }
      vfx.push({ k: "row", i: at, d: 0, r: cell * 3 }, { k: "col", i: at, d: 0, r: cell * 3 });
    } else if (key === "bomb+bomb") {
      for (let rr = r - 2; rr <= r + 2; rr++) {
        for (let cc = col - 2; cc <= col + 2; cc++) {
          if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) add(rr * 8 + cc, Math.hypot(rr - r, cc - col) * 0.04);
        }
      }
      vfx.push({ k: "ring", i: at, d: 0, r: 150 }, { k: "ring", i: at, d: 0.12, r: 110 });
      pendingBlast = at;
    } else if (key === "bomb+lightning" || key === "lightning+line") {
      const picks = rest().slice(0, 8);
      let prev = at;
      picks.forEach((j, k) => {
        bolt(prev, j, 0.08 + k * 0.08);
        prev = j;
      });
      sequence(picks, () => (kind(other) === "line" ? line() : "bomb"), 0.08);
      vfx.push({ k: "ring", i: at, d: 0, r: 90 });
    } else if (key === "lightning+lightning") {
      const picks = rest().slice(0, 16);
      let prev = at;
      picks.forEach((j, k) => {
        bolt(prev, j, k * 0.045);
        add(j, 0.05 + k * 0.045);
        prev = j;
      });
      vfx.push({ k: "ring", i: at, d: 0, r: 120 }, { k: "ring", i: at, d: 0.2, r: 160 });
    } else if (key === "line+prism" || key === "bomb+prism" || key === "lightning+prism") {
      const color = mostCommon([from, to]);
      const cells = shuffled(rest().filter(i => board[i].color === color));
      const step = Math.min(0.07, 0.7 / Math.max(1, cells.length));
      const o = kind(pa) === "prism" ? pb : pa;
      if (key === "lightning+prism") zapN = 3;
      sequence(cells, () => (kind(o) === "line" ? line() : (o as Power)), step);
      vfx.push({ k: "ring", i: at, d: 0, r: 140 });
    } else {
      for (let i = 0; i < 64; i++) add(i, Math.hypot(x(i) - x(at), y(i) - y(at)) / 420);
      vfx.push({ k: "nova", i: at, d: 0, r: size * 1.1 }, { k: "ring", i: at, d: 0.15, r: 200 });
    }
    mult = info.mult;
    curTint = info.tint;
    return info;
  }

  function resolve(fired = -1, blast = -1) {
    hit.clear();
    rewards.clear();
    consumed.clear();
    delay.clear();
    arcs.length = 0;
    vfx.length = 0;
    zapN = 8;
    mult = 1;
    let info: { name: string; tint: string; mult: number } | undefined;
    const special2 = phase === "swap" && isSpecial(board[from]) && isSpecial(board[to]);
    const prismSwap = phase === "swap" && !special2 && (board[from].power === "prism" || board[to].power === "prism");
    if (blast >= 0) {
      for (let rr = (blast >> 3) - 2; rr <= (blast >> 3) + 2; rr++) {
        for (let cc = blast % 8 - 2; cc <= blast % 8 + 2; cc++) {
          if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) add(rr * 8 + cc, Math.hypot(rr - (blast >> 3), cc - blast % 8) * 0.04);
        }
      }
      vfx.push({ k: "ring", i: blast, d: 0, r: 170 });
      mult = 3;
      curTint = COMBOS["bomb+bomb"].tint;
      info = { name: "BIG BANG!", tint: COMBOS["bomb+bomb"].tint, mult: 3 };
    } else if (fired >= 0) add(fired);
    else if (special2) info = merge();
    else if (prismSwap) {
      add(from);
      add(to);
      if (board[from].color === board[to].color) {
        for (let i = 0; i < 64; i++) add(i);
      }
    } else reward(runs());
    if (!hit.size) return false;
    if (!combo) {
      moves++;
      if (mode === "moves") movesLeft--;
      matched = 0;
      madeLightning = madeCrystal = false;
      fever.reset();
    }
    if (fired < 0 && blast < 0 && !prismSwap && !special2) matched += hit.size;
    const focus = hit.has(to) && !combo ? to : hit.values().next().value!;
    if (!madeLightning && matched >= cfg.thunder) {
      for (const i of hit) if (!rewards.has(i)) {
        createPower(i, "lightning");
        madeLightning = true;
        break;
      }
    }
    if (timed && !madeCrystal && combo >= 1 && random() < (combo >= 2 ? 0.55 : 0.2) * cfg.crystal) {
      for (const i of hit) if (!rewards.has(i)) {
        createPower(i, "time");
        madeCrystal = true;
        break;
      }
    }

    let special = !!info;
    for (const i of hit) {
      const power = board[i].power;
      if (!power || consumed.has(i)) continue;
      special = true;
      const d0 = delay.get(i) ?? 0;
      if (power === "time") {
        if (timed) timeLeft += 10;
        announce("Time Crystal +10s", tints.time, i);
      } else if (power === "lightning") {
        zap(i, d0, zapN);
        if (!info) announce("Lightning", tints.lightning, i);
      } else if (power === "prism") {
        const color = i === fired ? mostCommon() : prismSwap && (i === from || i === to)
          ? board[i === from ? to : from].color
          : board.find((gem, j) => gem.color >= 0 && !hit.has(j))?.color;
        for (let j = 0; j < 64; j++) if (board[j].color === color) add(j, d0 + 0.05);
      } else if (power === "bomb") {
        for (let row = Math.max(0, (i >> 3) - 1); row <= Math.min(7, (i >> 3) + 1); row++) {
          for (let col = Math.max(0, i % 8 - 1); col <= Math.min(7, i % 8 + 1); col++) add(row * 8 + col, d0 + 0.04);
        }
      } else {
        for (let k = 0; k < 8; k++) {
          const j = power === "row" ? (i & 56) + k : i % 8 + k * 8;
          add(j, d0 + Math.abs(power === "row" ? k - i % 8 : k - (i >> 3)) * 0.025);
        }
      }
    }
    combo++;
    if (timed && combo >= 3) timeLeft += cfg.bonus;
    if (fever.hit()) {
      fx.pickup(x(focus), y(focus), "Fever", "#ff965e");
    }
    if (combo === 1 && moves % cfg.rain === 0) {
      cascade += 3;
      announce("Rainbow Cascade", "#ffa5ea", focus);
    }
    const feverOn = fever.fever > 0;
    let prize = 0;
    for (const i of hit) if (board[i].color === order.color) order.left--;
    if (order.left <= 0) {
      prize = 200 + 100 * Math.min(8, orders++);
      gifts++;
      if (timed) timeLeft += 3;
      if (mode === "moves") movesLeft++;
      fx.banner("ORDER FILLED!", gemColors[order.color], "+" + prize + (timed ? " · +3s" : mode === "moves" ? " · +1 move" : ""));
      fx.burst(x(focus), y(focus), gemColors[order.color], 28, 260);
      order.color = (order.color + 1 + pick(ncol() - 1)) % ncol();
      order.left = 12 + 2 * Math.min(6, orders);
    }
    const points = hit.size * 10 * combo * (feverOn ? 2 : 1) * mult + prize;
    const earnedHammers = Math.floor((score + points) / cfg.hammer) - Math.floor(score / cfg.hammer);
    if (earnedHammers) {
      hammers += earnedHammers;
      announce("Hammer", "#ffc35e", focus);
    }
    setScore(score += points);
    buzz(hit.size >= 64 || combo >= 4 ? "big" : combo >= 2 || special ? "hit" : "tap");
    fx.popup(Math.max(38, Math.min(size - 38, x(focus))), y(focus), "+" + points, info?.tint ?? C.gold, !!info);
    notice = combo > 1 ? "Combo ×" + combo + "!" + (timed && combo >= 3 ? "   +" + cfg.bonus + "s" : "") :
      hit.size === 64 ? "Board cleared!" : special ? "Chain reaction!" : "";
    noticeUntil = clock + 1100;
    if (info) {
      fx.banner(info.name, info.tint, "x" + info.mult + " points");
      fx.flash(info.tint);
      fx.hitStop(0.14);
      fx.slowMo(0.9);
      fx.punch(0.08);
      fx.shake(12);
      fx.ring(x(focus), y(focus), info.tint, 140);
      fx.burst(x(focus), y(focus), info.tint, 30, 280);
    } else if (special || combo >= 3 || hit.size >= 5) {
      fx.shake(special ? 5 : 3);
      fx.hitStop(special ? 0.065 : 0.045);
      fx.punch(special ? 0.02 : 0.01);
      if (combo >= 4 || hit.size >= 12) fx.slowMo(0.25);
    }
    clearBase = special ? 0.27 : 0.18;
    let maxD = 0;
    for (const d of delay.values()) maxD = Math.max(maxD, d);
    for (const a of arcs) maxD = Math.max(maxD, a.d);
    for (const v of vfx) maxD = Math.max(maxD, v.d);
    enter("clear", clearBase + maxD + (arcs.length || vfx.length ? 0.12 : 0));
    return true;
  }

  function drop() {
    let maxFall = 0;
    for (let col = 0; col < 8; col++) {
      let dest = 56 + col;
      for (let i = dest; i >= 0; i -= 8) {
        if (hit.has(i) && !rewards.has(i)) continue;
        board[dest] = rewards.get(i) ?? board[i];
        falls[dest] = (dest - i) / 8;
        dest -= 8;
      }
      const count = (dest >> 3) + 1;
      maxFall = Math.max(count, maxFall);
      for (; dest >= 0; dest -= 8) {
        board[dest] = { color: pick(ncol()) };
        falls[dest] = count;
      }
    }
    enter("drop", 0.18 + 0.032 * maxFall);
  }

  function finish(msg: string) {
    finishMsg = msg;
    buzz("big");
    enter("finish", 0.9);
    fx.shake(5);
    fx.banner(msg.toUpperCase(), theme.a);
    selected = cursor = -1;
    anchor = undefined;
  }

  function toggleHammer() {
    if (!hammers) {
      armed = false;
      return;
    }
    armed = !armed;
    selected = -1;
    anchor = undefined;
  }

  function choose(i: number) {
    if (armed || (selected === i && board[i].power)) {
      if (armed) {
        hammers--;
        armed = false;
        announce("Hammer", "#ffc35e", i);
      }
      selected = -1;
      from = to = i;
      combo = 0;
      resolve(i);
      return;
    }
    if (selected >= 0 && (Math.abs(selected - i) === 8 ||
        (Math.abs(selected - i) === 1 && (selected >> 3) === (i >> 3)))) {
      from = selected;
      to = i;
      selected = -1;
      combo = 0;
      notice = "";
      enter("swap", 0.14);
    } else selected = selected === i ? -1 : i;
  }

  function neighbor(i: number, d: number) {
    const j = i + d;
    return j < 0 || j >= 64 || Math.abs(j % 8 - i % 8) > 1 ? i : j;
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      if (e.type === "pointercancel") anchor = undefined;
      return;
    }
    if (!e.isPrimary || phase !== "idle") return;
    if (e.type === "pointercancel") {
      anchor = undefined;
      return;
    }
    if (e.type === "pointerdown") {
      cursor = -1;
      for (let k = 0; k < trayRects.length; k++) {
        if (!inRect(trayRects[k], e.offsetX, e.offsetY)) continue;
        if (k === 0) toggleHammer();
        else finish("Nice session!");
        return;
      }
      const col = Math.floor((e.offsetX - left) / (scale * cell));
      const row = Math.floor((e.offsetY - top) / (scale * cell));
      if (col < 0 || row < 0 || row >= 8 || col >= 8) return;
      canvas.setPointerCapture(e.pointerId);
      anchor = { id: e.pointerId, x: e.offsetX, y: e.offsetY };
      origin = row * 8 + col;
    } else if (anchor?.id === e.pointerId) {
      const dx = e.offsetX - anchor.x;
      const dy = e.offsetY - anchor.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 13 * scale) {
        const dest = neighbor(origin, Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 8 * Math.sign(dy));
        if (dest !== origin && !armed) {
          selected = origin;
          choose(dest);
        }
        anchor = undefined;
      } else if (e.type === "pointerup") {
        choose(origin);
        anchor = undefined;
      }
    }
  }

  const dirs: Record<string, number> = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
  function key(e: KeyboardEvent) {
    if (isPaused()) return;
    if (phase !== "idle" || !(e.code in dirs || e.code === "Space" || e.code === "Enter" || e.code === "KeyH")) return;
    e.preventDefault();
    anchor = undefined;
    if (cursor < 0) cursor = 27;
    if (e.code === "Enter") {
      if (board[selected]?.power) choose(selected);
    } else if (e.code === "KeyH") toggleHammer();
    else if (e.code === "Space") choose(cursor);
    else cursor = neighbor(cursor, dirs[e.code]);
  }

  function update(dt: number) {
    clock += dt * 1000;
    fever.tick(dt);
    if (timed && phase !== "finish") timeLeft = Math.max(0, timeLeft - dt);
    if (timed) elapsed += dt;
    fx.danger = phase === "finish" ? 0 : timed && timeLeft <= 8 ? 1 : mode === "moves" && movesLeft <= 3 ? 0.6 : 0;

    if (phase === "idle") {
      if (timed && timeLeft <= 0) finish("Time’s up!");
      else if (mode === "moves" && movesLeft <= 0) finish("Out of moves!");
      else {
        const prog = timed ? elapsed / (cfg.time / 3) : mode === "moves" ? (moves / cfg.moves) * 3 : moves / 15;
        if (level < 3 && 1 + Math.floor(prog) > level) {
          level++;
          buzz("big");
          fx.banner("LEVEL " + level, theme.a, ncol() + " colors");
        }
      }
      return;
    }
    const before = progress;
    progress = clamp(progress + dt / duration);
    if (phase === "finish") {
      for (let i = 0; i < 64; i++) {
        const delay = Math.hypot(x(i) - size / 2, y(i) - size / 2) / 370;
        if (before < delay && progress >= delay) pop(i, 2);
      }
      return;
    }
    if (phase === "shuffle" && before < 0.5 && progress >= 0.5) shuffle();
    if (progress < 1) return;
    if (phase === "clear") {
      for (const i of hit) pop(i, Math.max(1, Math.min(6, Math.floor(150 / hit.size))));
      drop();
      return;
    }
    if (phase === "swap" || phase === "return") swap(from, to);
    if (phase === "swap") {
      if (!resolve()) enter("return", 0.16);
      return;
    }
    if (phase === "drop") {
      if (pendingBlast >= 0) {
        const at = pendingBlast;
        pendingBlast = -1;
        if (resolve(-1, at)) return;
      }
      if (resolve()) return;
      hint = findMove();
      if (!hint && (!timed || timeLeft > 0)) {
        fx.banner("SHUFFLING", C.info, "No moves left");
        if (timed) timeLeft += 0.85;
        enter("shuffle", 0.85);
        return;
      }
    }
    phase = "idle";
    for (; gifts; gifts--) {
      const plain = board.flatMap((gem, i) => gem.power ? [] : [i]);
      if (!plain.length) continue;
      const i = plain[pick(plain.length)], power = (["row", "column", "bomb", "lightning"] as const)[pick(4)];
      board[i].power = power;
      announce(names[power], tints[power], i);
    }
    if (!tipUntil && board.some(gem => gem.power)) tipUntil = clock + 5000;
    if (!tipped) {
      const pair = specialPair();
      if (pair) {
        tipped = true;
        hint = pair;
        notice = "Swap two power gems to combine them!";
        noticeUntil = clock + 6000;
      }
    }
    idleSince = last;
  }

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
      c.rotate(last * 0.002);
      for (let k = 0; k < 8; k++) {
        const r = k % 2 ? 3.5 : 10;
        c.lineTo(0, -r);
        c.rotate(Math.PI / 4);
      }
      c.fillStyle = "#7b43ee";
      c.fill();
    } else if (power === "lightning") {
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

  function drawGem(i: number, pulse: number) {
    const gem = board[i];
    let px = x(i);
    let py = y(i);
    let zoom = i === selected || (anchor && i === origin) ? 1.1 : gem.power ? 1 + pulse * 0.08 : 1;
    let squash = 0;
    if (phase === "drop" && falls[i]) {
      const t = clamp(progress / 0.78);
      py -= cell * falls[i] * (1 - t * t);
      squash = t < 1 ? -0.07 * t : 0.12 * Math.sin((progress - 0.78) * Math.PI / 0.22);
    } else if ((phase === "swap" || phase === "return") && (i === from || i === to)) {
      const j = i === from ? to : from;
      px += (x(j) - px) * ease(progress);
      py += (y(j) - py) * ease(progress);
      zoom += Math.sin(progress * Math.PI) * (i === from ? 0.13 : -0.14);
    } else if (phase === "clear" && hit.has(i)) {
      const lp = clamp((progress * duration - (delay.get(i) ?? 0)) / clearBase);
      zoom = 1 + 0.24 * Math.sin(lp * Math.PI) - ease(clamp((lp - 0.32) / 0.68));
    } else if (phase === "shuffle") {
      zoom = Math.abs(Math.cos(progress * Math.PI));
    } else if (phase === "finish") {
      const d = Math.hypot(px - size / 2, py - size / 2) / 370;
      zoom = 1 - ease(clamp((progress - d) * 5));
    }
    if (zoom <= 0) return;
    c.save();
    c.translate(px, py);
    c.scale(zoom * (1 + squash), zoom * (1 - squash));
    c.drawImage(images[gem.color < 0 ? colors.length : gem.color], -22, -22, 44, 44);
    if (gem.power) drawPower(gem.power);
    c.restore();
  }

  function effects() {
    if (phase === "clear") {
      const t = progress * duration;
      for (const i of hit) {
        const d = delay.get(i) ?? 0;
        const lp = clamp((t - d) / clearBase);
        const lt = clamp((t - d) / 0.3);
        const power = consumed.has(i) ? undefined : board[i].power;
        if (lt > 0 && lt < 1) {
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
        c.globalAlpha = Math.sin(lp * Math.PI) * 0.55;
        box(x(i) - 20, y(i) - 20, 40, 40, 8, "#ffffff88");
      }
      const tint = curTint;
      for (const v of vfx) {
        const lt = (t - v.d) / 0.4;
        if (lt < 0 || lt > 1) continue;
        c.globalAlpha = Math.sin(lt * Math.PI) * 0.75;
        if (v.k === "row") box(0, y(v.i) - v.r / 2, size, v.r, v.r / 2, tint);
        else if (v.k === "col") box(x(v.i) - v.r / 2, 0, v.r, size, v.r / 2, tint);
        else {
          c.beginPath();
          c.arc(x(v.i), y(v.i), lt * v.r, 0, TAU);
          c.strokeStyle = v.k === "nova" ? "#fff" : tint;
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
    }
    c.globalAlpha = 1;
  }

  function drawBoard(pulse: number) {
    c.save();
    boardFrame(c, -6, -6, size + 12, size + 12, theme, { r: 16 });
    const showHint = phase === "idle" && last - idleSince >= cfg.hint;
    for (let i = 0; i < 64; i++) {
      const glow = showHint && hint?.includes(i);
      const active = i === selected || (anchor && i === origin);
      const px = x(i) - 20;
      const py = y(i) - 20;
      well(c, px, py, 40, 40, 9);
      if (active || glow || i === cursor) {
        c.save();
        rrect(c, px, py, 40, 40, 9);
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
      if (active && board[i].power) {
        c.save();
        c.beginPath();
        c.arc(x(i), y(i), 22 + pulse * 5, 0, TAU);
        c.strokeStyle = C.gold;
        c.globalAlpha = 0.5 + pulse * 0.5;
        c.lineWidth = 3;
        c.stroke();
        c.restore();
      }
    }
    c.beginPath();
    c.rect(0, 0, size, size);
    c.clip();
    for (let i = 0; i < 64; i++) drawGem(i, pulse);
    effects();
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

  function drawUi() {
    const feverOn = fever.fever > 0;
    const center = timed ? Math.ceil(timeLeft) + "s" : mode === "moves" ? movesLeft + (movesLeft === 1 ? " move" : " moves") : "Zen";
    hud(c, w, theme, {
      left: "Level " + level,
      center,
      right: combo > 1 ? "Combo ×" + combo : mode === "zen" ? moves + (moves === 1 ? " move" : " moves") : "",
    });
    if (timed) bar(c, 20, 51, w - 40, timeLeft / cfg.time, timeLeft <= 10 ? C.bad : theme.a, 4);
    else if (mode === "moves") bar(c, 20, 51, w - 40, movesLeft / cfg.moves, movesLeft <= 3 ? C.bad : theme.a, 4);
    if (feverOn) powerRow(c, prX, prY, [{ icon: "×2", color: "#ff965e", frac: fever.fever / 5 }]);
    const buttons: TrayButton[] = [{ icon: "⚒", label: "Hammer", count: hammers, color: C.gold, active: armed, disabled: !hammers && !armed }];
    if (mode === "zen") buttons.push({ icon: "✓", label: "Done", color: C.good });
    c.save();
    c.translate(trX, 0);
    trayRects = tray(c, colW, trY, theme, buttons).map(r => ({ ...r, x: r.x + trX }));
    c.restore();
    if (wide || !feverOn) {
      const sel = board[selected]?.power;
      const tip = notice && clock < noticeUntil ? notice :
        sel ? "Tap again to fire!" : selected >= 0 ? "Tap a neighbor" :
        tipUntil && clock < tipUntil ? "Double-tap a power gem to fire it" : armed ? "Tap a gem to smash it" : "";
      if (!tip) {
        c.drawImage(images[order.color], noteX - 50, noteY - 14, 28, 28);
        text(c, "Collect " + order.left, noteX + 18, noteY, 14, C.ink, { weight: 700 });
      } else note(tip, noteX, noteY, noteW, notice && clock < noticeUntil || sel ? C.gold : C.muted);
    }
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
    controls.abort();
    cancelAnimationFrame(frame);
  }

  function tick(now: number) {
    if (isPaused()) {
      idleSince += now - last;
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    update(fx.step(real));
    if (skin === 2) {
      glitter += real;
      if (glitter > 0.42) {
        glitter = 0;
        const i = Math.floor(Math.random() * 64);
        fx.burst(x(i), y(i), "#fff4c2", 2, 30);
      }
    }
    draw();
    if (phase === "finish" && progress >= 1) {
      stop();
      gameOver(finishMsg);
    } else frame = requestAnimationFrame(tick);
  }

  const { signal } = controls;
  canvas.addEventListener("pointerdown", pointer, { signal });
  canvas.addEventListener("pointermove", pointer, { signal });
  canvas.addEventListener("pointerup", pointer, { signal });
  canvas.addEventListener("pointercancel", pointer, { signal });
  window.addEventListener("keydown", key, { signal });
  fx.banner("GO!", theme.a);
  tick(last);
  return stop;
};

export default start;
