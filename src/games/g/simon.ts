import type { StartGame } from "../types";

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const colors = ["#ff6684", "#41efbe", "#ffcb5a", "#78aaff"];
  const symbols = ["▲", "●", "■", "◆"];
  const arrows = ["↑", "→", "←", "↓"];
  const scale = Math.min(w / 360, h / 540);
  const left = (w - 360 * scale) / 2, top = (h - 540 * scale) / 2;
  const x = (i: number) => 98 + i % 2 * 164;
  const y = (i: number) => i < 2 ? 188 : 352;
  const sequence: number[] = [], light = [0, 0, 0, 0];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const particles = Array.from({ length: 200 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "",
  }));
  let live = 0, freeze = 0;
  const powers = ["Replay", "Skip", "Slow", "Extra life"], glyphs = ["↻", "»", "◷", "♥"];
  const hues = ["#82ccff", "#63ffd4", "#ffda72", "#ff86ab"];
  const stock = [0, 0, 0, 0], rings = [0, 0, 0, 0];
  let armed = false, slow = false, replay = false, notice = "", tint = "", notify = 0;
  let fever = 0, impact = 0, saving = 0, instant = -1;
  let phase: "intro" | "watch" | "repeat" | "clear" | "lost" = "intro";
  let streak = 0, score = 0, index = 0, wait = 0, time = 0, duration = 0, bonus = 0;
  let frame = 0, last = performance.now(), reverse = false, expected = -1;
  c.translate(left, top);
  c.scale(scale, scale);
  c.textAlign = "center";
  c.textBaseline = "middle";
  const bg = c.createRadialGradient(180, 270, 30, 180, 270, 280);
  bg.addColorStop(0, "#29254d");
  bg.addColorStop(1, "#0d0f1a");
  const pads = colors.map(color => {
    const g = c.createLinearGradient(0, -75, 0, 75);
    g.addColorStop(0, color + "80");
    g.addColorStop(1, color + "26");
    return g;
  });

  function flash(i: number, count: number, seconds: number) {
    light[i] = seconds;
    rings[i] = .44;
    burst(x(i), y(i), colors[i], count);
  }

  function burst(px: number, py: number, color: string, count: number) {
    for (let n = 0; n < count && live < particles.length; n++) {
      const a = Math.random() * Math.PI * 2, speed = 80 + Math.random() * (count > 12 ? 260 : 130);
      const p = particles[live++];
      p.x = px; p.y = py; p.vx = Math.cos(a) * speed; p.vy = Math.sin(a) * speed - 50;
      p.color = color; p.life = count > 12 ? .76 : .38;
    }
  }

  function announce(i: number, text: string) {
    notice = text;
    tint = hues[i];
    notify = .86;
    burst(51 + i * 86, 502, tint, 16);
  }

  function use(i: number) {
    if (!stock[i] || phase !== "repeat" || saving > 0 || (i === 3 && armed) || (i === 2 && slow)) return;
    stock[i]--;
    instant = i;
    announce(i, powers[i] + "!");
    if (i === 0) next(true);
    if (i === 1) press(sequence[reverse ? sequence.length - 1 - index : index]);
    if (i === 2) slow = true;
    if (i === 3) armed = true;
  }

  function next(again = false) {
    phase = "watch";
    replay = again;
    if (!again) sequence.push(Math.floor(Math.random() * 4));
    light.fill(0);
    reverse = sequence.length > 8 && sequence.length % 3 === 0;
    index = 0;
    wait = reverse ? 1.25 : .52;
    duration = Math.max(.23, .51 - sequence.length * .014) * (slow ? 1.85 : 1);
  }

  function press(i: number) {
    if (phase === "intro") return next();
    if (phase !== "repeat" || i < 0 || saving > 0) return;
    expected = sequence[reverse ? sequence.length - 1 - index : index];
    flash(i, 10, .19);
    if (i !== expected) {
      freeze = .06;
      if (armed) {
        armed = false;
        saving = .56;
        announce(3, "Saved! Try again");
        return;
      }
      phase = "lost";
      wait = .92;
      return;
    }
    if (++index === sequence.length) {
      phase = "clear";
      streak++;
      impact = .48;
      freeze = .05;
      if (streak % 5 === 0) fever = 6;
      bonus = 10 * (1 + Math.min(4, Math.floor(streak / 5))) * (reverse ? 2 : 1) * (fever > 0 ? 2 : 1);
      score += bonus;
      setScore(score);
      wait = streak % 5 === 0 || streak % 2 === 0 ? 1.1 : .76;
      if (streak % 2 === 0) {
        const reward = (streak / 2 - 1) % 4;
        stock[reward]++;
        announce(reward, "+" + powers[reward] + "!");
      }
      burst(180, 270, fever > 0 ? "#ffb932" : "#fff9b4", 36);
      if (streak % 5 === 0) for (let j = 0; j < 4; j++) flash(j, 32, .4);
    }
  }

  function label(s: string, px: number, py: number, size: number, color = "#fff") {
    c.fillStyle = color;
    c.font = "800 " + size + "px system-ui";
    c.fillText(s, px, py);
  }

  function draw(dt: number) {
    c.fillStyle = bg;
    c.fillRect(-left / scale, -top / scale, w / scale, h / scale);
    c.save();
    const shake = reduced ? 0 : phase === "lost" ? Math.max(0, wait - .62) * 20 :
      phase === "clear" ? Math.max(0, wait - .88) * 11 : 0;
    c.translate(shake * Math.sin(time * 97) - shake, shake * Math.cos(time * 80) - shake * 1.5);
    c.scale(1 + shake / 180, 1 + shake / 180);
    if (fever > 0 || (!reduced && notify > .78)) {
      c.fillStyle = fever > 0 ? "#ff562522" : tint + "24";
      c.fillRect(0, 0, 360, 540);
    }
    if (streak >= 3 || armed || (slow && phase === "watch")) {
      c.save();
      c.globalCompositeOperation = "lighter";
      c.lineWidth = 2;
      c.strokeStyle = armed ? hues[3] : slow && phase === "watch" ? hues[2] : "#ff9448";
      c.beginPath();
      c.roundRect(14, 104, 332, 332, 34);
      c.stroke();
      if (streak >= 3) {
        for (let j = 0; j < 34; j++) {
          const xx = j * 10 + 15, rise = 3 + (fever > 0 ? 18 : 10) * (.5 + .5 * Math.sin(time * 9 + j * 13));
          c.fillStyle = j % 2 ? "#ff764d94" : "#ffce5666";
          c.beginPath();
          c.moveTo(xx, 105); c.lineTo(xx + 4, 105 - rise); c.lineTo(xx + 9, 105);
          c.fill();
        }
      }
      c.restore();
    }
    for (let i = 0; i < 5; i++) {
      const r = (i * 70 + time * 20) % 350;
      c.lineWidth = 1.5;
      c.strokeStyle = "#aba5ff18";
      c.beginPath();
      c.arc(180, 270, r, 0, Math.PI * 2);
      c.stroke();
    }
    if (phase === "intro") {
      label("COPYCAT PADS", 180, 46 + 4 * Math.sin(time * 2), 30);
      label("Watch the lights, then repeat", 180, 84, 15, "#b6bfec");
    } else {
      label("Level " + sequence.length, 72, 28, 17, "#ced7ff");
      label("Streak " + streak, 288, 28, 17, "#ffda72");
      if (fever > 0) {
        label("FEVER ×2", 180, 26, 14, colors[2]);
        c.fillStyle = colors[2];
        c.fillRect(141, 37, fever * 13, 3);
      }
      const title = phase === "watch" ? replay ? "Replay" : slow ? "Watch slowly" : "Watch" : phase === "repeat" ? "Your turn" :
        phase === "lost" ? "Missed it" : streak % 5 ? "In sync!" : streak + " in a row!";
      c.save();
      c.translate(180, 68);
      c.rotate(reduced ? 0 : -Math.max(0, impact) * .12);
      label(title, 0, 0, 26 + Math.max(0, impact) * 10, phase === "lost" ? colors[0] : fever > 0 ? colors[2] : "#fff");
      c.restore();
    }

    for (let i = 0; i < 4; i++) {
      const color = colors[i];
      const hint = phase === "lost" && wait < .65 && expected === i;
      const glow = hint ? .82 : Math.min(1, light[i] * 9);
      const p = Math.max(0, 1 - light[i] / (phase === "watch" ? duration : .2));
      c.save();
      c.translate(x(i), y(i));
      const s = 1 - .055 * Math.sin(Math.PI * p) + (phase === "intro" ? .013 * Math.sin(time * 3 - i) : 0);
      c.scale(s, s);
      c.beginPath();
      c.roundRect(-76, -76, 152, 152, 29);
      c.fillStyle = pads[i];
      c.fill();
      c.strokeStyle = color + "b0";
      c.lineWidth = 2;
      c.stroke();
      if (glow) {
        c.globalAlpha = glow;
        c.fillStyle = color;
        c.fill();
        c.strokeStyle = "#fff";
        c.lineWidth = 4;
        c.stroke();
        c.globalAlpha = 1;
        c.save();
        c.clip();
        c.beginPath();
        c.arc(0, 0, 15 + p * 95, 0, 2 * Math.PI);
        c.strokeStyle = "#ffffff88";
        c.stroke();
        c.restore();
      }
      const ink = glow > .45 ? "#111427" : color;
      label(symbols[i], 0, -3, 55, ink);
      label(arrows[i], 0, 51, 18, ink);
      if (rings[i] > 0) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = rings[i] * 1.65;
        c.strokeStyle = color;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(0, 0, 102 - rings[i] * 145, 0, 6.29);
        c.stroke();
      }
      c.restore();
    }
    if (phase === "intro") {
      c.globalAlpha = .82 + Math.sin(time * 4) * .18;
      label("Tap to start", 180, 481, 23);
    } else if (phase === "lost") {
      label("Next was " + symbols[expected], 180, 475, 20, colors[expected]);
    } else {
      if (phase === "clear") label("+" + bonus + (reverse ? "  ·  Reverse" : "") + (notify > 0 ? "   " + notice : ""), 180, 456, 18, notify > 0 ? tint : colors[1]);
      else if (notify > 0) label(notice, 180, 453, 17, tint);
      else label(reverse ? "REVERSE  ·  Repeat backwards" : "Repeat in order", 180, 453, 16, reverse ? colors[2] : "#bac4eb");
      const step = Math.min(16, 260 / sequence.length);
      for (let i = 0; i < sequence.length; i++) {
        c.fillStyle = i < index ? reverse ? colors[2] : colors[1] : "#3b4566";
        c.beginPath();
        c.arc(180 + (i - (sequence.length - 1) / 2) * step, 471, Math.min(4, step * .36), 0, 6.29);
        c.fill();
      }
      for (let j = 0; j < 4; j++) {
        const cx = 51 + 86 * j, hue = hues[j];
        const on = j === 3 ? armed : j === 2 ? slow : j === 0 ? replay : instant === 1 && notify > 0;
        c.globalAlpha = on || (stock[j] && phase === "repeat") ? 1 : stock[j] ? .7 : .42;
        c.fillStyle = hue + (on ? "50" : "20");
        c.strokeStyle = hue;
        c.lineWidth = on ? 2 : 1;
        c.beginPath();
        c.roundRect(cx - 40, 482, 80, 50, 12);
        c.fill(); c.stroke();
        label(glyphs[j] + (stock[j] ? " " + stock[j] : ""), cx, 496, 17, hue);
        label(powers[j], cx, 516, 13, hue);
        if (on) {
          const left = j === 1 ? notify / .86 : phase === "watch" && j < 3 ? (sequence.length - index + Math.max(0, Math.min(1, wait / (duration + .14)))) / sequence.length : 1;
          c.fillStyle = hue;
          c.fillRect(cx - 30, 527, 60 * Math.min(1, left), 3);
        }
      }
    }
    c.globalCompositeOperation = "lighter";
    for (let i = live - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += (p.vy += dt * 290) * dt;
      c.globalAlpha = Math.min(1, p.life * 4);
      c.strokeStyle = p.color;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .04, p.y - p.vy * .04);
      c.stroke();
      if ((p.life -= dt) <= 0) {
        particles[i] = particles[--live];
        particles[live] = p;
      }
    }
    c.restore();
  }

  function tick(now: number) {
    const elapsed = Math.min(.05, (now - last) / 1000);
    const dt = freeze > 0 ? 0 : elapsed * (impact > .3 && fever > 0 ? .6 : 1);
    freeze -= elapsed;
    notify -= dt; saving -= dt; impact -= dt; fever -= dt;
    last = now;
    time += dt;
    wait -= dt;
    for (let i = 0; i < 4; i++) {
      light[i] = Math.max(0, light[i] - dt);
      rings[i] -= dt;
    }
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
          wait = duration + .14;
        } else {
          phase = "repeat";
          slow = replay = false;
          index = 0;
        }
      }
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (phase !== "intro" && (e.offsetY - top) / scale >= 480) {
      use(Math.floor(((e.offsetX - left) / scale - 8) / 86));
      return;
    }
    const col = ((e.offsetX - left) / scale - 16) / 164;
    const row = ((e.offsetY - top) / scale - 106) / 164;
    press(col >= 0 && row >= 0 && col < 2 && row < 2 ? Math.floor(col) + 2 * Math.floor(row) : -1);
  }
  function key(e: KeyboardEvent) {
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
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
