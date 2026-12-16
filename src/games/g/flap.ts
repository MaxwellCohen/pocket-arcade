import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const scale = Math.min(w / 390, h / 620);
  const birdX = 88, radius = 13, width = 58;
  let y = 310, velocity = 0, score = 0, frame = 0, last = performance.now();
  let time = 0, distance = 0, playing = false, death = 0, squash = 0, shake = 0;
  let passed = 0, level = 1, banner = 0, streak = 0, night = 0, shield = false;
  type Gate = { x: number; base: number; center: number; gap: number; swing: number; passed: boolean; taken: boolean; shield: boolean; broken: boolean };
  const gates: Gate[] = [];
  const sparks: { x: number; y: number; vx: number; vy: number; color: string; life: number }[] = [];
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
    gates.push({ x, base, center: base, gap: Math.max(144, 188 - passed * 2),
      swing: level >= 2 && Math.random() < .45 ? 25 : 0, passed: false, taken: false,
      shield: !shield && passed >= 2 && Math.random() < .14, broken: false });
  }

  function burst(cx: number, cy: number, color: string, count: number, speed: number) {
    for (let j = 0; j < count && sparks.length < 180; j++) {
      const a = Math.random() * 6.28, v = (.4 + Math.random()) * speed;
      sparks.push({ x: cx, y: cy, vx: Math.cos(a) * v - 36, vy: Math.sin(a) * v, color, life: .64 });
    }
  }

  function scoreUp(points: number, color: string) {
    setScore(score += points);
    labels.push({ text: `+${points}`, y: y - 17, color, life: .63 });
  }

  function fly(dt: number) {
    velocity = Math.min(450, velocity + 1050 * dt);
    y += velocity * dt;
    const travel = (145 + Math.min(67, passed * 3)) * dt;
    distance += travel;
    let hit = y <= radius + 3 || y >= 617 - radius;
    for (const gate of gates) {
      gate.x -= travel;
      gate.center = gate.base + gate.swing * Math.sin(time * 2);
      const dx = Math.max(0, gate.x - birdX, birdX - gate.x - width);
      const dy = Math.max(0, gate.gap / 2 - Math.abs(y - gate.center));
      if (!gate.broken && Math.hypot(dx, dy) <= radius) {
        if (shield) {
          shield = false;
          gate.broken = true;
          shake = .16;
          burst(birdX, y, "#64fff5", 26, 146);
        } else hit = true;
      }
      if (hit) break;
      if (!gate.taken && Math.hypot(gate.x + width / 2 - birdX, gate.center - y) < 29) {
        gate.taken = true;
        if (gate.shield) {
          shield = true;
          labels.push({ text: "Shield", y: y - 16, color: "#81ffff", life: .63 });
        } else {
          streak++;
          scoreUp(Math.min(streak, 5), "#ffec82");
        }
        burst(birdX, y, gate.shield ? "#76ffff" : "#ffdf69", 15, 112);
      }
      if (!gate.passed && gate.x + width < birdX - radius) {
        gate.passed = true;
        if (!gate.taken && !gate.shield) streak = 0;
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
    if (gate.broken) ctx.globalAlpha = .23;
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
      const color = gate.shield ? "#69fafa" : "#ffe05e";
      const rx = gate.shield ? 13 : 9 + Math.sin(time * 6) * 3;
      oval(29, gate.center, 18, 18, color + "44");
      oval(29, gate.center, rx, 13, color);
      oval(29, gate.center, rx * .7, 10, gate.shield ? "#3275ad" : "#ed912f");
      label(gate.shield ? "◆" : "✦", 29, gate.center, 13, "#fffde3");
    }
    ctx.restore();
  }

  function bird() {
    ctx.save();
    ctx.translate(birdX, playing ? y : 310 + Math.sin(time * 4) * 9);
    ctx.rotate(velocity * .00145);
    if (!playing) ctx.scale(1.45, 1.45);
    if (shield) {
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
    ctx.translate(shake * 18 * Math.sin(time * 91), shake * 12 * Math.cos(time * 120));
    for (const gate of gates) drawGate(gate);
    if (!death) bird();
    for (let j = sparks.length - 1; j >= 0; j--) {
      const p = sparks[j];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 280 * dt;
      oval(p.x, p.y, p.life * 6, p.life * 4, p.color);
      if ((p.life -= dt) <= 0) sparks.splice(j, 1);
    }
    for (let j = labels.length - 1; j >= 0; j--) {
      const p = labels[j];
      p.y -= 80 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 5);
      label(p.text, birdX + 16 + (.63 - p.life) * 64, p.y, 22, p.color);
      if ((p.life -= dt) <= 0) labels.splice(j, 1);
    }
    ctx.globalAlpha = 1;
    if (playing) {
      box(12, 13, 366, 45, 18, "#101432b8");
      label(`Level ${level}`, 69, 35, 19, "#ccfff7");
      label(String(score), 195, 35, 28, "#fff");
      label(shield ? "◆ Shield" : `Coin ×${Math.max(1, Math.min(streak, 5))}`, 318, 35, 18, shield ? "#79fbff" : "#ffeb86");
      if (banner > 0) {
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
    if (death > .64) {
      ctx.fillStyle = `rgba(255,227,176,${(death - .64) * 2.4})`;
      ctx.fillRect(0, 0, 390, 620);
    }
    ctx.restore();
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(.04, (now - last) / 1000));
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
    frame = requestAnimationFrame(tick);
  }

  function flap(e: Event) {
    e.preventDefault();
    if (death) return;
    if (!playing) {
      playing = true;
      banner = 1;
      y += Math.sin(time * 4) * 9;
    }
    velocity = -335;
    squash = .25;
    burst(birdX - 10, y + 10, "#fff2be", 5, 60);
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
