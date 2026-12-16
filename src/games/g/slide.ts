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

  const accent = "#77ffe1";
  const sky = ctx.createRadialGradient(180, mid * .75, 15, 180, mid, mid * 1.25);
  sky.addColorStop(0, "#29375d");
  sky.addColorStop(.75, "#11172c");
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

  const finalLevel = 3;
  const targets = [0, 26, 90, 190], times = [0, 45, 150, 300];
  let n = 3, size = 320 / n, gap = 8, elapsed = 0, combo = 0;
  let tiles: number[] = [];
  let freeze = 0, ghost = 0, first = -1, odd = false;
  const danger = ctx.createRadialGradient(180, mid, 95, 180, mid, mid);
  danger.addColorStop(0, "#ff274000");
  danger.addColorStop(1, "#ff27406a");
  const marked = new Set<number>();
  const positions = Array.from({ length: 25 }, () => ({ x: 0, y: 0, glow: 0 }));
  const colors: CanvasGradient[] = [];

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
      const size = 17 + 6 * punch + Math.min(combo, 6);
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
  const tools = ["Swap", "Auto", "Freeze", "Ghost"];
  const icons = ["⇄", "✦", "❄", "◌"];
  const hues = ["#ff99dc", "#ffce62", "#72f3ee", "#b6a3ff"];
  const charges = [1, 1, 1, 1];
  let armed = -1;
  function tray(help: string) {
    label(help, 180, boardY + 340, 13, "#d2d9f3");
    for (let i = 0; i < 4; i++) {
      const px = 20 + i * 81, py = boardY + 353;
      const progress = i === 2 ? freeze / 12 : i === 3 ? ghost / 8 : armed === i ? 1 : 0;
      const ready = charges[i] || progress;
      const icon = icons[i];
      const color = ready ? hues[i] : "#75809e";
      if (ready) box(px - 2, py - 2, 81, 47, 13, color + "26");
      box(px, py, 77, 43, 11, progress ? color : "#1c2644");
      const ink = progress ? "#111a38" : color;
      label(icon, px + 27, py + 12, 18, ink);
      label(String(charges[i]), px + 52, py + 12, 12, ink);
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
    if (level < finalLevel) {
      charges[3]++;
      charges[2]++;
      if (stars >= 2) charges[1]++;
      if (stars === 3) charges[0]++;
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
      if (level < finalLevel) label(stars === 3 ? "+1 of each power" : stars === 2 ?
        "+1 Auto, Freeze & Ghost" : "+1 Freeze & Ghost", 180, mid + 83, 15, accent);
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
    moves = elapsed = combo = freeze = ghost = fever = 0;
    first = armed = -1;
    odd = false;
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
    if (moves && !won) {
      if (!freeze) elapsed += dt;
      freeze = Math.max(0, freeze - dt);
    }
    ghost = Math.max(0, ghost - dt);
    if (times[level] - elapsed < 10 && elapsed < times[level] && !freeze && !won) {
      ctx.globalAlpha = reduced ? .25 : .35 + .16 * Math.sin(time * 8);
      ctx.fillStyle = danger;
      ctx.fillRect(0, 0, 360, height);
      ctx.globalAlpha = 1;
    }
    if (freeze) box(254, boardY - 56, 84, 28, 12, "#227f9a");
    if (fever) label("FEVER ×2", 181, boardY - 18, 13, "#ffce62");
    label(Math.floor(elapsed / 60) + ":" + String(Math.floor(elapsed % 60)).padStart(2, "0"),
      296, boardY - 42, 17, freeze ? "#ffffff" : "#bfcbff");
    tray(armed === 0 ? (first < 0 ? "Choose two numbered tiles to swap" : "Choose the second tile") :
      ghost ? "Corner numbers show the solved positions" :
      odd ? "Final reversed pair fixes itself · Finish in order" :
      "Order 1–" + (n * n - 1) + "   ★★★   " + targets[level] + " moves  ·  " + times[level] + "s");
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
      if (correct || first === i) box(-r - 3, -r - 3, r * 2 + 6, r * 2 + 7, 14, first === i ? hues[0] : "#56fdd74f");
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
      const wave = won ? Math.max(0, 1 - Math.abs(1.55 - won - (i % n + Math.floor(i / n)) * .09) * 6) : 0;
      if (p.glow || wave || first === i) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = first === i ? .35 : Math.max(wave, p.glow) * .42;
        ctx.fillStyle = "#fff";
        ctx.fillRect(-r, -r, size, size);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        if (correct) label("✦", r - 14, -r + 16, 14 + 16 * Math.max(wave, p.glow), "#fff");
      }
      label(String(v), 0, 1, Math.round(size * .39), "#141933");
      if (first === i) label("⇄", 0, r - 9, 15, "#69194b");
      ctx.restore();
    }
    if (ghost) for (let i = 0; i < tiles.length; i++) {
      const x = cx(i) - size / 2 + 17, y = cy(i) - size / 2 + 17;
      dot(x, y, 11, "#1f1543");
      label(i === tiles.length - 1 ? "○" : String(i + 1), x, y, 12, "#e9ddff");
    }
  }

  function exchange(a: number, b: number) {
    [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
    if (gap === a || gap === b) {
      gap = gap === a ? b : a;
      const distance = Math.abs(a % n - b % n) + Math.abs(Math.floor(a / n) - Math.floor(b / n));
      if (distance % 2 === 0) odd = !odd;
    } else odd = !odd;
    impact(cx(a));
  }

  function tool(i: number) {
    if (won || i < 0 || i > 3 || !charges[i]) return;
    first = -1;
    if (i === 0) {
      armed = armed === 0 ? -1 : 0;
      return;
    }
    if (i === 2 && freeze || i === 3 && ghost) return;
    activate(i);
    if (i === 2) freeze = 12;
    if (i === 3) ghost = 8;
    if (i === 1) {
      const to = tiles.findIndex((v, j) => j < tiles.length - 1 && v !== j + 1);
      exchange(to, tiles.indexOf(to + 1));
      check();
    }
  }

  function play(i: number) {
    if (won || i < 0 || i >= tiles.length || i === gap) return;
    if (armed === 0) {
      if (first === i) { first = -1; return; }
      if (first < 0) { first = i; return; }
      exchange(first, i);
      first = -1;
      activate(0);
    } else {
      if (i % n !== gap % n && Math.floor(i / n) !== Math.floor(gap / n)) return;
      shift(i);
    }
    check();
  }

  function check() {
    moves++;
    if (odd && gap === tiles.length - 1) {
      const misplaced = tiles.filter((v, j) => v && v !== j + 1);
      if (misplaced.length === 2) exchange(misplaced[0] - 1, misplaced[1] - 1);
    }
    let gained = 0, solved = true;
    tiles.forEach((v, j) => {
      if (!v) return;
      if (v !== j + 1) { solved = false; return; }
      if (Math.hypot(cx(j) - positions[v].x, cy(j) - positions[v].y) > 1) positions[v].glow = 1;
      if (marked.has(v)) return;
      marked.add(v);
      pulse = positions[v].glow = 1;
      combo = Math.min(4, combo + 1);
      if (combo === 3 && !fever) {
        fever = 5;
        announce("Fever ×2", "#ffce62", cx(j), cy(j));
        impact(cx(j), true);
      }
      const points = combo * (fever ? 20 : 10);
      gained += points;
      burst(cx(j), cy(j), accent, 12);
      float("+" + points, cx(j), cy(j), accent);
    });
    if (gained) setScore(score += gained);
    else combo = 0;
    if (solved) celebrate(1 + Number(moves <= targets[level]) + Number(elapsed <= times[level]));
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left - left) / scale - 20;
    const py = (e.clientY - rect.top - top) / scale - boardY;
    if (py >= 351 && py <= 398) return tool(Math.floor(px / 81));
    const x = Math.floor(px / size);
    const y = Math.floor(py / size);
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
