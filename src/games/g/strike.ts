import type { StartGame } from "../types";

type Kind = "wing" | "swoop" | "sweep" | "turret" | "diver" | "boss";
type Drop = "P" | "S" | "B";
type Point = { x: number; y: number };
type Enemy = Point & {
  kind: Kind; origin: number; side: number; age: number; hp: number; max: number;
  radius: number; fire: number; volley: number; angle: number; flash: number; weak: number;
};
type Shot = Point & { vx: number; vy: number; kind: "bolt" | "laser" | "missile" | "orb"; radius: number };
type Spark = Point & { vx: number; vy: number; life: number; max: number; color: string };

const tau = Math.PI * 2;
const { sin, cos, random, hypot } = Math;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const cyan = "#42faff", mint = "#4fffc5", gold = "#ffce56", pink = "#ff427a";
const colors = { wing: pink, swoop: "#b385ff", sweep: gold, turret: "#ff783c", diver: "#aaff55", boss: "#ff497d" };
const palettes = [
  ["#803cf7", "#1283fc", "#64ddff"], ["#fc3485", "#7138f7", "#ffac78"],
  ["#0879e8", "#0ddaa6", "#6affda"], ["#ee632d", "#ae227f", "#ffdf77"],
];
const waves = [
  "V", "L", "R", "D", "T", "X", "VD", "LR",
  "TX", "DV", "RL", "TD", "VX", "LRD", "TV", "XX",
];
const loot: Drop[] = ["P", "P", "S", "P", "B", "P", "S", "B"];

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 540);
  const W = 360, H = h / scale, left = (w - W * scale) / 2;
  const bombR = clamp(26 / scale, 30, 45), bombX = W - bombR - 12, bombY = H - bombR - 12;
  const input = new AbortController();
  const keys = new Set<string>();
  let pointer = -1, lastX = 0, lastY = 0, tapped = -Infinity, tapX = 0, tapY = 0;
  let press = 0, travel = 0;
  let mode: "intro" | "flight" | "clear" | "dead" = "intro";
  let time = 0, elapsed = 0, stage = 1, wave = 0, speed = 1, banner = 0;
  let px = 180, py = H * .8, lives = 3, invincible = 0, shield = false, level = 1, bombs = 2;
  let cooldown = 0, salvo = 0, score = 0, kills = 0, chain = 0, chainTime = 0;
  let shake = 0, flash = 0, boss: Enemy | undefined;
  let frame = 0, last = performance.now();
  const enemies: Enemy[] = [];
  const drops: (Point & { kind: Drop })[] = [];
  const labels: (Point & { text: string; color: string; life: number })[] = [];
  const rings: (Point & { size: number; color: string; t: number })[] = [];
  const shots: Shot[] = [], sparks: Spark[] = [];
  const ammo = Array.from({ length: 480 }, (): Shot => ({ x: 0, y: 0, vx: 0, vy: 0, kind: "bolt", radius: 0 }));
  const dust = Array.from({ length: 250 }, (): Spark => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 0, color: "" }));

  function recycle<T>(active: T[], pool: T[], i: number) {
    pool.push(active[i]);
    const tail = active.pop()!;
    if (i < active.length) active[i] = tail;
  }

  function burst(x: number, y: number, color: string, count: number, size: number) {
    if (size) rings.push({ x, y, size, color, t: 0 });
    for (let i = 0; i < count && dust.length; i++) {
      const p = dust.pop()!, a = random() * tau, v = (40 + random() * 140) * (size > 70 ? 2 : 1);
      p.x = x; p.y = y; p.vx = cos(a) * v; p.vy = sin(a) * v;
      p.life = p.max = (.15 + random() * .45) * (size ? 1 : .35);
      p.color = i % 4 ? color : "#fff";
      sparks.push(p);
    }
  }

  function shoot(kind: Shot["kind"], x: number, y: number, angle: number, v: number) {
    const s = ammo.pop();
    if (!s) return;
    s.kind = kind; s.x = x; s.y = y;
    s.vx = cos(angle) * v; s.vy = sin(angle) * v;
    s.radius = kind === "orb" ? 4 : 3;
    shots.push(s);
  }

  function fire() {
    const up = -Math.PI / 2, v = H * 1.14;
    if (level !== 2) shoot("bolt", px, py - 15, up, v);
    for (const d of [-1, 1]) {
      if (level >= 2) shoot("bolt", px + d * 6, py - 9, up + d * (level === 2 ? 0 : .135), v);
      if (level >= 4) shoot("laser", px + d * 15, py, up, v * 1.16);
      if (level === 5) {
        shoot("bolt", px + d * 9, py, up + d * .32, v);
        if (salvo % 4 === 0) shoot("missile", px + d * 15, py, up + d * .95, v * .55);
      }
    }
    salvo++;
    cooldown = .135;
  }

  function spawn(kind: Kind, origin: number, side: number, delay: number) {
    const hp = kind === "boss" ? 220 + 55 * stage : kind === "turret" ? 10 : kind === "diver" ? 1 : 2;
    const radius = kind === "boss" ? 48 : kind === "turret" ? 18 : kind === "diver" ? 10 : 13;
    const e = { kind, origin, side, x: origin, y: -100, age: -delay, hp, max: hp, radius,
      fire: kind === "boss" ? 1.65 : .95 + random() * .6, volley: 0, angle: 0, flash: 0, weak: 0 };
    enemies.push(e);
    if (kind === "boss") boss = e;
  }

  function formation(pattern: string) {
    for (let j = 0; j < pattern.length; j++) {
      const delay = j * .95, side = (stage + wave + j) % 2 ? 1 : -1;
      switch (pattern[j]) {
        case "V":
          for (let i = -2; i <= 2; i++) spawn("wing", 180 + i * 55, side, delay + Math.abs(i) * .36);
          break;
        case "L": case "R":
          for (let i = 0; i < 5; i++) spawn("swoop", 180, pattern[j] === "L" ? -1 : 1, delay + i * .29);
          break;
        case "D":
          for (let i = 0; i < 4; i++) spawn("diver", 180 + side * (i % 2 ? 1 : -1) * (135 - i * 23), side, delay + i * .62);
          break;
        case "T":
          for (const d of [-1, 1]) spawn("turret", 180 + d * 100, d, delay);
          break;
        case "X":
          for (let i = 0; i < 4; i++) spawn("sweep", 180, side, delay + i * .34);
      }
    }
  }

  function attack(e: Enemy) {
    const aim = Math.atan2(py - e.y, px - e.x);
    const v = (130 + stage * 3) * Math.min(1.25, H / 640);
    const fan = (a: number, n: number, gap: number, velocity: number) => {
      for (let i = 0; i < n; i++) shoot("orb", e.x, e.y + 6, a + (i - (n - 1) / 2) * gap, velocity);
    };
    if (e.kind === "boss") {
      const ratio = e.hp / e.max;
      if (ratio > .66) {
        fan(aim, 5, .24, v);
        e.fire = .9;
      } else if (ratio > .33) {
        fan(e.volley * .21, 8, tau / 8, v * .79);
        e.fire = .32;
      } else {
        for (const d of [-1, 1]) {
          const x = e.x + d * 47;
          shoot("orb", x, e.y, Math.atan2(py - e.y, px - x), v * 1.12);
        }
        fan(Math.PI / 2 + sin(e.volley * .8) * .5, 7, .28, v * .82);
        e.fire = .64;
      }
    } else if (e.kind === "turret") {
      fan(aim, 3, .29, v * .87);
      e.fire = 1.8;
    } else {
      fan(aim, 1, 0, v);
      e.fire = 10;
    }
    e.volley++;
  }

  function move(e: Enemy, dt: number) {
    e.age += dt * speed;
    if (e.age < 0) return;
    const t = e.age, d = e.side;
    e.flash -= dt; e.weak -= dt;
    switch (e.kind) {
      case "wing":
        e.x = e.origin + d * sin(t * 2) * 32;
        e.y = -20 + t * H * .205;
        break;
      case "swoop":
        e.x = 180 + d * cos(t * 1.42) * 136;
        e.angle = d * sin(t * 1.42) * .75;
        e.y = -20 + t * H * .23;
        break;
      case "sweep":
        e.x = 180 + d * (205 - t * 136);
        e.y = H * (.14 + .18 * sin(t) + .06 * t);
        e.angle = d * 1.2;
        break;
      case "turret":
        e.y = -25 + t * H * .114;
        e.angle = t * d;
        break;
      case "diver":
        if (t < .9) {
          e.y = -20 + t * H * .285;
          e.angle = Math.atan2(e.x - px, Math.max(70, py - e.y));
        } else {
          e.x -= sin(e.angle) * H * .53 * dt * speed;
          e.y += cos(e.angle) * H * .53 * dt * speed;
        }
        return;
      case "boss":
        e.x = 180 + 91 * sin(t * 1.05) * Math.min(1, t / 2);
        e.y = H * .2 + 22 * sin(t * 1.7) - 240 * Math.max(0, 1 - t / 1.5) ** 2;
        if (t % 4 < 1.15 && t > 2) e.weak = .08;
        break;
    }
    e.fire -= dt * speed;
    if (e.fire <= 0 && e.x > 0 && e.x < W && e.y > 0 && (e === boss || e.y < py - 65)) attack(e);
  }

  function clearShots(all = false) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (all || s.kind === "orb") {
        if (s.kind === "orb") burst(s.x, s.y, pink, 2, 0);
        recycle(shots, ammo, i);
      }
    }
  }

  function award(x: number, y: number, points: number) {
    score += points;
    setScore(score);
    labels.push({ x: clamp(x, 28, 332), y, text: "+" + points, color: gold, life: .78 });
  }

  function damage(e: Enemy, amount: number) {
    e.flash = .075;
    e.hp -= amount;
    if (e.hp > 0) return;
    enemies.splice(enemies.indexOf(e), 1);
    const big = e === boss, heavy = e.kind === "turret";
    burst(e.x, e.y, colors[e.kind], big ? 125 : heavy ? 34 : 15, big ? 210 : heavy ? 54 : 29);
    if (big) {
      award(e.x, e.y, 5000 * stage);
      mode = "clear"; banner = 2.8; shake = 14; flash = .48;
      clearShots(true);
      enemies.length = 0; boss = undefined;
      return;
    }
    if (heavy) shake = 5;
    chain = Math.min(8, chain + 1); chainTime = 1.9;
    award(e.x, e.y, (heavy ? 300 : e.kind === "diver" ? 75 : 100) * chain);
    if (++kills % 4 === 0) drops.push({ x: e.x, y: e.y, kind: loot[(kills / 4 - 1) % loot.length] });
  }

  function bomb() {
    if (!bombs || mode !== "flight") return;
    bombs--; shake = 9; flash = .28;
    invincible = Math.max(.75, invincible);
    clearShots();
    burst(px, py, cyan, 65, H * 1.15);
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.age >= 0 && e.y > -e.radius && e.x > -e.radius && e.x < W + e.radius) damage(e, 40);
    }
  }

  function hit() {
    if (invincible > 0 || mode !== "flight") return;
    shake = 7;
    if (shield) {
      shield = false; invincible = 1.2;
      burst(px, py, mint, 23, 56);
      return;
    }
    lives--; level = Math.max(1, level - 1);
    invincible = 2.35; flash = .22;
    burst(px, py, gold, lives ? 38 : 135, lives ? 68 : 160);
    if (!lives) { mode = "dead"; banner = 1.05; shake = 13; }
  }

  function collisions(s: Shot) {
    if (s.kind === "orb") {
      if (hypot(s.x - px, s.y - py) >= s.radius + 3) return false;
      hit();
      return true;
    }
    for (const e of enemies) {
      if (e.age < 0 || e.y < -e.radius) continue;
      const dx = Math.abs(s.x - e.x), dy = s.y - e.y;
      if (e === boss ? (dx > 67 || Math.abs(dy) > (dx < 26 ? 32 : 19)) : hypot(dx, dy) > e.radius + s.radius) continue;
      const weak = e === boss && e.weak > 0 && dx <= 14;
      burst(s.x, s.y, weak ? gold : cyan, weak ? 6 : 2, 0);
      damage(e, (s.kind === "missile" ? 3 : 1) * (weak ? 3 : 1));
      return true;
    }
    return false;
  }

  function update(dt: number) {
    time += dt;
    shake = Math.max(0, shake - dt * 25);
    flash = Math.max(0, flash - dt);
    banner -= dt;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      if ((p.life -= dt) <= 0) recycle(sparks, dust, i);
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      labels[i].y -= dt * 40;
      if ((labels[i].life -= dt) <= 0) labels.splice(i, 1);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      if ((rings[i].t += dt * 2) >= 1) rings.splice(i, 1);
    }
    if (mode === "intro" || mode === "dead") return;
    if (mode === "clear" && banner <= 0) {
      stage++; speed = Math.min(1.55, 1 + (stage - 1) * .1);
      wave = elapsed = 0; mode = "flight"; banner = 2;
      makeSky();
    }
    invincible -= dt;
    if ((chainTime -= dt) <= 0) chain = 0;
    const dx = +keys.has("ArrowRight") - +keys.has("ArrowLeft");
    const dy = +keys.has("ArrowDown") - +keys.has("ArrowUp");
    const distance = dt * 300 / (hypot(dx, dy) || 1);
    position(px + dx * distance, py + dy * distance);
    for (let i = drops.length - 1; i >= 0; i--) {
      const p = drops[i];
      p.x = clamp(p.x, 14, W - 14); p.y += dt * H * .16;
      if (hypot(px - p.x, py - p.y) < 29) {
        if (p.kind === "P" && level < 5) level++;
        else if (p.kind === "S" && !shield) shield = true;
        else if (p.kind === "B") bombs++;
        else award(px, py, 500);
        burst(p.x, p.y, cyan, 12, 36);
        labels.push({ x: clamp(px, 52, 308), y: py - 28, text: p.kind === "S" ? "SHIELD" : p.kind === "P" ? "POWER " + level : "+1 BOMB", life: .9, color: mint });
        drops.splice(i, 1);
      } else if (p.y > H + 16) drops.splice(i, 1);
    }
    if (mode !== "flight") return;
    elapsed += dt;
    if (wave < waves.length && elapsed >= wave * 4 + .7) formation(waves[wave++]);
    if (elapsed >= 68 && !boss) spawn("boss", 180, 1, 0);
    if ((cooldown -= dt) <= 0 && (pointer !== -1 || keys.has("Space"))) fire();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      move(e, dt);
      if (e.age < 0) continue;
      if (e.y > H + 36 || e.x < -32 || e.x > W + 32) enemies.splice(i, 1);
      else if (e === boss ? Math.abs(e.x - px) < 64 && Math.abs(e.y - py) < 25 : hypot(e.x - px, e.y - py) < e.radius + 2) hit();
    }
    for (let i = shots.length - 1; i >= 0 && mode === "flight"; i--) {
      const s = shots[i];
      if (s.kind === "missile") {
        let nearest = Infinity;
        for (const e of enemies) {
          if (e.age < 0 || e.y < 0 || e.y >= s.y) continue;
          const dist = hypot(e.x - s.x, e.y - s.y);
          if (dist < nearest) {
            nearest = dist;
            const v = H * .74 / dist;
            s.vx = (e.x - s.x) * v; s.vy = (e.y - s.y) * v;
          }
        }
      }
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.y < -20 || s.y > H + 20 || s.x < -12 || s.x > W + 12 || collisions(s)) {
        if (shots[i] === s) recycle(shots, ammo, i);
      }
    }
  }

  const sky = document.createElement("canvas");
  sky.width = W; sky.height = 850;
  const stars = Array.from({ length: 155 }, (_, i) => ({
    x: random() * W, y: random() * H, layer: i % 3, phase: random() * tau,
  }));
  function makeSky() {
    const g = sky.getContext("2d")!;
    const palette = palettes[(stage - 1) % palettes.length];
    g.fillStyle = "#07091e"; g.fillRect(0, 0, W, sky.height);
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 70; i++) {
      const y = random() * sky.height, x = 180 + 182 * sin(y / 135) + random() * 140 - 70;
      const radius = 38 + random() * 143, color = palette[i % 2];
      for (const offset of [-850, 0, 850]) {
        const cy = y + offset;
        if (cy + radius < 0 || cy - radius > sky.height) continue;
        const glow = g.createRadialGradient(x, cy, 0, x, cy, radius);
        glow.addColorStop(0, color + "18"); glow.addColorStop(1, color + "00");
        g.fillStyle = glow; g.fillRect(x - radius, cy - radius, radius * 2, radius * 2);
      }
    }
    g.globalCompositeOperation = "source-over";
  }

  type Paint = string | CanvasGradient;
  function disc(x: number, y: number, r: number, color: Paint) {
    c.beginPath(); c.arc(x, y, r, 0, tau); c.fillStyle = color; c.fill();
  }
  function ring(x: number, y: number, r: number, color: Paint, width = 1, a = 0, b = tau) {
    c.beginPath(); c.arc(x, y, r, a, b); c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }
  function box(x: number, y: number, width: number, height: number, r: number, fill: Paint) {
    c.beginPath(); c.roundRect(x, y, width, height, r); c.fillStyle = fill; c.fill();
  }
  function gradient(y: number, height: number, from: string, to: string) {
    const g = c.createLinearGradient(0, y, 0, y + height);
    g.addColorStop(0, from); g.addColorStop(1, to);
    return g;
  }
  function text(value: string, x: number, y: number, size: number, fill: Paint, weight = 800) {
    c.font = weight + " " + size + "px system-ui, sans-serif";
    c.fillStyle = fill; c.fillText(value, x, y);
  }
  function path(p: Path2D, color: Paint, edge?: Paint, width = 1) {
    c.fillStyle = color; c.fill(p);
    if (edge) { c.lineWidth = width; c.strokeStyle = edge; c.stroke(p); }
  }

  function space() {
    const palette = palettes[(stage - 1) % palettes.length];
    for (let y = time * 14 % sky.height - sky.height; y < H; y += sky.height) {
      c.drawImage(sky, 0, Math.floor(y));
    }
    for (const s of stars) {
      const y = (s.y + time * (22 + s.layer * s.layer * 31)) % H;
      const r = .7 + s.layer * .44;
      c.globalAlpha = .58 + .36 * sin(time * 2 + s.phase);
      c.fillStyle = s.layer === 1 ? palette[2] : "#fff";
      c.fillRect(s.x, y, r, r + s.layer * .66);
      if (s.phase < .42) {
        c.fillRect(s.x - 3, y + 1, 7, .85);
        c.fillRect(s.x, y - 3, .85, 9);
      }
    }
    c.globalAlpha = 1;
    const cycle = time * 26 / (H + 380);
    const y = mode === "intro" ? H * .15 + sin(time * .5) * 6 : (cycle + .31) % 1 * (H + 380) - 190;
    c.save(); c.translate(Math.floor(cycle + .31) % 2 ? 322 : 37, y); c.rotate(-.39);
    c.globalAlpha = mode === "intro" ? .91 : .54;
    const globe = c.createRadialGradient(37, -45, 2, 15, -18, 93);
    globe.addColorStop(0, palette[2]); globe.addColorStop(.46, palette[1]); globe.addColorStop(.76, "#1b165a"); globe.addColorStop(1, "#0b0b29");
    const orbit = () => {
      c.beginPath(); c.ellipse(0, 0, 120, 18, 0, 0, Math.PI);
      c.strokeStyle = palette[2] + "83"; c.lineWidth = 6; c.stroke();
      c.beginPath(); c.ellipse(0, 0, 130, 21, 0, 0, Math.PI);
      c.lineWidth = 1.4; c.stroke();
    };
    c.rotate(Math.PI); orbit(); c.rotate(Math.PI);
    disc(0, 0, 68, globe);
    ring(0, 0, 68, palette[2], 1.8, -2.5, .12);
    orbit(); c.restore();
  }

  const hull = new Path2D("M0 -23 L6 -5 L15 3 L17 -2 L19 13 L7 9 L4 14 L-4 14 L-7 9 L-19 13 L-17 -2 L-15 3 L-6 -5 Z");
  const panels = new Path2D("M0 -21 L4 1 L0 10 L-4 1 Z M5 -4 L17 8 L7 5 Z M-5 -4 L-17 8 L-7 5 Z");
  const exhaust = new Path2D("M-4 10 L0 29 L4 10 Z M-13 9 L-10 20 L-8 9 Z M13 9 L10 20 L8 9 Z");
  const ships = {
    wing: new Path2D("M-15 -10 L-5 -5 L0 -9 L5 -5 L15 -10 L10 4 L0 13 L-10 4 Z"),
    swoop: new Path2D("M-15 8 Q-16 -5 -5 -9 L0 -14 L5 -9 Q16 -5 15 8 L7 2 L0 12 L-7 2 Z"),
    sweep: new Path2D("M0 16 L-14 -6 L-5 -2 L-6 -12 L0 -7 L6 -12 L5 -2 L14 -6 Z"),
    diver: new Path2D("M0 14 L-9 -10 L0 -5 L9 -10 Z"),
    turret: new Path2D("M-8 -16 H8 L16 -8 V8 L8 16 H-8 L-16 8 V-8 Z"),
    boss: new Path2D("M0 -29 L22 -15 L42 -28 L61 -22 L69 5 L58 23 L39 9 L24 16 L15 30 L0 34 L-15 30 L-24 16 L-39 9 L-58 23 L-69 5 L-61 -22 L-42 -28 L-22 -15 Z"),
  };
  const armor = new Path2D("M-61 8 L-54 -17 L-40 -20 L-21 -6 L-39 1 Z M61 8 L54 -17 L40 -20 L21 -6 L39 1 Z M-15 10 L0 22 L15 10 L0 30 Z");

  function player(x: number, y: number, size: number) {
    c.save(); c.translate(x, y); c.scale(size, size);
    c.save(); c.translate(0, 10); c.scale(1, .78 + .22 * sin(time * 35)); c.translate(0, -10);
    path(exhaust, "#ff6551", gold, 1.5);
    c.scale(.69, .86); path(exhaust, "#fff7af"); c.restore();
    path(hull, "#eaffff", cyan, 1.3);
    path(panels, "#345de8", "#12226e", .85);
    disc(0, 0, 5.3, "#091235"); disc(0, 0, 3.2, cyan); disc(0, -1, 1.65, "white");
    if (shield) {
      disc(0, 0, 26, "#23ffc31c"); ring(0, 0, 26, mint, 1.6);
      ring(0, 0, 29, "#c1ffed", 2, time * 3, time * 3 + 1.2);
    }
    c.restore();
  }

  function enemy(e: Enemy) {
    if (e.age < 0) return;
    c.save(); c.translate(e.x, e.y); c.rotate(e.angle);
    const color = colors[e.kind], body = ships[e.kind];
    path(body, "#100c29", color + "27", 6);
    path(body, e.flash > 0 ? "#fff" : "#241344", color, 1.8);
    if (e === boss) {
      path(armor, "#7a255c", "#ff9776", 1.3);
      for (const d of [-1, 1]) {
        disc(d * 48, 0, 8, "#1b0729"); ring(d * 48, 0, 7, pink, 2);
        disc(d * 48, 0, 4, e.fire < .2 ? "#fff" : pink);
        ring(0, 0, 19, color, 3, time * 2 + d * Math.PI / 2, time * 2 + d * Math.PI / 2 + 2.2);
      }
      disc(0, 0, 14, e.weak > 0 ? (sin(time * 30) > 0 ? "#fff" : gold) : "#c41b62");
      ring(0, 0, 14, "#ffe49e", 1.5); disc(0, 0, 6, "#fff");
    } else {
      if (e.kind === "turret") {
        ring(0, 0, 10, color, 2);
        c.rotate(Math.PI / 4); box(-5, -5, 10, 10, 1, color);
      } else {
        c.scale(.62, .62); path(body, color);
      }
      disc(0, 0, 3.8, "#261232"); disc(0, 0, 2.3, "white");
    }
    c.restore();
  }

  function effects() {
    c.save(); c.globalCompositeOperation = "lighter";
    for (const s of shots) {
      if (s.kind === "orb") {
        disc(s.x, s.y, 8, "#ff124b40"); disc(s.x, s.y, 4.6, "#e9143f");
        disc(s.x, s.y, 2.4, "#ffda79");
      } else {
        const length = s.kind === "laser" ? 25 : 13;
        const color = s.kind === "missile" ? gold : s.kind === "laser" ? mint : cyan;
        c.save(); c.translate(s.x, s.y); c.rotate(Math.atan2(s.vx, -s.vy));
        c.fillStyle = color + "42"; c.fillRect(-3.5, 0, 7, length + 4);
        c.fillStyle = color; c.fillRect(-1.4, 0, 2.8, length);
        c.fillStyle = "white"; c.fillRect(-.65, 0, 1.3, length * .68);
        c.restore();
      }
    }
    for (const p of sparks) {
      c.globalAlpha = p.life / p.max;
      c.fillStyle = p.color; c.fillRect(p.x, p.y, 2.6, 2.6);
    }
    for (const r of rings) {
      c.globalAlpha = 1 - r.t;
      ring(r.x, r.y, r.size * (1 - (1 - r.t) ** 2), r.color, (1 - r.t) * (r.size > 100 ? 12 : 3));
    }
    c.restore();
    for (const p of drops) {
      const color = p.kind === "P" ? cyan : p.kind === "S" ? mint : gold;
      ring(p.x, p.y, 15 + sin(time * 6), color + "72", 2);
      disc(p.x, p.y, 12, color); text(p.kind, p.x, p.y, 15, "#0a1033", 900);
    }
    for (const n of labels) {
      c.globalAlpha = Math.min(1, n.life * 3);
      text(n.text, n.x, n.y, 14, n.color);
    }
    c.globalAlpha = 1;
  }

  function intro() {
    const y = H * .535 + sin(time * 2.4) * 4;
    c.save(); c.translate(180, y);
    disc(0, 0, 76, "#07123670");
    ring(0, 0, 76, "#56ddff55");
    for (let i = 0; i < 4; i++) {
      const a = time * .6 + i * Math.PI / 2;
      ring(0, 0, 76, cyan, 2.5, a, a + .45);
      ring(0, 0, 66, "#898eff88", 1.5, -a, -a + 1.2);
      disc(cos(a) * 76, sin(a) * 76, 2.8, "#fff");
    }
    c.restore();
    player(180, y, 2.42);
    c.save(); c.translate(180, H * .224 + sin(time * 1.7) * 3); c.transform(1, -.045, -.19, 1, 0, 0);
    const title = (word: string, at: number, size: number, top: string, bottom: string, base: string) => {
      c.font = "1000 " + size + "px system-ui, sans-serif";
      c.lineWidth = 7; c.strokeStyle = "#090b2c";
      c.strokeText(word, 0, at + 5, 304);
      c.fillStyle = base; c.fillText(word, 0, at + 5, 304);
      c.lineWidth = 1.5; c.strokeStyle = top; c.strokeText(word, 0, at, 304);
      c.fillStyle = gradient(at - size * .34, size * .75, top, bottom);
      c.fillText(word, 0, at, 304);
    };
    title("STARBLAZE", -35, 54, "#ffffff", "#3defff", "#3753c7");
    title("SQUADRON", 30, 50, "#ffef91", "#ff476c", "#9b2368");
    c.restore();
    const buttonY = H * .77;
    box(73, buttonY - 26, 214, 52, 26, "#3deaff26");
    box(77, buttonY - 22, 206, 44, 22, gradient(buttonY - 22, 44, cyan, mint));
    text("Tap to start", 180, buttonY - 1, 21 + sin(time * 4) * .5, "#081436", 900);
    text("Drag to fly and fire  ·  Double-tap to bomb", 180, H * .88, 13, "#eff6ff", 650);
    text("Arrows to move  ·  Space to fire  ·  B to bomb", 180, H * .925, 12, "#b9c4ec", 550);
  }

  function hud() {
    c.fillStyle = gradient(0, 66, "#06091afc", "#06091a00"); c.fillRect(0, 0, W, 66);
    for (let i = 0; i < 3; i++) {
      c.save(); c.translate(20 + i * 20, 21); c.scale(.44, .44);
      path(hull, i < lives ? cyan : "#38395c"); c.restore();
    }
    text("STAGE  " + stage, 180, 20, 13, "#f3f6ff");
    text("LV " + level, 279, 20, 12, cyan);
    for (let i = 0; i < 5; i++) box(300 + i * 10, 14, 7, 12, 2, i < level ? mint : "#38395c");
    if (chain > 1) {
      text("×" + chain + " CHAIN", 44, 44, 12, gold);
      box(13, 54, 63 * chainTime / 1.9, 2, 1, gold);
    }
    if (boss) {
      box(84, 39, 192, 9, 5, "#372040");
      box(85, 40, 190 * boss.hp / boss.max, 7, 4, boss.weak > 0 ? gold : pink);
    }
    disc(bombX, bombY, bombR, "#111330de");
    ring(bombX, bombY, bombR, bombs ? gold : "#646782", 2);
    ring(bombX, bombY, bombR - 4, "#ffcf5438");
    text(String(bombs), bombX, bombY - 6, 23, "#fff");
    text("BOMB", bombX, bombY + 12, 10, bombs ? gold : "#9396b9");
    const warning = elapsed >= 66 && !boss && mode === "flight";
    if (mode !== "dead" && (banner > 0 || warning)) {
      const y = H * .38;
      c.globalAlpha = warning ? .85 + .15 * sin(time * 13) : Math.min(1, banner * 2);
      box(47, y - 25, 266, 50, 9, "#090d2bcc");
      text(warning ? "BOSS APPROACHING" : "Stage " + stage + (mode === "clear" ? " Clear" : ""),
        180, y, warning ? 21 : 28, warning ? "#ff7294" : mint, 900);
      c.globalAlpha = 1;
    }
  }

  function draw() {
    c.save();
    c.fillStyle = "#070817"; c.fillRect(0, 0, w, h);
    c.translate(left, 0); c.scale(scale, scale);
    c.beginPath(); c.rect(0, 0, W, H); c.clip();
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    space();
    if (mode === "intro") intro();
    else {
      c.save();
      if (shake) c.translate((random() - .5) * shake, (random() - .5) * shake);
      for (const e of enemies) enemy(e);
      effects();
      if (lives) {
        if (invincible > 0 && Math.floor(time * 14) % 2) c.globalAlpha = .35;
        player(px, py, 1);
      }
      c.restore();
      if (flash) { c.globalAlpha = flash; c.fillStyle = "#fff"; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      hud();
    }
    c.restore();
  }

  function position(x: number, y: number) {
    px = clamp(x, 19, W - 19);
    py = clamp(y, 74, H - 2 * bombR - 26);
  }

  function begin() {
    mode = "flight"; banner = 2;
    setScore(0);
  }

  function down(e: PointerEvent) {
    if (e.button !== 0 || mode === "dead") return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - left) / scale, y = (e.clientY - rect.top) / scale;
    if (mode !== "intro" && hypot(x - bombX, y - bombY) <= bombR + 7) {
      bomb(); tapped = -Infinity; return;
    }
    if (pointer !== -1) return;
    if (mode === "intro") begin();
    else if (e.timeStamp - tapped < 310 && hypot(x - tapX, y - tapY) < 42) bomb();
    tapped = -Infinity;
    pointer = e.pointerId; press = e.timeStamp; travel = 0;
    lastX = e.clientX; lastY = e.clientY; tapX = x; tapY = y;
    canvas.setPointerCapture(pointer);
  }
  function drag(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    const dx = (e.clientX - lastX) / scale, dy = (e.clientY - lastY) / scale;
    travel += hypot(dx, dy);
    position(px + dx, py + dy);
    lastX = e.clientX; lastY = e.clientY;
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    if (e.type === "pointerup" && travel < 14 && e.timeStamp - press < 240) tapped = e.timeStamp;
    pointer = -1;
  }
  function keyboard(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyB"].includes(e.code) || mode === "dead") return;
    e.preventDefault();
    if (e.type === "keyup") { keys.delete(e.code); return; }
    if (e.repeat) return;
    if (mode === "intro") begin();
    if (e.code === "KeyB") bomb();
    keys.add(e.code);
  }
  function resetInput() {
    if (pointer !== -1 && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = -1; tapped = -Infinity; keys.clear();
  }
  function loop(now: number) {
    let dt = Math.min(.05, (now - last) / 1000);
    last = now;
    while (dt > 0) {
      const step = Math.min(dt, 1 / 90);
      update(step); dt -= step;
    }
    draw();
    if (mode === "dead" && banner <= 0) {
      cleanup();
      gameOver("Ship destroyed");
      return;
    }
    frame = requestAnimationFrame(loop);
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    input.abort();
    resetInput();
  }
  const { signal } = input;
  canvas.addEventListener("pointerdown", down, { signal });
  canvas.addEventListener("pointermove", drag, { signal });
  canvas.addEventListener("pointerup", up, { signal });
  canvas.addEventListener("pointercancel", up, { signal });
  canvas.addEventListener("lostpointercapture", up, { signal });
  window.addEventListener("keydown", keyboard, { signal });
  window.addEventListener("keyup", keyboard, { signal });
  window.addEventListener("blur", resetInput, { signal });
  makeSky();
  draw();
  frame = requestAnimationFrame(loop);
  return cleanup;
};

export default start;
