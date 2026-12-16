import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const scale = Math.min(w / 384, h / 590);
  const left = w / 2 - 180 * scale, top = h / 2 - 223 * scale;
  const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * .64);
  bg.addColorStop(0, "#183b50");
  bg.addColorStop(1, "#0d0f1a");
  const colors = ["", "#75bfff", "#61ecc2", "#ff7997", "#b79aff", "#ffc467", "#76efff", "#ff97e6", "#ffffff"];
  const xs = (i: number) => (i % side + .5) * cell;
  const ys = (i: number) => (Math.floor(i / side) + .5) * cell;
  const mines = new Set<number>(), flags = new Set<number>(), open = new Set<number>();
  const neighbors: number[][] = [], counts: number[] = [], revealAt: number[] = [];
  const trayY = 454;
  let radar = false, detector = 0, shield = false, earned = 0, fever = 0;
  const planted = new Float32Array(121);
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
        ctx.fillRect(p.x, p.y, p.life * 8, p.life * 12);
      } else if (p.kind === 2) {
        ctx.globalAlpha = p.life * .19;
        ctx.fillStyle = "#ffcc9d";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 15 - p.life * 17, 0, Math.PI * 2);
        ctx.fill();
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
  const powers = [
    { name: "Radar", title: "Radar", icon: "◎", color: "#64ffdb", count: 0 },
    { name: "Detector", title: "Mine detector", icon: "✹", color: "#ff94b3", count: 0 },
    { name: "Shield", title: "Shield", icon: "◆", color: "#9cb5ff", count: 0 },
    { name: "Auto-flag", title: "Auto-flag", icon: "⚑", color: "#ffdc87", count: 0 },
  ];
  let banner = "", bannerTime = 0;
  function announce(id: number, earned = false) {
    const p = powers[id];
    if (earned) p.count++;
    banner = (earned ? "+" : "") + p.title.toUpperCase() + "!";
    bannerTime = 1.1;
    tint = p.color;
    flash = .08;
    const cx = 45 + 90 * id;
    burst(cx, trayY, tint, 14, 90);
    ring(cx, trayY, tint, 40);
  }

  function tray() {
    for (let i = 0; i < powers.length; i++) {
      const p = powers[i], cx = 45 + i * 90;
      const remaining = i === 0 && radar ? 1 : i === 1 ? detector / .6 : i === 2 && shield ? 1 : 0;
      const color = p.count || remaining ? p.color : "#9ca6c8";
      if (p.count || remaining) box(cx, trayY, 90, 50, 12, p.color + "42");
      box(cx, trayY, 85, 45, 12, remaining ? "#35355e" : "#202641");
      if (p.count || remaining) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
      }
      label(p.icon, cx, trayY - 8, 19, color);
      ctx.shadowBlur = 0;
      label(p.name, cx, trayY + 10, 12, color);
      if (p.count) label(String(p.count), cx + 30, trayY - 10, 12, "#ffffff");
      if (remaining) {
        ctx.fillStyle = color;
        ctx.fillRect(cx - 34, trayY + 19, 68 * remaining, 3);
      }
    }
  }
  const rewards: { x: number; y: number; text: string; life: number }[] = [];
  let level = 0, side = 0, total = 0, cell = 0, score = 0, bonus = 0;
  let flagMode = false, pressed = -1, hold = 0, timer: number | undefined;
  let time = 0, frame = 0, last = performance.now(), shake = 0;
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
    neighbors.length = counts.length = revealAt.length = rewards.length = live = 0;
    earned = detector = fever = bannerTime = 0;
    radar = false;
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

  function flag(i: number) {
    if (!flags.delete(i)) {
      flags.add(i);
      planted[i] = time;
    }
    burst(xs(i), ys(i), "#ffd581", 5, 80, 1);
  }

  function usePower(id: number) {
    if (!powers[id].count || !mines.size || (id === 1 && detector) || (id === 2 && shield)) return;
    if (id === 0) {
      radar = !radar;
      return;
    }
    if (id === 1) {
      detector = .6;
      ring(180, 180, powers[id].color, 250);
    } else if (id === 2) shield = true;
    else {
      let found = 0;
      for (const i of mines) {
        if (flags.has(i)) continue;
        flag(i);
        ring(xs(i), ys(i), powers[id].color, cell);
        if (++found === 3) break;
      }
      if (!found) return;
    }
    powers[id].count--;
    announce(id);
  }

  function reveal(i: number) {
    const scan = radar;
    if (flags.has(i) && !scan) return;
    if (!mines.size) plant(i);
    if (scan) {
      radar = false;
      powers[0].count--;
      announce(0);
      ring(xs(i), ys(i), powers[0].color, cell * 2.3);
    } else if (mines.has(i)) {
      if (shield) {
        shield = false;
        flag(i);
        ring(xs(i), ys(i), powers[2].color, 90);
        burst(xs(i), ys(i), powers[2].color, 25);
        bannerTime = 1;
        banner = "SHIELD SAVED YOU!";
        tint = powers[2].color;
        stop = .06;
        return;
      }
      state = "lost";
      const distance = (j: number) => Math.hypot(xs(i) - xs(j), ys(i) - ys(j));
      stop = .06;
      slow = .28;
      chain = [...mines].sort((a, b) => distance(a) - distance(b));
      blast = 0;
      nextBlast = time;
      endAt = time + 1.05;
      return;
    }
    const queue: number[] = [];
    for (const j of scan ? [i, ...neighbors[i]] : [i]) {
      if (open.has(j)) continue;
      if (mines.has(j)) {
        if (!flags.has(j)) flag(j);
        continue;
      }
      flags.delete(j);
      open.add(j);
      queue.push(j);
      revealAt[j] = time;
    }
    if (!queue.length) return;
    for (let head = 0; !scan && head < queue.length; head++) {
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
    if (queue.length >= 8) {
      pulse = .36;
      shake = .15;
      stop = .05;
      ring(xs(i), ys(i), "#72f6d5", 105);
      if (queue.length >= 16) fever = 4;
    }
    let names = "";
    while (open.size >= 8 + earned * 14) {
      const id = earned++ % 4;
      announce(id, true);
      names += (names ? " + " : "") + powers[id].name;
    }
    if (names) banner = names.toUpperCase() + "!";
    const reward = queue.length * multiplier * (fever ? 2 : 1);
    score += reward;
    burst(xs(i), ys(i), "#72f6d5", 5 * multiplier);
    rewards.push({ x: Math.min(317, Math.max(43, xs(i))), y: ys(i), text: `+${reward}`, life: .7 });
    if (open.size === side * side - total) {
      state = "clear";
      endAt = time + 1.15;
      bonus = Math.ceil(bonus);
      score += bonus;
      shake = .16;
      stop = .06;
      slow = .24;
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
    ctx.globalAlpha = fever ? .16 : .035 + (reduced ? 0 : pulse * .35);
    ctx.fillStyle = fever ? "#ffb647" : powers[level].color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#72e9ff44";
    for (let i = 0; i < 40; i++) ctx.fillRect(i * 113 % w, (i * 89 + time * (3 + i % 6)) % h, 2, 2);
    ctx.save();
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    label(`Level ${level}`, 38, -39, 19, "#8cf7e0");
    label(`${Math.ceil(bonus)}s bonus`, 179, -39, 17, "#dbe5ff");
    label(`⚑ ${flags.size} / ${total}`, 313, -39, 17, "#ffdc87");
    ctx.save();
    if (!reduced && shake > 0) {
      ctx.translate(180 + shake * 12 * Math.sin(time * 112), 180 - shake * 8);
      ctx.scale(1 + shake * .1, 1 + shake * .1);
      ctx.translate(-180, -180);
    }
    if (shield || radar) box(180, 180, 374, 374, 13, shield ? powers[2].color : powers[0].color);
    box(180, 180, 368, 368, 10, "#0c1022");
    for (let i = 0; i < side * side; i++) {
      const cx = xs(i), cy = ys(i), age = time - revealAt[i], size = cell - 2;
      if (age < 0) {
        box(cx, cy, size, size, 5, pressed === i ? "#6b81ae" : flags.has(i) ? "#6c4a47" : cover);
        box(cx, cy - size / 2 + 2, size - 6, 1.5, 1, "#ffffff30");
        if (detector && mines.has(i)) {
          box(cx, cy, size, size, 5, "#923450");
          label("✹", cx, cy, cell * .71, powers[1].color);
        } else if (flags.has(i)) {
          const t = Math.min(1, (time - planted[i]) / .34);
          const bounce = reduced ? 0 : Math.sin(t * Math.PI * 2) * (1 - t);
          label("⚑", cx, cy - bounce * 6, cell * (.63 + .22 * bounce), "#ffdb7f");
        }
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
    if (radar && pressed >= 0) {
      ctx.fillStyle = "#64ffdb40";
      for (const n of neighbors[pressed]) ctx.fillRect(xs(n) - cell / 2, ys(n) - cell / 2, cell, cell);
    }
    ctx.restore();
    if (fever) {
      ctx.fillStyle = "#ffdc87";
      ctx.fillRect(0, -15, 360 * fever / 4, 3);
    }
    box(87, 397, 174, 42, 15, flagMode || radar ? "#273452" : "#80f1d8");
    box(273, 397, 174, 42, 15, flagMode && !radar ? "#ffdc87" : "#273452");
    label("Reveal", 87, 397, 18, flagMode || radar ? "#bdc9e9" : "#0e3039");
    label("⚑  Flag", 273, 397, 18, flagMode && !radar ? "#382330" : "#bdc9e9");
    tray();
    const hint = state === "clear" ? `Cleared!   +${bonus} time bonus` : radar ? "Tap to scan a 3×3 area" :
      bannerTime > 0 ? banner : fever ? "FEVER ×2" : "Hold to flag  ·  Clear 8+ at once for ×2";
    label(hint, 180, 497, Math.min(15, 510 / hint.length), bannerTime > 0 ? tint : fever ? "#ffdc87" : "#ced6f7");
    waves(dt);
    particles(dt);
    for (let j = rewards.length - 1; j >= 0; j--) {
      const p = rewards[j];
      p.y -= dt * 60;
      ctx.globalAlpha = Math.min(1, p.life * 3);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (!reduced) ctx.rotate(-.1);
      const bounce = 1 + Math.max(0, p.life - .53) * 1.5;
      ctx.scale(bounce, bounce);
      box(0, 0, 64, 26, 13, "#101529e6");
      label(p.text, 0, 0, fever ? 20 : 17, fever ? "#ffdc87" : "#85ffe1");
      ctx.restore();
      if ((p.life -= dt) <= 0) rewards.splice(j, 1);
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
    bannerTime -= dt;
    fever = Math.max(0, fever - dt);
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt);
    detector = Math.max(0, detector - dt);
    if (state === "playing" && mines.size) bonus = Math.max(0, bonus - dt);
    if (state === "lost") {
      while (blast < chain.length && time >= nextBlast) {
        const i = chain[blast++];
        revealAt[i] = time;
        nextBlast += .68 / chain.length;
        shake = blast === 1 ? .36 : .13;
        if (blast === 1) {
          flash = .08;
          tint = "#ff465f";
        }
        const color = colors[1 + blast % 8];
        ring(xs(i), ys(i), color, cell * 1.7);
        burst(xs(i), ys(i), color, 9, 180);
        burst(xs(i), ys(i), "#ffcf86", 3, 100, 1);
        burst(xs(i), ys(i), color, 2, 50, 2);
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
    if (cx >= 0 && cx < 360 && Math.abs(cy - trayY) <= 24) {
      usePower(Math.floor(cx / 90));
      return;
    }
    if (cx >= 0 && cx <= 360 && Math.abs(cy - 397) <= 22) {
      radar = false;
      flagMode = cx > 180;
      return;
    }
    const i = index(e);
    if (i < 0 || (!radar && open.has(i))) return;
    canvas.setPointerCapture(e.pointerId);
    pressed = i;
    hold = time;
    if (radar) return;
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
    if (!radar && (flagMode || e.button === 2)) flag(i);
    else reveal(i);
  }, { signal });
  deal();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
