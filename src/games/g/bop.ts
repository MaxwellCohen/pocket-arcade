import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 324, h / 454);
  const left = w / 2 - 150 * scale, top = h / 2 - 150 * scale;
  const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * .65);
  bg.addColorStop(0, "#1a404e");
  bg.addColorStop(.65, "#151d36");
  bg.addColorStop(1, "#0d0f1a");
  function skin(light: string, dark: string) {
    const g = ctx.createRadialGradient(-10, -16, 2, 0, 0, 38);
    g.addColorStop(0, light);
    g.addColorStop(1, dark);
    return g;
  }
  const coats = { mole: skin("#f4ac72", "#9a4b41"), gold: skin("#fff998", "#ff9c18"), bomb: skin("#ff7382", "#bd1448") };
  type Kind = keyof typeof coats;
  let kind: Kind = "mole";
  let score = 0, lives = 3, streak = 0, frenzy = 0, wave = 1, banner = 0;
  let hole = -1, age = 0, duration = 0, retreat = 0, hit = false;
  let playing = false, elapsed = 0, time = 0, last = performance.now(), frame = 0;
  let finish = "", delay = 0, shake = 0;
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
    { name: "Mega Hammer", icon: "⚒", color: "#ffa374", duration: 5 },
    { name: "Slow-mo", icon: "◷", color: "#bfa2ff", duration: 6 },
    { name: "Auto-bonker", icon: "⚙", color: "#86ffac", duration: 5 },
    { name: "Shield", icon: "◆", color: "#74eaff", duration: 1 },
    { name: "Gold rush", icon: "★", color: "#ffe86c", duration: 4 },
  ];
  const active = powers.map(() => 0);
  let gift = -1, nextGift = 4, id = Math.floor(Math.random() * 5), notice = 0;
  let robot = 0, strikes = 0, kick = 0, impact = 0, dizzy = -1;
  const danger = ctx.createRadialGradient(w / 2, h / 2, w * .24, w / 2, h / 2, Math.hypot(w, h) / 2);
  danger.addColorStop(0, "#ff365900");
  danger.addColorStop(1, "#ff3659a0");
  const x = (i: number) => 50 + i % 3 * 100;
  const y = (i: number) => 50 + Math.floor(i / 3) * 100;
  const sparks = Array.from({ length: 220 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, color: "", life: 0, kind: 0 }));
  let live = 0;
  function burst(cx: number, cy: number, color: string, count: number, speed = 150, kind = 0) {
    for (let j = 0; j < count && live < sparks.length; j++) {
      const a = Math.random() * 6.28, v = (.35 + Math.random()) * speed;
      const p = sparks[live++];
      p.x = cx;
      p.y = cy;
      p.vx = Math.cos(a) * v;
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
        ctx.fillStyle = p.color;
        ctx.font = "900 13px system-ui";
        ctx.fillText("★", p.x, p.y);
      } else if (p.kind === 2) {
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 9 * p.life, 12 * p.life);
        ctx.globalCompositeOperation = "lighter";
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
  const popups: { x: number; y: number; text: string; life: number; color: string }[] = [];

  function appear() {
    const first = hole < 0;
    hole = first ? Math.floor(Math.random() * 9) : (hole + 1 + Math.floor(Math.random() * 8)) % 9;
    if (hole === gift) hole = (hole + 1) % 9;
    const r = Math.random();
    kind = active[4] ? "gold" : first ? "mole" : kind !== "bomb" && !frenzy && r < .17 ? "bomb" : r > .84 ? "gold" : "mole";
    burst(x(hole), y(hole) + 15, "#bf8768", 9, 80, 2);
    duration = kind === "bomb" ? .76 : 1.22 - .125 * (wave - 1) + Math.random() * .13;
    age = retreat = 0;
    hit = false;
  }

  function collect() {
    const p = powers[id];
    active[id] = p.duration;
    if (id === 2) {
      robot = 0;
      strikes = 5;
    }
    if (id === 4 && !retreat) kind = "gold";
    notice = 1.1;
    flash = .08;
    tint = p.color;
    ring(x(gift), y(gift), tint);
    burst(x(gift), y(gift), tint, 22, 120, 1);
    gift = -1;
  }

  function end(text: string) {
    finish = text;
    delay = .85;
    stop = .065;
    slow = .3;
    shake = .28;
    burst(150, 150, lives ? "#ffeb6e" : "#ff6081", 75);
  }
  function loseLife() {
    lives--;
    streak = frenzy = 0;
    shake = .24;
    flash = .08;
    tint = "#ff2858";
    stop = .06;
    burst(x(hole), y(hole), "#ff527d", 25);
    popups.push({ x: x(hole), y: y(hole), text: "−1 ♥", life: .7, color: "#ff8096" });
    if (!lives) end("Out of hearts!");
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (finish) return;
    if (!playing) {
      playing = true;
      banner = 1;
      appear();
      return;
    }
    const col = Math.floor((e.offsetX - left) / (100 * scale)), row = Math.floor((e.offsetY - top) / (100 * scale));
    if (col < 0 || col >= 3 || row < 0 || row >= 3) return;
    const i = row * 3 + col;
    if (i === gift) return collect();
    if (retreat) return;
    if (active[0]) {
      for (let j = row * 3; j < row * 3 + 3; j++) ring(x(j), y(j), powers[0].color, 51);
      if (row !== Math.floor(hole / 3)) return;
    } else if (i !== hole) return;
    bonk();
  }

  function bonk() {
    hit = true;
    retreat = frenzy ? .12 : .19;
    kick = (150 - x(hole)) / 100;
    ring(x(hole), y(hole), "#ffdda1", 53);
    if (kind === "bomb") {
      if (!active[3]) return loseLife();
      active[3] = 0;
      burst(x(hole), y(hole), powers[3].color, 28);
      popups.push({ x: x(hole), y: y(hole), text: "Safe!", life: .7, color: powers[3].color });
      return;
    }
    dizzy = hole;
    impact = .41;
    pulse = .3;
    streak++;
    const reward = (kind === "gold" ? 5 : 1) * (frenzy ? 2 : 1);
    setScore(score += reward);
    if (streak % 10 === 0) {
      frenzy = 4;
      slow = .19;
    }
    if (kind === "gold" || streak % 10 === 0) stop = .05;
    if (kind === "gold" || frenzy) shake = .11;
    const color = kind === "gold" ? "#ffde51" : frenzy ? "#ff99ee" : "#83ffda";
    burst(x(hole), y(hole), color, kind === "gold" ? 17 : 7, 150, 1);
    burst(x(hole), y(hole), color, 8, 175);
    popups.push({ x: x(hole), y: y(hole), text: `+${reward}`, life: .7, color });
  }

  function oval(cx: number, cy: number, rx: number, ry: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function label(text: string, cx: number, cy: number, size: number, color: string) {
    ctx.font = `900 ${size}px system-ui`;
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy);
  }
  function target(i: number, type: Kind, rise: number) {
    ctx.save();
    ctx.translate(x(i), y(i));
    ctx.beginPath();
    ctx.moveTo(-46, -54);
    ctx.lineTo(46, -54);
    ctx.ellipse(0, 15, 45, 20, 0, 0, Math.PI);
    ctx.clip();
    ctx.translate(0, 70 - 74 * rise);
    ctx.scale(1.18 - rise * .18, .68 + .32 * rise);
    if (type === "bomb") {
      ctx.strokeStyle = "#ffcd66";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.quadraticCurveTo(-4, -43, 16, -39);
      ctx.stroke();
      label("✦", 18, -39, 19 + Math.sin(time * 19) * 3, "#fff88d");
      oval(0, 0, 33, 33, "#ff92a4");
      oval(0, 0, 30, 30, coats.bomb);
      label("×", 0, -1, 47, "#ffffff");
    } else {
      const gold = type === "gold";
      const accent = gold ? "#fff8b6" : "#ffcea0";
      for (let s = -1; s <= 1; s += 2) {
        oval(23 * s, -21, 10, 11, gold ? "#ffbd32" : "#c7694c");
        oval(23 * s, -21, 6, 7, accent);
      }
      oval(0, 4, 33, 37, coats[type]);
      oval(0, 13, 19, 14, accent);
      for (let s = -1; s <= 1; s += 2) {
        oval(13 * s, -6, 4, hit && playing ? 1 : 6, "#291a2b");
        if (!hit || !playing) oval(13 * s + 1, -8, 1.5, 2, "#fff");
        oval(21 * s, 5, 5, 3, "#ff8b7a");
        oval(22 * s, 29, 10, 8, accent);
      }
      oval(0, 8, 8, 5, "#4b2233");
      oval(-2, 6, 2, 1, "#fff1dc");
      if (gold) label("★", 0, -22, 17, "#bf6400");
    }
    ctx.restore();
  }

  function draw(dt: number) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = frenzy ? .16 : .04 + (reduced ? 0 : pulse * .25);
    ctx.fillStyle = frenzy ? "#ff67c8" : powers[wave - 1].color;
    ctx.fillRect(0, 0, w, h);
    if (playing && (lives === 1 || elapsed > 40)) {
      ctx.globalAlpha = reduced ? .35 : .48 + Math.sin(time * 6) * .18;
      ctx.fillStyle = danger;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 48; i++) {
      const r = 1 + i % 4;
      oval(i * 131 % w, (i * 83 + time * (5 + i % 6)) % h, r, r, "#84ffe533");
    }
    ctx.save();
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    label(`Wave ${wave}`, 39, -46, 17 + Math.max(0, banner) * 3, "#9df6e5");
    label(`${Math.ceil(45 - elapsed)}s`, 150, -46, 24, "#ffffff");
    for (let i = 0; i < 3; i++) label("♥", 236 + 23 * i, -46, 23, i < lives ? "#ff658d" : "#3f415e");
    ctx.fillStyle = "#343a59";
    ctx.fillRect(0, -22, 300, 4);
    ctx.fillStyle = frenzy ? "#ff91ed" : "#6ce3d1";
    ctx.fillRect(0, -22, 300 * (frenzy ? frenzy / 4 : 1 - elapsed / 45), 4);
    ctx.save();
    if (!reduced && shake) {
      ctx.translate(150 + shake * (16 * Math.sin(time * 128) + 10 * kick), 150 + shake * 9);
      ctx.scale(1 + shake * .12, 1 + shake * .12);
      ctx.translate(-150, -150);
    }
    for (let i = 0; i < 9; i++) {
      if (active[0] && i % 3 === 0) {
        ctx.fillStyle = "#ff965622";
        ctx.beginPath();
        ctx.roundRect(0, y(i) - 40, 300, 80, 21);
        ctx.fill();
      }
      if (active[4] || active[1]) oval(x(i), y(i) + 15, 49, 25, active[4] ? "#ffe86c88" : "#bf9aff88");
      oval(x(i), y(i) + 19, 46, 21, "#0a1023");
      oval(x(i), y(i) + 15, 46, 21, i === hole ? frenzy ? "#ff8cea" : "#5eead4" : "#3c6171");
      oval(x(i), y(i) + 14, 43, 18, "#070b1c");
    }
    if (!playing) {
      for (let i = 3; i < 6; i++) target(i, i === 4 ? "gold" : "mole", .96 + .06 * Math.sin(time * 4 + i));
      label("Bonk-a-Burrow", 150, 50 + 4 * Math.sin(time * 3), 30, "#ffdf7f");
      label("Tap to start", 150, 250, 24 + 1.4 * Math.sin(time * 4), "#ffffff");
      label("Gold +5    ·    Red × costs a heart", 150, 333, 15, "#c6d4f6");
    } else {
      const t = Math.min(1, age / .16);
      const rise = retreat ? Math.min(1, retreat / (hit ? .16 : .2)) : 1 + 2.5 * (t - 1) ** 3 + 1.5 * (t - 1) ** 2;
      target(hole, kind, rise);
      if (active[3]) {
        ctx.strokeStyle = powers[3].color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x(hole), y(hole), 43, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (active[2]) {
        const cx = x(hole) + 31, cy = y(hole) - 32;
        oval(cx, cy, 15, 13, powers[2].color);
        oval(cx, cy, 12, 9, "#13213c");
        for (let s = -1; s <= 1; s += 2) oval(cx + s * 5, cy, 2, 4, powers[2].color);
      }
      if (gift >= 0) {
        const p = powers[id], cx = x(gift), cy = y(gift) - 6 + Math.sin(time * 5) * 3;
        ctx.globalCompositeOperation = "lighter";
        oval(cx, cy, 35, 35, p.color + "33");
        oval(cx, cy, 29, 29, p.color + "55");
        ctx.globalCompositeOperation = "source-over";
        oval(cx, cy, 24, 24, p.color);
        oval(cx, cy, 21, 21, "#1c223e");
        label(p.icon, cx, cy, 26, p.color);
        label(p.name, cx, cy + 35, 12, p.color);
      }
      if (impact > 0) {
        ctx.globalAlpha = Math.min(1, impact * 5);
        ctx.strokeStyle = "#ffeb8080";
        ctx.beginPath();
        ctx.ellipse(x(dizzy), y(dizzy) - 24, 28, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let j = 0; j < 3; j++) {
          const a = time * 13 + j * 2.09;
          label("★", x(dizzy) + Math.cos(a) * 28, y(dizzy) - 24 + Math.sin(a) * 8, 15, "#fff18a");
        }
        ctx.globalAlpha = 1;
      }
    }
    waves(dt);
    particles(dt);
    ctx.restore();
    if (playing) {
      const color = frenzy ? "#ffabea" : streak >= 6 ? "#ffdf76" : "#ffffff";
      ctx.save();
      ctx.translate(150, 316);
      if (!reduced) ctx.rotate(-impact * .14);
      label(notice > 0 ? powers[id].name.toUpperCase() + "!" : frenzy ? "FRENZY · FEVER ×2" : `${streak} hit streak`,
        0, 0, 17 + Math.min(streak, 10) * .35 + impact * 9, notice > 0 ? tint : color);
      ctx.restore();
      let slot = 0;
      for (let i = 0; i < powers.length; i++) {
        if (!active[i]) continue;
        const p = powers[i], cx = 48 + slot++ * 102;
        label(p.icon + " " + p.name, cx, 345, 12, p.color);
        ctx.fillStyle = p.color;
        ctx.fillRect(cx - 42, 357, 84 * active[i] / p.duration, 3);
      }
      if (!slot) label(gift >= 0 ? "Tap the glowing power!" : frenzy ? "Double points!" : "10 in a row for frenzy", 150, 347, 14, "#bfc8f1");
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      ctx.globalAlpha = Math.min(1, p.life * 4);
      label(p.text, p.x, p.y - 20 - (.7 - p.life) * 68, 26, p.color);
      if ((p.life -= dt) <= 0) popups.splice(i, 1);
    }
    ctx.restore();
    if (!reduced && flash > 0) {
      ctx.save();
      ctx.globalAlpha = flash * 1.7;
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
  function tick(now: number) {
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    const dt = stop > 0 ? 0 : slow > 0 ? real * .52 : real;
    stop -= real;
    slow -= real;
    pulse = Math.max(0, pulse - real);
    flash -= real;
    notice -= dt;
    impact = Math.max(0, impact - dt);
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt);
    banner -= dt;
    if (finish) delay -= dt;
    else if (playing) {
      elapsed = Math.min(45, elapsed + dt);
      frenzy = Math.max(0, frenzy - dt);
      for (let i = 0; i < active.length; i++) if (i !== 3) active[i] = Math.max(0, active[i] - dt);
      if (elapsed >= nextGift) {
        nextGift += 15;
        id = (id + 1) % powers.length;
        gift = (hole + 1 + Math.floor(Math.random() * 8)) % 9;
      } else if (elapsed > nextGift - 10) gift = -1;
      age += dt * (active[1] ? .58 : 1);
      robot -= dt;
      if (elapsed >= 45) end("Time’s up!");
      else {
        if (elapsed >= wave * 9) {
          wave++;
          banner = 1;
        }
        if (retreat) {
          if ((retreat -= dt) <= 0) appear();
        } else if (active[2] && strikes && kind !== "bomb" && age > .12 && robot <= 0) {
          strikes--;
          robot = 1;
          bonk();
        } else if (age >= duration) {
          retreat = .2;
          if (kind !== "bomb") loseLife();
        }
      }
    }
    draw(dt);
    if (finish && delay <= 0) {
      cleanup();
      gameOver(finish);
    } else frame = requestAnimationFrame(tick);
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
  }
  canvas.addEventListener("pointerdown", tap);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
