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

  const cols = 18;
  const rows = 26;
  const body = [243, 242, 241, 240];
  let food = 155;
  let direction = 1;
  const turns: number[] = [];
  let elapsed = 0;
  let anchor: PointerEvent | undefined;

  function turn(next: number) {
    const previous = turns.at(-1) ?? direction;
    if (next === -previous || turns.length >= 2) return;
    running = true;
    if (next !== previous) turns.push(next);
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary) return;
    if (e.type === "pointerdown") {
      canvas.setPointerCapture(e.pointerId);
      anchor = e;
    } else if (anchor && e.type !== "pointercancel") {
      const dx = e.clientX - anchor.clientX;
      const dy = e.clientY - anchor.clientY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 14 * scale) {
        turn(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * cols);
        anchor = e;
      }
      if (e.type === "pointerup") running = true;
    }
    if (e.type === "pointerup" || e.type === "pointercancel") anchor = undefined;
  }

  function key(e: KeyboardEvent) {
    const dirs: Record<string, number> = { ArrowUp: -cols, ArrowDown: cols, ArrowLeft: -1, ArrowRight: 1 };
    if (e.type !== "keydown" || !(e.code in dirs || e.code === "Space")) return;
    e.preventDefault();
    if (!e.repeat) turn(dirs[e.code] ?? direction);
  }

  function update(dt: number) {
    elapsed += dt;
    const delay = Math.max(0.075, 0.18 - (body.length - 4) * 0.004);
    if (elapsed < delay) return;
    elapsed -= delay;
    direction = turns.shift() ?? direction;
    const head = body[0] + direction;
    if (head < 0 || head >= rows * cols || Math.abs(head % cols - body[0] % cols) > 1) return "Hit the wall!";
    if (head !== food) body.pop();
    if (body.includes(head)) return "Ouch!";
    body.unshift(head);
    if (head === food) {
      setScore(body.length - 4);
      if (body.length === rows * cols) return "Board filled!";
      do food = Math.floor(Math.random() * rows * cols);
      while (body.includes(food));
    }
  }

  function draw() {
    c.fillStyle = "#202840";
    for (let i = 0; i < cols * rows; i++) c.fillRect(i % cols * 20, 40 + Math.floor(i / cols) * 20, 19, 19);
    [food, ...body].forEach((cell, i) => {
      const x = cell % cols * 20 + 10;
      const y = Math.floor(cell / cols) * 20 + 50;
      c.fillStyle = ["#ff637d", "#daff81"][i] ?? "#55dfaa";
      c.beginPath();
      c.roundRect(x - 9, y - 9, 18, 18, i ? 6 : 9);
      c.fill();
      if (i === 1) {
        c.fillStyle = "#101426";
        for (const side of [-4, 4]) {
          c.fillRect(x - 2 + (Math.abs(direction) === 1 ? direction * 4 : side),
            y - 2 + (Math.abs(direction) === cols ? Math.sign(direction) * 4 : side), 4, 4);
        }
      }
    });
    c.fillStyle = "#fafaff";
    c.font = "bold 17px system-ui";
    c.fillText(running ? "Swipe to turn" : "Tap to start · Swipe to turn", 180, 580);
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
