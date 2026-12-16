import type { StartGame } from "../types";

type Power = "row" | "column" | "bomb" | "prism" | "lightning" | "time";
type Gem = { color: number; power?: Power };
type Phase = "idle" | "swap" | "return" | "clear" | "drop" | "shuffle" | "finish";

const colors = ["#ff4072", "#25dfff", "#ffd33c", "#28eda4", "#bb72ff", "#ff8338", "#729aff"];
const cell = 42;
const size = cell * 8;
const x = (i: number) => (i % 8 + 0.5) * cell;
const y = (i: number) => ((i >> 3) + 0.5) * cell;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => t * t * (3 - 2 * t);
const pick = (n: number) => Math.floor(Math.random() * n);

function sprite(color: string, index: number) {
  const image = document.createElement("canvas");
  image.width = image.height = 132;
  const g = image.getContext("2d")!;
  g.scale(3, 3);
  g.translate(22, index === 2 ? 24 : 22);
  const n = [4, 12, 3, 6, 5, 8, 10, 8][index];
  const prism = index === colors.length;
  const points = Array.from({ length: n }, (_, k) => {
    const a = (k + (index === 5 ? 0.5 : 0)) * Math.PI * 2 / n;
    const r = (index === 6 && k % 2 ? 11 : [18, 15, 19, 16, 17, 16, 18, 17][index]);
    return [Math.sin(a) * r, -Math.cos(a) * r];
  });

  function path(s: number) {
    g.beginPath();
    for (const [px, py] of points) g.lineTo(px * s, py * s);
    g.closePath();
  }

  const face = g.createLinearGradient(-6, -17, 6, 17);
  face.addColorStop(0, "#ffffff");
  face.addColorStop(0.34, color);
  face.addColorStop(1, "#362056");
  path(1);
  g.shadowColor = color + "88";
  g.shadowBlur = 12;
  g.fillStyle = face;
  g.fill();
  g.shadowBlur = 0;
  for (let k = 0; k < n; k++) {
    const [ax, ay] = points[k];
    const [bx, by] = points[(k + 1) % n];
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.lineTo(bx * 0.59, by * 0.59);
    g.lineTo(ax * 0.59, ay * 0.59);
    g.closePath();
    g.fillStyle = prism ? colors[k % colors.length] :
      ["#ffffff77", "#ffffff20", "#120a4740", "#ffffff33"][k % 4];
    g.fill();
  }
  path(1);
  g.lineJoin = "round";
  g.strokeStyle = "#ffffff9c";
  g.lineWidth = 1;
  g.stroke();
  path(0.59);
  g.fillStyle = prism ? "#fff" : face;
  g.fill();
  g.strokeStyle = "#ffffff46";
  g.stroke();
  g.fillStyle = "#fffe";
  g.beginPath();
  g.ellipse(-4, -6, 3.2, 1.3, -0.62, 0, Math.PI * 2);
  g.fill();
  return image;
}

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const wide = w > h * 1.24;
  const scale = Math.min(w / (wide ? 544 : 360), h / (wide ? 360 : 480));
  const left = (w - (wide ? 520 : size) * scale) / 2;
  const top = (h - size * scale) / 2 + (wide ? 0 : 4 * scale);
  const controls = new AbortController();
  const images = [...colors, "#fffaff"].map(sprite);
  const board: Gem[] = [];
  const falls = new Uint8Array(64);
  const hit = new Set<number>();
  const rewards = new Map<number, Gem>();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const particles = Array.from({ length: 210 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, color: "", life: 0 }));
  const arcs: Path2D[] = [];
  const names: Record<Power, string> = { row: "Line Gem", column: "Line Gem", bomb: "Bomb Gem", prism: "Prism",
    lightning: "Lightning Gem", time: "Time Crystal" };
  const tints: Record<Power, string> = { row: "#71ffbd", column: "#ff9eee", bomb: "#ff834c", prism: "#dfa1ff",
    lightning: "#ffeb60", time: "#63f5ff" };
  const randomPowers: Power[] = ["row", "column", "bomb", "prism"];
  const hammerX = wide ? 436 : 284;
  const hammerY = wide ? 193 : -48;
  let particleIndex = 0;
  let moves = 0;
  let matched = 0;
  let cascade = 0;
  let hammers = 0;
  let armed = false;
  let madeLightning = false;
  let madeCrystal = false;
  let hintUntil = 0;
  let feverUntil = 0;
  let pauseUntil = 0;
  let slowUntil = 0;
  let flashUntil = 0;
  let flashTint = "#fff";
  let kick = 0;
  let comboAt = 0;
  const awards: { text: string; tint: string }[] = [];
  let awardUntil = 0;
  const popups: { x: number; y: number; text: string; life: number }[] = [];
  let frame = 0;
  let last = performance.now();
  let started = 0;
  let deadline = 0;
  let score = 0;
  let level = 1;
  let combo = 0;
  let phase: Phase = "idle";
  let progress = 0;
  let duration = 0;
  let selected = -1;
  let cursor = -1;
  let anchor: PointerEvent | undefined;
  let origin = -1;
  let from = -1;
  let to = -1;
  let hint: number[] | undefined;
  let idleSince = 0;
  let shake = 0;
  let banner = "";
  let bannerUntil = 0;
  let notice = "";
  let noticeUntil = 0;

  function enter(next: Phase, seconds: number) {
    phase = next;
    progress = 0;
    duration = seconds;
  }

  function swap(a: number, b: number) {
    const gem = board[a];
    board[a] = board[b];
    board[b] = gem;
  }

  function runs() {
    const lines: number[][] = [];
    for (const step of [1, 8]) {
      for (let lane = 0; lane < 8; lane++) {
        const base = step === 1 ? lane * 8 : lane;
        for (let a = 0, b; a < 8; a = b) {
          const color = board[base + a * step].color;
          b = a + 1;
          while (b < 8 && board[base + b * step].color === color) b++;
          if (color >= 0 && b - a >= 3) {
            const line = [];
            for (let k = a; k < b; k++) line.push(base + k * step);
            lines.push(line);
          }
        }
      }
    }
    return lines;
  }

  function findMove() {
    for (let i = 0; i < 64; i++) {
      for (const j of [i + 1, i + 8]) {
        if (j >= 64 || (j === i + 1 && i % 8 === 7)) continue;
        if (board[i].power === "prism" || board[j].power === "prism") return [i, j];
        if (board[i].color === board[j].color) continue;
        swap(i, j);
        const valid = runs().length > 0;
        swap(i, j);
        if (valid) return [i, j];
      }
    }
  }

  function deal() {
    do {
      for (let i = 0; i < 64; i++) {
        let color;
        do color = pick(level + 4);
        while ((i % 8 >= 2 && color === board[i - 1].color && color === board[i - 2].color) ||
          (i >= 16 && color === board[i - 8].color && color === board[i - 16].color));
        board[i] = { color };
      }
      hint = findMove();
    } while (!hint);
  }
  deal();

  function shuffle() {
    for (let attempt = 0; attempt < 80; attempt++) {
      for (let i = 63; i > 0; i--) swap(i, pick(i + 1));
      if (!runs().length && (hint = findMove())) return;
    }
    const powers = board.map(gem => gem.power);
    deal();
    powers.forEach((power, i) => { board[i].power = power; });
  }

  function announce(text: string, tint: string, i: number) {
    if (!awards.some(a => a.text === text)) awards.push({ text, tint });
    if (awards.length === 1) awardUntil = last + 950;
    flashTint = tint;
    flashUntil = last + 80;
    burst(i, 12, tint);
  }

  function createPower(i: number, power: Power) {
    rewards.set(i, { color: power === "prism" ? -1 : board[i].color, power });
    announce(names[power] + "!", tints[power], i);
  }

  function reward(lines: number[][]) {
    while (lines.length) {
      let longest = lines.pop()!;
      const group = new Set(longest);
      let junction = -1;
      for (let k = lines.length - 1; k >= 0; k--) {
        const cross = lines[k].find(i => group.has(i));
        if (cross === undefined) continue;
        junction = cross;
        const line = lines.splice(k, 1)[0];
        if (line.length > longest.length) longest = line;
        for (const i of line) group.add(i);
        k = lines.length;
      }
      for (const i of group) hit.add(i);
      if (cascade > 0) {
        cascade--;
        const i = longest[longest.length >> 1];
        createPower(i, randomPowers[pick(randomPowers.length)]);
        if (longest.length < 4 && junction < 0) continue;
      }
      if (longest.length < 4 && junction < 0) continue;
      const power = longest.length >= 5 ? "prism" : junction >= 0 ? "bomb" :
        longest[1] - longest[0] === 1 ? "row" : "column";
      const at = power === "bomb" ? junction :
        phase === "swap" && longest.includes(to) ? to :
        phase === "swap" && longest.includes(from) ? from : longest[longest.length >> 1];
      if (rewards.has(at)) {
        const extra = longest.find(i => !rewards.has(i))!;
        rewards.set(extra, rewards.get(at)!);
      }
      createPower(at, power);
    }
  }

  function zap(origin: number) {
    const available = [];
    for (let i = 0; i < 64; i++) if (!hit.has(i)) available.push(i);
    let start = origin;
    const path = new Path2D();
    path.moveTo(x(start), y(start));
    for (let n = 0; n < 8 && available.length; n++) {
      const j = available.splice(pick(available.length), 1)[0];
      hit.add(j);
      for (let k = 1; k < 7; k++) {
        path.lineTo(x(start) + (x(j) - x(start)) * k / 7 + pick(15) - 7,
          y(start) + (y(j) - y(start)) * k / 7 + pick(15) - 7);
      }
      path.lineTo(x(j), y(j));
      start = j;
    }
    arcs.push(path);
  }

  function mostCommon() {
    const counts = new Uint8Array(colors.length);
    let best = 0;
    for (const gem of board) {
      if (gem.color >= 0 && ++counts[gem.color] > counts[best]) best = gem.color;
    }
    return best;
  }

  function resolve(fired = -1) {
    hit.clear();
    rewards.clear();
    arcs.length = 0;
    const prismSwap = phase === "swap" && (board[from].power === "prism" || board[to].power === "prism");
    if (fired >= 0) hit.add(fired);
    else if (prismSwap) {
      hit.add(from).add(to);
      if (board[from].color === board[to].color) {
        for (let i = 0; i < 64; i++) hit.add(i);
      }
    } else reward(runs());
    if (!hit.size) return false;
    if (!combo) {
      moves++;
      matched = 0;
      madeLightning = madeCrystal = false;
    }
    if (fired < 0 && !prismSwap) matched += hit.size;
    const focus = hit.has(to) && !combo ? to : hit.values().next().value!;
    if (!madeLightning && matched >= 6) {
      for (const i of hit) if (!rewards.has(i)) {
        createPower(i, "lightning");
        madeLightning = true;
        break;
      }
    }
    if (!madeCrystal && combo >= 1 && Math.random() < (combo >= 2 ? 0.55 : 0.2)) {
      for (const i of hit) if (!rewards.has(i)) {
        createPower(i, "time");
        madeCrystal = true;
        break;
      }
    }

    let special = false;
    for (const i of hit) {
      const power = board[i].power;
      if (!power) continue;
      special = true;
      if (power === "time") {
        deadline += 10000;
        announce("Time Crystal +10s!", tints.time, i);
      } else if (power === "lightning") {
        zap(i);
        announce("Lightning!", tints.lightning, i);
      } else if (power === "prism") {
        const color = i === fired ? mostCommon() : prismSwap && (i === from || i === to)
          ? board[i === from ? to : from].color
          : board.find((gem, j) => gem.color >= 0 && !hit.has(j))?.color;
        for (let j = 0; j < 64; j++) if (board[j].color === color) hit.add(j);
      } else if (power === "bomb") {
        for (let row = Math.max(0, (i >> 3) - 1); row <= Math.min(7, (i >> 3) + 1); row++) {
          for (let col = Math.max(0, i % 8 - 1); col <= Math.min(7, i % 8 + 1); col++) hit.add(row * 8 + col);
        }
      } else {
        for (let k = 0; k < 8; k++) hit.add(power === "row" ? (i & 56) + k : i % 8 + k * 8);
      }
    }
    combo++;
    if (combo >= 3) deadline += 2000;
    comboAt = last;
    if (combo >= 3 && last >= feverUntil) {
      feverUntil = last + 5000;
      announce("FEVER ×2!", "#ff965e", focus);
    }
    if (combo === 1 && moves % 5 === 0) {
      cascade += 3;
      announce("Rainbow Cascade!", "#ffa5ea", focus);
    }
    const points = hit.size * 10 * combo * (last < feverUntil ? 2 : 1);
    const earnedHammers = Math.floor((score + points) / 3000) - Math.floor(score / 3000);
    if (earnedHammers) {
      hammers += earnedHammers;
      announce("Hammer!", "#ffc35e", focus);
    }
    setScore(score += points);
    popups.push({ x: Math.max(38, Math.min(size - 38, x(focus))), y: y(focus), text: "+" + points, life: 1 });
    notice = combo > 1 ? "Combo ×" + combo + "!" + (combo >= 3 ? "   +2s" : "") :
      hit.size === 64 ? "Board cleared!" : special ? "Chain reaction!" : "";
    noticeUntil = last + 1100;
    if (!reduced && (special || combo >= 3 || hit.size >= 5)) {
      shake = special ? 4.5 : 2;
      kick = (size / 2 - x(focus)) / size;
      pauseUntil = last + (special ? 65 : 45);
      if (combo >= 4 || hit.size >= 12) slowUntil = pauseUntil + 240;
    }
    enter("clear", special ? 0.27 : 0.18);
    return true;
  }

  function drop() {
    let maxFall = 0;
    for (let col = 0; col < 8; col++) {
      let dest = 56 + col;
      for (let i = dest; i >= 0; i -= 8) {
        if (hit.has(i) && !rewards.has(i)) continue;
        board[dest] = rewards.get(i) ?? board[i];
        falls[dest] = (dest - i) / 8;
        dest -= 8;
      }
      const count = (dest >> 3) + 1;
      maxFall = Math.max(count, maxFall);
      for (; dest >= 0; dest -= 8) {
        board[dest] = { color: pick(level + 4) };
        falls[dest] = count;
      }
    }
    enter("drop", 0.18 + 0.032 * maxFall);
  }

  function begin() {
    idleSince = performance.now();
    if (started) return;
    started = idleSince;
    deadline = started + 60000;
  }

  function toggleHammer() {
    if (!hammers) return;
    armed = !armed;
    selected = -1;
    anchor = undefined;
  }

  function choose(i: number) {
    if (armed || (selected === i && board[i].power)) {
      if (armed) {
        hammers--;
        armed = false;
        announce("Hammer!", "#ffc35e", i);
      }
      selected = -1;
      from = to = i;
      combo = 0;
      resolve(i);
      return;
    }
    if (selected >= 0 && (Math.abs(selected - i) === 8 ||
        (Math.abs(selected - i) === 1 && (selected >> 3) === (i >> 3)))) {
      from = selected;
      to = i;
      selected = -1;
      combo = 0;
      notice = "";
      enter("swap", 0.14);
    } else selected = selected === i ? -1 : i;
  }

  function neighbor(i: number, d: number) {
    const j = i + d;
    return j < 0 || j >= 64 || Math.abs(j % 8 - i % 8) > 1 ? i : j;
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || phase !== "idle") return;
    if (e.type === "pointercancel") {
      anchor = undefined;
      return;
    }
    if (e.type === "pointerdown") {
      begin();
      cursor = -1;
      if (Math.abs((e.offsetX - left) / scale - hammerX) < 54 && Math.abs((e.offsetY - top) / scale - hammerY) < 20) {
        toggleHammer();
        return;
      }
      const col = Math.floor((e.offsetX - left) / (scale * cell));
      const row = Math.floor((e.offsetY - top) / (scale * cell));
      if (col < 0 || row < 0 || row >= 8 || col >= 8) return;
      canvas.setPointerCapture(e.pointerId);
      anchor = e;
      origin = row * 8 + col;
    } else if (anchor && anchor.pointerId === e.pointerId) {
      const dx = e.clientX - anchor.clientX;
      const dy = e.clientY - anchor.clientY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 13 * scale) {
        const dest = neighbor(origin, Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 8 * Math.sign(dy));
        if (dest !== origin && !armed) {
          selected = origin;
          choose(dest);
        }
        anchor = undefined;
      } else if (e.type === "pointerup") {
        choose(origin);
        anchor = undefined;
      }
    }
  }

  const dirs: Record<string, number> = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
  function key(e: KeyboardEvent) {
    if (phase !== "idle" || !(e.code in dirs || e.code === "Space" || e.code === "Enter" || e.code === "KeyH")) return;
    e.preventDefault();
    begin();
    anchor = undefined;
    if (cursor < 0) cursor = 27;
    if (e.code === "Enter") {
      if (board[selected]?.power) choose(selected);
    } else if (e.code === "KeyH") toggleHammer();
    else if (e.code === "Space") choose(cursor);
    else cursor = neighbor(cursor, dirs[e.code]);
  }

  function burst(i: number, count: number, tint?: string) {
    for (let j = 0; j < count; j++) {
      const angle = Math.random() * 2 * Math.PI;
      const v = 60 + pick(115);
      const p = particles[particleIndex++ % particles.length];
      p.x = x(i); p.y = y(i);
      p.vx = Math.cos(angle) * v; p.vy = Math.sin(angle) * v - 55;
      p.life = 1;
      p.color = j === 0 ? "#fff" : tint ?? colors[board[i].color] ?? colors[pick(colors.length)];
    }
  }

  function update(dt: number) {
    if (awards.length && last >= awardUntil) {
      awards.shift();
      awardUntil = last + 850;
    }
    if (last < pauseUntil) return;
    if (last < slowUntil) dt *= 0.48;
    shake = Math.max(0, shake - dt * 15);
    for (const p of particles) {
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += dt * 420;
      p.life -= dt * 2.2;
    }
    for (let j = popups.length - 1; j >= 0; j--) {
      const p = popups[j];
      p.y -= 49 * dt;
      p.life -= dt * 1.5;
      if (p.life <= 0) popups.splice(j, 1);
    }

    if (phase === "idle") {
      if (last >= deadline) {
        enter("finish", 0.9);
        if (!reduced) shake = 5;
        selected = cursor = -1;
        anchor = undefined;
        banner = "Time’s up!";
        bannerUntil = last + 1300;
      } else if (level < 3 && last - started >= level * 20000) {
        level++;
        banner = "Level " + level + "  ·  " + (level + 4) + " colors";
        bannerUntil = last + 950;
      }
      return;
    }
    const before = progress;
    progress = clamp(progress + dt / duration);
    if (phase === "finish") {
      for (let i = 0; i < 64; i++) {
        const delay = Math.hypot(x(i) - size / 2, y(i) - size / 2) / 370;
        if (before < delay && progress >= delay) burst(i, 3);
      }
      return;
    }
    if (phase === "shuffle" && before < 0.5 && progress >= 0.5) shuffle();
    if (progress < 1) return;
    if (phase === "clear") {
      for (const i of hit) burst(i, Math.min(9, Math.floor(192 / hit.size)));
      drop();
      return;
    }
    if (phase === "swap" || phase === "return") swap(from, to);
    if (phase === "swap") {
      if (!resolve()) enter("return", 0.16);
      return;
    }
    if (phase === "drop") {
      if (resolve()) return;
      hint = findMove();
      if (!hint && last < deadline) {
        banner = "No moves · Shuffling";
        bannerUntil = last + 850;
        deadline += 850;
        enter("shuffle", 0.85);
        return;
      }
    }
    phase = "idle";
    if (!hintUntil && board.some(gem => gem.power)) hintUntil = last + 5000;
    idleSince = last;
  }

  const sky = c.createRadialGradient(w / 2, h * 0.34, 0, w / 2, h / 2, Math.max(w, h) * 0.66);
  sky.addColorStop(0, "#2c2058");
  sky.addColorStop(0.62, "#11152d");
  sky.addColorStop(1, "#0d0f1a");
  const stars = Array.from({ length: 65 }, () => ({ x: pick(w), y: pick(h), r: 0.7 + Math.random() * 1.4 }));
  const panel = c.createLinearGradient(0, 0, size, size);
  panel.addColorStop(0, "#7df8ff");
  panel.addColorStop(0.45, "#514d99");
  panel.addColorStop(1, "#e37cff");

  function box(px: number, py: number, width: number, height: number, r: number, fill: string | CanvasGradient) {
    c.beginPath();
    c.roundRect(px, py, width, height, r);
    c.fillStyle = fill;
    c.fill();
  }

  function label(text: string, px: number, py: number, fontSize: number, color = "#fff", outline = false) {
    c.font = "800 " + fontSize + "px system-ui";
    if (outline) {
      c.strokeStyle = "#100d2d";
      c.lineWidth = 4;
      c.strokeText(text, px, py);
    }
    c.fillStyle = color;
    c.fillText(text, px, py);
  }

  function drawPower(power: Power) {
    c.lineWidth = 2;
    c.strokeStyle = "#fff";
    c.fillStyle = "#120f32";
    c.beginPath();
    if (power === "bomb") {
      c.arc(0, 1, 7, 0, Math.PI * 2);
      c.fill();
      c.moveTo(1, -6);
      c.quadraticCurveTo(3, -13, 8, -9);
      c.stroke();
      c.fillStyle = "#fffda5";
      c.fillRect(7, -11, 4, 4);
    } else if (power === "prism") {
      c.rotate(last * 0.002);
      for (let k = 0; k < 8; k++) {
        const r = k % 2 ? 3.5 : 10;
        c.lineTo(0, -r);
        c.rotate(Math.PI / 4);
      }
      c.fillStyle = "#7b43ee";
      c.fill();
    } else {
      if (power === "column") c.rotate(Math.PI / 2);
      c.moveTo(-5, -2);
      for (let k = 0; k < 2; k++) {
        c.lineTo(-5, -2);
        c.lineTo(-5, -6);
        c.lineTo(-13, 0);
        c.lineTo(-5, 6);
        c.lineTo(-5, 2);
        c.lineTo(5, 2);
        c.rotate(Math.PI);
      }
      c.closePath();
      c.fill();
      c.stroke();
    }
  }

  function drawGem(i: number, pulse: number) {
    const gem = board[i];
    let px = x(i);
    let py = y(i);
    let zoom = i === selected || (anchor && i === origin) ? 1.1 : gem.power ? 1 + pulse * 0.08 : 1;
    let squash = 0;
    if (phase === "drop" && falls[i]) {
      const t = clamp(progress / 0.78);
      py -= cell * falls[i] * (1 - t * t);
      squash = t < 1 ? -0.07 * t : 0.12 * Math.sin((progress - 0.78) * Math.PI / 0.22);
    } else if ((phase === "swap" || phase === "return") && (i === from || i === to)) {
      const j = i === from ? to : from;
      px += (x(j) - px) * ease(progress);
      py += (y(j) - py) * ease(progress);
      zoom += Math.sin(progress * Math.PI) * (i === from ? 0.13 : -0.14);
    } else if (phase === "clear" && hit.has(i)) {
      zoom = 1 + 0.24 * Math.sin(progress * Math.PI) - ease(clamp((progress - 0.32) / 0.68));
    } else if (phase === "shuffle") {
      zoom = Math.abs(Math.cos(progress * Math.PI));
    } else if (phase === "finish") {
      const delay = Math.hypot(px - size / 2, py - size / 2) / 370;
      zoom = 1 - ease(clamp((progress - delay) * 5));
    }
    if (zoom <= 0) return;
    c.save();
    c.translate(px, py);
    c.scale(zoom * (1 + squash), zoom * (1 - squash));
    c.drawImage(images[gem.color < 0 ? colors.length : gem.color], -22, -22, 44, 44);
    if (gem.power) drawPower(gem.power);
    c.restore();
  }

  function effects() {
    if (phase === "clear") {
      c.globalAlpha = Math.sin(progress * Math.PI) * 0.55;
      for (const i of hit) {
        const power = board[i].power;
        if (power === "row") box(0, y(i) - 5, size, 10, 5, "#fff");
        if (power === "column") box(x(i) - 5, 0, 10, size, 5, "#fff");
        if (power === "bomb" || power === "prism") {
          c.beginPath();
          c.arc(x(i), y(i), progress * (power === "bomb" ? 63 : 170), 0, Math.PI * 2);
          c.strokeStyle = "#fff";
          c.lineWidth = 5;
          c.stroke();
        }
        box(x(i) - 20, y(i) - 20, 40, 40, 8, "#ffffff88");
      }
    }
    for (const p of particles) {
      c.globalAlpha = p.life;
      c.fillStyle = p.color;
      const r = p.life * 4;
      c.beginPath();
      c.moveTo(p.x, p.y - r);
      c.lineTo(p.x + r, p.y + r);
      c.lineTo(p.x - r, p.y + r * 0.4);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  function drawBoard(pulse: number) {
    c.save();
    if (shake > 0) c.translate(shake * Math.sin(last * 0.1), shake * Math.cos(last * 0.14));
    box(-6, -6, size + 12, size + 12, 16, panel);
    box(-4, -4, size + 8, size + 8, 14, "#101128");
    const showHint = started && phase === "idle" && last - idleSince >= 5000;
    for (let i = 0; i < 64; i++) {
      const glow = showHint && hint?.includes(i);
      const active = i === selected || (anchor && i === origin);
      const px = x(i) - 20;
      const py = y(i) - 20;
      box(px, py, 40, 40, 8, ((i >> 3) + i) % 2 ? "#222443" : "#1c1e3a");
      if (active || glow || i === cursor) {
        c.save();
        c.strokeStyle = active ? "#fff" : i === cursor ? "#ffd977" : "#63ffed";
        c.lineWidth = 2;
        if (glow && !active) {
          c.globalAlpha = 0.35 + pulse * 0.65;
          c.shadowColor = "#63ffed";
          c.shadowBlur = 9;
        }
        c.stroke();
        c.fillStyle = "#ffffff26";
        c.fill();
        c.restore();
      }
      if (active && board[i].power) {
        c.save();
        c.beginPath();
        c.arc(x(i), y(i), 22 + pulse * 5, 0, Math.PI * 2);
        c.strokeStyle = "#ffdc7c";
        c.globalAlpha = 0.5 + pulse * 0.5;
        c.lineWidth = 3;
        c.stroke();
        c.restore();
      }
    }
    c.beginPath();
    c.rect(0, 0, size, size);
    c.clip();
    for (let i = 0; i < 64; i++) drawGem(i, pulse);
    effects();
    c.restore();
    for (const p of popups) {
      c.globalAlpha = clamp(p.life * 3);
      label(p.text, p.x, Math.max(-10, p.y), 22, "#fff9ae", true);
    }
    c.globalAlpha = 1;
    if (last < bannerUntil) {
      c.globalAlpha = clamp((bannerUntil - last) / 200);
      box(33, 143, 270, 50, 16, "#0d0f24ee");
      label(banner, size / 2, 168, 21, "#a3fffb");
      c.globalAlpha = 1;
    }
  }

  function drawHud(pulse: number) {
    const mid = wide ? 436 : size / 2;
    const time = started ? Math.max(0, deadline - last) : 60000;
    const ink = time <= 10000 ? "#ff7796" : "#7bf6ff";
    const barWidth = wide ? 158 : size;
    const barY = wide ? 146 : -22;
    if (!started) {
      label("Gemquake", wide ? mid : 99, (wide ? 65 : -48) - pulse * 3, wide ? 25 : 28);
      label("60 seconds", wide ? mid : 276, wide ? 118 : -49, wide ? 20 : 17, ink);
    } else {
      label("Level " + level, wide ? mid : 37, wide ? 44 : -48, 18, "#d9c8ff");
      label(Math.ceil(time / 1000) + "s", mid, wide ? 110 : -49, 28, ink);
      label(String(score), wide ? mid : size - 39, wide ? 188 : -48, 20, "#ffe39a");
    }
    box(mid - barWidth / 2, barY, barWidth, 6, 3, "#393961");
    if (time > 0) box(mid - barWidth / 2, barY, barWidth * clamp(time / 60000), 6, 3, ink);
    const row = wide ? 251 : 365;
    if (!started) {
      c.globalAlpha = 0.72 + pulse * 0.28;
      label("Tap to start", mid, row, 21, "#87fff1");
      c.globalAlpha = 1;
    } else if (notice && last < noticeUntil) {
      label(notice, mid, row, wide ? 16 : 21, "#ffdc7c");
    } else {
      const sel = board[selected]?.power;
      const firstPower = hintUntil && last < hintUntil;
      label(sel ? "Tap again to fire!" : selected >= 0 ? "Tap a neighbor" : firstPower ? "Double-tap a power gem to fire it" : "Match 3 or more",
        mid, row, wide ? 16 : 18, sel || firstPower ? "#ffdc7c" : undefined);
    }
    const power = board[selected]?.power;
    const tip = power === "prism" ? "Fire: clears the most common color" : power === "bomb" ? "Fire: blasts 3 × 3" :
      power ? "Fire: clears a " + power : wide ? "Swipe to swap" : "Swipe or tap two neighbors";
    label(tip, mid, row + 25, wide ? 13 : 14, "#b5bee6");
  }

  function draw() {
    const pulse = 0.5 + Math.sin(last / 270) * 0.5;
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#a6d9ff";
    for (const s of stars) {
      c.globalAlpha = 0.32 + 0.28 * Math.sin(last / 750 + s.x);
      c.fillRect(s.x, (s.y + last / 300 * s.r) % h, s.r, s.r);
    }
    c.globalAlpha = 1;
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    drawHud(pulse);
    drawBoard(pulse);
    c.restore();
  }

  function stop() {
    if (controls.signal.aborted) return;
    controls.abort();
    cancelAnimationFrame(frame);
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    if (started) update(dt);
    draw();
    if (phase === "finish" && progress >= 1) {
      stop();
      gameOver("Time’s up!");
    } else frame = requestAnimationFrame(tick);
  }

  const { signal } = controls;
  canvas.addEventListener("pointerdown", pointer, { signal });
  canvas.addEventListener("pointermove", pointer, { signal });
  canvas.addEventListener("pointerup", pointer, { signal });
  canvas.addEventListener("pointercancel", pointer, { signal });
  window.addEventListener("keydown", key, { signal });
  tick(last);
  return stop;
};

export default start;
