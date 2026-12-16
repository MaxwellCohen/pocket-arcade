import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const size = Math.min(w * .94, h * .85);
  const cell = size / 4;
  const left = (w - size) / 2, top = (h - size) / 2 - cell * .2;
  const colors = ["#202637", "#b7f5ed", "#61dbc7", "#82bdff", "#a49aff",
    "#d8a2ff", "#ff94bf", "#ff9479", "#ffba66", "#ffdb70", "#fff59f", "#ffffff"];
  const board = Array<number>(16).fill(0);
  let score = 0;

  function spawn() {
    const empty = board.flatMap((n, i) => n ? [] : [i]);
    board[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < .9 ? 2 : 4;
  }

  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    board.forEach((n, i) => {
      const x = left + i % 4 * cell, y = top + Math.floor(i / 4) * cell;
      ctx.fillStyle = colors[n ? Math.log2(n) : 0];
      ctx.beginPath();
      ctx.roundRect(x + cell * .03, y + cell * .03, cell * .94, cell * .94, cell * .13);
      ctx.fill();
      if (!n) return;
      ctx.fillStyle = "#101629";
      ctx.font = `800 ${cell * (n >= 1000 ? .31 : n >= 100 ? .38 : .47)}px system-ui`;
      ctx.fillText(String(n), x + cell / 2, y + cell / 2);
    });
    ctx.fillStyle = "#bdc7df";
    ctx.font = `500 ${cell * .18}px system-ui`;
    ctx.fillText("Swipe or use arrow keys", w / 2, top + size + cell * .32);
  }

  function move(vertical: boolean, reverse: boolean) {
    let changed = false;
    for (let line = 0; line < 4; line++) {
      const indices = [0, 1, 2, 3].map(k => vertical ? line + 4 * k : 4 * line + k);
      if (reverse) indices.reverse();
      const values = indices.map(i => board[i]).filter(Boolean);
      const result: number[] = [];
      for (let j = 0; j < values.length; j++) {
        let n = values[j];
        if (n === values[j + 1]) {
          n *= 2;
          score += n;
          j++;
        }
        result.push(n);
      }
      indices.forEach((i, k) => {
        const n = result[k] ?? 0;
        if (board[i] !== n) changed = true;
        board[i] = n;
      });
    }
    if (!changed) return;
    spawn();
    draw();
    setScore(score);
    const stuck = board.every((n, i) => n && (i % 4 === 3 || board[i + 1] !== n) && board[i + 4] !== n);
    if (board.includes(2048) || stuck) {
      events.abort();
      gameOver(stuck && !board.includes(2048) ? "No moves" : "2048!");
    }
  }

  let swipe: PointerEvent | undefined;
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    swipe = e;
  }, { signal });
  canvas.addEventListener("pointerup", e => {
    e.preventDefault();
    if (swipe?.pointerId !== e.pointerId) return;
    const dx = e.clientX - swipe.clientX, dy = e.clientY - swipe.clientY;
    swipe = undefined;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 15) return;
    const vertical = Math.abs(dy) > Math.abs(dx);
    move(vertical, vertical ? dy > 0 : dx > 0);
  }, { signal });
  window.addEventListener("keydown", e => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    move(e.key === "ArrowUp" || e.key === "ArrowDown", e.key === "ArrowRight" || e.key === "ArrowDown");
  }, { signal });
  spawn();
  spawn();
  draw();
  return () => events.abort();
};

export default start;
