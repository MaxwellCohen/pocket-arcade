import type { GameMeta, StartGame } from "../types";
import { C, Fx, TAU, backdrop, hit, hud, rrect, text, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Draw a card and go where it says. Pure luck of the garden." },
    { id: "hand", name: "Garden Hand", desc: "Hold three cards and choose which one to play." },
    { id: "duo", name: "2 Players", desc: "Pass and play. Easy has no rivals, Hard adds two." },
  ],
  howTo: [
    "Play a card to hop to the next matching veggie. Two veggies means hop twice.",
    "Picture cards send you straight to that spot, even backward.",
    "Land on the beanstalk or burrow for a shortcut. Compost costs a turn.",
    "First to the Harvest Castle wins.",
  ],
  keys: ["Space to draw", "1-3 or ← → + Space to pick a card", "Click a card to play it"],
};

const DIFF = {
  easy: { rivals: 1, smart: 0.25, mult: 1 },
  normal: { rivals: 2, smart: 0.6, mult: 1.25 },
  hard: { rivals: 3, smart: 0.95, mult: 1.5 },
};

type Ctx = CanvasRenderingContext2D;

// ---------- Board ----------

const N = 54, CASTLE = N - 1;
const X0 = 64, X1 = 296, Y0 = 392, GAP = 70, TURN = GAP / 2, HALF = 16;
const ROW = X1 - X0, LOOP = ROW + Math.PI * TURN;
const START_D = -32, STEP = (ROW * 5 + Math.PI * TURN * 4 + 24 - START_D) / N;

/** Point at distance d along the winding path. */
function at(d: number) {
  const k = Math.max(0, Math.min(4, Math.floor(d / LOOP)));
  const r = d - k * LOOP, dir = k % 2 ? -1 : 1, y = Y0 - k * GAP;
  if (r <= ROW || k === 4) return { x: dir > 0 ? X0 + r : X1 - r, y: y + Math.sin(r / ROW * TAU) * 5 };
  const a = (r - ROW) / TURN;
  return { x: (dir > 0 ? X1 : X0) + dir * TURN * Math.sin(a), y: y - TURN + TURN * Math.cos(a) };
}
function edge(d: number, side: number) {
  const p = at(d), q = at(d + 0.5), o = at(d - 0.5);
  const l = Math.hypot(q.x - o.x, q.y - o.y);
  return { x: p.x - (q.y - o.y) / l * side, y: p.y + (q.x - o.x) / l * side };
}
const cell = (i: number) => at(START_D + (i + 0.5) * STEP);

const VEG = [
  { name: "Tomato", color: "#ff5252" },
  { name: "Carrot", color: "#ff9d2e" },
  { name: "Corn", color: "#ffe14d" },
  { name: "Broccoli", color: "#43d36b" },
  { name: "Eggplant", color: "#8f6bff" },
  { name: "Radish", color: "#ff86cc" },
  { name: "Mushroom", color: "#f3d9c0" },
  { name: "Chili", color: "#f3d9c0" },
  { name: "Garlic", color: "#f3d9c0" },
  { name: "Pea Pod", color: "#f3d9c0" },
  { name: "Pumpkin", color: "#f3d9c0" },
];
const COLORS = 6;
/** Board cell of each picture card, by veggie id. */
const PICTURES: Record<number, number> = { 6: 6, 7: 15, 8: 21, 9: 29, 10: 36 };
const SHORTCUTS: Record<number, { to: number; name: string }> = {
  4: { to: 16, name: "Beanstalk" },
  26: { to: 38, name: "Burrow" },
};
const COMPOST = new Set([13, 32, 44]);

/** Veggie on each cell; -1 for start and castle. */
const board: number[] = Array(N).fill(-1);
for (const id in PICTURES) board[PICTURES[id]] = Number(id);
for (let i = 1, k = 0; i < CASTLE; i++) if (board[i] < 0) board[i] = k++ % COLORS;

interface Card { veg: number; n: number }

function target(pos: number, card: Card) {
  if (card.veg >= COLORS) return PICTURES[card.veg];
  let left = card.n;
  for (let i = pos + 1; i < CASTLE; i++) if (board[i] === card.veg && !--left) return i;
  return CASTLE;
}
/** Where a card really leaves you, shortcuts included. */
const landing = (pos: number, card: Card) => {
  const t = target(pos, card);
  return SHORTCUTS[t]?.to ?? t;
};

// ---------- Veggie art (unit size: roughly -1..1) ----------

function oval(g: Ctx, x: number, y: number, rx: number, ry: number, color: string, rot = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
  g.fillStyle = color;
  g.fill();
}
function stroke(g: Ctx, color: string, width: number, pts: number[]) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  if (pts.length === 6) g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
  else g.lineTo(pts[2], pts[3]);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.stroke();
  g.lineCap = "butt";
}
function leaves(g: Ctx, y: number, size = 1) {
  oval(g, -0.24 * size, y - 0.2 * size, 0.13 * size, 0.36 * size, "#2f9e4f", -0.6);
  oval(g, 0.24 * size, y - 0.2 * size, 0.13 * size, 0.36 * size, "#2f9e4f", 0.6);
  oval(g, 0, y - 0.28 * size, 0.13 * size, 0.38 * size, "#4cc46c");
}

const BEET = 11, POTATO = 12;

function veggie(g: Ctx, id: number, x: number, y: number, s: number, face = false) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  let eyes = 0.1;
  switch (id) {
    case 0:
      oval(g, 0, 0.12, 0.92, 0.8, "#e5383b");
      oval(g, -0.35, -0.15, 0.2, 0.12, "#ff9a94", -0.5);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU - Math.PI / 2;
        oval(g, Math.cos(a) * 0.26, -0.55 + Math.sin(a) * 0.12, 0.26, 0.1, "#2f9e4f", a);
      }
      stroke(g, "#2f9e4f", 0.14, [0, -0.55, 0.06, -0.92]);
      break;
    case 1:
      leaves(g, -0.42);
      g.beginPath();
      g.moveTo(-0.5, -0.4);
      g.quadraticCurveTo(0, -0.72, 0.5, -0.4);
      g.quadraticCurveTo(0.5, 0.35, 0, 1);
      g.quadraticCurveTo(-0.5, 0.35, -0.5, -0.4);
      g.fillStyle = "#f77f00";
      g.fill();
      stroke(g, "#c45f00", 0.07, [-0.42, 0.02, -0.16, 0.04]);
      stroke(g, "#c45f00", 0.07, [0.34, 0.36, 0.1, 0.38]);
      eyes = -0.12;
      break;
    case 2:
      oval(g, 0, -0.08, 0.46, 0.9, "#ffc928");
      for (let r = -3; r <= 2; r++) for (let q = -1; q <= 1; q++)
        oval(g, q * 0.25, r * 0.24, 0.1, 0.09, "#e09f00");
      oval(g, -0.38, 0.42, 0.24, 0.62, "#4cb963", -0.4);
      oval(g, 0.38, 0.42, 0.24, 0.62, "#2f9e4f", 0.4);
      break;
    case 3:
      rrect(g, -0.22, 0.1, 0.44, 0.85, 0.16);
      g.fillStyle = "#a5d86e";
      g.fill();
      oval(g, -0.5, -0.02, 0.44, 0.42, "#238b45");
      oval(g, 0.5, -0.02, 0.44, 0.42, "#238b45");
      oval(g, 0, -0.38, 0.58, 0.52, "#2fa956");
      oval(g, 0, 0.08, 0.5, 0.3, "#2fa956");
      eyes = -0.12;
      break;
    case 4:
      oval(g, 0.06, 0.28, 0.6, 0.68, "#5a2ca0");
      oval(g, -0.12, -0.28, 0.38, 0.5, "#5a2ca0", -0.25);
      oval(g, -0.2, 0.18, 0.1, 0.3, "#a17be0", 0.2);
      oval(g, -0.2, -0.64, 0.42, 0.18, "#2f9e4f", -0.25);
      stroke(g, "#2f9e4f", 0.16, [-0.22, -0.68, -0.34, -0.96]);
      eyes = 0.2;
      break;
    case 5:
      leaves(g, -0.42);
      stroke(g, "#fff0f7", 0.1, [0, 0.6, 0.02, 0.8, 0.14, 1]);
      oval(g, 0, 0.12, 0.66, 0.64, "#e0218a");
      g.save();
      g.beginPath();
      g.ellipse(0, 0.12, 0.66, 0.64, 0, 0, TAU);
      g.clip();
      oval(g, 0, 0.9, 0.7, 0.42, "#fff0f7");
      g.restore();
      break;
    case 6:
      rrect(g, -0.3, 0, 0.6, 0.9, 0.24);
      g.fillStyle = "#ecd2ab";
      g.fill();
      g.beginPath();
      g.arc(0, 0.08, 0.92, Math.PI, 0);
      g.closePath();
      g.fillStyle = "#b5651d";
      g.fill();
      oval(g, -0.42, -0.28, 0.17, 0.14, "#f5d6b0");
      oval(g, 0.12, -0.54, 0.2, 0.14, "#f5d6b0");
      oval(g, 0.52, -0.16, 0.13, 0.11, "#f5d6b0");
      break;
    case 7:
      g.beginPath();
      g.moveTo(-0.62, -0.55);
      g.quadraticCurveTo(-0.6, 0.75, 0.9, 0.72);
      g.quadraticCurveTo(0.2, 0.3, 0.08, -0.55);
      g.quadraticCurveTo(-0.28, -0.8, -0.62, -0.55);
      g.fillStyle = "#d7263d";
      g.fill();
      stroke(g, "#ff8c92", 0.1, [-0.36, -0.3, -0.3, 0.2, 0.04, 0.42]);
      oval(g, -0.27, -0.6, 0.4, 0.16, "#2f9e4f");
      stroke(g, "#2f9e4f", 0.15, [-0.27, -0.66, -0.2, -0.9, 0.04, -0.96]);
      break;
    case 8:
      stroke(g, "#d8cbb8", 0.26, [0, -0.4, 0.04, -0.9]);
      oval(g, 0, 0.25, 0.8, 0.66, "#fffaf0");
      oval(g, 0, -0.2, 0.36, 0.42, "#fffaf0");
      stroke(g, "#b79ac8", 0.07, [-0.08, -0.4, -0.62, 0.2, -0.24, 0.84]);
      stroke(g, "#b79ac8", 0.07, [0.08, -0.4, 0.62, 0.2, 0.24, 0.84]);
      break;
    case 9:
      g.rotate(-0.5);
      oval(g, 0, 0, 1, 0.46, "#2f9e4f");
      for (let i = -1; i <= 1; i++) oval(g, i * 0.5, 0, 0.27, 0.27, "#a8e65a");
      stroke(g, "#2f9e4f", 0.12, [0.92, 0, 1.12, -0.2]);
      break;
    case 10:
      stroke(g, "#4c9a3f", 0.2, [0, -0.4, 0.02, -0.7, 0.2, -0.88]);
      oval(g, -0.5, 0.18, 0.46, 0.62, "#e8720c");
      oval(g, 0.5, 0.18, 0.46, 0.62, "#e8720c");
      oval(g, 0, 0.18, 0.42, 0.68, "#ff9433");
      break;
    case BEET:
      leaves(g, -0.4, 1.1);
      stroke(g, "#8a1c4a", 0.12, [0, 0.6, 0, 0.8, -0.14, 1]);
      oval(g, 0, 0.14, 0.76, 0.66, "#a8245c");
      break;
    case POTATO:
      oval(g, 0, 0.05, 0.72, 0.88, "#c99a5b", 0.2);
      oval(g, 0.34, 0.5, 0.07, 0.05, "#8d6534");
      oval(g, -0.36, -0.42, 0.07, 0.05, "#8d6534");
      break;
  }
  if (face) {
    for (const q of [-0.24, 0.24]) {
      oval(g, q, eyes, 0.19, 0.23, "#fff");
      oval(g, q + 0.04, eyes + 0.04, 0.1, 0.13, "#1a1330");
    }
    g.beginPath();
    g.arc(0, eyes + 0.28, 0.15, 0.2, Math.PI - 0.2);
    g.strokeStyle = "#1a1330";
    g.lineWidth = 0.09;
    g.stroke();
  }
  g.restore();
}

function castle(g: Ctx, x: number, y: number) {
  const block = (bx: number, by: number, bw: number, bh: number, color: string) => {
    rrect(g, x + bx, y + by, bw, bh, 3);
    g.fillStyle = color;
    g.fill();
  };
  block(-20, -22, 40, 40, "#e9c46a");
  for (const s of [-1, 1]) {
    block(s * 20 - 7, -30, 14, 48, "#f4a261");
    veggie(g, 1, x + s * 20, y - 36, -13);
  }
  veggie(g, 10, x, y - 30, 15);
  g.beginPath();
  g.moveTo(x - 8, y + 18);
  g.lineTo(x - 8, y + 2);
  g.arc(x, y + 2, 8, Math.PI, 0);
  g.lineTo(x + 8, y + 18);
  g.fillStyle = "#6b3e1d";
  g.fill();
  oval(g, x - 13, y - 8, 3, 4, "#6b3e1d");
  oval(g, x + 13, y - 8, 3, 4, "#6b3e1d");
}

function paintBoard(g: Ctx) {
  // soil under the path
  g.beginPath();
  for (let i = 0; i <= N * 4; i++) {
    const p = at(START_D + i / 4 * STEP);
    g.lineTo(p.x, p.y);
  }
  g.lineJoin = g.lineCap = "round";
  g.strokeStyle = "#3b2416";
  g.lineWidth = HALF * 2 + 9;
  g.stroke();
  g.lineCap = "butt";

  // sprouts in the beds between rows
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
    const x = X0 + 4 + i * 27, y = Y0 - r * GAP - TURN + (i * 7 + r * 5) % 9 - 1;
    oval(g, x - 3.5, y - 2, 4.5, 2, "#2c7a45", 0.5);
    oval(g, x + 3.5, y - 2, 4.5, 2, "#3a9c58", -0.5);
  }

  for (let i = 0; i < N; i++) {
    const d0 = START_D + i * STEP + 0.8, d1 = START_D + (i + 1) * STEP - 0.8;
    g.beginPath();
    for (let j = 0; j <= 4; j++) { const p = edge(d0 + (d1 - d0) * j / 4, HALF); g.lineTo(p.x, p.y); }
    for (let j = 4; j >= 0; j--) { const p = edge(d0 + (d1 - d0) * j / 4, -HALF); g.lineTo(p.x, p.y); }
    g.closePath();
    const v = board[i];
    g.fillStyle = v < 0 ? "#8a5a34" : VEG[v].color;
    g.fill();
    const p = cell(i);
    if (v < 0) {
      if (!i) text(g, "START", p.x, p.y, 8.5, "#fff");
      continue;
    }
    if (COMPOST.has(i)) {
      oval(g, p.x, p.y, 12.5, 11.5, "#4a2d1a");
      oval(g, p.x - 4, p.y + 2, 5, 4, "#6d4526");
      oval(g, p.x + 5, p.y - 3, 4, 3, "#6d4526");
      veggie(g, v, p.x, p.y, 7);
    } else {
      oval(g, p.x, p.y, 11.5, 11.5, v >= COLORS ? "#5b3f8c" : "#fffaf0");
      veggie(g, v, p.x, p.y, v >= COLORS ? 9.5 : 8.5);
    }
  }

  for (const from in SHORTCUTS) {
    const { to, name } = SHORTCUTS[from];
    const a = cell(Number(from)), b = cell(to);
    const y0 = a.y - HALF, y1 = b.y + HALF, burrow = name === "Burrow";
    const mid = (y0 + y1) / 2;
    if (burrow) {
      stroke(g, "#1d110a", 15, [a.x, y0 + 2, b.x, y1 - 2]);
      g.setLineDash([3, 5]);
      stroke(g, "#c58b56", 2, [a.x, y0, b.x, y1]);
      g.setLineDash([]);
    } else {
      for (const side of [-1, 1]) {
        g.beginPath();
        for (let j = 0; j <= 20; j++) {
          const f = j / 20;
          g.lineTo(a.x + (b.x - a.x) * f + Math.sin(f * TAU * 1.5) * 5 * side, y0 + 5 + (y1 - y0 - 10) * f);
        }
        g.strokeStyle = side < 0 ? "#2f9e4f" : "#7be36a";
        g.lineWidth = 4;
        g.stroke();
      }
      oval(g, a.x - 9, mid + 5, 7, 3.5, "#7be36a", 0.5);
      oval(g, a.x + 9, mid - 5, 7, 3.5, "#2f9e4f", 0.5);
    }
    const lx = a.x + 18;
    rrect(g, lx, mid - 8, burrow ? 50 : 62, 16, 8);
    g.fillStyle = "#0d0f1ae0";
    g.fill();
    text(g, name, lx + (burrow ? 25 : 31), mid + 0.5, 10, burrow ? "#f0b27a" : "#9cf08a");
  }
  const end = cell(CASTLE);
  castle(g, end.x + 8, end.y - 3);
}

// ---------- Game ----------

interface Player {
  name: string;
  veg: number;
  color: string;
  human: boolean;
  pos: number;
  x: number;
  y: number;
  stuck: boolean;
  hand: Card[];
}
interface Hop { x0: number; y0: number; x1: number; y1: number; dur: number; arc: number }

const CARD_W = 62, CARD_H = 84, CARD_Y = 446;

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, daily, random, skin }) => {
  const D = DIFF[difficulty];
  const duo = mode === "duo";
  // A daily run without choices would play out the same for everyone.
  const picking = mode === "hand" || daily;
  const scale = Math.min(w / 360, h / 540);
  const left = (w - 360 * scale) / 2, top = (h - 540 * scale) / 2;
  const fx = new Fx();

  const layer = document.createElement("canvas");
  layer.width = 360 * scale * canvas.width / w;
  layer.height = 540 * scale * canvas.height / h;
  const lc = layer.getContext("2d")!;
  lc.scale(layer.width / 360, layer.height / 540);
  paintBoard(lc);

  const roster = [
    { name: duo ? "Player 1" : "You", veg: 1, color: skin === 1 ? "#d5e4f4" : skin === 2 ? C.gold : "#ff9d2e" },
    { name: duo ? "Player 2" : "Sprout", veg: 3, color: "#43d36b" },
    { name: "Beetsy", veg: BEET, color: "#ff5f9e" },
    { name: "Spud", veg: POTATO, color: "#d9aa68" },
  ];
  const count = 1 + D.rivals; // in 2 Players, the second player takes one rival's seat
  const humans = duo ? 2 : 1;
  const home = cell(0);

  let deck: Card[] = [];
  function draw(pos: number): Card {
    if (!deck.length) {
      for (let v = 0; v < COLORS; v++) for (let i = 0; i < 7; i++) deck.push({ veg: v, n: i < 6 ? 1 : 2 });
      for (const id in PICTURES) deck.push({ veg: Number(id), n: 1 });
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
    }
    const card = deck.pop()!;
    // Easy never deals a card that sends you backward.
    return difficulty === "easy" && card.veg >= COLORS && PICTURES[card.veg] <= pos ? draw(pos) : card;
  }

  const players: Player[] = roster.slice(0, count).map((r, i) => ({
    ...r, human: i < humans, pos: 0, x: home.x, y: home.y, stuck: false,
    hand: picking ? [draw(0), draw(0), draw(0)] : [],
  }));

  let phase: "ready" | "reveal" | "move" | "rest" | "won" = "ready";
  let turn = 0, round = 1, age = 0, time = 0, last = performance.now(), frame = 0;
  let card: Card | null = null, cardFrom = 180, cursor = -1, fast = false, score = 0;
  let hops: Hop[] = [], hopT = 0, note = "";
  let rects: Rect[] = [];

  const me = () => players[turn];
  const waiting = () => phase === "ready" && me().human && !me().stuck;
  const setPhase = (p: typeof phase) => { phase = p; age = 0; };
  const cardX = (i: number) => 180 + (i - 1) * 78;

  function addScore() {
    const far = Math.max(...players.filter(p => p.human).map(p => p.pos)) * 5;
    if (far > score) setScore(score = far);
  }

  function playCard(i: number) {
    const p = me();
    if (picking) {
      card = p.hand[i];
      cardFrom = cardX(i);
      p.hand[i] = draw(p.pos);
    } else {
      card = draw(p.pos);
      cardFrom = 140;
    }
    cursor = -1;
    note = "";
    if (p.human) haptic("tap");
    setPhase("reveal");
  }

  function botPick() {
    const p = me();
    if (!picking) return 0;
    if (random() >= D.smart) return Math.floor(random() * 3);
    const worth = p.hand.map(k => { const t = landing(p.pos, k); return t - (COMPOST.has(t) ? 4 : 0); });
    return worth.indexOf(Math.max(...worth));
  }

  function hopTo(to: number, fly: boolean) {
    const p = me();
    let x = p.x, y = p.y;
    const dist = Math.abs(to - p.pos);
    const path = fly ? [to] : Array.from({ length: to - p.pos }, (_, i) => p.pos + i + 1);
    for (const i of path) {
      const q = cell(i);
      hops.push({ x0: x, y0: y, x1: q.x, y1: q.y, dur: fly ? 0.75 : Math.max(0.09, 0.19 - dist * 0.008), arc: fly ? 46 : 10 });
      x = q.x;
      y = q.y;
    }
    p.pos = to;
    hopT = 0;
  }

  function move() {
    const p = me(), k = card!, to = target(p.pos, k), picture = k.veg >= COLORS;
    if (picture) {
      const back = to < p.pos;
      note = `${VEG[k.veg].name}! ${back ? "Back you go" : "Off you go"}`;
      if (back) fx.shake(4);
    }
    if (to !== p.pos) hopTo(to, picture);
    setPhase("move");
  }

  function land() {
    const p = me(), sc = SHORTCUTS[p.pos];
    if (p.pos === CASTLE) return win(p);
    if (sc) {
      fx.pickup(p.x, p.y, sc.name, "#7be36a");
      note = `${p.name} found a shortcut`;
      if (p.human) haptic("hit");
      hopTo(sc.to, true);
      return;
    }
    if (COMPOST.has(p.pos)) {
      p.stuck = true;
      note = "Stuck in compost! Miss a turn";
      fx.debris(p.x, p.y, "#8a5a34", 12);
      fx.popup(p.x, p.y - 18, "SQUELCH", C.warn);
      if (p.human) haptic("hit");
    } else fx.ring(p.x, p.y, p.color, 26);
    if (p.human) addScore();
    setPhase("rest");
  }

  function win(p: Player) {
    setPhase("won");
    fx.impact(p.x, p.y - 10, p.color, 1.4);
    if (p.human) {
      const lead = CASTLE - Math.max(...players.filter(q => q !== p).map(q => q.pos));
      score = Math.round((CASTLE * 5 + 300 + lead * 10) * D.mult);
      setScore(score);
      haptic("big");
    }
    fx.banner(p.human ? "HARVEST TIME!" : `${p.name.toUpperCase()} WINS`, p.human ? C.good : C.bad);
  }

  function next() {
    card = null;
    turn = (turn + 1) % players.length;
    if (!turn) round++;
    if (me().human) fast = false;
    note = "";
    setPhase("ready");
  }

  // ---------- Drawing ----------

  function cardFace(x: number, y: number, k: Card, flip = 1) {
    c.save();
    c.translate(x, y + CARD_H / 2);
    c.scale(Math.max(0.02, Math.abs(flip)), 1);
    rrect(c, -CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 9);
    if (flip < 0) {
      c.fillStyle = "#2f8f4e";
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = "#fffaf0";
      c.stroke();
      oval(c, 0, 0, 20, 20, "#256f3d");
      veggie(c, 1, 0, 1, 15);
    } else {
      c.fillStyle = "#fffaf0";
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = VEG[k.veg].color;
      c.stroke();
      if (k.n === 2) {
        veggie(c, k.veg, -12, -20, 13);
        veggie(c, k.veg, 12, 7, 13);
      } else veggie(c, k.veg, 0, -8, 20);
      text(c, VEG[k.veg].name, 0, 31, 10.5, "#3b2416");
    }
    c.restore();
  }

  function drawCards() {
    rects = [];
    const p = me(), live = waiting();
    if (phase === "reveal" || phase === "move" || phase === "rest" || phase === "won") {
      if (!card) return;
      const f = phase === "reveal" ? Math.min(1, age / 0.35) : 1;
      const x = cardFrom + (180 - cardFrom) * f;
      const open = picking && p.human;
      cardFace(x, CARD_Y - Math.sin(f * Math.PI) * 12, card, open ? 1 : -Math.cos(f * Math.PI));
      return;
    }
    if (picking && p.human) {
      p.hand.forEach((k, i) => {
        const x = cardX(i), y = CARD_Y - (cursor === i ? 5 : 0);
        rects.push({ x: x - CARD_W / 2, y, w: CARD_W, h: CARD_H });
        c.globalAlpha = live ? 1 : 0.5;
        cardFace(x, y, k);
        c.globalAlpha = 1;
        const d = landing(p.pos, k) - p.pos;
        rrect(c, x + 10, y - 7, 30, 17, 9);
        c.fillStyle = d < 0 ? "#c9213f" : "#1f7a40";
        c.fill();
        text(c, d < 0 ? `−${-d}` : `+${d}`, x + 25, y + 2, 11, "#fff");
        if (cursor === i) {
          rrect(c, x - CARD_W / 2 - 4, y - 4, CARD_W + 8, CARD_H + 8, 12);
          c.lineWidth = 2;
          c.strokeStyle = "#fff";
          c.stroke();
        }
      });
      return;
    }
    const bob = live ? Math.sin(time * 5) * 2 : 0;
    c.globalAlpha = live ? 1 : 0.5;
    for (let i = 2; i >= 0; i--) cardFace(180 + i * 3, CARD_Y + i * 2 - 2 + (i ? 0 : bob), { veg: 0, n: 1 }, -1);
    c.globalAlpha = 1;
    rects.push({ x: 100, y: CARD_Y - 22, w: 160, h: CARD_H + 22 });
  }

  function drawPawn(p: Player, i: number) {
    const mates = players.filter(q => q.pos === p.pos && phase !== "move");
    const off = mates.length > 1 && mates.includes(p) ? (mates.indexOf(p) - (mates.length - 1) / 2) * 13 : 0;
    const active = i === turn;
    const y = p.y - 7 + (active && phase === "ready" ? -Math.abs(Math.sin(time * 5)) * 4 : 0);
    const x = p.x + off, s = active ? 13 : 11.5;
    oval(c, x, p.y + 8, 9, 3.5, "#00000066");
    c.shadowColor = p.color;
    c.shadowBlur = active ? 12 : 0;
    oval(c, x, y, s + 2.5, s + 2.5, p.color);
    c.shadowBlur = 0;
    oval(c, x, y, s, s, "#2a2140");
    veggie(c, p.veg, x, y, s * 0.86, true);
    if (p.stuck) text(c, "zz", x + 13, y - 12, 11, C.warn);
  }

  function render() {
    backdrop(c, w, h, time, theme, { stars: false });
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    c.save();
    fx.camera(c, 180, 270);
    c.drawImage(layer, 0, 0, 360, 540);
    const p = me();
    const marks = picking && waiting() ? p.hand.map(k => landing(p.pos, k)) : phase === "reveal" && card ? [target(p.pos, card)] : [];
    marks.forEach((m, i) => {
      const q = cell(m);
      c.beginPath();
      c.arc(q.x, q.y, 14 + Math.sin(time * 6) * 1.5, 0, TAU);
      c.lineWidth = cursor === i ? 4.5 : 3;
      c.strokeStyle = "#fff";
      c.stroke();
    });
    players.forEach((q, i) => { if (i !== turn) drawPawn(q, i); });
    drawPawn(p, turn);
    fx.drawWorld(c);
    c.restore();

    const place = 1 + players.filter(q => q.pos > players[0].pos).length;
    hud(c, 360, theme, {
      left: "Round " + round,
      center: p.human && !duo ? "Your turn" : p.name,
      right: duo ? `${CASTLE - p.pos} to go` : ["1st", "2nd", "3rd", "4th"][place - 1],
    });
    const prompt = note || (phase !== "ready" ? "" : p.stuck ? `${p.name} ${p.name === "You" ? "are" : "is"} stuck in compost` :
      !p.human ? `${p.name} is drawing…` : picking ? "Pick a card to play" : "Tap the deck to draw");
    if (prompt) text(c, prompt, 180, 430, 13, p.human ? C.ink : C.muted);
    drawCards();
    fx.drawOverlay(c, 360, 540);
    c.restore();
  }

  // ---------- Loop ----------

  function update(dt: number) {
    age += dt;
    time += dt;
    const p = me();
    if (phase === "ready") {
      if (p.stuck && age > 0.9) {
        p.stuck = false;
        next();
      } else if (!p.stuck && !p.human && age > 0.45) playCard(botPick());
    } else if (phase === "reveal") {
      if (age > 0.75) move();
    } else if (phase === "move") {
      const hop = hops[0];
      if (!hop) return land();
      hopT += dt;
      const f = Math.min(1, hopT / hop.dur);
      p.x = hop.x0 + (hop.x1 - hop.x0) * f;
      p.y = hop.y0 + (hop.y1 - hop.y0) * f - Math.sin(f * Math.PI) * hop.arc;
      if (f === 1) {
        hops.shift();
        hopT = 0;
      }
    } else if (phase === "rest") {
      if (age > (note ? 0.9 : 0.3)) next();
    } else if (age > 1.5) {
      cleanup();
      gameOver(!p.human ? `${p.name} reached the castle first` : duo ? `${p.name} wins!` : "You win! Harvest feast for everyone");
      return;
    } else if (p.human && Math.random() < dt * 9) {
      fx.burst(60 + Math.random() * 240, 90 + Math.random() * 260, VEG[Math.floor(Math.random() * COLORS)].color, 14);
    }
  }

  let ended = false;
  function tick(now: number) {
    const paused = isPaused();
    const elapsed = paused ? 0 : Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused) update(fx.step(elapsed) * (fast && phase !== "won" ? 3 : 1));
    if (ended) return;
    render();
    frame = requestAnimationFrame(tick);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || isPaused()) return;
    if (!waiting()) {
      fast = true;
      return;
    }
    const lx = (e.offsetX - left) / scale, ly = (e.offsetY - top) / scale;
    const i = rects.findIndex(r => hit(r, lx, ly));
    if (i >= 0) playCard(i);
  }
  function key(e: KeyboardEvent) {
    if (isPaused() || e.repeat || !["ArrowLeft", "ArrowRight", " ", "1", "2", "3"].includes(e.key)) return;
    e.preventDefault();
    if (!waiting()) {
      if (e.key === " ") fast = true;
      return;
    }
    if (!picking) {
      if (e.key === " ") playCard(0);
    } else if (e.key === " ") {
      if (cursor >= 0) playCard(cursor);
      else cursor = 1;
    } else if (e.key === "ArrowLeft") cursor = cursor < 0 ? 0 : (cursor + 2) % 3;
    else if (e.key === "ArrowRight") cursor = cursor < 0 ? 2 : (cursor + 1) % 3;
    else playCard(Number(e.key) - 1);
  }
  function cleanup() {
    ended = true;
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
