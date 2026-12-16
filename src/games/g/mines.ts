import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const scale = Math.min(w / 384, h / 528);
  const left = w / 2 - 180 * scale, top = h / 2 - 165 * scale;
  const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * .64);
  bg.addColorStop(0, "#183b50");
  bg.addColorStop(1, "#0d0f1a");
  const colors = ["", "#75bfff", "#61ecc2", "#ff7997", "#b79aff", "#ffc467", "#76efff", "#ff97e6", "#ffffff"];
  const xs = (i: number) => (i % side + .5) * cell;
  const ys = (i: number) => (Math.floor(i / side) + .5) * cell;
  const mines = new Set<number>(), flags = new Set<number>(), open = new Set<number>();
  const neighbors: number[][] = [], counts: number[] = [], revealAt: number[] = [];
  const sparks: { x: number; y: number; vx: number; vy: number; color: string; life: number }[] = [];
  const rewards: { x: number; y: number; text: string; life: number }[] = [];
  let level = 0, side = 0, total = 0, cell = 0, score = 0, bonus = 0;
  let flagMode = false, pressed = -1, hold = 0, timer: number | undefined;
  let time = 0, frame = 0, last = performance.now(), flash = 0, shake = 0;
  let state: "playing" | "lost" | "clear" = "playing", endAt = 0;
  let chain: number[] = [], blast = 0, nextBlast = 0;
  const cover = ctx.createLinearGradient(0, 0, 0, 360);
  cover.addColorStop(0, "#485880");
  cover.addColorStop(1, "#303a61");

  function deal() {
    level++;
    side = 8 + level;
    total = [10, 16, 23][level - 1];
    cell = 360 / side;
    bonus = 60 + level * 30;
    mines.clear();
    flags.clear();
    open.clear();
    neighbors.length = counts.length = revealAt.length = rewards.length = sparks.length = 0;
    state = "playing";
    flagMode = false;
    for (let i = 0; i < side * side; i++) {
      const row = Math.floor(i / side), col = i % side;
      const near: number[] = [];
      for (let r = Math.max(row - 1, 0); r <= Math.min(side - 1, row + 1); r++) {
        for (let c = Math.max(col - 1, 0); c <= Math.min(side - 1, col + 1); c++) {
          if (r !== row || c !== col) near.push(r * side + c);
        }
      }
      neighbors.push(near);
      counts.push(0);
      revealAt.push(Infinity);
    }
  }

  function plant(first: number) {
    const pool = neighbors.map((_, i) => i).filter(i => i !== first && !neighbors[first].includes(i));
    while (mines.size < total) {
      const i = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      mines.add(i);
      for (const n of neighbors[i]) counts[n]++;
    }
  }

  function burst(cx: number, cy: number, color: string, count: number) {
    for (let j = 0; j < count && sparks.length < 175; j++) {
      const a = Math.random() * 6.28, speed = 40 + Math.random() * 110;
      sparks.push({ x: cx, y: cy, color, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 80, life: .66 });
    }
  }

  function flag(i: number) {
    if (!flags.delete(i)) flags.add(i);
    burst(xs(i), ys(i), "#ffd581", 5);
  }

  function reveal(i: number) {
    if (flags.has(i)) return;
    if (!mines.size) plant(i);
    if (mines.has(i)) {
      state = "lost";
      const distance = (j: number) => Math.hypot(xs(i) - xs(j), ys(i) - ys(j));
      chain = [...mines].sort((a, b) => distance(a) - distance(b));
      blast = 0;
      nextBlast = time;
      endAt = time + 1.05;
      return;
    }
    const queue = [i];
    open.add(i);
    revealAt[i] = time;
    for (let head = 0; head < queue.length; head++) {
      const j = queue[head];
      if (counts[j]) continue;
      for (const n of neighbors[j]) {
        if (open.has(n) || flags.has(n)) continue;
        open.add(n);
        queue.push(n);
        revealAt[n] = Math.min(time + .42, revealAt[j] + .036);
      }
    }
    const multiplier = Math.min(3, 1 + Math.floor(queue.length / 8));
    const reward = queue.length * multiplier;
    score += reward;
    burst(xs(i), ys(i), "#72f6d5", 5 * multiplier);
    rewards.push({ x: Math.min(317, Math.max(43, xs(i))), y: ys(i), text: `+${reward}`, life: .7 });
    if (open.size === side * side - total) {
      state = "clear";
      endAt = time + 1.15;
      bonus = Math.ceil(bonus);
      score += bonus;
      shake = .16;
      for (let k = 0; k < 9; k++) burst(20 + 40 * k, 220, colors[k % 8 + 1], 17);
    }
    setScore(score);
  }

  function box(cx: number, cy: number, width: number, height: number, radius: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(cx - width / 2, cy - height / 2, width, height, radius);
    ctx.fill();
  }
  function label(text: string, cx: number, cy: number, size: number, color: string) {
    ctx.font = `800 ${size}px system-ui`;
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy);
  }

  function draw(dt: number) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#72e9ff44";
    for (let i = 0; i < 40; i++) ctx.fillRect(i * 113 % w, (i * 89 + time * (3 + i % 6)) % h, 2, 2);
    ctx.save();
    ctx.translate(left + Math.sin(time * 117) * shake * 15, top + Math.cos(time * 91) * shake * 9);
    ctx.scale(scale, scale);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    label(`Level ${level}`, 38, -39, 19, "#8cf7e0");
    label(`${Math.ceil(bonus)}s bonus`, 179, -39, 17, "#dbe5ff");
    label(`⚑ ${flags.size} / ${total}`, 313, -39, 17, "#ffdc87");
    box(180, 180, 368, 368, 10, "#0c1022");
    for (let i = 0; i < side * side; i++) {
      const cx = xs(i), cy = ys(i), age = time - revealAt[i], size = cell - 2;
      if (age < 0) {
        box(cx, cy, size, size, 5, pressed === i ? "#6b81ae" : flags.has(i) ? "#6c4a47" : cover);
        box(cx, cy - size / 2 + 2, size - 6, 1.5, 1, "#ffffff30");
        if (flags.has(i)) label("⚑", cx, cy, cell * .63, "#ffdb7f");
        if (pressed === i) box(cx, cy + cell * .3, size * Math.min(1, (time - hold) / .4), 3, 1, "#ffdc87");
      } else {
        const t = Math.min(1, age / .22), mine = mines.has(i);
        box(cx, cy, size, size, 5, mine ? "#b63258" : counts[i] ? "#1d2741" : "#141d31");
        if (t < 1) {
          ctx.globalAlpha = 1 - t;
          box(cx, cy, size, size, 5, mine ? "#ffcc77" : "#7cffe4");
          ctx.globalAlpha = 1;
        }
        if (mine) label("✹", cx, cy, cell * (.7 + .3 * (1 - t)), "#fff3b6");
        else if (counts[i]) label(String(counts[i]), cx, cy, cell * .55 * (1 - (1 - t) ** 3), colors[counts[i]]);
      }
    }
    box(87, 404, 174, 48, 15, flagMode ? "#273452" : "#80f1d8");
    box(273, 404, 174, 48, 15, flagMode ? "#ffdc87" : "#273452");
    label("Reveal", 87, 404, 18, flagMode ? "#bdc9e9" : "#0e3039");
    label("⚑  Flag", 273, 404, 18, flagMode ? "#382330" : "#bdc9e9");
    label(state === "clear" ? `Cleared!   +${bonus} time bonus` : "Hold to flag  ·  Clear 8+ at once for ×2", 180, 451, 15, "#ced6f7");
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 340 * dt;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.life * 7, p.life * 11);
      if ((p.life -= dt) <= 0) sparks.splice(i, 1);
    }
    for (let j = rewards.length - 1; j >= 0; j--) {
      const p = rewards[j];
      p.y -= dt * 60;
      ctx.globalAlpha = Math.min(1, p.life * 3);
      box(p.x, p.y, 64, 26, 13, "#101529e6");
      label(p.text, p.x, p.y, 17, "#85ffe1");
      if ((p.life -= dt) <= 0) rewards.splice(j, 1);
    }
    ctx.restore();
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,70,95,${flash})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000));
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt);
    flash -= dt;
    if (state === "playing" && mines.size) bonus = Math.max(0, bonus - dt);
    if (state === "lost") {
      while (blast < chain.length && time >= nextBlast) {
        const i = chain[blast++];
        revealAt[i] = time;
        nextBlast += .68 / chain.length;
        shake = blast === 1 ? .36 : .13;
        if (blast === 1) flash = .22;
        burst(xs(i), ys(i), blast % 2 ? "#ff7099" : "#ffd768", 9);
      }
    }
    draw(dt);
    if (state !== "playing" && time >= endAt) {
      if (state === "lost" || level === 3) {
        cleanup();
        gameOver(state === "lost" ? "Boom!" : "All fields cleared!");
        return;
      }
      deal();
    }
    frame = requestAnimationFrame(tick);
  }

  function index(e: PointerEvent) {
    const col = Math.floor((e.offsetX - left) / (scale * cell)), row = Math.floor((e.offsetY - top) / (scale * cell));
    return col >= 0 && col < side && row >= 0 && row < side ? row * side + col : -1;
  }
  function cancel() {
    window.clearTimeout(timer);
    pressed = -1;
  }
  function cleanup() {
    cancel();
    events.abort();
    cancelAnimationFrame(frame);
  }
  canvas.addEventListener("contextmenu", e => e.preventDefault(), { signal });
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    if (!e.isPrimary || state !== "playing") return;
    cancel();
    const cx = (e.offsetX - left) / scale, cy = (e.offsetY - top) / scale;
    if (cx >= 0 && cx <= 360 && Math.abs(cy - 404) <= 24) {
      flagMode = cx > 180;
      return;
    }
    const i = index(e);
    if (i < 0 || open.has(i)) return;
    canvas.setPointerCapture(e.pointerId);
    pressed = i;
    hold = time;
    timer = window.setTimeout(() => {
      pressed = -1;
      flag(i);
    }, 400);
  }, { signal });
  canvas.addEventListener("pointermove", e => {
    e.preventDefault();
    if (e.isPrimary && pressed !== -1 && index(e) !== pressed) cancel();
  }, { signal });
  canvas.addEventListener("pointercancel", e => {
    e.preventDefault();
    if (e.isPrimary) cancel();
  }, { signal });
  canvas.addEventListener("pointerup", e => {
    e.preventDefault();
    if (!e.isPrimary || state !== "playing") return;
    const i = pressed;
    cancel();
    if (i < 0 || i !== index(e)) return;
    if (flagMode || e.button === 2) flag(i);
    else reveal(i);
  }, { signal });
  deal();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
