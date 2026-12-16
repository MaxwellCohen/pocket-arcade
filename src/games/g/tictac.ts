import type { StartGame } from "../types";

const lines = [
  [0,1,2], [3,4,5], [6,7,8], [0,3,6],
  [1,4,7], [2,5,8], [0,4,8], [2,4,6],
];

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const board = Array<number>(9).fill(0);
  const cell = Math.min(w / 3.3, h / 4.6);
  const left = (w - 3 * cell) / 2;
  const top = (h - 3 * cell) / 2;
  let wins = 0, timer = 0, cursor = -1;
  let ready = true;
  const winner = () => lines.find(([a,b,c]) => board[a] && board[a] === board[b] && board[b] === board[c]);
  const empty = () => board.flatMap((v, i) => v ? [] : [i]);

  function evaluate(i: number, mark: number): number {
    board[i] = mark;
    const moves = empty();
    const score = winner() ? 1 + moves.length :
      moves.length ? -Math.max(...moves.map(j => evaluate(j, -mark))) : 0;
    board[i] = 0;
    return score;
  }

  function draw(label = "Your turn · X") {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.font = "bold " + cell * .22 + "px system-ui";
    ctx.fillText(label, w / 2, top - cell * .27);
    const line = winner();
    board.forEach((mark, i) => {
      const x = left + (i % 3 + .5) * cell;
      const y = top + (Math.floor(i / 3) + .5) * cell;
      ctx.fillStyle = line?.includes(i) ? "#394763" : i === cursor && ready ? "#324160" : "#1e2439";
      ctx.beginPath();
      ctx.roundRect(x - .47 * cell, y - .47 * cell, .94 * cell, .94 * cell, cell * .12);
      ctx.fill();
      if (!mark) return;
      const r = cell * .22;
      ctx.strokeStyle = mark === 1 ? "#58e9dc" : "#ff966a";
      ctx.lineWidth = cell * .075;
      ctx.lineCap = "round";
      ctx.beginPath();
      if (mark === 1) {
        ctx.moveTo(x-r, y-r);
        ctx.lineTo(x+r, y+r);
        ctx.moveTo(x+r, y-r);
        ctx.lineTo(x-r, y+r);
      } else ctx.arc(x, y, r * 1.18, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  function play(i: number, mark: number) {
    board[i] = mark;
    ready = false;
    const moves = empty();
    if (winner() || !moves.length) {
      const result = winner() ? mark : 0;
      if (result === 1) setScore(++wins);
      draw(result === 1 ? "You win!" : result ? "CPU wins" : "Draw");
      timer = window.setTimeout(() => {
        if (result === -1) {
          cleanup();
          gameOver("CPU wins");
          return;
        }
        board.fill(0);
        ready = true;
        draw();
      }, 950);
    } else if (mark === 1) {
      draw("CPU turn · O");
      timer = window.setTimeout(() => {
        let choices = moves;
        if (Math.random() < .7) {
          const scores = moves.map(j => evaluate(j, -1));
          const best = Math.max(...scores);
          choices = moves.filter((_, j) => scores[j] === best);
        }
        play(choices[Math.floor(Math.random() * choices.length)], -1);
      }, 330);
    } else {
      ready = true;
      draw();
    }
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    const x = Math.floor((e.offsetX - left) / cell);
    const y = Math.floor((e.offsetY - top) / cell);
    if (!ready || x < 0 || x > 2 || y < 0 || y > 2 || board[y*3+x]) return;
    cursor = -1;
    play(y*3+x, 1);
  }
  function key(e: KeyboardEvent) {
    if (!ready || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(e.key)) return;
    e.preventDefault();
    if (cursor < 0) cursor = 4;
    if (e.key === " ") {
      if (!e.repeat && !board[cursor]) play(cursor, 1);
      return;
    }
    if (e.key === "ArrowLeft" && cursor % 3) cursor--;
    if (e.key === "ArrowRight" && cursor % 3 !== 2) cursor++;
    if (e.key === "ArrowUp" && cursor >= 3) cursor -= 3;
    if (e.key === "ArrowDown" && cursor < 6) cursor += 3;
    draw();
  }
  function cleanup() {
    clearTimeout(timer);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  draw();
  return cleanup;
};

export default start;
