import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const cell = Math.min(w / 3.2, h / 4.35);
  const left = (w - cell * 3) / 2, top = (h - cell * 3) / 2;
  let score = 0, missed = 0, elapsed = 0, last = 0, frame = 0;
  let hole = -1, previous = -1, bomb = false, remaining = 0;

  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e1e6ff";
    ctx.font = `bold ${cell * .19}px system-ui`;
    ctx.fillText(`${Math.ceil(45 - elapsed)}s     •     Missed ${missed}/3`, w / 2, top - cell * .31);
    for (let i = 0; i < 9; i++) {
      const x = left + (i % 3 + .5) * cell, y = top + (Math.floor(i / 3) + .5) * cell;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(cell, cell);
      function oval(x: number, y: number, rx: number, ry: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      oval(0, .14, .45, .24, "#393951");
      oval(0, .11, .42, .21, "#050610");
      if (hole === i && bomb) {
        oval(0, 0, .33, .33, "#f05166");
        ctx.strokeStyle = "white";
        ctx.lineWidth = .065;
        ctx.beginPath();
        ctx.moveTo(-.13, -.13);
        ctx.lineTo(.13, .13);
        ctx.moveTo(.13, -.13);
        ctx.lineTo(-.13, .13);
        ctx.stroke();
      } else if (hole === i) {
        oval(0, -.01, .32, .33, "#b77857");
        oval(0, .1, .2, .14, "#ffdaaa");
        for (const side of [-1, 1]) oval(.13 * side, -.09, .035, .05, "#171221");
        oval(0, .04, .075, .05, "#472532");
      }
      ctx.restore();
    }
    ctx.fillStyle = "#ccc9ff";
    ctx.font = `600 ${cell * .17}px system-ui`;
    ctx.fillText(last ? "Avoid the red ×" : "Tap to start", w / 2, top + cell * 3.3);
  }

  function finish(message: string) {
    cleanup();
    draw();
    gameOver(message);
  }
  function tick(now: number) {
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    elapsed += dt;
    remaining -= dt;
    if (elapsed >= 45) {
      elapsed = 45;
      return finish("Time’s up!");
    }
    if (remaining <= 0) {
      if (hole !== -1) {
        if (!bomb && ++missed === 3) return finish("Three misses!");
        hole = -1;
        remaining = .18;
      } else {
        hole = previous === -1 ? Math.floor(Math.random() * 9)
          : (previous + 1 + Math.floor(Math.random() * 8)) % 9;
        bomb = previous !== -1 && !bomb && Math.random() < .17;
        previous = hole;
        remaining = 1.12 - elapsed * .013 + Math.random() * .24;
      }
    }
    draw();
    frame = requestAnimationFrame(tick);
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!last) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
      return;
    }
    const col = Math.floor((e.offsetX - left) / cell), row = Math.floor((e.offsetY - top) / cell);
    if (col < 0 || col > 2 || row < 0 || row > 2 || row * 3 + col !== hole) return;
    if (bomb) return finish("Hazard!");
    setScore(++score);
    hole = -1;
    remaining = .18;
    draw();
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
  }
  draw();
  canvas.addEventListener("pointerdown", tap);
  return cleanup;
};

export default start;
