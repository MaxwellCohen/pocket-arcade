import type { GameMeta, StartGame } from "../types";
import { C, Combo, Fx, TAU, backdrop, block, coin, hud, powerOrb, powerRow, rrect, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Run as far as you can. Smash through waves." },
    { id: "night", name: "Night Run", desc: "Lights out. You only see what your headlamp and beacons show." },
    { id: "coins", name: "Coin Rush", desc: "60 seconds. Collect coins; crashes cost time, not your life." },
  ],
  howTo: ["Tap to jump, tap again in the air to double jump.", "Swipe down to slide under drones, or stomp them from above.", "Grab coins for streaks and power-ups."],
  keys: ["Space/↑ jump (again: double)", "↓ or drag down to slide"],
};

const DIFF = {
  easy: { speed: 0.78, gap: 1.28, lives: 3, powGap: 3, powVar: 2, dur: 1.3, lamp: 300, penalty: 2 },
  normal: { speed: 1.04, gap: 1.02, lives: 1, powGap: 5, powVar: 3, dur: 1, lamp: 235, penalty: 7 },
  hard: { speed: 1.36, gap: 0.74, lives: 1, powGap: 8, powVar: 3, dur: 0.75, lamp: 170, penalty: 9 },
};
const RUSH_TIME = 60;
/** Upward speed after stomping a drone. */
const BOUNCE = 560;

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const night = mode === "night", rush = mode === "coins";
  const scale = Math.min(w / 390, h / 315);
  const width = Math.min(820, w / scale), height = Math.min(700, h / scale);
  const ground = height - Math.min(125, height * .21);
  // Screen left above and below the stage; the sky and road run on through it.
  const spare = (h / scale - height) / 2, floor = height + spare;
  const fx = new Fx();
  const nightShade = document.createElement("canvas");
  if (night) {
    // Twice the stage, so the dark reaches every edge from wherever the lamp is.
    nightShade.width = Math.ceil(width * 2);
    nightShade.height = Math.ceil(floor * 2);
    const g = nightShade.getContext("2d")!;
    const cx = nightShade.width / 2, cy = nightShade.height / 2;
    const rg = g.createRadialGradient(cx, cy, D.lamp * .15, cx, cy, D.lamp);
    rg.addColorStop(0, "rgba(4,5,12,0)");
    rg.addColorStop(.7, "rgba(4,5,12,.55)");
    rg.addColorStop(1, "rgba(4,5,12,.95)");
    g.fillStyle = rg;
    g.fillRect(0, 0, nightShade.width, nightShade.height);
  }
  const combo = new Combo(99, 1e9, 5);
  const mint = C.good, pink = C.bad, gold = C.gold;
  const sun = c.createLinearGradient(0, ground - 216, 0, ground - 70);
  sun.addColorStop(0, theme.a);
  sun.addColorStop(1, theme.b);
  const road = c.createLinearGradient(0, ground, 0, floor);
  road.addColorStop(0, C.panel);
  road.addColorStop(1, C.bgDeep);
  const obstacles: { x: number; width: number; height: number; kind: "gap" | "gate" | "drone" }[] = [];
  const powers = ["Jetpack", "Shield", "Giant mode", "Coin magnet", "Rocket boost"];
  const icons = ["↑", "⬡", "✚", "∪", "»"], colors = [C.info, mint, "#ff9a55", C.violet, C.pink];
  const durations = [4, 1, 6, 8, 3].map((d, i) => (i === 1 ? d : d * D.dur)), timers = new Float32Array(5);
  const items: { x: number; y: number; kind: number }[] = [];
  /** Drones stomped since the runner last touched the road. */
  let stomps = 0;
  let distance = 0, next = width + 40, pattern = 0, wave = 1;
  let score = 0, bonus = 0, coins = 0;
  let pickup = 0, smoke = 0, danger = 0, lives = D.lives;
  let nextPower = 2, power = 0, travelScore = 0, timeLeft = RUSH_TIME, inv = 0;
  let altitude = 0, velocity = 0, jumps = 0, buffered = 0, slide = 0, squash = 0, spark = -1;
  let time = 0, last = performance.now(), frame = 0, dust = 0, pointer = -1, fingerY = 0;
  let ready = 1.15, goShown = false, finish = 0, finishMsg = "";
  let death = 0, fell = false, speed = 215 * D.speed, lastHaptic = 0;
  const buzz = (k: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(k);
  };

  function spawn() {
    pattern++;
    const x = next - distance;
    const kind = pattern % 5 === 3 ? "gap" : pattern % 5 === 0 ? "drone" : "gate";
    const size = kind === "gap" ? 78 + random() * 32 : kind === "drone" ? 51 : 22 + random() * 20;
    obstacles.push({ x, width: size, kind, height: kind === "gate" ? 26 + random() * 29 : 0 });
    const reward = pattern === nextPower;
    if (reward) nextPower += D.powGap + Math.floor(random() * D.powVar);
    const span = rush ? 2 : 1;
    for (let i = -span; i <= span; i++) {
      items.push({ x: x + size / 2 + i * 34, y: ground - (kind === "drone" ? 12 : 105 - Math.abs(i) * 14),
        kind: !i && reward ? power++ % powers.length : -1 });
    }
    if (kind === "drone" && pattern % 10 === 0) {
      // A squad flies one bounce apart, so stomping the first can carry you over all three.
      const step = speed * BOUNCE * 2 / 1700;
      for (let i = 1; i < 3; i++) obstacles.push({ x: x + step * i, width: size, kind, height: 0 });
      next += step * 2;
    }
    next += size + speed * (Math.max(.91, 1.21 - wave * .034) + random() * .32) * D.gap * (rush ? .85 : 1);
  }

  function jump() {
    if (death || finish || ready > 0 || timers[0] || timers[4]) return;
    if (jumps === 2) {
      buffered = .12;
      return;
    }
    slide = 0;
    velocity = jumps ? 480 : 580;
    fx.burst(75, ground - altitude, jumps ? gold : mint, 10, 120);
    jumps++;
  }
  function duck() {
    if (death || finish || ready > 0 || timers[0] || timers[4]) return;
    slide = .57;
    if (altitude > 0) velocity = -850;
    buffered = 0;
    fx.burst(64, ground - altitude, mint, 7, 100);
  }

  function update(dt: number) {
    const level = 1 + Math.floor(distance / 2600);
    if (level !== wave) {
      wave = level;
      fx.banner("WAVE " + wave, theme.a);
      fx.burst(width / 2, 72, gold, 24);
    }
    const cruising = Math.min(415, 215 + (wave - 1) * 23 + (distance % 2600) * .011) * D.speed;
    speed = cruising * (timers[4] ? 1.85 : 1);
    distance += speed * dt;
    if (!rush) travelScore += speed * dt * (combo.fever > 0 ? .2 : .1) / D.speed;
    slide = Math.max(0, slide - dt);
    squash = Math.max(0, squash - dt);
    inv = Math.max(0, inv - dt);
    combo.tick(dt);
    for (let j = 0; j < timers.length; j++) if (j !== 1) timers[j] = Math.max(0, timers[j] - dt);
    buffered -= dt;
    if (rush) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        finish = .9;
        finishMsg = "Time! " + coins + " coins";
        fx.banner("TIME!", C.warn);
        fx.flash(C.warn);
        return;
      }
    }
    if (timers[0]) {
      altitude += (Math.min(141, ground - 110) + 5 * Math.sin(time * 5) - altitude) * (1 - Math.exp(-dt * 10));
      jumps = 1;
      velocity = 0;
    } else if (jumps) {
      altitude += velocity * dt - 850 * dt * dt;
      velocity -= 1700 * dt;
      if (altitude <= 0) {
        altitude = jumps = velocity = stomps = 0;
        squash = .14;
        fx.burst(72, ground, "#c8c4ff", 7, 100);
        if (buffered > 0) {
          buffered = 0;
          jump();
        }
      }
    }
    dust -= dt;
    smoke -= dt;
    if ((timers[0] || timers[4]) && smoke <= 0) {
      fx.burst(55, ground - altitude - (timers[0] ? 2 : 19), "#c2b9fa", 2, 70);
      smoke = .035;
    }
    if (!altitude && dust < 0) {
      fx.burst(60, ground - 4, "#a1a5fb", slide ? 3 : 1, 60);
      dust = .065;
    }
    if (next - distance <= width + 50) spawn();
    const body = (slide ? 17 : 35) * (timers[2] ? 1.85 : 1), center = ground - altitude - body / 2;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      item.x -= speed * dt;
      if ((timers[3] || timers[0] || timers[4]) && item.kind < 0 && Math.abs(item.x - 75) < 160) {
        item.y += (center - item.y) * (1 - Math.exp(-dt * 17));
      }
      const reach = timers[2] || item.kind >= 0 ? 32 : 21;
      if (Math.abs(item.x - 75) < reach && Math.abs(item.y - center) < body / 2 + (item.kind >= 0 ? 18 : 9)) {
        if (item.kind < 0) {
          const multiplier = Math.min(5, 1 + Math.floor(combo.count / 5));
          combo.hit();
          if (combo.count % 12 === 0) {
            combo.fever = 5;
            fx.banner("FEVER!", C.gold);
          }
          coins++;
          const value = (combo.fever > 0 ? 20 : 10) * multiplier;
          bonus += value;
          fx.popup(item.x, item.y - 18, "+" + value + (multiplier > 1 ? " x" + multiplier : ""), combo.fever > 0 ? C.warn : gold);
          fx.burst(item.x, item.y, gold, 9);
          buzz("tap");
        } else {
          pickup = item.kind;
          timers[pickup] = durations[pickup];
          fx.pickup(75, center, powers[pickup], colors[pickup]);
          buzz("tap");
          if (pickup === 0 || pickup === 4) {
            slide = buffered = 0;
            if (pickup === 4) altitude = velocity = jumps = 0;
          }
        }
        items.splice(i, 1);
      } else if (item.x < 0) {
        if (item.kind < 0) combo.reset();
        items.splice(i, 1);
      }
    }
    danger = 0;
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const b = obstacles[i];
      b.x -= speed * dt;
      const end = b.x + b.width;
      if (end < 0) {
        obstacles.splice(i, 1);
        continue;
      }
      if (timers[0]) continue;
      const smash = timers[2] || timers[4];
      if (!smash && b.kind === "drone" && velocity < 0 && altitude > 34 && altitude < 66 && b.x < 91 && end > 59) {
        obstacles.splice(i, 1);
        altitude = 60;
        velocity = BOUNCE;
        jumps = 1;
        slide = buffered = 0;
        const reward = 50 * ++stomps * (combo.fever > 0 ? 2 : 1);
        bonus += reward;
        fx.impact(75, ground - 60, C.info, .6);
        fx.popup(95, ground - 112, (stomps > 1 ? "STOMP x" + stomps : "STOMP!") + " +" + reward, C.info, true);
        buzz("hit");
        continue;
      }
      const hit = b.kind === "gap" ? b.x < 72 && end > 78 && altitude <= 0 :
        b.x < (smash ? 101 : 87) && end > 63 && (b.kind === "gate" ? altitude + 2 < b.height : altitude < 60 && altitude + body > 23);
      if (!smash && !timers[1] && b.x > 75 && b.x < 172 && !altitude) danger = (172 - b.x) / 97;
      if (!hit) continue;
      if (smash) {
        if (b.kind !== "gap") {
          fx.hitStop(.045);
          fx.impact(75, center, timers[4] ? colors[4] : colors[2], .7);
          fx.burst(b.x, ground - 28, pink, 26);
          bonus += combo.fever > 0 ? 50 : 25;
        }
        obstacles.splice(i, 1);
        continue;
      }
      if (inv > 0) continue;
      fx.impact(75, center, timers[1] ? mint : pink, 1.4);
      buzz(timers[1] || rush || lives > 1 ? "hit" : "big");
      if (timers[1]) {
        timers[1] = 0;
        fx.popup(75, center - 30, "SAVED!", C.good, true);
        obstacles.splice(i, 1);
      } else if (rush) {
        timeLeft = Math.max(1, timeLeft - D.penalty);
        inv = 1;
        combo.reset();
        fx.flash(C.bad);
        fx.popup(75, center - 30, "-" + D.penalty + "s", C.bad, true);
        obstacles.splice(i, 1);
      } else if (--lives > 0) {
        inv = 1.2;
        combo.reset();
        fx.flash(C.bad);
        fx.popup(75, center - 30, "OUCH!", C.bad, true);
        obstacles.splice(i, 1);
      } else {
        death = .88;
        fell = b.kind === "gap";
        fx.slowMo(.5);
        fx.flash(C.bad);
        break;
      }
    }
    const total = Math.floor(travelScore) + bonus;
    if (total !== score) setScore(score = total);
  }

  function rect(x: number, y: number, a: number, b: number, r: number, color: string) {
    rrect(c, x, y, a, b, r);
    c.fillStyle = color;
    c.fill();
  }
  function scenery(offset: number) {
    if (wave > 1 || combo.fever > 0) {
      c.fillStyle = combo.fever > 0 ? "#ffc94d22" : colors[wave % 5] + "16";
      c.fillRect(-10, -spare - 10, width + 20, height + spare * 2 + 20);
    }
    c.fillStyle = sun;
    c.globalAlpha = .85;
    c.beginPath();
    c.arc(width * .75, ground - 140, 65, 0, TAU);
    c.fill();
    c.globalAlpha = 1;
    c.fillStyle = "#2a2358";
    c.beginPath();
    c.moveTo(-20, ground);
    for (let i = -1; i < width / 90 + 3; i++) {
      c.lineTo(i * 90 - offset * .08 % 180, ground - (i % 2 ? 132 : 67));
    }
    c.lineTo(width + 20, ground);
    c.fill();
    for (let layer = 1; layer <= 2; layer++) {
      const travel = offset * layer * .17;
      for (let i = -1; i < width / 43 + 2; i++) {
        const id = i + Math.floor(travel / 43);
        const x = i * 43 - travel % 43;
        const size = 40 + (2 - layer) * 27 + 24 * Math.sin(id * 37 + layer);
        c.fillStyle = layer === 1 ? "#282452" : "#151833";
        c.fillRect(x, ground - size, 42, size);
        c.fillRect(x + 9, ground - size - 7, 19, 8);
        c.fillStyle = layer === 1 ? "#af81ff47" : "#83d9ff4d";
        for (let j = 0; j < 3; j++) c.fillRect(x + 6 + j * 10, ground - size + 7, 5, 4);
      }
    }
    c.fillStyle = "#ffffff38";
    for (let i = 0; i < (speed - 230) / 12; i++) {
      c.fillRect(width - (offset * (1.3 + i * .03) + i * 173) % width, ground - 34 - i * 43 % 175, 32, 1.5);
    }
    c.fillStyle = road;
    c.fillRect(-10, ground, width + 20, floor - ground + 10);
    c.fillStyle = theme.a;
    c.fillRect(-10, ground, width + 20, 3);
    c.fillStyle = "#5962a8";
    for (let i = -offset % 46; i < width; i += 46) c.fillRect(i, ground + 13, 22, 3);
  }

  function runner(offset: number, trail = 0) {
    const stride = altitude ? .65 : Math.sin(offset / 9);
    c.save();
    const fall = death ? .88 - death : 0;
    c.translate(75 - trail * 17, ground - altitude + (fell ? fall * fall * 410 : 0));
    if (inv > 0 && Math.sin(time * 40) > 0) c.globalAlpha = .35;
    if (trail) c.globalAlpha = .32 - trail * .065;
    if (death) {
      c.globalAlpha = Math.min(1, death * 1.9);
      c.rotate(-fall * 5);
    }
    if (timers[2]) c.scale(1.85, 1.85);
    if (timers[3]) {
      c.strokeStyle = colors[3];
      c.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.arc(0, -18, 26 + (time * 35 + i * 13) % 39, -.65, .65); c.stroke();
      }
    }
    if (timers[1]) {
      c.fillStyle = "#39ff8827";
      c.strokeStyle = mint;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -18, 27 + 2 * Math.sin(time * 6), 0, TAU);
      c.fill();
      c.stroke();
    }
    c.scale(slide ? 1.25 : 1 + squash, slide ? .46 : 1 - squash * 1.5);
    if ((timers[0] || timers[4]) && !trail) {
      c.save();
      c.translate(-17, -17);
      if (timers[4]) c.rotate(Math.PI / 2);
      for (let k = 0; k < 3; k++) {
        c.fillStyle = k === 0 ? "#ff6c46" : k === 1 ? gold : "#fff";
        const r = 8 - k * 2;
        c.beginPath();
        c.moveTo(-r, 0); c.lineTo(r, 0); c.lineTo(0, 35 + Math.sin(time * 56) * 6 - 8 * k); c.fill();
      }
      rect(-7, -11, 14, 18, 3, timers[0] ? colors[0] : colors[4]);
      c.restore();
    }
    const torso = timers[2] ? colors[2] : timers[4] ? colors[4] : skin === 1 ? "#d7e4f2" : skin === 2 ? "#e8b84a" : mint;
    const lead = skin === 1 ? "#eef3f8" : skin === 2 ? "#fff1b8" : mint;
    const back = skin === 1 ? "#a8bdd2" : skin === 2 ? "#a86e16" : "#40b7bf";
    const scarf = skin === 1 ? "#f7fbff" : skin === 2 ? "#fff6d0" : pink;
    const arm = skin === 1 ? "#c5d4e4" : skin === 2 ? "#d4921a" : "#36b5be";
    for (let i = -1; i <= 1; i += 2) {
      rect(i * (5 + 7 * stride) - 4, -11 - Math.max(0, i * stride * 4), 9, 11, 3, i === 1 ? lead : back);
    }
    c.translate(0, altitude ? 0 : -Math.abs(stride) * 2);
    rect(-27, -22 + stride * 2, 23, 5, 2, scarf);
    block(c, -13, -35, 28, 27, torso, { r: 8 });

    rect(-5, -30, 21, 13, 5, "#151933");
    rect(6, -27, 6, 6, 2, "#fff");
    rect(-15 - stride * 4, -18, 10, 8, 4, arm);
    c.restore();
  }

  function drawItems() {
    for (const item of items) {
      if (item.kind < 0) {
        coin(c, item.x, item.y, 9, time + item.x * .004);
      } else powerOrb(c, item.x, item.y, 17, icons[item.kind], colors[item.kind], time);
    }
  }

  function draw() {
    backdrop(c, w, h, time, theme, { level: wave, pulse: combo.fever > 0 ? 1 : 0 });
    c.save();
    c.translate((w - width * scale) / 2, (h - height * scale) / 2);
    c.scale(scale, scale);
    c.beginPath();
    c.rect(0, -spare, width, height + spare * 2);
    c.clip();
    c.save();
    fx.camera(c, width / 2, height / 2);
    const offset = distance;
    scenery(offset);
    for (const b of obstacles) {
      if (b.kind === "gap") {
        c.fillStyle = C.bgDeep;
        c.fillRect(b.x, ground, b.width, floor - ground + 10);
        c.fillStyle = pink;
        c.fillRect(b.x - 4, ground, 4, 24);
        c.fillRect(b.x + b.width, ground, 4, 24);
      } else if (b.kind === "drone") {
        block(c, b.x, ground - 60, b.width, 36, pink, { r: 11 });
        rect(b.x + 6, ground - 55, b.width - 12, 16, 6, C.night + "b0");
        text(c, "↓", b.x + b.width / 2, ground - 46, 16);
      } else {
        block(c, b.x, ground - b.height, b.width, b.height, pink, { r: 5 });
        text(c, "↑", b.x + b.width / 2, ground - b.height / 2 + 3, 15);
      }
    }
    if (!night) drawItems();
    if (timers[4]) for (let j = 4; j >= 1; j--) runner(offset - j * 8, j);
    runner(offset);
    if (skin === 2 && !death) {
      const mark = time * 8 | 0;
      if (mark !== spark) { spark = mark; fx.burst(68, ground - altitude - 22, "#fff6c8", 3, 40); }
    }
    if (night) {
      const R = D.lamp * (1 + Math.sin(time * 9) * .02);
      const cy = ground - altitude - 22;
      const cx = 75 + R * .3;
      const dw = nightShade.width * (R / D.lamp);
      const dh = nightShade.height * (R / D.lamp);
      c.drawImage(nightShade, cx - dw / 2, cy - dh / 2, dw, dh);
      drawItems();
      for (const b of obstacles) {
        const blink = .55 + .45 * Math.sin(time * 8 + b.x * .05);
        const bx = b.kind === "gap" ? [b.x, b.x + b.width] : [b.x + b.width / 2];
        const by = b.kind === "gap" ? ground + 4 : b.kind === "drone" ? ground - 66 : ground - b.height - 8;
        for (const x of bx) {
          c.globalAlpha = .25 * blink;
          c.fillStyle = pink;
          c.beginPath(); c.arc(x, by, 11, 0, TAU); c.fill();
          c.globalAlpha = blink;
          c.beginPath(); c.arc(x, by, 4, 0, TAU); c.fill();
        }
      }
      c.globalAlpha = 1;
    }
    fx.drawWorld(c);
    c.restore();
    const pr: { icon: string; color: string; frac: number }[] = [];
    for (let i = 0; i < 5; i++) if (timers[i] > 0) pr.push({ icon: icons[i], color: colors[i], frac: i === 1 ? 1 : timers[i] / durations[i] });
    if (combo.fever > 0) pr.push({ icon: "x2", color: C.gold, frac: combo.fever / 5 });
    const mult = Math.min(5, 1 + Math.floor(combo.count / 5));
    const secs = Math.ceil(timeLeft);
    const below = hud(c, width, theme, {
      left: "Wave " + wave,
      center: rush ? Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : Math.floor(distance / 10) + " m",
      right: rush ? (combo.fever > 0 ? "FEVER x2" : "x" + mult + " · " + coins) : undefined,
      lives: rush ? undefined : { n: lives, max: D.lives },
    }, 8 - spare);
    if (pr.length) powerRow(c, width / 2, below + 12, pr);
    if (!pr.length && ready <= 0 && distance < 1800) text(c, "TAP TO JUMP  ·  SWIPE DOWN TO SLIDE", width / 2, ground + 40, 13, C.muted, { alpha: .8 });
    c.restore();
    c.save();
    c.scale(scale, scale);
    fx.drawOverlay(c, w / scale, h / scale);
    c.restore();
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const elapsed = Math.max(0, Math.min(.035, (now - last) / 1000));
    last = now;
    const dt = fx.step(elapsed);
    time += dt;
    fx.danger = Math.max(danger, rush && !finish && timeLeft < 8 ? .6 : 0);
    if (death) {
      death -= dt;
      if (death <= 0) {
        cleanup();
        gameOver(fell ? "Mind the gap!" : "Run over · Wave " + wave);
        return;
      }
    } else if (finish) {
      finish -= dt;
      if (finish <= 0) {
        cleanup();
        gameOver(finishMsg);
        return;
      }
    } else if (ready > 0) {
      ready -= elapsed;
      if (!goShown && ready < .55) {
        goShown = true;
        fx.banner("GO!", C.good);
      }
    } else update(dt);
    draw();
    frame = requestAnimationFrame(tick);
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      pointer = -1;
      return;
    }
    if (e.type === "pointerdown") {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      fingerY = e.offsetY;
      canvas.setPointerCapture(pointer);
    } else if (pointer === e.pointerId) {
      if (e.type === "pointercancel") pointer = -1;
      else if (e.offsetY - fingerY > 21 * scale) {
        duck();
        pointer = -1;
      } else if (e.type === "pointerup") {
        jump();
        pointer = -1;
      }
    }
  }
  function key(e: KeyboardEvent) {
    if (e.key !== " " && e.key !== "ArrowUp" && e.key !== "ArrowDown" || isPaused()) return;
    e.preventDefault();
    if (!e.repeat) e.key === "ArrowDown" ? duck() : jump();
  }
  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, tap);
    window.removeEventListener("keydown", key);
  }
  for (const event of events) canvas.addEventListener(event, tap);
  window.addEventListener("keydown", key);
  fx.banner("READY", C.warn);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
