import type { StartGame } from "../types";

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 600);
  const left = (w - 360 * scale) / 2;
  const top = (h - 600 * scale) / 2;
  c.fillStyle = "#0d0f1a";
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(left, top);
  c.scale(scale, scale);
  c.beginPath();
  c.rect(0, 0, 360, 600);
  c.clip();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const controls = new AbortController();
  let frame = 0;
  let last = performance.now();
  let running = false;

  const sparks: { x: number; y: number; dx: number; dy: number; life: number; color: string }[] = [];
  const notices: { x: number; y: number; text: string; color: string; life: number }[] = [];
  let time = 0;
  let shake = 0;
  let flash = 0;
  let banner = 0;
  let end = "";
  let outro = 0;
  let score = 0;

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

  function label(text: string, x: number, y: number, size: number, color: string | CanvasGradient = "#f5faff") {
    c.fillStyle = color;
    c.font = "900 " + size + "px system-ui";
    c.fillText(text, x, y);
  }

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count && sparks.length < 180; i++) {
      const a = Math.random() * 6.28;
      const v = 40 + Math.random() * 155;
      sparks.push({ x, y, color, dx: Math.cos(a) * v, dy: Math.sin(a) * v, life: 0.2 + Math.random() * 0.42 });
    }
  }

  function award(x: number, y: number, points: number, color: string, tag = "") {
    if (points) setScore(score += points);
    const text = tag + (points ? " +" + points : "");
    notices.push({ x: Math.max(55, Math.min(305, x)), y: Math.max(86, y), text, color, life: 0.8 });
  }

  function impact(strength: number) {
    shake = strength;
    flash = strength * 0.032;
  }

  function effects(dt: number) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.dx * dt;
      p.y += p.dy * dt;
      p.dy += 180 * dt;
      p.life -= dt;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      c.globalAlpha = Math.min(1, p.life * 4);
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 3 + p.life * 5, 3);
    }
    for (let i = notices.length - 1; i >= 0; i--) {
      const n = notices[i];
      n.life -= dt;
      if (n.life <= 0) { notices.splice(i, 1); continue; }
      n.y -= dt * 52;
      c.globalAlpha = Math.min(1, n.life * 4);
      label(n.text, n.x, n.y + 2, 15, "#090b1b");
      label(n.text, n.x, n.y, 15, n.color);
    }
    c.globalAlpha = 1;
    if (flash > 0) {
      c.globalAlpha = flash;
      c.fillStyle = "white";
      c.fillRect(0, 0, 360, 600);
      c.globalAlpha = 1;
    }
    shake = Math.max(0, shake - dt * 32);
    flash = Math.max(0, flash - dt * 1.5);
  }

  let paddle = 180;
  let target = 180;
  let width = 90;
  let lives = 3;
  let level = 1;
  let launched = false;
  let heldLeft = false;
  let heldRight = false;
  let wide = 0;
  let slow = 0;
  let laser = 0;
  let cooldown = 0;
  let chain = 0;
  let combo = 0;
  let kick = 0;
  let remaining = 0;
  let clear = 0;
  let lastX = 180;
  const colors = ["#8191b0", "#4eeac6", "#9583ff", "#ff6389"];
  const fills = colors.map(color => gradient(-10, 22, color, color + "94"));
  const bat = gradient(540, 14, "#c4fbff", "#29b2f5");
  const items = ["Wide", "Multi", "Laser", "Slow"];
  const tints = ["#75fbdb", "#ffc458", "#ff7092", "#b29aff"];
  const bricks: { x: number; y: number; hp: number; hit: number }[] = [];
  const drops: { x: number; y: number; kind: number }[] = [];
  const beams: { x: number; y: number }[] = [];
  type Ball = { x: number; y: number; vx: number; vy: number; trail: number[] };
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
        const hp = steel ? 0 : Math.min(3, 1 + +(row < 3) + +(row < 1 && edge > 0) + +(level > 3 && row % 3 === 1));
        if (hp) remaining++;
        bricks.push({ x: 26 + col * 44, y: 70 + row * 25, hp, hit: 0 });
      }
    }
  }
  rack();

  function move(position: number) {
    target = Math.min(360 - width / 2, Math.max(width / 2, position));
  }

  function aim(b: Ball, angle: number) {
    const speed = Math.min(515, 315 + (level - 1) * 28);
    b.vx = speed * Math.sin(angle);
    b.vy = -speed * Math.cos(angle);
  }

  function addBall(x: number, y: number, angle: number) {
    const b = { x, y, vx: 0, vy: 0, trail: [] };
    aim(b, angle);
    balls.push(b);
  }

  function launch() {
    if (launched || clear > 0 || end) return;
    if (!running) banner = 0.85;
    running = launched = true;
    paddle = target;
    addBall(paddle, 533, paddle > 180 ? -0.35 : 0.35);
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || e.type === "pointercancel") return;
    if (e.type === "pointerdown") canvas.setPointerCapture(e.pointerId);
    if (e.type === "pointermove" && !e.buttons) return;
    move((e.offsetX - left) / scale);
    if (e.type === "pointerdown") launch();
  }

  function key(e: KeyboardEvent) {
    const down = e.type === "keydown";
    if (e.code === "ArrowLeft") heldLeft = down;
    else if (e.code === "ArrowRight") heldRight = down;
    else if (e.code === "Space") {
      if (down && !e.repeat) launch();
    } else return;
    e.preventDefault();
    if (down) running = true;
  }

  function damage(i: number) {
    const brick = bricks[i];
    const tint = colors[brick.hp];
    brick.hit = 0.13;
    if (!brick.hp) return;
    burst(brick.x, brick.y, tint, brick.hp === 1 ? 15 : 6);
    if (--brick.hp > 0) return;
    bricks.splice(i, 1);
    remaining--;
    combo = chain > 0 ? Math.min(5, combo + 1) : 1;
    chain = 1.65;
    award(brick.x, brick.y, 10 * combo, tint);
    if (remaining && Math.random() < 0.18) {
      drops.push({ x: brick.x, y: brick.y, kind: Math.floor(Math.random() * 4) });
    }
  }

  function reset() {
    drops.length = beams.length = balls.length = 0;
    wide = slow = laser = chain = 0;
    launched = false;
  }

  function bonuses(dt: number) {
    wide -= dt;
    slow -= dt;
    laser -= dt;
    if (laser > 0 && (cooldown -= dt) <= 0) {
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
        if (d.kind === 0) wide = 10;
        if (d.kind === 1) {
          const b = balls[0];
          if (balls.length < 5) {
            addBall(b.x, b.y, -0.6);
            addBall(b.x, b.y, 0.6);
          }
        }
        if (d.kind === 2) laser = 7;
        if (d.kind === 3) slow = 8;
        burst(d.x, d.y, tints[d.kind], 24);
        award(paddle, 520, 25, tints[d.kind], items[d.kind]);
        drops.splice(i, 1);
      } else if (d.y > 616) drops.splice(i, 1);
    }
  }

  function advance(b: Ball, dt: number) {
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
      kick = 1;
      burst(b.x, 540, "#9dfcff", 7);
    }
    if (b.y > 265) return;
    for (let j = 0; j < bricks.length; j++) {
      const brick = bricks[j];
      const dx = b.x - brick.x;
      const dy = b.y - brick.y;
      if (Math.abs(dx) >= 27 || Math.abs(dy) >= 17) continue;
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

  function update(dt: number) {
    if (clear > 0) {
      clear -= dt;
      if (clear <= 0) {
        level++;
        rack();
        banner = 1;
      }
      return;
    }
    chain -= dt;
    kick = Math.max(0, kick - dt * 7);
    for (const b of bricks) b.hit = Math.max(0, b.hit - dt);
    width += ((wide > 0 ? 137 : 90) - width) * (1 - Math.exp(-dt * 12));
    move(target + (+heldRight - +heldLeft) * dt * 390);
    paddle += (target - paddle) * (1 - Math.exp(-dt * 30));
    paddle = Math.max(width / 2, Math.min(360 - width / 2, paddle));
    if (!launched) return;
    bonuses(dt);
    const steps = Math.ceil(dt * 145);
    for (let i = balls.length - 1; i >= 0 && remaining; i--) {
      const b = balls[i];
      b.trail.push(b.x, b.y);
      if (b.trail.length > 16) b.trail.splice(0, 2);
      for (let step = 0; step < steps && remaining; step++) advance(b, dt * (slow > 0 ? 0.68 : 1) / steps);
      if (b.y > 607) {
        lastX = b.x;
        balls.splice(i, 1);
      }
    }
    if (!remaining) {
      reset();
      clear = 1.15;
      impact(6);
      award(180, 350, level * 100, tints[0], "Clear!");
      burst(180, 230, tints[1], 64);
    } else if (!balls.length) {
      reset();
      impact(5);
      burst(lastX, 586, "#ff6c92", 24);
      if (--lives === 0) return "Out of lives!";
    }
  }

  function draw() {
    for (const b of bricks) {
      c.save();
      c.translate(b.x, b.y);
      c.scale(1 - b.hit * 0.6, 1 + b.hit);
      box(-20, -10, 40, 20, 5, fills[b.hp]);
      box(-17, -9, 34, 3, 2, "#ffffff55");
      if (!b.hp) {
        box(-14, -3, 28, 6, 3, "#29344b");
        disc(-10, 0, 2, "#deeaff");
        disc(10, 0, 2, "#deeaff");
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
      box(d.x - 21, d.y - 10, 42, 20, 10, tints[d.kind]);
      label(items[d.kind], d.x, d.y, 12, "#121732");
    }
    for (const beam of beams) box(beam.x - 2, beam.y, 4, 16, 2, "#ff7597");
    if (!end) {
      const half = width / 2 + kick * 4;
      box(paddle - half, 540 + kick * 3, half * 2, 14 - kick * 3, 7, bat);
      box(paddle - 17, 544 + kick * 3, 34, 4, 2, "#ffffffa8");
      if (laser > 0) {
        box(paddle - half + 3, 535, 6, 15, 3, tints[2]);
        box(paddle + half - 9, 535, 6, 15, 3, tints[2]);
      }
      if (!launched && clear <= 0) {
        disc(paddle, 533, 7, "white");
        if (running) label("Tap to launch", 180, 383, 18);
      }
    }
    for (const b of balls) {
      for (let i = 0; i < b.trail.length; i += 2) {
        c.globalAlpha = (i + 2) / 28;
        disc(b.trail[i], b.trail[i + 1], 2 + i * 0.3, "#85dfff");
      }
      c.globalAlpha = 1;
      disc(b.x, b.y, 10, "#73f6ff40");
      disc(b.x, b.y, 7, "#ffffff");
    }
    if (!banner) label("Level " + level, 48, 20, 15);
    if (chain > 0 && combo > 1) label("×" + combo + " combo", 180, 20, 15, tints[1]);
    label("♥ ".repeat(lives), 310, 20, 18, "#ff7092");
    if (wide > 0) label("Wide " + Math.ceil(wide) + "s", 60, 580, 13, tints[0]);
    if (laser > 0) label("Laser " + Math.ceil(laser) + "s", 180, 580, 13, tints[2]);
    if (slow > 0) label("Slow " + Math.ceil(slow) + "s", 300, 580, 13, tints[3]);
  }

  const sky = gradient(0, 600, "#241943", "#0d0f1a");
  const ink = gradient(-22, 46, "#ffffff", "#78eaff");

  function overlay() {
    if (end) return;
    if (!running) {
      c.save();
      c.translate(180, 323 + Math.sin(time * 2.4) * 4);
      c.shadowColor = "#78eaff";
      c.shadowBlur = 13;
      label("WALL WRECKER", 0, 0, 34, ink);
      c.shadowBlur = 0;
      label("Drag the paddle  ·  Catch power-ups", 0, 35, 14, "#cad5ee");
      c.globalAlpha = 0.84 + Math.sin(time * 4) * 0.16;
      box(-77, 58, 154, 38, 19, "#78eaff");
      label("Tap to start", 0, 77, 17, "#10152c");
      c.restore();
    } else if (banner > 0) {
      c.globalAlpha = Math.min(1, banner * 3);
      box(90, 0, 180, 39, 19, "#241943");
      label("Level " + level, 180, 18 + banner * 3, 20, "#78eaff");
      c.globalAlpha = 1;
    }
  }

  function stop() {
    if (controls.signal.aborted) return;
    controls.abort();
    cancelAnimationFrame(frame);
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    time += dt;
    banner = Math.max(0, banner - dt);
    if (end) outro += dt;
    else if (running) {
      end = update(dt) ?? "";
      if (end) {
        impact(9);
        burst(paddle, 546, "#74eaff", 62);
      }
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, 360, 600);
    c.fillStyle = "#8d94ee22";
    for (let i = 0; i < 48; i++) c.fillRect(i * 137 % 360, (i * 97 + time * 12) % 600, 3, 3);
    c.fillRect(0, 39, 360, 2);
    c.save();
    if (shake) c.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    draw();
    c.restore();
    effects(dt);
    overlay();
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
  tick(last);
  return stop;
};

export default start;
