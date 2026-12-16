import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 480);
  const height = Math.min(740, h / scale);
  const left = (w - scale * 360) / 2, top = (h - scale * height) / 2;
  const platforms = [{ x: 180, y: 0, width: 120, phase: 0, moving: false }];
  let x = 180, y = 0, vy = 620, camera = 0, score = 0, time = 0;
  let running = false, frame = 0, last = 0, direction = 0;
  let pointer: number | null = null;
  const wrap = (n: number) => (n + 360) % 360;
  const screenY = (altitude: number) => height - 65 + camera - altitude;
  const platformX = (p: typeof platforms[number]) =>
    p.x + (p.moving ? 28 * Math.sin(time * 1.9 + p.phase) : 0);
  canvas.style.touchAction = "none";
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, 360, height);
  ctx.clip();
  ctx.textAlign = "center";

  function generate() {
    let p = platforms[platforms.length - 1];
    while (screenY(p.y) > -120) {
      const difficulty = Math.min(1, p.y / 4000);
      const offset = 55 + Math.random() * 55;
      const sign = p.x < 140 ? 1 : p.x > 220 ? -1 : Math.random() < .5 ? -1 : 1;
      p = {
        x: Math.max(70, Math.min(290, p.x + sign * offset)),
        y: p.y + 80 + Math.random() * 25 + difficulty * 16,
        width: 96 - difficulty * 28,
        phase: Math.random() * Math.PI * 2,
        moving: p.y > 300 && !p.moving && Math.random() < .25 + difficulty * .35,
      };
      platforms.push(p);
    }
  }

  function draw() {
    ctx.fillStyle = "#101526";
    ctx.fillRect(0, 0, 360, height);
    ctx.fillStyle = "#3b4967";
    for (let i = 0; i < 42; i++) {
      ctx.fillRect((i * 137) % 360, (i * 73 + camera * .25) % height, 2, 2);
    }
    for (const p of platforms) {
      const px = platformX(p) - p.width / 2, py = screenY(p.y);
      ctx.fillStyle = p.moving ? "#ffb86a" : "#63dec2";
      ctx.beginPath();
      ctx.roundRect(px, py, p.width, 13, 7);
      ctx.fill();
      if (p.moving) {
        ctx.fillStyle = "#593927";
        ctx.font = "bold 14px system-ui";
        ctx.fillText("↔", px + p.width / 2, py + 11);
      }
    }
    ctx.font = "36px system-ui";
    for (const px of [x - 360, x, x + 360]) ctx.fillText("🐸", px, screenY(y) - 4);
    if (!running) {
      ctx.fillStyle = "#0d0f1aee";
      ctx.fillRect(0, height / 2 - 60, 360, 112);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 24px system-ui";
      ctx.fillText("Tap to start", 180, height / 2 - 10);
      ctx.font = "16px system-ui";
      ctx.fillText("Hold left or right to steer", 180, height / 2 + 24);
    }
  }

  function tick(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    time += dt;
    x = wrap(x + direction * dt * 300);
    const previous = y;
    y += vy * dt - 650 * dt * dt;
    vy -= 1300 * dt;
    if (vy < 0) {
      for (const p of platforms) {
        if (previous < p.y || y > p.y) continue;
        const distance = Math.abs(x - platformX(p));
        if (Math.min(distance, 360 - distance) <= p.width / 2 + 12) {
          y = p.y;
          vy = 620;
          break;
        }
      }
    }
    if (Math.floor(y) > score) {
      score = Math.floor(y);
      setScore(score);
    }
    camera = Math.max(camera, y - height * .5 + 65);
    while (platforms.length && screenY(platforms[0].y) > height) platforms.shift();
    generate();
    draw();
    if (screenY(y) > height + 36) {
      cleanup();
      gameOver("Missed the landing!");
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  function begin() {
    if (running) return;
    running = true;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function steer(e: PointerEvent) {
    e.preventDefault();
    if (e.type === "pointerdown" && pointer === null) {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      begin();
    }
    if (e.pointerId !== pointer) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      pointer = null;
      direction = 0;
    } else direction = e.clientX - canvas.getBoundingClientRect().left < w / 2 ? -1 : 1;
  }

  function key(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    if (e.type === "keydown") begin();
    if (e.key !== " ") direction = e.type === "keyup" ? 0 : e.key === "ArrowLeft" ? -1 : 1;
  }

  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, steer);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
  }
  generate();
  draw();
  for (const event of events) canvas.addEventListener(event, steer);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  return cleanup;
};

export default start;
