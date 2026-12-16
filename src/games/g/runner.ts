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
  const items: { x: number; y: number; kind: "coin" | "shield" | "magnet" }[] = [];
  const particles: { x: number; y: number; vx: number; vy: number; color: string; life: number }[] = [];
  let distance = 0, next = width + 40, pattern = 0, wave = 1, banner = 0;
  let score = 0, bonus = 0, streak = 0, magnet = 0, shield = false, pop = "", popTime = 0;
  let altitude = 0, velocity = 0, jumps = 0, buffered = 0, slide = 0, squash = 0;
  let time = 0, last = performance.now(), frame = 0, dust = 0, pointer = -1, fingerY = 0;
  let started = false, death = 0, shake = 0, fell = false, speed = 215;

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count && particles.length < 165; i++) {
      const a = Math.random() * 6.29, v = 45 + Math.random() * (count > 25 ? 280 : 90);
      particles.push({ x, y, vx: Math.cos(a) * v - 80, vy: Math.sin(a) * v - 50,
        life: count > 25 ? .85 : .4, color });
    }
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
    for (let i = -1; i <= 1; i++) {
      items.push({ x: x + size / 2 + i * 34, y: ground - (kind === "drone" ? 12 : 105 - Math.abs(i) * 14),
        kind: i || pattern % 4 ? "coin" : pattern % 8 ? "shield" : "magnet" });
    }
    next += size + speed * (Math.max(.91, 1.21 - wave * .034) + Math.random() * .32);
  }

  function jump() {
    if (death) return;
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
    if (!started || death) return;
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
    speed = Math.min(415, 215 + (wave - 1) * 23 + (distance % 2600) * .011);
    distance += speed * dt;
    banner -= dt;
    slide = Math.max(0, slide - dt);
    squash = Math.max(0, squash - dt);
    magnet = Math.max(0, magnet - dt);
    buffered -= dt;
    if (jumps) {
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
    if (!altitude && dust < 0) {
      burst(60, ground - 4, "#a1a5fb", slide ? 3 : 1);
      dust = .065;
    }
    if (next - distance <= width + 50) spawn();
    const body = slide ? 17 : 35, center = ground - altitude - body / 2;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      item.x -= speed * dt;
      if (magnet > 0 && item.kind === "coin" && Math.abs(item.x - 75) < 145) {
        item.y += (center - item.y) * (1 - Math.exp(-dt * 17));
      }
      if (Math.abs(item.x - 75) < 21 && Math.abs(item.y - center) < body / 2 + 9) {
        if (item.kind === "coin") {
          const multiplier = Math.min(5, 1 + Math.floor(streak++ / 5));
          bonus += 10 * multiplier;
          popup("+" + 10 * multiplier + (multiplier > 1 ? "  ×" + multiplier : ""));
        } else {
          if (item.kind === "shield") shield = true;
          else magnet = 8;
          popup(item.kind === "shield" ? "Shield" : "Magnet");
        }
        burst(item.x, item.y, item.kind === "coin" ? gold : mint, 9);
        items.splice(i, 1);
      } else if (item.x < 0) {
        if (item.kind === "coin") streak = 0;
        items.splice(i, 1);
      }
    }
    const total = Math.floor(distance / 10) + bonus;
    if (total !== score) setScore(score = total);
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const b = obstacles[i];
      b.x -= speed * dt;
      const end = b.x + b.width;
      if (end < 0) {
        obstacles.splice(i, 1);
        continue;
      }
      const hit = b.kind === "gap" ? b.x < 72 && end > 78 && altitude <= 0 :
        b.x < 87 && end > 63 && (b.kind === "gate" ? altitude + 2 < b.height : altitude < 60 && altitude + body > 23);
      if (!hit) continue;
      shake = .31;
      burst(75, center, shield ? mint : pink, shield ? 36 : 75);
      if (shield) {
        shield = false;
        popup("Saved!");
        obstacles.splice(i, 1);
      } else {
        death = .88;
        fell = b.kind === "gap";
        return;
      }
    }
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

  function runner(offset: number) {
    const stride = altitude ? .65 : Math.sin(offset / 9);
    c.save();
    const fall = death ? .88 - death : 0;
    c.translate(75, ground - altitude + (fell ? fall * fall * 410 : 0));
    if (death) {
      c.globalAlpha = Math.min(1, death * 1.9);
      c.rotate(-fall * 5);
    }
    if (shield) {
      c.fillStyle = "#5bffe127";
      c.strokeStyle = mint;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -18, 27 + 2 * Math.sin(time * 6), 0, 6.29);
      c.fill();
      c.stroke();
    }
    c.scale(slide ? 1.25 : 1 + squash, slide ? .46 : 1 - squash * 1.5);
    for (let i = -1; i <= 1; i += 2) {
      rect(i * (5 + 7 * stride) - 4, -11 - Math.max(0, i * stride * 4), 9, 11, 3, i === 1 ? mint : "#40b7bf");
    }
    c.translate(0, altitude ? 0 : -Math.abs(stride) * 2);
    rect(-27, -22 + stride * 2, 23, 5, 2, pink);
    rect(-13, -35, 28, 27, 8, mint);
    rect(-5, -30, 21, 13, 5, "#151933");
    rect(6, -27, 6, 6, 2, "#fff");
    rect(-15 - stride * 4, -18, 10, 8, 4, "#36b5be");
    c.restore();
  }

  function draw(dt: number) {
    c.save();
    c.translate(shake * 18 * Math.sin(time * 98), shake * 19 * Math.cos(time * 74));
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
      if (item.kind === "coin") {
        const r = 3 + Math.abs(Math.cos(time * 5 + item.x * .01)) * 5;
        rect(item.x - r, item.y - 9, r * 2, 18, r, gold);
        rect(item.x - 1, item.y - 5, 2, 10, 1, "#fff8cf");
      } else {
        rect(item.x - 12, item.y - 12, 24, 24, 10, mint);
        label(item.kind === "shield" ? "S" : "M", item.x, item.y, 15, "#121b31");
      }
    }
    runner(offset);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += (p.vy += 360 * dt) * dt;
      c.globalAlpha = Math.min(1, p.life * 3);
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 4, 4);
      if ((p.life -= dt) <= 0) particles.splice(i, 1);
    }
    c.globalAlpha = 1;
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
      if (banner > 0) {
        c.globalAlpha = Math.min(1, banner * 3);
        label("Wave " + wave, mid, 67 - banner * 10, 25);
        c.globalAlpha = 1;
      }
      if (popTime > 0) {
        c.globalAlpha = Math.min(1, popTime * 4);
        label(pop, 86, ground - 163 + popTime * 40, 17, gold);
        c.globalAlpha = 1;
      }
      const status = (shield ? "Shield   " : "") + (magnet ? "Magnet " + Math.ceil(magnet) : "");
      label(status || "Tap to jump  ·  Swipe ↓ to slide", mid, ground + 40, 15, status ? mint : "#bfc9f0");
    }
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.min(.035, (now - last) / 1000);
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
