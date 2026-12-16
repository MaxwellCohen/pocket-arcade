import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const scale = Math.min(w / 390, h / 620);
  const birdX = 88, width = 58;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stop = 0, slow = 0, pulse = 0, flash = 0, tint = "#ffffff";
  const rings = Array.from({ length: 16 }, () => ({ x: 0, y: 0, color: "", life: 0, radius: 0 }));
  let ringIndex = 0;
  function ring(x: number, y: number, color: string, radius = 68) {
    const r = rings[ringIndex++ % rings.length];
    r.x = x;
    r.y = y;
    r.color = color;
    r.life = .42;
    r.radius = radius;
  }
  function waves(dt: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const r of rings) {
      if (r.life <= 0) continue;
      const t = r.life / .42;
      ctx.globalAlpha = t * .7;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1 + 3 * t;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * (1 - t * t), 0, Math.PI * 2);
      ctx.stroke();
      r.life -= dt;
    }
    ctx.restore();
  }
  const powers = [
    { name: "Ghost", icon: "♙", color: "#dbb0ff", duration: 1 },
    { name: "Magnet", icon: "∪", color: "#ff82b9", duration: 7 },
    { name: "Mini", icon: "↘", color: "#acff83", duration: 6 },
    { name: "Rocket", icon: "▲", color: "#ff9857", duration: 3 },
    { name: "Shield", icon: "◆", color: "#69fafa", duration: 1 },
    { name: "Fever ×2", icon: "★", color: "#ffe05e", duration: 4 },
  ];
  const timed = [1, 2, 5];
  const active = powers.map(() => 0);
  let generated = 0, nextPower = 3, power = Math.floor(Math.random() * 5), pickup = -1, notice = 0;
  let radius = 13, kick = 0;
  const trail = new Float32Array(8);
  let trailIndex = 0;
  let y = 310, velocity = 0, score = 0, frame = 0, last = performance.now();
  let time = 0, distance = 0, playing = false, death = 0, squash = 0, shake = 0;
  let passed = 0, level = 1, banner = 0, streak = 0, night = 0;
  type Gate = { x: number; base: number; center: number; gap: number; swing: number; passed: boolean; taken: boolean; power: number; broken: boolean; phased: boolean; coinY: number; pull: number };
  const gates: Gate[] = [];
  const sparks = Array.from({ length: 220 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, color: "", life: 0, kind: 0 }));
  let live = 0;
  function burst(cx: number, cy: number, color: string, count: number, speed = 150, kind = 0) {
    for (let j = 0; j < count && live < sparks.length; j++) {
      const a = Math.random() * 6.28, v = (.35 + Math.random()) * speed;
      const p = sparks[live++];
      p.x = cx;
      p.y = cy;
      p.vx = Math.cos(a) * v - (kind === 3 ? 270 : 36);
      p.vy = Math.sin(a) * v - 60;
      p.color = color;
      p.life = .58;
      p.kind = kind;
    }
  }
  function particles(dt: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = live - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 280 * dt;
      ctx.globalAlpha = Math.min(.86, p.life * 2);
      if (p.kind === 1) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 9 + i);
        oval(0, 0, p.life * 13, p.life * 4, p.color);
        ctx.restore();
      } else if (p.kind === 2) {
        oval(p.x, p.y, 2, 2, p.color);
        oval(p.x, p.y, .6, 4, "#fff");
      } else if (p.kind === 3) {
        oval(p.x, p.y, 9 - p.life * 10, 9 - p.life * 10, "#ffdab02e");
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1 + p.life * 3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * .045, p.y - p.vy * .045);
        ctx.stroke();
      }
      if ((p.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = p;
      }
    }
    ctx.restore();
  }
  const labels: { text: string; y: number; color: string; life: number }[] = [];
  const sky = ctx.createLinearGradient(0, 0, 0, 620);
  sky.addColorStop(0, "#243679");
  sky.addColorStop(.56, "#9263b8");
  sky.addColorStop(1, "#ffa477");
  const dusk = ctx.createLinearGradient(0, 0, 0, 620);
  dusk.addColorStop(0, "#0c1029");
  dusk.addColorStop(.64, "#24225b");
  dusk.addColorStop(1, "#55458d");
  const pillar = ctx.createLinearGradient(0, 0, width, 0);
  pillar.addColorStop(0, "#51dac5");
  pillar.addColorStop(.24, "#28999e");
  pillar.addColorStop(.8, "#20527e");
  pillar.addColorStop(1, "#132d57");

  function addGate(x: number, base: number) {
    const special = ++generated >=  nextPower;
    if (special) {
      nextPower = generated + 9 + Math.floor(Math.random() * 4);
      power = (power + 1) % 5;
      if (active[power]) power = (power + 1) % 5;
    }
    gates.push({ x, base, center: base, gap: Math.max(144, 188 - passed * 2),
      swing: level >= 2 && Math.random() < .45 ? 25 : 0, passed: false, taken: false,
      power: special ? power : -1, broken: false, phased: false, coinY: base, pull: 0 });
  }

  function activate(id: number) {
    const p = powers[id];
    active[id] = p.duration;
    pickup = id;
    notice = 1.15;
    tint = p.color;
    flash = .08;
    pulse = .32;
    ring(birdX, y, tint, 90);
    burst(birdX, y, tint, 24);
    if (id === 3) trail.fill(y);
  }

  function scoreUp(points: number, color: string) {
    if (active[5]) points *= 2;
    setScore(score += points);
    labels.push({ text: `+${points}`, y: y - 17, color, life: .63 });
  }

  function fly(dt: number) {
    for (const id of timed) active[id] = Math.max(0, active[id] - dt);
    radius = active[2] ? 8 : 13;
    if (active[3]) {
      const target = gates.find(g => !g.passed);
      velocity = target ? (target.center - y) * 8 : 0;
      if (dt) {
        trail[trailIndex++ % trail.length] = y;
        burst(birdX - 24, y + 3, "#ffae50", 1, 25, 3);
      }
    } else velocity = Math.min(450, velocity + 1050 * dt);
    y += velocity * dt;
    const travel = (145 + Math.min(67, passed * 3)) * dt * (active[3] ? 1.9 : 1);
    distance += travel;
    let hit = y <= radius + 3 || y >= 617 - radius;
    for (const gate of gates) {
      gate.x -= travel;
      gate.center = gate.base + gate.swing * Math.sin(time * 2);
      const dx = Math.max(0, gate.x - birdX, birdX - gate.x - width);
      const dy = Math.max(0, gate.gap / 2 - Math.abs(y - gate.center));
      if (!gate.broken && !gate.phased && !active[3] && Math.hypot(dx, dy) <= radius) {
        if (active[0] || active[4]) {
          const id = active[0] ? 0 : 4;
          active[id] = 0;
          gate.phased = id === 0;
          gate.broken = id === 4;
          shake = .16;
          kick = Math.sign(gate.center - y);
          stop = .055;
          ring(birdX, y, powers[id].color);
          burst(birdX, y, powers[id].color, 26, 146);
        } else hit = true;
      }
      if (hit) break;
      if (!gate.taken) {
        const distanceX = gate.x + width / 2 - birdX;
        if (active[1] && gate.power < 0 && distanceX < 155 && distanceX > -30)
          gate.pull = Math.min(1, gate.pull + dt * 3);
        gate.coinY = gate.center + (y - gate.center) * gate.pull;
        if (Math.hypot(distanceX * (1 - gate.pull), gate.coinY - y) < (gate.power < 0 ? 29 : 48)) {
          gate.taken = true;
          if (gate.power >= 0) activate(gate.power);
          else {
            if (++streak % 5 === 0) activate(5);
            scoreUp(Math.min(streak, 5), "#ffec82");
            pulse = .26;
            burst(birdX, y, "#ffdf69", 15, 112, 2);
          }
        }
      }
      if (!gate.passed && gate.x + width < birdX - radius) {
        gate.passed = true;
        if (active[3] && --active[3] === 0) velocity = -95;
        if (!gate.taken && gate.power < 0) streak = 0;
        scoreUp(1, "#ffffff");
        if (++passed % 5 === 0) {
          level++;
          banner = 1.12;
          burst(birdX, y, "#ffe9ff", 28, 170);
        }
      }
    }
    const tail = gates[gates.length - 1];
    if (tail.x <= 150) {
      const center = Math.max(158, Math.min(462, tail.base + Math.random() * 226 - 113));
      addGate(tail.x + 240, center);
    }
    if (gates[0].x < -width) gates.shift();
    if (hit) {
      death = .84;
      kick = y < 310 ? 1 : -1;
      stop = .065;
      slow = .34;
      ring(birdX, y, "#ffde98", 105);
      shake = .32;
      burst(birdX, y, "#ffab54", 45, 205);
      burst(birdX, y, "#fff4bd", 24, 130);
    }
  }

  function oval(cx: number, cy: number, rx: number, ry: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function box(cx: number, cy: number, width: number, height: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(cx, cy, width, height, r);
    ctx.fill();
  }
  function label(text: string, cx: number, cy: number, size: number, color: string) {
    ctx.font = `900 ${size}px system-ui`;
    ctx.fillStyle = "#201b4d";
    ctx.fillText(text, cx, cy + 2);
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy);
  }

  function horizon() {
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 390, 620);
    ctx.globalAlpha = night;
    ctx.fillStyle = dusk;
    ctx.fillRect(0, 0, 390, 620);
    ctx.globalAlpha = .35 + .65 * night;
    for (let i = 1; i < 58; i++) {
      ctx.fillStyle = "#ffffffbb";
      ctx.fillRect((i * 137 + 390 - distance * .015 % 390) % 390, i * i * 19 % 440, 2, 2);
    }
    ctx.globalAlpha = 1;
    oval(311, 150, 57, 57, "#ffdfb117");
    oval(311, 150, 46, 46, "#ffe5b52b");
    oval(311, 150, 36, 36, "#ffe79c");
    ctx.globalAlpha = night;
    oval(311, 150, 36, 36, "#fffdea");
    oval(327, 139, 32, 32, "#141742");
    ctx.globalAlpha = .46 - .29 * night;
    for (let i = 0; i < 7; i++) {
      const cx = 460 - (i * 143 + time * 7 + distance * .13) % 540, cy = 94 + i * 137 % 340;
      oval(cx, cy, 47, 10, "#ffdeef");
      oval(cx - 9, cy - 9, 21, 15, "#ffdeef");
      oval(cx + 16, cy - 5, 17, 13, "#ffdeef");
    }
    ctx.globalAlpha = 1;
    for (let layer = 0; layer < 3; layer++) {
      const offset = (distance * (.18 + layer * .14) + time * 3 + layer * 65) % 230;
      ctx.fillStyle = layer === 0 ? "#654c91" : layer === 1 ? "#3d3879" : "#222657";
      ctx.beginPath();
      ctx.moveTo(-offset, 620);
      for (let i = 0; i < 4; i++) {
        const start = i * 230 - offset, base = 534 + layer * 35;
        ctx.lineTo(start, base);
        ctx.quadraticCurveTo(start + 115, base - 150 + layer * 20, start + 230, base);
      }
      ctx.lineTo(390, 620);
      ctx.fill();
    }
  }

  function drawGate(gate: Gate) {
    const edge = gate.center - gate.gap / 2, bottom = edge + gate.gap;
    ctx.save();
    ctx.translate(gate.x, 0);
    if (gate.broken || gate.phased) ctx.globalAlpha = gate.phased ? .42 : .23;
    box(4, -8, width - 8, edge, 6, pillar);
    box(4, bottom + 8, width - 8, 620 - bottom, 6, pillar);
    for (let j = 0; j < 2; j++) {
      const cy = j ? bottom : edge - 17;
      box(0, cy, width, 17, 6, "#122f57");
      box(0, cy + 2, width, 12, 5, gate.swing ? "#ffabdd" : "#8afce0");
      box(7, cy + 4, width - 14, 3, 2, "#ffffffaa");
    }
    ctx.globalAlpha = 1;
    if (!gate.taken) {
      const p = powers[gate.power], color = p?.color ?? "#ffe05e";
      const rx = p ? 16 : 9 + Math.sin(time * 6) * 3;
      const cx = 29 - (gate.x + 29 - birdX) * gate.pull;
      ctx.globalCompositeOperation = "lighter";
      oval(cx, gate.coinY, 19, 19, color + "44");
      if (p) oval(cx, gate.coinY, 23 + Math.sin(time * 6) * 2, 23, color + "35");
      else for (let i = 0; i < 4; i++) {
        const t = (time * 2 + i / 4) % 1;
        oval(cx + 36 * t, gate.coinY + Math.sin(i + t * 5) * 10, 2 - t, 2 - t, "#ffe77cbb");
      }
      ctx.globalCompositeOperation = "source-over";
      oval(cx, gate.coinY, rx, p ? 16 : 13, color);
      oval(cx, gate.coinY, rx * .76, p ? 13 : 10, p ? "#272050" : "#ed912f");
      label(p?.icon ?? "✦", cx, gate.coinY, p ? 18 : 13, p ? color : "#fffde3");
    }
    ctx.restore();
  }

  function bird() {
    ctx.save();
    ctx.translate(birdX, playing ? y : 310 + Math.sin(time * 4) * 9);
    ctx.rotate(velocity * .00145);
    if (!playing) ctx.scale(1.45, 1.45);
    if (active[2]) ctx.scale(.62, .62);
    if (active[0]) {
      oval(-8, 0, 29, 21, "#ddb9ff90");
      ctx.globalAlpha = .8;
    }
    if (active[1]) {
      ctx.strokeStyle = powers[1].color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 32 + 4 * Math.sin(time * 7), -.9, .9);
      ctx.stroke();
    }
    if (active[3]) oval(-24, 0, 26 + 5 * Math.sin(time * 48), 8, "#ffac45");
    if (active[2] || active[5]) oval(0, 0, 21, 21, active[2] ? "#acff8388" : "#ffdb7788");
    if (active[4]) {
      oval(0, 0, 25, 25, "#67ffffcd");
      oval(0, 0, 22, 22, "#366eb9");
    }
    ctx.scale(1 + squash, 1 - squash);
    oval(14, 2, 9, 5, "#ff7d4b");
    oval(0, 0, 16, 15, "#e68345");
    oval(0, -2, 16, 14, "#ffdd62");
    oval(0, 5, 11, 8, "#fff1ae");
    oval(7, -5, 5, 6, "#fff");
    oval(8, -5, 2.6, 3.6, "#231b48");
    ctx.translate(-10, 0);
    ctx.rotate(playing ? velocity * .002 : Math.sin(time * 12) * .65);
    oval(-4, 1, 11, 7, "#d56a42");
    oval(-4, -1, 11, 6, "#ff964e");
    oval(-7, -3, 5, 2, "#ffc469");
    ctx.restore();
  }

  function draw(dt: number) {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate((w - 390 * scale) / 2, (h - 620 * scale) / 2);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, 390, 620);
    ctx.clip();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    horizon();
    if (active[5] || (pulse && !reduced)) {
      ctx.fillStyle = active[5] ? "#ff915426" : "#ffe78310";
      ctx.fillRect(0, 0, 390, 620);
    }
    ctx.save();
    if (!reduced) {
      ctx.translate(shake * (18 * Math.sin(time * 91) - 6), shake * (12 * Math.cos(time * 120) + kick * 10));
      ctx.translate(birdX, y);
      ctx.scale(1 + shake * .12, 1 + shake * .12);
      ctx.translate(-birdX, -y);
    }
    if (active[3] && !reduced) {
      ctx.fillStyle = "#fff1c566";
      for (let i = 0; i < 30; i++) ctx.fillRect(390 - (distance * 2 + i * 89) % 480, i * 137 % 620, 35 + i % 6 * 7, 2);
      for (let j = 1; j <= trail.length; j++) {
        ctx.globalAlpha = (9 - j) * .065;
        oval(birdX - j * 8, trail[(trailIndex + 8 - j) % 8], 16, 14, "#ffdd62");
      }
      ctx.globalAlpha = 1;
    }
    for (const gate of gates) drawGate(gate);
    waves(dt);
    particles(dt);
    if (!death) bird();
    ctx.restore();
    for (let j = labels.length - 1; j >= 0; j--) {
      const p = labels[j];
      p.y -= 80 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 5);
      ctx.save();
      ctx.translate(birdX + 16 + (.63 - p.life) * 64, p.y);
      ctx.rotate(reduced ? 0 : -.12);
      label(p.text, 0, 0, 19 + Math.min(6, streak) + Math.max(0, p.life - .48) * 45, active[5] ? "#ffafce" : p.color);
      ctx.restore();
      if ((p.life -= dt) <= 0) labels.splice(j, 1);
    }
    ctx.globalAlpha = 1;
    if (playing) {
      box(12, 13, 366, 45, 18, "#101432b8");
      label(`Level ${level}`, 69, 35, 19, "#ccfff7");
      label(String(score), 195, 35, 28, "#fff");
      label(`Coin ×${Math.max(1, Math.min(streak, 5))}`, 318, 35, 18, "#ffeb86");
      let slot = 0;
      for (let i = 0; i < powers.length; i++) {
        if (!active[i]) continue;
        const p = powers[i], cx = 14 + slot++ * 61;
        box(cx, 62, 58, 26, 9, "#171837df");
        label(p.icon + " " + p.name.split(" ")[0], cx + 29, 73, 11, p.color);
        box(cx + 3, 83, 52 * active[i] / p.duration, 3, 2, p.color);
      }
      if (notice > 0) label(powers[pickup].name.toUpperCase() + "!", 195, 110, 23, powers[pickup].color);
      else if (banner > 0) {
        ctx.globalAlpha = Math.min(1, banner * 3);
        label(`Level ${level}`, 195, 102 - 14 * (1 - banner), 29, "#fff8ca");
      }
    } else {
      label("Wing Wobble", 195, 213 + Math.sin(time * 2.5) * 5, 40, "#fff1a1");
      for (let i = 0; i < 4; i++) oval(158 + 47 * i, 302 - Math.sin(i * 1.2 + time * 2) * 13, 5, 7, "#ffe684");
      box(94, 389, 202, 56, 28, "#1b1647ce");
      label("Tap to start", 195, 417, 25 + Math.sin(time * 4) * 1.5, "#ffffff");
      label("Chain coins for up to ×5", 195, 480, 18, "#fff4dc");
    }
    if (!reduced && death > .64) {
      ctx.fillStyle = `rgba(255,227,176,${(death - .64) * 2.4})`;
      ctx.fillRect(0, 0, 390, 620);
    }
    ctx.restore();
  }

  function tick(now: number) {
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    const dt = stop > 0 ? 0 : slow > 0 ? real * .52 : real;
    stop -= real;
    slow -= real;
    pulse = Math.max(0, pulse - real);
    flash -= real;
    notice -= dt;
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt);
    squash = Math.max(0, squash - dt * 1.7);
    banner -= dt;
    night += (Math.min(score / 35, 1) - night) * dt * 2;
    if (death) {
      death -= dt;
      if (death <= 0) {
        cleanup();
        gameOver("Flight over");
        return;
      }
    } else if (playing) fly(dt);
    draw(dt);
    if (!reduced && flash > 0) {
      ctx.save();
      ctx.globalAlpha = flash * 1.7;
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    frame = requestAnimationFrame(tick);
  }

  function flap(e: Event) {
    e.preventDefault();
    if (death || active[3]) return;
    if (!playing) {
      playing = true;
      banner = 1;
      y += Math.sin(time * 4) * 9;
    }
    velocity = -335;
    squash = .25;
    burst(birdX - 10, y + 10, "#fff2be", 6, 75, 1);
  }
  function cleanup() {
    events.abort();
    cancelAnimationFrame(frame);
  }
  canvas.addEventListener("pointerdown", flap, { signal });
  window.addEventListener("keydown", e => {
    if (!e.repeat && (e.code === "Space" || e.key === "ArrowUp")) flap(e);
  }, { signal });
  addGate(390, 310);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
