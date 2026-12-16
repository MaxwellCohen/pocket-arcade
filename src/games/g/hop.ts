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

  const accent = "#7af9cf";
  const skies = ["#244a70", "#493880", "#813e6f", "#195665"].map(color => {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, "#0d0f20");
    g.addColorStop(.5, "#192144");
    g.addColorStop(1, color);
    return g;
  });
  const boosts = {
    hat: ["Propeller hat", "✤", "#ff93e2", 3.4],
    rocket: ["Rocket", "🚀", "#ff815c", 2.4],
    shoes: ["Spring shoes", "↟", "#b5ff67", 6],
    shield: ["Shield bubble", "◈", "#67ddff", 1],
    magnet: ["Coin magnet", "🧲", "#ce97ff", 8],
    jet: ["Jetpack", "⚡", "#ffe67e", 1.28],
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

  type Kind = "normal" | "moving" | "spring" | "cracked";
  type Platform = { x: number; y: number; width: number; phase: number; kind: Kind;
    pickup?: Boost; coin?: boolean; broken: boolean; bounce: number };
  const platforms: Platform[] = [{ x: 180, y: 0, width: 120, phase: 0,
    kind: "normal", broken: false, bounce: 0 }];
  let x = 180, y = 0, vy = 620, camera = 0, best = 0, bonus = 0, combo = 0;
  let squash = 0, highestLanding = 0, count = 0, chain = 0, nextPower = 2, powerIndex = Math.floor(rand() * 5);
  const trail = Array.from({ length: 5 }, () => ({ x: 0, y: 0, life: 0 }));
  let exhaust = 0, tail = 0;
  const wrap = (n: number) => (n + 360) % 360;
  const screenY = (altitude: number) => height - 65 + camera - altitude;
  const platformX = (p: Platform) =>
    p.x + (p.kind === "moving" ? 26 * Math.sin(time * 1.9 + p.phase) : 0);

  function background(dt: number) {
    const stage = Math.floor(best / 1000);
    ctx.fillStyle = skies[stage % skies.length];
    ctx.fillRect(0, 0, 360, height);
    ctx.globalAlpha = best / 1000 - stage;
    ctx.fillStyle = skies[(stage + 1) % skies.length];
    ctx.fillRect(0, 0, 360, height);
    ctx.globalAlpha = 1;
    ctx.fillStyle = fever ? "#ff568e24" : "#65fff218";
    ctx.globalAlpha = .45 + pulse * .55;
    ctx.fillRect(0, 0, 360, height);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 68; i++) {
      const layer = 1 + i % 3;
      const py = (73 * i + camera * layer * .12 + time * layer * 1.5) % height;
      if (!reduced && (stage || active.rocket || active.jet)) {
        box((i * 137) % 360, py, 1, layer * (active.rocket ? 14 : 2 + Math.min(5, stage)), .5, "#a2e8ff40");
      }
      dot((i * 137) % 360, py, .6 * layer, layer === 3 ? "#c0efff99" : "#869aff80");
    }
    for (let i = 0; i < 6; i++) {
      const px = (i * 167 + 30 + time * 5) % 500 - 70;
      const py = (i * 173 + camera * .55) % (height + 80) - 40;
      box(px - 56, py, 112, 14, 7, "#b7e1ff0d");
      box(px - 28, py - 14, 60, 24, 12, "#b7e1ff0d");
    }
    shake = Math.max(0, shake - dt * 30);
    ctx.save();
    if (shake && !reduced) {
      ctx.translate(180 + (rand() - .5) * shake + kick * pulse, mid + (rand() - .5) * shake);
      ctx.scale(1 + shake * .002, 1 + shake * .002);
      ctx.translate(-180, -mid);
    }
  }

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
        s.y += (active.jet || active.rocket ? 210 : 22) * dt;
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
      } else dot(s.x, s.y, 1 + s.life * 4, s.color);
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
    if (running && !ending) {
      for (const k of types) if (k !== "shield") active[k] = Math.max(0, active[k] - dt);
      update(dt);
    }
    background(dt);
    if (running && vy < 0 && screenY(y) > height - 110) {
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
      label((wave - 1) * 1000 + " m!", 180, 92, 16, accent);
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

  function generate() {
    let p = platforms[platforms.length - 1];
    while (screenY(p.y) > -120) {
      const difficulty = Math.min(1, Math.floor(p.y / 1000) / 5);
      const offset = 57 + rand() * 48;
      const sign = p.x < 140 ? 1 : p.x > 220 ? -1 : rand() < .5 ? -1 : 1;
      const roll = rand();
      count++;
      const hasJet = count % 15 === 10;
      let pickup: Boost | undefined = hasJet ? "jet" : undefined;
      if (!hasJet && count >= nextPower) {
        pickup = types[powerIndex++ % 5];
        nextPower = count + 17;
      }
      const kind = pickup || count < 3 ? "normal" : count % 8 === 4 ? "spring"
        : roll < .22 + difficulty * .2 && p.kind !== "moving" ? "moving"
        : roll > .84 - difficulty * .13 && p.kind !== "cracked" ? "cracked" : "normal";
      p = { x: Math.max(70, Math.min(290, p.x + sign * offset)),
        y: p.y + 82 + rand() * 23 + difficulty * 18, width: 96 - difficulty * 30,
        phase: rand() * tau, kind, pickup, coin: !pickup && count % 3 !== 0, broken: false, bounce: 0 };
      platforms.push(p);
    }
  }

  function land(p: Platform) {
    const spring = p.kind === "spring";
    const px = platformX(p), py = screenY(p.y);
    y = p.y;
    vy = spring ? 982 : active.shoes ? 815 : 620;
    burst(px, py, "#daf6ff", 7, true);
    squash = p.bounce = 1;
    if (p.y > highestLanding) {
      highestLanding = p.y;
      combo = Math.min(5, combo + 1);
      if (++chain % 6 === 0) power("fever", px, py);
      const reward = combo * (fever ? 10 : 5);
      bonus += reward;
      pulse = 1;
      float("+" + reward, px, py - 40, accent);
    } else chain = combo = 0;
    if (spring) {
      impact(px);
      flash = .12;
      float("Boost!", px, py - 67, "#ffdb68");
    }
    if (p.kind === "cracked") {
      p.broken = true;
      shake = 4;
    }
    burst(px, py, spring ? "#ffd464" : p.broken ? "#ff829a" : accent, spring || p.broken ? 28 : 10);
  }

  function update(dt: number) {
    squash = Math.max(0, squash - dt * 5);
    x = wrap(x + direction * dt * 300);
    const previous = y;
    for (const t of trail) t.life -= dt;
    if (active.rocket || active.jet || active.hat) {
      vy = active.rocket ? 805 : active.jet ? 560 : 220;
      y += vy * dt;
      if (vy > 500 && (exhaust -= dt) <= 0) {
        exhaust = .045;
        const t = trail[tail++ % trail.length];
        t.x = x;
        t.y = y;
        t.life = .2;
        burst(x, screenY(y), "#ffb547", 3);
        burst(x, screenY(y), "#fff4e2", 3, true);
      }
    } else {
      y += vy * dt - 650 * dt * dt;
      vy -= 1300 * dt;
    }
    for (let i = platforms.length - 1; i >= 0; i--) {
      const p = platforms[i];
      p.bounce = Math.max(0, p.bounce - dt * 5);
      if (p.broken) continue;
      const dx = Math.abs(x - platformX(p)), distance = Math.min(dx, 360 - dx);
      const dy = Math.abs(y - p.y - 15);
      if (p.coin && Math.hypot(distance, dy) < (active.magnet ? 190 : 31)) {
        p.coin = false;
        const value = fever ? 50 : 25;
        bonus += value;
        const px = platformX(p), py = screenY(p.y) - 32;
        burst(px, py, "#ffe56a", 9);
        float("+" + value, px, py, "#ffe56a");
      }
      if (p.pickup && distance < 36 && dy < 31) {
        power(p.pickup, x, screenY(y));
        if (p.pickup === "jet" || p.pickup === "rocket" || p.pickup === "hat") vy = 420;
        p.pickup = undefined;
      }
      if (vy < 0 && previous >= p.y && y <= p.y && distance <= p.width / 2 + 12) {
        land(p);
        break;
      }
    }
    if (fever) bonus += Math.max(0, Math.floor(y) - best);
    best = Math.max(best, Math.floor(y));
    if (score !== best + bonus) setScore(score = best + bonus);
    if (best >= wave * 1000) {
      wave++;
      banner = 1.45;
      burst(180, 95, accent, 32);
      flash = .1;
    }
    camera = Math.max(camera, y - height * .5 + 65);
    while (platforms.length > 1 && screenY(platforms[0].y) > height + 10) platforms.shift();
    generate();
    if (active.shield && screenY(y) > height - 15 && vy < 0) {
      active.shield = 0;
      vy = Math.sqrt(2600 * (height * .5 + 65));
      impact(x, true);
      announce("Saved", boosts.shield[2], x, height - 22);
    } else if (screenY(y) > height + 16) finish("Missed the landing!", x, height - 28);
  }

  function ledge(p: Platform) {
    if (p.broken) return;
    const px = platformX(p), py = screenY(p.y) + 6 * Math.sin(p.bounce * Math.PI);
    const color = p.kind === "cracked" ? "#ff7795" : p.kind === "moving" ? "#ab98ff"
      : p.kind === "spring" ? "#ffd15f" : accent;
    box(px - p.width / 2, py, p.width, 15, 7, "#101736");
    box(px - p.width / 2, py, p.width, 11, 6, color);
    box(px - p.width / 2 + 4, py + 1, p.width - 8, 3, 2, "#ffffff88");
    if (p.kind === "moving") label("↔", px, py + 5, 16, "#282249");
    if (p.kind === "cracked") label("╱╲╱", px, py + 5, 11, "#652448");
    if (p.kind === "spring") {
      box(px - 16, py - 9, 32, 10, 4, "#ff9941");
      label("⌃⌃", px, py - 1, 14, "#542b3b");
    }
    const itemY = py - 34 + Math.sin(time * 4) * 4;
    if (p.pickup) {
      const [, icon, color] = boosts[p.pickup];
      aura(px, itemY, color, 17);
      dot(px, itemY, 16, "#121939");
      label(icon, px, itemY, 22, color);
    } else if (p.coin) {
      dot(px, itemY, 9, "#f29d32");
      dot(px, itemY - 1, 7, "#ffe254");
      label("✦", px, itemY - 1, 11, "#fffce2");
    }
  }

  function frog(px: number, py: number, size: number) {
    ctx.save();
    ctx.translate(px, py);
    const bend = Math.sin(squash * Math.PI);
    ctx.scale(size * (1 + bend * .2), size * (1 - bend * .25));
    if (active.shield || active.magnet) {
      ctx.beginPath();
      ctx.arc(0, -18, active.shield ? 32 : 52 + Math.sin(time * 7) * 5, 0, tau);
      ctx.strokeStyle = active.shield ? boosts.shield[2] : boosts.magnet[2];
      ctx.lineWidth = 2;
      ctx.stroke();
      if (active.shield) dot(0, -18, 31, "#53eaff30");
      if (active.magnet) label("🧲", 20, -35, 16);
    }
    if (active.hat) {
      box(-10, -41, 20, 8, 4, boosts.hat[2]);
      box(-2, -49, 4, 10, 2, "#efeaff");
      const blade = 4 + 22 * Math.abs(Math.sin(time * 27));
      box(-blade, -50, 2 * blade, 4, 2, boosts.hat[2]);
    }
    if (active.jet || active.rocket) {
      if (active.rocket) {
        box(-9, -6, 18, 34 + 6 * Math.sin(time * 33), 9, "#ff713d");
        box(-5, -6, 10, 24, 5, "#fff5a1");
      }
      box(-24, -26, 48, 23, 8, "#f89c51");
      dot(-19, 0, 6, "#ffe169");
      dot(19, 0, 6, "#ffe169");
    }
    box(-18, -29, 36, 28, 13, "#76ed93");
    box(-12, -14, 24, 12, 6, "#d9ffa8");
    for (let side = -1; side <= 1; side += 2) {
      dot(side * 10, -28, 9, "#76ed93");
      dot(side * 10, -28, 6, "#fff");
      dot(side * 10 + direction * 2, -28, 3.5, "#131b39");
      dot(side * 12, -18, 2.5, "#ff98a1");
      box(side * 13 - 7, -6, 14, 7, 3, active.shoes ? boosts.shoes[2] : "#51d6a4");
      if (active.shoes) label("≋", side * 13, 3, 15, "#faff91");
    }
    ctx.strokeStyle = "#17354a";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -21, 5, .25, Math.PI - .25);
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    if (!running) {
      box(110, mid - 67, 140, 14, 7, accent);
      frog(180, mid - 67 - 19 * Math.abs(Math.sin(time * 2.4)), 2.35);
      title("Frog to the Moon", "Hold left or right to steer");
      label("Gold boosts  •  Pink breaks", 180, mid + 159, 14, "#d4ddfe");
      return;
    }
    for (const p of platforms) ledge(p);
    if (!ending) {
      if (!reduced) for (const t of trail) {
        if (t.life <= 0) continue;
        ctx.globalAlpha = t.life;
        frog(t.x, screenY(t.y), .88);
      }
      ctx.globalAlpha = 1;
      frog(x, screenY(y), 1);
      if (x < 25) frog(x + 360, screenY(y), 1);
      if (x > 335) frog(x - 360, screenY(y), 1);
    }
    box(10, 10, 340, 42, 20, "#0b1026eb");
    label("Level " + wave, 58, 31, 15, accent);
    label(best + " m", 180, 31, 19);
    label(active.jet ? "Jet!" : "×" + Math.max(1, combo), 301, 31, 18, "#ffe379");
  }

  function begin() {
    running = true;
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
    } else direction = e.clientX - canvas.getBoundingClientRect().left < w / 2 ? -1 : 1;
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

  generate();
  for (const event of events) canvas.addEventListener(event, steer);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
