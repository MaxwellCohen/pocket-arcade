import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const colors = ["#ff667e", "#52e6b5", "#ffca52", "#74adff"];
  const symbols = ["▲", "●", "■", "◆"];
  const size = Math.min(w / 2.2, h / 3.2);
  const left = w / 2 - size, top = h / 2 - size;
  const sequence: number[] = [];
  let index = 0, timer = 0, flash = 0;
  let watching = false;

  function draw(active = -1) {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.font = "bold " + size * .16 + "px system-ui";
    ctx.fillText(!sequence.length ? "Tap to start" : watching ? "Watch" : "Your turn", w / 2, top - size * .28);
    colors.forEach((color, i) => {
      const x = left + (i % 2 + .5) * size, y = top + (i < 2 ? .5 : 1.5) * size;
      ctx.fillStyle = color;
      ctx.globalAlpha = active === i ? 1 : .42;
      ctx.beginPath();
      ctx.roundRect(x - size * .47, y - size * .47, size * .94, size * .94, size * .14);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (active === i) {
        ctx.lineWidth = size * .035;
        ctx.strokeStyle = "#fff";
        ctx.stroke();
      }
      ctx.fillStyle = active === i ? "#0d0f1a" : color;
      ctx.font = size * .32 + "px system-ui";
      ctx.fillText(symbols[i], x, y);
    });
  }

  function next() {
    watching = true;
    sequence.push(Math.floor(Math.random() * 4));
    index = 0;
    draw();
    const duration = Math.max(290, 530 - sequence.length * 14);
    function show() {
      if (index === sequence.length) {
        index = 0;
        watching = false;
        draw();
        return;
      }
      draw(sequence[index++]);
      timer = window.setTimeout(() => {
        draw();
        timer = window.setTimeout(show, 165);
      }, duration);
    }
    timer = window.setTimeout(show, 520);
  }

  function press(i: number) {
    if (watching) return;
    if (!sequence.length) return next();
    if (i < 0) return;
    clearTimeout(flash);
    draw(i);
    if (sequence[index++] !== i) {
      cleanup();
      gameOver("Wrong pad");
    } else if (index === sequence.length) {
      setScore(sequence.length);
      watching = true;
      timer = window.setTimeout(next, 220);
    } else flash = window.setTimeout(() => draw(), 150);
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    const x = (e.offsetX - left) / size, y = (e.offsetY - top) / size;
    press(x >= 0 && y >= 0 && x < 2 && y < 2 ? Math.floor(x) + 2 * Math.floor(y) : -1);
  }
  function key(e: KeyboardEvent) {
    const i = ["ArrowUp", "ArrowRight", "ArrowLeft", "ArrowDown"].indexOf(e.key);
    if (i < 0 && e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) press(i);
  }
  function cleanup() {
    clearTimeout(timer);
    clearTimeout(flash);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  draw();
  return cleanup;
};

export default start;
