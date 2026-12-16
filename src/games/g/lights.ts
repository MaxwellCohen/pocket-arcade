import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore }) => {
  const size = Math.min(w / 5.4, h / 7, 100);
  const left = (w - 5 * size) / 2;
  const top = (h - 5 * size) / 2;
  const lights = Array<boolean>(25).fill(false);
  let level = 1, moves = 0, cursor = -1;

  function press(i: number) {
    lights[i] = !lights[i];
    if (i >= 5) lights[i - 5] = !lights[i - 5];
    if (i < 20) lights[i + 5] = !lights[i + 5];
    if (i % 5) lights[i - 1] = !lights[i - 1];
    if (i % 5 < 4) lights[i + 1] = !lights[i + 1];
  }

  function puzzle() {
    moves = 0;
    do {
      const choices = lights.map((_, i) => i);
      for (let n = 0; n < Math.min(level + 1, 12); n++) {
        press(choices.splice(Math.floor(Math.random() * choices.length), 1)[0]);
      }
    } while (!lights.some(Boolean));
  }

  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#eef2ff";
    ctx.font = `600 ${size * .28}px system-ui`;
    ctx.fillText(`Level ${level}    ·    ${moves} moves`, w / 2, top - size * .35);
    ctx.fillStyle = "#abb7d3";
    ctx.font = `${size * .23}px system-ui`;
    ctx.fillText("Turn off every light", w / 2, top + size * 5.55);
    ctx.translate(left, top);
    ctx.scale(size, size);
    lights.forEach((on, i) => {
      const x = i % 5, y = Math.floor(i / 5);
      ctx.fillStyle = on ? "#ffda68" : "#242b41";
      ctx.beginPath();
      ctx.roundRect(x + .05, y + .05, .9, .9, .17);
      ctx.fill();
      if (i === cursor) {
        ctx.strokeStyle = "#82eaff";
        ctx.lineWidth = .05;
        ctx.stroke();
      }
      ctx.fillStyle = on ? "#fff6cd" : "#39425d";
      ctx.beginPath();
      ctx.arc(x + .5, y + .5, on ? .18 : .07, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  function play(i: number) {
    press(i);
    moves++;
    if (!lights.some(Boolean)) {
      setScore(level++);
      puzzle();
    }
    draw();
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left - left) / size);
    const y = Math.floor((e.clientY - rect.top - top) / size);
    if (x < 0 || x >= 5 || y < 0 || y >= 5) return;
    cursor = -1;
    play(y * 5 + x);
  }

  function key(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) return;
    e.preventDefault();
    if (cursor < 0) cursor = 12;
    if (e.key === " ") return play(cursor);
    if (e.key === "ArrowLeft" && cursor % 5) cursor--;
    if (e.key === "ArrowRight" && cursor % 5 < 4) cursor++;
    if (e.key === "ArrowUp" && cursor >= 5) cursor -= 5;
    if (e.key === "ArrowDown" && cursor < 20) cursor += 5;
    draw();
  }

  puzzle();
  draw();
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  return () => {
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  };
};

export default start;
