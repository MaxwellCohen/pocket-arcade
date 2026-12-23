import type { Difficulty, GameMeta, StartGame } from "../types";
import { C, Combo, Fx, actionButton, backdrop, hit, hud, panel, powerOrb, powerRow, reducedMotion, text, type Rect } from "../kit";
import { tilt } from "../tilt";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Grow forever. One bite from a bigger blob ends the run." },
    { id: "hunted", name: "Hunted", desc: "Bigger hunters, about twice your mass, stalk you from the start." },
    { id: "timed", name: "Timed", desc: "Biggest mass in 3 minutes. Getting eaten costs half your mass." },
  ],
  howTo: ["Drag, tilt your phone or use arrow keys to move. Eat smaller, flee bigger.", "Double-tap, Space or the button to dash.", "Hunt the crowned blob, gold on the map, for a feast."],
  keys: ["Arrow keys to move", "Space/double-click to dash"],
};

const CFG: Record<Difficulty, { hunt: number; sight: number; hunterMass: number; hunters: number; bonus: [number, number]; recharge: number }> = {
  easy: { hunt: 0.76, sight: 0.6, hunterMass: 0.82, hunters: -1, bonus: [8, 12], recharge: 1.7 },
  normal: { hunt: 1, sight: 1, hunterMass: 1, hunters: 0, bonus: [15, 21], recharge: 2.6 },
  hard: { hunt: 1.28, sight: 1.55, hunterMass: 1.22, hunters: 1, bonus: [26, 34], recharge: 3.6 },
};
const MODE = {
  classic: { hunters: 0, mass: 1, sight: 1 },
  hunted: { hunters: 2, mass: 1.55, sight: 1.15 },
  timed: { hunters: 0, mass: 1, sight: 1 },
};
const TIMED = 180;

type Point = { x: number; y: number };
type Orb = Point & {
  name: string; color: string; mass: number; r: number; phase: number;
  vx: number; vy: number; dx: number; dy: number; think: number; pulse: number; recoil: number;
};
type Mote = Point & { color: string; phase: number; vx: number; vy: number };

const tau = Math.PI * 2;
const cyan = "#35eaff", green = "#57ffc0", red = "#ff526f", violet = "#b086ff";
const colors = ["#ff73ca", "#a081ff", "#ffaf49", "#47e69c", "#4c9aff", "#ff726b", "#e4ed63"];
const powers = {
  Surge: "#ffda63", Magnet: "#ff82e4", Shield: cyan, Split: green,
  "Spike Shell": "#ff8547", Vortex: violet, Ghost: "#d4ecff", "Mass Bomb": "#ff496e",
};
type Power = keyof typeof powers;
const kinds = Object.keys(powers) as Power[];
const glyphs: Record<string, string> = {
  Surge: "»", Magnet: "∪", Shield: "◈", Split: "◐", "Spike Shell": "✶", Vortex: "◎", Ghost: "~", "Mass Bomb": "●",
};
const duration = { Surge: 6, Magnet: 8, Shield: Infinity, Split: 8, "Spike Shell": 7, Vortex: 7, Ghost: 3, "Mass Bomb": .85 };
const icons: Record<Power, Path2D> = {
  Surge: new Path2D("M3 -10L-7 2H-1L-3 10L7 -2H1Z"),
  Magnet: new Path2D("M-7 -7H-3V2A3 3 0 0 0 3 2V-7H7V2A7 7 0 0 1 -7 2Z"),
  Shield: new Path2D("M0 -9L7 -6Q8 5 0 9Q-8 5 -7 -6Z"),
  Split: new Path2D("M-1 -3A4.5 4.5 0 1 1 -10 -3A4.5 4.5 0 1 1 -1 -3M10 3A4.5 4.5 0 1 1 1 3A4.5 4.5 0 1 1 10 3"),
  "Spike Shell": new Path2D("M0 -10L3 -5L9 -5L6 0L9 5L3 5L0 10L-3 5L-9 5L-6 0L-9 -5L-3 -5Z"),
  Vortex: new Path2D("M9 -4C-1 -10 -8 1 -1 3C4 4 5 -2 0 -1C5 -7 12 4 3 8C-9 13 -14 -4 -3 -8Q5 -11 9 -4"),
  Ghost: new Path2D("M-7 8V-1A7 7 0 0 1 7 -1V8L3 5L0 8L-3 5ZM-4 -3V0H-2V-3ZM2 -3V0H4V-3Z"),
  "Mass Bomb": new Path2D("M6 2A6.5 6.5 0 1 1 -7 2A6.5 6.5 0 1 1 6 2M1 -5L4 -9L9 -8L5 -6L4 -3Z"),
};
const names = [
  "Pip", "Flux", "Nova", "Luna", "Zip", "Miso", "Kite", "Echo", "Ember", "Orbit",
  "Halo", "Nix", "Zest", "Mochi", "Fuzz", "Tiki", "Jelly", "Sunny", "Vega", "Cosmo",
  "Dusk", "Moss", "Pixel", "Quill", "Opal", "Iris", "Bolt", "Rift", "Drift", "Bloop",
  "Fizz", "Peach", "Indigo", "Dew", "Lyra", "Koi", "Vortex", "Comet", "Quasar",
];
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const bigger = (a: Orb, b: Orb) => a.mass * 10 >= b.mass * 11;
const radius = (mass: number) => 5.2 * Math.min(mass, 800) ** 0.4 + 18 * Math.log(Math.max(1, mass / 800));

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode: modeId, difficulty, setScore, gameOver, isPaused, haptic, random: rng, skin }) => {
  const random = (a: number, b: number) => a + rng() * (b - a);
  const glitter = (a: number, b: number) => a + Math.random() * (b - a);
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  const cfg = CFG[difficulty], mode = modeId === "hunted" || modeId === "timed" ? modeId : "classic", mcfg = MODE[mode];
  const fx = new Fx(), combo = new Combo(2.2, 6, 5);
  const unit = Math.min(Math.sqrt(w * h / 270000), Math.min(w, h) / 315);
  const width = 4 * w / unit, height = 4 * h / unit;
  const mid = { x: width / 2, y: height / 2 };
  const spot = (pad: number) => ({ x: random(pad, width - pad), y: random(pad, height - pad) });
  const orb = (name: string, color: string, mass: number, p: Point): Orb => ({
    ...p, name, color, mass, r: radius(mass), phase: random(0, tau), vx: 0, vy: 0,
    dx: 0, dy: 0, think: 0, pulse: 0, recoil: 0,
  });
  const me = orb("You", cyan, 36, mid);
  const blobs = [me];
  const motes: Mote[] = Array.from({ length: 300 }, (_, i) => ({
    ...spot(12), phase: glitter(0, tau), color: colors[i % colors.length], vx: 0, vy: 0,
  }));
  const pickups: (Point & { kind: Power; wait: number })[] = [];
  const waves = Array.from({ length: 16 }, () => ({ x: 0, y: 0, r: 0, t: 1, color: "", tendril: false }));
  const trail = Array.from({ length: 6 }, () => ({ x: 0, y: 0, life: 0 }));
  let waveIndex = 0, trailIndex = 0, trailTime = 0;
  const clouds = Array.from({ length: 30 }, (_, i) => ({
    x: glitter(0, width), y: glitter(0, height), color: i % 2 ? "#7025ef29" : "#1454ba33", r: glitter(180, 420),
  }));
  const camera = { ...mid };
  let zoom = unit, time = 0, death = 0, nextWave = 0, ready = 1.1, ended = false, endMsg = "Absorbed!", timeLeft = TIMED, spark = -1;
  let dashRect: Rect | undefined;
  const active: Record<Power, number> = { Surge: 0, Magnet: 0, Shield: 0, Split: 0, "Spike Shell": 0, Vortex: 0, Ghost: 0, "Mass Bomb": 0 };
  const clone = { ...mid };
  let immune = 0, nextBonus = cfg.bonus[0] * 0.55, bonusIndex = Math.floor(random(0, kinds.length));
  let danger = false;
  // One smaller blob wears the crown; it sees the player coming from further away.
  let royal: Orb | undefined, nextRoyal = 6;
  let dash = 0, cooldown = 0, aimX = 1, aimY = 0;
  const recharge = cfg.recharge;
  fx.banner("READY", C.ink);
  setScore(36);

  function spawn(i: number) {
    const hunter = i >= 36;
    const mass = Math.round(hunter ? me.mass * random(1.28, 1.65) * cfg.hunterMass * mcfg.mass
      : i % 6 === 0 ? random(58, 112) : random(9, 33) + clamp(me.mass - 36, 0, 600) * random(0, 0.34));
    const r = radius(mass);
    let p = spot(r);
    for (let n = 0; n < 32; n++) {
      if (dist2(me, p) > (me.r + r + (mass >= me.mass ? 300 : 90)) ** 2 &&
          !blobs.some(b => dist2(b, p) < (b.r + r + 18) ** 2)) break;
      p = spot(r);
    }
    blobs[i + 1] = orb(names[i % names.length], colors[i % colors.length], mass, p);
  }
  for (let i = 0; i < 36; i++) spawn(i);
  Object.assign(blobs[2], { x: mid.x - 105, y: mid.y + 64, mass: 18, r: radius(18) });
  for (let i = 0; i < 16; i++) {
    const kind = kinds[i % kinds.length];
    pickups.push({ ...spot(40), kind, wait: 0 });
  }
  Object.assign(pickups[1], { x: mid.x + 95, y: mid.y - 100 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, d = 60 + i * 12;
    motes[i].x = mid.x + Math.cos(a) * d;
    motes[i].y = mid.y + Math.sin(a) * d;
  }

  const keys = new Set<string>();
  // A stick steers by its offset from x,y: a free one starts where the finger
  // lands, the corner pad's is fixed at the pad's centre. ox,oy is where the
  // finger landed, to tell a tap from a drag.
  let stick: (Point & { id: number; dx: number; dy: number; ox: number; oy: number; pad: boolean }) | undefined;
  let lastTap = -Infinity, downAt = 0;
  // The corner pad: its knob shows the steering in use (tilt, keys or a drag),
  // dragging it steers, and a tap on it makes the current tilt level.
  const PAD = 46, REACH = 34, padX = 16 + PAD, padY = h - 16 - PAD;
  let levelFlash = 0;
  function steer() {
    let x = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
    let y = Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp"));
    if (!x && !y && stick) {
      x = stick.dx / REACH;
      y = stick.dy / REACH;
    } else if (!x && !y) {
      ({ x, y } = motion.read() ?? { x, y });
    }
    const d = Math.hypot(x, y);
    if (d > 0.08 && dash <= 0) {
      aimX = x / d;
      aimY = y / d;
    }
    me.dx = aimX * Math.min(1, d);
    me.dy = aimY * Math.min(1, d);
  }
  function burst() {
    if (cooldown > 0 || death || ready > 0 || me.mass <= 4) return;
    steer();
    dash = 0.18;
    cooldown = recharge;
    grow(me, -Math.max(1, Math.round(me.mass * 0.03)));
  }
  function down(e: PointerEvent) {
    if (isPaused() || death || e.button !== 0) return;
    const x = e.offsetX, y = e.offsetY;
    if (dashRect && hit(dashRect, x, y)) { burst(); return; }
    if (stick) return;
    const pad = Math.hypot(x - padX, y - padY) <= PAD + 8;
    stick = pad ? { id: e.pointerId, x: padX, y: padY, dx: x - padX, dy: y - padY, ox: x, oy: y, pad }
      : { id: e.pointerId, x, y, dx: 0, dy: 0, ox: x, oy: y, pad };
    canvas.setPointerCapture(e.pointerId);
    downAt = performance.now();
    if (!pad && downAt - lastTap < 310) {
      const dx = x - w / 2 - (me.x - camera.x) * zoom;
      const dy = y - h / 2 - (me.y - camera.y) * zoom;
      const d = Math.hypot(dx, dy);
      if (d > 16) { aimX = dx / d; aimY = dy / d; }
      burst();
      lastTap = -Infinity;
    }
  }
  function move(e: PointerEvent) {
    if (isPaused() || stick?.id !== e.pointerId) return;
    stick.dx = e.offsetX - stick.x;
    stick.dy = e.offsetY - stick.y;
  }
  function up(e: PointerEvent) {
    if (stick?.id !== e.pointerId) return;
    const tap = e.type === "pointerup" && performance.now() - downAt < 230 &&
      Math.hypot(stick.x + stick.dx - stick.ox, stick.y + stick.dy - stick.oy) < 14;
    if (tap && stick.pad) {
      motion.recenter();
      levelFlash = 1;
    } else if (tap) lastTap = performance.now();
    stick = undefined;
  }
  function keydown(e: KeyboardEvent) {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Enter"].includes(e.code) || death || isPaused()) return;
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === "Space") burst();
    keys.add(e.code);
  }
  function resetInput() {
    keys.clear();
    stick = undefined;
    lastTap = -Infinity;
    motion.recenter();
  }
  const controls = new AbortController();
  const opts = { signal: controls.signal };
  const motion = tilt(controls.signal);
  canvas.addEventListener("pointerdown", down, opts);
  canvas.addEventListener("pointermove", move, opts);
  canvas.addEventListener("pointerup", up, opts);
  canvas.addEventListener("pointercancel", up, opts);
  canvas.addEventListener("lostpointercapture", up, opts);
  window.addEventListener("keydown", keydown, opts);
  window.addEventListener("keyup", e => keys.delete(e.code), opts);
  window.addEventListener("blur", resetInput, opts);

  function grow(b: Orb, n: number) {
    b.mass += n;
    b.r = radius(b.mass);
    b.pulse = 1;
    if (b === me) setScore(b.mass);
  }
  function visible(p: Point, r: number) {
    return Math.abs(p.x - camera.x) < w / (2 * zoom) + r && Math.abs(p.y - camera.y) < h / (2 * zoom) + r;
  }
  function spray(p: Point, color: string, count: number) {
    if (!visible(p, 120)) return;
    fx.burst(p.x, p.y, color, count, 170);
  }
  function wave(p: Point, color: string, r: number, tendril = false) {
    if (!tendril) { if (visible(p, r)) fx.ring(p.x, p.y, color, r); return; }
    const s = waves[waveIndex++ % waves.length];
    s.x = p.x; s.y = p.y; s.color = color; s.r = r; s.t = 0; s.tendril = tendril;
  }
  function impact(p: Point, force: number) {
    fx.hitStop(.055); fx.shake(force);
  }
  function collect(p: Point & { kind: Power }) {
    const prize = p.kind;
    active[prize] = duration[prize];
    fx.pickup(p.x, p.y, prize, powers[prize]);
    buzz("tap");
    if (prize === "Split") {
      clone.x = me.x; clone.y = me.y;
    } else if (prize === "Mass Bomb") {
      impact(p, 6);
      let count = 0;
      for (const m of motes) {
        if (visible(m, 10)) continue;
        const a = count * 2.4, v = random(340, 690);
        m.vx = Math.cos(a) * v; m.vy = Math.sin(a) * v;
        m.x = me.x + Math.cos(a) * (me.r + 12);
        m.y = me.y + Math.sin(a) * (me.r + 12);
        if (++count === 32) break;
      }
    }
  }
  function gain(amount: number, color: string) {
    if (combo.hit()) {
      fx.banner("FEVER!", C.warn); fx.slowMo(.24);
      buzz("big");
      wave(me, powers.Surge, me.r + 150);
    }
    if (combo.fever > 0) amount *= 2;
    grow(me, amount);
    popup("+" + amount, color);
    buzz("tap");
    wave(me, color, me.r + 32);
  }
  function popup(s: string, color: string) {
    fx.popup(me.x, me.y - me.r - 10 / zoom, s, color, zoom < 0.8);
  }
  function think(b: Orb) {
    b.think = random(0.1, 0.22);
    const hunter = blobs.indexOf(b) > 36;
    const sight = hunter ? cfg.sight * mcfg.sight : 1;
    let danger: Orb | undefined, target: Point | undefined;
    let threat = Infinity, best = Infinity;
    for (const other of blobs) {
      if (other === b) continue;
      const sep = Math.sqrt(dist2(b, other)) - b.r - other.r;
      if (bigger(other, b) && sep < (b === royal && other === me ? 230 : 135) && sep < threat) {
        danger = other;
        threat = sep;
      } else if (bigger(b, other)) {
        const cost = hunter && other === me ? sep * 0.35 : sep;
        if (cost < (hunter ? 310 * sight : 175) && cost < best) {
          target = other;
          best = cost;
        }
      }
    }
    if (active.Split && (hunter || bigger(b, me)) && dist2(b, clone) < (hunter ? 950 * sight : 410) ** 2) {
      target = clone;
    }
    if (!danger && !target) {
      best = 125 ** 2;
      for (const m of motes) {
        const d = dist2(b, m);
        if (d < best) { best = d; target = m; }
      }
    }
    const focus = danger || target;
    let a = focus ? Math.atan2(focus.y - b.y, focus.x - b.x) + (danger ? Math.PI : 0)
      : Math.atan2(b.dy, b.dx) + random(-0.65, 0.65);
    a += Math.sin(time * 3 + b.phase) * 0.23;
    let x = Math.cos(a), y = Math.sin(a);
    if (b.x < b.r + 25) x += 1.25;
    if (b.y < b.r + 25) y += 1.25;
    if (b.x > width - b.r - 25) x -= 1.25;
    if (b.y > height - b.r - 25) y -= 1.25;
    const speed = (hunter ? 0.98 * cfg.hunt : danger ? 0.69 : 0.79) / Math.hypot(x, y);
    b.dx = x * speed;
    b.dy = y * speed;
  }
  function absorb(eater: Orb, food: Orb) {
    if (food === me) {
      if (immune > 0 || active.Ghost) return;
      if (active.Shield) {
        active.Shield = 0;
        impact(eater, 5);
        immune = 1.35;
        const a = Math.atan2(me.y - eater.y, me.x - eater.x);
        me.vx = 1050 * Math.cos(a);
        me.vy = 1050 * Math.sin(a);
        eater.vx = -me.vx * 0.7;
        eater.vy = -me.vy * 0.7;
        dash = 0;
        spray(me, cyan, 22);
        popup("BLOCKED!", cyan);
        buzz("hit");
      } else if (mode === "timed") {
        grow(me, -Math.min(Math.floor(me.mass / 2), me.mass - 20));
        Object.assign(me, spot(me.r + 40), { vx: 0, vy: 0 });
        immune = 2;
        impact(eater, 7);
        buzz("hit");
        fx.banner("EATEN!", C.bad, "Half your mass is gone");
        wave(me, cyan, me.r + 130);
        spray(me, cyan, 36);
      } else {
        death = 0.8;
        buzz("big");
        impact(eater, 9); fx.slowMo(.5);
        wave(me, cyan, me.r + 130);
        spray(me, cyan, 48);
        resetInput();
      }
      return;
    }
    let amount = Math.ceil(food.mass * (eater === me ? 0.7 : 0.38));
    if (food === royal) {
      royal = undefined;
      nextRoyal = 9;
      if (eater === me) {
        amount += 15 + Math.ceil(me.mass * 0.15);
        fx.banner("ROYAL FEAST!", C.gold);
        fx.burst(food.x, food.y, C.gold, 34, 260);
      }
    }
    spray(food, food.color, 16);
    if (eater === me) {
      wave(food, food.color, food.r, true);
      gain(amount, green);
      impact(food, Math.min(8, 2 + amount * .18));
    } else grow(eater, amount);
    spawn(blobs.indexOf(food) - 1);
  }
  function update(dt: number) {
    for (const k of kinds) active[k] = Math.max(0, active[k] - dt);
    combo.tick(dt);
    immune -= dt;
    if (mode === "timed" && (timeLeft -= dt) <= 0) {
      timeLeft = 0; ended = true; death = 0.9; endMsg = "Time's up! Mass " + me.mass;
      fx.banner("TIME!", C.warn); resetInput(); buzz("big");
      return;
    }
    cooldown -= dt;
    steer();
    if ((nextBonus -= dt) <= 0) {
      nextBonus = random(cfg.bonus[0], cfg.bonus[1]);
      const p = pickups[bonusIndex++ % pickups.length];
      const d = me.r + 92;
      p.x = clamp(me.x + aimX * d, 24, width - 24);
      p.y = clamp(me.y + aimY * d, 24, height - 24);
      p.wait = 0;
      wave(p, powers[p.kind], 55);
    }
    if (active.Split) {
      const a = time * 1.45, d = me.r + 94;
      clone.x = clamp(me.x + Math.cos(a) * d, me.r, width - me.r);
      clone.y = clamp(me.y + Math.sin(a) * d, me.r, height - me.r);
    }
    if ((dash > 0 || active.Surge || active.Ghost) && (trailTime -= dt) <= 0) {
      const t = trail[trailIndex++ % trail.length];
      t.x = me.x; t.y = me.y; t.life = .25; trailTime = .042;
    }
    for (const b of blobs) {
      b.pulse = Math.max(0, b.pulse - dt * 4);
      if (b !== me && (b.think -= dt) <= 0) think(b);
      const speed = 185 * (36 / b.mass) ** 0.13 * (b === me && active.Surge ? 1.55 : 1);
      if (b === me && dash > 0) {
        b.vx = aimX * 680;
        b.vy = aimY * 680;
        spray(b, cyan, 2);
      } else if ((b.recoil -= dt) <= 0) {
        const easing = 1 - Math.exp(-dt * (b === me ? 11 : 6));
        b.vx += (b.dx * speed - b.vx) * easing;
        b.vy += (b.dy * speed - b.vy) * easing;
        if (active.Vortex && bigger(me, b) && dist2(b, me) < (me.r + 210) ** 2) {
          const x = me.x - b.x, y = me.y - b.y, pull = 3400 * dt / (Math.hypot(x, y) || 1);
          b.vx += (x + y * .32) * pull; b.vy += (y - x * .32) * pull;
        }
      }
      b.x = clamp(b.x + dt * b.vx, b.r, width - b.r);
      b.y = clamp(b.y + dt * b.vy, b.r, height - b.r);
    }
    dash -= dt;
    for (const p of pickups) {
      if ((p.wait -= dt) > 0 || dist2(me, p) > (me.r + 12) ** 2) continue;
      collect(p);
      Object.assign(p, spot(40), { wait: 9 });
    }
    let collected = 0;
    for (const m of motes) {
      if (m.vx || m.vy) {
        m.x = clamp(m.x + m.vx * dt, 8, width - 8); m.y = clamp(m.y + m.vy * dt, 8, height - 8);
        m.vx *= 1 - dt * 4; m.vy *= 1 - dt * 4;
        if (Math.abs(m.vx) + Math.abs(m.vy) < 12) m.vx = m.vy = 0;
      } else if (active.Magnet && dist2(m, me) < (me.r + 180) ** 2) {
        m.x += (me.x - m.x) * dt * 6;
        m.y += (me.y - m.y) * dt * 6;
      }
      for (const b of blobs) {
        if (dist2(b, m) > (b.r + 2) ** 2) continue;
        if (b === me) { collected++; wave(m, m.color, 5, true); }
        else grow(b, 1);
        spray(m, m.color, b === me ? 6 : 2);
        m.vx = m.vy = 0;
        m.x = random(12, width - 12); m.y = random(12, height - 12);
        break;
      }
    }
    if (collected) gain(collected, cyan);
    danger = false;
    for (let i = 0; i < blobs.length; i++) {
      const a = blobs[i];
      for (let j = i + 1; j < blobs.length; j++) {
        const b = blobs[j];
        if (a === me && b.mass > me.mass) {
          const d = Math.sqrt(dist2(me, b));
          if (bigger(b, me) && d < me.r + b.r + 85 && !active.Ghost && !active.Shield && !active["Spike Shell"]) danger = true;
          if (active["Spike Shell"] && d <= me.r + b.r + 8) {
            if (b.recoil <= 0) {
              const angle = Math.atan2(b.y - me.y, b.x - me.x);
              grow(b, -Math.ceil(b.mass * .3));
              b.vx = Math.cos(angle) * 580; b.vy = Math.sin(angle) * 580; b.recoil = .32;
              impact(b, 5); spray(b, powers["Spike Shell"], 22);
              wave(b, powers["Spike Shell"], b.r + 50);
            }
            continue;
          }
        }
        const large = a.mass > b.mass ? a : b, small = large === a ? b : a;
        if (bigger(large, small) && dist2(a, b) <= large.r ** 2) {
          absorb(large, small);
          if (death) return;
          if (small === a) break;
        }
      }
    }
    if (royal && !bigger(me, royal)) {
      royal = undefined;
      nextRoyal = 4;
    }
    if (!royal && (nextRoyal -= dt) <= 0) {
      let best = Infinity;
      for (const b of blobs) {
        // Near, but not already in the player's mouth.
        const d = Math.sqrt(dist2(b, me)) - me.r;
        if (b !== me && bigger(me, b) && d > 160 && d - b.mass * 4 < best) { best = d - b.mass * 4; royal = b; }
      }
      nextRoyal = 3;
      if (royal) wave(royal, C.gold, royal.r + 70);
    }
    if (time >= nextWave) {
      nextWave = time + 1;
      const hunters = Math.max(0, (me.mass >= 450 ? 3 : me.mass >= 240 ? 2 : me.mass >= 90 ? 1 : 0) + cfg.hunters + mcfg.hunters);
      if (blobs.length < 37 + hunters) spawn(blobs.length - 1);
      else if (blobs.filter(b => bigger(b, me)).length < Math.max(1, hunters)) {
        const i = blobs.findIndex((b, index) => index >= 37 && !bigger(b, me) && !visible(b, b.r * 2));
        if (i !== -1) spawn(i - 1);
        else if (blobs.length < 40 + mcfg.hunters) spawn(blobs.length - 1);
      }
    }
    zoom += (unit * Math.max(0.43, (36 / me.mass) ** 0.24) - zoom) * (1 - Math.exp(-dt * 3));
    const edgeX = w / (2 * zoom) - 24, edgeY = h / (2 * zoom) - 24;
    camera.x = clamp(me.x, edgeX, width - edgeX);
    camera.y = clamp(me.y, edgeY, height - edgeY);
  }

  type Paint = string | CanvasGradient;
  function disc(x: number, y: number, r: number, fill: Paint) {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function ring(x: number, y: number, r: number, color: string, line: number, amount = 1) {
    c.strokeStyle = color;
    c.lineWidth = line;
    c.beginPath();
    c.arc(x, y, r, -Math.PI / 2, tau * amount - Math.PI / 2);
    c.stroke();
  }
  const glowSprites = new Map<string, HTMLCanvasElement>();
  function halo(x: number, y: number, r: number, color: string) {
    let sprite = glowSprites.get(color);
    if (!sprite) {
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = 64;
      const g = sprite.getContext("2d")!;
      const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      glow.addColorStop(0, color);
      glow.addColorStop(1, color.slice(0, 7) + "00");
      g.fillStyle = glow;
      g.fillRect(0, 0, 64, 64);
      glowSprites.set(color, sprite);
    }
    c.drawImage(sprite, x - r, y - r, r * 2, r * 2);
  }
  const fillSprites = new Map<string, HTMLCanvasElement>();
  function blobFill(key: string, stops: [number, string][]) {
    let sprite = fillSprites.get(key);
    if (sprite) return sprite;
    sprite = document.createElement("canvas");
    sprite.width = sprite.height = 128;
    const g = sprite.getContext("2d")!;
    const fill = g.createRadialGradient(43, 35, 0, 64, 64, 68);
    for (const [t, color] of stops) fill.addColorStop(t, color);
    g.fillStyle = fill;
    g.beginPath();
    g.arc(64, 64, 64, 0, tau);
    g.fill();
    fillSprites.set(key, sprite);
    return sprite;
  }
  function arena() {
    c.fillStyle = combo.fever > 0 ? "#ff74592a" : "#05061466";
    c.fillRect(0, 0, width, height);
    if (combo.timer > 1.85 && !reducedMotion()) halo(me.x, me.y, me.r + 270, combo.fever > 0 ? "#ff74593a" : "#425ffe32");
    for (const p of clouds) if (visible(p, p.r)) halo(p.x, p.y, p.r, p.color);
    c.strokeStyle = "#8da1ff16";
    c.lineWidth = 1 / zoom;
    c.beginPath();
    for (let x = 0; x < width; x += 60) { c.moveTo(x, 0); c.lineTo(x, height); }
    for (let y = 0; y < height; y += 60) { c.moveTo(0, y); c.lineTo(width, y); }
    c.stroke();
    c.strokeStyle = theme.a;
    c.lineWidth = 3 / zoom;
    c.strokeRect(0, 0, width, height);
    for (const m of motes) {
      if (!visible(m, 12)) continue;
      const r = 3.4 + Math.sin(time * 3 + m.phase) * 0.55;
      if (m.vx || m.vy) {
        c.strokeStyle = m.color; c.lineWidth = 2;
        c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(m.x - m.vx * .05, m.y - m.vy * .05); c.stroke();
      }
      disc(m.x, m.y, r * 2.7, m.color + "19");
      disc(m.x, m.y, r * 1.6, m.color + "39");
      disc(m.x, m.y, r, m.color);
      disc(m.x - 0.6, m.y - 0.7, r * 0.5, "#ffffffcf");
    }
    for (const p of pickups) {
      if (p.wait > 0 || !visible(p, 36)) continue;
      const color = powers[p.kind];
      c.save();
      c.translate(p.x, p.y + 2 * Math.sin(time * 3 + p.x));
      powerOrb(c, 0, 0, 14, "", color, time);
      c.fillStyle = color;
      c.fill(icons[p.kind], "evenodd");
      c.restore();
    }
  }
  function blobPath(r: number, phase: number) {
    c.beginPath();
    for (let i = 0; i < 48; i++) {
      const a = tau * i / 48;
      const edge = r * (1 + 0.038 * Math.sin(a * 3 + time * 3 + phase) + 0.023 * Math.cos(a * 5 - time * 2));
      c.lineTo(edge * Math.cos(a), edge * Math.sin(a));
    }
    c.closePath();
  }
  function body(b: Orb, x: number, y: number, r: number, hero = false) {
    const player = b === me, threat = !player && bigger(b, me), prey = !player && bigger(me, b);
    const beat = Math.sin(time * 4 + b.phase);
    const rim = player ? (skin === 1 ? "#e8eef6" : skin === 2 ? "#ffd56a" : cyan) : threat ? red : prey ? green : "#c2bcef";
    c.save();
    c.translate(x, y);
    halo(0, 0, r * 1.95, rim + (player ? "aa" : "73"));
    if (threat) ring(0, 0, r + 6 + beat * 2, red + "b0", 2.5);
    const sprite = blobFill(player ? (skin === 1 ? "you-silver" : skin === 2 ? "you-gold" : "you") : b.color, player
      ? skin === 1 ? [[0, "#ffffff"], [0.35, "#d7e4f2"], [0.78, "#8ea4be"], [1, "#5c7090"]]
      : skin === 2 ? [[0, "#fff8dc"], [0.35, "#ffe08a"], [0.78, "#e0971a"], [1, "#7a5010"]]
      : [[0, "#e1ffff"], [0.35, b.color], [0.78, "#3271fd"], [1, "#9955ff"]]
      : [[0, "#ffffff"], [0.35, b.color], [0.78, b.color + "ab"], [1, "#221252"]]);
    blobPath(r, b.phase);
    c.save();
    c.clip();
    c.drawImage(sprite, -r * 1.06, -r * 1.06, r * 2.12, r * 2.12);
    c.restore();
    blobPath(r, b.phase);
    c.lineWidth = Math.max(2, r * 0.055);
    c.strokeStyle = rim;
    c.stroke();
    c.scale(r, r);
    c.beginPath();
    c.ellipse(-0.43, -0.61, 0.24, 0.085, -0.61, 0, tau);
    c.fillStyle = "#ffffffa8";
    c.fill();
    disc(-0.13, -0.74, 0.055, "#ffffffbd");
    if (prey) {
      c.fillStyle = green;
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const size = i % 2 ? 0.1 : 0.34 + beat * 0.055;
        c.lineTo(0.75 + Math.cos(i * tau / 8) * size, -0.66 + Math.sin(i * tau / 8) * size);
      }
      c.fill();
    }
    if (player) {
      const offset = hero ? 0.09 : aimX * 0.12;
      c.translate(offset, hero ? 0 : aimY * 0.1);
      for (const side of [-1, 1]) {
        const ex = side * 0.31;
        c.beginPath();
        c.ellipse(ex, -0.08, 0.115, 0.17, 0, 0, tau);
        c.fillStyle = "#12103f";
        c.fill();
        disc(ex + 0.026, -0.15, 0.043, "#ffffff");
        disc(ex * 1.38, 0.15, 0.085, "#ff93dfad");
      }
      c.beginPath();
      c.moveTo(-0.19, 0.17);
      c.quadraticCurveTo(0, 0.23, 0.19, 0.17);
      c.bezierCurveTo(0.16, 0.48 + beat * 0.058, -0.16, 0.48 + beat * 0.058, -0.19, 0.17);
      c.fillStyle = "#160e47";
      c.fill();
    }
    c.restore();
  }
  function crown(b: Orb) {
    const s = Math.max(9, b.r * 0.55);
    c.save();
    c.translate(b.x, b.y - b.r * (1 + b.pulse * 0.09) - s * 0.1 + Math.sin(time * 5) * 1.5);
    halo(0, -s * 0.3, s * 2.4, "#ffd84d66");
    c.beginPath();
    c.moveTo(-s, 0);
    c.lineTo(-s * 1.1, -s * 0.95);
    c.lineTo(-s * 0.5, -s * 0.45);
    c.lineTo(0, -s * 1.2);
    c.lineTo(s * 0.5, -s * 0.45);
    c.lineTo(s * 1.1, -s * 0.95);
    c.lineTo(s, 0);
    c.closePath();
    c.fillStyle = C.gold;
    c.fill();
    c.lineWidth = s * 0.12;
    c.lineJoin = "round";
    c.strokeStyle = "#8a5a00";
    c.stroke();
    disc(0, -s * 0.3, s * 0.17, "#ff4d6d");
    c.restore();
  }
  function aura() {
    c.save();
    c.globalCompositeOperation = "lighter";
    for (const s of waves) {
      if (s.t >= 1) continue;
      c.globalAlpha = (1 - s.t) * .75;
      if (s.tendril) {
        const dx = me.x - s.x, dy = me.y - s.y;
        const bend = Math.sin(s.t * tau) * .4;
        c.strokeStyle = s.color; c.lineWidth = s.r * (1 - s.t) + 1;
        c.beginPath(); c.moveTo(s.x, s.y);
        c.quadraticCurveTo(s.x + dx * .5 + dy * bend, s.y + dy * .5 - dx * bend, me.x, me.y);
        c.stroke();
        disc(s.x, s.y, s.r * (1 - s.t), s.color);
      } else ring(s.x, s.y, s.r * (1 - (1 - s.t) ** 2), s.color, 3);
    }
    for (const t of trail) if (t.life > 0) {
      c.globalAlpha = t.life;
      disc(t.x, t.y, me.r * (.65 + t.life), active.Surge ? powers.Surge : skin === 2 ? "#ffd56a" : skin === 1 ? "#d7e6f6" : cyan);
    }
    c.translate(me.x, me.y);
    c.globalAlpha = 1;
    if (active.Vortex) {
      c.strokeStyle = violet + "80"; c.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        for (let j = 0; j <= 32; j++) {
          const a = time * 3 + i * Math.PI / 2 + j * .12, r = me.r + 210 - j * 6.5;
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.stroke();
      }
    }
    if (active.Magnet) {
      const t = time * 1.6 % 1;
      c.globalAlpha = t * .7;
      ring(0, 0, me.r + 180 * (1 - t), powers.Magnet, 2);
    }
    c.restore();
    if (active.Split) {
      c.save(); c.globalAlpha = .62;
      body(me, clone.x, clone.y, me.r * .83);
      ring(clone.x, clone.y, me.r * .83 + 4, green, 3);
      c.restore();
    }
  }
  function world() {
    c.save();
    fx.camera(c, w / 2, h / 2);
    c.translate(w / 2, h / 2);
    c.scale(zoom, zoom);
    c.translate(-camera.x, -camera.y);
    arena();
    {
      aura();
      for (const b of blobs) {
        if (b === me || !visible(b, b.r * 2)) continue;
        body(b, b.x, b.y, b.r * (1 + b.pulse * 0.09));
        if (b === royal) crown(b);
        if (b.r * zoom >= 15) text(c, b.name, b.x, b.y, clamp(b.r * 0.47, 10 / zoom, 22), "#10102e");
      }
      if (!death || ended) {
        const r = me.r * (1 + me.pulse * 0.09);
        if (active.Shield || immune > 0) {
          disc(me.x, me.y, r + 15, "#38eaff35");
          ring(me.x, me.y, r + 15, "#afffff", 3);
        }
        if (active["Spike Shell"]) {
          c.fillStyle = powers["Spike Shell"]; c.beginPath();
          for (let i = 0; i < 24; i++) {
            const a = time + tau * i / 24, d = r + (i % 2 ? 0 : 12);
            c.lineTo(me.x + Math.cos(a) * d, me.y + Math.sin(a) * d);
          }
          c.fill();
        }
        if (active.Ghost) {
          c.globalAlpha = .54; ring(me.x, me.y, r + 4, powers.Ghost, 4);
        }
        body(me, me.x, me.y, r);
        if (skin === 2 && !death) {
          const mark = time * 8 | 0;
          if (mark !== spark) { spark = mark; fx.burst(me.x, me.y, "#fff6c8", 3, 36); }
        }
        c.globalAlpha = 1;
        ring(me.x, me.y, r + 8, "#ffffff35", 2);
        ring(me.x, me.y, r + 8, cooldown > 0 ? "#fff" : (skin === 1 ? "#d7e6f6" : skin === 2 ? "#ffd56a" : cyan) + "bd", 2, 1 - Math.max(0, cooldown) / recharge);
      }
      fx.drawWorld(c);
    }
    c.restore();
  }
  const ranking: Orb[] = [];
  function drawHud() {
    const sy = h / 2 + (me.y - camera.y) * zoom, sx = w / 2 + (me.x - camera.x) * zoom;
    for (let i = 0; i < blobs.length; i++) ranking[i] = blobs[i];
    ranking.sort((a, b) => b.mass - a.mass);
    const rank = ranking.indexOf(me) + 1;
    const clock = Math.ceil(timeLeft), mass = "Mass " + me.mass;
    const y = hud(c, w, theme, {
      left: mode === "timed" ? mass : "Rank #" + rank,
      center: mode === "timed" ? Math.floor(clock / 60) + ":" + String(clock % 60).padStart(2, "0") : mass,
      right: combo.fever > 0 ? "FEVER x2" : combo.count > 1 ? combo.count + " chain" : "",
    });
    const items = kinds.filter(k => active[k]).map(k => ({ icon: glyphs[k], color: powers[k], frac: k === "Shield" ? 1 : active[k] / duration[k] }));
    if (items.length) powerRow(c, w / 2, y + 15, items);
    const ratio = 80 / Math.max(width, height), mw = width * ratio, mh = height * ratio;
    const mx = w - mw - 18, my = h - mh - 18;
    c.globalAlpha = sx > w - 125 && sy > h - 125 ? 0.25 : 1;
    panel(c, mx - 6, my - 6, mw + 12, mh + 12, { r: 10, alpha: 0.85 });
    c.lineWidth = 1;
    c.strokeStyle = theme.a + "66";
    c.strokeRect(mx, my, mw, mh);
    for (const b of blobs) {
      if (b !== me) disc(mx + b.x * ratio, my + b.y * ratio, 1.5, bigger(b, me) ? red : bigger(me, b) ? green : violet);
    }
    if (royal) disc(mx + royal.x * ratio, my + royal.y * ratio, 3 + Math.sin(time * 6) * 0.7, C.gold);
    disc(mx + me.x * ratio, my + me.y * ratio, 4, skin === 1 ? "#d7e6f6" : skin === 2 ? "#ffd56a" : cyan);
    disc(mx + me.x * ratio, my + me.y * ratio, 2.2, "#fff");
    c.globalAlpha = 1;
    const can = cooldown <= 0, bx = w - 16 - 28, by = my - 6 - 14 - 28;
    c.globalAlpha = can ? 1 : 0.5;
    dashRect = actionButton(c, bx, by, 28, "»", theme.a);
    c.globalAlpha = 1;
    if (!can) ring(bx, by, 28, theme.b, 3, 1 - Math.max(0, cooldown) / recharge);
    drawPad(sx, sy);
    if (stick && !stick.pad) {
      const size = Math.max(1, Math.hypot(stick.dx, stick.dy) / 35);
      disc(stick.x, stick.y, 42, "#bbdfff13");
      ring(stick.x, stick.y, 42, "#bdffff65", 1.5);
      disc(stick.x + stick.dx / size, stick.y + stick.dy / size, 16, "#daffff93");
    }
  }
  function drawPad(sx: number, sy: number) {
    const tilting = !keys.size && !stick && motion.read() !== undefined;
    const kx = padX + me.dx * REACH, ky = padY + me.dy * REACH, accent = tilting ? theme.b : theme.a;
    c.globalAlpha = Math.hypot(sx - padX, sy - padY) < PAD + 40 ? 0.3 : 1;
    disc(padX, padY, PAD, C.panel + "d9");
    ring(padX, padY, PAD, accent + (stick?.pad ? "ff" : "99"), 2);
    ring(padX, padY, REACH, "#ffffff1f", 1);
    if (levelFlash > 0) ring(padX, padY, PAD + 6 * (1 - levelFlash), accent, 3 * levelFlash);
    c.strokeStyle = accent + "aa";
    c.lineWidth = 4;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(padX, padY);
    c.lineTo(kx, ky);
    c.stroke();
    c.lineCap = "butt";
    disc(kx, ky, 14, accent);
    disc(kx, ky, 6, "#ffffffcc");
    if (tilting) text(c, time < 8 ? "TILT · tap pad to level" : "TILT", padX + PAD + 10, padY + PAD - 6, 10, accent, { align: "left" });
    c.globalAlpha = 1;
  }
  let frame = 0, last = performance.now();
  function tick(now: number) {
    if (isPaused()) {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = clamp((now - last) / 1000, 0, 0.04);
    last = now;
    const dt = fx.step(real);
    time += dt;
    if (ready > 0) {
      ready -= real;
      if (ready < 0.5 && ready + real >= 0.5) fx.banner("GO!", C.good);
    }
    if (death) {
      death -= real;
      if (death <= 0) {
        controls.abort();
        gameOver(endMsg);
        return;
      }
    } else if (ready <= 0 && dt) update(dt);
    for (const t of trail) t.life -= dt;
    levelFlash = Math.max(0, levelFlash - real * 2.5);
    for (const s of waves) if (s.t < 1) s.t += dt * 3.5;
    fx.danger = danger && !reducedMotion() ? 1 : 0;
    backdrop(c, w, h, time, theme, { level: Math.floor(me.mass / 90), pulse: combo.fever > 0 ? 1 : 0 });
    world();
    if (!death || ended) drawHud();
    fx.drawOverlay(c, w, h);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    controls.abort();
    cancelAnimationFrame(frame);
  };
};

export default start;
