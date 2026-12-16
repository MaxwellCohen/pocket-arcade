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

  const accent = "#77ffe1";
  const sky = ctx.createRadialGradient(180, mid * .75, 15, 180, mid, mid * 1.25);
  sky.addColorStop(0, "#29375d");
  sky.addColorStop(.75, "#11172c");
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

  const finalLevel = 3;
  const targets = [0, 26, 90, 190], times = [0, 45, 150, 300];
  let n = 3, size = 320 / n, gap = 8, elapsed = 0, combo = 0;
  let tiles: number[] = [];
  const marked = new Set<number>();
  const positions = Array.from({ length: 25 }, () => ({ x: 0, y: 0, glow: 0 }));
  const colors: CanvasGradient[] = [];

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

  const boardY = mid - 154;
  let level = 1, moves = 0, score = 0, stars = 0, totalStars = 0, streak = 0;
  let won = 0, entrance = 0;
  const cx = (i: number) => 20 + (i % n + .5) * size;
  const cy = (i: number) => boardY + (Math.floor(i / n) + .5) * size;

  function celebrate(rating: number) {
    stars = rating;
    totalStars += stars;
    streak = stars === 3 ? Math.min(3, streak + 1) : 0;
    const bonus = stars * 100 * Math.max(1, streak);
    setScore(score += bonus);
    won = 1.65;
    shake = 7;
    flash = .18;
    burst(75, mid, accent, 40);
    burst(285, mid, "#ffc958", 40);
    float("+" + bonus, 180, mid - 54, "#ffdc73");
  }

  function tick(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    time += dt;
    entrance = Math.max(0, entrance - dt * 3);
    background(dt);
    label("Level " + level, 62, boardY - 42, 19, accent);
    label(moves + " moves", 180, boardY - 42, 16);
    ctx.save();
    ctx.translate(0, 15 * entrance ** 2);
    box(15, boardY - 5, 330, 330, 21, "#090f20d9");
    draw(dt);
    ctx.restore();
    if (won > 0) {
      const lift = 40 * Math.max(0, (won - 1.35) / .3) ** 3;
      box(50, mid - 45 + lift, 260, 100, 22, "#0b1026f5");
      label("Level " + level + " clear" + (streak > 1 ? "  ×" + streak : ""), 180, mid - 15 + lift, 21);
      for (let i = 0; i < 3; i++) {
        const bounce = Math.max(0, 1 - Math.abs(won - 1.28 + i * .13) * 7);
        const lit = i < stars && won < 1.43 - i * .13;
        label("★", 133 + i * 47, mid + 25 + lift, 32 + bounce * 9, lit ? "#ffce50" : "#394364");
      }
    }
    effects(dt);
    ctx.restore();
    if (won > 0 && (won -= dt) <= 0) {
      if (level === finalLevel) {
        won = Infinity;
        gameOver("All levels clear!  ★ " + totalStars + "/" + finalLevel * 3);
        return;
      }
      won = 0;
      level++;
      puzzle();
    }
    frame = requestAnimationFrame(tick);
  }

  function shift(to: number) {
    const step = Math.sign(to - gap) * (to % n === gap % n ? n : 1);
    while (gap !== to) {
      tiles[gap] = tiles[gap + step];
      gap += step;
    }
    tiles[gap] = 0;
  }

  function puzzle() {
    n = level + 2;
    size = 320 / n;
    gap = n * n - 1;
    tiles = Array.from({ length: n * n }, (_, i) => (i + 1) % (n * n));
    moves = elapsed = combo = 0;
    entrance = 1;
    marked.clear();
    let previous = -1;
    do {
      for (let i = 0; i < [0, 16, 72, 160][level]; i++) {
        const options = [gap + n, gap - n];
        if (gap % n) options.push(gap - 1);
        if (gap % n < n - 1) options.push(gap + 1);
        const legal = options.filter(v => v >= 0 && v < tiles.length && v !== previous);
        previous = gap;
        shift(legal[Math.floor(rand() * legal.length)]);
      }
    } while (tiles.filter((v, i) => v && v !== i + 1).length < n + 1);
    tiles.forEach((v, i) => {
      positions[v] = { x: cx(i), y: cy(i), glow: 0 };
      if (v === i + 1) marked.add(v);
      const hue = 173 + ((v - 1) % n + 2 * Math.floor((v - 1) / n)) * 48 / (n - 1);
      const g = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
      g.addColorStop(0, "hsl(" + hue + " 95% 81%)");
      g.addColorStop(1, "hsl(" + (hue + 18) + " 88% 65%)");
      colors[v] = g;
    });
  }

  function draw(dt: number) {
    if (moves && !won) elapsed += dt;
    label(Math.floor(elapsed / 60) + ":" + String(Math.floor(elapsed % 60)).padStart(2, "0"),
      296, boardY - 42, 17, "#bfcbff");
    label("Arrange 1–" + (n * n - 1) + " in order", 180, boardY + 348, 16, "#e5ebff");
    label("★★★   " + targets[level] + " moves  ·  " + times[level] + "s", 180, boardY + 371, 13, "#ffdb7d");
    const k = 1 - Math.exp(-dt * 24);
    for (let i = 0; i < tiles.length; i++) {
      const v = tiles[i];
      if (!v) continue;
      const p = positions[v], correct = v === i + 1;
      p.x += (cx(i) - p.x) * k;
      p.y += (cy(i) - p.y) * k;
      p.glow = Math.max(0, p.glow - dt * 3);
      ctx.save();
      ctx.translate(p.x, p.y);
      const r = size / 2 - 4;
      if (correct) box(-r - 3, -r - 3, r * 2 + 6, r * 2 + 7, 14, "#56fdd74f");
      box(-r, -r + 3, r * 2, r * 2, 11, correct ? "#27bfae" : "#43487c");
      box(-r, -r, r * 2, r * 2, 11, colors[v]);
      ctx.strokeStyle = correct ? "#bcfff1" : "#ffffff52";
      ctx.lineWidth = correct ? 3 : 1;
      ctx.stroke();
      ctx.clip();
      ctx.strokeStyle = "#ffffff36";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(180 - cx(v - 1), mid - cy(v - 1), 117, 0, tau);
      ctx.stroke();
      if (correct) {
        dot(r - 10, -r + 10, 5, "#114f64");
        dot(r - 10, -r + 10, 3, accent);
      }
      if (p.glow) {
        ctx.globalAlpha = p.glow * .45;
        ctx.fillStyle = "#fff";
        ctx.fillRect(-r, -r, size, size);
        ctx.globalAlpha = 1;
      }
      label(String(v), 0, 1, Math.round(size * .39), "#141933");
      ctx.restore();
    }
  }

  function play(i: number) {
    if (won || i < 0 || i >= tiles.length || i === gap) return;
    if (i % n !== gap % n && Math.floor(i / n) !== Math.floor(gap / n)) return;
    shift(i);
    moves++;
    let gained = 0, solved = true;
    tiles.forEach((v, j) => {
      if (!v) return;
      if (v !== j + 1) { solved = false; return; }
      if (marked.has(v)) return;
      marked.add(v);
      positions[v].glow = 1;
      combo = Math.min(4, combo + 1);
      gained += combo * 10;
      burst(cx(j), cy(j), accent, 12);
      float("+" + combo * 10, cx(j), cy(j), accent);
    });
    if (gained) setScore(score += gained);
    else combo = 0;
    if (solved) celebrate(1 + Number(moves <= targets[level]) + Number(elapsed <= times[level]));
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left - left) / scale - 20) / size);
    const y = Math.floor(((e.clientY - rect.top - top) / scale - boardY) / size);
    if (x >= 0 && x < n && y >= 0 && y < n) play(y * n + x);
  }

  function key(e: KeyboardEvent) {
    const offsets: Record<string, number> = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: n, ArrowDown: -n };
    if (!offsets[e.key]) return;
    e.preventDefault();
    play(gap + offsets[e.key]);
  }

  const events = ["pointerdown"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, tap);
    window.removeEventListener("keydown", key);
    ctx.restore();
  }

  puzzle();
  for (const event of events) canvas.addEventListener(event, tap);
  window.addEventListener("keydown", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
