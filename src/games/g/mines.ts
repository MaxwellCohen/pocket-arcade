import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const cell = Math.min(w / 9.3, h / 11.5);
  const left = (w - 9 * cell) / 2, top = (h - 10.7 * cell) / 2;
  const buttonY = top + 9.4 * cell;
  const mines = new Set<number>(), flags = new Set<number>(), open = new Set<number>();
  const cells = Array.from({ length: 81 }, (_, i) => i);
  const neighbors = cells.map(i => cells.filter(j => i !== j &&
    Math.abs(i % 9 - j % 9) <= 1 && Math.abs(Math.floor(i / 9) - Math.floor(j / 9)) <= 1));
  const colors = ["", "#8cbfff", "#60dfbb", "#ff8995", "#bf9fff", "#ffc675", "#97f2fa", "#fff", "#ddd"];
  let flagMode = false, pressed = -1, timer: number | undefined;
  function count(i: number) {
    return neighbors[i].filter(j => mines.has(j)).length;
  }
  function draw(lost = false) {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold ${cell * .55}px system-ui`;
    for (const i of cells) {
      const x = left + i % 9 * cell, y = top + Math.floor(i / 9) * cell;
      const mine = lost && mines.has(i);
      ctx.fillStyle = mine ? "#ab334d" : open.has(i) ? "#191e2d" : "#384365";
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, cell - 2, cell - 2, cell * .1);
      ctx.fill();
      const n = open.has(i) ? count(i) : 0;
      ctx.fillStyle = colors[n] || "#ffcd70";
      const label = mine ? "💣" : flags.has(i) ? "🚩" : n ? String(n) : "";
      if (label) ctx.fillText(label, x + cell / 2, y + cell / 2);
    }
    ctx.fillStyle = flagMode ? "#ffcd70" : "#87e7d0";
    ctx.beginPath();
    ctx.roundRect(left, buttonY, 5 * cell, 1.3 * cell, cell * .32);
    ctx.fill();
    ctx.fillStyle = "#121729";
    ctx.font = `bold ${cell * .43}px system-ui`;
    ctx.fillText(flagMode ? "Tap to flag" : "Tap to reveal", left + 2.5 * cell, buttonY + .65 * cell);
    ctx.fillStyle = "#d0d9f3";
    ctx.fillText(`🚩 ${flags.size} / 10`, left + 7 * cell, buttonY + .65 * cell);
  }
  function flag(i: number) {
    if (!flags.delete(i)) flags.add(i);
    draw();
  }
  function reveal(i: number) {
    if (flags.has(i)) return;
    if (!mines.size) {
      const pool = cells.filter(j => j !== i && !neighbors[i].includes(j));
      while (mines.size < 10) mines.add(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    if (mines.has(i)) {
      draw(true);
      cleanup();
      gameOver("Boom!");
      return;
    }
    const queue = [i];
    while (queue.length) {
      const j = queue.pop()!;
      if (open.has(j) || flags.has(j)) continue;
      open.add(j);
      if (!count(j)) queue.push(...neighbors[j]);
    }
    setScore(open.size);
    draw();
    if (open.size === 71) {
      cleanup();
      gameOver("Cleared!");
    }
  }
  function index(e: PointerEvent) {
    const col = Math.floor((e.offsetX - left) / cell), row = Math.floor((e.offsetY - top) / cell);
    return col >= 0 && col < 9 && row >= 0 && row < 9 ? row * 9 + col : -1;
  }
  function cancel() {
    window.clearTimeout(timer);
    pressed = -1;
  }
  function cleanup() {
    cancel();
    events.abort();
  }
  canvas.addEventListener("contextmenu", e => e.preventDefault(), { signal });
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    if (!e.isPrimary) return;
    cancel();
    if (e.offsetX >= left && e.offsetX <= left + 5 * cell &&
        e.offsetY >= buttonY && e.offsetY <= buttonY + 1.3 * cell) {
      flagMode = !flagMode;
      draw();
      return;
    }
    const i = index(e);
    if (i < 0 || open.has(i)) return;
    canvas.setPointerCapture(e.pointerId);
    pressed = i;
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
    if (!e.isPrimary) return;
    const i = pressed;
    cancel();
    if (i < 0 || i !== index(e)) return;
    if (flagMode) flag(i);
    else reveal(i);
  }, { signal });
  draw();
  return cleanup;
};

export default start;
