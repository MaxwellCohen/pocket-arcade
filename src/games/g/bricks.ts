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

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sparks = Array.from({ length: 210 }, () => ({ x: 0, y: 0, dx: 0, dy: 0, life: 0, color: "", mode: 0 }));
  const rings = Array.from({ length: 10 }, () => ({ x: 0, y: 0, r: 0, life: 0, color: "" }));
  let sparkIndex = 0;
  let ringIndex = 0;
  let freezeFrame = 0;
  let slowMotion = 0;
  let kickX = 0;
  let flashTint = "#fff";
  let message = "";
  let messageColor = "";
  let messageTime = 0;
  let punch = 0;
  const danger = c.createRadialGradient(180, 300, 135, 180, 300, 330);
  danger.addColorStop(0, "#ff214a00");
  danger.addColorStop(1, "#ff214a99");

  function power(name: string, icon: string, color: string, duration = 0) {
    return { name, short: name.split(" ")[0], icon, color, duration, left: 0 };
  }
  const fever = power("FEVER ×2", "✦", "#ffbb42", 5);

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

  function spark(x: number, y: number, dx: number, dy: number, color: string, life: number, mode: number) {
    const p = sparks[sparkIndex++ % sparks.length];
    p.x = x; p.y = y; p.dx = dx; p.dy = dy; p.color = color; p.life = life; p.mode = mode;
  }

  function ring(x: number, y: number, color: string, r: number) {
    const wave = rings[ringIndex++ % rings.length];
    wave.x = x; wave.y = y; wave.color = color; wave.life = 1; wave.r = r;
  }

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      const v = 40 + Math.random() * 155;
      spark(x, y, Math.cos(a) * v, Math.sin(a) * v, color, 0.22 + Math.random() * 0.36,
        i % 9 === 8 ? 2 : i % 3 === 0 ? 1 : 0);
    }
  }

  function award(x: number, y: number, points: number, color: string, tag = "") {
    if (fever.left) points *= 2;
    if (points) setScore(score += points);
    const text = tag + (points ? " +" + points : "");
    if (notices.length >= 5) notices.shift();
    notices.push({ x: Math.max(55, Math.min(305, x)), y: Math.max(86, y), text, color, life: 0.8 });
  }

  function impact(strength: number, x = 180, color = "#fff") {
    if (reduced) return;
    shake = Math.max(shake, strength);
    kickX = (180 - x) / 180;
    flashTint = color;
    flash = Math.min(0.14, strength * 0.025);
    if (strength >= 4) freezeFrame = strength >= 7 ? 0.075 : 0.05;
    if (strength >= 7) slowMotion = 0.32;
  }

  function activate(item: typeof fever, x: number, y: number) {
    item.left = item.duration;
    message = item.name + "!";
    messageTime = 1.05;
    messageColor = item.color;
    ring(x, y, item.color, 60);
    burst(x, y, item.color, 24);
    impact(4, x, item.color);
  }

  function comboHit(x: number, y: number) {
    combo = chain > 0 ? Math.min(combo + 1, 5) : 1;
    punch = 0.36;
    if (combo === 5 && !fever.left) {
      activate(fever, x, y);
      impact(7, x, fever.color);
    }
  }

  function badge(item: typeof fever, x: number, y: number) {
    c.save();
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = reduced ? 0.18 : 0.18 + 0.07 * Math.sin(time * 7);
    disc(x, y, 19, item.color);
    disc(x, y, 16, item.color);
    c.restore();
    disc(x, y, 13, item.color);
    label(item.icon, x, y, 15, "#10152c");
  }

  function hud() {
    let count = 0;
    for (const item of powers) if (item.left) count++;
    const width = Math.min(92, 348 / count);
    let px = 180 - width * (count - 1) / 2;
    for (const item of powers) {
      if (!item.left) continue;
      const half = width / 2 - 3;
      box(px - half, 570, half * 2, 28, 7, "#0b1026eb");
      label((width < 75 ? item.icon : item.short) + (item.duration ? " " + Math.ceil(item.left) : ""), px, 581, 12, item.color);
      box(px - half + 3, 591, (width - 12) * (item.duration ? item.left / item.duration : 1), 3, 2, item.color);
      px += width;
    }
    if (!messageTime && (banner || chain <= 0 || combo < 2)) return;
    c.save();
    c.translate(180, 19);
    const t = reduced ? 0 : messageTime ? Math.max(0, messageTime - 0.78) : punch;
    const zoom = 1 + Math.sin(t * 12) * t * 0.58;
    c.scale(zoom, zoom);
    c.rotate(-t * 0.22);
    if (messageTime) {
      box(-89, -15, 178, 30, 12, "#10152c");
      label(message, 0, 0, 14, messageColor);
    } else label("×" + combo + " combo", 0, 0, 13 + combo, combo >= 5 ? "#ff9274" : combo >= 3 ? "#ffdc72" : "#91ffed");
    c.restore();
  }

  function background(level: number, risk: boolean) {
    if (level > 1 || punch > 0 || fever.left) {
      c.globalAlpha = 0.07 + (reduced ? 0 : punch * 0.23) + (fever.left ? 0.09 : 0);
      c.fillStyle = fever.left ? "#ff426b" : "hsl(" + (185 + level * 41) + " 95% 60%)";
      c.fillRect(0, 0, 360, 600);
    }
    if (risk) {
      c.globalAlpha = reduced ? 0.3 : 0.32 + 0.16 * Math.sin(time * 6);
      c.fillStyle = danger;
      c.fillRect(0, 0, 360, 600);
    }
    c.globalAlpha = 1;
  }

  function effects(dt: number, flashDelta: number) {
    c.globalCompositeOperation = "lighter";
    for (const wave of rings) {
      if (wave.life <= 0 || (wave.life -= dt * 2.6) <= 0) continue;
      c.globalAlpha = wave.life * 0.7;
      c.strokeStyle = wave.color;
      c.lineWidth = 1 + wave.life * 2;
      c.beginPath();
      c.arc(wave.x, wave.y, wave.r * (1 - wave.life ** 2), 0, 6.29);
      c.stroke();
    }
    for (const p of sparks) {
      if (p.life <= 0 || (p.life -= dt) <= 0) continue;
      p.x += p.dx * dt;
      p.y += p.dy * dt;
      p.dy += 180 * dt;
      c.globalAlpha = Math.min(0.85, p.life * 3);
      if (p.mode === 2) {
        c.globalAlpha *= 0.09;
        disc(p.x, p.y, 14 - p.life * 16, p.color);
        disc(p.x, p.y, 9 - p.life * 11, p.color);
      } else if (p.mode === 1) {
        c.strokeStyle = p.color;
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.dx * 0.055, p.y - p.dy * 0.055);
        c.stroke();
      } else {
        c.fillStyle = p.color;
        c.fillRect(p.x, p.y, 2 + p.life * 6, 2 + p.life * 6);
      }
    }
    c.globalCompositeOperation = "source-over";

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
      c.fillStyle = flashTint;
      c.fillRect(0, 0, 360, 600);
      c.globalAlpha = 1;
    }
    shake = Math.max(0, shake - dt * 32);
    flash = Math.max(0, flash - 1.8 * flashDelta);
  }

  let paddle = 180;
  let target = 180;
  let width = 90;
  let lives = 3;
  let level = 1;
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
  const powers = [wide, multi, laser, slow, fireball, sticky, split, shrink, net, fever];
  let nextPower = Math.floor(Math.random() * 9);
  let dropDelay = 5;
  let aimStart = 180;
  let caught = false;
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
        const hp = steel ? 0 : Math.min(3, 1 + +(row < 3) + +(row < 1 && edge > 0) + +(level > 3 && row % 3 === 1));
        if (hp) remaining++;
        const bomb = !steel && ((row === 4 && col === 2) || (row === 3 && col === 3) || (row === 1 && col === 6));
        bricks.push({ x: 26 + col * 44, y: 70 + row * 25, hp: bomb ? 1 : hp, hit: 0, bomb });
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
    if (!caught || e.type !== "pointerdown") move((e.offsetX - left) / scale);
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

  function drop(px: number, py: number) {
    drops.push({ x: px, y: py, kind: nextPower });
    nextPower = (nextPower + 1) % (powers.length - 1);
    dropDelay = 14 + Math.random() * 5;
  }

  function damage(i: number, destroy = false) {
    const brick = bricks[i];
    const tint = brick.bomb ? "#ffa740" : colors[brick.hp];
    brick.hit = 0.13;
    if (!brick.hp) return;
    burst(brick.x, brick.y, tint, brick.hp === 1 ? 15 : 6);
    if (!destroy && --brick.hp > 0) return;
    bricks.splice(i, 1);
    remaining--;
    comboHit(brick.x, brick.y);
    chain = 1.65;
    award(brick.x, brick.y, 10 * combo, tint);
    if (remaining && dropDelay < 11 && Math.random() < 0.28) drop(brick.x, brick.y);
    if (brick.bomb) {
      ring(brick.x, brick.y, tint, 76);
      burst(brick.x, brick.y, tint, 30);
      impact(6, brick.x, tint);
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
    chain = 0;
    caught = false;
    dropDelay = Math.min(dropDelay, 5);
    launched = false;
  }

  function bonuses(dt: number) {
    if ((dropDelay -= dt) <= 0) drop(28 + Math.random() * 304, 150);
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
      burst(b.x, 540, "#9dfcff", 7);
    }
    if (net.left && b.vy > 0 && b.y >= 558) {
      net.left = 0;
      b.y = 558;
      b.vy = -Math.abs(b.vy);
      burst(b.x, 565, net.color, 24);
      ring(b.x, 565, net.color, 52);
      impact(4, b.x, net.color);
    }
    if (b.y > 265) return;
    for (let j = 0; j < bricks.length; j++) {
      const brick = bricks[j];
      const dx = b.x - brick.x;
      const dy = b.y - brick.y;
      if (Math.abs(dx) >= 27 || Math.abs(dy) >= 17) continue;
      if (split.left && brick.hp && balls.length < 6) {
        addBall(b.x, b.y, (b.vx > 0 ? -1 : 1) * (0.35 + Math.random() * 0.55));
        ring(b.x, b.y, split.color, 26);
      }
      if (fireball.left && brick.hp) {
        damage(j, true);
        burst(b.x, b.y, fireball.color, 8);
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
    width += ((shrink.left ? 55 : wide.left ? 137 : 90) - width) * (1 - Math.exp(-dt * 12));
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
      if (fireball.left && !b.held && Math.random() < dt * 36) {
        spark(b.x, b.y, Math.random() * 95 - 48, -60, fireball.color, 0.28, 1);
      }
      for (let step = 0; step < steps && remaining; step++) advance(b, dt * (slow.left ? 0.68 : 1) / steps);
      if (b.y > 607) {
        lastX = b.x;
        balls.splice(i, 1);
      }
    }
    if (!remaining) {
      reset();
      clear = 1.15;
      impact(7);
      award(180, 350, level * 100, wide.color, "Clear!");
      burst(180, 230, multi.color, 64);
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
      box(-20, -10, 40, 20, 5, b.bomb ? "#ff9043" : fills[b.hp]);
      box(-17, -9, 34, 3, 2, "#ffffff55");
      if (!b.hp) {
        box(-14, -3, 28, 6, 3, "#29344b");
        disc(-10, 0, 2, "#deeaff");
        disc(10, 0, 2, "#deeaff");
      } else if (b.bomb) {
        disc(0, 1, 7, "#541932");
        label("✹", 0, 1, 13, "#fff1a0");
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
      badge(item, d.x, d.y);
      if (item === shrink) label("AVOID", d.x, d.y - 21, 10, "#ff7188");
    }
    if (net.left) {
      box(0, 560, 360, 10, 4, "#50e6ff45");
      box(0, 564, 360, 2, 1, net.color);
    }
    for (const beam of beams) box(beam.x - 2, beam.y, 4, 16, 2, "#ff7597");
    if (!end) {
      const half = width / 2 + kick * 4;
      box(paddle - half, 540 + kick * 3, half * 2, 14 - kick * 3, 7, bat);
      box(paddle - 17, 544 + kick * 3, 34, 4, 2, "#ffffffa8");
      if (shrink.left || sticky.left || wide.left) {
        box(paddle - half, 540, half * 2, 5, 3, shrink.left ? shrink.color : sticky.left ? sticky.color : wide.color);
      }
      if (caught) {
        for (let i = 1; i < 9; i++) disc(paddle + Math.sin(aimAngle()) * i * 11, 533 - Math.cos(aimAngle()) * i * 11, 2, sticky.color);
        label("Drag to aim · Tap to fire", 180, 406, 14, sticky.color);
      }
      if (laser.left) {
        box(paddle - half + 3, 535, 6, 15, 3, laser.color);
        box(paddle + half - 9, 535, 6, 15, 3, laser.color);
      }
      if (!launched && clear <= 0) {
        disc(paddle, 533, 7, "white");
        if (running) label("Tap to launch", 180, 383, 18);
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
    if (!banner) label("Level " + level, 48, 20, 15);
    label("♥ ".repeat(lives), 310, 20, 18, "#ff7092");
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
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const dt = freezeFrame > 0 ? 0 : slowMotion > 0 ? real * 0.42 : real;
    if (freezeFrame > 0) freezeFrame -= real;
    else slowMotion -= real;
    messageTime = Math.max(0, messageTime - real);
    punch = Math.max(0, punch - dt);
    for (const item of powers) if (item.duration && item.left) item.left = Math.max(0, item.left - dt);
    time += dt;
    banner = Math.max(0, banner - dt);
    if (end) outro += dt;
    else if (running && dt > 0) {
      end = update(dt) ?? "";
      if (end) {
        impact(9);
        burst(paddle, 546, "#74eaff", 62);
      }
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, 360, 600);
    background(level, lives === 1);
    c.fillStyle = "#8d94ee22";
    for (let i = 0; i < 48; i++) c.fillRect(i * 137 % 360, (i * 97 + time * 12) % 600, 3, 3);
    c.fillRect(0, 39, 360, 2);
    c.save();
    if (shake) {
      c.translate(180 + (Math.random() - 0.5 + kickX) * shake, 300 + (Math.random() - 0.5) * shake);
      c.scale(1 + shake * 0.003, 1 + shake * 0.003);
      c.translate(-180, -300);
    }
    draw();
    c.restore();
    effects(dt, real);
    overlay();
    hud();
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
