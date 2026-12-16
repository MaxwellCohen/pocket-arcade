import type { StartGame } from "../types";

const lines = [
  [0,1,2], [3,4,5], [6,7,8], [0,3,6],
  [1,4,7], [2,5,8], [0,4,8], [2,4,6],
];

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 500);
  const left = (w - 360 * scale) / 2, top = (h - 500 * scale) / 2;
  const aqua = "#55f6de", pink = "#ff7797", gold = "#ffda77";
  const board = Array<number>(9).fill(0);
  const placed = Array<number>(9).fill(-1);
  const x = (i: number) => 72 + i % 3 * 108;
  const y = (i: number) => 152 + Math.floor(i / 3) * 108;
  const winner = () => lines.find(([a,b,d]) => board[a] && board[a] === board[b] && board[b] === board[d]);
  const empty = () => board.flatMap((v, i) => v ? [] : [i]);
  let wins = 0, losses = 0, round = 1, streak = 0, score = 0, bonus = 0;
  let cursor = -1, latest = -1, age = 1, time = 0, frame = 0, last = performance.now();
  let phase: "player" | "cpu" | "result" = "player";
  let line: number[] | undefined;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const bits = Array.from({ length: 200 }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, color: "",
  }));
  let live = 0, freeze = 0;
  const cards = ["Double Move", "Erase", "Block"], icons = ["×2", "✧", "▣"], hues = [gold, pink, "#9eacff"];
  let earned = false, selected = -1, locked = -1, extra = false, flash = 0, used = -1;
  let shattered = -1, shatterAge = 1;
  const cpuMoves = () => empty().filter(i => i !== locked);
  c.translate(left, top);
  c.scale(scale, scale);
  const bg = c.createRadialGradient(180, 240, 0, 180, 240, 295);
  bg.addColorStop(0, "#283661");
  bg.addColorStop(1, "#0d0f1a");
  const tile = c.createLinearGradient(0, 100, 0, 430);
  tile.addColorStop(0, "#242f50");
  tile.addColorStop(1, "#171d34");
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineCap = "round";

  function evaluate(i: number, mark: number): number {
    board[i] = mark;
    const moves = mark === 1 ? cpuMoves() : empty();
    const value = winner() ? 1 + empty().length :
      moves.length ? -Math.max(...moves.map(j => evaluate(j, -mark))) :
        mark === 1 && locked >= 0 && !board[locked] ? evaluate(locked, mark) : 0;
    board[i] = 0;
    return value;
  }

  function play(i: number, mark: number) {
    latest = i;
    placed[i] = time;
    age = 0;
    board[i] = mark;
    line = winner();
    if (!line && board.includes(0)) {
      phase = mark === 1 && !extra && cpuMoves().length ? "cpu" : "player";
      extra = false;
      return;
    }
    phase = "result";
    bonus = 0;
    if (line && mark === 1) {
      wins++;
      bonus = 100 * ++streak * (streak >= 2 ? 2 : 1);
      earned = true;
      score += bonus;
      setScore(score);
    } else {
      streak = 0;
      if (line) losses++;
    }
  }

  function cpu() {
    const moves = cpuMoves();
    const smart = Math.random() < .38 + streak * .39 + wins * .06;
    let choices = moves;
    if (moves.length === 8) {
      if (smart) choices = board[4] ? moves.filter(i => i % 2 === 0) : [4];
    } else {
      const scores = moves.map(i => evaluate(i, -1));
      const best = Math.max(...scores);
      if (smart || best === moves.length) choices = moves.filter((_, i) => scores[i] === best);
    }
    play(choices[Math.floor(Math.random() * choices.length)], -1);
  }

  function select(i: number) {
    if (!earned || phase !== "player" || (i === 1 && !board.includes(-1)) ||
        (i === 0 && empty().length < 2)) return;
    selected = selected === i ? -1 : i;
  }

  function choose(i: number) {
    if (phase !== "player" || board[i] !== (selected === 1 ? -1 : 0)) return;
    if (selected >= 0) {
      earned = false;
      used = selected;
      selected = -1;
      flash = .85;
      burst(i, 26, hues[used]);
      if (used === 1) {
        board[i] = 0;
        shattered = i;
        shatterAge = 0;
        freeze = .055;
        return;
      }
      if (used === 2) {
        locked = i;
        return;
      }
      extra = true;
    }
    play(i, 1);
  }

  function burst(i: number, count: number, tint?: string) {
    const colors = bonus ? [gold, aqua, pink, "#a799ff"] : [tint ?? (board[i] === 1 ? aqua : pink)];
    for (let n = 0; n < count && live < bits.length; n++) {
      const speed = 45 + Math.random() * (count > 10 ? 310 : 90);
      const angle = Math.random() * 6.28;
      const b = bits[live++];
      b.x = x(i); b.y = y(i);
      b.vx = Math.cos(angle) * speed; b.vy = Math.sin(angle) * speed - 70;
      b.life = count > 10 ? 1 : .28; b.color = colors[n % colors.length];
    }
  }

  function label(s: string, px: number, py: number, size: number, color = "#f6f9ff") {
    c.font = "800 " + size + "px system-ui";
    c.fillStyle = color;
    c.fillText(s, px, py);
  }

  function draw(dt: number) {
    c.fillStyle = bg;
    c.fillRect(-left / scale, -top / scale, w / scale, h / scale);
    c.fillStyle = "#acbfff55";
    for (let i = 0; i < 54; i++) {
      c.fillRect((i * 137) % 360, (i * 97 + time * (4 + i % 8)) % 500, 1.5, 1.5);
    }
    const done = phase === "result" && age > .2;
    const shake = reduced ? 0 : done && line ? Math.max(0, 1 - (age - .2) * 4) : Math.max(0, .6 - shatterAge * 4);
    const color = done ? bonus ? aqua : line ? pink : gold : phase === "player" ? aqua : pink;
    c.save();
    if (streak >= 2 || (!reduced && flash > .77)) {
      c.fillStyle = streak >= 2 ? "#ffa42c27" : hues[used] + "26";
      c.fillRect(0, 0, 360, 500);
    }
    c.translate(shake * Math.sin(time * 95) * 5 - shake * 3, shake * Math.cos(time * 72) * 4 - shake * 4);
    c.scale(1 + shake * .017, 1 + shake * .017);
    label("YOU  " + wins, 64, 25, 17, aqua);
    label("Round " + round, 180, 25, 15, "#acb9de");
    label(losses + "  CPU", 296, 25, 17, pink);
    const message = done ? bonus ? "You win!" : line ? "CPU wins" : "Draw" :
      phase === "cpu" ? "CPU’s turn · O" : selected === 1 ? "Tap an O to erase" :
        selected === 2 ? "Lock an empty cell" : selected === 0 ? "Place two Xs" :
          used === 0 && latest >= 0 && board[latest] === 1 ? "Place another X" : "Your turn · X";
    label(message, 180, 68, 25 + shake * 4, selected >= 0 ? hues[selected] : color);
    for (let i = 0; i < 9; i++) {
      const p = Math.min(1, (time - placed[i]) / .2);
      const r = 50 + Math.sin(p * Math.PI) * 2;
      const hit = done && line?.includes(i);
      const ink = board[i] === 1 ? aqua : pink;
      c.save();
      c.translate(x(i), y(i));
      c.beginPath();
      c.roundRect(-r, -r, 2 * r, 2 * r, 17);
      c.fillStyle = hit ? ink + "42" : tile;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = i === cursor && phase === "player" ? "#fff" : hit ? ink :
        i === locked && !board[i] ? hues[2] :
        selected >= 0 && board[i] === (selected === 1 ? -1 : 0) ? hues[selected] + "96" : "#ffffff14";
      c.stroke();
      if (i === locked && !board[i]) label("▣", 0, 0, 30, hues[2]);
      if (i === shattered && shatterAge < .42) {
        c.save();
        c.globalAlpha = 1 - shatterAge / .42;
        c.fillStyle = pink;
        for (let j = 0; j < 16; j++) {
          c.rotate(Math.PI / 8);
          c.fillRect(25 + shatterAge * (70 + j % 3 * 36), -4, 7, 9);
        }
        c.restore();
      }
      if (board[i]) {
        c.strokeStyle = ink;
        c.shadowColor = ink;
        c.shadowBlur = p < 1 || hit ? 13 : 0;
        c.lineWidth = 8;
        c.beginPath();
        if (board[i] === 1) {
          const a = Math.min(1, p * 2) * 44;
          c.moveTo(-22, -22);
          c.lineTo(-22 + a, -22 + a);
          if (p > .5) {
            c.moveTo(22, -22);
            c.lineTo(22 - (p - .5) * 88, -22 + (p - .5) * 88);
          }
        } else c.arc(0, 0, 27, -Math.PI / 2, Math.PI * (p * 2 - .5));
        c.stroke();
      }
      c.restore();
    }
    if (line && done) {
      const [a,,b] = line, p = Math.min(1, (age - .2) * 3.5);
      c.save();
      c.globalCompositeOperation = "lighter";
      c.beginPath();
      c.moveTo(x(a), y(a));
      for (let j = 1; j <= 24; j++) {
        const d = j * p / 24;
        const zig = j % 2 && !reduced ? Math.sin(j * 37 + time * 31) * 7 : 0;
        c.lineTo(x(a) + (x(b) - x(a)) * d + zig, y(a) + (y(b) - y(a)) * d - zig);
      }
      c.strokeStyle = color + "70";
      c.lineWidth = 13;
      c.stroke();
      c.strokeStyle = "#fff";
      c.lineWidth = 3;
      c.stroke();
      c.restore();
    }
    if (earned && phase !== "result") {
      label("Choose one card  ·  Tap again to cancel", 180, 435, 13, "#bdc7e5");
      for (let j = 0; j < 3; j++) {
        const cx = 64 + j * 116, hue = hues[j];
        c.globalAlpha = (j === 1 && !board.includes(-1)) || (!j && empty().length < 2) ? .42 : 1;
        c.fillStyle = hue + (selected === j ? "54" : "1e");
        c.strokeStyle = hue;
        c.lineWidth = selected === j ? 3 : 1;
        c.beginPath();
        c.roundRect(cx - 54, 448, 108, 46, 11);
        c.fill(); c.stroke();
        label(icons[j], cx, 461, 18, hue);
        label(cards[j], cx, 481, 13, hue);
      }
      c.globalAlpha = 1;
    } else {
      label(bonus && done && wins < 2 ? "Power card earned!" : "First to 2 wins", 180, 448, 16, "#bdc7e5");
      if (bonus && done) {
        c.save();
        c.translate(180, 477);
        c.rotate(-shake * .07);
        label("+" + bonus + (streak > 1 ? "  ·  FEVER ×2" : "  ·  Streak ×1"), 0, 0, 17 + shake * 6, gold);
        c.restore();
      } else if (flash > 0 || (locked >= 0 && !board[locked])) {
        label(cards[used] + "!", 180, 474, 18, hues[used]);
        c.fillStyle = hues[used];
        c.fillRect(128, 489, 104 * (used === 2 && !board[locked] ? 1 : flash / .85), 3);
      } else label(streak ? "Next win ×" + (streak + 1) : "Three in a row", 180, 478, 14, "#929fc8");
    }
    c.globalCompositeOperation = "lighter";
    for (let i = live - 1; i >= 0; i--) {
      const b = bits[i];
      b.x += b.vx * dt;
      b.y += (b.vy += 500 * dt) * dt;
      c.strokeStyle = b.color;
      c.lineWidth = 2.5;
      c.globalAlpha = Math.min(1, b.life * 4);
      c.beginPath();
      c.moveTo(b.x, b.y);
      c.lineTo(b.x - b.vx * .035, b.y - b.vy * .035);
      c.stroke();
      if ((b.life -= dt) <= 0) {
        bits[i] = bits[--live];
        bits[live] = b;
      }
    }
    c.restore();
  }

  function tick(now: number) {
    const elapsed = Math.min(.05, (now - last) / 1000);
    const dt = freeze > 0 ? 0 : elapsed * (line && age > .2 && age < .34 ? .58 : 1);
    freeze -= elapsed;
    flash -= dt;
    shatterAge += dt;
    last = now;
    age += dt;
    time += dt;
    if (age >= .2 && age - dt < .2 && latest >= 0) {
      if (line) {
        freeze = .055;
        for (const i of line) burst(i, bonus ? 42 : 14);
      }
      else burst(latest, 8);
    }
    if (phase === "cpu" && age > .48) cpu();
    if (phase === "result" && age > 1.12) {
      if (wins === 2 || losses === 2) {
        cleanup();
        gameOver(wins === 2 ? "Match won!" : "CPU wins the match");
        return;
      }
      board.fill(0);
      latest = locked = selected = used = shattered = -1;
      extra = false;
      flash = 0;
      line = undefined;
      round++;
      bonus = 0;
      phase = "player";
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if ((e.offsetY - top) / scale >= 445 && earned) {
      const card = Math.floor(((e.offsetX - left) / scale - 6) / 116);
      if (card >= 0 && card < 3) select(card);
      return;
    }
    const col = Math.floor(((e.offsetX - left) / scale - 18) / 108);
    const row = Math.floor(((e.offsetY - top) / scale - 98) / 108);
    if (phase !== "player" || col < 0 || col > 2 || row < 0 || row > 2) return;
    cursor = -1;
    choose(row*3+col);
  }
  function key(e: KeyboardEvent) {
    if (!e.repeat && /^[123]$/.test(e.key)) select(Number(e.key) - 1);
    if (phase !== "player" || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(e.key)) return;
    e.preventDefault();
    if (cursor < 0) cursor = 4;
    if (e.key === " " && !e.repeat) choose(cursor);
    if (e.key === "ArrowLeft" && cursor % 3) cursor--;
    if (e.key === "ArrowRight" && cursor % 3 !== 2) cursor++;
    if (e.key === "ArrowUp" && cursor >= 3) cursor -= 3;
    if (e.key === "ArrowDown" && cursor < 6) cursor += 3;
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
