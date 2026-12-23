import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, bar, bomb, hud, powerOrb, powerRow, reducedMotion, shade, text, type ActivePower } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "45 seconds. Bonk moles, dodge bombs, keep your hearts." },
    { id: "endless", name: "Endless", desc: "No clock. Moles get faster until you run out of hearts." },
    { id: "frenzy", name: "Frenzy", desc: "30 seconds at double speed. Hold on tight." },
  ],
  howTo: ["Tap the moles. Gold is worth 5.", "Red bombs cost a heart. Tap glowing power gifts.", "The Mole King opens every wave: hit him 4 times."],
  keys: ["Click a mole, or press 1-9", "Arrows/WASD + Space to whack"],
};

// Difficulty table: lives = hearts, speed = how long targets stay up (x), bomb/gold = spawn chances,
// gift = seconds between power gifts, giftLife = gift lifetime, dur = power-up duration (x), miss = tapping an empty hole breaks the streak.
const CFG = {
  easy: { lives: 4, speed: 1.35, bomb: 0.08, gold: 0.26, gift: 10, giftLife: 7, dur: 1.35, miss: false },
  normal: { lives: 3, speed: 1.05, bomb: 0.16, gold: 0.16, gift: 15, giftLife: 5, dur: 1, miss: false },
  hard: { lives: 2, speed: 0.86, bomb: 0.22, gold: 0.1, gift: 20, giftLife: 3.5, dur: 0.78, miss: true },
} as const;

const DW = 324, DH = 456, BX = 12, BY = 96;

const start: StartGame = ({ canvas, ctx, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin: look }) => {
  const events = new AbortController();
  const { signal } = events;
  const cfg = CFG[difficulty];
  const fx = new Fx();
  const endless = mode === "endless", rush = mode === "frenzy";
  const limit = endless ? Infinity : rush ? 30 : 45;
  const waveLen = rush ? 6 : 9;
  const scale = Math.min(w / DW, h / DH);
  const ox = w / 2 - (DW / 2) * scale, oy = h / 2 - (DH / 2) * scale;
  const reduced = reducedMotion();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  function skin(light: string, dark: string) {
    const g = ctx.createRadialGradient(-10, -16, 2, 0, 0, 38);
    g.addColorStop(0, light);
    g.addColorStop(1, dark);
    return g;
  }
  const coats = {
    mole: skin(look === 1 ? "#e8f4ff" : look === 2 ? "#ffe7a4" : "#f4ac72", look === 1 ? "#5e7f9c" : look === 2 ? "#b56a10" : "#9a4b41"),
    gold: skin("#fff998", "#ff9c18"),
    bomb: skin("#ff7382", "#bd1448"),
    king: skin("#d9b0ff", "#6a35c4"),
  };
  /** The Mole King visits at the start of each wave and never costs a heart. */
  const KING_HITS = 4;
  let kingDue = false, kingHits = 0;
  let glitter = 0;
  type Kind = keyof typeof coats;
  let kind: Kind = "mole";
  let score = 0, lives: number = cfg.lives, streak = 0, frenzy = 0, wave = 1;
  let hole = -1, age = 0, duration = 0, retreat = 0, hit = false;
  let playing = false, ready = 1.1, goShown = false, elapsed = 0, time = 0, last = performance.now(), frame = 0;
  let finish = "", delay = 0, pulse = 0;
  const powers = [
    { name: "Mega Hammer", icon: "⚒", color: "#ffa374", duration: 5 },
    { name: "Slow-mo", icon: "◷", color: "#bfa2ff", duration: 6 },
    { name: "Auto-bonker", icon: "⚙", color: "#86ffac", duration: 5 },
    { name: "Shield", icon: "◆", color: "#74eaff", duration: 1 },
    { name: "Gold rush", icon: "★", color: "#ffe86c", duration: 4 },
  ];
  const active = powers.map(() => 0);
  let gift = -1, giftT = 0, nextGift = 4, id = Math.floor(random() * powers.length);
  let robot = 0, strikes = 0, impact = 0, dizzy = -1, cursor = -1;
  const x = (i: number) => 50 + i % 3 * 100;
  const y = (i: number) => 50 + Math.floor(i / 3) * 100;

  function appear() {
    const first = hole < 0;
    const prev = hole;
    hole = first ? Math.floor(random() * 9) : (hole + 1 + Math.floor(random() * 8)) % 9;
    // Stepping off a gift can land back on the hole that just closed.
    if (hole === gift) hole = (hole + 1) % 9;
    if (!first && hole === prev) hole = (hole + 1) % 9;
    const r = random();
    kind = active[4] ? "gold" : first ? "mole" : kind !== "bomb" && !frenzy && r < cfg.bomb ? "bomb" : r > 1 - cfg.gold ? "gold" : "mole";
    fx.debris(x(hole), y(hole) + 15, "#bf8768", 5);
    const base = kind === "bomb" ? .76 : Math.max(.42, 1.22 - .125 * (wave - 1)) + random() * .13;
    duration = Math.max(.34, base * cfg.speed * (rush ? .7 : 1));
    if (kingDue) {
      kingDue = false;
      kind = "king";
      kingHits = KING_HITS;
      duration = 2.4 * cfg.speed * (rush ? .8 : 1);
    }
    age = retreat = 0;
    hit = false;
  }

  function collect() {
    const p = powers[id];
    active[id] = p.duration * cfg.dur;
    if (id === 2) {
      robot = 0;
      strikes = 5;
    }
    if (id === 4 && !retreat && kind !== "king") kind = "gold";
    buzz("tap");
    fx.pickup(x(gift), y(gift), p.name, p.color);
    gift = -1;
  }

  function end(msg: string) {
    finish = msg;
    buzz("big");
    delay = .85;
    fx.hitStop(.065);
    fx.slowMo(.3);
    fx.shake(10);
    fx.burst(150, 150, lives ? C.warn : C.bad, 60);
  }
  function loseLife() {
    lives--;
    if (lives) buzz("hit");
    streak = frenzy = 0;
    fx.shake(8);
    fx.flash(C.bad);
    fx.hitStop(.06);
    fx.burst(x(hole), y(hole), "#ff527d", 25);
    fx.popup(x(hole), y(hole) - 20, "−1 ♥", C.bad, true);
    if (!lives) end("Out of hearts!");
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || isPaused() || finish || !playing) return;
    const gx = ((e.offsetX - ox) / scale - BX) / 100, gy = ((e.offsetY - oy) / scale - BY) / 100;
    const col = Math.floor(gx), row = Math.floor(gy);
    if (col < 0 || col >= 3 || row < 0 || row >= 3) return;
    whack(row * 3 + col);
  }

  function whack(i: number) {
    const row = Math.floor(i / 3);
    if (i === gift) return collect();
    if (retreat) return;
    if (active[0]) {
      for (let j = row * 3; j < row * 3 + 3; j++) fx.ring(x(j), y(j), powers[0].color, 51);
      if (row !== Math.floor(hole / 3)) return;
    } else if (i !== hole) {
      if (cfg.miss) streak = 0;
      return;
    }
    bonk();
  }

  function bonk() {
    if (kind === "king" && kingHits > 1) {
      kingHits--;
      dizzy = hole;
      impact = .3;
      buzz("tap");
      fx.hitStop(.03);
      fx.shake(3);
      fx.burst(x(hole), y(hole), C.violet, 10, 170);
      fx.popup(x(hole), y(hole) - 26, `${kingHits} to go!`, "#e6ccff");
      return;
    }
    hit = true;
    retreat = frenzy ? .12 : .19;
    fx.ring(x(hole), y(hole), "#ffdda1", 53);
    if (kind === "bomb") {
      if (!active[3]) return loseLife();
      active[3] = 0;
      fx.burst(x(hole), y(hole), powers[3].color, 28);
      fx.popup(x(hole), y(hole) - 20, "SAFE!", powers[3].color, true);
      return;
    }
    dizzy = hole;
    buzz("tap");
    impact = .41;
    pulse = .3;
    streak++;
    const reward = (kind === "king" ? 15 : kind === "gold" ? 5 : 1) * (frenzy ? 2 : 1);
    setScore(score += reward);
    if (streak % 10 === 0) {
      frenzy = 4;
      fx.banner("FRENZY!", C.pink);
      fx.slowMo(.19);
    }
    if (kind === "king") {
      fx.impact(x(hole), y(hole), C.gold, 1);
      fx.banner("KING BONKED!", C.gold);
    }
    if (kind === "gold" || streak % 10 === 0) fx.hitStop(.05);
    if (kind === "gold" || frenzy) fx.shake(4);
    const color = kind === "gold" ? "#ffde51" : frenzy ? "#ff99ee" : "#83ffda";
    fx.burst(x(hole), y(hole), color, kind === "gold" ? 17 : 9, 160);
    fx.popup(x(hole), y(hole) - 20, `+${reward}`, color, kind !== "mole");
  }

  function key(e: KeyboardEvent) {
    if (isPaused() || e.ctrlKey || e.metaKey || e.altKey) return;
    const dirs: Record<string, number[]> = {
      ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
      ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
    };
    const d = dirs[e.code], n = /^(Digit|Numpad)[1-9]$/.test(e.code) ? +e.code.slice(-1) - 1 : -1;
    if (!d && n < 0 && e.code !== "Space" && e.code !== "Enter") return;
    e.preventDefault();
    if (e.repeat) return;
    if (d) cursor = cursor < 0 ? 4 : Math.max(0, Math.min(2, cursor % 3 + d[0])) + Math.max(0, Math.min(2, Math.floor(cursor / 3) + d[1])) * 3;
    else if (n >= 0) cursor = n;
    if (d || !playing || finish || cursor < 0) return;
    whack(cursor);
  }

  function oval(cx: number, cy: number, rx: number, ry: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function target(i: number, type: Kind, rise: number) {
    ctx.save();
    ctx.translate(x(i), y(i));
    ctx.beginPath();
    ctx.moveTo(-46, -54);
    ctx.lineTo(46, -54);
    ctx.ellipse(0, 15, 45, 20, 0, 0, Math.PI);
    ctx.clip();
    ctx.translate(0, 70 - 74 * rise);
    ctx.scale(1.18 - rise * .18, .68 + .32 * rise);
    if (type === "bomb") {
      bomb(ctx, 0, 0, 31, time);
      text(ctx, "×", 0, -1, 47, "#ffffff", { weight: 900 });
    } else {
      const gold = type === "gold";
      const accent = gold ? "#fff8b6" : look === 1 ? "#f7fbff" : look === 2 ? "#fff3c8" : "#ffcea0";
      for (let s = -1; s <= 1; s += 2) {
        oval(23 * s, -21, 10, 11, gold ? "#ffbd32" : look === 1 ? "#8eb4d0" : look === 2 ? "#e0a83a" : "#c7694c");
        oval(23 * s, -21, 6, 7, accent);
      }
      oval(0, 4, 33, 37, coats[type]);
      if (look && !gold) oval(-10, -8, 12, 6, look === 1 ? "#ffffffa0" : "#fff8d8a0");
      oval(0, 13, 19, 14, accent);
      for (let s = -1; s <= 1; s += 2) {
        oval(13 * s, -6, 4, hit && playing ? 1 : 6, "#291a2b");
        if (!hit || !playing) oval(13 * s + 1, -8, 1.5, 2, "#fff");
        oval(21 * s, 5, 5, 3, "#ff8b7a");
        oval(22 * s, 29, 10, 8, accent);
      }
      oval(0, 8, 8, 5, "#4b2233");
      oval(-2, 6, 2, 1, "#fff1dc");
      if (type === "king") {
        ctx.fillStyle = C.gold;
        ctx.beginPath();
        ctx.moveTo(-20, -24);
        for (const [px, py] of [[-24, -48], [-10, -36], [0, -52], [10, -36], [24, -48], [20, -24]]) ctx.lineTo(px, py);
        ctx.closePath();
        ctx.fill();
        text(ctx, String(kingHits), 0, 30, 18, "#ffffff", { weight: 900 });
      }
      if (gold) text(ctx, "★", 0, -22, 17, "#bf6400", { weight: 900 });
    }
    ctx.restore();
  }

  function draw() {
    backdrop(ctx, w, h, time, theme, { level: wave, pulse: reduced ? 0 : pulse });
    if (frenzy) {
      ctx.globalAlpha = .12;
      ctx.fillStyle = C.pink;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    const below = hud(ctx, w, theme, {
      left: `Wave ${wave}`,
      center: endless ? String(score) : `${Math.max(0, Math.ceil(limit - elapsed))}s`,
      lives: { n: lives, max: cfg.lives },
    });
    const items: ActivePower[] = [];
    for (let i = 0; i < powers.length; i++) if (active[i]) items.push({ icon: powers[i].icon, color: powers[i].color, frac: active[i] / (powers[i].duration * cfg.dur) });
    if (items.length) powerRow(ctx, w / 2, below + 15, items);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    bar(ctx, BX, BY - 8, 300, frenzy ? frenzy / 4 : endless ? (elapsed % waveLen) / waveLen : 1 - elapsed / limit, frenzy ? C.pink : theme.a, 4);
    ctx.save();
    ctx.translate(BX, BY);
    fx.camera(ctx, 150, 150);
    for (let i = 0; i < 9; i++) {
      if (active[0] && i % 3 === 0) {
        ctx.fillStyle = "#ff965622";
        ctx.beginPath();
        ctx.roundRect(0, y(i) - 40, 300, 80, 21);
        ctx.fill();
      }
      if (active[4] || active[1]) oval(x(i), y(i) + 15, 49, 25, active[4] ? "#ffe86c88" : "#bf9aff88");
      const rim = i !== hole ? "#4a55a6" : frenzy ? C.pink : theme.a;
      oval(x(i), y(i) + 21, 48, 22, "#05061866");
      oval(x(i), y(i) + 19, 46, 21, shade(rim, -.5));
      oval(x(i), y(i) + 15, 46, 21, rim);
      oval(x(i), y(i) + 14, 44, 19, shade(rim, .3));
      oval(x(i), y(i) + 15, 42, 18, "#080a20");
      if (i === cursor) {
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(x(i), y(i) + 15, 50, 25, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (playing) {
      const t = Math.min(1, age / .16);
      const rise = retreat ? Math.min(1, retreat / (hit ? .16 : .2)) : 1 + 2.5 * (t - 1) ** 3 + 1.5 * (t - 1) ** 2;
      target(hole, kind, rise);
      if (active[3]) {
        ctx.strokeStyle = powers[3].color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x(hole), y(hole), 43, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (active[2]) {
        const cx = x(hole) + 31, cy = y(hole) - 32;
        oval(cx, cy, 15, 13, powers[2].color);
        oval(cx, cy, 12, 9, "#13213c");
        for (let s = -1; s <= 1; s += 2) oval(cx + s * 5, cy, 2, 4, powers[2].color);
      }
      if (gift >= 0) {
        const p = powers[id];
        powerOrb(ctx, x(gift), y(gift) - 6 + Math.sin(time * 5) * 3, 24, p.icon, p.color, time);
        text(ctx, p.name, x(gift), y(gift) + 35, 12, p.color);
      }
      if (impact > 0) {
        ctx.globalAlpha = Math.min(1, impact * 5);
        ctx.strokeStyle = "#ffeb8080";
        ctx.beginPath();
        ctx.ellipse(x(dizzy), y(dizzy) - 24, 28, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let j = 0; j < 3; j++) {
          const a = time * 13 + j * 2.09;
          text(ctx, "★", x(dizzy) + Math.cos(a) * 28, y(dizzy) - 24 + Math.sin(a) * 8, 15, "#fff18a", { weight: 900 });
        }
        ctx.globalAlpha = 1;
      }
    }
    fx.drawWorld(ctx);
    ctx.restore();
    if (playing) {
      const color = frenzy ? C.pink : streak >= 6 ? C.warn : C.ink;
      ctx.save();
      ctx.translate(DW / 2, BY + 322);
      if (!reduced) ctx.rotate(-impact * .14);
      text(ctx, frenzy ? "FRENZY · FEVER ×2" : `${streak} hit streak`, 0, 0, 17 + Math.min(streak, 10) * .35 + impact * 9, color);
      ctx.restore();
      text(ctx, gift >= 0 ? "Tap the glowing power!" : frenzy ? "Double points!" : "10 in a row for frenzy", DW / 2, BY + 346, 14, C.muted, { weight: 700 });
    }
    ctx.restore();
    ctx.save();
    ctx.scale(scale, scale);
    fx.drawOverlay(ctx, w / scale, h / scale);
    ctx.restore();
  }
  function tick(now: number) {
    if (isPaused()) {
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    const dt = fx.step(real);
    last = now;
    pulse = Math.max(0, pulse - real);
    impact = Math.max(0, impact - dt);
    time += dt;
    if (look === 2 && playing && kind !== "bomb" && hole >= 0) {
      glitter += real;
      if (glitter > 0.28) {
        glitter = 0;
        fx.burst(x(hole), y(hole) - 18, "#fff4c2", 2, 36);
      }
    }
    fx.danger = playing && !finish && (lives === 1 || limit - elapsed < 5) ? .8 : 0;
    if (finish) delay -= dt;
    else if (!playing) {
      if ((ready -= real) <= 0.5 && !goShown) {
        goShown = true;
        fx.banner("GO!", C.good);
      }
      if (ready <= 0) {
        playing = true;
        appear();
      }
    } else {
      elapsed = Math.min(limit, elapsed + dt);
      frenzy = Math.max(0, frenzy - dt);
      for (let i = 0; i < active.length; i++) if (i !== 3) active[i] = Math.max(0, active[i] - dt);
      if (elapsed >= nextGift) {
        nextGift += cfg.gift;
        id = (id + 1) % powers.length;
        gift = (hole + 1 + Math.floor(random() * 8)) % 9;
        giftT = cfg.giftLife;
      } else if (gift >= 0 && (giftT -= dt) <= 0) gift = -1;
      age += dt * (active[1] ? .58 : 1);
      robot -= dt;
      if (elapsed >= limit) end("Time’s up!");
      else {
        if (elapsed >= wave * waveLen) {
          wave++;
          kingDue = true;
          fx.banner(`WAVE ${wave}`, theme.a);
        }
        if (retreat) {
          if ((retreat -= dt) <= 0) appear();
        } else if (active[2] && strikes && kind !== "bomb" && age > .12 && robot <= 0) {
          strikes--;
          robot = 1;
          bonk();
        } else if (age >= duration) {
          retreat = .2;
          if (kind === "king") fx.popup(x(hole), y(hole) - 20, "The king got away", C.muted);
          else if (kind !== "bomb") loseLife();
        }
      }
    }
    draw();
    if (finish && delay <= 0) {
      cleanup();
      gameOver(finish);
    } else frame = requestAnimationFrame(tick);
  }
  function cleanup() {
    events.abort();
    cancelAnimationFrame(frame);
  }
  canvas.addEventListener("pointerdown", tap, { signal });
  window.addEventListener("keydown", key, { signal });
  fx.banner("READY", theme.a);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
