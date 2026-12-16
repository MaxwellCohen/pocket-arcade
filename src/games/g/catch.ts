import type { StartGame } from "../types";

const start: StartGame = ({ ctx, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 480);
  const height = Math.min(780, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  const mid = height / 2;
  canvas.style.touchAction = "none";
  ctx.fillStyle = "#0d0f1a";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, 360, height);
  ctx.clip();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  let frame = 0, last = performance.now(), time = 0, shake = 0, flash = 0;
  const rand = Math.random;
  const tau = Math.PI * 2;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stop = 0, slowMo = 0, pulse = 0, kick = 0, fever = 0;
  let message = "", tint = "#ffffff", notice = 0;

  function announce(name: string, color: string, px: number, py: number) {
    message = name + "!";
    tint = color;
    notice = 1.05;
    flash = .12;
    burst(px, py, color, 22);
  }

  function impact(px: number, big = false) {
    shake = big ? 8 : 5;
    kick = (180 - px) / 45;
    stop = big ? .07 : .045;
    if (big) slowMo = .23;
    pulse = 1;
  }

  function label(text: string, x: number, y: number, size: number, color = "#f8faff") {
    ctx.font = "800 " + size + "px system-ui";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function box(x: number, y: number, width: number, height: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }

  function dot(x: number, y: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }

  const accent = "#ffcb68";
  const sky = ctx.createRadialGradient(180, mid * .75, 15, 180, mid, mid * 1.25);
  sky.addColorStop(0, "#42264a");
  sky.addColorStop(.75, "#15182c");
  sky.addColorStop(1, "#0d0f1a");

  function background(dt: number) {
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 360, height);
    ctx.fillStyle = fever ? "#ff568e24" : ["#65fff210", "#9b6eff16", "#ff926b12"][wave % 3];
    ctx.globalAlpha = .45 + pulse * .55;
    ctx.fillRect(0, 0, 360, height);
    ctx.globalAlpha = 1;
    for (let i = 1; i <= 45; i++) {
      const y = (i * 139 + time * (3 + i % 9)) % height;
      dot((i * 223) % 360, y, 1 + i % 3 * .55, i % 4 ? "#ffffff25" : accent + "50");
    }
    shake = Math.max(0, shake - dt * 30);
    ctx.save();
    if (shake && !reduced) {
      ctx.translate(180 + (rand() - .5) * shake + kick * pulse, mid + (rand() - .5) * shake);
      ctx.scale(1 + shake * .002, 1 + shake * .002);
      ctx.translate(-180, -mid);
    }
  }

  const rim = height - 62;
  const fruit = ["🍎", "🍊", "🍐", "🍓", "🍇"];
  const juice = ["#ff5379", "#ffa433", "#b0ec68", "#ff7289", "#c58dff"];
  const boosts = {
    double: ["Double basket", "Ⅱ", "#cb96ff", 7],
    wide: ["Wide basket", "↔", "#8afc96", 7],
    rain: ["Fruit rain", "☂", "#ff96bc", 4],
    shield: ["Bomb shield", "◈", "#58ffd9", 8],
    freeze: ["Freeze", "❄", "#91eaff", 2],
    clock: ["Slow time", "⏱", "#ffcb68", 5],
    magnet: ["Magnet", "🧲", "#ff8c76", 6],
    fever: ["Fever ×2", "×2", "#ffda57", 5]
  } as const;
  type Boost = keyof typeof boosts;
  const types = Object.keys(boosts) as Boost[];
  const active = Object.fromEntries(types.map(k => [k, 0])) as Record<Boost, number>;
  const danger = ctx.createRadialGradient(180, mid, 90, 180, mid, mid * 1.13);
  danger.addColorStop(0, "#ff274000");
  danger.addColorStop(1, "#ff274081");

  function power(k: Boost, px: number, py: number) {
    const [name, , color, duration] = boosts[k];
    active[k] = duration;
    if (k === "fever") fever = duration;
    announce(name, color, px, py);
    impact(px, k === "fever");
  }

  function meters() {
    let count = 0;
    for (const k of types) if (active[k]) count++;
    let x = 180 - count * 21;
    for (const k of types) {
      if (!active[k]) continue;
      const [, icon, color, duration] = boosts[k];
      box(x + 2, 53, 38, 24, 9, "#0b1026db");
      label(icon, x + 21, 63, 15, color);
      box(x + 5, 72, 32 * active[k] / duration, 3, 1.5, color);
      x += 42;
    }
  }

  function aura(x: number, y: number, color: string, r: number) {
    ctx.globalCompositeOperation = "lighter";
    dot(x, y, r + 6 + 2 * Math.sin(time * 6), color + "22");
    dot(x, y, r + 2, color + "44");
    ctx.globalCompositeOperation = "source-over";
  }

  type Kind = "fruit" | "gold" | "bomb" | Boost;
  type Drop = { kind: Kind; x: number; y: number; index: number; bonus?: boolean };
  const drops: Drop[] = [];
  const width = () => active.wide ? 62 : 42;
  const offset = () => active.double ? width() + 3 : 0;
  const clamp = (v: number) => Math.max(width() + offset(), Math.min(360 - width() - offset(), v));
  let x = 180, target = 180, lives = 3, squash = 0;
  let nextPower = 3, powerIndex = Math.floor(rand() * 5), rainDrop = 0, shock = 0, explosion = 0;
  const weave = ctx.createLinearGradient(0, 0, 0, 34);
  weave.addColorStop(0, "#ffad55");
  weave.addColorStop(1, "#be513a");

  const sparks = Array.from({ length: 220 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "", kind: 0
  }));
  let live = 0;
  const labels: { text: string; x: number; y: number; life: number; color: string }[] = [];

  function burst(x: number, y: number, color: string, count: number, smoke = false) {
    for (let i = 0; i < count && live < sparks.length; i++) {
      const a = rand() * tau, v = 35 + rand() * 170;
      const s = sparks[live++];
      s.x = x;
      s.y = y;
      s.vx = Math.cos(a) * v;
      s.vy = Math.sin(a) * v - 55;
      s.life = .35 + rand() * .4;
      s.color = i % 4 ? color : "#ffffff";
      s.kind = smoke ? 3 : i % 3;
    }
  }

  function float(text: string, x: number, y: number, color: string) {
    labels.push({ text, x: Math.max(44, Math.min(316, x)), y: Math.max(92, y), color, life: .78 });
  }

  function effects(dt: number) {
    for (let i = live - 1; i >= 0; i--) {
      const s = sparks[i];
      if ((s.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = s;
        continue;
      }
      if (s.kind === 3) {
        s.x += s.vx * dt * .35;
        s.y += -40 * dt;
        ctx.globalAlpha = s.life * .35;
        dot(s.x, s.y, 16 - s.life * 15, s.color);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 430 * dt;
      ctx.globalAlpha = Math.min(1, s.life * 3);
      if (!s.kind) {
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * .045, s.y - s.vy * .045);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else dot(s.x, s.y, 1 + s.life * 6, s.color);
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      const p = labels[i];
      if ((p.life -= dt) <= 0) { labels.splice(i, 1); continue; }
      p.y -= 48 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      const punch = reduced ? 0 : Math.max(0, 1 - Math.abs(p.life - .68) * 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-.09 * punch);
      const size = 17 + 6 * punch + Math.min(combo, 6);
      label(p.text, 0, 2, size, "#0d0f1a");
      label(p.text, 0, 0, size, fever && p.text.startsWith("+") ? "#ffe257" : p.color);
      ctx.restore();
    }
    if (notice > 0) {
      ctx.globalAlpha = Math.min(1, notice * 5);
      box(79, 79, 202, 26, 11, "#0c112bdd");
      label(message, 180, 92, 14, tint);
      notice -= dt;
    }
    if (flash > 0 && !reduced) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = notice > 0 ? tint : "#ffffff";
      ctx.fillRect(0, 0, 360, height);
      flash = Math.max(0, flash - dt * 1.5);
    }
    ctx.globalAlpha = 1;
  }

  let running = false, ending = "", delay = 0, score = 0, wave = 1, banner = 0;

  function finish(message: string, x: number, y: number) {
    ending = message;
    delay = .85;
    impact(x, true);
    flash = .18;
    burst(x, y, "#ff6187", 70);
    burst(x, y, accent, 36);
  }

  function title(name: string, hint: string) {
    const y = mid - 4 + 4 * Math.sin(time * 2);
    label(name, 180, y + 4, 41, "#070b1f");
    label(name, 180, y, 41);
    label(hint, 180, mid + 39, 15, "#d9e3ff");
    const pulse = Math.sin(time * 4);
    box(92 - pulse * 3, mid + 73 - pulse * 3, 176 + pulse * 6, 58 + pulse * 6, 28, accent + "2b");
    box(98, mid + 79, 164, 46, 23, accent);
    label("Tap to start", 180, mid + 102, 18, "#10152b");
  }

  function tick(now: number) {
    const real = Math.min(.05, (now - last) / 1000);
    last = now;
    if (stop > 0 && !reduced) {
      stop -= real;
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = slowMo > 0 && !reduced ? real * .5 : real;
    slowMo -= real;
    pulse = Math.max(0, pulse - dt * 2);
    fever = Math.max(0, fever - dt);
    time += dt;
    shock = Math.max(0, shock - dt * 2);
    if (running && !ending) {
      for (const k of types) active[k] = Math.max(0, active[k] - dt);
      update(dt);
    }
    background(dt);
    if (lives === 1) {
      ctx.globalAlpha = reduced ? .24 : .34 + .18 * Math.sin(time * 7);
      ctx.fillStyle = danger;
      ctx.fillRect(0, 0, 360, height);
      ctx.globalAlpha = 1;
    }
    draw();
    if (running) meters();
    if (banner > 0 && !ending && notice <= 0) {
      banner = Math.max(0, banner - dt);
      ctx.globalAlpha = Math.min(1, banner * 3);
      box(117, 78, 126, 28, 14, "#090e24db");
      label("Wave " + wave, 180, 92, 16, accent);
      ctx.globalAlpha = 1;
    }
    effects(ending ? dt * .6 : dt);
    ctx.restore();
    if (ending && (delay -= dt) <= 0) {
      gameOver(ending);
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  let elapsed = 0, next = 0, combo = 0, multiplier = 1;
  function begin() {
    if (running) return;
    running = true;
    banner = 1.2;
  }

  function advance(dt: number) {
    elapsed += dt;
    if (elapsed >= 16) {
      wave++;
      elapsed -= 16;
      banner = 1.2;
    }
    next -= dt;
    if (next <= 0) spawn();
  }

  function hud() {
    box(10, 10, 340, 42, 20, "#0b1026eb");
    label("Wave " + wave, 58, 31, 15, accent);
    label("♥".repeat(lives), 180, 31, 20, "#ff7095");
    label("×" + multiplier, 301, 31, 19, multiplier > 1 ? "#ffe172" : "#d3dbf7");
  }

  function spawn() {
    const roll = rand();
    let kind: Kind = roll < .08 ? "gold" : roll < .125 ? "clock" : roll < .17 ? "magnet"
      : (wave > 1 || elapsed > 4) && roll < .37 ? "bomb" : "fruit";
    if (nextPower <= 0) {
      kind = types[powerIndex++ % 5];
      nextPower = 15 + rand() * 4;
    }
    drops.push({ kind, x: 24 + rand() * 312, y: -20, index: Math.floor(rand() * fruit.length) });
    next = Math.max(.54, 1.15 - wave * .075 - elapsed * .004);
  }

  function collect(d: Drop) {
    squash = 1;
    if (d.kind === "bomb") {
      shock = 1;
      explosion = d.x;
      burst(d.x, rim, "#ffb894", 16, true);
      if (!active.shield) return finish("Caught a bomb!", d.x, rim);
      impact(d.x);
      return announce("Blocked", boosts.shield[2], d.x, rim);
    }
    if (d.kind !== "fruit" && d.kind !== "gold") return power(d.kind, d.x, rim);
    const golden = d.kind === "gold";
    multiplier = Math.min(5, 1 + Math.floor(++combo / 5));
    if (combo % 10 === 0) power("fever", d.x, rim);
    const points = (golden ? 5 : 1) * multiplier * (fever ? 2 : 1);
    setScore(score += points);
    if (golden || combo % 5 === 0) {
      if (combo % 10) impact(d.x);
      if (golden && !notice) announce("Gold ×5", accent, d.x, rim);
      if (combo % 5 === 0) float(combo + " combo", x, rim - 62, accent);
    }
    burst(d.x, rim, golden ? accent : juice[d.index], golden ? 36 : 16);
    float("+" + points, d.x, rim - 28, golden ? accent : "#ffffff");
  }

  function update(dt: number) {
    squash = Math.max(0, squash - dt * 4);
    nextPower -= dt;
    target = clamp(target + direction * 420 * dt);
    x = clamp(x + (target - x) * (1 - Math.exp(-30 * dt)));
    if (active.freeze) return;
    if (active.rain && (rainDrop -= dt) <= 0) {
      drops.push({ kind: "fruit", bonus: true, x: 25 + rand() * 310, y: -20, index: Math.floor(rand() * 5) });
      rainDrop = .22;
    }
    const step = active.clock ? dt * .52 : dt;
    advance(step);
    const speed = height * Math.min(.62, .27 + wave * .032 + elapsed * .002);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += speed * step;
      const basket = x + (d.x < x ? -offset() : offset());
      if (active.magnet && d.kind !== "bomb" && d.y > rim - 185 && Math.abs(d.x - basket) < 125) {
        d.x += (basket - d.x) * (1 - Math.exp(-12 * dt));
      }
      if (d.y < rim - 12) continue;
      drops.splice(i, 1);
      if (Math.abs(d.x - basket) <= width() + 7) collect(d);
      else if (!d.bonus && (d.kind === "fruit" || d.kind === "gold")) {
        combo = 0;
        multiplier = 1;
        shake = 5;
        burst(d.x, rim, "#ff6281", 16);
        float("−1 ♥", d.x, rim - 15, "#ff7999");
        if (--lives === 0) finish("Missed three fruits", d.x, rim);
      }
      if (ending) return;
    }
  }

  function item(kind: Kind, px: number, py: number, index: number) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(.15 * Math.sin(4 * time + px));
    if (kind === "bomb") {
      const blink = .5 + .5 * Math.sin(time * 15);
      dot(0, 0, 19 + 4 * blink, "#ff345249");
      dot(0, 0, 17, "#ff5a70");
      dot(0, 0, 15, "#15162c");
      box(-3, -21, 7, 8, 2, "#be9d82");
      dot(2, -22, 3 + 3 * blink, "#ff984b");
      dot(2, -22, 2, "#fff5c2");
      label("!", 0, 1, 21, "#ff6581");
    } else if (kind === "gold") {
      dot(0, 0, 23 + Math.sin(time * 6) * 2, "#ffd25135");
      dot(-6, 1, 13, "#ffaa25");
      dot(6, 1, 13, "#ffaa25");
      dot(-5, -2, 12, "#ffda40");
      dot(5, -2, 12, "#ffda40");
      box(0, -20, 11, 6, 3, "#c9f978");
      label("★", 0, 1, 17, "#fffbe2");
    } else {
      if (kind === "fruit") label(fruit[index], 0, 0, 34);
      else {
        const [, icon, color] = boosts[kind];
        aura(0, 0, color, 19);
        dot(0, 0, 18, color);
        dot(0, 0, 15, "#16132e");
        label(icon, 0, 0, 23, color);
      }
    }
    ctx.restore();
  }

  function basket(px: number) {
    ctx.save();
    ctx.translate(px, rim + 32);
    const bounce = Math.sin(squash * Math.PI);
    ctx.scale(width() / 42 * (1 + bounce * .13), 1 - bounce * .26);
    if (active.magnet || active.shield) {
      ctx.beginPath();
      ctx.arc(0, -25, active.shield ? 50 : 98 + Math.sin(time * 6) * 9, Math.PI, tau);
      ctx.strokeStyle = active.shield ? boosts.shield[2] : boosts.magnet[2] + "af";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.translate(0, -32);
    box(-37, 0, 74, 33, 13, weave);
    for (let i = -2; i <= 2; i++) box(i * 12 - 2, 7, 5, 20, 2, "#ffd080");
    box(-42, -5, 84, 12, 6, active.wide ? boosts.wide[2] : active.double ? boosts.double[2] : "#ffb644");
    box(-39, -4, 78, 4, 2, "#ffecae");
    ctx.restore();
  }

  function draw() {
    if (active.freeze || active.clock || active.rain) {
      ctx.fillStyle = active.freeze ? "#42bdff29" : active.rain ? "#ff96bc16" : "#ffcb6814";
      ctx.fillRect(0, 0, 360, height);
    }
    if (shock > 0) {
      ctx.globalAlpha = shock;
      ctx.beginPath();
      ctx.arc(explosion, rim, 12 + (1 - shock) * 142, 0, tau);
      ctx.lineWidth = shock * 8;
      ctx.strokeStyle = active.shield ? boosts.shield[2] : "#ff9953";
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const d of drops) {
      if (d.bonus) dot(d.x, d.y, 19, "#ff96bc44");
      if (active.freeze) label("❄", d.x + 13, d.y - 15, 14, "#b2f4ff");
      if (active.magnet && d.kind !== "bomb" && d.y > rim - 185) dot(d.x, d.y - 9, 15, "#ff8c7644");
      item(d.kind, d.x, d.y, d.index);
    }
    basket(x - offset());
    if (active.double) basket(x + offset());
    if (running) hud();
    else {
      ctx.save();
      ctx.translate(180, mid - 104);
      ctx.scale(1.55, 1.55);
      item("fruit", -42, Math.sin(time * 3) * 4, 3);
      item("fruit", 42, Math.cos(time * 3) * 4, 4);
      item("gold", 0, -13 + Math.sin(time * 3 + 1) * 5, 0);
      ctx.restore();
      title("Basket Bonanza", "Drag to catch fruit and dodge bombs");
    }
  }

  let pointer: number | null = null, direction = 0;

  function steer(e: PointerEvent) {
    e.preventDefault();
    if (ending) return;
    if (e.type === "pointerdown" && pointer === null) {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      begin();
    }
    if (e.pointerId !== pointer) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      pointer = null;
      direction = 0;
    } else target = clamp((e.clientX - canvas.getBoundingClientRect().left - left) / scale);
  }

  function key(e: KeyboardEvent) {
    if (ending || !["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    if (e.type === "keydown") begin();
    if (e.key !== " ") direction = e.type === "keyup" ? 0 : e.key === "ArrowLeft" ? -1 : 1;
  }

  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, steer);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    ctx.restore();
  }

  for (const event of events) canvas.addEventListener(event, steer);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
