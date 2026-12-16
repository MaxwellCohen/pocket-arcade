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
    if (twice.left) points *= 2;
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

  let x = 180;
  const keys = new Set<string>();
  let drag: PointerEvent | undefined;

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary) return;
    if (e.type === "pointerdown") {
      canvas.setPointerCapture(e.pointerId);
      begin();
      drag = e;
    }
    if (drag && e.type !== "pointercancel") {
      targetX += (e.clientX - drag.clientX) / scale;
      targetY += (e.clientY - drag.clientY) / scale;
      clamp();
      drag = e;
    }
    if (e.type === "pointerup" || e.type === "pointercancel") drag = undefined;
  }

  function key(e: KeyboardEvent) {
    if (!e.code.startsWith("Arrow") && e.code !== "Space") return;
    e.preventDefault();
    if (e.type === "keydown") {
      begin();
      keys.add(e.code);
    } else keys.delete(e.code);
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
  const phase = power("Phase", "◌", "#839fff", 3);
  const nova = power("Nova Bomb", "✹", "#ff974a");
  const twice = power("Score ×2", "×2", "#ff84e0", 8);
  const star = power("Star", "★", "#ffe070");
  const powers = [star, laser, mini, phase, nova, twice, shield, slow, fever];
  let nextPower = 1 + Math.floor(Math.random() * 7);
  let zap = 0;
  let beamX = 0;
  let beamY = 0;
  let dangerClose = false;
  const echoes = Array.from({ length: 8 }, () => ({ x: 0, y: 0, life: 0 }));
  let echoIndex = 0;
  let echoDelay = 0;
  let chain = 0;
  let combo = 0;
  let exhaust = 0;
  const stars = Array.from({ length: 95 }, () => ({ x: 360 * Math.random(), y: 600 * Math.random(), z: Math.random() }));
  const rocks: { x: number; y: number; vx: number; vy: number; r: number; angle: number; spin: number; near: boolean; passed: boolean }[] = [];
  const fragments: { x: number; y: number; vx: number; r: number; life: number }[] = [];
  const pickups: { x: number; y: number; kind: number }[] = [];
  const stone = gradient(-1, 2, "#fad7b8", "#875476");
  const shipFill = gradient(-19, 33, "#ffffff", "#32deff");
  const shape = new Path2D();
  for (let i = 0; i < 12; i++) {
    const radius = i % 2 ? 1.06 : 0.91;
    shape.lineTo(radius * Math.cos(i * Math.PI / 6), radius * Math.sin(i * Math.PI / 6));
  }
  shape.closePath();

  function begin() {
    if (!running) banner = 1;
    running = true;
  }

  function clamp() {
    targetX = Math.max(16, Math.min(344, targetX));
    targetY = Math.max(67, Math.min(568, targetY));
  }

  function bonus(px: number, py: number, points: number, tag: string, tint: string) {
    comboHit(px, py);
    chain = 4;
    award(px, py, points * combo, tint, tag);
    burst(px, py, tint, 14);
  }

  function rock(px: number, py: number, r: number, speed: number) {
    rocks.push({ x: px, y: py, r, vx: (Math.random() - 0.5) * 96, vy: speed,
      angle: Math.random() * 6, spin: Math.random() * 3 - 1.5, near: false, passed: false });
  }

  function breakRock(i: number, split: boolean) {
    const a = rocks.splice(i, 1)[0];
    burst(a.x, a.y, "#ffbb8e", 16);
    ring(a.x, a.y, "#ffbb8e", a.r * 1.6);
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
    if (Math.floor(elapsed * 10) > before) setScore(score += (twice.left ? 2 : 1) * (fever.left ? 2 : 1));
    if (elapsed >= wave * 15) {
      wave++;
      banner = 1.1;
      award(180, 370, 50, star.color, "Wave clear");
    }
    chain -= dt;
    const world = dt * (slow.left ? 0.48 : 1);
    const difficulty = Math.min(1, (wave - 1) * 0.12 + elapsed / 420);
    if ((spawn -= world) <= 0) {
      const r = 12 + Math.random() * 20;
      rock(r + Math.random() * (360 - 2 * r), -r, r, 125 + Math.random() * 68 + difficulty * 155);
      spawn += 0.65 - difficulty * 0.44;
    }
    if ((pickup -= world) <= 0) {
      pickupCount++;
      const kind = pickupCount % 3 === 2 ? nextPower : 0;
      if (kind) nextPower = nextPower % 7 + 1;
      pickups.push({ x: 25 + Math.random() * 310, y: -15, kind });
      pickup += 2.35;
    }
    const steps = Math.max(1, Math.ceil(dt * 120));
    for (let step = 0; step < steps; step++) {
      const f = world / steps;
      const dx = targetX - x;
      const dy = targetY - y;
      const ease = Math.min(1 - Math.exp(-28 * dt / steps), dt * 1190 / (steps * Math.max(1, Math.hypot(dx, dy))));
      x += dx * ease;
      y += dy * ease;
      for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        p.y += f * 148;
        if (Math.hypot(p.x - x, p.y - y) < 26) {
          const item = powers[p.kind];
          activate(item, x, y);
          bonus(x, y - 20, 25, "", item.color);
          if (item === nova) {
            ring(x, y, nova.color, 175);
            let cleared = 0;
            for (let j = rocks.length - 1; j >= 0; j--) {
              const a = rocks[j];
              if (Math.hypot(a.x - x, a.y - y) > 175 + a.r) continue;
              breakRock(j, false);
              cleared++;
            }
            if (cleared) award(x, y - 50, cleared * 30, nova.color);
            impact(7, x, nova.color);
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
        if (!phase.left && gap < (shield.left ? 13 : 0)) {
          if (!shield.left) return "Impact!";
          breakRock(i, false);
          bonus(a.x, a.y, 30, "Smash!", shield.color);
          impact(4, a.x, shield.color);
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
    c.rotate(angle);
    c.scale(radius, radius);
    c.fillStyle = stone;
    c.fill(shape);
    c.strokeStyle = "#ffd29d";
    c.lineWidth = 0.065;
    c.stroke(shape);
    disc(-0.25, -0.24, 0.32, "#ffdfb8");
    disc(-0.25, -0.31, 0.3, "#955f74");
    disc(0.37, 0.23, 0.22, "#764a69");
    disc(-0.34, 0.46, 0.13, "#794b68");
    c.restore();
  }

  function draw() {
    if (!running) {
      asteroid(56, 96 + Math.sin(time) * 8, 29, time * 0.45);
      asteroid(290, 171 + Math.sin(time * 2) * 6, 18, -time * 0.65);
      asteroid(88, 406 + Math.sin(time) * 8, 14, time * 0.65);
      asteroid(306, 526 + Math.sin(time * 2) * 5, 32, -time * 0.4);
    }
    for (const f of fragments) asteroid(f.x, f.y, f.r * f.life * 2, f.vx * f.life * 0.1);
    for (const a of rocks) asteroid(a.x, a.y, a.r, a.angle);
    for (const p of pickups) {
      badge(powers[p.kind], p.x, p.y);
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
      if (twice.left) label("×2", 22, -8, 12, twice.color);
      const flame = 26 + 6 * Math.sin(time * 36);
      box(-4, 8, 8, flame, 4, "#3b84ff");
      box(-2, 8, 4, flame * 0.7, 2, "#bfffff");
      c.fillStyle = shipFill;
      c.beginPath();
      c.moveTo(0, -20);
      c.lineTo(16, 13);
      c.lineTo(0, 8);
      c.lineTo(-16, 13);
      c.fill();
      box(-3, -9, 6, 15, 3, phase.left ? phase.color : mini.left ? mini.color : "#164a88");
      box(-13, 5, 4, 10, 2, "#ff688d");
      box(9, 5, 4, 10, 2, "#ff688d");
      c.restore();
    }
    box(0, 0, 360, 40, 0, "#0d0f1adb");
    if (!banner) label("Wave " + wave, 46, 19, 15);
    label(Math.floor(elapsed) + "s", 316, 19, 15);
  }

  const sky = gradient(0, 600, "#261b46", "#0d0f1a");
  const ink = gradient(-22, 46, "#ffffff", "#80faff");

  function overlay() {
    if (end) return;
    if (!running) {
      c.save();
      c.translate(180, 259 + Math.sin(time * 2.4) * 4);
      c.shadowColor = "#80faff";
      c.shadowBlur = 13;
      label("METEOR MAMBO", 0, 0, 36, ink);
      c.shadowBlur = 0;
      label("Drag to dodge  ·  Skim rocks for points", 0, 35, 14, "#cad5ee");
      c.globalAlpha = 0.84 + Math.sin(time * 4) * 0.16;
      box(-77, 58, 154, 38, 19, "#80faff");
      label("Tap to start", 0, 77, 17, "#10152c");
      c.restore();
    } else if (banner > 0) {
      c.globalAlpha = Math.min(1, banner * 3);
      box(90, 0, 180, 40, 20, "#10122a");
      label("Wave " + wave, 180, 18 + banner * 3, 20, "#80faff");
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
        burst(x, y, "#fff2b0", 55);
        burst(x, y, "#ff785b", 54);
      }
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, 360, 600);
    background(wave, dangerClose);
    if (slow.left) box(0, 0, 360, 600, 0, "#b970ff18");
    const warp = phase.left && !reduced;
    travel += dt * (end ? 12 : !running ? 38 : warp ? 690 : slow.left ? 65 : 140 + Math.min(180, 22 * wave));
    for (const s of stars) {
      c.fillStyle = s.z > 0.7 ? "#b0c7f3" : "#615d95";
      c.fillRect(s.x, (s.y + travel * (0.2 + s.z)) % 600, 1 + s.z, 1 + s.z ** 4 * (warp ? 64 : running ? 10 : 3));
    }
    for (let i = fragments.length - 1; i >= 0; i--) {
      const f = fragments[i];
      f.x += f.vx * dt;
      f.y += 65 * dt;
      if ((f.life -= dt) <= 0) fragments.splice(i, 1);
    }
    if (!end && (exhaust -= dt) <= 0) {
      spark(x, y + (mini.left ? 14 : 23), Math.random() * 32 - 16, 110, phase.left ? phase.color : "#59e5ff", 0.23, 1);
      exhaust = 0.022;
    }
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
