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

  let x = 180;
  const keys = new Set<string>();
  let drag: PointerEvent | undefined;

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary) return;
    if (e.type === "pointerdown") {
      canvas.setPointerCapture(e.pointerId);
      begin();
      drag = e;
    }
    if (drag && e.type !== "pointercancel") {
      targetX += (e.clientX - drag.clientX) / scale;
      clamp();
      drag = e;
    }
    if (e.type === "pointerup" || e.type === "pointercancel") drag = undefined;
  }

  function key(e: KeyboardEvent) {
    if (!e.code.startsWith("Arrow") && e.code !== "Space") return;
    e.preventDefault();
    if (e.type === "keydown") {
      begin();
      keys.add(e.code);
    } else keys.delete(e.code);
  }

  let targetX = 180;
  let wave = 1;
  let lives = 3;
  let direction = 1;
  let descent = 0;
  let cooldown = 0;
  let fire = 1.2;
  let shield = 0;
  let rapid = 0;
  let spread = 0;
  let chain = 0;
  let combo = 0;
  let nextWave = 0;
  let saucer = -30;
  let visit = 7;
  const colors = ["#ff759d", "#ffb966", "#ae99ff", "#57efbf", "#ff547e"];
  const items = ["Spread", "Rapid", "Shield"];
  const icons = ["×3", "»", "S"];
  const tints = ["#ce9aff", "#ffcf60", "#73f6ff"];
  const shots: { x: number; y: number; vx: number; enemy: boolean }[] = [];
  const drops: { x: number; y: number; kind: number }[] = [];
  const aliens: { x: number; y: number; row: number; hp: number; hit: number }[] = [];
  const blocks: { x: number; y: number; hp: number }[] = [];
  const stars = Array.from({ length: 78 }, () => ({ x: Math.random() * 360, y: Math.random() * 600, z: Math.random() }));
  const shipFill = gradient(-18, 32, "#fff", "#00bae9");
  const hull = gradient(-10, 22, "#ffffff88", "#00003840");

  function begin() {
    if (!running) banner = 1;
    running = true;
  }

  function clamp() {
    targetX = Math.min(344, Math.max(16, targetX));
  }

  function fleet() {
    const boss = wave % 5 === 0;
    if (boss) aliens.push({ x: 180, y: 98, row: 4, hp: 18 + wave, hit: 0 });
    for (let row = 0; row < (boss ? 2 : 4); row++) {
      for (let i = 0; i < 7; i++) {
        aliens.push({ x: 48 + i * 44, y: (boss ? 154 : 85) + row * 38, row, hp: 1, hit: 0 });
      }
    }
    blocks.length = 0;
    for (let i = 0; i < 3; i++) {
      for (let j = -2; j <= 2; j++) {
        blocks.push({ x: 60 + 120 * i + 11 * j, y: 466 + j * j * 2, hp: 3 });
      }
    }
    shots.length = 0;
    descent = cooldown = 0;
    fire = 1.2;
    visit = 7;
  }
  fleet();

  function update(dt: number) {
    targetX += 305 * dt * (+keys.has("ArrowRight") - +keys.has("ArrowLeft"));
    clamp();
    x += (targetX - x) * (1 - Math.exp(-26 * dt));
    rapid -= dt;
    spread -= dt;
    shield -= dt;
    chain -= dt;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += dt * 154;
      if (Math.abs(d.y - 550) < 23 && Math.abs(d.x - x) < 27) {
        if (d.kind === 0) spread = 8;
        else if (d.kind === 1) rapid = 8;
        else shield = 6;
        burst(x, 550, tints[d.kind], 18);
        award(x, 525, 25, tints[d.kind], items[d.kind]);
        drops.splice(i, 1);
      } else if (d.y > 616) drops.splice(i, 1);
    }
    if (nextWave > 0) {
      nextWave -= dt;
      if (nextWave <= 0) {
        wave++;
        banner = 1.2;
        fleet();
      }
      return;
    }
    if ((visit -= dt) <= 0) {
      saucer += dt * 94;
      if (saucer > 390) visit = 10;
    } else saucer = -30;

    const speed = 31 + Math.min(55, (wave - 1) * 6) + (28 - aliens.length) * 1.55;
    let dx = dt * direction * speed;
    for (const a of aliens) {
      if (Math.abs(a.x + dx - 180) > (a.row === 4 ? 133 : 163)) {
        direction *= -1;
        descent = 17;
        break;
      }
    }
    const dy = Math.min(dt * 158, descent);
    descent -= dy;
    if (dy) dx = 0;
    for (const a of aliens) {
      a.x += dx;
      a.y += dy;
      a.hit -= dt;
      if (a.y >= 524) return "Fleet landed!";
    }
    if ((cooldown -= dt) <= 0) {
      shots.push({ x, y: 530, vx: 0, enemy: false });
      if (spread > 0) {
        shots.push({ x, y: 530, vx: -118, enemy: false }, { x, y: 530, vx: 118, enemy: false });
      }
      cooldown += rapid > 0 ? 0.105 : 0.245;
    }
    if ((fire -= dt) <= 0) {
      let gun = aliens[Math.floor(Math.random() * aliens.length)];
      if (aliens[0].row === 4 && Math.random() < 0.55) gun = aliens[0];
      if (gun.row !== 4) {
        for (const a of aliens) if (a.x === gun.x && a.y > gun.y) gun = a;
      }
      const fan = gun.row === 4 ? 1 : 0;
      for (let i = -fan; i <= fan; i++) shots.push({ x: gun.x, y: gun.y + 14, vx: i * 74, enemy: true });
      fire = Math.max(0.39, 1.02 - wave * 0.066) + Math.random() * 0.28;
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.y += dt * (s.enemy ? Math.min(315, 170 + wave * 11) : -460);
      s.x += s.vx * dt;
      if (s.y < 28 || s.y > 600 || s.x < 0 || s.x > 360) shots.splice(i, 1);
      else if (s.enemy) {
        let blocked = false;
        if (s.y > 450 && s.y < 490) {
          for (const b of blocks) {
            if (b.hp && Math.abs(s.x - b.x) <= 6 && Math.abs(s.y - b.y) < 14) {
              b.hp--;
              burst(s.x, s.y, "#54ffd8", 6);
              blocked = true;
              break;
            }
          }
        }
        if (blocked) shots.splice(i, 1);
        else if (Math.abs(s.x - x) < 14 && Math.abs(s.y - 550) < 16) {
          shots.splice(i, 1);
          burst(x, 550, "#73f6ff", 22);
          if (shield <= 0) {
            impact(6);
            shield = 1.6;
            chain = 0;
            if (--lives === 0) return "Ship lost!";
          }
        }
      } else if (visit <= 0 && Math.abs(s.x - saucer) < 22 && Math.abs(s.y - 51) < 14) {
        burst(saucer, 51, "#ffe183", 32);
        award(saucer, 70, 200, "#ffe183", "UFO");
        impact(4);
        visit = 12;
        shots.splice(i, 1);
      } else {
        for (let j = aliens.length - 1; j >= 0; j--) {
          const a = aliens[j];
          const boss = a.row === 4;
          if (Math.abs(a.x - s.x) > (boss ? 43 : 16) || Math.abs(a.y - s.y) > (boss ? 27 : 16)) continue;
          shots.splice(i, 1);
          a.hit = 0.1;
          burst(s.x, s.y, colors[a.row], boss ? 9 : 15);
          if (--a.hp === 0) {
            aliens.splice(j, 1);
            combo = chain > 0 ? Math.min(combo + 1, 5) : 1;
            chain = 1.4;
            award(a.x, a.y, (boss ? 150 : 10) * combo, colors[a.row]);
            if (boss) { burst(a.x, a.y, "#fff", 62); impact(7); }
            if (Math.random() < 0.14 || boss) drops.push({ x: a.x, y: a.y, kind: Math.floor(Math.random() * 3) });
          }
          break;
        }
      }
    }
    if (!aliens.length) {
      nextWave = 1.45;
      shots.length = 0;
      impact(5);
      award(180, 340, 100 * wave, "#7bfaff", "Clear!");
    }
  }

  function draw() {
    for (const a of aliens) {
      c.save();
      c.translate(a.x, a.y + 1.5 * Math.sin(time * 4 + a.x / 28));
      if (a.row === 4) {
        box(-40, -34, 80, 5, 3, "#443251");
        box(-40, -34, 80 * a.hp / (18 + wave), 5, 3, colors[4]);
        c.scale(2.8, 2);
      }
      const tint = a.hit > 0 ? "#fff" : colors[a.row];
      const step = Math.sin(time * 9 + a.row) * 2;
      for (let side = -1; side <= 1; side += 2) {
        box(side * 9 - 2, 5 + side * step, 5, 8, 2, tint);
        box(side * 10 - 1, -12, 2, 8, 1, tint);
        disc(side * 10, -12, 2, tint);
      }
      box(-14, -9, 28, 19, 8, tint);
      box(-14, -9, 28, 19, 8, hull);
      box(-10, -4, 20, 10, 5, "#181936");
      disc(-5, 1, 2.4, tint);
      disc(5, 1, 2.4, tint);
      c.restore();
    }
    if (visit <= 0) {
      disc(saucer, 48, 10, "#7afcff");
      box(saucer - 20, 49, 40, 8, 4, "#ffcb44");
      for (let i = -1; i <= 1; i++) disc(saucer + i * 11, 53, 2, "#fff");
    }
    for (const b of blocks) {
      if (!b.hp) continue;
      c.globalAlpha = b.hp / 3;
      box(b.x - 5, b.y - 6, 10, 13, 3, "#51d5be");
      box(b.x - 4, b.y - 6, 8, 3, 1, "#b5ffde");
    }
    c.globalAlpha = 1;
    for (const s of shots) {
      box(s.x - 3, s.y - 8, 6, 16, 3, s.enemy ? "#ff486e" : "#43dfff");
      box(s.x - 1, s.y - 5, 2, 10, 1, "white");
    }
    for (const d of drops) {
      disc(d.x, d.y, 13 + Math.sin(time * 8), tints[d.kind]);
      label(icons[d.kind], d.x, d.y, 15, "#111632");
    }
    if (!end) {
      c.save();
      c.translate(x, 550);
      if (shield > 0) {
        disc(0, 0, 26, "#52f6ff30");
        c.strokeStyle = "#83f7ff";
        c.lineWidth = 2;
        c.stroke();
      }
      c.rotate(Math.max(-0.28, Math.min(0.28, (targetX - x) / 140)));
      box(-4, 4, 8, 15 + Math.sin(time * 34) * 4, 4, "#ffb95b");
      c.fillStyle = shipFill;
      c.beginPath();
      c.moveTo(0, -19);
      c.lineTo(17, 12);
      c.lineTo(0, 7);
      c.lineTo(-17, 12);
      c.fill();
      box(-3, -8, 6, 13, 3, "#244a9b");
      c.restore();
    }
    label("Wave " + wave, 47, 19, 15);
    if (chain > 0 && combo > 1) label("×" + combo + " combo", 180, 19, 15, "#ffdb78");
    label("♥ ".repeat(lives), 311, 19, 18, "#ff7798");
    if (spread > 0) label("Spread " + Math.ceil(spread) + "s", 60, 585, 13, tints[0]);
    if (rapid > 0) label("Rapid " + Math.ceil(rapid) + "s", 180, 585, 13, tints[1]);
    if (shield > 0) label("Shield " + Math.ceil(shield) + "s", 300, 585, 13, tints[2]);
  }

  const sky = gradient(0, 600, "#201949", "#0d0f1a");
  const ink = gradient(-22, 46, "#ffffff", "#74f6ff");

  function overlay() {
    if (end) return;
    if (!running) {
      c.save();
      c.translate(180, 303 + Math.sin(time * 2.4) * 4);
      c.shadowColor = "#74f6ff";
      c.shadowBlur = 13;
      label("SAUCER SIEGE", 0, 0, 36, ink);
      c.shadowBlur = 0;
      label("Drag to steer  ·  Auto-fire", 0, 35, 14, "#cad5ee");
      c.globalAlpha = 0.84 + Math.sin(time * 4) * 0.16;
      box(-77, 58, 154, 38, 19, "#74f6ff");
      label("Tap to start", 0, 77, 17, "#10152c");
      c.restore();
    } else if (banner > 0) {
      c.globalAlpha = Math.min(1, banner * 3);
      box(90, 280, 180, 40, 20, "#090d20dc");
      label((wave % 5 === 0 ? "Boss wave " : "Wave ") + wave, 180, 300 + banner * 3, 20, "#74f6ff");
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
        burst(x, 550, "#83f7ff", 54);
        burst(x, 550, "#ff986a", 38);
      }
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, 360, 600);
    for (const s of stars) {
      c.fillStyle = s.z > 0.7 ? "#96a2d0" : "#484e7d";
      c.fillRect(s.x, (s.y + time * (6 + 22 * s.z)) % 600, 1 + s.z, 1 + s.z);
    }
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
