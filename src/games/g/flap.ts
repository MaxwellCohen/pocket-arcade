import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const events = new AbortController();
  const { signal } = events;
  const scale = Math.min(w / 390, h / 620);
  const birdX = 88, radius = 14, width = 62;
  let y = 310, velocity = 0, score = 0, frame = 0, last = 0;
  const gates = [{ x: 390, center: 310, gap: 186, passed: false }];

  function draw() {
    ctx.fillStyle = "#0d0f1a";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate((w - 390 * scale) / 2, (h - 620 * scale) / 2);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, 390, 620);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, 0, 0, 620);
    sky.addColorStop(0, "#121630");
    sky.addColorStop(1, "#28224b");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 390, 620);
    ctx.fillStyle = "#878aad";
    for (let i = 1; i < 42; i++) ctx.fillRect(i * 137 % 390, i * i * 17 % 620, 2, 2);
    for (const gate of gates) {
      const top = gate.center - gate.gap / 2, bottom = top + gate.gap;
      ctx.fillStyle = "#29998f";
      ctx.fillRect(gate.x + 4, 0, width - 8, top);
      ctx.fillRect(gate.x + 4, bottom, width - 8, 620 - bottom);
      ctx.fillStyle = "#69e1c5";
      ctx.fillRect(gate.x, top - 18, width, 18);
      ctx.fillRect(gate.x, bottom, width, 18);
    }
    ctx.fillStyle = "#a29bd8";
    ctx.fillRect(0, 0, 390, 3);
    ctx.fillRect(0, 617, 390, 3);
    if (!last) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 23px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("Tap to start", 195, 226);
    }
    ctx.translate(birdX, y);
    ctx.rotate(velocity * .001);
    function oval(x: number, y: number, rx: number, ry: number, color: string) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    oval(13, 2, 8, 4, "#ff8258");
    oval(0, 0, 15, 14, "#ffdb66");
    oval(-10, velocity < 0 ? 5 : -3, 10, 6, "#ff994e");
    oval(6, -4, 4, 5, "#fff");
    oval(7, -4, 2, 3, "#14142a");
    ctx.restore();
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(.04, (now - last) / 1000));
    last = now;
    velocity = Math.min(440, velocity + 1050 * dt);
    y += velocity * dt;
    let hit = y <= radius + 3 || y >= 617 - radius;
    for (const gate of gates) {
      gate.x -= (145 + Math.min(65, score * 3)) * dt;
      const dx = Math.max(0, gate.x - birdX, birdX - gate.x - width);
      const dy = Math.max(0, gate.gap / 2 - Math.abs(y - gate.center));
      if (Math.hypot(dx, dy) <= radius) hit = true;
      if (!hit && !gate.passed && gate.x + width < birdX - radius) {
        gate.passed = true;
        setScore(++score);
      }
    }
    const tail = gates[gates.length - 1];
    if (tail.x <= 150) {
      const center = Math.max(145, Math.min(475, tail.center + Math.random() * 250 - 125));
      gates.push({ x: tail.x + 240, center, gap: Math.max(145, 186 - score * 2), passed: false });
    }
    if (gates[0].x < -width) gates.shift();
    draw();
    if (hit) {
      cleanup();
      gameOver("Flight over");
    } else frame = requestAnimationFrame(tick);
  }
  function flap(e: Event) {
    e.preventDefault();
    velocity = -335;
    if (!last) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  function cleanup() {
    events.abort();
    cancelAnimationFrame(frame);
  }
  canvas.addEventListener("pointerdown", flap, { signal });
  window.addEventListener("keydown", e => {
    if (!e.repeat && (e.code === "Space" || e.key === "ArrowUp")) flap(e);
  }, { signal });
  draw();
  return cleanup;
};

export default start;
