import type { GameMeta, StartGame } from "../types";
import { C, Fx, accent, backdrop, block, board as boardFrame, hit, hud, panel, pill, powerRow, reducedMotion, rrect, text, tray, type ActivePower, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Three fields of growing size. Clear them all." },
    { id: "big", name: "Big Board", desc: "One huge 16x16 minefield." },
    { id: "speed", name: "Speed", desc: "Clear a 9x9 field fast. Faster means a bigger score." },
  ],
  howTo: ["Tap to reveal, hold to flag. Numbers count the mines around them.", "Tap a number with all its mines flagged to open the rest.", "Keep opening tiles quickly for up to ×4 points."],
  keys: ["Click reveal, right-click flag", "Arrows/WASD + Space reveal", "F flags, 1-4 power-ups"],
};

// Difficulty table: mines = mine count multiplier, time = time-bonus multiplier, first/step = opened tiles for the first power
// and between powers, start = starting powers [radar, detector, shield, auto-flag], safe = first tap also clears its neighbors.
const CFG = {
  easy: { mines: 0.55, time: 1.55, first: 6, step: 10, start: [1, 0, 1, 0], safe: true },
  normal: { mines: 0.78, time: 1.1, first: 8, step: 14, start: [0, 0, 0, 0], safe: true },
  hard: { mines: 0.95, time: 0.8, first: 12, step: 18, start: [0, 0, 0, 0], safe: true },
} as const;

const DW = 384, DH = 596;
const BX = 12, BY = 94, BOARD = 360, TOGGLE_Y = 466, TRAY_Y = 516;

const start: StartGame = ({ canvas, ctx, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const events = new AbortController();
  const { signal } = events;
  const cfg = CFG[difficulty];
  const fx = new Fx();
  const big = mode === "big", speed = mode === "speed";
  const maxLevel = big || speed ? 1 : 3;
  const scale = Math.min(w / DW, h / DH);
  const ox = w / 2 - (DW / 2) * scale, oy = h / 2 - (DH / 2) * scale;
  const reduced = reducedMotion();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  const colors = ["", "#75bfff", "#61ecc2", "#ff7997", "#b79aff", "#ffc467", "#76efff", "#ff97e6", "#ffffff"];
  const xs = (i: number) => (i % side + .5) * cell;
  const ys = (i: number) => (Math.floor(i / side) + .5) * cell;
  const mines = new Set<number>(), flags = new Set<number>(), open = new Set<number>();
  const neighbors: number[][] = [], counts: number[] = [], revealAt: number[] = [];
  let radar = false, detector = 0, shield = false, earned = 0, fever = 0;
  // Tiles opened within HURRY seconds of each other raise the multiplier.
  let quick = 0, quickT = 0;
  const HURRY = 3;
  const planted = new Float32Array(256);
  const powers = [
    { name: "Radar", title: "Radar", icon: "◎", color: "#64ffdb", count: cfg.start[0] },
    { name: "Detector", title: "Mine detector", icon: "✹", color: "#ff94b3", count: cfg.start[1] },
    { name: "Shield", title: "Shield", icon: "◆", color: "#9cb5ff", count: cfg.start[2] },
    { name: "Auto-flag", title: "Auto-flag", icon: "⚑", color: "#ffdc87", count: cfg.start[3] },
  ];
  let rects: Rect[] = [];
  const toggles: Rect[] = [{ x: 12, y: TOGGLE_Y, w: 180, h: 40 }, { x: 204, y: TOGGLE_Y, w: 168, h: 40 }];
  /** Tray effects live in design space; fx draws in board space. */
  function announce(id: number, earnedNow = false) {
    const p = powers[id];
    if (earnedNow) p.count++;
    fx.banner((earnedNow ? "+" : "") + p.title.toUpperCase() + "!", p.color);
    fx.flash(p.color);
    const r = rects[id];
    const cx = (r ? r.x + r.w / 2 : 45 + 90 * id) - BX, cy = (r ? r.y + r.h / 2 : TRAY_Y + 25) - BY;
    fx.burst(cx, cy, p.color, 14, 90);
    fx.ring(cx, cy, p.color, 40);
  }

  let level = 0, side = 0, total = 0, cell = 0, score = 0, bonus = 0;
  let cursor = -1;
  let flagMode = false, pressed = -1, hold = 0, timer: number | undefined;
  let time = 0, frame = 0, last = performance.now();
  let state: "playing" | "lost" | "clear" = "playing", endAt = 0;
  let chain: number[] = [], blast = 0, nextBlast = 0;
  const cover = skin === 1 ? "#a9c4dd" : skin === 2 ? "#eebb48" : "#7b68ec";
  let glitter = 0;

  /** One covered tile at screen resolution; a big board draws up to 256 of them every frame. */
  function paintCover() {
    const size = cell - 2, image = document.createElement("canvas");
    image.width = image.height = Math.ceil(size * scale * (canvas.width / w || 2));
    const g = image.getContext("2d")!;
    g.scale(image.width / size, image.height / size);
    block(g, 0, 0, size, size, cover, { r: Math.min(7, cell / 4) });
    return image;
  }
  let coverTile: HTMLCanvasElement;

  function deal() {
    level++;
    side = big ? 16 : speed ? 9 : 8 + level;
    total = Math.round((big ? 40 : speed ? 10 : [10, 16, 23][level - 1]) * cfg.mines);
    cell = BOARD / side;
    coverTile = paintCover();
    bonus = (big ? 200 : speed ? 90 : 60 + level * 30) * cfg.time;
    mines.clear();
    flags.clear();
    open.clear();
    neighbors.length = counts.length = revealAt.length = 0;
    earned = fever = detector = quick = quickT = 0;
    radar = false;
    state = "playing";
    flagMode = false;
    for (let i = 0; i < side * side; i++) {
      const row = Math.floor(i / side), col = i % side;
      const near: number[] = [];
      for (let r = Math.max(row - 1, 0); r <= Math.min(side - 1, row + 1); r++) {
        for (let c = Math.max(col - 1, 0); c <= Math.min(side - 1, col + 1); c++) {
          if (r !== row || c !== col) near.push(r * side + c);
        }
      }
      neighbors.push(near);
      counts.push(0);
      revealAt.push(Infinity);
    }
    if (level > 1) fx.banner(`LEVEL ${level}`, theme.a);
  }

  function plant(first: number) {
    const safe = new Set([first]);
    if (cfg.safe) for (const n of neighbors[first]) safe.add(n);
    const pool: number[] = [];
    for (let i = 0; i < side * side; i++) if (!safe.has(i)) pool.push(i);
    // Never mine the tapped cell. If the safe zone ate the pool, plant fewer mines
    // rather than looping forever or dropping a mine on the first tap.
    total = Math.min(total, pool.length);
    while (mines.size < total) {
      const i = pool.splice(Math.floor(random() * pool.length), 1)[0];
      mines.add(i);
      for (const n of neighbors[i]) counts[n]++;
    }
  }

  function flag(i: number) {
    if (!flags.delete(i)) {
      flags.add(i);
      planted[i] = time;
    }
    buzz("tap");
    fx.burst(xs(i), ys(i), "#ffd581", 4, 80);
  }

  function usePower(id: number) {
    if (!powers[id].count || !mines.size || (id === 1 && detector) || (id === 2 && shield)) return;
    if (id === 0) {
      radar = !radar;
      return;
    }
    if (id === 1) {
      detector = .6;
      fx.ring(BOARD / 2, BOARD / 2, powers[id].color, 250);
    } else if (id === 2) shield = true;
    else {
      let found = 0;
      for (const i of mines) {
        if (flags.has(i)) continue;
        flag(i);
        fx.ring(xs(i), ys(i), powers[id].color, cell);
        if (++found === 3) break;
      }
      if (!found) return;
    }
    powers[id].count--;
    announce(id);
  }

  /** Taps on an open number: once its mines are all flagged, open the other neighbors. */
  function chord(i: number) {
    const closed = neighbors[i].filter(n => !open.has(n) && !flags.has(n));
    if (!counts[i] || !closed.length) return;
    if (neighbors[i].filter(n => flags.has(n)).length === counts[i]) reveal(i, closed);
    else {
      buzz("tap");
      for (const n of closed) fx.ring(xs(n), ys(n), C.muted, cell * .5);
    }
  }

  function reveal(i: number, tiles = [i]) {
    const scan = radar;
    if (flags.has(i) && !scan) return;
    if (!mines.size) plant(i);
    if (scan) {
      radar = false;
      powers[0].count--;
      announce(0);
      fx.ring(xs(i), ys(i), powers[0].color, cell * 2.3);
    } else if (tiles.some(j => mines.has(j))) {
      i = tiles.find(j => mines.has(j))!;
      if (shield) {
        shield = false;
        flag(i);
        buzz("hit");
        fx.ring(xs(i), ys(i), powers[2].color, 90);
        fx.burst(xs(i), ys(i), powers[2].color, 25);
        fx.banner("SHIELD SAVED YOU!", powers[2].color);
        fx.hitStop(.06);
        return;
      }
      state = "lost";
      buzz("big");
      const distance = (j: number) => Math.hypot(xs(i) - xs(j), ys(i) - ys(j));
      fx.hitStop(.06);
      fx.slowMo(.28);
      chain = [...mines].sort((a, b) => distance(a) - distance(b));
      blast = 0;
      nextBlast = time;
      endAt = time + 1.05;
      return;
    }
    const queue: number[] = [];
    for (const j of scan ? [i, ...neighbors[i]] : tiles) {
      if (open.has(j)) continue;
      if (mines.has(j)) {
        if (!flags.has(j)) flag(j);
        continue;
      }
      flags.delete(j);
      open.add(j);
      queue.push(j);
      revealAt[j] = time;
    }
    if (!queue.length) return;
    for (let head = 0; !scan && head < queue.length; head++) {
      const j = queue[head];
      if (counts[j]) continue;
      for (const n of neighbors[j]) {
        if (open.has(n) || flags.has(n)) continue;
        open.add(n);
        queue.push(n);
        revealAt[n] = Math.min(time + .42, revealAt[j] + .036);
      }
    }
    const multiplier = Math.min(3, 1 + Math.floor(queue.length / 8));
    if (queue.length >= 8) {
      fx.shake(5);
      fx.hitStop(.05);
      fx.ring(xs(i), ys(i), "#72f6d5", 105);
      if (queue.length >= 16) {
        if (fever <= 0) fx.banner("FEVER!", C.warn);
        fever = 4;
      }
    }
    let gained = 0, newest = 0;
    while (open.size >= cfg.first + earned * cfg.step) {
      newest = earned++ % 4;
      announce(newest, true);
      gained++;
    }
    if (gained > 1) fx.banner(`+${gained} POWER-UPS!`, powers[newest].color);
    quick = quickT > 0 ? Math.min(4, quick + 1) : 1;
    quickT = HURRY;
    const reward = queue.length * multiplier * (fever ? 2 : 1) * quick;
    score += reward;
    buzz(queue.length >= 8 ? "hit" : "tap");
    fx.burst(xs(i), ys(i), "#72f6d5", 5 * multiplier);
    fx.popup(Math.min(BOARD - 43, Math.max(43, xs(i))), ys(i), `+${reward}`, fever ? C.warn : C.good, reward >= 16);
    if (open.size === side * side - total) {
      state = "clear";
      buzz("big");
      endAt = time + 1.15;
      bonus = Math.ceil(bonus);
      score += bonus * (speed ? 10 : 1);
      fx.shake(5);
      fx.hitStop(.06);
      fx.slowMo(.24);
      fx.banner("CLEARED!", C.good, `+${bonus * (speed ? 10 : 1)} time bonus`);
      for (let k = 0; k < 9; k++) fx.burst(20 + 40 * k, 220, colors[k % 8 + 1], 14);
    }
    setScore(score);
  }

  function draw() {
    backdrop(ctx, w, h, time, theme, { level, pulse: reduced ? 0 : fever > 0 ? 1 : 0 });
    if (fever > 0) {
      ctx.globalAlpha = .1;
      ctx.fillStyle = C.warn;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    const below = hud(ctx, DW, theme, {
      left: big ? "Big" : speed ? "Speed" : `Level ${level}`,
      center: `${Math.ceil(bonus)}s`,
      right: `⚑ ${flags.size} / ${total}`,
    }, 8 - oy / scale);
    const items: ActivePower[] = [];
    if (radar) items.push({ icon: powers[0].icon, color: powers[0].color, frac: 1 });
    if (detector) items.push({ icon: powers[1].icon, color: powers[1].color, frac: detector / .6 });
    if (shield) items.push({ icon: powers[2].icon, color: powers[2].color, frac: 1 });
    if (fever > 0) items.push({ icon: "★", color: C.warn, frac: fever / 4 });
    if (quick > 1 && quickT > 0) items.push({ icon: `×${quick}`, color: C.info, frac: quickT / HURRY });
    if (items.length) powerRow(ctx, DW / 2, below + 15, items);
    ctx.save();
    ctx.translate(BX, BY);
    fx.camera(ctx, BOARD / 2, BOARD / 2);
    boardFrame(ctx, -6, -6, BOARD + 12, BOARD + 12, theme, { r: 14, border: shield ? powers[2].color : radar ? powers[0].color : undefined });
    const size = cell - 2, rad = Math.min(7, cell / 4);
    const cellBox = (cx: number, cy: number, fill: string | CanvasGradient, s = size) => {
      rrect(ctx, cx - s / 2, cy - s / 2, s, s, rad);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    for (let i = 0; i < side * side; i++) {
      const cx = xs(i), cy = ys(i), age = time - revealAt[i];
      if (age < 0) {
        if (pressed === i) block(ctx, cx - size / 2, cy - size / 2, size, size, C.pink, { r: rad });
        else ctx.drawImage(coverTile, cx - size / 2, cy - size / 2, size, size);
        if (detector && mines.has(i)) {
          block(ctx, cx - size / 2, cy - size / 2, size, size, C.bad, { r: rad });
          text(ctx, "✹", cx, cy, cell * .71, C.night);
        } else if (flags.has(i)) {
          const t = Math.min(1, (time - planted[i]) / .34);
          const bounce = reduced ? 0 : Math.sin(t * Math.PI * 2) * (1 - t);
          text(ctx, "⚑", cx, cy - bounce * 6, cell * (.63 + .22 * bounce), skin === 2 ? "#5a3208" : C.gold);
        }
        if (pressed === i) {
          rrect(ctx, cx - size / 2, cy + cell * .3 - 1.5, size * Math.min(1, (time - hold) / .4), 3, 1);
          ctx.fillStyle = C.gold;
          ctx.fill();
        }
      } else {
        const t = Math.min(1, age / .22), mine = mines.has(i);
        cellBox(cx, cy, mine ? C.bad : counts[i] ? "#202654" : "#151a3c");
        if (t < 1) {
          ctx.globalAlpha = 1 - t;
          cellBox(cx, cy, mine ? "#ffcc77" : "#7cffe4");
          ctx.globalAlpha = 1;
        }
        if (mine) text(ctx, "✹", cx, cy, cell * (.7 + .3 * (1 - t)), "#fff3b6");
        else if (counts[i]) text(ctx, String(counts[i]), cx, cy, cell * .55 * (1 - (1 - t) ** 3), colors[counts[i]]);
      }
    }
    if (radar && pressed >= 0) {
      ctx.fillStyle = "#64ffdb40";
      for (const n of neighbors[pressed]) ctx.fillRect(xs(n) - cell / 2, ys(n) - cell / 2, cell, cell);
    }
    if (cursor >= 0 && cursor < side * side) {
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 2.5;
      rrect(ctx, xs(cursor) - cell / 2, ys(cursor) - cell / 2, cell, cell, rad);
      ctx.stroke();
    }
    fx.drawWorld(ctx);
    ctx.restore();
    const revealOn = !(flagMode || radar), flagOn = flagMode && !radar;
    if (revealOn) pill(ctx, toggles[0].x, toggles[0].y, toggles[0].w, toggles[0].h, accent(ctx, theme, toggles[0].x, toggles[0].x + toggles[0].w));
    else panel(ctx, toggles[0].x, toggles[0].y, toggles[0].w, toggles[0].h, { r: 20 });
    if (flagOn) pill(ctx, toggles[1].x, toggles[1].y, toggles[1].w, toggles[1].h, C.gold);
    else panel(ctx, toggles[1].x, toggles[1].y, toggles[1].w, toggles[1].h, { r: 20 });
    text(ctx, "Reveal", toggles[0].x + toggles[0].w / 2, TOGGLE_Y + 21, 17, revealOn ? C.night : C.muted);
    text(ctx, "⚑  Flag", toggles[1].x + toggles[1].w / 2, TOGGLE_Y + 21, 17, flagOn ? C.night : C.muted);
    rects = tray(ctx, DW, TRAY_Y, theme, powers.map((p, i) => {
      const on = (i === 0 && radar) || (i === 1 && detector > 0) || (i === 2 && shield);
      return { icon: p.icon, label: p.name, count: p.count, color: p.color, active: on, disabled: !p.count && !on };
    }));
    const hint = radar ? "Tap to scan a 3×3 area" : fever > 0 ? "FEVER ×2" : "Hold to flag  ·  Clear 8+ at once for ×2";
    text(ctx, hint, DW / 2, TRAY_Y + 50 + 22, Math.min(15, 510 / hint.length), fever > 0 ? C.warn : C.muted, { weight: 700 });
    ctx.restore();
    ctx.save();
    ctx.scale(scale, scale);
    fx.drawOverlay(ctx, w / scale, h / scale);
    ctx.restore();
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      cancel();
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    const dt = fx.step(real);
    if (skin === 2 && state === "playing" && side) {
      glitter += real;
      if (glitter > 0.34) {
        glitter = 0;
        const covered: number[] = [];
        for (let i = 0; i < side * side; i++) if (revealAt[i] > time) covered.push(i);
        if (covered.length) {
          const i = covered[Math.floor(Math.random() * covered.length)];
          fx.burst(xs(i), ys(i), "#fff4c2", 2, 22);
        }
      }
    }
    last = now;
    fever = Math.max(0, fever - dt);
    time += dt;
    detector = Math.max(0, detector - dt);
    if (state === "playing" && (quickT = Math.max(0, quickT - dt)) === 0) quick = 0;
    if (state === "playing" && mines.size) bonus = Math.max(0, bonus - dt);
    if (state === "lost") {
      while (blast < chain.length && time >= nextBlast) {
        const i = chain[blast++];
        revealAt[i] = time;
        nextBlast += .68 / chain.length;
        fx.shake(blast === 1 ? 12 : 5);
        if (blast === 1) fx.flash(C.bad);
        const color = colors[1 + blast % 8];
        fx.ring(xs(i), ys(i), color, cell * 1.7);
        fx.burst(xs(i), ys(i), color, 7, 180);
        fx.debris(xs(i), ys(i), "#ffcf86", 2);
      }
    }
    draw();
    if (state !== "playing" && time >= endAt) {
      if (state === "lost" || level === maxLevel) {
        cleanup();
        gameOver(state === "lost" ? "Boom!" : speed ? "Field cleared!" : "All fields cleared!");
        return;
      }
      deal();
    }
    frame = requestAnimationFrame(tick);
  }

  const design = (e: PointerEvent) => ({ x: (e.offsetX - ox) / scale, y: (e.offsetY - oy) / scale });
  function index(e: PointerEvent) {
    const p = design(e);
    const col = Math.floor((p.x - BX) / cell), row = Math.floor((p.y - BY) / cell);
    return col >= 0 && col < side && row >= 0 && row < side ? row * side + col : -1;
  }
  function key(e: KeyboardEvent) {
    if (isPaused() || state !== "playing" || e.ctrlKey || e.metaKey || e.altKey) return;
    const d = ({ ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] } as Record<string, number[]>)[e.code];
    const p = /^(Digit|Numpad)[1-4]$/.test(e.code) ? +e.code.slice(-1) - 1 : -1;
    if (!d && p < 0 && e.code !== "Space" && e.code !== "Enter" && e.code !== "KeyF") return;
    e.preventDefault();
    if (e.repeat && !d) return;
    if (d) cursor = cursor < 0 || cursor >= side * side ? 0 : Math.max(0, Math.min(side - 1, Math.floor(cursor / side) + d[1])) * side + Math.max(0, Math.min(side - 1, cursor % side + d[0]));
    else if (p >= 0) usePower(p);
    else if (cursor < 0) cursor = 0;
    else if (radar) reveal(cursor);
    else if (open.has(cursor)) {
      if (e.code !== "KeyF") chord(cursor);
    }
    else if (e.code === "KeyF" || flagMode) flag(cursor);
    else reveal(cursor);
  }
  function cancel() {
    window.clearTimeout(timer);
    pressed = -1;
  }
  function cleanup() {
    cancel();
    events.abort();
    cancelAnimationFrame(frame);
  }
  canvas.addEventListener("contextmenu", e => e.preventDefault(), { signal });
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    if (isPaused() || !e.isPrimary || state !== "playing") return;
    cancel();
    const p = design(e);
    const b = rects.findIndex(r => hit(r, p.x, p.y));
    if (b >= 0) {
      usePower(b);
      return;
    }
    const t = toggles.findIndex(r => hit(r, p.x, p.y));
    if (t >= 0) {
      radar = false;
      flagMode = t === 1;
      return;
    }
    const i = index(e);
    if (i < 0) return;
    canvas.setPointerCapture(e.pointerId);
    pressed = i;
    hold = time;
    if (radar || open.has(i)) return;
    timer = window.setTimeout(() => {
      if (isPaused()) return;
      pressed = -1;
      flag(i);
    }, 400);
  }, { signal });
  canvas.addEventListener("pointermove", e => {
    e.preventDefault();
    if (e.isPrimary && pressed !== -1 && index(e) !== pressed) cancel();
  }, { signal });
  canvas.addEventListener("pointercancel", e => {
    e.preventDefault();
    if (e.isPrimary) cancel();
  }, { signal });
  canvas.addEventListener("pointerup", e => {
    e.preventDefault();
    if (isPaused() || !e.isPrimary || state !== "playing") return;
    const i = pressed;
    cancel();
    if (i < 0 || i !== index(e)) return;
    if (!radar && open.has(i)) chord(i);
    else if (!radar && (flagMode || e.button === 2)) flag(i);
    else reveal(i);
  }, { signal });
  window.addEventListener("keydown", key, { signal });
  deal();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
