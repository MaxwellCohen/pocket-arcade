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

  let wave = 1;
  let lives = 3;
  let score = 0;
  let direction = 1;
  let cooldown = 0;
  let fire = 1.2;
  let shield = 0;
  const shots: { x: number; y: number; enemy: boolean }[] = [];
  const aliens: { x: number; y: number; row: number }[] = [];

  function fleet() {
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 7; i++) aliens.push({ x: 48 + i * 44, y: 70 + row * 38, row });
    }
    shots.length = 0;
    fire = 1.2;
  }
  fleet();

  function clamp() {
    x = Math.min(344, Math.max(16, x));
  }

  function update(dt: number) {
    steer(dt);
    cooldown -= dt;
    fire -= dt;
    shield -= dt;
    const speed = 32 + Math.min(65, (wave - 1) * 7) + (28 - aliens.length) * 1.5;
    const dx = dt * direction * speed;
    const descend = aliens.some(a => a.x + dx < 17 || a.x + dx > 343);
    if (descend) direction *= -1;
    for (const a of aliens) {
      if (descend) a.y += 17;
      else a.x += dx;
      if (a.y >= 524) return "Fleet landed!";
    }
    if (cooldown <= 0) {
      shots.push({ x, y: 535, enemy: false });
      cooldown += 0.26;
    }
    if (fire <= 0) {
      const column = aliens[Math.floor(Math.random() * aliens.length)].x;
      const y = Math.max(...aliens.filter(a => a.x === column).map(a => a.y));
      shots.push({ x: column, y: y + 12, enemy: true });
      fire = Math.max(0.46, 1.1 - wave * 0.07) + Math.random() * 0.35;
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.y += dt * (s.enemy ? Math.min(315, 170 + wave * 11) : -420);
      if (s.y < 0 || s.y > 600) shots.splice(i, 1);
      else if (s.enemy) {
        if (Math.abs(s.x - x) < 13 && Math.abs(s.y - 550) < 14) {
          shots.splice(i, 1);
          if (shield <= 0) {
            shield = 1.5;
            if (--lives === 0) return "Ship lost!";
          }
        }
      } else {
        const hit = aliens.findIndex(a => Math.abs(a.x - s.x) < 16 && Math.abs(a.y - s.y) < 14);
        if (hit >= 0) {
          aliens.splice(hit, 1);
          shots.splice(i, 1);
          setScore(score += 10);
        }
      }
    }
    if (!aliens.length) {
      wave++;
      fleet();
    }
  }

  function draw() {
    stars();
    c.font = "bold 16px system-ui";
    c.fillStyle = "#e8edff";
    c.fillText("Wave " + wave, 52, 22);
    c.fillStyle = "#ff8098";
    c.fillText("♥ ".repeat(lives), 310, 22);
    for (const a of aliens) {
      c.fillStyle = ["#ff89aa", "#ffbe67", "#bca1ff", "#64e4ab"][a.row];
      c.beginPath();
      c.roundRect(a.x - 14, a.y - 10, 28, 19, [10, 10, 4, 4]);
      c.fill();
      for (const side of [-1, 1]) {
        c.fillRect(a.x + side * 9 - 2, a.y + 8, 4, 4);
        c.fillRect(a.x + side * 11 - 1, a.y - 12, 2, 8);
      }
      c.fillStyle = "#14172d";
      c.fillRect(a.x - 8, a.y - 3, 5, 6);
      c.fillRect(a.x + 3, a.y - 3, 5, 6);
    }
    for (const s of shots) {
      c.fillStyle = s.enemy ? "#ff6377" : "#a5fcff";
      c.fillRect(s.x - 2, s.y - 6, 4, 12);
    }
    c.globalAlpha = shield > 0 ? 0.55 : 1;
    ship(550);
    c.globalAlpha = 1;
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
