import { C, Combo, Fx, accent, backdrop, ball, block, fruit, glow, hsl, hud, powerOrb, powerRow, reducedMotion, text } from "../kit";
import type { ActivePower } from "../kit";
import type { GameMeta, StartGame } from "../types";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Edges wrap around. Walls pile up as you level." },
    { id: "walls", name: "Walls", desc: "No wrapping: the edges are deadly." },
    { id: "time", name: "Time Attack", desc: "Eat as much as you can before the clock runs out." },
  ],
  howTo: ["Swipe to turn the noodle.", "Eat berries to grow and level up. Orbs give power-ups.", "Chase down the golden mouse for +100."],
  keys: ["Arrow keys to turn", "Drag mouse to swipe"],
};

const CFG = {
  easy: { delay: 0.168, minDelay: 0.11, walls: 1, maxWalls: 12, bonus: 0.6, expiry: 14, time: 110 },
  normal: { delay: 0.18, minDelay: 0.1, walls: 4, maxWalls: 40, bonus: 1.1, expiry: 7, time: 52 },
  hard: { delay: 0.12, minDelay: 0.1, walls: 6, maxWalls: 60, bonus: 1.7, expiry: 4.5, time: 28 },
};

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, haptic, isPaused, random, skin }) => {
  const cfg = CFG[difficulty];
  // board is 360x520 at world y 40..560; sits under the shared HUD + power row
  const HUD_BOTTOM = 90;
  const scale = Math.min(w / 360, (h - HUD_BOTTOM - 28) / 520);
  const left = (w - 360 * scale) / 2;
  const top = HUD_BOTTOM + (h - HUD_BOTTOM - 28 - 520 * scale) / 2 - 40 * scale;
  const controls = new AbortController();
  const fx = new Fx();
  const cb = new Combo(3.4, 8, 5);
  const reduced = reducedMotion();
  let frame = 0;
  let last = performance.now();
  const buzzRank = { tap: 0, hit: 1, big: 2 };
  let lastBuzz = 0, lastBuzzRank = 0;
  function buzz(kind: "tap" | "hit" | "big") {
    const t = performance.now();
    if (t - lastBuzz < 100 && buzzRank[kind] <= lastBuzzRank) return;
    lastBuzz = t;
    lastBuzzRank = buzzRank[kind];
    haptic(kind);
  }
  let ready = 1.1;
  let went = false;

  function power(name: string, icon: string, color: string, duration = 0) {
    return { name, icon, color, duration, left: 0 };
  }

  let time = 0;
  let spark = -1;
  let timeLeft = cfg.time;
  let end = "";
  let outro = 0;
  let score = 0;

  function disc(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  function box(x: number, y: number, width: number, height: number, r: number, fill: string) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fill();
  }

  const mult = () => 1 + Math.min(4, Math.floor(cb.count / 3));

  function award(x: number, y: number, points: number, color: string) {
    if (cb.fever > 0) points *= 2;
    if (points) setScore(score += points);
    if (points) buzz("tap");
    fx.popup(Math.max(55, Math.min(305, x)), Math.max(86, y), "+" + points, color);
  }

  function impact(strength: number, color = "#fff") {
    buzz(strength >= 9 ? "big" : strength >= 6 ? "hit" : "tap");
    fx.shake(strength);
    if (strength >= 4) {
      fx.flash(color);
      fx.hitStop(strength >= 7 ? 0.075 : 0.05);
    }
    if (strength >= 7) {
      fx.slowMo(0.32);
      fx.punch(0.03);
    }
  }

  function activate(item: typeof ghost, x: number, y: number) {
    item.left = item.duration;
    fx.pickup(x, y, item.name, item.color);
    impact(4, item.color);
  }

  function comboHit(x: number, y: number) {
    if (cb.hit()) {
      fx.pickup(x, y, "Fever", "#ffbb42");
      impact(7, "#ffbb42");
    }
  }

  const cols = 18;
  const rows = 26;
  const body = [191, 190, 189, 188, 187, 186, 185];
  const turns: number[] = [];
  const obstacles = new Set<number>();
  let food = 103;
  let bonus = -1;
  // The golden mouse moves one cell for every two of the noodle's; mouseFrom is where it is coming from.
  let mouse = -1, mouseFrom = -1, mouseBeat = 0, mouseLeft = 0, nextMouse = 9;
  const ghost = power("Ghost", "◎", "#cab2ff", 5);
  const magnet = power("Magnet", "∩", "#ff89ba", 8);
  const double = power("Double", "×2", "#acff64", 8);
  const shrink = power("Shrink", "−", "#ffa777");
  const frenzy = power("Frenzy", "✹", "#ffec69", 5);
  const slow = power("Slow", "Ⅱ", "#8afaff", 6);
  const gold = power("Gold", "★", "#ffca49");
  const powers = [ghost, magnet, double, shrink, frenzy, slow, gold];
  const rainbow = Array.from({ length: 36 }, (_, i) => hsl(i * 10, 90, 66));
  const rain = new Set<number>();
  let reward = powers[Math.floor(random() * 5)];
  let nextBonus = 6 * cfg.bonus;
  let rainDelay = 0;
  let growth = 0;
  let driftX = 0;
  let driftY = 0;
  let powered = false;
  let expiry = 0;
  let eaten = 0;
  let level = 1;
  let chew = 0;
  let direction = 1;
  let progress = 0;
  let anchor: { x: number; y: number } | undefined;
  const edge = accent(c, theme, 0, 360);
  const scales = skin === 1
    ? Array.from({ length: 24 }, (_, i) => hsl(206 + i * 2, 16, 66 + (i % 5)))
    : skin === 2
      ? Array.from({ length: 24 }, (_, i) => hsl(36 + i, 82, 52 + (i % 4) * 2))
      : Array.from({ length: 24 }, (_, i) => hsl(110 + 4 * i, 80, 60));


  function turn(next: number) {
    if (ready > 0) {
      if (next !== -direction) direction = next;
      return;
    }
    const previous = turns.at(-1) ?? direction;
    if (next !== previous && next !== -previous && turns.length < 2) turns.push(next);
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      if (e.type === "pointerup" || e.type === "pointercancel") anchor = undefined;
      return;
    }
    if (!e.isPrimary) return;
    if (e.type === "pointerdown") {
      canvas.setPointerCapture(e.pointerId);
      anchor = { x: e.offsetX, y: e.offsetY };
    } else if (anchor && e.type !== "pointercancel") {
      const dx = e.offsetX - anchor.x;
      const dy = e.offsetY - anchor.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 14 * scale) {
        turn(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * cols);
        anchor = { x: e.offsetX, y: e.offsetY };
      }
    }
    if (e.type === "pointerup" || e.type === "pointercancel") anchor = undefined;
  }

  function key(e: KeyboardEvent) {
    if (isPaused() && e.type === "keydown") return;
    const dirs: Record<string, number> = { ArrowUp: -cols, ArrowDown: cols, ArrowLeft: -1, ArrowRight: 1 };
    if (e.type !== "keydown" || !(e.code in dirs || e.code === "Space")) return;
    e.preventDefault();
    if (!e.repeat) turn(dirs[e.code] ?? direction);
  }

  function cx(cell: number) { return cell % cols * 20 + 10; }
  function cy(cell: number) { return Math.floor(cell / cols) * 20 + 50; }

  /** Walls mode: would the next step leave the board? */
  function wallAhead() {
    if (mode !== "walls") return false;
    const head = body[0];
    if (Math.abs(direction) === 1) return head % cols + direction < 0 || head % cols + direction >= cols;
    return head + direction < 0 || head + direction >= cols * rows;
  }

  function ahead() {
    const head = body[0];
    if (wallAhead()) return head;
    if (Math.abs(direction) === 1) return head - head % cols + (head % cols + cols + direction) % cols;
    return (head + direction + cols * rows) % (cols * rows);
  }

  function vacant(wall = false) {
    const occupied = new Set([...body, ...obstacles, ...rain, food, bonus, mouse]);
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
      if (random() * ++count < 1) cell = i;
    }
    return cell;
  }

  function attract() {
    driftX = driftY = 0;
    if (!magnet.left) return;
    const dx = cx(body[0]) - cx(food);
    const dy = cy(body[0]) - cy(food);
    const distance = Math.abs(dx) + Math.abs(dy);
    if (distance <= 20 || distance > 200) return;
    const dest = food + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * cols);
    if (body.includes(dest) || obstacles.has(dest) || dest === bonus || rain.has(dest)) return;
    driftX = cx(food) - cx(dest);
    driftY = cy(food) - cy(dest);
    food = dest;
  }

  /** One noodle step for the mouse: it runs away from the head, a little clumsily. */
  function scurry() {
    if (mouse < 0 || (mouseBeat = 1 - mouseBeat)) return;
    mouseFrom = mouse;
    const head = body[0], col = mouse % cols;
    let best = -Infinity;
    for (const step of [-1, 1, -cols, cols]) {
      const to = mouseFrom + step;
      if (to < 0 || to >= cols * rows || (step === -1 && !col) || (step === 1 && col === cols - 1)) continue;
      if (body.includes(to) || obstacles.has(to) || rain.has(to) || to === food || to === bonus) continue;
      const away = (Math.abs(cx(to) - cx(head)) + Math.abs(cy(to) - cy(head))) / 20 + random() * 5;
      if (away > best) { best = away; mouse = to; }
    }
  }

  function update(dt: number) {
    chew -= dt;
    nextBonus -= dt;
    if (mode === "time" && (timeLeft -= dt) <= 0) return "Time’s up!";
    if (!frenzy.left) rain.clear();
    else if ((rainDelay -= dt) <= 0 && rain.size < 16) {
      const cell = vacant();
      if (cell >= 0) {
        rain.add(cell);
        fx.ring(cx(cell), cy(cell), frenzy.color, 16);
      }
      rainDelay = 0.22;
    }
    if (bonus < 0 && nextBonus <= 0) {
      expiry = cfg.expiry;
      bonus = vacant();
      nextBonus = (15 + random() * 5) * cfg.bonus;
    }
    if (bonus >= 0 && (expiry -= dt) <= 0) {
      bonus = -1;
      reward = powers[(powers.indexOf(reward) + 1) % powers.length];
    }
    if (mouse >= 0) {
      if ((mouseLeft -= dt) <= 0) {
        fx.burst(cx(mouse), cy(mouse), "#ffd84d", 8, 90);
        mouse = -1;
      }
    } else if ((nextMouse -= dt) <= 0) {
      mouse = mouseFrom = vacant();
      mouseBeat = 0;
      mouseLeft = 11;
      nextMouse = 14 + random() * 6;
      if (mouse >= 0) fx.pickup(cx(mouse), cy(mouse), "Golden mouse", "#ffd84d");
    }
    const delay = Math.max(cfg.minDelay, cfg.delay - (level - 1) * 0.012) * (slow.left ? 1.55 : 1);
    progress += dt / delay;
    if (progress < 1) return;
    progress -= 1;
    if (wallAhead()) {
      progress = 1;
      return "Hit the wall!";
    }
    const head = ahead();
    const grow = head === food || rain.has(head);
    const hit = body.indexOf(head);
    if (!ghost.left && (obstacles.has(head) || (hit !== -1 && (grow || growth || hit !== body.length - 1)))) {
      progress = 1;
      return obstacles.has(head) ? "Hit a block!" : "Tail bite!";
    }
    const portions = double.left ? 2 : 1;
    if (grow) growth += portions;
    if (growth > 0) growth--;
    else body.pop();
    body.unshift(head);
    direction = turns.shift() ?? direction;
    if (head === mouse) {
      mouse = -1;
      chew = 0.3;
      comboHit(cx(head), cy(head));
      award(cx(head), cy(head) - 14, 100, "#ffd84d");
      fx.burst(cx(head), cy(head), "#ffd84d", 26, 190);
      impact(6, "#ffd84d");
    } else scurry();
    if (head === bonus) {
      bonus = -1;
      activate(reward, cx(head), cy(head));
      if (reward === shrink) {
        body.length = Math.max(2, Math.ceil(body.length / 2));
        growth = 0;
      }
      award(cx(head), cy(head), reward === shrink ? 150 : reward === gold ? 100 : 20, reward.color);
      reward = powers[(powers.indexOf(reward) + 1) % powers.length];
      chew = 0.22;
    }
    if (!grow) { attract(); return; }
    comboHit(cx(head), cy(head));
    chew = 0.22;
    fx.burst(cx(head), cy(head), "#ff7290", 18, 150);
    fx.ring(cx(head), cy(head), "#ffcd76", 26);
    award(cx(head), cy(head), 10 * mult() * portions, "#e7ff8f");
    if (head === food) food = -1;
    else rain.delete(head);
    eaten += portions;
    if (eaten % 5 < portions) {
      level++;
      fx.banner("LEVEL " + level, theme.a);
      impact(4);
      if (mode !== "walls") {
        for (let i = 0; i < cfg.walls && obstacles.size < cfg.maxWalls; i++) {
          const wall = vacant(true);
          if (wall >= 0) {
            obstacles.add(wall);
            fx.burst(cx(wall), cy(wall), "#ab90ff", 10, 150);
          }
        }
      }
    }
    driftX = driftY = 0;
    if (food < 0) food = vacant();
    if (food < 0 && rain.size) {
      food = rain.values().next().value!;
      rain.delete(food);
    }
    if (food < 0 && mouse >= 0) { food = mouse; mouse = -1; }
    if (food < 0 && bonus >= 0) { food = bonus; bonus = -1; }
    if (food < 0) return "Board filled!";
    if (eaten % 3 < portions && bonus < 0) {
      expiry = cfg.expiry;
      bonus = vacant();
      nextBonus = 16 * cfg.bonus;
    }
  }

  function morsel(cell: number, special: boolean) {
    c.save();
    const drift = cell === food ? 1 - progress : 0;
    c.translate(cx(cell) + driftX * drift, cy(cell) + driftY * drift);
    if (special) {
      c.scale(0.8, 0.8);
      powerOrb(c, 0, 0, 13, reward.icon, reward.color, time);
      c.strokeStyle = "white";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, 0, 18, -Math.PI / 2, Math.PI * (expiry * 2 / cfg.expiry - 0.5));
      c.stroke();
    } else {
      const pulse = 1 + Math.sin(time * 6) * 0.09;
      c.scale(pulse, pulse);
      glow(c, 0, 0, 18, "#ff5577", 0.5);
      fruit(c, 0, 0, 0, 10);
    }
    c.restore();
  }

  function drawMouse() {
    // Blink during the last seconds.
    if (mouse < 0 || (mouseLeft < 2.5 && Math.sin(time * 22) > 0.3)) return;
    const k = (mouseBeat + Math.min(1, progress)) / 2, dx = cx(mouse) - cx(mouseFrom), dy = cy(mouse) - cy(mouseFrom);
    const turned = dx || dy ? Math.atan2(dy, dx) : 0, run = Math.sin(time * 24);
    c.save();
    c.translate(cx(mouseFrom) + dx * k, cy(mouseFrom) + dy * k);
    glow(c, 0, 0, 22, "#ffd84d", 0.6);
    c.rotate(turned);
    c.strokeStyle = "#ffb0c8";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-7, 0);
    c.quadraticCurveTo(-12, run * 5, -17, -run * 3);
    c.stroke();
    ball(c, 0, 0, 9, "#ffd84d", 6.5);
    for (const side of [-1, 1]) {
      disc(2.5, side * 5.5, 3.4, "#e0a020");
      disc(2.5, side * 5.5, 1.9, "#ffb0c8");
      disc(6, side * 2.4, 1.2, "#11233b");
    }
    disc(9.2, 0, 1.6, "#ff7ac8");
    c.restore();
  }

  function segment(i: number, x: number, y: number) {
    const radius = i === 0 ? 11 + Math.max(0, chew) * 15 : Math.min(10, 6.5 + (body.length - i) * 0.95);
    const tint = powered ? rainbow[(i * 2 + Math.floor(time * 14)) % rainbow.length] : scales[Math.round(i / (body.length - 1) * (scales.length - 1))];
    c.globalAlpha = ghost.left ? (i ? 0.38 : 0.68) : 1;
    ball(c, x, y, radius, tint);
    c.globalAlpha = 1;
    if (!i && skin === 2) {
      const mark = time * 8 | 0;
      if (mark !== spark) { spark = mark; fx.burst(x, y, "#fff6c8", 3, 36); }
    }
    if (!i && magnet.left) {
      c.beginPath();
      c.arc(x, y, 16 + Math.sin(time * 8) * 2, 0, 6.29);
      c.strokeStyle = magnet.color;
      c.lineWidth = 2;
      c.stroke();
    }
    if (!i && double.left) disc(x, y - 9, 3, double.color);
    if (i) return;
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
    c.fillStyle = "#0c0f29e6";
    c.fillRect(0, 40, 360, 520);
    powered = powers.some(item => item.left > 0);
    if (slow.left) box(0, 40, 360, 520, 0, "#69e7ff19");
    c.fillStyle = "#1a1f4599";
    for (let i = 0; i < cols * rows; i++) if ((i + Math.floor(i / cols)) % 2) c.fillRect(cx(i) - 10, cy(i) - 10, 20, 20);
    for (const cell of obstacles) {
      block(c, cx(cell) - 9.5, cy(cell) - 9.5, 19, 19, C.violet, { r: 5 });
    }
    for (const cell of rain) morsel(cell, false);
    if (food >= 0) morsel(food, false);
    if (bonus >= 0) morsel(bonus, true);
    drawMouse();
    for (let i = body.length - 1; i >= 0; i--) {
      if (end && i < outro * 32) continue;
      const cell = body[i];
      const next = i ? body[i - 1] : ahead();
      let dx = cx(next) - cx(cell);
      let dy = cy(next) - cy(cell);
      if (Math.abs(dx) > 20) dx -= Math.sign(dx) * 360;
      if (Math.abs(dy) > 20) dy -= Math.sign(dy) * 520;
      const x = cx(cell) + dx * progress;
      const y = cy(cell) + dy * progress + (ready > 0 ? 3 * Math.sin(time * 4 - i * 0.8) : 0);
      segment(i, x, y);
      if (mode !== "walls") {
        if (x < 12 || x > 348) segment(i, x < 12 ? x + 360 : x - 360, y);
        if (y < 52 || y > 548) segment(i, x, y < 52 ? y + 520 : y - 520);
      }
    }
    c.restore();
    c.fillStyle = mode === "walls" ? C.bad : edge;
    c.globalAlpha = mode === "walls" ? 0.9 : 1;
    c.fillRect(0, 38, 360, 2);
    c.fillRect(0, 560, 360, 2);
    if (mode === "walls") {
      c.fillRect(0, 38, 2, 524);
      c.fillRect(358, 38, 2, 524);
    }
    c.globalAlpha = 1;
    if (!powered) {
      const tip = mode === "walls" ? "Edges are deadly!" : mode === "time" ? "Eat as much as you can!" : "Cross an edge to wrap around";
      text(c, tip, 180, 580, 13, C.muted, { weight: 700 });
    }
  }

  function drawHud() {
    hud(c, w, theme, {
      left: "Level " + level,
      center: mode === "time" ? Math.ceil(timeLeft) + "s" : eaten % 5 + " / 5",
      right: cb.count >= 2 ? "×" + mult() * (cb.fever > 0 ? 2 : 1) : "",
    });
    const active: ActivePower[] = [];
    for (const item of powers) {
      if (item.duration && item.left > 0) active.push({ icon: item.icon, color: item.color, frac: item.left / item.duration });
    }
    if (cb.fever > 0) active.push({ icon: "✦", color: "#ffbb42", frac: cb.fever / 5 });
    if (active.length) powerRow(c, w / 2, 73, active);
  }

  function stop() {
    if (controls.signal.aborted) return;
    controls.abort();
    cancelAnimationFrame(frame);
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const dt = fx.step(real);
    for (const item of powers) if (item.duration && item.left) item.left = Math.max(0, item.left - dt);
    time += dt;
    cb.tick(dt);
    if (end) outro += dt;
    else if (ready > 0) {
      ready -= dt;
      if (ready < 0.55 && !went) {
        went = true;
        fx.banner("GO!", C.good);
      }
    } else if (dt > 0) {
      end = update(dt) ?? "";
      if (end) {
        impact(9);
        fx.burst(cx(ahead()), cy(ahead()), "#bcff63", 40, 200);
        fx.burst(cx(body[0]), cy(body[0]), "#58f4cf", 30, 200);
      }
    }
    const nextCell = ahead();
    fx.danger = !end && ready <= 0 && !ghost.left && (wallAhead() || obstacles.has(nextCell) || body.includes(nextCell)) ? 1 : 0;
    backdrop(c, w, h, time, theme, { level, pulse: cb.fever > 0 ? 1 : 0 });
    if (cb.fever > 0) {
      c.globalAlpha = reduced ? 0.06 : 0.09;
      c.fillStyle = "#ff426b";
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    fx.camera(c, 180, 300);
    draw();
    fx.drawWorld(c);
    c.restore();
    drawHud();
    fx.drawOverlay(c, w, h);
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
  fx.banner("READY", theme.a);
  tick(last);
  return stop;
};

export default start;
