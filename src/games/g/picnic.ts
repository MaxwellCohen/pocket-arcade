import type { GameMeta, StartGame } from "../types";
import { C, Fx, HUD_H, TAU, accent, backdrop, ball, bar, block, board, coin, font, fruit, glow, hit, hud, rrect, shade, shadow, star, text, tray, type Rect, type TrayButton } from "../kit";
import {
  BUGS, COLS, ROWS, STEP, TERMS, TOWERS, TOWER_KINDS, WAVES_PER_YARD, YARD_COUNT, build, canBuild, describeWave, inYard, isCalm,
  makeWave, makeYard, onPath, openYard, purse, rangeOf, sell, sellValue, startWave, step, toughness, towerAt, upgrade, upgradeCost,
  type Bug, type BugKind, type Picnic, type PicnicEvent, type Shot, type Tower, type TowerKind, type Wave, type Yard,
} from "../picnic";

export const meta: GameMeta = {
  modes: [
    { id: "tour", name: "Picnic Tour", desc: "5 yards, 4 waves each. An ant queen ends every yard." },
    { id: "endless", name: "Endless Feast", desc: "One yard, and the bugs never stop coming." },
  ],
  howTo: [
    "Drag towers onto the lawn beside the path. Bugs that reach the basket steal snacks.",
    "Squashed bugs drop coins. Tap a tower to upgrade or sell it.",
    "Send a wave early for bonus coins.",
  ],
  keys: ["1-4 pick a tower, arrows and Enter place it", "U upgrade, X sell, N send wave, F speed"],
};

const BUG_COLOR: Record<BugKind, string> = { ant: "#8a4b3c", runner: "#ff5a3c", beetle: "#3f7de0", wasp: "#ffc933", queen: "#b14be0" };
const TOWER_COLOR: Record<TowerKind, string> = { popcorn: "#ff6b7a", honey: "#ffb52e", melon: "#4fd46a", chili: "#ff4326" };

type Cell = { x: number; y: number };

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const terms = TERMS[difficulty];
  const endless = mode === "endless";
  const fx = new Fx();

  // ---------- Layout ----------

  let W: number, H: number, flip: boolean, across: number, down: number;
  let trayY: number, captionY: number, left: number, high: number;
  /** Side of a cell. */
  let S: number;

  function layout(w: number, h: number) {
    [W, H] = [w, h];
    // The yard is tall. On a wide screen it lies on its side.
    flip = W > H;
    [across, down] = flip ? [ROWS, COLS] : [COLS, ROWS];
    trayY = H - 58;
    captionY = trayY - 13;
    const top = 8 + HUD_H + 8, free = captionY - 15 - top;
    // A window squeezed to nothing still needs a cell to draw.
    S = Math.max(4, Math.floor(Math.min((W - 8) / across, free / down)));
    left = (W - S * across) / 2;
    high = top + (free - S * down) / 2;
  }
  layout(w, h);

  const X = (p: Cell) => left + ((flip ? p.y : p.x) + 0.5) * S;
  const Y = (p: Cell) => high + ((flip ? p.x : p.y) + 0.5) * S;
  const turned = (angle: number) => (flip ? Math.PI / 2 - angle : angle);
  function cellAt(px: number, py: number): Cell | null {
    const a = Math.floor((px - left) / S), b = Math.floor((py - high) / S);
    const cell = flip ? { x: b, y: a } : { x: a, y: b };
    return inYard(cell.x, cell.y) ? cell : null;
  }

  // ---------- Run ----------

  // Every draw of chance happens in wave order, never in answer to a move, so a
  // Daily brings everyone the same yards and waves.
  const plan: { yard: Yard; waves: Wave[] }[] = [];
  if (endless) plan.push({ yard: makeYard(Math.floor(random() * YARD_COUNT), random() < 0.5), waves: [] });
  else for (let i = 0; i < YARD_COUNT; i++) {
    const yard = makeYard(i, random() < 0.5);
    plan.push({ yard, waves: Array.from({ length: WAVES_PER_YARD }, (_, n) => makeWave(random, i * WAVES_PER_YARD + n, yard.lanes.length, n === WAVES_PER_YARD - 1)) });
  }

  let at = 0;
  let p: Picnic = openYard(plan[0].yard, purse(terms, 0), terms.snacks);
  let phase: "play" | "clear" | "lost" = "play";
  let timer = 0, score = 0, time = 0, spare = 0, last = performance.now(), frame = 0;
  let fast = false, thud = 0;
  const events: PicnicEvent[] = [];

  /** The wave that comes next, or undefined after a yard's last one. */
  function nextWave(): Wave | undefined {
    const { waves, yard } = plan[at];
    if (endless && !waves[p.wave]) waves.push(makeWave(random, p.wave, yard.lanes.length, p.wave % 10 === 9));
    return waves[p.wave];
  }
  const canSend = () => phase === "play" && !p.coming.length && !!nextWave();
  const bonus = () => Math.ceil(p.countdown);

  function earn(points: number) {
    score += points;
    setScore(score);
  }

  function send(early: boolean) {
    const wave = nextWave();
    if (!wave || !canSend()) return;
    if (early) {
      const extra = bonus();
      p.coins += extra;
      earn(extra);
      fx.popup(W / 2, high + S * 2, "+" + extra, C.gold, true);
    }
    startWave(p, wave, toughness(terms, at * WAVES_PER_YARD + p.wave, endless), events);
    haptic("tap");
  }

  function openNext() {
    at++;
    p = openYard(plan[at].yard, purse(terms, at), terms.snacks);
    phase = "play";
    drop();
    greet();
  }

  const greet = () => fx.banner(endless ? "ENDLESS FEAST" : "YARD " + (at + 1), theme.a, p.yard.name);

  // ---------- Choosing and building ----------

  let armed: TowerKind | null = null;
  let picked: Tower | null = null;
  /** The cell a tower would go to: under the finger, the mouse or the arrow keys. */
  let spot: Cell | null = null;
  let buttons: (() => void)[] = [], rects: Rect[] = [];

  function drop() {
    armed = picked = spot = null;
  }

  function arm(kind: TowerKind) {
    picked = null;
    if (p.coins < TOWERS[kind].cost[0]) {
      fx.popup(W / 2, trayY - 30, "Not enough coins", C.bad);
      return;
    }
    // With a cell already chosen, one tap on a tower builds it there.
    if (!armed && spot && canBuild(p, spot.x, spot.y)) put(kind, spot);
    else armed = armed === kind ? null : kind;
  }

  function put(kind: TowerKind, cell: Cell) {
    if (!build(p, kind, cell.x, cell.y)) {
      fx.popup(X(cell), Y(cell) - S * 0.6, onPath(p.yard, cell.x, cell.y) ? "Not on the path" : p.coins < TOWERS[kind].cost[0] ? "Not enough coins" : "Taken", C.bad);
      return;
    }
    fx.ring(X(cell), Y(cell), TOWER_COLOR[kind], S * 0.9);
    fx.burst(X(cell), Y(cell), TOWER_COLOR[kind], 12, 130);
    haptic("tap");
    drop();
  }

  function tapCell(cell: Cell) {
    const there = towerAt(p, cell.x, cell.y);
    if (armed) put(armed, cell);
    else if (there) {
      picked = picked === there ? null : there;
      spot = null;
    } else {
      picked = null;
      const again = spot?.x === cell.x && spot.y === cell.y;
      spot = again || !canBuild(p, cell.x, cell.y) ? null : cell;
    }
  }

  function improve() {
    if (!picked || upgradeCost(picked) === null) return;
    if (!upgrade(p, picked)) {
      fx.popup(X(picked), Y(picked) - S * 0.6, "Not enough coins", C.bad);
      return;
    }
    fx.pickup(X(picked), Y(picked), "Level " + picked.level, TOWER_COLOR[picked.kind]);
    haptic("tap");
  }

  function clearAway() {
    if (!picked) return;
    fx.popup(X(picked), Y(picked), "+" + sellValue(picked), C.gold, true);
    sell(p, picked);
    picked = null;
    haptic("tap");
  }

  // ---------- Simulation ----------

  function play(dt: number) {
    spare += dt * (fast ? 2 : 1);
    while (spare >= STEP && phase === "play") {
      spare -= STEP;
      step(p, events);
      if (p.countdown <= 0 && isCalm(p)) send(false);
      for (const e of events.splice(0)) happen(e);
    }
  }

  function happen(e: PicnicEvent) {
    if (e.t === "wave") {
      const boss = p.coming.some((s) => s.kind === "queen");
      fx.banner(boss ? "THE QUEEN!" : "WAVE " + e.n, boss ? C.violet : theme.b);
      if (boss) haptic("big");
    } else if (e.t === "hit") {
      const { shot } = e, x = X(shot), y = Y(shot);
      if (shot.kind === "melon") {
        const r = TOWERS.melon.blast![shot.level - 1] * S;
        fx.ring(x, y, "#ff5c7a", r);
        fx.debris(x, y, "#ff5c7a", 6);
      } else fx.burst(x, y, shot.kind === "chili" ? C.bad : "#fff3c9", shot.kind === "chili" ? 7 : 2, 90);
    } else if (e.t === "squash") {
      const { bug } = e, { coins } = BUGS[bug.kind], x = X(bug), y = Y(bug);
      earn(coins);
      fx.popup(x, y - S * 0.3, "+" + coins, C.gold);
      if (bug.kind === "queen") {
        fx.impact(x, y, C.violet, 1.4);
        haptic("big");
      } else fx.burst(x, y, BUG_COLOR[bug.kind], 9, 130);
    } else if (e.t === "bite") {
      if (phase !== "play") return;
      thud = 0.3;
      fx.popup(X(e.bug), Y(e.bug) - S * 0.6, "−" + BUGS[e.bug.kind].bite, C.bad, true);
      fx.shake(5);
      haptic("hit");
      if (p.snacks <= 0) {
        phase = "lost";
        timer = 1.6;
        drop();
        fx.banner("BASKET EMPTY", C.bad);
        fx.flash(C.bad);
        haptic("big");
      }
    } else if (e.t === "calm" && phase === "play") {
      earn(20 + 5 * (at * WAVES_PER_YARD + p.wave));
      if (nextWave()) return;
      const prize = 150 * (at + 1) + p.snacks * 20 + Math.floor(p.coins / 2);
      earn(prize);
      phase = "clear";
      timer = 2.4;
      drop();
      fx.banner("YARD SAVED!", C.gold, "+" + prize);
      for (let i = 0; i < 5; i++) fx.burst(W * (0.15 + 0.175 * i), high + S * 3, i % 2 ? theme.a : theme.b, 14);
      haptic("big");
    }
  }

  // ---------- Yard art ----------

  const basket = () => {
    const [lane] = p.yard.lanes;
    return lane[lane.length - 1];
  };
  const plate = ["#59618f", "#cfdbe8", "#ffc94d"][skin] ?? "#59618f";

  function trail(lane: Cell[], width: number, color: string) {
    c.beginPath();
    for (const cell of lane) c.lineTo(X(cell), Y(cell));
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }

  function lawn() {
    board(c, left - 3, high - 3, S * across + 6, S * down + 6, theme, { r: 14 });
    c.save();
    rrect(c, left, high, S * across, S * down, 11);
    c.clip();
    c.fillStyle = "#1f5e4a";
    c.fillRect(left, high, S * across, S * down);
    c.fillStyle = "#256a50";
    for (let a = 0; a < across; a++) for (let b = a % 2; b < down; b += 2) c.fillRect(left + a * S, high + b * S, S, S);
    // Daisies, always in the same places.
    for (let i = 0; i < COLS * ROWS; i++) {
      if ((i * 37) % 11 > 1) continue;
      const cell = { x: i % COLS, y: Math.floor(i / COLS) };
      if (!canBuild(p, cell.x, cell.y)) continue;
      const x = X(cell) + (((i * 7) % 5) - 2) * S * 0.12, y = Y(cell) + (((i * 3) % 5) - 2) * S * 0.12;
      c.fillStyle = "#e9f5ff";
      c.beginPath();
      for (let k = 0; k < 5; k++) c.arc(x + Math.cos(k * TAU / 5) * S * 0.06, y + Math.sin(k * TAU / 5) * S * 0.06, S * 0.04, 0, TAU);
      c.fill();
      c.fillStyle = C.gold;
      c.beginPath();
      c.arc(x, y, S * 0.045, 0, TAU);
      c.fill();
    }
    c.lineJoin = c.lineCap = "round";
    for (const lane of p.yard.lanes) trail(lane, S * 0.88, "#16402f");
    for (const lane of p.yard.lanes) trail(lane, S * 0.76, "#b98a5c");
    for (const lane of p.yard.lanes) trail(lane, S * 0.6, "#c99a69");
    // Crumbs drift toward the basket, so the way reads before the first wave.
    c.setLineDash([0.1, S * 0.5]);
    c.lineDashOffset = -time * S * 0.35;
    for (const lane of p.yard.lanes) trail(lane, S * 0.09, "#fff0d0a0");
    c.setLineDash([]);
    c.lineCap = "butt";
    c.restore();
  }

  function anthill(cell: Cell) {
    const x = X(cell), y = Y(cell);
    shadow(c, x, y + S * 0.3, S * 0.46, S * 0.16);
    ball(c, x, y + S * 0.06, S * 0.44, "#8a5a3c", S * 0.36);
    c.fillStyle = "#2a1626";
    c.beginPath();
    c.ellipse(x, y, S * 0.2, S * 0.13, 0, 0, TAU);
    c.fill();
  }

  function basketArt() {
    const cell = basket(), x = X(cell), y = Y(cell);
    const squash = thud > 0 ? 1 + Math.sin(thud * 40) * 0.08 : 1;
    // Gingham blanket.
    const q = S * 0.24;
    c.save();
    c.translate(x, y);
    c.rotate(0.12);
    for (let i = 0; i < 16; i++) {
      const a = i % 4, b = i >> 2;
      c.fillStyle = (a + b) % 2 ? "#ffffff" : "#ff5f6d";
      c.fillRect((a - 2) * q, (b - 2) * q, q, q);
    }
    c.rotate(-0.12);
    c.scale(squash, 2 - squash);
    c.lineWidth = S * 0.07;
    c.strokeStyle = "#8a5426";
    c.beginPath();
    c.arc(0, -S * 0.06, S * 0.28, Math.PI, TAU);
    c.stroke();
    const food = Math.ceil(p.snacks / terms.snacks * 3);
    for (let i = 0; i < food; i++) fruit(c, [0, 1, 3][i], (i - 1) * S * 0.17, -S * 0.08, S * 0.14);
    block(c, -S * 0.32, -S * 0.02, S * 0.64, S * 0.34, "#d08a45", { r: S * 0.09 });
    c.strokeStyle = "#8a542680";
    c.lineWidth = 1.5;
    c.beginPath();
    for (let i = -1; i <= 1; i++) {
      c.moveTo(i * S * 0.16, S * 0.02);
      c.lineTo(i * S * 0.16, S * 0.28);
    }
    c.stroke();
    c.restore();
  }

  // ---------- Bugs ----------

  function bugArt(bug: Bug) {
    const x = X(bug), stats = BUGS[bug.kind], color = bug.hurt < 0.07 ? "#ffffff" : BUG_COLOR[bug.kind];
    const lift = stats.flies ? S * (0.3 + Math.sin(time * 7 + bug.gone) * 0.05) : 0;
    const y = Y(bug) - lift;
    const r = S * { ant: 0.17, runner: 0.145, beetle: 0.27, wasp: 0.175, queen: 0.29 }[bug.kind];
    const walk = Math.sin(bug.gone * 22);
    shadow(c, x, Y(bug) + r * 0.6, r * 1.7, r * 0.7);
    c.save();
    c.translate(x, y);
    c.rotate(turned(bug.turn));
    if (stats.flies) {
      c.fillStyle = "#e6f6ffb0";
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(-r * 0.2, side * r * 1.1, r * 0.55, r * (0.9 + 0.35 * Math.sin(time * 60)), side * 0.3, 0, TAU);
        c.fill();
      }
    } else {
      c.strokeStyle = shade(BUG_COLOR[bug.kind], -0.55);
      c.lineWidth = Math.max(1.2, r * 0.2);
      c.beginPath();
      for (let i = -1; i <= 1; i++) for (const side of [-1, 1]) {
        c.moveTo(i * r * 0.6, 0);
        c.lineTo(i * r * 1.05 + walk * side * (i ? 1 : -1) * r * 0.35, side * r * 1.45);
      }
      c.stroke();
    }
    if (bug.kind === "beetle") {
      ball(c, r * 0.95, 0, r * 0.5, "#28325e");
      ball(c, 0, 0, r * 1.15, color, r);
      c.strokeStyle = "#16204a";
      c.lineWidth = r * 0.12;
      c.beginPath();
      c.moveTo(-r * 1.1, 0);
      c.lineTo(r * 0.8, 0);
      c.stroke();
    } else {
      ball(c, -r * 1.15, 0, r * 1.05, color, r * 0.88);
      if (stats.flies) {
        c.fillStyle = "#3a2430";
        c.fillRect(-r * 1.6, -r * 0.7, r * 0.26, r * 1.4);
        c.fillRect(-r * 1.05, -r * 0.8, r * 0.26, r * 1.6);
      }
      ball(c, 0, 0, r * 0.62, color);
      ball(c, r * 0.95, 0, r * 0.7, color);
    }
    // Two eyes, looking ahead.
    const eye = bug.kind === "beetle" ? r * 1.15 : r * 1.2;
    for (const side of [-1, 1]) {
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(eye, side * r * 0.32, r * 0.24, 0, TAU);
      c.fill();
      c.fillStyle = C.night;
      c.beginPath();
      c.arc(eye + r * 0.08, side * r * 0.32, r * 0.12, 0, TAU);
      c.fill();
    }
    c.restore();
    if (bug.kind === "queen") {
      star(c, x, y - r * 1.5, r * 0.6, Math.sin(time * 3) * 0.2);
      c.fillStyle = C.gold;
      c.fill();
    }
    if (bug.pace < 1) {
      c.fillStyle = "#ffb52eb0";
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.arc(x + (i - 1) * r, y + r * 0.9 + (i % 2) * r * 0.3, r * 0.3, 0, TAU);
        c.fill();
      }
    }
    if (bug.hp < bug.max) {
      const wide = S * (bug.kind === "queen" ? 0.9 : 0.5);
      bar(c, x - wide / 2, y - r * 1.5 - 6, wide, bug.hp / bug.max, bug.kind === "queen" ? C.violet : C.good, 4);
    }
  }

  // ---------- Towers ----------

  /** A tower's food, about 0.7 of `s` across, centered on x, y. */
  function food(kind: TowerKind, x: number, y: number, s: number, aim = -0.6, idle = 9) {
    const kick = Math.max(0, 1 - idle * 7);
    c.save();
    c.translate(x, y);
    if (kind === "popcorn") {
      c.scale(1 + kick * 0.08, 1 - kick * 0.1);
      for (const [px, py] of [[-0.17, -0.12], [0.17, -0.12], [0, -0.2], [-0.08, -0.07], [0.09, -0.07]]) ball(c, px * s, py * s, s * 0.12, "#ffe9a8");
      const edge = (at: number, y: number) => at * s * (y ? 0.19 : 0.27);
      for (let i = 0; i < 5; i++) {
        c.fillStyle = i % 2 ? "#ffffff" : "#ff4d61";
        c.beginPath();
        c.moveTo(edge(-1 + i * 0.4, 0), -s * 0.04);
        c.lineTo(edge(-0.6 + i * 0.4, 0), -s * 0.04);
        c.lineTo(edge(-0.6 + i * 0.4, 1), s * 0.32);
        c.lineTo(edge(-1 + i * 0.4, 1), s * 0.32);
        c.fill();
      }
    } else if (kind === "honey") {
      ball(c, 0, s * 0.06, s * 0.29, "#ffb52e", s * 0.26);
      block(c, -s * 0.24, -s * 0.28, s * 0.48, s * 0.15, "#e8edff", { r: s * 0.05 });
      c.fillStyle = "#ffd97a";
      rrect(c, -s * 0.15, -s * 0.15, s * 0.1, s * 0.2, s * 0.05);
      c.fill();
      rrect(c, -s * 0.01, -s * 0.15, s * 0.09, s * 0.12, s * 0.045);
      c.fill();
    } else if (kind === "melon") {
      c.rotate(aim + Math.PI / 2);
      c.translate(0, kick * s * 0.1);
      ball(c, 0, 0, s * 0.31, "#46c765");
      c.strokeStyle = "#1d7a48";
      c.lineWidth = s * 0.055;
      for (const bend of [-0.2, 0, 0.2]) {
        c.beginPath();
        c.moveTo(bend * s * 0.5, -s * 0.28);
        c.quadraticCurveTo(bend * s * 1.7, 0, bend * s * 0.5, s * 0.28);
        c.stroke();
      }
      ball(c, 0, -s * 0.2, s * 0.13, "#2a1c3a", s * 0.1);
    } else {
      c.rotate(aim);
      c.translate(-kick * s * 0.12, 0);
      c.beginPath();
      c.moveTo(-s * 0.24, -s * 0.15);
      c.quadraticCurveTo(s * 0.12, -s * 0.24, s * 0.42, -s * 0.02);
      c.quadraticCurveTo(s * 0.1, s * 0.22, -s * 0.24, s * 0.14);
      c.closePath();
      c.fillStyle = "#ff3d2b";
      c.fill();
      c.beginPath();
      c.moveTo(-s * 0.14, -s * 0.09);
      c.quadraticCurveTo(s * 0.08, -s * 0.15, s * 0.26, -s * 0.05);
      c.lineWidth = s * 0.05;
      c.lineCap = "round";
      c.strokeStyle = "#ffffff90";
      c.stroke();
      c.lineCap = "butt";
      ball(c, -s * 0.25, 0, s * 0.13, "#3fc46b", s * 0.16);
      rrect(c, -s * 0.44, -s * 0.035, s * 0.16, s * 0.07, s * 0.03);
      c.fillStyle = "#2f9a55";
      c.fill();
    }
    c.restore();
  }

  function towerArt(t: Tower) {
    const x = X(t), y = Y(t);
    shadow(c, x, y + S * 0.3, S * 0.44, S * 0.18);
    ball(c, x, y + S * 0.12, S * 0.42, shade(plate, -0.35), S * 0.32);
    ball(c, x, y + S * 0.07, S * 0.39, plate, S * 0.28);
    food(t.kind, x, y - S * 0.06, S * (0.94 + t.level * 0.05), turned(t.aim), t.idle);
    for (let i = 0; i < t.level - 1; i++) {
      star(c, x + (i - (t.level - 2) / 2) * S * 0.24, y + S * 0.36, S * 0.12);
      c.fillStyle = C.gold;
      c.fill();
    }
  }

  function reach(cell: Cell, kind: TowerKind, level: number, ok = true) {
    const color = ok ? "#ffffff" : C.bad;
    c.beginPath();
    c.arc(X(cell), Y(cell), rangeOf(kind, level) * S, 0, TAU);
    c.fillStyle = color + "26";
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = color + "c0";
    c.stroke();
  }

  function shotArt(s: Shot) {
    const x = X(s), y = Y(s);
    if (s.kind === "melon") {
      const lift = Math.sin(s.t * Math.PI) * S * 1.1;
      shadow(c, x, y, S * 0.15);
      ball(c, x, y - lift, S * 0.17, "#46c765");
    } else if (s.kind === "chili") {
      glow(c, x, y, S * 0.34, "#ff5a2e", 0.7);
      ball(c, x, y, S * 0.11, "#ff5a2e");
    } else ball(c, x, y, S * 0.09, "#fff0b8");
  }

  function yardArt() {
    lawn();
    for (const t of p.towers) if (t.kind === "honey") {
      c.fillStyle = `rgb(255 181 46 / ${0.13 + 0.03 * Math.sin(time * 2)})`;
      c.beginPath();
      c.arc(X(t), Y(t), rangeOf("honey", t.level) * S, 0, TAU);
      c.fill();
    }
    for (const lane of p.yard.lanes) anthill(lane[0]);
    basketArt();
    if (picked) reach(picked, picked.kind, picked.level);
    if (spot) {
      const ok = canBuild(p, spot.x, spot.y);
      if (armed) reach(spot, armed, 1, ok);
      rrect(c, X(spot) - S / 2 + 2, Y(spot) - S / 2 + 2, S - 4, S - 4, 8);
      c.lineWidth = 3;
      c.strokeStyle = ok || !armed ? "#ffffff" : C.bad;
      c.stroke();
    }
    for (const bug of p.bugs) if (!BUGS[bug.kind].flies) bugArt(bug);
    for (const t of [...p.towers].sort((a, b) => Y(a) - Y(b))) towerArt(t);
    for (const bug of p.bugs) if (BUGS[bug.kind].flies) bugArt(bug);
    for (const s of p.shots) shotArt(s);
    if (armed && spot) {
      c.globalAlpha = canBuild(p, spot.x, spot.y) ? 0.85 : 0.4;
      food(armed, X(spot), Y(spot), S * 1.1);
      c.globalAlpha = 1;
    }
  }

  // ---------- Controls art ----------

  function arrows(r: Rect, dx: number, n: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const x = r.x + r.w / 2 + dx + (i - (n - 1) / 2) * 9, y = r.y + 18;
      c.moveTo(x - 4.5, y - 6.5);
      c.lineTo(x + 5.5, y);
      c.lineTo(x - 4.5, y + 6.5);
    }
    c.fill();
  }

  function controls() {
    const items: TrayButton[] = [];
    buttons = [];
    if (picked) {
      const cost = upgradeCost(picked);
      items.push({ icon: "▲", label: cost === null ? "Top level" : "Upgrade", count: cost ?? undefined, color: C.good, disabled: cost === null || p.coins < cost });
      items.push({ icon: "$", label: "Sell", count: sellValue(picked), color: C.gold }, { icon: "✓", label: "Done" });
      buttons.push(improve, clearAway, drop);
    } else for (const kind of TOWER_KINDS) {
      const { name, cost } = TOWERS[kind];
      items.push({ icon: "", label: name, count: cost[0], color: TOWER_COLOR[kind], active: armed === kind, disabled: p.coins < cost[0] });
      buttons.push(() => arm(kind));
    }
    const ready = canSend();
    items.push({ icon: "", label: "Send", count: ready ? bonus() : undefined, color: C.good, disabled: !ready });
    items.push({ icon: "", label: "Speed", active: fast, color: C.info });
    buttons.push(() => send(true), () => { fast = !fast; });
    rects = tray(c, W, trayY, theme, items);
    if (!picked) TOWER_KINDS.forEach((kind, i) => {
      const r = rects[i];
      c.globalAlpha = items[i].disabled ? 0.42 : 1;
      food(kind, r.x + r.w / 2 - 11, r.y + 17, 27);
      c.globalAlpha = 1;
    });
    const [go, speed] = rects.slice(-2);
    arrows(go, ready ? -9 : 0, 1, ready ? C.good : C.dim);
    arrows(speed, 0, 2, fast ? C.night : C.info);
  }

  function caption() {
    const wave = nextWave(), of = endless ? "" : "/" + WAVES_PER_YARD;
    let line = "", color: string = C.ink;
    if (armed) [line, color] = [`${TOWERS[armed].name}: ${TOWERS[armed].tip}`, TOWER_COLOR[armed]];
    else if (picked) [line, color] = [`${TOWERS[picked.kind].name}, level ${picked.level}: ${TOWERS[picked.kind].tip}`, TOWER_COLOR[picked.kind]];
    else if (phase !== "play") line = "";
    else if (!p.towers.length) line = "Drag a tower onto the lawn, close to the path";
    else if (isCalm(p) && wave) line = `Wave ${p.wave + 1}${of} in ${bonus()}s: ${describeWave(wave)}`;
    else {
      const bugs = p.bugs.length + p.coming.length;
      line = `Wave ${p.wave}${of} · ${bugs} bug${bugs === 1 ? "" : "s"} left`;
    }
    font(c, 13);
    text(c, line, W / 2, captionY, Math.min(13, 13 * (W - 20) / Math.max(1, c.measureText(line).width)), color);
  }

  function draw() {
    backdrop(c, W, H, time, theme, { level: at });
    c.save();
    fx.camera(c, W / 2, H / 2);
    yardArt();
    fx.drawWorld(c);
    c.restore();
    const money = String(p.coins);
    hud(c, W, theme, {
      left: endless ? `Wave ${Math.max(1, p.wave)}` : `Yard ${at + 1}/${YARD_COUNT}`,
      center: money,
      right: "♥ " + p.snacks,
    });
    font(c, 17);
    coin(c, W / 2 - c.measureText(money).width / 2 - 15, 8 + HUD_H / 2, 8, time);
    caption();
    controls();
    fx.drawOverlay(c, W, H);
  }

  // ---------- Loop & input ----------

  function finish(message: string) {
    cleanup();
    gameOver(message);
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (isPaused()) {
      last = now;
      return;
    }
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const dt = fx.step(real);
    time += dt;
    thud = Math.max(0, thud - dt);
    fx.danger = phase === "play" && p.snacks <= terms.snacks * 0.3 ? 0.5 : 0;
    if (phase === "play") play(dt);
    else if ((timer -= real) <= 0) {
      if (phase === "lost") return finish("Basket empty · " + (endless ? "" : `Yard ${at + 1}, `) + "Wave " + p.wave);
      if (at === plan.length - 1) return finish("All levels clear! The picnic is saved");
      openNext();
    }
    draw();
  }

  let pointer = -1, downX = 0, downY = 0, fromTray = -1, dragging = false;

  /** The cell a dragged tower hovers over: above a finger, which would hide it. */
  const under = (e: PointerEvent) => cellAt(e.offsetX, e.offsetY - (fromTray >= 0 && e.pointerType === "touch" ? S * 1.1 : 0));

  function pointerEvent(e: PointerEvent) {
    e.preventDefault();
    if (isPaused() || phase !== "play") {
      pointer = -1;
      return;
    }
    if (e.type === "pointerdown") {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      [downX, downY, dragging] = [e.offsetX, e.offsetY, false];
      fromTray = rects.findIndex((r) => hit(r, downX, downY));
      if (fromTray < 0 && armed) spot = under(e);
      return;
    }
    if (pointer === -1) {
      // A mouse shows where the chosen tower would go.
      if (e.type === "pointermove" && armed) spot = cellAt(e.offsetX, e.offsetY);
      return;
    }
    if (e.pointerId !== pointer) return;
    if (e.type === "pointermove") {
      const kind = picked ? undefined : TOWER_KINDS[fromTray];
      if (!dragging && kind && Math.hypot(e.offsetX - downX, e.offsetY - downY) > 10 && p.coins >= TOWERS[kind].cost[0]) {
        dragging = true;
        armed = kind;
      }
      if (armed && (dragging || fromTray < 0)) spot = under(e);
      return;
    }
    pointer = -1;
    if (e.type === "pointercancel") {
      if (dragging) drop();
      return;
    }
    const cell = under(e);
    if (dragging) {
      if (cell && armed) put(armed, cell);
      drop();
    } else if (fromTray >= 0) {
      if (hit(rects[fromTray], e.offsetX, e.offsetY)) buttons[fromTray]();
    } else if (cell) tapCell(cell);
    else drop();
  }

  const KEYS: Record<string, () => void> = {
    u: improve, x: clearAway, n: () => send(true), f: () => { fast = !fast; },
    ...Object.fromEntries(TOWER_KINDS.map((kind, i) => [String(i + 1), () => arm(kind)])),
  };
  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  function keydown(e: KeyboardEvent) {
    if (isPaused() || phase !== "play" || e.ctrlKey || e.metaKey || e.altKey) return;
    const move = ARROWS[e.key], act = KEYS[e.key.toLowerCase()];
    if (move) {
      const [a, b] = flip ? [move[1], move[0]] : move;
      const from = spot ?? picked ?? { x: COLS >> 1, y: ROWS >> 1 };
      const to = { x: from.x + a, y: from.y + b };
      picked = null;
      if (inYard(to.x, to.y)) spot = to;
    } else if (e.key === " " || e.key === "Enter") {
      // A focused button or link keeps its own key press.
      if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
      if (!e.repeat && spot && (armed || towerAt(p, spot.x, spot.y))) tapCell(spot);
      else if (!e.repeat) picked = null;
    } else if (act) {
      if (!e.repeat) act();
    } else return;
    e.preventDefault();
  }

  const pointerTypes = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const t of pointerTypes) canvas.removeEventListener(t, pointerEvent);
    window.removeEventListener("keydown", keydown);
  }
  for (const t of pointerTypes) canvas.addEventListener(t, pointerEvent);
  window.addEventListener("keydown", keydown);
  greet();
  frame = requestAnimationFrame(tick);
  return Object.assign(cleanup, {
    resize(w: number, h: number) {
      layout(w, h);
      // The finger is no longer over what it was dragging.
      if (pointer !== -1 && dragging) drop();
      pointer = -1;
      draw();
    },
  });
};

export default start;
