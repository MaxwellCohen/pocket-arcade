import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, ball, hud, powerRow, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Pop balloons before they escape. Lose all your hearts and it's over." },
    { id: "zen", name: "Zen", desc: "No lives. Pop at your own pace for two minutes." },
    { id: "rush", name: "60s Rush", desc: "Pop as many as you can in 60 seconds. Escapes cost 2s." },
  ],
  howTo: ["Tap balloons to pop them.", "Chain pops fast for combos; small balloons score 2x.", "Break the giant balloon before it floats off: it is full of little ones."],
  keys: ["← → pick lane, Space pops", "Click a balloon to pop it"],
};

// lives: hearts in Classic; speed scales rise rate; spawn scales the gap
// between balloons; power is seconds between power-up balloons.
const DIFF = {
  easy: { lives: 7, speed: .62, spawn: .7, power: 8 },
  normal: { lives: 4, speed: 1.05, spawn: 1, power: 15 },
  hard: { lives: 2, speed: 1.9, spawn: 1.35, power: 28 },
};

const start: StartGame = ({ ctx, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const scale = Math.min(w / 360, h / 480);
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
  let frame = 0, last = performance.now(), time = 0, spark = -1;
  let lastHaptic = 0;
  const buzz = (k: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(k);
  };
  const rand = random;
  const tau = Math.PI * 2;
  let pulse = 0, fever = 0;
  const classic = mode === "classic";
  const timed = !classic;
  let timeLeft = mode === "rush" ? 60 : 120, ready = 1.1;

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

  const boosts = {
    laser: ["Laser finger", "↯", "#ff58ab", 4],
    chain: ["Chain pop", "∞", "#c591ff", 5],
    wind: ["Slow wind", "≈", "#8fffd2", 6],
    multi: ["Multi-pop", "◎", "#ff9c59", 5],
    ice: ["Ice", "❄", "#48caff", 2],
    fever: ["Fever", "×2", "#ffda57", 5]
  } as const;
  type Boost = keyof typeof boosts;
  const types = Object.keys(boosts) as Boost[];
  const active = Object.fromEntries(types.map(k => [k, 0])) as Record<Boost, number>;
  function power(k: Boost, px: number, py: number) {
    const [name, , color, duration] = boosts[k];
    active[k] = duration;
    if (k === "fever") fever = duration;
    fx.pickup(px, py, name, color);
    if (k === "fever") fx.impact(px, py, color, 1);
    pulse = 1;
  }

  function meters() {
    const items = [];
    for (const k of types) {
      if (!active[k]) continue;
      const [, icon, color, duration] = boosts[k];
      items.push({ icon, color, frac: active[k] / duration });
    }
    if (items.length) powerRow(ctx, 180, 71, items);
  }

  function aura(x: number, y: number, color: string, r: number) {
    ctx.globalCompositeOperation = "lighter";
    dot(x, y, r + 6 + 2 * Math.sin(time * 6), color + "22");
    dot(x, y, r + 2, color + "44");
    ctx.globalCompositeOperation = "source-over";
  }

  type Balloon = { x: number; y: number; lane: number; r: number; speed: number; color: number; phase: number;
    /** Taps left on a giant balloon. */ hits?: number; /** Escapes for free. */ free?: boolean };
  const GIANT = 5;
  let giantWave = 0;
  const colors = ["#ff568e", "#5ed5ff", "#a78cff", "#44ebbc", "#ff935e",
    "#ffcb35", "#48caff", "#ff625e", "#ff619f", ...types.slice(0, 4).map(k => boosts[k][2])];
  const symbols = ["★", "❄", "✹", "♥", ...types.slice(0, 4).map(k => boosts[k][1])];
  const balloons: Balloon[] = [];
  let lives = classic ? D.lives : 0, chain = 0, previous = -1, keyboard = false, lane = 2;
  let nextPower = 2 * D.power / 15, powerIndex = Math.floor(rand() * 4), pointer = -1, lastX = 0, lastY = 0;
  let bolt = 0;
  const lines = Array.from({ length: 40 }, () => ({ x: 0, y: 0, u: 0, v: 0, life: 0, laser: false }));

  function connect(x: number, y: number, u: number, v: number, laser = false) {
    const l = lines[bolt++ % lines.length];
    l.x = x;
    l.y = y;
    l.u = u;
    l.v = v;
    l.laser = laser;
    l.life = .18;
  }

  function arcs(dt: number) {
    ctx.globalCompositeOperation = "lighter";
    for (const l of lines) {
      if (l.life <= 0) continue;
      ctx.globalAlpha = l.life / .18;
      l.life -= dt;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      if (!l.laser) for (let i = 1; i < 8; i++) {
        ctx.lineTo(l.x + (l.u - l.x) * i / 8 + Math.sin(i * 5) * 10,
          l.y + (l.v - l.y) * i / 8 + Math.cos(i * 4) * 9);
      }
      ctx.lineTo(l.u, l.v);
      ctx.strokeStyle = l.laser ? "#ff289a89" : skin === 1 ? "#d5e6f8cc" : skin === 2 ? "#ffd56acc" : "#8863ff90";
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  let ending = "", delay = 0, score = 0, wave = 1;

  function finish(message: string, x: number, y: number) {
    ending = message;
    delay = .85;
    fx.impact(x, y, C.bad, 1.4);
    fx.flash(C.bad);
    buzz("big");
    fx.burst(x, y, accent, 36);
    fx.danger = 0;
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
    if (ready > 0) {
      const before = ready;
      ready -= real;
      if (before > .55 && ready <= .55) fx.banner("GO!", C.good);
    } else if (!ending) {
      for (const k of types) active[k] = Math.max(0, active[k] - dt);
      update(dt);
      if (timed && !ending) {
        timeLeft -= dt;
        fx.danger = mode === "rush" && timeLeft < 10 ? (10 - timeLeft) / 10 : 0;
        if (timeLeft <= 0) {
          timeLeft = 0;
          finish(mode === "rush" ? "Time's up!" : "Session complete", 180, mid);
        }
      } else if (classic) fx.danger = lives === 1 ? 1 : 0;
    }
    ctx.translate(sx, sy);
    backdrop(ctx, sw, sh, time, theme, { level: wave, pulse });
    ctx.translate(-sx, -sy);
    if (fever > 0) {
      ctx.fillStyle = "#ff568e24";
      ctx.fillRect(sx, sy, sw, sh);
    }
    if (active.ice || active.wind) {
      ctx.fillStyle = active.ice ? "#4cbcff38" : "#8fffd218";
      ctx.fillRect(sx, sy, sw, sh);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sy, 360, sh);
    ctx.clip();
    fx.camera(ctx, 180, mid);
    arcs(dt);
    draw();
    fx.drawWorld(ctx);
    ctx.restore();
    const secs = Math.ceil(timeLeft);
    hud(ctx, 360, theme, {
      left: "Wave " + wave,
      center: timed ? Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : multiplier > 1 ? "×" + multiplier + "  " + combo + " combo" : "",
      right: "×" + multiplier,
      lives: classic ? { n: lives, max: D.lives } : undefined,
    });
    meters();
    ctx.translate(sx, sy);
    fx.drawOverlay(ctx, sw, sh);
    ctx.translate(-sx, -sy);
    if (ending && (delay -= real) <= 0) {
      gameOver(ending);
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  let elapsed = 0, next = 0, combo = 0, multiplier = 1;
  function advance(dt: number) {
    elapsed += dt;
    if (elapsed >= 8 && giantWave < wave) {
      giantWave = wave;
      balloons.push({ x: 180, y: height + 50, lane: 1 + Math.floor(rand() * 3), r: 48, color: 5, phase: rand() * tau,
        speed: height * .13 * Math.sqrt(D.speed), hits: GIANT, free: true });
      fx.banner("GIANT!", C.gold, "Tap it " + GIANT + " times");
    }
    if (elapsed >= 16) {
      wave++;
      elapsed -= 16;
      fx.banner("WAVE " + wave, accent);
    }
    next -= dt;
    if (next <= 0) spawn();
  }

  function spawn() {
    const column = (previous + 1 + Math.floor(rand() * (previous < 0 ? 5 : 4))) % 5;
    previous = column;
    const roll = rand();
    let color = roll < .08 ? 5 : roll < .124 ? 6 : roll < .195 ? 7 :
      roll < .235 && classic && lives < D.lives ? 8 : Math.floor(rand() * 5);
    if (nextPower <= 0) {
      color = 9 + powerIndex++ % 4;
      nextPower = D.power + rand() * 4;
    }
    const r = color < 5 && rand() < .32 ? 24 : 29;
    balloons.push({ x: column * 72 + 36, y: height + r, lane: column, r, color, phase: rand() * tau,
      speed: height * (.145 + rand() * .065 + Math.min(.2, wave * .021)) * D.speed });
    next = Math.max(.32, 1.03 - wave * .085 - elapsed * .004) * D.spawn;
  }

  function update(dt: number) {
    nextPower -= dt;
    if (active.ice) return;
    chain -= dt;
    if (chain <= 0) { combo = 0; multiplier = 1; }
    advance(dt);
    for (let i = balloons.length - 1; i >= 0; i--) {
      const b = balloons[i];
      b.phase += dt * 2.5;
      b.x = b.lane * 72 + 36 + Math.sin(b.phase) * 7;
      b.y -= b.speed * dt * (active.wind ? .36 : 1);
      if (b.y + b.r * 1.18 < 52) {
        balloons.splice(i, 1);
        if (b.free) continue;
        chain = 0;
        fx.shake(5);
        fx.burst(b.x, 60, colors[b.color], 14);
        if (classic) {
          lives--;
          buzz("hit");
          fx.popup(b.x, 110, "−1 ♥", C.bad);
          if (!lives) return finish("Out of hearts!", b.x, 70);
        } else if (mode === "rush") {
          timeLeft = Math.max(0, timeLeft - 2);
          fx.popup(b.x, 110, "−2s", C.bad);
        }
      }
    }
  }

  function pop(b: Balloon) {
    if (b.hits && b.hits > 1) {
      b.hits--;
      b.r += 2;
      chain = 1.24;
      fx.burst(b.x, b.y, colors[b.color], 10);
      fx.shake(3);
      buzz("tap");
      return;
    }
    balloons.splice(balloons.indexOf(b), 1);
    chain = 1.24;
    multiplier = Math.min(5, 1 + Math.floor(++combo / 4));
    if (combo % 12 === 0) power("fever", b.x, b.y);
    const points = (b.color === 5 ? 5 : b.r < 25 ? 2 : 1) * multiplier * (fever ? 2 : 1);
    setScore(score += points);
    fx.burst(b.x, b.y, colors[b.color], 18);
    buzz(b.color === 7 ? "hit" : "tap");
    const inside: Balloon[] = [];
    if (b.hits) {
      fx.impact(b.x, b.y, C.gold, 1);
      for (let i = 0; i < 10; i++) {
        inside.push({ x: b.x, y: Math.min(height, b.y + 20 + rand() * 90), lane: i % 5, r: 22, color: Math.floor(rand() * 5),
          phase: rand() * tau, speed: height * (.12 + rand() * .06) * Math.sqrt(D.speed), free: true });
      }
    }
    pulse = 1;
    if (b.color >= 9) power(types[b.color - 9], b.x, b.y);
    if (b.color === 6) power("ice", b.x, b.y);
    if (b.color === 8) lives = Math.min(D.lives, lives + 1);
    if (b.color === 5 || b.color === 7 || b.color === 8) {
      fx.pickup(b.x, b.y, b.color === 5 ? "Gold ×5" : b.color === 7 ? "Blast" : "Extra life", colors[b.color]);
    }
    fx.popup(b.x, b.y - 14, "+" + points, C.ink);
    if (combo % 4 === 0) fx.popup(180, 150, "COMBO x" + combo, C.gold, true);
    if (b.color === 7 || active.chain) {
      if (b.color === 7) {
        fx.impact(b.x, b.y, colors[7], 1);
        fx.ring(b.x, b.y, colors[7], 158);
      }
      for (const other of balloons.slice()) {
        if (balloons.includes(other) && Math.hypot(other.x - b.x, other.y - b.y) < 158) {
          connect(b.x, b.y, other.x, other.y);
          pop(other);
        }
      }
    }
    balloons.push(...inside);
  }

  function strike(x: number, y: number, drag: boolean) {
    const dx = x - lastX, dy = y - lastY;
    if (drag) connect(lastX, lastY, x, y, true);
    const multi = !drag && active.multi > 0;
    if (multi) fx.ring(x, y, boosts.multi[2], 105);
    for (let i = balloons.length - 1; i >= 0; i--) {
      const b = balloons[i];
      if (!b) continue;
      const t = drag ? Math.max(0, Math.min(1, ((b.x - lastX) * dx + (b.y - lastY) * dy) /
        (dx * dx + dy * dy || 1))) : 1;
      if (Math.hypot(b.x - lastX - dx * t, (b.y - lastY - dy * t) / 1.18) <= (multi ? 105 : b.r + 7)) {
        pop(b);
        if (!multi && !drag) break;
      }
    }
    lastX = x;
    lastY = y;
  }

  function balloon(x: number, y: number, r: number, color: number, phase: number, hits = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.cos(phase) * .11);
    ctx.scale(r / 30, r / 30);
    ctx.strokeStyle = "#b7c5ec94";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 36);
    ctx.bezierCurveTo(15, 50, -14, 64, Math.sin(phase) * 10, 80);
    ctx.stroke();
    ctx.fillStyle = colors[color];
    ctx.beginPath();
    ctx.moveTo(0, 31);
    ctx.lineTo(-6, 41);
    ctx.lineTo(6, 41);
    ctx.fill();
    ctx.scale(1, 1.18);
    if (color >= 5) aura(0, 0, colors[color], 30);
    if (active.chain || active.multi) aura(0, 0, active.chain ? boosts.chain[2] : boosts.multi[2], 32);
    ball(ctx, 0, 0, 30, colors[color]);
    if (color >= 5) {
      dot(1, 3, 15, "#22164799");
      text(ctx, hits ? String(hits) : symbols[color - 5], 1, 4, 21);
    }
    ctx.restore();
  }

  function draw() {
    if (keyboard) {
      ctx.fillStyle = "#a2c4ff28";
      ctx.fillRect(lane * 72, 0, 72, height);
    }
    for (const b of balloons) balloon(b.x, b.y, b.r, b.color, b.phase, b.hits);
    if (active.wind) {
      for (let i = 0; i < 12; i++) {
        text(ctx, "≈", (i * 101 + time * 30) % 360, i * height / 12, 23, "#91fff698");
      }
    }
    if (active.laser) {
      box(0, 0, 3, height, 1, boosts.laser[2]);
      box(357, 0, 3, height, 1, boosts.laser[2]);
      if (pointer >= 0) aura(lastX, lastY, boosts.laser[2], 9);
    }
    if (skin) {
      const cx = lastY ? lastX : 180;
      const cy = lastY ? lastY : height * 0.62;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.7);
      box(-3, -18, 6, 34, 3, skin === 1 ? "#d5e2f0" : "#f0c14a");
      box(-2, -16, 2, 18, 1, "#ffffffbb");
      dot(0, -20, 5, skin === 1 ? "#f7fbff" : "#fff6c8");
      ctx.restore();
      if (skin === 2) {
        const mark = time * 8 | 0;
        if (mark !== spark) { spark = mark; fx.burst(cx, cy, "#fff6c8", 3, 40); }
      }
    }
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      if ((e.type === "pointerup" || e.type === "pointercancel") && e.pointerId === pointer) pointer = -1;
      return;
    }
    if (ending || ready > 0) return;
    keyboard = false;
    const x = (e.offsetX - left) / scale;
    const y = (e.offsetY - top) / scale;
    if (e.type === "pointerdown") {
      if (pointer !== -1) {
        strike(x, y, false);
        return;
      }
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      lastX = x;
      lastY = y;
      strike(x, y, false);
      return;
    }
    if (e.pointerId !== pointer) return;
    if (e.type !== "pointermove") {
      pointer = -1;
      return;
    }
    if (active.laser) strike(x, y, true);
  }

  function key(e: KeyboardEvent) {
    if (isPaused() || ending || ready > 0 || !["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    keyboard = true;
    if (e.key === " ") {
      const target = balloons.find(b => b.lane === lane && b.y < height);
      if (target) strike(target.x, target.y, false);
    } else lane = (lane + (e.key === "ArrowLeft" ? 4 : 1)) % 5;
  }

  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, tap);
    window.removeEventListener("keydown", key);
    ctx.restore();
  }

  for (const event of events) canvas.addEventListener(event, tap);
  window.addEventListener("keydown", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
