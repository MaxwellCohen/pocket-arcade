import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 480);
  const height = Math.min(740, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  const colors = ["#ff7394", "#75ddff", "#ffcc65", "#a992ff", "#61edbe"];
  type Balloon = { x: number; y: number; r: number; color: string; speed: number };
  const balloons: Balloon[] = [];
  let score = 0, lives = 5, last = 0, frame = 0, elapsed = 0, next = 0;
  let running = false, keyboard = false, lane = 2, previous = -1;
  canvas.style.touchAction = "none";
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, 360, height);
  ctx.clip();
  ctx.textAlign = "center";

  function balloon({ x, y, r, color }: Balloon) {
    ctx.strokeStyle = "#8893b0";
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.bezierCurveTo(x + 12, y + r + 18, x - 10, y + r + 23, x, y + r + 40);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.18, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.lineTo(x - 5, y + r * 1.18 + 6);
    ctx.lineTo(x + 5, y + r * 1.18 + 6);
    ctx.fill();
    ctx.fillStyle = "#ffffff8a";
    ctx.beginPath();
    ctx.ellipse(x - r * .43, y - r * .47, r * .14, r * .29, .55, 0, 2 * Math.PI);
    ctx.fill();
  }

  function draw() {
    ctx.fillStyle = "#101526";
    ctx.fillRect(0, 0, 360, height);
    if (keyboard) {
      ctx.fillStyle = "#212c46";
      ctx.fillRect(lane * 72, 0, 72, height);
    }
    for (const b of balloons) balloon(b);
    ctx.fillStyle = "#0d0f1acc";
    ctx.fillRect(0, 0, 360, 40);
    ctx.font = "22px system-ui";
    ctx.fillStyle = "#ff7796";
    ctx.fillText("♥ ".repeat(lives).trim(), 180, 28);
    if (!running) {
      for (let i = 0; i < 3; i++) {
        balloon({ x: 115 + i * 65, y: height / 2 - (i === 1 ? 115 : 90),
          r: i === 1 ? 21 : 30, color: colors[i], speed: 0 });
      }
      ctx.fillStyle = "#fff";
      ctx.font = "bold 24px system-ui";
      ctx.fillText("Tap to start", 180, height / 2 + 30);
      ctx.font = "16px system-ui";
      ctx.fillText("Pop small balloons for double points", 180, height / 2 + 64);
    }
  }

  function tick(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    elapsed += dt;
    next -= dt;
    if (next <= 0) {
      const column = (previous + 1 + Math.floor(Math.random() * (previous < 0 ? 5 : 4))) % 5;
      previous = column;
      balloons.push({ x: column * 72 + 36, y: height + 33,
        r: Math.random() < .32 ? 21 : 31, color: colors[Math.floor(Math.random() * colors.length)],
        speed: height * (.16 + Math.random() * .1 + Math.min(.15, elapsed * .002)) });
      next = Math.max(.32, 1.05 - elapsed * .012);
    }
    for (let i = balloons.length - 1; i >= 0; i--) {
      const b = balloons[i];
      b.y -= b.speed * dt;
      if (b.y + b.r * 1.18 < 0) {
        balloons.splice(i, 1);
        if (--lives === 0) {
          draw();
          cleanup();
          gameOver("Five balloons escaped");
          return;
        }
      }
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  function pop(target?: Balloon) {
    if (!running) {
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (target) {
      balloons.splice(balloons.indexOf(target), 1);
      score += target.r < 25 ? 2 : 1;
      setScore(score);
    }
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    keyboard = false;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - left) / scale, y = (e.clientY - rect.top - top) / scale;
    pop(balloons.find(b => Math.hypot(b.x - x, (b.y - y) / 1.18) <= b.r + 7));
  }

  function key(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    keyboard = true;
    if (e.key === " ") pop(balloons.find(b => b.x === lane * 72 + 36 && b.y < height));
    else lane = (lane + (e.key === "ArrowLeft" ? 4 : 1)) % 5;
  }

  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  draw();
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  return cleanup;
};

export default start;
