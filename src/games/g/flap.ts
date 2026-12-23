import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, ball, block, coin, hud, powerOrb, powerRow, rrect, text, type ActivePower } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Fly the gates, chain coins for up to x5." },
    { id: "storm", name: "Storm", desc: "Gates sway and gusts shove you up or down." },
    { id: "coins", name: "Coin Hunt", desc: "Only coins score. Grab as many as you can before time runs out." },
  ],
  howTo: ["Tap or press Space to flap.", "Weave through the gates and grab power-ups.", "Skim the edge of a gate for a close call bonus."],
  keys: ["Space, ↑ or click to flap"],
};

// Difficulty table: gap = opening size, speed = scroll multiplier, power = gates between power-ups,
// grace = hitbox forgiveness (px), shield = free shield at start, gust = storm gust force, time = Coin Hunt seconds.
const CFG = {
  easy: { gap: 214, minGap: 172, speed: 0.82, power: [6, 3], grace: 3, shield: 1, gust: 50, time: 80 },
  normal: { gap: 198, minGap: 156, speed: 0.94, power: [9, 4], grace: 1, shield: 0, gust: 85, time: 60 },
  hard: { gap: 186, minGap: 150, speed: 1.0, power: [13, 4], grace: 1.2, shield: 0, gust: 250, time: 45 },
} as const;

const start: StartGame = ({ canvas, ctx, w, h, theme, mode, difficulty, setScore, gameOver, haptic, isPaused, random, skin }) => {
  const events = new AbortController();
  const { signal } = events;
  const cfg = CFG[difficulty];
  const fx = new Fx();
  const scale = Math.min(w / 390, h / 620);
  // Sky and hills above and below the 390 × 620 field, up to the screen edges.
  const spare = (h / scale - 620) / 2;
  const birdX = 88, width = 58;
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
  active[4] = cfg.shield;
  let generated = 0, nextPower = 3, power = Math.floor(random() * 5);
  let radius = 13;
  const trail = new Float32Array(8);
  let trailIndex = 0;
  let y = 310, velocity = 0, score = 0, frame = 0, last = performance.now();
  const buzzRank = { tap: 0, hit: 1, big: 2 };
  let lastBuzz = 0, lastBuzzRank = 0;
  function buzz(kind: "tap" | "hit" | "big") {
    const t = performance.now();
    if (t - lastBuzz < 100 && buzzRank[kind] <= lastBuzzRank) return;
    lastBuzz = t;
    lastBuzzRank = buzzRank[kind];
    haptic(kind);
  }
  let time = 0, distance = 0, playing = false, death = 0, crashed = false, deathMsg = "Flight over", squash = 0, spark = -1;
  const coat = skin === 1 ? "#d5e2f0" : skin === 2 ? "#f0c14a" : "#ffdd62";
  const belly = skin === 1 ? "#f7fbff" : skin === 2 ? "#fff3c4" : "#fff1ae";
  const wing = skin === 1 ? "#a8bdd4" : skin === 2 ? "#c98420" : "#ff964e";
  const wingDeep = skin === 1 ? "#7e94b0" : skin === 2 ? "#8a5e12" : "#d56a42";
  const beak = skin === 1 ? "#c5d4e4" : skin === 2 ? "#e09a28" : "#ff7d4b";
  const wingHi = skin === 1 ? "#eef4fb" : skin === 2 ? "#ffe7a8" : "#ffc469";

  let passed = 0, level = 1, streak = 0;
  let ready = 1.1, goShown = false;
  let timeLeft: number = cfg.time;
  let gustPhase = 0, gustT = 4, gustDir = 1;
  const storm = mode === "storm", coins = mode === "coins";
  type Gate = { x: number; base: number; center: number; gap: number; swing: number; phase: number; off: number; passed: boolean; taken: boolean; power: number; broken: boolean; phased: boolean; coinY: number; pull: number; room: number };
  const gates: Gate[] = [];
  const pillar = ctx.createLinearGradient(0, 0, width, 0);
  pillar.addColorStop(0, C.panelHi);
  pillar.addColorStop(0.5, C.panel);
  pillar.addColorStop(1, C.bgDeep);

  function addGate(x: number, base: number) {
    const special = ++generated >= nextPower;
    if (special) {
      nextPower = generated + cfg.power[0] + Math.floor(random() * cfg.power[1]);
      power = (power + 1) % 5;
      if (active[power]) power = (power + 1) % 5;
    }
    const gap = Math.max(cfg.minGap, cfg.gap - passed * 2);
    gates.push({
      x, base, center: base, gap,
      swing: storm ? 22 + random() * 18 : level >= 2 && random() < 0.45 ? 25 : 0,
      phase: storm ? random() * 6.28 : 0,
      off: coins && !special ? (random() - 0.5) * gap * 0.5 : 0,
      passed: false, taken: false, power: special ? power : -1, broken: false, phased: false, coinY: base, pull: 0, room: 99,
    });
  }

  function activate(id: number) {
    const p = powers[id];
    active[id] = p.duration;
    fx.pickup(birdX, y, p.name, p.color);
    buzz("tap");
    if (id === 3) trail.fill(y);
  }

  function scoreUp(points: number, color: string) {
    if (active[5]) points *= 2;
    setScore((score += points));
    buzz("tap");
    fx.popup(birdX + 30, y - 18, `+${points}`, active[5] ? "#ffafce" : color, points > 2);
  }

  function endRun(msg: string, crash: boolean) {
    death = crash ? 0.84 : 0.6;
    buzz("big");
    crashed = crash;
    deathMsg = msg;
  }

  function fly(dt: number) {
    for (const id of timed) active[id] = Math.max(0, active[id] - dt);
    radius = (active[2] ? 8 : 13) + cfg.grace;
    if (storm) {
      gustT -= dt;
      if (gustT <= 0) {
        if (gustPhase === 0) {
          gustPhase = 1;
          gustT = 0.9;
          gustDir = random() < 0.5 ? -1 : 1;
          fx.banner(gustDir < 0 ? "UPDRAFT!" : "DOWNDRAFT!", C.info);
        } else if (gustPhase === 1) {
          gustPhase = 2;
          gustT = 1.3;
        } else {
          gustPhase = 0;
          gustT = 3 + random() * 3;
        }
      }
    }
    if (active[3]) {
      const target = gates.find((g) => !g.passed);
      velocity = target ? (target.center - y) * 8 : 0;
      if (dt) {
        trail[trailIndex++ % trail.length] = y;
        fx.burst(birdX - 24, y + 3, "#ffae50", 1, 25);
      }
    } else {
      velocity = Math.max(-520, Math.min(450, velocity + 1050 * dt));
      if (gustPhase === 2) velocity += gustDir * cfg.gust * dt;
    }
    y += velocity * dt;
    const travel = (145 + Math.min(67, passed * 3)) * cfg.speed * dt * (active[3] ? 1.9 : 1);
    distance += travel;
    let hit = y <= radius + 3 || y >= 617 - radius;
    for (const gate of gates) {
      gate.x -= travel;
      gate.center = gate.base + gate.swing * Math.sin(time * 2 + gate.phase);
      const dx = Math.max(0, gate.x - birdX, birdX - gate.x - width);
      const dy = Math.max(0, gate.gap / 2 - Math.abs(y - gate.center));
      if (!gate.broken && !gate.phased && !active[3] && Math.hypot(dx, dy) <= radius) {
        if (active[0] || active[4]) {
          const id = active[0] ? 0 : 4;
          active[id] = 0;
          gate.phased = id === 0;
          gate.broken = id === 4;
          buzz("hit");
          fx.shake(7);
          fx.hitStop(0.055);
          fx.ring(birdX, y, powers[id].color, 70);
          fx.burst(birdX, y, powers[id].color, 26, 146);
        } else hit = true;
      }
      if (hit) break;
      if (!dx && !active[3]) gate.room = Math.min(gate.room, dy - radius);
      if (!gate.taken) {
        const distanceX = gate.x + width / 2 - birdX;
        const cy = gate.center + gate.off;
        if (active[1] && gate.power < 0 && distanceX < 155 && distanceX > -30)
          gate.pull = Math.min(1, gate.pull + dt * 3);
        gate.coinY = cy + (y - cy) * gate.pull;
        if (Math.hypot(distanceX * (1 - gate.pull), gate.coinY - y) < (gate.power < 0 ? 29 : 48)) {
          gate.taken = true;
          if (gate.power >= 0) activate(gate.power);
          else {
            if (++streak % 5 === 0) activate(5);
            scoreUp(Math.min(streak, 5), "#ffec82");
            fx.burst(birdX, y, "#ffdf69", 15, 112);
          }
        }
      }
      if (!gate.passed && gate.x + width < birdX - radius) {
        gate.passed = true;
        if (active[3] && --active[3] === 0) velocity = -95;
        if (!gate.taken && gate.power < 0) streak = 0;
        if (!coins) scoreUp(1, "#ffffff");
        if (gate.room < 13 && !gate.broken && !gate.phased) {
          // A close call pays points, or time where only coins score.
          fx.hitStop(0.04);
          fx.ring(birdX, y, C.gold, 60);
          if (coins) timeLeft += 1;
          else setScore((score += active[5] ? 4 : 2));
          fx.popup(birdX + 60, y - 44, `CLOSE CALL! +${coins ? "1s" : active[5] ? 4 : 2}`, C.gold, true);
        }
        if (++passed % 5 === 0) {
          level++;
          fx.banner(`LEVEL ${level}`, C.ink);
          fx.burst(birdX, y, "#ffe9ff", 28, 170);
        }
      }
    }
    const tail = gates[gates.length - 1];
    if (tail.x <= 150) {
      const lo = storm ? 175 : 158, hi = storm ? 445 : 462;
      addGate(tail.x + 240, Math.max(lo, Math.min(hi, tail.base + random() * 226 - 113)));
    }
    if (gates[0].x < -width) gates.shift();
    if (hit) {
      fx.impact(birdX, y, "#ffab54", 1.2);
      fx.slowMo(0.34);
      endRun("Flight over", true);
      return;
    }
    if (coins && (timeLeft -= dt) <= 0) {
      timeLeft = 0;
      fx.banner("TIME!", C.warn);
      endRun("Time's up!", false);
    }
  }

  function oval(cx: number, cy: number, rx: number, ry: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function slab(x: number, y0: number, bw: number, bh: number, r: number, color: string | CanvasGradient) {
    rrect(ctx, x, y0, bw, bh, r);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function scenery() {
    ctx.globalAlpha = 1;
    oval(311, 150, 57, 57, theme.b + "14");
    oval(311, 150, 46, 46, theme.b + "22");
    oval(311, 150, 36, 36, theme.b + "66");
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 7; i++) {
      const cx = 460 - (i * 143 + time * 7 + distance * 0.13) % 540, cy = 94 + i * 137 % 340;
      oval(cx, cy, 47, 10, "#ffffff");
      oval(cx - 9, cy - 9, 21, 15, "#ffffff");
      oval(cx + 16, cy - 5, 17, 13, "#ffffff");
    }
    ctx.globalAlpha = 1;
    for (let layer = 0; layer < 3; layer++) {
      const offset = (distance * (0.18 + layer * 0.14) + time * 3 + layer * 65) % 230;
      ctx.fillStyle = layer === 0 ? "#2a2656" : layer === 1 ? "#1d1b40" : "#14152e";
      ctx.beginPath();
      ctx.moveTo(-offset, 620 + spare);
      for (let i = 0; i < 4; i++) {
        const s = i * 230 - offset, base = 534 + layer * 35;
        ctx.lineTo(s, base);
        ctx.quadraticCurveTo(s + 115, base - 150 + layer * 20, s + 230, base);
      }
      ctx.lineTo(390, 620 + spare);
      ctx.fill();
    }
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 2;
    if (gustPhase) {
      ctx.globalAlpha = gustPhase === 2 ? 0.3 : 0.12 + 0.08 * Math.sin(time * 14);
      ctx.strokeStyle = C.info;
      for (let i = 0; i < 16; i++) {
        const gx = 12 + i * 24.5;
        const gy = (((i * 97 + time * gustDir * 520) % 700) + 700) % 700 - 40;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx, gy + 38);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      text(ctx, gustDir < 0 ? "▲" : "▼", 366, 310, 26, C.info, { alpha: gustPhase === 2 ? 0.9 : 0.4 + 0.3 * Math.sin(time * 14) });
    }
  }

  function drawGate(gate: Gate) {
    const edge = gate.center - gate.gap / 2, bottom = edge + gate.gap;
    const cap = gate.swing ? C.pink : theme.a;
    ctx.save();
    ctx.translate(gate.x, 0);
    if (gate.broken || gate.phased) ctx.globalAlpha = gate.phased ? 0.42 : 0.23;
    slab(4, -400, width - 8, edge + 400, 6, pillar);
    slab(4, bottom + 8, width - 8, 1000, 6, pillar);
    for (let j = 0; j < 2; j++) {
      const cy = j ? bottom : edge - 17;
      block(ctx, 0, cy, width, 17, cap, { r: 6 });
    }
    ctx.globalAlpha = 1;
    if (!gate.taken) {
      const p = powers[gate.power];
      const cx = 29 - (gate.x + 29 - birdX) * gate.pull;
      if (p) powerOrb(ctx, cx, gate.coinY, 17, p.icon, p.color, time);
      else {
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 4; i++) {
          const t = (time * 2 + i / 4) % 1;
          oval(cx + 36 * t, gate.coinY + Math.sin(i + t * 5) * 10, 2 - t, 2 - t, "#ffe77cbb");
        }
        ctx.globalCompositeOperation = "source-over";
        coin(ctx, cx, gate.coinY, 12, time);
      }
    }
    ctx.restore();
  }

  function bird() {
    ctx.save();
    ctx.translate(birdX, playing ? y : 310 + Math.sin(time * 4) * 9);
    ctx.rotate(velocity * 0.00145);
    if (active[2]) ctx.scale(0.62, 0.62);
    if (active[0]) {
      oval(-8, 0, 29, 21, "#ddb9ff90");
      ctx.globalAlpha = 0.8;
    }
    if (active[1]) {
      ctx.strokeStyle = powers[1].color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 32 + 4 * Math.sin(time * 7), -0.9, 0.9);
      ctx.stroke();
    }
    if (active[3]) oval(-24, 0, 26 + 5 * Math.sin(time * 48), 8, "#ffac45");
    if (active[2] || active[5]) oval(0, 0, 21, 21, active[2] ? "#acff8388" : "#ffdb7788");
    if (active[4]) {
      oval(0, 0, 25, 25, "#67ffffcd");
      oval(0, 0, 22, 22, "#366eb9");
    }
    ctx.scale(1 + squash, 1 - squash);
    oval(14, 2, 9, 5, beak);
    ball(ctx, 0, 0, 16, coat, 15);
    oval(0, 5, 11, 8, belly);
    oval(7, -5, 5, 6, "#fff");
    oval(8, -5, 2.6, 3.6, "#231b48");
    ctx.translate(-10, 0);
    ctx.rotate(playing ? velocity * 0.002 : Math.sin(time * 12) * 0.65);
    oval(-4, 1, 11, 7, wingDeep);
    oval(-4, -1, 11, 6, wing);
    oval(-7, -3, 5, 2, wingHi);
    ctx.restore();
  }

  function draw() {
    backdrop(ctx, w, h, time, theme, { level });
    ctx.save();
    ctx.translate((w - 390 * scale) / 2, (h - 620 * scale) / 2);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, -spare, 390, 620 + spare * 2);
    ctx.clip();
    scenery();
    if (active[5]) {
      ctx.fillStyle = "#ff915420";
      ctx.fillRect(0, -spare, 390, 620 + spare * 2);
    }
    ctx.save();
    fx.camera(ctx, 195, 310);
    if (active[3]) {
      ctx.fillStyle = "#fff1c566";
      for (let i = 0; i < 30; i++) ctx.fillRect(390 - (distance * 2 + i * 89) % 480, i * 137 % 620, 35 + i % 6 * 7, 2);
      for (let j = 1; j <= trail.length; j++) {
        ctx.globalAlpha = (9 - j) * 0.065;
        oval(birdX - j * 8, trail[(trailIndex + 8 - j) % 8], 16, 14, "#ffdd62");
      }
      ctx.globalAlpha = 1;
    }
    for (const gate of gates) drawGate(gate);
    if (!crashed) {
      bird();
      if (skin === 2) {
        const mark = time * 8 | 0;
        if (mark !== spark) { spark = mark; fx.burst(birdX - 14, playing ? y : 310, "#fff6c8", 3, 40); }
      }
    }
    fx.drawWorld(ctx);
    ctx.restore();
    const below = hud(ctx, 390, theme, {
      left: `Level ${level}`,
      center: coins ? `${Math.ceil(timeLeft)}s` : String(score),
      right: `Coin ×${Math.max(1, Math.min(streak, 5))}`,
    }, 8 - spare);
    const items: ActivePower[] = [];
    for (let i = 0; i < powers.length; i++) if (active[i]) items.push({ icon: powers[i].icon, color: powers[i].color, frac: active[i] / powers[i].duration });
    if (items.length) powerRow(ctx, 195, below + 15, items);
    ctx.restore();
    ctx.save();
    ctx.scale(scale, scale);
    fx.drawOverlay(ctx, w / scale, h / scale);
    ctx.restore();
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
    time += dt;
    squash = Math.max(0, squash - dt * 1.7);
    if (death) {
      death -= real;
      if (death <= 0) {
        cleanup();
        gameOver(deathMsg);
        return;
      }
    } else if (ready > 0) {
      ready -= real;
      if (!goShown && ready <= 0.5) {
        goShown = true;
        fx.banner("GO!", C.good);
      }
      if (ready <= 0) {
        playing = true;
        y = 310 + Math.sin(time * 4) * 9;
        velocity = -300;
      }
    } else if (playing) fly(dt);
    draw();
    frame = requestAnimationFrame(tick);
  }

  function flap(e: Event) {
    if (isPaused()) return;
    e.preventDefault();
    if (death || active[3] || !playing) return;
    velocity = -335;
    squash = 0.25;
    fx.burst(birdX - 10, y + 10, "#fff2be", 6, 75);
  }
  function cleanup() {
    events.abort();
    cancelAnimationFrame(frame);
  }
  canvas.addEventListener("pointerdown", flap, { signal });
  window.addEventListener("keydown", (e) => {
    if (!e.repeat && (e.code === "Space" || e.key === "ArrowUp")) flap(e);
  }, { signal });
  addGate(390, 310);
  fx.banner("READY", theme.a);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
