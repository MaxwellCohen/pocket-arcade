import type { GameMeta, StartGame } from "../types";
import { C, Fx, TAU, backdrop, bar, hud, panel, rrect, text } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Slice everything. Drop too much and the kitchen closes." },
    { id: "frenzy", name: "Frenzy", desc: "60 seconds of flying fish. Drops are free." },
    { id: "orders", name: "Orders", desc: "Serve 10 customers. Slice only what's on the ticket." },
  ],
  howTo: [
    "Swipe through the sushi to slice it.",
    "Slice 3 or more in one swipe for a combo. Slash the giant tuna like mad!",
    "Never slice a pufferfish! Golden sushi brings a treat.",
  ],
  keys: ["Drag with the mouse to slice", "Arrows or WASD sweep the knife"],
};

// pace: how fast waves come; puffer: chance per item; patience: seconds per order.
const DIFF = {
  easy: { lives: 5, pace: 0.8, puffer: 0.08, patience: 34 },
  normal: { lives: 3, pace: 1, puffer: 0.13, patience: 26 },
  hard: { lives: 2, pace: 1.25, puffer: 0.2, patience: 20 },
};
const ORDERS = 10, FRENZY = 60;
/** Slices this close together (seconds) count as one combo. */
const COMBO = 0.22;

const KINDS = 6, GOLD = 6, PUFFER = 7;
/** Splash color of each kind. */
const JUICE = ["#ff8a5c", "#f4f5ff", "#ffd84d", "#ff4d6d", "#8be36b", "#ffb199", "#ffd24a", "#c471f5"];

interface Item { kind: number; x: number; y: number; vx: number; vy: number; a: number; spin: number }
interface Half extends Item { cut: number; side: number }

const start: StartGame = ({ ctx: c, canvas, w: W, h: H, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const fx = new Fx();
  const R = Math.min(W * 0.115, H * 0.07), G = H * 1.05;
  const steel = skin === 1 ? "#dfe9f5" : skin === 2 ? "#ffd24a" : theme.a;
  const orders = mode === "orders", frenzy = mode === "frenzy";
  canvas.style.touchAction = "none";

  let items: Item[] = [], halves: Half[] = [], queue: { t: number; kind: number }[] = [];
  let score = 0, sliced = 0, lives = D.lives, timeLeft = FRENZY, wait = 0.7, age = 0;
  let order = 0, ticket: { kind: number; need: number }[] = [], patience = 0;
  let chain = 0, chainT = 0, chainX = 0, chainY = 0;
  let ending = 0, message = "", last = performance.now(), frame = 0;
  let trail: { x: number; y: number; t: number }[] = [];
  let pointer = -1, bx = W / 2, by = H * 0.6, lastBuzz = 0;
  const held = new Set<string>();
  /** The giant tuna hangs over the board for a moment: every cut scores. */
  let tuna: { x: number; y: number; left: number; hits: number; cool: number; wobble: number } | null = null;
  let tunaAt = orders ? Infinity : frenzy ? 14 : 20;
  const TUNA_TIME = 2.8, TUNA_R = R * 2.3;

  // ---------- Rules ----------

  const wanted = () => ticket.filter((t) => t.need > 0);

  function nextOrder() {
    order++;
    ticket = [];
    const size = Math.min(3, 1 + Math.floor(order / 3));
    while (ticket.length < size) {
      const kind = Math.floor(random() * KINDS);
      if (!ticket.some((t) => t.kind === kind)) ticket.push({ kind, need: 2 + Math.floor(random() * 2) + (order > 6 ? 1 : 0) });
    }
    patience = D.patience;
    fx.banner("ORDER " + order, theme.a);
  }

  function pickKind() {
    if (random() < D.puffer * Math.min(1.6, 0.4 + age / 40)) return PUFFER;
    if (random() < 0.035) return GOLD;
    const want = wanted();
    if (want.length && random() < 0.6) return want[Math.floor(random() * want.length)].kind;
    return Math.floor(random() * KINDS);
  }

  function wave() {
    const heat = Math.min(1, age / 90);
    const n = 1 + Math.floor(random() * (2.2 + heat * 2.8 + (frenzy ? 2 : 0)));
    // Half the waves fly as one tight bunch: that is where the combos are.
    const step = random() < 0.5 ? 0.06 : 0.32;
    let safe = 0;
    for (let i = 0; i < n; i++) {
      const kind = pickKind();
      if (kind !== PUFFER) safe++;
      queue.push({ t: i * step, kind });
    }
    if (!safe) queue[queue.length - 1].kind = Math.floor(random() * KINDS);
    wait = (n * step + 1.25 - heat * 0.45 - (frenzy ? 0.35 : 0)) / D.pace;
  }

  function launch(kind: number) {
    const x = W * (0.15 + random() * 0.7), rise = H * (0.56 + random() * 0.24);
    const vy = -Math.sqrt(2 * G * rise);
    // Aim so the item comes down inside the screen.
    const vx = (W * (0.2 + random() * 0.6) - x) / (-2 * vy / G);
    items.push({ kind, x, y: H + R, vx, vy, a: random() * TAU, spin: (random() - 0.5) * 5 });
  }

  function add(points: number) {
    setScore(score += points);
  }

  function buzz(kind: "tap" | "hit" | "big") {
    const now = performance.now();
    if (kind === "tap" && now - lastBuzz < 90) return;
    lastBuzz = now;
    haptic(kind);
  }

  function end(msg: string, banner: string, good = false) {
    if (ending) return;
    settle();
    message = msg;
    ending = 1.3;
    pointer = -1;
    fx.banner(banner, good ? C.gold : C.bad);
    buzz("big");
  }

  function hurt(x: number, y: number, why: string, msg: string) {
    lives--;
    fx.popup(x, y, why, C.bad, true);
    fx.shake(7);
    buzz("hit");
    if (lives <= 0) end(msg, "KITCHEN CLOSED!");
  }

  /** Pay out the running combo. */
  function settle() {
    if (chain >= 3) {
      add(chain * 10);
      fx.popup(chainX, chainY - R, chain + " combo! +" + chain * 10, C.gold, true);
      if (chain >= 5) fx.banner("MASTER CHEF!", C.gold, chain + " in one swipe");
    }
    chain = 0;
  }

  function slice(it: Item, cut: number) {
    const { kind, x, y } = it;
    if (kind === PUFFER) {
      fx.impact(x, y, C.violet, 1.6);
      fx.flash(C.violet);
      if (!frenzy) return hurt(x, y, "PUFFER!", "Sliced a pufferfish!");
      timeLeft = Math.max(0, timeLeft - 5);
      fx.popup(x, y, "−5 s", C.bad, true);
      return buzz("big");
    }
    const push = R * 3;
    for (const side of [-1, 1]) {
      halves.push({ ...it, cut, side, vx: it.vx - Math.sin(cut) * push * side, vy: Math.min(it.vy, 0) * 0.5 + Math.cos(cut) * push * side, spin: side * 3 });
    }
    fx.burst(x, y, JUICE[kind], 12, 260);
    sliced++;
    if (kind === GOLD) {
      add(50);
      fx.slowMo(1.2);
      fx.ring(x, y, C.gold, R * 3);
      if (frenzy) {
        timeLeft = Math.min(FRENZY, timeLeft + 5);
        fx.popup(x, y, "+5 s", C.gold, true);
      } else if (lives < D.lives) {
        lives++;
        fx.popup(x, y, "+1 life", C.gold, true);
      } else fx.popup(x, y, "+50", C.gold, true);
      return buzz("hit");
    }
    if (orders) {
      const line = wanted().find((t) => t.kind === kind);
      if (!line) return hurt(x, y, "WRONG!", "Order mix-up! Served " + (order - 1));
      line.need--;
    }
    chain++;
    chainT = COMBO;
    chainX = x;
    chainY = y;
    add(10);
    fx.popup(x, y, "+10", JUICE[kind]);
    buzz("tap");
    if (orders && !wanted().length) {
      const bonus = 50 + Math.ceil(patience) * 2;
      add(bonus);
      fx.impact(x, y, C.good);
      if (order === ORDERS) return end("All levels clear! Score " + score, "ALL SERVED!", true);
      nextOrder();
      fx.popup(W / 2, H * 0.4, "Served! +" + bonus, C.good, true);
    }
  }

  /** Move the blade in a straight line, slicing everything it crosses. */
  function sweep(x: number, y: number) {
    const dx = x - bx, dy = y - by, d2 = dx * dx + dy * dy;
    // Ignore jitter from a resting finger.
    if (d2 < 9 || ending) return;
    const kept: Item[] = [], cut: Item[] = [];
    for (const it of items) {
      const k = Math.max(0, Math.min(1, ((it.x - bx) * dx + (it.y - by) * dy) / d2));
      const reach = R * (it.kind === PUFFER ? 0.75 : 1.1);
      (Math.hypot(bx + dx * k - it.x, by + dy * k - it.y) < reach ? cut : kept).push(it);
    }
    items = kept;
    bx = x;
    by = y;
    trail.push({ x, y, t: 0 });
    for (const it of cut) if (!ending) slice(it, Math.atan2(dy, dx));
    if (tuna && tuna.cool <= 0 && d2 > R * R * 0.04) {
      const k = Math.max(0, Math.min(1, ((tuna.x - x + dx) * dx + (tuna.y - y + dy) * dy) / d2));
      if (Math.hypot(x - dx + dx * k - tuna.x, y - dy + dy * k - tuna.y) < TUNA_R) {
        tuna.cool = 0.08;
        tuna.hits++;
        tuna.wobble = 1;
        add(10);
        fx.burst(x, y, JUICE[3], 10, 300);
        fx.shake(2);
        fx.popup(tuna.x, tuna.y - TUNA_R, tuna.hits + (tuna.hits === 1 ? " cut" : " cuts"), C.gold, true);
        buzz("tap");
      }
    }
  }

  function fly(it: Item, dt: number) {
    it.vy += G * dt;
    it.x += it.vx * dt;
    it.y += it.vy * dt;
    it.a += it.spin * dt;
    return it.y < H + R * 1.5 || it.vy < 0;
  }

  function update(dt: number, real: number) {
    for (const p of trail) p.t += real;
    trail = trail.filter((p) => p.t < 0.16);
    halves = halves.filter((h) => fly(h, dt));
    const dropped: Item[] = [];
    items = items.filter((it) => fly(it, dt) || !dropped.push(it));
    if (ending) return;
    if (mode === "classic") {
      for (const it of dropped) if (it.kind < KINDS && !ending) hurt(Math.max(R * 2, Math.min(W - R * 2, it.x)), H - R, "MISSED", "Dropped the sushi! " + sliced + " sliced");
    }
    if (ending) return;
    age += dt;
    if (chain && (chainT -= real) <= 0) settle();
    for (const q of queue) if ((q.t -= dt) <= 0) launch(q.kind);
    queue = queue.filter((q) => q.t > 0);
    if (tuna) {
      tuna.cool -= real;
      tuna.wobble = Math.max(0, tuna.wobble - real * 5);
      tuna.y += (H * 0.45 - tuna.y) * (1 - Math.exp(-dt * 6));
      if ((tuna.left -= dt) <= 0) {
        const { x, y, hits } = tuna;
        tuna = null;
        wait = 0.8;
        if (hits) {
          add(hits * 5);
          fx.impact(x, y, C.gold, 1.4);
          fx.banner(hits + (hits === 1 ? " CUT!" : " CUTS!"), C.gold, "+" + hits * 5 + " bonus");
        }
      }
    } else if (age >= tunaAt) {
      // Let the board empty first, so nothing is dropped behind the tuna.
      if (!items.length && !queue.length) {
        tunaAt = age + (frenzy ? 18 : 26);
        tuna = { x: W / 2, y: H + TUNA_R, left: TUNA_TIME, hits: 0, cool: 0, wobble: 0 };
        fx.banner("GIANT TUNA!", C.pink, "Slash it!");
      }
    } else if ((wait -= dt) <= 0) wave();
    const sx = Number(held.has("right")) - Number(held.has("left")), sy = Number(held.has("down")) - Number(held.has("up"));
    if (pointer < 0 && (sx || sy)) {
      const v = Math.max(W, H * 0.7) * 1.6 * real;
      sweep(Math.max(0, Math.min(W, bx + sx * v)), Math.max(0, Math.min(H, by + sy * v)));
    }
    if (ending) return;
    if (frenzy) {
      timeLeft = Math.max(0, timeLeft - real);
      fx.danger = timeLeft < 10 ? 1 - timeLeft / 10 : 0;
      if (!timeLeft) end("Time's up! " + sliced + " sliced", "TIME'S UP!");
    } else fx.danger = lives === 1 ? 0.35 : 0;
    if (orders && (patience -= dt) <= 0) {
      patience = D.patience;
      hurt(W / 2, H * 0.35, "TOO SLOW!", "Customer left! Served " + (order - 1));
    }
  }

  // ---------- Drawing ----------

  const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    rrect(c, x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
  };
  const oval = (x: number, y: number, rx: number, ry: number, fill: string) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, TAU);
    c.fillStyle = fill;
    c.fill();
  };

  function nigiri(r: number, top: string, stripe: string) {
    box(-r, -r * 0.1, r * 2, r * 0.75, r * 0.36, "#f7f5ee");
    for (let k = 0; k < 6; k++) oval(-r * 0.75 + k * r * 0.3, r * (0.36 + (k % 2) * 0.12), r * 0.09, r * 0.05, "#d8d4c6");
    box(-r * 1.08, -r * 0.6, r * 2.16, r * 0.8, r * 0.38, top);
    c.strokeStyle = stripe;
    c.lineWidth = r * 0.1;
    c.lineCap = "round";
    c.beginPath();
    for (let k = -2; k <= 2; k++) {
      c.moveTo(k * r * 0.38 + r * 0.12, -r * 0.44);
      c.lineTo(k * r * 0.38 - r * 0.1, r * 0.04);
    }
    c.stroke();
  }

  function maki(r: number, wrap: string, core: string) {
    oval(0, 0, r, r, wrap);
    oval(0, 0, r * 0.84, r * 0.84, "#f7f5ee");
    for (let k = 0; k < 9; k++) oval(Math.cos(k * 0.7) * r * 0.64, Math.sin(k * 0.7) * r * 0.64, r * 0.08, r * 0.05, "#d8d4c6");
    oval(0, 0, r * 0.42, r * 0.42, core);
    oval(-r * 0.12, -r * 0.12, r * 0.14, r * 0.14, "#ffffff70");
  }

  /** One ingredient around the origin. */
  function food(kind: number, r: number) {
    if (kind === 0) nigiri(r, "#ff8a5c", "#ffd0b5");
    else if (kind === 1) maki(r, "#1d3b33", "#ff7a59");
    else if (kind === 2) {
      nigiri(r, "#ffd84d", "#f2b632");
      box(-r * 0.2, -r * 0.62, r * 0.4, r * 1.28, r * 0.06, "#1d3b33");
    } else if (kind === 3) nigiri(r, "#e8405f", "#ff8fa3");
    else if (kind === 4) {
      oval(0, 0, r * 0.82, r, "#3c7d3a");
      oval(0, 0, r * 0.7, r * 0.88, "#c9ec8a");
      oval(0, r * 0.22, r * 0.36, r * 0.38, "#8a5a3b");
      oval(-r * 0.1, r * 0.1, r * 0.1, r * 0.1, "#ffffff60");
    } else if (kind === 5) {
      // Shrimp: a fat arc with stripes and a tail.
      c.lineCap = "round";
      c.strokeStyle = "#ff9d85";
      c.lineWidth = r * 0.58;
      c.beginPath();
      c.arc(0, r * 0.15, r * 0.62, Math.PI * 0.95, TAU);
      c.stroke();
      c.strokeStyle = "#ffe0d6";
      c.lineWidth = r * 0.12;
      for (let k = 1; k < 5; k++) {
        const a = Math.PI * (1 + k * 0.19);
        c.beginPath();
        c.moveTo(Math.cos(a) * r * 0.4, r * 0.15 + Math.sin(a) * r * 0.4);
        c.lineTo(Math.cos(a) * r * 0.86, r * 0.15 + Math.sin(a) * r * 0.86);
        c.stroke();
      }
      oval(r * 0.5, r * 0.6, r * 0.16, r * 0.32, "#ff5f4d");
      oval(r * 0.8, r * 0.55, r * 0.16, r * 0.3, "#ff5f4d");
      oval(-r * 0.62, -r * 0.05, r * 0.07, r * 0.07, "#141729");
    } else if (kind === GOLD) {
      oval(0, 0, r * 1.18, r * 1.18, "#ffd24a40");
      maki(r, "#d99a1c", "#ffd24a");
    } else {
      c.beginPath();
      for (let k = 0; k < 32; k++) {
        const a = k / 32 * TAU, q = k % 2 ? r * 0.92 : r * 1.28;
        c.lineTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      c.closePath();
      c.fillStyle = "#7a3fd0";
      c.fill();
      oval(0, 0, r, r, "#a463ff");
      oval(0, r * 0.35, r * 0.72, r * 0.55, "#eadcff");
      for (const k of [-1, 1]) {
        oval(k * r * 0.42, -r * 0.22, r * 0.25, r * 0.25, "#fff");
        oval(k * r * 0.36, -r * 0.2, r * 0.12, r * 0.12, "#141729");
        c.strokeStyle = "#4a1f8f";
        c.lineWidth = r * 0.13;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(k * r * 0.72, -r * 0.62);
        c.lineTo(k * r * 0.24, -r * 0.46);
        c.stroke();
      }
      oval(0, r * 0.28, r * 0.17, r * 0.13, "#4a1f8f");
    }
  }

  function draw() {
    backdrop(c, W, H, age, theme);
    c.save();
    fx.camera(c, W / 2, H / 2);
    const plank = H / 7;
    for (let i = 0; i < 7; i++) {
      c.fillStyle = i % 2 ? "#0c0f2999" : "#1a1f4599";
      c.fillRect(-20, i * plank, W + 40, plank - 2);
      c.fillStyle = "#ffffff08";
      c.fillRect(W * ((i * 0.37) % 0.6), (i + 0.35) * plank, W * 0.45, 2);
      c.fillRect(W * ((i * 0.53) % 0.7), (i + 0.7) * plank, W * 0.3, 2);
    }
    for (const it of halves) {
      c.save();
      c.translate(it.x, it.y);
      // Keep the half on its own side of the cut, then draw the whole item inside it.
      c.rotate(it.cut + it.a);
      c.beginPath();
      c.rect(-R * 2, it.side > 0 ? 0 : -R * 2, R * 4, R * 2);
      c.clip();
      c.rotate(-it.cut);
      food(it.kind, R);
      c.restore();
    }
    for (const it of items) {
      c.save();
      c.translate(it.x, it.y);
      // Pufferfish only wobble, so their face stays readable.
      c.rotate(it.kind === PUFFER ? Math.sin(it.a * 2) * 0.3 : it.a);
      food(it.kind, R);
      c.restore();
    }
    if (tuna) {
      c.save();
      c.translate(tuna.x, tuna.y);
      c.rotate(Math.sin(age * 5) * 0.08 + tuna.wobble * 0.14 * (tuna.hits % 2 ? 1 : -1));
      c.scale(1 + tuna.wobble * 0.1, 1 - tuna.wobble * 0.08);
      food(3, TUNA_R * 0.9);
      c.restore();
      bar(c, tuna.x - R * 1.6, tuna.y + TUNA_R * 1.05, R * 3.2, tuna.left / TUNA_TIME, C.gold, 5);
    }
    fx.drawWorld(c);
    c.lineCap = "round";
    for (let i = 1; i < trail.length; i++) {
      const p = trail[i - 1], q = trail[i], k = (i / trail.length) * (1 - q.t / 0.16);
      for (const [width, color] of [[R * 0.42, steel], [R * 0.18, "#ffffff"]] as const) {
        c.strokeStyle = color;
        c.lineWidth = Math.max(0.5, width * k);
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(q.x, q.y);
        c.stroke();
      }
    }
    c.restore();

    const y = hud(c, W, theme, {
      left: orders ? "Order " + Math.min(order, ORDERS) + "/" + ORDERS : sliced + " sliced",
      center: score.toLocaleString("en-US"),
      ...(frenzy ? { right: Math.ceil(timeLeft) + " s" } : { lives: { n: Math.max(0, lives), max: D.lives } }),
    });
    if (frenzy) bar(c, 20, y + 6, W - 40, timeLeft / FRENZY, timeLeft < 10 ? C.bad : theme.a, 5);
    if (orders) {
      const cell = 78, tw = ticket.length * cell + 16, x = (W - tw) / 2;
      panel(c, x, y + 6, tw, 56, { r: 14, alpha: 0.92 });
      ticket.forEach((t, i) => {
        c.save();
        c.translate(x + 8 + (i + 0.33) * cell, y + 30);
        c.globalAlpha = t.need ? 1 : 0.35;
        food(t.kind, 15);
        c.restore();
        text(c, t.need ? "×" + t.need : "✓", x + 8 + (i + 0.75) * cell, y + 30, 17, t.need ? C.ink : C.good);
      });
      bar(c, x + 12, y + 53, tw - 24, Math.max(0, patience / D.patience), patience < 7 ? C.bad : C.good, 4);
    }
    fx.drawOverlay(c, W, H);
  }

  // ---------- Loop & input ----------

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const real = Math.max(0, Math.min(0.04, (now - last) / 1000));
    last = now;
    if (isPaused()) return;
    update(fx.step(real), real);
    draw();
    if (ending > 0 && (ending -= real) <= 0) {
      cleanup();
      gameOver(message);
    }
  }

  function pointerEvent(e: PointerEvent) {
    e.preventDefault();
    if (isPaused()) {
      pointer = -1;
      return;
    }
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left) * W / box.width, y = (e.clientY - box.top) * H / box.height;
    if (e.type === "pointerdown") {
      if (pointer >= 0 || ending) return;
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
      bx = x;
      by = y;
      trail = [{ x, y, t: 0 }];
    } else if (e.pointerId === pointer) {
      if (e.type !== "pointercancel") sweep(x, y);
      if (e.type !== "pointermove") pointer = -1;
    }
  }

  const KEYS: Record<string, string> = { arrowup: "up", w: "up", arrowright: "right", d: "right", arrowdown: "down", s: "down", arrowleft: "left", a: "left" };
  function keyEvent(e: KeyboardEvent) {
    const dir = KEYS[e.key.toLowerCase()];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.type === "keydown" && !isPaused()) held.add(dir);
    else held.delete(dir);
  }
  const blur = () => held.clear();

  const pointerTypes = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    for (const t of pointerTypes) canvas.removeEventListener(t, pointerEvent);
    window.removeEventListener("keydown", keyEvent);
    window.removeEventListener("keyup", keyEvent);
    window.removeEventListener("blur", blur);
  }
  for (const t of pointerTypes) canvas.addEventListener(t, pointerEvent);
  window.addEventListener("keydown", keyEvent);
  window.addEventListener("keyup", keyEvent);
  window.addEventListener("blur", blur);
  if (orders) nextOrder();
  else fx.banner("SHARPEN UP!", theme.a);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
