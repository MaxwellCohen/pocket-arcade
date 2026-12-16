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

  const accent = "#ffcb68";
  const sky = ctx.createRadialGradient(180, mid * .75, 15, 180, mid, mid * 1.25);
  sky.addColorStop(0, "#42264a");
  sky.addColorStop(.75, "#15182c");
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

  const rim = height - 62;
  const fruit = ["🍎", "🍊", "🍐", "🍓", "🍇"];
  const juice = ["#ff5379", "#ffa433", "#b0ec68", "#ff7289", "#c58dff"];
  type Kind = "fruit" | "gold" | "clock" | "magnet" | "bomb";
  type Drop = { kind: Kind; x: number; y: number; index: number };
  const drops: Drop[] = [];
  const clamp = (v: number) => Math.max(40, Math.min(320, v));
  let x = 180, target = 180, lives = 3, squash = 0, slow = 0, magnet = 0;
  const weave = ctx.createLinearGradient(0, 0, 0, 34);
  weave.addColorStop(0, "#ffad55");
  weave.addColorStop(1, "#be513a");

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
      dot(s.x, s.y, 1 + s.life * 4, s.color);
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
    const roll = rand();
    const kind = roll < .08 ? "gold" : roll < .125 ? "clock" : roll < .17 ? "magnet"
      : (wave > 1 || elapsed > 4) && roll < .37 ? "bomb" : "fruit";
    drops.push({ kind, x: 24 + rand() * 312, y: -20, index: Math.floor(rand() * fruit.length) });
    next = Math.max(.54, 1.15 - wave * .075 - elapsed * .004);
  }

  function collect(d: Drop) {
    if (d.kind === "bomb") return finish("Caught a bomb!", d.x, rim);
    squash = 1;
    if (d.kind === "clock" || d.kind === "magnet") {
      if (d.kind === "clock") slow = 5;
      else magnet = 6;
      float(d.kind === "clock" ? "Slow time" : "Magnet", x, rim - 30, "#88efff");
      burst(d.x, rim, "#8bfeff", 26);
      flash = .12;
      return;
    }
    const golden = d.kind === "gold";
    multiplier = Math.min(5, 1 + Math.floor(++combo / 5));
    const points = (golden ? 5 : 1) * multiplier;
    setScore(score += points);
    if (golden || combo % 5 === 0) {
      shake = 5;
      flash = .13;
    }
    burst(d.x, rim, golden ? accent : juice[d.index], golden ? 36 : 16);
    float("+" + points, d.x, rim - 28, golden ? accent : "#ffffff");
  }

  function update(dt: number) {
    squash = Math.max(0, squash - dt * 4);
    slow = Math.max(0, slow - dt);
    magnet = Math.max(0, magnet - dt);
    target = clamp(target + direction * 420 * dt);
    x += (target - x) * (1 - Math.exp(-30 * dt));
    const step = slow ? dt * .52 : dt;
    advance(step);
    const speed = height * Math.min(.62, .27 + wave * .032 + elapsed * .002);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += speed * step;
      if (magnet && d.kind !== "bomb" && d.y > rim - 185 && Math.abs(d.x - x) < 125) {
        d.x += (x - d.x) * (1 - Math.exp(-12 * dt));
      }
      if (d.y < rim - 12) continue;
      drops.splice(i, 1);
      if (Math.abs(d.x - x) <= 49) collect(d);
      else if (d.kind === "fruit" || d.kind === "gold") {
        combo = 0;
        multiplier = 1;
        shake = 5;
        burst(d.x, rim, "#ff6281", 16);
        float("−1 ♥", d.x, rim - 15, "#ff7999");
        if (--lives === 0) finish("Missed three fruits", d.x, rim);
      }
      if (ending) return;
    }
  }

  function item(kind: Kind, px: number, py: number, index: number) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(.15 * Math.sin(4 * time + px));
    if (kind === "bomb") {
      const blink = .5 + .5 * Math.sin(time * 15);
      dot(0, 0, 19 + 4 * blink, "#ff345249");
      dot(0, 0, 17, "#ff5a70");
      dot(0, 0, 15, "#15162c");
      box(-3, -21, 7, 8, 2, "#be9d82");
      dot(2, -22, 3 + 3 * blink, "#ff984b");
      dot(2, -22, 2, "#fff5c2");
      label("!", 0, 1, 21, "#ff6581");
    } else if (kind === "gold") {
      dot(0, 0, 23 + Math.sin(time * 6) * 2, "#ffd25135");
      dot(-6, 1, 13, "#ffaa25");
      dot(6, 1, 13, "#ffaa25");
      dot(-5, -2, 12, "#ffda40");
      dot(5, -2, 12, "#ffda40");
      box(0, -20, 11, 6, 3, "#c9f978");
      label("★", 0, 1, 17, "#fffbe2");
    } else {
      if (kind !== "fruit") dot(0, 0, 23, "#5fdefb55");
      label(kind === "fruit" ? fruit[index] : kind === "clock" ? "⏱️" : "🧲", 0, 0, 34);
    }
    ctx.restore();
  }

  function draw() {
    if (slow) {
      ctx.fillStyle = "#42bdff16";
      ctx.fillRect(0, 0, 360, height);
      label("Slow  " + Math.ceil(slow), 59, 69, 14, "#89edff");
    }
    if (magnet) {
      label("Magnet  " + Math.ceil(magnet), 298, 69, 14, "#89edff");
      ctx.beginPath();
      ctx.arc(x, rim, 106 + Math.sin(time * 6) * 9, Math.PI, tau);
      ctx.strokeStyle = "#7df8ff80";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const d of drops) item(d.kind, d.x, d.y, d.index);
    ctx.save();
    ctx.translate(x, rim + 32);
    const bounce = Math.sin(squash * Math.PI);
    ctx.scale(1 + bounce * .13, 1 - bounce * .26);
    ctx.translate(0, -32);
    box(-37, 0, 74, 33, 13, weave);
    for (let i = -2; i <= 2; i++) box(i * 12 - 2, 7, 5, 20, 2, "#ffd080");
    box(-42, -5, 84, 12, 6, "#ffb644");
    box(-39, -4, 78, 4, 2, "#ffecae");
    ctx.restore();
    if (running) hud();
    else {
      ctx.save();
      ctx.translate(180, mid - 104);
      ctx.scale(1.55, 1.55);
      item("fruit", -42, Math.sin(time * 3) * 4, 3);
      item("fruit", 42, Math.cos(time * 3) * 4, 4);
      item("gold", 0, -13 + Math.sin(time * 3 + 1) * 5, 0);
      ctx.restore();
      title("Basket Bonanza", "Drag to catch fruit and dodge bombs");
    }
  }

  let pointer: number | null = null, direction = 0;

  function steer(e: PointerEvent) {
    e.preventDefault();
    if (ending) return;
    if (e.type === "pointerdown" && pointer === null) {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      begin();
    }
    if (e.pointerId !== pointer) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      pointer = null;
      direction = 0;
    } else target = clamp((e.clientX - canvas.getBoundingClientRect().left - left) / scale);
  }

  function key(e: KeyboardEvent) {
    if (ending || !["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    if (e.type === "keydown") begin();
    if (e.key !== " ") direction = e.type === "keyup" ? 0 : e.key === "ArrowLeft" ? -1 : 1;
  }

  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, steer);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    ctx.restore();
  }

  for (const event of events) canvas.addEventListener(event, steer);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
