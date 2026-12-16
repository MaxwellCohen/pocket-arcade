import type { StartGame } from "../types";

type Kind = "wing" | "swoop" | "sweep" | "turret" | "diver" | "boss";
type Boost = "Laser Lance" | "Wingmen" | "Time Warp" | "Overdrive" | "Orbit Shield" | "Score Magnet";
type Drop = "P" | "S" | "B" | Boost;
type Point = { x: number; y: number };
type Enemy = Point & {
  kind: Kind; origin: number; side: number; age: number; hp: number; max: number;
  radius: number; fire: number; volley: number; angle: number; flash: number; weak: number;
};
type Shot = Point & { vx: number; vy: number; kind: "bolt" | "laser" | "missile" | "orb"; radius: number };
type Spark = Point & { vx: number; vy: number; life: number; max: number; color: string; style: number };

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
const duration: Record<Boost, number> = {
  "Laser Lance": 7, Wingmen: 10, "Time Warp": 4, Overdrive: 8, "Orbit Shield": 10, "Score Magnet": 12,
};
const boosts = Object.keys(duration) as Boost[];
const inks: Record<Drop, string> = {
  P: cyan, S: mint, B: gold, "Laser Lance": "#ff65bd", Wingmen: "#b9ff58", "Time Warp": "#a996ff",
  Overdrive: "#ff824a", "Orbit Shield": "#61aaff", "Score Magnet": "#fff590",
};
const icons: Record<Boost, Path2D> = {
  "Laser Lance": new Path2D("M0 -10L3 7H-3ZM-8 -5L-4 -2V5ZM8 -5L4 -2V5Z"),
  Wingmen: new Path2D("M-5 -6L-1 6L-5 3L-10 6ZM5 -6L10 6L5 3L1 6Z"),
  "Time Warp": new Path2D("M-6 -7H6V-4L2 0L6 4V7H-6V4L-2 0L-6 -4ZM-3 -5L0 -2L3 -5Z"),
  Overdrive: new Path2D("M-8 0V-5L0 -9L8 -5V0L0 -4ZM-8 8V3L0 -1L8 3V8L0 4Z"),
  "Orbit Shield": new Path2D("M0 -8L7 -5Q7 5 0 8Q-7 5 -7 -5ZM-10 2L10 -4L10 -1L-10 5Z"),
  "Score Magnet": new Path2D("M-7 -7H-3V2A3 3 0 0 0 3 2V-7H7V2A7 7 0 0 1 -7 2Z"),
};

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
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const active: Record<Boost, number> = { "Laser Lance": 0, Wingmen: 0, "Time Warp": 0, Overdrive: 0, "Orbit Shield": 0, "Score Magnet": 0 };
  let bonus = 4, nextBoost = Math.floor(random() * boosts.length), prize: Drop = "P", notice = 0;
  let freeze = 0, slow = 0, kickX = 0, kickY = 0, flashColor = "#fff", fever = 0;
  let beam = false, beamTick = 0, trailTick = 0, trailIndex = 0;
  const trail = Array.from({ length: 6 }, () => ({ x: px, y: py, life: 0 }));
  const orbs = Array.from({ length: 3 }, () => ({ x: 0, y: 0 }));
  let wreckX = 0, wreckY = 0, blasts = 0, blastTime = 0;
  const gems: Point[] = [];
  const gemPool = Array.from({ length: 160 }, () => ({ x: 0, y: 0 }));
  let frame = 0, last = performance.now();
  const enemies: Enemy[] = [];
  const drops: (Point & { kind: Drop })[] = [];
  const labels: (Point & { text: string; color: string; life: number })[] = [];
  const rings: (Point & { size: number; color: string; t: number })[] = [];
  const shots: Shot[] = [], sparks: Spark[] = [];
  const ammo = Array.from({ length: 480 }, (): Shot => ({ x: 0, y: 0, vx: 0, vy: 0, kind: "bolt", radius: 0 }));
  const dust = Array.from({ length: 230 }, (): Spark => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 0, color: "", style: 0 }));

  function recycle<T>(active: T[], pool: T[], i: number) {
    pool.push(active[i]);
    const tail = active.pop()!;
    if (i < active.length) active[i] = tail;
  }

  function burst(x: number, y: number, color: string, count: number, size: number) {
    if (size && rings.length < 20) rings.push({ x, y, size, color, t: 0 });
    for (let i = 0; i < count && dust.length; i++) {
      const p = dust.pop()!, a = random() * tau, v = (40 + random() * 140) * (size > 70 ? 2 : 1);
      p.x = x; p.y = y; p.vx = cos(a) * v; p.vy = sin(a) * v;
      p.life = p.max = (.15 + random() * .45) * (size ? 1 : .35);
      p.color = i % 4 ? color : "#fff";
      p.style = size && i % 7 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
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

  function droneX(side: number) {
    return clamp(px + side * (34 + sin(time * 4) * 3), 9, W - 9);
  }
  function fire() {
    const up = -Math.PI / 2, v = H * 1.14;
    if (level !== 2) shoot("bolt", px, py - 15, up, v);
    for (const d of [-1, 1]) {
      if (active.Wingmen) shoot("laser", droneX(d), py + 3, up, v);
      if (level >= 2) shoot("bolt", px + d * 6, py - 9, up + d * (level === 2 ? 0 : .135), v);
      if (level >= 4) shoot("laser", px + d * 15, py, up, v * 1.16);
      if (level === 5) {
        shoot("bolt", px + d * 9, py, up + d * .32, v);
        if (salvo % 4 === 0) shoot("missile", px + d * 15, py, up + d * .95, v * .55);
      }
    }
    salvo++;
    cooldown += active.Overdrive ? .0675 : .135;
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

  function gem(x: number, y: number) {
    const p = gemPool.pop();
    if (!p) return;
    p.x = clamp(x, 6, W - 6); p.y = y;
    gems.push(p);
  }
  function impact(x: number, y: number, strength: number, color = "") {
    freeze = .06; shake = strength;
    const d = hypot(px - x, py - y) || 1;
    kickX = (px - x) / d; kickY = (py - y) / d;
    if (color) { flash = .08; flashColor = color; }
  }
  function clearShots(all = false) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (all || s.kind === "orb") {
        if (s.kind === "orb") { gem(s.x, s.y); burst(s.x, s.y, gold, 2, 0); }
        recycle(shots, ammo, i);
      }
    }
  }

  function award(x: number, y: number, points: number, silent = false) {
    if (fever > 0) points *= 2;
    score += points;
    setScore(score);
    if (silent) return;
    labels.push({ x: clamp(x, 28, 332), y, text: "+" + points, color: gold, life: .78 });
  }

  function damage(e: Enemy, amount: number) {
    e.flash = .075;
    e.hp -= amount;
    if (e.hp > 0) return;
    enemies.splice(enemies.indexOf(e), 1);
    const big = e === boss, heavy = e.kind === "turret";
    burst(e.x, e.y, colors[e.kind], big ? 42 : heavy ? 34 : 15, big ? 90 : heavy ? 54 : 29);
    if (big) {
      award(e.x, e.y, 5000 * stage);
      mode = "clear"; banner = 2.8; beam = false;
      impact(e.x, e.y, 11, gold); slow = .85;
      wreckX = e.x; wreckY = e.y; blasts = 8; blastTime = .04;
      clearShots(true);
      enemies.length = 0; boss = undefined;
      return;
    }
    gem(e.x, e.y);
    if (heavy) impact(e.x, e.y, 5);
    if (chain === 5 && fever <= 0) {
      fever = 5; slow = .28; impact(e.x, e.y, 4, gold);
    }
    chain = Math.min(8, chain + 1); chainTime = 1.9;
    award(e.x, e.y, (heavy ? 300 : e.kind === "diver" ? 75 : 100) * chain);
    if (++kills % 4 === 0) drops.push({ x: e.x, y: e.y, kind: loot[(kills / 4 - 1) % loot.length] });
  }

  function bomb() {
    if (!bombs || mode !== "flight") return;
    bombs--;
    invincible = Math.max(.75, invincible);
    clearShots();
    burst(px, py, cyan, 65, H * 1.15);
    for (let i = enemies.length - 1; i >= 0 && mode === "flight"; i--) {
      const e = enemies[i];
      if (e.age >= 0 && e.y > -e.radius && e.x > -e.radius && e.x < W + e.radius) damage(e, 40);
    }
    if (!blasts) impact(px, py + 1, 9, "#e5ffff");
  }

  function hit(x: number, y: number) {
    if (invincible > 0 || mode !== "flight") return;
    impact(x, y, 7, shield ? mint : pink);
    if (shield) {
      shield = false; invincible = 1.2;
      burst(px, py, mint, 23, 56);
      return;
    }
    lives--; level = Math.max(1, level - 1);
    invincible = 2.35;
    burst(px, py, gold, lives ? 38 : 135, lives ? 68 : 160);
    if (!lives) { mode = "dead"; banner = .8; shake = 11; slow = .55; beam = false; }
  }

  function collisions(s: Shot) {
    if (s.kind === "orb") {
      if (active["Orbit Shield"]) for (const o of orbs) {
        if (hypot(s.x - o.x, s.y - o.y) < 12) {
          burst(s.x, s.y, inks["Orbit Shield"], 7, 18);
          gem(s.x, s.y);
          return true;
        }
      }
      if (hypot(s.x - px, s.y - py) >= s.radius + 3) return false;
      hit(s.x, s.y);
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

  function updateLoot(dt: number) {
    if (mode === "flight" && (bonus -= dt) <= 0) {
      bonus = 15 + random() * 4;
      drops.push({ kind: boosts[nextBoost++ % boosts.length], x: clamp(px + random() * 96 - 48, 22, W - 22), y: 0 });
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const p = drops[i];
      p.x = clamp(p.x, 14, W - 14); p.y += dt * H * .16;
      if (hypot(px - p.x, py - p.y) < 29) {
        prize = p.kind; notice = 1.1;
        if (prize === "P") {
          if (level < 5) level++; else award(px, py, 500);
        } else if (prize === "S") {
          if (shield) award(px, py, 500);
          shield = true;
        } else if (prize === "B") bombs++;
        else active[prize] = duration[prize];
        flash = .08; flashColor = inks[prize];
        burst(p.x, p.y, flashColor, 18, 42);
        drops.splice(i, 1);
      } else if (p.y > H + 16) drops.splice(i, 1);
    }
    let collected = 0;
    for (let i = gems.length - 1; i >= 0; i--) {
      const p = gems[i], d = hypot(px - p.x, py - p.y);
      if (d < 19) {
        collected++; recycle(gems, gemPool, i);
      } else if (mode === "clear" || active["Score Magnet"] || d < 65) {
        const step = Math.min(1, dt * H * 1.3 / d);
        p.x += (px - p.x) * step; p.y += (py - p.y) * step;
      } else if ((p.y += dt * H * .21) > H + 10) recycle(gems, gemPool, i);
    }
    if (collected) {
      award(px, py, 25 * collected, true);
      burst(px, py, gold, 3, 0);
    }
  }

  function deploy(dt: number) {
    if (active["Orbit Shield"]) for (let i = 0; i < orbs.length; i++) {
      const a = time * 4 + tau * i / orbs.length;
      orbs[i].x = px + cos(a) * 39; orbs[i].y = py + sin(a) * 39;
    }
    if (active.Overdrive && (trailTick -= dt) <= 0) {
      const p = trail[trailIndex++ % trail.length];
      p.x = px; p.y = py; p.life = .24; trailTick = .04;
    }
    beam = active["Laser Lance"] > 0;
    if (!beam || (beamTick -= dt) > 0) return;
    beamTick += .065;
    for (let i = enemies.length - 1; i >= 0 && mode === "flight"; i--) {
      const e = enemies[i], dx = Math.abs(px - e.x);
      if (e.age < 0 || e.y < 0 || e.y > py - 10 || dx > (e === boss ? 67 : e.radius) + 4) continue;
      burst(px, e.y + e.radius * .5, inks["Laser Lance"], 4, 0);
      damage(e, e === boss && e.weak > 0 && dx < 14 ? 6 : 2);
    }
  }
  function update(dt: number) {
    flash = Math.max(0, flash - dt);
    if (freeze > 0) { freeze -= dt; return; }
    if (slow > 0) { slow -= dt; dt *= .4; }
    time += dt;
    shake = Math.max(0, shake - dt * 36);
    notice -= dt; fever -= dt;
    for (const k of boosts) active[k] = Math.max(0, active[k] - dt);
    for (const t of trail) { t.life -= dt; t.y += 105 * dt; }
    if (blasts && (blastTime -= dt) <= 0) {
      blastTime += .065;
      const d = --blasts ? 1 : 0;
      burst(wreckX + (random() - .5) * 115 * d, wreckY + (random() - .5) * 46 * d,
        blasts % 2 ? pink : gold, d ? 16 : 65, d ? 54 : 210);
    }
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
    updateLoot(dt);
    if (mode !== "flight") return;
    elapsed += dt;
    if (wave < waves.length && elapsed >= wave * 4 + .7) formation(waves[wave++]);
    if (elapsed >= 68 && !boss) spawn("boss", 180, 1, 0);
    if ((cooldown -= dt) <= 0) {
      if (pointer !== -1 || keys.has("Space")) fire();
      else cooldown = 0;
    }
    deploy(dt);
    for (let i = enemies.length - 1; i >= 0 && mode === "flight"; i--) {
      const e = enemies[i];
      move(e, dt);
      if (e.age < 0) continue;
      if (e.y > H + 36 || e.x < -32 || e.x > W + 32) enemies.splice(i, 1);
      else if (e === boss ? Math.abs(e.x - px) < 64 && Math.abs(e.y - py) < 25 : hypot(e.x - px, e.y - py) < e.radius + 2) hit(e.x, e.y);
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
      const step = s.kind === "orb" && active["Time Warp"] ? dt * .3 : dt;
      s.x += s.vx * step; s.y += s.vy * step;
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
    if (fever > 0 || active["Time Warp"] || (chainTime > 1.56 && !reduced.matches)) {
      c.fillStyle = fever > 0 ? "#ff563625" : active["Time Warp"] ? "#744cff25" : palette[2] + "12";
      c.fillRect(0, 0, W, H);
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
    path(body, e.flash > 0 && !reduced.matches ? "#fff" : "#241344", color, 1.8);
    if (e === boss) {
      path(armor, "#7a255c", "#ff9776", 1.3);
      for (const d of [-1, 1]) {
        disc(d * 48, 0, 8, "#1b0729"); ring(d * 48, 0, 7, pink, 2);
        disc(d * 48, 0, 4, e.fire < .2 ? "#fff" : pink);
        ring(0, 0, 19, color, 3, time * 2 + d * Math.PI / 2, time * 2 + d * Math.PI / 2 + 2.2);
      }
      disc(0, 0, 14, e.weak > 0 ? (!reduced.matches && sin(time * 30) > 0 ? "#fff" : gold) : "#c41b62");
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

  const diamond = new Path2D("M0 -6L4 0L0 6L-4 0Z");
  function formationEffects() {
    c.save(); c.globalCompositeOperation = "lighter";
    for (const g of gems) {
      c.save(); c.translate(g.x, g.y);
      path(diamond, gold, "#ffce5655", 4);
      c.fillStyle = "#fff"; c.fillRect(-1, -3, 1.5, 4);
      c.restore();
    }
    if (active["Score Magnet"]) {
      const t = time * 1.6 % 1;
      ring(px, py, 25 + 72 * (1 - t), "#fff59070", 2);
      ring(px, py, 23, gold, 3, time * 3, time * 3 + 2.8);
    }
    if (beam) {
      const length = py - 16;
      c.fillStyle = "#ff439b34"; c.fillRect(px - 10, 0, 20, length);
      c.fillStyle = inks["Laser Lance"]; c.fillRect(px - 4, 0, 8, length);
      c.fillStyle = "#fff"; c.fillRect(px - 1.5, 0, 3, length);
      disc(px, length, 7 + sin(time * 36), "#ff7fb9");
    }
    for (const t of trail) if (t.life > 0) {
      c.save(); c.translate(t.x, t.y); c.globalAlpha = t.life * 1.5;
      path(hull, inks.Overdrive); c.restore();
    }
    if (active["Orbit Shield"]) {
      ring(px, py, 39, "#61aaff60", 1);
      for (const o of orbs) {
        disc(o.x, o.y, 12, "#337bff45"); disc(o.x, o.y, 7, inks["Orbit Shield"]);
        disc(o.x - 1, o.y - 1, 3, "#fff");
      }
    }
    c.restore();
    if (active.Wingmen) for (const d of [-1, 1]) {
      c.save(); c.translate(droneX(d), py + 11); c.scale(.46, .46);
      path(exhaust, cyan); path(hull, inks.Wingmen, "#eaffff", 2); path(panels, "#14595a");
      c.restore();
    }
  }
  function badge(kind: Drop, x: number, y: number, fraction = -1) {
    const color = inks[kind];
    c.save(); c.translate(x, y);
    if (fraction < 0) {
      disc(0, 0, 21, color + "18");
      ring(0, 0, 15 + sin(time * 6), color + "a0", 2);
    } else {
      disc(0, 0, 17, "#06091ac9");
      ring(0, 0, 15, color, 2.5, -Math.PI / 2, tau * fraction - Math.PI / 2);
    }
    disc(0, 0, 12, color);
    if (kind === "P" || kind === "S" || kind === "B") text(kind, 0, 0, 15, "#0a1033", 900);
    else { c.fillStyle = "#0a1033"; c.fill(icons[kind], "evenodd"); }
    c.restore();
  }
  function effects() {
    c.save(); c.globalCompositeOperation = "lighter";
    for (const s of shots) {
      if (s.kind !== "orb") {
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
      if (p.style === 2) {
        c.globalAlpha *= .13;
        disc(p.x, p.y, 4 + 15 * (1 - p.life / p.max), p.color);
      } else if (p.style === 1) {
        c.fillStyle = p.color; c.fillRect(p.x, p.y, 3.2, 3.2);
      } else {
        c.strokeStyle = p.color; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .055, p.y - p.vy * .055); c.stroke();
      }
    }
    for (const r of rings) {
      c.globalAlpha = 1 - r.t;
      ring(r.x, r.y, r.size * (1 - (1 - r.t) ** 2), r.color, (1 - r.t) * (r.size > 100 ? 12 : 3));
    }
    c.restore();
    for (const p of drops) badge(p.kind, p.x, p.y);
    for (const n of labels) {
      c.globalAlpha = Math.min(1, n.life * 3);
      text(n.text, n.x, n.y, 14, n.color);
    }
    c.globalAlpha = 1;
    for (const s of shots) if (s.kind === "orb") {
      if (active["Time Warp"]) ring(s.x, s.y, 7.5, inks["Time Warp"], 1.5);
      else disc(s.x, s.y, 8, "#ff124b55");
      disc(s.x, s.y, 5.5, "#380728"); disc(s.x, s.y, 4.6, "#ff174e");
      disc(s.x, s.y, 2.4, "#ffefa0");
    }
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

  const danger = c.createRadialGradient(180, H / 2, 120, 180, H / 2, hypot(180, H / 2));
  danger.addColorStop(0, "#ff104400"); danger.addColorStop(1, "#ff104488");
  function hud() {
    if (lives === 1 && !reduced.matches) {
      c.globalAlpha = .52 + .28 * sin(time * 7);
      c.fillStyle = danger; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
    }
    c.fillStyle = gradient(0, 66, "#06091afc", "#06091a00"); c.fillRect(0, 0, W, 66);
    for (let i = 0; i < 3; i++) {
      c.save(); c.translate(20 + i * 20, 21); c.scale(.44, .44);
      path(hull, i < lives ? cyan : "#38395c"); c.restore();
    }
    text("STAGE  " + stage, 180, 20, 13, "#f3f6ff");
    text("LV " + level, 279, 20, 12, cyan);
    for (let i = 0; i < 5; i++) box(300 + i * 10, 14, 7, 12, 2, i < level ? mint : "#38395c");
    if (chain > 1) {
      const pop = reduced.matches ? 0 : Math.max(0, (chainTime - 1.65) * 4);
      const color = chain >= 6 ? gold : chain >= 4 ? mint : cyan;
      c.save(); c.translate(42, 43); c.rotate(-pop * .12);
      text("×" + chain + " CHAIN", 0, 0, (10 + chain * .38) * (1 + pop * .16), color);
      c.restore();
      box(13, 54, 63 * chainTime / 1.9, 2, 1, color);
    }
    if (fever > 0) {
      text("FEVER ×2", 318, 43, 13, gold);
      box(287, 54, 63 * fever / 5, 2, 1, gold);
    }
    let count = shield ? 1 : 0;
    for (const k of boosts) if (active[k]) count++;
    let bx = (bombX - bombR - 37 * (count - 1)) / 2;
    if (shield) { badge("S", bx, H - 26, 1); bx += 37; }
    for (const k of boosts) if (active[k]) {
      badge(k, bx, H - 26, active[k] / duration[k]); bx += 37;
    }
    if (notice > 0) {
      const title = prize === "P" ? "POWER " + level : prize === "S" ? "SHIELD" : prize === "B" ? "+1 BOMB" : prize.toUpperCase();
      c.globalAlpha = Math.min(1, notice * 4);
      box(66, H - 73, 156, 24, 12, "#06091add");
      text(title + "!", 144, H - 61, 14, inks[prize]);
      c.globalAlpha = 1;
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
      c.globalAlpha = warning ? (reduced.matches ? 1 : .85 + .15 * sin(time * 13)) : Math.min(1, banner * 2);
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
      if (shake && !reduced.matches) {
        c.translate(px + (random() - .5 + kickX * .4) * shake, py + (random() - .5 + kickY * .4) * shake);
        c.scale(1 + shake * .002, 1 + shake * .002); c.translate(-px, -py);
      }
      if (lives) formationEffects();
      for (const e of enemies) enemy(e);
      effects();
      if (lives) {
        if (invincible > 0) c.globalAlpha = reduced.matches ? .68 : Math.floor(time * 14) % 2 ? .5 : 1;
        player(px, py, 1);
      }
      c.restore();
      if (flash && !reduced.matches) { c.globalAlpha = flash * 3; c.fillStyle = flashColor; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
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
