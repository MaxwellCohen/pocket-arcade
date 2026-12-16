import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const faces = ["🐳", "🍓", "🌻", "🥝", "🐙", "🦊", "🌙", "🍄"];
  const deck = [...faces, ...faces];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const cell = Math.min(w * .235, h / 4.8);
  const left = (w - 4 * cell) / 2, top = (h - 3.5 * cell) / 2;
  const matched = new Set<number>();
  let first = -1, second = -1, moves = 0, score = 1000;
  let timeout: number | undefined;

  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#dfe5ff";
    ctx.font = `600 ${cell * .22}px system-ui`;
    ctx.fillText(`Moves  ${moves}     •     Pairs  ${matched.size / 2}/8`, w / 2, top - cell * .34);
    deck.forEach((face, i) => {
      const x = left + (i % 4 + .5) * cell, y = top + (Math.floor(i / 4) + .5) * cell;
      const up = i === first || i === second || matched.has(i);
      ctx.fillStyle = matched.has(i) ? "#b9f7e1" : up ? "#fff3ce" : "#413a8d";
      ctx.beginPath();
      ctx.roundRect(x - cell * .46, y - cell * .46, cell * .92, cell * .92, cell * .14);
      ctx.fill();
      ctx.fillStyle = "#aca6ff";
      ctx.font = `${cell * (up ? .55 : .38)}px system-ui`;
      ctx.fillText(up ? face : "✦", x, y);
    });
  }

  function flip(e: PointerEvent) {
    e.preventDefault();
    if (second !== -1) return;
    const col = Math.floor((e.offsetX - left) / cell), row = Math.floor((e.offsetY - top) / cell);
    const i = row * 4 + col;
    if (col < 0 || col > 3 || row < 0 || row > 3 || matched.has(i) || first === i) return;
    if (first === -1) first = i;
    else {
      moves++;
      if (deck[first] === deck[i]) {
        matched.add(first).add(i);
        first = -1;
      } else {
        second = i;
        score = Math.max(0, score - 10);
        setScore(score);
        timeout = window.setTimeout(() => {
          first = second = -1;
          draw();
        }, 700);
      }
    }
    draw();
    if (matched.size === 16) {
      cleanup();
      gameOver("All pairs!");
    }
  }
  function cleanup() {
    window.clearTimeout(timeout);
    canvas.removeEventListener("pointerdown", flip);
  }
  setScore(score);
  draw();
  canvas.addEventListener("pointerdown", flip);
  return cleanup;
};

export default start;
