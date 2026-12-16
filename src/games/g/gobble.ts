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

  const sparks: { x: number; y: number; dx: number; dy: number; life: number; color: string }[] = [];
  const notices: { x: number; y: number; text: string; color: string; life: number }[] = [];
  let time = 0;
  let shake = 0;
  let flash = 0;
  let banner = 0;
  let end = "";
  let outro = 0;
  let score = 0;

  function gradient(y: number, height: number, a: string, b: string) {
    const fill = c.createLinearGradient(0, y, 0, y + height);
    fill.addColorStop(0, a);
    fill.addColorStop(1, b);
    return fill;
  }

  function disc(x: number, y: number, r: number, color: string | CanvasGradient) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  function box(x: number, y: number, width: number, height: number, r: number, fill: string | CanvasGradient) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fill();
  }

  function label(text: string, x: number, y: number, size: number, color: string | CanvasGradient = "#f5faff") {
    c.fillStyle = color;
    c.font = "900 " + size + "px system-ui";
    c.fillText(text, x, y);
  }

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count && sparks.length < 180; i++) {
      const a = Math.random() * 6.28;
      const v = 40 + Math.random() * 155;
      sparks.push({ x, y, color, dx: Math.cos(a) * v, dy: Math.sin(a) * v, life: 0.2 + Math.random() * 0.42 });
    }
  }

  function award(x: number, y: number, points: number, color: string, tag = "") {
    if (points) setScore(score += points);
    const text = tag + (points ? " +" + points : "");
    notices.push({ x: Math.max(55, Math.min(305, x)), y: Math.max(86, y), text, color, life: 0.8 });
  }

  function impact(strength: number) {
    shake = strength;
    flash = strength * 0.032;
  }

  function effects(dt: number) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.dx * dt;
      p.y += p.dy * dt;
      p.dy += 180 * dt;
      p.life -= dt;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      c.globalAlpha = Math.min(1, p.life * 4);
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 3 + p.life * 5, 3);
    }
    for (let i = notices.length - 1; i >= 0; i--) {
      const n = notices[i];
      n.life -= dt;
      if (n.life <= 0) { notices.splice(i, 1); continue; }
      n.y -= dt * 52;
      c.globalAlpha = Math.min(1, n.life * 4);
      label(n.text, n.x, n.y + 2, 15, "#090b1b");
      label(n.text, n.x, n.y, 15, n.color);
    }
    c.globalAlpha = 1;
    if (flash > 0) {
      c.globalAlpha = flash;
      c.fillStyle = "white";
      c.fillRect(0, 0, 360, 600);
      c.globalAlpha = 1;
    }
    shake = Math.max(0, shake - dt * 32);
    flash = Math.max(0, flash - dt * 1.5);
  }

  const cols = 18;
  const rows = 26;
  const body = [191, 190, 189, 188, 187, 186, 185];
  const turns: number[] = [];
  const obstacles = new Set<number>();
  let food = 103;
  let bonus = -1;
  let golden = false;
  let expiry = 0;
  let slow = 0;
  let eaten = 0;
  let level = 1;
  let combo = 0;
  let chain = 0;
  let chew = 0;
  let direction = 1;
  let progress = 0;
  let anchor: PointerEvent | undefined;
  const tiles = gradient(40, 520, "#152d3c", "#151731");
  const scales = Array.from({ length: 24 }, (_, i) => "hsl(" + (82 + 5 * i) + " 85% 62%)");
  const berry = gradient(-9, 18, "#ffb5ac", "#fb3268");
  const coin = gradient(-9, 18, "#fffcaa", "#ff9b1a");

  function turn(next: number) {
    if (!running) {
      running = true;
      banner = 1;
      if (next !== -direction) direction = next;
      return;
    }
    const previous = turns.at(-1) ?? direction;
    if (next !== previous && next !== -previous && turns.length < 2) turns.push(next);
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
      if (!running && e.type === "pointerup") turn(direction);
    }
    if (e.type === "pointerup" || e.type === "pointercancel") anchor = undefined;
  }

  function key(e: KeyboardEvent) {
    const dirs: Record<string, number> = { ArrowUp: -cols, ArrowDown: cols, ArrowLeft: -1, ArrowRight: 1 };
    if (e.type !== "keydown" || !(e.code in dirs || e.code === "Space")) return;
    e.preventDefault();
    if (!e.repeat) turn(dirs[e.code] ?? direction);
  }

  function cx(cell: number) { return cell % cols * 20 + 10; }
  function cy(cell: number) { return Math.floor(cell / cols) * 20 + 50; }

  function ahead() {
    const head = body[0];
    if (Math.abs(direction) === 1) return head - head % cols + (head % cols + cols + direction) % cols;
    return (head + direction + cols * rows) % (cols * rows);
  }

  function vacant(wall = false) {
    const occupied = new Set([...body, ...obstacles, food, bonus]);
    let cell = -1;
    let count = 0;
    for (let i = 0; i < cols * rows; i++) {
      if (occupied.has(i)) continue;
      if (wall) {
        const dx = Math.abs(cx(i) - cx(body[0]));
        const dy = Math.abs(cy(i) - cy(body[0]));
        if (Math.min(dx, 360 - dx) + Math.min(dy, 520 - dy) < 120) continue;
        if (i % cols < 2 || i % cols >= cols - 2 || i < 36 || i >= cols * (rows - 2)) continue;
        if (obstacles.has(i - 1) || obstacles.has(i + 1) || obstacles.has(i - cols) || obstacles.has(i + cols)) continue;
      }
      if (Math.random() * ++count < 1) cell = i;
    }
    return cell;
  }

  function update(dt: number) {
    chain -= dt;
    chew -= dt;
    slow -= dt;
    if (bonus >= 0 && (expiry -= dt) <= 0) bonus = -1;
    const delay = Math.max(0.082, 0.176 - (level - 1) * 0.012) * (slow > 0 ? 1.55 : 1);
    progress += dt / delay;
    if (progress < 1) return;
    progress -= 1;
    const head = ahead();
    const grow = head === food;
    const hit = body.indexOf(head);
    if (obstacles.has(head) || (hit !== -1 && (grow || hit !== body.length - 1))) {
      progress = 1;
      return obstacles.has(head) ? "Hit a block!" : "Tail bite!";
    }
    if (!grow) body.pop();
    body.unshift(head);
    direction = turns.shift() ?? direction;
    if (head === bonus) {
      bonus = -1;
      const tint = golden ? "#ffdb5d" : "#8afaff";
      burst(cx(head), cy(head), tint, 35);
      if (!golden) slow = 6;
      award(cx(head), cy(head), golden ? 100 : 20, tint, golden ? "Gold!" : "Slow");
      impact(4);
      chew = 0.22;
    }
    if (!grow) return;
    combo = chain > 0 ? Math.min(combo + 1, 5) : 1;
    chain = 3.4;
    chew = 0.22;
    burst(cx(head), cy(head), "#ff7290", 18);
    award(cx(head), cy(head), 10 * combo, "#e7ff8f");
    food = -1;
    eaten++;
    if (eaten % 5 === 0) {
      level++;
      banner = 1.1;
      impact(4);
      for (let i = 0; i < 2 && obstacles.size < 28; i++) {
        const wall = vacant(true);
        if (wall >= 0) {
          obstacles.add(wall);
          burst(cx(wall), cy(wall), "#ab90ff", 10);
        }
      }
    }
    food = vacant();
    if (food < 0 && bonus >= 0) { food = bonus; bonus = -1; }
    if (food < 0) return "Board filled!";
    if (eaten % 3 === 0 && bonus < 0) {
      golden = eaten % 6 !== 0;
      expiry = 5;
      bonus = vacant();
    }
  }

  function fruit(cell: number, special: boolean) {
    c.save();
    c.translate(cx(cell), cy(cell));
    const pulse = 1 + Math.sin(time * 6) * 0.09;
    c.scale(pulse, pulse);
    c.shadowColor = special ? golden ? "#ffce5c" : "#70edff" : "#ff5577";
    c.shadowBlur = 12;
    disc(0, 0, 8, special ? golden ? coin : "#70edff" : berry);
    c.shadowBlur = 0;
    if (special) {
      label(golden ? "★" : "Ⅱ", 0, 0, 11, "#25233c");
      c.strokeStyle = "white";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, 0, 10, -Math.PI / 2, Math.PI * (expiry * 0.4 - 0.5));
      c.stroke();
    } else {
      disc(-3, -2, 2, "#fff");
      c.rotate(-0.55);
      box(1, -10, 8, 4, 2, "#93ff9e");
    }
    c.restore();
  }

  function segment(i: number, x: number, y: number) {
    const radius = i === 0 ? 11 + Math.max(0, chew) * 15 : Math.min(10, 6.5 + (body.length - i) * 0.95);
    const tint = scales[Math.round(i / (body.length - 1) * (scales.length - 1))];
    c.globalAlpha = 0.15;
    disc(x, y, radius + 3, tint);
    c.globalAlpha = 1;
    disc(x, y, radius, tint);
    if (i) {
      disc(x - 2, y - 3, 2.6, "#ffffff5e");
      return;
    }
    const look = Math.atan2(cy(food) - y, cx(food) - x);
    const horizontal = Math.abs(direction) === 1;
    for (let side = -1; side <= 1; side += 2) {
      const ex = x + (horizontal ? direction * 3 : side * 4.4);
      const ey = y + (horizontal ? side * 4.4 : Math.sign(direction) * 3);
      disc(ex, ey, 4.2, "white");
      disc(ex + Math.cos(look) * 1.3, ey + Math.sin(look) * 1.3, 2.5, "#11233b");
    }
  }

  function draw() {
    c.save();
    c.beginPath();
    c.rect(0, 40, 360, 520);
    c.clip();
    c.fillStyle = tiles;
    c.fillRect(0, 40, 360, 520);
    c.fillStyle = "#a0d9f22b";
    for (let i = 0; i < cols * rows; i++) c.fillRect(cx(i) - 1, cy(i) - 1, 2, 2);
    c.fillStyle = "#57fbee0b";
    c.fillRect(0, (time * 38) % 620 - 50, 360, 42);
    for (const cell of obstacles) {
      box(cx(cell) - 9, cy(cell) - 9, 18, 18, 4, "#9477d9");
      box(cx(cell) - 7, cy(cell) - 6, 14, 13, 3, "#473371");
    }
    if (food >= 0) fruit(food, false);
    if (bonus >= 0) fruit(bonus, true);
    for (let i = body.length - 1; i >= 0; i--) {
      if (end && i < outro * 32) continue;
      const cell = body[i];
      const next = i ? body[i - 1] : ahead();
      let dx = cx(next) - cx(cell);
      let dy = cy(next) - cy(cell);
      if (Math.abs(dx) > 20) dx -= Math.sign(dx) * 360;
      if (Math.abs(dy) > 20) dy -= Math.sign(dy) * 520;
      const x = cx(cell) + dx * progress;
      const y = cy(cell) + dy * progress + (running ? 0 : 3 * Math.sin(time * 4 - i * 0.8));
      segment(i, x, y);
      if (x < 12 || x > 348) segment(i, x < 12 ? x + 360 : x - 360, y);
      if (y < 52 || y > 548) segment(i, x, y < 52 ? y + 520 : y - 520);
    }
    c.restore();
    if (!banner) label("Level " + level, 46, 20, 15);
    if (!banner && chain > 0) {
      label("×" + combo, 180, 16, 16, "#d8ff73");
      box(147, 29, 66 * chain / 3.4, 3, 2, "#d8ff73");
    }
    label(eaten % 5 + " / 5", 314, 20, 15, "#ff9fae");
    if (slow > 0) label("Slow  ·  " + Math.ceil(slow) + "s", 180, 580, 15, "#7afaff");
    else label("Cross an edge to wrap around", 180, 580, 13, "#aebed7");
  }

  const sky = gradient(0, 600, "#132335", "#0d0f1a");
  const ink = gradient(-22, 46, "#ffffff", "#d1ff70");

  function overlay() {
    if (end) return;
    if (!running) {
      c.save();
      c.translate(180, 330 + Math.sin(time * 2.4) * 4);
      c.shadowColor = "#d1ff70";
      c.shadowBlur = 13;
      label("NOODLE NOMS", 0, 0, 34, ink);
      c.shadowBlur = 0;
      label("Swipe to turn  ·  Eat five to level up", 0, 35, 14, "#cad5ee");
      c.globalAlpha = 0.84 + Math.sin(time * 4) * 0.16;
      box(-77, 58, 154, 38, 19, "#d1ff70");
      label("Tap to start", 0, 77, 17, "#10152c");
      c.restore();
    } else if (banner > 0) {
      c.globalAlpha = Math.min(1, banner * 3);
      box(90, 0, 180, 39, 19, "#132335");
      label("Level " + level, 180, 18 + banner * 3, 20, "#d1ff70");
      c.globalAlpha = 1;
    }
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
    time += dt;
    banner = Math.max(0, banner - dt);
    if (end) outro += dt;
    else if (running) {
      end = update(dt) ?? "";
      if (end) {
        impact(9);
        burst(cx(ahead()), cy(ahead()), "#bcff63", 60);
        burst(cx(body[0]), cy(body[0]), "#58f4cf", 36);
      }
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, 360, 600);
    c.fillStyle = "#55d9ad66";
    c.fillRect(0, 39, 360, 2);
    c.fillRect(0, 559, 360, 2);
    c.save();
    if (shake) c.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    draw();
    c.restore();
    effects(dt);
    overlay();
    if (outro >= 0.85) {
      stop();
      gameOver(end);
    } else frame = requestAnimationFrame(tick);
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
