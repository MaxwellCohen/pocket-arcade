import { C, Combo, Fx, backdrop, hud, powerOrb, powerRow, reducedMotion, ship, text } from "../kit";
import type { ActivePower } from "../kit";
import type { GameMeta, StartGame } from "../types";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Dodge the rocks and survive as long as you can." },
    { id: "onehit", name: "One Hit", desc: "No shields, one life, double score." },
    { id: "stars", name: "Star Hunt", desc: "Grab as many stars as you can in the time limit." },
  ],
  howTo: ["Drag to steer your ship. Grab orbs for power-ups.", "Skim close to rocks for bonus points.", "Fly through all 4 rings of a course for a jackpot."],
  keys: ["Arrow keys to fly", "Drag mouse to steer"],
};

const CFG = {
  easy: { lives: 4, speed: 0.6, spawn: 1.95, pickup: 0.6, slack: -10, grace: 2.8, time: 105 },
  normal: { lives: 3, speed: 0.78, spawn: 1.48, pickup: 0.95, slack: -6, grace: 2.2, time: 90 },
  hard: { lives: 2, speed: 1.02, spawn: 1.05, pickup: 1.35, slack: -1, grace: 1.5, time: 75 },
};

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, haptic, isPaused, random, skin }) => {
  const cfg = CFG[difficulty];
  const maxLives = mode === "onehit" ? 1 : cfg.lives;
  const HUD_BOTTOM = 96;
  const scale = Math.min(w / 360, (h - HUD_BOTTOM) / 600);
  const left = (w - 360 * scale) / 2;
  const top = HUD_BOTTOM + Math.max(0, (h - HUD_BOTTOM - 600 * scale) / 2);
  const minY = 48;
  const controls = new AbortController();
  const fx = new Fx();
  const cb = new Combo(4, 8, 5);
  const reduced = reducedMotion();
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
  let ready = 1.1;
  let went = false;

  function power(name: string, icon: string, color: string, duration = 0) {
    return { name, icon, color, duration, left: 0 };
  }

  let time = 0;
  let spark = -1;
  let end = "";
  let outro = 0;
  let score = 0;
  let lives = maxLives;
  let timeLeft = cfg.time;
  let starsGot = 0;

  function disc(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  function box(x: number, y: number, width: number, height: number, r: number, fill: string) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fill();
  }

  const mult = () => 1 + Math.min(4, Math.floor(cb.count / 3));
  const scoreMul = () => (cb.fever > 0 ? 2 : 1) * (twice.left ? 2 : 1) * (mode === "onehit" ? 2 : 1);

  function award(x: number, y: number, points: number, color: string, tag = "") {
    points *= scoreMul();
    if (points) setScore(score += points);
    if (points) buzz("tap");
    fx.popup(Math.max(55, Math.min(305, x)), Math.max(110, y), tag + (points ? " +" + points : ""), color);
  }

  function impact(strength: number, color = "#fff") {
    buzz(strength >= 9 ? "big" : strength >= 6 ? "hit" : "tap");
    fx.shake(strength);
    if (strength >= 4) {
      fx.flash(color);
      fx.hitStop(strength >= 7 ? 0.075 : 0.05);
    }
    if (strength >= 7) {
      fx.slowMo(0.32);
      fx.punch(0.03);
    }
  }

  function activate(item: typeof star, x: number, y: number) {
    item.left = item.duration;
    if (item === star) {
      fx.ring(x, y, item.color, 40);
      fx.burst(x, y, item.color, 10, 160);
      return;
    }
    fx.pickup(x, y, item.name, item.color);
    impact(4, item.color);
  }

  function comboHit(x: number, y: number) {
    if (cb.hit()) {
      fx.pickup(x, y, "Fever", "#ffbb42");
      impact(7, "#ffbb42");
    }
  }

  let x = 180;
  const keys = new Set<string>();
  let drag: { x: number; y: number } | undefined;

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      if (e.type === "pointerup" || e.type === "pointercancel") drag = undefined;
      return;
    }
    if (!e.isPrimary) return;
    if (e.type === "pointerdown") {
      canvas.setPointerCapture(e.pointerId);
      drag = { x: e.offsetX, y: e.offsetY };
    }
    if (drag && e.type !== "pointercancel") {
      targetX += (e.offsetX - drag.x) / scale;
      targetY += (e.offsetY - drag.y) / scale;
      clamp();
      drag = { x: e.offsetX, y: e.offsetY };
    }
    if (e.type === "pointerup" || e.type === "pointercancel") drag = undefined;
  }

  function key(e: KeyboardEvent) {
    if (isPaused() && e.type === "keydown") return;
    if (!e.code.startsWith("Arrow") && e.code !== "Space") return;
    if (!isPaused()) e.preventDefault();
    if (e.type === "keydown") keys.add(e.code);
    else keys.delete(e.code);
  }

  let y = 495;
  let targetX = x;
  let targetY = y;
  let wave = 1;
  let travel = 0;
  let elapsed = 0;
  let spawn = 0;
  let pickup = 1.5;
  let pickupCount = 0;
  const shield = power("Shield", "S", "#7cfcff", 7);
  const slow = power("Slow", "Ⅱ", "#cc94ff", 5);
  const laser = power("Laser", "↯", "#ff638a", 6);
  const mini = power("Mini-ship", "▾", "#adff81", 6);
  const phase = power("Phase", "◎", "#839fff", 3);
  const nova = power("Nova Bomb", "✹", "#ff974a");
  const twice = power("Score ×2", "×2", "#ff84e0", 8);
  const star = power("Star", "★", "#ffe070");
  const powers = [star, laser, mini, phase, nova, twice, shield, slow];
  const pool = powers.filter(p => p !== star && !(mode === "onehit" && p === shield));
  let nextPower = Math.floor(random() * pool.length);
  let zap = 0;
  let beamX = 0;
  let beamY = 0;
  let dangerClose = false;
  const echoes = Array.from({ length: 8 }, () => ({ x: 0, y: 0, life: 0 }));
  let echoIndex = 0;
  let echoDelay = 0;
  let exhaust = 0;
  const stars = Array.from({ length: 95 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() }));
  const rocks: { x: number; y: number; vx: number; vy: number; r: number; angle: number; spin: number; near: boolean; passed: boolean }[] = [];
  const fragments: { x: number; y: number; vx: number; r: number; life: number }[] = [];
  const craters = [[-0.28, -0.26, 0.28], [0.4, 0.22, 0.2], [-0.3, 0.46, 0.13]];
  // Ring courses: four gates on a winding path. `hits` counts the gates made in this course.
  const RINGS = 4;
  const rings: { x: number; y: number; n: number; state: number }[] = [];
  let nextRings = 7, hits = 0;
  const pickups: { x: number; y: number; kind: number }[] = [];
  const stone = c.createRadialGradient(-0.35, -0.45, 0.05, 0, 0, 1.1);
  stone.addColorStop(0, "#e2dcff");
  stone.addColorStop(0.45, "#9186cf");
  stone.addColorStop(1, "#40376f");

  function clamp() {
    targetX = Math.max(16, Math.min(344, targetX));
    targetY = Math.max(minY, Math.min(568, targetY));
  }

  function bonus(px: number, py: number, points: number, tag: string, tint: string) {
    comboHit(px, py);
    award(px, py, points * mult(), tint, tag);
    fx.burst(px, py, tint, 14, 155);
  }

  function rock(px: number, py: number, r: number, speed: number) {
    rocks.push({ x: px, y: py, r, vx: (random() - 0.5) * 96, vy: speed,
      angle: Math.random() * 6, spin: Math.random() * 3 - 1.5, near: false, passed: false });
  }

  function breakRock(i: number, split: boolean) {
    const a = rocks.splice(i, 1)[0];
    fx.burst(a.x, a.y, "#ffbb8e", 16, 155);
    fx.ring(a.x, a.y, "#ffbb8e", a.r * 1.6);
    for (let side = -1; side <= 1; side += 2) {
      if (split && a.r >= 16) {
        rock(a.x + side * a.r * 0.48, a.y, a.r * 0.48, a.vy * 0.86);
        rocks[rocks.length - 1].vx = side * 85;
      } else if (fragments.length < 20) {
        fragments.push({ x: a.x, y: a.y, vx: side * 145, r: a.r * 0.44, life: 0.36 });
      }
    }
  }

  function update(dt: number) {
    dangerClose = false;
    for (const echo of echoes) echo.life -= dt;
    if (phase.left && !reduced && (echoDelay -= dt) <= 0) {
      const echo = echoes[echoIndex++ % echoes.length];
      echo.x = x; echo.y = y; echo.life = 0.24;
      echoDelay = 0.032;
    }
    zap -= dt;
    if (laser.left && zap <= 0 && rocks.length) {
      let nearest = -1;
      let distance = Infinity;
      for (let i = 0; i < rocks.length; i++) {
        const a = rocks[i];
        const d = Math.hypot(a.x - x, a.y - y) - a.r;
        if (d < distance && a.y > 35 && a.y < y + a.r) {
          distance = d;
          nearest = i;
        }
      }
      if (nearest >= 0) {
        beamX = rocks[nearest].x;
        beamY = rocks[nearest].y;
        zap = 0.34;
        breakRock(nearest, true);
        award(beamX, beamY, 15, laser.color);
      }
    }
    targetX += 305 * dt * (+keys.has("ArrowRight") - +keys.has("ArrowLeft"));
    targetY += 305 * dt * (+keys.has("ArrowDown") - +keys.has("ArrowUp"));
    clamp();
    const before = Math.floor(elapsed * 10);
    elapsed += dt;
    if (mode === "stars") {
      if ((timeLeft -= dt) <= 0) return "Time’s up!";
    } else if (Math.floor(elapsed * 10) > before) setScore(score += scoreMul());
    if (elapsed >= wave * 15) {
      wave++;
      fx.banner("WAVE " + wave, theme.a);
      award(180, 370, 50, star.color, "Wave clear");
    }
    const world = dt * (slow.left ? 0.48 : 1);
    const hardness = Math.min(1, (wave - 1) * 0.12 + elapsed / 420);
    if ((spawn -= world) <= 0) {
      const r = 12 + random() * 20;
      rock(r + random() * (360 - 2 * r), -r, r, (125 + random() * 68 + hardness * 155) * cfg.speed);
      spawn += (0.65 - hardness * 0.44) * cfg.spawn;
    }
    if ((pickup -= world) <= 0) {
      pickupCount++;
      const hunt = mode === "stars";
      const special = hunt ? pickupCount % 5 === 4 : pickupCount % 3 === 2;
      const kind = special ? powers.indexOf(pool[nextPower++ % pool.length]) : 0;
      pickups.push({ x: 25 + random() * 310, y: -15, kind });
      pickup += (hunt ? 0.95 : 2.35) * (special || !hunt ? cfg.pickup : 1);
    }
    if (!rings.length && (nextRings -= world) <= 0) {
      let px = 70 + random() * 220;
      hits = 0;
      for (let n = 0; n < RINGS; n++) {
        rings.push({ x: px, y: -30 - n * 105, n, state: 0 });
        const step = (45 + random() * 45) * (random() < 0.5 ? -1 : 1);
        px += px + step < 40 || px + step > 320 ? -step : step;
      }
      nextRings = 9 + random() * 5;
    }
    const steps = Math.max(1, Math.ceil(dt * 120));
    for (let step = 0; step < steps; step++) {
      const f = world / steps;
      const dx = targetX - x;
      const dy = targetY - y;
      const ease = Math.min(1 - Math.exp(-28 * dt / steps), dt * 1190 / (steps * Math.max(1, Math.hypot(dx, dy))));
      x += dx * ease;
      y += dy * ease;
      for (let i = rings.length - 1; i >= 0; i--) {
        const p = rings[i];
        p.y += f * 148;
        if (!p.state && p.y >= y) {
          p.state = Math.abs(p.x - x) < 30 && p.y < y + 60 ? 1 : 2;
          if (p.state === 1) {
            hits++;
            fx.ring(p.x, p.y, C.info, 48);
            bonus(x, y - 24, 10, hits + "/" + RINGS, C.info);
            if (hits === RINGS) {
              award(x, y - 60, 120, C.gold, "PERFECT COURSE!");
              fx.burst(x, y, C.gold, 34, 230);
              impact(6, C.gold);
            }
          }
        }
        if (p.y > 625) rings.splice(i, 1);
      }
      for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        p.y += f * 148;
        if (Math.hypot(p.x - x, p.y - y) < 26) {
          const item = powers[p.kind];
          activate(item, x, y);
          if (item === star) starsGot++;
          bonus(x, y - 20, item === star && mode === "stars" ? 100 : 25, "", item.color);
          if (item === nova) {
            fx.ring(x, y, nova.color, 175);
            let cleared = 0;
            for (let j = rocks.length - 1; j >= 0; j--) {
              const a = rocks[j];
              if (Math.hypot(a.x - x, a.y - y) > 175 + a.r) continue;
              breakRock(j, false);
              cleared++;
            }
            if (cleared) award(x, y - 50, cleared * 30, nova.color);
            impact(7, nova.color);
          }
          pickups.splice(i, 1);
        } else if (p.y > 618) pickups.splice(i, 1);
      }
      for (let i = rocks.length - 1; i >= 0; i--) {
        const a = rocks[i];
        a.x += a.vx * f;
        a.y += a.vy * f;
        a.angle += a.spin * f;
        if (a.x < a.r || a.x > 360 - a.r) a.vx = a.x < a.r ? Math.abs(a.vx) : -Math.abs(a.vx);
        const gap = Math.hypot(a.x - x, a.y - y) - a.r - (mini.left ? 5 : 9);
        if (gap < 36 && !shield.left && !phase.left) dangerClose = true;
        if (!phase.left && gap < (shield.left ? 13 : cfg.slack)) {
          if (!shield.left) {
            if (--lives <= 0) return "Impact!";
            breakRock(i, false);
            impact(6, "#ff547e");
            cb.reset();
            shield.left = cfg.grace;
            continue;
          }
          breakRock(i, false);
          bonus(a.x, a.y, 30, "Smash!", shield.color);
          impact(4, shield.color);
          continue;
        }
        if (gap < 12) a.near = true;
        if (!a.passed && a.near && gap > 13 && a.y > y) {
          a.passed = true;
          bonus(x, y - 20, 15, "Close!", star.color);
        }
        if (a.y > 600 + a.r) rocks.splice(i, 1);
      }
    }
  }

  function asteroid(px: number, py: number, radius: number, angle: number) {
    c.save();
    c.translate(px, py);
    c.scale(radius, radius);
    c.rotate(angle);
    c.beginPath();
    for (let i = 0; i < 12; i++) {
      const reach = i % 2 ? 1.06 : 0.91;
      c.lineTo(reach * Math.cos(i * Math.PI / 6), reach * Math.sin(i * Math.PI / 6));
    }
    c.closePath();
    // The outline turns with the rock; the light stays where it is.
    c.rotate(-angle);
    c.fillStyle = stone;
    c.fill();
    c.strokeStyle = "#c4bbff";
    c.lineWidth = 0.05;
    c.lineJoin = "round";
    c.stroke();
    c.rotate(angle);
    for (const [px, py, r] of craters) {
      disc(px, py, r, "#c4bbff66");
      disc(px, py - 0.04, r * 0.92, "#5a4f96");
    }
    c.restore();
  }

  function gate(p: typeof rings[number]) {
    c.save();
    c.globalAlpha = p.state === 2 ? 0.25 : 1;
    const color = p.state === 1 ? C.gold : hits < p.n && !p.state && rings.some(r => r.state === 2) ? C.muted : C.info;
    for (const [grow, wide, tint] of [[3, 9, color + "40"], [0, 5, color], [-1, 1.5, "#ffffffb0"]] as const) {
      c.beginPath();
      c.ellipse(p.x, p.y, 32 + grow, 13 + grow, 0, 0, Math.PI * 2);
      c.lineWidth = wide;
      c.strokeStyle = tint;
      c.stroke();
    }
    c.restore();
  }

  function draw() {
    for (const p of rings) gate(p);
    for (const f of fragments) asteroid(f.x, f.y, f.r * f.life * 2, f.vx * f.life * 0.1);
    for (const a of rocks) asteroid(a.x, a.y, a.r, a.angle);
    for (const p of pickups) {
      const item = powers[p.kind];
      powerOrb(c, p.x, p.y, p.kind ? 13 : 11, item.icon, item.color, time);
    }
    if (zap > 0.21) {
      c.save();
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = (zap - 0.21) * 6;
      c.beginPath();
      c.moveTo(x, y - 10);
      c.lineTo(beamX, beamY);
      c.lineWidth = 6;
      c.strokeStyle = "#ff427c88";
      c.stroke();
      c.lineWidth = 2;
      c.strokeStyle = "#fff";
      c.stroke();
      c.restore();
    }
    for (const echo of echoes) {
      if (echo.life <= 0) continue;
      c.globalAlpha = echo.life;
      c.fillStyle = phase.color;
      c.beginPath();
      c.moveTo(echo.x, echo.y - 18);
      c.lineTo(echo.x + 14, echo.y + 14);
      c.lineTo(echo.x - 14, echo.y + 14);
      c.fill();
    }
    c.globalAlpha = 1;
    if (!end) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.max(-0.45, Math.min(0.45, (targetX - x) / 90)));
      if (shield.left) {
        disc(0, 0, 23 + Math.sin(time * 7), "#64ffff38");
        c.strokeStyle = "#76fffc";
        c.lineWidth = 2;
        c.stroke();
      }
      if (phase.left) disc(0, 0, 22, "#839fff66");
      if (mini.left) c.scale(0.58, 0.58);
      if (laser.left) disc(0, -17, 5, laser.color);
      if (twice.left) text(c, "×2", 22, -8, 12, twice.color);
      ship(c, skin, 20 + 6 * Math.sin(time * 36), phase.left ? phase.color : mini.left ? mini.color : undefined);
      if (skin === 2) {
        const mark = time * 8 | 0;
        if (mark !== spark) { spark = mark; fx.burst(x, y + 16, "#fff6c8", 3, 42); }
      }
      c.restore();
    }
  }

  function drawHud() {
    const center = mode === "stars" ? "★ " + starsGot + "  ·  " + Math.ceil(timeLeft) + "s" : Math.floor(elapsed) + "s";
    hud(c, w, theme, {
      left: "Wave " + wave,
      center,
      ...(maxLives > 1
        ? { lives: { n: lives, max: maxLives } }
        : { right: cb.count >= 2 ? "×" + mult() * (cb.fever > 0 ? 2 : 1) : mode === "onehit" ? "Score ×2" : "" }),
    });
    const active: ActivePower[] = [];
    for (const item of powers) {
      if (item.duration && item.left > 0) active.push({ icon: item.icon, color: item.color, frac: item.left / item.duration });
    }
    if (cb.fever > 0) active.push({ icon: "✦", color: "#ffbb42", frac: cb.fever / 5 });
    if (active.length) powerRow(c, w / 2, 73, active);
  }

  function stop() {
    if (controls.signal.aborted) return;
    controls.abort();
    cancelAnimationFrame(frame);
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const dt = fx.step(real);
    for (const item of powers) if (item.duration && item.left) item.left = Math.max(0, item.left - dt);
    time += dt;
    cb.tick(dt);
    if (end) outro += dt;
    else if (ready > 0) {
      ready -= dt;
      if (ready < 0.55 && !went) {
        went = true;
        fx.banner("GO!", C.good);
      }
    } else if (dt > 0) {
      end = update(dt) ?? "";
      if (end) {
        impact(9);
        fx.burst(x, y, "#fff2b0", 40, 200);
        fx.burst(x, y, "#ff785b", 40, 200);
      }
    }
    fx.danger = dangerClose && !end ? 0.8 : 0;
    backdrop(c, w, h, time, theme, { level: wave, pulse: cb.fever > 0 ? 1 : 0, stars: false });
    if (cb.fever > 0) {
      c.globalAlpha = reduced ? 0.06 : 0.09;
      c.fillStyle = "#ff426b";
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    if (slow.left) {
      c.fillStyle = "#b970ff18";
      c.fillRect(0, 0, w, h);
    }
    const warp = phase.left && !reduced;
    travel += dt * (end ? 12 : ready > 0 ? 38 : warp ? 690 : slow.left ? 65 : 140 + Math.min(180, 22 * wave));
    for (const s of stars) {
      c.fillStyle = s.z > 0.7 ? "#b0c7f3" : "#615d95";
      c.fillRect(s.x * w, (s.y * h + travel * (0.2 + s.z)) % h, 1 + s.z, 1 + s.z ** 4 * (warp ? 64 : ready <= 0 ? 10 : 3));
    }
    for (let i = fragments.length - 1; i >= 0; i--) {
      const f = fragments[i];
      f.x += f.vx * dt;
      f.y += 65 * dt;
      if ((f.life -= dt) <= 0) fragments.splice(i, 1);
    }
    if (!end && (exhaust -= dt) <= 0) {
      fx.burst(x, y + (mini.left ? 14 : 23), phase.left ? phase.color : skin === 2 ? "#ffe7a8" : skin === 1 ? "#d7e8ff" : "#59e5ff", 1, 70);
      exhaust = 0.04;
    }
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    fx.camera(c, 180, 300);
    draw();
    fx.drawWorld(c);
    c.restore();
    drawHud();
    fx.drawOverlay(c, w, h);
    if (outro >= 0.85) {
      stop();
      gameOver(end);
    } else frame = requestAnimationFrame(tick);
  }

  const { signal } = controls;
  canvas.addEventListener("pointerdown", pointer, { signal });
  canvas.addEventListener("pointermove", pointer, { signal });
  canvas.addEventListener("pointerup", pointer, { signal });
  canvas.addEventListener("pointercancel", pointer, { signal });
  window.addEventListener("keydown", key, { signal });
  window.addEventListener("keyup", key, { signal });
  fx.banner("READY", theme.a);
  tick(last);
  return stop;
};

export default start;
