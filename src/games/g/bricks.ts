import { C, Combo, Fx, backdrop, hud, powerOrb, powerRow, reducedMotion, text } from "../kit";
import type { ActivePower } from "../kit";
import type { GameMeta, StartGame } from "../types";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Clear each wall to move on to a tougher one." },
    { id: "descent", name: "Endless Descent", desc: "New rows keep creeping down. Don't let them reach you." },
    { id: "speed", name: "Speed Run", desc: "Clear 5 walls as fast as you can. Faster means more points." },
  ],
  howTo: ["Drag to move the paddle and bounce the ball.", "Break every brick. Bombs blast their neighbors.", "Catch falling power-ups, dodge the red ones."],
  keys: ["← → move, Space launches", "Move the mouse, click to launch"],
};

const CFG = {
  easy: { lives: 5, speed: 420, pw: 1.05, drop: 0.65, dropChance: 0.42, hpCap: 2, hpAdd: 0, creep: 13 },
  normal: { lives: 3, speed: 470, pw: 0.9, drop: 1, dropChance: 0.28, hpCap: 3, hpAdd: 0, creep: 8.5 },
  hard: { lives: 2, speed: 640, pw: 0.62, drop: 1.55, dropChance: 0.14, hpCap: 3, hpAdd: 1, creep: 6 },
};

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, haptic, isPaused, random, skin }) => {
  const cfg = CFG[difficulty];
  // world is 360x600; world y=40 (top wall) sits just under the shared HUD + power row
  const HUD_BOTTOM = 94;
  const scale = Math.min(w / 360, (h - HUD_BOTTOM - 4) / 560);
  const left = (w - 360 * scale) / 2;
  const top = HUD_BOTTOM + (h - HUD_BOTTOM - 4 - 560 * scale) / 2 - 40 * scale;
  const controls = new AbortController();
  const fx = new Fx();
  const cb = new Combo(1.65, 8, 5);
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
  let won = false;
  let outro = 0;
  let score = 0;
  let elapsed = 0;

  function gradient(y: number, height: number, a: string, b: string) {
    const fill = c.createLinearGradient(0, y, 0, y + height);
    fill.addColorStop(0, a);
    fill.addColorStop(1, b);
    return fill;
  }

  function disc(x: number, y: number, r: number, color: string | CanvasGradient) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  function box(x: number, y: number, width: number, height: number, r: number, fill: string | CanvasGradient) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fill();
  }

  const mult = () => 1 + Math.min(4, Math.floor(cb.count / 3));

  function award(x: number, y: number, points: number, color: string, tag = "") {
    if (cb.fever > 0) points *= 2;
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

  function activate(item: typeof wide, x: number, y: number) {
    item.left = item.duration;
    fx.pickup(x, y, item.name, item.color);
    impact(4, item.color);
  }

  function comboHit(x: number, y: number) {
    if (cb.hit()) {
      fx.pickup(x, y, "Fever", "#ffbb42");
      impact(7, "#ffbb42");
    }
  }

  let paddle = 180;
  let target = 180;
  let width = 90 * cfg.pw;
  const maxLives = cfg.lives;
  let lives = maxLives;
  let level = 1;
  let rows = 0;
  let creep = cfg.creep;
  let launched = false;
  let heldLeft = false;
  let heldRight = false;
  const wide = power("Wide", "↔", "#75fbdb", 10);
  const multi = power("Multi", "×3", "#ffc458");
  const laser = power("Laser", "↑", "#ff79be", 7);
  const slow = power("Slow", "Ⅱ", "#b29aff", 8);
  const fireball = power("Fireball", "✹", "#ff9345", 7);
  const sticky = power("Sticky", "∪", "#c3ff64", 9);
  const split = power("Split", "⋔", "#94baff", 7);
  const shrink = power("Shrink", "!", "#ff354a", 6);
  const net = power("Safety Net", "≋", "#50e6ff");
  const powers = [wide, multi, laser, slow, fireball, sticky, split, shrink, net];
  let nextPower = Math.floor(random() * 9);
  let dropDelay = 5 * cfg.drop;
  let aimStart = 180;
  let caught = false;
  let cooldown = 0;
  let kick = 0;
  let remaining = 0;
  let clear = 0;
  let lastX = 180;
  const colors = ["#8191b0", "#4eeac6", "#9583ff", "#ff6389"];
  const fills = colors.map(color => gradient(-10, 22, color, color + "94"));
  const bat = skin === 1 ? gradient(540, 14, "#f7fbff", "#8ea6c0") : skin === 2 ? gradient(540, 14, "#fff4c4", "#e09a1e") : gradient(540, 14, "#c4fbff", "#29b2f5");
  const bricks: { x: number; y: number; hp: number; hit: number; bomb: boolean }[] = [];
  const drops: { x: number; y: number; kind: number }[] = [];
  const beams: { x: number; y: number }[] = [];
  type Ball = { x: number; y: number; vx: number; vy: number; held: boolean; trail: number[] };
  const balls: Ball[] = [];

  function rack() {
    bricks.length = 0;
    remaining = 0;
    const pattern = (level - 1) % 4;
    for (let row = 0; row < 6 + Math.min(2, level - 1); row++) {
      for (let col = 0; col < 8; col++) {
        const edge = Math.min(col, 7 - col);
        if (pattern === 1 && Math.abs(row - 3) > edge + 1) continue;
        if (pattern === 2 && (edge + row) % 4 === 1) continue;
        if (pattern === 3 && edge === 2 && row % 3 !== 0) continue;
        const steel = level > 1 && row === 3 && edge === (pattern === 3 ? 2 : 1);
        const base = 1 + +(row < 3) + +(row < 1 && edge > 0) + +(level > 3 && row % 3 === 1);
        const hp = steel ? 0 : Math.min(cfg.hpCap, base + cfg.hpAdd);
        if (hp) remaining++;
        const bomb = !steel && ((row === 4 && col === 2) || (row === 3 && col === 3) || (row === 1 && col === 6));
        bricks.push({ x: 26 + col * 44, y: 70 + row * 25, hp: bomb ? 1 : hp, hit: 0, bomb });
      }
    }
  }

  /** Endless Descent: a fresh random row at height y. */
  function addRow(y: number) {
    for (let col = 0; col < 8; col++) {
      if (random() < 0.12) continue;
      const base = 1 + +(random() < 0.3 + level * 0.05) + +(random() < 0.08 * level);
      const bomb = random() < 0.06;
      bricks.push({ x: 26 + col * 44, y, hp: bomb ? 1 : Math.min(cfg.hpCap, base + cfg.hpAdd), hit: 0, bomb });
      remaining++;
    }
  }

  if (mode === "descent") for (let k = 0; k < 5; k++) addRow(70 + k * 25);
  else rack();

  function move(position: number) {
    target = Math.min(360 - width / 2, Math.max(width / 2, position));
  }

  function aim(b: Ball, angle: number) {
    const speed = Math.min(cfg.speed * 1.63, cfg.speed + (level - 1) * 28);
    b.vx = speed * Math.sin(angle);
    b.vy = -speed * Math.cos(angle);
  }

  function addBall(x: number, y: number, angle: number) {
    const b = { x, y, vx: 0, vy: 0, held: false, trail: [] };
    aim(b, angle);
    balls.push(b);
  }

  function aimAngle() {
    return Math.max(-1.1, Math.min(1.1, (paddle - aimStart) / 75));
  }

  function release() {
    for (const b of balls) if (b.held) {
      b.held = false;
      aim(b, aimAngle());
    }
    caught = false;
  }

  function launch() {
    if (caught) { release(); return; }
    if (launched || clear > 0 || end || ready > 0) return;
    launched = true;
    paddle = target;
    addBall(paddle, 533, paddle > 180 ? -0.35 : 0.35);
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) return;
    if (!e.isPrimary || e.type === "pointercancel") return;
    if (e.type === "pointerdown") canvas.setPointerCapture(e.pointerId);
    if (e.type === "pointermove" && !e.buttons && e.pointerType !== "mouse") return;
    move((e.offsetX - left) / scale);
    // Sticky ball: drag aims, release fires. A down-press must not launch it.
    if (e.type === "pointerup") {
      if (caught) release();
    } else if (e.type === "pointerdown" && !caught) launch();
  }

  function key(e: KeyboardEvent) {
    if (isPaused() && e.type === "keydown") return;
    const down = e.type === "keydown";
    if (e.code === "ArrowLeft") heldLeft = down;
    else if (e.code === "ArrowRight") heldRight = down;
    else if (e.code === "Space") {
      if (down && !e.repeat) launch();
    } else return;
    if (!isPaused()) e.preventDefault();
  }

  function drop(px: number, py: number) {
    drops.push({ x: px, y: py, kind: nextPower });
    nextPower = (nextPower + 1) % powers.length;
    dropDelay = (14 + random() * 5) * cfg.drop;
  }

  function damage(i: number, destroy = false) {
    const brick = bricks[i];
    const tint = brick.bomb ? "#ffa740" : colors[brick.hp];
    brick.hit = 0.13;
    if (!brick.hp) return;
    fx.burst(brick.x, brick.y, tint, brick.hp === 1 ? 15 : 6, 155);
    if (!destroy && --brick.hp > 0) return;
    bricks.splice(i, 1);
    remaining--;
    comboHit(brick.x, brick.y);
    award(brick.x, brick.y, 10 * mult(), tint);
    if (remaining && dropDelay < 11 * cfg.drop && random() < cfg.dropChance) drop(brick.x, brick.y);
    if (brick.bomb) {
      fx.ring(brick.x, brick.y, tint, 76);
      fx.burst(brick.x, brick.y, tint, 30, 200);
      impact(6, tint);
      for (;;) {
        const j = bricks.findIndex(b => b.hp && Math.abs(b.x - brick.x) <= 44 && Math.abs(b.y - brick.y) <= 25);
        if (j < 0) break;
        damage(j, true);
      }
    }
  }

  function reset() {
    drops.length = beams.length = balls.length = 0;
    for (const item of powers) item.left = 0;
    cb.reset();
    caught = false;
    dropDelay = Math.min(dropDelay, 5 * cfg.drop);
    launched = false;
  }

  function bonuses(dt: number) {
    if ((dropDelay -= dt) <= 0) drop(28 + random() * 304, 150);
    if (!sticky.left && caught) release();
    if (laser.left && (cooldown -= dt) <= 0) {
      cooldown = 0.4;
      beams.push({ x: paddle - width / 2 + 6, y: 533 }, { x: paddle + width / 2 - 6, y: 533 });
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      const beam = beams[i];
      const prev = beam.y;
      beam.y -= dt * 595;
      if (beam.y < 35) { beams.splice(i, 1); continue; }
      for (let j = bricks.length - 1; j >= 0; j--) {
        const b = bricks[j];
        if (Math.abs(b.x - beam.x) <= 22 && beam.y <= b.y + 10 && prev >= b.y - 10) {
          damage(j);
          beams.splice(i, 1);
          break;
        }
      }
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += 158 * dt;
      if (Math.abs(d.y - 545) < 14 && Math.abs(d.x - paddle) <= width / 2 + 12) {
        const item = powers[d.kind];
        activate(item, d.x, d.y);
        if (item === multi) {
          const b = balls[0];
          if (balls.length < 6) addBall(b.x, b.y, -0.6);
          if (balls.length < 6) addBall(b.x, b.y, 0.6);
        }
        if (item === net) net.left = 1;
        if (item === shrink) wide.left = 0;
        else {
          if (item === wide) shrink.left = 0;
          award(paddle, 520, 25, item.color);
        }
        drops.splice(i, 1);
      } else if (d.y > 616) drops.splice(i, 1);
    }
  }

  function advance(b: Ball, dt: number) {
    if (b.held) { b.x = paddle; return; }
    const oldY = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < 7 || b.x > 353) {
      b.x = Math.min(353, Math.max(7, b.x));
      b.vx *= -1;
    }
    if (b.y < 47) {
      b.y = 47;
      b.vy = Math.abs(b.vy);
    }
    if (b.vy > 0 && oldY <= 533 && b.y >= 533 && Math.abs(b.x - paddle) <= width / 2 + 5) {
      b.y = 533;
      const angle = (b.x - paddle) / (width / 2 + 5) * 1.12;
      aim(b, Math.abs(angle) < 0.08 ? (b.vx > 0 ? 0.08 : -0.08) : angle);
      if (sticky.left) {
        if (!caught) aimStart = paddle;
        b.held = caught = true;
        b.x = paddle;
      }
      kick = 1;
      fx.burst(b.x, 540, "#9dfcff", 7, 150);
    }
    if (net.left && b.vy > 0 && b.y >= 558) {
      net.left = 0;
      b.y = 558;
      b.vy = -Math.abs(b.vy);
      fx.burst(b.x, 565, net.color, 24, 170);
      fx.ring(b.x, 565, net.color, 52);
      impact(4, net.color);
    }
    if (b.y > 580) return;
    for (let j = 0; j < bricks.length; j++) {
      const brick = bricks[j];
      const dx = b.x - brick.x;
      const dy = b.y - brick.y;
      if (Math.abs(dx) >= 27 || Math.abs(dy) >= 17) continue;
      if (split.left && brick.hp && balls.length < 6) {
        addBall(b.x, b.y, (b.vx > 0 ? -1 : 1) * (0.35 + random() * 0.55));
        fx.ring(b.x, b.y, split.color, 26);
      }
      if (fireball.left && brick.hp) {
        damage(j, true);
        fx.burst(b.x, b.y, fireball.color, 8, 150);
        break;
      }
      if (Math.abs(oldY - brick.y) >= 17 || Math.abs(dy) + 10 >= Math.abs(dx)) {
        b.y = brick.y + Math.sign(dy) * 17;
        b.vy = Math.sign(dy) * Math.abs(b.vy);
      } else {
        b.x = brick.x + Math.sign(dx) * 27;
        b.vx = Math.sign(dx) * Math.abs(b.vx);
      }
      damage(j);
      break;
    }
  }

  const clock = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

  function update(dt: number) {
    if (clear > 0) {
      clear -= dt;
      if (clear <= 0) {
        level++;
        rack();
        fx.banner("LEVEL " + level, theme.a);
      }
      return;
    }
    elapsed += dt;
    kick = Math.max(0, kick - dt * 7);
    for (const b of bricks) b.hit = Math.max(0, b.hit - dt);
    width += ((shrink.left ? 55 : wide.left ? 137 : 90) * cfg.pw - width) * (1 - Math.exp(-dt * 12));
    move(target + (+heldRight - +heldLeft) * dt * 390);
    paddle += (target - paddle) * (1 - Math.exp(-dt * 30));
    paddle = Math.max(width / 2, Math.min(360 - width / 2, paddle));
    if (mode === "descent" && (creep -= dt) <= 0) {
      creep = cfg.creep;
      for (const b of bricks) b.y += 25;
      addRow(70);
      rows++;
      fx.shake(3);
      if (rows % 6 === 0) {
        level++;
        fx.banner("LEVEL " + level, theme.a);
      }
      if (bricks.some(b => b.y >= 505)) return "The wall closed in!";
    }
    if (!launched) return;
    bonuses(dt);
    const steps = Math.ceil(dt * 145);
    for (let i = balls.length - 1; i >= 0 && remaining; i--) {
      const b = balls[i];
      b.trail.push(b.x, b.y);
      if (b.trail.length > 16) b.trail.splice(0, 2);
      if (fireball.left && !b.held && Math.random() < dt * 36) {
        fx.burst(b.x, b.y, fireball.color, 1, 60);
      }
      for (let step = 0; step < steps && remaining; step++) advance(b, dt * (slow.left ? 0.68 : 1) / steps);
      if (b.y > 607) {
        lastX = b.x;
        balls.splice(i, 1);
      }
    }
    if (!remaining) {
      if (mode === "descent") {
        for (let k = 0; k < 3; k++) addRow(70 + k * 25);
        creep = cfg.creep;
        fx.banner("NEW ROWS", theme.a);
        award(180, 350, 100, wide.color, "Clear!");
        return;
      }
      if (mode === "speed" && level >= 5) {
        won = true;
        const bonus = Math.max(0, Math.round((240 - elapsed) * 25));
        if (bonus) setScore(score += bonus);
        return "Cleared in " + clock(elapsed);
      }
      reset();
      clear = 1.15;
      impact(7);
      award(180, 350, level * 100, wide.color, "Clear!");
      fx.burst(180, 230, multi.color, 40, 220);
    } else if (!balls.length) {
      reset();
      impact(5);
      fx.burst(lastX, 586, "#ff6c92", 24, 170);
      if (--lives === 0) return "Out of lives!";
    }
  }

  function draw() {
    c.fillStyle = "#ffffff22";
    c.fillRect(0, 39, 360, 2);
    for (const b of bricks) {
      c.save();
      c.translate(b.x, b.y);
      c.scale(1 - b.hit * 0.6, 1 + b.hit);
      box(-20, -10, 40, 20, 5, b.bomb ? "#ff9043" : fills[b.hp]);
      box(-17, -9, 34, 3, 2, "#ffffff55");
      if (!b.hp) {
        box(-14, -3, 28, 6, 3, "#29344b");
        disc(-10, 0, 2, "#deeaff");
        disc(10, 0, 2, "#deeaff");
      } else if (b.bomb) {
        disc(0, 1, 7, "#541932");
        text(c, "✹", 0, 1, 13, "#fff1a0");
        disc(6, -6, 2, "#fff");
      } else if (b.hp > 1) {
        for (let j = 0; j < b.hp; j++) disc((j - (b.hp - 1) / 2) * 7, 1, 2, "#28173896");
      }
      if (b.hit > 0) {
        c.globalAlpha = b.hit * 6;
        box(-20, -10, 40, 20, 5, "#ffffff");
      }
      c.restore();
    }
    for (const d of drops) {
      const item = powers[d.kind];
      powerOrb(c, d.x, d.y, 13, item.icon, item.color, time);
      if (item === shrink) text(c, "AVOID", d.x, d.y - 24, 10, C.bad);
    }
    if (net.left) {
      box(0, 560, 360, 10, 4, "#50e6ff45");
      box(0, 564, 360, 2, 1, net.color);
    }
    for (const beam of beams) box(beam.x - 2, beam.y, 4, 16, 2, "#ff7597");
    if (!end) {
      const half = width / 2 + kick * 4;
      box(paddle - half, 540 + kick * 3, half * 2, 14 - kick * 3, 7, bat);
      box(paddle - 17, 544 + kick * 3, 34, 4, 2, skin === 2 ? "#fff1b8" : "#ffffffa8");
      if (skin === 2) {
        const mark = time * 8 | 0;
        if (mark !== spark) { spark = mark; fx.burst(paddle, 546, "#fff6c8", 3, 40); }
      }
      if (shrink.left || sticky.left || wide.left) {
        box(paddle - half, 540, half * 2, 5, 3, shrink.left ? shrink.color : sticky.left ? sticky.color : wide.color);
      }
      if (caught) {
        for (let i = 1; i < 9; i++) disc(paddle + Math.sin(aimAngle()) * i * 11, 533 - Math.cos(aimAngle()) * i * 11, 2, sticky.color);
        text(c, "Drag to aim · Tap to fire", 180, 470, 14, sticky.color);
      }
      if (laser.left) {
        box(paddle - half + 3, 535, 6, 15, 3, laser.color);
        box(paddle + half - 9, 535, 6, 15, 3, laser.color);
      }
      if (!launched && clear <= 0) {
        disc(paddle, 533, 7, "white");
        if (ready <= 0) text(c, "Tap to launch", 180, 480, 18, C.ink);
      }
    }
    for (const b of balls) {
      const tint = fireball.left ? fireball.color : split.left ? split.color : slow.left ? slow.color : "#85dfff";
      for (let i = 0; i < b.trail.length; i += 2) {
        c.globalAlpha = (i + 2) / 28;
        disc(b.trail[i], b.trail[i + 1], 2 + i * 0.3, tint);
      }
      c.globalAlpha = 1;
      disc(b.x, b.y, 10, tint + "80");
      if (fireball.left) disc(b.x, b.y, 8, "#ffe36b");
      if (split.left) {
        disc(b.x - 10, b.y, 3, split.color);
        disc(b.x + 10, b.y, 3, split.color);
      }
      disc(b.x, b.y, 7, "#ffffff");
    }
  }

  function drawHud() {
    hud(c, w, theme, {
      left: mode === "speed" ? "Level " + level + "/5" : "Level " + level,
      center: mode === "speed" ? clock(elapsed) : mode === "descent" ? "Drop in " + Math.ceil(creep) + "s" : remaining + " bricks",
      lives: { n: lives, max: maxLives },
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
      if (ready <= 0) launch();
    } else if (dt > 0) {
      end = update(dt) ?? "";
      if (end) {
        if (won) {
          fx.banner("CLEARED!", C.good, end);
          fx.flash(C.good);
          fx.burst(180, 300, C.good, 40, 240);
          fx.burst(180, 300, theme.a, 40, 240);
        } else {
          impact(9);
          fx.burst(paddle, 546, "#74eaff", 40, 200);
        }
      }
    }
    fx.danger = lives === 1 && maxLives > 1 && !end ? 1 : 0;
    backdrop(c, w, h, time, theme, { level, pulse: cb.fever > 0 ? 1 : 0 });
    if (cb.fever > 0) {
      c.globalAlpha = reduced ? 0.06 : 0.09;
      c.fillStyle = "#ff426b";
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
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
