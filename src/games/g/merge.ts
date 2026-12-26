import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, block, board as boardFrame, hit, hud, powerRow, reducedMotion, rrect, star, text, tray, well, type ActivePower, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic 4x4", desc: "Merge to 2048 on the classic 4x4 board." },
    { id: "big", name: "Big 5x5", desc: "A roomier 5x5 board with smaller tiles." },
    { id: "blitz", name: "Blitz", desc: "Score as much as you can before time runs out." },
  ],
  howTo: ["Swipe or use arrow keys to slide tiles.", "Equal numbers merge. Use power gems wisely.", "Merge a star tile before its moves run out for a jackpot."],
  keys: ["Arrow keys slide tiles", "Drag mouse to swipe"],
};

// Difficulty table: p4 = chance a new tile is a 4, first/step = score for the first power gem and the gap between them,
// undo = score per free undo, start = starting powers [bomb, swap, double, clear-2s], extra = hard mode drops an extra tile every N moves,
// time = Blitz seconds.
const CFG = {
  easy: { p4: 0.03, first: 20, step: 72, undo: 280, start: [1, 1, 0, 0], extra: 0, time: 210 },
  normal: { p4: 0.08, first: 36, step: 140, undo: 520, start: [0, 0, 0, 0], extra: 0, time: 175 },
  hard: { p4: 0.05, first: 64, step: 240, undo: 900, start: [0, 0, 0, 0], extra: 3, time: 120 },
} as const;

const DW = 384, DH = 548;
const BX = 12, BY = 92, BOARD = 360, TRAY_Y = 464;

const start: StartGame = ({ canvas, ctx, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const events = new AbortController();
  const { signal } = events;
  const cfg = CFG[difficulty];
  const fx = new Fx();
  const N = mode === "big" ? 5 : 4;
  const blitz = mode === "blitz";
  const cell = BOARD / N, cs = cell / 90;
  const scale = Math.min(w / DW, h / DH);
  const ox = w / 2 - (DW / 2) * scale, oy = h / 2 - (DH / 2) * scale;
  const classic = ["", "#aeecff", "#57e6de", "#96ef9b", "#ffee86", "#ffbf66",
    "#ff906e", "#ff76aa", "#e689ff", "#b299ff", "#7cafff", "#fffbe4"];
  const ice = ["", "#eef6ff", "#c5dff2", "#9ec8e6", "#7eb0d8", "#6a9cc8", "#8fd0e4", "#c5d4ea", "#dce8f6", "#a8bdd2", "#7f9bb6", "#f7fbff"];
  const golds = ["", "#fff8dc", "#ffe9a4", "#ffd56a", "#f0c14a", "#e8a820", "#d4922a", "#c98418", "#ffd98a", "#fff1c0", "#e8b84a", "#fffbe8"];
  const colors = skin === 1 ? ice : skin === 2 ? golds : classic;
  let glitter = 0;
  const board = Array<number>(N * N).fill(0);
  const x = (i: number) => BX + (i % N) * cell + cell / 2;
  const y = (i: number) => BY + Math.floor(i / N) * cell + cell / 2;
  const level = () => Math.max(1, Math.log2(Math.max(...board)) - 1);
  type Slide = { from: number; to: number; value: number };
  type Direction = "left" | "right" | "up" | "down";
  let slides: Slide[] = [], merged: number[] = [], spawned: number[] = [];
  let previous: { tiles: number[]; score: number; lucky: number; luck: number } | undefined;
  // The star tile: its cell, where it slid from, moves left, and moves until the next one.
  let lucky = -1, luckyFrom = -1, luck = 0, calm = 8, jackpot = 0;
  const LUCK = 12;
  let queued: Direction | undefined;
  let score = 0, tokens = 0, earned = 0, frame = 0, last = performance.now();
  let age = .11, time = 0, finish = "", warn = "", moves = 0, timeLeft: number = cfg.time;
  let selected = -1, source = -1, double = false, doubled = -1;
  let fever = 0, multiplier = 1, milestones = 0, pulse = 0;
  let rects: Rect[] = [];
  const reduced = reducedMotion();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  const powers = [
    { name: "Bomb", title: "Bomb", icon: "✹", color: "#ff859d", count: cfg.start[0] },
    { name: "Swap", title: "Swap", icon: "⇄", color: "#76f7e0", count: cfg.start[1] },
    { name: "Double", title: "Double", icon: "×2", color: "#ffda65", count: cfg.start[2] },
    { name: "Clear 2s", title: "Shuffle-up", icon: "↟", color: "#c498ff", count: cfg.start[3] },
  ];
  function announce(id: number, earned = false) {
    const p = powers[id];
    if (earned) p.count++;
    fx.banner((earned ? "+" : "") + p.title.toUpperCase() + "!", p.color);
    fx.flash(p.color);
    const r = rects[id];
    const cx = r ? r.x + r.w / 2 : 45 + 90 * id, cy = r ? r.y + r.h / 2 : TRAY_Y + 25;
    fx.burst(cx, cy, p.color, 14, 90);
    fx.ring(cx, cy, p.color, 40);
  }

  function checkEnd() {
    const blocked = board.every((n, i) => n && (i % N === N - 1 || board[i + 1] !== n) && (i + N >= N * N || board[i + N] !== n));
    // Classic ends at 2048. Big and Blitz keep going: Blitz is a timed score run,
    // and a bigger board is not over just because a 2048 tile exists.
    if (mode === "classic" && board.includes(2048)) finish = "2048!";
    else if (blocked) {
      const seen = new Set<number>();
      let pair = false;
      for (const n of board) {
        if (!n) continue;
        if (seen.has(n)) pair = true;
        else seen.add(n);
      }
      // Swap only helps when two equal tiles exist somewhere. Double cannot merge a stuck board.
      const escape = powers[0].count || (powers[1].count && pair) || (powers[3].count && board.includes(2));
      if (escape) warn = "Board full · Use a power";
      else finish = "No moves";
    }
    if (finish) queued = undefined;
  }

  function usePower(id: number) {
    if (age < .11 || finish) return;
    source = -1;
    if (selected === id) {
      selected = -1;
      return;
    }
    if (!powers[id].count || (id === 2 && double) || (id === 3 && !board.includes(2))) return;
    queued = undefined;
    selected = id;
    if (id === 2) double = true;
    else if (id === 3) {
      for (let i = 0; i < board.length; i++) if (board[i] === 2) destroy(i);
    } else return;
    consume();
  }

  function destroy(i: number) {
    board[i] = 0;
    if (i === lucky) lucky = -1;
    fx.ring(x(i), y(i), powers[selected].color, 60);
    fx.burst(x(i), y(i), powers[selected].color, 20);
    fx.shake(6);
    fx.hitStop(.055);
  }

  function consume() {
    buzz("tap");
    powers[selected].count--;
    announce(selected);
    if (selected !== 2) {
      previous = undefined;
      merged = [];
      spawned = [];
      while (board.filter(Boolean).length < 2) spawn();
      age = .11;
      warn = "";
      checkEnd();
    }
    selected = source = -1;
  }

  function target(i: number) {
    if (!board[i] || i === source) return;
    if (selected === 0) destroy(i);
    else if (source < 0) {
      source = i;
      return;
    } else {
      if (board[source] === board[i]) return;
      [board[source], board[i]] = [board[i], board[source]];
      if (lucky === i) lucky = source;
      else if (lucky === source) lucky = i;
      for (const j of [source, i]) {
        fx.ring(x(j), y(j), powers[1].color, 50);
        fx.burst(x(j), y(j), powers[1].color, 12);
      }
    }
    consume();
  }

  const tint = (n: number) => colors[Math.min(colors.length - 1, Math.log2(n))] || "#fff";
  function spawn() {
    const empty = board.flatMap((n, i) => n ? [] : [i]);
    if (!empty.length) return;
    const i = empty[Math.floor(random() * empty.length)];
    board[i] = random() < 1 - cfg.p4 ? 2 : 4;
    spawned.push(i);
  }

  function move(direction: Direction) {
    if (finish || selected >= 0) return;
    if (age < .16) {
      queued = direction;
      return;
    }
    const vertical = direction === "up" || direction === "down";
    const reversed = direction === "down" || direction === "right";
    const next = Array<number>(N * N).fill(0);
    const paths: Slide[] = [], pairs: number[] = [];
    for (let line = 0; line < N; line++) {
      const indices = Array.from({ length: N }, (_, k) => vertical ? line + N * k : N * line + k);
      if (reversed) indices.reverse();
      const filled = indices.filter(i => board[i]);
      let dest = 0;
      for (let j = 0; j < filled.length; j++) {
        const from = filled[j], to = indices[dest++], value = board[from];
        paths.push({ from, to, value });
        next[to] = value;
        if (value === board[filled[j + 1]]) {
          paths.push({ from: filled[++j], to, value });
          next[to] *= 2;
          pairs.push(to);
        }
      }
    }
    if (paths.every(s => s.from === s.to)) return;
    const oldLevel = level();
    previous = { tiles: board.slice(), score, lucky, luck };
    slides = paths;
    merged = pairs;
    spawned = [];
    age = 0;
    warn = "";
    board.splice(0, N * N, ...next);
    spawn();
    if (cfg.extra && ++moves % cfg.extra === 0 && board.filter(n => !n).length > 1) spawn();
    luckyFrom = lucky;
    jackpot = 0;
    if (lucky >= 0) {
      lucky = paths.find(s => s.from === lucky)!.to;
      if (pairs.includes(lucky)) {
        jackpot = Math.max(50, Math.max(...board));
        score += jackpot;
        lucky = -1;
        calm = 8;
      } else if (--luck <= 0) {
        lucky = -1;
        calm = 5;
      }
    } else if (--calm <= 0 && spawned.length) {
      lucky = spawned[0];
      luck = LUCK;
    }
    if (pairs.length >= 3 && fever <= 0) fx.banner("FEVER!", C.pink);
    if (pairs.length >= 3) fever = 4;
    doubled = double && pairs.length ? pairs[0] : -1;
    if (doubled >= 0) double = false;
    multiplier = pairs.length * (fever ? 2 : 1);
    for (const i of pairs) score += board[i] * multiplier * (i === doubled ? 2 : 1);
    if (score >= cfg.first + milestones * cfg.step) announce(milestones++ % 4, true);
    setScore(score);
    const gained = Math.floor(score / cfg.undo) - earned;
    if (level() > oldLevel) fx.banner(`LEVEL ${level()}`, theme.a);
    else if (pairs.length > 1 && pairs.length < 3) fx.banner(`COMBO x${pairs.length}`, C.warn);
    if (gained > 0) {
      earned += gained;
      tokens += gained;
      const r = rects[4];
      if (r) fx.popup(r.x + r.w / 2, r.y - 6, `+${gained} UNDO`, C.info);
    }
    checkEnd();
  }

  function undo() {
    if (!previous || !tokens || finish) return;
    tokens--;
    board.splice(0, N * N, ...previous.tiles);
    score = previous.score;
    ({ lucky, luck } = previous);
    luckyFrom = -1;
    jackpot = 0;
    previous = queued = undefined;
    setScore(score);
    slides = [];
    merged = [];
    selected = source = -1;
    spawned = board.flatMap((n, i) => n ? [i] : []);
    age = .11;
    warn = "";
  }

  function impact() {
    if (finish || merged.length > 1 || merged.some(i => board[i] >= 64)) {
      fx.shake(6);
      fx.hitStop(.055);
      if (finish || merged.length >= 4) fx.slowMo(.24);
    }
    if (merged.length) pulse = .3;
    if (finish) buzz("big");
    else if (merged.length >= 4) buzz("hit");
    else if (merged.length) buzz("tap");
    if (jackpot) {
      const i = slides.find(s => s.from === luckyFrom)!.to;
      fx.popup(Math.max(95, Math.min(255, x(i))), y(i) - 44, `JACKPOT! +${jackpot}`, C.gold, true);
      fx.impact(x(i), y(i), C.gold, .8);
      fx.burst(x(i), y(i), C.gold, 30, 240);
    }
    for (const i of merged) {
      const v = board[i] * multiplier * (i === doubled ? 2 : 1);
      fx.popup(x(i), y(i) - 18, `+${v}`, v >= 64 ? C.pink : C.warn, v >= 64);
      fx.ring(x(i), y(i), tint(board[i]), 62);
    }
    for (const i of finish ? board.flatMap((n, j) => n ? [j] : []) : merged) {
      fx.burst(x(i), y(i), tint(board[i]), 10);
    }
  }

  function tile(n: number, cx: number, cy: number, size: number, starred = false) {
    if (size <= 0) return;
    const rank = Math.min(colors.length - 1, Math.log2(n));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size * cs, size * cs);
    if (rank >= 5) {
      rrect(ctx, -44, -44, 88, 88, 14);
      ctx.fillStyle = colors[rank] + "42";
      ctx.fill();
    }
    if (rank >= 9) {
      ctx.globalCompositeOperation = "lighter";
      for (let j = 0; j < 8; j++) {
        const x = -35 + j * 10, tip = -50 - Math.sin(j * 5 + time * 8) * 6;
        ctx.fillStyle = skin === 1 ? (j % 2 ? "#b9dcffc0" : "#f4f8ffbc") : skin === 2 ? (j % 2 ? "#ffe08ac0" : "#fff6c0bc") : (j % 2 ? "#ff9d38c0" : "#ff507abc");
        ctx.beginPath();
        ctx.moveTo(x - 8, -34);
        ctx.quadraticCurveTo(x - 6, -42, x + 4, tip);
        ctx.quadraticCurveTo(x + 2, -43, x + 9, -34);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
    block(ctx, -41, -41, 82, 82, colors[rank], { r: 16, lip: 7 });
    text(ctx, String(n), 0, -1, n >= 1000 ? 28 : n >= 100 ? 35 : 43, C.night);
    if (starred) {
      rrect(ctx, -41, -41, 82, 82, 16);
      ctx.lineWidth = 5 + Math.sin(time * 7) * 1.5;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      star(ctx, 31, -31, 22);
      ctx.fillStyle = "#fff";
      ctx.fill();
      star(ctx, 31, -31, 17);
      ctx.fillStyle = "#f0a01c";
      ctx.fill();
      text(ctx, String(luck), 31, -29, 13, C.night);
    }
    ctx.restore();
  }

  function fmt(s: number) {
    const t = Math.max(0, Math.ceil(s));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  }

  function draw() {
    backdrop(ctx, w, h, time, theme, { level: level(), pulse: reduced ? 0 : pulse });
    if (fever > 0) {
      ctx.globalAlpha = .12;
      ctx.fillStyle = C.pink;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    const hl = double ? powers[2].color : selected >= 0 ? powers[selected].color : "";
    const below = hud(ctx, DW, theme, {
      left: `Level ${level()}`,
      center: blitz ? fmt(timeLeft) : String(score),
      right: fever > 0 ? "FEVER ×2" : blitz ? `${score}` : `Best ${Math.max(...board)}`,
    }, 8 - oy / scale);
    const items: ActivePower[] = [];
    if (double) items.push({ icon: "×2", color: powers[2].color, frac: 1 });
    if (fever > 0) items.push({ icon: "★", color: C.pink, frac: fever / 4 });
    if (items.length) powerRow(ctx, DW / 2, below + 15, items);
    ctx.save();
    fx.camera(ctx, BX + BOARD / 2, BY + BOARD / 2);
    boardFrame(ctx, BX - 6, BY - 6, BOARD + 12, BOARD + 12, theme, { border: hl || undefined });
    for (let i = 0; i < N * N; i++) well(ctx, x(i) - 41 * cs, y(i) - 41 * cs, 82 * cs, 82 * cs, 16 * cs);
    if (age < .11) {
      const t = 1 - (1 - age / .11) ** 3;
      for (const s of slides) tile(s.value, x(s.from) + (x(s.to) - x(s.from)) * t, y(s.from) + (y(s.to) - y(s.from)) * t, 1, s.from === luckyFrom);
    } else {
      const t = Math.min(1, (age - .11) / .16);
      for (let i = 0; i < N * N; i++) {
        if (!board[i]) continue;
        const size = spawned.includes(i) ? 1 - (1 - t) ** 3 : merged.includes(i) ? 1 + .15 * Math.sin(t * Math.PI) : 1;
        if (selected >= 0) {
          rrect(ctx, x(i) - 44 * cs, y(i) - 44 * cs, 88 * cs, 88 * cs, 14 * cs);
          ctx.fillStyle = powers[selected].color + (i === source ? "ff" : "66");
          ctx.fill();
        }
        tile(board[i], x(i), y(i), size * (i === source ? .83 : 1), i === lucky);
      }
    }
    fx.drawWorld(ctx);
    ctx.restore();
    rects = tray(ctx, DW, TRAY_Y, theme, [
      ...powers.map((p, i) => ({
        icon: p.icon, label: p.name, count: p.count, color: p.color,
        active: selected === i || (i === 2 && double), disabled: !p.count && !(selected === i || (i === 2 && double)),
      })),
      { icon: "↶", label: "Undo", count: tokens, color: C.info, disabled: !(tokens && previous) },
    ]);
    const hint = selected === 0 ? "Tap a tile to destroy it" : selected === 1 ? source < 0 ? "Tap two tiles to swap" : "Pick a different number" :
      warn ? warn : double ? "Next merge ×2" : fever > 0 ? "FEVER ×2" : "Swipe or use arrow keys  ·  Undo every " + cfg.undo + " pts";
    text(ctx, hint, DW / 2, TRAY_Y + 74, hint.length > 30 ? 13 : 16, warn ? C.warn : C.muted, { weight: 700 });
    ctx.restore();
    ctx.save();
    ctx.scale(scale, scale);
    fx.drawOverlay(ctx, w / scale, h / scale);
    ctx.restore();
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    const dt = fx.step(real);
    if (skin === 2) {
      glitter += real;
      if (glitter > 0.35) {
        glitter = 0;
        const filled = board.flatMap((n, i) => n ? [i] : []);
        if (filled.length) {
          const i = filled[Math.floor(Math.random() * filled.length)];
          fx.burst(x(i), y(i), "#fff4c2", 2, 28);
        }
      }
    }
    last = now;
    pulse = Math.max(0, pulse - real);
    fever = Math.max(0, fever - dt);
    time += dt;
    age += dt;
    fx.danger = !finish && board.filter(n => !n).length <= 1 ? .6 : 0;
    if (blitz && !finish && (timeLeft -= real) <= 0) {
      timeLeft = 0;
      finish = "Time's up";
      queued = undefined;
      selected = source = -1;
      fx.banner("TIME!", C.warn);
      fx.flash(C.warn);
    }
    if (age >= .11 && slides.length) {
      impact();
      slides = [];
    }
    if (age >= .16 && queued) {
      const direction = queued;
      queued = undefined;
      move(direction);
    }
    draw();
    if (finish && age > .98) {
      cleanup();
      gameOver(finish);
    } else frame = requestAnimationFrame(tick);
  }

  let swipe: { id: number; x: number; y: number } | undefined;
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    if (isPaused()) return;
    if (!e.isPrimary) return;
    const cx = (e.offsetX - ox) / scale, cy = (e.offsetY - oy) / scale;
    const b = rects.findIndex(r => hit(r, cx, cy));
    if (b >= 0) {
      if (b === 4) undo();
      else usePower(b);
      return;
    }
    if (selected >= 0) {
      const gx = (cx - BX) / cell, gy = (cy - BY) / cell;
      if (gx >= 0 && gx < N && gy >= 0 && gy < N) target(Math.floor(gx) + N * Math.floor(gy));
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    swipe = { id: e.pointerId, x: e.offsetX, y: e.offsetY };
  }, { signal });
  canvas.addEventListener("pointercancel", () => { swipe = undefined; }, { signal });
  canvas.addEventListener("pointerup", e => {
    e.preventDefault();
    if (swipe?.id !== e.pointerId) return;
    if (isPaused()) { swipe = undefined; return; }
    const dx = e.offsetX - swipe.x, dy = e.offsetY - swipe.y;
    swipe = undefined;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 15) return;
    move(Math.abs(dy) > Math.abs(dx) ? dy > 0 ? "down" : "up" : dx > 0 ? "right" : "left");
  }, { signal });
  window.addEventListener("keydown", e => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    if (isPaused()) return;
    move(e.key.slice(5).toLowerCase() as Direction);
  }, { signal });
  function cleanup() {
    events.abort();
    cancelAnimationFrame(frame);
  }
  spawn();
  spawn();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
