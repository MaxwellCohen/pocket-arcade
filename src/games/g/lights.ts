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

  const accent = "#72f3ee";
  const sky = ctx.createRadialGradient(180, mid * .75, 15, 180, mid, mid * 1.25);
  sky.addColorStop(0, "#343460");
  sky.addColorStop(.75, "#13152a");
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

  const finalLevel = 10;
  let n = 5, size = 64, par = 0, cursor = -1, hint = -1, hints = 2;
  let ripple = 0, origin = 0;
  const rows = new Int32Array(6);
  const flips = new Float32Array(36);
  const gold = ctx.createLinearGradient(0, -32, 0, 32);
  gold.addColorStop(0, "#fff695");
  gold.addColorStop(1, "#ff992f");
  const off = ctx.createLinearGradient(0, -32, 0, 32);
  off.addColorStop(0, "#303b5c");
  off.addColorStop(1, "#1c233c");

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

  function toggle(board: Int32Array, row: number, bits: number) {
    board[row] ^= (bits ^ (bits << 1) ^ (bits >> 1)) & ((1 << n) - 1);
    if (row > 0) board[row - 1] ^= bits;
    if (row + 1 < n) board[row + 1] ^= bits;
  }

  function solve() {
    let best: number[] = [];
    for (let first = 0; first < 1 << n; first++) {
      const board = rows.slice(), path: number[] = [];
      for (let y = 0; y < n; y++) {
        const bits = y === 0 ? first : board[y - 1];
        toggle(board, y, bits);
        for (let x = 0; x < n; x++) if (bits & (1 << x)) path.push(y * n + x);
      }
      if (!board[n - 1] && (!best.length || path.length < best.length)) best = path;
    }
    return best;
  }

  function puzzle() {
    n = level < 6 ? 5 : 6;
    size = 320 / n;
    moves = ripple = 0;
    hints = 2;
    cursor = hint = -1;
    entrance = 1;
    flips.fill(0);
    const goal = level + 1;
    do {
      rows.fill(0);
      const choices = Array.from({ length: n * n }, (_, i) => i);
      for (let j = 0; j < goal; j++) {
        const i = choices.splice(Math.floor(rand() * choices.length), 1)[0];
        toggle(rows, Math.floor(i / n), 1 << (i % n));
      }
      par = rows.some(Boolean) ? solve().length : 0;
    } while (par < goal);
  }

  function draw(dt: number) {
    label("Par " + par, 297, boardY - 42, 16, "#ffda80");
    for (let i = 0; i < n * n; i++) {
      const on = !!(rows[Math.floor(i / n)] & (1 << (i % n)));
      const t = flips[i] = Math.max(0, flips[i] - dt);
      const lit = t > .12 ? !on : on;
      ctx.save();
      ctx.translate(cx(i), cy(i));
      ctx.scale(size / 64, size / 64 * (.08 + .92 * Math.abs(Math.cos(Math.min(1, t / .24) * Math.PI))));
      if (lit) box(-31, -31, 62, 62, 15, "#ffb24140");
      box(-28, -26, 56, 56, 12, lit ? "#b85026" : "#101528");
      box(-28, -29, 56, 56, 12, lit ? gold : off);
      ctx.strokeStyle = lit ? "#fff6cb" : "#424d70";
      ctx.lineWidth = 1.3;
      ctx.stroke();
      if (lit) {
        dot(0, 0, 16, "#ffffff48");
        dot(0, 0, 10, "#fff9de");
      } else dot(0, 0, 5, "#485478");
      if (i === hint || i === cursor) {
        ctx.beginPath();
        ctx.roundRect(-29, -30, 58, 58, 13);
        ctx.lineWidth = i === hint ? 4 + Math.sin(time * 9) : 2;
        ctx.strokeStyle = accent;
        ctx.stroke();
      }
      ctx.restore();
    }
    if (ripple > 0) {
      ctx.globalAlpha = ripple;
      ctx.beginPath();
      ctx.arc(cx(origin), cy(origin), (1 - ripple) * size * 1.8, 0, tau);
      ctx.strokeStyle = "#fff4ad";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ripple = Math.max(0, ripple - dt * 2.5);
    }
    label("Turn off every light", 104, boardY + 361, 15, "#d2d9f3");
    box(231, boardY + 340, 108, 42, 19, hints ? accent : "#2e3653");
    label("Hint  ·  " + hints, 285, boardY + 361, 16, hints ? "#102234" : "#949fc2");
  }

  function play(i: number) {
    if (won) return;
    hint = -1;
    origin = i;
    ripple = 1;
    toggle(rows, Math.floor(i / n), 1 << (i % n));
    moves++;
    for (let j = 0; j < n * n; j++) {
      const d = Math.abs(i % n - j % n) + Math.abs(Math.floor(i / n) - Math.floor(j / n));
      if (d <= 1) flips[j] = .24 + d * .045;
    }
    burst(cx(i), cy(i), "#ffce63", 9);
    if (!rows.some(Boolean)) celebrate(moves <= par ? 3 : moves <= par + 4 ? 2 : 1);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (won) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - left) / scale;
    const y = (e.clientY - rect.top - top) / scale - boardY;
    cursor = -1;
    if (x >= 231 && x <= 339 && y >= 340 && y <= 382 && hints && hint < 0) {
      hint = solve()[0];
      hints--;
      burst(cx(hint), cy(hint), accent, 10);
    } else if (x >= 20 && x < 340 && y >= 0 && y < 320) {
      play(Math.floor(y / size) * n + Math.floor((x - 20) / size));
    }
  }

  function key(e: KeyboardEvent) {
    if (won || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) return;
    e.preventDefault();
    if (cursor < 0) cursor = Math.floor(n / 2) * (n + 1);
    if (e.key === " ") return play(cursor);
    if (e.key === "ArrowLeft" && cursor % n) cursor--;
    if (e.key === "ArrowRight" && cursor % n < n - 1) cursor++;
    if (e.key === "ArrowUp" && cursor >= n) cursor -= n;
    if (e.key === "ArrowDown" && cursor < n * (n - 1)) cursor += n;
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
