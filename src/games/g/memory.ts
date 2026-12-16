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
  const trayY = 0;
  let unit = 1, freeze = 0, protect = false, looking = false, earned = 0, fever = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stop = 0, slow = 0, pulse = 0, flash = 0, tint = "#ffffff";
  const rings = Array.from({ length: 16 }, () => ({ x: 0, y: 0, color: "", life: 0, radius: 0 }));
  let ringIndex = 0;
  function ring(x: number, y: number, color: string, radius = 68) {
    const r = rings[ringIndex++ % rings.length];
    r.x = x;
    r.y = y;
    r.color = color;
    r.life = .42;
    r.radius = radius;
  }
  function waves(dt: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const r of rings) {
      if (r.life <= 0) continue;
      const t = r.life / .42;
      ctx.globalAlpha = t * .7;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1 + 3 * t;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * (1 - t * t), 0, Math.PI * 2);
      ctx.stroke();
      r.life -= dt;
    }
    ctx.restore();
  }
  const sparks = Array.from({ length: 220 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, color: "", life: 0, kind: 0 }));
  let live = 0;
  function burst(cx: number, cy: number, color: string, count: number, speed = 150, kind = 1) {
    for (let j = 0; j < count && live < sparks.length; j++) {
      const a = Math.random() * 6.28, v = (.35 + Math.random()) * speed;
      const p = sparks[live++];
      p.x = cx;
      p.y = cy;
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v - 60;
      p.color = color;
      p.life = .58;
      p.kind = kind;
    }
  }
  function particles(dt: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = live - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 280 * dt;
      ctx.globalAlpha = Math.min(.86, p.life * 2);
      if (p.kind) {
        ctx.fillStyle = p.color;
        ctx.font = "13px system-ui";
        ctx.fillText("✦", p.x, p.y);
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1 + p.life * 3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * .045, p.y - p.vy * .045);
        ctx.stroke();
      }
      if ((p.life -= dt) <= 0) {
        sparks[i] = sparks[--live];
        sparks[live] = p;
      }
    }
    ctx.restore();
  }
  function box(cx: number, cy: number, width: number, height: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(cx - width / 2, cy - height / 2, width, height, 12);
    ctx.fill();
  }
  function caption(text: string, cx: number, cy: number, size: number, color: string) {
    ctx.fillStyle = color;
    ctx.font = `800 ${size}px system-ui`;
    ctx.fillText(text, cx, cy);
  }
  const powers = [
    { name: "Peek", title: "Peek", icon: "◉", color: "#ffda79", count: 0 },
    { name: "Auto-match", title: "Auto-match", icon: "✦", color: "#ff9bc8", count: 0 },
    { name: "Freeze", title: "Freeze", icon: "❄", color: "#71eaff", count: 0 },
    { name: "Protect", title: "Shuffle-protect", icon: "◆", color: "#98ffb7", count: 0 },
  ];
  let banner = "", bannerTime = 0;
  function announce(id: number, earned = false) {
    const p = powers[id];
    if (earned) p.count++;
    banner = (earned ? "+" : "") + p.title.toUpperCase() + "!";
    bannerTime = 1.1;
    tint = p.color;
    flash = .08;
    const cx = left + (45 + 90 * id) * unit, trayY = top + rows * cell + 31 * unit;
    burst(cx, trayY, tint, 14, 90);
    ring(cx, trayY, tint, 40);
  }

  function tray() {
    for (let i = 0; i < powers.length; i++) {
      const p = powers[i], cx = 45 + i * 90;
      const remaining = i === 0 && looking ? peek / 1.5 : i === 2 ? freeze / 5 : i === 3 && protect ? 1 : 0;
      const color = p.count || remaining ? p.color : "#9ca6c8";
      if (p.count || remaining) box(cx, trayY, 90, 50, p.color + "42");
      box(cx, trayY, 85, 45, remaining ? "#35355e" : "#202641");
      if (p.count || remaining) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
      }
      caption(p.icon, cx, trayY - 8, 19, color);
      ctx.shadowBlur = 0;
      caption(p.name, cx, trayY + 10, 12, color);
      if (p.count) caption(String(p.count), cx + 30, trayY - 10, 12, "#ffffff");
      if (remaining) {
        ctx.fillStyle = color;
        ctx.fillRect(cx - 34, trayY + 19, 68 * remaining, 3);
      }
    }
  }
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
    cell = Math.min(w / (cols + .26), h / (rows + cols * .41));
    unit = cell * cols / 360;
    left = (w - cols * cell) / 2;
    top = (h - rows * cell) / 2 - 17 * unit;
    deck.length = live = 0;
    freeze = fever = bannerTime = 0;
    looking = false;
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

  function usePower(id: number) {
    const p = powers[id];
    if (!p.count || (id === 2 && freeze) || (id === 3 && protect)) return;
    p.count--;
    announce(id);
    if (id === 0) {
      peek = 1.5;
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
    if (second >= 0 || cleared || peek > 0) return;
    const cx = (e.offsetX - left) / unit;
    if (cx >= 0 && cx < 360 && Math.abs((e.offsetY - top - rows * cell) / unit - 31) <= 24) {
      usePower(Math.floor(cx / 90));
      return;
    }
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

  function resolve(automatic = false) {
    if (deck[first].face !== deck[second].face) {
      mismatch = true;
      if (protect) {
        protect = false;
        banner = "STREAK SAVED!";
        bannerTime = .9;
        tint = powers[3].color;
        wait = .18;
        for (const i of [first, second]) ring(x(i), y(i), tint, cell * .65);
      } else {
        streak = 0;
        shake = .34;
        wait = .52;
      }
      return;
    }
    pairs++;
    streak++;
    if (!automatic && (pairs === 1 || streak % 2 === 0)) announce(earned++ % 4, true);
    if (streak % 4 === 0) fever = 4;
    pulse = .3;
    reward = 50 * Math.min(5, streak) * (fever ? 2 : 1);
    score += reward;
    popup = .73;
    px = (x(first) + x(second)) / 2;
    py = (y(first) + y(second)) / 2;
    if (pairs * 2 === deck.length) {
      cleared = 1.05;
      bonus = Math.ceil(bonus);
      score += bonus * 10;
      shake = .18;
      slow = .26;
    }
    setScore(score);
    for (const i of [first, second]) {
      deck[i].matched = true;
      deck[i].pop = .65;
      ring(x(i), y(i), "#91ffe6", cell * .75);
      burst(x(i), y(i), "#fff49c", cleared ? 48 : 12, cell * 1.6);
    }
    if (cleared || streak > 1) stop = .05;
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
    const progress = c.matched ? 1 - c.pop / .65 : 0;
    const fly = reduced ? Number(c.matched) : Math.max(0, (progress - .26) / .74) ** 2;
    const bounce = (1 + .12 * Math.sin(progress * Math.PI * 2)) * (1 - .78 * fly);
    const cx = x(i) + (left + .17 * cell - x(i)) * fly;
    const cy = y(i) + (top - .39 * cell - y(i)) * fly - Math.sin(fly * Math.PI) * cell * .5;
    if (fly > 0 && fly < 1 && c.pop > 0) burst(cx, cy, "#84ffdf", 1, 24);
    ctx.save();
    ctx.translate(cx + (bad && !reduced ? Math.sin(time * 75) * shake * cell * .22 : 0), cy);
    if (c.matched) ctx.rotate(fly * (i % 2 ? .16 : -.16));
    ctx.scale(Math.max(.025, Math.abs(Math.cos(c.turn * Math.PI))) * bounce * cell / 100, bounce * cell / 100);
    ctx.fillStyle = "#090b2199";
    ctx.beginPath();
    ctx.roundRect(-45, -42, 90, 90, 16);
    ctx.fill();
    ctx.fillStyle = c.turn < .5 ? back : bad ? "#ff9ba9" : c.matched ? "#86f3d9" : front;
    ctx.strokeStyle = c.matched ? "#defff8" : looking ? powers[0].color : protect ? powers[3].color : freeze ? powers[2].color : "#ffffff50";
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
    ctx.globalAlpha = fever || freeze ? .15 : .04 + (reduced ? 0 : pulse * .3);
    ctx.fillStyle = freeze ? powers[2].color : fever ? "#ff63c5" : powers[level].color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#c5b8ff55";
    for (let i = 0; i < 45; i++) ctx.fillRect(i * 113 % w, (i * 137 + time * (5 + i % 7)) % h, 2, 2);
    ctx.save();
    if (!reduced && shake) {
      ctx.translate(w / 2 + shake * Math.sin(time * 77) * 7, h / 2);
      ctx.scale(1 + shake * .06, 1 + shake * .06);
      ctx.translate(-w / 2, -h / 2);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bottom = top + rows * cell;
    label(`Level ${level}`, left + cell * .78, top - .44 * cell, .21, "#bcacff");
    label(`${pairs} / ${deck.length / 2} pairs`, w / 2, top - .44 * cell, .21, "#ffffff");
    label(`${Math.ceil(bonus)}s`, w - left - .4 * cell, top - .44 * cell, .21, freeze ? powers[2].color : bonus < 6 ? "#ff7896" : "#ffdc87");
    ctx.fillStyle = "#343054";
    ctx.fillRect(left, top - .17 * cell, cell * cols, 3);
    ctx.fillStyle = "#66f5d6";
    ctx.fillRect(left, top - .17 * cell, cell * cols * (peek > 0 ? peek / (looking ? 1.5 : 1.35 + .35 * level) : pairs * 2 / deck.length), 3);
    if (fever) {
      ctx.fillStyle = "#ff86c8";
      ctx.fillRect(left, top - .11 * cell, cell * cols * fever / 4, 3);
    }
    let pile = -1;
    for (let i = 0; i < deck.length; i++) {
      if (!deck[i].matched) card(i);
      else {
        ctx.fillStyle = "#15162b85";
        ctx.beginPath();
        ctx.roundRect(x(i) - .44 * cell, y(i) - .44 * cell, cell * .88, cell * .88, cell * .13);
        ctx.fill();
        if (!deck[i].pop) pile = i;
      }
    }
    if (pile >= 0) card(pile);
    for (let i = 0; i < deck.length; i++) if (deck[i].pop) card(i);
    ctx.save();
    ctx.translate(left, bottom + 31 * unit);
    ctx.scale(unit, unit);
    tray();
    const hint = cleared ? `Time bonus  +${bonus * 10}` : bannerTime > 0 ? banner : peek > 0 ? "Remember the pairs" :
      `${moves} moves   ·   ${streak ? `Streak ×${Math.min(5, streak)}` : "Find a pair"}${fever ? "  ·  FEVER ×2" : ""}`;
    caption(hint, 180, 46, 16, bannerTime > 0 ? tint : fever ? "#ff97d3" : streak ? "#80ffdb" : "#e0ddff");
    ctx.restore();
    waves(dt);
    particles(dt);
    if (popup > 0) {
      const cy = py - (.73 - popup) * cell;
      ctx.globalAlpha = Math.min(1, popup * 4);
      ctx.translate(px, cy);
      if (!reduced) ctx.rotate(-.1);
      const bounce = 1 + Math.max(0, popup - .55) * 1.6 + Math.min(streak, 5) * .035;
      ctx.scale(bounce, bounce);
      box(0, 0, .94 * cell, .36 * cell, "#181436ef");
      label(`+${reward}`, 0, 0, .24, fever ? "#ff96cd" : "#ffeb83");
    }
    ctx.restore();
    if (!reduced && flash > 0) {
      ctx.save();
      ctx.globalAlpha = flash * 1.7;
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  function tick(now: number) {
    const real = Math.max(0, Math.min(.05, (now - last) / 1000));
    const dt = stop > 0 ? 0 : slow > 0 ? real * .52 : real;
    stop -= real;
    slow -= real;
    pulse = Math.max(0, pulse - real);
    flash -= real;
    bannerTime -= dt;
    fever = Math.max(0, fever - dt);
    last = now;
    freeze = Math.max(0, freeze - dt);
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
    } else if (peek > 0) {
      peek -= dt;
      if (peek <= 0) looking = false;
    } else {
      if (!freeze) bonus = Math.max(0, bonus - dt);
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
