import type { StartGame } from "../types";

const start: StartGame = ({ canvas, ctx, w, h, setScore, gameOver }) => {
  const faces = ["🐳", "🍓", "🌻", "🥝", "🐙", "🦊", "🌙", "🍄", "🦋", "💎", "🥑", "🌈", "🐸", "🚀", "🎸"];
  const bg = ctx.createRadialGradient(w * .4, h * .4, 0, w / 2, h / 2, Math.max(w, h) * .6);
  bg.addColorStop(0, "#332c61");
  bg.addColorStop(1, "#0d0f1a");
  const back = ctx.createLinearGradient(-45, -45, 45, 45);
  back.addColorStop(0, "#896cf6");
  back.addColorStop(.45, "#5544ba");
  back.addColorStop(1, "#332875");
  const front = ctx.createLinearGradient(0, -45, 0, 45);
  front.addColorStop(0, "#fffbe6");
  front.addColorStop(1, "#ffd49e");
  type Card = { face: string; turn: number; matched: boolean; pop: number };
  const deck: Card[] = [];
  const stars: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
  let cols = 4, rows = 4, cell = 0, left = 0, top = 0;
  let level = 0, score = 0, streak = 0, pairs = 0, moves = 0;
  let mismatch = false;
  let first = -1, second = -1, wait = 0, peek = 0, cleared = 0, bonus = 0;
  let time = 0, frame = 0, last = performance.now(), shake = 0;
  let popup = 0, reward = 0, px = 0, py = 0;
  const x = (i: number) => left + (i % cols + .5) * cell;
  const y = (i: number) => top + (Math.floor(i / cols) + .5) * cell;

  function deal() {
    level++;
    cols = level === 3 ? 5 : 4;
    rows = level + 3;
    cell = Math.min(w / (cols + .26), h / (rows + 1.65));
    left = (w - cols * cell) / 2;
    top = (h - rows * cell) / 2;
    deck.length = stars.length = 0;
    for (let i = 0; i < cols * rows; i++) {
      deck.push({ face: faces[Math.floor(i / 2)], turn: 1, matched: false, pop: 0 });
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    peek = 1.35 + .35 * level;
    bonus = deck.length * 2;
    moves = pairs = streak = cleared = popup = 0;
  }

  function flip(e: PointerEvent) {
    e.preventDefault();
    if (second >= 0 || cleared || peek > 0) return;
    const col = Math.floor((e.offsetX - left) / cell), row = Math.floor((e.offsetY - top) / cell);
    const i = row * cols + col;
    if (col < 0 || col >= cols || row < 0 || row >= rows || deck[i].matched || first === i) return;
    if (first < 0) first = i;
    else {
      moves++;
      second = i;
      wait = .22;
    }
  }

  function resolve() {
    if (deck[first].face !== deck[second].face) {
      mismatch = true;
      streak = 0;
      shake = .34;
      wait = .52;
      return;
    }
    pairs++;
    streak++;
    reward = 50 * Math.min(5, streak);
    score += reward;
    popup = .73;
    px = (x(first) + x(second)) / 2;
    py = (y(first) + y(second)) / 2;
    if (pairs * 2 === deck.length) {
      cleared = 1.05;
      bonus = Math.ceil(bonus);
      score += bonus * 10;
      shake = .18;
    }
    setScore(score);
    for (const i of [first, second]) {
      deck[i].matched = true;
      deck[i].pop = .32;
      for (let j = 0; j < (cleared ? 54 : 13) && stars.length < 180; j++) {
        const angle = Math.random() * 6.28, speed = (Math.random() + .6) * (cleared ? 2.1 : 1);
        stars.push({ x: x(i), y: y(i), vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - .7, life: .76 });
      }
    }
    first = second = -1;
  }

  function label(text: string, cx: number, cy: number, size: number, color: string) {
    ctx.fillStyle = color;
    ctx.font = `800 ${size * cell}px system-ui`;
    ctx.fillText(text, cx, cy);
  }

  function card(i: number) {
    const c = deck[i];
    const bad = mismatch && (first === i || second === i);
    const bounce = 1 + .12 * Math.sin(c.pop * Math.PI / .32);
    ctx.save();
    ctx.translate(x(i) + (bad ? Math.sin(time * 75) * shake * cell * .22 : 0), y(i));
    ctx.scale(Math.max(.025, Math.abs(Math.cos(c.turn * Math.PI))) * bounce * cell / 100, bounce * cell / 100);
    ctx.fillStyle = "#090b2199";
    ctx.beginPath();
    ctx.roundRect(-45, -42, 90, 90, 16);
    ctx.fill();
    ctx.fillStyle = c.turn < .5 ? back : bad ? "#ff9ba9" : c.matched ? "#86f3d9" : front;
    ctx.strokeStyle = c.matched ? "#defff8" : "#ffffff50";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-45, -45, 90, 90, 16);
    ctx.fill();
    ctx.stroke();
    if (c.turn >= .5) {
      ctx.fillStyle = "#271945";
      ctx.font = "53px system-ui";
      ctx.fillText(c.face, 0, 2);
      if (c.matched) {
        ctx.fillStyle = "#09665d";
        ctx.font = "900 16px system-ui";
        ctx.fillText("✓", 31, -29);
      }
    } else {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.roundRect(-23, -23, 46, 46, 8);
      ctx.stroke();
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = "#e6dfff";
      ctx.font = "36px system-ui";
      ctx.fillText("✦", 0, 1);
    }
    ctx.restore();
  }

  function draw(dt: number) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#c5b8ff55";
    for (let i = 0; i < 45; i++) ctx.fillRect(i * 113 % w, (i * 137 + time * (5 + i % 7)) % h, 2, 2);
    ctx.save();
    ctx.translate(shake * Math.sin(time * 77) * 7, 0);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bottom = top + rows * cell;
    label(`Level ${level}`, left + cell * .47, top - .44 * cell, .21, "#bcacff");
    label(`${pairs} / ${deck.length / 2} pairs`, w / 2, top - .44 * cell, .21, "#ffffff");
    label(`${Math.ceil(bonus)}s`, w - left - .4 * cell, top - .44 * cell, .21, "#ffdc87");
    ctx.fillStyle = "#343054";
    ctx.fillRect(left, top - .17 * cell, cell * cols, 3);
    ctx.fillStyle = "#66f5d6";
    ctx.fillRect(left, top - .17 * cell, cell * cols * (peek > 0 ? peek / (1.35 + .35 * level) : pairs * 2 / deck.length), 3);
    for (let i = 0; i < deck.length; i++) card(i);
    const hint = peek > 0 ? "Remember the pairs" : cleared ? `Time bonus  +${bonus * 10}` :
      `${moves} moves   ·   ${streak ? `Streak ×${Math.min(5, streak)}` : "Find a pair"}`;
    label(hint, w / 2, bottom + cell * .39, .21, streak ? "#80ffdb" : "#e0ddff");
    ctx.font = `800 ${cell * .19}px system-ui`;
    for (let i = stars.length - 1; i >= 0; i--) {
      const p = stars[i];
      p.x += p.vx * cell * dt;
      p.y += p.vy * cell * dt;
      p.vy += 3 * dt;
      ctx.globalAlpha = Math.min(1, p.life * 3);
      ctx.fillStyle = i % 2 ? "#fff594" : "#ecffff";
      ctx.fillText("✦", p.x, p.y);
      if ((p.life -= dt) <= 0) stars.splice(i, 1);
    }
    if (popup > 0) {
      const cy = py - (.73 - popup) * cell;
      ctx.globalAlpha = Math.min(1, popup * 4);
      ctx.fillStyle = "#181436ef";
      ctx.beginPath();
      ctx.roundRect(px - .47 * cell, cy - .18 * cell, .94 * cell, .36 * cell, .17 * cell);
      ctx.fill();
      label(`+${reward}`, px, cy, .24, "#ffeb83");
    }
    ctx.restore();
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000));
    last = now;
    time += dt;
    shake = Math.max(0, shake - dt);
    popup -= dt;
    if (cleared) {
      cleared -= dt;
      if (cleared <= 0) {
        if (level === 3) {
          cleanup();
          gameOver("All 33 pairs!");
          return;
        }
        deal();
      }
    } else if (peek > 0) peek -= dt;
    else {
      bonus = Math.max(0, bonus - dt);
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
    draw(dt);
    frame = requestAnimationFrame(tick);
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", flip);
  }
  deal();
  canvas.addEventListener("pointerdown", flip);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
