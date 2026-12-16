import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 540);
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.translate((w - 360 * scale) / 2, (h - 540 * scale) / 2);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, 360, 540);
  ctx.clip();
  const blocks = [{ x: 90, width: 180 }];
  let x = 0, direction = 1, count = 0, scroll = 0;
  let last = 0, frame = 0, perfect = false;

  function block(left: number, y: number, width: number, level: number) {
    ctx.fillStyle = "hsl(" + (173 + level * 13) % 360 + " 73% 63%)";
    ctx.fillRect(left, y, width, 27);
    ctx.fillStyle = "#ffffff40";
    ctx.fillRect(left, y, width, 4);
  }
  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, 360, 540);
    ctx.fillStyle = "#28324c";
    ctx.fillRect(0, 498 + scroll, 360, 42);
    const y = 470 - count * 28 + scroll;
    blocks.forEach((b, i) => {
      const below = blocks.length - i - 1;
      block(b.x, y + below * 28, b.width, count - below);
    });
    block(x, y - 28, blocks[blocks.length - 1].width, count + 1);
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 21px system-ui";
    if (!last) ctx.fillText("Tap to start", 180, 216);
    else if (!count) ctx.fillText("Tap to drop", 180, 216);
    else if (perfect) ctx.fillText("Perfect!", 180, y - 56);
  }
  function tick(now: number) {
    const dt = Math.min(.04, (now - last) / 1000);
    last = now;
    scroll = Math.min(Math.max(0, count - 10) * 28, scroll + dt * 240);
    const end = 360 - blocks[blocks.length - 1].width;
    x += direction * Math.min(370, 125 + count * 6) * dt;
    if (x > end || x < 0) {
      x = x < 0 ? -x : end * 2 - x;
      direction *= -1;
    }
    draw();
    frame = requestAnimationFrame(tick);
  }
  function drop() {
    if (!last) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
      return;
    }
    const base = blocks[blocks.length - 1];
    const delta = Math.abs(x - base.x);
    if (delta >= base.width) {
      cleanup();
      gameOver("Missed!");
      return;
    }
    perfect = delta <= 5;
    const next = perfect ? base : { x: Math.max(base.x, x), width: base.width - delta };
    blocks.push(next);
    if (blocks.length > 16) blocks.shift();
    setScore(++count);
    direction = count % 2 ? -1 : 1;
    x = direction === 1 ? 0 : 360 - next.width;
    draw();
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    drop();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) drop();
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  draw();
  return cleanup;
};

export default start;
