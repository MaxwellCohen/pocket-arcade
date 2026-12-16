import type { StartGame } from "../types";

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 560);
  const height = Math.min(740, h / scale);
  const step = 22, floor = height - 82, limit = Math.floor((floor - 255) / step);
  c.translate(w / 2, h / 2);
  c.scale(scale, scale);
  c.translate(-180, -height / 2);
  c.textAlign = "center";
  c.textBaseline = "middle";
  const bg = c.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, "#0d0f1a");
  bg.addColorStop(.42, "#171a39");
  bg.addColorStop(.82, "#302359");
  bg.addColorStop(1, "#0d0f1a");
  const stars = Array.from({ length: 80 }, () => ({
    x: Math.random() * 360, y: Math.random() * height, speed: Math.random() * 8 + 3,
  }));
  function slab(x: number, width: number, level: number) {
    const hue = (170 + level * 13) % 360;
    const face = c.createLinearGradient(0, 0, width, width * .23);
    face.addColorStop(0, "hsl(" + hue + " 79% 59%)");
    face.addColorStop(1, "hsl(" + (hue + 18) + " 74% 41%)");
    return { x, width, level, face, top: "hsl(" + hue + " 92% 77%)", side: "hsl(" + (hue + 22) + " 65% 33%)" };
  }
  type Block = ReturnType<typeof slab>;
  const blocks = [slab(64, 172, 0)];
  const cuts: { block: Block; dx: number; dy: number; vx: number; vy: number; angle: number }[] = [];
  const sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
  let moving = slab(0, 172, 1), direction = 1, count = 0, scroll = 0, streak = 0;
  let score = 0, bonus = 0, age = 1, time = 0, last = performance.now(), frame = 0;
  let started = false, lost = false;
  const y = (b: Block) => floor - b.level * step + scroll + (b.x - 150) * .23;
  const wave = () => 1 + Math.floor(count / 8);

  function block(b: Block, dx = 0, dy = 0, angle = 0) {
    const a = b.width, rise = a * .23;
    c.save();
    c.translate(6 + b.x + dx + a / 2 + 24, y(b) + dy + rise / 2);
    c.rotate(angle);
    c.translate(-a / 2 - 24, -rise / 2);
    c.fillStyle = b.side;
    c.beginPath();
    c.moveTo(a, rise);
    c.lineTo(a + 48, rise - 30);
    c.lineTo(a + 48, rise - 30 + step);
    c.lineTo(a, rise + step);
    c.fill();
    c.fillStyle = b.face;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(a, rise);
    c.lineTo(a, rise + step + .5);
    c.lineTo(0, step + .5);
    c.fill();
    c.fillStyle = b.top;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(48, -30);
    c.lineTo(a + 48, rise - 30);
    c.lineTo(a, rise);
    c.closePath();
    c.fill();
    c.strokeStyle = "#ffffff69";
    c.lineWidth = 1.2;
    c.stroke();
    if (b.level === count && age < .25) {
      c.globalAlpha = .85 - age * 3.4;
      c.fillStyle = "#fff";
      c.fill();
    }
    c.restore();
  }

  function drop() {
    if (lost) return;
    if (!started) {
      started = true;
      moving.x = 0;
      direction = 1;
      return;
    }
    const base = blocks[blocks.length - 1];
    const delta = moving.x - base.x, offset = Math.abs(delta);
    const perfect = offset <= 5.5;
    age = 0;
    if (!perfect) {
      const size = Math.min(offset, base.width);
      const cut = slab(delta < 0 ? moving.x : moving.x + base.width - size, size, count + 1);
      cuts.push({ block: cut, dx: 0, dy: 0, vx: Math.sign(delta) * 125, vy: -65, angle: 0 });
      lost = offset >= base.width;
    }
    streak = perfect ? streak + 1 : 0;
    for (let i = 0; i < (lost ? 65 : perfect ? 32 : 12) && sparks.length < 150; i++) {
      const a = moving.width * Math.random();
      sparks.push({ x: moving.x + 6 + a, y: y(moving) + a * .23, vx: Math.random() * 260 - 130,
        vy: -Math.random() * 240, life: .35 + Math.random() * .42, color: perfect ? "#fff3ab" : moving.top });
    }
    if (lost) return;
    const width = perfect ? Math.min(185, base.width + Math.min(streak * 2, 10)) : base.width - offset;
    const x = perfect ? Math.max(0, Math.min(300 - width, base.x - (width - base.width) / 2)) : Math.max(base.x, moving.x);
    blocks.push(slab(x, width, ++count));
    if (blocks.length > limit + 10) blocks.shift();
    bonus = streak ? 20 * streak : 10;
    score += bonus;
    setScore(score);
    direction = count % 2 ? -1 : 1;
    moving = slab(direction === 1 ? 0 : 300 - width, width, count + 1);
  }

  function label(s: string, py: number, size: number, color = "#fff") {
    c.fillStyle = color;
    c.font = "800 " + size + "px system-ui";
    c.fillText(s, 180, py);
  }

  function draw(dt: number) {
    c.fillStyle = bg;
    c.fillRect(180 - w / scale / 2, (height - h / scale) / 2, w / scale, h / scale);
    c.save();
    c.beginPath();
    c.rect(0, 0, 360, height);
    c.clip();
    for (const s of stars) {
      c.fillStyle = s.speed > 8 ? "#c3cfff96" : "#acbfff40";
      c.fillRect(s.x, (s.y + time * s.speed + scroll / 4) % height, 1.6, 1.6);
    }
    const impact = Math.max(0, 1 - age * 5);
    const shake = impact * (lost ? 9 : streak ? 3 : 1);
    c.translate(shake * Math.sin(age * 86), shake * Math.cos(age * 99));
    for (const b of blocks) block(b, 0, b.level === count ? -Math.cos(age * 25) * impact * 5 : 0);
    if (!lost) block(moving, 0, -Math.max(0, 1 - age * 6) * 16);
    for (let i = cuts.length - 1; i >= 0; i--) {
      const cut = cuts[i];
      cut.dx += cut.vx * dt;
      cut.dy += (cut.vy += 1160 * dt) * dt;
      cut.angle += cut.vx * .032 * dt;
      block(cut.block, cut.dx, cut.dy, cut.angle);
      if (cut.dy > height + 180) cuts.splice(i, 1);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += (p.vy += dt * 600) * dt;
      c.globalAlpha = Math.min(1, p.life * 3);
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 3, 5);
      if ((p.life -= dt) <= 0) sparks.splice(i, 1);
    }
    c.globalAlpha = 1;
    if (!started) {
      label("SKYSCRAPER SNAP", height * .24 + Math.sin(time * 2) * 4, 28, "#7effe6");
      label("Line up the edges to grow", height * .24 + 45, 16, "#c0c8ed");
      c.globalAlpha = .82 + Math.sin(time * 4) * .18;
      label("Tap to start", height * .47, 23);
    } else {
      label("Level " + wave(), 32, 17, "#a8b7f9");
      label(String(count), 78, 45 + impact * 4);
      if (!count && !lost) label("Tap to drop", height * .43, 22, "#7effe6");
      if (lost) label("Missed!", 135, 25, "#ff91a7");
      else if (age < .85) {
        c.globalAlpha = Math.min(1, (.85 - age) * 4);
        label((streak ? "Perfect ×" + streak + "   " : "") + "+" + bonus, 149 - age * 29, 20, streak ? "#ffe595" : "#fff");
      }
    }
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.min(.04, (now - last) / 1000);
    last = now;
    time += dt;
    age += dt;
    scroll += (Math.max(0, count - limit) * step - scroll) * (1 - Math.exp(-dt * 9));
    if (!lost) {
      const end = 300 - moving.width;
      moving.x += direction * Math.min(340, started ? 112 + (wave() - 1) * 30 + count % 8 * 5 : 68) * dt;
      if (moving.x > end || moving.x < 0) {
        moving.x = moving.x < 0 ? -moving.x : end * 2 - moving.x;
        direction *= -1;
      }
    } else if (age > .88) {
      cleanup();
      gameOver("Tower · " + count + " blocks");
      return;
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    drop();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) drop();
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
