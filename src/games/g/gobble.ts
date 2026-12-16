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

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sparks = Array.from({ length: 210 }, () => ({ x: 0, y: 0, dx: 0, dy: 0, life: 0, color: "", mode: 0 }));
  const rings = Array.from({ length: 10 }, () => ({ x: 0, y: 0, r: 0, life: 0, color: "" }));
  let sparkIndex = 0;
  let ringIndex = 0;
  let freezeFrame = 0;
  let slowMotion = 0;
  let kickX = 0;
  let flashTint = "#fff";
  let message = "";
  let messageColor = "";
  let messageTime = 0;
  let punch = 0;
  const danger = c.createRadialGradient(180, 300, 135, 180, 300, 330);
  danger.addColorStop(0, "#ff214a00");
  danger.addColorStop(1, "#ff214a99");

  function power(name: string, icon: string, color: string, duration = 0) {
    return { name, short: name.split(" ")[0], icon, color, duration, left: 0 };
  }
  const fever = power("FEVER ×2", "✦", "#ffbb42", 5);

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

  function spark(x: number, y: number, dx: number, dy: number, color: string, life: number, mode: number) {
    const p = sparks[sparkIndex++ % sparks.length];
    p.x = x; p.y = y; p.dx = dx; p.dy = dy; p.color = color; p.life = life; p.mode = mode;
  }

  function ring(x: number, y: number, color: string, r: number) {
    const wave = rings[ringIndex++ % rings.length];
    wave.x = x; wave.y = y; wave.color = color; wave.life = 1; wave.r = r;
  }

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      const v = 40 + Math.random() * 155;
      spark(x, y, Math.cos(a) * v, Math.sin(a) * v, color, 0.22 + Math.random() * 0.36,
        i % 9 === 8 ? 2 : i % 3 === 0 ? 1 : 0);
    }
  }

  function award(x: number, y: number, points: number, color: string, tag = "") {
    if (fever.left) points *= 2;
    if (points) setScore(score += points);
    const text = tag + (points ? " +" + points : "");
    if (notices.length >= 5) notices.shift();
    notices.push({ x: Math.max(55, Math.min(305, x)), y: Math.max(86, y), text, color, life: 0.8 });
  }

  function impact(strength: number, x = 180, color = "#fff") {
    if (reduced) return;
    shake = Math.max(shake, strength);
    kickX = (180 - x) / 180;
    flashTint = color;
    flash = Math.min(0.14, strength * 0.025);
    if (strength >= 4) freezeFrame = strength >= 7 ? 0.075 : 0.05;
    if (strength >= 7) slowMotion = 0.32;
  }

  function activate(item: typeof fever, x: number, y: number) {
    item.left = item.duration;
    message = item.name + "!";
    messageTime = 1.05;
    messageColor = item.color;
    ring(x, y, item.color, 60);
    burst(x, y, item.color, 24);
    impact(4, x, item.color);
  }

  function comboHit(x: number, y: number) {
    combo = chain > 0 ? Math.min(combo + 1, 5) : 1;
    punch = 0.36;
    if (combo === 5 && !fever.left) {
      activate(fever, x, y);
      impact(7, x, fever.color);
    }
  }

  function badge(item: typeof fever, x: number, y: number) {
    c.save();
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = reduced ? 0.18 : 0.18 + 0.07 * Math.sin(time * 7);
    disc(x, y, 19, item.color);
    disc(x, y, 16, item.color);
    c.restore();
    disc(x, y, 13, item.color);
    label(item.icon, x, y, 15, "#10152c");
  }

  function hud() {
    let count = 0;
    for (const item of powers) if (item.left) count++;
    const width = Math.min(92, 348 / count);
    let px = 180 - width * (count - 1) / 2;
    for (const item of powers) {
      if (!item.left) continue;
      const half = width / 2 - 3;
      box(px - half, 570, half * 2, 28, 7, "#0b1026eb");
      label((width < 75 ? item.icon : item.short) + (item.duration ? " " + Math.ceil(item.left) : ""), px, 581, 12, item.color);
      box(px - half + 3, 591, (width - 12) * (item.duration ? item.left / item.duration : 1), 3, 2, item.color);
      px += width;
    }
    if (!messageTime && (banner || chain <= 0 || combo < 2)) return;
    c.save();
    c.translate(180, 19);
    const t = reduced ? 0 : messageTime ? Math.max(0, messageTime - 0.78) : punch;
    const zoom = 1 + Math.sin(t * 12) * t * 0.58;
    c.scale(zoom, zoom);
    c.rotate(-t * 0.22);
    if (messageTime) {
      box(-89, -15, 178, 30, 12, "#10152c");
      label(message, 0, 0, 14, messageColor);
    } else label("×" + combo + " combo", 0, 0, 13 + combo, combo >= 5 ? "#ff9274" : combo >= 3 ? "#ffdc72" : "#91ffed");
    c.restore();
  }

  function background(level: number, risk: boolean) {
    if (level > 1 || punch > 0 || fever.left) {
      c.globalAlpha = 0.07 + (reduced ? 0 : punch * 0.23) + (fever.left ? 0.09 : 0);
      c.fillStyle = fever.left ? "#ff426b" : "hsl(" + (185 + level * 41) + " 95% 60%)";
      c.fillRect(0, 0, 360, 600);
    }
    if (risk) {
      c.globalAlpha = reduced ? 0.3 : 0.32 + 0.16 * Math.sin(time * 6);
      c.fillStyle = danger;
      c.fillRect(0, 0, 360, 600);
    }
    c.globalAlpha = 1;
  }

  function effects(dt: number, flashDelta: number) {
    c.globalCompositeOperation = "lighter";
    for (const wave of rings) {
      if (wave.life <= 0 || (wave.life -= dt * 2.6) <= 0) continue;
      c.globalAlpha = wave.life * 0.7;
      c.strokeStyle = wave.color;
      c.lineWidth = 1 + wave.life * 2;
      c.beginPath();
      c.arc(wave.x, wave.y, wave.r * (1 - wave.life ** 2), 0, 6.29);
      c.stroke();
    }
    for (const p of sparks) {
      if (p.life <= 0 || (p.life -= dt) <= 0) continue;
      p.x += p.dx * dt;
      p.y += p.dy * dt;
      p.dy += 180 * dt;
      c.globalAlpha = Math.min(0.85, p.life * 3);
      if (p.mode === 2) {
        c.globalAlpha *= 0.09;
        disc(p.x, p.y, 14 - p.life * 16, p.color);
        disc(p.x, p.y, 9 - p.life * 11, p.color);
      } else if (p.mode === 1) {
        c.strokeStyle = p.color;
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.dx * 0.055, p.y - p.dy * 0.055);
        c.stroke();
      } else {
        c.fillStyle = p.color;
        c.fillRect(p.x, p.y, 2 + p.life * 6, 2 + p.life * 6);
      }
    }
    c.globalCompositeOperation = "source-over";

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
      c.fillStyle = flashTint;
      c.fillRect(0, 0, 360, 600);
      c.globalAlpha = 1;
    }
    shake = Math.max(0, shake - dt * 32);
    flash = Math.max(0, flash - 1.8 * flashDelta);
  }

  const cols = 18;
  const rows = 26;
  const body = [191, 190, 189, 188, 187, 186, 185];
  const turns: number[] = [];
  const obstacles = new Set<number>();
  let food = 103;
  let bonus = -1;
  const ghost = power("Ghost", "◌", "#cab2ff", 5);
  const magnet = power("Magnet", "∩", "#ff89ba", 8);
  const double = power("Double", "×2", "#acff64", 8);
  const shrink = power("Shrink", "−", "#ffa777");
  const frenzy = power("Frenzy", "✹", "#ffec69", 5);
  const slow = power("Slow", "Ⅱ", "#8afaff", 6);
  const gold = power("Gold", "★", "#ffca49");
  const powers = [ghost, magnet, double, shrink, frenzy, slow, gold, fever];
  const rainbow = Array.from({ length: 36 }, (_, i) => "hsl(" + i * 10 + " 90% 69%)");
  const rain = new Set<number>();
  let reward = powers[Math.floor(Math.random() * 5)];
  let nextBonus = 6;
  let rainDelay = 0;
  let growth = 0;
  let driftX = 0;
  let driftY = 0;
  let powered = false;
  let expiry = 0;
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
    const occupied = new Set([...body, ...obstacles, ...rain, food, bonus]);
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

  function update(dt: number) {
    chain -= dt;
    chew -= dt;
    nextBonus -= dt;
    if (!frenzy.left) rain.clear();
    else if ((rainDelay -= dt) <= 0 && rain.size < 16) {
      const cell = vacant();
      if (cell >= 0) {
        rain.add(cell);
        ring(cx(cell), cy(cell), frenzy.color, 16);
      }
      rainDelay = 0.22;
    }
    if (bonus < 0 && nextBonus <= 0) {
      expiry = 9;
      bonus = vacant();
      nextBonus = 15 + Math.random() * 5;
    }
    if (bonus >= 0 && (expiry -= dt) <= 0) {
      bonus = -1;
      reward = powers[(powers.indexOf(reward) + 1) % (powers.length - 1)];
    }
    const delay = Math.max(0.082, 0.176 - (level - 1) * 0.012) * (slow.left ? 1.55 : 1);
    progress += dt / delay;
    if (progress < 1) return;
    progress -= 1;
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
    if (head === bonus) {
      bonus = -1;
      activate(reward, cx(head), cy(head));
      if (reward === shrink) {
        body.length = Math.max(2, Math.ceil(body.length / 2));
        growth = 0;
      }
      award(cx(head), cy(head), reward === shrink ? 150 : reward === gold ? 100 : 20, reward.color);
      reward = powers[(powers.indexOf(reward) + 1) % (powers.length - 1)];
      chew = 0.22;
    }
    if (!grow) { attract(); return; }
    comboHit(cx(head), cy(head));
    chain = 3.4;
    chew = 0.22;
    burst(cx(head), cy(head), "#ff7290", 18);
    ring(cx(head), cy(head), "#ffcd76", 26);
    award(cx(head), cy(head), 10 * combo * portions, "#e7ff8f");
    if (head === food) food = -1;
    else rain.delete(head);
    eaten += portions;
    if (eaten % 5 < portions) {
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
    driftX = driftY = 0;
    if (food < 0) food = vacant();
    if (food < 0 && rain.size) {
      food = rain.values().next().value!;
      rain.delete(food);
    }
    if (food < 0 && bonus >= 0) { food = bonus; bonus = -1; }
    if (food < 0) return "Board filled!";
    if (eaten % 3 < portions && bonus < 0) {
      expiry = 9;
      bonus = vacant();
      nextBonus = 16;
    }
  }

  function fruit(cell: number, special: boolean) {
    c.save();
    const drift = cell === food ? 1 - progress : 0;
    c.translate(cx(cell) + driftX * drift, cy(cell) + driftY * drift);
    const pulse = 1 + Math.sin(time * 6) * 0.09;
    c.scale(pulse, pulse);
    if (special) {
      c.scale(0.8, 0.8);
      badge(reward, 0, 0);
      c.strokeStyle = "white";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, 0, 15, -Math.PI / 2, Math.PI * (expiry * 2 / 9 - 0.5));
      c.stroke();
    } else {
      disc(0, 0, 11, "#ff55772e");
      disc(0, 0, 8, berry);
      disc(-3, -2, 2, "#fff");
      c.rotate(-0.55);
      box(1, -10, 8, 4, 2, "#93ff9e");
    }
    c.restore();
  }

  function segment(i: number, x: number, y: number) {
    const radius = i === 0 ? 11 + Math.max(0, chew) * 15 : Math.min(10, 6.5 + (body.length - i) * 0.95);
    const tint = powered ? rainbow[(i * 2 + Math.floor(time * 14)) % rainbow.length] : scales[Math.round(i / (body.length - 1) * (scales.length - 1))];
    c.globalAlpha = 0.15;
    disc(x, y, radius + 3, tint);
    c.globalAlpha = ghost.left ? (i ? 0.38 : 0.68) : 1;
    disc(x, y, radius, tint);
    c.globalAlpha = 1;
    if (!i && magnet.left) {
      c.beginPath();
      c.arc(x, y, 16 + Math.sin(time * 8) * 2, 0, 6.29);
      c.strokeStyle = magnet.color;
      c.lineWidth = 2;
      c.stroke();
    }
    if (!i && double.left) disc(x, y - 9, 3, double.color);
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
    const nextCell = ahead();
    background(level, !ghost.left && (obstacles.has(nextCell) || body.includes(nextCell)));
    powered = powers.some(item => item.left > 0);
    if (slow.left) box(0, 40, 360, 520, 0, "#69e7ff19");
    c.fillStyle = "#a0d9f22b";
    for (let i = 0; i < cols * rows; i++) c.fillRect(cx(i) - 1, cy(i) - 1, 2, 2);
    c.fillStyle = "#57fbee0b";
    c.fillRect(0, (time * 38) % 620 - 50, 360, 42);
    for (const cell of obstacles) {
      box(cx(cell) - 9, cy(cell) - 9, 18, 18, 4, "#9477d9");
      box(cx(cell) - 7, cy(cell) - 6, 14, 13, 3, "#473371");
    }
    for (const cell of rain) fruit(cell, false);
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
    if (!banner && chain > 0 && !messageTime) {
      box(147, 29, 66 * chain / 3.4, 3, 2, "#d8ff73");
    }
    label(eaten % 5 + " / 5", 314, 20, 15, "#ff9fae");
    if (!powered) label("Cross an edge to wrap around", 180, 580, 13, "#aebed7");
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
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const dt = freezeFrame > 0 ? 0 : slowMotion > 0 ? real * 0.42 : real;
    if (freezeFrame > 0) freezeFrame -= real;
    else slowMotion -= real;
    messageTime = Math.max(0, messageTime - real);
    punch = Math.max(0, punch - dt);
    for (const item of powers) if (item.duration && item.left) item.left = Math.max(0, item.left - dt);
    time += dt;
    banner = Math.max(0, banner - dt);
    if (end) outro += dt;
    else if (running && dt > 0) {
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
    if (shake) {
      c.translate(180 + (Math.random() - 0.5 + kickX) * shake, 300 + (Math.random() - 0.5) * shake);
      c.scale(1 + shake * 0.003, 1 + shake * 0.003);
      c.translate(-180, -300);
    }
    draw();
    c.restore();
    effects(dt, real);
    overlay();
    hud();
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
