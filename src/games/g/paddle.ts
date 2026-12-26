import type { GameMeta, StartGame } from "../types";
import { C, Combo, Fx, TAU, backdrop, ball as sphere, block, board, glow, hud, powerOrb, powerRow, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "First to 7 goals wins the match." },
    { id: "survival", name: "Survival", desc: "One goal against ends the run. Score = rallies." },
    { id: "chaos", name: "Chaos", desc: "Always multi-ball. Defend two or three at once." },
  ],
  howTo: ["Drag left and right to move your paddle.", "Hit the ball past the CPU paddle at the top.", "Swing fast as you hit it to smash."],
  keys: ["← → to move", "Or just move the mouse"],
};

const DIFF = {
  easy: { speed: 0.9, cpu: 0.72, err: 64, pad: 1.28, cool: 0.5, lives: 3 },
  normal: { speed: 1.28, cpu: 1.2, err: 18, pad: 0.82, cool: 1.2, lives: 1 },
  hard: { speed: 2.05, cpu: 1.5, err: 4, pad: 0.48, cool: 2.2, lives: 1 },
};
const WIN = 7;
const OY = 56; // court offset below the HUD
const LH = 656; // logical height

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const survival = mode === "survival", chaos = mode === "chaos";
  const scale = Math.min(w / 360, h / LH), left = (w - 360 * scale) / 2, top = (h - LH * scale) / 2;
  const fx = new Fx();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  const combo = new Combo(99, 8, 5);
  const aqua = theme.a, coral = C.bad, gold = C.gold;
  const keys = new Set<string>();
  const clamp = (v: number, r: number) => Math.max(r, Math.min(360 - r, v));
  type Ball = ReturnType<typeof ball>;
  function ball(x: number, y: number, vx: number, vy: number) {
    return { x, y, vx, vy, trail: new Float32Array(28), length: 0, hold: 0, origin: 0, bend: 1, smash: false };
  }
  const balls: Ball[] = [ball(180, 300, 0, 0)];
  const powers = ["Wide paddle", "Overdrive", "Twin ball", "Curve shot", "Ghost ball", "Wall", "Magnet paddle", "Fireball"];
  const icons = ["↔", "»", "••", "↶", "◎", "▥", "∪", "✹"];
  const colors = [gold, "#78beff", theme.b, C.pink, C.violet, C.good, "#ff9cc6", "#ff884a"];
  const durations = [7, 5, 8, 7, 7, 9, 8, 9], timers = new Float32Array(8);
  const order = [3, 5, 6, 7, 4, 0, 1, 2];
  let cooldown = 0, shrink = 0;
  const baseR = 42 * D.pad;
  const cpuRadius = () => shrink > 0 ? 24 : 42;
  const ghost = () => timers[4] > 0 && Math.sin(time * 6) < .25;
  let player = 180, target = 180, cpu = 180, points = 0, opponent = 0, score = 0, hits = 0, lives = D.lives;
  let level = 1, radius = baseR, pickup = -1, power = 0, px = 0;
  /** Sideways speed of the player's paddle; a fast swing smashes the ball. */
  let swing = 0;
  let bottomHit = 0, topHit = 0;
  let time = 0, last = performance.now(), frame = 0, delay = 0, pointer = -1, pulse = 0, spark = -1;
  let intro = true, finished = false, result = "";

  function addScore(n: number) {
    if (survival) return;
    score += n;
    setScore(score);
  }

  function serve(direction: number) {
    combo.reset();
    timers[2] = 0;
    pickup = -1;
    const prev = level;
    level = survival ? 1 + Math.floor(hits / 10) : 1 + Math.floor((points + opponent) / 2);
    if (level > prev && !intro) fx.banner("LEVEL " + level, theme.a);
    const speed = (305 + level * 19) * D.speed;
    balls.length = 0;
    const n = chaos ? (difficulty === "hard" ? 3 : 2) : 1;
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? -direction : direction;
      const vx = (random() < .5 ? -1 : 1) * (100 + random() * 85);
      balls.push(ball(180, 300, vx, dir * Math.sqrt(speed * speed - vx * vx)));
    }
    delay = .93;
  }

  function goal(b: Ball) {
    const won = b.y < 0;
    const gc = won ? aqua : coral;
    fx.impact(b.x, won ? 18 : 582, gc, 2);
    fx.burst(b.x, won ? 18 : 582, gc, 60, 380);
    fx.slowMo(.35);
    const value = combo.fever > 0 ? 200 : 100;
    if (won) {
      points++;
      addScore(value);
      fx.popup(180, 330, survival ? "GOAL!" : "GOAL! +" + value, C.gold, true);
    } else {
      opponent++;
      fx.shake(10);
      fx.flash(C.bad);
      if (survival) lives--;
      fx.popup(180, 330, "CPU SCORES", C.bad, true);
    }
    if (survival ? lives <= 0 : points === WIN || opponent === WIN) {
      finished = true;
      buzz("big");
      result = survival ? hits + " rallies" : points === WIN ? "You win!" : "CPU wins";
      delay = .92;
      balls.length = 0;
      pickup = -1;
    } else {
      buzz(won ? "tap" : "hit");
      serve(won ? -1 : 1);
    }
  }

  function aimAngle(b: Ball) {
    return Math.max(-1, Math.min(1, (player - b.origin) / 72));
  }

  function update(b: Ball, dt: number) {
    if (b.hold > 0) {
      b.x = player;
      b.y = 532;
      b.length = 0;
      b.hold -= dt;
      if (b.hold > 0 && timers[6] > 0) return;
      const speed = Math.hypot(b.vx, b.vy), angle = aimAngle(b);
      b.vx = speed * Math.sin(angle);
      b.vy = -speed * Math.cos(angle);
      b.hold = 0;
    }
    b.trail.copyWithin(2, 0, 26);
    b.trail[0] = b.x;
    b.trail[1] = b.y;
    b.length = Math.min(14, b.length + 1);
    const prev = b.y;
    if (timers[3] && b.vy < 0) {
      const speed = Math.hypot(b.vx, b.vy);
      b.vx = Math.max(-speed * .86, Math.min(speed * .86, b.vx + dt * b.bend * 370));
      b.vy = -Math.sqrt(speed * speed - b.vx * b.vx);
    }
    if (timers[1] && b.vy < 0) dt *= 1.35;
    if (b.smash) dt *= 1.45;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < 8 || b.x > 352) {
      b.x = b.x < 8 ? 16 - b.x : 704 - b.x;
      b.vx *= -1;
      b.bend *= -1;
      fx.burst(b.x, b.y , "#b5cbff", 5, 120);
    }
    const down = b.vy > 0, wall = down ? 533 : 57;
    const offset = b.x - (down ? player : cpu);
    const reach = (down ? radius : cpuRadius()) + 6;
    if ((down ? prev <= wall && b.y >= wall : prev >= wall && b.y <= wall) && Math.abs(offset) <= reach) {
      b.y = 2 * wall - b.y;
      const speed = Math.min(685 * D.speed, Math.hypot(b.vx, b.vy) * 1.052);
      const angle = offset / reach * 1.08;
      b.vx = speed * Math.sin(angle);
      b.vy = (down ? -1 : 1) * speed * Math.cos(angle);
      b.smash = down && !timers[6] && Math.abs(swing) > 430;
      if (b.smash) {
        fx.impact(b.x, wall, gold, .8);
        fx.popup(clamp(b.x, 50), wall - 34, "SMASH!" + (survival ? "" : " +20"), gold, true);
        addScore(20);
      }
      if (down) {
        bottomHit = .18;
        buzz(b.smash ? "hit" : "tap");
        b.bend = offset < 0 ? 1 : -1;
        hits++;
        if (survival) {
          score = hits;
          setScore(score);
        }
        if (timers[6]) {
          b.hold = .85;
          b.origin = player;
          b.x = player; b.y = 532;
        }
      } else {
        topHit = .18;
        if (timers[7]) shrink = timers[7];
      }
      const ink = down ? aqua : timers[7] ? colors[7] : coral;
      fx.ring(b.x, wall , ink, 70);
      fx.burst(b.x, wall , ink, 18);
      fx.shake(3);
      const rally = combo.count + 1;
      if (combo.hit()) fx.banner("FEVER!", C.warn);
      if (rally % 4 === 0) {
        fx.hitStop(.045);
        const bonus = Math.min(5, rally / 4) * (combo.fever > 0 ? 20 : 10);
        addScore(bonus);
        fx.popup(180, 400, "RALLY x" + rally + (survival ? "" : " +" + bonus), combo.fever > 0 ? C.warn : C.gold);
      }
      if (down && pickup < 0 && cooldown <= 0 && !b.hold) {
        pickup = order[power++ % order.length];
        const crossing = b.x + (300 - b.y) * b.vx / b.vy;
        px = clamp(352 - Math.abs(((crossing - 8 + 688) % 688) - 344), 19);
      }
    }
    if (timers[5] && down && prev < 559 && b.y >= 559) {
      b.y = 1118 - b.y;
      b.vy = -b.vy;
      fx.ring(b.x, 567 , colors[5], 70);
      fx.burst(b.x, 567 , colors[5], 30);
      fx.hitStop(.045);
    }
    if (pickup >= 0 && (b.x - px) ** 2 + (b.y - 300) ** 2 < 28 ** 2) {
      timers[pickup] = durations[pickup];
      cooldown = (7 + random() * 4) * D.cool;
      buzz("tap");
      fx.pickup(px, 300 , powers[pickup], colors[pickup]);
      if (pickup === 2) balls.push(ball(b.x, b.y, Math.abs(b.vx) < 75 ? 160 : -b.vx, b.vy));
      pickup = -1;
    }
    if (b.y < -8 || b.y > 608) goal(b);
  }

  function disc(x: number, y: number, r: number, color: string) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fillStyle = color;
    c.fill();
  }
  function paddle(x: number, y: number, r: number, hit: number, color: string) {
    c.save();
    c.translate(x, y);
    c.scale(1 + hit * .7, 1 - hit * 2.5);
    glow(c, 0, 0, r * 1.3, color, .22 + hit);
    block(c, -r, -6, r * 2, 12, hit > .1 ? "#ffffff" : color, { r: 6 });
    c.restore();
  }

  function draw() {
    backdrop(c, w, h, time, theme, { pulse });
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    c.save();
    c.translate(0, OY);
    fx.camera(c, 180, 300);
    board(c, 0, 0, 360, 600, theme, { r: 16 });
    c.save();
    c.beginPath();
    c.roundRect(1, 1, 358, 598, 15);
    c.clip();
    if (combo.fever > 0) {
      c.fillStyle = "#ffd84d18";
      c.fillRect(0, 0, 360, 600);
    }
    c.fillStyle = "#bbdcff0c";
    for (let i = 0; i < 360; i += 36) c.fillRect(i, 0, 1, 600);
    for (let i = time * 11 % 36; i < 600; i += 36) c.fillRect(0, i, 360, 1);
    c.strokeStyle = "#bdc9ff30";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(180, 300, 62, 0, TAU);
    c.stroke();
    c.fillStyle = "#bdc9ff52";
    for (let i = 4; i < 360; i += 16) c.fillRect(i, 299, 8, 2);
    paddle(cpu, 43, cpuRadius(), topHit, shrink > 0 ? colors[7] : coral);
    paddle(player, 547, radius, bottomHit, timers[6] ? colors[6] : timers[0] ? gold : skin === 1 ? "#d7e6f6" : skin === 2 ? "#f0c14a" : aqua);
    if (timers[5]) {
      c.fillStyle = colors[5] + "40"; c.fillRect(0, 561, 360, 10);
      c.fillStyle = colors[5]; c.fillRect(0, 565, 360, 3);
    }
    if (!survival) {
      text(c, "CPU  " + opponent, 180, 91, 21, coral, { alpha: .85 });
      text(c, "YOU  " + points, 180, 498, 21, aqua, { alpha: .85 });
    }
    if (pickup >= 0) {
      powerOrb(c, px, 300, 17, icons[pickup], colors[pickup], time);
    }
    for (const b of balls) {
      if (b.hold > 0) {
        text(c, "DRAG TO AIM", 180, 429, 16, colors[6]);
        const angle = aimAngle(b);
        for (let n = 1; n < 9; n++) disc(player + n * 11 * Math.sin(angle), 532 - n * 11 * Math.cos(angle), 2.5, colors[6]);
      }
      c.globalCompositeOperation = "lighter";
      const color = b.smash ? gold : timers[7] ? colors[7] : timers[3] ? colors[3] : timers[1] ? colors[1] : b.vy < 0 ? aqua : coral;
      const fade = ghost() && b.vy < 0 ? .4 : 1;
      for (let i = b.length - 1; i >= 0; i--) {
        c.globalAlpha = (.55 - i * .04) * fade;
        disc(b.trail[i * 2], b.trail[i * 2 + 1], 8 - i * .52, color);
      }
      c.globalAlpha = fade;
      c.globalCompositeOperation = "source-over";
      glow(c, b.x, b.y, 20, color, .75);
      sphere(c, b.x, b.y, 8, "#e6f0ff");
      c.globalAlpha = 1;
    }
    if (skin === 2) {
      const mark = time * 8 | 0;
      if (mark !== spark) { spark = mark; fx.burst(player, 547, "#fff6c8", 3, 36); }
    }
    fx.drawWorld(c);
    c.restore();
    c.restore();
    const pr: { icon: string; color: string; frac: number }[] = [];
    for (let i = 0; i < 8; i++) if (timers[i]) pr.push({ icon: icons[i], color: colors[i], frac: timers[i] / durations[i] });
    hud(c, 360, theme, {
      left: "Level " + level,
      center: survival ? "Rally " + combo.count : "YOU " + points + " · CPU " + opponent,
      right: combo.fever > 0 ? "FEVER x2" : survival ? undefined : "Rally " + combo.count,
      lives: survival ? { n: lives, max: D.lives } : undefined,
    }, 8 - top / scale);
    if (pr.length) powerRow(c, 180, OY + 22, pr);
    c.restore();
    c.save();
    c.scale(scale, scale);
    fx.drawOverlay(c, w / scale, h / scale);
    c.restore();
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const elapsed = Math.max(0, Math.min(.033, (now - last) / 1000));
    last = now;
    const dt = fx.step(elapsed);
    time += dt;
    pulse = combo.fever > 0 ? 1 : 0;
    fx.danger = !survival && !finished && opponent === WIN - 1 ? 1 : 0;
    delay -= dt;
    if (intro && delay < .5 && delay + dt >= .5) fx.banner("GO!", C.good);
    if (intro && delay <= 0) intro = false;
    if (delay <= 0) {
      cooldown -= dt; shrink -= dt;
      combo.tick(dt);
      for (let j = 0; j < timers.length; j++) timers[j] = Math.max(0, timers[j] - dt);
      if (!chaos && !timers[2] && balls.length > 1) balls.length = 1;
    }
    topHit = Math.max(0, topHit - dt);
    bottomHit = Math.max(0, bottomHit - dt);
    if (finished && delay <= 0) {
      cleanup();
      gameOver(result);
      return;
    }
    if (!finished) {
      radius += ((timers[0] ? 68 * D.pad : baseR) - radius) * (1 - Math.exp(-dt * 16));
      const steer = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
      target = clamp(target + steer * 510 * dt, radius);
      const from = player;
      player = clamp(player + (target - player) * (1 - Math.exp(-dt * 35)), radius);
      if (dt > 0) swing = (player - from) / dt;
      let aim = 180, closest = 601;
      for (const b of balls) {
        if (b.vy < 0 && b.y < closest && !b.hold && !ghost()) {
          closest = b.y;
          aim = b.x + Math.max(3, D.err - level * 2) * Math.sin(time * 4);
        }
      }
      const step = (178 + level * 15) * D.cpu * dt;
      cpu = clamp(cpu + Math.max(-step, Math.min(step, aim - cpu)), cpuRadius());
      if (delay <= 0) for (let i = balls.length - 1; i >= 0 && delay <= 0; i--) update(balls[i], dt);
    }
    draw();
    frame = requestAnimationFrame(tick);
  }
  function drag(e: PointerEvent) {
    e.preventDefault();
    if (isPaused() && (e.type === "pointerdown" || e.type === "pointermove")) return;
    if (e.type === "pointerdown") {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
    }
    if (e.type === "pointermove" && e.pointerType === "mouse" && pointer === -1) pointer = e.pointerId;
    if (pointer !== e.pointerId) return;
    if (e.type === "pointerup" || e.type === "pointercancel") pointer = -1;
    else target = clamp((e.offsetX - left) / scale, radius);
  }
  function key(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    if (!isPaused()) e.preventDefault();
    if (e.type === "keydown") {
      if (!isPaused()) keys.add(e.key);
    }
    else keys.delete(e.key);
  }
  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, drag);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
  }
  for (const event of events) canvas.addEventListener(event, drag);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  serve(1);
  delay = 1.15;
  fx.banner("READY", C.warn);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
