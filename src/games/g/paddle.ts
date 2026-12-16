import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 600);
  const left = (w - 360 * scale) / 2;
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.translate(left, (h - 600 * scale) / 2);
  ctx.scale(scale, scale);
  canvas.style.touchAction = "none";
  let player = 180, cpu = 180, points = 0, opponent = 0;
  let x = 180, y = 300, vx = 0, vy = 0, speed = 330;
  let frame = 0, last = 0, delay = 0, pointer = -1;
  const keys = new Set<string>();
  const clamp = (v: number) => Math.max(42, Math.min(318, v));

  function draw() {
    ctx.fillStyle = "#14192c";
    ctx.fillRect(0, 0, 360, 600);
    ctx.fillStyle = "#3b425c";
    for (let i = 4; i < 360; i += 16) ctx.fillRect(i, 299, 8, 2);
    ctx.textAlign = "center";
    ctx.font = "bold 44px system-ui";
    ctx.fillStyle = "#ff946e";
    ctx.fillText(String(opponent), 180, 250);
    ctx.beginPath();
    ctx.roundRect(cpu - 42, 35, 84, 12, 6);
    ctx.fill();
    ctx.fillStyle = "#5de3d5";
    ctx.fillText(String(points), 180, 382);
    ctx.beginPath();
    ctx.roundRect(player - 42, 541, 84, 12, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    if (!last) {
      ctx.font = "bold 20px system-ui";
      ctx.fillText("Tap to start", 180, 440);
      ctx.font = "16px system-ui";
      ctx.fillText("Drag to move · First to 7", 180, 469);
    }
  }
  function serve(direction: number) {
    x = 180;
    y = 300;
    speed = 330;
    vx = (Math.random() < .5 ? -1 : 1) * (90 + Math.random() * 95);
    vy = direction * Math.sqrt(speed * speed - vx * vx);
    delay = .55;
  }
  function begin() {
    if (last) return;
    serve(1);
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    const dt = Math.min(.035, (now - last) / 1000);
    last = now;
    player = clamp(player + (Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"))) * 460 * dt);
    const target = vy < 0 ? x + 17 * Math.sin(now / 530) : 180;
    cpu = clamp(cpu + Math.max(-228 * dt, Math.min(228 * dt, target - cpu)));
    if (delay > 0) delay -= dt;
    else {
      const prev = y;
      x += vx * dt;
      y += vy * dt;
      if (x < 8 || x > 352) {
        x = x < 8 ? 16 - x : 704 - x;
        vx *= -1;
      }
      const down = vy > 0;
      const wall = down ? 533 : 55;
      const offset = x - (down ? player : cpu);
      if ((down ? prev <= wall && y >= wall : prev >= wall && y <= wall) && Math.abs(offset) <= 48) {
        y = 2 * wall - y;
        speed = Math.min(690, speed * 1.055);
        const angle = offset / 48 * 1.02;
        vx = speed * Math.sin(angle);
        vy = (down ? -1 : 1) * speed * Math.cos(angle);
      }
      if (y < -8 || y > 608) {
        if (y < 0) setScore(++points);
        else opponent++;
        if (points === 7 || opponent === 7) {
          draw();
          cleanup();
          gameOver(points === 7 ? "You win!" : "CPU wins");
          return;
        }
        serve(y < 0 ? -1 : 1);
      }
    }
    draw();
    frame = requestAnimationFrame(tick);
  }
  function drag(e: PointerEvent) {
    e.preventDefault();
    if (e.type === "pointerdown") {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      begin();
    }
    if (pointer !== e.pointerId) return;
    if (e.type === "pointerup" || e.type === "pointercancel") pointer = -1;
    else player = clamp((e.clientX - canvas.getBoundingClientRect().left - left) / scale);
  }
  function key(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    if (e.type === "keydown") {
      keys.add(e.key);
      begin();
    } else keys.delete(e.key);
  }
  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, drag);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
  }
  for (const event of events) canvas.addEventListener(event, drag);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  draw();
  return cleanup;
};

export default start;
