import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, bar, hit, hud, powerRow, reducedMotion, rrect, text, tray, type ActivePower, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Three levels of growing boards. Faster clears earn a time bonus." },
    { id: "timed", name: "Timed", desc: "Beat the clock on every board or the run ends." },
    { id: "zen", name: "Zen", desc: "No timer and no penalties. Just match." },
  ],
  howTo: ["Tap two cards to find a pair.", "Memorize the board first, then match them all."],
  keys: ["Click a card to flip it", "Arrows/WASD + Space to flip", "1-4 use power-ups"],
};

// Difficulty table: look = extra memorize seconds, wait = mismatch flip-back delay, secPer = seconds per card on the clock,
// penalty = seconds lost on a mismatch (clock modes), start = starting powers [peek, auto, freeze, protect],
// earn = when a match also earns a power-up.
const CFG = {
  easy: { look: 2.1, wait: 0.5, secPer: 3.4, penalty: 0, start: [1, 0, 0, 1], earn: (p: number, s: number) => p === 1 || s % 2 === 0 || p % 3 === 0 },
  normal: { look: 0.2, wait: 0.6, secPer: 2.2, penalty: 0, start: [0, 0, 0, 0], earn: (p: number, s: number) => p === 1 || s % 2 === 0 },
  hard: { look: -0.85, wait: 1.05, secPer: 1.7, penalty: 3, start: [0, 0, 0, 0], earn: (_p: number, s: number) => s % 4 === 0 },
} as const;

const start: StartGame = ({ canvas, ctx, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const events = new AbortController();
  const { signal } = events;
  const cfg = CFG[difficulty];
  const fx = new Fx();
  const zen = mode === "zen", timed = mode === "timed";
  const faces = ["🐳", "🍓", "🌻", "🥝", "🐙", "🦊", "🌙", "🍄", "🦋", "💎", "🥑", "🌈", "🐸", "🚀", "🎸"];
  const back = ctx.createLinearGradient(-45, -45, 45, 45);
  if (skin === 1) {
    back.addColorStop(0, "#f4f8ff");
    back.addColorStop(.4, "#9eb8d4");
    back.addColorStop(1, "#4d647c");
  } else if (skin === 2) {
    back.addColorStop(0, "#fff6c8");
    back.addColorStop(.4, "#e8b84a");
    back.addColorStop(1, "#8a5a10");
  } else {
    back.addColorStop(0, "#896cf6");
    back.addColorStop(.45, "#5544ba");
    back.addColorStop(1, "#332875");
  }
  const sheen = skin === 1 || skin === 2 ? ctx.createLinearGradient(-40, -42, 28, 8) : null;
  if (sheen) {
    sheen.addColorStop(0, "#ffffff00");
    sheen.addColorStop(.45, skin === 1 ? "#ffffffcc" : "#fff4c0cc");
    sheen.addColorStop(.62, "#ffffff00");
  }
  let glitter = 0;
  const front = ctx.createLinearGradient(0, -45, 0, 45);
  front.addColorStop(0, "#fffbe6");
  front.addColorStop(1, "#ffd49e");
  type Card = { face: string; turn: number; matched: boolean; pop: number };
  const deck: Card[] = [];
  let freeze = 0, protect = false, looking = false, earned = 0, fever = 0, pulse = 0;
  const reduced = reducedMotion();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  const powers = [
    { name: "Peek", title: "Peek", icon: "◉", color: "#ffda79", count: cfg.start[0] },
    { name: "Auto", title: "Auto-match", icon: "✦", color: "#ff9bc8", count: cfg.start[1] },
    { name: "Freeze", title: "Freeze", icon: "❄", color: C.info, count: cfg.start[2] },
    { name: "Protect", title: "Shuffle-protect", icon: "◆", color: "#98ffb7", count: cfg.start[3] },
  ];
  let rects: Rect[] = [];
  let cursor = -1;
  function announce(id: number, earnedNow = false) {
    const p = powers[id];
    if (earnedNow) p.count++;
    fx.banner((earnedNow ? "+" : "") + p.title.toUpperCase() + "!", p.color);
    fx.flash(p.color);
    const r = rects[id];
    if (r) {
      fx.burst(r.x + r.w / 2, r.y + r.h / 2, p.color, 14, 90);
      fx.ring(r.x + r.w / 2, r.y + r.h / 2, p.color, 40);
    }
  }

  let cols = 4, rows = 4, cell = 0, left = 0, top = 0, trayY = 0;
  let level = 0, score = 0, streak = 0, pairs = 0, moves = 0;
  let mismatch = false;
  let first = -1, second = -1, wait = 0, peek = 0, peekMax = 1, cleared = 0, bonus = 0;
  let time = 0, frame = 0, last = performance.now(), wobble = 0, endT = 0, endMsg = "";
  const x = (i: number) => left + (i % cols + .5) * cell;
  const y = (i: number) => top + (Math.floor(i / cols) + .5) * cell;

  /** Largest grid that keeps cards near 40px. Short landscape used to crush a 6-row board. */
  function grid(count: number) {
    const maxW = w - 16;
    const maxH = Math.max(40, h - 184);
    let colsN = 4, rowsN = count / 4, cellN = -1, aspect = 0;
    for (let c = 2; c <= count; c++) {
      if (count % c) continue;
      const r = count / c;
      const size = Math.min(maxW / c, maxH / r);
      const shape = Math.min(c, r) / Math.max(c, r);
      const fits = size >= 40;
      const bestFits = cellN >= 40;
      const better = fits
        ? !bestFits || size > cellN + 4 || (Math.abs(size - cellN) <= 4 && shape > aspect)
        : !bestFits && size > cellN;
      if (better) { colsN = c; rowsN = r; cellN = size; aspect = shape; }
    }
    return { cols: colsN, rows: rowsN };
  }
  function deal() {
    level++;
    const count = (level + 3) * (level === 3 ? 5 : 4);
    ({ cols, rows } = grid(count));
    cell = Math.min((w - 16) / cols, (h - 92 - 8 - 84) / rows);
    const block = rows * cell + 12 + 50 + 22;
    top = 92 + Math.max(0, (h - 92 - 8 - block) / 2);
    left = (w - cols * cell) / 2;
    trayY = top + rows * cell + 12;
    deck.length = 0;
    freeze = fever = 0;
    looking = false;
    for (let i = 0; i < cols * rows; i++) {
      deck.push({ face: faces[Math.floor(i / 2)], turn: 1, matched: false, pop: 0 });
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    peekMax = peek = Math.max(0.8, 1.35 + .35 * level + cfg.look);
    bonus = zen ? 0 : deck.length * cfg.secPer;
    moves = pairs = streak = cleared = 0;
    fx.banner(`LEVEL ${level}`, theme.a, "Memorize the pairs");
  }

  function usePower(id: number) {
    const p = powers[id];
    if (!p.count || (id === 2 && freeze) || (id === 3 && protect)) return;
    p.count--;
    announce(id);
    if (id === 0) {
      peek = 1.5;
      peekMax = 1.5;
      looking = true;
    } else if (id === 1) {
      if (first < 0) first = deck.findIndex(c => !c.matched);
      second = deck.findIndex((c, i) => !c.matched && i !== first && c.face === deck[first].face);
      deck[first].turn = deck[second].turn = 1;
      moves++;
      resolve(true);
    } else if (id === 2) freeze = 5;
    else protect = true;
  }

  function flip(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) return;
    if (second >= 0 || cleared || peek > 0 || endT > 0) return;
    const b = rects.findIndex(r => hit(r, e.offsetX, e.offsetY));
    if (b >= 0) {
      usePower(b);
      return;
    }
    const col = Math.floor((e.offsetX - left) / cell), row = Math.floor((e.offsetY - top) / cell);
    if (col < 0 || col >= cols || row < 0 || row >= rows) return;
    pick(row * cols + col);
  }

  function pick(i: number) {
    if (second >= 0 || cleared || peek > 0 || endT > 0 || deck[i].matched || first === i) return;
    if (first < 0) first = i;
    else {
      moves++;
      second = i;
      wait = .22;
    }
  }

  function key(e: KeyboardEvent) {
    if (isPaused() || e.ctrlKey || e.metaKey || e.altKey) return;
    const d = ({ ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] } as Record<string, number[]>)[e.code];
    const p = /^(Digit|Numpad)[1-4]$/.test(e.code) ? +e.code.slice(-1) - 1 : -1;
    if (!d && p < 0 && e.code !== "Space" && e.code !== "Enter") return;
    e.preventDefault();
    if (e.repeat) return;
    if (d) {
      if (cursor < 0 || cursor >= deck.length) cursor = 0;
      else cursor = Math.max(0, Math.min(rows - 1, Math.floor(cursor / cols) + d[1])) * cols + Math.max(0, Math.min(cols - 1, cursor % cols + d[0]));
    } else if (second >= 0 || cleared || peek > 0 || endT > 0) return;
    else if (p >= 0) usePower(p);
    else if (cursor < 0) cursor = 0;
    else pick(cursor);
  }

  function resolve(automatic = false) {
    if (deck[first].face !== deck[second].face) {
      mismatch = true;
      if (zen) wait = .45;
      else if (protect) {
        protect = false;
        fx.banner("STREAK SAVED!", powers[3].color);
        wait = .18;
        for (const i of [first, second]) fx.ring(x(i), y(i), powers[3].color, cell * .65);
      } else {
        streak = 0;
        buzz("hit");
        wobble = .34;
        fx.shake(7);
        if (timed || !zen) bonus = Math.max(0, bonus - cfg.penalty);
        wait = cfg.wait;
      }
      return;
    }
    pairs++;
    streak++;
    if (!automatic && cfg.earn(pairs, streak)) announce(earned++ % 4, true);
    if (streak % 4 === 0) {
      fever = 4;
      fx.banner("FEVER!", C.pink);
    }
    pulse = .3;
    buzz(cleared || pairs * 2 === deck.length ? "big" : "tap");
    const reward = 50 * Math.min(5, streak) * (fever ? 2 : 1);
    score += reward;
    fx.popup((x(first) + x(second)) / 2, (y(first) + y(second)) / 2, `+${reward}`, fever ? C.pink : C.warn, true);
    if (pairs * 2 === deck.length) {
      cleared = 1.05;
      bonus = Math.ceil(bonus);
      score += bonus * 10;
      fx.shake(5);
      fx.slowMo(.26);
      if (level < 3) fx.banner("CLEAR!", C.good);
    }
    setScore(score);
    for (const i of [first, second]) {
      deck[i].matched = true;
      deck[i].pop = .65;
      fx.ring(x(i), y(i), "#91ffe6", cell * .75);
      fx.burst(x(i), y(i), "#fff49c", cleared ? 48 : 12, cell * 1.6);
    }
    if (cleared || streak > 1) fx.hitStop(.05);
    first = second = -1;
  }

  function card(i: number) {
    const c = deck[i];
    const bad = !zen && mismatch && (first === i || second === i);
    const progress = c.matched ? 1 - c.pop / .65 : 0;
    const fly = reduced ? Number(c.matched) : Math.max(0, (progress - .26) / .74) ** 2;
    const bounce = (1 + .12 * Math.sin(progress * Math.PI * 2)) * (1 - .78 * fly);
    const cx = x(i) + (left + .17 * cell - x(i)) * fly;
    const cy = y(i) + (top - .39 * cell - y(i)) * fly - Math.sin(fly * Math.PI) * cell * .5;
    if (fly > 0 && fly < 1 && c.pop > 0) fx.burst(cx, cy, "#84ffdf", 1, 24);
    ctx.save();
    ctx.translate(cx + (bad && !reduced ? Math.sin(time * 75) * wobble * cell * .22 : 0), cy);
    if (c.matched) ctx.rotate(fly * (i % 2 ? .16 : -.16));
    ctx.scale(Math.max(.025, Math.abs(Math.cos(c.turn * Math.PI))) * bounce * cell / 100, bounce * cell / 100);
    rrect(ctx, -45, -42, 90, 90, 16);
    ctx.fillStyle = "#090b2199";
    ctx.fill();
    ctx.fillStyle = c.turn < .5 ? back : bad ? "#ff9ba9" : c.matched ? "#86f3d9" : front;
    ctx.strokeStyle = c.matched ? "#defff8" : looking ? powers[0].color : protect ? powers[3].color : freeze ? powers[2].color : "#ffffff50";
    ctx.lineWidth = 2;
    rrect(ctx, -45, -45, 90, 90, 16);
    ctx.fill();
    ctx.stroke();
    if (c.turn >= .5) {
      ctx.fillStyle = "#271945";
      ctx.font = "53px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(c.face, 0, 2);
      if (c.matched) text(ctx, "✓", 31, -29, 16, "#09665d", { weight: 900 });
    } else {
      if (sheen) {
        ctx.save();
        rrect(ctx, -45, -45, 90, 90, 16);
        ctx.clip();
        ctx.fillStyle = sheen;
        ctx.fillRect(-45, -45, 90, 90);
        ctx.restore();
      }
      ctx.rotate(Math.PI / 4);
      rrect(ctx, -23, -23, 46, 46, 8);
      ctx.stroke();
      ctx.rotate(-Math.PI / 4);
      text(ctx, "✦", 0, 1, 36, skin === 1 ? "#f4fbff" : skin === 2 ? "#fff1a8" : "#e6dfff", { weight: 400 });
    }
    ctx.restore();
  }

  function draw() {
    backdrop(ctx, w, h, time, theme, { level, pulse: reduced ? 0 : pulse });
    if (fever || freeze) {
      ctx.globalAlpha = .12;
      ctx.fillStyle = freeze ? powers[2].color : C.pink;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    const below = hud(ctx, w, theme, {
      left: `Level ${level}`,
      center: `${pairs} / ${deck.length / 2} pairs`,
      right: zen ? `${moves} moves` : `${Math.ceil(bonus)}s`,
    });
    const items: ActivePower[] = [];
    if (looking && peek > 0) items.push({ icon: powers[0].icon, color: powers[0].color, frac: peek / 1.5 });
    if (freeze) items.push({ icon: powers[2].icon, color: powers[2].color, frac: freeze / 5 });
    if (protect) items.push({ icon: powers[3].icon, color: powers[3].color, frac: 1 });
    if (fever) items.push({ icon: "★", color: C.pink, frac: fever / 4 });
    if (items.length) powerRow(ctx, w / 2, below + 15, items);
    bar(ctx, left, top - 7, cell * cols, peek > 0 ? peek / peekMax : pairs * 2 / deck.length, C.good, 4);
    ctx.save();
    fx.camera(ctx, w / 2, h / 2);
    let pile = -1;
    for (let i = 0; i < deck.length; i++) {
      if (!deck[i].matched) card(i);
      else {
        rrect(ctx, x(i) - .44 * cell, y(i) - .44 * cell, cell * .88, cell * .88, cell * .13);
        ctx.fillStyle = "#15162b85";
        ctx.fill();
        if (!deck[i].pop) pile = i;
      }
    }
    if (pile >= 0) card(pile);
    for (let i = 0; i < deck.length; i++) if (deck[i].pop) card(i);
    if (cursor >= 0 && cursor < deck.length) {
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      rrect(ctx, x(cursor) - .5 * cell, y(cursor) - .5 * cell, cell, cell, cell * .15);
      ctx.stroke();
    }
    fx.drawWorld(ctx);
    ctx.restore();
    const active = (i: number) => (i === 0 && looking && peek > 0) || (i === 2 && freeze > 0) || (i === 3 && protect);
    rects = tray(ctx, w, trayY, theme, powers.map((p, i) => ({
      icon: p.icon, label: p.name, count: p.count, color: p.color, active: active(i), disabled: !p.count && !active(i),
    })));
    const hint = cleared ? (bonus > 0 ? `Time bonus  +${bonus * 10}` : "Board cleared") : peek > 0 ? "Remember the pairs" :
      `${moves} moves   ·   ${streak ? `Streak ×${Math.min(5, streak)}` : "Find a pair"}${fever ? "  ·  FEVER ×2" : ""}`;
    text(ctx, hint, w / 2, trayY + 50 + 18, 15, fever ? C.pink : streak ? C.good : C.muted, { weight: 700 });
    fx.drawOverlay(ctx, w, h);
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    if (skin === 2 && deck.length) {
      glitter += real;
      if (glitter > 0.4) {
        glitter = 0;
        const closed = deck.flatMap((card, i) => card.turn < .5 && !card.matched ? [i] : []);
        if (closed.length) {
          const i = closed[Math.floor(Math.random() * closed.length)];
          fx.burst(x(i), y(i), "#fff4c2", 2, 28);
        }
      }
    }
    const dt = fx.step(real);
    last = now;
    pulse = Math.max(0, pulse - real);
    fever = Math.max(0, fever - dt);
    freeze = Math.max(0, freeze - dt);
    time += dt;
    wobble = Math.max(0, wobble - dt);
    fx.danger = !zen && !freeze && bonus > 0 && bonus < 6 && !cleared && peek <= 0 && endT <= 0 ? .5 : 0;
    if (endT > 0) {
      if ((endT -= real) <= 0) {
        cleanup();
        gameOver(endMsg);
        return;
      }
    } else if (cleared) {
      cleared -= dt;
      if (cleared <= 0) {
        if (level === 3) {
          cleanup();
          gameOver("All 33 pairs!");
          return;
        }
        deal();
      }
    } else if (peek > 0) {
      peek -= dt;
      if (peek <= 0) looking = false;
    } else {
      if (!zen && !freeze) bonus = Math.max(0, bonus - dt);
      if (timed && bonus <= 0) {
        endT = .9;
        buzz("big");
        endMsg = "Out of time";
        fx.banner("TIME!", C.warn);
        fx.flash(C.warn);
      }
      if (second >= 0 && (wait -= dt) <= 0) {
        if (mismatch) {
          first = second = -1;
          mismatch = false;
        } else resolve();
      }
    }
    for (let i = 0; i < deck.length; i++) {
      const c = deck[i];
      const up = c.matched || first === i || second === i || peek > 0;
      c.turn = up ? Math.min(1, c.turn + dt * 5) : Math.max(0, c.turn - dt * 5);
      c.pop = Math.max(0, c.pop - dt);
    }
    draw();
    frame = requestAnimationFrame(tick);
  }
  function cleanup() {
    events.abort();
    cancelAnimationFrame(frame);
  }
  deal();
  canvas.addEventListener("pointerdown", flip, { signal });
  window.addEventListener("keydown", key, { signal });
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
