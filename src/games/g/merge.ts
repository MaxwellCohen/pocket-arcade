import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const scale = Math.min(w / 384, h / 536);
  const left = w / 2 - 180 * scale, top = h / 2 - 206 * scale;
  const colors = ["", "#aeecff", "#57e6de", "#96ef9b", "#ffee86", "#ffbf66",
    "#ff906e", "#ff76aa", "#e689ff", "#b299ff", "#7cafff", "#fffbe4"];
  const board = Array<number>(16).fill(0);
  const x = (i: number) => (i % 4) * 90 + 45;
  const y = (i: number) => Math.floor(i / 4) * 90 + 45;
  const level = () => Math.max(1, Math.log2(Math.max(...board)) - 1);
  const bg = ctx.createRadialGradient(w / 2, h * .35, 0, w / 2, h * .35, Math.max(w, h) * .66);
  bg.addColorStop(0, "#272257");
  bg.addColorStop(1, "#0d0f1a");
  const faces = colors.map((color, i) => {
    const face = ctx.createLinearGradient(0, -41, 0, 41);
    if (i) {
      face.addColorStop(0, "#ffffff");
      face.addColorStop(.12, color);
      face.addColorStop(1, color + "cf");
    }
    return face;
  });
  type Slide = { from: number; to: number; value: number };
  type Direction = "left" | "right" | "up" | "down";
  let slides: Slide[] = [], merged: number[] = [], spawned: number[] = [];
  let previous: { tiles: number[]; score: number } | undefined;
  let queued: Direction | undefined;
  let score = 0, tokens = 0, earned = 0, frame = 0, last = performance.now();
  let age = .11, time = 0, shake = 0, finish = "", message = "", notice = 0;
  const points: { i: number; value: number; life: number }[] = [];
  const trayY = 398;
  let selected = -1, source = -1, double = false, doubled = -1;
  let fever = 0, multiplier = 1, milestones = 0;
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
  const sparks = Array.from({ length: 220 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, color: "", life: 0 }));
  let live = 0;
  function burst(cx: number, cy: number, color: string, count: number, speed = 150) {
    for (let j = 0; j < count && live < sparks.length; j++) {
      const a = Math.random() * 6.28, v = (.35 + Math.random()) * speed;
      const p = sparks[live++];
      p.x = cx;
      p.y = cy;
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v - 60;
      p.color = color;
      p.life = .58;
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
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1 + p.life * 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * .045, p.y - p.vy * .045);
      ctx.stroke();
      if ((p.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = p;
      }
    }
    ctx.restore();
  }
  const powers = [
    { name: "Bomb", title: "Bomb", icon: "✹", color: "#ff859d", count: 0 },
    { name: "Swap", title: "Swap", icon: "⇄", color: "#76f7e0", count: 0 },
    { name: "Double", title: "Double", icon: "×2", color: "#ffda65", count: 0 },
    { name: "Shuffle-up", title: "Shuffle-up", icon: "↟", color: "#c498ff", count: 0 },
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
      const remaining = selected === i || (i === 2 && double) ? 1 : 0;
      const color = p.count || remaining ? p.color : "#9ca6c8";
      if (p.count || remaining) box(cx, trayY, 90, 50, p.color + "42");
      box(cx, trayY, 85, 45, remaining ? "#35355e" : "#202641");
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

  function checkEnd() {
    const blocked = board.every((n, i) => n && (i % 4 === 3 || board[i + 1] !== n) && board[i + 4] !== n);
    if (board.includes(2048)) finish = "2048!";
    else if (blocked) {
      if (powers[0].count || powers[1].count || (powers[3].count && board.includes(2))) {
        message = "Board full · Use a power";
        notice = 60;
      } else finish = "No moves";
    }
    if (finish) queued = undefined;
  }

  function usePower(id: number) {
    if (age < .11 || finish) return;
    source = -1;
    if (selected === id) {
      selected = -1;
      return;
    }
    if (!powers[id].count || (id === 2 && double) || (id === 3 && !board.includes(2))) return;
    queued = undefined;
    selected = id;
    if (id === 2) double = true;
    else if (id === 3) {
      for (let i = 0; i < board.length; i++) if (board[i] === 2) destroy(i);
    } else return;
    consume();
  }

  function destroy(i: number) {
    board[i] = 0;
    ring(x(i), y(i), powers[selected].color);
    burst(x(i), y(i), powers[selected].color, 20);
    shake = .21;
    stop = .055;
  }

  function consume() {
    powers[selected].count--;
    announce(selected);
    if (selected !== 2) {
      previous = undefined;
      merged = [];
      spawned = [];
      while (board.filter(Boolean).length < 2) spawn();
      age = .11;
      notice = 0;
      checkEnd();
    }
    selected = source = -1;
  }

  function target(i: number) {
    if (!board[i] || i === source) return;
    if (selected === 0) destroy(i);
    else if (source < 0) {
      source = i;
      return;
    } else {
      if (board[source] === board[i]) return;
      [board[source], board[i]] = [board[i], board[source]];
      for (const j of [source, i]) {
        ring(x(j), y(j), powers[1].color);
        burst(x(j), y(j), powers[1].color, 12);
      }
    }
    consume();
  }

  function spawn() {
    const empty = board.flatMap((n, i) => n ? [] : [i]);
    const i = empty[Math.floor(Math.random() * empty.length)];
    board[i] = Math.random() < .9 ? 2 : 4;
    spawned.push(i);
  }

  function move(direction: Direction) {
    if (finish || selected >= 0) return;
    if (age < .16) {
      queued = direction;
      return;
    }
    const vertical = direction === "up" || direction === "down";
    const reversed = direction === "down" || direction === "right";
    const next = Array<number>(16).fill(0);
    const paths: Slide[] = [], pairs: number[] = [];
    for (let line = 0; line < 4; line++) {
      const indices = [0, 1, 2, 3].map(k => vertical ? line + 4 * k : 4 * line + k);
      if (reversed) indices.reverse();
      const filled = indices.filter(i => board[i]);
      let dest = 0;
      for (let j = 0; j < filled.length; j++) {
        const from = filled[j], to = indices[dest++], value = board[from];
        paths.push({ from, to, value });
        next[to] = value;
        if (value === board[filled[j + 1]]) {
          paths.push({ from: filled[++j], to, value });
          next[to] *= 2;
          pairs.push(to);
        }
      }
    }
    if (paths.every(s => s.from === s.to)) return;
    const oldLevel = level();
    previous = { tiles: board.slice(), score };
    slides = paths;
    merged = pairs;
    spawned = [];
    age = 0;
    board.splice(0, 16, ...next);
    spawn();
    if (pairs.length >= 3) fever = 4;
    doubled = double && pairs.length ? pairs[0] : -1;
    if (doubled >= 0) double = false;
    multiplier = pairs.length * (fever ? 2 : 1);
    for (const i of pairs) score += board[i] * multiplier * (i === doubled ? 2 : 1);
    if (score >= 32 + milestones * 128) {
      announce(milestones++ % 4, true);
    }
    setScore(score);
    const gained = Math.floor(score / 500) - earned;
    message = pairs.length > 1 ? `${pairs.length} merges  ×${pairs.length}` : "";
    if (level() > oldLevel) message ||= `Level ${level()}`;
    if (gained > 0) {
      earned += gained;
      tokens += gained;
      message = `${message ? message + "  ·  " : ""}+${gained} undo`;
    }
    notice = .95;
    checkEnd();
  }

  function undo() {
    if (!previous || !tokens || finish) return;
    tokens--;
    board.splice(0, 16, ...previous.tiles);
    score = previous.score;
    previous = queued = undefined;
    setScore(score);
    slides = [];
    merged = [];
    selected = source = -1;
    live = points.length = 0;
    spawned = board.flatMap((n, i) => n ? [i] : []);
    age = .11;
    notice = shake = 0;
  }

  function impact() {
    if (finish || merged.length > 1 || merged.some(i => board[i] >= 64)) {
      shake = .21;
      stop = .055;
      if (finish || merged.length >= 4) slow = .24;
    }
    if (merged.length) pulse = .3;
    for (const i of merged) {
      points.push({ i, value: board[i] * multiplier * (i === doubled ? 2 : 1), life: .72 });
      ring(x(i), y(i), colors[Math.log2(board[i])], 62);
    }
    for (const i of finish ? board.map((_, i) => i) : merged) {
      burst(x(i), y(i), colors[Math.log2(board[i])] || "#ffffff", 10);
    }
  }

  function box(cx: number, cy: number, width: number, height: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(cx - width / 2, cy - height / 2, width, height, 14);
    ctx.fill();
  }
  function label(text: string, cx: number, cy: number, size: number, color: string) {
    ctx.font = `800 ${size}px system-ui`;
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy);
  }
  function tile(n: number, cx: number, cy: number, size: number) {
    if (size <= 0) return;
    const rank = Math.log2(n);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size, size);
    if (rank >= 5) box(0, 0, 88, 88, colors[rank] + "42");
    if (rank >= 9) {
      ctx.globalCompositeOperation = "lighter";
      for (let j = 0; j < 8; j++) {
        const x = -35 + j * 10, tip = -50 - Math.sin(j * 5 + time * 8) * 6;
        ctx.fillStyle = j % 2 ? "#ff9d38c0" : "#ff507abc";
        ctx.beginPath();
        ctx.moveTo(x - 8, -34);
        ctx.quadraticCurveTo(x - 6, -42, x + 4, tip);
        ctx.quadraticCurveTo(x + 2, -43, x + 9, -34);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
    box(0, 0, 82, 82, faces[rank]);
    ctx.shadowBlur = 0;
    label(String(n), 0, 0, n >= 1000 ? 28 : n >= 100 ? 35 : 43, "#141737");
    ctx.restore();
  }

  function draw(dt: number) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = fever ? .17 : .035 + (reduced ? 0 : pulse * .25);
    ctx.fillStyle = fever ? "#ff5f98" : colors[1 + level() % 10];
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#afa4ff35";
    for (let i = 0; i < 35; i++) ctx.fillRect(i * 137 % w, (i * 83 + time * (3 + i % 5)) % h, 2, 2);
    ctx.save();
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    label(`Level ${level()}`, 42, -34, 18, "#bcb4ff");
    label(String(score), 174, -34, 25, "#ffffff");
    box(303, -34, 114, 44, tokens && previous ? "#6df0dc" : "#323656");
    label(`↶ Undo  ${tokens}`, 303, -34, 16, tokens && previous ? "#092633" : "#a3add1");
    tray();
    ctx.save();
    if (!reduced && shake > 0) {
      ctx.translate(180 + shake * 12 * Math.sin(time * 112), 180 - shake * 8);
      ctx.scale(1 + shake * .1, 1 + shake * .1);
      ctx.translate(-180, -180);
    }
    box(180, 181, 370, 370, double ? powers[2].color : selected >= 0 ? powers[selected].color : "#10132a");
    if (double || selected >= 0) box(180, 181, 364, 364, "#10132a");
    for (let i = 0; i < 16; i++) box(x(i), y(i), 82, 82, "#252b48");
    if (age < .11) {
      const t = 1 - (1 - age / .11) ** 3;
      for (const s of slides) tile(s.value, x(s.from) + (x(s.to) - x(s.from)) * t, y(s.from) + (y(s.to) - y(s.from)) * t, 1);
    } else {
      const t = Math.min(1, (age - .11) / .16);
      for (let i = 0; i < 16; i++) {
        if (!board[i]) continue;
        const size = spawned.includes(i) ? 1 - (1 - t) ** 3 : merged.includes(i) ? 1 + .15 * Math.sin(t * Math.PI) : 1;
        if (selected >= 0) box(x(i), y(i), 88, 88, powers[selected].color + (i === source ? "ff" : "66"));
        tile(board[i], x(i), y(i), size * (i === source ? .83 : 1));
      }
    }
    ctx.restore();
    waves(dt);
    particles(dt);
    for (let j = points.length - 1; j >= 0; j--) {
      const p = points[j], py = y(p.i) - 20 - (.72 - p.life) * 57;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      ctx.save();
      ctx.translate(x(p.i), py);
      if (!reduced) ctx.rotate(-.09);
      const bounce = 1 + Math.max(0, p.life - .57) * 1.7;
      ctx.scale(bounce, bounce);
      box(0, 0, 70, 27, "#141734e6");
      label(`+${p.value}`, 0, 0, p.value >= 64 ? 20 : 17, p.value >= 64 ? "#ff98c7" : "#fff99c");
      ctx.restore();
      if ((p.life -= dt) <= 0) points.splice(j, 1);
    }
    ctx.globalAlpha = 1;
    if (fever) {
      ctx.fillStyle = "#ff85bc";
      ctx.fillRect(0, 369, 360 * fever / 4, 3);
    }
    const hint = selected === 0 ? "Tap a tile to destroy it" : selected === 1 ? source < 0 ? "Tap two tiles to swap" : "Pick a different number" :
      bannerTime > 0 ? banner : fever ? "FEVER ×2" : notice > 0 && message ? message :
      double ? "Next merge ×2" : "Swipe or use arrow keys  ·  Undo every 500 pts";
    label(hint, 180, 444, hint.length > 30 ? 14 : 18, bannerTime > 0 ? tint : fever ? "#ff95bc" : "#cad3f8");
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
    age += dt;
    notice -= dt;
    shake = Math.max(0, shake - dt);
    if (age >= .11 && slides.length) {
      impact();
      slides = [];
    }
    if (age >= .16 && queued) {
      const direction = queued;
      queued = undefined;
      move(direction);
    }
    draw(dt);
    if (finish && age > .98) {
      cleanup();
      gameOver(finish);
    } else frame = requestAnimationFrame(tick);
  }

  let swipe: PointerEvent | undefined;
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    if (!e.isPrimary) return;
    if (Math.abs((e.offsetX - left) / scale - 303) <= 57 && Math.abs((e.offsetY - top) / scale + 34) <= 22) {
      undo();
      return;
    }
    const cx = (e.offsetX - left) / scale, cy = (e.offsetY - top) / scale;
    if (cx >= 0 && cx < 360 && Math.abs(cy - trayY) <= 24) {
      usePower(Math.floor(cx / 90));
      return;
    }
    if (selected >= 0) {
      if (cx >= 0 && cx < 360 && cy >= 0 && cy < 360) target(Math.floor(cx / 90) + 4 * Math.floor(cy / 90));
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    swipe = e;
  }, { signal });
  canvas.addEventListener("pointercancel", () => { swipe = undefined; }, { signal });
  canvas.addEventListener("pointerup", e => {
    e.preventDefault();
    if (swipe?.pointerId !== e.pointerId) return;
    const dx = e.clientX - swipe.clientX, dy = e.clientY - swipe.clientY;
    swipe = undefined;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 15) return;
    move(Math.abs(dy) > Math.abs(dx) ? dy > 0 ? "down" : "up" : dx > 0 ? "right" : "left");
  }, { signal });
  window.addEventListener("keydown", e => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    move(e.key.slice(5).toLowerCase() as Direction);
  }, { signal });
  function cleanup() {
    events.abort();
    cancelAnimationFrame(frame);
  }
  spawn();
  spawn();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
