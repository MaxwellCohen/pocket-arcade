import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 480);
  const height = Math.min(780, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  const mid = height / 2;
  canvas.style.touchAction = "none";
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, 360, height);
  ctx.clip();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  let frame = 0, last = performance.now(), time = 0, shake = 0, flash = 0;
  const rand = Math.random;
  const tau = Math.PI * 2;

  function label(text: string, x: number, y: number, size: number, color = "#f8faff") {
    ctx.font = "800 " + size + "px system-ui";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function box(x: number, y: number, width: number, height: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }

  function dot(x: number, y: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }

  const accent = "#7af5fa";
  const sky = ctx.createRadialGradient(180, mid * .75, 15, 180, mid, mid * 1.25);
  sky.addColorStop(0, "#302362");
  sky.addColorStop(.75, "#121832");
  sky.addColorStop(1, "#0d0f1a");

  function background(dt: number) {
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 360, height);
    for (let i = 1; i <= 45; i++) {
      const y = (i * 139 + time * (3 + i % 9)) % height;
      dot((i * 223) % 360, y, 1 + i % 3 * .55, i % 4 ? "#ffffff25" : accent + "50");
    }
    shake = Math.max(0, shake - dt * 30);
    ctx.save();
    if (shake) ctx.translate((rand() - .5) * shake, (rand() - .5) * shake);
  }

  type Balloon = { x: number; y: number; lane: number; r: number; speed: number; color: number; phase: number };
  const colors = ["#ff568e", "#5ed5ff", "#a78cff", "#44ebbc", "#ff935e",
    "#ffcb35", "#48caff", "#ff625e", "#ff619f"];
  const symbols = ["★", "❄", "✹", "♥"];
  const paints = colors.map(color => {
    const g = ctx.createRadialGradient(-11, -14, 0, 0, 0, 34);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(.35, color);
    g.addColorStop(.8, color);
    g.addColorStop(1, color + "86");
    return g;
  });
  const balloons: Balloon[] = [];
  let lives = 5, frozen = 0, chain = 0, previous = -1, keyboard = false, lane = 2;

  const sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
  const labels: { text: string; x: number; y: number; life: number; color: string }[] = [];

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count && sparks.length < 180; i++) {
      const a = rand() * tau, v = 35 + rand() * 170;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55,
        life: .35 + rand() * .4, color: i % 4 ? color : "#ffffff" });
    }
  }

  function float(text: string, x: number, y: number, color: string) {
    labels.push({ text, x: Math.max(44, Math.min(316, x)), y: Math.max(92, y), color, life: .78 });
  }

  function effects(dt: number) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      if ((s.life -= dt) <= 0) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 430 * dt;
      ctx.globalAlpha = Math.min(1, s.life * 3);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.life * 11 + s.vx);
      ctx.fillStyle = s.color;
      ctx.fillRect(-2, -4, 4, 8 * Math.cos(s.life * 13));
      ctx.restore();
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      const p = labels[i];
      if ((p.life -= dt) <= 0) { labels.splice(i, 1); continue; }
      p.y -= 48 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      label(p.text, p.x, p.y + 2, 18, "#0d0f1a");
      label(p.text, p.x, p.y, 18, p.color);
    }
    if (flash > 0) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 360, height);
      flash = Math.max(0, flash - dt * 1.5);
    }
    ctx.globalAlpha = 1;
  }

  let running = false, ending = "", delay = 0, score = 0, wave = 1, banner = 0;

  function finish(message: string, x: number, y: number) {
    ending = message;
    delay = .85;
    shake = 12;
    flash = .32;
    burst(x, y, "#ff6187", 70);
    burst(x, y, accent, 36);
  }

  function title(name: string, hint: string) {
    const y = mid - 4 + 4 * Math.sin(time * 2);
    label(name, 180, y + 4, 41, "#070b1f");
    label(name, 180, y, 41);
    label(hint, 180, mid + 39, 15, "#d9e3ff");
    const pulse = Math.sin(time * 4);
    box(92 - pulse * 3, mid + 73 - pulse * 3, 176 + pulse * 6, 58 + pulse * 6, 28, accent + "2b");
    box(98, mid + 79, 164, 46, 23, accent);
    label("Tap to start", 180, mid + 102, 18, "#10152b");
  }

  function tick(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    time += dt;
    if (running && !ending) update(dt);
    background(dt);
    draw();
    if (banner > 0 && !ending) {
      banner = Math.max(0, banner - dt);
      ctx.globalAlpha = Math.min(1, banner * 3);
      box(117, 65, 126, 35, 17, "#090e24db");
      label("Wave " + wave, 180, 83, 18, accent);
      ctx.globalAlpha = 1;
    }
    effects(ending ? dt * .6 : dt);
    ctx.restore();
    if (ending && (delay -= dt) <= 0) {
      gameOver(ending);
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  let elapsed = 0, next = 0, combo = 0, multiplier = 1;
  function begin() {
    if (running) return;
    running = true;
    banner = 1.2;
  }

  function advance(dt: number) {
    elapsed += dt;
    if (elapsed >= 16) {
      wave++;
      elapsed -= 16;
      banner = 1.2;
    }
    next -= dt;
    if (next <= 0) spawn();
  }

  function hud() {
    box(10, 10, 340, 42, 20, "#0b1026eb");
    label("Wave " + wave, 58, 31, 15, accent);
    label("♥".repeat(lives), 180, 31, 20, "#ff7095");
    label("×" + multiplier, 301, 31, 19, multiplier > 1 ? "#ffe172" : "#d3dbf7");
  }

  function spawn() {
    const column = (previous + 1 + Math.floor(rand() * (previous < 0 ? 5 : 4))) % 5;
    previous = column;
    const roll = rand();
    const color = roll < .08 ? 5 : roll < .124 ? 6 : roll < .195 ? 7 :
      roll < .235 && lives < 5 ? 8 : Math.floor(rand() * 5);
    const r = color < 5 && rand() < .32 ? 21 : 29;
    balloons.push({ x: column * 72 + 36, y: height + r, lane: column, r, color, phase: rand() * tau,
      speed: height * (.145 + rand() * .065 + Math.min(.2, wave * .021)) });
    next = Math.max(.32, 1.03 - wave * .085 - elapsed * .004);
  }

  function update(dt: number) {
    if (frozen > 0) {
      frozen = Math.max(0, frozen - dt);
      return;
    }
    chain -= dt;
    if (chain <= 0) { combo = 0; multiplier = 1; }
    advance(dt);
    for (let i = balloons.length - 1; i >= 0; i--) {
      const b = balloons[i];
      b.phase += dt * 2.5;
      b.x = b.lane * 72 + 36 + Math.sin(b.phase) * 7;
      b.y -= b.speed * dt;
      if (b.y + b.r * 1.18 < 44) {
        balloons.splice(i, 1);
        lives--;
        chain = 0;
        shake = 5;
        float("−1 ♥", b.x, 105, "#ff829f");
        burst(b.x, 56, colors[b.color], 14);
        if (!lives) return finish("Out of hearts!", b.x, 70);
      }
    }
  }

  function pop(b: Balloon) {
    balloons.splice(balloons.indexOf(b), 1);
    chain = 1.24;
    multiplier = Math.min(5, 1 + Math.floor(++combo / 4));
    const points = (b.color === 5 ? 5 : b.r < 25 ? 2 : 1) * multiplier;
    setScore(score += points);
    burst(b.x, b.y, colors[b.color], 22);
    if (b.color >= 5) { flash = .13; shake = 5; }
    let text = "+" + points;
    if (b.color === 6) { frozen = 2; text = "Ice  " + text; }
    if (b.color === 8) { lives = Math.min(5, lives + 1); text = "♥  " + text; }
    float(text, b.x, b.y - 14, "#fff");
    if (b.color === 7) {
      shake = 8;
      burst(b.x, b.y, "#ffe46c", 38);
      for (const other of balloons.slice()) {
        if (balloons.includes(other) && Math.hypot(other.x - b.x, other.y - b.y) < 158) pop(other);
      }
    }
  }

  function balloon(x: number, y: number, r: number, color: number, phase: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.cos(phase) * .11);
    ctx.scale(r / 30, r / 30);
    ctx.strokeStyle = "#b7c5ec94";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 36);
    ctx.bezierCurveTo(15, 50, -14, 64, Math.sin(phase) * 10, 80);
    ctx.stroke();
    ctx.fillStyle = colors[color];
    ctx.beginPath();
    ctx.moveTo(0, 31);
    ctx.lineTo(-6, 41);
    ctx.lineTo(6, 41);
    ctx.fill();
    ctx.scale(1, 1.18);
    dot(0, 0, 30, paints[color]);
    ctx.strokeStyle = "#ffffff70";
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-14, -14, 3, 8, .7, 0, tau);
    ctx.fillStyle = "#ffffffbd";
    ctx.fill();
    if (color >= 5) {
      dot(1, 3, 15, "#22164799");
      label(symbols[color - 5], 1, 4, 21);
    }
    ctx.restore();
  }

  function draw() {
    if (keyboard && running) {
      ctx.fillStyle = "#a2c4ff28";
      ctx.fillRect(lane * 72, 0, 72, height);
    }
    if (running) {
      for (const b of balloons) balloon(b.x, b.y, b.r, b.color, b.phase);
      if (frozen > 0) {
        ctx.fillStyle = "#4cbcff38";
        ctx.fillRect(0, 0, 360, height);
        box(12, 55, frozen * 168, 4, 2, accent);
        label("❄  " + Math.ceil(frozen), 46, 78, 17, accent);
      }
      hud();
    } else {
      balloon(121, mid - 111 + 6 * Math.sin(time * 2), 36, 0, time * 2);
      balloon(239, mid - 105 + 5 * Math.cos(time * 2), 34, 2, time * 2 + 1);
      balloon(180, mid - 144 + 7 * Math.sin(time * 2 + 1), 38, 5, time * 2 + 2);
      title("Balloon Pop", "Pop fast for combos • Small ones score 2×");
    }
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (ending) return;
    keyboard = false;
    if (!running) return begin();
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - left) / scale, y = (e.clientY - rect.top - top) / scale;
    for (let i = balloons.length - 1; i >= 0; i--) {
      const b = balloons[i];
      if (Math.hypot(b.x - x, (b.y - y) / 1.18) <= b.r + 7) return pop(b);
    }
  }

  function key(e: KeyboardEvent) {
    if (ending || !["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    keyboard = true;
    if (e.key === " ") {
      if (!running) return begin();
      const target = balloons.find(b => b.lane === lane && b.y < height);
      if (target) pop(target);
    } else lane = (lane + (e.key === "ArrowLeft" ? 4 : 1)) % 5;
  }

  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
    ctx.restore();
  }

  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
