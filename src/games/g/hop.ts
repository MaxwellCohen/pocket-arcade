import type { GameMeta, StartGame } from "../types";
import { C, Fx, backdrop, ball, block, coin, hud, powerOrb, powerRow, text } from "../kit";
import { tilt } from "../tilt";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Climb as high as you can. One miss and you fall." },
    { id: "hardcore", name: "Hardcore", desc: "No power-ups, more crumbling ledges, double score." },
    { id: "race", name: "Rocket Race", desc: "Reach 2000 m as fast as you can." },
  ],
  howTo: ["Tilt your phone, or hold the left or right side of the screen, to steer.", "Land on ledges to keep bouncing higher.", "Stomp bats from above for a huge bounce; pink ledges crumble."],
  keys: ["← → to steer", "Hold click on left/right side"],
};

// pow: platforms between power-ups; wide: ledge width offset; gap: extra
// vertical spacing; hazard scales moving/cracked ledge odds.
const DIFF = {
  easy: { pow: 9, wide: 18, gap: -10, hazard: .45 },
  normal: { pow: 17, wide: -6, gap: 14, hazard: 1.25 },
  hard: { pow: 24, wide: -14, gap: 12, hazard: 1.65 },
};

const start: StartGame = ({ ctx, canvas, w, h, theme, mode, difficulty: diff, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[diff];
  const hardcore = mode === "hardcore";
  const race = mode === "race";
  const mul = hardcore ? 2 : 1;
  const scale = Math.min(w / 360, h / 480);
  const height = Math.min(780, h / scale);
  const left = (w - 360 * scale) / 2, top = (h - height * scale) / 2;
  // the whole canvas in game units: the sky fills it, past the 360-wide stage
  const sx = -left / scale, sy = -top / scale, sw = w / scale, sh = h / scale;
  const mid = height / 2;
  canvas.style.touchAction = "none";
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(scale, scale);

  const fx = new Fx();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  let frame = 0, last = performance.now(), time = 0, spark = -1;
  const rand = random;
  const tau = Math.PI * 2;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pulse = 0, fever = 0, ready = 1.1, raceTime = 0, won = false;

  function box(x: number, y: number, width: number, height: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }

  function dot(x: number, y: number, r: number, color: string | CanvasGradient) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }

  const accent = theme.a;
  const skies = ["#244a70", "#493880", "#813e6f", "#195665"].map(color => {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, "#0d0f20");
    g.addColorStop(.5, "#192144");
    g.addColorStop(1, color);
    return g;
  });
  const boosts = {
    hat: ["Propeller hat", "✤", "#ff93e2", 3.4],
    rocket: ["Rocket", "»", "#ff815c", 2.4],
    shoes: ["Spring shoes", "↟", "#b5ff67", 6],
    shield: ["Shield bubble", "◈", "#67ddff", 1],
    magnet: ["Coin magnet", "∪", "#ce97ff", 8],
    jet: ["Jetpack", "⚡", "#ffe67e", 1.28],
    fever: ["Fever", "×2", "#ffda57", 5]
  } as const;
  type Boost = keyof typeof boosts;
  const types = Object.keys(boosts) as Boost[];
  const active = Object.fromEntries(types.map(k => [k, 0])) as Record<Boost, number>;
  function power(k: Boost, px: number, py: number) {
    const [name, , color, duration] = boosts[k];
    active[k] = duration;
    if (k === "fever") fever = duration;
    fx.pickup(px, py, name, color);
    buzz("tap");
    if (k === "fever") fx.impact(px, py, color, 1);
    pulse = 1;
  }

  function meters() {
    const items = [];
    for (const k of types) {
      if (!active[k]) continue;
      const [, icon, color, duration] = boosts[k];
      items.push({ icon, color, frac: active[k] / duration });
    }
    if (items.length) powerRow(ctx, 180, 71, items);
  }

  type Kind = "normal" | "moving" | "spring" | "cracked";
  type Platform = { x: number; y: number; width: number; phase: number; kind: Kind;
    pickup?: Boost; coin?: boolean; broken: boolean; bounce: number };
  const platforms: Platform[] = [{ x: 180, y: 0, width: 120, phase: 0,
    kind: "normal", broken: false, bounce: 0 }];
  let x = 180, y = 0, vy = 620, camera = 0, best = 0, bonus = 0, combo = 0;
  /** Bats hover between ledges. Falling onto one bounces you; anything else is harmless. */
  const bats: { x: number; y: number; phase: number }[] = [];
  /** Bats stomped since the last ledge. */
  let stomps = 0;
  const batX = (b: { x: number; phase: number }) => b.x + 34 * Math.sin(time * 1.6 + b.phase);
  let squash = 0, highestLanding = 0, count = 0, chain = 0, nextPower = 2 * D.pow / 17, powerIndex = Math.floor(rand() * 5);
  const trail = Array.from({ length: 5 }, () => ({ x: 0, y: 0, life: 0 }));
  let exhaust = 0, tail = 0;
  const wrap = (n: number) => (n + 360) % 360;
  const screenY = (altitude: number) => height - 65 + camera - altitude;
  const platformX = (p: Platform) =>
    p.x + (p.kind === "moving" ? 26 * Math.sin(time * 1.9 + p.phase) : 0);

  function background() {
    const stage = Math.floor(best / 1000);
    ctx.translate(sx, sy);
    backdrop(ctx, sw, sh, time, theme, { level: stage, pulse, stars: false });
    ctx.translate(-sx, -sy);
    ctx.globalAlpha = .25;
    ctx.fillStyle = skies[stage % skies.length];
    ctx.fillRect(sx, sy, sw, sh);
    ctx.globalAlpha = (best / 1000 - stage) * .25;
    ctx.fillStyle = skies[(stage + 1) % skies.length];
    ctx.fillRect(sx, sy, sw, sh);
    ctx.globalAlpha = 1;
    if (fever) {
      ctx.fillStyle = "#ff568e24";
      ctx.fillRect(sx, sy, sw, sh);
    }
    for (let i = 0; i < 68; i++) {
      const layer = 1 + i % 3;
      const py = (73 * i + camera * layer * .12 + time * layer * 1.5) % sh + sy;
      const px = (i * 137) % sw + sx;
      if (!reduced && (stage || active.rocket || active.jet)) {
        box(px, py, 1, layer * (active.rocket ? 14 : 2 + Math.min(5, stage)), .5, "#a2e8ff40");
      }
      dot(px, py, .6 * layer, layer === 3 ? "#c0efff99" : "#869aff80");
    }
  }

  let ending = "", delay = 0, score = 0, wave = 1;

  function finish(message: string, x: number, y: number) {
    ending = message;
    buzz("big");
    delay = .85;
    fx.danger = 0;
    if (won) {
      fx.impact(x, y, C.gold, 1.4);
      fx.banner("2000 M!", C.gold);
    } else {
      fx.impact(x, y, C.bad, 1.4);
      fx.flash(C.bad);
    }
    fx.burst(x, y, accent, 36);
  }

  let wasPaused = false;
  function tick(now: number) {
    if (isPaused()) {
      wasPaused = true;
      last = now;
      frame = requestAnimationFrame(tick);
      return;
    }
    if (wasPaused) {
      wasPaused = false;
      motion.recenter();
    }
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    last = now;
    const dt = fx.step(real);
    pulse = Math.max(0, pulse - dt * 2);
    fever = Math.max(0, fever - dt);
    time += dt;
    if (ready > 0) {
      const before = ready;
      ready -= real;
      if (before > .55 && ready <= .55) fx.banner("GO!", C.good);
    } else if (!ending) {
      for (const k of types) if (k !== "shield") active[k] = Math.max(0, active[k] - dt);
      update(dt);
      fx.danger = vy < 0 && screenY(y) > height - 110 ? 1 : 0;
    }
    background();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sy, 360, sh);
    ctx.clip();
    fx.camera(ctx, 180, mid);
    draw();
    fx.drawWorld(ctx);
    ctx.restore();
    hud(ctx, 360, theme, {
      left: race ? raceTime.toFixed(1) + "s" : "Level " + wave,
      center: best + " m",
      right: active.jet ? "Jet!" : "×" + Math.max(1, combo),
    });
    meters();
    ctx.translate(sx, sy);
    fx.drawOverlay(ctx, sw, sh);
    ctx.translate(-sx, -sy);
    if (ending && (delay -= real) <= 0) {
      gameOver(ending);
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  function generate() {
    let p = platforms[platforms.length - 1];
    while (screenY(p.y) > -120) {
      const level = Math.min(1, Math.floor(p.y / 1000) / 5);
      const offset = 57 + rand() * 48;
      const sign = p.x < 140 ? 1 : p.x > 220 ? -1 : rand() < .5 ? -1 : 1;
      const roll = rand();
      count++;
      const hasJet = !hardcore && count % 15 === 10;
      let pickup: Boost | undefined = hasJet ? "jet" : undefined;
      if (!hardcore && !hasJet && count >= nextPower) {
        pickup = types[powerIndex++ % 5];
        nextPower = count + D.pow;
      }
      const crack = (.16 + level * .13) * D.hazard + (hardcore ? .12 : 0);
      const kind = pickup || count < 3 ? "normal" : count % 8 === 4 ? "spring"
        : roll < (.22 + level * .2) * D.hazard && p.kind !== "moving" ? "moving"
        : roll > 1 - crack && p.kind !== "cracked" ? "cracked" : "normal";
      p = { x: Math.max(70, Math.min(290, p.x + sign * offset)),
        y: p.y + 82 + rand() * 23 + level * 18 + D.gap, width: 96 - level * 30 + D.wide,
        phase: rand() * tau, kind, pickup, coin: !pickup && count % 3 !== 0, broken: false, bounce: 0 };
      platforms.push(p);
      if (count % 5 === 3) bats.push({ x: p.x < 180 ? 265 : 95, y: p.y + 46, phase: rand() * tau });
    }
  }

  function land(p: Platform) {
    const spring = p.kind === "spring";
    const px = platformX(p), py = screenY(p.y);
    stomps = 0;
    y = p.y;
    vy = spring ? 982 : active.shoes ? 815 : 620;
    fx.burst(px, py, "#daf6ff", 5, 90);
    squash = p.bounce = 1;
    if (p.y > highestLanding) {
      highestLanding = p.y;
      combo = Math.min(5, combo + 1);
      if (++chain % 6 === 0 && !hardcore) power("fever", px, py);
      const reward = combo * (fever ? 10 : 5);
      bonus += reward;
      pulse = 1;
      fx.popup(px, py - 40, "+" + reward * mul, accent);
    } else chain = combo = 0;
    if (spring) {
      fx.impact(px, py, C.gold, .5);
      buzz("tap");
      fx.popup(px, py - 67, "BOOST!", C.gold, true);
    }
    if (p.kind === "cracked") {
      p.broken = true;
      buzz("hit");
      fx.shake(4);
    }
    fx.burst(px, py, spring ? C.gold : p.broken ? C.bad : accent, spring || p.broken ? 24 : 10);
  }

  function update(dt: number) {
    squash = Math.max(0, squash - dt * 5);
    x = wrap(x + heading() * dt * 300);
    const previous = y;
    for (const t of trail) t.life -= dt;
    if (active.rocket || active.jet || active.hat) {
      vy = active.rocket ? 805 : active.jet ? 560 : 220;
      y += vy * dt;
      if (vy > 500 && (exhaust -= dt) <= 0) {
        exhaust = .045;
        const t = trail[tail++ % trail.length];
        t.x = x;
        t.y = y;
        t.life = .2;
        fx.burst(x, screenY(y), "#ffb547", 3, 80);
        fx.burst(x, screenY(y), "#fff4e2", 2, 50);
      }
    } else {
      y += vy * dt - 650 * dt * dt;
      vy -= 1300 * dt;
    }
    for (let i = platforms.length - 1; i >= 0; i--) {
      const p = platforms[i];
      p.bounce = Math.max(0, p.bounce - dt * 5);
      if (p.broken) continue;
      const dx = Math.abs(x - platformX(p)), distance = Math.min(dx, 360 - dx);
      const dy = Math.abs(y - p.y - 15);
      if (p.coin && Math.hypot(distance, dy) < (active.magnet ? 190 : 31)) {
        p.coin = false;
        const value = fever ? 50 : 25;
        bonus += value;
        const px = platformX(p), py = screenY(p.y) - 32;
        fx.burst(px, py, C.gold, 8);
        fx.popup(px, py, "+" + value * mul, C.gold);
        buzz("tap");
      }
      if (p.pickup && distance < 36 && dy < 31) {
        power(p.pickup, x, screenY(y));
        if (p.pickup === "jet" || p.pickup === "rocket" || p.pickup === "hat") vy = 420;
        p.pickup = undefined;
      }
      if (vy < 0 && previous >= p.y && y <= p.y && distance <= p.width / 2 + 12) {
        land(p);
        break;
      }
    }
    if (vy < 0) for (let i = bats.length - 1; i >= 0; i--) {
      const b = bats[i], dx = Math.abs(x - batX(b));
      if (Math.min(dx, 360 - dx) > 32 || previous < b.y - 4 || y > b.y + 14) continue;
      bats.splice(i, 1);
      const reward = 20 * ++stomps * (fever ? 2 : 1), py = screenY(b.y);
      vy = 860;
      squash = 1;
      bonus += reward;
      fx.impact(batX(b), py, C.violet, .7);
      fx.popup(x, py - 30, (stomps > 1 ? "STOMP x" + stomps : "STOMP!") + " +" + reward * mul, "#e6ccff", true);
      buzz("hit");
      break;
    }
    if (fever) bonus += Math.max(0, Math.floor(y) - best);
    best = Math.max(best, Math.floor(y));
    if (race) raceTime += dt;
    if (score !== (best + bonus) * mul) setScore(score = (best + bonus) * mul);
    if (best >= wave * 1000) {
      wave++;
      fx.banner((wave - 1) * 1000 + " M!", accent);
      fx.burst(180, 95, accent, 24);
      fx.flash(accent);
    }
    if (race && best >= 2000 && !ending) {
      won = true;
      bonus += Math.max(0, Math.round((120 - raceTime) * 10));
      setScore(score = (best + bonus) * mul);
      return finish("2000 m in " + raceTime.toFixed(1) + "s", x, screenY(y));
    }
    camera = Math.max(camera, y - height * .5 + 65);
    while (platforms.length > 1 && screenY(platforms[0].y) > height + 10) platforms.shift();
    while (bats.length && screenY(bats[0].y) > height + 30) bats.shift();
    generate();
    if (active.shield && screenY(y) > height - 15 && vy < 0) {
      active.shield = 0;
      vy = Math.sqrt(2600 * (height * .5 + 65));
      fx.impact(x, height - 22, boosts.shield[2], 1);
      fx.pickup(x, height - 22, "Saved", boosts.shield[2]);
      buzz("hit");
    } else if (screenY(y) > height + 16) finish("Missed the landing!", x, height - 28);
  }

  function ledge(p: Platform) {
    if (p.broken) return;
    const px = platformX(p), py = screenY(p.y) + 6 * Math.sin(p.bounce * Math.PI);
    const color = p.kind === "cracked" ? "#ff7795" : p.kind === "moving" ? "#ab98ff"
      : p.kind === "spring" ? "#ffd15f" : accent;
    block(ctx, px - p.width / 2, py, p.width, 15, color, { r: 7, lip: 4 });
    if (p.kind === "moving") text(ctx, "↔", px, py + 5, 16, "#282249");
    if (p.kind === "cracked") text(ctx, "╱╲╱", px, py + 5, 11, "#652448");
    if (p.kind === "spring") {
      block(ctx, px - 16, py - 9, 32, 11, "#ff9941", { r: 4 });
      text(ctx, "⌃⌃", px, py - 1, 14, "#542b3b");
    }
    const itemY = py - 34 + Math.sin(time * 4) * 4;
    if (p.pickup) {
      const [, icon, color] = boosts[p.pickup];
      powerOrb(ctx, px, itemY, 16, icon, color, time);
    } else if (p.coin) {
      coin(ctx, px, itemY, 9, time + px * .01);
    }
  }

  function frog(px: number, py: number, size: number) {
    ctx.save();
    ctx.translate(px, py);
    const bend = Math.sin(squash * Math.PI);
    ctx.scale(size * (1 + bend * .2), size * (1 - bend * .25));
    if (active.shield || active.magnet) {
      ctx.beginPath();
      ctx.arc(0, -18, active.shield ? 32 : 52 + Math.sin(time * 7) * 5, 0, tau);
      ctx.strokeStyle = active.shield ? boosts.shield[2] : boosts.magnet[2];
      ctx.lineWidth = 2;
      ctx.stroke();
      if (active.shield) dot(0, -18, 31, "#53eaff30");
      if (active.magnet) text(ctx, "∪", 20, -35, 16, boosts.magnet[2]);
    }
    if (active.hat) {
      box(-10, -41, 20, 8, 4, boosts.hat[2]);
      box(-2, -49, 4, 10, 2, "#efeaff");
      const blade = 4 + 22 * Math.abs(Math.sin(time * 27));
      box(-blade, -50, 2 * blade, 4, 2, boosts.hat[2]);
    }
    if (active.jet || active.rocket) {
      if (active.rocket) {
        box(-9, -6, 18, 34 + 6 * Math.sin(time * 33), 9, "#ff713d");
        box(-5, -6, 10, 24, 5, "#fff5a1");
      }
      box(-24, -26, 48, 23, 8, "#f89c51");
      dot(-19, 0, 6, "#ffe169");
      dot(19, 0, 6, "#ffe169");
    }
    const hide = skin === 1 ? "#e4eef8" : skin === 2 ? "#f0c14a" : "#76ed93";
    const tum = skin === 1 ? "#f7fbff" : skin === 2 ? "#fff3c4" : "#d9ffa8";
    const feet = active.shoes ? boosts.shoes[2] : skin === 1 ? "#b7c8dc" : skin === 2 ? "#c98420" : "#51d6a4";
    block(ctx, -18, -29, 36, 28, hide, { r: 13, gloss: .25 });
    box(-12, -14, 24, 12, 6, tum);
    if (skin) box(-8, -24, 7, 4, 2, "#ffffff88");
    for (let side = -1; side <= 1; side += 2) {
      ball(ctx, side * 10, -28, 9, hide);
      dot(side * 10, -28, 6, "#fff");
      dot(side * 10 + heading() * 2, -28, 3.5, "#131b39");
      dot(side * 12, -18, 2.5, "#ff98a1");
      box(side * 13 - 7, -6, 14, 7, 3, feet);
      if (active.shoes) text(ctx, "≋", side * 13, 3, 15, "#faff91");
    }
    ctx.strokeStyle = "#17354a";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -21, 5, .25, Math.PI - .25);
    ctx.stroke();
    ctx.restore();
  }

  function bat(px: number, py: number, phase: number) {
    const flap = Math.sin(time * 14 + phase);
    ctx.fillStyle = "#7a4bd0";
    for (let side = -1; side <= 1; side += 2) {
      ctx.beginPath();
      ctx.moveTo(px + side * 6, py - 3);
      ctx.lineTo(px + side * 32, py - 10 - flap * 9);
      ctx.lineTo(px + side * 25, py + 3 - flap * 4);
      ctx.lineTo(px + side * 17, py + 1);
      ctx.lineTo(px + side * 8, py + 8);
      ctx.fill();
    }
    ball(ctx, px, py, 13, C.violet);
    for (let side = -1; side <= 1; side += 2) {
      dot(px + side * 5, py - 2, 3.8, "#fff");
      dot(px + side * 5, py - 1, 1.9, "#131b39");
    }
  }

  function draw() {
    for (const b of bats) bat(batX(b), screenY(b.y) + Math.sin(time * 3 + b.phase) * 3, b.phase);
    for (const p of platforms) ledge(p);
    if (!ending || won) {
      if (!reduced) for (const t of trail) {
        if (t.life <= 0) continue;
        ctx.globalAlpha = t.life;
        frog(t.x, screenY(t.y), .88);
      }
      ctx.globalAlpha = 1;
      frog(x, screenY(y), 1);
      if (skin === 2) {
        const mark = time * 8 | 0;
        if (mark !== spark) { spark = mark; fx.burst(x, screenY(y) - 16, "#fff6c8", 3, 36); }
      }
      if (x < 25) frog(x + 360, screenY(y), 1);
      if (x > 335) frog(x - 360, screenY(y), 1);
    }
  }

  let pointer: number | null = null, direction = 0;
  const sensors = new AbortController(), motion = tilt(sensors.signal);
  /** Keys and held sides win; otherwise the phone's tilt steers. */
  function heading() {
    return direction || (motion.read()?.x ?? 0);
  }

  function steer(e: PointerEvent) {
    e.preventDefault();
    if (ending) return;
    if (isPaused() && e.type !== "pointerup" && e.type !== "pointercancel") return;
    if (e.type === "pointerdown" && pointer === null) {
      pointer = e.pointerId;
      canvas.setPointerCapture(pointer);
    }
    if (e.pointerId !== pointer) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      pointer = null;
      direction = 0;
    } else direction = e.offsetX < w / 2 ? -1 : 1;
  }

  function key(e: KeyboardEvent) {
    if (ending || !["ArrowLeft", "ArrowRight", " "].includes(e.key)) return;
    if (!isPaused()) e.preventDefault();
    else if (e.type === "keydown") return;
    if (e.key !== " ") direction = e.type === "keyup" ? 0 : e.key === "ArrowLeft" ? -1 : 1;
  }

  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  function cleanup() {
    cancelAnimationFrame(frame);
    sensors.abort();
    for (const event of events) canvas.removeEventListener(event, steer);
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    ctx.restore();
  }

  generate();
  for (const event of events) canvas.addEventListener(event, steer);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
