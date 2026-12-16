import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const scale = Math.min(w / 384, h / 490);
  const left = w / 2 - 180 * scale, top = h / 2 - 180 * scale;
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
  const sparks: { x: number; y: number; vx: number; vy: number; color: string; life: number }[] = [];
  const points: { i: number; value: number; life: number }[] = [];

  function spawn() {
    const empty = board.flatMap((n, i) => n ? [] : [i]);
    const i = empty[Math.floor(Math.random() * empty.length)];
    board[i] = Math.random() < .9 ? 2 : 4;
    spawned.push(i);
  }

  function move(direction: Direction) {
    if (finish) return;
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
    score += pairs.reduce((sum, i) => sum + board[i], 0) * pairs.length;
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
    if (board.includes(2048)) finish = "2048!";
    else if (board.every((n, i) => n && (i % 4 === 3 || board[i + 1] !== n) && board[i + 4] !== n)) {
      finish = "No moves";
    }
    if (finish) queued = undefined;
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
    sparks.length = points.length = 0;
    spawned = board.flatMap((n, i) => n ? [i] : []);
    age = .11;
    notice = shake = 0;
  }

  function impact() {
    if (finish || merged.length > 1) shake = .2;
    for (const i of merged) points.push({ i, value: board[i] * merged.length, life: .72 });
    for (const i of finish ? board.map((_, i) => i) : merged) {
      const color = colors[Math.log2(board[i])] || "#ffffff";
      for (let n = 0; n < 10 && sparks.length < 190; n++) {
        const a = Math.random() * 6.28;
        sparks.push({ x: x(i), y: y(i), vx: Math.cos(a) * 150, vy: Math.sin(a) * 150 - 60, color, life: .55 });
      }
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
    if (rank >= 5) {
      ctx.shadowBlur = 9 * scale;
      ctx.shadowColor = colors[rank];
    }
    box(0, 0, 82, 82, faces[rank]);
    ctx.shadowBlur = 0;
    label(String(n), 0, 0, n >= 1000 ? 28 : n >= 100 ? 35 : 43, "#141737");
    ctx.restore();
  }

  function draw(dt: number) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#afa4ff35";
    for (let i = 0; i < 35; i++) ctx.fillRect(i * 137 % w, (i * 83 + time * (3 + i % 5)) % h, 2, 2);
    ctx.save();
    ctx.translate(left + shake * 12 * Math.sin(time * 112), top);
    ctx.scale(scale, scale);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    label(`Level ${level()}`, 42, -34, 18, "#bcb4ff");
    label(String(score), 174, -34, 25, "#ffffff");
    box(303, -34, 114, 44, tokens && previous ? "#6df0dc" : "#323656");
    label(`↶ Undo  ${tokens}`, 303, -34, 16, tokens && previous ? "#092633" : "#a3add1");
    box(180, 181, 370, 370, "#10132a");
    for (let i = 0; i < 16; i++) box(x(i), y(i), 82, 82, "#252b48");
    if (age < .11) {
      const t = 1 - (1 - age / .11) ** 3;
      for (const s of slides) tile(s.value, x(s.from) + (x(s.to) - x(s.from)) * t, y(s.from) + (y(s.to) - y(s.from)) * t, 1);
    } else {
      const t = Math.min(1, (age - .11) / .16);
      for (let i = 0; i < 16; i++) {
        if (!board[i]) continue;
        const size = spawned.includes(i) ? 1 - (1 - t) ** 3 : merged.includes(i) ? 1 + .15 * Math.sin(t * Math.PI) : 1;
        tile(board[i], x(i), y(i), size);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 200 * dt;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.life * 10, p.life * 10);
      if ((p.life -= dt) <= 0) sparks.splice(i, 1);
    }
    for (let j = points.length - 1; j >= 0; j--) {
      const p = points[j], py = y(p.i) - 20 - (.72 - p.life) * 57;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      box(x(p.i), py, 70, 27, "#141734e6");
      label(`+${p.value}`, x(p.i), py, 17, "#fff99c");
      if ((p.life -= dt) <= 0) points.splice(j, 1);
    }
    ctx.globalAlpha = 1;
    if (notice > 0 && message) label(message, 180, 398, 22, "#ffda89");
    else label("Swipe or use arrow keys  ·  Undo every 500 pts", 180, 398, 14, "#cad3f8");
    ctx.restore();
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000));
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
