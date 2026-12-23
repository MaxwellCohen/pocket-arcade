import type { GameMeta, StartGame } from "../types";
import { C, Fx, TAU, ball, block, glow, hud, powerOrb, rrect, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "free", name: "Free Range", desc: "How far can one chicken go?" },
    { id: "home", name: "Homeward", desc: "10 levels. Reach the barn at the end of each road." },
    { id: "rush", name: "Rush Hour", desc: "Busier roads, and the hawk is in a hurry." },
  ],
  howTo: [
    "Tap to hop forward. Swipe to hop left, right or back.",
    "Dodge traffic and trains. Ride logs and lily pads over water.",
    "Keep moving! 6 quick hops give hot feet: double points per row. Stragglers feed the hawk.",
  ],
  keys: ["Arrows or WASD hop", "Space hops forward"],
};

const DIFF = {
  easy: { speed: 0.75, gap: 1.3, lives: 3, creep: 0.2 },
  normal: { speed: 1, gap: 1, lives: 2, creep: 0.4 },
  hard: { speed: 1.25, gap: 0.85, lives: 1, creep: 0.65 },
};
const LEVELS = 10, COLS = 9, HOP = 0.12;
/** Lanes wrap over the field plus this many hidden columns on each side. */
/** Rows gained in a row, each within PACE seconds, before the feet catch fire. */
const HOT = 6, PACE = 0.95;
const MARGIN = 3, SPAN = COLS + MARGIN * 2;
const TRAIN_SPEED = 28, TRAIN_LEN = 20, TRAIN_WARN = 1.3;

type Kind = "grass" | "road" | "logs" | "pads" | "rail" | "barn";
type Item = { x: number; len: number; c: number };
interface Row {
  kind: Kind;
  /** Trees on grass, lily pads on water: one flag per column. */
  mask: boolean[];
  /** Cells per second, signed. Rails only use the sign. */
  v: number;
  items: Item[];
  period: number;
  phase: number;
  pick: { col: number; kind: "corn" | "shield" } | null;
}

const CARS = ["#ff5f6d", "#4facfe", "#ffd84d", "#c471f5", "#f4f5ff", "#39e58c"];
const mod = (a: number, n: number) => ((a % n) + n) % n;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const start: StartGame = ({ ctx: c, canvas, w: W, h: H, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const fx = new Fx();
  const S = Math.min(W / COLS, H / 10), X0 = (W - S * COLS) / 2, HOME_Y = H * 0.66;
  const X = (x: number) => X0 + (x + 0.5) * S;
  const Y = (r: number) => HOME_Y - (r - cam) * S;
  /** Rows the chicken may trail the camera before the hawk gets it. */
  const behind = (H - HOME_Y) / S - 0.35;
  const rush = mode === "rush", home = mode === "home";
  const coat = skin === 1 ? "#d7e4f2" : skin === 2 ? "#ffd24a" : "#ffffff", shade = skin === 1 ? "#9fb4ca" : skin === 2 ? "#d99a1c" : "#d5daf0";
  canvas.style.touchAction = "none";

  let rows: Row[] = [], path = 4, goal = Infinity;
  let level = 1, lives = D.lives, score = 0, banked = 0, far = 0, corn = 0;
  let feet = 0, pace = 0, extra = 0;
  let row = 0, x = 4, hop: { x0: number; r0: number; x1: number; r1: number; t: number } | null = null;
  let face = 0, queued = -1, cam = 0, moved = false, safe = 0, shield = false;
  let dead: { how: "hit" | "swim" | "hawk"; t: number } | null = null, clear = 0, ready = 0.7;
  let time = 0, clock = 0, last = performance.now(), frame = 0;
  let pointer = -1, sx = 0, sy = 0;

  // ---------- Road building ----------

  const heat = () => (home ? level * 12 : rows.length) + (rush ? 40 : 0);

  function lane(kind: "road" | "logs", dir: number): Row {
    const hot = Math.min(1, heat() / 160), items: Item[] = [];
    const road = kind === "road";
    const v = (road ? 1.6 + random() * 1.8 + hot * 1.4 : 1 + random() * 0.9 + hot * 0.5) * D.speed * dir;
    for (let at = random() * 2; ;) {
      const len = road ? random() < 0.25 ? 2.1 : 1.15 : 2.2 + Math.floor(random() * 3) * 0.8;
      const gap = road ? (2.3 + random() * 3.2 - hot * 0.7) * D.gap : 1.3 + random() * 1.1 + hot * 0.4;
      if (at + len + gap > SPAN && items.length) break;
      items.push({ x: at + len / 2, len, c: Math.floor(random() * CARS.length) });
      at += len + gap;
    }
    return { kind, mask: [], v, items, period: 0, phase: 0, pick: null };
  }

  /** A row crossed on foot. A clear path of columns always links it to its neighbors. */
  function footing(kind: "grass" | "pads" | "barn", density: number): Row {
    const next = clamp(path + Math.floor(random() * 5) - 2, 1, COLS - 2);
    const lo = Math.min(path, next), hi = Math.max(path, next);
    path = next;
    const pads = kind === "pads";
    const mask = Array.from({ length: COLS }, (_, i) => {
      const on = random() < density;
      return i >= lo && i <= hi ? pads : on;
    });
    const r: Row = { kind, mask, v: 0, items: [], period: 0, phase: 0, pick: null };
    const roll = random();
    if (kind !== "barn" && roll < 0.4) r.pick = { col: next, kind: roll < 0.03 && rows.length > 12 ? "shield" : "corn" };
    return r;
  }

  function more() {
    const hot = Math.min(1, heat() / 160), r = random();
    const count = 1 + Math.floor(random() * (r < 0.5 ? 2.2 + hot * 2.8 : 1.6 + hot * 1.4));
    let dir = random() < 0.5 ? -1 : 1;
    for (let i = 0; i < count; i++) {
      if (r < 0.5) {
        rows.push(lane("road", dir));
        if (random() < 0.7) dir = -dir;
      } else if (r < 0.72) {
        rows.push(lane("logs", dir));
        dir = -dir;
      } else if (r < 0.84) rows.push(footing("pads", 0.3));
      else if (rows.length > 10 || home) {
        const period = 4.5 + random() * 3;
        rows.push({ kind: "rail", mask: [], v: dir, items: [], period, phase: random() * period, pick: null });
      }
    }
    for (let i = random() < 0.35 && !rush ? 2 : 1; i > 0; i--) rows.push(footing("grass", 0.24));
  }

  function build() {
    rows = [];
    path = 4;
    for (let i = 0; i < 3; i++) rows.push(footing("grass", 0));
    for (const r of rows) r.pick = null;
    goal = home ? 14 + level * 4 : Infinity;
    if (home) {
      while (rows.length < goal) more();
      rows.length = goal;
      rows.push(footing("barn", 0), footing("grass", 0.6), footing("grass", 0.6));
      for (const r of rows.slice(goal)) r.pick = null;
    }
    while (rows.length < goal && rows.length < 40) more();
    row = far = cam = feet = 0;
    x = 4;
    hop = null;
    queued = -1;
    moved = false;
    ready = 0.7;
    fx.banner(home ? "LEVEL " + level : "GO, CHICKEN!", theme.a, home ? "Barn in " + goal + " hops" : undefined);
  }

  // ---------- Rules ----------

  const itemX = (r: Row, it: Item) => mod(it.x + r.v * clock, SPAN) - MARGIN - 0.5;
  /** Distance the front of the train has covered past the edge, or -1 while the track is quiet. */
  function train(r: Row) {
    const t = mod(clock + r.phase, r.period);
    return t * TRAIN_SPEED < COLS + TRAIN_LEN + 2 ? t * TRAIN_SPEED : -1;
  }
  const warning = (r: Row) => mod(clock + r.phase, r.period) > r.period - TRAIN_WARN || train(r) >= 0;

  function crushed(r: Row, at: number) {
    if (r.kind === "road") return r.items.some((it) => Math.abs(itemX(r, it) - at) < it.len / 2 + 0.24);
    if (r.kind !== "rail") return false;
    const head = train(r), d = r.v > 0 ? at + 0.5 : COLS - 0.5 - at;
    return head >= 0 && d < head + 0.2 && d > head - TRAIN_LEN;
  }

  const blocked = (r: number, col: number) => col < 0 || col >= COLS || r < 0 || (rows[r].kind === "grass" && rows[r].mask[col]);

  function tryHop(dir: number) {
    if (dead || clear || ready > 0) return;
    if (hop) {
      queued = dir;
      return;
    }
    face = dir;
    const r1 = row + (dir === 0 ? 1 : dir === 2 ? -1 : 0);
    let x1 = x + (dir === 1 ? 1 : dir === 3 ? -1 : 0);
    // Logs keep the chicken between columns; everything else snaps to one.
    if (r1 < 0 || rows[r1].kind !== "logs") x1 = Math.round(x1);
    if (blocked(r1, Math.round(x1))) return;
    hop = { x0: x, r0: row, x1, r1, t: 0 };
    moved = true;
  }

  function die(how: "hit" | "swim" | "hawk") {
    if (dead || safe > 0) return;
    if (shield && how === "hit") {
      shield = false;
      safe = 1.4;
      fx.flash(C.info);
      fx.popup(X(x), Y(row) - S, "SAVED!", C.info, true);
      return haptic("hit");
    }
    dead = { how, t: 0 };
    feet = 0;
    lives--;
    fx.shake(10);
    if (how === "swim") {
      fx.burst(X(x), Y(row), "#9be8ff", 26);
      fx.ring(X(x), Y(row), "#9be8ff", S);
    } else {
      fx.burst(X(x), Y(row), coat, 26);
      fx.debris(X(x), Y(row), theme.a, 6);
    }
    haptic("big");
  }

  function revive() {
    dead = null;
    shield = false;
    let r = Math.min(row, rows.length - 1);
    while (r > 0 && rows[r].kind !== "grass") r--;
    row = r;
    const col = clamp(Math.round(x), 0, COLS - 1);
    x = [...Array(COLS).keys()].filter((i) => !blocked(r, i)).sort((a, b) => Math.abs(a - col) - Math.abs(b - col))[0];
    cam = Math.min(cam, r);
    hop = null;
    queued = -1;
    face = 0;
    safe = 1.2;
    moved = false;
    fx.banner("TRY AGAIN", C.warn, lives + (lives === 1 ? " life left" : " lives left"));
  }

  function land() {
    const r = rows[row];
    if (row > far) {
      far = row;
      feet = pace > 0 ? feet + 1 : 1;
      pace = PACE;
      if (feet >= HOT) {
        extra += 10;
        fx.burst(X(x), Y(row) + S * 0.2, C.warn, 9, 130);
        if (feet === HOT) fx.banner("HOT FEET!", C.warn, "Double points while you keep hopping");
        else fx.popup(X(x), Y(row) - S * 0.7, "+20", C.warn);
      }
      if (!home && far % 50 === 0) fx.banner(far + " ROWS!", C.gold);
    }
    if (r.kind === "pads" && !r.mask[x]) return die("swim");
    if (r.pick && Math.abs(r.pick.col - x) < 0.6) {
      const px = X(x), py = Y(row);
      if (r.pick.kind === "shield") {
        shield = true;
        fx.pickup(px, py, "Hard hat", C.info);
      } else {
        corn++;
        fx.popup(px, py - S * 0.6, "+25", C.gold);
        fx.burst(px, py, C.gold, 10);
      }
      r.pick = null;
      haptic("tap");
    }
    if (r.kind === "barn") {
      const bonus = 100 * level;
      banked += far * 10 + bonus;
      far = 0;
      clear = 1.6;
      fx.impact(X(x), Y(row), C.gold, 1.2);
      fx.banner("HOME SWEET HOME!", C.gold, "+" + bonus);
      haptic("big");
    }
  }

  function update(dt: number) {
    clock += dt;
    safe = Math.max(0, safe - dt);
    if ((pace -= dt) <= 0) feet = 0;
    if (dead) {
      if ((dead.t += dt) < 1) return;
      if (lives > 0) return revive();
      return finish(dead.how === "swim" ? "Soggy chicken!" : dead.how === "hawk" ? "Snatched by the hawk!" : "Flattened!");
    }
    if (clear > 0) {
      if ((clear -= dt) > 0) return;
      clear = 0;
      if (level === LEVELS) return finish("All levels clear! Score " + score);
      level++;
      return build();
    }
    if (hop) {
      hop.t += dt / HOP;
      const k = Math.min(1, hop.t);
      x = hop.x0 + (hop.x1 - hop.x0) * k;
      row = k < 0.5 ? hop.r0 : hop.r1;
      if (k === 1) {
        hop = null;
        land();
        if (queued >= 0) {
          const q = queued;
          queued = -1;
          tryHop(q);
        }
      }
    }
    const r = rows[row];
    if (!hop && r.kind === "logs") {
      if (!r.items.some((it) => Math.abs(itemX(r, it) - x) < it.len / 2 + 0.2)) {
        safe = 0;
        die("swim");
      } else if ((x += r.v * dt) < -0.6 || x > COLS - 0.4) {
        safe = 0;
        die("swim");
      }
    }
    if (crushed(r, x)) die("hit");
    if (moved && !clear) cam += D.creep * (rush ? 1.6 : 1) * (1 + Math.min(1, heat() / 300)) * dt;
    const at = pos().r;
    if (at > cam) cam += (at - cam) * (1 - Math.exp(-dt * 7));
    if (cam - at > behind) {
      safe = 0;
      die("hawk");
    }
    fx.danger = clamp((cam - at) / behind * 2 - 1, 0, 1);
    while (!home && rows.length < row + 30) more();
    const total = banked + far * 10 + corn * 25 + extra;
    if (total !== score) setScore(score = total);
  }

  /** Where the chicken is drawn: fractional row and height above the ground. */
  function pos() {
    if (!hop) return { r: row, up: 0 };
    const k = Math.min(1, hop.t);
    return { r: hop.r0 + (hop.r1 - hop.r0) * k, up: Math.sin(k * Math.PI) * 0.45 };
  }

  // ---------- Drawing ----------

  const box = (px: number, py: number, w: number, h: number, r: number, fill: string) => {
    rrect(c, px, py, w, h, r);
    c.fillStyle = fill;
    c.fill();
  };
  const dot = (px: number, py: number, r: number, fill: string) => {
    c.beginPath();
    c.arc(px, py, r, 0, TAU);
    c.fillStyle = fill;
    c.fill();
  };

  function ground(i: number) {
    const y = Y(i) - S / 2, r = rows[i], kind = r?.kind ?? "grass";
    // Overlap rows by a pixel so no seams show between fractional positions.
    c.fillStyle = kind === "grass" || kind === "barn" ? mod(i, 2) ? "#1f6460" : "#246f68" : kind === "road" ? "#262a55" : kind === "rail" ? "#3d3869" : "#2657ad";
    c.fillRect(0, y, W, S + 1);
    if (kind === "road") {
      if (rows[i + 1]?.kind === "road") {
        c.fillStyle = "#ffffff38";
        for (let k = 0; k < COLS; k += 1.5) c.fillRect(X(k) - S * 0.3, y - 1, S * 0.6, 2);
      }
    } else if (kind === "logs" || kind === "pads") {
      c.fillStyle = "#ffffff22";
      for (let k = 0; k < 4; k++) c.fillRect(X(mod(k * 2.7 + i * 1.3 + clock * (r.v || 0.3), COLS) - 0.5), y + S * (0.2 + 0.2 * k), S * 0.5, 2);
    } else if (kind === "rail") {
      c.fillStyle = "#6b5646";
      for (let k = 0; k < COLS * 2; k++) c.fillRect(X0 + (k + 0.25) * S / 2, y + S * 0.12, S * 0.16, S * 0.76);
      c.fillStyle = "#b9bfd8";
      c.fillRect(0, y + S * 0.24, W, S * 0.07);
      c.fillRect(0, y + S * 0.69, W, S * 0.07);
    } else {
      c.fillStyle = "#ffffff12";
      for (let k = 0; k < 5; k++) c.fillRect(X(mod(k * 3.7 + i * 2.3, COLS) - 0.4), y + S * (0.2 + (k * 0.31) % 0.6), S * 0.07, S * 0.12);
    }
  }

  function tree(px: number, py: number, i: number) {
    c.globalAlpha = 0.22;
    c.beginPath();
    c.ellipse(px, py + S * 0.34, S * 0.4, S * 0.14, 0, 0, TAU);
    c.fillStyle = "#000";
    c.fill();
    c.globalAlpha = 1;
    if (i % 4 === 0) {
      block(c, px - S * 0.36, py - S * 0.14, S * 0.72, S * 0.54, "#8088bd", { r: S * 0.2 });
      return;
    }
    box(px - S * 0.09, py, S * 0.18, S * 0.38, S * 0.05, "#6b4a35");
    ball(c, px, py - S * 0.12, S * 0.4, "#249566");
    ball(c, px - S * 0.02, py - S * 0.34, S * 0.29, "#3cc487");
  }

  function car(px: number, py: number, len: number, dir: number, color: string) {
    const l = len * S * 0.94, h = S * 0.62;
    c.save();
    c.translate(px, py);
    c.scale(dir, 1);
    box(-l / 2, -h / 2 + S * 0.12, l, h, S * 0.14, "#00000040");
    for (const k of [-0.3, 0.3]) box(k * l - S * 0.12, -h / 2 - S * 0.04, S * 0.24, h + S * 0.08, S * 0.05, "#10121f");
    block(c, -l / 2, -h / 2, l, h, color, { r: S * 0.14, gloss: 0.3 });
    if (len > 2) {
      box(-l / 2, -h / 2 - S * 0.05, l * 0.66, h + S * 0.02, S * 0.06, "#e9ecfa");
      c.fillStyle = "#c3c9e2";
      for (let k = 1; k < 4; k++) c.fillRect(-l / 2 + l * 0.165 * k, -h / 2 - S * 0.02, 2, h - S * 0.04);
      box(l * 0.28, -h * 0.36, l * 0.1, h * 0.72, S * 0.05, "#1b2440");
    } else {
      box(-l * 0.3, -h * 0.38, l * 0.54, h * 0.76, S * 0.1, "#1b2440");
      box(-l * 0.2, -h * 0.38, l * 0.3, h * 0.76, S * 0.06, color);
    }
    for (const k of [-0.32, 0.32]) {
      dot(l / 2 - S * 0.05, k * h, S * 0.06, "#fff6b0");
      dot(-l / 2 + S * 0.05, k * h, S * 0.05, "#ff3c4e");
    }
    c.restore();
  }

  function log(px: number, py: number, len: number) {
    const l = len * S, h = S * 0.66;
    box(px - l / 2, py - h / 2 + S * 0.08, l, h, h / 2, "#17346f");
    block(c, px - l / 2, py - h / 2, l, h, "#9a6544", { r: h / 2, gloss: 0 });
    box(px - l / 2 + S * 0.2, py - h * 0.36, l - S * 0.45, h * 0.18, h * 0.09, "#a97350");
    box(px - l / 2 + S * 0.35, py + h * 0.12, l * 0.5, h * 0.12, h * 0.06, "#6d4329");
    dot(px + l / 2 - h / 2, py, h * 0.42, "#d9a878");
    dot(px + l / 2 - h / 2, py, h * 0.24, "#b98256");
  }

  function railway(r: Row, y: number) {
    const head = train(r), lit = warning(r) && Math.floor(clock * 7) % 2 === 0;
    if (head >= 0) {
      for (let k = 0; k < TRAIN_LEN / 4; k++) {
        const mid = head - 2 - k * 4, at = r.v > 0 ? mid - 0.5 : COLS - 0.5 - mid;
        if (at < -3 || at > COLS + 2) continue;
        block(c, X(at) - S * 1.95, y - S * 0.42, S * 3.9, S * 0.78, k ? "#d8dcf0" : C.bad, { r: S * 0.12 });
        box(X(at) - S * 1.7, y - S * 0.24, S * 3.4, S * 0.22, S * 0.06, "#1b2440");
        box(X(at) - S * 1.95, y + S * 0.12, S * 3.9, S * 0.1, 1, theme.a);
      }
    }
    const px = X(COLS - 0.75);
    box(px - S * 0.04, y - S * 0.5, S * 0.08, S * 0.7, 2, "#10121f");
    dot(px, y - S * 0.52, S * 0.17, "#10121f");
    dot(px, y - S * 0.52, S * 0.11, lit ? "#ff3c4e" : "#5a2230");
  }

  function barn(y: number) {
    const b = S * 2.6, px = W / 2;
    block(c, px - b / 2, y - S * 1.9, b, S * 1.5, "#d8465a", { r: S * 0.08, gloss: 0 });
    c.beginPath();
    c.moveTo(px - b * 0.58, y - S * 1.8);
    c.lineTo(px, y - S * 2.8);
    c.lineTo(px + b * 0.58, y - S * 1.8);
    c.closePath();
    c.fillStyle = "#7d2431";
    c.fill();
    box(px - S * 0.45, y - S * 1.3, S * 0.9, S * 0.9, S * 0.05, "#f4e3c4");
    c.strokeStyle = "#c23b45";
    c.lineWidth = S * 0.08;
    c.beginPath();
    c.moveTo(px - S * 0.4, y - S * 1.25);
    c.lineTo(px + S * 0.4, y - S * 0.45);
    c.moveTo(px + S * 0.4, y - S * 1.25);
    c.lineTo(px - S * 0.4, y - S * 0.45);
    c.stroke();
    text(c, "HOME", px, y - S * 1.62, S * 0.32, "#fff1d6");
  }

  function pickup(r: Row, y: number) {
    if (!r.pick) return;
    const px = X(r.pick.col), py = y + Math.sin(time * 4 + r.pick.col) * S * 0.06;
    if (r.pick.kind === "shield") return powerOrb(c, px, py, S * 0.27, "⛑", C.info, time);
    c.save();
    c.translate(px, py);
    c.rotate(0.35);
    box(-S * 0.11, -S * 0.3, S * 0.22, S * 0.46, S * 0.11, "#ffd84d");
    c.fillStyle = "#e0a020";
    for (let k = 0; k < 6; k++) c.fillRect(-S * 0.07 + (k % 2) * S * 0.08, -S * 0.22 + (k >> 1) * S * 0.11, S * 0.05, S * 0.05);
    c.beginPath();
    c.ellipse(-S * 0.08, S * 0.12, S * 0.08, S * 0.2, 0.4, 0, TAU);
    c.ellipse(S * 0.08, S * 0.12, S * 0.08, S * 0.2, -0.4, 0, TAU);
    c.fillStyle = "#4bc46b";
    c.fill();
    c.restore();
  }

  function chicken() {
    const p = pos(), px = X(x), py = Y(p.r);
    if (dead?.how === "swim" && dead.t > 0.1) return;
    if (safe > 0 && Math.floor(time * 14) % 2) return;
    c.save();
    c.translate(px, py);
    if (feet >= HOT) {
      glow(c, 0, S * 0.1, S * 0.75, C.warn, 0.8);
      for (let k = -1; k <= 1; k++) dot(k * S * 0.17, S * (0.3 + 0.05 * Math.sin(time * 22 + k * 2)), S * 0.1, k ? C.warn : C.gold);
    }
    c.globalAlpha = 0.25;
    c.beginPath();
    c.ellipse(0, S * 0.26, S * 0.28 * (1 - p.up * 0.6), S * 0.1, 0, 0, TAU);
    c.fillStyle = "#000";
    c.fill();
    c.globalAlpha = 1;
    if (dead?.how === "hit") {
      c.translate(0, S * 0.2);
      c.scale(1.35, 0.25);
    } else if (dead?.how === "hawk") c.translate(0, -dead.t * H * 0.9);
    c.translate(0, -p.up * S);
    if (!hop && !dead) c.scale(1 + Math.sin(time * 6) * 0.02, 1 - Math.sin(time * 6) * 0.02);
    const side = face === 1 ? 1 : face === 3 ? -1 : 0, back = face === 0;
    for (const k of [-1, 1]) box(k * S * 0.11 - S * 0.025, S * 0.12, S * 0.05, S * 0.16, 1, "#ff9a3c");
    // Tail, body, wings, head. Facing away hides the beak.
    dot(-side * S * 0.24, back ? S * 0.02 : -S * 0.06, S * 0.12, shade);
    ball(c, 0, 0, S * 0.28, coat, S * 0.22);
    const flap = p.up * 0.5;
    for (const k of side ? [side] : [-1, 1]) {
      c.save();
      c.translate(k * S * (side ? 0.02 : 0.25), -S * 0.04);
      c.rotate(k * -flap * 2);
      box(-S * 0.08, -S * 0.08, S * 0.16, S * 0.22, S * 0.08, shade);
      c.restore();
    }
    const hx = side * S * 0.12, hy = -S * 0.32;
    for (const k of [-1, 0, 1]) dot(hx + k * S * 0.075, hy - S * 0.17 - (k ? 0 : S * 0.04), S * 0.065, C.bad);
    ball(c, hx, hy, S * 0.185, coat);
    if (!back) {
      for (const k of side ? [side] : [-1, 1]) dot(hx + k * S * 0.08, hy - S * 0.03, S * 0.035, "#141729");
      c.beginPath();
      c.moveTo(hx + side * S * 0.16 - (side ? 0 : S * 0.06), hy);
      c.lineTo(hx + side * S * 0.3 + (side ? 0 : S * 0.06), hy + (side ? S * 0.03 : 0));
      c.lineTo(hx + side * S * 0.16, hy + S * 0.1);
      c.closePath();
      c.fillStyle = "#ff9a3c";
      c.fill();
    }
    if (shield) {
      box(hx - S * 0.21, hy - S * 0.16, S * 0.42, S * 0.08, S * 0.04, "#1fb8d6");
      c.beginPath();
      c.arc(hx, hy - S * 0.12, S * 0.18, Math.PI, 0);
      c.fillStyle = C.info;
      c.fill();
    }
    if (dead?.how === "hawk") {
      box(-S * 0.75, -S * 0.75, S * 1.5, S * 0.26, S * 0.13, "#5b3a29");
      dot(0, -S * 0.68, S * 0.24, "#7a5038");
      dot(0, -S * 0.86, S * 0.14, "#f4f5ff");
    }
    c.restore();
  }

  function draw() {
    c.save();
    fx.camera(c, W / 2, H / 2);
    const top = Math.ceil(cam + HOME_Y / S + 1), bottom = Math.floor(cam - (H - HOME_Y) / S - 1);
    for (let i = top; i >= bottom; i--) ground(i);
    const feet = Math.round(pos().r);
    for (let i = top + 2; i >= bottom; i--) {
      const r = rows[i], y = Y(i);
      if (!r || r.kind === "grass") {
        for (let k = 0; k < COLS; k++) if (r ? r.mask[k] : true) tree(X(k), y, i * 7 + k * 3 + 400);
      } else if (r.kind === "road") for (const it of r.items) car(X(itemX(r, it)), y, it.len, Math.sign(r.v), CARS[it.c]);
      else if (r.kind === "logs") for (const it of r.items) log(X(itemX(r, it)), y, it.len);
      else if (r.kind === "rail") railway(r, y);
      else if (r.kind === "barn") barn(y);
      else r.mask.forEach((on, k) => {
        if (!on) return;
        dot(X(k), y + S * 0.05, S * 0.38, "#17346f");
        ball(c, X(k), y, S * 0.38, "#3cc487");
        c.beginPath();
        c.moveTo(X(k), y);
        c.arc(X(k), y, S * 0.4, 0.3, 0.8);
        c.fillStyle = "#2657ad";
        c.fill();
      });
      if (r) pickup(r, y);
      if (i === feet) chicken();
    }
    if (X0 > 0) {
      c.fillStyle = C.bgDeep;
      c.fillRect(-20, -20, X0 + 20, H + 40);
      c.fillRect(X0 + S * COLS, -20, X0 + 40, H + 40);
    }
    fx.drawWorld(c);
    c.restore();
    hud(c, W, theme, {
      left: home ? "Level " + level + "/" + LEVELS : "Corn " + corn,
      center: home ? Math.max(0, goal - (clear ? goal : far)) + " to go" : far + (far === 1 ? " row" : " rows"),
      lives: { n: lives, max: D.lives },
    });
    fx.drawOverlay(c, W, H);
  }

  // ---------- Loop & input ----------

  function finish(msg: string) {
    cleanup();
    draw();
    gameOver(msg);
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const real = Math.max(0, Math.min(0.04, (now - last) / 1000));
    last = now;
    if (isPaused()) return;
    const dt = fx.step(real);
    time += dt;
    ready -= real;
    draw();
    update(dt);
  }

  function pointerEvent(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      pointer = -1;
      return;
    }
    if (e.type === "pointerdown") {
      if (pointer >= 0) return;
      pointer = e.pointerId;
      sx = e.offsetX;
      sy = e.offsetY;
      canvas.setPointerCapture(pointer);
    } else if (e.pointerId === pointer) {
      const dx = e.offsetX - sx, dy = e.offsetY - sy;
      const swipe = Math.max(Math.abs(dx), Math.abs(dy)) > 22;
      if (e.type === "pointermove" && !swipe) return;
      pointer = -1;
      if (e.type === "pointercancel") return;
      tryHop(!swipe ? 0 : Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 1 : 3 : dy < 0 ? 0 : 2);
    }
  }
  const KEYS: Record<string, number> = { arrowup: 0, w: 0, " ": 0, arrowright: 1, d: 1, arrowdown: 2, s: 2, arrowleft: 3, a: 3 };
  function keyEvent(e: KeyboardEvent) {
    const dir = KEYS[e.key.toLowerCase()];
    if (dir === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isPaused()) return;
    e.preventDefault();
    if (!e.repeat) tryHop(dir);
  }
  const pointerTypes = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const t of pointerTypes) canvas.removeEventListener(t, pointerEvent);
    window.removeEventListener("keydown", keyEvent);
  }
  for (const t of pointerTypes) canvas.addEventListener(t, pointerEvent);
  window.addEventListener("keydown", keyEvent);
  build();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
