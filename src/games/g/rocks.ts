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
  let shield = 0;
  let slow = 0;
  let chain = 0;
  let combo = 0;
  let exhaust = 0;
  const stars = Array.from({ length: 95 }, () => ({ x: 360 * Math.random(), y: 600 * Math.random(), z: Math.random() }));
  const rocks: { x: number; y: number; vx: number; vy: number; r: number; angle: number; spin: number; near: boolean; passed: boolean }[] = [];
  const fragments: { x: number; y: number; vx: number; r: number; life: number }[] = [];
  const pickups: { x: number; y: number; kind: number }[] = [];
  const colors = ["#ffe070", "#7cfcff", "#cc94ff"];
  const names = ["Star", "Shield", "Slow"];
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
    combo = chain > 0 ? Math.min(combo + 1, 5) : 1;
    chain = 4;
    award(px, py, points * combo, tint, tag);
    burst(px, py, tint, 14);
  }

  function rock(px: number, py: number, r: number, speed: number) {
    rocks.push({ x: px, y: py, r, vx: (Math.random() - 0.5) * 96, vy: speed,
      angle: Math.random() * 6, spin: Math.random() * 3 - 1.5, near: false, passed: false });
  }

  function update(dt: number) {
    targetX += 305 * dt * (+keys.has("ArrowRight") - +keys.has("ArrowLeft"));
    targetY += 305 * dt * (+keys.has("ArrowDown") - +keys.has("ArrowUp"));
    clamp();
    const before = Math.floor(elapsed * 10);
    elapsed += dt;
    if (Math.floor(elapsed * 10) > before) setScore(++score);
    if (elapsed >= wave * 15) {
      wave++;
      banner = 1.1;
      award(180, 370, 50, colors[0], "Wave clear");
    }
    chain -= dt;
    shield -= dt;
    slow -= dt;
    const world = dt * (slow > 0 ? 0.48 : 1);
    const difficulty = Math.min(1, (wave - 1) * 0.12 + elapsed / 420);
    if ((spawn -= world) <= 0) {
      const r = 12 + Math.random() * 20;
      rock(r + Math.random() * (360 - 2 * r), -r, r, 125 + Math.random() * 68 + difficulty * 155);
      spawn += 0.65 - difficulty * 0.44;
    }
    if ((pickup -= world) <= 0) {
      pickupCount++;
      const kind = pickupCount % 6 === 0 ? 2 : pickupCount % 3 === 0 ? 1 : 0;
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
          if (p.kind === 1) shield = 7;
          if (p.kind === 2) slow = 5;
          bonus(x, y - 20, 25, names[p.kind], colors[p.kind]);
          pickups.splice(i, 1);
        } else if (p.y > 618) pickups.splice(i, 1);
      }
      for (let i = rocks.length - 1; i >= 0; i--) {
        const a = rocks[i];
        a.x += a.vx * f;
        a.y += a.vy * f;
        a.angle += a.spin * f;
        if (a.x < a.r || a.x > 360 - a.r) a.vx = a.x < a.r ? Math.abs(a.vx) : -Math.abs(a.vx);
        const gap = Math.hypot(a.x - x, a.y - y) - a.r - 9;
        if (gap < (shield > 0 ? 13 : 0)) {
          if (shield <= 0) return "Impact!";
          rocks.splice(i, 1);
          bonus(a.x, a.y, 30, "Smash!", "#7cfcff");
          burst(a.x, a.y, "#ffba9a", 25);
          for (let side = -1; side <= 1; side += 2) {
            fragments.push({ x: a.x, y: a.y, vx: side * 145, r: a.r * 0.58, life: 0.5 });
          }
          impact(4);
          continue;
        }
        if (gap < 12) a.near = true;
        if (!a.passed && a.near && gap > 13 && a.y > y) {
          a.passed = true;
          bonus(x, y - 20, 15, "Close!", colors[0]);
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
      disc(p.x, p.y, 14 + Math.sin(time * 6), colors[p.kind]);
      disc(p.x, p.y, 11, "#1c1a38");
      label(p.kind === 0 ? "★" : p.kind === 1 ? "S" : "Ⅱ", p.x, p.y, 16, colors[p.kind]);
    }
    if (!end) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.max(-0.45, Math.min(0.45, (targetX - x) / 90)));
      if (shield > 0) {
        disc(0, 0, 23 + Math.sin(time * 7), "#64ffff38");
        c.strokeStyle = "#76fffc";
        c.lineWidth = 2;
        c.stroke();
      }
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
      box(-3, -9, 6, 15, 3, "#164a88");
      box(-13, 5, 4, 10, 2, "#ff688d");
      box(9, 5, 4, 10, 2, "#ff688d");
      c.restore();
    }
    box(0, 0, 360, 40, 0, "#0d0f1adb");
    if (!banner) label("Wave " + wave, 46, 19, 15);
    label(Math.floor(elapsed) + "s", 316, 19, 15);
    if (!banner && chain > 0 && combo > 1) label("×" + combo + " combo", 180, 19, 15, colors[0]);
    if (shield > 0) label("Shield " + Math.ceil(shield) + "s", 66, 582, 14, colors[1]);
    if (slow > 0) label("Slow " + Math.ceil(slow) + "s", 295, 582, 14, colors[2]);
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
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    time += dt;
    banner = Math.max(0, banner - dt);
    if (end) outro += dt;
    else if (running) {
      end = update(dt) ?? "";
      if (end) {
        impact(9);
        burst(x, y, "#fff2b0", 55);
        burst(x, y, "#ff785b", 54);
      }
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, 360, 600);
    travel += dt * (end ? 12 : !running ? 38 : slow > 0 ? 65 : 140 + Math.min(180, 22 * wave));
    for (const s of stars) {
      c.fillStyle = s.z > 0.7 ? "#b0c7f3" : "#615d95";
      c.fillRect(s.x, (s.y + travel * (0.2 + s.z)) % 600, 1 + s.z, 1 + s.z ** 4 * (running ? 10 : 3));
    }
    for (let i = fragments.length - 1; i >= 0; i--) {
      const f = fragments[i];
      f.x += f.vx * dt;
      f.y += 65 * dt;
      if ((f.life -= dt) <= 0) fragments.splice(i, 1);
    }
    if (!end && (exhaust -= dt) <= 0 && sparks.length < 140) {
      sparks.push({ x, y: y + 23, color: "#59e5ff", dx: Math.random() * 32 - 16, dy: 110, life: 0.23 });
      exhaust = 0.022;
    }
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
