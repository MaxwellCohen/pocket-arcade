import type { GameMeta, StartGame } from "../types";
import { C, Combo, Fx, backdrop, hud, powerRow, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Stack as high as you can. Perfect snaps grow the block." },
    { id: "narrow", name: "Narrow", desc: "You start with a thin block. Every point counts double." },
    { id: "speed", name: "Speed", desc: "The block slides faster with every floor." },
  ],
  howTo: ["Tap to drop the sliding block.", "Overhang gets cut off, so line up the edges.", "Every sixth block is gold: snap it perfectly to win your width back."],
  keys: ["Space or click to drop"],
};

const DIFF = {
  easy: { speed: 0.7, tol: 12, grow: 3, growCap: 14, perks: 1 },
  normal: { speed: 1.14, tol: 3.1, grow: 1, growCap: 3, perks: 2 },
  hard: { speed: 1.15, tol: 2.9, grow: 1, growCap: 2, perks: 3 },
};

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, skin }) => {
  const D = DIFF[difficulty];
  const narrow = mode === "narrow", fast = mode === "speed";
  const startW = narrow ? 104 : 172, maxW = narrow ? 130 : 185, mult = narrow ? 2 : 1;
  const scale = Math.min(w / 360, h / 560);
  const height = Math.min(740, h / scale);
  const step = 22, floor = height - 82, limit = Math.floor((floor - 255) / step);
  const fx = new Fx();
  const combo = new Combo(99, 1e9, 5);
  const golden = (level: number) => level > 0 && level % 6 === 0;
  function slab(x: number, width: number, level: number) {
    const hue = (170 + level * 13) % 360;
    const face = c.createLinearGradient(0, 0, width, width * .23);
    if (golden(level)) {
      face.addColorStop(0, "#fff3b0");
      face.addColorStop(.4, "#ffc93d");
      face.addColorStop(1, "#d98a12");
      return { x, width, level, face, top: "#ffe98a", side: "#a8640c" };
    }
    if (skin === 1) {
      const h = 198 + (level * 7) % 28;
      face.addColorStop(0, "#f4f8ff");
      face.addColorStop(.35, "hsl(" + h + " 28% 78%)");
      face.addColorStop(1, "hsl(" + h + " 22% 48%)");
      return { x, width, level, face, top: "hsl(" + h + " 18% 92%)", side: "hsl(" + (h + 8) + " 20% 36%)" };
    }
    if (skin === 2) {
      const h = 40 + (level * 4) % 16;
      face.addColorStop(0, "#fff8e0");
      face.addColorStop(.3, "hsl(" + h + " 90% 62%)");
      face.addColorStop(1, "hsl(" + h + " 80% 38%)");
      return { x, width, level, face, top: "hsl(" + h + " 95% 78%)", side: "hsl(" + (h + 8) + " 70% 28%)" };
    }
    face.addColorStop(0, "hsl(" + hue + " 79% 59%)");
    face.addColorStop(1, "hsl(" + (hue + 18) + " 74% 41%)");
    return { x, width, level, face, top: "hsl(" + hue + " 92% 77%)", side: "hsl(" + (hue + 22) + " 65% 33%)" };
  }
  let glitter = 0;
  type Block = ReturnType<typeof slab>;
  const blocks = [slab((300 - startW) / 2, startW, 0)];
  const cuts: { block: Block; dx: number; dy: number; vx: number; vy: number; angle: number }[] = [];
  const powers = ["Slow-mo", "Wide block", "Auto-perfect", "Laser guide"];
  const icons = ["◷", "↔", "✦", "⌖"], colors = [C.info, C.good, C.warn, C.pink];
  const drops = [0, 0, 0, 0], charges = [3, 1, 1, 4];
  let rewards = 0, reward = 0, ripple = 1, rippleY = 0;
  const aura = c.createRadialGradient(180, 0, 8, 180, 0, 184);
  aura.addColorStop(0, theme.a);
  aura.addColorStop(1, theme.a + "00");
  let moving = slab(0, startW, 1), direction = 1, count = 0, scroll = 0;
  let score = 0, age = 1, time = 0, last = performance.now(), frame = 0, ready = 1.15, goShown = false;
  let lost = false, lostAt = 0, lastHaptic = 0;
  const buzz = (k: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(k);
  };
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
    if (golden(b.level) && a > 26) text(c, "★", a / 2, a * .115 + step / 2, 15, "#7a4304");
    if (skin) {
      c.strokeStyle = skin === 1 ? "#ffffffaa" : "#fff6c0aa";
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(8, -1);
      c.lineTo(42, -22);
      c.stroke();
    }
    if (b.level === count && age < .25) {
      c.globalAlpha = .85 - age * 3.4;
      c.fillStyle = "#fff";
      c.fill();
    }
    c.restore();
  }

  function drop() {
    if (isPaused() || lost || ready > 0) return;
    const base = blocks[blocks.length - 1];
    if (drops[2]) moving.x = base.x;
    const wide = drops[1] > 0;
    const delta = moving.x - base.x + (moving.width - base.width) / 2, offset = Math.abs(delta);
    const perfect = offset <= D.tol;
    const overlap = Math.min(moving.x + moving.width, base.x + base.width) - Math.max(moving.x, base.x);
    for (let j = 0; j < 4; j++) if (drops[j]) drops[j]--;
    age = 0;
    if (!perfect && (!wide || overlap <= 0)) {
      const size = moving.width - Math.max(0, overlap);
      const cut = slab(delta < 0 ? moving.x : moving.x + moving.width - size, size, count + 1);
      cuts.push({ block: cut, dx: 0, dy: 0, vx: Math.sign(delta) * 125, vy: -65, angle: 0 });
      lost = overlap <= 0;
    }
    const wx = moving.x + 6 + moving.width / 2 + 24, wy = y(moving) - 30;
    if (perfect) combo.hit();
    else combo.reset();
    if (perfect || lost) fx.hitStop(.055);
    if (lost) {
      lostAt = time;
      fx.impact(wx, wy, C.bad, 1.6);
      fx.burst(wx, wy, moving.top, 50, 260);
      fx.slowMo(.5);
      fx.flash(C.bad);
      buzz("big");
      fx.popup(wx, wy - 20, "MISSED!", C.bad, true);
      return;
    }
    if (perfect) {
      ripple = 0;
      rippleY = y(base) + base.width * .115 - scroll;
      fx.burst(wx, wy, "#fff3ab", 30, 260);
      fx.shake(3 + Math.min(5, combo.count));
      buzz("tap");
      if (combo.count % D.perks === 0) {
        reward = rewards++ % powers.length;
        drops[reward] = charges[reward];
        fx.pickup(wx, wy, powers[reward], colors[reward]);
      }
      if (combo.count % 4 === 0) {
        combo.fever = 5;
        fx.banner("FEVER!", C.gold);
        buzz("big");
      }
    } else {
      fx.burst(wx, wy, moving.top, 14, 180);
      fx.shake(2);
      buzz("hit");
    }
    const rich = perfect && golden(count + 1);
    let width = wide ? maxW : perfect ? Math.min(maxW, base.width + Math.min(combo.count * D.grow, D.growCap)) : overlap;
    if (rich) {
      width = Math.max(width, startW);
      fx.impact(wx, wy, C.gold, 1.2);
      fx.banner("GOLDEN!", C.gold, "Full width again");
      buzz("big");
    }
    const x = perfect ? Math.max(0, Math.min(300 - width, base.x - (width - base.width) / 2)) : wide ? moving.x : Math.max(base.x, moving.x);
    blocks.push(slab(x, width, ++count));
    if (blocks.length > limit + 10) blocks.shift();
    const bonus = ((combo.count ? 20 * combo.count : 10) + (rich ? 100 : 0)) * (combo.fever > 0 ? 2 : 1) * mult;
    score += bonus;
    setScore(score);
    fx.popup(wx, wy - 14, (combo.count ? "PERFECT x" + combo.count + " " : "") + "+" + bonus, combo.fever > 0 ? C.gold : combo.count ? C.warn : C.ink, !!combo.count);
    if (count % 8 === 0) fx.banner("LEVEL " + wave(), theme.a);
    direction = count % 2 ? -1 : 1;
    const nextWidth = drops[1] ? maxW : width;
    moving = slab(direction === 1 ? 0 : 300 - nextWidth, nextWidth, count + 1);
  }

  function draw(dt: number) {
    backdrop(c, w, h, time, theme, { level: count, pulse: combo.fever > 0 ? 1 : 0 });
    c.save();
    c.translate(w / 2, h / 2);
    c.scale(scale, scale);
    c.translate(-180, -height / 2);
    const impact = Math.max(0, 1 - age * 5);
    c.save();
    fx.camera(c, 180, height / 2);
    const base = blocks[blocks.length - 1];
    c.save();
    c.globalCompositeOperation = "lighter";
    if (combo.fever > 0) {
      c.fillStyle = "#ffc94d1a";
      c.fillRect(-300, -300, 960, height + 600);
    }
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
      c.strokeStyle = C.gold;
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
    fx.drawWorld(c);
    c.restore();
    const pr: { icon: string; color: string; frac: number }[] = [];
    for (let i = 0; i < 4; i++) if (drops[i]) pr.push({ icon: icons[i], color: colors[i], frac: drops[i] / charges[i] });
    if (combo.fever > 0) pr.push({ icon: "x2", color: C.gold, frac: combo.fever / 5 });
    const below = hud(c, 360, theme, {
      left: "Level " + wave(),
      center: String(count),
      right: combo.fever > 0 ? "FEVER x2" : mult > 1 ? "SCORE x" + mult : combo.count > 1 ? "PERFECT x" + combo.count : "",
    }, 8 - (h / scale - height) / 2);
    if (pr.length) powerRow(c, 180, below + 12, pr);
    if (!count && !lost && ready <= 0) text(c, "TAP TO DROP", 180, height * .43, 22, theme.a, { glow: theme.a, alpha: .6 + Math.sin(time * 5) * .3 });
    c.restore();
    c.save();
    c.scale(scale, scale);
    fx.drawOverlay(c, w / scale, h / scale);
    c.restore();
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      draw(0);
      frame = requestAnimationFrame(tick);
      return;
    }
    const elapsed = Math.min(.04, (now - last) / 1000);
    last = now;
    const dt = fx.step(elapsed);
    time += dt;
    age += dt;
    if (skin === 2 && !lost) {
      glitter += dt;
      if (glitter > 0.22) {
        glitter = 0;
        fx.burst(moving.x + moving.width / 2 + 30, y(moving) - 16, "#fff4c2", 2, 28);
      }
    }
    combo.tick(dt);
    if (ready > 0) {
      ready -= elapsed;
      if (!goShown && ready < .55) {
        goShown = true;
        fx.banner("GO!", C.good);
      }
    }
    scroll += (Math.max(0, count - limit) * step - scroll) * (1 - Math.exp(-dt * 9));
    if (!lost) {
      if (ready <= 0) {
        const end = 300 - moving.width;
        const base = 112 + (wave() - 1) * 30 + count % 8 * 5;
        const sp = fast ? Math.min(300, 115 + count * 6) : Math.min(270, base);
        moving.x += direction * sp * D.speed * dt * (drops[0] ? .55 : 1);
        if (moving.x > end || moving.x < 0) {
          moving.x = moving.x < 0 ? -moving.x : end * 2 - moving.x;
          direction *= -1;
        }
      }
    } else if (time - lostAt > .9) {
      cleanup();
      gameOver("Tower · " + count + " blocks");
      return;
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }
  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary) return;
    drop();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== " " || isPaused()) return;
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
  fx.banner("READY", C.warn);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
