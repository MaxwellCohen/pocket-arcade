import type { GameMeta, StartGame } from "../types";
import { C, Fx, TAU, accent, backdrop, bar, hud, rrect, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "campaign", name: "Campaign", desc: "10 levels. Grow your army, then topple each giant." },
    { id: "endless", name: "Endless March", desc: "No giants, no finish. The hordes keep growing." },
  ],
  howTo: [
    "Drag to steer your army through the better gate.",
    "Blue gates help, red gates hurt, gold ? gates triple or halve you.",
    "Reach the giant with enough soldiers to topple it.",
  ],
  keys: ["← → or A D steer"],
};

const DIFF = {
  easy: { speed: 8, foe: 0.75, boss: 0.5, lives: 3, start: 8 },
  normal: { speed: 9.5, foe: 1, boss: 0.66, lives: 1, start: 5 },
  hard: { speed: 11, foe: 1.25, boss: 0.8, lives: 1, start: 4 },
};
const LEVELS = 10;
/** Camera focal distance in world units. The road is 2 units wide (x from -1 to 1). */
const F = 7;
/** Soldier radius in world units. */
const U = 0.045;
/** Most soldiers drawn per crowd; bigger crowds only grow their number. */
const SHOW = 140;
const COLS = 16;
const GOLDEN = 2.39996;

type Op = { k: "+" | "-" | "x" | "/" | "p"; v: number; hide?: boolean };
type Ev =
  | { t: "gate"; z: number; ops: [Op, Op]; used: boolean }
  | { t: "foe"; z: number; x: number; n: number; wide: boolean }
  | { t: "ally"; z: number; x: number; n: number }
  | { t: "saw"; z: number; x0: number; x1: number; used: boolean };
type Shot = { t: number; x: number; n: number };

// Spiral packing for crowds, drawn back to front.
const OX = new Float32Array(SHOW), OZ = new Float32Array(SHOW);
for (let i = 0; i < SHOW; i++) {
  const r = 1.15 * U * Math.sqrt(i);
  OX[i] = r * Math.cos(i * GOLDEN);
  OZ[i] = r * Math.sin(i * GOLDEN);
}
const ORDER = [...OZ.keys()].sort((a, b) => OZ[b] - OZ[a]);
const radius = (n: number) => U * (1.15 * Math.sqrt(Math.min(Math.max(n, 1), SHOW)) + 1);
const good = (o: Op) => o.k === "+" || o.k === "x" || o.k === "p";
const label = (o: Op) => o.hide ? "?" : o.k === "p" ? "⚔+" + o.v : (o.k === "x" ? "×" : o.k === "/" ? "÷" : o.k === "-" ? "−" : "+") + o.v;
function applyOp(a: number, p: number, o: Op): [number, number] {
  if (o.k === "+") return [a + o.v, p];
  if (o.k === "-") return [Math.max(0, a - o.v), p];
  if (o.k === "x") return [Math.min(99999, a * o.v), p];
  if (o.k === "/") return [Math.floor(a / o.v), p];
  return [a, p + o.v];
}

const start: StartGame = ({ ctx: c, canvas, w: W, h: H, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const endless = mode === "endless";
  const fx = new Fx();
  const horizon = H * 0.24, base = H * 0.8, HW = W * 0.46;
  const S = (z: number) => F / (F + z);
  const Y = (z: number) => horizon + (base - horizon) * S(z);
  const X = (x: number, z: number) => W / 2 + x * HW * S(z);
  const K = (z: number) => HW * S(z);
  const mine = skin === 1 ? "#d7e4f2" : skin === 2 ? "#ffc94d" : theme.a;
  const mineHead = skin === 1 ? "#ffffff" : skin === 2 ? "#fff1b8" : "#bfe0ff";
  const foeCol = C.bad, allyCol = "#9aa3c7";
  const sky = c.createLinearGradient(0, horizon - 4, 0, H);
  sky.addColorStop(0, "#1c1840");
  sky.addColorStop(1, "#0a0b18");

  let lv = 1, lives = D.lives, army = D.start, power = 1, px = 0, target = 0;
  let dist = 0, genZ = 0, estA = 0, estP = 1, gateTurn = true;
  let evs: Ev[] = [];
  let bossZ = Infinity, bossHp = 0, bossMax = 1, launch = 0, stomp = 0;
  const shots: Shot[] = [];
  let phase: "ready" | "run" | "fight" | "boss" | "clear" | "lost" = "ready";
  let foe: Extract<Ev, { t: "foe" }> | null = null;
  let timer = 1.1, goShown = false, lostMsg = "";
  let bank = 0, kills = 0, crushed = 0, score = 0, time = 0, last = performance.now(), frame = 0, lastHaptic = 0;
  let pointer = -1, startX = 0, startPX = 0, keyDir = 0, done = false;
  const held = new Set<string>();

  const buzz = (k: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 90) return;
    lastHaptic = t;
    haptic(k);
  };

  // ---------- Level generation ----------

  const lvAt = (z: number) => endless ? 1 + Math.floor(z / 170) : lv;

  function rollOp(isGood: boolean, l: number, a: number): Op {
    const r = random();
    if (isGood) {
      if (r < 0.12 && l >= 2) return { k: "p", v: 1 };
      if (r < 0.4) return { k: "x", v: random() < 0.15 + l * 0.02 ? 3 : 2 };
      return { k: "+", v: Math.round(4 + random() * (6 + l * 3) + a * 0.15) };
    }
    if (r < 0.35 && a >= 6) return { k: "/", v: 2 };
    return { k: "-", v: Math.max(1, Math.min(Math.round(3 + random() * (4 + l * 2) + a * 0.2), Math.floor(a * 0.6))) };
  }

  function more() {
    const l = lvAt(genZ);
    // Endless sizes hordes from the live army; the campaign from the best-play estimate.
    const a = endless ? Math.max(army, 6) : estA, p = endless ? power : estP;
    const z = genZ;
    if (gateTurn) {
      const pair = genZ > 30 && random() < (endless ? Math.min(0.85, 0.5 + l * 0.04) : 0.55);
      const first = rollOp(true, l, a);
      // A sure gain on one side, a gamble on the other.
      const mystery = pair && random() < 0.45;
      const second: Op = mystery ? { ...(random() < 0.6 ? { k: "x", v: 3 } : { k: "/", v: 2 }), hide: true } : rollOp(!pair, l, a);
      const ops: [Op, Op] = random() < 0.5 ? [first, second] : [second, first];
      evs.push({ t: "gate", z, ops, used: false });
      // The giant is sized for the sure gate, so a lucky gamble is a head start.
      const [a0, p0] = applyOp(estA, estP, mystery ? first : ops[0]);
      const [a1, p1] = applyOp(estA, estP, mystery ? first : ops[1]);
      [estA, estP] = a0 * p0 >= a1 * p1 ? [a0, p0] : [a1, p1];
    } else {
      const r = random();
      if (r < 0.22 || (l < 2 && r < 0.4)) {
        const n = Math.round(3 + random() * (3 + l * 2));
        evs.push({ t: "ally", z, x: (random() * 2 - 1) * 0.6, n });
        estA += n * 0.7;
      } else if (l >= 2 && r < 0.42) {
        const side = random() < 0.5 ? -1 : 1;
        const mid = l >= 4 && random() < 0.35;
        const [x0, x1] = mid ? [-0.4, 0.4] : side < 0 ? [-1, -0.08] : [0.08, 1];
        evs.push({ t: "saw", z, x0, x1, used: false });
        estA *= 0.9;
      } else {
        const wide = l >= 2 && random() < (endless ? Math.min(0.6, 0.2 + l * 0.05) : 0.3);
        const share = wide ? 0.22 + random() * 0.2 : 0.2 + random() * 0.35;
        const ramp = endless ? 1 + (l - 1) * 0.14 : 1;
        const n = Math.min(endless ? 99999 : 900, Math.max(3, Math.round(a * p * share * ramp * D.foe + l)));
        const side = random() < 0.5 ? -1 : 1;
        evs.push({ t: "foe", z, x: wide ? 0 : side * (0.3 + random() * 0.35), n, wide });
        estA = Math.max(1, estA - (n / estP) * (wide ? 1 : 0.6));
      }
    }
    gateTurn = !gateTurn;
    genZ += 11 + random() * 4 - Math.min(3, l * 0.3);
  }

  function startLevel() {
    evs = [];
    shots.length = 0;
    foe = null;
    dist = 0;
    genZ = 24;
    gateTurn = true;
    army = estA = D.start;
    power = estP = 1;
    px = target = 0;
    if (!endless) {
      const len = 96 + lv * 14;
      while (genZ < len) more();
      bossZ = genZ + 8;
      bossMax = bossHp = Math.max(10, Math.round(estA * estP * D.boss));
    }
    phase = "ready";
    timer = 1.1;
    goShown = false;
    fx.banner(endless ? "MARCH!" : "LEVEL " + lv, theme.a, endless ? undefined : "Giant: " + bossMax);
  }

  // ---------- Simulation ----------

  function lose(msg: string) {
    phase = "lost";
    lostMsg = msg;
    timer = 1.3;
    army = 0;
    fx.slowMo(0.6);
    fx.flash(C.bad);
    fx.shake(10);
    buzz("big");
  }

  function steer(dt: number) {
    if (keyDir) target = px + keyDir * 0.4;
    px += (target - px) * (1 - Math.exp(-dt * (keyDir ? 6 : 16)));
    const lim = Math.max(0, 0.98 - radius(army) * 0.85);
    px = Math.max(-lim, Math.min(lim, px));
    target = Math.max(-1, Math.min(1, target));
  }

  function touches(x: number, rel: number, r: number, cr: number) {
    return rel - r <= cr * 0.7 && rel + r > -cr * 0.5 && Math.abs(x - px) < r * 0.85 + cr * 0.65;
  }

  function passGate(g: Extract<Ev, { t: "gate" }>) {
    g.used = true;
    const o = g.ops[px < 0 ? 0 : 1];
    const before = army;
    [army, power] = applyOp(army, power, o);
    if (o.hide) {
      o.hide = false;
      army = Math.max(1, army);
      fx.banner(good(o) ? "JACKPOT! ×3" : "UNLUCKY! ÷2", good(o) ? C.gold : C.bad);
      if (good(o)) fx.burst(X(px, 0), Y(0) - 30, C.gold, 34, 260);
    }
    const sx = X(px, 0), sy = Y(0) - 50;
    fx.popup(sx, sy, label(o), good(o) ? C.info : C.bad, true);
    fx.burst(sx, Y(0) - 20, good(o) ? C.info : C.bad, 18);
    if (o.k === "p") fx.banner("POWER UP!", C.gold, "Each soldier hits ×" + power);
    buzz(good(o) ? "tap" : "hit");
    if (!good(o)) fx.shake(4);
    if (army <= 0 && before > 0) lose(endless ? "Overrun at " + Math.floor(dist) + " m" : "Army wiped out · Level " + lv);
  }

  function update(dt: number) {
    steer(dt);
    const cr = radius(army);
    if (phase === "run") {
      const speed = D.speed * (endless ? 1 + Math.min(0.6, dist / 3000) : 1 + lv * 0.025);
      dist += speed * dt;
      if (endless) while (genZ < dist + 95) more();
      for (let i = evs.length - 1; i >= 0 && phase === "run"; i--) {
        const e = evs[i];
        const rel = e.z - dist;
        if (rel < -4) {
          evs.splice(i, 1);
          continue;
        }
        if (e.t === "gate") {
          if (!e.used && rel <= 0) passGate(e);
        } else if (e.t === "saw") {
          if (!e.used && rel <= 0) {
            e.used = true;
            const shown = Math.min(Math.ceil(army), SHOW);
            let cut = 0;
            for (let j = 0; j < shown; j++) if (px + OX[j] > e.x0 && px + OX[j] < e.x1) cut++;
            if (cut) {
              const lost = Math.max(1, Math.round(army * cut / shown));
              army -= lost;
              fx.popup(X(px, 0), Y(0) - 50, "−" + lost, C.bad, true);
              fx.burst(X(px, 0), Y(0) - 10, C.bad, 22);
              fx.shake(6);
              buzz("hit");
              if (army <= 0) lose(endless ? "Sliced at " + Math.floor(dist) + " m" : "Army wiped out · Level " + lv);
            }
          }
        } else if (e.n > 0) {
          const r = e.t === "foe" && e.wide ? 0.25 : radius(e.n);
          if (e.t === "foe" ? e.wide ? rel - r <= cr * 0.7 && rel > -cr : touches(e.x, rel, r, cr) : touches(e.x, rel, r, cr)) {
            if (e.t === "ally") {
              army += e.n;
              fx.popup(X(e.x, rel), Y(rel) - 40, "+" + e.n, C.good, true);
              fx.burst(X(e.x, rel), Y(rel) - 10, C.good, 14);
              e.n = 0;
              buzz("tap");
            } else {
              phase = "fight";
              foe = e;
              fx.impact(X((e.x + px) / 2, cr), Y(cr) - 12, C.bad, 0.6);
              buzz("hit");
            }
          }
        }
      }
      if (!endless && phase === "run" && bossZ - dist <= cr + 1.3) {
        phase = "boss";
        launch = 0.35;
        stomp = 0;
        fx.banner("CHARGE!", C.gold);
        buzz("big");
      }
    } else if (phase === "fight" && foe) {
      const rate = Math.max(14, (foe.n + army * power) * 0.9);
      const dealt = Math.min(foe.n, rate * dt);
      foe.n -= dealt;
      army -= dealt / power;
      kills += dealt;
      foe.z = dist + cr + (foe.wide ? 0.25 : radius(foe.n)) * 0.7;
      if (random() < 0.7) {
        const x = foe.wide ? px + (random() - 0.5) * cr * 2 : (foe.x + px) / 2;
        fx.burst(X(x, cr * 0.8), Y(cr * 0.8) - 10, random() < 0.5 ? C.bad : mine, 3, 140);
      }
      if (army <= 0.5) {
        lose(endless ? "Overrun at " + Math.floor(dist) + " m" : "Army wiped out · Level " + lv);
      } else if (foe.n <= 0.5) {
        foe.n = 0;
        foe = null;
        army = Math.max(1, Math.round(army));
        phase = "run";
        fx.popup(X(px, 0), Y(0) - 50, "CRUSHED!", C.gold, true);
        crushed++;
        buzz("tap");
      }
    } else if (phase === "boss") {
      const rel = bossZ - dist;
      launch -= dt;
      stomp += dt;
      while (launch <= 0 && army >= 1) {
        const chunk = Math.max(1, Math.round(army / 28));
        army -= chunk;
        shots.push({ t: 0, x: px + (random() - 0.5) * cr, n: chunk });
        launch += 0.045;
      }
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i];
        s.t += dt / 0.42;
        if (s.t < 1) continue;
        shots.splice(i, 1);
        const dmg = Math.min(bossHp, s.n * power);
        bossHp -= dmg;
        bank += dmg;
        const y = Y(rel) - K(rel) * (0.4 + random() * 0.8);
        fx.burst(X((random() - 0.5) * 0.5, rel), y, random() < 0.5 ? C.gold : mine, 5, 160);
        if (bossHp <= 0) {
          bossHp = 0;
          army += shots.reduce((t, x) => t + x.n, 0);
          shots.length = 0;
          army = Math.max(0, Math.round(army));
          phase = "clear";
          timer = 1.9;
          const bonus = 250 * lv + army * 10;
          bank += bonus;
          fx.impact(X(0, rel), Y(rel) - K(rel) * 0.8, C.gold, 1.6);
          fx.banner("GIANT DOWN!", C.gold, "+" + bonus + (army ? " · " + army + " survivors" : ""));
          buzz("big");
          break;
        }
      }
      if (phase === "boss" && army < 1 && !shots.length) lose("The giant stands · Level " + lv);
    } else if (phase === "clear") {
      timer -= dt;
      if (timer <= 0) {
        if (lv >= LEVELS) {
          finish("All levels clear! Score " + score);
          return;
        }
        lv++;
        startLevel();
      }
    }
    const total = Math.floor(endless ? dist + crushed * 50 : bank + kills);
    if (total > score) setScore(score = total);
  }

  // ---------- Drawing ----------

  function soldier(sx: number, sy: number, k: number, body: string, head: string, bob: number) {
    const r = U * k;
    const y = sy - r - bob * r * 0.5;
    c.fillStyle = body;
    c.beginPath();
    c.ellipse(sx, y, r, r * 1.15, 0, 0, TAU);
    c.fill();
    c.fillStyle = head;
    c.beginPath();
    c.arc(sx, y - r * 1.35, r * 0.62, 0, TAU);
    c.fill();
  }

  function crowd(cx: number, cz: number, n: number, body: string, head: string, moving: boolean) {
    const shown = Math.min(Math.ceil(n), SHOW);
    for (const i of ORDER) {
      if (i >= shown) continue;
      const z = cz + OZ[i];
      const bob = moving ? Math.abs(Math.sin(time * 13 + i * 1.7)) : 0;
      soldier(X(cx + OX[i], z), Y(z), K(z), body, head, bob);
    }
  }

  function block(cz: number, n: number) {
    const shown = Math.min(Math.ceil(n), SHOW);
    for (let i = shown - 1; i >= 0; i--) {
      const z = cz + Math.floor(i / COLS) * 0.11;
      const x = -0.9 + (i % COLS) * 0.12 + (Math.floor(i / COLS) % 2) * 0.05;
      soldier(X(x, z), Y(z), K(z), foeCol, "#ffb3c0", Math.abs(Math.sin(time * 9 + i)) * 0.4);
    }
  }

  function tag(x: number, y: number, s: string, color: string, size: number) {
    const tw = s.length * size * 0.62 + 16;
    rrect(c, x - tw / 2, y - size * 0.75, tw, size * 1.5, size * 0.75);
    c.fillStyle = "#0d0f1acc";
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = color;
    c.stroke();
    text(c, s, x, y + 1, size, color);
  }

  function road() {
    const far = 110, near = -3;
    c.fillStyle = sky;
    c.fillRect(0, horizon - 2, W, H - horizon + 2);
    // Cliff walls on both sides.
    c.fillStyle = "#151330";
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(X(side * 1.02, far), Y(far));
      c.lineTo(X(side * 1.02, near), Y(near));
      c.lineTo(side < 0 ? -20 : W + 20, Y(near));
      c.lineTo(side < 0 ? -20 : W + 20, Y(far) - 30);
      c.fill();
    }
    c.beginPath();
    c.moveTo(X(-1, far), Y(far));
    c.lineTo(X(1, far), Y(far));
    c.lineTo(X(1, near), Y(near));
    c.lineTo(X(-1, near), Y(near));
    c.fillStyle = "#2a2650";
    c.fill();
    // Moving tiles so speed reads.
    c.fillStyle = "#ffffff0b";
    const off = dist % 4;
    for (let z = -off - 4; z < 90; z += 4) {
      const z0 = Math.max(near, z), z1 = z + 2;
      if (z1 <= near) continue;
      c.beginPath();
      c.moveTo(X(-1, z1), Y(z1));
      c.lineTo(X(1, z1), Y(z1));
      c.lineTo(X(1, z0), Y(z0));
      c.lineTo(X(-1, z0), Y(z0));
      c.fill();
    }
    c.lineWidth = 3;
    c.strokeStyle = accent(c, theme, 0, W);
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(X(side, far), Y(far));
      c.lineTo(X(side, near), Y(near));
      c.stroke();
    }
  }

  function gate(e: Extract<Ev, { t: "gate" }>, rel: number) {
    const k = K(rel), y = Y(rel), hgt = 0.46 * k;
    e.ops.forEach((o, i) => {
      const x0 = X(i ? 0.03 : -0.98, rel), x1 = X(i ? 0.98 : -0.03, rel);
      const col = o.hide ? "#e09a12" : good(o) ? "#3d8bff" : C.bad;
      c.globalAlpha = e.used ? 0.25 : 0.55;
      rrect(c, x0, y - hgt, x1 - x0, hgt, 0.05 * k);
      c.fillStyle = col;
      c.fill();
      rrect(c, x0 + 0.05 * k, y - hgt + 0.035 * k, x1 - x0 - 0.1 * k, 0.05 * k, 0.025 * k);
      c.fillStyle = "#ffffff66";
      c.fill();
      rrect(c, x0, y - hgt, x1 - x0, hgt, 0.05 * k);
      c.globalAlpha = e.used ? 0.35 : 1;
      c.lineWidth = Math.max(1, 0.025 * k);
      c.strokeStyle = o.hide ? "#fff1b8" : good(o) ? "#9cd0ff" : "#ff9db0";
      c.stroke();
      text(c, label(o), (x0 + x1) / 2, y - hgt / 2, Math.max(8, 0.2 * k), "#fff", { alpha: e.used ? 0.35 : 1 });
    });
  }

  function saw(e: Extract<Ev, { t: "saw" }>, rel: number) {
    const k = K(rel), y = Y(rel);
    const x0 = X(e.x0, rel), x1 = X(e.x1, rel);
    rrect(c, x0, y - 0.05 * k, x1 - x0, 0.07 * k, 0.03 * k);
    c.fillStyle = "#5a2238";
    c.fill();
    const blades = Math.max(2, Math.round((e.x1 - e.x0) / 0.3));
    for (let i = 0; i < blades; i++) {
      const bx = X(e.x0 + (i + 0.5) * (e.x1 - e.x0) / blades, rel), r = 0.13 * k, a = time * 14 + i;
      c.fillStyle = C.bad;
      c.beginPath();
      for (let j = 0; j < 16; j++) {
        const rr = j % 2 ? r * 0.62 : r;
        c.lineTo(bx + Math.cos(a + j * TAU / 16) * rr, y - r * 0.9 + Math.sin(a + j * TAU / 16) * rr);
      }
      c.fill();
      c.fillStyle = "#ffd1da";
      c.beginPath();
      c.arc(bx, y - r * 0.9, r * 0.25, 0, TAU);
      c.fill();
    }
  }

  function giant(rel: number) {
    const k = K(rel), x = X(0, rel), y = Y(rel);
    const hurt = 1 - bossHp / bossMax;
    const sway = Math.sin(stomp * 3) * 0.03 * k;
    const lean = phase === "clear" ? Math.min(1, 1.9 - timer) * 1.3 : 0;
    c.save();
    c.translate(x, y);
    c.rotate(-lean * 0.9);
    c.globalAlpha = phase === "clear" ? Math.max(0, timer / 1.9) : 1;
    const stone = "#4b4a78", dark = "#33325a";
    rrect(c, -0.32 * k, -0.42 * k, 0.24 * k, 0.42 * k, 0.06 * k);
    c.fillStyle = dark;
    c.fill();
    rrect(c, 0.08 * k, -0.42 * k, 0.24 * k, 0.42 * k, 0.06 * k);
    c.fill();
    rrect(c, -0.48 * k + sway, -1.25 * k, 0.96 * k, 0.9 * k, 0.18 * k);
    c.fillStyle = stone;
    c.fill();
    for (const s of [-1, 1]) {
      rrect(c, s * 0.5 * k - 0.13 * k + sway, -1.18 * k + Math.sin(stomp * 4 + s) * 0.04 * k, 0.26 * k, 0.75 * k, 0.11 * k);
      c.fillStyle = dark;
      c.fill();
    }
    rrect(c, -0.26 * k + sway, -1.62 * k, 0.52 * k, 0.42 * k, 0.12 * k);
    c.fillStyle = stone;
    c.fill();
    c.fillStyle = theme.b;
    c.shadowColor = theme.b;
    c.shadowBlur = 0.1 * k;
    c.fillRect(-0.16 * k + sway, -1.46 * k, 0.1 * k, 0.06 * k);
    c.fillRect(0.06 * k + sway, -1.46 * k, 0.1 * k, 0.06 * k);
    c.shadowBlur = 0;
    // Cracks spread as it takes damage.
    c.strokeStyle = "#ffc94d";
    c.lineWidth = Math.max(1, 0.02 * k);
    c.globalAlpha *= Math.min(1, hurt * 1.5);
    c.beginPath();
    c.moveTo(-0.2 * k, -1.2 * k);
    c.lineTo(-0.05 * k, -0.95 * k);
    c.lineTo(-0.15 * k, -0.7 * k);
    c.moveTo(0.25 * k, -1.1 * k);
    c.lineTo(0.12 * k, -0.85 * k);
    c.stroke();
    c.restore();
    if (phase !== "clear") tag(x, y - 1.85 * k, "♥ " + Math.ceil(bossHp), C.bad, Math.max(12, Math.min(22, 0.16 * k)));
  }

  function draw() {
    backdrop(c, W, H, time, theme, { level: lv });
    c.save();
    fx.camera(c, W / 2, H / 2);
    road();
    const cr = radius(army);
    type Item = { z: number; draw: () => void };
    const items: Item[] = [];
    for (const e of evs) {
      const rel = e.z - dist;
      if (rel > 95 || rel < -3) continue;
      if (e.t === "gate") items.push({ z: rel, draw: () => gate(e, rel) });
      else if (e.t === "saw") items.push({ z: rel, draw: () => saw(e, rel) });
      else if (e.n > 0) {
        if (e.t === "foe" && e.wide) items.push({ z: rel, draw: () => {
          block(rel, e.n);
          tag(X(0, rel), Y(rel) - K(rel) * 0.35, String(Math.ceil(e.n)), C.bad, Math.max(11, Math.min(20, 0.14 * K(rel))));
        } });
        else items.push({ z: rel, draw: () => {
          const ally = e.t === "ally";
          crowd(e.x, rel, e.n, ally ? allyCol : foeCol, ally ? "#e2e6ff" : "#ffb3c0", phase === "fight" && e === foe);
          const top = rel + radius(e.n);
          tag(X(e.x, top), Y(top) - K(top) * 0.25, (ally ? "+" : "") + Math.ceil(e.n), ally ? C.good : C.bad, Math.max(11, Math.min(20, 0.14 * K(rel))));
        } });
      }
    }
    if (!endless && bossZ - dist < 100) items.push({ z: bossZ - dist, draw: () => giant(bossZ - dist) });
    if (army > 0 || phase !== "lost") items.push({ z: 0, draw: () => {
      crowd(px, 0, army, mine, mineHead, phase === "run" || phase === "boss");
      if (army >= 1) tag(X(px, cr), Y(cr) - K(cr) * 0.22 - 14, Math.ceil(army) + (power > 1 ? "  ⚔" + power : ""), mine, 18);
    } });
    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.draw();
    if (shots.length) {
      const rel = bossZ - dist;
      for (const s of shots) {
        const z = rel * s.t, x = s.x * (1 - s.t);
        const lift = Math.sin(Math.PI * s.t) * 0.9 + s.t * 0.7;
        soldier(X(x, z), Y(z) - K(z) * lift, K(z), mine, mineHead, 0);
      }
    }
    fx.drawWorld(c);
    c.restore();
    const below = hud(c, W, theme, {
      left: endless ? "Lv " + lvAt(dist) : "Level " + lv + "/" + LEVELS,
      center: endless ? Math.floor(dist) + " m" : phase === "boss" || phase === "clear" ? "Giant ♥ " + Math.ceil(bossHp) : Math.min(100, Math.floor(dist / bossZ * 100)) + "%",
      right: "⚔ ×" + power,
      lives: D.lives > 1 && !endless ? { n: lives, max: D.lives } : undefined,
    });
    if (!endless) bar(c, 24, below - 2, W - 48, phase === "boss" || phase === "clear" ? bossHp / bossMax : dist / bossZ, phase === "boss" || phase === "clear" ? C.bad : accent(c, theme, 24, W - 24), 5);
    if (phase === "run" && dist < 20 && lv === 1) text(c, "DRAG TO STEER · PICK THE BETTER GATE", W / 2, H - 28, 12, C.muted, { alpha: 0.85 });
    fx.drawOverlay(c, W, H);
  }

  // ---------- Loop & input ----------

  function finish(msg: string) {
    done = true;
    cleanup();
    gameOver(msg);
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    const elapsed = Math.max(0, Math.min(0.035, (now - last) / 1000));
    last = now;
    const dt = fx.step(elapsed);
    time += dt;
    fx.danger = phase === "fight" && foe && foe.n > army * power ? 0.6 : 0;
    if (phase === "ready") {
      steer(dt);
      timer -= elapsed;
      if (!goShown && timer < 0.45) {
        goShown = true;
        fx.banner("GO!", C.good);
      }
      if (timer <= 0) phase = "run";
    } else if (phase === "lost") {
      timer -= dt;
      if (timer <= 0) {
        if (--lives > 0 && !endless) {
          startLevel();
          fx.banner("TRY AGAIN", C.warn, lives + (lives === 1 ? " life" : " lives") + " left");
        } else {
          finish(lostMsg);
          return;
        }
      }
    } else update(dt);
    if (done) return;
    draw();
    frame = requestAnimationFrame(tick);
  }

  function pointerEvent(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      pointer = -1;
      return;
    }
    if (e.type === "pointerdown") {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      startX = e.offsetX;
      startPX = px;
      canvas.setPointerCapture(pointer);
    } else if (e.pointerId === pointer) {
      if (e.type === "pointermove") target = startPX + (e.offsetX - startX) / HW;
      else pointer = -1;
    }
  }
  const dirOf = (k: string) => k === "ArrowLeft" || k === "a" || k === "A" ? -1 : k === "ArrowRight" || k === "d" || k === "D" ? 1 : 0;
  function keyEvent(e: KeyboardEvent) {
    const d = dirOf(e.key);
    if (!d) return;
    e.preventDefault();
    if (e.type === "keydown" && !isPaused()) held.add(e.key);
    else held.delete(e.key);
    keyDir = 0;
    for (const k of held) keyDir += dirOf(k);
    keyDir = Math.sign(keyDir);
  }
  const pointerTypes = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const t of pointerTypes) canvas.removeEventListener(t, pointerEvent);
    window.removeEventListener("keydown", keyEvent);
    window.removeEventListener("keyup", keyEvent);
  }
  for (const t of pointerTypes) canvas.addEventListener(t, pointerEvent);
  window.addEventListener("keydown", keyEvent);
  window.addEventListener("keyup", keyEvent);
  startLevel();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
