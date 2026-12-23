import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, bar, block as candy, bomb as fuse, board as boardFrame, hit, hud, panel, rrect, text, tray, well, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Keep the party going until nothing fits." },
    { id: "gems", name: "Gem Dig", desc: "10 levels. Clear every line that hides a gem." },
    { id: "rush", name: "Rush", desc: "Beat the clock. Every line you clear adds time." },
  ],
  howTo: [
    "Drag a shape onto the board. Fill a row or column to clear it.",
    "Clear several lines at once for big points. Every 5th streak earns a bomb.",
    "Turn rotates your shapes. Swap deals new ones.",
  ],
  keys: ["1 2 3 pick, arrows move, Space drops", "R turn, S swap", "Drag shapes with the mouse"],
};

// big: weight of 5+ cell shapes; fair: deals tried until all three shapes can be placed.
const DIFF = {
  easy: { big: 0.45, fair: 40, tools: 3, time: 100, gems: -1 },
  normal: { big: 0.8, fair: 20, tools: 2, time: 80, gems: 0 },
  hard: { big: 1.25, fair: 0, tools: 1, time: 60, gems: 2 },
};
const LEVELS = 10;
const N = 8, CELL = 40, BX = 20;
const FULL = (1 << N) - 1;

/** m[y] holds row y as bits, bit x for column x. */
type Piece = { m: number[]; w: number; h: number; n: number; c: number; boom?: true };

const SHAPES = ["1", "11", "111", "1111", "11111", "11/11", "111/111", "111/111/111", "10/11", "100/100/111", "110/011", "010/111", "100/111"]
  .map((s, c): Piece => {
    const m = s.split("/").map((row) => [...row].reduce((bits, on, x) => bits | (Number(on) << x), 0));
    return { m, w: s.split("/")[0].length, h: m.length, n: s.replace(/[^1]/g, "").length, c };
  });
/** Earned with streaks. Goes on any cell, filled or not, and blasts the 3×3 around it. */
const BOMB: Piece = { m: [1], w: 1, h: 1, n: 1, c: 0, boom: true };
const WEIGHTS = [0.4, 0.9, 1.1, 1, 0.6, 1.2, 0.7, 0.5, 1.2, 0.7, 1, 1, 1.2];
const COLORS = ["#ffd84d", "#ff9a3c", "#3defff", "#39c5ff", "#5a8dff", "#ffc23d", "#39e58c", "#ff4d6d", "#ff7ac8", "#8f7bff", "#ff5f4d", "#c471f5", "#4de0c0"];

function turned(p: Piece): Piece {
  const m = new Array<number>(p.w).fill(0);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.m[y] >> x & 1) m[x] |= 1 << (p.h - 1 - y);
  return { ...p, m, w: p.h, h: p.w };
}

const fits = (b: number[], p: Piece, x: number, y: number) =>
  x >= 0 && y >= 0 && x + p.w <= N && y + p.h <= N && (p.boom || p.m.every((row, i) => !(b[y + i] & row << x)));

const fitsAnywhere = (b: number[], p: Piece) => {
  for (let i = 0; i < N * N; i++) if (fits(b, p, i % N, i / N | 0)) return true;
  return false;
};

/** Board after placing p, before clearing, plus the full rows and columns as bit masks. */
function drop(b: number[], p: Piece, x: number, y: number) {
  const board = b.slice();
  p.m.forEach((row, i) => { board[y + i] |= row << x; });
  const rows = board.reduce((mask, row, i) => row === FULL ? mask | 1 << i : mask, 0);
  const cols = board.reduce((mask, row) => mask & row, FULL);
  return { board, rows, cols };
}

const cleared = ({ board, rows, cols }: ReturnType<typeof drop>) => board.map((row, i) => rows >> i & 1 ? 0 : row & ~cols);

/** Whether all the pieces can be placed in some order. Gives up (false) once the budget runs out. */
function placeable(b: number[], pieces: Piece[], budget = { left: 3000 }): boolean {
  if (!pieces.length) return true;
  return pieces.some((p, k) => {
    const rest = pieces.filter((_, j) => j !== k);
    for (let i = 0; i < N * N && budget.left > 0; i++) {
      const x = i % N, y = i / N | 0;
      if (!fits(b, p, x, y)) continue;
      budget.left--;
      if (placeable(cleared(drop(b, p, x, y)), rest, budget)) return true;
    }
    return false;
  });
}

const bitCount = (n: number) => {
  let c = 0;
  for (; n; n &= n - 1) c++;
  return c;
};

const start: StartGame = ({ ctx, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const scale = Math.min(w / 360, h / 560);
  const height = Math.min(760, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  // the whole canvas in game units: the sky fills it, past the 360-wide stage
  const sx = -left / scale, sy = -top / scale, sw = w / scale, sh = h / scale;
  const BY = 64 + Math.max(0, (height - 560) * 0.3);
  const TY = BY + N * CELL + 12, TOOLS_Y = Math.min(height - 58, TY + 112 + (height - 560) * 0.25);
  canvas.style.touchAction = "none";
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);

  const fx = new Fx();
  let board = new Array<number>(N).fill(0);
  /** Color index of each filled cell; -1 is a gem block. Only read where `board` is set. */
  const color = new Int8Array(N * N);
  let hand: (Piece | null)[] = [null, null, null];
  let vanish: { i: number; c: number; t: number }[] = [];
  let bombs = 0;
  let score = 0, shown = 0, streak = 0, dry = 0, level = 1, linesTotal = 0;
  let turns = D.tools, swaps = D.tools, timeLeft = D.time;
  let ending = 0, message = "", pause = 0, over = false;
  let frame = 0, last = performance.now(), time = 0, pop = 0;
  let toolRects: Rect[] = [];
  // Dragging: pointer id, slot, and the piece's top-left corner on the canvas.
  let pointer = -1, slot = -1, hx = 0, hy = 0, lift = 0;
  // Keyboard cursor; shown once a key is used.
  let keys = false, kx = 2, ky = 2;

  // ---------- Rules ----------

  function roll(): Piece {
    const weight = (i: number) => WEIGHTS[i] * (SHAPES[i].n >= 5 ? D.big : 1);
    let r = random() * WEIGHTS.reduce((sum, _, i) => sum + weight(i), 0);
    let i = 0;
    while (i < SHAPES.length - 1 && (r -= weight(i)) > 0) i++;
    let p = SHAPES[i];
    for (let k = Math.floor(random() * 4); k > 0; k--) p = turned(p);
    return p;
  }

  function deal() {
    let next = [roll(), roll(), roll()];
    for (let i = 0; i < D.fair && !placeable(board, next); i++) next = [roll(), roll(), roll()];
    // A bomb still in hand survives the new deal.
    const kept = hand.some((p) => p?.boom);
    if (kept || bombs > 0) {
      if (!kept) bombs--;
      next[1] = BOMB;
    }
    hand = next;
    pop = 1;
  }

  /** A move is left: some shape fits, now or after using the tools that remain. */
  function alive() {
    if (swaps > 0) return true;
    return hand.some((p) => {
      for (let k = 0; p && k <= Math.min(3, turns); k++, p = turned(p)) if (fitsAnywhere(board, p)) return true;
      return false;
    });
  }

  function buryGems() {
    board.fill(0);
    const cols = new Array<number>(N).fill(0);
    for (let left = Math.min(22, 5 + level + D.gems), tries = 0; left > 0 && tries < 400; tries++) {
      const i = Math.floor(random() * N * N), x = i % N, y = i / N | 0;
      if (board[y] >> x & 1 || bitCount(board[y]) >= 4 || cols[x] >= 4) continue;
      board[y] |= 1 << x;
      cols[x]++;
      color[i] = -1;
      left--;
    }
  }

  function gems() {
    let n = 0;
    for (let i = 0; i < N * N; i++) if (board[i / N | 0] >> i % N & 1 && color[i] < 0) n++;
    return n;
  }

  function end(msg: string, banner: string, good = false) {
    message = msg;
    ending = 1.3;
    pointer = slot = -1;
    fx.banner(banner, good ? C.gold : C.bad);
    if (!good) fx.shake(8);
    haptic("big");
  }

  function checkStuck() {
    if (alive()) {
      if (!hand.some((p) => p && fitsAnywhere(board, p))) fx.banner("NO ROOM!", C.warn, "Use Turn or Swap");
      return;
    }
    if (mode !== "rush") return end(mode === "gems" ? "Out of room · Level " + level : "No room left!", "NO ROOM!");
    // Rush never ends early: sweep the board for a time penalty.
    timeLeft = Math.max(0, timeLeft - 10);
    for (let i = 0; i < N * N; i++) if (board[i / N | 0] >> i % N & 1) vanish.push({ i, c: color[i], t: 0 });
    board.fill(0);
    streak = 0;
    fx.banner("SWEEP!", C.warn, "−10 seconds");
  }

  function blast(k: number, x: number, y: number) {
    hand[k] = null;
    const cx = BX + (x + 0.5) * CELL, cy = BY + (y + 0.5) * CELL, before = gems();
    let n = 0;
    for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(N - 1, x + 1); i++) {
      if (!(board[j] >> i & 1)) continue;
      n++;
      vanish.push({ i: j * N + i, c: color[j * N + i], t: 0 });
      fx.burst(BX + (i + 0.5) * CELL, BY + (j + 0.5) * CELL, tint(color[j * N + i]), 4, 190);
    }
    for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++) board[j] &= ~(7 << x >> 1);
    const points = n * 10 + (before - gems()) * 25;
    score += points;
    fx.impact(cx, cy, C.warn, 1.1);
    fx.ring(cx, cy, C.gold, CELL * 2);
    fx.popup(cx, cy - 20, "BOOM! +" + points, C.gold, true);
    haptic("big");
    settle();
  }

  function place(k: number, x: number, y: number) {
    const p = hand[k]!;
    if (p.boom) return blast(k, x, y);
    const result = drop(board, p, x, y);
    for (let i = 0; i < p.h; i++) for (let j = 0; j < p.w; j++) if (p.m[i] >> j & 1) color[(y + i) * N + x + j] = p.c;
    hand[k] = null;
    score += p.n;
    const lines = bitCount(result.rows) + bitCount(result.cols);
    const cx = BX + (x + p.w / 2) * CELL, cy = BY + (y + p.h / 2) * CELL;
    if (lines) {
      const before = gems();
      for (let i = 0; i < N * N; i++) {
        if (result.rows >> (i / N | 0) & 1 || result.cols >> i % N & 1) {
          vanish.push({ i, c: color[i], t: -(Math.abs(i % N - x) + Math.abs((i / N | 0) - y)) * 0.02 });
          fx.burst(BX + (i % N + 0.5) * CELL, BY + ((i / N | 0) + 0.5) * CELL, tint(color[i]), 2, 150);
        }
      }
      board = cleared(result);
      dry = 0;
      streak++;
      linesTotal += lines;
      const found = before - gems();
      const points = 10 * lines * lines * Math.min(8, streak) + found * 25;
      score += points;
      if (mode === "rush") timeLeft = Math.min(D.time, timeLeft + lines * Math.max(1.5, 4 - linesTotal / 20));
      fx.popup(cx, cy - 20, "+" + points, C.gold, true);
      fx.shake(3 + lines * 2);
      if (lines >= 3) {
        swaps++;
        fx.flash(theme.a);
        fx.banner(lines + " LINES!", C.gold, "+1 Swap");
      } else if (streak >= 2) fx.banner("STREAK ×" + Math.min(8, streak), theme.a);
      if (streak % 5 === 0) {
        bombs++;
        fx.banner("BOMB EARNED!", C.warn, "It comes with your next shapes");
      }
      if (board.every((row) => !row)) {
        score += 300;
        fx.banner("ALL CLEAR!", C.good, "+300");
      }
      haptic(lines > 1 ? "big" : "hit");
    } else {
      board = result.board;
      if (++dry >= 3) streak = 0;
      haptic("tap");
    }
    settle();
  }

  /** After any move: finish the level, or deal again and check that a move is left. */
  function settle() {
    if (mode === "gems" && !gems()) {
      const bonus = 100 * level;
      score += bonus;
      pause = 1.2;
      fx.banner("LEVEL CLEAR!", C.gold, "+" + bonus);
    } else {
      if (hand.every((q) => !q)) deal();
      checkStuck();
    }
    setScore(score);
  }

  function useTool(i: number) {
    if (ending || pause) return;
    if (i === 0 && turns > 0) {
      turns--;
      hand = hand.map((p) => p && turned(p));
      pop = 1;
    } else if (i === 1 && swaps > 0) {
      swaps--;
      deal();
    } else return;
    pointer = slot = -1;
    haptic("tap");
    checkStuck();
  }

  // ---------- Drawing ----------

  const tint = (c: number) => c < 0 ? "#7ef6ff" : skin === 1 ? "#c5d7ea" : skin === 2 ? "#ffcf4a" : COLORS[c];

  function block(x: number, y: number, s: number, c: number, alpha = 1) {
    const g = s * 0.04;
    ctx.globalAlpha = alpha;
    candy(ctx, x + g, y + g, s - g * 2, s - g * 2, c < 0 ? "#3a5590" : tint(c), { r: s * 0.2 });
    if (c < 0) {
      const q = s * (0.27 + Math.sin(time * 4 + x * 0.05 + y * 0.03) * 0.02), mx = x + s / 2, my = y + s / 2;
      ctx.beginPath();
      ctx.moveTo(mx, my - q);
      ctx.lineTo(mx + q, my);
      ctx.lineTo(mx, my + q);
      ctx.lineTo(mx - q, my);
      ctx.closePath();
      ctx.fillStyle = "#7ef6ff";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(mx, my - q);
      ctx.lineTo(mx, my);
      ctx.lineTo(mx - q, my);
      ctx.closePath();
      ctx.fillStyle = "#ffffffc0";
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function shape(p: Piece, x: number, y: number, s: number, alpha = 1) {
    if (p.boom) {
      ctx.globalAlpha = alpha;
      fuse(ctx, x + s / 2, y + s / 2, s * 0.42, time);
      ctx.globalAlpha = 1;
      return;
    }
    for (let i = 0; i < p.h; i++) for (let j = 0; j < p.w; j++) if (p.m[i] >> j & 1) block(x + j * s, y + i * s, s, p.c, alpha);
  }

  /** Where the held shape would land, if anywhere. */
  function aim() {
    const p = hand[slot];
    if (!p) return null;
    const x = pointer < 0 ? kx : Math.round((hx - BX) / CELL), y = pointer < 0 ? ky : Math.round((hy - BY) / CELL);
    return { p, x, y, ok: fits(board, p, x, y) };
  }

  function draw() {
    ctx.translate(sx, sy);
    backdrop(ctx, sw, sh, time, theme, { level: mode === "gems" ? level : linesTotal / 10 | 0 });
    ctx.translate(-sx, -sy);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sy, 360, sh);
    ctx.clip();
    fx.camera(ctx, 180, height / 2);
    boardFrame(ctx, BX - 7, BY - 7, N * CELL + 14, N * CELL + 14, theme);
    const target = ending || pause ? null : aim();
    const preview = target?.ok && !target.p.boom ? drop(board, target.p, target.x, target.y) : null;
    for (let i = 0; i < N * N; i++) {
      const cx = i % N, cy = i / N | 0, x = BX + cx * CELL, y = BY + cy * CELL;
      if (board[cy] >> cx & 1) block(x, y, CELL, ending && mode !== "rush" ? 4 : color[i], ending ? 0.45 : 1);
      else well(ctx, x + 2, y + 2, CELL - 4, CELL - 4);
      if (preview ? preview.rows >> cy & 1 || preview.cols >> cx & 1 : target?.ok && Math.abs(cx - target.x) < 2 && Math.abs(cy - target.y) < 2) {
        rrect(ctx, x + 2, y + 2, CELL - 4, CELL - 4, 7);
        ctx.fillStyle = "#ffffff" + (Math.sin(time * 9) > 0 ? "55" : "3c");
        ctx.fill();
      }
    }
    if (target?.ok) shape(target.p, BX + target.x * CELL, BY + target.y * CELL, CELL, 0.45);
    for (const v of vanish) {
      const k = 1 - Math.max(0, v.t) / 0.28, s = CELL * k;
      block(BX + (v.i % N + 0.5) * CELL - s / 2, BY + ((v.i / N | 0) + 0.5) * CELL - s / 2, s, v.c);
    }

    hand.forEach((p, k) => {
      const x = 20 + k * 109;
      panel(ctx, x, TY, 102, 102, { r: 16, border: k === slot && pointer < 0 ? theme.a : C.line, alpha: 0.8 });
      if (!p || (k === slot && pointer >= 0)) return;
      const s = (p.boom ? 50 : Math.min(22, 88 / Math.max(p.w, p.h))) * (1 - pop * 0.4);
      shape(p, x + 51 - p.w * s / 2, TY + 51 - p.h * s / 2, s, fitsAnywhere(board, p) ? 1 : 0.35);
    });
    toolRects = tray(ctx, 360, TOOLS_Y, theme, [
      { icon: "↻", label: "Turn", count: turns, color: C.info, disabled: !turns },
      { icon: "⇄", label: "Swap", count: swaps, color: C.gold, disabled: !swaps },
    ]);
    if (target && pointer >= 0) shape(target.p, hx, hy, CELL, 0.95);
    else if (target && !target.ok) shape(target.p, BX + kx * CELL, BY + ky * CELL, CELL, 0.25);
    fx.drawWorld(ctx);
    ctx.restore();

    const secs = Math.ceil(timeLeft);
    hud(ctx, 360, theme, {
      left: mode === "gems" ? "Level " + level + "/" + LEVELS : linesTotal + (linesTotal === 1 ? " line" : " lines"),
      center: mode === "gems" ? "◆ " + gems() : mode === "rush" ? Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : Math.round(shown).toLocaleString("en-US"),
      right: streak > 1 ? "Streak ×" + Math.min(8, streak) : "",
    }, 8 + sy);
    if (mode === "rush") bar(ctx, 28, 51 + sy, 304, timeLeft / D.time, timeLeft < 10 ? C.bad : theme.a, 4);
    ctx.translate(sx, sy);
    fx.drawOverlay(ctx, sw, sh);
    ctx.translate(-sx, -sy);
  }

  // ---------- Loop & input ----------

  function nextLevel() {
    if (level === LEVELS) return end("All levels clear! Score " + score, "GEMS GALORE!", true);
    level++;
    buryGems();
    deal();
    checkStuck();
    fx.banner("LEVEL " + level, theme.a, gems() + " gems");
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    if (isPaused()) return;
    const dt = fx.step(real);
    time += dt;
    pop = Math.max(0, pop - dt * 6);
    shown += (score - shown) * Math.min(1, dt * 10);
    for (const v of vanish) v.t += dt;
    vanish = vanish.filter((v) => v.t < 0.28);
    if (pause > 0 && (pause -= dt) <= 0) {
      pause = 0;
      nextLevel();
    }
    if (mode === "rush" && !ending) {
      timeLeft = Math.max(0, timeLeft - dt);
      fx.danger = timeLeft < 10 ? 1 - timeLeft / 10 : 0;
      if (!timeLeft) end("Time's up! " + linesTotal + " lines", "TIME'S UP!");
    }
    draw();
    if (ending > 0 && (ending -= real) <= 0 && !over) {
      over = true;
      cleanup();
      gameOver(message);
    }
  }

  function follow(px: number, py: number) {
    const p = hand[slot];
    if (!p) return;
    hx = px - p.w * CELL / 2;
    hy = py - p.h * CELL / 2 - lift;
  }

  function pointerEvent(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      if (pointer >= 0) pointer = slot = -1;
      return;
    }
    const r = canvas.getBoundingClientRect();
    const px = ((e.clientX - r.left) * w / r.width - left) / scale, py = ((e.clientY - r.top) * h / r.height - top) / scale;
    if (e.type === "pointerdown") {
      if (pointer >= 0 || ending || pause) return;
      const tool = toolRects.findIndex((b) => hit(b, px, py));
      if (tool >= 0) return useTool(tool);
      const k = Math.floor((px - 17) / 109);
      if (py < TY - 6 || py > TY + 110 || !hand[k]) return;
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      slot = k;
      keys = false;
      // Fingers hide the shape, so hold it above them.
      lift = e.pointerType === "mouse" ? 0 : 30 + hand[k].h * CELL / 2;
      follow(px, py);
      haptic("tap");
    } else if (e.pointerId === pointer) {
      follow(px, py);
      if (e.type === "pointermove") return;
      const target = e.type === "pointerup" ? aim() : null, k = slot;
      pointer = slot = -1;
      if (target?.ok) place(k, target.x, target.y);
    }
  }

  function keyEvent(e: KeyboardEvent) {
    if (isPaused() || ending || pause || pointer >= 0) return;
    const pick = (k: number) => {
      const p = hand[k];
      if (!p) return;
      slot = k;
      kx = Math.min(kx, N - p.w);
      ky = Math.min(ky, N - p.h);
    };
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (move || e.key === " ") {
      e.preventDefault();
      if (!keys || !hand[slot]) {
        keys = true;
        return pick(hand.findIndex(Boolean));
      }
    }
    const p = hand[slot];
    if (move && p) {
      kx = Math.max(0, Math.min(N - p.w, kx + move[0]));
      ky = Math.max(0, Math.min(N - p.h, ky + move[1]));
    } else if (e.key === " " && !e.repeat) {
      if (!aim()?.ok) return fx.shake(3);
      place(slot, kx, ky);
      slot = -1;
      pick(hand.findIndex(Boolean));
    } else if (e.key >= "1" && e.key <= "3") {
      keys = true;
      pick(Number(e.key) - 1);
    } else if (/^[rs]$/i.test(e.key) && !e.repeat) {
      useTool(e.key.toLowerCase() === "r" ? 0 : 1);
      if (keys) pick(hand.findIndex(Boolean));
    }
  }

  const pointerTypes = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const t of pointerTypes) canvas.removeEventListener(t, pointerEvent);
    window.removeEventListener("keydown", keyEvent);
  }
  for (const t of pointerTypes) canvas.addEventListener(t, pointerEvent);
  window.addEventListener("keydown", keyEvent);
  if (mode === "gems") buryGems();
  deal();
  fx.banner(mode === "gems" ? "LEVEL 1" : "PARTY TIME!", theme.a, mode === "gems" ? "Clear " + gems() + " gems" : undefined);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
