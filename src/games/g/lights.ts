import type { GameMeta, StartGame } from "../types";
import { C, Combo, Fx, backdrop, block, board as boardFrame, hit, hud, panel, powerRow, star, text, tray, well, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "10 levels. Switch every bulb off; fewer taps earn more stars." },
    { id: "timed", name: "Timed", desc: "Beat each board before the clock runs out." },
    { id: "big", name: "Big", desc: "Every board is a bigger 6x6 grid." },
  ],
  howTo: ["Tap a bulb to flip it and its neighbors.", "Turn every light off in as few taps as you can.", "Switch the star bulb off with your last tap for +150."],
  keys: ["Arrows move, Space flips", "Click a bulb to flip it"],
};

// charges are [Single, Sweep, Hint, Undo]; goal shifts how scrambled boards are;
// star3/star2 are the extra taps over par allowed for 3 and 2 stars.
const DIFF = {
  easy: { charges: [2, 2, 3, 2], goal: -2, star3: 2, star2: 7, time: 100 },
  normal: { charges: [1, 1, 2, 1], goal: 0, star3: 0, star2: 4, time: 70 },
  hard: { charges: [1, 1, 1, 0], goal: 2, star3: -1, star2: 3, time: 48 },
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
  const combo = new Combo(999, 2, 5);
  let frame = 0, last = performance.now(), time = 0, pulse = 0;
  let ready = 1.1, over = false, ending = 0, timeLeft = D.time;
  let lastHaptic = 0;
  const buzz = (k: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(k);
  };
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

  const finalLevel = 10;
  let n = 5, size = 64, par = 0, cursor = -1, hint = -1;
  /** The star bulb. It starts lit, so an odd number of the solution's taps reach it and one can go last. */
  let special = -1;
  let ripple = 0, origin = 0, column = false, repair = false;
  const previous = new Int32Array(6);
  const arcs = new Uint8Array(36);
  const bloom = ctx.createRadialGradient(0, 0, 2, 0, 0, 32);
  if (skin === 1) {
    bloom.addColorStop(0, "#eef6ffa0");
    bloom.addColorStop(1, "#9ec4ff00");
  } else {
    bloom.addColorStop(0, "#fffedea0");
    bloom.addColorStop(1, "#ffd54200");
  }
  let glitter = 0;
  const rows = new Int32Array(6);
  const flips = new Float32Array(36);
  const gold = skin === 1 ? "#cfe0f2" : skin === 2 ? "#ffc93a" : "#ffb53a";

  const boardY = 104 + Math.max(0, (height - 104 - 404) / 2);
  const tools = ["Single", "Sweep", "Hint", "Undo"];
  const icons = ["◉", "↔", "✦", "↶"];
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
        const active = armed === i || (i === 2 && hint >= 0);
        const ready = charges[i] && (i !== 3 || moves) || (repair && i === 2);
        return {
          icon: i === 1 && column ? "↕" : icons[i],
          label: name,
          count: repair && i === 2 ? undefined : charges[i],
          color: hues[i],
          active,
          disabled: !ready,
        };
      }),
    );
  }

  function activate(i: number) {
    fx.pickup(trayRects[i] ? trayRects[i].x + trayRects[i].w / 2 : 180, boardY + 375, tools[i], hues[i]);
    charges[i]--;
    armed = -1;
    buzz("tap");
  }
  let level = 1, moves = 0, score = 0, stars = 0, totalStars = 0;
  let won = 0, entrance = 0;
  const cx = (i: number) => 20 + (i % n + .5) * size;
  const cy = (i: number) => boardY + (Math.floor(i / n) + .5) * size;

  function celebrate(rating: number, finale: boolean) {
    stars = rating;
    buzz(rating === 3 ? "big" : "hit");
    totalStars += stars;
    if (stars === 3) {
      combo.hit();
      if (combo.count >= 2) {
        combo.fever = 5;
        fx.banner("FEVER!", C.gold);
      }
    } else combo.reset();
    const streak = Math.min(3, combo.count);
    const bonus = stars * 100 * Math.max(1, streak) * (combo.fever > 0 ? 2 : 1) + (finale ? 150 : 0);
    setScore(score += bonus);
    won = 1.65;
    fx.impact(180, mid, accent, 1.2);
    fx.flash(accent);
    fx.burst(75, mid, accent, 30);
    fx.burst(285, mid, C.gold, 30);
    if (finale) {
      fx.popup(Math.max(130, Math.min(230, cx(special))), cy(special) - 24, "STAR FINISH! +150", C.pink, true);
      fx.burst(cx(special), cy(special), C.pink, 34, 260);
    }
    fx.popup(180, mid - 54, "+" + bonus, C.gold, true);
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
    if (ready > 0) {
      const before = ready;
      ready -= real;
      if (before > .55 && ready <= .55) fx.banner("GO!", C.good);
    } else if (!won && !ending && !over) {
      combo.tick(dt);
      if (mode === "timed") {
        timeLeft -= dt;
        fx.danger = timeLeft < 10 ? (10 - timeLeft) / 10 : 0;
        if (timeLeft <= 0) {
          timeLeft = 0;
          ending = .9;
          fx.banner("TIME'S UP!", C.bad);
          buzz("big");
          fx.shake(8);
          fx.flash(C.bad);
        }
      }
    }
    pulse = Math.max(0, pulse - dt * 2);
    time += dt;
    if (skin === 2 && n) {
      glitter += dt;
      if (glitter > 0.32) {
        glitter = 0;
        const on: number[] = [];
        for (let i = 0; i < n * n; i++) if (rows[(i / n) | 0] & (1 << (i % n))) on.push(i);
        const i = on.length ? on[Math.floor(Math.random() * on.length)] : Math.floor(Math.random() * n * n);
        fx.burst(cx(i), cy(i), "#fff4c2", 2, 26);
      }
    }
    entrance = Math.max(0, entrance - dt * 3);
    ctx.translate(sx, sy);
    backdrop(ctx, sw, sh, time, theme, { level, pulse });
    ctx.translate(-sx, -sy);
    if (combo.fever > 0) {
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
    for (let i = 0; i < n * n; i++) well(ctx, cx(i) - size * .44, cy(i) - size * .44, size * .88, size * .88, 13);
    draw(dt);
    ctx.restore();
    if (won > 0) {
      const lift = 40 * Math.max(0, (won - 1.35) / .3) ** 3;
      for (let i = 0; i < 3; i++) {
        const at = 1.4 - i * .31;
        if (won >= at && won - dt < at) fx.burst(60 + i * 120, mid - 78 - (i % 2) * 62, hues[i], 30);
      }
      panel(ctx, 50, mid - 45 + lift, 260, 100, { r: 22, alpha: .97 });
      const streak = Math.min(3, combo.count);
      text(ctx, "Level " + level + " clear" + (streak > 1 ? "  ×" + streak : ""), 180, mid - 15 + lift, 21);
      for (let i = 0; i < 3; i++) {
        const bounce = Math.max(0, 1 - Math.abs(won - 1.28 + i * .13) * 7);
        const lit = i < stars && won < 1.43 - i * .13;
        text(ctx, "★", 133 + i * 47, mid + 25 + lift, 32 + bounce * 9, lit ? C.gold : C.slate);
      }
    }
    fx.drawWorld(ctx);
    ctx.restore();
    const hudY = 8;
    const secs = Math.ceil(timeLeft);
    hud(ctx, 360, theme, {
      left: "Level " + level,
      center: mode === "timed" ? Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : moves + (moves === 1 ? " move" : " moves"),
      right: mode === "timed" ? moves + "/" + par : "Par " + par,
    }, hudY);
    if (combo.fever > 0) powerRow(ctx, 180, hudY + 72, [{ icon: "★", color: C.gold, frac: combo.fever / 5 }]);
    ctx.translate(sx, sy);
    fx.drawOverlay(ctx, sw, sh);
    ctx.translate(-sx, -sy);
    if (ending > 0 && (ending -= real) <= 0) return finish("Time's up on level " + level + "  ★ " + totalStars);
    if (won > 0 && (won -= dt) <= 0) {
      if (level === finalLevel) {
        won = Infinity;
        finish("All levels clear!  ★ " + totalStars + "/" + finalLevel * 3);
        return;
      }
      won = 0;
      level++;
      puzzle();
      fx.banner("LEVEL " + level, accent);
    }
    frame = requestAnimationFrame(tick);
  }

  function toggle(board: Int32Array, row: number, bits: number) {
    board[row] ^= (bits ^ (bits << 1) ^ (bits >> 1)) & ((1 << n) - 1);
    if (row > 0) board[row - 1] ^= bits;
    if (row + 1 < n) board[row + 1] ^= bits;
  }

  function solve() {
    let best: number[] = [];
    for (let first = 0; first < 1 << n; first++) {
      const board = rows.slice(), path: number[] = [];
      for (let y = 0; y < n; y++) {
        const bits = y === 0 ? first : board[y - 1];
        toggle(board, y, bits);
        for (let x = 0; x < n; x++) if (bits & (1 << x)) path.push(y * n + x);
      }
      if (!board[n - 1] && (!best.length || path.length < best.length)) best = path;
    }
    return best;
  }

  function puzzle() {
    n = mode === "big" || level >= 6 ? 6 : 5;
    timeLeft = D.time;
    fx.danger = 0;
    size = 320 / n;
    moves = ripple = 0;
    for (let i = 0; i < 4; i++) charges[i] = D.charges[i];
    column = repair = false;
    armed = -1;
    cursor = hint = -1;
    entrance = 1;
    flips.fill(0);
    const goal = Math.max(2, level + 1 + D.goal);
    let tries = 0;
    do {
      rows.fill(0);
      const choices = Array.from({ length: n * n }, (_, i) => i);
      for (let j = 0; j < goal; j++) {
        const i = choices.splice(Math.floor(rand() * choices.length), 1)[0];
        toggle(rows, Math.floor(i / n), 1 << (i % n));
      }
      par = rows.some(Boolean) ? solve().length : 0;
    } while (par < goal && ++tries < 80);
    if (rows.some(Boolean) && !solve().length) {
      rows.fill(0);
      for (let j = 0; j < Math.min(goal, n); j++) toggle(rows, 0, 1 << j);
      par = solve().length;
    }
    const lit = flips.reduce<number[]>((all, _, i) => i < n * n && rows[Math.floor(i / n)] >> (i % n) & 1 ? [...all, i] : all, []);
    special = lit.length ? lit[Math.floor(rand() * lit.length)] : -1;
  }

  function draw(dt: number) {
    for (let i = 0; i < n * n; i++) {
      const on = !!(rows[Math.floor(i / n)] & (1 << (i % n)));
      const t = flips[i] = Math.max(0, flips[i] - dt);
      const lit = t > .12 ? !on : on;
      ctx.save();
      ctx.translate(cx(i), cy(i));
      ctx.scale(size / 64, size / 64 * (.08 + .92 * Math.abs(Math.cos(Math.min(1, t / .24) * Math.PI))));
      if (lit) box(-31, -31, 62, 62, 15, gold + "48");
      block(ctx, -28, -28, 56, 56, lit ? gold : C.slate, { r: 13, lip: 5, gloss: lit ? .5 : .16 });
      if (lit) {
        ctx.globalCompositeOperation = "lighter";
        dot(0, 0, 32, bloom);
        ctx.globalCompositeOperation = "source-over";
        dot(0, 0, 16, "#ffffff48");
        dot(0, 0, 10, skin === 1 ? "#ffffff" : "#fff9de");
      } else {
        dot(0, -1, 10, "#1d2250");
        dot(0, -1, 5, "#4d56a0");
      }
      if (i === special) {
        star(ctx, 0, 0, 17 + Math.sin(time * 4) * 1.5);
        ctx.fillStyle = lit ? "#e0245e" : C.gold;
        ctx.fill();
      }
      if (armed >= 0) {
        dot(-19, -19, 4, hues[armed]);
        if (armed === 1) {
          if (column) box(-1, -26, 2, 52, 1, "#ffce6266");
          else box(-26, -1, 52, 2, 1, "#ffce6266");
        }
      }
      if (i === hint || i === cursor) {
        ctx.beginPath();
        ctx.roundRect(-29, -30, 58, 58, 13);
        ctx.lineWidth = i === hint ? 4 + Math.sin(time * 9) : 2;
        ctx.strokeStyle = accent;
        ctx.stroke();
      }
      ctx.restore();
    }
    if (ripple > 0) {
      ctx.globalAlpha = ripple;
      ctx.globalCompositeOperation = "lighter";
      for (let j = 0; j < n * n; j++) {
        if (j === origin || !arcs[j]) continue;
        const dx = cx(j) - cx(origin), dy = cy(j) - cy(origin);
        ctx.beginPath();
        ctx.moveTo(cx(origin), cy(origin));
        for (let a = 1; a < 8; a++) {
          const z = Math.sin(a * 13.7 + (reduced ? 0 : time * 50)) * 6;
          ctx.lineTo(cx(origin) + dx * a / 8 + (dy ? z : 0), cy(origin) + dy * a / 8 + (dx ? z : 0));
        }
        ctx.lineTo(cx(j), cy(j));
        ctx.strokeStyle = "#58bbff66";
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = "#d9ffff";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.beginPath();
      ctx.arc(cx(origin), cy(origin), (1 - ripple) * size * 1.8, 0, tau);
      ctx.strokeStyle = "#fff4ad";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ripple = Math.max(0, ripple - dt * 2.5);
    }
    drawTray(armed === 0 ? "Tap one bulb to switch it" : armed === 1 ?
      (column ? "Tap a column · Sweep again to cancel" : "Tap a row · Sweep again for columns") :
      repair ? (hint < 0 ? "Tap Hint for a free corrective switch" : "Tap the outlined bulb for a free single switch") :
      hint >= 0 ? "Tap the outlined bulb" : "All lights off · Star bulb last for +150");
  }

  function tool(i: number) {
    if (i < 0 || i > 3 || (!charges[i] && !(repair && i === 2))) return;
    if (i < 2) {
      hint = -1;
      if (armed === i && i === 1 && !column) column = true;
      else {
        armed = armed === i ? -1 : i;
        column = false;
      }
      return;
    }
    if (i === 2) {
      if (hint >= 0) return;
      if (repair) {
        let shortest = Infinity;
        for (let j = 0; j < n * n; j++) {
          const row = Math.floor(j / n), bit = 1 << (j % n);
          rows[row] ^= bit;
          const cost = rows.some(Boolean) ? solve().length || Infinity : 0;
          rows[row] ^= bit;
          if (cost < shortest) { shortest = cost; hint = j; }
        }
        charges[i]++;
      } else hint = solve()[0];
      activate(i);
      fx.burst(cx(hint), cy(hint), accent, 12);
    } else if (moves) {
      activate(i);
      hint = -1;
      rows.set(previous);
      moves--;
      repair = !solve().length;
      ripple = 1;
      for (let j = 0; j < n * n; j++) if (arcs[j]) flips[j] = .24;
    }
  }

  function play(i: number) {
    if (won || ready > 0 || over || ending) return;
    const free = repair && i === hint;
    hint = -1;
    origin = i;
    ripple = pulse = 1;
    previous.set(rows);
    if (armed === 0 || free) rows[Math.floor(i / n)] ^= 1 << (i % n);
    else if (armed === 1) {
      if (column) for (let row = 0; row < n; row++) rows[row] ^= 1 << (i % n);
      else rows[Math.floor(i / n)] ^= (1 << n) - 1;
      fx.impact(cx(i), cy(i), C.gold, .5);
    } else toggle(rows, Math.floor(i / n), 1 << (i % n));
    if (armed >= 0 || free) {
      if (!free) activate(armed);
      repair = rows.some(Boolean) && !solve().length;
    }
    moves++;
    for (let j = 0; j < n * n; j++) {
      const row = Math.floor(j / n);
      arcs[j] = ((rows[row] ^ previous[row]) >> (j % n)) & 1;
      if (arcs[j]) flips[j] = .24 + (i === j ? 0 : .045);
    }
    fx.burst(cx(i), cy(i), C.gold, 9);
    buzz("tap");
    if (!rows.some(Boolean)) celebrate(moves <= par + D.star3 ? 3 : moves <= par + D.star2 ? 2 : 1, special >= 0 && !!arcs[special]);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || isPaused() || won || ready > 0 || over || ending) return;
    const x = (e.offsetX - left) / scale;
    const ly = (e.offsetY - top) / scale;
    const y = ly - boardY;
    cursor = -1;
    const ti = trayRects.findIndex((r) => hit(r, x, ly));
    if (ti >= 0) tool(ti);
    else if (x >= 20 && x < 340 && y >= 0 && y < 320) {
      play(Math.floor(y / size) * n + Math.floor((x - 20) / size));
    }
  }

  function key(e: KeyboardEvent) {
    if (isPaused() || won || ready > 0 || over || ending || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) return;
    e.preventDefault();
    if (cursor < 0) cursor = Math.floor(n / 2) * (n + 1);
    if (e.key === " ") return play(cursor);
    if (e.key === "ArrowLeft" && cursor % n) cursor--;
    if (e.key === "ArrowRight" && cursor % n < n - 1) cursor++;
    if (e.key === "ArrowUp" && cursor >= n) cursor -= n;
    if (e.key === "ArrowDown" && cursor < n * (n - 1)) cursor += n;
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
