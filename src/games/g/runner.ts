import type { StartGame } from "../types";

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 390, h / 315);
  const width = Math.min(820, w / scale), height = Math.min(700, h / scale);
  const ground = height - Math.min(125, height * .21), mid = width / 2;
  c.translate((w - width * scale) / 2, (h - height * scale) / 2);
  c.scale(scale, scale);
  c.fillStyle = "#0d0f1a";
  c.fillRect((width - w / scale) / 2, (height - h / scale) / 2, w / scale, h / scale);
  c.beginPath();
  c.rect(0, 0, width, height);
  c.clip();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const mint = "#5bffe1", pink = "#ff668d", gold = "#ffdb68";
  const sky = c.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#0d0f1a");
  sky.addColorStop(.43, "#282056");
  sky.addColorStop(.76, "#9b4290");
  sky.addColorStop(1, "#171832");
  const sun = c.createLinearGradient(0, ground - 216, 0, ground - 70);
  sun.addColorStop(0, "#ffda88");
  sun.addColorStop(1, "#ff629e");
  const road = c.createLinearGradient(0, ground, 0, height);
  road.addColorStop(0, "#252a53");
  road.addColorStop(1, "#0d0f1a");
  const stars = Array.from({length: 60}, () => ({ x: Math.random() * width, y: Math.random() * ground }));
  const obstacles: { x: number; width: number; height: number; kind: "gap" | "gate" | "drone" }[] = [];
  const powers = ["Jetpack", "Shield", "Giant mode", "Coin magnet", "Rocket boost"];
  const icons = ["↑", "⬡", "✚", "∪", "»"], colors = ["#76bcff", mint, "#ff9a55", "#ef93ff", "#ff6697"];
  const durations = [4, 1, 6, 8, 3], timers = new Float32Array(5);
  const items: { x: number; y: number; kind: number }[] = [];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const particles = Array.from({ length: 200 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "", smoke: false,
  }));
  let live = 0, freeze = 0;
  let distance = 0, next = width + 40, pattern = 0, wave = 1, banner = 0;
  let score = 0, bonus = 0, streak = 0, pop = "", popTime = 0, fever = 0;
  let pickup = 0, notice = 0, ripple = 1, ringY = 0, ink = mint, smoke = 0, danger = 0;
  let nextPower = 2, power = 0, travelScore = 0;
  let altitude = 0, velocity = 0, jumps = 0, buffered = 0, slide = 0, squash = 0;
  let time = 0, last = performance.now(), frame = 0, dust = 0, pointer = -1, fingerY = 0;
  let started = false, death = 0, shake = 0, fell = false, speed = 215;

  function burst(x: number, y: number, color: string, count: number, puff = false) {
    for (let i = 0; i < count && live < particles.length; i++) {
      const a = Math.random() * 6.29, v = 45 + Math.random() * (count > 25 ? 280 : 90);
      const p = particles[live++];
      p.x = x; p.y = y;
      p.vx = puff ? -speed * .64 : Math.cos(a) * v - 80;
      p.vy = puff ? Math.sin(a) * 25 : Math.sin(a) * v - 50;
      p.life = count > 25 ? .85 : .4; p.color = color; p.smoke = puff;
    }
  }
  function impact(y: number, color: string) {
    ripple = 0; ringY = y; ink = color;
    burst(75, y, color, 34);
  }
  function popup(s: string) {
    pop = s;
    popTime = .64;
  }
  function spawn() {
    pattern++;
    const x = next - distance;
    const kind = pattern % 5 === 3 ? "gap" : pattern % 5 === 0 ? "drone" : "gate";
    const size = kind === "gap" ? 78 + Math.random() * 32 : kind === "drone" ? 51 : 22 + Math.random() * 20;
    obstacles.push({ x, width: size, kind, height: kind === "gate" ? 26 + Math.random() * 29 : 0 });
    const reward = pattern === nextPower;
    if (reward) nextPower += 5 + Math.floor(Math.random() * 3);
    for (let i = -1; i <= 1; i++) {
      items.push({ x: x + size / 2 + i * 34, y: ground - (kind === "drone" ? 12 : 105 - Math.abs(i) * 14),
        kind: !i && reward ? power++ % powers.length : -1 });
    }
    next += size + speed * (Math.max(.91, 1.21 - wave * .034) + Math.random() * .32);
  }

  function jump() {
    if (death || timers[0] || timers[4]) return;
    if (!started) {
      started = true;
      banner = 1.1;
      return;
    }
    if (jumps === 2) {
      buffered = .12;
      return;
    }
    slide = 0;
    velocity = jumps ? 480 : 580;
    burst(75, ground - altitude, jumps ? gold : mint, 10);
    jumps++;
  }
  function duck() {
    if (!started || death || timers[0] || timers[4]) return;
    slide = .57;
    if (altitude > 0) velocity = -850;
    buffered = 0;
    burst(64, ground - altitude, mint, 7);
  }

  function update(dt: number) {
    const level = 1 + Math.floor(distance / 2600);
    if (level !== wave) {
      wave = level;
      banner = 1.15;
      burst(mid, 72, gold, 24);
    }
    const cruising = Math.min(415, 215 + (wave - 1) * 23 + (distance % 2600) * .011);
    speed = cruising * (timers[4] ? 1.85 : 1);
    distance += speed * dt;
    travelScore += speed * dt * (fever > 0 ? .2 : .1);
    banner -= dt;
    slide = Math.max(0, slide - dt);
    squash = Math.max(0, squash - dt);
    for (let j = 0; j < timers.length; j++) if (j !== 1) timers[j] = Math.max(0, timers[j] - dt);
    buffered -= dt;
    if (timers[0]) {
      altitude += (Math.min(141, ground - 110) + 5 * Math.sin(time * 5) - altitude) * (1 - Math.exp(-dt * 10));
      jumps = 1;
      velocity = 0;
    } else if (jumps) {
      altitude += velocity * dt - 850 * dt * dt;
      velocity -= 1700 * dt;
      if (altitude <= 0) {
        altitude = jumps = velocity = 0;
        squash = .14;
        burst(72, ground, "#c8c4ff", 7);
        if (buffered > 0) {
          buffered = 0;
          jump();
        }
      }
    }
    dust -= dt;
    smoke -= dt;
    if ((timers[0] || timers[4]) && smoke <= 0) {
      burst(55, ground - altitude - (timers[0] ? 2 : 19), "#c2b9fa", 2, true);
      smoke = .035;
    }
    if (!altitude && dust < 0) {
      burst(60, ground - 4, "#a1a5fb", slide ? 3 : 1);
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
          const multiplier = Math.min(5, 1 + Math.floor(streak++ / 5));
          if (streak % 12 === 0) fever = 5;
          const value = (fever > 0 ? 20 : 10) * multiplier;
          bonus += value;
          popup("+" + value + (multiplier > 1 ? "  ×" + multiplier : ""));
          burst(item.x, item.y, gold, 9);
        } else {
          pickup = item.kind;
          timers[pickup] = durations[pickup];
          notice = 1.12;
          impact(center, colors[pickup]);
          if (pickup === 0 || pickup === 4) {
            slide = buffered = 0;
            if (pickup === 4) altitude = velocity = jumps = 0;
          }
        }
        items.splice(i, 1);
      } else if (item.x < 0) {
        if (item.kind < 0) streak = 0;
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
      const hit = b.kind === "gap" ? b.x < 72 && end > 78 && altitude <= 0 :
        b.x < (smash ? 101 : 87) && end > 63 && (b.kind === "gate" ? altitude + 2 < b.height : altitude < 60 && altitude + body > 23);
      if (!smash && !timers[1] && b.x > 75 && b.x < 172 && !altitude) danger = (172 - b.x) / 97;
      if (!hit) continue;
      if (smash) {
        if (b.kind !== "gap") {
          freeze = .045;
          shake = .17;
          impact(center, timers[4] ? colors[4] : colors[2]);
          burst(b.x, ground - 28, pink, 26);
          bonus += fever > 0 ? 50 : 25;
        }
        obstacles.splice(i, 1);
        continue;
      }
      shake = .31;
      freeze = .065;
      impact(center, timers[1] ? mint : pink);
      if (timers[1]) {
        timers[1] = 0;
        popup("Saved!");
        obstacles.splice(i, 1);
      } else {
        death = .88;
        fell = b.kind === "gap";
        break;
      }
    }
    const total = Math.floor(travelScore) + bonus;
    if (total !== score) setScore(score = total);
  }

  function label(s: string, x: number, y: number, size: number, color = "#fff") {
    c.font = "800 " + size + "px system-ui";
    c.fillStyle = color;
    c.fillText(s, x, y);
  }
  function rect(x: number, y: number, a: number, b: number, r: number, color: string) {
    c.beginPath();
    c.roundRect(x, y, a, b, r);
    c.fillStyle = color;
    c.fill();
  }
  function skyline(offset: number) {
    c.fillStyle = sky;
    c.fillRect(-10, -10, width + 20, height + 20);
    if (wave > 1 || fever > 0 || notice > 1.04 && !reduced) {
      c.fillStyle = notice > 1.04 && !reduced ? colors[pickup] + "31" :
        fever > 0 ? "#ff883a30" : colors[wave % 5] + "16";
      c.fillRect(-10, -10, width + 20, height + 20);
    }
    c.fillStyle = "#e0dfff80";
    for (const star of stars) c.fillRect((star.x + width - offset * .025 % width) % width, star.y, 1.6, 1.6);
    c.fillStyle = sun;
    c.beginPath();
    c.arc(width * .75, ground - 140, 65, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#362b67";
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
    c.fillRect(-10, ground, width + 20, height - ground + 10);
    c.fillStyle = "#7589ff";
    c.fillRect(-10, ground, width + 20, 4);
    c.fillStyle = "#5962a8";
    for (let i = -offset % 46; i < width; i += 46) c.fillRect(i, ground + 13, 22, 3);
  }

  function runner(offset: number, trail = 0) {
    const stride = altitude ? .65 : Math.sin(offset / 9);
    c.save();
    const fall = death ? .88 - death : 0;
    c.translate(75 - trail * 17, ground - altitude + (fell ? fall * fall * 410 : 0));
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
      c.fillStyle = "#5bffe127";
      c.strokeStyle = mint;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -18, 27 + 2 * Math.sin(time * 6), 0, 6.29);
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
    for (let i = -1; i <= 1; i += 2) {
      rect(i * (5 + 7 * stride) - 4, -11 - Math.max(0, i * stride * 4), 9, 11, 3, i === 1 ? mint : "#40b7bf");
    }
    c.translate(0, altitude ? 0 : -Math.abs(stride) * 2);
    rect(-27, -22 + stride * 2, 23, 5, 2, pink);
    rect(-13, -35, 28, 27, 8, timers[2] ? colors[2] : timers[4] ? colors[4] : mint);
    rect(-5, -30, 21, 13, 5, "#151933");
    rect(6, -27, 6, 6, 2, "#fff");
    rect(-15 - stride * 4, -18, 10, 8, 4, "#36b5be");
    c.restore();
  }

  function draw(dt: number) {
    c.save();
    if (!reduced) {
      c.translate(shake * (16 * Math.sin(time * 98) - 16), shake * (15 * Math.cos(time * 74) - ground * .055));
      c.scale(1 + shake * .055, 1 + shake * .055);
    }
    const offset = started ? distance : time * 38;
    skyline(offset);
    for (const b of obstacles) {
      if (b.kind === "gap") {
        c.fillStyle = "#0d0f1a";
        c.fillRect(b.x, ground, b.width, height - ground + 10);
        c.fillStyle = pink;
        c.fillRect(b.x - 4, ground, 4, 24);
        c.fillRect(b.x + b.width, ground, 4, 24);
      } else if (b.kind === "drone") {
        rect(b.x, ground - 60, b.width, 36, 11, pink);
        rect(b.x + 6, ground - 55, b.width - 12, 16, 6, "#491e4a");
        label("↓", b.x + b.width / 2, ground - 46, 16);
      } else {
        rect(b.x, ground - b.height, b.width, b.height, 5, "#bf4273");
        rect(b.x, ground - b.height, b.width, 7, 3, pink);
        label("↑", b.x + b.width / 2, ground - b.height / 2 + 3, 15);
      }
    }
    for (const item of items) {
      if (item.kind < 0) {
        const r = 3 + Math.abs(Math.cos(time * 5 + item.x * .01)) * 5;
        rect(item.x - r, item.y - 9, r * 2, 18, r, gold);
        rect(item.x - 1, item.y - 5, 2, 10, 1, "#fff8cf");
      } else {
        const color = colors[item.kind], r = 20 + 2 * Math.sin(time * 6);
        rect(item.x - r, item.y - r, r * 2, r * 2, r, color + "4a");
        rect(item.x - 14, item.y - 14, 28, 28, 10, color);
        label(icons[item.kind], item.x, item.y, 21, "#121b31");
      }
    }
    if (timers[4] && !reduced) for (let j = 4; j >= 1; j--) runner(offset - j * 8, j);
    c.save();
    if (ripple < .4) {
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.globalAlpha = 1 - ripple * 2.5;
      c.beginPath(); c.arc(75, ringY, 15 + ripple * 198, 0, 6.29); c.stroke();
    }
    c.globalCompositeOperation = "lighter";
    for (let i = live - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += (p.vy += 360 * dt) * dt;
      c.globalAlpha = Math.min(1, p.life * 3);
      c.fillStyle = p.color;
      if (p.smoke) {
        c.globalAlpha = p.life * .48;
        c.beginPath(); c.arc(p.x, p.y, 12 - 20 * p.life, 0, 6.29); c.fill();
      } else if (i % 3) {
        c.strokeStyle = p.color;
        c.lineWidth = 2;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); c.stroke();
      } else c.fillRect(p.x, p.y, 5, 5);
      if ((p.life -= dt) <= 0) {
        particles[i] = particles[--live];
        particles[live] = p;
      }
    }
    c.restore();
    if (danger && !reduced) {
      c.globalAlpha = danger * .35;
      c.lineWidth = 10; c.strokeStyle = pink;
      c.strokeRect(0, 0, width, height);
      c.globalAlpha = 1;
    }
    runner(offset);
    if (!started) {
      const title = ground * .23;
      label("DASH PANTS", mid, title + Math.sin(time * 2) * 4, 34, mint);
      c.globalAlpha = .81 + Math.sin(time * 4) * .19;
      label("Tap to start", mid, title + 48, 22);
      c.globalAlpha = 1;
      label("Tap twice to double jump  ·  Swipe down to slide", mid, ground + 40, 14, "#d8defb");
    } else {
      label("Wave " + wave, 57, 28, 17, mint);
      label("Streak " + streak, width - 66, 28, 17, gold);
      if (notice > 0) {
        label(powers[pickup] + "!", mid, 58, 23, colors[pickup]);
      } else if (banner > 0) {
        c.globalAlpha = Math.min(1, banner * 3);
        label("Wave " + wave, mid, 67 - banner * 10, 25);
        c.globalAlpha = 1;
      }
      if (popTime > 0) {
        c.globalAlpha = Math.min(1, popTime * 4);
        c.save();
        c.translate(94, Math.max(89, ground - 163 + popTime * 40));
        const punch = Math.max(0, popTime - .45);
        c.rotate(reduced ? 0 : -punch * .45);
        label(pop, 0, 0, 16 + Math.min(5, streak / 5) + punch * 29, fever > 0 ? "#ffad59" : gold);
        c.restore();
        c.globalAlpha = 1;
      }
      let active = fever > 0 ? 1 : 0, slot = 0;
      for (const timer of timers) if (timer > 0) active++;
      if (!active) label("Tap to jump  ·  Swipe ↓ to slide", mid, ground + 40, 15, "#bfc9f0");
      for (let i = 0; i <= 5; i++) {
        const left = i === 5 ? fever : timers[i];
        if (left <= 0) continue;
        const step = Math.min(94, (width - 10) / active), x = mid + (slot++ - (active - 1) / 2) * step;
        const hue = i === 5 ? gold : colors[i];
        const text = i === 5 ? "FEVER ×2" : icons[i] + (i === 1 ? " Shield" : " " + Math.ceil(left) + "s");
        label(text, x, ground + 35, 14, hue);
        rect(x - step * .39, ground + 48, step * .78, 4, 2, hue + "36");
        rect(x - step * .39, ground + 48, step * .78 * left / (i === 5 ? 5 : durations[i]), 4, 2, hue);
      }
    }
    c.restore();
  }

  function tick(now: number) {
    const elapsed = Math.min(.035, (now - last) / 1000);
    const dt = freeze > 0 ? 0 : elapsed * (death > .62 ? .5 : 1);
    freeze -= elapsed;
    notice -= dt; ripple += dt; fever -= dt;
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt);
    popTime -= dt;
    if (death) {
      death -= dt;
      if (death <= 0) {
        cleanup();
        gameOver(fell ? "Mind the gap!" : "Run over · Wave " + wave);
        return;
      }
    } else if (started) update(dt);
    draw(dt);
    frame = requestAnimationFrame(tick);
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    if (e.type === "pointerdown") {
      if (!started) return jump();
      if (pointer !== -1) return;
      pointer = e.pointerId;
      fingerY = e.clientY;
      canvas.setPointerCapture(pointer);
    } else if (pointer === e.pointerId) {
      if (e.type === "pointercancel") pointer = -1;
      else if (e.clientY - fingerY > 21 * scale) {
        duck();
        pointer = -1;
      } else if (e.type === "pointerup") {
        jump();
        pointer = -1;
      }
    }
  }
  function key(e: KeyboardEvent) {
    if (e.key !== " " && e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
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
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
