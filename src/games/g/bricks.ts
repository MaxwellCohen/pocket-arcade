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

  let paddle = 180;
  let x = 180;
  let y = 533;
  let vx = 0;
  let vy = 0;
  let lives = 3;
  let score = 0;
  let level = 1;
  let launched = false;
  let heldLeft = false;
  let heldRight = false;
  const colors = ["#ff6887", "#ff9662", "#ffdb74", "#63e7af", "#58c9ff", "#a693ff"];
  const bricks: { x: number; y: number; color: string }[] = [];

  function rack() {
    colors.forEach((color, row) => {
      for (let i = 0; i < 8; i++) bricks.push({ x: 26 + i * 44, y: 70 + row * 25, color });
    });
  }
  rack();

  function move(position: number) {
    paddle = Math.min(315, Math.max(45, position));
    if (!launched) x = paddle;
  }

  function bounce(angle: number) {
    const speed = Math.min(520, 300 + (level - 1) * 32);
    vx = speed * Math.sin(angle);
    vy = -speed * Math.cos(angle);
  }

  function launch() {
    if (launched) return;
    running = launched = true;
    bounce(paddle > 180 ? -0.35 : 0.35);
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || e.type === "pointercancel") return;
    if (e.type === "pointerdown") canvas.setPointerCapture(e.pointerId);
    if (e.type === "pointermove" && !e.buttons) return;
    move((e.offsetX - left) / scale);
    if (e.type === "pointerdown") launch();
  }

  function key(e: KeyboardEvent) {
    const down = e.type === "keydown";
    if (e.code === "ArrowLeft") heldLeft = down;
    else if (e.code === "ArrowRight") heldRight = down;
    else if (e.code === "Space") {
      if (down && !e.repeat) launch();
    } else return;
    e.preventDefault();
    running = true;
  }

  function update(dt: number) {
    move(paddle + (+heldRight - +heldLeft) * dt * 360);
    if (!launched) return;
    const steps = Math.ceil(dt * 140);
    for (let step = 0; step < steps; step++) {
      const oldY = y;
      x += vx * dt / steps;
      y += vy * dt / steps;
      if (x < 7 || x > 353) {
        x = Math.min(353, Math.max(7, x));
        vx *= -1;
      }
      if (y < 7) {
        y = 7;
        vy = Math.abs(vy);
      }
      if (vy > 0 && oldY <= 533 && y >= 533 && Math.abs(x - paddle) <= 50) {
        y = 533;
        bounce((x - paddle) / 50 * 1.12);
      }
      if (y > 607) {
        if (--lives === 0) return "Out of lives!";
        launched = false;
        x = paddle;
        y = 533;
        return;
      }
      const hit = bricks.findIndex(b => Math.abs(x - b.x) < 27 && Math.abs(y - b.y) < 17);
      if (hit < 0) continue;
      const [brick] = bricks.splice(hit, 1);
      if (Math.abs(oldY - brick.y) >= 17) vy *= -1;
      else vx *= -1;
      setScore(score += 10);
      if (!bricks.length) {
        level++;
        rack();
        launched = false;
        x = paddle;
        y = 533;
        return;
      }
    }
  }

  function draw() {
    c.font = "bold 16px system-ui";
    c.fillStyle = "#ff8098";
    c.fillText("♥ ".repeat(lives), 310, 23);
    c.fillStyle = "#edf0ff";
    c.fillText("Level " + level, 50, 23);
    if (!launched) {
      c.font = "bold 18px system-ui";
      c.fillText(running ? "Tap to launch" : "Tap to start · Drag to move", 180, 360);
    }
    for (const b of bricks) {
      c.fillStyle = b.color;
      c.beginPath();
      c.roundRect(b.x - 20, b.y - 10, 40, 20, 4);
      c.fill();
    }
    c.fillStyle = "#6ce5ff";
    c.beginPath();
    c.roundRect(paddle - 45, 540, 90, 13, 7);
    c.fill();
    c.fillStyle = "white";
    c.beginPath();
    c.arc(x, y, 7, 0, 2 * Math.PI);
    c.fill();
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
