import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 480);
  const height = Math.min(740, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  const rim = height - 64;
  const fruits = ["🍎", "🍊", "🍐", "🍓", "🍇"];
  const drops: { x: number; y: number; icon: string }[] = [];
  let x = 180, lives = 3, score = 0, elapsed = 0, next = 0;
  let running = false, frame = 0, last = 0, direction = 0;
  let pointer: number | null = null;
  const clamp = (n: number) => Math.max(40, Math.min(320, n));
  canvas.style.touchAction = "none";
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, 360, height);
  ctx.clip();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  function draw() {
    ctx.fillStyle = "#101526";
    ctx.fillRect(0, 0, 360, height);
    ctx.font = "34px system-ui";
    for (const d of drops) ctx.fillText(d.icon, d.x, d.y);
    ctx.fillStyle = "#ee9052";
    ctx.beginPath();
    ctx.roundRect(x - 37, rim, 74, 32, [3, 3, 15, 15]);
    ctx.fill();
    ctx.fillStyle = "#ffce80";
    ctx.beginPath();
    ctx.roundRect(x - 42, rim - 4, 84, 10, 5);
    ctx.fill();
    for (let i = -2; i <= 2; i++) ctx.fillRect(x + i * 12 - 2, rim + 10, 4, 16);
    ctx.font = "22px system-ui";
    ctx.fillStyle = "#ff7796";
    ctx.fillText("♥ ".repeat(lives).trim(), 180, 26);
    if (!running) {
      ctx.font = "38px system-ui";
      ctx.fillText("🍎   🍊   🍐", 180, height / 2 - 68);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 24px system-ui";
      ctx.fillText("Tap to start", 180, height / 2);
      ctx.font = "16px system-ui";
      ctx.fillText("Drag to catch fruit and avoid bombs", 180, height / 2 + 35);
    }
  }

  function tick(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    elapsed += dt;
    x = clamp(x + direction * 380 * dt);
    next -= dt;
    if (next <= 0) {
      const bomb = elapsed > 4 && Math.random() < .19;
      drops.push({ x: 21 + Math.random() * 318, y: -20,
        icon: bomb ? "💣" : fruits[Math.floor(Math.random() * fruits.length)] });
      next = Math.max(.53, 1.25 - elapsed * .012);
    }
    for (const d of drops) {
      d.y += dt * height * Math.min(.62, .28 + elapsed * .005);
    }
    while (drops.length && drops[0].y >= rim - 12) {
      const d = drops.shift()!;
      const caught = Math.abs(d.x - x) <= 49;
      const bomb = d.icon === "💣";
      if (caught && !bomb) setScore(++score);
      if (!caught && !bomb) lives--;
      if ((caught && bomb) || !lives) {
        draw();
        cleanup();
        gameOver(bomb ? "Caught a bomb!" : "Missed three fruits");
        return;
      }
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  function begin() {
    if (running) return;
    running = true;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function drag(e: PointerEvent) {
    e.preventDefault();
    if (e.type === "pointerdown" && pointer === null) {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      begin();
    }
    if (pointer !== e.pointerId) return;
    if (e.type === "pointerup" || e.type === "pointercancel") pointer = null;
    else x = clamp((e.clientX - canvas.getBoundingClientRect().left - left) / scale);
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
    for (const event of events) canvas.removeEventListener(event, drag);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
  }
  draw();
  for (const event of events) canvas.addEventListener(event, drag);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  return cleanup;
};

export default start;
