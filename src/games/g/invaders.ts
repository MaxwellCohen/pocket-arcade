import { C, Combo, Fx, backdrop, ball, bar, block, bolt, glow, hud, powerOrb, powerRow, reducedMotion, ship } from "../kit";
import type { ActivePower } from "../kit";
import type { GameMeta, StartGame } from "../types";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Wave after wave, with a boss every fifth wave." },
    { id: "boss", name: "Boss Rush", desc: "Back-to-back bosses that hit harder every round." },
    { id: "last", name: "Last Stand", desc: "One life. Endless waves. How far can you get?" },
  ],
  howTo: ["Drag to steer. Your ship fires on its own. Catch orbs for power-ups.", "Aliens shake, then dive at you. Shoot one mid-dive for 5× points.", "Chain kills to build combos and fever."],
  keys: ["← → to move (auto-fire)", "Drag mouse to steer"],
};

const CFG = {
  easy: { lives: 6, speed: 0.66, fire: 2.5, shot: 0.55, drop: 0.65, dropChance: 0.34, grace: 2.8, bossHp: 0.65, aim: 0, descent: 8, cooldown: 0.19 },
  normal: { lives: 3, speed: 1.16, fire: 0.74, shot: 1.18, drop: 1, dropChance: 0.2, grace: 1.35, bossHp: 1.12, aim: 0.2, descent: 19, cooldown: 0.26 },
  hard: { lives: 2, speed: 1.42, fire: 0.46, shot: 1.42, drop: 1.5, dropChance: 0.1, grace: 0.8, bossHp: 1.45, aim: 0.65, descent: 24, cooldown: 0.28 },
};

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, haptic, isPaused, random, skin }) => {
  const cfg = CFG[difficulty];
  const maxLives = mode === "last" ? 1 : cfg.lives;
  // world is 360x600; world y=28 sits just under the shared HUD + power row
  const HUD_BOTTOM = 90;
  const scale = Math.min(w / 360, (h - HUD_BOTTOM - 4) / 572);
  const left = (w - 360 * scale) / 2;
  const top = HUD_BOTTOM + (h - HUD_BOTTOM - 572 * scale) / 2 - 28 * scale;
  const controls = new AbortController();
  const fx = new Fx();
  const cb = new Combo(1.4, 8, 5);
  const reduced = reducedMotion();
  let frame = 0;
  let last = performance.now();
  const buzzRank = { tap: 0, hit: 1, big: 2 };
  let lastBuzz = 0, lastBuzzRank = 0;
  function buzz(kind: "tap" | "hit" | "big") {
    const t = performance.now();
    if (t - lastBuzz < 100 && buzzRank[kind] <= lastBuzzRank) return;
    lastBuzz = t;
    lastBuzzRank = buzzRank[kind];
    haptic(kind);
  }
  let ready = 1.1;
  let went = false;

  function power(name: string, icon: string, color: string, duration = 0) {
    return { name, icon, color, duration, left: 0 };
  }

  let time = 0;
  let spark = -1;
  let end = "";
  let outro = 0;
  let score = 0;

  function disc(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  function box(x: number, y: number, width: number, height: number, r: number, fill: string) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fill();
  }

  function award(x: number, y: number, points: number, color: string, tag = "") {
    if (cb.fever > 0) points *= 2;
    if (points) setScore(score += points);
    if (points) buzz("tap");
    fx.popup(Math.max(55, Math.min(305, x)), Math.max(86, y), tag + (points ? " +" + points : ""), color);
  }

  function impact(strength: number, x = 180, color = "#fff") {
    buzz(strength >= 9 ? "big" : strength >= 6 ? "hit" : "tap");
    fx.shake(strength);
    if (strength >= 4) {
      fx.flash(color);
      fx.hitStop(strength >= 7 ? 0.075 : 0.05);
    }
    if (strength >= 7) {
      fx.slowMo(0.32);
      fx.punch(0.03);
    }
    void x;
  }

  function activate(item: typeof spread, x: number, y: number) {
    item.left = item.duration;
    fx.pickup(x, y, item.name, item.color);
    impact(4, x, item.color);
  }

  function comboHit(x: number, y: number) {
    if (cb.hit()) {
      fx.pickup(x, y, "Fever", "#ffbb42");
      impact(7, x, "#ffbb42");
    }
  }

  let x = 180;
  const keys = new Set<string>();
  let drag: number | undefined;

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      if (e.type === "pointerup" || e.type === "pointercancel") drag = undefined;
      return;
    }
    if (!e.isPrimary) return;
    if (e.type === "pointerdown") {
      canvas.setPointerCapture(e.pointerId);
      drag = e.offsetX;
    }
    if (drag !== undefined && e.type !== "pointercancel") {
      targetX += (e.offsetX - drag) / scale;
      clamp();
      drag = e.offsetX;
    }
    if (e.type === "pointerup" || e.type === "pointercancel") drag = undefined;
  }

  function key(e: KeyboardEvent) {
    if (isPaused() && e.type === "keydown") return;
    if (!e.code.startsWith("Arrow") && e.code !== "Space") return;
    if (!isPaused()) e.preventDefault();
    if (e.type === "keydown") keys.add(e.code);
    else keys.delete(e.code);
  }

  let targetX = 180;
  let wave = 1;
  let lives = maxLives;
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
  const powers = [spread, rapid, shield, laser, missiles, wingmen, freeze, nuke];
  let nextPower = Math.floor(random() * 8);
  let dropDelay = 6 * cfg.drop;
  let beamDelay = 0;
  let missileDelay = 0;
  let alienTime = 0;
  let detonate = false;
  let nextWave = 0;
  let saucer = -30;
  let visit = 7;
  const colors = ["#ff759d", "#ffb966", "#ae99ff", "#57efbf", "#ff547e"];
  const shots: { x: number; y: number; vx: number; enemy: boolean; guided?: boolean; drone?: boolean }[] = [];
  const drops: { x: number; y: number; kind: number }[] = [];
  /** dive: 0 in formation, 1 winding up, 2 diving, 3 flying back to its place at hx, hy. */
  type Alien = { x: number; y: number; row: number; hp: number; max: number; hit: number; dive: number; wind: number; hx: number; hy: number };
  const aliens: Alien[] = [];
  let nextDive = 5;
  const blocks: { x: number; y: number; hp: number }[] = [];

  const isBoss = () => mode === "boss" || wave % 5 === 0;

  function clamp() {
    targetX = Math.min(344, Math.max(16, targetX));
  }

  function fleet() {
    const boss = isBoss();
    if (boss) {
      const hp = Math.round((mode === "boss" ? 14 + wave * 5 : 18 + wave) * cfg.bossHp);
      aliens.push({ x: 180, y: 98, row: 4, hp, max: hp, hit: 0, dive: 0, wind: 0, hx: 0, hy: 0 });
    }
    const rows = boss ? (mode === "boss" ? 1 : 2) : 4;
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < 7; i++) {
        aliens.push({ x: 48 + i * 44, y: (boss ? 154 : 85) + row * 38, row, hp: 1, max: 1, hit: 0, dive: 0, wind: 0, hx: 0, hy: 0 });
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
    fire = 1.2 * cfg.fire;
    nextDive = 4 + cfg.grace;
    visit = 7;
  }
  fleet();

  function spawnItem(px: number, py: number) {
    drops.push({ x: px, y: py, kind: nextPower });
    nextPower = (nextPower + 1) % powers.length;
    dropDelay = (14 + random() * 6) * cfg.drop;
  }

  function hitAlien(i: number) {
    const a = aliens[i];
    const boss = a.row === 4;
    a.hit = 0.1;
    fx.burst(a.x, a.y, colors[a.row], boss ? 9 : 15, 155);
    if (--a.hp) return;
    aliens.splice(i, 1);
    comboHit(a.x, a.y);
    award(a.x, a.y, (boss ? 150 : a.dive === 2 ? 50 : 10) * (1 + Math.min(4, Math.floor(cb.count / 3))), colors[a.row], a.dive === 2 ? "Dive shot!" : "");
    fx.ring(a.x, a.y, colors[a.row], boss ? 115 : 24);
    if (boss) {
      fx.burst(a.x, a.y, "#fff", 40, 200);
      impact(7, a.x);
    }
    if (boss || (dropDelay < 11 * cfg.drop && random() < cfg.dropChance)) spawnItem(a.x, a.y);
  }

  /** The ship takes a hit. True when that was the last life. */
  function hurt(px: number) {
    fx.burst(x, 550, "#73f6ff", 22, 160);
    if (shield.left) return false;
    impact(6, px, "#ff547e");
    shield.left = cfg.grace;
    cb.reset();
    return --lives === 0;
  }

  /** Moves an alien that has left the formation. True when it rams the ship. */
  function fly(a: Alien, world: number) {
    if (a.dive === 1) {
      a.x = a.hx + Math.sin(alienTime * 55) * 2.5;
      a.y = a.hy;
      if ((a.wind -= world) <= 0) a.dive = 2;
    } else if (a.dive === 2) {
      // It stops homing in near the bottom, so a late sidestep always works.
      if (a.y < 420) a.x += Math.max(-95, Math.min(95, (x - a.x) * 1.7)) * world;
      a.x = Math.max(16, Math.min(344, a.x + Math.cos(alienTime * 5) * 55 * world));
      a.y += (165 + 60 * cfg.speed) * world;
      if (a.y > 620) {
        a.dive = 3;
        a.x = a.hx;
        a.y = 20;
      }
      return Math.abs(a.x - x) < 22 && Math.abs(a.y - 550) < 21;
    } else {
      const k = Math.exp(-world * 3.5);
      a.x = a.hx + (a.x - a.hx) * k;
      a.y = a.hy + (a.y - a.hy) * k;
      if (Math.hypot(a.x - a.hx, a.y - a.hy) < 1) {
        a.dive = 0;
        a.x = a.hx;
        a.y = a.hy;
      }
    }
    return false;
  }

  function wingX(side: number) {
    return Math.max(10, Math.min(350, x + side * 37));
  }

  function update(dt: number) {
    targetX += 305 * dt * (+keys.has("ArrowRight") - +keys.has("ArrowLeft"));
    clamp();
    x += (targetX - x) * (1 - Math.exp(-26 * dt));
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
        fx.banner(isBoss() ? "BOSS WAVE " + wave : "WAVE " + wave, theme.a);
        fleet();
      }
      return;
    }
    if ((dropDelay -= dt) <= 0) spawnItem(30 + random() * 300, 50);
    if (detonate) {
      detonate = false;
      fx.ring(x, 550, nuke.color, 640);
      impact(8, x, nuke.color);
      for (const a of aliens) {
        fx.burst(a.x, a.y, colors[a.row], 7, 155);
        fx.ring(a.x, a.y, colors[a.row], 35);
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

    const crowd = (mode === "boss" ? 0.4 : 1) * Math.max(0, 28 - aliens.length) * 1.55;
    const speed = (31 + Math.min(55, (wave - 1) * 6) + crowd) * cfg.speed;
    let dx = world * direction * speed;
    if ((nextDive -= world) <= 0) {
      const ready = aliens.filter(a => a.row !== 4 && !a.dive);
      if (ready.length && aliens.filter(a => a.dive).length < (wave < 4 ? 1 : 2)) {
        const a = ready[Math.floor(random() * ready.length)];
        a.dive = 1;
        a.wind = 0.65;
        a.hx = a.x;
        a.hy = a.y;
      }
      nextDive = 2.2 + cfg.grace * 1.8 + random() * 2;
    }
    for (const a of aliens) {
      if (Math.abs((a.dive ? a.hx : a.x) + dx - 180) > (a.row === 4 ? 133 : 163)) {
        direction *= -1;
        descent = cfg.descent;
        break;
      }
    }
    const dy = Math.min(world * 158, descent);
    descent -= dy;
    if (dy) dx = 0;
    for (let i = aliens.length - 1; i >= 0; i--) {
      const a = aliens[i];
      a.x += dx;
      a.y += dy;
      a.hit -= dt;
      if (a.dive) {
        a.hx += dx;
        a.hy += dy;
        if (world && fly(a, world)) {
          const blocked = shield.left > 0;
          hitAlien(i);
          if (!blocked && hurt(a.x)) return "Ship lost!";
        }
      }
      if ((a.dive ? a.hy : a.y) >= 524) return "Fleet landed!";
    }
    if ((cooldown -= dt) <= 0) {
      shots.push({ x, y: 530, vx: 0, enemy: false });
      if (wingmen.left) {
        for (let side = -1; side <= 1; side += 2) shots.push({ x: wingX(side), y: 518, vx: 0, enemy: false, drone: true });
      }
      if (spread.left) {
        shots.push({ x, y: 530, vx: -118, enemy: false }, { x, y: 530, vx: 118, enemy: false });
      }
      cooldown += rapid.left ? 0.105 : cfg.cooldown;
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
        fx.burst(saucer, 51, "#ffe183", 32, 160);
        award(saucer, 70, 200, "#ffe183", "UFO");
        visit = 12;
      }
    }
    const guns = aliens.filter(a => !a.dive);
    if (guns.length && world && (fire -= world) <= 0) {
      let gun = guns[Math.floor(random() * guns.length)];
      if (random() < cfg.aim) {
        for (const a of guns) if (a.row !== 4 && Math.abs(a.x - x) < Math.abs(gun.x - x)) gun = a;
      }
      if (guns[0].row === 4 && random() < 0.55) gun = guns[0];
      if (gun.row !== 4) {
        for (const a of guns) if (a.x === gun.x && a.y > gun.y) gun = a;
      }
      const fan = gun.row === 4 ? (mode === "boss" && wave > 2 ? 2 : 1) : 0;
      for (let i = -fan; i <= fan; i++) shots.push({ x: gun.x, y: gun.y + 14, vx: i * 74, enemy: true });
      fire = (Math.max(0.39, 1.02 - wave * 0.066) + random() * 0.28) * cfg.fire;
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
      }
      s.y += dt * (s.enemy ? Math.min(315, 170 + wave * 11) * cfg.shot : s.guided ? -310 : -460);
      s.x += s.vx * dt;
      if (s.y < 28 || s.y > 600 || s.x < 0 || s.x > 360) shots.splice(i, 1);
      else if (s.enemy) {
        let blocked = false;
        if (s.y > 450 && s.y < 490) {
          for (const b of blocks) {
            if (b.hp && Math.abs(s.x - b.x) <= 6 && Math.abs(s.y - b.y) < 14) {
              b.hp--;
              fx.burst(s.x, s.y, "#54ffd8", 6, 120);
              blocked = true;
              break;
            }
          }
        }
        if (blocked) shots.splice(i, 1);
        else if (Math.abs(s.x - x) < 14 && Math.abs(s.y - 550) < 16) {
          shots.splice(i, 1);
          if (hurt(s.x)) return "Ship lost!";
        }
      } else if (visit <= 0 && Math.abs(s.x - saucer) < 22 && Math.abs(s.y - 51) < 14) {
        fx.burst(saucer, 51, "#ffe183", 32, 160);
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
      award(180, 340, 100 * wave, "#7bfaff", "CLEAR!");
    }
  }

  function draw() {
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
      if (a.dive === 1 || a.dive === 2) glow(c, 0, a.dive === 2 ? -10 : 0, 30, C.bad, 0.75);
      if (a.dive === 2) c.rotate(Math.PI + Math.sin(alienTime * 5) * 0.25);
      if (a.row === 4) {
        bar(c, -40, -34, 80, a.hp / a.max, colors[4], 5);
        c.scale(2.8, 2);
      }
      const tint = a.hit > 0 ? "#ffffff" : freeze.left ? "#aeebff" : colors[a.row];
      const step = Math.sin(alienTime * 9 + a.row) * 2;
      for (let side = -1; side <= 1; side += 2) {
        box(side * 9 - 2, 5 + side * step, 5, 8, 2, tint);
        box(side * 10 - 1, -12, 2, 8, 1, tint);
        disc(side * 10, -12, 2, tint);
      }
      block(c, -14, -9, 28, 19, tint, { r: 8 });
      box(-10, -4, 20, 10, 5, C.night);
      disc(-5, 1, 2.4, tint);
      disc(5, 1, 2.4, tint);
      c.restore();
    }
    if (visit <= 0) {
      glow(c, saucer, 50, 34, C.gold, 0.4);
      ball(c, saucer, 47, 11, "#6fe6ff");
      block(c, saucer - 20, 48, 40, 10, C.gold, { r: 5 });
      for (let i = -1; i <= 1; i++) disc(saucer + i * 11, 53, 2, "#fff");
    }
    for (const b of blocks) {
      if (!b.hp) continue;
      c.globalAlpha = b.hp / 3;
      block(c, b.x - 5, b.y - 6, 10, 13, C.good, { r: 3 });
    }
    c.globalAlpha = 1;
    for (const s of shots) {
      const tint = s.enemy ? freeze.left ? "#84bcff" : "#ff486e" : s.guided ? missiles.color : s.drone ? wingmen.color : rapid.left ? rapid.color : s.vx ? spread.color : "#43dfff";
      bolt(c, s.x, s.y, 17, tint);
    }
    for (const d of drops) {
      const item = powers[d.kind];
      powerOrb(c, d.x, d.y, 13, item.icon, item.color, time);
    }
    if (wingmen.left && !end) {
      for (let side = -1; side <= 1; side += 2) {
        const px = wingX(side);
        c.save();
        c.translate(px, 528);
        c.scale(0.55, 0.55);
        ship(c, skin, 14, wingmen.color);
        c.restore();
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
      ship(c, skin, 14 + Math.sin(time * 34) * 4, missiles.left ? missiles.color : undefined);
      if (spread.left) for (let side = -1; side <= 1; side += 2) disc(side * 11, 5, 3, spread.color);
      if (skin === 2) {
        const mark = time * 8 | 0;
        if (mark !== spark) { spark = mark; fx.burst(x, 562, "#fff6c8", 3, 44); }
      }
      c.restore();
    }
  }

  function drawHud() {
    const bossLeft = aliens.some(a => a.row === 4);
    hud(c, w, theme, {
      left: mode === "boss" ? "Boss " + wave : "Wave " + wave,
      center: cb.count >= 3 ? "Combo ×" + cb.count : bossLeft ? "BOSS" : aliens.length + " left",
      lives: { n: lives, max: maxLives },
    });
    const active: ActivePower[] = [];
    for (const item of powers) {
      if (item.duration && item.left > 0) active.push({ icon: item.icon, color: item.color, frac: item.left / item.duration });
    }
    if (cb.fever > 0) active.push({ icon: "✦", color: "#ffbb42", frac: cb.fever / 5 });
    if (active.length) powerRow(c, w / 2, 73, active);
  }

  function stop() {
    if (controls.signal.aborted) return;
    controls.abort();
    cancelAnimationFrame(frame);
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const dt = fx.step(real);
    for (const item of powers) if (item.duration && item.left) item.left = Math.max(0, item.left - dt);
    time += dt;
    cb.tick(dt);
    fx.danger = lives === 1 && maxLives > 1 && !end ? 1 : 0;
    if (end) outro += dt;
    else if (ready > 0) {
      ready -= dt;
      if (ready < 0.55 && !went) {
        went = true;
        fx.banner("GO!", C.good);
      }
    } else {
      end = update(dt) ?? "";
      if (end) {
        impact(9);
        fx.burst(x, 550, "#83f7ff", 40, 200);
        fx.burst(x, 550, "#ff986a", 30, 200);
      }
    }
    backdrop(c, w, h, time, theme, { level: wave, pulse: cb.fever > 0 ? 1 : 0 });
    if (cb.fever > 0) {
      c.globalAlpha = 0.09;
      c.fillStyle = "#ff426b";
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    if (freeze.left) {
      c.fillStyle = "#66ceff22";
      c.fillRect(0, 0, w, h);
    }
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    fx.camera(c, 180, 300);
    draw();
    fx.drawWorld(c);
    c.restore();
    drawHud();
    fx.drawOverlay(c, w, h);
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
  fx.banner("READY", theme.a);
  tick(last);
  return stop;
};

export default start;
