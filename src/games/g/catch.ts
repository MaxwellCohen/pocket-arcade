import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, ball, block, bomb, fruit, glow, hud, powerOrb, powerRow, star, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Catch fruit, dodge bombs. Miss too many and it's over." },
    { id: "zen", name: "Zen", desc: "No bombs, no lives. Relax for two minutes." },
    { id: "rush", name: "60s Rush", desc: "Race the clock. Bombs cost you 5 seconds." },
  ],
  howTo: ["Drag left and right to move the basket.", "Catch fruit, skip the bombs.", "Follow a fruit train and catch every piece for a bonus."],
  keys: ["← → to move the basket", "Or just move the mouse"],
};

// lives: Classic hearts; speed/spawn scale the fall; bomb is the bomb odds
// multiplier; power is seconds between power-ups; basket scales its width.
const DIFF = {
  easy: { lives: 5, speed: .72, spawn: .78, bomb: .35, power: 8, basket: 1.28 },
  normal: { lives: 3, speed: 1, spawn: 1.05, bomb: 1, power: 15, basket: 1 },
  hard: { lives: 2, speed: 1.32, spawn: 1.22, bomb: 1.75, power: 26, basket: .78 },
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
  const timed = mode !== "classic";
  const total = mode === "rush" ? 60 : 120;
  let timeLeft = total, ready = 1.1;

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

  const rim = height - 62;

  const juice = ["#ff5379", "#ffa433", "#b0ec68", "#ff7289", "#c58dff"];
  const boosts = {
    double: ["Double basket", "Ⅱ", "#cb96ff", 7],
    wide: ["Wide basket", "↔", "#8afc96", 7],
    rain: ["Fruit rain", "☂", "#ff96bc", 4],
    shield: ["Bomb shield", "◈", "#58ffd9", 8],
    freeze: ["Freeze", "❄", "#91eaff", 2],
    clock: ["Slow time", "⏱", "#ffcb68", 5],
    magnet: ["Magnet", "∪", "#ff8c76", 6],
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
    buzz("tap");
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

  type Kind = "fruit" | "gold" | "bomb" | Boost;
  type Drop = { kind: Kind; x: number; y: number; index: number; bonus?: boolean; train?: boolean };
  /** A train is a winding line of free fruit: catch all of it for a bonus. */
  const TRAIN = 7;
  let trainWave = 0, trainCaught = 0;
  const drops: Drop[] = [];
  const width = () => (active.wide ? 62 : 42) * D.basket;
  const offset = () => active.double ? width() + 3 : 0;
  const clamp = (v: number) => Math.max(width() + offset(), Math.min(360 - width() - offset(), v));
  let x = 180, target = 180, lives = classic ? D.lives : 0, squash = 0;
  let nextPower = 3 * D.power / 15, powerIndex = Math.floor(rand() * 5), rainDrop = 0, shock = 0, explosion = 0;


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
    shock = Math.max(0, shock - dt * 2);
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
          finish(mode === "rush" ? "Time's up!" : "Session complete", x, rim);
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
    if (active.freeze || active.clock || active.rain) {
      ctx.fillStyle = active.freeze ? "#42bdff29" : active.rain ? "#ff96bc16" : "#ffcb6814";
      ctx.fillRect(sx, sy, sw, sh);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sy, 360, sh);
    ctx.clip();
    fx.camera(ctx, 180, mid);
    draw();
    fx.drawWorld(ctx);
    ctx.restore();
    const secs = Math.ceil(timeLeft);
    hud(ctx, 360, theme, {
      left: "Wave " + wave,
      center: timed ? Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : combo > 1 ? combo + " combo" : "",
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
    if (elapsed >= 7 && trainWave < wave) {
      trainWave = wave;
      trainCaught = 0;
      const from = rand() * tau, turn = rand() < .5 ? -.55 : .55, index = Math.floor(rand() * juice.length);
      for (let i = 0; i < TRAIN; i++) {
        drops.push({ kind: "fruit", bonus: true, train: true, x: 180 + 118 * Math.sin(from + i * turn), y: -20 - i * 40, index });
      }
      next += 1.2;
      fx.banner("FRUIT TRAIN!", C.pink, "Catch every piece");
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
    const roll = rand();
    const bombCut = .17 + (.2 * D.bomb);
    let kind: Kind = roll < .08 ? "gold" : roll < .125 ? "clock" : roll < .17 ? "magnet"
      : mode !== "zen" && (wave > 1 || elapsed > 4) && roll < bombCut ? "bomb" : "fruit";
    if (nextPower <= 0) {
      kind = types[powerIndex++ % 5];
      nextPower = D.power + rand() * 4;
    }
    drops.push({ kind, x: 24 + rand() * 312, y: -20, index: Math.floor(rand() * juice.length) });
    next = Math.max(.54, 1.15 - wave * .075 - elapsed * .004) * D.spawn;
  }

  function collect(d: Drop) {
    squash = 1;
    if (d.kind === "bomb") {
      shock = 1;
      explosion = d.x;
      fx.burst(d.x, rim, "#ffb894", 16);
      if (active.shield) {
        fx.impact(d.x, rim, boosts.shield[2], .5);
        pulse = 1;
        return fx.pickup(d.x, rim, "Blocked", boosts.shield[2]);
      }
      if (mode === "rush") {
        timeLeft = Math.max(0, timeLeft - 5);
        combo = 0;
        multiplier = 1;
        fx.impact(d.x, rim, C.bad, .8);
        buzz("hit");
        return fx.popup(d.x, rim - 40, "−5s", C.bad, true);
      }
      combo = 0;
      multiplier = 1;
      fx.shake(8);
      fx.flash(C.bad);
      fx.popup(d.x, rim - 40, "BOMB", C.bad, true);
      buzz("hit");
      if (--lives === 0) return finish("Caught a bomb!", d.x, rim);
      return;
    }
    if (d.kind !== "fruit" && d.kind !== "gold") return power(d.kind, d.x, rim);
    const golden = d.kind === "gold";
    multiplier = Math.min(5, 1 + Math.floor(++combo / 5));
    if (combo % 10 === 0) power("fever", d.x, rim);
    const points = (golden ? 5 : 1) * multiplier * (fever ? 2 : 1);
    setScore(score += points);
    if (d.train && ++trainCaught === TRAIN) {
      const bonus = 10 * multiplier;
      setScore(score += bonus);
      fx.impact(d.x, rim, C.pink, .8);
      fx.banner("FULL TRAIN! +" + bonus, C.gold);
    }
    if (golden || combo % 5 === 0) {
      if (combo % 10) {
        fx.impact(d.x, rim, accent, .4);
        pulse = 1;
      }
      if (golden) fx.popup(d.x, rim - 56, "GOLD ×5!", accent, true);
      if (combo % 5 === 0) fx.popup(x, rim - 82, "COMBO x" + combo, accent, true);
    }
    fx.burst(d.x, rim, golden ? accent : juice[d.index], golden ? 30 : 14);
    buzz("tap");
    fx.popup(d.x, rim - 28, "+" + points, golden ? accent : C.ink);
  }

  function update(dt: number) {
    squash = Math.max(0, squash - dt * 4);
    nextPower -= dt;
    target = clamp(target + direction * 420 * dt);
    x = clamp(x + (target - x) * (1 - Math.exp(-30 * dt)));
    if (active.freeze) return;
    if (active.rain && (rainDrop -= dt) <= 0) {
      drops.push({ kind: "fruit", bonus: true, x: 25 + rand() * 310, y: -20, index: Math.floor(rand() * 5) });
      rainDrop = .22;
    }
    const step = active.clock ? dt * .52 : dt;
    advance(step);
    const speed = height * Math.min(.62, .27 + wave * .032 + elapsed * .002) * D.speed;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += speed * step;
      const basket = x + (d.x < x ? -offset() : offset());
      if (active.magnet && d.kind !== "bomb" && d.y > rim - 185 && Math.abs(d.x - basket) < 125) {
        d.x += (basket - d.x) * (1 - Math.exp(-12 * dt));
      }
      if (d.y < rim - 12) continue;
      drops.splice(i, 1);
      if (Math.abs(d.x - basket) <= width() + 7) collect(d);
      else if (!d.bonus && (d.kind === "fruit" || d.kind === "gold")) {
        combo = 0;
        multiplier = 1;
        fx.shake(5);
        fx.burst(d.x, rim, C.bad, 16);
        if (classic) buzz("hit");
        if (classic) {
          fx.popup(d.x, rim - 15, "−1 ♥", C.bad);
          if (--lives === 0) finish("Out of lives", d.x, rim);
        } else fx.popup(d.x, rim - 15, "MISS", C.bad);
      }
      if (ending) return;
    }
  }

  function item(kind: Kind, px: number, py: number, index: number) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(.15 * Math.sin(4 * time + px));
    if (kind === "bomb") {
      bomb(ctx, 0, 0, 16, time);
    } else if (kind === "gold") {
      glow(ctx, 0, 0, 32, C.gold, .7);
      ball(ctx, -5, 1, 13, C.gold);
      ball(ctx, 5, 1, 13, C.gold);
      box(1, -19, 11, 6, 3, C.good);
      star(ctx, 0, 1, 9);
      ctx.fillStyle = "#fffbe2";
      ctx.fill();
    } else {
      if (kind === "fruit") fruit(ctx, index, 0, 0, 17);
      else {
        const [, icon, color] = boosts[kind];
        powerOrb(ctx, 0, 0, 17, icon, color, time);
      }
    }
    ctx.restore();
  }

  function basket(px: number) {
    ctx.save();
    ctx.translate(px, rim + 32);
    const bounce = Math.sin(squash * Math.PI);
    ctx.scale(width() / 42 * (1 + bounce * .13), 1 - bounce * .26);
    if (active.magnet || active.shield) {
      ctx.beginPath();
      ctx.arc(0, -25, active.shield ? 50 : 98 + Math.sin(time * 6) * 9, Math.PI, tau);
      ctx.strokeStyle = active.shield ? boosts.shield[2] : boosts.magnet[2] + "af";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.translate(0, -32);
    block(ctx, -37, 0, 74, 33, skin === 1 ? "#a9bbd0" : skin === 2 ? "#e0a02c" : "#f0803f", { r: 13, gloss: 0 });
    const stripe = skin === 1 ? "#d7e4f2" : skin === 2 ? "#7a4e0c" : "#ffd080";
    const lip = active.wide ? boosts.wide[2] : active.double ? boosts.double[2] : skin === 1 ? "#e7eef8" : skin === 2 ? "#ffe08a" : "#ffb644";

    for (let i = -2; i <= 2; i++) box(i * 12 - 2, 7, 5, 20, 2, stripe);
    block(ctx, -42, -5, 84, 13, lip, { r: 6 });
    ctx.restore();
  }

  function draw() {
    if (shock > 0) {
      ctx.globalAlpha = shock;
      ctx.beginPath();
      ctx.arc(explosion, rim, 12 + (1 - shock) * 142, 0, tau);
      ctx.lineWidth = shock * 8;
      ctx.strokeStyle = active.shield ? boosts.shield[2] : "#ff9953";
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const d of drops) {
      if (d.bonus) dot(d.x, d.y, d.train ? 23 : 19, "#ff96bc44");
      if (active.freeze) text(ctx, "❄", d.x + 13, d.y - 15, 14, "#b2f4ff");
      if (active.magnet && d.kind !== "bomb" && d.y > rim - 185) dot(d.x, d.y - 9, 15, "#ff8c7644");
      item(d.kind, d.x, d.y, d.index);
    }
    basket(x - offset());
    if (active.double) basket(x + offset());
    if (skin === 2) {
      const mark = time * 8 | 0;
      if (mark !== spark) { spark = mark; fx.burst(x - offset(), rim - 8, "#fff6c8", 3, 40); }
    }
  }

  let pointer: number | null = null, direction = 0;

  function steer(e: PointerEvent) {
    e.preventDefault();
    if (ending) return;
    if (isPaused() && e.type !== "pointerup" && e.type !== "pointercancel") return;
    if (e.type === "pointerdown" && pointer === null) {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
    }
    if (e.type === "pointermove" && e.pointerType === "mouse" && pointer === null) pointer = e.pointerId;
    if (e.pointerId !== pointer) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      pointer = null;
      direction = 0;
    } else target = clamp((e.offsetX - left) / scale);
  }

  function key(e: KeyboardEvent) {
    if (ending || !["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    if (!isPaused()) e.preventDefault();
    else if (e.type !== "keyup") return;
    if (e.key !== " ") direction = e.type === "keyup" ? 0 : e.key === "ArrowLeft" ? -1 : 1;
  }

  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, steer);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    ctx.restore();
  }

  for (const event of events) canvas.addEventListener(event, steer);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
