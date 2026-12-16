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
  const spread = power("Spread", "×3", "#ce9aff", 8);
  const rapid = power("Rapid", "»", "#ffcf60", 8);
  const shield = power("Shield", "S", "#73f6ff", 6);
  const laser = power("Laser Beam", "↯", "#ff78cd", 4);
  const missiles = power("Homing Missiles", "⌖", "#ffa069", 8);
  const wingmen = power("Drone Wingmen", "▲", "#85ff9e", 9);
  const freeze = power("Time Freeze", "❄", "#94baff", 3);
  const nuke = power("Nuke", "✹", "#ff657b");
  const powers = [spread, rapid, shield, laser, missiles, wingmen, freeze, nuke, fever];
  let nextPower = Math.floor(Math.random() * 8);
  let dropDelay = 6;
  let beamDelay = 0;
  let missileDelay = 0;
  let alienTime = 0;
  let detonate = false;
  let chain = 0;
  let combo = 0;
  let nextWave = 0;
  let saucer = -30;
  let visit = 7;
  const colors = ["#ff759d", "#ffb966", "#ae99ff", "#57efbf", "#ff547e"];
  const shots: { x: number; y: number; vx: number; enemy: boolean; guided?: boolean; drone?: boolean }[] = [];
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

  function spawnItem(px: number, py: number) {
    drops.push({ x: px, y: py, kind: nextPower });
    nextPower = (nextPower + 1) % (powers.length - 1);
    dropDelay = 14 + Math.random() * 6;
  }

  function hitAlien(i: number) {
    const a = aliens[i];
    const boss = a.row === 4;
    a.hit = 0.1;
    burst(a.x, a.y, colors[a.row], boss ? 9 : 15);
    if (--a.hp) return;
    aliens.splice(i, 1);
    comboHit(a.x, a.y);
    chain = 1.4;
    award(a.x, a.y, (boss ? 150 : 10) * combo, colors[a.row]);
    ring(a.x, a.y, colors[a.row], boss ? 115 : 24);
    if (boss) { burst(a.x, a.y, "#fff", 62); impact(7, a.x); }
    if (boss || (dropDelay < 11 && Math.random() < 0.2)) spawnItem(a.x, a.y);
  }

  function wingX(side: number) {
    return Math.max(10, Math.min(350, x + side * 37));
  }

  function update(dt: number) {
    targetX += 305 * dt * (+keys.has("ArrowRight") - +keys.has("ArrowLeft"));
    clamp();
    x += (targetX - x) * (1 - Math.exp(-26 * dt));
    chain -= dt;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += dt * 154;
      if (Math.abs(d.y - 550) < 23 && Math.abs(d.x - x) < 27) {
        const item = powers[d.kind];
        activate(item, x, 550);
        if (item === nuke) detonate = true;
        award(x, 525, 25, item.color);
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
    if ((dropDelay -= dt) <= 0) spawnItem(30 + Math.random() * 300, 50);
    if (detonate) {
      detonate = false;
      ring(x, 550, nuke.color, 640);
      impact(8, x, nuke.color);
      for (const a of aliens) {
        burst(a.x, a.y, colors[a.row], 7);
        ring(a.x, a.y, colors[a.row], 35);
        award(a.x, a.y, a.row === 4 ? 150 : 10, colors[a.row]);
      }
      aliens.length = shots.length = 0;
      visit = 10;
    }
    const world = freeze.left ? 0 : dt;
    alienTime += world;
    if ((visit -= world) <= 0) {
      saucer += world * 94;
      if (saucer > 390) visit = 10;
    } else saucer = -30;

    const speed = 31 + Math.min(55, (wave - 1) * 6) + (28 - aliens.length) * 1.55;
    let dx = world * direction * speed;
    for (const a of aliens) {
      if (Math.abs(a.x + dx - 180) > (a.row === 4 ? 133 : 163)) {
        direction *= -1;
        descent = 17;
        break;
      }
    }
    const dy = Math.min(world * 158, descent);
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
      if (wingmen.left) {
        for (let side = -1; side <= 1; side += 2) shots.push({ x: wingX(side), y: 518, vx: 0, enemy: false, drone: true });
      }
      if (spread.left) {
        shots.push({ x, y: 530, vx: -118, enemy: false }, { x, y: 530, vx: 118, enemy: false });
      }
      cooldown += rapid.left ? 0.105 : 0.245;
    }
    if (missiles.left && (missileDelay -= dt) <= 0) {
      shots.push({ x, y: 530, vx: 0, enemy: false, guided: true });
      missileDelay = 0.36;
    }
    if (laser.left && (beamDelay -= dt) <= 0) {
      beamDelay = 0.08;
      for (let i = aliens.length - 1; i >= 0; i--) {
        const a = aliens[i];
        if (Math.abs(a.x - x) < (a.row === 4 ? 47 : 20)) hitAlien(i);
      }
      if (visit <= 0 && Math.abs(saucer - x) < 25) {
        burst(saucer, 51, "#ffe183", 32);
        award(saucer, 70, 200, "#ffe183", "UFO");
        visit = 12;
      }
    }
    if (aliens.length && world && (fire -= world) <= 0) {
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
      if (s.enemy && freeze.left) continue;
      if (s.guided) {
        let nearest = Infinity;
        for (const a of aliens) {
          if (a.y > s.y + 10) continue;
          const distance = Math.hypot(s.x - a.x, s.y - a.y);
          if (distance >= nearest) continue;
          nearest = distance;
          s.vx = Math.max(-370, Math.min(370, (a.x - s.x) * 12));
        }
        spark(s.x, s.y, -s.vx * 0.15, 95, missiles.color, 0.14, 1);
      }
      s.y += dt * (s.enemy ? Math.min(315, 170 + wave * 11) : s.guided ? -310 : -460);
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
          if (!shield.left) {
            impact(6, s.x, "#ff547e");
            shield.left = 1.6;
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
          hitAlien(j);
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
    if (freeze.left) box(0, 0, 360, 600, 0, "#66ceff33");
    if (laser.left && !nextWave && !end) {
      c.save();
      c.globalCompositeOperation = "lighter";
      box(x - 9, 36, 18, 501, 8, "#ff2f9a45");
      for (let py = 38; py < 530; py += 7) {
        const wobble = reduced ? 0 : Math.sin(py * 0.09 + time * 35) * 3;
        box(x - 5 + wobble, py, 10, 9, 4, "#ff4aaa99");
      }
      box(x - 1.5, 37, 3, 499, 1, "#fff");
      c.restore();
    }
    for (const a of aliens) {
      c.save();
      c.translate(a.x, a.y + 1.5 * Math.sin(alienTime * 4 + a.x / 28));
      if (a.row === 4) {
        box(-40, -34, 80, 5, 3, "#443251");
        box(-40, -34, 80 * a.hp / (18 + wave), 5, 3, colors[4]);
        c.scale(2.8, 2);
      }
      const tint = a.hit > 0 ? "#fff" : freeze.left ? "#aeebff" : colors[a.row];
      const step = Math.sin(alienTime * 9 + a.row) * 2;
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
      const tint = s.enemy ? freeze.left ? "#84bcff" : "#ff486e" : s.guided ? missiles.color : s.drone ? wingmen.color : rapid.left ? rapid.color : s.vx ? spread.color : "#43dfff";
      c.globalAlpha = 0.24;
      box(s.x - 2, s.y + (s.enemy ? -18 : 4), 4, 15, 2, tint);
      c.globalAlpha = 1;
      box(s.x - 3, s.y - 8, 6, 16, 3, tint);
      box(s.x - 1, s.y - 5, 2, 10, 1, "white");
    }
    for (const d of drops) {
      badge(powers[d.kind], d.x, d.y);
    }
    if (wingmen.left && !end) {
      for (let side = -1; side <= 1; side += 2) {
        const px = wingX(side);
        c.fillStyle = wingmen.color;
        c.beginPath();
        c.moveTo(px, 518);
        c.lineTo(px + 9, 536);
        c.lineTo(px - 9, 536);
        c.fill();
        disc(px, 530, 3, "#185176");
        disc(px, 539, 2, "#ffcf60");
      }
    }
    if (!end) {
      c.save();
      c.translate(x, 550);
      if (shield.left) {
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
      box(-3, -8, 6, 13, 3, missiles.left ? missiles.color : "#244a9b");
      if (spread.left) for (let side = -1; side <= 1; side += 2) disc(side * 11, 5, 3, spread.color);
      c.restore();
    }
    label("Wave " + wave, 47, 19, 15);
    label("♥ ".repeat(lives), 311, 19, 18, "#ff7798");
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
        burst(x, 550, "#83f7ff", 54);
        burst(x, 550, "#ff986a", 38);
      }
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, 360, 600);
    background(wave, lives === 1);
    for (const s of stars) {
      c.fillStyle = s.z > 0.7 ? "#96a2d0" : "#484e7d";
      c.fillRect(s.x, (s.y + time * (6 + 22 * s.z)) % 600, 1 + s.z, 1 + s.z);
    }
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
