import type { GameMeta, StartGame } from "../types";
import { C, Combo, Fx, TAU, backdrop, block, hit, hud, powerRow, rrect, shade, text, tray, bar, type Rect } from "../kit";
import { tone } from "../sound";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "Watch the pattern, repeat it. Some rounds run backwards." },
    { id: "reverse", name: "Reverse", desc: "Every round, repeat the pattern backwards." },
    { id: "speed", name: "Speed", desc: "The pattern plays fast. Keep up." },
  ],
  howTo: ["Watch the pads light up in order.", "Tap them back in the same order.", "Answer before the bar runs out for a speed bonus."],
  keys: ["Arrows press the 4 pads", "1-4 use power cards", "Click a pad to press it"],
};

/** Each pad has its own note, so a pattern is also a tune. */
const NOTES = [659, 523, 392, 330];

const DIFF = {
  easy: { lives: 3, tempo: 1.6, rewardEvery: 1, revFrom: 12 },
  normal: { lives: 2, tempo: 1.28, rewardEvery: 2, revFrom: 10 },
  hard: { lives: 1, tempo: 1.16, rewardEvery: 4, revFrom: 8 },
};

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const colors = skin === 1 ? ["#7ec8ea", "#f2f7ff", "#5b7fa3", "#c6b6ff"] : skin === 2 ? ["#fff4c2", "#ffbf3a", "#c98414", "#ffe08a"] : [C.bad, C.good, C.warn, "#78aaff"];
  let glitter = 0;
  const symbols = ["▲", "●", "■", "◆"];
  const arrows = ["↑", "→", "←", "↓"];
  const scale = Math.min(w / 360, h / 540);
  const left = (w - 360 * scale) / 2, top = (h - 540 * scale) / 2;
  const x = (i: number) => 98 + i % 2 * 164;
  const y = (i: number) => i < 2 ? 200 : 364;
  const sequence: number[] = [], light = [0, 0, 0, 0];
  const fx = new Fx();
  const combo = new Combo(99, 1e9, 6);
  const powers = ["Replay", "Skip", "Slow", "Extra life"], glyphs = ["↻", "»", "◷", "♥"];
  const hues = [C.info, C.good, C.warn, C.pink];
  const stock = [0, 0, 0, 0], rings = [0, 0, 0, 0];
  let slow = false, replay = false, lives = D.lives, maxLives = D.lives;
  let impact = 0, saving = 0, instant = -1, notify = 0;
  let phase: "watch" | "repeat" | "clear" | "lost" = "watch";
  let score = 0, index = 0, wait = 0, time = 0, duration = 0, bonus = 0;
  let frame = 0, last = performance.now(), reverse = false, expected = -1;
  /** Seconds left to earn the speed bonus this round. */
  let quick = 0;
  const quickTime = () => 1 + sequence.length * .62;
  let trayRects: Rect[] = [], lastHaptic = 0;
  const buzz = (k: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(k);
  };
  function flash(i: number, count: number, seconds: number) {
    light[i] = seconds;
    rings[i] = .44;
    if (count < 30) tone(NOTES[i], Math.max(.2, seconds), .2);
    if (count) fx.burst(x(i), y(i), colors[i], count, count > 12 ? 260 : 150);
  }

  function announce(i: number, str: string) {
    notify = .86;
    fx.banner(str.toUpperCase(), hues[i]);
    fx.burst(51 + i * 86, 502, hues[i], 16);
  }

  function use(i: number) {
    if (i < 0 || i > 3 || !stock[i] || phase !== "repeat" || saving > 0 || (i === 3 && lives >= 5) || (i === 2 && slow)) return;
    stock[i]--;
    instant = i;
    announce(i, powers[i] + "!");
    if (i === 0) next(true);
    if (i === 1) press(sequence[reverse ? sequence.length - 1 - index : index]);
    if (i === 2) slow = true;
    if (i === 3) {
      lives++;
      maxLives = Math.max(maxLives, lives);
    }
  }

  function next(again = false) {
    phase = "watch";
    replay = again;
    if (!again) sequence.push(Math.floor(random() * 4));
    light.fill(0);
    reverse = mode === "reverse" || (mode === "classic" && sequence.length > D.revFrom && sequence.length % 3 === 0);
    if (reverse && !again && mode !== "reverse") fx.banner("REVERSE!", C.warn, "Repeat it backwards");
    index = 0;
    if (!again) quick = 0;
    wait = reverse ? 1.25 : .52;
    const base = mode === "speed" ? Math.max(.12, .27 - sequence.length * .007) : Math.max(.23, .51 - sequence.length * .014);
    duration = base * D.tempo * (slow ? 1.85 : 1);
  }

  function press(i: number) {
    if (phase !== "repeat" || i < 0 || saving > 0) return;
    expected = sequence[reverse ? sequence.length - 1 - index : index];
    flash(i, 10, .19);
    if (i !== expected) {
      tone(110, .4, .2, "sawtooth");
      fx.hitStop(.06);
      fx.shake(8);
      buzz(lives > 1 ? "hit" : "big");
      if (--lives > 0) {
        saving = .56;
        fx.flash(C.bad);
        fx.banner("SAVED!", hues[3], "Try again");
        return;
      }
      phase = "lost";
      wait = .92;
      fx.impact(x(i), y(i), C.bad, 1.4);
      fx.slowMo(.4);
      fx.flash(C.bad);
      return;
    }
    buzz("tap");
    if (++index === sequence.length) {
      phase = "clear";
      combo.hit();
      const streak = combo.count;
      impact = .48;
      fx.hitStop(.05);
      if (streak % 5 === 0) {
        combo.fever = 6;
        fx.banner("FEVER!", C.gold);
      }
      bonus = 10 * (1 + Math.min(4, Math.floor(streak / 5))) * (reverse ? 2 : 1) * (combo.fever > 0 ? 2 : 1);
      const swift = quick > 0;
      if (swift) bonus = Math.round(bonus * 1.5);
      score += bonus;
      setScore(score);
      wait = streak % 5 === 0 || streak % 2 === 0 ? 1.1 : .76;
      fx.popup(180, 150, (swift ? "QUICK! " : "") + "+" + bonus + (streak % 5 === 0 ? "  " + streak + " IN A ROW!" : ""), combo.fever > 0 ? C.gold : C.good, true);
      if (streak % D.rewardEvery === 0) {
        const reward = (streak / D.rewardEvery - 1) % 4;
        stock[reward]++;
        announce(reward, "+" + powers[reward] + "!");
      }
      fx.burst(180, 280, combo.fever > 0 ? C.gold : "#fff9b4", 36, 260);
      if (streak % 5 === 0) buzz("big");
      if (streak % 5 === 0) for (let j = 0; j < 4; j++) flash(j, 32, .4);
    }
  }

  function draw() {
    const streak = combo.count;
    backdrop(c, w, h, time, theme, { level: sequence.length, pulse: combo.fever > 0 ? 1 : 0 });
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    c.save();
    fx.camera(c, 180, 270);
    if (combo.fever > 0) {
      c.fillStyle = "#ffc94d1a";
      c.fillRect(0, 0, 360, 540);
    }
    if (streak >= 3 || (slow && phase === "watch")) {
      c.save();
      c.globalCompositeOperation = "lighter";
      c.lineWidth = 2;
      c.strokeStyle = slow && phase === "watch" ? hues[2] : "#ff9448";
      rrect(c, 14, 116, 332, 332, 34);
      c.stroke();
      if (streak >= 3) {
        for (let j = 0; j < 34; j++) {
          const xx = j * 10 + 15, rise = 3 + (combo.fever > 0 ? 18 : 10) * (.5 + .5 * Math.sin(time * 9 + j * 13));
          c.fillStyle = j % 2 ? "#ff764d94" : "#ffce5666";
          c.beginPath();
          c.moveTo(xx, 117); c.lineTo(xx + 4, 117 - rise); c.lineTo(xx + 9, 117);
          c.fill();
        }
      }
      c.restore();
    }
    const title = phase === "watch" ? replay ? "REPLAY" : slow ? "WATCH SLOWLY" : "WATCH" : phase === "repeat" ? reverse ? "BACKWARDS!" : "YOUR TURN" :
      phase === "lost" ? "MISSED IT" : streak % 5 ? "IN SYNC!" : streak + " IN A ROW!";
    c.save();
    c.translate(180, 100);
    c.rotate(-Math.max(0, impact) * .12);
    text(c, title, 0, 0, 22 + Math.max(0, impact) * 10, phase === "lost" ? colors[0] : combo.fever > 0 ? C.warn : C.ink);
    c.restore();

    for (let i = 0; i < 4; i++) {
      const color = colors[i];
      const hint = phase === "lost" && wait < .65 && expected === i;
      const glow = hint ? .82 : Math.min(1, light[i] * 9);
      const p = Math.max(0, 1 - light[i] / (phase === "watch" ? duration : .2));
      c.save();
      c.translate(x(i), y(i));
      const s = 1 - .055 * Math.sin(Math.PI * p);
      c.scale(s, s);
      block(c, -76, -76, 152, 152, shade(color, skin ? -.3 : -.5), { r: 30, lip: 11, gloss: .2 });
      if (glow) {
        c.globalAlpha = glow;
        block(c, -76, -76, 152, 152, color, { r: 30, lip: 11 });
        rrect(c, -76, -76, 152, 141, 30);
        c.strokeStyle = "#fff";
        c.lineWidth = 4;
        c.stroke();
        c.globalAlpha = 1;
        c.save();
        c.clip();
        c.beginPath();
        c.arc(0, 0, 15 + p * 95, 0, TAU);
        c.strokeStyle = "#ffffff88";
        c.stroke();
        c.restore();
      }
      const ink = glow > .45 ? C.night : shade(color, .2);
      text(c, symbols[i], 0, -8, 55, ink);
      text(c, arrows[i], 0, 44, 18, ink);
      if (rings[i] > 0) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = rings[i] * 1.65;
        c.strokeStyle = color;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(0, 0, 102 - rings[i] * 145, 0, TAU);
        c.stroke();
      }
      c.restore();
    }
    if (phase === "lost") text(c, "NEXT WAS " + symbols[expected], 180, 452, 18, colors[expected]);
    else {
      text(c, reverse ? "REVERSE  ·  REPEAT BACKWARDS" : "REPEAT IN ORDER", 180, 450, 14, reverse ? colors[2] : C.muted);
      const step = Math.min(16, 260 / sequence.length);
      for (let i = 0; i < sequence.length; i++) {
        c.fillStyle = i < index ? reverse ? colors[2] : colors[1] : C.slate;
        c.beginPath();
        c.arc(180 + (i - (sequence.length - 1) / 2) * step, 466, Math.min(4, step * .36), 0, TAU);
        c.fill();
      }
    }
    if (phase === "repeat" && quick > 0) bar(c, 110, 114, 140, quick / quickTime(), C.gold);
    fx.drawWorld(c);
    c.restore();

    const pr: { icon: string; color: string; frac: number }[] = [];
    if (replay) pr.push({ icon: glyphs[0], color: hues[0], frac: phase === "watch" ? (sequence.length - index + Math.max(0, Math.min(1, wait / (duration + .14)))) / sequence.length : 1 });
    if (instant === 1 && notify > 0) pr.push({ icon: glyphs[1], color: hues[1], frac: notify / .86 });
    if (slow) pr.push({ icon: glyphs[2], color: hues[2], frac: phase === "watch" ? (sequence.length - index + Math.max(0, Math.min(1, wait / (duration + .14)))) / sequence.length : 1 });
    if (combo.fever > 0) pr.push({ icon: "x2", color: C.gold, frac: combo.fever / 6 });
    hud(c, 360, theme, { left: "Level " + sequence.length, center: "Streak " + streak, lives: { n: lives, max: maxLives } }, 8 - top / scale);
    if (pr.length) powerRow(c, 180, 68, pr);
    trayRects = tray(c, 360, 478, theme, powers.map((name, j) => ({
      icon: glyphs[j],
      label: name,
      count: stock[j],
      color: hues[j],
      active: j === 2 ? slow : j === 0 ? replay : false,
      disabled: !stock[j] || phase !== "repeat",
    })));
    c.restore();
    c.save();
    c.scale(scale, scale);
    fx.drawOverlay(c, w / scale, h / scale);
    c.restore();
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const elapsed = Math.min(.05, (now - last) / 1000);
    last = now;
    const dt = fx.step(elapsed);
    if (skin === 2) {
      glitter += dt;
      if (glitter > 0.3) {
        glitter = 0;
        const i = Math.floor(Math.random() * 4);
        fx.burst(x(i), y(i), "#fff4c2", 2, 30);
      }
    }
    notify -= dt; saving -= dt; impact -= dt;
    combo.tick(dt);
    time += dt;
    wait -= dt;
    for (let i = 0; i < 4; i++) {
      light[i] = Math.max(0, light[i] - dt);
      rings[i] -= dt;
    }
    if (phase === "repeat") quick -= dt;
    if (wait <= 0) {
      if (phase === "lost") {
        cleanup();
        gameOver("Reached level " + sequence.length);
        return;
      }
      if (phase === "clear") next();
      else if (phase === "watch") {
        if (index < sequence.length) {
          flash(sequence[index++], 0, duration);
          wait = duration + (mode === "speed" ? .06 : .14);
        } else {
          phase = "repeat";
          if (!replay) quick = quickTime();
          slow = replay = false;
          index = 0;
        }
      }
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || isPaused()) return;
    const lx = (e.offsetX - left) / scale, ly = (e.offsetY - top) / scale;
    if (ly >= 470) {
      trayRects.forEach((r, i) => { if (hit(r, lx, ly)) use(i); });
      return;
    }
    const col = (lx - 16) / 164;
    const row = (ly - 118) / 164;
    press(col >= 0 && row >= 0 && col < 2 && row < 2 ? Math.floor(col) + 2 * Math.floor(row) : -1);
  }
  function key(e: KeyboardEvent) {
    if (isPaused()) return;
    if (!e.repeat && /^[1-4]$/.test(e.key)) use(Number(e.key) - 1);
    const i = ["ArrowUp", "ArrowRight", "ArrowLeft", "ArrowDown"].indexOf(e.key);
    if (i < 0 && e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) press(i);
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  next();
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
