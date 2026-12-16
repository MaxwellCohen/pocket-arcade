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
  const particles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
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
    for (let n = 0; n < count && particles.length < 160; n++) {
      const a = Math.random() * Math.PI * 2, speed = 80 + Math.random() * (count > 12 ? 260 : 130);
      particles.push({ x: x(i), y: y(i), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 50,
        color: colors[i], life: count > 12 ? .8 : .38 });
    }
  }

  function next() {
    phase = "watch";
    sequence.push(Math.floor(Math.random() * 4));
    reverse = sequence.length > 8 && sequence.length % 3 === 0;
    index = 0;
    wait = reverse ? 1.25 : .52;
    duration = Math.max(.23, .51 - sequence.length * .014);
  }

  function press(i: number) {
    if (phase === "intro") return next();
    if (phase !== "repeat" || i < 0) return;
    expected = sequence[reverse ? sequence.length - 1 - index : index];
    flash(i, 10, .19);
    if (i !== expected) {
      phase = "lost";
      wait = .92;
      return;
    }
    if (++index === sequence.length) {
      phase = "clear";
      streak++;
      bonus = 10 * (1 + Math.min(4, Math.floor(streak / 5))) * (reverse ? 2 : 1);
      score += bonus;
      setScore(score);
      wait = streak % 5 === 0 ? 1.1 : .76;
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
    const shake = phase === "lost" ? Math.max(0, wait - .62) * 20 :
      phase === "clear" ? Math.max(0, wait - .88) * 11 : 0;
    c.translate(shake * Math.sin(time * 97), shake * Math.cos(time * 80));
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
      const title = phase === "watch" ? "Watch" : phase === "repeat" ? "Your turn" :
        phase === "lost" ? "Missed it" : streak % 5 ? "In sync!" : streak + " in a row!";
      label(title, 180, 72, 27, phase === "lost" ? colors[0] : "#fff");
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
        c.shadowColor = color;
        c.shadowBlur = 20;
        c.fillStyle = color;
        c.fill();
        c.shadowBlur = 0;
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
      c.restore();
    }
    if (phase === "intro") {
      c.globalAlpha = .82 + Math.sin(time * 4) * .18;
      label("Tap to start", 180, 481, 23);
    } else if (phase === "clear") {
      label("+" + bonus + (reverse ? "  ·  Reverse bonus" : ""), 180, 457 + wait * 28, 22, colors[1]);
    } else if (phase === "lost") {
      label("Next was " + symbols[expected], 180, 475, 20, colors[expected]);
    } else {
      label(reverse ? "REVERSE  ·  Repeat backwards" : "Repeat in order", 180, 462, 17, reverse ? colors[2] : "#bac4eb");
      const step = Math.min(16, 260 / sequence.length);
      for (let i = 0; i < sequence.length; i++) {
        c.fillStyle = i < index ? reverse ? colors[2] : colors[1] : "#3b4566";
        c.beginPath();
        c.arc(180 + (i - (sequence.length - 1) / 2) * step, 499, Math.min(5, step * .36), 0, 6.29);
        c.fill();
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += (p.vy += dt * 290) * dt;
      c.globalAlpha = Math.min(1, p.life * 4);
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 4, 6);
      if ((p.life -= dt) <= 0) particles.splice(i, 1);
    }
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    time += dt;
    wait -= dt;
    for (let i = 0; i < 4; i++) light[i] = Math.max(0, light[i] - dt);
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
          index = 0;
        }
      }
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    const col = ((e.offsetX - left) / scale - 16) / 164;
    const row = ((e.offsetY - top) / scale - 106) / 164;
    press(col >= 0 && row >= 0 && col < 2 && row < 2 ? Math.floor(col) + 2 * Math.floor(row) : -1);
  }
  function key(e: KeyboardEvent) {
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
