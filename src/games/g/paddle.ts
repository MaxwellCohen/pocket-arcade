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
  const sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
  function ball(x: number, y: number, vx: number, vy: number) {
    return { x, y, vx, vy, trail: new Float32Array(20), length: 0 };
  }
  const balls = [ball(180, 300, 0, 0)];
  const powers = ["Wide paddle", "Overdrive", "Twin ball"];
  const icons = ["↔", "»", "••"];
  let player = 180, target = 180, cpu = 180, points = 0, opponent = 0, score = 0;
  let rally = 0, level = 1, wide = 0, radius = 42, pickup = -1, power = 0, px = 0;
  let bottomHit = 0, topHit = 0, shake = 0, pop = "", popTime = 0, popY = 0;
  let goalColor = aqua;
  let time = 0, last = performance.now(), frame = 0, delay = 0, pointer = -1;
  let started = false, finished = false;

  function burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n && sparks.length < 160; i++) {
      const a = Math.random() * Math.PI * 2, speed = Math.random() * (n > 30 ? 390 : 180);
      sparks.push({ x, y, color, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: .25 + Math.random() * .4 });
    }
  }

  function popup(s: string, y: number) {
    pop = s;
    popY = y;
    popTime = .78;
  }

  function serve(direction: number) {
    rally = wide = 0;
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
    shake = .32;
    goalColor = won ? aqua : coral;
    burst(b.x, won ? 18 : 582, goalColor, 95);
    if (won) {
      points++;
      score += 100;
      setScore(score);
    } else opponent++;
    popup(won ? "Goal!  +100" : "CPU scores", 390);
    if (points === 7 || opponent === 7) {
      finished = true;
      delay = .92;
      balls.length = 0;
      pickup = -1;
    } else serve(won ? -1 : 1);
  }

  function update(b: ReturnType<typeof ball>, dt: number) {
    b.trail.copyWithin(2, 0, 18);
    b.trail[0] = b.x;
    b.trail[1] = b.y;
    b.length = Math.min(10, b.length + 1);
    const prev = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < 8 || b.x > 352) {
      b.x = b.x < 8 ? 16 - b.x : 704 - b.x;
      b.vx *= -1;
      burst(b.x, b.y, "#b5cbff", 5);
    }
    const down = b.vy > 0, wall = down ? 533 : 57;
    const offset = b.x - (down ? player : cpu);
    const reach = (down ? radius : 42) + 6;
    if ((down ? prev <= wall && b.y >= wall : prev >= wall && b.y <= wall) && Math.abs(offset) <= reach) {
      b.y = 2 * wall - b.y;
      const speed = Math.min(685, Math.hypot(b.vx, b.vy) * 1.052);
      const angle = offset / reach * 1.08;
      b.vx = speed * Math.sin(angle);
      b.vy = (down ? -1 : 1) * speed * Math.cos(angle);
      if (down) bottomHit = .18;
      else topHit = .18;
      burst(b.x, wall, down ? aqua : coral, 18);
      rally++;
      if (rally % 4 === 0) {
        const bonus = Math.min(5, rally / 4) * 10;
        score += bonus;
        setScore(score);
        popup("Rally ×" + rally + "  +" + bonus, 438);
      }
      if (down && pickup < 0 && balls.length === 1 && (rally <= 2 || rally % 5 === 0)) {
        pickup = power++ % 3;
        px = 65 + Math.random() * 230;
      }
    }
    if (pickup >= 0 && (b.x - px) ** 2 + (b.y - 300) ** 2 < 27 ** 2) {
      burst(px, 300, gold, 30);
      popup(powers[pickup], 369);
      if (pickup === 0) wide = 7;
      else if (pickup === 1) {
        const factor = Math.min(1.35, 710 / Math.hypot(b.vx, b.vy));
        b.vx *= factor;
        b.vy *= factor;
      } else balls.push(ball(b.x, b.y, Math.abs(b.vx) < 75 ? 160 : -b.vx, b.vy));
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
    c.shadowColor = color;
    c.shadowBlur = hit ? 18 : 7;
    c.fillStyle = hit > .1 ? "#fff" : color;
    c.fill();
    c.shadowBlur = 0;
    c.fillStyle = "#ffffff99";
    c.fillRect(-r + 6, -4, r * 2 - 12, 2);
    c.restore();
  }

  function draw(dt: number) {
    c.fillStyle = "#0d0f1a";
    c.fillRect(-left / scale, 300 - h / scale / 2, w / scale, h / scale);
    c.save();
    c.translate(shake * 17 * Math.sin(time * 96), shake * 20 * Math.cos(time * 77));
    c.beginPath();
    c.roundRect(0, 0, 360, 600, 16);
    c.clip();
    c.fillStyle = court;
    c.fillRect(0, 0, 360, 600);
    if (shake > 0) {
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
    paddle(cpu, 43, 42, topHit, coral);
    paddle(player, 547, radius, bottomHit, wide > 0 ? gold : aqua);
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
      label("Level " + level, 61, 578, 15, "#c6ceff");
      label("Rally " + rally, 300, 578, 15, "#c6ceff");
      if (wide > 0) label("Wide " + Math.ceil(wide), 180, 578, 15, gold);
      if (delay > 0 && !finished) label("Level " + level, 180, 210, 23);
      if (pickup >= 0) {
        disc(px, 300, 21 + 2 * Math.sin(time * 6), "#ffcc4a38");
        disc(px, 300, 17, gold);
        label(icons[pickup], px, 299, 20, "#291c38");
      }
    }
    for (const b of balls) {
      for (let i = b.length - 1; i >= 0; i--) {
        c.globalAlpha = .54 - i * .055;
        disc(b.trail[i * 2], b.trail[i * 2 + 1], 7 - i * .6, b.vy < 0 ? aqua : coral);
      }
      c.globalAlpha = 1;
      disc(b.x, b.y, 13, "#ffffff28");
      disc(b.x, b.y, 8, "#fff");
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      c.globalAlpha = Math.min(1, p.life * 3);
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 3, 4);
      if ((p.life -= dt) <= 0) sparks.splice(i, 1);
    }
    if (popTime > 0) {
      c.globalAlpha = Math.min(1, popTime * 4);
      label(pop, 180, popY - (.78 - popTime) * 34, 20, gold);
    }
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.min(.033, (now - last) / 1000);
    last = now;
    time += dt;
    delay -= dt;
    wide = Math.max(0, wide - dt);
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
      radius += ((wide ? 68 : 42) - radius) * (1 - Math.exp(-dt * 16));
      const steer = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
      target = clamp(target + steer * 510 * dt, radius);
      player = clamp(player + (target - player) * (1 - Math.exp(-dt * 35)), radius);
      let aim = 180, closest = 601;
      for (const b of balls) {
        if (b.vy < 0 && b.y < closest) {
          closest = b.y;
          aim = b.x + (29 - level * 2) * Math.sin(time * 4);
        }
      }
      const step = (178 + level * 15) * dt;
      cpu = clamp(cpu + Math.max(-step, Math.min(step, aim - cpu)), 42);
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
