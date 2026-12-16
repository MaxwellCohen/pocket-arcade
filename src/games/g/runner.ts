import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 390, h / 300);
  const width = Math.min(800, w / scale);
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.translate((w - width * scale) / 2, h / 2 - 150 * scale);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, width, 300);
  ctx.clip();
  const obstacles: { x: number; width: number; height: number }[] = [];
  let distance = 0, score = 0, next = width + 35;
  let altitude = 0, velocity = 0, last = 0, frame = 0, buffered = 0;

  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, width, 300);
    ctx.fillStyle = "#27304a";
    ctx.fillRect(0, 237, width, 4);
    for (let i = -distance % 46; i < width; i += 46) ctx.fillRect(i, 252, 22, 4);
    ctx.fillStyle = "#ff8466";
    for (const b of obstacles) {
      ctx.beginPath();
      ctx.roundRect(b.x, 237 - b.height, b.width, b.height, 4);
      ctx.fill();
    }
    const y = 237 - altitude;
    const stride = altitude ? 4 : Math.sin(distance / 8) * 5;
    ctx.fillStyle = "#5be4d2";
    ctx.fillRect(63 + stride, y - 10, 8, 10);
    ctx.fillRect(79 - stride, y - 10, 8, 10);
    ctx.beginPath();
    ctx.roundRect(60, y - 35, 30, 29, 8);
    ctx.fill();
    ctx.fillStyle = "#101627";
    ctx.fillRect(78, y - 27, 6, 7);
    if (!last) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff";
      ctx.font = "bold 22px system-ui";
      ctx.fillText("Tap to start", width / 2, 90);
      ctx.font = "16px system-ui";
      ctx.fillText("Tap again to jump", width / 2, 119);
    }
  }

  function tick(now: number) {
    const dt = Math.min(.035, (now - last) / 1000);
    last = now;
    const speed = Math.min(405, 210 + distance / 65);
    distance += speed * dt;
    if (Math.floor(distance / 10) !== score) {
      score = Math.floor(distance / 10);
      setScore(score);
    }
    if (!altitude && buffered > 0) velocity = 580;
    buffered -= dt;
    altitude = Math.max(0, altitude + velocity * dt - 850 * dt * dt);
    velocity = altitude ? velocity - 1700 * dt : 0;
    for (const b of obstacles) b.x -= speed * dt;
    if (next - distance <= width) {
      const size = 18 + Math.random() * 26;
      obstacles.push({ x: next - distance, width: size, height: 24 + Math.random() * 32 });
      next += size + speed * (.96 + Math.random() * .58);
    }
    while (obstacles.length && obstacles[0].x + obstacles[0].width < 0) obstacles.shift();
    draw();
    for (const b of obstacles) {
      if (b.x < 88 && b.x + b.width > 62 && altitude + 2 < b.height) {
        cleanup();
        gameOver("Tripped!");
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  }
  function jump() {
    if (!last) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else buffered = .1;
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    jump();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== " " && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!e.repeat) jump();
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
