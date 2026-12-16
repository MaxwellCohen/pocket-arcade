import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 480);
  const height = Math.min(780, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  const mid = height / 2;
  canvas.style.touchAction = "none";
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, 360, height);
  ctx.clip();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  let frame = 0, last = performance.now(), time = 0, shake = 0, flash = 0;
  const rand = Math.random;
  const tau = Math.PI * 2;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stop = 0, slowMo = 0, pulse = 0, kick = 0, fever = 0;
  let message = "", tint = "#ffffff", notice = 0;

  function announce(name: string, color: string, px: number, py: number) {
    message = name + "!";
    tint = color;
    notice = 1.05;
    flash = .12;
    burst(px, py, color, 22);
  }

  function impact(px: number, big = false) {
    shake = big ? 8 : 5;
    kick = (180 - px) / 45;
    stop = big ? .07 : .045;
    if (big) slowMo = .23;
    pulse = 1;
  }

  function label(text: string, x: number, y: number, size: number, color = "#f8faff") {
    ctx.font = "800 " + size + "px system-ui";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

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

  const accent = "#7af5fa";
  const sky = ctx.createRadialGradient(180, mid * .75, 15, 180, mid, mid * 1.25);
  sky.addColorStop(0, "#302362");
  sky.addColorStop(.75, "#121832");
  sky.addColorStop(1, "#0d0f1a");

  function background(dt: number) {
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 360, height);
    ctx.fillStyle = fever ? "#ff568e24" : ["#65fff210", "#9b6eff16", "#ff926b12"][wave % 3];
    ctx.globalAlpha = .45 + pulse * .55;
    ctx.fillRect(0, 0, 360, height);
    ctx.globalAlpha = 1;
    for (let i = 1; i <= 45; i++) {
      const y = (i * 139 + time * (3 + i % 9)) % height;
      dot((i * 223) % 360, y, 1 + i % 3 * .55, i % 4 ? "#ffffff25" : accent + "50");
    }
    shake = Math.max(0, shake - dt * 30);
    ctx.save();
    if (shake && !reduced) {
      ctx.translate(180 + (rand() - .5) * shake + kick * pulse, mid + (rand() - .5) * shake);
      ctx.scale(1 + shake * .002, 1 + shake * .002);
      ctx.translate(-180, -mid);
    }
  }

  const boosts = {
    laser: ["Laser finger", "↯", "#ff58ab", 4],
    chain: ["Chain pop", "∞", "#c591ff", 5],
    wind: ["Slow wind", "≈", "#8fffd2", 6],
    multi: ["Multi-pop", "◎", "#ff9c59", 5],
    ice: ["Ice", "❄", "#48caff", 2],
    fever: ["Fever ×2", "×2", "#ffda57", 5]
  } as const;
  type Boost = keyof typeof boosts;
  const types = Object.keys(boosts) as Boost[];
  const active = Object.fromEntries(types.map(k => [k, 0])) as Record<Boost, number>;
  const danger = ctx.createRadialGradient(180, mid, 90, 180, mid, mid * 1.13);
  danger.addColorStop(0, "#ff274000");
  danger.addColorStop(1, "#ff274081");

  function power(k: Boost, px: number, py: number) {
    const [name, , color, duration] = boosts[k];
    active[k] = duration;
    if (k === "fever") fever = duration;
    announce(name, color, px, py);
    impact(px, k === "fever");
  }

  function meters() {
    let count = 0;
    for (const k of types) if (active[k]) count++;
    let x = 180 - count * 21;
    for (const k of types) {
      if (!active[k]) continue;
      const [, icon, color, duration] = boosts[k];
      box(x + 2, 53, 38, 24, 9, "#0b1026db");
      label(icon, x + 21, 63, 15, color);
      box(x + 5, 72, 32 * active[k] / duration, 3, 1.5, color);
      x += 42;
    }
  }

  function aura(x: number, y: number, color: string, r: number) {
    ctx.globalCompositeOperation = "lighter";
    dot(x, y, r + 6 + 2 * Math.sin(time * 6), color + "22");
    dot(x, y, r + 2, color + "44");
    ctx.globalCompositeOperation = "source-over";
  }

  type Balloon = { x: number; y: number; lane: number; r: number; speed: number; color: number; phase: number };
  const colors = ["#ff568e", "#5ed5ff", "#a78cff", "#44ebbc", "#ff935e",
    "#ffcb35", "#48caff", "#ff625e", "#ff619f", ...types.slice(0, 4).map(k => boosts[k][2])];
  const symbols = ["★", "❄", "✹", "♥", ...types.slice(0, 4).map(k => boosts[k][1])];
  const paints = colors.map(color => {
    const g = ctx.createRadialGradient(-11, -14, 0, 0, 0, 34);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(.35, color);
    g.addColorStop(.8, color);
    g.addColorStop(1, color + "86");
    return g;
  });
  const balloons: Balloon[] = [];
  let lives = 5, chain = 0, previous = -1, keyboard = false, lane = 2;
  let nextPower = 2, powerIndex = Math.floor(rand() * 4), pointer = -1, lastX = 0, lastY = 0;
  let ring = 0, ringX = 0, ringY = 0, radius = 0, bolt = 0;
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
      ctx.strokeStyle = l.laser ? "#ff289a89" : "#8863ff90";
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }
    if (ring > 0) {
      ctx.globalAlpha = ring;
      ctx.beginPath();
      ctx.arc(ringX, ringY, radius * (1 - ring), 0, tau);
      ctx.strokeStyle = boosts.multi[2];
      ctx.stroke();
      ring -= dt * 3.5;
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  const sparks = Array.from({ length: 220 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "", kind: 0
  }));
  let live = 0;
  const labels: { text: string; x: number; y: number; life: number; color: string }[] = [];

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count && live < sparks.length; i++) {
      const a = rand() * tau, v = 35 + rand() * 170;
      const s = sparks[live++];
      s.x = x;
      s.y = y;
      s.vx = Math.cos(a) * v;
      s.vy = Math.sin(a) * v - 55;
      s.life = .35 + rand() * .4;
      s.color = i % 4 ? color : "#ffffff";
      s.kind = i % 3;
    }
  }

  function float(text: string, x: number, y: number, color: string) {
    labels.push({ text, x: Math.max(44, Math.min(316, x)), y: Math.max(92, y), color, life: .78 });
  }

  function effects(dt: number) {
    for (let i = live - 1; i >= 0; i--) {
      const s = sparks[i];
      if ((s.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = s;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 430 * dt;
      ctx.globalAlpha = Math.min(1, s.life * 3);
      if (!s.kind) {
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * .045, s.y - s.vy * .045);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.life * 11 + s.vx);
        ctx.fillStyle = s.color;
        if (s.kind === 1) ctx.fillRect(-2, -4, 4, 8 * Math.cos(s.life * 13));
        else {
          ctx.beginPath();
          ctx.arc(0, 0, 5, 0, 2.6);
          ctx.lineWidth = 3;
          ctx.strokeStyle = s.color;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      const p = labels[i];
      if ((p.life -= dt) <= 0) { labels.splice(i, 1); continue; }
      p.y -= 48 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      const punch = reduced ? 0 : Math.max(0, 1 - Math.abs(p.life - .68) * 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-.09 * punch);
      const size = 17 + 6 * punch + Math.min(combo, 6);
      label(p.text, 0, 2, size, "#0d0f1a");
      label(p.text, 0, 0, size, fever && p.text.startsWith("+") ? "#ffe257" : p.color);
      ctx.restore();
    }
    if (notice > 0) {
      ctx.globalAlpha = Math.min(1, notice * 5);
      box(79, 79, 202, 26, 11, "#0c112bdd");
      label(message, 180, 92, 14, tint);
      notice -= dt;
    }
    if (flash > 0 && !reduced) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = notice > 0 ? tint : "#ffffff";
      ctx.fillRect(0, 0, 360, height);
      flash = Math.max(0, flash - dt * 1.5);
    }
    ctx.globalAlpha = 1;
  }

  let running = false, ending = "", delay = 0, score = 0, wave = 1, banner = 0;

  function finish(message: string, x: number, y: number) {
    ending = message;
    delay = .85;
    impact(x, true);
    flash = .18;
    burst(x, y, "#ff6187", 70);
    burst(x, y, accent, 36);
  }

  function title(name: string, hint: string) {
    const y = mid - 4 + 4 * Math.sin(time * 2);
    label(name, 180, y + 4, 41, "#070b1f");
    label(name, 180, y, 41);
    label(hint, 180, mid + 39, 15, "#d9e3ff");
    const pulse = Math.sin(time * 4);
    box(92 - pulse * 3, mid + 73 - pulse * 3, 176 + pulse * 6, 58 + pulse * 6, 28, accent + "2b");
    box(98, mid + 79, 164, 46, 23, accent);
    label("Tap to start", 180, mid + 102, 18, "#10152b");
  }

  function tick(now: number) {
    const real = Math.min(.05, (now - last) / 1000);
    last = now;
    if (stop > 0 && !reduced) {
      stop -= real;
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = slowMo > 0 && !reduced ? real * .5 : real;
    slowMo -= real;
    pulse = Math.max(0, pulse - dt * 2);
    fever = Math.max(0, fever - dt);
    time += dt;
    if (running && !ending) {
      for (const k of types) active[k] = Math.max(0, active[k] - dt);
      update(dt);
    }
    background(dt);
    if (lives === 1) {
      ctx.globalAlpha = reduced ? .24 : .34 + .18 * Math.sin(time * 7);
      ctx.fillStyle = danger;
      ctx.fillRect(0, 0, 360, height);
      ctx.globalAlpha = 1;
    }
    arcs(dt);
    draw();
    if (running) meters();
    if (banner > 0 && !ending && notice <= 0) {
      banner = Math.max(0, banner - dt);
      ctx.globalAlpha = Math.min(1, banner * 3);
      box(117, 78, 126, 28, 14, "#090e24db");
      label("Wave " + wave, 180, 92, 16, accent);
      ctx.globalAlpha = 1;
    }
    effects(ending ? dt * .6 : dt);
    ctx.restore();
    if (ending && (delay -= dt) <= 0) {
      gameOver(ending);
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  let elapsed = 0, next = 0, combo = 0, multiplier = 1;
  function begin() {
    if (running) return;
    running = true;
    banner = 1.2;
  }

  function advance(dt: number) {
    elapsed += dt;
    if (elapsed >= 16) {
      wave++;
      elapsed -= 16;
      banner = 1.2;
    }
    next -= dt;
    if (next <= 0) spawn();
  }

  function hud() {
    box(10, 10, 340, 42, 20, "#0b1026eb");
    label("Wave " + wave, 58, 31, 15, accent);
    label("♥".repeat(lives), 180, 31, 20, "#ff7095");
    label("×" + multiplier, 301, 31, 19, multiplier > 1 ? "#ffe172" : "#d3dbf7");
  }

  function spawn() {
    const column = (previous + 1 + Math.floor(rand() * (previous < 0 ? 5 : 4))) % 5;
    previous = column;
    const roll = rand();
    let color = roll < .08 ? 5 : roll < .124 ? 6 : roll < .195 ? 7 :
      roll < .235 && lives < 5 ? 8 : Math.floor(rand() * 5);
    if (nextPower <= 0) {
      color = 9 + powerIndex++ % 4;
      nextPower = 15 + rand() * 4;
    }
    const r = color < 5 && rand() < .32 ? 21 : 29;
    balloons.push({ x: column * 72 + 36, y: height + r, lane: column, r, color, phase: rand() * tau,
      speed: height * (.145 + rand() * .065 + Math.min(.2, wave * .021)) });
    next = Math.max(.32, 1.03 - wave * .085 - elapsed * .004);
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
      if (b.y + b.r * 1.18 < 44) {
        balloons.splice(i, 1);
        lives--;
        chain = 0;
        shake = 5;
        float("−1 ♥", b.x, 105, "#ff829f");
        burst(b.x, 56, colors[b.color], 14);
        if (!lives) return finish("Out of hearts!", b.x, 70);
      }
    }
  }

  function pop(b: Balloon) {
    balloons.splice(balloons.indexOf(b), 1);
    chain = 1.24;
    multiplier = Math.min(5, 1 + Math.floor(++combo / 4));
    if (combo % 12 === 0) power("fever", b.x, b.y);
    const points = (b.color === 5 ? 5 : b.r < 25 ? 2 : 1) * multiplier * (fever ? 2 : 1);
    setScore(score += points);
    burst(b.x, b.y, colors[b.color], 22);
    pulse = 1;
    if (b.color >= 9) power(types[b.color - 9], b.x, b.y);
    if (b.color === 6) power("ice", b.x, b.y);
    if (b.color === 8) lives = Math.min(5, lives + 1);
    if (b.color === 5 || b.color === 7 || b.color === 8) {
      announce(b.color === 5 ? "Gold ×5" : b.color === 7 ? "Blast" : "Extra life", colors[b.color], b.x, b.y);
    }
    float("+" + points, b.x, b.y - 14, "#fff");
    if (combo % 4 === 0) float(combo + " combo", 180, 150, "#ffdb77");
    if (b.color === 7 || active.chain) {
      if (b.color === 7) {
        impact(b.x, true);
        waveRing(b.x, b.y, 158);
      }
      for (const other of balloons.slice()) {
        if (balloons.includes(other) && Math.hypot(other.x - b.x, other.y - b.y) < 158) {
          connect(b.x, b.y, other.x, other.y);
          pop(other);
        }
      }
    }
  }

  function waveRing(x: number, y: number, r: number) {
    ring = 1;
    ringX = x;
    ringY = y;
    radius = r;
  }

  function strike(x: number, y: number, drag: boolean) {
    const dx = x - lastX, dy = y - lastY;
    if (drag) connect(lastX, lastY, x, y, true);
    const multi = !drag && active.multi > 0;
    if (multi) waveRing(x, y, 105);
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

  function balloon(x: number, y: number, r: number, color: number, phase: number) {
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
    dot(0, 0, 30, paints[color]);
    ctx.strokeStyle = "#ffffff70";
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-14, -14, 3, 8, .7, 0, tau);
    ctx.fillStyle = "#ffffffbd";
    ctx.fill();
    if (color >= 5) {
      dot(1, 3, 15, "#22164799");
      label(symbols[color - 5], 1, 4, 21);
    }
    ctx.restore();
  }

  function draw() {
    if (keyboard && running) {
      ctx.fillStyle = "#a2c4ff28";
      ctx.fillRect(lane * 72, 0, 72, height);
    }
    if (running) {
      for (const b of balloons) balloon(b.x, b.y, b.r, b.color, b.phase);
      if (active.ice || active.wind) {
        ctx.fillStyle = active.ice ? "#4cbcff38" : "#8fffd218";
        ctx.fillRect(0, 0, 360, height);
        if (active.wind) for (let i = 0; i < 12; i++) {
          label("≈", (i * 101 + time * 30) % 360, i * height / 12, 23, "#91fff698");
        }
      }
      if (active.laser) {
        box(0, 0, 3, height, 1, boosts.laser[2]);
        box(357, 0, 3, height, 1, boosts.laser[2]);
        if (pointer >= 0) aura(lastX, lastY, boosts.laser[2], 9);
      }
      hud();
    } else {
      balloon(121, mid - 111 + 6 * Math.sin(time * 2), 36, 0, time * 2);
      balloon(239, mid - 105 + 5 * Math.cos(time * 2), 34, 2, time * 2 + 1);
      balloon(180, mid - 144 + 7 * Math.sin(time * 2 + 1), 38, 5, time * 2 + 2);
      title("Pop Rocket", "Pop fast for combos • Small ones score 2×");
    }
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (ending) return;
    keyboard = false;
    if (!running) return begin();
    if (e.type === "pointerdown") {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
    } else if (e.pointerId !== pointer) return;
    else if (e.type !== "pointermove") { pointer = -1; return; }
    else if (!active.laser) return;
    const rect = canvas.getBoundingClientRect();
    strike((e.clientX - rect.left - left) / scale, (e.clientY - rect.top - top) / scale, e.type === "pointermove");
  }

  function key(e: KeyboardEvent) {
    if (ending || !["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    keyboard = true;
    if (e.key === " ") {
      if (!running) return begin();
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
