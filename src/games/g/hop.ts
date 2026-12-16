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
  type Kind = "normal" | "moving" | "spring" | "cracked";
  type Platform = { x: number; y: number; width: number; phase: number; kind: Kind;
    jet: boolean; broken: boolean; bounce: number };
  const platforms: Platform[] = [{ x: 180, y: 0, width: 120, phase: 0,
    kind: "normal", jet: false, broken: false, bounce: 0 }];
  let x = 180, y = 0, vy = 620, camera = 0, best = 0, bonus = 0, combo = 0;
  let squash = 0, jet = 0, highestLanding = 0, count = 0;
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
    for (let i = 0; i < 68; i++) {
      const layer = 1 + i % 3;
      const py = (73 * i + camera * layer * .12 + time * layer * 1.5) % height;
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
    if (shake) ctx.translate((rand() - .5) * shake, (rand() - .5) * shake);
  }

  const sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
  const labels: { text: string; x: number; y: number; life: number; color: string }[] = [];

  function burst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count && sparks.length < 180; i++) {
      const a = rand() * tau, v = 35 + rand() * 170;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55,
        life: .35 + rand() * .4, color: i % 4 ? color : "#ffffff" });
    }
  }

  function float(text: string, x: number, y: number, color: string) {
    labels.push({ text, x: Math.max(44, Math.min(316, x)), y: Math.max(92, y), color, life: .78 });
  }

  function effects(dt: number) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      if ((s.life -= dt) <= 0) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 430 * dt;
      ctx.globalAlpha = Math.min(1, s.life * 3);
      dot(s.x, s.y, 1 + s.life * 4, s.color);
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      const p = labels[i];
      if ((p.life -= dt) <= 0) { labels.splice(i, 1); continue; }
      p.y -= 48 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      label(p.text, p.x, p.y + 2, 18, "#0d0f1a");
      label(p.text, p.x, p.y, 18, p.color);
    }
    if (flash > 0) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 360, height);
      flash = Math.max(0, flash - dt * 1.5);
    }
    ctx.globalAlpha = 1;
  }

  let running = false, ending = "", delay = 0, score = 0, wave = 1, banner = 0;

  function finish(message: string, x: number, y: number) {
    ending = message;
    delay = .85;
    shake = 12;
    flash = .32;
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
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    time += dt;
    if (running && !ending) update(dt);
    background(dt);
    draw();
    if (banner > 0 && !ending) {
      banner = Math.max(0, banner - dt);
      ctx.globalAlpha = Math.min(1, banner * 3);
      box(117, 65, 126, 35, 17, "#090e24db");
      label((wave - 1) * 1000 + " m!", 180, 83, 18, accent);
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
      const kind = hasJet || count < 3 ? "normal" : count % 8 === 4 ? "spring"
        : roll < .22 + difficulty * .2 && p.kind !== "moving" ? "moving"
        : roll > .84 - difficulty * .13 && p.kind !== "cracked" ? "cracked" : "normal";
      p = { x: Math.max(70, Math.min(290, p.x + sign * offset)),
        y: p.y + 82 + rand() * 23 + difficulty * 18, width: 96 - difficulty * 30,
        phase: rand() * tau, kind, jet: hasJet, broken: false, bounce: 0 };
      platforms.push(p);
    }
  }

  function land(p: Platform) {
    const spring = p.kind === "spring";
    const px = platformX(p), py = screenY(p.y);
    y = p.y;
    vy = spring ? 982 : 620;
    squash = p.bounce = 1;
    if (p.y > highestLanding) {
      highestLanding = p.y;
      combo = Math.min(5, combo + 1);
      bonus += combo * 5;
      float("+" + combo * 5, px, py - 40, accent);
    } else combo = 0;
    if (spring) {
      shake = 6;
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
    if (jet > 0) {
      jet = Math.max(0, jet - dt);
      vy = jet ? 560 : 420;
      y += 560 * dt;
      burst(x, screenY(y) - 2, "#ffb547", 2);
    } else {
      y += vy * dt - 650 * dt * dt;
      vy -= 1300 * dt;
    }
    for (let i = platforms.length - 1; i >= 0; i--) {
      const p = platforms[i];
      p.bounce = Math.max(0, p.bounce - dt * 5);
      if (p.broken) continue;
      const dx = Math.abs(x - platformX(p)), distance = Math.min(dx, 360 - dx);
      if (p.jet && distance < 31 && Math.abs(y - p.y - 15) < 28) {
        p.jet = false;
        jet = 1.28;
        vy = 560;
        shake = 6;
        flash = .14;
        burst(x, screenY(y), "#ffe67e", 24);
        float("Jetpack!", x, screenY(y) - 50, "#ffe67e");
      }
      if (vy < 0 && previous >= p.y && y <= p.y && distance <= p.width / 2 + 12) {
        land(p);
        break;
      }
    }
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
    if (screenY(y) > height + 16) finish("Missed the landing!", x, height - 28);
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
    if (p.jet) {
      const y = py - 34 + Math.sin(time * 4) * 4;
      dot(px, y, 21, "#ffd87333");
      label("🚀", px, y, 25);
    }
  }

  function frog(px: number, py: number, size: number) {
    ctx.save();
    ctx.translate(px, py);
    const bend = Math.sin(squash * Math.PI);
    ctx.scale(size * (1 + bend * .2), size * (1 - bend * .25));
    if (jet) {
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
      box(side * 13 - 7, -6, 14, 7, 3, "#51d6a4");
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
      frog(x, screenY(y), 1);
      if (x < 25) frog(x + 360, screenY(y), 1);
      if (x > 335) frog(x - 360, screenY(y), 1);
    }
    box(10, 10, 340, 42, 20, "#0b1026eb");
    label("Level " + wave, 58, 31, 15, accent);
    label(best + " m", 180, 31, 19);
    label(jet ? "Jet!" : "×" + Math.max(1, combo), 301, 31, 18, "#ffe379");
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
