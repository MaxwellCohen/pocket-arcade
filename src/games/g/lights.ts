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
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stop = 0, slowMo = 0, pulse = 0, kick = 0, fever = 0;
  let message = "", tint = "#ffffff", notice = 0;

  function announce(name: string, color: string, px: number, py: number) {
    message = name + "!";
    tint = color;
    notice = 1.05;
    flash = .12;
    burst(px, py, color, 22);
  }

  function impact(px: number, big = false) {
    shake = big ? 8 : 5;
    kick = (180 - px) / 45;
    stop = big ? .07 : .045;
    if (big) slowMo = .23;
    pulse = 1;
  }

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
    ctx.fillStyle = fever ? "#ff568e24" : ["#65fff210", "#9b6eff16", "#ff926b12"][level % 3];
    ctx.globalAlpha = .45 + pulse * .55;
    ctx.fillRect(0, 0, 360, height);
    ctx.globalAlpha = 1;
    for (let i = 1; i <= 45; i++) {
      const y = (i * 139 + time * (3 + i % 9)) % height;
      dot((i * 223) % 360, y, 1 + i % 3 * .55, i % 4 ? "#ffffff25" : accent + "50");
    }
    shake = Math.max(0, shake - dt * 30);
    ctx.save();
    if (shake && !reduced) {
      ctx.translate(180 + (rand() - .5) * shake + kick * pulse, mid + (rand() - .5) * shake);
      ctx.scale(1 + shake * .002, 1 + shake * .002);
      ctx.translate(-180, -mid);
    }
  }

  const finalLevel = 10;
  let n = 5, size = 64, par = 0, cursor = -1, hint = -1;
  let ripple = 0, origin = 0, column = false, repair = false;
  const previous = new Int32Array(6);
  const arcs = new Uint8Array(36);
  const bloom = ctx.createRadialGradient(0, 0, 2, 0, 0, 32);
  bloom.addColorStop(0, "#fffedea0");
  bloom.addColorStop(1, "#ffd54200");
  const rows = new Int32Array(6);
  const flips = new Float32Array(36);
  const gold = ctx.createLinearGradient(0, -32, 0, 32);
  gold.addColorStop(0, "#fff695");
  gold.addColorStop(1, "#ff992f");
  const off = ctx.createLinearGradient(0, -32, 0, 32);
  off.addColorStop(0, "#303b5c");
  off.addColorStop(1, "#1c233c");

  const sparks = Array.from({ length: 220 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "", kind: 0
  }));
  let live = 0;
  const labels: { text: string; x: number; y: number; life: number; color: string }[] = [];

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count && live < sparks.length; i++) {
      const a = rand() * tau, v = 35 + rand() * 170;
      const s = sparks[live++];
      s.x = x;
      s.y = y;
      s.vx = Math.cos(a) * v;
      s.vy = Math.sin(a) * v - 55;
      s.life = .35 + rand() * .4;
      s.color = i % 4 ? color : "#ffffff";
      s.kind = i % 3;
    }
  }

  function float(text: string, x: number, y: number, color: string) {
    labels.push({ text, x: Math.max(44, Math.min(316, x)), y: Math.max(92, y), color, life: .78 });
  }

  function effects(dt: number) {
    for (let i = live - 1; i >= 0; i--) {
      const s = sparks[i];
      if ((s.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = s;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 430 * dt;
      ctx.globalAlpha = Math.min(1, s.life * 3);
      if (!s.kind) {
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * .045, s.y - s.vy * .045);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else dot(s.x, s.y, 1 + s.life * 4, s.color);
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      const p = labels[i];
      if ((p.life -= dt) <= 0) { labels.splice(i, 1); continue; }
      p.y -= 48 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      const punch = reduced ? 0 : Math.max(0, 1 - Math.abs(p.life - .68) * 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-.09 * punch);
      const size = 17 + 6 * punch + streak;
      label(p.text, 0, 2, size, "#0d0f1a");
      label(p.text, 0, 0, size, fever && p.text.startsWith("+") ? "#ffe257" : p.color);
      ctx.restore();
    }
    if (notice > 0) {
      ctx.globalAlpha = Math.min(1, notice * 5);
      box(79, boardY - 30, 202, 22, 11, "#0c112bdd");
      label(message, 180, boardY - 19, 14, tint);
      notice -= dt;
    }
    if (flash > 0 && !reduced) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = notice > 0 ? tint : "#ffffff";
      ctx.fillRect(0, 0, 360, height);
      flash = Math.max(0, flash - dt * 1.5);
    }
    ctx.globalAlpha = 1;
  }

  const boardY = mid - 166;
  const tools = ["Single", "Sweep", "Hint", "Undo"];
  const icons = ["◉", "↔", "✦", "↶"];
  const hues = ["#ff99dc", "#ffce62", "#72f3ee", "#b6a3ff"];
  const charges = [1, 1, 2, 1];
  let armed = -1;
  function tray(help: string) {
    label(help, 180, boardY + 340, 13, "#d2d9f3");
    for (let i = 0; i < 4; i++) {
      const px = 20 + i * 81, py = boardY + 353;
      const progress = armed === i || (i === 2 && hint >= 0) ? 1 : 0;
      const ready = charges[i] && (i !== 3 || moves) || (repair && i === 2);
      const icon = i === 1 && column ? "↕" : icons[i];
      const color = ready ? hues[i] : "#75809e";
      if (ready) box(px - 2, py - 2, 81, 47, 13, color + "26");
      box(px, py, 77, 43, 11, progress ? color : "#1c2644");
      const ink = progress ? "#111a38" : color;
      label(icon, px + 27, py + 12, 18, ink);
      label(repair && i === 2 ? "★" : String(charges[i]), px + 52, py + 12, 12, ink);
      label(tools[i], px + 38, py + 30, 12, ink);
      if (progress) box(px + 4, py + 39, 69 * progress, 3, 1, "#fff");
    }
    if (fever) box(20, boardY - 6, 320 * fever / 5, 3, 1, "#ffca57");
  }

  function activate(i: number) {
    announce(tools[i], hues[i], 58 + i * 81, boardY + 364);
    charges[i]--;
    armed = -1;
  }
  let level = 1, moves = 0, score = 0, stars = 0, totalStars = 0, streak = 0;
  let won = 0, entrance = 0;
  const cx = (i: number) => 20 + (i % n + .5) * size;
  const cy = (i: number) => boardY + (Math.floor(i / n) + .5) * size;

  function celebrate(rating: number) {
    stars = rating;
    totalStars += stars;
    streak = stars === 3 ? Math.min(3, streak + 1) : 0;
    if (streak >= 2) {
      fever = 5;
      announce("Fever ×2", "#ffca57", 180, mid);
    }
    const bonus = stars * 100 * Math.max(1, streak) * (fever ? 2 : 1);
    setScore(score += bonus);
    won = 1.65;
    impact(180, true);
    flash = .12;
    burst(75, mid, accent, 40);
    burst(285, mid, "#ffc958", 40);
    float("+" + bonus, 180, mid - 54, "#ffdc73");
  }

  function tick(now: number) {
    const real = Math.min(.05, (now - last) / 1000);
    last = now;
    if (stop > 0 && !reduced) {
      stop -= real;
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = slowMo > 0 && !reduced ? real * .5 : real;
    slowMo -= real;
    pulse = Math.max(0, pulse - dt * 2);
    fever = Math.max(0, fever - dt);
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
      for (let i = 0; i < 3; i++) {
        const at = 1.4 - i * .31;
        if (won >= at && won - dt < at) burst(60 + i * 120, mid - 78 - (i % 2) * 62, hues[i], 46);
      }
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
    charges.fill(1);
    charges[2] = 2;
    column = repair = false;
    armed = -1;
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
        ctx.globalCompositeOperation = "lighter";
        dot(0, 0, 32, bloom);
        ctx.globalCompositeOperation = "source-over";
        dot(0, 0, 16, "#ffffff48");
        dot(0, 0, 10, "#fff9de");
      } else dot(0, 0, 5, "#485478");
      if (armed >= 0) {
        dot(-19, -19, 4, hues[armed]);
        if (armed === 1) {
          if (column) box(-1, -26, 2, 52, 1, "#ffce6266");
          else box(-26, -1, 52, 2, 1, "#ffce6266");
        }
      }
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
      ctx.globalCompositeOperation = "lighter";
      for (let j = 0; j < n * n; j++) {
        if (j === origin || !arcs[j]) continue;
        const dx = cx(j) - cx(origin), dy = cy(j) - cy(origin);
        ctx.beginPath();
        ctx.moveTo(cx(origin), cy(origin));
        for (let a = 1; a < 8; a++) {
          const z = Math.sin(a * 13.7 + (reduced ? 0 : time * 50)) * 6;
          ctx.lineTo(cx(origin) + dx * a / 8 + (dy ? z : 0), cy(origin) + dy * a / 8 + (dx ? z : 0));
        }
        ctx.lineTo(cx(j), cy(j));
        ctx.strokeStyle = "#58bbff66";
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = "#d9ffff";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.beginPath();
      ctx.arc(cx(origin), cy(origin), (1 - ripple) * size * 1.8, 0, tau);
      ctx.strokeStyle = "#fff4ad";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ripple = Math.max(0, ripple - dt * 2.5);
    }
    tray(armed === 0 ? "Tap one bulb to switch it" : armed === 1 ?
      (column ? "Tap a column · Sweep again to cancel" : "Tap a row · Sweep again for columns") :
      repair ? (hint < 0 ? "Tap Hint for a free corrective switch" : "Tap the outlined bulb for a free single switch") :
      hint >= 0 ? "Tap the outlined bulb" : "Turn off every light");
  }

  function tool(i: number) {
    if (i < 0 || i > 3 || (!charges[i] && !(repair && i === 2))) return;
    if (i < 2) {
      hint = -1;
      if (armed === i && i === 1 && !column) column = true;
      else {
        armed = armed === i ? -1 : i;
        column = false;
      }
      return;
    }
    if (i === 2) {
      if (hint >= 0) return;
      if (repair) {
        let shortest = Infinity;
        for (let j = 0; j < n * n; j++) {
          const row = Math.floor(j / n), bit = 1 << (j % n);
          rows[row] ^= bit;
          const cost = rows.some(Boolean) ? solve().length || Infinity : 0;
          rows[row] ^= bit;
          if (cost < shortest) { shortest = cost; hint = j; }
        }
        charges[i]++;
      } else hint = solve()[0];
      activate(i);
      burst(cx(hint), cy(hint), accent, 12);
    } else if (moves) {
      activate(i);
      hint = -1;
      rows.set(previous);
      moves--;
      repair = !solve().length;
      ripple = 1;
      for (let j = 0; j < n * n; j++) if (arcs[j]) flips[j] = .24;
    }
  }

  function play(i: number) {
    if (won) return;
    const free = repair && i === hint;
    hint = -1;
    origin = i;
    ripple = pulse = 1;
    previous.set(rows);
    if (armed === 0 || free) rows[Math.floor(i / n)] ^= 1 << (i % n);
    else if (armed === 1) {
      if (column) for (let row = 0; row < n; row++) rows[row] ^= 1 << (i % n);
      else rows[Math.floor(i / n)] ^= (1 << n) - 1;
      impact(cx(i));
    } else toggle(rows, Math.floor(i / n), 1 << (i % n));
    if (armed >= 0 || free) {
      if (!free) activate(armed);
      repair = rows.some(Boolean) && !solve().length;
    }
    moves++;
    for (let j = 0; j < n * n; j++) {
      const row = Math.floor(j / n);
      arcs[j] = ((rows[row] ^ previous[row]) >> (j % n)) & 1;
      if (arcs[j]) flips[j] = .24 + (i === j ? 0 : .045);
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
    if (y >= 351 && y <= 398) tool(Math.floor((x - 20) / 81));
    else if (x >= 20 && x < 340 && y >= 0 && y < 320) {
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
