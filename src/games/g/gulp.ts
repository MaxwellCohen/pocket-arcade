import type { StartGame } from "../types";

type Point = { x: number; y: number };
type Orb = Point & {
  name: string; color: string; mass: number; r: number; phase: number;
  vx: number; vy: number; dx: number; dy: number; think: number; pulse: number;
};
type Mote = Point & { color: string; phase: number };
type Power = "Surge" | "Magnet" | "Shield";

const tau = Math.PI * 2;
const cyan = "#35eaff", green = "#57ffc0", red = "#ff526f", violet = "#b086ff";
const colors = ["#ff73ca", "#a081ff", "#ffaf49", "#47e69c", "#4c9aff", "#ff726b", "#e4ed63"];
const powers: Record<Power, string> = { Surge: "#ffda63", Magnet: "#ff82e4", Shield: cyan };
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
    dx: 0, dy: 0, think: 0, pulse: 0,
  });
  const me = orb("You", cyan, 36, mid);
  const blobs = [me];
  const motes: Mote[] = Array.from({ length: 300 }, (_, i) => ({
    ...spot(12), phase: random(0, tau), color: colors[i % colors.length],
  }));
  const pickups: (Point & { kind: Power; wait: number })[] = [];
  const sparks: (Point & { vx: number; vy: number; life: number; color: string })[] = [];
  const labels: (Point & { text: string; life: number; color: string })[] = [];
  const clouds = Array.from({ length: 30 }, (_, i) => ({
    ...spot(0), color: i % 2 ? "#7025ef29" : "#1454ba33", r: random(180, 420),
  }));
  const camera = { ...mid };
  let zoom = unit, time = 0, shake = 0, death = 0, playing = false, nextWave = 0;
  let surge = 0, magnet = 0, shield = false, immune = 0;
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
  for (let i = 0; i < 12; i++) {
    const kind = (["Surge", "Magnet", "Shield"] as const)[i % 3];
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
    for (let i = 0; i < count && sparks.length < 140; i++) {
      const a = random(0, tau), v = random(45, 200);
      sparks.push({ x: p.x, y: p.y, vx: v * Math.cos(a), vy: v * Math.sin(a), life: random(0.25, 0.68), color });
    }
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
      if (immune > 0) return;
      if (shield) {
        shield = false;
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
        shake = 9;
        spray(me, cyan, 48);
        resetInput();
      }
      return;
    }
    const gain = Math.ceil(food.mass * (eater === me ? 0.7 : 0.38));
    grow(eater, gain);
    spray(food, food.color, 16);
    if (eater === me) {
      popup("+" + gain, green);
      shake = Math.min(8, 2 + gain * 0.18);
    }
    spawn(blobs.indexOf(food) - 1);
  }
  function update(dt: number) {
    surge -= dt;
    magnet -= dt;
    immune -= dt;
    cooldown -= dt;
    steer();
    for (const b of blobs) {
      b.pulse = Math.max(0, b.pulse - dt * 4);
      if (b !== me && (b.think -= dt) <= 0) think(b);
      const speed = 185 * (36 / b.mass) ** 0.13 * (b === me && surge > 0 ? 1.55 : 1);
      if (b === me && dash > 0) {
        b.vx = aimX * 680;
        b.vy = aimY * 680;
        spray(b, cyan, 2);
      } else {
        const easing = 1 - Math.exp(-dt * (b === me ? 11 : 6));
        b.vx += (b.dx * speed - b.vx) * easing;
        b.vy += (b.dy * speed - b.vy) * easing;
      }
      b.x = clamp(b.x + dt * b.vx, b.r, width - b.r);
      b.y = clamp(b.y + dt * b.vy, b.r, height - b.r);
    }
    dash -= dt;
    for (const p of pickups) {
      if ((p.wait -= dt) > 0 || dist2(me, p) > (me.r + 12) ** 2) continue;
      if (p.kind === "Surge") surge = 6;
      if (p.kind === "Magnet") magnet = 8;
      if (p.kind === "Shield") shield = true;
      spray(p, powers[p.kind], 20);
      popup(p.kind, powers[p.kind]);
      Object.assign(p, spot(40), { wait: 9 });
    }
    let collected = 0;
    for (const m of motes) {
      if (magnet > 0 && dist2(m, me) < (me.r + 180) ** 2) {
        m.x += (me.x - m.x) * dt * 6;
        m.y += (me.y - m.y) * dt * 6;
      }
      for (const b of blobs) {
        if (dist2(b, m) > (b.r + 2) ** 2) continue;
        if (b === me) collected++;
        else grow(b, 1);
        spray(m, m.color, b === me ? 6 : 2);
        Object.assign(m, spot(12));
        break;
      }
    }
    if (collected) {
      grow(me, collected);
      popup("+" + collected, cyan);
    }
    for (let i = 0; i < blobs.length; i++) {
      const a = blobs[i];
      for (let j = i + 1; j < blobs.length; j++) {
        const b = blobs[j];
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
    c.fillStyle = "#08091a";
    c.fillRect(0, 0, width, height);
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
      c.beginPath();
      if (p.kind === "Magnet") {
        c.moveTo(-5, -6); c.lineTo(-5, 2);
        c.arc(0, 2, 5, Math.PI, 0, true);
        c.lineTo(5, -6);
        c.lineWidth = 4;
        c.strokeStyle = color;
        c.stroke();
      } else {
        if (p.kind === "Surge") {
          c.moveTo(3, -10); c.lineTo(-7, 2); c.lineTo(-1, 2);
          c.lineTo(-3, 10); c.lineTo(7, -2); c.lineTo(1, -2);
        } else {
          c.moveTo(0, -9); c.lineTo(7, -6); c.quadraticCurveTo(8, 5, 0, 9);
          c.quadraticCurveTo(-8, 5, -7, -6);
        }
        c.fill();
      }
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
  function world() {
    c.save();
    c.translate(w / 2 + random(-shake, shake), h / 2 + random(-shake, shake));
    c.scale(zoom, zoom);
    c.translate(-camera.x, -camera.y);
    arena();
    if (playing) {
      for (const b of blobs) {
        if (b === me || !visible(b, b.r * 2)) continue;
        body(b, b.x, b.y, b.r * (1 + b.pulse * 0.09));
        if (b.r * zoom >= 15) label(b.name, b.x, b.y, clamp(b.r * 0.47, 10 / zoom, 22), "#10102e");
      }
      if (!death) {
        const r = me.r * (1 + me.pulse * 0.09);
        if (shield || immune > 0) {
          disc(me.x, me.y, r + 15, "#38eaff35");
          ring(me.x, me.y, r + 15, "#afffff", 3);
        }
        body(me, me.x, me.y, r);
        ring(me.x, me.y, r + 8, "#ffffff35", 2);
        ring(me.x, me.y, r + 8, cooldown > 0 ? "#fff" : cyan + "bd", 2, 1 - Math.max(0, cooldown) / recharge);
      }
      for (const s of sparks) {
        c.globalAlpha = Math.min(1, s.life * 3);
        disc(s.x, s.y, 1 + 4 * s.life, s.color);
      }
      for (const p of labels) {
        c.globalAlpha = Math.min(1, p.life * 3);
        label(p.text, p.x, p.y, 16 / zoom, p.color);
      }
    }
    c.restore();
  }
  function hud() {
    const sx = w / 2 + (me.x - camera.x) * zoom, sy = h / 2 + (me.y - camera.y) * zoom;
    const ranking = [...blobs].sort((a, b) => b.mass - a.mass);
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
    const active = [surge > 0 && "Surge " + Math.ceil(surge), magnet > 0 && "Magnet " + Math.ceil(magnet), shield && "Shield"].filter(Boolean);
    if (active.length) {
      const text = active.join("  ·  ");
      box(w / 2 - 108, h - 41, 216, 30, 15, "#0a0b29cb");
      label(text, w / 2, h - 26, 13, "#efffff");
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
    label("Glutton Glow", 0, -29 + float * 2, 53, gradient);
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
    const dt = clamp((now - last) / 1000, 0, 0.04);
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt * 22);
    if (death) {
      death -= dt;
      if (death <= 0) {
        controls.abort();
        gameOver("Absorbed!");
        return;
      }
    } else if (playing) update(dt);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if ((s.life -= dt) <= 0) sparks.splice(i, 1);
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
