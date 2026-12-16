import type { StartGame } from "../types";

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 600), left = (w - 360 * scale) / 2;
  c.translate(left, (h - 600 * scale) / 2);
  c.scale(scale, scale);
  c.textAlign = "center";
  c.textBaseline = "middle";
  const aqua = "#5df7e0", coral = "#ff7890", gold = "#ffda72";
  const court = c.createLinearGradient(0, 0, 0, 600);
  court.addColorStop(0, "#391c36");
  court.addColorStop(.48, "#12172e");
  court.addColorStop(1, "#103945");
  const keys = new Set<string>();
  const clamp = (v: number, r: number) => Math.max(r, Math.min(360 - r, v));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sparks = Array.from({ length: 200 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "",
  }));
  let live = 0, freeze = 0;
  function ball(x: number, y: number, vx: number, vy: number) {
    return { x, y, vx, vy, trail: new Float32Array(28), length: 0, hold: 0, origin: 0, bend: 1 };
  }
  const balls = [ball(180, 300, 0, 0)];
  const powers = ["Wide paddle", "Overdrive", "Twin ball", "Curve shot", "Ghost ball", "Wall", "Magnet paddle", "Fireball"];
  const icons = ["↔", "»", "••", "↶", "◌", "▥", "∪", "✹"];
  const colors = [gold, "#78beff", aqua, "#e493ff", "#b2acff", "#88ff93", "#ff8cbd", "#ff884a"];
  const durations = [7, 5, 8, 7, 7, 9, 8, 9], timers = new Float32Array(8);
  const order = [3, 5, 6, 7, 4, 0, 1, 2];
  let cooldown = 0, shrink = 0, notice = 0, acquired = 0, fever = 0;
  let ripple = 1, ringX = 0, ringY = 0, ringColor = aqua;
  const cpuRadius = () => shrink > 0 ? 24 : 42;
  const ghost = () => timers[4] > 0 && Math.sin(time * 6) < .25;
  const danger = c.createRadialGradient(180, 300, 152, 180, 300, 348);
  danger.addColorStop(0, "#ff245500");
  danger.addColorStop(1, "#ff24558c");
  let player = 180, target = 180, cpu = 180, points = 0, opponent = 0, score = 0;
  let rally = 0, level = 1, radius = 42, pickup = -1, power = 0, px = 0;
  let bottomHit = 0, topHit = 0, shake = 0, pop = "", popTime = 0, popY = 0;
  let goalColor = aqua;
  let time = 0, last = performance.now(), frame = 0, delay = 0, pointer = -1;
  let started = false, finished = false;

  function burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n && live < sparks.length; i++) {
      const a = Math.random() * Math.PI * 2, speed = Math.random() * (n > 30 ? 390 : 180);
      const p = sparks[live++];
      p.x = x; p.y = y; p.color = color;
      p.vx = Math.cos(a) * speed; p.vy = Math.sin(a) * speed; p.life = .25 + Math.random() * .4;
    }
  }

  function popup(s: string, y: number) {
    pop = s;
    popY = y;
    popTime = .78;
  }

  function serve(direction: number) {
    rally = timers[2] = 0;
    pickup = -1;
    level = 1 + Math.floor((points + opponent) / 2);
    const speed = 305 + level * 19;
    const vx = (Math.random() < .5 ? -1 : 1) * (100 + Math.random() * 85);
    balls.length = 0;
    balls.push(ball(180, 300, vx, direction * Math.sqrt(speed * speed - vx * vx)));
    delay = .93;
  }

  function goal(b: ReturnType<typeof ball>) {
    const won = b.y < 0;
    freeze = .07;
    shake = .32;
    goalColor = won ? aqua : coral;
    burst(b.x, won ? 18 : 582, goalColor, 95);
    impact(b.x, won ? 18 : 582, goalColor);
    const value = fever > 0 ? 200 : 100;
    if (won) {
      points++;
      score += value;
      setScore(score);
    } else opponent++;
    popup(won ? "Goal!  +" + value : "CPU scores", 390);
    if (points === 7 || opponent === 7) {
      finished = true;
      delay = .92;
      balls.length = 0;
      pickup = -1;
    } else serve(won ? -1 : 1);
  }

  function impact(x: number, y: number, color: string) {
    ripple = 0; ringX = x; ringY = y; ringColor = color;
  }

  function aimAngle(b: ReturnType<typeof ball>) {
    return Math.max(-1, Math.min(1, (player - b.origin) / 72));
  }

  function update(b: ReturnType<typeof ball>, dt: number) {
    if (b.hold > 0) {
      b.x = player;
      b.y = 532;
      b.length = 0;
      b.hold -= dt;
      if (b.hold > 0 && timers[6] > 0) return;
      const speed = Math.hypot(b.vx, b.vy), angle = aimAngle(b);
      b.vx = speed * Math.sin(angle);
      b.vy = -speed * Math.cos(angle);
      b.hold = 0;
    }
    b.trail.copyWithin(2, 0, 26);
    b.trail[0] = b.x;
    b.trail[1] = b.y;
    b.length = Math.min(14, b.length + 1);
    const prev = b.y;
    if (timers[3] && b.vy < 0) {
      const speed = Math.hypot(b.vx, b.vy);
      b.vx = Math.max(-speed * .86, Math.min(speed * .86, b.vx + dt * b.bend * 370));
      b.vy = -Math.sqrt(speed * speed - b.vx * b.vx);
    }
    if (timers[1] && b.vy < 0) dt *= 1.35;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < 8 || b.x > 352) {
      b.x = b.x < 8 ? 16 - b.x : 704 - b.x;
      b.vx *= -1;
      b.bend *= -1;
      burst(b.x, b.y, "#b5cbff", 5);
    }
    const down = b.vy > 0, wall = down ? 533 : 57;
    const offset = b.x - (down ? player : cpu);
    const reach = (down ? radius : cpuRadius()) + 6;
    if ((down ? prev <= wall && b.y >= wall : prev >= wall && b.y <= wall) && Math.abs(offset) <= reach) {
      b.y = 2 * wall - b.y;
      const speed = Math.min(685, Math.hypot(b.vx, b.vy) * 1.052);
      const angle = offset / reach * 1.08;
      b.vx = speed * Math.sin(angle);
      b.vy = (down ? -1 : 1) * speed * Math.cos(angle);
      if (down) {
        bottomHit = .18;
        b.bend = offset < 0 ? 1 : -1;
        if (timers[6]) {
          b.hold = .85;
          b.origin = player;
          b.x = player; b.y = 532;
        }
      } else {
        topHit = .18;
        if (timers[7]) shrink = timers[7];
      }
      const ink = down ? aqua : timers[7] ? colors[7] : coral;
      impact(b.x, wall, ink);
      burst(b.x, wall, ink, 18);
      rally++;
      if (rally % 8 === 0) fever = 5;
      if (rally % 4 === 0) {
        freeze = .045;
        const bonus = Math.min(5, rally / 4) * (fever > 0 ? 20 : 10);
        score += bonus;
        setScore(score);
        popup("Rally ×" + rally + "  +" + bonus, 438);
      }
      if (down && pickup < 0 && cooldown <= 0 && !b.hold) {
        pickup = order[power++ % order.length];
        const crossing = b.x + (300 - b.y) * b.vx / b.vy;
        px = clamp(352 - Math.abs(((crossing - 8 + 688) % 688) - 344), 19);
      }
    }
    if (timers[5] && down && prev < 559 && b.y >= 559) {
      b.y = 1118 - b.y;
      b.vy = -b.vy;
      impact(b.x, 567, colors[5]);
      burst(b.x, 567, colors[5], 30);
      freeze = .045;
    }
    if (pickup >= 0 && (b.x - px) ** 2 + (b.y - 300) ** 2 < 28 ** 2) {
      acquired = pickup;
      timers[pickup] = durations[pickup];
      cooldown = 7 + Math.random() * 4;
      notice = 1.05;
      burst(px, 300, colors[pickup], 30);
      impact(px, 300, colors[pickup]);
      if (pickup === 2) balls.push(ball(b.x, b.y, Math.abs(b.vx) < 75 ? 160 : -b.vx, b.vy));
      pickup = -1;
    }
    if (b.y < -8 || b.y > 608) goal(b);
  }

  function label(s: string, x: number, y: number, size: number, color = "#fff") {
    c.fillStyle = color;
    c.font = "800 " + size + "px system-ui";
    c.fillText(s, x, y);
  }
  function disc(x: number, y: number, r: number, color: string) {
    c.beginPath();
    c.arc(x, y, r, 0, 6.29);
    c.fillStyle = color;
    c.fill();
  }
  function paddle(x: number, y: number, r: number, hit: number, color: string) {
    c.save();
    c.translate(x, y);
    c.scale(1 + hit * .7, 1 - hit * 2.5);
    c.beginPath();
    c.roundRect(-r, -6, r * 2, 12, 6);
    c.strokeStyle = color + "30";
    c.lineWidth = hit ? 11 : 6;
    c.stroke();
    c.fillStyle = hit > .1 ? "#fff" : color;
    c.fill();
    c.fillStyle = "#ffffff99";
    c.fillRect(-r + 6, -4, r * 2 - 12, 2);
    c.restore();
  }

  function draw(dt: number) {
    c.fillStyle = "#0d0f1a";
    c.fillRect(-left / scale, 300 - h / scale / 2, w / scale, h / scale);
    c.save();
    if (!reduced) {
      const hit = bottomHit - topHit;
      c.translate(shake * (17 * Math.sin(time * 96) - 10), shake * (20 * Math.cos(time * 77) - 16) + hit * 12);
      c.scale(1 + shake * .055, 1 + shake * .055);
    }
    c.beginPath();
    c.roundRect(0, 0, 360, 600, 16);
    c.clip();
    c.fillStyle = court;
    c.fillRect(0, 0, 360, 600);
    if (opponent === 6) {
      c.globalAlpha = reduced ? .4 : .4 + Math.sin(time * 5) * .17;
      c.fillStyle = danger;
      c.fillRect(0, 0, 360, 600);
      c.globalAlpha = 1;
    }
    if (fever > 0 || (!reduced && notice > .97) || level > 1) {
      c.fillStyle = !reduced && notice > .97 ? colors[acquired] + "27" :
        fever > 0 ? "#ff954527" : colors[level % 8] + "0b";
      c.fillRect(0, 0, 360, 600);
    }
    if (shake > 0 && !reduced) {
      c.globalAlpha = shake * .6;
      c.fillStyle = goalColor;
      c.fillRect(0, 0, 360, 600);
      c.globalAlpha = 1;
    }
    c.fillStyle = "#bbdcff0c";
    for (let i = 0; i < 360; i += 36) c.fillRect(i, 0, 1, 600);
    for (let i = time * 11 % 36; i < 600; i += 36) c.fillRect(0, i, 360, 1);
    c.strokeStyle = "#bdc9ff30";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(180, 300, 62, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#bdc9ff52";
    for (let i = 4; i < 360; i += 16) c.fillRect(i, 299, 8, 2);
    paddle(cpu, 43, cpuRadius(), topHit, shrink > 0 ? colors[7] : coral);
    paddle(player, 547, radius, bottomHit, timers[6] ? colors[6] : timers[0] ? gold : aqua);
    if (timers[5]) {
      c.fillStyle = colors[5] + "40"; c.fillRect(0, 561, 360, 10);
      c.fillStyle = colors[5]; c.fillRect(0, 565, 360, 3);
    }
    if (!started) {
      label("PING", 180, 142 + Math.sin(time * 2) * 4, 39, coral);
      label("SHOWDOWN", 180, 186 + Math.sin(time * 2) * 4, 39, aqua);
      c.globalAlpha = .82 + .18 * Math.sin(time * 4);
      label("Tap to start", 180, 421, 23);
      c.globalAlpha = 1;
      label("Drag to move  ·  First to 7", 180, 458, 16, "#bdcee9");
      balls[0].x = 180 + 42 * Math.sin(time * 2);
      balls[0].y = 300 + 37 * Math.cos(time * 2);
    } else {
      label("CPU   " + opponent, 180, 91, 21, coral);
      label("YOU   " + points, 180, 498, 21, aqua);
      label("Level " + level, 46, 584, 14, "#c6ceff");
      label("Rally " + rally, 314, 584, 14, "#c6ceff");
      let slot = 0;
      for (let i = 0; i < 8; i++) if (timers[i]) {
        const cx = 122 + slot++ * 57;
        label(icons[i] + " " + Math.ceil(timers[i]), cx, 581, 15, colors[i]);
        c.fillStyle = colors[i];
        c.fillRect(cx - 22, 592, 44 * timers[i] / durations[i], 3);
      }
      if (fever > 0) {
        label("FEVER ×2", 180, 15, 15, gold);
        c.fillStyle = gold; c.fillRect(141, 26, fever * 15.6, 3);
      }
      if (notice > 0) label(powers[acquired] + "!", 180, 142, 21, colors[acquired]);
      if (delay > 0 && !finished) label("Level " + level, 180, 210, 23);
      if (pickup >= 0) {
        disc(px, 300, 23 + 2 * Math.sin(time * 6), colors[pickup] + "45");
        disc(px, 300, 17, colors[pickup]);
        label(icons[pickup], px, 299, 20, "#291c38");
      }
    }
    for (const b of balls) {
      if (b.hold > 0) {
        label("Drag to aim", 180, 429, 17, colors[6]);
        const angle = aimAngle(b);
        for (let n = 1; n < 9; n++) disc(player + n * 11 * Math.sin(angle), 532 - n * 11 * Math.cos(angle), 2.5, colors[6]);
      }
      c.globalCompositeOperation = "lighter";
      const color = timers[7] ? colors[7] : timers[3] ? colors[3] : timers[1] ? colors[1] : b.vy < 0 ? aqua : coral;
      const fade = ghost() && b.vy < 0 ? .4 : 1;
      for (let i = b.length - 1; i >= 0; i--) {
        c.globalAlpha = (.55 - i * .04) * fade;
        disc(b.trail[i * 2], b.trail[i * 2 + 1], 8 - i * .52, color);
      }
      c.globalAlpha = fade;
      disc(b.x, b.y, 14, color + "62");
      disc(b.x, b.y, 8, "#fff");
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    }
    c.save();
    c.globalCompositeOperation = "lighter";
    if (ripple < .42) {
      c.globalAlpha = 1 - ripple / .42;
      c.strokeStyle = ringColor;
      c.lineWidth = 3;
      c.beginPath(); c.arc(ringX, ringY, 9 + ripple * 225, 0, 6.29); c.stroke();
    }
    for (let i = live - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      c.globalAlpha = Math.min(1, p.life * 3);
      c.strokeStyle = p.color;
      c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .038, p.y - p.vy * .038); c.stroke();
      if ((p.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = p;
      }
    }
    c.restore();
    if (popTime > 0) {
      c.globalAlpha = Math.min(1, popTime * 4);
      c.translate(180, popY - (.78 - popTime) * 34);
      const punch = Math.max(0, popTime - .57);
      c.rotate(reduced ? 0 : -punch * .32);
      label(pop, 0, 0, 20 + punch * 29 + Math.min(5, rally / 4), fever > 0 ? "#ff9558" : gold);
    }
    c.restore();
  }

  function tick(now: number) {
    const elapsed = Math.min(.033, (now - last) / 1000);
    const dt = freeze > 0 ? 0 : elapsed * (shake > .16 ? .54 : 1);
    freeze -= elapsed;
    last = now;
    time += dt;
    delay -= dt;
    notice -= dt; ripple += dt;
    if (delay <= 0) {
      cooldown -= dt; fever -= dt; shrink -= dt;
      for (let j = 0; j < timers.length; j++) timers[j] = Math.max(0, timers[j] - dt);
      if (!timers[2] && balls.length > 1) balls.length = 1;
    }
    shake = Math.max(0, shake - dt);
    popTime -= dt;
    topHit = Math.max(0, topHit - dt);
    bottomHit = Math.max(0, bottomHit - dt);
    if (finished && delay <= 0) {
      cleanup();
      gameOver(points === 7 ? "You win!" : "CPU wins");
      return;
    }
    if (started && !finished) {
      radius += ((timers[0] ? 68 : 42) - radius) * (1 - Math.exp(-dt * 16));
      const steer = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
      target = clamp(target + steer * 510 * dt, radius);
      player = clamp(player + (target - player) * (1 - Math.exp(-dt * 35)), radius);
      let aim = 180, closest = 601;
      for (const b of balls) {
        if (b.vy < 0 && b.y < closest && !b.hold && !ghost()) {
          closest = b.y;
          aim = b.x + (29 - level * 2) * Math.sin(time * 4);
        }
      }
      const step = (178 + level * 15) * dt;
      cpu = clamp(cpu + Math.max(-step, Math.min(step, aim - cpu)), cpuRadius());
      if (delay <= 0) for (let i = balls.length - 1; i >= 0 && delay <= 0; i--) update(balls[i], dt);
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }
  function begin() {
    if (started) return;
    started = true;
    serve(1);
  }
  function drag(e: PointerEvent) {
    e.preventDefault();
    if (e.type === "pointerdown") {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      begin();
    }
    if (pointer !== e.pointerId) return;
    if (e.type === "pointerup" || e.type === "pointercancel") pointer = -1;
    else target = clamp((e.clientX - canvas.getBoundingClientRect().left - left) / scale, radius);
  }
  function key(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    e.preventDefault();
    if (e.type === "keydown") {
      keys.add(e.key);
      begin();
    } else keys.delete(e.key);
  }
  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const event of events) canvas.removeEventListener(event, drag);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
  }
  for (const event of events) canvas.addEventListener(event, drag);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
