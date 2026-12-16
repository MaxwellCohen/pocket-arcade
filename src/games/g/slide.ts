import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const size = Math.min(w / 4.3, h / 5.6, 120);
  const left = (w - 4 * size) / 2, top = (h - 4 * size) / 2;
  const tiles = Array.from({ length: 16 }, (_, i) => (i + 1) % 16);
  let gap = 15, moves = 0;
  const solved = () => tiles.every((v, i) => v === (i + 1) % 16);

  function shift(to: number) {
    const step = Math.sign(to - gap) * (to % 4 === gap % 4 ? 4 : 1);
    while (gap !== to) {
      tiles[gap] = tiles[gap + step];
      gap += step;
    }
    tiles[gap] = 0;
  }

  let previous = -1;
  do {
    for (let i = 0; i < 250; i++) {
      const options = [gap - 4, gap + 4];
      if (gap % 4) options.push(gap - 1);
      if (gap % 4 < 3) options.push(gap + 1);
      const legal = options.filter(n => n >= 0 && n < 16 && n !== previous);
      previous = gap;
      shift(legal[Math.floor(Math.random() * legal.length)]);
    }
  } while (solved());

  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#edf2ff";
    ctx.font = `600 ${size * .23}px system-ui`;
    ctx.fillText(`${moves} moves`, w / 2, top - size * .38);
    ctx.fillStyle = "#abb7d3";
    ctx.font = `${size * .19}px system-ui`;
    ctx.fillText("Arrange 1–15 in order", w / 2, top + size * 4.38);
    tiles.forEach((value, i) => {
      const x = left + (i % 4) * size, y = top + Math.floor(i / 4) * size;
      ctx.fillStyle = !value ? "#171c2d" : value === i + 1 ? "#79e5c4" : "#a9baff";
      ctx.beginPath();
      ctx.roundRect(x + size * .035, y + size * .035, size * .93, size * .93, size * .14);
      ctx.fill();
      if (!value) return;
      ctx.fillStyle = "#12182c";
      ctx.font = `700 ${size * .4}px system-ui`;
      ctx.fillText(String(value), x + size / 2, y + size / 2);
    });
  }

  function play(i: number) {
    if (i < 0 || i >= 16 || i === gap) return;
    if (i % 4 !== gap % 4 && Math.floor(i / 4) !== Math.floor(gap / 4)) return;
    shift(i);
    moves++;
    setScore(Math.max(0, 1000 - moves * 5));
    draw();
    if (solved()) {
      cleanup();
      gameOver(`Solved in ${moves} moves`);
    }
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left - left) / size);
    const y = Math.floor((e.clientY - rect.top - top) / size);
    if (x >= 0 && x < 4 && y >= 0 && y < 4) play(y * 4 + x);
  }

  function key(e: KeyboardEvent) {
    const offsets: Record<string, number> = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: 4, ArrowDown: -4 };
    if (!offsets[e.key]) return;
    e.preventDefault();
    play(gap + offsets[e.key]);
  }

  function cleanup() {
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  setScore(1000);
  draw();
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  return cleanup;
};

export default start;
