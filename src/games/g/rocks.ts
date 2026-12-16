import type { StartGame } from "../types";

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 600);
  const left = (w - 360 * scale) / 2;
  const top = (h - 600 * scale) / 2;
  c.fillStyle = "#0d0f1a";
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(left, top);
  c.scale(scale, scale);
  c.beginPath();
  c.rect(0, 0, 360, 600);
  c.clip();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const controls = new AbortController();
  let frame = 0;
  let last = performance.now();
  let running = false;

  let x = 180;
  const keys = new Set<string>();
  let drag: PointerEvent | undefined;

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary) return;
    if (e.type === "pointerdown") {
      canvas.setPointerCapture(e.pointerId);
      running = true;
      drag = e;
    }
    if (drag && e.type !== "pointercancel") {
      x += (e.clientX - drag.clientX) / scale;
      y += (e.clientY - drag.clientY) / scale;
      clamp();
      drag = e;
    }
    if (e.type === "pointerup" || e.type === "pointercancel") drag = undefined;
  }

  function key(e: KeyboardEvent) {
    if (!e.code.startsWith("Arrow") && e.code !== "Space") return;
    e.preventDefault();
    if (e.type === "keydown") {
      running = true;
      keys.add(e.code);
    } else keys.delete(e.code);
  }

  function steer(dt: number) {
    x += 280 * dt * (+keys.has("ArrowRight") - +keys.has("ArrowLeft"));
    y += 280 * dt * (+keys.has("ArrowDown") - +keys.has("ArrowUp"));
    clamp();
  }

  function ship(y: number) {
    c.fillStyle = "#65e9ff";
    c.beginPath();
    c.moveTo(x, y - 15);
    c.lineTo(x + 14, y + 12);
    c.lineTo(x, y + 7);
    c.lineTo(x - 14, y + 12);
    c.fill();
    c.fillStyle = "#ffad59";
    c.fillRect(x - 3, y + 9, 6, 7);
  }

  function stars() {
    c.fillStyle = "#434e79";
    for (let i = 1; i <= 64; i++) c.fillRect(i * 137 % 360, (i * i * 31 + i) % 600, 2, 2);
    if (!running) {
      c.fillStyle = "white";
      c.font = "bold 18px system-ui";
      c.fillText("Tap to start · Drag to steer", 180, 360);
    }
  }

  let y = 500;
  let time = 0;
  let score = 0;
  let spawn = 0;
  const rocks: { x: number; y: number; vx: number; vy: number; r: number; angle: number }[] = [];

  function clamp() {
    x = Math.max(15, Math.min(345, x));
    y = Math.max(17, Math.min(583, y));
  }

  function update(dt: number) {
    steer(dt);
    time += dt;
    spawn -= dt;
    const difficulty = Math.min(1, time / 85);
    if (spawn <= 0) {
      const r = 11 + Math.random() * 21;
      rocks.push({
        x: r + Math.random() * (360 - 2 * r), y: -r, r,
        vx: (Math.random() - 0.5) * 100,
        vy: 115 + Math.random() * 65 + difficulty * 155, angle: Math.random() * 6,
      });
      spawn = 0.65 - 0.44 * difficulty;
    }
    for (let i = rocks.length - 1; i >= 0; i--) {
      const a = rocks[i];
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.angle += dt;
      if (a.y > 600 + a.r) rocks.splice(i, 1);
      if (Math.hypot(x - a.x, y - a.y) < a.r + 10) return "Impact!";
    }
    if (Math.floor(time * 10) !== score) setScore(score = Math.floor(time * 10));
  }

  function draw() {
    stars();
    for (const a of rocks) {
      c.save();
      c.translate(a.x, a.y);
      c.rotate(a.angle);
      c.scale(a.r, a.r);
      c.fillStyle = "#bc99a0";
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 ? 1.06 : 0.94;
        c.lineTo(radius * Math.cos(i * Math.PI / 5), radius * Math.sin(i * Math.PI / 5));
      }
      c.fill();
      c.fillStyle = "#795e74";
      c.beginPath();
      c.arc(-0.32, -0.24, 0.28, 0, Math.PI * 2);
      c.moveTo(0.55, 0.34);
      c.arc(0.36, 0.34, 0.19, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    ship(y);
  }

  function stop() {
    if (controls.signal.aborted) return;
    controls.abort();
    cancelAnimationFrame(frame);
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const end = running && update(dt);
    c.fillStyle = "#101426";
    c.fillRect(0, 0, 360, 600);
    draw();
    if (end) {
      stop();
      gameOver(end);
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  const { signal } = controls;
  canvas.addEventListener("pointerdown", pointer, { signal });
  canvas.addEventListener("pointermove", pointer, { signal });
  canvas.addEventListener("pointerup", pointer, { signal });
  canvas.addEventListener("pointercancel", pointer, { signal });
  window.addEventListener("keydown", key, { signal });
  window.addEventListener("keyup", key, { signal });
  tick(last);
  return stop;
};

export default start;
