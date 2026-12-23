import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, bar, block, board as boardFrame, hit, hsl, hud, panel, powerRow, star, text, tray, well, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Three boards: 3x3, 4x4, then 5x5. Fewer moves earn more stars." },
    { id: "timed", name: "Timed", desc: "Solve 4x4 boards against a shared clock. Each solve adds time." },
    { id: "expert", name: "Expert", desc: "Three 5x5 boards. No easy warm-up." },
  ],
  howTo: ["Tap a tile in the gap's row or column to slide it.", "Put the numbers in order, 1 first.", "Bring the star tile home before its moves run out for a bonus."],
  keys: ["Arrows slide tiles to the gap", "Click a tile in the gap's line"],
};

// charges are [Swap, Auto, Freeze, Ghost]; par scales the move/time targets;
// scramble scales shuffle depth; freeze/ghost are power durations in seconds;
// clock/bonus are the Timed-mode start time and per-solve refill.
const DIFF = {
  easy: { charges: [2, 2, 2, 2], par: 1.55, scramble: .45, freeze: 16, ghost: 12, clock: 150, bonus: 36 },
  normal: { charges: [1, 1, 1, 1], par: 1.05, scramble: .85, freeze: 12, ghost: 8, clock: 110, bonus: 24 },
  hard: { charges: [1, 1, 0, 0], par: .8, scramble: 1.15, freeze: 8, ghost: 5, clock: 85, bonus: 16 },
};

const start: StartGame = ({ ctx, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const scale = Math.min(w / 360, h / 520);
  const height = Math.min(780, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  // the whole canvas in game units: the sky fills it, past the 360-wide stage
  const sx = -left / scale, sy = -top / scale, sw = w / scale, sh = h / scale;
  const mid = height / 2;
  canvas.style.touchAction = "none";
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);

  const fx = new Fx();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  let frame = 0, last = performance.now(), time = 0, pulse = 0, fever = 0, glitter = 0;
  let over = false, ending = 0;
  const rand = random;
  const tau = Math.PI * 2;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function box(x: number, y: number, width: number, height: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }

  function dot(x: number, y: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }

  const accent = theme.a;

  const rounds = mode === "timed" ? Infinity : 3;
  const targets = [0, 26, 90, 190], times = [0, 45, 150, 300];
  const shape = () => mode === "timed" ? 2 : mode === "expert" ? 3 : level;
  const goalMoves = () => Math.round(targets[shape()] * D.par);
  const goalTime = () => Math.round(times[shape()] * D.par);
  let clock = D.clock;
  let n = 3, size = 320 / n, gap = 8, elapsed = 0, combo = 0;
  let tiles: number[] = [];
  let freeze = 0, ghost = 0, first = -1, odd = false;
  const marked = new Set<number>();
  // The star tile is the lowest one not home yet; `rush` is its moves left.
  let bounty = 0, rush = 0;
  const asked = new Set<number>();
  function nextBounty() {
    bounty = 0;
    for (let v = 1; v < n * n && !bounty; v++) if (!marked.has(v) && !asked.has(v)) bounty = v;
    if (!bounty) return;
    asked.add(bounty);
    const at = tiles.indexOf(bounty), home = bounty - 1;
    rush = 8 + 5 * (Math.abs(at % n - home % n) + Math.abs(Math.floor(at / n) - Math.floor(home / n)));
  }
  const positions = Array.from({ length: 25 }, () => ({ x: 0, y: 0, glow: 0 }));
  const colors: string[] = [];

  const boardY = 104 + Math.max(0, (height - 104 - 404) / 2);
  const tools = ["Swap", "Auto", "Freeze", "Ghost"];
  const icons = ["⇄", "✦", "❄", "◎"];
  const hues = [C.pink, C.gold, C.info, C.violet];
  const charges = D.charges.slice();
  let armed = -1;
  let trayRects: Rect[] = [];
  function drawTray(help: string) {
    text(ctx, help, 180, boardY + 338, 13, "#d2d9f3");
    trayRects = tray(
      ctx,
      360,
      boardY + 350,
      theme,
      tools.map((name, i) => {
        const prog = i === 2 ? freeze > 0 : i === 3 ? ghost > 0 : armed === i;
        return { icon: icons[i], label: name, count: charges[i], color: hues[i], active: prog, disabled: !charges[i] && !prog };
      }),
    );
    if (freeze > 0) bar(ctx, trayRects[2].x + 8, trayRects[2].y + 44, trayRects[2].w - 16, freeze / D.freeze, hues[2], 3);
    if (ghost > 0) bar(ctx, trayRects[3].x + 8, trayRects[3].y + 44, trayRects[3].w - 16, ghost / D.ghost, hues[3], 3);
  }

  function activate(i: number) {
    fx.pickup(trayRects[i] ? trayRects[i].x + trayRects[i].w / 2 : 180, boardY + 375, tools[i], hues[i]);
    charges[i]--;
    armed = -1;
  }
  let level = 1, moves = 0, score = 0, stars = 0, totalStars = 0, streak = 0;
  let won = 0, entrance = 0;
  const cx = (i: number) => 20 + (i % n + .5) * size;
  const cy = (i: number) => boardY + (Math.floor(i / n) + .5) * size;

  function celebrate(rating: number) {
    stars = rating;
    totalStars += stars;
    streak = stars === 3 ? Math.min(3, streak + 1) : 0;
    if (level < rounds) {
      charges[3]++;
      charges[2]++;
      if (stars >= 2) charges[1]++;
      if (stars === 3) charges[0]++;
    }
    const bonus = stars * 100 * Math.max(1, streak) * (fever ? 2 : 1);
    setScore(score += bonus);
    won = 1.65;
    buzz("big");
    fx.impact(180, mid, accent, 1.2);
    fx.flash(accent);
    fx.burst(75, mid, accent, 30);
    fx.burst(285, mid, C.gold, 30);
    fx.popup(180, mid - 54, "+" + bonus, C.gold, true);
    if (mode === "timed") {
      clock += D.bonus;
      fx.popup(180, mid - 80, "+" + D.bonus + "s", C.good, true);
    }
  }

  function finish(message: string) {
    if (over) return;
    over = true;
    gameOver(message);
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    last = now;
    const dt = fx.step(real);
    pulse = Math.max(0, pulse - dt * 2);
    fever = Math.max(0, fever - dt);
    time += dt;
    entrance = Math.max(0, entrance - dt * 3);
    if (skin === 2 && n) {
      glitter += dt;
      if (glitter > 0.34) {
        glitter = 0;
        const i = Math.floor(Math.random() * n * n);
        if (tiles[i]) fx.burst(cx(i), cy(i), "#fff4c2", 2, 24);
      }
    }
    ctx.translate(sx, sy);
    backdrop(ctx, sw, sh, time, theme, { level, pulse });
    ctx.translate(-sx, -sy);
    if (fever > 0) {
      ctx.fillStyle = "#ff568e24";
      ctx.fillRect(sx, sy, sw, sh);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sy, 360, sh);
    ctx.clip();
    fx.camera(ctx, 180, mid);
    ctx.save();
    ctx.translate(0, 15 * entrance ** 2);
    boardFrame(ctx, 15, boardY - 5, 330, 330, theme);
    for (let i = 0; i < n * n; i++) well(ctx, cx(i) - size / 2 + 4, cy(i) - size / 2 + 4, size - 8, size - 8, 13);
    draw(ending ? 0 : dt);
    ctx.restore();
    if (won > 0) {
      const lift = 40 * Math.max(0, (won - 1.35) / .3) ** 3;
      if (level < rounds) text(ctx, stars === 3 ? "+1 of each power" : stars === 2 ?
        "+1 Auto, Freeze & Ghost" : "+1 Freeze & Ghost", 180, mid + 83, 15, accent);
      panel(ctx, 50, mid - 45 + lift, 260, 100, { r: 22, alpha: .97 });
      text(ctx, "Level " + level + " clear" + (streak > 1 ? "  ×" + streak : ""), 180, mid - 15 + lift, 21);
      for (let i = 0; i < 3; i++) {
        const bounce = Math.max(0, 1 - Math.abs(won - 1.28 + i * .13) * 7);
        const lit = i < stars && won < 1.43 - i * .13;
        text(ctx, "★", 133 + i * 47, mid + 25 + lift, 32 + bounce * 9, lit ? C.gold : C.slate);
      }
    }
    fx.drawWorld(ctx);
    ctx.restore();
    const shown = mode === "timed" ? Math.max(0, Math.ceil(clock)) : Math.floor(elapsed);
    hud(ctx, 360, theme, {
      left: (mode === "timed" ? "Board " : "Level ") + level,
      center: Math.floor(shown / 60) + ":" + String(shown % 60).padStart(2, "0"),
      right: moves + (moves === 1 ? " move" : " moves"),
    });
    const badges = [];
    if (freeze > 0) badges.push({ icon: "❄", color: hues[2], frac: freeze / D.freeze });
    if (ghost > 0) badges.push({ icon: "◎", color: hues[3], frac: ghost / D.ghost });
    if (fever > 0) badges.push({ icon: "×2", color: C.gold, frac: fever / 5 });
    if (badges.length) powerRow(ctx, 180, 71, badges);
    ctx.translate(sx, sy);
    fx.drawOverlay(ctx, sw, sh);
    ctx.translate(-sx, -sy);
    if (ending > 0 && (ending -= real) <= 0) return finish("Time's up!  ★ " + totalStars);
    if (won > 0 && (won -= dt) <= 0) {
      if (level === rounds) {
        won = Infinity;
        finish("All levels clear!  ★ " + totalStars + "/" + rounds * 3);
        return;
      }
      won = 0;
      level++;
      puzzle();
      fx.banner((mode === "timed" ? "BOARD " : "LEVEL ") + level, accent);
    }
    frame = requestAnimationFrame(tick);
  }

  function shift(to: number) {
    const step = Math.sign(to - gap) * (to % n === gap % n ? n : 1);
    while (gap !== to) {
      tiles[gap] = tiles[gap + step];
      gap += step;
    }
    tiles[gap] = 0;
  }

  function puzzle() {
    n = mode === "timed" ? 4 : mode === "expert" ? 5 : level + 2;
    size = 320 / n;
    gap = n * n - 1;
    tiles = Array.from({ length: n * n }, (_, i) => (i + 1) % (n * n));
    moves = elapsed = combo = freeze = ghost = fever = 0;
    first = armed = -1;
    odd = false;
    entrance = 1;
    marked.clear();
    asked.clear();
    let previous = -1;
    do {
      for (let i = 0; i < Math.round([0, 12, 28, 36][shape()] * D.scramble); i++) {
        const options = [gap + n, gap - n];
        if (gap % n) options.push(gap - 1);
        if (gap % n < n - 1) options.push(gap + 1);
        const legal = options.filter(v => v >= 0 && v < tiles.length && v !== previous);
        previous = gap;
        shift(legal[Math.floor(rand() * legal.length)]);
      }
    } while (tiles.filter((v, i) => v && v !== i + 1).length < n + 1);
    tiles.forEach((v, i) => {
      positions[v] = { x: cx(i), y: cy(i), glow: 0 };
      if (v === i + 1) marked.add(v);
      const hue = 173 + ((v - 1) % n + 2 * Math.floor((v - 1) / n)) * 48 / (n - 1);
      colors[v] = skin === 1 ? hsl(200 + (v * 17) % 36, 38, 76) : skin === 2 ? hsl(38 + (v * 11) % 18, 88, 62) : hsl(hue + 9, 88, 68);
    });
    nextBounty();
  }

  function draw(dt: number) {
    if (moves && !won && !ending) {
      if (!freeze) {
        elapsed += dt;
        if (mode === "timed") clock -= dt;
      }
      freeze = Math.max(0, freeze - dt);
    }
    ghost = Math.max(0, ghost - dt);
    const left_ = mode === "timed" ? clock : goalTime() - elapsed;
    fx.danger = left_ < 10 && left_ > 0 && !freeze && !won && moves ? 1 - left_ / 10 : 0;
    if (mode === "timed" && clock <= 0 && !ending && !won) {
      clock = 0;
      ending = .9;
      fx.banner("TIME'S UP!", C.bad);
      fx.shake(8);
      fx.flash(C.bad);
    }
    drawTray(armed === 0 ? (first < 0 ? "Choose two numbered tiles to swap" : "Choose the second tile") :
      ghost ? "Corner numbers show the solved positions" :
      odd ? "Final reversed pair fixes itself · Finish in order" :
      "Order 1–" + (n * n - 1) + "   ★★★   " + goalMoves() + " moves  ·  " + goalTime() + "s");
    const k = 1 - Math.exp(-dt * 24);
    for (let i = 0; i < tiles.length; i++) {
      const v = tiles[i];
      if (!v) continue;
      const p = positions[v], correct = v === i + 1;
      p.x += (cx(i) - p.x) * k;
      p.y += (cy(i) - p.y) * k;
      p.glow = Math.max(0, p.glow - dt * 3);
      ctx.save();
      ctx.translate(p.x, p.y);
      const r = size / 2 - 4;
      if (correct || first === i) box(-r - 3, -r - 3, r * 2 + 6, r * 2 + 6, 16, first === i ? hues[0] : C.good + "90");
      block(ctx, -r, -r, r * 2, r * 2, colors[v], { r: 13, lip: 6 });
      ctx.beginPath();
      ctx.roundRect(-r, -r, r * 2, r * 2 - 6, 13);
      ctx.clip();
      ctx.strokeStyle = "#ffffff30";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(180 - cx(v - 1), mid - cy(v - 1), 117, 0, tau);
      ctx.stroke();
      if (correct) {
        dot(r - 11, -r + 11, 5, C.night);
        dot(r - 11, -r + 11, 3, C.good);
      }
      const wave = won ? Math.max(0, 1 - Math.abs(1.55 - won - (i % n + Math.floor(i / n)) * .09) * 6) : 0;
      if (p.glow || wave || first === i) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = first === i ? .35 : Math.max(wave, p.glow) * .42;
        ctx.fillStyle = "#fff";
        ctx.fillRect(-r, -r, size, size);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        if (correct) text(ctx, "✦", r - 14, -r + 16, 14 + 16 * Math.max(wave, p.glow), "#fff");
      }
      text(ctx, String(v), 0, -2, Math.round(size * .39), C.night);
      if (v === bounty && !won) {
        ctx.beginPath();
        ctx.roundRect(-r + 2, -r + 2, r * 2 - 4, r * 2 - 10, 11);
        ctx.lineWidth = 4 + Math.sin(time * 6);
        ctx.strokeStyle = "#fff";
        ctx.stroke();
        star(ctx, -r + 15, -r + 15, 14);
        ctx.fillStyle = "#fff";
        ctx.fill();
        star(ctx, -r + 15, -r + 15, 11);
        ctx.fillStyle = "#f0a01c";
        ctx.fill();
        text(ctx, String(rush), r - 14, r - 17, 13, rush < 6 ? "#a3123a" : C.night);
      }
      if (first === i) text(ctx, "⇄", 0, r - 9, 15, "#69194b");
      ctx.restore();
    }
    if (ghost) for (let i = 0; i < tiles.length; i++) {
      const x = cx(i) - size / 2 + 17, y = cy(i) - size / 2 + 17;
      dot(x, y, 11, "#1f1543");
      text(ctx, i === tiles.length - 1 ? "○" : String(i + 1), x, y, 12, "#e9ddff");
    }
  }

  function exchange(a: number, b: number) {
    [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
    if (gap === a || gap === b) {
      gap = gap === a ? b : a;
      const distance = Math.abs(a % n - b % n) + Math.abs(Math.floor(a / n) - Math.floor(b / n));
      if (distance % 2 === 0) odd = !odd;
    } else odd = !odd;
    fx.impact(cx(a), cy(a), accent, .4);
  }

  function tool(i: number) {
    if (won || ending || i < 0 || i > 3 || !charges[i]) return;
    first = -1;
    if (i === 0) {
      armed = armed === 0 ? -1 : 0;
      return;
    }
    if (i === 2 && freeze || i === 3 && ghost) return;
    activate(i);
    if (i === 2) freeze = D.freeze;
    if (i === 3) ghost = D.ghost;
    if (i === 1) {
      const to = tiles.findIndex((v, j) => j < tiles.length - 1 && v !== j + 1);
      exchange(to, tiles.indexOf(to + 1));
      check();
    }
  }

  function play(i: number) {
    if (won || ending || i < 0 || i >= tiles.length || i === gap) return;
    if (armed === 0) {
      if (first === i) { first = -1; return; }
      if (first < 0) { first = i; return; }
      exchange(first, i);
      first = -1;
      activate(0);
    } else {
      if (i % n !== gap % n && Math.floor(i / n) !== Math.floor(gap / n)) return;
      shift(i);
    }
    check();
  }

  function check() {
    moves++;
    if (odd && gap === tiles.length - 1) {
      const misplaced = tiles.filter((v, j) => v && v !== j + 1);
      if (misplaced.length === 2) exchange(misplaced[0] - 1, misplaced[1] - 1);
    }
    let gained = 0, solved = true;
    tiles.forEach((v, j) => {
      if (!v) return;
      if (v !== j + 1) { solved = false; return; }
      if (Math.hypot(cx(j) - positions[v].x, cy(j) - positions[v].y) > 1) positions[v].glow = 1;
      if (marked.has(v)) return;
      marked.add(v);
      pulse = positions[v].glow = 1;
      combo = Math.min(4, combo + 1);
      if (combo === 3 && !fever) {
        fever = 5;
        fx.banner("FEVER!", C.gold);
        fx.impact(cx(j), cy(j), C.gold, 1);
      }
      const points = combo * (fever ? 20 : 10);
      gained += points;
      fx.burst(cx(j), cy(j), accent, 12);
      fx.popup(cx(j), cy(j), "+" + points, accent);
    });
    if (bounty && tiles[bounty - 1] === bounty) {
      const prize = 20 + 2 * rush, j = bounty - 1;
      gained += prize;
      fx.popup(Math.max(85, Math.min(275, cx(j))), cy(j) - size * .4, "STAR! +" + prize, C.gold, true);
      fx.ring(cx(j), cy(j), C.gold, size);
      fx.burst(cx(j), cy(j), C.gold, 24, 220);
      nextBounty();
    } else if (bounty && --rush <= 0) nextBounty();
    if (gained) { setScore(score += gained); buzz("tap"); }
    else combo = 0;
    if (solved) celebrate(1 + Number(moves <= goalMoves()) + Number(elapsed <= goalTime()));
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || isPaused()) return;
    const ax = (e.offsetX - left) / scale;
    const ay = (e.offsetY - top) / scale;
    const px = ax - 20;
    const py = ay - boardY;
    const ti = trayRects.findIndex((r) => hit(r, ax, ay));
    if (ti >= 0) return tool(ti);
    const x = Math.floor(px / size);
    const y = Math.floor(py / size);
    if (x >= 0 && x < n && y >= 0 && y < n) play(y * n + x);
  }

  function key(e: KeyboardEvent) {
    const offsets: Record<string, number> = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: n, ArrowDown: -n };
    if (!offsets[e.key]) return;
    e.preventDefault();
    if (isPaused()) return;
    play(gap + offsets[e.key]);
  }

  const events = ["pointerdown"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, tap);
    window.removeEventListener("keydown", key);
    ctx.restore();
  }

  puzzle();
  for (const event of events) canvas.addEventListener(event, tap);
  window.addEventListener("keydown", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
