import type { StartGame } from "../types";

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
const random = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const bigger = (a: Orb, b: Orb) => a.mass * 10 >= b.mass * 11;
const radius = (mass: number) => 5.2 * Math.min(mass, 800) ** 0.4 + 18 * Math.log(Math.max(1, mass / 800));

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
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
    ...spot(12), phase: random(0, tau), color: colors[i % colors.length], vx: 0, vy: 0,
  }));
  const pickups: (Point & { kind: Power; wait: number })[] = [];
  const sparks = Array.from({ length: 196 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "" }));
  const waves = Array.from({ length: 16 }, () => ({ x: 0, y: 0, r: 0, t: 1, color: "", tendril: false }));
  const trail = Array.from({ length: 6 }, () => ({ x: 0, y: 0, life: 0 }));
  let sparkIndex = 0, waveIndex = 0, trailIndex = 0, trailTime = 0;
  const labels: (Point & { text: string; life: number; color: string })[] = [];
  const clouds = Array.from({ length: 30 }, (_, i) => ({
    ...spot(0), color: i % 2 ? "#7025ef29" : "#1454ba33", r: random(180, 420),
  }));
  const camera = { ...mid };
  let zoom = unit, time = 0, shake = 0, death = 0, playing = false, nextWave = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const active: Record<Power, number> = { Surge: 0, Magnet: 0, Shield: 0, Split: 0, "Spike Shell": 0, Vortex: 0, Ghost: 0, "Mass Bomb": 0 };
  const clone = { ...mid };
  let immune = 0, nextBonus = 8, bonusIndex = Math.floor(random(0, kinds.length));
  let freeze = 0, slow = 0, kickX = 0, kickY = 0, danger = false;
  let chain = 0, chainTime = 0, fever = 0, banner = 0, flash = 0, prize: Power = "Magnet";
  let dash = 0, cooldown = 0, aimX = 1, aimY = 0;
  const recharge = 2.6;

  function spawn(i: number) {
    const hunter = i >= 36;
    const mass = Math.round(hunter ? me.mass * random(1.28, 1.65)
      : i % 6 === 0 ? random(58, 112) : random(9, 33) + clamp(me.mass - 36, 0, 600) * random(0, 0.34));
    const r = radius(mass);
    let p = spot(r);
    for (let n = 0; n < 32; n++) {
      if (dist2(me, p) > (me.r + r + (mass >= me.mass ? 300 : 90)) ** 2 &&
          !blobs.some(b => dist2(b, p) < (b.r + r + 18) ** 2)) break;
      p = spot(r);
    }
    blobs[i + 1] = orb(names[i], colors[i % colors.length], mass, p);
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
  let stick: (Point & { id: number; dx: number; dy: number }) | undefined;
  let lastTap = -Infinity, downAt = 0;
  function steer() {
    let x = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
    let y = Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp"));
    if (!x && !y && stick) {
      x = stick.dx / 34;
      y = stick.dy / 34;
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
    if (cooldown > 0 || death || me.mass <= 4) return;
    steer();
    dash = 0.18;
    cooldown = recharge;
    grow(me, -Math.max(1, Math.round(me.mass * 0.03)));
  }
  function begin() {
    if (!playing) {
      playing = true;
      setScore(me.mass);
    }
  }
  function down(e: PointerEvent) {
    if (stick || death || e.button !== 0) return;
    begin();
    const x = e.offsetX, y = e.offsetY;
    stick = { id: e.pointerId, x, y, dx: 0, dy: 0 };
    canvas.setPointerCapture(e.pointerId);
    downAt = performance.now();
    if (downAt - lastTap < 310) {
      const dx = x - w / 2 - (me.x - camera.x) * zoom;
      const dy = y - h / 2 - (me.y - camera.y) * zoom;
      const d = Math.hypot(dx, dy);
      if (d > 16) { aimX = dx / d; aimY = dy / d; }
      burst();
      lastTap = -Infinity;
    }
  }
  function move(e: PointerEvent) {
    if (stick?.id !== e.pointerId) return;
    stick.dx = e.offsetX - stick.x;
    stick.dy = e.offsetY - stick.y;
  }
  function up(e: PointerEvent) {
    if (stick?.id !== e.pointerId) return;
    if (e.type === "pointerup" && performance.now() - downAt < 230 && Math.hypot(stick.dx, stick.dy) < 14)
      lastTap = performance.now();
    stick = undefined;
  }
  function keydown(e: KeyboardEvent) {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Enter"].includes(e.code) || death) return;
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
    e.preventDefault();
    if (e.repeat) return;
    if (playing && e.code === "Space") burst();
    begin();
    keys.add(e.code);
  }
  function resetInput() {
    keys.clear();
    stick = undefined;
    lastTap = -Infinity;
  }
  const controls = new AbortController();
  const opts = { signal: controls.signal };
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
    for (let i = 0; i < count; i++) {
      const a = random(0, tau), v = random(45, 200);
      const s = sparks[sparkIndex++ % sparks.length];
      s.x = p.x; s.y = p.y; s.vx = v * Math.cos(a); s.vy = v * Math.sin(a);
      s.life = random(.25, .68); s.color = color;
    }
  }
  function wave(p: Point, color: string, r: number, tendril = false) {
    const s = waves[waveIndex++ % waves.length];
    s.x = p.x; s.y = p.y; s.color = color; s.r = r; s.t = 0; s.tendril = tendril;
  }
  function impact(p: Point, force: number) {
    freeze = .055; shake = force;
    const angle = Math.atan2(me.y - p.y, me.x - p.x);
    kickX = Math.cos(angle); kickY = Math.sin(angle);
  }
  function collect(p: Point & { kind: Power }) {
    prize = p.kind; banner = 1.1; flash = .08;
    active[prize] = duration[prize];
    spray(p, powers[prize], 24);
    wave(me, powers[prize], me.r + 80);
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
    chain = chainTime > 0 ? chain + 1 : 1;
    chainTime = 2.2;
    if (chain % 6 === 0 && fever <= 0) {
      fever = 5; slow = .24;
      wave(me, powers.Surge, me.r + 150);
    }
    if (fever > 0) amount *= 2;
    grow(me, amount);
    popup("+" + amount, color);
    wave(me, color, me.r + 32);
  }
  function popup(text: string, color: string) {
    labels.push({ x: me.x, y: me.y - me.r - 10 / zoom, text, color, life: 0.85 });
  }
  function think(b: Orb) {
    b.think = random(0.1, 0.22);
    const hunter = blobs.indexOf(b) > 36;
    let danger: Orb | undefined, target: Point | undefined;
    let threat = Infinity, best = Infinity;
    for (const other of blobs) {
      if (other === b) continue;
      const sep = Math.sqrt(dist2(b, other)) - b.r - other.r;
      if (bigger(other, b) && sep < 135 && sep < threat) {
        danger = other;
        threat = sep;
      } else if (bigger(b, other)) {
        const cost = hunter && other === me ? sep * 0.35 : sep;
        if (cost < (hunter ? 310 : 175) && cost < best) {
          target = other;
          best = cost;
        }
      }
    }
    if (active.Split && (hunter || bigger(b, me)) && dist2(b, clone) < (hunter ? 950 : 410) ** 2) {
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
    const speed = (hunter ? 0.98 : danger ? 0.69 : 0.79) / Math.hypot(x, y);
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
        popup("Blocked!", cyan);
      } else {
        death = 0.8;
        impact(eater, 9); slow = .52;
        wave(me, cyan, me.r + 130);
        spray(me, cyan, 48);
        resetInput();
      }
      return;
    }
    const amount = Math.ceil(food.mass * (eater === me ? 0.7 : 0.38));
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
    fever -= dt; chainTime -= dt; banner -= dt;
    immune -= dt;
    cooldown -= dt;
    steer();
    if ((nextBonus -= dt) <= 0) {
      nextBonus = random(15, 21);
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
    if (time >= nextWave) {
      nextWave = time + 1;
      const hunters = me.mass >= 450 ? 3 : me.mass >= 240 ? 2 : me.mass >= 90 ? 1 : 0;
      if (blobs.length < 37 + hunters) spawn(blobs.length - 1);
      else if (blobs.filter(b => bigger(b, me)).length < Math.max(1, hunters)) {
        const i = blobs.findIndex((b, index) => index >= 37 && !bigger(b, me) && !visible(b, b.r * 2));
        if (i !== -1) spawn(i - 1);
        else if (blobs.length < 40) spawn(blobs.length - 1);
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
  function halo(x: number, y: number, r: number, color: string) {
    const glow = c.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, color);
    glow.addColorStop(1, color.slice(0, 7) + "00");
    c.fillStyle = glow;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function box(x: number, y: number, a: number, b: number, r: number, fill: Paint) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, a, b, r);
    c.fill();
  }
  function label(s: string, x: number, y: number, size: number, color: Paint, align: CanvasTextAlign = "center") {
    c.font = `850 ${size}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    c.textAlign = align;
    c.fillStyle = color;
    c.fillText(s, x, y);
  }
  function arena() {
    c.fillStyle = fever > 0 ? "#25102b" : me.mass > 240 ? "#100927" : me.mass > 90 ? "#071427" : "#08091a";
    c.fillRect(0, 0, width, height);
    if (chainTime > 1.85 && !reduced.matches) halo(me.x, me.y, me.r + 270, fever > 0 ? "#ff74593a" : "#425ffe32");
    for (const p of clouds) if (visible(p, p.r)) halo(p.x, p.y, p.r, p.color);
    c.strokeStyle = "#8da1ff16";
    c.lineWidth = 1 / zoom;
    c.beginPath();
    for (let x = 0; x < width; x += 60) { c.moveTo(x, 0); c.lineTo(x, height); }
    for (let y = 0; y < height; y += 60) { c.moveTo(0, y); c.lineTo(width, y); }
    c.stroke();
    c.strokeStyle = "#976aff";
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
      halo(0, 0, 34, color + "b0");
      disc(0, 0, 14, "#171332");
      ring(0, 0, 14, color, 2);
      c.fillStyle = color;
      c.fill(icons[p.kind], "evenodd");
      c.restore();
    }
  }
  function body(b: Orb, x: number, y: number, r: number, hero = false) {
    const player = b === me, threat = !player && bigger(b, me), prey = !player && bigger(me, b);
    const beat = Math.sin(time * 4 + b.phase);
    const rim = player ? cyan : threat ? red : prey ? green : "#c2bcef";
    c.save();
    c.translate(x, y);
    halo(0, 0, r * 1.95, rim + (player ? "aa" : "73"));
    if (threat) ring(0, 0, r + 6 + beat * 2, red + "b0", 2.5);
    const fill = c.createRadialGradient(-r * 0.33, -r * 0.45, 0, 0, 0, r * 1.06);
    fill.addColorStop(0, player ? "#e1ffff" : "#ffffff");
    fill.addColorStop(0.35, b.color);
    fill.addColorStop(0.78, player ? "#3271fd" : b.color + "ab");
    fill.addColorStop(1, player ? "#9955ff" : "#221252");
    c.beginPath();
    for (let i = 0; i < 48; i++) {
      const a = tau * i / 48;
      const edge = r * (1 + 0.038 * Math.sin(a * 3 + time * 3 + b.phase) + 0.023 * Math.cos(a * 5 - time * 2));
      c.lineTo(edge * Math.cos(a), edge * Math.sin(a));
    }
    c.closePath();
    c.fillStyle = fill;
    c.fill();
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
      disc(t.x, t.y, me.r * (.65 + t.life), active.Surge ? powers.Surge : cyan);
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
    const punch = reduced.matches ? 0 : shake;
    c.translate(w / 2 + (kickX + random(-.6, .6)) * punch, h / 2 + (kickY + random(-.6, .6)) * punch);
    const scale = zoom * (1 + punch * .004);
    c.scale(scale, scale);
    c.translate(-camera.x, -camera.y);
    arena();
    if (playing) {
      aura();
      for (const b of blobs) {
        if (b === me || !visible(b, b.r * 2)) continue;
        body(b, b.x, b.y, b.r * (1 + b.pulse * 0.09));
        if (b.r * zoom >= 15) label(b.name, b.x, b.y, clamp(b.r * 0.47, 10 / zoom, 22), "#10102e");
      }
      if (!death) {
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
        c.globalAlpha = 1;
        ring(me.x, me.y, r + 8, "#ffffff35", 2);
        ring(me.x, me.y, r + 8, cooldown > 0 ? "#fff" : cyan + "bd", 2, 1 - Math.max(0, cooldown) / recharge);
      }
      c.globalCompositeOperation = "lighter";
      for (const s of sparks) {
        if (s.life <= 0) continue;
        c.globalAlpha = Math.min(1, s.life * 3);
        c.strokeStyle = s.color; c.lineWidth = 1 + 3 * s.life;
        c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - s.vx * .055, s.y - s.vy * .055); c.stroke();
      }
      c.globalCompositeOperation = "source-over";
      for (const p of labels) {
        c.globalAlpha = Math.min(1, p.life * 3);
        label(p.text, p.x, p.y, 16 / zoom, p.color);
      }
    }
    c.restore();
  }
  const vignette = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .28, w / 2, h / 2, Math.hypot(w, h) / 2);
  vignette.addColorStop(0, "#ff164600"); vignette.addColorStop(1, "#ff164689");
  const ranking: Orb[] = [];
  function hud() {
    const sx = w / 2 + (me.x - camera.x) * zoom, sy = h / 2 + (me.y - camera.y) * zoom;
    if (!reduced.matches && (danger || flash > 0)) {
      c.globalAlpha = flash > 0 ? flash * 2 : .46 + .25 * Math.sin(time * 8);
      c.fillStyle = flash > 0 ? powers[prize] : vignette;
      c.fillRect(0, 0, w, h); c.globalAlpha = 1;
    }
    for (let i = 0; i < blobs.length; i++) ranking[i] = blobs[i];
    ranking.sort((a, b) => b.mass - a.mass);
    const rank = ranking.indexOf(me);
    c.save();
    const scale = clamp(Math.min(w / 360, h / 360), 0.78, 1.17);
    c.scale(scale, scale);
    const rows = rank < 5 ? 5 : 6;
    if (sx < 150 * scale && sy < 165 * scale) c.globalAlpha = 0.22;
    box(10, 10, 116, 30 + rows * 17, 14, "#080921c9");
    label("TOP 5", 22, 25, 10, "#a5a7da", "left");
    for (let i = 0; i < rows; i++) {
      const pos = i === 5 ? rank : i;
      const b = ranking[pos], y = 43 + i * 17;
      const ink = b === me ? cyan : "#eeeefa";
      label(String(pos + 1), 22, y, 10, "#9d9dc4");
      label(b.name, 35, y, 11, ink, "left");
      label(String(b.mass), 117, y, 11, ink, "right");
    }
    c.globalAlpha = sx > w - 125 * scale && sy < 125 * scale ? 0.22 : 1;
    const ratio = 88 / Math.max(width, height), mw = width * ratio, mh = height * ratio;
    const mx = w / scale - mw - 16;
    box(mx - 6, 10, mw + 12, mh + 12, 10, "#090920cb");
    c.lineWidth = 1;
    c.strokeStyle = "#9d96f144";
    c.strokeRect(mx, 16, mw, mh);
    for (const b of blobs) {
      if (b !== me) disc(mx + b.x * ratio, 16 + b.y * ratio, 1.5, bigger(b, me) ? red : bigger(me, b) ? green : violet);
    }
    disc(mx + me.x * ratio, 16 + me.y * ratio, 4, cyan);
    disc(mx + me.x * ratio, 16 + me.y * ratio, 2.2, "#fff");
    c.restore();
    let count = 0;
    for (const k of kinds) if (active[k]) count++;
    const gap = Math.min(38, w / kinds.length), y = sy > h - 110 ? 35 : h - 28;
    let x = (w - (count - 1) * gap) / 2;
    for (const k of kinds) if (active[k]) {
      c.save(); c.translate(x, y); c.scale(gap / 38, gap / 38);
      disc(0, 0, 16, "#080921ef");
      ring(0, 0, 15, powers[k], 2.5, k === "Shield" ? 1 : active[k] / duration[k]);
      c.fillStyle = powers[k]; c.fill(icons[k], "evenodd");
      c.restore(); x += gap;
    }
    if (banner > 0) {
      const by = y < h / 2 ? y + 36 : y - 36;
      c.globalAlpha = Math.min(1, banner * 4);
      box(w / 2 - 73, by - 13, 146, 26, 13, "#080921da");
      label(prize.toUpperCase() + "!", w / 2, by, 15, powers[prize]);
      c.globalAlpha = 1;
    }
    if (fever > 0 || (chain > 1 && chainTime > 0)) {
      const pop = reduced.matches ? 0 : Math.max(0, (chainTime - 1.94) / .26);
      c.save(); c.translate(w / 2, y < h / 2 ? h - 32 : 32);
      c.rotate(pop * -.12);
      const ink = fever > 0 ? powers.Surge : chain >= 4 ? green : cyan;
      label(fever > 0 ? "FEVER ×2" : chain + "×", 0, 0, (fever > 0 ? 16 : 14 + chain) * (1 + .3 * pop), ink);
      if (fever > 0) box(-36, 14, 72 * fever / 5, 3, 1, ink);
      c.restore();
    }
    if (stick) {
      const size = Math.max(1, Math.hypot(stick.dx, stick.dy) / 35);
      disc(stick.x, stick.y, 42, "#bbdfff13");
      ring(stick.x, stick.y, 42, "#bdffff65", 1.5);
      disc(stick.x + stick.dx / size, stick.y + stick.dy / size, 16, "#daffff93");
    }
  }
  function intro() {
    c.fillStyle = "#0707208a";
    c.fillRect(0, 0, w, h);
    c.save();
    c.translate(w / 2, h / 2);
    const size = Math.min(w / 365, h / 440, 1.35);
    c.scale(size, size);
    const float = Math.sin(time * 2);
    halo(0, -60, 245, "#682acd70");
    body(me, 0, -136 + float * 5, 54, true);
    for (let i = 0; i < 3; i++) {
      const x = 72 + i * 26, y = -120 - i * 13 + 5 * Math.sin(time * 2 - i);
      halo(x, y, 22, green + "89");
      disc(x, y, 4 + i, green);
      disc(x - 1, y - 1, 2, "#fff");
    }
    const gradient = c.createLinearGradient(-135, 0, 135, 0);
    gradient.addColorStop(0, "#d681ff");
    gradient.addColorStop(0.56, "#82aaff");
    gradient.addColorStop(1, cyan);
    label("Glutton Glow", 0, -29 + float * 2, 42, gradient);
    label("Eat smaller", -70, 20, 17, green);
    label("•", 0, 20, 14, "#9b9ac8");
    label("Flee bigger", 70, 20, 17, red);
    label("Drag or use arrow keys to move", 0, 70, 15, "#eeeefe");
    label("Double-tap or press Space to dash", 0, 94, 14, "#c6c5e6");
    const y = 153 + float * 2;
    box(-107, y - 27, 214, 54, 27, gradient);
    label("Tap to start", 0, y, 21, "#100e32");
    c.restore();
  }
  let frame = 0, last = performance.now();
  function tick(now: number) {
    const real = clamp((now - last) / 1000, 0, 0.04);
    last = now;
    const dt = freeze > 0 ? 0 : real * (slow > 0 ? .4 : 1);
    flash -= real;
    freeze -= real;
    if (dt) slow -= real;
    time += dt;
    shake = Math.max(0, shake - dt * 32);
    if (death) {
      death -= real;
      if (death <= 0) {
        controls.abort();
        gameOver("Absorbed!");
        return;
      }
    } else if (playing && dt) update(dt);
    for (const t of trail) t.life -= dt;
    for (const s of waves) if (s.t < 1) s.t += dt * (s.tendril ? 3.5 : 2.5);
    for (const s of sparks) {
      if (s.life <= 0) continue;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      const p = labels[i];
      p.y -= 46 * dt / zoom;
      if ((p.life -= dt) <= 0) labels.splice(i, 1);
    }
    c.fillStyle = "#1c1044";
    c.fillRect(0, 0, w, h);
    c.textBaseline = "middle";
    world();
    if (!playing) intro();
    else if (!death) hud();
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    controls.abort();
    cancelAnimationFrame(frame);
  };
};

export default start;
