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
  let finish = "", delay = 0, shake = 0, flash = 0;
  const x = (i: number) => 50 + i % 3 * 100;
  const y = (i: number) => 50 + Math.floor(i / 3) * 100;
  const stars: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
  const popups: { x: number; y: number; text: string; life: number; color: string }[] = [];

  function appear() {
    const first = hole < 0;
    hole = first ? Math.floor(Math.random() * 9) : (hole + 1 + Math.floor(Math.random() * 8)) % 9;
    const r = Math.random();
    kind = first ? "mole" : kind !== "bomb" && !frenzy && r < .17 ? "bomb" : r > .84 ? "gold" : "mole";
    duration = kind === "bomb" ? .76 : 1.22 - .125 * (wave - 1) + Math.random() * .13;
    age = retreat = 0;
    hit = false;
  }

  function burst(cx: number, cy: number, color: string, count: number) {
    for (let i = 0; i < count && stars.length < 180; i++) {
      const a = Math.random() * Math.PI * 2, speed = 55 + Math.random() * 130;
      stars.push({ x: cx, y: cy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 75, life: .63, color: i % 3 ? color : "#fff" });
    }
  }
  function end(text: string) {
    finish = text;
    delay = .85;
    shake = .28;
    burst(150, 150, lives ? "#ffeb6e" : "#ff6081", 75);
  }
  function loseLife() {
    lives--;
    streak = frenzy = 0;
    shake = flash = .24;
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
    if (retreat || Math.abs((e.offsetX - left) / scale - x(hole)) > 49 ||
        Math.abs((e.offsetY - top) / scale - y(hole)) > 49) return;
    hit = true;
    retreat = frenzy ? .12 : .19;
    if (kind === "bomb") return loseLife();
    streak++;
    const reward = (kind === "gold" ? 5 : 1) * (frenzy ? 2 : 1);
    setScore(score += reward);
    if (streak % 10 === 0) frenzy = 4;
    if (kind === "gold" || frenzy) shake = .11;
    const color = kind === "gold" ? "#ffde51" : frenzy ? "#ff99ee" : "#83ffda";
    burst(x(hole), y(hole), color, kind === "gold" ? 27 : 14);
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
    ctx.fillStyle = frenzy ? "#ff67c824" : "#6bffdb10";
    if (frenzy) ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 48; i++) {
      const r = 1 + i % 4;
      oval(i * 131 % w, (i * 83 + time * (5 + i % 6)) % h, r, r, "#84ffe533");
    }
    ctx.save();
    ctx.translate(left + Math.sin(time * 128) * shake * 16, top);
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
    for (let i = 0; i < 9; i++) {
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
      label(frenzy ? `FRENZY ×2   ${frenzy.toFixed(1)}s` : `${streak} hit streak`, 150, 328, 21, frenzy ? "#ffabea" : "#ffffff");
      label(frenzy ? "Double points!" : "10 in a row for frenzy", 150, 353, 14, "#bfc8f1");
    }
    ctx.font = "900 15px system-ui";
    for (let i = stars.length - 1; i >= 0; i--) {
      const p = stars[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 360 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 3);
      ctx.fillStyle = p.color;
      ctx.fillText("★", p.x, p.y);
      if ((p.life -= dt) <= 0) stars.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      ctx.globalAlpha = Math.min(1, p.life * 4);
      label(p.text, p.x, p.y - 20 - (.7 - p.life) * 68, 26, p.color);
      if ((p.life -= dt) <= 0) popups.splice(i, 1);
    }
    ctx.restore();
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,40,88,${flash})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
  function tick(now: number) {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000));
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt);
    flash -= dt;
    banner -= dt;
    if (finish) delay -= dt;
    else if (playing) {
      elapsed = Math.min(45, elapsed + dt);
      frenzy = Math.max(0, frenzy - dt);
      age += dt;
      if (elapsed >= 45) end("Time’s up!");
      else {
        if (elapsed >= wave * 9) {
          wave++;
          banner = 1;
        }
        if (retreat) {
          if ((retreat -= dt) <= 0) appear();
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
