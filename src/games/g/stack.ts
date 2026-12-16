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
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sparks = Array.from({ length: 200 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "",
  }));
  let live = 0, freeze = 0;
  const powers = ["Slow-mo", "Wide block", "Auto-perfect", "Laser guide"];
  const icons = ["◷", "↔", "✦", "⌖"], colors = ["#77dcff", "#87ffbc", "#ffe381", "#ff86b8"];
  const drops = [0, 0, 0, 0], charges = [3, 1, 1, 4];
  let rewards = 0, reward = 0, notice = 0, fever = 0, ripple = 1, rippleY = 0, kick = 0;
  const aura = c.createRadialGradient(180, 0, 8, 180, 0, 184);
  aura.addColorStop(0, "#8a69ff");
  aura.addColorStop(1, "#7649fc00");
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
    const effect = b === moving ? drops[2] ? 2 : drops[1] ? 1 : drops[0] ? 0 : -1 : -1;
    c.strokeStyle = effect >= 0 ? colors[effect] : "#ffffff69";
    c.lineWidth = effect >= 0 ? 3 : 1.2;
    c.stroke();
    if (!reduced && b.level === count && age < .25) {
      c.globalAlpha = .85 - age * 3.4;
      c.fillStyle = "#fff";
      c.fill();
    }
    c.restore();
  }

  function drop() {
    if (lost || freeze > 0) return;
    if (!started) {
      started = true;
      moving.x = 0;
      direction = 1;
      return;
    }
    const base = blocks[blocks.length - 1];
    if (drops[2]) moving.x = base.x;
    const wide = drops[1] > 0;
    const delta = moving.x - base.x + (moving.width - base.width) / 2, offset = Math.abs(delta);
    const perfect = offset <= 5.5;
    const overlap = Math.min(moving.x + moving.width, base.x + base.width) - Math.max(moving.x, base.x);
    for (let j = 0; j < 4; j++) if (drops[j]) drops[j]--;
    kick = Math.sign(delta);
    age = 0;
    if (!perfect && (!wide || overlap <= 0)) {
      const size = moving.width - Math.max(0, overlap);
      const cut = slab(delta < 0 ? moving.x : moving.x + moving.width - size, size, count + 1);
      cuts.push({ block: cut, dx: 0, dy: 0, vx: Math.sign(delta) * 125, vy: -65, angle: 0 });
      lost = overlap <= 0;
    }
    streak = perfect ? streak + 1 : 0;
    if (perfect || lost) freeze = .055;
    if (perfect) {
      ripple = 0;
      rippleY = y(base) + base.width * .115 - scroll;
      if (streak % 2 === 0) {
        reward = rewards++ % powers.length;
        drops[reward] = charges[reward];
        notice = 1.05;
      }
      if (streak % 4 === 0) fever = 5;
    }
    for (let i = 0; i < (lost ? 65 : perfect ? 38 : 17) && live < sparks.length; i++) {
      const a = perfect || lost ? moving.width * Math.random() : delta < 0 ? offset : overlap;
      const p = sparks[live++];
      p.x = moving.x + 6 + a; p.y = y(moving) + a * .23;
      p.vx = Math.random() * 260 - 130; p.vy = -Math.random() * 240;
      p.life = .35 + Math.random() * .42;
      p.color = notice === 1.05 ? colors[reward] : perfect ? "#fff3ab" : moving.top;
    }
    if (lost) return;
    const width = wide ? 185 : perfect ? Math.min(185, base.width + Math.min(streak * 2, 10)) : overlap;
    const x = perfect ? Math.max(0, Math.min(300 - width, base.x - (width - base.width) / 2)) : wide ? moving.x : Math.max(base.x, moving.x);
    blocks.push(slab(x, width, ++count));
    if (blocks.length > limit + 10) blocks.shift();
    bonus = (streak ? 20 * streak : 10) * (fever > 0 ? 2 : 1);
    score += bonus;
    setScore(score);
    direction = count % 2 ? -1 : 1;
    const nextWidth = drops[1] ? 185 : width;
    moving = slab(direction === 1 ? 0 : 300 - nextWidth, nextWidth, count + 1);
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
    const shake = reduced ? 0 : impact * (lost ? 9 : streak ? 3 : 1);
    c.save();
    c.translate(shake * (Math.sin(age * 86) + kick * .4 - .5), shake * (Math.cos(age * 99) - .8));
    c.scale(1 + shake * .003, 1 + shake * .003);
    const base = blocks[blocks.length - 1];
    c.save();
    c.globalCompositeOperation = "lighter";
    c.fillStyle = fever > 0 ? "#ff75361f" : !reduced && notice > .97 ? colors[reward] + "22" : base.top + "0a";
    c.fillRect(0, 0, 360, height);
    c.translate(0, y(base) + 35);
    c.globalAlpha = Math.min(.55, count * .018 + impact * .25);
    c.fillStyle = aura;
    c.fillRect(0, -184, 360, 368);
    c.restore();
    for (const b of blocks) block(b, 0, b.level === count ? -Math.cos(age * 25) * impact * 5 : 0);
    if (ripple < .65) {
      c.save();
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 1 - ripple / .65;
      c.strokeStyle = "#ffdf80";
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(base.x + 30 + base.width / 2, rippleY + scroll + ripple * 350, base.width / 2 + ripple * 100 + 20, 24 + ripple * 23, 0, 0, 6.29);
      c.stroke();
      c.restore();
    }
    if (drops[3] && !lost) {
      c.strokeStyle = colors[3];
      c.lineWidth = 2;
      c.beginPath();
      for (let edge = 0; edge <= 1; edge++) {
        const x = 6 + base.x + edge * base.width, yy = y(base) + edge * base.width * .23;
        c.moveTo(x, yy - 76); c.lineTo(x, yy);
        c.lineTo(x + 48, yy - 30);
      }
      c.stroke();
    }
    if (drops[2] && !lost) {
      c.globalAlpha = .48;
      block(moving, base.x - moving.x, (base.x - moving.x) * .23);
      c.globalAlpha = 1;
    }
    if (!lost) block(moving, 0, -Math.max(0, 1 - age * 6) * 16);
    for (let i = cuts.length - 1; i >= 0; i--) {
      const cut = cuts[i];
      cut.dx += cut.vx * dt;
      cut.dy += (cut.vy += 1160 * dt) * dt;
      cut.angle += cut.vx * .032 * dt;
      block(cut.block, cut.dx, cut.dy, cut.angle);
      if (cut.dy > height + 180) cuts.splice(i, 1);
    }
    c.globalCompositeOperation = "lighter";
    for (let i = live - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += (p.vy += dt * 600) * dt;
      c.globalAlpha = Math.min(1, p.life * 3);
      c.strokeStyle = p.color;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .035, p.y - p.vy * .035);
      c.stroke();
      if ((p.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = p;
      }
    }
    c.restore();
    if (!started) {
      label("SKYSCRAPER SNAP", height * .24 + Math.sin(time * 2) * 4, 28, "#7effe6");
      label("Line up the edges to grow", height * .24 + 45, 16, "#c0c8ed");
      c.globalAlpha = .82 + Math.sin(time * 4) * .18;
      label("Tap to start", height * .47, 23);
    } else {
      label("Level " + wave(), 25, 17, "#a8b7f9");
      label(String(count), 78, 45 + impact * 4);
      let slot = 0, active = fever > 0 ? 1 : 0;
      for (let i = 0; i < 4; i++) if (drops[i]) active++;
      for (let i = 0; i < 5; i++) {
        const ratio = i === 4 ? fever / 5 : drops[i] / charges[i];
        if (!(ratio > 0)) continue;
        const color = i === 4 ? "#ffa057" : colors[i];
        c.save();
        c.translate((slot++ - (active - 1) / 2) * 79, 0);
        c.fillStyle = color + "24";
        c.beginPath();
        c.roundRect(144, 107, 72, 29, 10); c.fill();
        label(i === 4 ? "FEVER ×2" : icons[i] + " " + drops[i], 119, 14, color);
        c.fillStyle = color;
        c.fillRect(153, 130, ratio * 54, 3);
        c.restore();
      }
      if (notice > 0 && !lost) {
        c.save();
        c.translate(109, -48);
        label(powers[reward] + "!", 119, 16, colors[reward]);
        c.restore();
      }
      if (!count && !lost) label("Tap to drop", height * .43, 22, "#7effe6");
      if (lost) label("Missed!", 135, 25, "#ff91a7");
      else if (age < .85) {
        c.globalAlpha = Math.min(1, (.85 - age) * 4);
        c.translate(180, 156);
        c.rotate(reduced ? 0 : -impact * .08);
        c.translate(-180, 0);
        label((streak ? "Perfect ×" + streak + "   " : "") + "+" + bonus, 0, 18 + Math.min(streak, 5) + impact * 5, fever > 0 ? "#ffaf78" : streak ? "#ffe595" : "#fff");
      }
    }
    c.restore();
  }

  function tick(now: number) {
    const elapsed = Math.min(.04, (now - last) / 1000);
    const dt = freeze > 0 ? 0 : elapsed * (age < .18 && (lost || streak >= 4) ? .62 : 1);
    freeze -= elapsed;
    ripple += dt; notice -= dt; fever -= dt;
    last = now;
    time += dt;
    age += dt;
    scroll += (Math.max(0, count - limit) * step - scroll) * (1 - Math.exp(-dt * 9));
    if (!lost) {
      const end = 300 - moving.width;
      moving.x += direction * Math.min(340, started ? 112 + (wave() - 1) * 30 + count % 8 * 5 : 68) * dt * (drops[0] ? .55 : 1);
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
